import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createExpressApp } from '../server/appFactory';
import { initDatabase } from '../server/db/database';

let db: DatabaseSync;
let server: http.Server;
let baseUrl: string;
let tempDbPath: string;

async function reqJson(
  method: string,
  route: string,
  body?: unknown,
  token?: string
): Promise<{ status: number; data: Record<string, unknown> }> {
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json()) as Record<string, unknown>;
  return { status: res.status, data };
}

beforeAll(async () => {
  tempDbPath = path.join(os.tmpdir(), `ctms-e2e-${Date.now()}.db`);
  db = initDatabase(tempDbPath);
  const app = createExpressApp(db);
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  db.close();
  if (fs.existsSync(tempDbPath)) fs.unlinkSync(tempDbPath);
});

describe('Phase 1 E2E Business Workflow Integration Test', () => {
  it('executes full lifecycle: bootstrap -> org/branch -> RBAC user -> masked bank -> DRAFT->SUBMIT->APPROVE->SNAPSHOT->CASH FLOW->REVERSE->AUDIT', async () => {
    // 1. Bootstrap Super Admin
    const boot = await reqJson('POST', '/api/auth/bootstrap-admin', {
      fullName: 'Super Admin E2E',
      email: 'admin.e2e@ctms.local',
      password: 'AdminPassword123!',
      tenantName: 'E2E Holding',
      groupName: 'E2E Group',
      companyName: 'PT E2E Operasional',
      industryCode: 'MANUFACTURING',
      baseCurrency: 'IDR',
      seedDemo: false,
    });
    expect(boot.status).toBe(201);
    const adminToken = String(boot.data.token);

    // 2. Get Org Context & Create Branch
    const org = await reqJson('GET', '/api/org/context', undefined, adminToken);
    const tenantId = (org.data.tenants as Array<{ id: string }>)[0].id;
    const groupId = (org.data.groups as Array<{ id: string }>)[0].id;
    const companyId = (org.data.companies as Array<{ id: string }>)[0].id;
    const periodId = (org.data.fiscalPeriods as Array<{ id: string }>)[0].id;

    const branchRes = await reqJson(
      'POST',
      '/api/org/branches',
      { tenantId, companyId, name: 'Cabang Surabaya', code: 'SBY-01', city: 'Surabaya' },
      adminToken
    );
    expect(branchRes.status).toBe(201);

    // 3. Create Maker (Treasury Manager) & Read-Only Viewer
    const staffCreate = await reqJson(
      'POST',
      '/api/governance/users',
      {
        tenantId,
        groupId,
        companyId,
        fullName: 'Treasury Maker',
        email: 'maker@ctms.local',
        password: 'MakerPassword123!',
        roleCode: 'TREASURY_MANAGER',
        scope: 'COMPANY',
      },
      adminToken
    );
    expect(staffCreate.status).toBe(201);

    const viewerCreate = await reqJson(
      'POST',
      '/api/governance/users',
      {
        tenantId,
        groupId,
        companyId,
        fullName: 'External Viewer',
        email: 'viewer@ctms.local',
        password: 'ViewerPassword123!',
        roleCode: 'EXECUTIVE_VIEWER',
        scope: 'COMPANY',
      },
      adminToken
    );
    expect(viewerCreate.status).toBe(201);

    const makerLogin = await reqJson('POST', '/api/auth/login', {
      email: 'maker@ctms.local',
      password: 'MakerPassword123!',
    });
    const makerToken = String(makerLogin.data.token);

    const viewerLogin = await reqJson('POST', '/api/auth/login', {
      email: 'viewer@ctms.local',
      password: 'ViewerPassword123!',
    });
    const viewerToken = String(viewerLogin.data.token);

    // 4. Create Bank Account with encrypted + masked number
    const bankRes = await reqJson(
      'POST',
      '/api/cash/accounts',
      {
        tenantId,
        companyId,
        branchId: branchRes.data.id,
        accountName: 'Giro BCA Operasional',
        bankName: 'BCA',
        accountNumber: '1234567890',
        accountType: 'OPERATING',
        currencyCode: 'IDR',
        balanceDecimal: '1000000000.00',
        minimumOperatingDecimal: '200000000.00',
      },
      adminToken
    );
    expect(bankRes.status).toBe(201);
    expect(bankRes.data.accountNumberMasked).toBe('******7890');
    const bankId = String(bankRes.data.id);

    // 5. Viewer CANNOT see full unmasked account number & CANNOT create transaction
    const viewerAccs = await reqJson('GET', `/api/cash/accounts?tenantId=${tenantId}&companyId=${companyId}`, undefined, viewerToken);
    expect(viewerAccs.status).toBe(200);
    const accRow = (viewerAccs.data.accounts as Array<{ id: string; accountNumber: string }>).find((a) => a.id === bankId)!;
    expect(accRow.accountNumber).toBe('******7890');

    const viewerWrite = await reqJson(
      'POST',
      '/api/cash/transactions',
      {
        tenantId,
        companyId,
        bankAccountId: bankId,
        direction: 'INFLOW',
        category: 'OPERATING',
        directLineType: 'CUSTOMER_COLLECTION',
        description: 'Blocked write',
        counterparty: 'Test',
        currencyCode: 'IDR',
        amountDecimal: '100.00',
        transactionDate: '2026-11-15',
      },
      viewerToken
    );
    expect(viewerWrite.status).toBe(403);

    // 6. Maker creates DRAFT transaction -> Submit -> Checker Approves
    const draftRes = await reqJson(
      'POST',
      '/api/cash/transactions',
      {
        tenantId,
        companyId,
        bankAccountId: bankId,
        direction: 'INFLOW',
        category: 'OPERATING',
        directLineType: 'CUSTOMER_COLLECTION',
        description: 'Pelunasan Invoice E2E',
        counterparty: 'PT Pelanggan E2E',
        currencyCode: 'IDR',
        amountDecimal: '500000000.00',
        transactionDate: '2026-11-15',
        saveAsDraft: true,
      },
      makerToken
    );
    expect(draftRes.status).toBe(201);
    expect(draftRes.data.status).toBe('DRAFT');
    const txId = String(draftRes.data.id);

    const submitRes = await reqJson('POST', `/api/cash/transactions/${txId}/submit`, {}, makerToken);
    expect(submitRes.status).toBe(200);
    expect(submitRes.data.status).toBe('SUBMITTED');

    // Maker self-approve must fail
    const selfApprove = await reqJson(
      'POST',
      `/api/cash/transactions/${txId}/decision`,
      { decision: 'APPROVED' },
      makerToken
    );
    expect(selfApprove.status).toBe(403);

    // Admin approves
    const approveRes = await reqJson(
      'POST',
      `/api/cash/transactions/${txId}/decision`,
      { decision: 'APPROVED' },
      adminToken
    );
    expect(approveRes.status).toBe(200);
    expect(approveRes.data.status).toBe('APPROVED');

    // 7. Calculate Cash Position & Persist Snapshot
    const posRes = await reqJson(
      'GET',
      `/api/cash/position?tenantId=${tenantId}&companyId=${companyId}&currency=IDR&cutoffDate=2026-11-30`,
      undefined,
      adminToken
    );
    expect(posRes.status).toBe(200);
    const posResult = posRes.data.result as { totalCash: string; gapStatus: string };
    expect(posResult.totalCash).toBe('1500000000.00');
    expect(posResult.gapStatus).toBe('NOT_CONFIGURED');

    const snapRes = await reqJson(
      'POST',
      '/api/cash/position/snapshots/refresh',
      { tenantId, companyId, currency: 'IDR', snapshotDate: '2026-11-30', requiredLiquidity: '1200000000.00' },
      adminToken
    );
    expect(snapRes.status).toBe(201);
    expect((snapRes.data.snapshot as { cashPositionGap: string }).cashPositionGap).toBe('300000000.00');

    // 8. Direct Cash Flow Report
    const cfRes = await reqJson(
      'GET',
      `/api/cash/cash-flow-report?tenantId=${tenantId}&companyId=${companyId}&currency=IDR&grouping=DAILY&startDate=2026-11-01&endDate=2026-11-30`,
      undefined,
      adminToken
    );
    expect(cfRes.status).toBe(200);
    expect((cfRes.data.result as { totalInflow: string }).totalInflow).toBe('500000000.00');

    // 9. Reverse Approved Transaction
    const revRes = await reqJson('POST', `/api/cash/transactions/${txId}/reverse`, {}, adminToken);
    expect(revRes.status).toBe(201);
    expect(revRes.data.status).toBe('APPROVED');

    // Balance returns to 1,000,000,000.00
    const posAfterRev = await reqJson(
      'GET',
      `/api/cash/position?tenantId=${tenantId}&companyId=${companyId}&currency=IDR`,
      undefined,
      adminToken
    );
    expect((posAfterRev.data.result as { totalCash: string }).totalCash).toBe('1000000000.00');

    // 10. Audit Log Search records lifecycle actions
    const auditSearch = await reqJson(
      'GET',
      `/api/governance/audit-logs/search?tenantId=${tenantId}&action=REVERSE_CASH_TRANSACTION`,
      undefined,
      adminToken
    );
    expect(auditSearch.status).toBe(200);
    expect((auditSearch.data.logs as unknown[]).length).toBe(1);

    // 11. Lock period blocks further transactions
    const lockRes = await reqJson('POST', `/api/org/fiscal-periods/${periodId}/toggle-lock`, {}, adminToken);
    expect(lockRes.status).toBe(200);
    const blockedTx = await reqJson(
      'POST',
      '/api/cash/transactions',
      {
        tenantId,
        companyId,
        bankAccountId: bankId,
        direction: 'OUTFLOW',
        category: 'OPERATING',
        directLineType: 'OPERATING_EXPENSE',
        description: 'Locked period test',
        counterparty: 'Vendor',
        currencyCode: 'IDR',
        amountDecimal: '100000.00',
        transactionDate: '2026-11-28',
      },
      adminToken
    );
    expect(blockedTx.status).toBe(423);
  });
});

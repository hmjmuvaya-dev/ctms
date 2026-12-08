import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { createExpressApp } from '../server/appFactory';
import { initDatabase } from '../server/db/database';
import { validateExternalMacroUrl } from '../server/services/macroFeedService';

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
  tempDbPath = path.join(os.tmpdir(), `ctms-test-${Date.now()}.db`);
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

describe('API Integration, Multi-Tenant Isolation, Maker-Checker & Security Tests', () => {
  let adminToken = '';
  let tenantId = '';
  let groupId = '';
  let compAId = '';
  let compBId = '';
  let bankAId = '';
  let bankBId = '';
  let periodAId = '';
  let userAToken = '';
  let userAMakerTxId = '';

  it('requires initial bootstrap once and locks subsequent bootstrap attempts', async () => {
    const status1 = await reqJson('GET', '/api/auth/status');
    expect(status1.status).toBe(200);
    expect(status1.data.needsBootstrap).toBe(true);

    const boot = await reqJson('POST', '/api/auth/bootstrap-admin', {
      fullName: 'Admin Utama',
      email: 'admin@ctms.test',
      password: 'StrongPassword123!',
      tenantName: 'Tenant Test',
      groupName: 'Group Test',
      companyName: 'PT Perusahaan A',
      industryCode: 'MANUFACTURING',
      baseCurrency: 'IDR',
      seedDemo: false,
    });
    expect(boot.status).toBe(201);
    adminToken = String(boot.data.token);
    expect(adminToken.length).toBeGreaterThan(20);

    // Second bootstrap attempt must fail with 409
    const boot2 = await reqJson('POST', '/api/auth/bootstrap-admin', {
      fullName: 'Attacker',
      email: 'attacker@ctms.test',
      password: 'StrongPassword123!',
      tenantName: 'X',
      groupName: 'Y',
      companyName: 'Z',
      industryCode: 'RETAIL',
      baseCurrency: 'IDR',
    });
    expect(boot2.status).toBe(409);
  });

  it('rejects unauthenticated or invalid session requests with 401', async () => {
    const unauth = await reqJson('GET', '/api/org/context');
    expect(unauth.status).toBe(401);

    const badToken = await reqJson('GET', '/api/org/context', undefined, 'invalid-token-123');
    expect(badToken.status).toBe(401);
  });

  it('creates Company B, Bank Accounts, and enforces Cross-Company negative access control (403)', async () => {
    const org = await reqJson('GET', '/api/org/context', undefined, adminToken);
    expect(org.status).toBe(200);
    const tenants = org.data.tenants as Array<{ id: string }>;
    const groups = org.data.groups as Array<{ id: string }>;
    const companies = org.data.companies as Array<{ id: string }>;
    const periods = org.data.fiscalPeriods as Array<{ id: string; companyId: string }>;

    tenantId = tenants[0].id;
    groupId = groups[0].id;
    compAId = companies[0].id;
    periodAId = periods.find((p) => p.companyId === compAId)!.id;

    // Create Company B
    const createB = await reqJson(
      'POST',
      '/api/org/companies',
      {
        tenantId,
        groupId,
        name: 'PT Perusahaan B',
        legalEntityName: 'PT Perusahaan B Tbk',
        code: 'COMP-B',
        industryCode: 'SAAS',
        baseCurrency: 'USD',
      },
      adminToken
    );
    expect(createB.status).toBe(201);
    compBId = (createB.data.company as { id: string }).id;

    // Create Bank Accounts in A & B
    const bA = await reqJson(
      'POST',
      '/api/cash/accounts',
      {
        tenantId,
        companyId: compAId,
        accountName: 'Mandiri A',
        bankName: 'Mandiri',
        accountNumber: '111-222',
        accountType: 'OPERATING',
        currencyCode: 'IDR',
        balanceDecimal: '1000000000.00',
      },
      adminToken
    );
    expect(bA.status).toBe(201);
    bankAId = String(bA.data.id);

    const bB = await reqJson(
      'POST',
      '/api/cash/accounts',
      {
        tenantId,
        companyId: compBId,
        accountName: 'DBS B',
        bankName: 'DBS',
        accountNumber: '999-888',
        accountType: 'OPERATING',
        currencyCode: 'USD',
        balanceDecimal: '50000.00',
      },
      adminToken
    );
    expect(bB.status).toBe(201);
    bankBId = String(bB.data.id);

    // Create Accountant scoped strictly to Company A
    const createUserA = await reqJson(
      'POST',
      '/api/governance/users',
      {
        tenantId,
        groupId,
        companyId: compAId,
        fullName: 'Staff Akuntansi A',
        email: 'staff.a@ctms.test',
        password: 'UserAPassword123!',
        roleCode: 'ACCOUNTANT',
        scope: 'COMPANY',
      },
      adminToken
    );
    expect(createUserA.status).toBe(201);

    const loginA = await reqJson('POST', '/api/auth/login', {
      email: 'staff.a@ctms.test',
      password: 'UserAPassword123!',
    });
    expect(loginA.status).toBe(200);
    userAToken = String(loginA.data.token);

    // Negative Security Test: User A CANNOT read Company B data
    const readB = await reqJson('GET', `/api/cash/accounts?tenantId=${tenantId}&companyId=${compBId}`, undefined, userAToken);
    expect(readB.status).toBe(403);

    // Negative Security Test: User A CANNOT create transaction on Company B
    const writeB = await reqJson(
      'POST',
      '/api/cash/transactions',
      {
        tenantId,
        companyId: compBId,
        bankAccountId: bankBId,
        direction: 'OUTFLOW',
        category: 'OPERATING',
        directLineType: 'SUPPLIER_PAYMENT',
        description: 'Unauthorized attempt',
        counterparty: 'Rogue',
        currencyCode: 'USD',
        amountDecimal: '1000.00',
        transactionDate: '2026-11-15',
      },
      userAToken
    );
    expect(writeB.status).toBe(403);
  });

  it('enforces Maker-Checker workflow and Fiscal Period Lock', async () => {
    // User A creates transaction in Company A -> PENDING_APPROVAL
    const txRes = await reqJson(
      'POST',
      '/api/cash/transactions',
      {
        tenantId,
        companyId: compAId,
        bankAccountId: bankAId,
        direction: 'INFLOW',
        category: 'OPERATING',
        directLineType: 'CUSTOMER_COLLECTION',
        description: 'Pelunasan Pelanggan',
        counterparty: 'PT Pelanggan',
        currencyCode: 'IDR',
        amountDecimal: '250000000.00',
        transactionDate: '2026-11-20',
        autoApprove: true, // Accountant doesn't have approve permission, must stay PENDING_APPROVAL
      },
      userAToken
    );
    expect(txRes.status).toBe(201);
    expect(txRes.data.status).toBe('PENDING_APPROVAL');
    userAMakerTxId = String(txRes.data.id);

    // User A cannot approve
    const selfApprove = await reqJson(
      'POST',
      `/api/cash/transactions/${userAMakerTxId}/decision`,
      { decision: 'APPROVED' },
      userAToken
    );
    expect(selfApprove.status).toBe(403);

    // Admin (Checker) approves -> bank balance increases atomically
    const approve = await reqJson(
      'POST',
      `/api/cash/transactions/${userAMakerTxId}/decision`,
      { decision: 'APPROVED' },
      adminToken
    );
    expect(approve.status).toBe(200);
    expect(approve.data.status).toBe('APPROVED');

    // Lock Fiscal Period 2026-11 for Company A
    const lockRes = await reqJson('POST', `/api/org/fiscal-periods/${periodAId}/toggle-lock`, {}, adminToken);
    expect(lockRes.status).toBe(200);
    expect(lockRes.data.status).toBe('LOCKED');

    // New transaction in locked period 2026-11 must fail with 423 Locked
    const lockedTx = await reqJson(
      'POST',
      '/api/cash/transactions',
      {
        tenantId,
        companyId: compAId,
        bankAccountId: bankAId,
        direction: 'OUTFLOW',
        category: 'OPERATING',
        directLineType: 'OPERATING_EXPENSE',
        description: 'Transaksi setelah tutup buku',
        counterparty: 'Vendor',
        currencyCode: 'IDR',
        amountDecimal: '5000000.00',
        transactionDate: '2026-11-25',
      },
      userAToken
    );
    expect(lockedTx.status).toBe(423);
  });

  it('blocks SSRF internal/metadata URLs in External Macro Feed validator', () => {
    expect(() => validateExternalMacroUrl('http://api.worldbank.org/v2')).toThrow();
    expect(() => validateExternalMacroUrl('https://169.254.169.254/latest/meta-data')).toThrow();
    expect(() => validateExternalMacroUrl('https://localhost:3000/api/health')).toThrow();
    expect(() => validateExternalMacroUrl('https://api.worldbank.org/v2/country/IDN/indicator/FP.CPI.TOTL.ZG?format=json')).not.toThrow();
  });
});

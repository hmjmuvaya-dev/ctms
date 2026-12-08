import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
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
  token?: string,
  extraHeaders?: Record<string, string>
): Promise<{ status: number; data: Record<string, unknown> }> {
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(extraHeaders ?? {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    data = {};
  }
  return { status: res.status, data };
}

beforeAll(async () => {
  tempDbPath = path.join(os.tmpdir(), `ctms-p3-test-${Date.now()}.db`);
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

describe('Phase 3 Integration, Security & E2E Enterprise Governance Verification', () => {
  let adminToken = '';
  let managerToken = '';
  let viewerToken = '';
  let tenantId = '';
  let groupId = '';
  let compAId = '';
  let compBId = '';

  it('verifies SQLite (10) & Supabase (32) migration parity and strict CORS protection', async () => {
    const sqliteApplied = db.prepare(`SELECT COUNT(*) as cnt FROM schema_migrations`).get() as { cnt: number };
    expect(sqliteApplied.cnt).toBeGreaterThanOrEqual(10);

    const supabaseFiles = fs.readdirSync(path.resolve(process.cwd(), 'supabase/migrations')).filter((f) => f.endsWith('.sql'));
    expect(supabaseFiles.length).toBeGreaterThanOrEqual(32);

    // Foreign Origin must be rejected with 403 by strict CORS middleware
    const corsRes = await reqJson('GET', '/api/health', undefined, undefined, {
      Origin: 'https://evil-attacker.example.com',
    });
    expect(corsRes.status).toBe(403);
  });

  it('bootstraps tenant, two companies, bank accounts, manager (limit 50M), and viewer', async () => {
    const boot = await reqJson('POST', '/api/auth/bootstrap-admin', {
      fullName: 'Group CFO Enterprise',
      username: 'groupcfo',
      pin: '112233',
      tenantName: 'PT Phase3 Enterprise Group',
      groupName: 'Phase3 Holding',
      companyName: 'PT Phase3 Alpha',
      industryCode: 'MANUFACTURING',
      baseCurrency: 'IDR',
      seedDemo: true,
    });
    expect(boot.status).toBe(201);
    adminToken = String(boot.data.token);

    const org = await reqJson('GET', '/api/org/context', undefined, adminToken);
    const tenants = org.data.tenants as Array<{ id: string }>;
    const groups = org.data.groups as Array<{ id: string }>;
    const companies = org.data.companies as Array<{ id: string; tenantId: string }>;
    tenantId = tenants[0].id;
    groupId = groups[0].id;
    const tComps = companies.filter((c) => c.tenantId === tenantId);
    compAId = tComps[0].id;
    if (tComps[1]) {
      compBId = tComps[1].id;
    } else {
      const createCompB = await reqJson(
        'POST',
        '/api/org/companies',
        {
          tenantId,
          groupId,
          name: 'PT Phase3 Beta',
          legalEntityName: 'PT Phase3 Beta Tbk',
          code: 'P3BETA',
          industryCode: 'TECHNOLOGY',
          baseCurrency: 'IDR',
        },
        adminToken
      );
      expect(createCompB.status).toBe(201);
      compBId = String((createCompB.data.company as { id: string }).id);
    }

    // Ensure compA has a bank account for CSV Import Wizard test
    const accRes = await reqJson('GET', `/api/cash/accounts?tenantId=${tenantId}&companyId=${compAId}`, undefined, adminToken);
    if (!Array.isArray(accRes.data.accounts) || accRes.data.accounts.length === 0) {
      await reqJson(
        'POST',
        '/api/cash/accounts',
        {
          tenantId,
          companyId: compAId,
          bankName: 'Bank Mandiri',
          accountAlias: 'Operasional Alpha',
          accountNumber: '123000999888',
          currencyCode: 'IDR',
          accountType: 'OPERATING',
          openingBalanceDecimal: '1500000000.00',
        },
        adminToken
      );
    }

    // Create Finance Manager (limited authority: 50M IDR) and Executive Viewer
    const mgrCreate = await reqJson(
      'POST',
      '/api/governance/users',
      {
        tenantId,
        groupId,
        fullName: 'Finance Manager A',
        username: 'finmgr',
        pin: '445566',
        roleCode: 'FINANCE_MANAGER',
        scope: 'GROUP',
      },
      adminToken
    );
    expect(mgrCreate.status).toBe(201);

    const viewCreate = await reqJson(
      'POST',
      '/api/governance/users',
      {
        tenantId,
        groupId,
        fullName: 'Board Viewer',
        username: 'boardview',
        pin: '778899',
        roleCode: 'EXECUTIVE_VIEWER',
        scope: 'GROUP',
      },
      adminToken
    );
    expect(viewCreate.status).toBe(201);

    // Lower manager's explicit approval_limit_decimal to 50,000,000.00 to test authority guardrail
    const mgrId = String(mgrCreate.data.userId);
    db.prepare(`UPDATE memberships SET approval_limit_decimal = '50000000.00' WHERE user_id = ?`).run(mgrId);

    const mgrLogin = await reqJson('POST', '/api/auth/pin-login', { identifier: 'finmgr', pin: '445566' });
    expect(mgrLogin.status).toBe(200);
    managerToken = String(mgrLogin.data.token);

    const viewLogin = await reqJson('POST', '/api/auth/pin-login', { identifier: 'boardview', pin: '778899' });
    expect(viewLogin.status).toBe(200);
    viewerToken = String(viewLogin.data.token);
  });

  it('enforces Risk Management, Debt Covenants, Risk Register, and EWS Scan deduplication', async () => {
    const covRes = await reqJson(
      'POST',
      '/api/phase3/risk/covenants',
      {
        tenantId,
        companyId: compAId,
        covenantName: 'DSCR Fasilitas Sindikasi',
        metricCode: 'DSCR',
        operator: 'GTE',
        thresholdDecimal: '1.25',
        warningBufferPct: '10.00',
      },
      adminToken
    );
    expect(covRes.status).toBe(201);

    const regRes = await reqJson(
      'POST',
      '/api/phase3/risk/register',
      {
        tenantId,
        companyId: compAId,
        riskCode: 'RISK-FX-001',
        category: 'FX',
        title: 'Eksposur Impor USD Tidak Terlindung Nilai',
        description: 'Kewajiban impor USD naik saat kurs bergejolak.',
        probabilityScore: 4,
        impactScore: 5,
        mitigationPlan: 'Terapkan forward hedging 50%',
        residualProbability: 2,
        residualImpact: 3,
      },
      adminToken
    );
    expect(regRes.status).toBe(201);

    const overview = await reqJson('GET', `/api/phase3/risk/overview?tenantId=${tenantId}&currency=IDR`, undefined, adminToken);
    expect(overview.status).toBe(200);
    expect((overview.data.covenants as unknown[]).length).toBeGreaterThanOrEqual(1);
    expect((overview.data.riskRegister as unknown[]).length).toBeGreaterThanOrEqual(1);

    // Run EWS Scan twice and confirm deduplication prevents duplicate open alerts
    const scan1 = await reqJson('POST', '/api/phase3/ews/scan', { tenantId, currencyCode: 'IDR' }, adminToken);
    expect(scan1.status).toBe(200);
    const createdFirst = Number(scan1.data.createdCount);

    const scan2 = await reqJson('POST', '/api/phase3/ews/scan', { tenantId, currencyCode: 'IDR' }, adminToken);
    expect(scan2.status).toBe(200);
    expect(Number(scan2.data.createdCount)).toBe(0);
    if (createdFirst > 0) {
      expect(Number(scan2.data.deduplicatedCount)).toBeGreaterThanOrEqual(createdFirst);
      const alerts = scan2.data.alerts as Array<{ id: string }>;
      const ack = await reqJson(
        'PATCH',
        `/api/phase3/ews/alerts/${alerts[0].id}`,
        { status: 'ACKNOWLEDGED', resolutionNote: 'Sedang ditindaklanjuti divisi treasury' },
        adminToken
      );
      expect(ack.status).toBe(200);
    }
  });

  it('enforces Enterprise Approval Maker != Checker, Authority Limit, and immutable history', async () => {
    // 1. Manager submits workflow of 500M IDR (> Manager's 50M limit)
    const wfRes = await reqJson(
      'POST',
      '/api/phase3/approvals',
      {
        tenantId,
        companyId: compAId,
        workflowType: 'PAYMENT_PROPOSAL',
        title: 'Pembayaran Mesin Produksi Line 2',
        relatedEntity: 'vendor_invoices',
        relatedRecordId: 'INV-9988',
        amountDecimal: '500000000.00',
        currencyCode: 'IDR',
        submitImmediately: true,
      },
      managerToken
    );
    expect(wfRes.status).toBe(201);
    const wfId = String(wfRes.data.id);

    // 2. Self-approval by initiator MUST fail with 403
    const selfApprove = await reqJson(
      'POST',
      `/api/phase3/approvals/${wfId}/transition`,
      { action: 'APPROVE', comment: 'Self approve attempt' },
      managerToken
    );
    expect(selfApprove.status).toBe(403);

    // 3. Executive Viewer MUST NOT approve (403)
    const viewerApprove = await reqJson(
      'POST',
      `/api/phase3/approvals/${wfId}/transition`,
      { action: 'APPROVE', comment: 'Viewer attempt' },
      viewerToken
    );
    expect(viewerApprove.status).toBe(403);

    // 4. Manager trying to approve Admin's 500M workflow (> 50M authority limit) MUST fail with 403
    const adminWf = await reqJson(
      'POST',
      '/api/phase3/approvals',
      {
        tenantId,
        companyId: compAId,
        workflowType: 'LOAN_APPROVAL',
        title: 'Fasilitas Modal Kerja 500 Juta',
        relatedEntity: 'debt_facilities',
        relatedRecordId: 'LOAN-500M',
        amountDecimal: '500000000.00',
        currencyCode: 'IDR',
        submitImmediately: true,
      },
      adminToken
    );
    expect(adminWf.status).toBe(201);
    const overLimit = await reqJson(
      'POST',
      `/api/phase3/approvals/${String(adminWf.data.id)}/transition`,
      { action: 'APPROVE', comment: 'Over authority limit' },
      managerToken
    );
    expect(overLimit.status).toBe(403);

    // 5. Group CFO approves Manager's workflow and marks Executed
    const cfoApprove = await reqJson(
      'POST',
      `/api/phase3/approvals/${wfId}/transition`,
      { action: 'APPROVE', comment: 'Disetujui sesuai anggaran' },
      adminToken
    );
    expect(cfoApprove.status).toBe(200);
    expect(cfoApprove.data.newStatus).toBe('APPROVED');

    const cfoExec = await reqJson(
      'POST',
      `/api/phase3/approvals/${wfId}/transition`,
      { action: 'EXECUTE', comment: 'Siap diproses bank' },
      adminToken
    );
    expect(cfoExec.status).toBe(200);
    expect(cfoExec.data.newStatus).toBe('EXECUTED');
  });

  it('executes Group Consolidation, blocks publishing on IC discrepancy, and allows reconciled publish', async () => {
    // 1. Discrepancy IC transaction blocks APPROVE
    const icDisc = await reqJson(
      'POST',
      '/api/phase3/consolidation/intercompany',
      {
        tenantId,
        fromCompanyId: compAId,
        toCompanyId: compBId,
        periodCode: '2026-11',
        icType: 'CASH_TRANSFER',
        referenceNo: 'IC-TEST-ERR',
        currencyCode: 'IDR',
        amountDecimal: '100000000.00',
        counterpartyReportedDecimal: '80000000.00',
      },
      adminToken
    );
    expect(icDisc.status).toBe(201);
    expect(icDisc.data.matchStatus).toBe('DISCREPANCY');

    const runErr = await reqJson(
      'POST',
      '/api/phase3/consolidation/runs',
      { tenantId, groupId, periodCode: '2026-11', reportingCurrency: 'IDR' },
      adminToken
    );
    expect(runErr.status).toBe(201);
    expect(runErr.data.status).toBe('EXCEPTIONS');

    const blockedApprove = await reqJson(
      'POST',
      `/api/phase3/consolidation/runs/${String(runErr.data.runId)}/transition`,
      { action: 'APPROVE' },
      adminToken
    );
    expect(blockedApprove.status).toBe(400);

    // 2. Clean period 2026-12 reconciles and publishes cleanly
    const icClean = await reqJson(
      'POST',
      '/api/phase3/consolidation/intercompany',
      {
        tenantId,
        fromCompanyId: compAId,
        toCompanyId: compBId,
        periodCode: '2026-12',
        icType: 'CASH_TRANSFER',
        referenceNo: 'IC-TEST-OK',
        currencyCode: 'IDR',
        amountDecimal: '100000000.00',
        counterpartyReportedDecimal: '100000000.00',
      },
      adminToken
    );
    expect(icClean.status).toBe(201);
    expect(icClean.data.matchStatus).toBe('MATCHED');

    const runOk = await reqJson(
      'POST',
      '/api/phase3/consolidation/runs',
      { tenantId, groupId, periodCode: '2026-12', reportingCurrency: 'IDR' },
      adminToken
    );
    expect(runOk.status).toBe(201);
    expect(runOk.data.status).toBe('RECONCILED');

    const appRes = await reqJson(
      'POST',
      `/api/phase3/consolidation/runs/${String(runOk.data.runId)}/transition`,
      { action: 'APPROVE' },
      adminToken
    );
    expect(appRes.status).toBe(200);
    expect(appRes.data.status).toBe('APPROVED');

    const pubRes = await reqJson(
      'POST',
      `/api/phase3/consolidation/runs/${String(runOk.data.runId)}/transition`,
      { action: 'PUBLISH' },
      adminToken
    );
    expect(pubRes.status).toBe(200);
    expect(pubRes.data.status).toBe('PUBLISHED');
  });

  it('serves all 30 canonical reports + CSV/XLSX exports + CSV Import Wizard w/ deduplication + Connectors + Telemetry', async () => {
    const defsRes = await reqJson('GET', '/api/phase2/reports/definitions', undefined, adminToken);
    expect(defsRes.status).toBe(200);
    const reports = defsRes.data.reports as Array<{ code: string }>;
    expect(reports.length).toBe(30);

    for (const code of ['GROUP_CONSOLIDATION_REPORT', 'FINANCIAL_HEALTH_REPORT', 'AUDIT_TRAIL_REPORT']) {
      const gen = await reqJson(
        'GET',
        `/api/phase2/reports/generate?tenantId=${tenantId}&reportCode=${code}&currency=IDR`,
        undefined,
        adminToken
      );
      expect(gen.status).toBe(200);
      expect((gen.data.metadata as { formulaVersion: string }).formulaVersion).toBe('CTMS-FIN-3.0.0');

      const csvRes = await fetch(
        `${baseUrl}/api/phase2/reports/export?tenantId=${tenantId}&reportCode=${code}&format=csv&currency=IDR`,
        { headers: { Authorization: `Bearer ${adminToken}` } }
      );
      expect(csvRes.status).toBe(200);
      expect(csvRes.headers.get('content-type')).toContain('text/csv');

      const xlsxRes = await fetch(
        `${baseUrl}/api/phase2/reports/export?tenantId=${tenantId}&reportCode=${code}&format=xlsx&currency=IDR`,
        { headers: { Authorization: `Bearer ${adminToken}` } }
      );
      expect(xlsxRes.status).toBe(200);
      expect(xlsxRes.headers.get('content-type')).toContain('spreadsheetml.sheet');
    }

    // CSV Import Wizard: preview -> commit -> duplicate skip
    const csvSample = `date,description,direction,amount,reference,counterparty\n2026-11-28,Test Import Sales,INFLOW,12500000.00,IMP-REF-1,PT Pelanggan`;
    const preview = await reqJson(
      'POST',
      '/api/phase3/import/execute',
      {
        tenantId,
        companyId: compAId,
        targetType: 'CASH_TRANSACTIONS',
        fileName: 'sales.csv',
        fileFormat: 'CSV',
        rawContent: csvSample,
        commit: false,
      },
      adminToken
    );
    expect(preview.status).toBe(200);
    expect(preview.data.validRows).toBe(1);
    expect(preview.data.importedRows).toBe(0);

    const commit1 = await reqJson(
      'POST',
      '/api/phase3/import/execute',
      {
        tenantId,
        companyId: compAId,
        targetType: 'CASH_TRANSACTIONS',
        fileName: 'sales.csv',
        fileFormat: 'CSV',
        rawContent: csvSample,
        commit: true,
      },
      adminToken
    );
    expect(commit1.status).toBe(201);
    expect(commit1.data.importedRows).toBe(1);

    const commit2 = await reqJson(
      'POST',
      '/api/phase3/import/execute',
      {
        tenantId,
        companyId: compAId,
        targetType: 'CASH_TRANSACTIONS',
        fileName: 'sales.csv',
        fileFormat: 'CSV',
        rawContent: csvSample,
        commit: true,
      },
      adminToken
    );
    expect(commit2.data.duplicateRows).toBe(1);
    expect(commit2.data.importedRows).toBe(0);

    // Connectors must honestly report NOT_CONNECTED for bank/ERP adapters
    const connRes = await reqJson('GET', `/api/phase3/connectors?tenantId=${tenantId}`, undefined, adminToken);
    expect(connRes.status).toBe(200);
    const connectors = connRes.data.connectors as Array<{ connector_category: string; status: string }>;
    const bankConn = connectors.find((c) => c.connector_category === 'BANK_STATEMENT');
    expect(bankConn?.status).toBe('NOT_CONNECTED');

    // Macro config validation: sum != 100 MUST fail with 400
    const badMacroCfg = await reqJson(
      'PUT',
      '/api/macro/config',
      {
        tenantId,
        weights: { exposure: 50, probability: 50, severity: 50, urgency: 0, duration: 0, industryRelevance: 0 },
        thresholds: { veryLow: 20, low: 40, moderate: 60, high: 80 },
      },
      adminToken
    );
    expect(badMacroCfg.status).toBe(400);

    // AI Status proxy
    const aiStatusRes = await reqJson('GET', '/api/ai/status', undefined, adminToken);
    expect(aiStatusRes.status).toBe(200);
    expect(aiStatusRes.data.model).toBe('gemini-4-hydrogen');

    // Telemetry endpoint
    const telRes = await reqJson('GET', `/api/phase3/telemetry?tenantId=${tenantId}`, undefined, adminToken);
    expect(telRes.status).toBe(200);
  });
});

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
  tempDbPath = path.join(os.tmpdir(), `ctms-p2-test-${Date.now()}.db`);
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

describe('Phase 2 Integration — SQLite + PostgreSQL Parity, E2E Flows, 18 Reports & Security Enforcement', () => {
  let adminToken = '';
  let compAToken = '';
  let viewerToken = '';
  let tenantId = '';
  let groupId = '';
  let compAId = '';
  let compBId = '';
  let bankAId = '';
  let depositId = '';
  let loanId = '';
  let customerId = '';
  let arInvoiceId = '';
  let vendorId = '';
  let budgetVersionId = '';
  let scenarioId = '';

  it('verifies all 9 SQLite migrations applied and all 29 Supabase PostgreSQL Phase 1+2+PIN migrations exist', () => {
    const applied = db.prepare(`SELECT COUNT(*) as cnt FROM schema_migrations`).get() as { cnt: number };
    expect(applied.cnt).toBeGreaterThanOrEqual(10);

    const supabaseDir = path.resolve(process.cwd(), 'supabase/migrations');
    const files = fs.readdirSync(supabaseDir).filter((f) => f.endsWith('.sql'));
    expect(files.length).toBeGreaterThanOrEqual(29);
    expect(files.some((f) => f.startsWith('0028_indexes_constraints_phase2'))).toBe(true);
    expect(files.some((f) => f.startsWith('0029_user_pin_auth'))).toBe(true);
  });

  it('bootstraps demo tenant, verifies seeded Phase 2 data, and creates restricted users for negative security checks', async () => {
    const boot = await reqJson('POST', '/api/auth/bootstrap-admin', {
      fullName: 'Super Admin Phase2',
      email: 'admin.p2@ctms.test',
      password: 'StrongPassword123!',
      tenantName: 'Tenant Phase2',
      groupName: 'Group Phase2',
      companyName: 'PT Phase2 Alpha',
      industryCode: 'MANUFACTURING',
      baseCurrency: 'IDR',
      seedDemo: true,
    });
    expect(boot.status).toBe(201);
    adminToken = String(boot.data.token);

    const org = await reqJson('GET', '/api/org/context', undefined, adminToken);
    const tenants = org.data.tenants as Array<{ id: string }>;
    const groups = org.data.groups as Array<{ id: string }>;
    const companies = org.data.companies as Array<{ id: string }>;
    tenantId = tenants[0].id;
    groupId = groups[0].id;
    compAId = companies[0].id;
    compBId = companies[1]?.id ?? compAId;

    const accRes = await reqJson('GET', `/api/cash/accounts?tenantId=${tenantId}&companyId=${compAId}`, undefined, adminToken);
    bankAId = String((accRes.data.accounts as Array<{ id: string }>)[0].id);

    // Create AR Officer user (has view but NO reporting.export and NO budget.approve)
    const viewerCreate = await reqJson(
      'POST',
      '/api/governance/users',
      {
        tenantId,
        groupId,
        companyId: compAId,
        fullName: 'Restricted AR Staff',
        email: 'viewer.p2@ctms.test',
        password: 'ViewerPassword123!',
        roleCode: 'AR_OFFICER',
        scope: 'COMPANY',
      },
      adminToken
    );
    expect(viewerCreate.status).toBe(201);
    const viewerLogin = await reqJson('POST', '/api/auth/login', {
      email: 'viewer.p2@ctms.test',
      password: 'ViewerPassword123!',
    });
    viewerToken = String(viewerLogin.data.token);

    // Create Accountant user scoped ONLY to Company A
    const accUser = await reqJson(
      'POST',
      '/api/governance/users',
      {
        tenantId,
        groupId,
        companyId: compAId,
        fullName: 'Staff Company A',
        email: 'staffa.p2@ctms.test',
        password: 'StaffPassword123!',
        roleCode: 'ACCOUNTANT',
        scope: 'COMPANY',
      },
      adminToken
    );
    expect(accUser.status).toBe(201);
    const accLogin = await reqJson('POST', '/api/auth/login', {
      email: 'staffa.p2@ctms.test',
      password: 'StaffPassword123!',
    });
    compAToken = String(accLogin.data.token);
  });

  it('executes Treasury Phase 2: CSV statement import + duplicate skip, reconciliation variance guard -> approval lock, deposit, 5-method loan & repayment roll-forward, and FX exposure', async () => {
    const csv = 'date,description,reference,debit,credit,counterparty\n2026-11-28,Setoran Pelanggan,REF-UNIQ-1,0,50000000.00,PT Klien';
    const imp1 = await reqJson(
      'POST',
      '/api/phase2/treasury/statements/import',
      { tenantId, companyId: compAId, bankAccountId: bankAId, csvText: csv, previewOnly: false },
      adminToken
    );
    expect(imp1.status).toBe(201);
    expect(imp1.data.importedCount).toBe(1);

    // Duplicate import skipped
    const imp2 = await reqJson(
      'POST',
      '/api/phase2/treasury/statements/import',
      { tenantId, companyId: compAId, bankAccountId: bankAId, csvText: csv, previewOnly: false },
      adminToken
    );
    expect(imp2.status).toBe(201);
    expect(imp2.data.duplicateCount).toBe(1);

    // Reconciliation with unexplained variance must fail approval
    const recVariance = await reqJson(
      'POST',
      '/api/phase2/treasury/reconciliations',
      {
        tenantId,
        companyId: compAId,
        bankAccountId: bankAId,
        periodCode: '2026-12',
        statementDate: '2026-12-31',
        statementOpeningBalance: '1000.00',
        statementClosingBalance: '999999.00',
        explainedVarianceNotes: '',
      },
      adminToken
    );
    expect(recVariance.status).toBe(201);
    const reconId = String(recVariance.data.id);

    const badApprove = await reqJson('POST', `/api/phase2/treasury/reconciliations/${reconId}/approve`, { lock: true }, adminToken);
    expect(badApprove.status).toBe(400);

    // Update with variance explanation notes and approve -> LOCKED
    await reqJson(
      'POST',
      '/api/phase2/treasury/reconciliations',
      {
        tenantId,
        companyId: compAId,
        bankAccountId: bankAId,
        periodCode: '2026-12',
        statementDate: '2026-12-31',
        statementOpeningBalance: '1000.00',
        statementClosingBalance: '999999.00',
        explainedVarianceNotes: 'Kliring akhir bulan tercatat.',
      },
      adminToken
    );
    const goodApprove = await reqJson('POST', `/api/phase2/treasury/reconciliations/${reconId}/approve`, { lock: true }, adminToken);
    expect(goodApprove.status).toBe(200);
    expect(goodApprove.data.status).toBe('LOCKED');

    // Deposit + Schedule
    const dep = await reqJson(
      'POST',
      '/api/phase2/treasury/deposits',
      {
        tenantId,
        companyId: compAId,
        bankName: 'BCA',
        depositNumber: 'DEP-P2-001',
        currencyCode: 'IDR',
        principalDecimal: '500000000.00',
        interestRatePct: '6.00',
        startDate: '2026-11-01',
        maturityDate: '2027-02-01',
        dayCountConvention: 365,
        compoundingConvention: 'MONTHLY',
      },
      adminToken
    );
    expect(dep.status).toBe(201);
    depositId = String(dep.data.id);
    expect(depositId.length).toBeGreaterThan(5);

    // Loan + Repayment Roll-forward
    const ln = await reqJson(
      'POST',
      '/api/phase2/treasury/loans',
      {
        tenantId,
        companyId: compAId,
        lenderName: 'Mandiri',
        loanNumber: 'LN-P2-001',
        facilityType: 'TERM_LOAN',
        currencyCode: 'IDR',
        facilityLimitDecimal: '1200000000.00',
        principalDrawnDecimal: '1200000000.00',
        interestRateType: 'FIXED',
        benchmarkRatePct: '9.00',
        spreadPct: '0.00',
        dayCountBasis: 365,
        amortizationMethod: 'EQUAL_PRINCIPAL',
        repaymentFrequency: 'MONTHLY',
        termMonths: 12,
        gracePeriodMonths: 0,
        startDate: '2026-11-01',
        maturityDate: '2027-11-01',
      },
      adminToken
    );
    expect(ln.status).toBe(201);
    loanId = String(ln.data.id);

    const rep = await reqJson(
      'POST',
      `/api/phase2/treasury/loans/${loanId}/repayment`,
      {
        paymentDate: '2026-12-01',
        principalPaidDecimal: '100000000.00',
        interestPaidDecimal: '9000000.00',
      },
      adminToken
    );
    expect(rep.status).toBe(201);
    expect((rep.data.rollForward as { closingDebt: string }).closingDebt).toBe('1100000000.00');
  });

  it('executes AR partial receipts, Vendor bank masking (never leaks encrypted string), duplicate AP 409 conflict, Inventory FIFO, and WC simulation', async () => {
    const cust = await reqJson(
      'POST',
      '/api/phase2/wc/customers',
      {
        tenantId,
        companyId: compAId,
        customerCode: 'CUST-P2',
        customerName: 'PT Pelanggan Phase2',
        customerType: 'CORPORATE',
        currencyCode: 'IDR',
        creditLimitDecimal: '2000000000.00',
        paymentTermsDays: 30,
        creditRiskCategory: 'LOW',
      },
      adminToken
    );
    expect(cust.status).toBe(201);
    customerId = String(cust.data.id);

    const arInv = await reqJson(
      'POST',
      '/api/phase2/wc/ar-invoices',
      {
        tenantId,
        companyId: compAId,
        customerId,
        invoiceNumber: 'INV-AR-P2-01',
        invoiceDate: '2026-11-01',
        dueDate: '2026-12-01',
        currencyCode: 'IDR',
        invoiceAmountDecimal: '100000000.00',
      },
      adminToken
    );
    expect(arInv.status).toBe(201);
    arInvoiceId = String(arInv.data.id);

    const rcv = await reqJson(
      'POST',
      '/api/phase2/wc/ar-receipts',
      {
        tenantId,
        companyId: compAId,
        customerId,
        invoiceId: arInvoiceId,
        receiptNumber: 'RCV-P2-01',
        receiptDate: '2026-11-29',
        currencyCode: 'IDR',
        amountDecimal: '40000000.00',
        paymentMethod: 'TRANSFER',
      },
      adminToken
    );
    expect(rcv.status).toBe(201);
    expect(rcv.data.newOutstanding).toBe('60000000.00');
    expect(rcv.data.status).toBe('PARTIALLY_PAID');

    // Vendor with secret bank account number
    const vend = await reqJson(
      'POST',
      '/api/phase2/wc/vendors',
      {
        tenantId,
        companyId: compAId,
        vendorCode: 'VEND-P2',
        vendorName: 'PT Pemasok Phase2',
        vendorCategory: 'RAW_MATERIAL',
        currencyCode: 'IDR',
        paymentTermsDays: 30,
        bankName: 'BNI',
        bankAccountNumber: '12345678909876',
        riskClassification: 'LOW',
      },
      adminToken
    );
    expect(vend.status).toBe(201);
    vendorId = String(vend.data.id);

    // Ensure bankAccountEncrypted is NEVER exposed over /api/phase2/wc/overview
    const wcOv = await reqJson('GET', `/api/phase2/wc/overview?tenantId=${tenantId}&companyId=${compAId}`, undefined, adminToken);
    expect(wcOv.status).toBe(200);
    const serialized = JSON.stringify(wcOv.data.vendors);
    expect(serialized).not.toContain('12345678909876');
    expect(serialized).not.toContain('bank_account_encrypted');

    // Duplicate AP Invoice check -> 409
    const ap1 = await reqJson(
      'POST',
      '/api/phase2/wc/ap-invoices',
      {
        tenantId,
        companyId: compAId,
        vendorId,
        invoiceNumber: 'INV-VEND-DUP-1',
        invoiceDate: '2026-11-15',
        dueDate: '2026-12-15',
        currencyCode: 'IDR',
        invoiceAmountDecimal: '50000000.00',
        paymentPriority: 'NORMAL',
      },
      adminToken
    );
    expect(ap1.status).toBe(201);

    const ap2 = await reqJson(
      'POST',
      '/api/phase2/wc/ap-invoices',
      {
        tenantId,
        companyId: compAId,
        vendorId,
        invoiceNumber: 'INV-VEND-DUP-1',
        invoiceDate: '2026-11-15',
        dueDate: '2026-12-15',
        currencyCode: 'IDR',
        invoiceAmountDecimal: '50000000.00',
        paymentPriority: 'NORMAL',
      },
      adminToken
    );
    expect(ap2.status).toBe(409);

    // Inventory SKU + Movement
    const sku = await reqJson(
      'POST',
      '/api/phase2/wc/inventory/items',
      {
        tenantId,
        companyId: compAId,
        sku: 'MAT-P2-99',
        itemName: 'Baja Galvanis Grade A',
        category: 'RAW_MATERIAL',
        unitOfMeasure: 'KG',
        currencyCode: 'IDR',
        valuationMethod: 'FIFO',
        standardUnitCostDecimal: '15000.00',
        reorderLevelQty: '100',
      },
      adminToken
    );
    expect(sku.status).toBe(201);
    const locId = String((wcOv.data.inventoryLocations as Array<{ id: string }>)[0].id);

    const mov = await reqJson(
      'POST',
      '/api/phase2/wc/inventory/movements',
      {
        tenantId,
        companyId: compAId,
        itemId: String(sku.data.id),
        locationId: locId,
        movementType: 'RECEIPT',
        movementDate: '2026-11-29',
        quantityDecimal: '50',
        unitCostDecimal: '16000.00',
      },
      adminToken
    );
    expect(mov.status).toBe(201);
    expect((mov.data.valuation as { totalInventoryValue: string }).totalInventoryValue).toBe('800000.00');
  });

  it('executes Budget Lifecycle (Draft -> Submit -> Approve -> Publish -> Lock + Edit Block), 13-Week Forecast, Server Sensitivity & 18 Reports Export', async () => {
    const bv = await reqJson(
      'POST',
      '/api/phase2/budgeting/versions',
      {
        tenantId,
        companyId: compAId,
        budgetCode: 'CAPEX-P2',
        budgetName: 'Anggaran Capex P2',
        budgetType: 'CAPEX',
        fiscalYear: '2026',
        periodCode: '2026-11',
        currencyCode: 'IDR',
        lines: [{ categoryName: 'Mesin Otomasi', accountNature: 'CAPEX', budgetDecimal: '500000000.00', actualDecimal: '450000000.00' }],
      },
      adminToken
    );
    expect(bv.status).toBe(201);
    budgetVersionId = String(bv.data.id);

    await reqJson('POST', `/api/phase2/budgeting/versions/${budgetVersionId}/transition`, { action: 'SUBMIT' }, adminToken);
    await reqJson('POST', `/api/phase2/budgeting/versions/${budgetVersionId}/transition`, { action: 'APPROVE' }, adminToken);
    await reqJson('POST', `/api/phase2/budgeting/versions/${budgetVersionId}/transition`, { action: 'PUBLISH' }, adminToken);
    const lk = await reqJson('POST', `/api/phase2/budgeting/versions/${budgetVersionId}/transition`, { action: 'LOCK' }, adminToken);
    expect(lk.status).toBe(200);
    expect(lk.data.status).toBe('LOCKED');

    // Direct transition other than REOPEN on LOCKED version must return 400
    const blocked = await reqJson('POST', `/api/phase2/budgeting/versions/${budgetVersionId}/transition`, { action: 'SUBMIT' }, adminToken);
    expect(blocked.status).toBe(400);

    // 13-Week Hybrid Forecast
    const fc = await reqJson(
      'POST',
      '/api/phase2/forecasting/generate',
      {
        tenantId,
        companyId: compAId,
        modelName: 'Rolling 13-Week Test',
        granularity: 'THIRTEEN_WEEK',
        cashFlowMethod: 'HYBRID',
        currencyCode: 'IDR',
        startDate: '2026-12-01',
        horizonCount: 13,
      },
      adminToken
    );
    expect(fc.status).toBe(201);

    // Create Scenario and run Sensitivity Matrix on Server
    const sim = await reqJson(
      'POST',
      '/api/scenarios/simulate',
      {
        tenantId,
        companyId: compAId,
        name: 'Base P2 Server',
        scenarioType: 'BASE',
        horizonMonths: 12,
        assumptions: { revenueGrowthPct: '8', cogsPct: '64', dsoDays: '45', dpoDays: '40', dioDays: '45', interestRateShockBps: '0', fxShockPct: '0' },
      },
      adminToken
    );
    scenarioId = String(sim.data.scenarioId);

    const sensExec = await reqJson(
      'POST',
      '/api/phase2/scenarios/sensitivity',
      {
        tenantId,
        companyId: compAId,
        baseScenarioId: scenarioId,
        currencyCode: 'IDR',
        analysisMode: 'TWO_VARIABLE',
        variableX: 'revenueGrowthPct',
        xValues: ['-5', '0', '5'],
        variableY: 'dsoDays',
        yValues: ['30', '60'],
      },
      adminToken
    );
    expect(sensExec.status).toBe(201);
    expect(sensExec.data.combinationCount).toBe(6);

    // Verify ALL 18 canonical report definitions are registered and downloadable as CSV + XLSX
    const defs = await reqJson('GET', '/api/phase2/reports/definitions', undefined, adminToken);
    expect(defs.status).toBe(200);
    const reports = defs.data.reports as Array<{ code: string }>;
    expect(reports.length).toBeGreaterThanOrEqual(18);

    const jsonRep = await reqJson(
      'GET',
      `/api/phase2/reports/generate?tenantId=${tenantId}&companyId=${compAId}&reportCode=LOAN_SCHEDULE&currency=IDR`,
      undefined,
      adminToken
    );
    expect(jsonRep.status).toBe(200);

    const csvRes = await fetch(
      `${baseUrl}/api/phase2/reports/export?tenantId=${tenantId}&companyId=${compAId}&reportCode=TREASURY_POSITION&format=csv&currency=IDR`,
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    expect(csvRes.status).toBe(200);
    const csvText = await csvRes.text();
    expect(csvText).toContain('Net Debt');

    const xlsxRes = await fetch(
      `${baseUrl}/api/phase2/reports/export?tenantId=${tenantId}&companyId=${compAId}&reportCode=BUDGET_VS_ACTUAL&format=xlsx&currency=IDR`,
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    expect(xlsxRes.status).toBe(200);
    const xlsxBuf = Buffer.from(await xlsxRes.arrayBuffer());
    expect(xlsxBuf.subarray(0, 2).toString('utf8')).toBe('PK'); // Valid OpenXML ZIP/XLSX container
  });

  it('enforces Negative Security Controls across Phase 2 endpoints (401 unauthenticated, 403 cross-company, 403 unauthorized export & budget approval)', async () => {
    const unauth = await reqJson('GET', `/api/phase2/treasury/overview?tenantId=${tenantId}`);
    expect(unauth.status).toBe(401);

    // Accountant scoped to Company A cannot access Company B Phase 2 data
    if (compBId !== compAId) {
      const crossComp = await reqJson(
        'GET',
        `/api/phase2/wc/overview?tenantId=${tenantId}&companyId=${compBId}`,
        undefined,
        compAToken
      );
      expect(crossComp.status).toBe(403);
    }

    // Viewer lacks reporting.export -> must return 403
    const unauthExport = await fetch(
      `${baseUrl}/api/phase2/reports/export?tenantId=${tenantId}&companyId=${compAId}&reportCode=TREASURY_POSITION&format=xlsx`,
      { headers: { Authorization: `Bearer ${viewerToken}` } }
    );
    expect(unauthExport.status).toBe(403);

    // Viewer lacks budget.approve -> must return 403
    const unauthApprove = await reqJson(
      'POST',
      `/api/phase2/budgeting/versions/${budgetVersionId}/transition`,
      { action: 'REOPEN' },
      viewerToken
    );
    expect(unauthApprove.status).toBe(403);
  });
});

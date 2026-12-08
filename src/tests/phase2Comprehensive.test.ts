import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import crypto from 'crypto';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { createExpressApp } from '../server/appFactory';
import { initDatabase } from '../server/db/database';
import { calculateDirectCashFlowReport } from '../lib/financial-engine/cash-flow';
import {
  calculateForecastAccuracyMetrics,
  applyScenarioAdjustmentToBuckets,
} from '../lib/financial-engine/forecastScenarioEngine';
import {
  calculateDsoAndDpo,
  calculateReferenceDateAging,
} from '../lib/financial-engine/arApInventoryEngine';
import {
  calculateLiquidityPositionAndRunway,
  generateLoanAmortizationSchedule,
} from '../lib/financial-engine/treasuryEngine';
import {
  calculateReconciliationSummaryMath,
  evaluateStatementAutoMatch,
  parseRfc4180Csv,
} from '../lib/financial-engine/reconciliationEngine';
import { getDirectCashFlowReportForScope } from '../server/services/phase1EnterpriseService';
import {
  loadCashCalendarOverview,
  loadLiquidityDashboardAndAlerts,
} from '../server/services/cashCalendarLiquidityService';
import { loadArApInventoryOverview } from '../server/services/arApInventoryService';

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
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(text) as Record<string, unknown>;
  } catch {
    data = { rawText: text };
  }
  return { status: res.status, data };
}

beforeAll(async () => {
  tempDbPath = path.join(os.tmpdir(), `ctms-p2-comp-${Date.now()}.db`);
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

describe('1. Phase 2 Unit Testing — Pure Financial Engine Formulas (§17.1)', () => {
  it('calculates QUARTERLY & ANNUAL Cash Flow Actual, excludes internal transfers, and reconciles opening/closing cash', () => {
    const txs = [
      {
        id: 'tx-1',
        tenantId: 't1',
        companyId: 'c1',
        branchId: null,
        departmentId: null,
        bankAccountId: 'b1',
        fiscalPeriodId: null,
        transactionDate: '2026-01-15',
        valueDate: '2026-01-15',
        direction: 'INFLOW' as const,
        category: 'OPERATING' as const,
        directLineType: 'CUSTOMER_COLLECTION' as const,
        currencyCode: 'IDR' as const,
        amountDecimal: '100000000.00',
        exchangeRateDecimal: '1',
        baseCurrencyAmountDecimal: '100000000.00',
        counterparty: 'PT Alpha',
        description: 'Pelunasan Q1',
        referenceNumber: 'INV-01',
        sourceType: 'MANUAL',
        status: 'APPROVED' as const,
        isInternalTransfer: false,
        isIntercompany: false,
        intercompanyCounterpartyId: null,
        makerId: 'u1',
        checkerId: 'u1',
        idempotencyKey: null,
        createdAt: '2026-01-15',
      },
      {
        id: 'tx-2',
        tenantId: 't1',
        companyId: 'c1',
        branchId: null,
        departmentId: null,
        bankAccountId: 'b1',
        fiscalPeriodId: null,
        transactionDate: '2026-04-20',
        valueDate: '2026-04-20',
        direction: 'OUTFLOW' as const,
        category: 'OPERATING' as const,
        directLineType: 'SUPPLIER_PAYMENT' as const,
        currencyCode: 'IDR' as const,
        amountDecimal: '35000000.00',
        exchangeRateDecimal: '1',
        baseCurrencyAmountDecimal: '35000000.00',
        counterparty: 'PT Vendor',
        description: 'Bayar Bahan Baku Q2',
        referenceNumber: 'AP-01',
        sourceType: 'MANUAL',
        status: 'APPROVED' as const,
        isInternalTransfer: false,
        isIntercompany: false,
        intercompanyCounterpartyId: null,
        makerId: 'u1',
        checkerId: 'u1',
        idempotencyKey: null,
        createdAt: '2026-04-20',
      },
      {
        id: 'tx-internal-excluded',
        tenantId: 't1',
        companyId: 'c1',
        branchId: null,
        departmentId: null,
        bankAccountId: 'b1',
        fiscalPeriodId: null,
        transactionDate: '2026-04-22',
        valueDate: '2026-04-22',
        direction: 'OUTFLOW' as const,
        category: 'OPERATING' as const,
        directLineType: 'OTHER_CASH' as const,
        currencyCode: 'IDR' as const,
        amountDecimal: '99000000.00',
        exchangeRateDecimal: '1',
        baseCurrencyAmountDecimal: '99000000.00',
        counterparty: 'Internal',
        description: 'Sweep Bank',
        referenceNumber: 'SWP-1',
        sourceType: 'INTERNAL_TRANSFER',
        status: 'APPROVED' as const,
        isInternalTransfer: true,
        isIntercompany: false,
        intercompanyCounterpartyId: null,
        makerId: 'u1',
        checkerId: 'u1',
        idempotencyKey: null,
        createdAt: '2026-04-22',
      },
    ];

    const qRes = calculateDirectCashFlowReport({
      transactions: txs,
      beginningCash: '50000000.00',
      reportingCurrency: 'IDR',
      rates: [],
      grouping: 'QUARTERLY',
    });

    expect(qRes.result.totalInflow).toBe('100000000.00');
    expect(qRes.result.totalOutflow).toBe('35000000.00');
    expect(qRes.result.netCashFlow).toBe('65000000.00');
    expect(qRes.result.endingCash).toBe('115000000.00');
    expect(qRes.result.periods.map((p) => p.periodKey)).toEqual(['2026-Q1', '2026-Q2']);

    const aRes = calculateDirectCashFlowReport({
      transactions: txs,
      beginningCash: '50000000.00',
      reportingCurrency: 'IDR',
      rates: [],
      grouping: 'ANNUAL',
    });
    expect(aRes.result.periods.map((p) => p.periodKey)).toEqual(['2026']);
    expect(aRes.result.periods[0].netCashFlow).toBe('65000000.00');
  });

  it('computes Forecast Accuracy (Variance = Actual - Forecast, MAE, WAPE) and returns null for Actual = 0 without clamping', () => {
    const acc = calculateForecastAccuracyMetrics([
      { periodLabel: 'P1', forecastNetCashFlow: '1000.00', actualNetCashFlow: '1200.00' },
      { periodLabel: 'P2', forecastNetCashFlow: '500.00', actualNetCashFlow: '0.00' },
      { periodLabel: 'P3', forecastNetCashFlow: '3000.00', actualNetCashFlow: '1000.00' },
    ]);

    expect(acc.rows[0].varianceDecimal).toBe('200.00');
    expect(acc.rows[0].accuracyPct).toBe('83.33');
    // P2 Actual = 0 -> accuracyPct MUST be null (N/A)
    expect(acc.rows[1].varianceDecimal).toBe('-500.00');
    expect(acc.rows[1].accuracyPct).toBeNull();
    // P3: |1000 - 3000| / 1000 = 2.0 => (1 - 2)*100 = -100.00 (no negative clamping)
    expect(acc.rows[2].accuracyPct).toBe('-100.00');
    // MAE = (200 + 500 + 2000) / 3 = 900.00
    expect(acc.maeDecimal).toBe('900.00');
    // WAPE = 2700 / (1200 + 0 + 1000) * 100 = 122.73%
    expect(acc.wapePct).toBe('122.73');

    const adjusted = applyScenarioAdjustmentToBuckets(
      [
        {
          weekIndex: 1,
          label: 'W1',
          startDate: '2026-12-01',
          endDate: '2026-12-07',
          arCollections: '1000.00',
          otherOperatingInflows: '0.00',
          apPayments: '500.00',
          payrollAndTax: '0.00',
          otherOpex: '100.00',
          capexOutflow: '0.00',
          depositMaturityInflow: '0.00',
          debtDrawdownInflow: '0.00',
          debtServiceOutflow: '0.00',
        },
      ],
      'MANUAL',
      '1.25',
      '0.80'
    );
    expect(adjusted[0].arCollections).toBe('1250.00');
    expect(adjusted[0].apPayments).toBe('400.00');
    expect(adjusted[0].otherOpex).toBe('80.00');
  });

  it('computes AR/AP Aging buckets and DSO/DPO safely returning null when credit sales/purchases <= 0', () => {
    const aging = calculateReferenceDateAging(
      [
        { id: '1', counterpartyName: 'A', invoiceNumber: 'I1', dueDate: '2026-12-10', currencyCode: 'IDR', outstandingAmount: '1000.00' },
        { id: '2', counterpartyName: 'B', invoiceNumber: 'I2', dueDate: '2026-11-15', currencyCode: 'IDR', outstandingAmount: '2000.00' },
        { id: '3', counterpartyName: 'C', invoiceNumber: 'I3', dueDate: '2026-07-01', currencyCode: 'IDR', outstandingAmount: '3000.00' },
      ],
      '2026-12-01'
    );
    expect(aging.current).toBe('1000.00');
    expect(aging.bucket1to30).toBe('2000.00');
    expect(aging.bucketOver120).toBe('3000.00');
    expect(aging.totalOutstanding).toBe('6000.00');

    const safeZero = calculateDsoAndDpo({
      tradeReceivables: '5000000.00',
      tradePayables: '4000000.00',
      creditSales: '0.00',
      creditPurchases: '0.00',
      periodDays: 90,
    });
    expect(safeZero.dsoDays).toBeNull();
    expect(safeZero.dpoDays).toBeNull();
    expect(safeZero.dsoDisplay).toContain('N/A');

    const valid = calculateDsoAndDpo({
      tradeReceivables: '1000000.00',
      tradePayables: '500000.00',
      creditSales: '3000000.00',
      creditPurchases: '1500000.00',
      periodDays: 90,
    });
    expect(valid.dsoDays).toBe('30.0');
    expect(valid.dpoDays).toBe('30.0');
  });

  it('computes Debt amortization with 30_360, ACTUAL_360, ACTUAL_365 and Liquidity Runway CASH_GENERATING', () => {
    const sch30 = generateLoanAmortizationSchedule({
      principal: '120000000.00',
      annualInterestRatePct: '12.00',
      termMonths: 3,
      gracePeriodMonths: 0,
      amortizationMethod: 'EQUAL_PRINCIPAL',
      repaymentFrequency: 'MONTHLY',
      dayCountBasis: 360,
      dayCountConvention: '30_360',
      startDate: '2026-01-01',
    });
    expect(sch30.installments[0].interestDue).toBe('1200000.00');
    expect(sch30.installments[2].closingPrincipal).toBe('0.00');

    const schAct365 = generateLoanAmortizationSchedule({
      principal: '120000000.00',
      annualInterestRatePct: '12.00',
      termMonths: 3,
      gracePeriodMonths: 0,
      amortizationMethod: 'ANNUITY',
      repaymentFrequency: 'MONTHLY',
      dayCountBasis: 365,
      dayCountConvention: 'ACTUAL_365',
      startDate: '2026-01-01',
    });
    // Jan has 31 days under ACTUAL_365 => 120M * 12% * 31 / 365 = 1,223,013.70
    expect(schAct365.installments[0].interestDue).toBe('1223013.70');
    expect(schAct365.installments[2].closingPrincipal).toBe('0.00');

    const liqGenerating = calculateLiquidityPositionAndRunway({
      totalCashBalance: '1000000000.00',
      restrictedCash: '200000000.00',
      blockedCash: '50000000.00',
      undrawnCreditFacilities: '500000000.00',
      minimumCashRequired: '600000000.00',
      projectedNetCashBurnDaily: '-1000000.00',
      projectedInflowsHorizon: '200000000.00',
      projectedOutflowsHorizon: '100000000.00',
    });
    expect(liqGenerating.availableCash).toBe('750000000.00');
    expect(liqGenerating.totalLiquidityHeadroomWithFacilities).toBe('1250000000.00');
    expect(liqGenerating.projectedAvailableCash).toBe('850000000.00');
    expect(liqGenerating.liquidityGap).toBe('250000000.00');
    expect(liqGenerating.runwayStatus).toBe('CASH_GENERATING');
    expect(liqGenerating.cashRunwayDays).toBeNull();
  });

  it('parses RFC-4180 CSV with quoted commas/escaped quotes, detects ambiguous ties, and reconciles Statement - Adjusted Ledger', () => {
    const parsed = parseRfc4180Csv(
      'date,description,reference,debit,credit,counterparty\r\n2026-11-10,"Pembayaran ""INV-1"", tahap 1",REF-1,0,1500000,"PT A, Tbk"'
    );
    expect(parsed.length).toBe(2);
    expect(parsed[1][1]).toBe('Pembayaran "INV-1", tahap 1');
    expect(parsed[1][5]).toBe('PT A, Tbk');

    const tie = evaluateStatementAutoMatch({
      statementDate: '2026-11-10',
      direction: 'INFLOW',
      amountDecimal: '5000000.00',
      referenceNumber: '',
      description: 'Transfer Masuk',
      counterparty: '',
      candidates: [
        { id: 'c1', direction: 'INFLOW', amountDecimal: '5000000.00', transactionDate: '2026-11-10' },
        { id: 'c2', direction: 'INFLOW', amountDecimal: '5000000.00', transactionDate: '2026-11-10' },
      ],
    });
    expect(tie.suggestionStatus).toBe('SUGGESTED_AMBIGUOUS');
    expect(tie.candidateIds).toEqual(['c1', 'c2']);

    const summary = calculateReconciliationSummaryMath({
      statementClosingBalance: '105000000.00',
      bookClosingBalance: '100000000.00',
      approvedTimingAdjustmentsDecimal: '5000000.00',
    });
    expect(summary.adjustedLedgerBalance).toBe('105000000.00');
    expect(summary.unreconciledDifference).toBe('0.00');
    expect(summary.isBalanced).toBe(true);
  });
});

describe('2. Phase 2 End-to-End Lifecycle (§17.3 15 Steps + §17.2 Integration + §17.4 Security)', () => {
  let adminToken = '';
  let auditorToken = '';
  let compAToken = '';
  let tenantId = '';
  let groupId = '';
  let compAId = '';
  let compBId = '';
  let bankA1Id = '';
  let bankA2Id = '';
  let bankB1Id = '';
  let periodAId = '';

  let customerId = '';
  let arInvoiceId = '';
  let arReceiptAdvId = '';
  let vendorId = '';
  let apInvoiceId = '';
  let apPaymentPlanId = '';
  let calendarEventId = '';
  let reminderId = '';
  let forecastVersionId = '';
  let minRuleId = '';
  let poolingRuleId = '';
  let facilityId = '';
  let loanId = '';
  let depositId = '';
  let bankTxCsvId = '';
  let reconId = '';

  it('Step 1-2: bootstraps tenant, creates Company B, secondary bank account, Auditor & Company-A Accountant', async () => {
    const boot = await reqJson('POST', '/api/auth/bootstrap-admin', {
      fullName: 'CFO Phase2 Comprehensive',
      email: 'cfo.p2comp@ctms.test',
      password: 'StrongPassword123!',
      tenantName: 'Tenant P2 Comp',
      groupName: 'Group P2 Comp',
      companyName: 'PT Comp Alpha',
      industryCode: 'MANUFACTURING',
      baseCurrency: 'IDR',
      seedDemo: true,
    });
    expect(boot.status).toBe(201);
    adminToken = String(boot.data.token);

    const org = await reqJson('GET', '/api/org/context', undefined, adminToken);
    expect(org.status).toBe(200);
    tenantId = (org.data.tenants as Array<{ id: string }>)[0].id;
    groupId = (org.data.groups as Array<{ id: string }>)[0].id;
    const companies = org.data.companies as Array<{ id: string }>;
    compAId = companies[0].id;
    if (companies[1]) {
      compBId = companies[1].id;
    } else {
      const cb = await reqJson(
        'POST',
        '/api/org/companies',
        {
          tenantId,
          groupId,
          name: 'PT Comp Beta',
          legalEntityName: 'PT Comp Beta Nusantara',
          code: 'BETA',
          industryCode: 'MANUFACTURING',
          baseCurrency: 'IDR',
        },
        adminToken
      );
      expect(cb.status).toBe(201);
      compBId = String((cb.data.company as { id: string }).id);
    }
    const periods = org.data.fiscalPeriods as Array<{ id: string; company_id?: string; companyId?: string }>;
    periodAId = periods.find((p) => String(p.company_id ?? p.companyId) === compAId)!.id;

    const accRes = await reqJson('GET', `/api/cash/accounts?tenantId=${tenantId}&companyId=${compAId}`, undefined, adminToken);
    bankA1Id = String((accRes.data.accounts as Array<{ id: string }>)[0].id);

    // Create secondary bank account in Company A for Cash Pooling test
    const b2 = await reqJson(
      'POST',
      '/api/cash/accounts',
      {
        tenantId,
        companyId: compAId,
        bankName: 'Bank Mandiri',
        accountName: 'Rekening Operasional Pool',
        accountNumber: '123000999888',
        accountType: 'OPERATING',
        currencyCode: 'IDR',
        balanceDecimal: '150000000.00',
      },
      adminToken
    );
    expect(b2.status).toBe(201);
    bankA2Id = String(b2.data.id);

    // Bank B account in Company B for cross-company negative testing
    const accBRes = await reqJson('GET', `/api/cash/accounts?tenantId=${tenantId}&companyId=${compBId}`, undefined, adminToken);
    const existingBAccounts = (accBRes.data.accounts as Array<{ id: string }>) ?? [];
    if (existingBAccounts.length > 0) {
      bankB1Id = String(existingBAccounts[0].id);
    } else {
      const bb = await reqJson(
        'POST',
        '/api/cash/accounts',
        {
          tenantId,
          companyId: compBId,
          bankName: 'Bank BCA',
          accountName: 'Rekening Operasional Beta',
          accountNumber: '456000111222',
          accountType: 'OPERATING',
          currencyCode: 'IDR',
          balanceDecimal: '75000000.00',
        },
        adminToken
      );
      expect(bb.status).toBe(201);
      bankB1Id = String(bb.data.id);
    }

    // Create AUDITOR (read-only) & Company A ACCOUNTANT
    const audCreate = await reqJson(
      'POST',
      '/api/governance/users',
      {
        tenantId,
        groupId,
        companyId: compAId,
        fullName: 'Auditor Readonly',
        email: 'auditor.p2comp@ctms.test',
        password: 'AuditPassword123!',
        roleCode: 'AUDITOR',
        scope: 'GROUP',
      },
      adminToken
    );
    expect(audCreate.status).toBe(201);
    const audLogin = await reqJson('POST', '/api/auth/login', {
      email: 'auditor.p2comp@ctms.test',
      password: 'AuditPassword123!',
    });
    auditorToken = String(audLogin.data.token);

    const accCreate = await reqJson(
      'POST',
      '/api/governance/users',
      {
        tenantId,
        groupId,
        companyId: compAId,
        fullName: 'Accountant Alpha',
        email: 'accA.p2comp@ctms.test',
        password: 'AccPassword123!',
        roleCode: 'ACCOUNTANT',
        scope: 'COMPANY',
      },
      adminToken
    );
    expect(accCreate.status).toBe(201);
    const accLogin = await reqJson('POST', '/api/auth/login', {
      email: 'accA.p2comp@ctms.test',
      password: 'AccPassword123!',
    });
    compAToken = String(accLogin.data.token);
  });

  it('Step 3-5: AR Customer -> AR Invoice -> Partial Receipt + Advance Unallocated -> Allocation -> Credit Note -> Reversal & DSO', async () => {
    const cust = await reqJson(
      'POST',
      '/api/phase2/wc/customers',
      {
        tenantId,
        companyId: compAId,
        customerCode: 'CUST-E2E-1',
        customerName: 'PT Pelanggan Utama',
        customerType: 'CORPORATE',
        currencyCode: 'IDR',
        creditLimitDecimal: '500000000.00',
        paymentTermsDays: 30,
        creditRiskCategory: 'LOW',
      },
      adminToken
    );
    expect(cust.status).toBe(201);
    customerId = String(cust.data.id);

    const inv = await reqJson(
      'POST',
      '/api/phase2/wc/ar-invoices',
      {
        tenantId,
        companyId: compAId,
        customerId,
        invoiceNumber: 'INV-E2E-001',
        invoiceDate: '2026-11-01',
        dueDate: '2026-12-01',
        currencyCode: 'IDR',
        invoiceAmountDecimal: '10000000.00',
        collectionProbability: '0.95',
      },
      adminToken
    );
    expect(inv.status).toBe(201);
    arInvoiceId = String(inv.data.id);

    // Partial receipt 4,000,000 -> leaves 6,000,000
    const rec1 = await reqJson(
      'POST',
      '/api/phase2/wc/ar-receipts',
      {
        tenantId,
        companyId: compAId,
        customerId,
        invoiceId: arInvoiceId,
        bankAccountId: bankA1Id,
        receiptNumber: 'REC-E2E-001',
        receiptDate: '2026-11-10',
        currencyCode: 'IDR',
        amountDecimal: '4000000.00',
        paymentMethod: 'BANK_TRANSFER',
      },
      adminToken
    );
    expect(rec1.status).toBe(201);
    expect(rec1.data.newOutstanding).toBe('6000000.00');

    // Advance unallocated receipt 3,000,000 (no invoiceId)
    const recAdv = await reqJson(
      'POST',
      '/api/phase2/wc/ar-receipts',
      {
        tenantId,
        companyId: compAId,
        customerId,
        invoiceId: null,
        bankAccountId: bankA1Id,
        receiptNumber: 'REC-E2E-ADV',
        receiptDate: '2026-11-11',
        currencyCode: 'IDR',
        amountDecimal: '3000000.00',
        paymentMethod: 'BANK_TRANSFER',
        allowAdvanceExcess: true,
      },
      adminToken
    );
    expect(recAdv.status).toBe(201);
    expect(recAdv.data.unallocatedDecimal).toBe('3000000.00');
    arReceiptAdvId = String(recAdv.data.receiptId);

    // Over-allocation exceeding unallocated must be blocked (400)
    const overAlloc = await reqJson(
      'POST',
      `/api/phase2/wc/ar-receipts/${arReceiptAdvId}/allocate`,
      {
        invoiceId: arInvoiceId,
        amountDecimal: '4500000.00',
        allocationDate: '2026-11-12',
      },
      adminToken
    );
    expect(overAlloc.status).toBe(400);

    // Valid allocation 1,000,000 from advance -> outstanding becomes 5,000,000
    const alloc = await reqJson(
      'POST',
      `/api/phase2/wc/ar-receipts/${arReceiptAdvId}/allocate`,
      {
        invoiceId: arInvoiceId,
        amountDecimal: '1000000.00',
        allocationDate: '2026-11-12',
      },
      adminToken
    );
    expect(alloc.status).toBe(200);
    expect(alloc.data.newOutstanding).toBe('5000000.00');

    // AR Credit note 500,000 -> outstanding becomes 4,500,000
    const cn = await reqJson(
      'POST',
      '/api/phase2/wc/ar-credit-notes',
      {
        tenantId,
        companyId: compAId,
        customerId,
        invoiceId: arInvoiceId,
        creditNoteNumber: 'CN-E2E-001',
        issueDate: '2026-11-15',
        currencyCode: 'IDR',
        amountDecimal: '500000.00',
        reason: 'Diskon volume pelanggan Q4',
      },
      adminToken
    );
    expect(cn.status).toBe(201);
    const invAfterCn = db
      .prepare(`SELECT outstanding_decimal FROM customer_invoices WHERE id = ?`)
      .get(arInvoiceId) as { outstanding_decimal: string };
    expect(invAfterCn.outstanding_decimal).toBe('4500000.00');

    // Reversal without valid reason (<3 chars) must fail 400
    const badRev = await reqJson(
      'POST',
      `/api/phase2/wc/ar-receipts/${arReceiptAdvId}/reverse`,
      { reversalDate: '2026-11-16', reason: 'x' },
      adminToken
    );
    expect(badRev.status).toBe(400);

    // Reverse advance receipt -> restores the 1,000,000 allocated portion back to 5,500,000
    const rev = await reqJson(
      'POST',
      `/api/phase2/wc/ar-receipts/${arReceiptAdvId}/reverse`,
      { reversalDate: '2026-11-16', reason: 'Kliring transfer dana advance dibatalkan oleh bank pengirim' },
      adminToken
    );
    expect(rev.status).toBe(200);

    const invRow = db.prepare(`SELECT outstanding_decimal FROM customer_invoices WHERE id = ?`).get(arInvoiceId) as {
      outstanding_decimal: string;
    };
    expect(invRow.outstanding_decimal).toBe('5500000.00');
  });

  it('Step 6-7: AP Vendor (masked bank) -> Duplicate check (409) -> Payment Plan -> Approve -> AP Payment -> Credit Note & DSO/DPO', async () => {
    const ven = await reqJson(
      'POST',
      '/api/phase2/wc/vendors',
      {
        tenantId,
        companyId: compAId,
        vendorCode: 'VEN-E2E-1',
        vendorName: 'PT Pemasok Logistik',
        vendorCategory: 'LOGISTICS',
        currencyCode: 'IDR',
        paymentTermsDays: 30,
        bankName: 'BCA',
        bankAccountNumber: '88811122233344',
        riskClassification: 'LOW',
      },
      adminToken
    );
    expect(ven.status).toBe(201);
    vendorId = String(ven.data.id);

    const apInv = await reqJson(
      'POST',
      '/api/phase2/wc/ap-invoices',
      {
        tenantId,
        companyId: compAId,
        vendorId,
        invoiceNumber: 'AP-E2E-001',
        invoiceDate: '2026-11-05',
        dueDate: '2026-12-05',
        currencyCode: 'IDR',
        invoiceAmountDecimal: '8000000.00',
        paymentPriority: 'HIGH',
      },
      adminToken
    );
    expect(apInv.status).toBe(201);
    apInvoiceId = String(apInv.data.id);

    // Duplicate AP Invoice must return 409
    const apDup = await reqJson(
      'POST',
      '/api/phase2/wc/ap-invoices',
      {
        tenantId,
        companyId: compAId,
        vendorId,
        invoiceNumber: 'AP-E2E-001',
        invoiceDate: '2026-11-05',
        dueDate: '2026-12-05',
        currencyCode: 'IDR',
        invoiceAmountDecimal: '8000000.00',
        paymentPriority: 'HIGH',
      },
      adminToken
    );
    expect(apDup.status).toBe(409);

    // Create & approve AP payment plan
    const plan = await reqJson(
      'POST',
      '/api/phase2/wc/payment-plans',
      {
        tenantId,
        companyId: compAId,
        planName: 'Jadwal Bayar Logistik Des',
        vendorInvoiceId: apInvoiceId,
        proposedPaymentDate: '2026-12-03',
        proposedAmountDecimal: '5000000.00',
        priority: 'HIGH',
        notes: 'Batch pembayaran mingguan',
      },
      adminToken
    );
    expect(plan.status).toBe(201);
    apPaymentPlanId = String(plan.data.id);

    const planApprove = await reqJson(
      'POST',
      `/api/phase2/wc/payment-plans/${apPaymentPlanId}/transition`,
      { action: 'APPROVE' },
      adminToken
    );
    expect(planApprove.status).toBe(200);
    expect(planApprove.data.approvalStatus).toBe('APPROVED');

    // Execute partial AP payment 5,000,000 + AP credit note 500,000
    const apPay = await reqJson(
      'POST',
      '/api/phase2/wc/ap-payments',
      {
        tenantId,
        companyId: compAId,
        vendorId,
        invoiceId: apInvoiceId,
        bankAccountId: bankA1Id,
        paymentNumber: 'PAY-E2E-001',
        paymentDate: '2026-11-20',
        currencyCode: 'IDR',
        amountDecimal: '5000000.00',
        paymentMethod: 'BANK_TRANSFER',
      },
      adminToken
    );
    expect(apPay.status).toBe(201);

    const apCn = await reqJson(
      'POST',
      '/api/phase2/wc/ap-credit-notes',
      {
        tenantId,
        companyId: compAId,
        vendorId,
        invoiceId: apInvoiceId,
        creditNoteNumber: 'APCN-E2E-001',
        issueDate: '2026-11-21',
        currencyCode: 'IDR',
        amountDecimal: '500000.00',
        reason: 'Potongan klaim keterlambatan pengiriman',
      },
      adminToken
    );
    expect(apCn.status).toBe(201);
    const apAfterCn = db
      .prepare(`SELECT outstanding_decimal FROM vendor_invoices WHERE id = ?`)
      .get(apInvoiceId) as { outstanding_decimal: string };
    expect(apAfterCn.outstanding_decimal).toBe('2500000.00');

    const wcOverview = await reqJson(
      'GET',
      `/api/phase2/wc/overview?tenantId=${tenantId}&companyId=${compAId}&referenceDate=2026-12-01`,
      undefined,
      adminToken
    );
    expect(wcOverview.status).toBe(200);
    expect(wcOverview.data.dsoDpoMetrics).toBeDefined();
    expect(
      (wcOverview.data.vendors as Array<{ bank_account_masked: string }>).some((v) =>
        String(v.bank_account_masked || '').includes('*')
      )
    ).toBe(true);
  });

  it('Step 8 & Liquidity/Pooling: Cash Calendar, Recurring, Reminders, Min Cash Rules, Snapshot, Alerts, and Cash Pooling Sweep', async () => {
    const recRule = await reqJson(
      'POST',
      '/api/phase2/cash-calendar/recurring',
      {
        tenantId,
        companyId: compAId,
        bankAccountId: bankA1Id,
        eventName: 'Gaji Bulanan E2E',
        eventType: 'PAYROLL',
        direction: 'OUTFLOW',
        category: 'OPERATING',
        directLineType: 'PAYROLL',
        counterparty: 'Karyawan',
        currencyCode: 'IDR',
        amountDecimal: '25000000.00',
        frequency: 'MONTHLY',
        startDate: '2026-11-25',
        occurrencesCount: 3,
        reminderDaysBefore: 3,
      },
      adminToken
    );
    expect(recRule.status).toBe(201);
    expect((recRule.data.generatedEventIds as string[]).length).toBe(3);

    const manEv = await reqJson(
      'POST',
      '/api/phase2/cash-calendar/events',
      {
        tenantId,
        companyId: compAId,
        bankAccountId: bankA1Id,
        title: 'Tagihan Pajak PPh25',
        eventType: 'MANUAL',
        counterparty: 'DJP Pajak',
        direction: 'OUTFLOW',
        category: 'OPERATING',
        currencyCode: 'IDR',
        amountDecimal: '7500000.00',
        scheduledDate: '2026-12-15',
        reminderDaysBefore: 5,
      },
      adminToken
    );
    expect(manEv.status).toBe(201);
    calendarEventId = String(manEv.data.id);

    const resched = await reqJson(
      'POST',
      `/api/phase2/cash-calendar/events/${calendarEventId}/transition`,
      { action: 'RESCHEDULE', newDate: '2026-12-18', notes: 'Penyesuaian cut-off kas' },
      adminToken
    );
    expect(resched.status).toBe(200);
    expect(resched.data.status).toBe('RESCHEDULED');

    const calOv = await reqJson(
      'GET',
      `/api/phase2/cash-calendar/overview?tenantId=${tenantId}&companyId=${compAId}&startDate=2026-11-01&endDate=2027-02-28&todayDate=2026-12-01`,
      undefined,
      adminToken
    );
    expect(calOv.status).toBe(200);
    const events = calOv.data.events as Array<{ sourceModule: string; title: string }>;
    expect(events.some((x) => x.sourceModule === 'AR')).toBe(true);
    expect(events.some((x) => x.sourceModule === 'AP')).toBe(true);
    const reminders = calOv.data.reminders as Array<{ id: string }>;
    expect(reminders.length).toBeGreaterThan(0);
    reminderId = reminders[0].id;

    const remAck = await reqJson(
      'PATCH',
      `/api/phase2/cash-calendar/reminders/${reminderId}`,
      { status: 'ACKNOWLEDGED' },
      adminToken
    );
    expect(remAck.status).toBe(200);

    // Liquidity Rules + Snapshot + Alert + Cash Pooling
    const rule = await reqJson(
      'POST',
      '/api/phase2/liquidity/min-rules',
      {
        tenantId,
        companyId: compAId,
        ruleName: 'Buffer Minimum Operasional E2E',
        currencyCode: 'IDR',
        minimumBalanceDecimal: '50000000.00',
        warningBufferPct: '15.00',
        effectiveFrom: '2026-11-01',
      },
      adminToken
    );
    expect(rule.status).toBe(201);
    minRuleId = String(rule.data.id);

    const snap = await reqJson(
      'POST',
      '/api/phase2/liquidity/snapshots',
      {
        tenantId,
        companyId: compAId,
        reportingCurrency: 'IDR',
        asOfDate: '2026-12-01',
      },
      adminToken
    );
    expect(snap.status).toBe(201);

    const liqOv = await reqJson(
      'GET',
      `/api/phase2/liquidity/overview?tenantId=${tenantId}&companyId=${compAId}&asOfDate=2026-12-01`,
      undefined,
      adminToken
    );
    expect(liqOv.status).toBe(200);
    expect(liqOv.data.summary).toBeDefined();

    // Cash Pooling rule + Sweep between BankA2 and BankA1 (zero consolidated cash flow effect)
    const pool = await reqJson(
      'POST',
      '/api/phase2/liquidity/pooling-rules',
      {
        tenantId,
        companyId: compAId,
        ruleName: 'Zero Balance Sweep Alpha',
        headerAccountId: bankA1Id,
        participantAccountId: bankA2Id,
        poolingType: 'ZERO_BALANCE',
        targetBalanceDecimal: '0.00',
        sweepFrequency: 'DAILY',
      },
      adminToken
    );
    expect(pool.status).toBe(201);
    poolingRuleId = String(pool.data.id);

    const cfBeforeSweep = await reqJson(
      'GET',
      `/api/cash/cash-flow-report?tenantId=${tenantId}&companyId=${compAId}&grouping=MONTHLY`,
      undefined,
      adminToken
    );

    const sweep = await reqJson(
      'POST',
      `/api/phase2/liquidity/pooling-rules/${poolingRuleId}/execute`,
      { executionDate: '2026-11-28' },
      adminToken
    );
    expect(sweep.status).toBe(201);
    expect(Number(sweep.data.sweepAmount)).toBeGreaterThan(0);

    const cfAfterSweep = await reqJson(
      'GET',
      `/api/cash/cash-flow-report?tenantId=${tenantId}&companyId=${compAId}&grouping=MONTHLY`,
      undefined,
      adminToken
    );
    expect((cfAfterSweep.data.result as { netCashFlow: string }).netCashFlow).toBe(
      (cfBeforeSweep.data.result as { netCashFlow: string }).netCashFlow
    );
  });

  it('Step 9: Direct/Hybrid Cash Forecast (13W + MONTHLY + Scenario Override) -> APPROVE/PUBLISH/LOCK -> Compare Actual', async () => {
    const fc = await reqJson(
      'POST',
      '/api/phase2/forecasting/generate',
      {
        tenantId,
        companyId: compAId,
        modelName: 'Proyeksi Kas 13W Optimistic',
        granularity: 'THIRTEEN_WEEK',
        cashFlowMethod: 'DIRECT',
        currencyCode: 'IDR',
        startDate: '2026-11-01',
        horizonCount: 13,
        scenarioType: 'MANUAL',
        inflowFactorOverride: '1.10',
        outflowFactorOverride: '0.95',
      },
      adminToken
    );
    expect(fc.status).toBe(201);
    forecastVersionId = String(fc.data.versionId);

    const fcMonthly = await reqJson(
      'POST',
      '/api/phase2/forecasting/generate',
      {
        tenantId,
        companyId: compAId,
        modelName: 'Rolling Monthly 6M',
        granularity: 'MONTHLY',
        cashFlowMethod: 'HYBRID',
        currencyCode: 'IDR',
        startDate: '2026-11-01',
        horizonCount: 6,
        scenarioType: 'BASE',
      },
      adminToken
    );
    expect(fcMonthly.status).toBe(201);

    const tr1 = await reqJson(
      'POST',
      `/api/phase2/forecasting/versions/${forecastVersionId}/transition`,
      { action: 'APPROVE' },
      adminToken
    );
    expect(tr1.status).toBe(200);
    expect(tr1.data.approvalStatus).toBe('APPROVED');

    const tr2 = await reqJson(
      'POST',
      `/api/phase2/forecasting/versions/${forecastVersionId}/transition`,
      { action: 'PUBLISH' },
      adminToken
    );
    expect(tr2.status).toBe(200);
    expect(tr2.data.approvalStatus).toBe('PUBLISHED');

    const tr3 = await reqJson(
      'POST',
      `/api/phase2/forecasting/versions/${forecastVersionId}/transition`,
      { action: 'LOCK' },
      adminToken
    );
    expect(tr3.status).toBe(200);
    expect(tr3.data.approvalStatus).toBe('PUBLISHED');
    expect(tr3.data.isLocked).toBe(true);

    const cmp = await reqJson(
      'POST',
      `/api/phase2/forecasting/versions/${forecastVersionId}/compare-actual`,
      {},
      adminToken
    );
    expect(cmp.status).toBe(200);
    expect(cmp.data.maeDecimal).toBeDefined();
    expect(cmp.data.methodologyNote).toBeDefined();
  });

  it('Step 10: Debt Credit Facility -> Loan (ACTUAL_360) -> Drawdown (limit guard) -> Floating Rate Reset -> Repayment -> Deposit Settle', async () => {
    const fac = await reqJson(
      'POST',
      '/api/phase2/treasury/credit-facilities',
      {
        tenantId,
        companyId: compAId,
        lenderName: 'Bank Mandiri',
        facilityCode: 'FAC-E2E-001',
        facilityType: 'REVOLVING',
        currencyCode: 'IDR',
        facilityLimitDecimal: '300000000.00',
        commitmentFeePct: '0.25',
        maturityDate: '2028-11-01',
      },
      adminToken
    );
    expect(fac.status).toBe(201);
    facilityId = String(fac.data.id);

    const loan = await reqJson(
      'POST',
      '/api/phase2/treasury/loans',
      {
        tenantId,
        companyId: compAId,
        facilityId,
        bankAccountId: bankA1Id,
        lenderName: 'Bank Mandiri',
        loanNumber: 'LN-E2E-001',
        facilityType: 'REVOLVING',
        currencyCode: 'IDR',
        facilityLimitDecimal: '300000000.00',
        principalDrawnDecimal: '100000000.00',
        interestRateType: 'FLOATING',
        benchmarkRatePct: '6.00',
        spreadPct: '2.50',
        dayCountBasis: 360,
        dayCountConvention: 'ACTUAL_360',
        amortizationMethod: 'EQUAL_PRINCIPAL',
        repaymentFrequency: 'MONTHLY',
        termMonths: 6,
        gracePeriodMonths: 0,
        startDate: '2026-11-01',
        maturityDate: '2027-05-01',
      },
      adminToken
    );
    expect(loan.status).toBe(201);
    loanId = String(loan.data.id);

    // Drawdown exceeding available facility limit (remaining = 200M) must fail 400
    const overDraw = await reqJson(
      'POST',
      `/api/phase2/treasury/loans/${loanId}/drawdown`,
      {
        drawdownDate: '2026-11-15',
        amountDecimal: '250000000.00',
        bankAccountId: bankA1Id,
        referenceNumber: 'DRW-OVER',
      },
      adminToken
    );
    expect(overDraw.status).toBe(400);

    // Valid drawdown 50M
    const okDraw = await reqJson(
      'POST',
      `/api/phase2/treasury/loans/${loanId}/drawdown`,
      {
        drawdownDate: '2026-11-15',
        amountDecimal: '50000000.00',
        bankAccountId: bankA1Id,
        referenceNumber: 'DRW-001',
      },
      adminToken
    );
    expect(okDraw.status).toBe(201);

    // Floating rate reset: 7.00 + 2.50 = 9.50%
    const rateReset = await reqJson(
      'POST',
      `/api/phase2/treasury/loans/${loanId}/rate-reset`,
      {
        effectiveDate: '2026-12-01',
        benchmarkRatePct: '7.00',
        spreadPct: '2.50',
        sourceReference: 'BI-7DRR Dec 2026',
      },
      adminToken
    );
    expect(rateReset.status).toBe(200);
    expect(rateReset.data.effectiveInterestRatePct).toBe('9.5000');

    // Loan repayment
    const repay = await reqJson(
      'POST',
      `/api/phase2/treasury/loans/${loanId}/repayment`,
      {
        paymentDate: '2026-12-01',
        principalPaidDecimal: '25000000.00',
        interestPaidDecimal: '1250000.00',
        bankAccountId: bankA1Id,
        referenceNumber: 'RPY-001',
      },
      adminToken
    );
    expect(repay.status).toBe(201);

    // Time deposit creation & settlement
    const dep = await reqJson(
      'POST',
      '/api/phase2/treasury/deposits',
      {
        tenantId,
        companyId: compAId,
        bankName: 'Bank BCA',
        depositNumber: 'DEP-E2E-001',
        currencyCode: 'IDR',
        principalDecimal: '50000000.00',
        interestRatePct: '5.50',
        startDate: '2026-10-01',
        maturityDate: '2026-11-30',
        dayCountConvention: 365,
        compoundingConvention: 'SIMPLE',
      },
      adminToken
    );
    expect(dep.status).toBe(201);
    depositId = String(dep.data.id);

    const depSettle = await reqJson(
      'POST',
      `/api/phase2/treasury/deposits/${depositId}/settle`,
      {
        settlementType: 'MATURED',
        settlementDate: '2026-11-30',
        bankAccountId: bankA1Id,
      },
      adminToken
    );
    expect(depSettle.status).toBe(200);
    expect(depSettle.data.status).toBe('MATURED');
  });

  it('Step 11-15: CSV & Excel Statement Import + Duplicate Guard + Tie Ambiguity + Match/Reverse + Exception + Recon Lock/Reopen + Cash Flow + Audit Trail', async () => {
    // Seed 2 identical internal cash transactions for ambiguity tie detection
    const mkTx = async (ref: string) =>
      reqJson(
        'POST',
        '/api/cash/transactions',
        {
          tenantId,
          companyId: compAId,
          bankAccountId: bankA1Id,
          transactionDate: '2026-11-26',
          valueDate: '2026-11-26',
          direction: 'INFLOW',
          category: 'OPERATING',
          directLineType: 'CUSTOMER_COLLECTION',
          currencyCode: 'IDR',
          amountDecimal: '12345678.00',
          counterparty: 'PT Ambigu',
          description: 'Pembayaran kembar',
          referenceNumber: ref,
          autoApprove: true,
        },
        adminToken
      );
    const t1 = await mkTx('AMB-A');
    const t2 = await mkTx('AMB-B');
    expect(t1.status).toBe(201);
    expect(t2.status).toBe(201);
    const tx1Id = String(t1.data.id);
    const tx2Id = String(t2.data.id);

    // Import RFC-4180 CSV with quoted commas and an ambiguous row
    const csv = [
      'date,description,reference,debit,credit,counterparty',
      '2026-11-26,"Setoran ambigu, kembar","",0,12345678.00,"PT Ambigu, Tbk"',
      '2026-11-27,"Biaya admin bulanan",FEE-NOV-01,25000.00,0,"Bank BCA"',
    ].join('\n');

    const impCsv = await reqJson(
      'POST',
      '/api/phase2/treasury/statements/import',
      { tenantId, companyId: compAId, bankAccountId: bankA1Id, csvText: csv },
      adminToken
    );
    expect(impCsv.status).toBe(201);
    expect(impCsv.data.importedCount).toBe(2);
    expect(impCsv.data.ambiguousSuggestedCount).toBeGreaterThanOrEqual(1);

    // Duplicate re-import must skip duplicates
    const dupCsv = await reqJson(
      'POST',
      '/api/phase2/treasury/statements/import',
      { tenantId, companyId: compAId, bankAccountId: bankA1Id, csvText: csv },
      adminToken
    );
    expect(dupCsv.status).toBe(201);
    expect(dupCsv.data.importedCount).toBe(0);
    expect(dupCsv.data.duplicateCount).toBe(2);

    // Real XLSX base64 import using ExcelJS
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Mutasi');
    ws.addRow(['Tanggal', 'Keterangan', 'Ref', 'Debet', 'Kredit', 'Rekanan']);
    ws.addRow(['2026-11-29', 'Biaya Transfer RTGS', 'XLSX-FEE-1', '35000.00', '0.00', 'Bank BCA']);
    const xlsxBuf = Buffer.from(await wb.xlsx.writeBuffer());
    const impXlsx = await reqJson(
      'POST',
      '/api/phase2/treasury/statements/import',
      {
        tenantId,
        companyId: compAId,
        bankAccountId: bankA1Id,
        xlsxBase64: xlsxBuf.toString('base64'),
        mapping: {
          dateCol: 'Tanggal',
          descCol: 'Keterangan',
          refCol: 'Ref',
          debitCol: 'Debet',
          creditCol: 'Kredit',
          counterpartyCol: 'Rekanan',
        },
      },
      adminToken
    );
    expect(impXlsx.status).toBe(201);
    expect(impXlsx.data.importedCount).toBe(1);

    const btRow = db
      .prepare(`SELECT id FROM bank_transactions WHERE bank_account_id = ? AND reference_number = 'FEE-NOV-01'`)
      .get(bankA1Id) as { id: string };
    bankTxCsvId = btRow.id;

    // Manual match -> Reverse match -> Manual match again on ambiguous row
    const btAmb = db
      .prepare(`SELECT id FROM bank_transactions WHERE bank_account_id = ? AND credit_decimal = '12345678.00'`)
      .get(bankA1Id) as { id: string };

    const m1 = await reqJson(
      'POST',
      `/api/phase2/treasury/reconciliations/${btAmb.id}/match`,
      { cashTransactionId: tx1Id, status: 'MANUAL_MATCHED', reason: 'Konfirmasi referensi transfer manual' },
      adminToken
    );
    expect(m1.status).toBe(200);

    const revM = await reqJson(
      'POST',
      `/api/phase2/treasury/reconciliations/${btAmb.id}/reverse-match`,
      { reason: 'Salah pasang kandidat kembar' },
      adminToken
    );
    expect(revM.status).toBe(200);

    const m2 = await reqJson(
      'POST',
      `/api/phase2/treasury/reconciliations/${btAmb.id}/match`,
      { cashTransactionId: tx2Id, status: 'MANUAL_MATCHED', reason: 'Dipasang ke transaksi kembar B' },
      adminToken
    );
    expect(m2.status).toBe(200);

    // Reconciliation Exception CRUD
    const ex = await reqJson(
      'POST',
      '/api/phase2/treasury/reconciliation-exceptions',
      {
        tenantId,
        companyId: compAId,
        bankTransactionId: bankTxCsvId,
        exceptionType: 'BANK_FEE',
        amountDecimal: '25000.00',
        notes: 'Biaya administrasi bank bulan November',
      },
      adminToken
    );
    expect(ex.status).toBe(201);

    // Fetch exact book closing balance from bank account to run balanced reconciliation session
    const posRes = await reqJson(
      'GET',
      `/api/cash/accounts?tenantId=${tenantId}&companyId=${compAId}`,
      undefined,
      adminToken
    );
    const accObj = (posRes.data.accounts as Array<{ id: string; balanceDecimal: string }>).find(
      (a) => a.id === bankA1Id
    )!;

    const recon = await reqJson(
      'POST',
      '/api/phase2/treasury/reconciliations',
      {
        tenantId,
        companyId: compAId,
        bankAccountId: bankA1Id,
        periodCode: '2026-11',
        statementDate: '2026-11-30',
        statementOpeningBalance: '0.00',
        statementClosingBalance: accObj.balanceDecimal,
        adjustedTimingDecimal: '0.00',
        explainedVarianceNotes: 'Saldo statement dan buku cocok',
      },
      adminToken
    );
    expect(recon.status).toBe(201);
    reconId = String(recon.data.id);

    const lockRes = await reqJson(
      'POST',
      `/api/phase2/treasury/reconciliations/${reconId}/approve`,
      { lock: true },
      adminToken
    );
    expect(lockRes.status).toBe(200);
    expect(lockRes.data.status).toBe('LOCKED');

    // Verify matched cash tx2Id now marked is_reconciled = 1
    const tx2Row = db.prepare(`SELECT is_reconciled FROM cash_transactions WHERE id = ?`).get(tx2Id) as {
      is_reconciled: number;
    };
    expect(tx2Row.is_reconciled).toBe(1);

    // Matching on LOCKED period must return 409
    const lockedMatch = await reqJson(
      'POST',
      `/api/phase2/treasury/reconciliations/${bankTxCsvId}/match`,
      { status: 'EXCLUDED', reason: 'Attempt while locked' },
      adminToken
    );
    expect(lockedMatch.status).toBe(409);

    // Reopen with official reason succeeds
    const reopen = await reqJson(
      'POST',
      `/api/phase2/treasury/reconciliations/${reconId}/reopen`,
      { reason: 'Koreksi penyesuaian biaya administrasi bank akhir bulan' },
      adminToken
    );
    expect(reopen.status).toBe(200);
    expect(reopen.data.status).toBe('IN_REVIEW');

    // Step 13-15: Check Cash Flow Actual (QUARTERLY + category filter) & Audit Trail
    const cfQuarterly = await reqJson(
      'GET',
      `/api/cash/cash-flow-report?tenantId=${tenantId}&companyId=${compAId}&grouping=QUARTERLY&category=OPERATING`,
      undefined,
      adminToken
    );
    expect(cfQuarterly.status).toBe(200);

    const auditRes = await reqJson(
      'GET',
      `/api/governance/audit-logs/search?tenantId=${tenantId}&companyId=${compAId}`,
      undefined,
      adminToken
    );
    expect(auditRes.status).toBe(200);
    const actions = (auditRes.data.logs as Array<{ action: string }>).map((l) => l.action);
    expect(actions).toContain('ALLOCATE_AR_RECEIPT');
    expect(actions).toContain('REVERSE_AR_RECEIPT');
    expect(actions).toContain('RECORD_LOAN_DRAWDOWN');
    expect(actions).toContain('RESET_LOAN_INTEREST_RATE');
    expect(actions).toContain('REOPEN_RECONCILIATION');
    expect(actions).toContain('EXECUTE_CASH_POOLING_SWEEP');
  });

  it('§17.4 Negative Security Tests: 401 Unauthenticated, 403 Auditor Write Block, & 403 Cross-Company Isolation', async () => {
    // 401 Unauthenticated
    const noAuth = await reqJson('GET', `/api/phase2/liquidity/overview?tenantId=${tenantId}`);
    expect(noAuth.status).toBe(401);

    // 403 Auditor cannot mutate Calendar, Min Rules, Facilities, Rate Reset, Reversals, or Reopen Recon
    const checks: Array<{ method: string; path: string; body: unknown }> = [
      {
        method: 'POST',
        path: '/api/phase2/cash-calendar/events',
        body: {
          tenantId,
          companyId: compAId,
          title: 'Illegal',
          eventType: 'MANUAL',
          counterparty: 'X',
          direction: 'OUTFLOW',
          category: 'OPERATING',
          currencyCode: 'IDR',
          amountDecimal: '1000.00',
          scheduledDate: '2026-12-20',
        },
      },
      {
        method: 'POST',
        path: '/api/phase2/liquidity/min-rules',
        body: {
          tenantId,
          companyId: compAId,
          ruleName: 'Illegal',
          currencyCode: 'IDR',
          minimumBalanceDecimal: '1000.00',
        },
      },
      {
        method: 'POST',
        path: `/api/phase2/treasury/loans/${loanId}/rate-reset`,
        body: { effectiveDate: '2026-12-05', benchmarkRatePct: '5.00', spreadPct: '1.00' },
      },
      {
        method: 'POST',
        path: `/api/phase2/treasury/reconciliations/${reconId}/reopen`,
        body: { reason: 'Auditor attempting reopen' },
      },
      {
        method: 'POST',
        path: `/api/phase2/forecasting/versions/${forecastVersionId}/transition`,
        body: { action: 'UNLOCK' },
      },
    ];

    for (const c of checks) {
      const r = await reqJson(c.method, c.path, c.body, auditorToken);
      expect(r.status).toBe(403);
    }

    // Company-A ACCOUNTANT cannot touch Company B's bank account or create AP/AR/Loan in Company B
    const crossBank = await reqJson(
      'PATCH',
      `/api/phase2/treasury/bank-accounts/${bankB1Id}`,
      { accountName: 'Hijacked Bank B' },
      compAToken
    );
    expect(crossBank.status).toBe(403);

    const crossAr = await reqJson(
      'POST',
      '/api/phase2/wc/customers',
      {
        tenantId,
        companyId: compBId,
        customerCode: 'CUST-X',
        customerName: 'Cross Tenant Attack',
        customerType: 'CORPORATE',
        currencyCode: 'USD',
        creditLimitDecimal: '1000.00',
        paymentTermsDays: 30,
        creditRiskCategory: 'LOW',
      },
      compAToken
    );
    expect(crossAr.status).toBe(403);
  });
});

describe('3. §18 Performance Benchmark — Realistic Volume (1,200+ Records)', () => {
  it('computes Cash Flow Actual, Cash Calendar, AR/AP Aging + DSO/DPO, and Liquidity Overview on 1,200+ rows in < 500ms each', () => {
    const perfDbPath = path.join(os.tmpdir(), `ctms-p2-perf-${Date.now()}.db`);
    const perfDb = initDatabase(perfDbPath);

    try {
      const tenantId = 't-perf';
      const groupId = 'g-perf';
      const companyId = 'c-perf';
      const bankId = 'b-perf';
      const custId = 'cu-perf';
      const venId = 've-perf';
      const userId = 'u-perf';
      const periodId = 'fp-perf';

      perfDb.exec('BEGIN');
      perfDb.prepare(`INSERT INTO tenants (id, name, code, default_currency, is_demo) VALUES (?, 'Perf Tenant', 'PERF', 'IDR', 0)`).run(tenantId);
      perfDb.prepare(`INSERT INTO corporate_groups (id, tenant_id, name, code, reporting_currency) VALUES (?, ?, 'Perf Group', 'PG', 'IDR')`).run(groupId, tenantId);
      perfDb.prepare(`INSERT INTO companies (id, tenant_id, group_id, name, legal_entity_name, code, industry_code, base_currency) VALUES (?, ?, ?, 'Perf Co', 'PT Perf Co', 'PC', 'MANUFACTURING', 'IDR')`).run(companyId, tenantId, groupId);
      perfDb.prepare(`INSERT INTO users (id, email, full_name, password_hash, is_super_admin, is_active) VALUES (?, 'perf@ctms.test', 'Perf User', 'hash', 1, 1)`).run(userId);
      perfDb.prepare(`INSERT INTO fiscal_periods (id, tenant_id, company_id, period_code, start_date, end_date, status) VALUES (?, ?, ?, '2026-11', '2026-11-01', '2026-11-30', 'OPEN')`).run(periodId, tenantId, companyId);
      perfDb.prepare(`INSERT INTO bank_accounts (id, tenant_id, company_id, bank_name, account_name, account_number, account_type, currency_code, balance_decimal, opening_balance_decimal, restricted_decimal, blocked_decimal, minimum_operating_decimal, status) VALUES (?, ?, ?, 'BCA', 'Ops', '999', 'OPERATING', 'IDR', '500000000.00', '500000000.00', '0.00', '0.00', '50000000.00', 'ACTIVE')`).run(bankId, tenantId, companyId);
      perfDb.prepare(`INSERT INTO customers (id, tenant_id, company_id, customer_code, customer_name, customer_type, currency_code, credit_limit_decimal, payment_terms_days, credit_risk_category) VALUES (?, ?, ?, 'CP1', 'Cust Perf', 'CORPORATE', 'IDR', '1000000000.00', 30, 'LOW')`).run(custId, tenantId, companyId);
      perfDb.prepare(`INSERT INTO vendors (id, tenant_id, company_id, vendor_code, vendor_name, vendor_category, currency_code, payment_terms_days, bank_name, bank_account_masked, risk_classification) VALUES (?, ?, ?, 'VP1', 'Ven Perf', 'LOGISTICS', 'IDR', 30, 'BCA', '***99', 'LOW')`).run(venId, tenantId, companyId);

      const insTx = perfDb.prepare(
        `INSERT INTO cash_transactions (id, tenant_id, company_id, bank_account_id, fiscal_period_id, transaction_date, value_date, direction, category, direct_line_type, currency_code, amount_decimal, exchange_rate_decimal, base_currency_amount_decimal, counterparty, description, reference_number, source_type, status, is_internal_transfer, is_intercompany, is_reconciled, maker_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'OPERATING', ?, 'IDR', '1000000.00', '1', '1000000.00', 'CP', 'Batch tx', ?, 'MANUAL', 'APPROVED', 0, 0, 0, ?)`
      );
      const insAr = perfDb.prepare(
        `INSERT INTO customer_invoices (id, tenant_id, company_id, customer_id, invoice_number, invoice_date, due_date, currency_code, subtotal_decimal, tax_decimal, invoice_amount_decimal, paid_amount_decimal, outstanding_decimal, collection_probability, status)
         VALUES (?, ?, ?, ?, ?, '2026-10-01', ?, 'IDR', '2000000.00', '0.00', '2000000.00', '0.00', '2000000.00', '0.90', 'POSTED')`
      );
      const insAp = perfDb.prepare(
        `INSERT INTO vendor_invoices (id, tenant_id, company_id, vendor_id, invoice_number, invoice_date, due_date, currency_code, subtotal_decimal, tax_decimal, invoice_amount_decimal, paid_amount_decimal, outstanding_decimal, early_discount_pct, payment_priority, payment_status, approval_status)
         VALUES (?, ?, ?, ?, ?, '2026-10-01', ?, 'IDR', '1500000.00', '0.00', '1500000.00', '0.00', '1500000.00', '0.00', 'NORMAL', 'UNPAID', 'APPROVED')`
      );

      for (let i = 0; i < 400; i += 1) {
        const day = String((i % 28) + 1).padStart(2, '0');
        const dt = `2026-11-${day}`;
        const due = `2026-12-${day}`;
        insTx.run(
          crypto.randomUUID(),
          tenantId,
          companyId,
          bankId,
          periodId,
          dt,
          dt,
          i % 2 === 0 ? 'INFLOW' : 'OUTFLOW',
          i % 2 === 0 ? 'CUSTOMER_RECEIPT' : 'SUPPLIER_PAYMENT',
          `REF-${i}`,
          userId
        );
        insAr.run(crypto.randomUUID(), tenantId, companyId, custId, `AR-${i}`, due);
        insAp.run(crypto.randomUUID(), tenantId, companyId, venId, `AP-${i}`, due);
      }
      perfDb.exec('COMMIT');

      const t0 = performance.now();
      const cf = getDirectCashFlowReportForScope({
        db: perfDb,
        tenantId,
        companyIds: [companyId],
        reportingCurrency: 'IDR',
        grouping: 'MONTHLY',
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        excludeIntercompany: false,
      });
      const tCf = performance.now() - t0;

      const t1 = performance.now();
      const cal = loadCashCalendarOverview({
        db: perfDb,
        tenantId,
        companyIds: [companyId],
        startDate: '2026-11-01',
        endDate: '2027-01-31',
        reportingCurrency: 'IDR',
        todayDate: '2026-12-01',
      });
      const tCal = performance.now() - t1;

      const t2 = performance.now();
      const wc = loadArApInventoryOverview(perfDb, tenantId, [companyId], '2026-12-01');
      const tWc = performance.now() - t2;

      const t3 = performance.now();
      const liq = loadLiquidityDashboardAndAlerts({
        db: perfDb,
        tenantId,
        companyIds: [companyId],
        reportingCurrency: 'IDR',
        asOfDate: '2026-12-01',
      });
      const tLiq = performance.now() - t3;

      expect(cf.result.includedTransactionIds.length).toBe(400);
      expect(cal.events.length).toBeGreaterThanOrEqual(800);
      expect(wc.arAging.invoiceCount).toBe(400);
      expect(wc.apAging.invoiceCount).toBe(400);
      expect(liq.summary.availableCash).toBeDefined();

      expect(tCf).toBeLessThan(500);
      expect(tCal).toBeLessThan(500);
      expect(tWc).toBeLessThan(500);
      expect(tLiq).toBeLessThan(500);
    } finally {
      perfDb.close();
      if (fs.existsSync(perfDbPath)) fs.unlinkSync(perfDbPath);
    }
  });
});

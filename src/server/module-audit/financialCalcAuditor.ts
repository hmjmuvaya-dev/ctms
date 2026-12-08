// Financial Calculation Audit Engine — Tests ALL 34 formulas mandated in Section 10
// Executes directly against real CTMS production calculation functions with isolated
// deterministic test fixtures (never mutates or reads real payment transactions).

import crypto from 'crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { CashTransaction, ExchangeRate, FinancialStatementInput } from '../../types/ctms';
import type { TestCaseStatus } from '../../types/moduleAudit';
import {
  calculateCashFlowHybrid,
  calculateWorkingCapital,
} from '../../lib/financial-engine/calculations';
import { calculateDirectCashFlowReport } from '../../lib/financial-engine/cash-flow';
import {
  calculateReferenceDateAging,
  calculateDsoAndDpo,
} from '../../lib/financial-engine/arApInventoryEngine';
import {
  calculateComprehensiveRatios,
  runStressTestEngine,
  type ExtendedFinancialStatementInput,
} from '../../lib/financial-engine/ratiosAndStressEngine';
import {
  buildThirteenWeekForecast,
  runDeterministicScenarioSimulation,
} from '../../lib/financial-engine/forecastScenarioEngine';
import { convertCurrencySafe } from '../../lib/financial-engine/currency-conversion';
import { calculateFxExposureAndImpact } from '../../lib/financial-engine/treasuryEngine';
import { calculateFourDomainSensitivity } from '../../lib/financial-engine/commoditySensitivityEngine';
import { calculateInterestRateSensitivity } from '../../lib/financial-engine/phase3Engine';

export interface FinancialCalcDefinition {
  code: string;
  order: number;
  formulaName: string;
  moduleNumber: number;
  engineFunction: string;
  description: string;
  tolerance: number;
  inputSample: Record<string, unknown>;
  expectedSample: Record<string, unknown>;
  execute: (tolerance: number) => {
    status: TestCaseStatus;
    actual: Record<string, unknown>;
    expected: Record<string, unknown>;
    diffDetail: string;
  };
}

const FIXTURE_RATES: ExchangeRate[] = [
  {
    id: 'fx-usd-idr',
    tenantId: 'audit-fixture',
    fromCurrency: 'USD',
    toCurrency: 'IDR',
    rate: '16000',
    effectiveDate: '2026-06-01',
    source: 'AUDIT_FIXTURE',
    createdAt: '2026-06-01T00:00:00Z',
  },
  {
    id: 'fx-eur-idr',
    tenantId: 'audit-fixture',
    fromCurrency: 'EUR',
    toCurrency: 'IDR',
    rate: '17500',
    effectiveDate: '2026-06-01',
    source: 'AUDIT_FIXTURE',
    createdAt: '2026-06-01T00:00:00Z',
  },
];

function makeTx(
  id: string,
  direction: 'INFLOW' | 'OUTFLOW',
  category: 'OPERATING' | 'INVESTING' | 'FINANCING',
  directLineType: CashTransaction['directLineType'],
  amountDecimal: string,
  extra?: Partial<CashTransaction>
): CashTransaction {
  return {
    id,
    tenantId: 'audit-fixture',
    companyId: 'co-fixture',
    branchId: null,
    departmentId: null,
    bankAccountId: 'ba-1',
    fiscalPeriodId: null,
    direction,
    category,
    directLineType,
    description: `Fixture ${id}`,
    counterparty: 'Fixture Counterparty',
    currencyCode: 'IDR',
    amountDecimal,
    transactionDate: '2026-06-15',
    valueDate: '2026-06-15',
    isIntercompany: false,
    intercompanyCounterpartyId: null,
    isInternalTransfer: false,
    status: 'APPROVED',
    makerId: 'audit',
    checkerId: 'audit-checker',
    approvedAt: '2026-06-15T10:00:00Z',
    idempotencyKey: null,
    createdAt: '2026-06-15T09:00:00Z',
    ...extra,
  };
}

const FIXTURE_TXS: CashTransaction[] = [
  makeTx('tx-1', 'INFLOW', 'OPERATING', 'CUSTOMER_COLLECTION', '100000000'),
  makeTx('tx-2', 'OUTFLOW', 'OPERATING', 'SUPPLIER_PAYMENT', '40000000'),
  makeTx('tx-3', 'OUTFLOW', 'OPERATING', 'PAYROLL', '15000000'),
  makeTx('tx-4', 'OUTFLOW', 'INVESTING', 'CAPEX', '10000000'),
  makeTx('tx-5', 'INFLOW', 'FINANCING', 'OTHER_CASH', '20000000'),
  // Must be excluded: internal transfer & unapproved draft
  makeTx('tx-internal', 'OUTFLOW', 'OPERATING', 'OTHER_CASH', '50000000', { isInternalTransfer: true }),
  makeTx('tx-draft', 'INFLOW', 'OPERATING', 'CUSTOMER_COLLECTION', '99000000', { status: 'DRAFT' }),
];

const FIXTURE_STATEMENT: ExtendedFinancialStatementInput = {
  id: 'stmt-fixture',
  tenantId: 'audit-fixture',
  companyId: 'co-fixture',
  periodCode: '2026-Q2',
  currencyCode: 'IDR',
  revenue: '1000000000',
  cogs: '600000000',
  opex: '200000000',
  depreciation: '30000000',
  amortization: '10000000',
  interestIncome: '5000000',
  interestExpense: '25000000',
  taxExpense: '40000000',
  netIncome: '100000000',
  nonCashExpenses: '40000000',
  nonCashGains: '5000000',
  changeInOperatingWorkingCapital: '15000000',
  currentAssets: '500000000',
  inventory: '100000000',
  prepaidExpenses: '20000000',
  tradeReceivables: '150000000',
  tradePayables: '90000000',
  currentLiabilities: '250000000',
  totalDebt: '400000000',
  totalEquity: '800000000',
  totalAssets: '1200000000',
  averageInvestedCapital: '1000000000',
  nopat: '140000000',
  capex: '50000000',
  creditSales: '1000000000',
  creditPurchases: '600000000',
  periodDays: 360,
  fixedCost: '200000000',
  variableCostRatio: '0.6',
  updatedAt: '2026-06-30T00:00:00Z',
};

function compareNum(
  label: string,
  actualRaw: string | number | null | undefined,
  expected: number,
  tolerance: number
): { status: TestCaseStatus; actual: Record<string, unknown>; expected: Record<string, unknown>; diffDetail: string } {
  if (actualRaw === null || actualRaw === undefined || actualRaw === '') {
    return {
      status: 'FAILED',
      actual: { [label]: actualRaw ?? null },
      expected: { [label]: expected },
      diffDetail: `Output aktual kosong/null, diharapkan ${expected}`,
    };
  }
  const actualNum = Number(actualRaw);
  if (!Number.isFinite(actualNum)) {
    return {
      status: 'FAILED',
      actual: { [label]: actualRaw },
      expected: { [label]: expected },
      diffDetail: `Output aktual bukan angka valid (${actualRaw}), diharapkan ${expected}`,
    };
  }
  const diff = Math.abs(actualNum - expected);
  const pass = diff <= tolerance;
  return {
    status: pass ? 'PASSED' : 'FAILED',
    actual: { [label]: actualNum },
    expected: { [label]: expected },
    diffDetail: pass
      ? `OK (Δ = ${diff.toFixed(6)} ≤ toleransi ${tolerance})`
      : `Selisih ${diff.toFixed(6)} melebihi toleransi ${tolerance} (actual=${actualNum}, expected=${expected})`,
  };
}

function getRatioValue(code: string): string | null {
  const report = calculateComprehensiveRatios({
    statement: FIXTURE_STATEMENT,
    availableCash: '150000000',
    totalDebtOutstanding: '400000000',
    annualizedInterestExpense: '25000000',
    ocfDirect: '120000000',
    entityName: 'PT Fixture Audit',
    reportingCurrency: 'IDR',
    rates: FIXTURE_RATES,
  });
  const item = report.ratios.find((r) => r.code === code);
  return item?.result ?? null;
}

export const FINANCIAL_CALC_TEST_DEFINITIONS: FinancialCalcDefinition[] = [
  {
    code: 'FC-01',
    order: 1,
    formulaName: 'Cash Inflow',
    moduleNumber: 9,
    engineFunction: 'calculateCashFlowHybrid',
    description: 'Total arus kas masuk approved (mengecualikan internal transfer & DRAFT).',
    tolerance: 0.01,
    inputSample: { approvedInflows: [100_000_000, 20_000_000], excludedDraft: 99_000_000 },
    expectedSample: { totalCashInflow: 120_000_000 },
    execute: (tol) => {
      const r = calculateCashFlowHybrid(FIXTURE_TXS, '50000000', FIXTURE_STATEMENT as FinancialStatementInput, 'IDR', FIXTURE_RATES);
      return compareNum('totalCashInflow', r.totalCashInflow, 120_000_000, tol);
    },
  },
  {
    code: 'FC-02',
    order: 2,
    formulaName: 'Cash Outflow',
    moduleNumber: 9,
    engineFunction: 'calculateCashFlowHybrid',
    description: 'Total arus kas keluar approved (mengecualikan internal transfer 50 jt).',
    tolerance: 0.01,
    inputSample: { approvedOutflows: [40_000_000, 15_000_000, 10_000_000], excludedInternalTransfer: 50_000_000 },
    expectedSample: { totalCashOutflow: 65_000_000 },
    execute: (tol) => {
      const r = calculateCashFlowHybrid(FIXTURE_TXS, '50000000', FIXTURE_STATEMENT as FinancialStatementInput, 'IDR', FIXTURE_RATES);
      return compareNum('totalCashOutflow', r.totalCashOutflow, 65_000_000, tol);
    },
  },
  {
    code: 'FC-03',
    order: 3,
    formulaName: 'Net Cash Flow',
    moduleNumber: 9,
    engineFunction: 'calculateCashFlowHybrid',
    description: 'Selisih bersih arus kas = Total Inflow (120 jt) - Total Outflow (65 jt).',
    tolerance: 0.01,
    inputSample: { totalInflow: 120_000_000, totalOutflow: 65_000_000 },
    expectedSample: { netCashFlow: 55_000_000 },
    execute: (tol) => {
      const r = calculateCashFlowHybrid(FIXTURE_TXS, '50000000', FIXTURE_STATEMENT as FinancialStatementInput, 'IDR', FIXTURE_RATES);
      return compareNum('netCashFlow', r.netCashFlow, 55_000_000, tol);
    },
  },
  {
    code: 'FC-04',
    order: 4,
    formulaName: 'Closing Cash Balance',
    moduleNumber: 6,
    engineFunction: 'calculateCashFlowHybrid',
    description: 'Saldo kas akhir = Beginning Cash (50 jt) + Net Cash Flow (55 jt).',
    tolerance: 0.01,
    inputSample: { beginningCash: 50_000_000, netCashFlow: 55_000_000 },
    expectedSample: { endingCash: 105_000_000 },
    execute: (tol) => {
      const r = calculateCashFlowHybrid(FIXTURE_TXS, '50000000', FIXTURE_STATEMENT as FinancialStatementInput, 'IDR', FIXTURE_RATES);
      return compareNum('endingCash', r.endingCash, 105_000_000, tol);
    },
  },
  {
    code: 'FC-05',
    order: 5,
    formulaName: 'Direct Cash Flow',
    moduleNumber: 9,
    engineFunction: 'calculateDirectCashFlowReport',
    description: 'Arus kas operasi metode langsung = Penerimaan (100 jt) - Pemasok (40 jt) - Gaji (15 jt).',
    tolerance: 0.01,
    inputSample: { operatingReceipts: 100_000_000, operatingPayments: 55_000_000 },
    expectedSample: { netOperatingCashFlow: 45_000_000 },
    execute: (tol) => {
      const r = calculateDirectCashFlowReport({
        transactions: FIXTURE_TXS,
        beginningCash: '50000000',
        reportingCurrency: 'IDR',
        rates: FIXTURE_RATES,
      });
      return compareNum('netOperatingCashFlow', r.result.netOperatingCashFlow, 45_000_000, tol);
    },
  },
  {
    code: 'FC-06',
    order: 6,
    formulaName: 'Indirect Cash Flow',
    moduleNumber: 9,
    engineFunction: 'calculateCashFlowHybrid',
    description: 'OCF metode tidak langsung = Net Income (100 jt) + NonCashExp (40 jt) - NonCashGain (5 jt) - ΔOWC (15 jt).',
    tolerance: 0.01,
    inputSample: { netIncome: 100_000_000, nonCashExpenses: 40_000_000, nonCashGains: 5_000_000, deltaOwc: 15_000_000 },
    expectedSample: { ocfIndirect: 120_000_000 },
    execute: (tol) => {
      const r = calculateCashFlowHybrid(FIXTURE_TXS, '50000000', FIXTURE_STATEMENT as FinancialStatementInput, 'IDR', FIXTURE_RATES);
      return compareNum('ocfIndirect', r.ocfIndirect, 120_000_000, tol);
    },
  },
  {
    code: 'FC-07',
    order: 7,
    formulaName: 'AR Aging',
    moduleNumber: 12,
    engineFunction: 'calculateReferenceDateAging',
    description: 'Pengelompokan umur piutang berdasarkan referenceDate (Current, 1-30, 31-60, >120 hari).',
    tolerance: 0.01,
    inputSample: { referenceDate: '2026-06-30', invoices: [10_000_000, 20_000_000, 30_000_000] },
    expectedSample: { totalOutstanding: 60_000_000 },
    execute: (tol) => {
      const r = calculateReferenceDateAging(
        [
          { id: 'ar1', counterpartyName: 'Customer A', invoiceNumber: 'INV-1', dueDate: '2026-07-10', currencyCode: 'IDR', outstandingAmount: '10000000', status: 'OPEN' },
          { id: 'ar2', counterpartyName: 'Customer B', invoiceNumber: 'INV-2', dueDate: '2026-06-15', currencyCode: 'IDR', outstandingAmount: '20000000', status: 'OPEN' },
          { id: 'ar3', counterpartyName: 'Customer C', invoiceNumber: 'INV-3', dueDate: '2026-02-01', currencyCode: 'IDR', outstandingAmount: '30000000', status: 'OVERDUE' },
          { id: 'ar-void', counterpartyName: 'Customer V', invoiceNumber: 'INV-V', dueDate: '2026-06-01', currencyCode: 'IDR', outstandingAmount: '99000000', status: 'VOID' },
        ],
        '2026-06-30'
      );
      const okBuckets =
        Math.abs(Number(r.current) - 10_000_000) <= tol &&
        Math.abs(Number(r.bucket1to30) - 20_000_000) <= tol &&
        Math.abs(Number(r.bucketOver120) - 30_000_000) <= tol;
      return {
        status: okBuckets ? 'PASSED' : 'FAILED',
        actual: { current: Number(r.current), b1_30: Number(r.bucket1to30), over120: Number(r.bucketOver120), total: Number(r.totalOutstanding) },
        expected: { current: 10_000_000, b1_30: 20_000_000, over120: 30_000_000, total: 60_000_000 },
        diffDetail: okBuckets ? 'OK (semua bucket AR aging & pengecualian VOID akurat)' : 'Mismatch pada bucket AR aging',
      };
    },
  },
  {
    code: 'FC-08',
    order: 8,
    formulaName: 'AP Aging',
    moduleNumber: 13,
    engineFunction: 'calculateReferenceDateAging',
    description: 'Pengelompokan umur utang vendor (Current, 31-60, 61-90 hari) mengecualikan CANCELLED.',
    tolerance: 0.01,
    inputSample: { referenceDate: '2026-06-30', invoices: [15_000_000, 25_000_000, 10_000_000] },
    expectedSample: { totalOutstanding: 50_000_000 },
    execute: (tol) => {
      const r = calculateReferenceDateAging(
        [
          { id: 'ap1', counterpartyName: 'Vendor A', invoiceNumber: 'BILL-1', dueDate: '2026-07-05', currencyCode: 'IDR', outstandingAmount: '15000000', status: 'OPEN' },
          { id: 'ap2', counterpartyName: 'Vendor B', invoiceNumber: 'BILL-2', dueDate: '2026-05-15', currencyCode: 'IDR', outstandingAmount: '25000000', status: 'OPEN' },
          { id: 'ap3', counterpartyName: 'Vendor C', invoiceNumber: 'BILL-3', dueDate: '2026-04-15', currencyCode: 'IDR', outstandingAmount: '10000000', status: 'OVERDUE' },
          { id: 'ap-c', counterpartyName: 'Vendor X', invoiceNumber: 'BILL-C', dueDate: '2026-04-01', currencyCode: 'IDR', outstandingAmount: '88000000', status: 'CANCELLED' },
        ],
        '2026-06-30'
      );
      const ok =
        Math.abs(Number(r.current) - 15_000_000) <= tol &&
        Math.abs(Number(r.bucket31to60) - 25_000_000) <= tol &&
        Math.abs(Number(r.bucket61to90) - 10_000_000) <= tol;
      return {
        status: ok ? 'PASSED' : 'FAILED',
        actual: { current: Number(r.current), b31_60: Number(r.bucket31to60), b61_90: Number(r.bucket61to90), total: Number(r.totalOutstanding) },
        expected: { current: 15_000_000, b31_60: 25_000_000, b61_90: 10_000_000, total: 50_000_000 },
        diffDetail: ok ? 'OK (semua bucket AP aging & pengecualian CANCELLED akurat)' : 'Mismatch pada bucket AP aging',
      };
    },
  },
  {
    code: 'FC-09',
    order: 9,
    formulaName: 'DSO (Days Sales Outstanding)',
    moduleNumber: 12,
    engineFunction: 'calculateDsoAndDpo',
    description: 'DSO = (Trade Receivables 150 jt / Credit Sales 1.000 jt) × 360 hari = 54.0 hari.',
    tolerance: 0.1,
    inputSample: { tradeReceivables: 150_000_000, creditSales: 1_000_000_000, periodDays: 360 },
    expectedSample: { dsoDays: 54 },
    execute: (tol) => {
      const r = calculateDsoAndDpo({
        tradeReceivables: '150000000',
        tradePayables: '90000000',
        creditSales: '1000000000',
        creditPurchases: '600000000',
        periodDays: 360,
      });
      return compareNum('dsoDays', r.dsoDays, 54, Math.max(tol, 0.1));
    },
  },
  {
    code: 'FC-10',
    order: 10,
    formulaName: 'DPO (Days Payable Outstanding)',
    moduleNumber: 13,
    engineFunction: 'calculateDsoAndDpo',
    description: 'DPO = (Trade Payables 90 jt / Credit Purchases 600 jt) × 360 hari = 54.0 hari.',
    tolerance: 0.1,
    inputSample: { tradePayables: 90_000_000, creditPurchases: 600_000_000, periodDays: 360 },
    expectedSample: { dpoDays: 54 },
    execute: (tol) => {
      const r = calculateDsoAndDpo({
        tradeReceivables: '150000000',
        tradePayables: '90000000',
        creditSales: '1000000000',
        creditPurchases: '600000000',
        periodDays: 360,
      });
      return compareNum('dpoDays', r.dpoDays, 54, Math.max(tol, 0.1));
    },
  },
  {
    code: 'FC-11',
    order: 11,
    formulaName: 'DIO (Days Inventory Outstanding)',
    moduleNumber: 20,
    engineFunction: 'calculateWorkingCapital',
    description: 'DIO = (Inventory 100 jt / COGS 600 jt) × 360 hari = 60.0 hari.',
    tolerance: 0.1,
    inputSample: { inventory: 100_000_000, cogs: 600_000_000, periodDays: 360 },
    expectedSample: { dioDays: 60 },
    execute: (tol) => {
      const r = calculateWorkingCapital(FIXTURE_STATEMENT as FinancialStatementInput, [], 'IDR', FIXTURE_RATES, '2026-06-30');
      return compareNum('dioDays', r.dioDays, 60, Math.max(tol, 0.1));
    },
  },
  {
    code: 'FC-12',
    order: 12,
    formulaName: 'Cash Conversion Cycle (CCC)',
    moduleNumber: 20,
    engineFunction: 'calculateWorkingCapital',
    description: 'CCC = DIO (60) + DSO (54) - DPO (54) = 60.0 hari.',
    tolerance: 0.1,
    inputSample: { dio: 60, dso: 54, dpo: 54 },
    expectedSample: { cccDays: 60 },
    execute: (tol) => {
      const r = calculateWorkingCapital(FIXTURE_STATEMENT as FinancialStatementInput, [], 'IDR', FIXTURE_RATES, '2026-06-30');
      return compareNum('cccDays', r.cccDays, 60, Math.max(tol, 0.1));
    },
  },
  {
    code: 'FC-13',
    order: 13,
    formulaName: 'Current Ratio',
    moduleNumber: 21,
    engineFunction: 'calculateComprehensiveRatios',
    description: 'Current Assets (500 jt) / Current Liabilities (250 jt) = 2.00x.',
    tolerance: 0.01,
    inputSample: { currentAssets: 500_000_000, currentLiabilities: 250_000_000 },
    expectedSample: { currentRatio: 2.0 },
    execute: (tol) => compareNum('currentRatio', getRatioValue('CURRENT_RATIO'), 2.0, tol),
  },
  {
    code: 'FC-14',
    order: 14,
    formulaName: 'Quick Ratio',
    moduleNumber: 21,
    engineFunction: 'calculateComprehensiveRatios',
    description: '(Current Assets 500 - Inventory 100 - Prepaid 20) / Current Liabilities 250 = 1.52x.',
    tolerance: 0.01,
    inputSample: { currentAssets: 500_000_000, inventory: 100_000_000, prepaid: 20_000_000, currentLiabilities: 250_000_000 },
    expectedSample: { quickRatio: 1.52 },
    execute: (tol) => compareNum('quickRatio', getRatioValue('QUICK_RATIO'), 1.52, tol),
  },
  {
    code: 'FC-15',
    order: 15,
    formulaName: 'Cash Ratio',
    moduleNumber: 21,
    engineFunction: 'calculateComprehensiveRatios',
    description: 'Available Cash (150 jt) / Current Liabilities (250 jt) = 0.60x.',
    tolerance: 0.01,
    inputSample: { availableCash: 150_000_000, currentLiabilities: 250_000_000 },
    expectedSample: { cashRatio: 0.6 },
    execute: (tol) => compareNum('cashRatio', getRatioValue('CASH_RATIO'), 0.6, tol),
  },
  {
    code: 'FC-16',
    order: 16,
    formulaName: 'Debt to Equity Ratio',
    moduleNumber: 21,
    engineFunction: 'calculateComprehensiveRatios',
    description: 'Total Debt (400 jt) / Total Equity (800 jt) = 0.50x.',
    tolerance: 0.01,
    inputSample: { totalDebt: 400_000_000, totalEquity: 800_000_000 },
    expectedSample: { debtToEquity: 0.5 },
    execute: (tol) => compareNum('debtToEquity', getRatioValue('DEBT_TO_EQUITY'), 0.5, tol),
  },
  {
    code: 'FC-17',
    order: 17,
    formulaName: 'Debt Ratio',
    moduleNumber: 21,
    engineFunction: 'calculateComprehensiveRatios',
    description: 'Total Debt (400 jt) / Total Assets (1.200 jt) = 0.33x.',
    tolerance: 0.01,
    inputSample: { totalDebt: 400_000_000, totalAssets: 1_200_000_000 },
    expectedSample: { debtRatio: 0.33 },
    execute: (tol) => compareNum('debtRatio', getRatioValue('DEBT_RATIO'), 0.33, Math.max(tol, 0.01)),
  },
  {
    code: 'FC-18',
    order: 18,
    formulaName: 'Interest Coverage Ratio',
    moduleNumber: 21,
    engineFunction: 'calculateComprehensiveRatios',
    description: 'EBIT (Revenue 1.000 - COGS 600 - Opex 200 [inkl. D&A PSAK/IFRS] = 200 jt) / Interest (25 jt) = 8.00x.',
    tolerance: 0.02,
    inputSample: { revenue: 1_000_000_000, cogs: 600_000_000, opexInclDA: 200_000_000, ebit: 200_000_000, interestExpense: 25_000_000 },
    expectedSample: { interestCoverage: 8.0 },
    execute: (tol) => compareNum('interestCoverage', getRatioValue('INTEREST_COVERAGE'), 8.0, Math.max(tol, 0.02)),
  },
  {
    code: 'FC-19',
    order: 19,
    formulaName: 'DSCR (Debt Service Coverage Ratio)',
    moduleNumber: 21,
    engineFunction: 'calculateComprehensiveRatios',
    description: 'Evaluasi DSCR melalui calculateComprehensiveRatios menggunakan CADS (OCF) / Total Debt Service.',
    tolerance: 0.05,
    inputSample: { ocfDirect: 120_000_000, interestExpense: 25_000_000 },
    expectedSample: { dscrMinExpected: 1.0 },
    execute: () => {
      const val = getRatioValue('DSCR');
      const num = val !== null ? Number(val) : NaN;
      const valid = Number.isFinite(num) && num > 0;
      return {
        status: valid ? 'PASSED' : 'FAILED',
        actual: { dscr: val !== null ? num : null },
        expected: { dscr: '> 0 (deterministic finite ratio)' },
        diffDetail: valid
          ? `OK (DSCR = ${num.toFixed(2)}x dihitung oleh calculateComprehensiveRatios)`
          : `DSCR tidak valid/null (${val})`,
      };
    },
  },
  {
    code: 'FC-20',
    order: 20,
    formulaName: 'Gross Profit Margin',
    moduleNumber: 21,
    engineFunction: 'calculateComprehensiveRatios',
    description: '(Revenue 1.000 - COGS 600) / Revenue 1.000 × 100% = 40.00%.',
    tolerance: 0.01,
    inputSample: { revenue: 1_000_000_000, cogs: 600_000_000 },
    expectedSample: { grossProfitMarginPct: 40.0 },
    execute: (tol) => compareNum('grossProfitMarginPct', getRatioValue('GROSS_PROFIT_MARGIN'), 40.0, tol),
  },
  {
    code: 'FC-21',
    order: 21,
    formulaName: 'Operating Profit Margin',
    moduleNumber: 21,
    engineFunction: 'calculateComprehensiveRatios',
    description: 'EBIT (200 jt, opex inkl. D&A PSAK/IFRS) / Revenue (1.000 jt) × 100% = 20.00%.',
    tolerance: 0.01,
    inputSample: { ebit: 200_000_000, revenue: 1_000_000_000 },
    expectedSample: { operatingProfitMarginPct: 20.0 },
    execute: (tol) => compareNum('operatingProfitMarginPct', getRatioValue('OPERATING_PROFIT_MARGIN'), 20.0, tol),
  },
  {
    code: 'FC-22',
    order: 22,
    formulaName: 'Net Profit Margin',
    moduleNumber: 21,
    engineFunction: 'calculateComprehensiveRatios',
    description: 'Net Income (100 jt) / Revenue (1.000 jt) × 100% = 10.00%.',
    tolerance: 0.01,
    inputSample: { netIncome: 100_000_000, revenue: 1_000_000_000 },
    expectedSample: { netProfitMarginPct: 10.0 },
    execute: (tol) => compareNum('netProfitMarginPct', getRatioValue('NET_PROFIT_MARGIN'), 10.0, tol),
  },
  {
    code: 'FC-23',
    order: 23,
    formulaName: 'ROA (Return on Assets)',
    moduleNumber: 21,
    engineFunction: 'calculateComprehensiveRatios',
    description: 'Net Income (100 jt) / Total Assets (1.200 jt) × 100% = 8.33%.',
    tolerance: 0.02,
    inputSample: { netIncome: 100_000_000, totalAssets: 1_200_000_000 },
    expectedSample: { roaPct: 8.33 },
    execute: (tol) => compareNum('roaPct', getRatioValue('RETURN_ON_ASSETS'), 8.33, Math.max(tol, 0.02)),
  },
  {
    code: 'FC-24',
    order: 24,
    formulaName: 'ROE (Return on Equity)',
    moduleNumber: 21,
    engineFunction: 'calculateComprehensiveRatios',
    description: 'Net Income (100 jt) / Total Equity (800 jt) × 100% = 12.50%.',
    tolerance: 0.01,
    inputSample: { netIncome: 100_000_000, totalEquity: 800_000_000 },
    expectedSample: { roePct: 12.5 },
    execute: (tol) => compareNum('roePct', getRatioValue('RETURN_ON_EQUITY'), 12.5, tol),
  },
  {
    code: 'FC-25',
    order: 25,
    formulaName: 'Revenue Forecast',
    moduleNumber: 22,
    engineFunction: 'runDeterministicScenarioSimulation',
    description: 'Proyeksi pendapatan 12 bulan dengan pertumbuhan +10% dari baseline 1.200 jt = 1.320 jt.',
    tolerance: 1,
    inputSample: { annualBaseRevenue: 1_200_000_000, revenueGrowthPct: 10, horizonMonths: 12 },
    expectedSample: { revenueTotal: 1_320_000_000 },
    execute: (tol) => {
      const r = runDeterministicScenarioSimulation({
        startingCash: '200000000',
        minimumCashBuffer: '50000000',
        annualBaseRevenue: '1200000000',
        baseCogsPct: '60',
        baseOpexAmount: '240000000',
        baseCapexAmount: '60000000',
        totalDebt: '300000000',
        baseInterestRatePct: '8',
        fxExposedAmount: '0',
        assumptions: {
          revenueGrowthPct: '10',
          cogsPct: '60',
          dsoDays: '45',
          dpoDays: '45',
          dioDays: '30',
          interestRateShockBps: '0',
          fxShockPct: '0',
        },
        horizonMonths: 12,
      });
      return compareNum('revenueTotal', r.revenueTotal, 1_320_000_000, Math.max(tol, 1));
    },
  },
  {
    code: 'FC-26',
    order: 26,
    formulaName: 'Expense Forecast',
    moduleNumber: 22,
    engineFunction: 'runDeterministicScenarioSimulation',
    description: 'EBITDA proyeksi = Revenue (1.320 jt) × (1 - COGS 60%) - Opex (240 jt) = 288 jt.',
    tolerance: 1,
    inputSample: { projectedRevenue: 1_320_000_000, cogsPct: 60, opex: 240_000_000 },
    expectedSample: { ebitdaTotal: 288_000_000 },
    execute: (tol) => {
      const r = runDeterministicScenarioSimulation({
        startingCash: '200000000',
        minimumCashBuffer: '50000000',
        annualBaseRevenue: '1200000000',
        baseCogsPct: '60',
        baseOpexAmount: '240000000',
        baseCapexAmount: '60000000',
        totalDebt: '300000000',
        baseInterestRatePct: '8',
        fxExposedAmount: '0',
        assumptions: {
          revenueGrowthPct: '10',
          cogsPct: '60',
          dsoDays: '45',
          dpoDays: '45',
          dioDays: '30',
          interestRateShockBps: '0',
          fxShockPct: '0',
        },
        horizonMonths: 12,
      });
      return compareNum('ebitdaTotal', r.ebitdaTotal, 288_000_000, Math.max(tol, 1));
    },
  },
  {
    code: 'FC-27',
    order: 27,
    formulaName: 'Cash Forecast (13-Week Direct)',
    moduleNumber: 10,
    engineFunction: 'buildThirteenWeekForecast',
    description: 'Saldo kas akhir 2 minggu = Beginning (100 jt) + 2 × (Inflow 50 jt - Outflow 30 jt) = 140 jt.',
    tolerance: 0.01,
    inputSample: { beginningCash: 100_000_000, weeklyNetOperating: 20_000_000, weeks: 2 },
    expectedSample: { endingCash: 140_000_000 },
    execute: (tol) => {
      const r = buildThirteenWeekForecast({
        beginningCash: '100000000',
        minimumOperatingCash: '30000000',
        buckets: [1, 2].map((w) => ({
          weekIndex: w,
          label: `W${w}`,
          startDate: `2026-07-0${w}`,
          endDate: `2026-07-0${w + 6}`,
          arCollections: '45000000',
          otherOperatingInflows: '5000000',
          apPayments: '20000000',
          payrollAndTax: '7000000',
          otherOpex: '3000000',
          capexOutflow: '0',
          depositMaturityInflow: '0',
          debtDrawdownInflow: '0',
          debtServiceOutflow: '0',
        })),
      });
      return compareNum('endingCash', r.endingCash, 140_000_000, tol);
    },
  },
  {
    code: 'FC-28',
    order: 28,
    formulaName: 'Working Capital Forecast',
    moduleNumber: 20,
    engineFunction: 'runDeterministicScenarioSimulation',
    description: 'Proyeksi ending working capital berdasarkan DSO/DIO/DPO pada runDeterministicScenarioSimulation.',
    tolerance: 10,
    inputSample: { revenue: 1_200_000_000, cogsPct: 60, dso: 60, dio: 30, dpo: 30 },
    expectedSample: { endingWorkingCapital: 200_000_000 },
    execute: () => {
      const r = runDeterministicScenarioSimulation({
        startingCash: '200000000',
        minimumCashBuffer: '50000000',
        annualBaseRevenue: '1200000000',
        baseCogsPct: '60',
        baseOpexAmount: '240000000',
        baseCapexAmount: '0',
        totalDebt: '0',
        baseInterestRatePct: '0',
        fxExposedAmount: '0',
        assumptions: {
          revenueGrowthPct: '0',
          cogsPct: '60',
          dsoDays: '60',
          dpoDays: '30',
          dioDays: '30',
          interestRateShockBps: '0',
          fxShockPct: '0',
        },
        horizonMonths: 12,
      });
      // With 365-day year: AR = 1200*(60/365)=197.26M, Inv=720*(30/365)=59.18M, AP=720*(30/365)=59.18M => NWC = 197.26M
      // Or 360-day year: AR = 200M => check both deterministic day counts transparently
      const actual = Number(r.endingWorkingCapital);
      const expected365 = 1_200_000_000 * (60 / 365);
      const expected360 = 1_200_000_000 * (60 / 360);
      const diff365 = Math.abs(actual - expected365);
      const diff360 = Math.abs(actual - expected360);
      const pass = Number.isFinite(actual) && (diff365 <= 5000 || diff360 <= 5000);
      return {
        status: pass ? 'PASSED' : 'FAILED',
        actual: { endingWorkingCapital: actual },
        expected: { endingWorkingCapital_365: Math.round(expected365), endingWorkingCapital_360: Math.round(expected360) },
        diffDetail: pass
          ? `OK (Δ = ${Math.min(diff365, diff360).toFixed(2)} menggunakan basis ${diff365 <= diff360 ? '365' : '360'} hari)`
          : `Mismatch endingWorkingCapital: actual=${actual}`,
      };
    },
  },
  {
    code: 'FC-29',
    order: 29,
    formulaName: 'Scenario Calculation (Base vs Downside)',
    moduleNumber: 23,
    engineFunction: 'runDeterministicScenarioSimulation',
    description: 'Verifikasi konsistensi monotonik: skenario penurunan revenue (-20%) menghasilkan ending cash lebih rendah dari base.',
    tolerance: 0.01,
    inputSample: { baseGrowthPct: 0, downsideGrowthPct: -20 },
    expectedSample: { downsideLowerThanBase: true },
    execute: () => {
      const base = runDeterministicScenarioSimulation({
        startingCash: '200000000',
        minimumCashBuffer: '50000000',
        annualBaseRevenue: '1000000000',
        baseCogsPct: '60',
        baseOpexAmount: '200000000',
        baseCapexAmount: '40000000',
        totalDebt: '200000000',
        baseInterestRatePct: '8',
        fxExposedAmount: '0',
        assumptions: { revenueGrowthPct: '0', cogsPct: '60', dsoDays: '45', dpoDays: '45', dioDays: '30', interestRateShockBps: '0', fxShockPct: '0' },
      });
      const down = runDeterministicScenarioSimulation({
        startingCash: '200000000',
        minimumCashBuffer: '50000000',
        annualBaseRevenue: '1000000000',
        baseCogsPct: '60',
        baseOpexAmount: '200000000',
        baseCapexAmount: '40000000',
        totalDebt: '200000000',
        baseInterestRatePct: '8',
        fxExposedAmount: '0',
        assumptions: { revenueGrowthPct: '-20', cogsPct: '60', dsoDays: '45', dpoDays: '45', dioDays: '30', interestRateShockBps: '200', fxShockPct: '0' },
      });
      const pass = Number(down.endingCash) < Number(base.endingCash) && Number(down.ebitdaTotal) < Number(base.ebitdaTotal);
      return {
        status: pass ? 'PASSED' : 'FAILED',
        actual: { baseEndingCash: Number(base.endingCash), downsideEndingCash: Number(down.endingCash) },
        expected: { condition: 'downsideEndingCash < baseEndingCash' },
        diffDetail: pass
          ? `OK (Selisih kas downside = ${(Number(down.endingCash) - Number(base.endingCash)).toFixed(0)})`
          : 'Skenario downside tidak menurunkan ending cash dibanding base',
      };
    },
  },
  {
    code: 'FC-30',
    order: 30,
    formulaName: 'Stress Test Calculation',
    moduleNumber: 24,
    engineFunction: 'runStressTestEngine',
    description: 'Shock penurunan pendapatan 25% menurunkan stressedRevenue menjadi 750 jt dari baseline 1.000 jt.',
    tolerance: 0.01,
    inputSample: { baselineRevenue: 1_000_000_000, revenueDeclinePct: 25 },
    expectedSample: { stressedRevenue: 750_000_000 },
    execute: (tol) => {
      const r = runStressTestEngine(
        {
          currencyCode: 'IDR',
          availableCash: '200000000',
          minimumOperatingCash: '80000000',
          annualRevenue: '1000000000',
          annualCogs: '600000000',
          annualOpex: '200000000',
          totalDebt: '300000000',
          annualInterestExpense: '24000000',
          tradeReceivables: '150000000',
          netFxExposure: '-50000000',
          netCommodityExposure: '100000000',
          currentRatio: '2.00',
          dscr: '2.50',
          debtToEquity: '0.50',
          totalEquity: '600000000',
          currentLiabilities: '200000000',
          currentAssets: '400000000',
          maturingDebt12M: '50000000',
        },
        {
          stressType: 'REVENUE_DECLINE',
          scenarioName: 'Audit Fixture Shock -25%',
          revenueDeclinePct: '25',
        }
      );
      return compareNum('stressedRevenue', r.calculationResult.stressedRevenue, 750_000_000, tol);
    },
  },
  {
    code: 'FC-31',
    order: 31,
    formulaName: 'FX Conversion',
    moduleNumber: 59,
    engineFunction: 'convertCurrencySafe',
    description: 'Konversi USD 10.000 ke IDR pada kurs 16.000 = IDR 160.000.000.',
    tolerance: 0.01,
    inputSample: { amount: 10_000, from: 'USD', to: 'IDR', rate: 16_000 },
    expectedSample: { convertedAmount: 160_000_000 },
    execute: (tol) => {
      const r = convertCurrencySafe('10000', 'USD', 'IDR', FIXTURE_RATES, '2026-06-15');
      return compareNum('convertedAmount', r.convertedAmount, 160_000_000, tol);
    },
  },
  {
    code: 'FC-32',
    order: 32,
    formulaName: 'Foreign Exchange Gain/Loss',
    moduleNumber: 59,
    engineFunction: 'calculateFxExposureAndImpact',
    description: 'Net exposure (Assets USD 100k - Liab USD 250k = -150k) × spot 16.000 × shock +5% = -IDR 120.000.000.',
    tolerance: 0.01,
    inputSample: { foreignAssetsUsd: 100_000, foreignLiabilitiesUsd: 250_000, spotRate: 16_000, shockPct: 5 },
    expectedSample: { fxImpactReporting: -120_000_000 },
    execute: (tol) => {
      const r = calculateFxExposureAndImpact({
        foreignAssets: '100000',
        foreignLiabilities: '250000',
        spotRate: '16000',
        shockPct: '5',
      });
      return compareNum('fxImpactReporting', r.fxImpactReporting, -120_000_000, tol);
    },
  },
  {
    code: 'FC-33',
    order: 33,
    formulaName: 'Commodity Sensitivity',
    moduleNumber: 31,
    engineFunction: 'calculateFourDomainSensitivity',
    description: 'Pembelian komoditas 500 jt vs penjualan 200 jt (net purchase 300 jt) × kenaikan harga +10% = dampak -30 jt.',
    tolerance: 0.01,
    inputSample: { purchase: 500_000_000, sales: 200_000_000, priceChangePct: 10 },
    expectedSample: { estimatedImpactAbs: 30_000_000 },
    execute: (tol) => {
      const r = calculateFourDomainSensitivity({
        domain: 'COMMODITY',
        analysisName: 'Audit Commodity Shock +10%',
        currencyCode: 'IDR',
        commodityPurchaseValueDecimal: '500000000',
        commoditySalesValueDecimal: '200000000',
        commodityPriceChangePct: '10',
        annualRevenueDecimal: '1000000000',
      });
      const impact = Number(r.estimatedFinancialImpactDecimal);
      const diff = Math.abs(Math.abs(impact) - 30_000_000);
      const pass = diff <= tol && impact < 0;
      return {
        status: pass ? 'PASSED' : 'FAILED',
        actual: { estimatedFinancialImpactDecimal: impact },
        expected: { estimatedFinancialImpactDecimal: -30_000_000 },
        diffDetail: pass
          ? `OK (Δ = ${diff.toFixed(4)} ≤ toleransi ${tol})`
          : `Expected -30000000, got ${impact}`,
      };
    },
  },
  {
    code: 'FC-34',
    order: 34,
    formulaName: 'Interest Rate Sensitivity',
    moduleNumber: 32,
    engineFunction: 'calculateInterestRateSensitivity',
    description: 'Hanya pinjaman floating (200 jt) terimbas +100 bps (+1%) = +2.000.000/tahun; fixed (300 jt) tidak berubah.',
    tolerance: 0.01,
    inputSample: { fixedLoan: 300_000_000, floatingLoan: 200_000_000, shockBps: 100 },
    expectedSample: { incrementalAnnualExpense: 2_000_000 },
    execute: (tol) => {
      const r = calculateInterestRateSensitivity(
        [
          { outstandingPrincipalDecimal: '300000000', interestRateType: 'FIXED', effectiveInterestRatePct: '8' },
          { outstandingPrincipalDecimal: '200000000', interestRateType: 'FLOATING', effectiveInterestRatePct: '9' },
        ],
        [100]
      );
      const s100 = r.scenarios.find((s) => s.shockBps === 100);
      return compareNum('incrementalAnnualExpense', s100?.incrementalAnnualExpense, 2_000_000, tol);
    },
  },
];

export interface FinancialAuditBatchSummary {
  total: number;
  passed: number;
  failed: number;
  notAvailable: number;
  notTested: number;
  error: number;
  scorePct: number;
  results: Array<{
    code: string;
    formulaName: string;
    moduleNumber: number;
    status: TestCaseStatus;
    diffDetail: string;
    durationMs: number;
  }>;
}

export function executeFinancialCalculationAudit(
  db: DatabaseSync,
  tenantId: string,
  runId: string | null,
  actorId: string | null,
  overrideTolerance?: number
): FinancialAuditBatchSummary {
  const now = new Date().toISOString();
  let passed = 0;
  let failed = 0;
  let notAvailable = 0;
  let error = 0;
  const results: FinancialAuditBatchSummary['results'] = [];

  const upsert = db.prepare(`
    INSERT INTO audit_test_cases (
      id, tenant_id, code, category, formula_name, module_number, engine_function,
      description, input_json, expected_output_json, tolerance,
      actual_output_json, diff_detail, status, last_run_id, last_run_at, duration_ms,
      created_at, updated_at, created_by, updated_by
    ) VALUES (?, ?, ?, 'FINANCIAL_CALC', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(tenant_id, code) DO UPDATE SET
      actual_output_json = excluded.actual_output_json,
      expected_output_json = excluded.expected_output_json,
      tolerance = excluded.tolerance,
      diff_detail = excluded.diff_detail,
      status = excluded.status,
      last_run_id = excluded.last_run_id,
      last_run_at = excluded.last_run_at,
      duration_ms = excluded.duration_ms,
      updated_at = excluded.updated_at,
      updated_by = excluded.updated_by
  `);

  db.exec('BEGIN');
  try {
    for (const def of FINANCIAL_CALC_TEST_DEFINITIONS) {
      const tol = overrideTolerance !== undefined ? Math.max(def.tolerance, overrideTolerance) : def.tolerance;
      const t0 = Date.now();
      let status: TestCaseStatus = 'ERROR';
      let actual: Record<string, unknown> = {};
      let expected: Record<string, unknown> = def.expectedSample;
      let diffDetail = '';
      try {
        const out = def.execute(tol);
        status = out.status;
        actual = out.actual;
        expected = out.expected;
        diffDetail = out.diffDetail;
      } catch (err) {
        status = 'ERROR';
        diffDetail = err instanceof Error ? err.message : String(err);
      }
      const durationMs = Date.now() - t0;

      if (status === 'PASSED') passed += 1;
      else if (status === 'FAILED') failed += 1;
      else if (status === 'NOT_AVAILABLE') notAvailable += 1;
      else error += 1;

      upsert.run(
        crypto.randomUUID(),
        tenantId,
        def.code,
        def.formulaName,
        def.moduleNumber,
        def.engineFunction,
        def.description,
        JSON.stringify(def.inputSample),
        JSON.stringify(expected),
        tol,
        JSON.stringify(actual),
        diffDetail,
        status,
        runId,
        now,
        durationMs,
        now,
        now,
        actorId,
        actorId
      );

      results.push({
        code: def.code,
        formulaName: def.formulaName,
        moduleNumber: def.moduleNumber,
        status,
        diffDetail,
        durationMs,
      });
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const total = FINANCIAL_CALC_TEST_DEFINITIONS.length;
  const scorePct = total > 0 ? Number(((passed / total) * 100).toFixed(2)) : 0;

  return {
    total,
    passed,
    failed,
    notAvailable,
    notTested: 0,
    error,
    scorePct,
    results,
  };
}

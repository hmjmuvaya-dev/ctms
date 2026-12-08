import { describe, expect, it } from 'vitest';
import {
  calculateBreakEven,
  calculateBudgetVariance,
  calculateCashFlowHybrid,
  calculateCashPosition,
  calculateInterestForDays,
  calculateMacroImpactScore,
  calculateProfitabilityLiquidity,
  calculateTreasuryMetrics,
  calculateWorkingCapital,
  convertAmount,
  runScenarioSimulation,
} from '../lib/financial-engine/calculations';
import {
  calculateBankBalanceAtCutoff,
  calculateDetailedCashPosition,
} from '../lib/financial-engine/cash-position';
import { calculateDirectCashFlowReport } from '../lib/financial-engine/cash-flow';
import { convertCurrencySafe } from '../lib/financial-engine/currency-conversion';
import {
  ArApItem,
  BankAccount,
  BudgetLine,
  CashTransaction,
  ExchangeRate,
  FinancialStatementInput,
  TreasuryInstrument,
} from '../types/ctms';

const sampleRates: ExchangeRate[] = [
  {
    id: 'r1',
    tenantId: 't1',
    fromCurrency: 'USD',
    toCurrency: 'IDR',
    rate: '15000.00',
    effectiveDate: '2026-11-29',
    source: 'BI',
    createdAt: '2026-11-29',
  },
];

describe('Financial Calculation Engine — Precision & Correctness', () => {
  it('computes Cash Position with explicit FX conversion and never sums raw different currencies', () => {
    const accounts: BankAccount[] = [
      {
        id: 'b1',
        tenantId: 't1',
        companyId: 'c1',
        branchId: null,
        accountName: 'Kas Kecil',
        bankName: 'Tunai',
        accountNumber: 'K-1',
        accountType: 'CASH_ON_HAND',
        currencyCode: 'IDR',
        balanceDecimal: '100000000.00',
        restrictedDecimal: '0.00',
        blockedDecimal: '0.00',
        minimumOperatingDecimal: '20000000.00',
        lastSyncedAt: '2026-11-29',
        createdAt: '2026-11-29',
      },
      {
        id: 'b2',
        tenantId: 't1',
        companyId: 'c1',
        branchId: null,
        accountName: 'Bank USD',
        bankName: 'BCA',
        accountNumber: 'U-1',
        accountType: 'OPERATING',
        currencyCode: 'USD',
        balanceDecimal: '10000.00', // 150,000,000 IDR
        restrictedDecimal: '1000.00', // 15,000,000 IDR
        blockedDecimal: '0.00',
        minimumOperatingDecimal: '2000.00', // 30,000,000 IDR
        lastSyncedAt: '2026-11-29',
        createdAt: '2026-11-29',
      },
    ];

    const pos = calculateCashPosition(accounts, '180000000.00', 'IDR', sampleRates);
    expect(pos.cashOnHand).toBe('100000000.00');
    expect(pos.bankBalance).toBe('150000000.00');
    expect(pos.totalCash).toBe('250000000.00');
    expect(pos.availableCash).toBe('235000000.00');
    expect(pos.excessCash).toBe('185000000.00');
    expect(pos.cashPositionGap).toBe('55000000.00');

    expect(() => convertAmount('100', 'EUR', 'IDR', sampleRates)).toThrow();
  });

  it('reconciles Hybrid Direct and Indirect OCF accurately', () => {
    const txs: CashTransaction[] = [
      {
        id: 'tx1',
        tenantId: 't1',
        companyId: 'c1',
        branchId: null,
        departmentId: null,
        bankAccountId: 'b1',
        fiscalPeriodId: null,
        direction: 'INFLOW',
        category: 'OPERATING',
        directLineType: 'CUSTOMER_COLLECTION',
        description: 'Tagihan',
        counterparty: 'Cust',
        currencyCode: 'IDR',
        amountDecimal: '500000000.00',
        transactionDate: '2026-11-10',
        isIntercompany: false,
        intercompanyCounterpartyId: null,
        status: 'APPROVED',
        makerId: 'u1',
        checkerId: 'u2',
        idempotencyKey: null,
        createdAt: '2026-11-10',
      },
      {
        id: 'tx2',
        tenantId: 't1',
        companyId: 'c1',
        branchId: null,
        departmentId: null,
        bankAccountId: 'b1',
        fiscalPeriodId: null,
        direction: 'OUTFLOW',
        category: 'OPERATING',
        directLineType: 'SUPPLIER_PAYMENT',
        description: 'Bahan baku',
        counterparty: 'Vend',
        currencyCode: 'IDR',
        amountDecimal: '200000000.00',
        transactionDate: '2026-11-12',
        isIntercompany: false,
        intercompanyCounterpartyId: null,
        status: 'APPROVED',
        makerId: 'u1',
        checkerId: 'u2',
        idempotencyKey: null,
        createdAt: '2026-11-12',
      },
    ];

    const stmt: FinancialStatementInput = {
      id: 's1',
      tenantId: 't1',
      companyId: 'c1',
      periodCode: '2026-11',
      currencyCode: 'IDR',
      revenue: '500000000.00',
      cogs: '200000000.00',
      opex: '0.00',
      depreciation: '50000000.00',
      amortization: '0.00',
      interestIncome: '0.00',
      interestExpense: '0.00',
      taxExpense: '0.00',
      netIncome: '250000000.00',
      nonCashExpenses: '50000000.00',
      nonCashGains: '0.00',
      changeInOperatingWorkingCapital: '0.00',
      currentAssets: '600000000.00',
      inventory: '100000000.00',
      prepaidExpenses: '0.00',
      tradeReceivables: '150000000.00',
      tradePayables: '80000000.00',
      currentLiabilities: '200000000.00',
      totalDebt: '100000000.00',
      totalEquity: '400000000.00',
      averageInvestedCapital: '500000000.00',
      nopat: '250000000.00',
      capex: '50000000.00',
      creditSales: '500000000.00',
      creditPurchases: '200000000.00',
      periodDays: 30,
      fixedCost: '100000000.00',
      variableCostRatio: '0.4',
      updatedAt: '2026-11-29',
    };

    const cf = calculateCashFlowHybrid(txs, '100000000.00', stmt, 'IDR', sampleRates);
    expect(cf.ocfDirect).toBe('300000000.00');
    expect(cf.ocfIndirect).toBe('300000000.00');
    expect(cf.reconciliationStatus).toBe('reconciled');
    expect(cf.endingCash).toBe('400000000.00');

    const wc = calculateWorkingCapital(stmt, [] as ArApItem[], 'IDR', sampleRates, '2026-11-29');
    expect(wc.dsoDays).toBe('9.0'); // 150/500 * 30
    expect(wc.dpoDays).toBe('12.0'); // 80/200 * 30
    expect(wc.dioDays).toBe('15.0'); // 100/200 * 30
    expect(wc.cccDays).toBe('12.0'); // 15 + 9 - 12

    const prof = calculateProfitabilityLiquidity(stmt, '235000000.00', cf.ocfDirect, '0.00', wc.cccDays, 'IDR', sampleRates);
    expect(prof.cashRunwayStatus).toBe('CASH_GENERATING');
    expect(prof.cashRunwayMonths).toBeNull();
    expect(prof.currentRatio).toBe('3.00');
    expect(prof.quickRatio).toBe('2.50');
  });

  it('computes Treasury Interest, Weighted Avg Rate, and Budget Favorability correctly', () => {
    const int90 = calculateInterestForDays('1000000000', '12.0', 90, 360);
    expect(int90.toFixed(2)).toBe('30000000.00');

    const instruments: TreasuryInstrument[] = [
      {
        id: 'i1',
        tenantId: 't1',
        companyId: 'c1',
        instrumentType: 'LOAN',
        name: 'Loan A',
        counterpartyBank: 'Mandiri',
        currencyCode: 'IDR',
        principalDecimal: '100000000.00',
        outstandingDecimal: '100000000.00',
        annualInterestRatePct: '10.00',
        dayCountBasis: 360,
        startDate: '2026-01-01',
        maturityDate: '2027-01-01',
        covenantMinDscr: '1.25',
        status: 'ACTIVE',
        createdAt: '2026-01-01',
      },
      {
        id: 'i2',
        tenantId: 't1',
        companyId: 'c1',
        instrumentType: 'LOAN',
        name: 'Loan B',
        counterpartyBank: 'BCA',
        currencyCode: 'IDR',
        principalDecimal: '100000000.00',
        outstandingDecimal: '100000000.00',
        annualInterestRatePct: '6.00',
        dayCountBasis: 360,
        startDate: '2026-01-01',
        maturityDate: '2027-01-01',
        covenantMinDscr: '1.25',
        status: 'ACTIVE',
        createdAt: '2026-01-01',
      },
    ];
    const tr = calculateTreasuryMetrics(instruments, '50000000.00', null, '0.00', 'IDR', sampleRates);
    expect(tr.weightedAverageInterestRatePct).toBe('8.00');
    expect(tr.netDebt).toBe('150000000.00');

    const budgets: BudgetLine[] = [
      {
        id: 'b1',
        tenantId: 't1',
        companyId: 'c1',
        periodCode: '2026-11',
        categoryName: 'Sales',
        accountNature: 'REVENUE',
        currencyCode: 'IDR',
        budgetDecimal: '100.00',
        actualDecimal: '120.00',
        createdAt: '2026-11-01',
      },
      {
        id: 'b2',
        tenantId: 't1',
        companyId: 'c1',
        periodCode: '2026-11',
        categoryName: 'OPEX',
        accountNature: 'EXPENSE',
        currencyCode: 'IDR',
        budgetDecimal: '100.00',
        actualDecimal: '120.00',
        createdAt: '2026-11-01',
      },
    ];
    const vars = calculateBudgetVariance(budgets, 'IDR', sampleRates);
    expect(vars[0].status).toBe('FAVORABLE');
    expect(vars[1].status).toBe('UNFAVORABLE');
  });

  it('guards Break-Even invalid margin, runs 12-month Scenario chain, and calculates Macro Impact Score', () => {
    const invalidBe = calculateBreakEven('1000', '50', '60');
    expect(invalidBe.status).toBe('INVALID_MARGIN');
    expect(invalidBe.breakEvenQuantity).toBeNull();

    const sim = runScenarioSimulation({
      scenarioType: 'STRESS',
      horizonMonths: 6,
      beginningCash: '500000000.00',
      minimumOperatingCash: '200000000.00',
      baseMonthlyRevenue: '300000000.00',
      revenueGrowthPct: '-10.0',
      cogsPct: '70.0',
      opexMonthly: '60000000.00',
      payrollMonthly: '50000000.00',
      monthlyCapex: '20000000.00',
      monthlyDebtService: '30000000.00',
      interestRateShockBps: '200',
      fxShockPct: '10.0',
      dsoDays: '60',
      dpoDays: '30',
      dioDays: '45',
      taxRatePct: '22.0',
      depreciationMonthly: '10000000.0',
    });
    expect(sim.monthlySeries.length).toBe(6);
    expect(sim.monthlySeries[1].beginningCash).toBe(sim.monthlySeries[0].endingCash);

    const macro = calculateMacroImpactScore({
      exposureScore: 80,
      probabilityScore: 80,
      severityScore: 60,
      urgencyScore: 70,
      durationScore: 50,
      industryRelevanceScore: 90,
      exposureBaseDecimal: '1000000000.00',
      direction: 'NEGATIVE',
    });

    // 0.25*80 + 0.20*80 + 0.20*60 + 0.10*70 + 0.10*50 + 0.15*90 = 20+16+12+7+5+13.5 = 73.50
    expect(macro.impactScore).toBe('73.50');
    expect(Number(macro.estimatedFinancialImpactDecimal)).toBeLessThan(0);
  });

  it('Phase 1 Cash Position: handles empty data, Not Configured gap, missing FX rate as UNAVAILABLE, and cut-off ledger', () => {
    const emptyPos = calculateDetailedCashPosition({
      accounts: [],
      transactions: [],
      reportingCurrency: 'IDR',
      rates: sampleRates,
      cutoffDate: '2026-11-30',
      requiredLiquidity: null,
    });
    expect(emptyPos.result.totalCash).toBe('0.00');
    expect(emptyPos.result.gapStatus).toBe('NOT_CONFIGURED');
    expect(emptyPos.result.cashPositionGap).toBeNull();

    const bankCny: BankAccount = {
      id: 'b-cny',
      tenantId: 't1',
      companyId: 'c1',
      branchId: null,
      accountName: 'Bank CNY',
      bankName: 'ICBC',
      accountNumber: '****8888',
      accountType: 'OPERATING',
      currencyCode: 'CNY',
      openingBalanceDecimal: '1000.00',
      openingBalanceDate: '2026-11-01',
      balanceDecimal: '1500.00',
      restrictedDecimal: '0.00',
      blockedDecimal: '0.00',
      minimumOperatingDecimal: '0.00',
      lastSyncedAt: '2026-11-29',
      createdAt: '2026-11-01',
    };

    const convMissing = convertCurrencySafe('1500.00', 'CNY', 'IDR', sampleRates, '2026-11-29');
    expect(convMissing.conversionMethod).toBe('UNAVAILABLE');
    expect(convMissing.convertedAmount).toBeNull();

    const posWithUnconverted = calculateDetailedCashPosition({
      accounts: [bankCny],
      reportingCurrency: 'IDR',
      rates: sampleRates,
      cutoffDate: '2026-11-29',
    });
    expect(posWithUnconverted.result.unconvertedCurrencies.length).toBe(1);
    expect(posWithUnconverted.result.unconvertedCurrencies[0].currencyCode).toBe('CNY');

    const cutoffTxs: CashTransaction[] = [
      {
        id: 't-ap',
        tenantId: 't1',
        companyId: 'c1',
        branchId: null,
        departmentId: null,
        bankAccountId: 'b-cny',
        fiscalPeriodId: null,
        direction: 'INFLOW',
        category: 'OPERATING',
        directLineType: 'CUSTOMER_COLLECTION',
        description: 'Approved Inflow',
        counterparty: 'C1',
        currencyCode: 'CNY',
        amountDecimal: '500.00',
        transactionDate: '2026-11-10',
        valueDate: '2026-11-10',
        isIntercompany: false,
        intercompanyCounterpartyId: null,
        status: 'APPROVED',
        makerId: 'u1',
        checkerId: 'u2',
        idempotencyKey: null,
        createdAt: '2026-11-10',
      },
      {
        id: 't-draft',
        tenantId: 't1',
        companyId: 'c1',
        branchId: null,
        departmentId: null,
        bankAccountId: 'b-cny',
        fiscalPeriodId: null,
        direction: 'OUTFLOW',
        category: 'OPERATING',
        directLineType: 'SUPPLIER_PAYMENT',
        description: 'Draft must be ignored',
        counterparty: 'V1',
        currencyCode: 'CNY',
        amountDecimal: '400.00',
        transactionDate: '2026-11-12',
        valueDate: '2026-11-12',
        isIntercompany: false,
        intercompanyCounterpartyId: null,
        status: 'DRAFT',
        makerId: 'u1',
        checkerId: null,
        idempotencyKey: null,
        createdAt: '2026-11-12',
      },
    ];
    const cutoff = calculateBankBalanceAtCutoff(bankCny, cutoffTxs, '2026-11-15');
    expect(cutoff.endingBalance).toBe('1500.00');
    expect(cutoff.includedTransactionIds).toEqual(['t-ap']);
  });

  it('Phase 1 Direct Cash Flow Report: groups DAILY/WEEKLY/MONTHLY, ignores DRAFT/CANCELLED, preserves cash reconciliation', () => {
    const txs: CashTransaction[] = [
      {
        id: 'cf1',
        tenantId: 't1',
        companyId: 'c1',
        branchId: null,
        departmentId: null,
        bankAccountId: 'b1',
        fiscalPeriodId: null,
        direction: 'INFLOW',
        category: 'OPERATING',
        directLineType: 'CUSTOMER_COLLECTION',
        description: 'Sales Day 1',
        counterparty: 'Cust A',
        currencyCode: 'IDR',
        amountDecimal: '1000000.00',
        transactionDate: '2026-11-02',
        valueDate: '2026-11-02',
        isIntercompany: false,
        intercompanyCounterpartyId: null,
        status: 'APPROVED',
        makerId: 'u1',
        checkerId: 'u2',
        idempotencyKey: null,
        createdAt: '2026-11-02',
      },
      {
        id: 'cf2',
        tenantId: 't1',
        companyId: 'c1',
        branchId: null,
        departmentId: null,
        bankAccountId: 'b1',
        fiscalPeriodId: null,
        direction: 'OUTFLOW',
        category: 'INVESTING',
        directLineType: 'CAPEX',
        description: 'Laptop',
        counterparty: 'Vendor',
        currencyCode: 'IDR',
        amountDecimal: '300000.00',
        transactionDate: '2026-11-18',
        valueDate: '2026-11-18',
        isIntercompany: false,
        intercompanyCounterpartyId: null,
        status: 'APPROVED',
        makerId: 'u1',
        checkerId: 'u2',
        idempotencyKey: null,
        createdAt: '2026-11-18',
      },
      {
        id: 'cf3',
        tenantId: 't1',
        companyId: 'c1',
        branchId: null,
        departmentId: null,
        bankAccountId: 'b1',
        fiscalPeriodId: null,
        direction: 'OUTFLOW',
        category: 'OPERATING',
        directLineType: 'PAYROLL',
        description: 'Cancelled Payroll',
        counterparty: 'Staff',
        currencyCode: 'IDR',
        amountDecimal: '999999.00',
        transactionDate: '2026-11-20',
        valueDate: '2026-11-20',
        isIntercompany: false,
        intercompanyCounterpartyId: null,
        status: 'CANCELLED',
        makerId: 'u1',
        checkerId: null,
        idempotencyKey: null,
        createdAt: '2026-11-20',
      },
    ];

    const daily = calculateDirectCashFlowReport({
      transactions: txs,
      beginningCash: '500000.00',
      reportingCurrency: 'IDR',
      rates: sampleRates,
      grouping: 'DAILY',
      startDate: '2026-11-01',
      endDate: '2026-11-30',
    });

    expect(daily.result.totalInflow).toBe('1000000.00');
    expect(daily.result.totalOutflow).toBe('300000.00');
    expect(daily.result.netCashFlow).toBe('700000.00');
    expect(daily.result.endingCash).toBe('1200000.00');
    expect(daily.result.periods.length).toBe(2);
    expect(daily.result.includedTransactionIds).toEqual(['cf1', 'cf2']);
  });
});


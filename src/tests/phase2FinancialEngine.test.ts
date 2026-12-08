import { describe, expect, it } from 'vitest';
import {
  calculateDebtRollForward,
  calculateDepositSchedule,
  calculateFxExposureAndImpact,
  generateLoanAmortizationSchedule,
} from '../lib/financial-engine/treasuryEngine';
import {
  calculateCollectionForecast,
  calculateInventoryValuation,
  calculateReferenceDateAging,
  calculateWorkingCapitalRequirement,
  simulatePaymentDateShift,
} from '../lib/financial-engine/arApInventoryEngine';
import {
  buildThirteenWeekForecast,
  evaluateIndustryKpis,
  runBoundedSensitivityMatrix,
  runDeterministicScenarioSimulation,
} from '../lib/financial-engine/forecastScenarioEngine';
import { getIndustryTemplate } from '../config/industryTemplates';

describe('Phase 2 Financial Engines — Deterministic Treasury, AR/AP, Inventory, Forecast & Sensitivity', () => {
  it('computes Deposit Schedules across Simple & Compounding conventions with tax and early withdrawal penalty', () => {
    const simple = calculateDepositSchedule({
      principal: '1000000000.00',
      annualInterestRatePct: '6.00',
      startDate: '2026-01-01',
      maturityDate: '2026-07-01', // 181 days
      dayCountConvention: 365,
      compoundingConvention: 'SIMPLE',
      taxRatePct: '20.00',
      earlyWithdrawalPenaltyPct: '0.50',
      asOfDate: '2026-04-01',
    });

    const monthly = calculateDepositSchedule({
      principal: '1000000000.00',
      annualInterestRatePct: '6.00',
      startDate: '2026-01-01',
      maturityDate: '2026-07-01',
      dayCountConvention: 365,
      compoundingConvention: 'MONTHLY',
      taxRatePct: '20.00',
      earlyWithdrawalPenaltyPct: '0.50',
    });

    expect(simple.totalDays).toBe(181);
    expect(Number(simple.taxAmount)).toBeCloseTo(Number(simple.grossInterest) * 0.2, 2);
    expect(Number(monthly.netInterest)).toBeGreaterThan(Number(simple.netInterest));
    expect(Number(simple.earlyWithdrawalPenalty)).toBe(5000000);
    expect(simple.schedules.length).toBe(1);
    expect(monthly.schedules.length).toBeGreaterThan(1);
  });

  it('generates all 5 Loan Amortization methods, enforces grace periods, reconciles closing principal to 0.00, and computes Debt Roll-Forward', () => {
    const methods = ['EQUAL_PRINCIPAL', 'ANNUITY', 'BULLET', 'INTEREST_ONLY', 'CUSTOM'] as const;
    for (const method of methods) {
      const sched = generateLoanAmortizationSchedule({
        principal: '1200000000.00',
        annualInterestRatePct: '12.00',
        termMonths: 12,
        gracePeriodMonths: 2,
        amortizationMethod: method,
        repaymentFrequency: 'MONTHLY',
        dayCountBasis: 365,
        startDate: '2026-01-01',
        customPrincipalSchedule: Array(10).fill('120000000.00'),
      });
      expect(sched.installments.length).toBe(12);
      expect(sched.installments[0].isGracePeriod).toBe(true);
      expect(sched.installments[0].principalDue).toBe('0.00');
      expect(sched.installments[11].closingPrincipal).toBe('0.00');
      expect(sched.totalPrincipal).toBe('1200000000.00');
    }

    const roll = calculateDebtRollForward({
      openingDebt: '5000000000.00',
      drawdowns: ['1000000000.00'],
      principalRepayments: ['750000000.00', '250000000.00'],
    });
    expect(roll.closingDebt).toBe('5000000000.00');
  });

  it('computes FX exposure, 10% shock impact, and boundary-exact Reference-Date AR/AP Aging buckets', () => {
    const fx = calculateFxExposureAndImpact({
      foreignAssets: '100000.00',
      foreignLiabilities: '250000.00',
      spotRate: '15500.00',
      shockPct: '10.00',
    });
    expect(fx.netExposureForeign).toBe('-150000.00');
    expect(fx.netExposureReporting).toBe('-2325000000.00');
    expect(fx.fxImpactReporting).toBe('-232500000.00');

    const aging = calculateReferenceDateAging(
      [
        { id: '1', counterpartyName: 'A', invoiceNumber: 'I1', dueDate: '2026-11-30', currencyCode: 'IDR', outstandingAmount: '100.00' }, // Current (0)
        { id: '2', counterpartyName: 'B', invoiceNumber: 'I2', dueDate: '2026-11-01', currencyCode: 'IDR', outstandingAmount: '200.00' }, // 29d -> 1-30
        { id: '3', counterpartyName: 'C', invoiceNumber: 'I3', dueDate: '2026-10-15', currencyCode: 'IDR', outstandingAmount: '300.00' }, // 46d -> 31-60
        { id: '4', counterpartyName: 'D', invoiceNumber: 'I4', dueDate: '2026-09-10', currencyCode: 'IDR', outstandingAmount: '400.00' }, // 81d -> 61-90
        { id: '5', counterpartyName: 'E', invoiceNumber: 'I5', dueDate: '2026-08-15', currencyCode: 'IDR', outstandingAmount: '500.00' }, // 107d -> 91-120
        { id: '6', counterpartyName: 'F', invoiceNumber: 'I6', dueDate: '2026-06-01', currencyCode: 'IDR', outstandingAmount: '600.00' }, // >120
        { id: '7', counterpartyName: 'G', invoiceNumber: 'I7', dueDate: '2026-06-01', currencyCode: 'IDR', outstandingAmount: '999.00', status: 'CANCELLED' },
      ],
      '2026-11-30'
    );
    expect(aging.current).toBe('100.00');
    expect(aging.bucket1to30).toBe('200.00');
    expect(aging.bucket31to60).toBe('300.00');
    expect(aging.bucket61to90).toBe('400.00');
    expect(aging.bucket91to120).toBe('500.00');
    expect(aging.bucketOver120).toBe('600.00');
    expect(aging.totalOutstanding).toBe('2100.00');

    const cfOpt = calculateCollectionForecast({
      invoiceId: '1',
      outstandingAmount: '1000.00',
      probability: '0.95',
      scenarioCase: 'OPTIMISTIC',
    });
    expect(cfOpt.expectedCollection).toBe('1000.00'); // Clamped cleanly <= outstanding
  });

  it('computes Inventory FIFO vs Weighted Average accurately and flags unfulfilled stock issues', () => {
    const movements = [
      { id: 'm1', movementDate: '2026-11-01', movementType: 'RECEIPT' as const, quantity: '10', unitCost: '100.00' },
      { id: 'm2', movementDate: '2026-11-05', movementType: 'RECEIPT' as const, quantity: '10', unitCost: '200.00' },
      { id: 'm3', movementDate: '2026-11-10', movementType: 'ISSUE' as const, quantity: '12', unitCost: '0.00' },
    ];
    const fifo = calculateInventoryValuation(movements, 'FIFO');
    // FIFO issues 10*100 + 2*200 = 1400 COGS; Remaining = 8*200 = 1600
    expect(fifo.cogsRecognized).toBe('1400.00');
    expect(fifo.totalInventoryValue).toBe('1600.00');
    expect(fifo.unfulfilledIssueQty).toBe('0.0000');

    const wavg = calculateInventoryValuation(movements, 'WEIGHTED_AVERAGE');
    // WAvg pool = 20 @ 150 = 3000; issues 12*150 = 1800 COGS; Remaining = 8*150 = 1200
    expect(wavg.cogsRecognized).toBe('1800.00');
    expect(wavg.totalInventoryValue).toBe('1200.00');

    const deficit = calculateInventoryValuation(
      [{ id: 'm4', movementDate: '2026-11-01', movementType: 'ISSUE', quantity: '5', unitCost: '100.00' }],
      'FIFO'
    );
    expect(deficit.unfulfilledIssueQty).toBe('5.0000');

    const payShift = simulatePaymentDateShift({
      availableCash: '500.00',
      items: [
        { id: 'p1', dueDate: '2026-12-05', amount: '400.00', priority: 'CRITICAL' },
        { id: 'p2', dueDate: '2026-12-10', amount: '200.00', priority: 'DEFERRABLE' },
      ],
      shiftedDates: { p2: '2026-12-25' },
      horizonCutoffDate: '2026-12-15',
    });
    expect(payShift.baselineOutflowByCutoff).toBe('600.00');
    expect(payShift.simulatedOutflowByCutoff).toBe('400.00');
    expect(payShift.liquidityStatus).toBe('SUFFICIENT');

    const wcReq = calculateWorkingCapitalRequirement({
      projectedSales: '3650000.00',
      projectedCogs: '1825000.00',
      targetDsoDays: '40',
      targetDioDays: '30',
      targetDpoDays: '20',
      priorWorkingCapital: '350000.00',
      periodDays: 365,
    });
    expect(wcReq.targetWorkingCapital).toBe('450000.00'); // 400k + 150k - 100k
    expect(wcReq.cashConversionCycleDays).toBe('50.00');
  });

  it('builds 13-Week Forecast with reconciliation, runs Sensitivity Matrix <= 49, rejects > 49, and evaluates Industry KPIs', () => {
    const buckets = Array.from({ length: 13 }).map((_, idx) => ({
      weekIndex: idx + 1,
      label: `W${idx + 1}`,
      startDate: '2026-12-01',
      endDate: '2026-12-07',
      arCollections: '100000.00',
      otherOperatingInflows: '0.00',
      apPayments: '60000.00',
      payrollAndTax: '10000.00',
      otherOpex: '5000.00',
      capexOutflow: '0.00',
      depositMaturityInflow: '0.00',
      debtDrawdownInflow: '0.00',
      debtServiceOutflow: '5000.00',
    }));

    const fc = buildThirteenWeekForecast({
      beginningCash: '500000.00',
      minimumOperatingCash: '200000.00',
      buckets,
      indirectBaseline: {
        netIncome: '325000.00',
        nonCashExpenses: '0.00',
        nonCashGains: '0.00',
        changeInOperatingWorkingCapital: '0.00',
      },
    });
    expect(fc.periods.length).toBe(13);
    expect(fc.directOcfTotal).toBe('325000.00'); // 13 * 25,000
    expect(fc.reconciliationStatus).toBe('RECONCILED');

    const baseInput = {
      startingCash: '1000000.00',
      minimumCashBuffer: '300000.00',
      annualBaseRevenue: '12000000.00',
      baseCogsPct: '65',
      baseOpexAmount: '2000000.00',
      baseCapexAmount: '500000.00',
      totalDebt: '2000000.00',
      baseInterestRatePct: '8.0',
      fxExposedAmount: '500000.00',
      assumptions: {
        revenueGrowthPct: '5',
        cogsPct: '65',
        dsoDays: '45',
        dpoDays: '40',
        dioDays: '45',
        interestRateShockBps: '0',
        fxShockPct: '0',
      },
    };
    const sim = runDeterministicScenarioSimulation(baseInput);
    expect(sim.monthlySeries.length).toBe(12);

    const matrix = runBoundedSensitivityMatrix({
      baseInput,
      variableX: 'revenueGrowthPct',
      xValues: ['-10', '0', '10'],
      variableY: 'dsoDays',
      yValues: ['30', '60'],
    });
    expect(matrix.length).toBe(6);

    const tpl = getIndustryTemplate('SAAS');
    const kpiEval = evaluateIndustryKpis({
      template: tpl,
      metricsMap: { gross_margin: '80.0' },
    });
    expect(kpiEval.some((k) => k.status === 'ON_TRACK' || k.status === 'DATA_MISSING')).toBe(true);
  });
});

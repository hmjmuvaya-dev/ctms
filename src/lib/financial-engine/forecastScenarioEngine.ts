import Decimal from 'decimal.js';
import { IndustryTemplate } from '../../types/ctms';
import { d, safeDiv, toMoneyString } from './decimalUtils';

export interface ThirteenWeekBucketInput {
  weekIndex: number; // 1..13
  label: string;
  startDate: string;
  endDate: string;
  arCollections: string;
  otherOperatingInflows: string;
  apPayments: string;
  payrollAndTax: string;
  otherOpex: string;
  capexOutflow: string;
  depositMaturityInflow: string;
  debtDrawdownInflow: string;
  debtServiceOutflow: string;
}

export interface ThirteenWeekPeriodResult {
  weekIndex: number;
  label: string;
  startDate: string;
  endDate: string;
  beginningCash: string;
  operatingInflows: string;
  operatingOutflows: string;
  directOperatingCashFlow: string;
  investingCashFlow: string;
  financingCashFlow: string;
  netCashFlow: string;
  endingCash: string;
  belowMinimumBuffer: boolean;
}

export interface ThirteenWeekForecastResult {
  beginningCash: string;
  endingCash: string;
  minimumCash: string;
  minimumCashPeriod: string;
  liquidityGap: string;
  directOcfTotal: string;
  indirectOcfTotal: string | null;
  varianceDecimal: string;
  reconciliationStatus: 'RECONCILED' | 'VARIANCE_DETECTED' | 'INSUFFICIENT_DATA';
  shortfallPeriods: string[];
  periods: ThirteenWeekPeriodResult[];
}

export function buildThirteenWeekForecast(params: {
  beginningCash: string;
  minimumOperatingCash: string;
  buckets: ThirteenWeekBucketInput[];
  indirectBaseline?: {
    netIncome: string;
    nonCashExpenses: string;
    nonCashGains: string;
    changeInOperatingWorkingCapital: string;
  } | null;
}): ThirteenWeekForecastResult {
  let runningCash = d(params.beginningCash);
  const minBuffer = d(params.minimumOperatingCash);
  let minCash = runningCash;
  let minPeriod = params.buckets[0]?.label ?? 'W1';
  let directOcfTotal = new Decimal(0);
  const shortfallPeriods: string[] = [];
  const periods: ThirteenWeekPeriodResult[] = [];

  for (const b of params.buckets) {
    const begin = runningCash;
    const opIn = d(b.arCollections).plus(d(b.otherOperatingInflows));
    const opOut = d(b.apPayments).plus(d(b.payrollAndTax)).plus(d(b.otherOpex));
    const directOcf = opIn.minus(opOut);
    const invCf = d(b.depositMaturityInflow).minus(d(b.capexOutflow));
    const finCf = d(b.debtDrawdownInflow).minus(d(b.debtServiceOutflow));
    const netCf = directOcf.plus(invCf).plus(finCf);
    const end = begin.plus(netCf);

    directOcfTotal = directOcfTotal.plus(directOcf);
    if (end.lessThan(minCash)) {
      minCash = end;
      minPeriod = b.label;
    }
    const belowMin = end.lessThan(minBuffer);
    if (belowMin) {
      shortfallPeriods.push(b.label);
    }

    periods.push({
      weekIndex: b.weekIndex,
      label: b.label,
      startDate: b.startDate,
      endDate: b.endDate,
      beginningCash: toMoneyString(begin),
      operatingInflows: toMoneyString(opIn),
      operatingOutflows: toMoneyString(opOut),
      directOperatingCashFlow: toMoneyString(directOcf),
      investingCashFlow: toMoneyString(invCf),
      financingCashFlow: toMoneyString(finCf),
      netCashFlow: toMoneyString(netCf),
      endingCash: toMoneyString(end),
      belowMinimumBuffer: belowMin,
    });

    runningCash = end;
  }

  let indirectOcfTotal: Decimal | null = null;
  let variance = new Decimal(0);
  let status: 'RECONCILED' | 'VARIANCE_DETECTED' | 'INSUFFICIENT_DATA' = 'INSUFFICIENT_DATA';

  if (params.indirectBaseline) {
    indirectOcfTotal = d(params.indirectBaseline.netIncome)
      .plus(d(params.indirectBaseline.nonCashExpenses))
      .minus(d(params.indirectBaseline.nonCashGains))
      .minus(d(params.indirectBaseline.changeInOperatingWorkingCapital));
    variance = directOcfTotal.minus(indirectOcfTotal);
    const threshold = Decimal.max(new Decimal('1000'), directOcfTotal.abs().times('0.02'));
    status = variance.abs().lessThanOrEqualTo(threshold) ? 'RECONCILED' : 'VARIANCE_DETECTED';
  }

  const gap = minCash.minus(minBuffer);

  return {
    beginningCash: toMoneyString(params.beginningCash),
    endingCash: toMoneyString(runningCash),
    minimumCash: toMoneyString(minCash),
    minimumCashPeriod: minPeriod,
    liquidityGap: toMoneyString(gap),
    directOcfTotal: toMoneyString(directOcfTotal),
    indirectOcfTotal: indirectOcfTotal ? toMoneyString(indirectOcfTotal) : null,
    varianceDecimal: toMoneyString(variance),
    reconciliationStatus: status,
    shortfallPeriods,
    periods,
  };
}

export interface ScenarioSimulationInput {
  startingCash: string;
  minimumCashBuffer: string;
  annualBaseRevenue: string;
  baseCogsPct: string;
  baseOpexAmount: string;
  baseCapexAmount: string;
  totalDebt: string;
  baseInterestRatePct: string;
  fxExposedAmount: string;
  assumptions: {
    revenueGrowthPct: string;
    cogsPct: string;
    dsoDays: string;
    dpoDays: string;
    dioDays: string;
    interestRateShockBps: string;
    fxShockPct: string;
  };
  horizonMonths?: number;
}

export interface ScenarioSimulationOutput {
  beginningCash: string;
  endingCash: string;
  minimumCash: string;
  liquidityGap: string;
  revenueTotal: string;
  ebitdaTotal: string;
  netIncomeTotal: string;
  operatingCashFlowTotal: string;
  freeCashFlowTotal: string;
  debtOutstanding: string;
  debtServiceTotal: string;
  endingWorkingCapital: string;
  cashRunwayMonths: string | null;
  shortfallPeriod: string | null;
  requiredEmergencyFunding: string;
  recoveryPeriod: string | null;
  monthlySeries: Array<{
    monthIndex: number;
    periodLabel: string;
    revenue: string;
    ebitda: string;
    operatingCashFlow: string;
    endingCash: string;
    liquidityGap: string;
  }>;
}

export function runDeterministicScenarioSimulation(input: ScenarioSimulationInput): ScenarioSimulationOutput {
  const horizon = Math.min(24, Math.max(1, input.horizonMonths ?? 12));
  const beginCash = d(input.startingCash);
  const minBuffer = d(input.minimumCashBuffer);
  const revGrowth = d(input.assumptions.revenueGrowthPct).dividedBy(100);
  const cogsRatio = Decimal.min(1, Decimal.max(0, d(input.assumptions.cogsPct).dividedBy(100)));
  const fxShockRatio = d(input.assumptions.fxShockPct).dividedBy(100);
  const rateBps = d(input.assumptions.interestRateShockBps);
  const effRate = Decimal.max(0, d(input.baseInterestRatePct).plus(rateBps.dividedBy(100)).dividedBy(100));

  const annualRevenue = d(input.annualBaseRevenue).times(new Decimal(1).plus(revGrowth));
  const monthlyRevenue = annualRevenue.dividedBy(12);
  const monthlyCogs = monthlyRevenue.times(cogsRatio);
  const monthlyOpex = d(input.baseOpexAmount).dividedBy(12);
  const monthlyCapex = d(input.baseCapexAmount).dividedBy(12);
  const totalDebt = d(input.totalDebt);
  const monthlyInterest = totalDebt.times(effRate).dividedBy(12);
  const monthlyPrincipalRepay = totalDebt.dividedBy(60); // 5-year benchmark amortization
  const monthlyDebtService = monthlyInterest.plus(monthlyPrincipalRepay);
  const monthlyFxImpact = d(input.fxExposedAmount).times(fxShockRatio).dividedBy(12);

  const dso = d(input.assumptions.dsoDays);
  const dio = d(input.assumptions.dioDays);
  const dpo = d(input.assumptions.dpoDays);
  const targetWc = annualRevenue.dividedBy(365).times(dso)
    .plus(annualRevenue.times(cogsRatio).dividedBy(365).times(dio))
    .minus(annualRevenue.times(cogsRatio).dividedBy(365).times(dpo));

  // Monthly incremental WC absorption spread over horizon
  const monthlyWcDrag = targetWc.times('0.03').dividedBy(horizon);

  let runningCash = beginCash;
  let minCash = beginCash;
  let shortfallPeriod: string | null = null;
  let recoveryPeriod: string | null = null;
  let revTotal = new Decimal(0);
  let ebitdaTotal = new Decimal(0);
  let netIncTotal = new Decimal(0);
  let ocfTotal = new Decimal(0);
  let fcfTotal = new Decimal(0);
  let debtSvcTotal = new Decimal(0);
  const monthlySeries: ScenarioSimulationOutput['monthlySeries'] = [];

  for (let m = 1; m <= horizon; m += 1) {
    // Seasonality wave +/-4%
    const seasonFactor = new Decimal(1).plus(new Decimal(Math.sin((m / 12) * Math.PI * 2) * 0.04).toDecimalPlaces(4));
    const rev = monthlyRevenue.times(seasonFactor);
    const cogs = monthlyCogs.times(seasonFactor);
    const ebitda = rev.minus(cogs).minus(monthlyOpex).plus(monthlyFxImpact);
    const tax = ebitda.minus(monthlyInterest).greaterThan(0)
      ? ebitda.minus(monthlyInterest).times('0.22')
      : new Decimal(0);
    const netInc = ebitda.minus(monthlyInterest).minus(tax);
    const ocf = ebitda.minus(tax).minus(monthlyWcDrag);
    const fcf = ocf.minus(monthlyCapex);
    const netCf = fcf.minus(monthlyDebtService);
    runningCash = runningCash.plus(netCf);

    const periodLabel = `M${m}`;
    if (runningCash.lessThan(minCash)) minCash = runningCash;
    if (!shortfallPeriod && runningCash.lessThan(minBuffer)) {
      shortfallPeriod = periodLabel;
    } else if (shortfallPeriod && !recoveryPeriod && runningCash.greaterThanOrEqualTo(minBuffer)) {
      recoveryPeriod = periodLabel;
    }

    revTotal = revTotal.plus(rev);
    ebitdaTotal = ebitdaTotal.plus(ebitda);
    netIncTotal = netIncTotal.plus(netInc);
    ocfTotal = ocfTotal.plus(ocf);
    fcfTotal = fcfTotal.plus(fcf);
    debtSvcTotal = debtSvcTotal.plus(monthlyDebtService);

    monthlySeries.push({
      monthIndex: m,
      periodLabel,
      revenue: toMoneyString(rev),
      ebitda: toMoneyString(ebitda),
      operatingCashFlow: toMoneyString(ocf),
      endingCash: toMoneyString(runningCash),
      liquidityGap: toMoneyString(runningCash.minus(minBuffer)),
    });
  }

  const gap = minCash.minus(minBuffer);
  const emergencyFunding = gap.isNegative() ? gap.abs() : new Decimal(0);
  const avgMonthlyNet = runningCash.minus(beginCash).dividedBy(horizon);
  const runway = avgMonthlyNet.isNegative()
    ? safeDiv(beginCash, avgMonthlyNet.abs())?.toFixed(1) ?? null
    : null;

  return {
    beginningCash: toMoneyString(beginCash),
    endingCash: toMoneyString(runningCash),
    minimumCash: toMoneyString(minCash),
    liquidityGap: toMoneyString(gap),
    revenueTotal: toMoneyString(revTotal),
    ebitdaTotal: toMoneyString(ebitdaTotal),
    netIncomeTotal: toMoneyString(netIncTotal),
    operatingCashFlowTotal: toMoneyString(ocfTotal),
    freeCashFlowTotal: toMoneyString(fcfTotal),
    debtOutstanding: toMoneyString(Decimal.max(0, totalDebt.minus(monthlyPrincipalRepay.times(horizon)))),
    debtServiceTotal: toMoneyString(debtSvcTotal),
    endingWorkingCapital: toMoneyString(targetWc),
    cashRunwayMonths: runway,
    shortfallPeriod,
    requiredEmergencyFunding: toMoneyString(emergencyFunding),
    recoveryPeriod,
    monthlySeries,
  };
}

export type SensitivityVariableKey =
  | 'revenueGrowthPct'
  | 'cogsPct'
  | 'dsoDays'
  | 'dpoDays'
  | 'dioDays'
  | 'interestRateShockBps'
  | 'fxShockPct';

export interface SensitivityMatrixPoint {
  xValue: string;
  yValue: string | null;
  endingCash: string;
  minimumCash: string;
  liquidityGap: string;
  ebitda: string;
  netIncome: string;
  debtService: string;
  workingCapital: string;
  shortfallPeriod: string | null;
}

export function runBoundedSensitivityMatrix(params: {
  baseInput: ScenarioSimulationInput;
  variableX: SensitivityVariableKey;
  xValues: string[];
  variableY?: SensitivityVariableKey | null;
  yValues?: string[];
}): SensitivityMatrixPoint[] {
  const xList = params.xValues.slice(0, 7);
  const yList = params.variableY && params.yValues?.length ? params.yValues.slice(0, 7) : [null];
  if (xList.length * yList.length > 49) {
    throw new Error('Kombinasi matriks sensitivitas dibatasi maksimal 49 titik (7x7).');
  }

  const results: SensitivityMatrixPoint[] = [];
  for (const xVal of xList) {
    for (const yVal of yList) {
      const nextAssumptions = { ...params.baseInput.assumptions, [params.variableX]: xVal };
      if (params.variableY && yVal !== null) {
        nextAssumptions[params.variableY] = yVal;
      }
      const sim = runDeterministicScenarioSimulation({
        ...params.baseInput,
        assumptions: nextAssumptions,
      });
      results.push({
        xValue: xVal,
        yValue: yVal,
        endingCash: sim.endingCash,
        minimumCash: sim.minimumCash,
        liquidityGap: sim.liquidityGap,
        ebitda: sim.ebitdaTotal,
        netIncome: sim.netIncomeTotal,
        debtService: sim.debtServiceTotal,
        workingCapital: sim.endingWorkingCapital,
        shortfallPeriod: sim.shortfallPeriod,
      });
    }
  }
  return results;
}

export function evaluateIndustryKpis(params: {
  template: IndustryTemplate;
  metricsMap: Record<string, string | null | undefined>;
  customDrivers?: Record<string, string>;
}): Array<{
  key: string;
  label: string;
  unit: string;
  actualValue: string | null;
  benchmarkTarget: string;
  alertThreshold: string;
  status: 'ON_TRACK' | 'WATCH' | 'ALERT' | 'DATA_MISSING';
}> {
  return params.template.kpis.map((kpi) => {
    const raw = params.customDrivers?.[kpi.key] ?? params.metricsMap[kpi.key] ?? null;
    if (raw === null || raw === undefined || raw === '') {
      return {
        key: kpi.key,
        label: kpi.label,
        unit: kpi.unit,
        actualValue: null,
        benchmarkTarget: kpi.benchmarkTarget,
        alertThreshold: kpi.alertThreshold,
        status: 'DATA_MISSING',
      };
    }

    const val = d(raw);
    const target = d(kpi.benchmarkTarget);
    const alert = d(kpi.alertThreshold);
    let status: 'ON_TRACK' | 'WATCH' | 'ALERT' = 'WATCH';

    if (kpi.direction === 'HIGHER_BETTER') {
      if (val.greaterThanOrEqualTo(target)) status = 'ON_TRACK';
      else if (val.lessThan(alert)) status = 'ALERT';
      else status = 'WATCH';
    } else {
      if (val.lessThanOrEqualTo(target)) status = 'ON_TRACK';
      else if (val.greaterThan(alert)) status = 'ALERT';
      else status = 'WATCH';
    }

    return {
      key: kpi.key,
      label: kpi.label,
      unit: kpi.unit,
      actualValue: val.toFixed(2),
      benchmarkTarget: kpi.benchmarkTarget,
      alertThreshold: kpi.alertThreshold,
      status,
    };
  });
}

export type ScenarioForecastType = 'BASE' | 'OPTIMISTIC' | 'PESSIMISTIC' | 'MANUAL' | 'MANAGEMENT_ADJUSTED';

export function applyScenarioAdjustmentToBuckets(
  buckets: ThirteenWeekBucketInput[],
  scenarioType: ScenarioForecastType,
  inflowFactorOverride?: string,
  outflowFactorOverride?: string
): ThirteenWeekBucketInput[] {
  const defaultInFactor =
    scenarioType === 'OPTIMISTIC' ? '1.10' : scenarioType === 'PESSIMISTIC' ? '0.85' : '1.00';
  const defaultOutFactor =
    scenarioType === 'OPTIMISTIC' ? '0.95' : scenarioType === 'PESSIMISTIC' ? '1.12' : '1.00';
  const inMult = d(inflowFactorOverride ?? defaultInFactor);
  const outMult = d(outflowFactorOverride ?? defaultOutFactor);

  return buckets.map((b) => ({
    ...b,
    arCollections: toMoneyString(d(b.arCollections).times(inMult)),
    otherOperatingInflows: toMoneyString(d(b.otherOperatingInflows).times(inMult)),
    apPayments: toMoneyString(d(b.apPayments).times(outMult)),
    otherOpex: toMoneyString(d(b.otherOpex).times(outMult)),
  }));
}

export interface ForecastAccuracyRowInput {
  periodLabel: string;
  forecastNetCashFlow: string;
  actualNetCashFlow: string;
}

export interface ForecastAccuracyRowResult {
  periodLabel: string;
  forecastNetCashFlow: string;
  actualNetCashFlow: string;
  varianceDecimal: string;
  absoluteErrorDecimal: string;
  accuracyPct: string | null;
}

export interface ForecastAccuracySummary {
  rows: ForecastAccuracyRowResult[];
  maeDecimal: string;
  wapePct: string | null;
  totalForecastNetCashFlow: string;
  totalActualNetCashFlow: string;
  totalVarianceDecimal: string;
  methodologyNote: string;
}

/**
 * Forecast Accuracy Formula:
 * - Variance = Actual - Forecast (signed)
 * - Absolute Error = |Actual - Forecast|
 * - Period Accuracy (%) = Actual != 0 ? (1 - |Error| / |Actual|) * 100 : null (no negative clamping)
 * - MAE = mean(|Error|)
 * - WAPE (%) = sum(|Actual|) > 0 ? sum(|Error|) / sum(|Actual|) * 100 : null
 */
export function calculateForecastAccuracyMetrics(
  items: ForecastAccuracyRowInput[]
): ForecastAccuracySummary {
  if (items.length === 0) {
    return {
      rows: [],
      maeDecimal: '0.00',
      wapePct: null,
      totalForecastNetCashFlow: '0.00',
      totalActualNetCashFlow: '0.00',
      totalVarianceDecimal: '0.00',
      methodologyNote: 'Belum ada periode komparasi Forecast vs Actual.',
    };
  }

  let sumAbsErr = new Decimal(0);
  let sumAbsActual = new Decimal(0);
  let sumForecast = new Decimal(0);
  let sumActual = new Decimal(0);

  const rows: ForecastAccuracyRowResult[] = items.map((item) => {
    const f = d(item.forecastNetCashFlow);
    const a = d(item.actualNetCashFlow);
    const variance = a.minus(f);
    const absErr = variance.abs();

    sumAbsErr = sumAbsErr.plus(absErr);
    sumAbsActual = sumAbsActual.plus(a.abs());
    sumForecast = sumForecast.plus(f);
    sumActual = sumActual.plus(a);

    let accuracyPct: string | null = null;
    if (!a.isZero()) {
      const ratio = absErr.dividedBy(a.abs());
      accuracyPct = new Decimal(1).minus(ratio).times(100).toFixed(2);
    }

    return {
      periodLabel: item.periodLabel,
      forecastNetCashFlow: toMoneyString(f),
      actualNetCashFlow: toMoneyString(a),
      varianceDecimal: toMoneyString(variance),
      absoluteErrorDecimal: toMoneyString(absErr),
      accuracyPct,
    };
  });

  const mae = sumAbsErr.dividedBy(items.length);
  const wape = sumAbsActual.greaterThan(0)
    ? sumAbsErr.dividedBy(sumAbsActual).times(100).toFixed(2)
    : null;

  return {
    rows,
    maeDecimal: toMoneyString(mae),
    wapePct: wape,
    totalForecastNetCashFlow: toMoneyString(sumForecast),
    totalActualNetCashFlow: toMoneyString(sumActual),
    totalVarianceDecimal: toMoneyString(sumActual.minus(sumForecast)),
    methodologyNote:
      'Variance = Actual - Forecast; Period Accuracy = (1 - |Actual - Forecast| / |Actual|) * 100% (tanpa clamping, N/A bila Actual = 0); WAPE = sum(|Error|) / sum(|Actual|) * 100%.',
  };
}

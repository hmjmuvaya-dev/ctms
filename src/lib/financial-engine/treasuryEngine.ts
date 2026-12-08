import Decimal from 'decimal.js';
import { d, safeDiv, toMoneyString } from './decimalUtils';

export type DepositCompoundingConvention = 'SIMPLE' | 'MONTHLY' | 'QUARTERLY' | 'ANNUAL';
export type LoanAmortizationMethod = 'EQUAL_PRINCIPAL' | 'ANNUITY' | 'BULLET' | 'INTEREST_ONLY' | 'CUSTOM';
export type RepaymentFrequency = 'MONTHLY' | 'QUARTERLY' | 'SEMI_ANNUAL' | 'ANNUAL' | 'AT_MATURITY';
export type LoanDayCountConvention = 'ACTUAL_365' | 'ACTUAL_360' | '30_360';

export interface DepositCalculationInput {
  principal: string;
  annualInterestRatePct: string;
  startDate: string;
  maturityDate: string;
  dayCountConvention: 360 | 365;
  compoundingConvention: DepositCompoundingConvention;
  taxRatePct: string;
  earlyWithdrawalPenaltyPct: string;
  asOfDate?: string;
}

export interface DepositScheduleRow {
  periodNo: number;
  accrualDate: string;
  daysCount: number;
  openingPrincipal: string;
  grossInterest: string;
  taxWithheld: string;
  netInterest: string;
  closingBalance: string;
}

export interface DepositCalculationResult {
  totalDays: number;
  elapsedDays: number;
  grossInterest: string;
  taxAmount: string;
  netInterest: string;
  accruedToDateGross: string;
  accruedToDateNet: string;
  maturityProceeds: string;
  earlyWithdrawalPenalty: string;
  earlyWithdrawalNetProceeds: string;
  schedules: DepositScheduleRow[];
}

function diffDaysIso(fromIso: string, toIso: string): number {
  const from = new Date(`${fromIso.slice(0, 10)}T00:00:00Z`).getTime();
  const to = new Date(`${toIso.slice(0, 10)}T00:00:00Z`).getTime();
  if (!Number.isFinite(from) || !Number.isFinite(to)) return 0;
  return Math.max(0, Math.round((to - from) / 86_400_000));
}

export function addMonthsIso(startIso: string, monthsToAdd: number): string {
  const dt = new Date(`${startIso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return startIso;
  const targetMonth = dt.getUTCMonth() + monthsToAdd;
  const day = dt.getUTCDate();
  const next = new Date(Date.UTC(dt.getUTCFullYear(), targetMonth, 1));
  const maxDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(day, maxDay));
  return next.toISOString().slice(0, 10);
}

export function calculateDepositSchedule(input: DepositCalculationInput): DepositCalculationResult {
  const principal = d(input.principal);
  const annualRate = d(input.annualInterestRatePct).dividedBy(100);
  const taxRate = d(input.taxRatePct).dividedBy(100);
  const penaltyRate = d(input.earlyWithdrawalPenaltyPct).dividedBy(100);

  if (principal.lessThanOrEqualTo(0)) {
    return {
      totalDays: 0,
      elapsedDays: 0,
      grossInterest: '0.00',
      taxAmount: '0.00',
      netInterest: '0.00',
      accruedToDateGross: '0.00',
      accruedToDateNet: '0.00',
      maturityProceeds: '0.00',
      earlyWithdrawalPenalty: '0.00',
      earlyWithdrawalNetProceeds: '0.00',
      schedules: [],
    };
  }

  const totalDays = diffDaysIso(input.startDate, input.maturityDate);
  const elapsedRaw = input.asOfDate ? diffDaysIso(input.startDate, input.asOfDate) : totalDays;
  const elapsedDays = Math.min(totalDays, Math.max(0, elapsedRaw));
  const basis = new Decimal(input.dayCountConvention === 360 ? 360 : 365);

  const periodDays =
    input.compoundingConvention === 'MONTHLY'
      ? 30
      : input.compoundingConvention === 'QUARTERLY'
        ? 90
        : input.compoundingConvention === 'ANNUAL'
          ? input.dayCountConvention
          : totalDays;

  const schedules: DepositScheduleRow[] = [];
  let runningPrincipal = principal;
  let totalGross = new Decimal(0);
  let totalTax = new Decimal(0);

  if (totalDays === 0) {
    return {
      totalDays: 0,
      elapsedDays: 0,
      grossInterest: '0.00',
      taxAmount: '0.00',
      netInterest: '0.00',
      accruedToDateGross: '0.00',
      accruedToDateNet: '0.00',
      maturityProceeds: toMoneyString(principal),
      earlyWithdrawalPenalty: toMoneyString(principal.times(penaltyRate)),
      earlyWithdrawalNetProceeds: toMoneyString(principal.minus(principal.times(penaltyRate))),
      schedules: [],
    };
  }

  let remainingDays = totalDays;
  let periodNo = 1;
  let cumulativeDays = 0;

  while (remainingDays > 0) {
    const chunkDays = input.compoundingConvention === 'SIMPLE' ? remainingDays : Math.min(periodDays, remainingDays);
    cumulativeDays += chunkDays;
    const gross = runningPrincipal.times(annualRate).times(new Decimal(chunkDays).dividedBy(basis));
    const tax = gross.times(taxRate);
    const net = gross.minus(tax);

    const closing =
      input.compoundingConvention === 'SIMPLE' ? runningPrincipal : runningPrincipal.plus(net);

    const chunkDate = new Date(`${input.startDate.slice(0, 10)}T00:00:00Z`);
    chunkDate.setUTCDate(chunkDate.getUTCDate() + cumulativeDays);

    schedules.push({
      periodNo,
      accrualDate: chunkDate.toISOString().slice(0, 10),
      daysCount: chunkDays,
      openingPrincipal: toMoneyString(runningPrincipal),
      grossInterest: toMoneyString(gross),
      taxWithheld: toMoneyString(tax),
      netInterest: toMoneyString(net),
      closingBalance: toMoneyString(closing),
    });

    totalGross = totalGross.plus(gross);
    totalTax = totalTax.plus(tax);
    runningPrincipal = closing;
    remainingDays -= chunkDays;
    periodNo += 1;
  }

  const netInterest = totalGross.minus(totalTax);
  const progressRatio = totalDays > 0 ? new Decimal(elapsedDays).dividedBy(totalDays) : new Decimal(0);
  const accruedToDateGross = totalGross.times(progressRatio);
  const accruedToDateNet = netInterest.times(progressRatio);
  const earlyPenalty = principal.times(penaltyRate);
  const earlyNetProceeds = Decimal.max(0, principal.plus(accruedToDateNet).minus(earlyPenalty));

  return {
    totalDays,
    elapsedDays,
    grossInterest: toMoneyString(totalGross),
    taxAmount: toMoneyString(totalTax),
    netInterest: toMoneyString(netInterest),
    accruedToDateGross: toMoneyString(accruedToDateGross),
    accruedToDateNet: toMoneyString(accruedToDateNet),
    maturityProceeds: toMoneyString(principal.plus(netInterest)),
    earlyWithdrawalPenalty: toMoneyString(earlyPenalty),
    earlyWithdrawalNetProceeds: toMoneyString(earlyNetProceeds),
    schedules,
  };
}

export interface LoanScheduleInput {
  principal: string;
  annualInterestRatePct: string;
  termMonths: number;
  gracePeriodMonths: number;
  amortizationMethod: LoanAmortizationMethod;
  repaymentFrequency: RepaymentFrequency;
  dayCountBasis: 360 | 365;
  dayCountConvention?: LoanDayCountConvention;
  startDate: string;
  customPrincipalSchedule?: string[];
}

export interface LoanInstallmentRow {
  installmentNo: number;
  dueDate: string;
  openingPrincipal: string;
  principalDue: string;
  interestDue: string;
  totalInstallment: string;
  closingPrincipal: string;
  isGracePeriod: boolean;
}

export interface LoanScheduleResult {
  installments: LoanInstallmentRow[];
  totalPrincipal: string;
  totalInterest: string;
  totalDebtService: string;
}

function getFrequencyMonths(freq: RepaymentFrequency, termMonths: number): number {
  switch (freq) {
    case 'MONTHLY':
      return 1;
    case 'QUARTERLY':
      return 3;
    case 'SEMI_ANNUAL':
      return 6;
    case 'ANNUAL':
      return 12;
    case 'AT_MATURITY':
      return Math.max(1, termMonths);
  }
}

export function generateLoanAmortizationSchedule(input: LoanScheduleInput): LoanScheduleResult {
  const principal = d(input.principal);
  const annualRate = d(input.annualInterestRatePct).dividedBy(100);
  const termMonths = Math.max(1, Math.floor(input.termMonths));
  const stepMonths = getFrequencyMonths(input.repaymentFrequency, termMonths);
  const installmentCount =
    input.repaymentFrequency === 'AT_MATURITY' ? 1 : Math.max(1, Math.ceil(termMonths / stepMonths));
  const graceInstallments = Math.min(
    Math.max(0, installmentCount - 1),
    Math.floor(Math.max(0, input.gracePeriodMonths) / stepMonths)
  );
  const amortizingPeriods = Math.max(1, installmentCount - graceInstallments);

  if (principal.lessThanOrEqualTo(0)) {
    return {
      installments: [],
      totalPrincipal: '0.00',
      totalInterest: '0.00',
      totalDebtService: '0.00',
    };
  }

  const periodsPerYear = new Decimal(12).dividedBy(stepMonths);
  const periodRate = annualRate.dividedBy(periodsPerYear);

  // Compute annuity payment across amortizing periods
  let fixedAnnuityPayment = new Decimal(0);
  if (input.amortizationMethod === 'ANNUITY') {
    if (periodRate.isZero()) {
      fixedAnnuityPayment = principal.dividedBy(amortizingPeriods);
    } else {
      const onePlusR = new Decimal(1).plus(periodRate);
      const pow = onePlusR.pow(amortizingPeriods);
      fixedAnnuityPayment = principal.times(periodRate.times(pow)).dividedBy(pow.minus(1));
    }
  }

  let opening = principal;
  let totalInterest = new Decimal(0);
  let totalPrincipal = new Decimal(0);
  const installments: LoanInstallmentRow[] = [];
  const conv: LoanDayCountConvention =
    input.dayCountConvention ?? (input.dayCountBasis === 365 ? 'ACTUAL_365' : 'ACTUAL_360');
  let prevDate = input.startDate;

  for (let idx = 1; idx <= installmentCount; idx += 1) {
    const monthsElapsed = Math.min(termMonths, idx * stepMonths);
    const dueDate = addMonthsIso(input.startDate, monthsElapsed);
    const isGrace = idx <= graceInstallments;
    const isLast = idx === installmentCount;

    let effectivePeriodRate = periodRate;
    if (conv === '30_360') {
      effectivePeriodRate = annualRate.times(new Decimal(stepMonths * 30).dividedBy(360));
    } else if (conv === 'ACTUAL_365' || conv === 'ACTUAL_360') {
      const actualDays = Math.max(1, diffDaysIso(prevDate, dueDate));
      const denom = conv === 'ACTUAL_365' ? 365 : 360;
      effectivePeriodRate = annualRate.times(new Decimal(actualDays).dividedBy(denom));
    }
    prevDate = dueDate;

    const interest = opening.times(effectivePeriodRate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    let principalDue = new Decimal(0);

    if (isGrace) {
      principalDue = new Decimal(0);
    } else if (isLast) {
      // Exact residual payoff so Closing Balance reconciles cleanly to 0.00
      principalDue = opening;
    } else if (input.amortizationMethod === 'EQUAL_PRINCIPAL') {
      principalDue = principal.dividedBy(amortizingPeriods).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    } else if (input.amortizationMethod === 'ANNUITY') {
      principalDue = Decimal.max(0, fixedAnnuityPayment.minus(interest)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    } else if (input.amortizationMethod === 'BULLET' || input.amortizationMethod === 'INTEREST_ONLY') {
      principalDue = new Decimal(0);
    } else if (input.amortizationMethod === 'CUSTOM') {
      const customIdx = idx - 1 - graceInstallments;
      const customRaw = input.customPrincipalSchedule?.[customIdx];
      principalDue = customRaw ? d(customRaw).toDecimalPlaces(2, Decimal.ROUND_HALF_UP) : principal.dividedBy(amortizingPeriods).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    }

    if (principalDue.greaterThan(opening)) {
      principalDue = opening;
    }

    const closing = opening.minus(principalDue);
    const totalInst = principalDue.plus(interest);

    installments.push({
      installmentNo: idx,
      dueDate,
      openingPrincipal: toMoneyString(opening),
      principalDue: toMoneyString(principalDue),
      interestDue: toMoneyString(interest),
      totalInstallment: toMoneyString(totalInst),
      closingPrincipal: toMoneyString(closing),
      isGracePeriod: isGrace,
    });

    totalPrincipal = totalPrincipal.plus(principalDue);
    totalInterest = totalInterest.plus(interest);
    opening = closing;
  }

  return {
    installments,
    totalPrincipal: toMoneyString(totalPrincipal),
    totalInterest: toMoneyString(totalInterest),
    totalDebtService: toMoneyString(totalPrincipal.plus(totalInterest)),
  };
}

export function calculateDebtRollForward(params: {
  openingDebt: string;
  drawdowns: string[];
  principalRepayments: string[];
}): {
  openingDebt: string;
  totalDrawdowns: string;
  totalPrincipalRepayments: string;
  closingDebt: string;
} {
  const open = d(params.openingDebt);
  const draws = params.drawdowns.reduce((acc, x) => acc.plus(d(x)), new Decimal(0));
  const repays = params.principalRepayments.reduce((acc, x) => acc.plus(d(x)), new Decimal(0));
  const close = open.plus(draws).minus(repays);
  return {
    openingDebt: toMoneyString(open),
    totalDrawdowns: toMoneyString(draws),
    totalPrincipalRepayments: toMoneyString(repays),
    closingDebt: toMoneyString(close),
  };
}

export function calculateFxExposureAndImpact(params: {
  foreignAssets: string;
  foreignLiabilities: string;
  spotRate: string;
  shockPct: string;
}): {
  netExposureForeign: string;
  netExposureReporting: string;
  rateDelta: string;
  fxImpactReporting: string;
  hedgeSuggestion: string;
} {
  const assets = d(params.foreignAssets);
  const liab = d(params.foreignLiabilities);
  const spot = d(params.spotRate);
  const shockRatio = d(params.shockPct).dividedBy(100);
  const netForeign = assets.minus(liab);
  const netReporting = netForeign.times(spot);
  const rateDelta = spot.times(shockRatio);
  const impact = netForeign.times(rateDelta);
  const ratioLiab = safeDiv(liab, assets.plus(liab));
  const hedgeSuggestion = netForeign.isNegative()
    ? `Defisit valas bersih (${toMoneyString(netForeign)}): disarankan lindung nilai kewajiban impor sebesar ${ratioLiab ? ratioLiab.times(100).toFixed(0) : '50'}% dari eksposur.`
    : netForeign.greaterThan(0)
      ? `Surplus valas bersih (${toMoneyString(netForeign)}): pantau risiko apresiasi mata uang pelaporan.`
      : 'Posisi valas seimbang (natural hedge).';

  return {
    netExposureForeign: toMoneyString(netForeign),
    netExposureReporting: toMoneyString(netReporting),
    rateDelta: rateDelta.toFixed(4),
    fxImpactReporting: toMoneyString(impact),
    hedgeSuggestion,
  };
}

export function calculateLiquidityPositionAndRunway(params: {
  totalCashBalance: string;
  restrictedCash: string;
  blockedCash: string;
  undrawnCreditFacilities: string;
  minimumCashRequired: string;
  projectedNetCashBurnDaily: string;
  projectedOutflowsHorizon?: string;
  projectedInflowsHorizon?: string;
}): {
  availableCash: string;
  restrictedCash: string;
  blockedCash: string;
  undrawnCreditFacilities: string;
  totalLiquidityHeadroomWithFacilities: string;
  minimumCashRequired: string;
  projectedAvailableCash: string;
  liquidityGap: string;
  liquiditySurplus: string;
  liquidityStatus: 'SURPLUS' | 'TIGHT' | 'SHORTFALL';
  avgDailyBurn: string;
  cashRunwayDays: string | null;
  cashRunwayMonths: string | null;
  runwayStatus: 'BURN' | 'CASH_GENERATING' | 'INSUFFICIENT_DATA';
} {
  const totalCash = d(params.totalCashBalance);
  const restricted = d(params.restrictedCash);
  const blocked = d(params.blockedCash);
  const available = Decimal.max(0, totalCash.minus(restricted).minus(blocked));
  const undrawn = Decimal.max(0, d(params.undrawnCreditFacilities));
  const minReq = Decimal.max(0, d(params.minimumCashRequired));

  const horizonOut = d(params.projectedOutflowsHorizon ?? '0');
  const horizonIn = d(params.projectedInflowsHorizon ?? '0');
  const projectedAvailable = available.plus(horizonIn).minus(horizonOut);
  const gap = projectedAvailable.minus(minReq);
  const surplus = gap.greaterThan(0) ? gap : new Decimal(0);

  let status: 'SURPLUS' | 'TIGHT' | 'SHORTFALL' = 'SURPLUS';
  if (gap.isNegative()) {
    status = 'SHORTFALL';
  } else if (minReq.greaterThan(0) && gap.lessThan(minReq.times('0.15'))) {
    status = 'TIGHT';
  }

  const dailyBurn = d(params.projectedNetCashBurnDaily);
  let runwayDays: string | null = null;
  let runwayMonths: string | null = null;
  let runwayStatus: 'BURN' | 'CASH_GENERATING' | 'INSUFFICIENT_DATA' = 'CASH_GENERATING';

  if (dailyBurn.greaterThan(0)) {
    runwayStatus = 'BURN';
    const days = safeDiv(available, dailyBurn);
    if (days) {
      runwayDays = days.toFixed(1);
      runwayMonths = days.dividedBy(30).toFixed(1);
    }
  } else if (horizonOut.isZero() && horizonIn.isZero() && dailyBurn.isZero()) {
    runwayStatus = 'INSUFFICIENT_DATA';
  }

  return {
    availableCash: toMoneyString(available),
    restrictedCash: toMoneyString(restricted),
    blockedCash: toMoneyString(blocked),
    undrawnCreditFacilities: toMoneyString(undrawn),
    totalLiquidityHeadroomWithFacilities: toMoneyString(available.plus(undrawn)),
    minimumCashRequired: toMoneyString(minReq),
    projectedAvailableCash: toMoneyString(projectedAvailable),
    liquidityGap: toMoneyString(gap),
    liquiditySurplus: toMoneyString(surplus),
    liquidityStatus: status,
    avgDailyBurn: toMoneyString(dailyBurn),
    cashRunwayDays: runwayDays,
    cashRunwayMonths: runwayMonths,
    runwayStatus,
  };
}

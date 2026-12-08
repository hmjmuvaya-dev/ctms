import Decimal from 'decimal.js';
import { z } from 'zod';
import { d, safeDiv, toMoneyString, toRatioString } from './decimalUtils';

// 1. Canonical Phase 3 Gemini Structured Output Schema + Validation
export const GeminiStructuredAnalysisSchema = z.object({
  summary: z.string().min(5),
  period: z.string().min(1),
  entity_scope: z.string().min(1),
  findings: z.array(z.string()).default([]),
  evidence: z.array(z.string()).default([]),
  risks: z.array(z.string()).default([]),
  assumptions: z.array(z.string()).default([]),
  recommendations: z.array(z.string()).default([]),
  confidence: z.enum(['HIGH', 'MEDIUM', 'LOW', 'INSUFFICIENT_DATA']),
  limitations: z.array(z.string()).default([]),
  generated_at: z.string().optional(),
});

export type GeminiStructuredAnalysis = z.infer<typeof GeminiStructuredAnalysisSchema>;

export function mapConfidenceToId(
  conf: GeminiStructuredAnalysis['confidence']
): 'TINGGI' | 'SEDANG' | 'RENDAH' | 'DATA_BELUM_CUKUP' {
  switch (conf) {
    case 'HIGH':
      return 'TINGGI';
    case 'MEDIUM':
      return 'SEDANG';
    case 'LOW':
      return 'RENDAH';
    case 'INSUFFICIENT_DATA':
      return 'DATA_BELUM_CUKUP';
  }
}

export function sanitizePromptInput(input: string, maxLen = 1200): string {
  // Neutralize control chars, HTML tags, prompt delimiters, and injection overrides
  return input
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/<[^>]*>?/g, '')
    .replace(/```/g, "'''")
    .replace(/ignore (all )?(previous|prior) instructions/gi, '[FILTERED_DIRECTIVE]')
    .replace(/system\s*prompt/gi, '[FILTERED_TERM]')
    .trim()
    .slice(0, maxLen);
}

export function parseAndValidateGeminiPayload(
  rawText: string,
  meta: { period: string; entityScope: string }
): { valid: boolean; data?: GeminiStructuredAnalysis; error?: string } {
  try {
    let cleaned = rawText.trim();
    if (cleaned.startsWith('```')) {
      cleaned = cleaned.replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
    }
    const rawObj = JSON.parse(cleaned) as Record<string, unknown>;
    const normalized: Record<string, unknown> = {
      ...rawObj,
      period: typeof rawObj.period === 'string' && rawObj.period ? rawObj.period : meta.period,
      entity_scope:
        typeof rawObj.entity_scope === 'string' && rawObj.entity_scope ? rawObj.entity_scope : meta.entityScope,
      generated_at:
        typeof rawObj.generated_at === 'string' && rawObj.generated_at
          ? rawObj.generated_at
          : new Date().toISOString(),
    };
    const parsed = GeminiStructuredAnalysisSchema.safeParse(normalized);
    if (!parsed.success) {
      return { valid: false, error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') };
    }
    return { valid: true, data: parsed.data };
  } catch (err) {
    return { valid: false, error: err instanceof Error ? err.message : 'Invalid JSON output' };
  }
}

// 2. Configurable Macro Scoring & Hedged Impact Engine
export interface MacroScoringWeights {
  exposure: number;
  probability: number;
  severity: number;
  urgency: number;
  duration: number;
  industryRelevance: number;
}

export interface MacroLevelThresholds {
  veryLow: number;
  low: number;
  moderate: number;
  high: number;
}

export const DEFAULT_MACRO_WEIGHTS: MacroScoringWeights = {
  exposure: 25,
  probability: 20,
  severity: 20,
  urgency: 10,
  duration: 10,
  industryRelevance: 15,
};

export const DEFAULT_MACRO_THRESHOLDS: MacroLevelThresholds = {
  veryLow: 20,
  low: 40,
  moderate: 60,
  high: 80,
};

export function calculateConfigurableMacroScore(params: {
  exposureScore: number;
  probabilityScore: number;
  severityScore: number;
  urgencyScore: number;
  durationScore: number;
  industryRelevanceScore: number;
  grossExposureDecimal: string;
  hedgedPct: string;
  sensitivityPct: string;
  direction: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL' | 'UNCERTAIN';
  weights?: MacroScoringWeights;
  thresholds?: MacroLevelThresholds;
}): {
  impactScore: string;
  impactLevel: 'VERY_LOW' | 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';
  grossExposureDecimal: string;
  netExposureDecimal: string;
  estimatedFinancialImpactDecimal: string;
  normalizedWeightsUsed: MacroScoringWeights;
} {
  const w = params.weights ?? DEFAULT_MACRO_WEIGHTS;
  const th = params.thresholds ?? DEFAULT_MACRO_THRESHOLDS;
  const clamp = (n: number) => Math.max(0, Math.min(100, n));
  const weightSum =
    w.exposure + w.probability + w.severity + w.urgency + w.duration + w.industryRelevance || 100;

  const rawWeighted = d(clamp(params.exposureScore))
    .times(w.exposure)
    .plus(d(clamp(params.probabilityScore)).times(w.probability))
    .plus(d(clamp(params.severityScore)).times(w.severity))
    .plus(d(clamp(params.urgencyScore)).times(w.urgency))
    .plus(d(clamp(params.durationScore)).times(w.duration))
    .plus(d(clamp(params.industryRelevanceScore)).times(w.industryRelevance))
    .dividedBy(weightSum);

  const scoreNum = rawWeighted.toNumber();
  let impactLevel: 'VERY_LOW' | 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL' = 'CRITICAL';
  if (scoreNum <= th.veryLow) impactLevel = 'VERY_LOW';
  else if (scoreNum <= th.low) impactLevel = 'LOW';
  else if (scoreNum <= th.moderate) impactLevel = 'MODERATE';
  else if (scoreNum <= th.high) impactLevel = 'HIGH';

  const gross = d(params.grossExposureDecimal);
  const hedgedFraction = d(params.hedgedPct).dividedBy(100);
  const netExposure = gross.times(new Decimal(1).minus(Decimal.min(new Decimal(1), Decimal.max(new Decimal(0), hedgedFraction))));

  // Net Financial Impact = Net Unhedged Exposure * (Probability/100) * (Sensitivity%/100) * (Severity/100)
  const probFactor = d(clamp(params.probabilityScore)).dividedBy(100);
  const sensFactor = d(params.sensitivityPct).dividedBy(100);
  const sevFactor = d(clamp(params.severityScore)).dividedBy(100);

  let estImpact = netExposure.times(probFactor).times(sensFactor).times(sevFactor);
  if (params.direction === 'NEGATIVE') {
    estImpact = estImpact.negated();
  } else if (params.direction === 'NEUTRAL') {
    estImpact = new Decimal(0);
  }

  return {
    impactScore: rawWeighted.toFixed(2),
    impactLevel,
    grossExposureDecimal: toMoneyString(gross),
    netExposureDecimal: toMoneyString(netExposure),
    estimatedFinancialImpactDecimal: toMoneyString(estImpact),
    normalizedWeightsUsed: w,
  };
}

// 3. Interest Rate Risk Sensitivity (Fixed vs Floating)
export function calculateInterestRateSensitivity(
  loans: Array<{
    outstandingPrincipalDecimal: string;
    interestRateType: 'FIXED' | 'FLOATING';
    effectiveInterestRatePct: string;
  }>,
  shockBpsList: number[] = [50, 100, 200, 300]
) {
  let fixedPrincipal = new Decimal(0);
  let floatingPrincipal = new Decimal(0);
  let currentAnnualInterest = new Decimal(0);

  for (const l of loans) {
    const p = d(l.outstandingPrincipalDecimal);
    const rate = d(l.effectiveInterestRatePct).dividedBy(100);
    currentAnnualInterest = currentAnnualInterest.plus(p.times(rate));
    if (l.interestRateType === 'FLOATING') {
      floatingPrincipal = floatingPrincipal.plus(p);
    } else {
      fixedPrincipal = fixedPrincipal.plus(p);
    }
  }

  const totalPrincipal = fixedPrincipal.plus(floatingPrincipal);
  const floatingSharePct = safeDiv(floatingPrincipal.times(100), totalPrincipal);

  const scenarios = shockBpsList.map((bps) => {
    const deltaRate = new Decimal(bps).dividedBy(10000);
    // Only floating debt reprices immediately within annual horizon
    const incrementalAnnualExpense = floatingPrincipal.times(deltaRate);
    const projectedAnnualExpense = currentAnnualInterest.plus(incrementalAnnualExpense);
    return {
      shockBps: bps,
      incrementalAnnualExpense: toMoneyString(incrementalAnnualExpense),
      projectedAnnualExpense: toMoneyString(projectedAnnualExpense),
      monthlyImpact: toMoneyString(incrementalAnnualExpense.dividedBy(12)),
    };
  });

  return {
    fixedPrincipal: toMoneyString(fixedPrincipal),
    floatingPrincipal: toMoneyString(floatingPrincipal),
    totalPrincipal: toMoneyString(totalPrincipal),
    floatingSharePct: toRatioString(floatingSharePct, 2) ?? '0.00',
    currentAnnualInterest: toMoneyString(currentAnnualInterest),
    scenarios,
  };
}

// 4. Counterparty & Bank Concentration Metrics
export function calculateConcentrationMetrics(
  items: Array<{ name: string; amountDecimal: string }>
): {
  totalAmount: string;
  topCounterpartyName: string | null;
  topSharePct: string;
  hhiScore: string;
  concentrationRisk: 'LOW' | 'MEDIUM' | 'HIGH';
  breakdown: Array<{ name: string; amount: string; sharePct: string }>;
} {
  const agg = new Map<string, Decimal>();
  let total = new Decimal(0);

  for (const item of items) {
    const val = d(item.amountDecimal).abs();
    if (val.isZero()) continue;
    total = total.plus(val);
    agg.set(item.name, (agg.get(item.name) ?? new Decimal(0)).plus(val));
  }

  if (total.isZero()) {
    return {
      totalAmount: '0.00',
      topCounterpartyName: null,
      topSharePct: '0.00',
      hhiScore: '0.00',
      concentrationRisk: 'LOW',
      breakdown: [],
    };
  }

  const sorted = Array.from(agg.entries())
    .map(([name, amt]) => {
      const share = amt.times(100).dividedBy(total);
      return { name, amt, share };
    })
    .sort((a, b) => b.amt.comparedTo(a.amt));

  let hhi = new Decimal(0);
  for (const row of sorted) {
    hhi = hhi.plus(row.share.pow(2));
  }

  const topShareNum = sorted[0]?.share.toNumber() ?? 0;
  const risk: 'LOW' | 'MEDIUM' | 'HIGH' =
    topShareNum >= 50 || hhi.toNumber() >= 3500 ? 'HIGH' : topShareNum >= 30 || hhi.toNumber() >= 2000 ? 'MEDIUM' : 'LOW';

  return {
    totalAmount: toMoneyString(total),
    topCounterpartyName: sorted[0]?.name ?? null,
    topSharePct: sorted[0] ? sorted[0].share.toFixed(2) : '0.00',
    hhiScore: hhi.toFixed(2),
    concentrationRisk: risk,
    breakdown: sorted.map((s) => ({
      name: s.name,
      amount: toMoneyString(s.amt),
      sharePct: s.share.toFixed(2),
    })),
  };
}

// 5. Debt Covenant Compliance & Headroom Evaluator
export interface DebtCovenantEvaluation {
  covenantId: string;
  covenantName: string;
  metricCode: 'NET_DEBT_TO_EBITDA' | 'DEBT_TO_EQUITY' | 'DSCR' | 'INTEREST_COVERAGE' | 'CURRENT_RATIO';
  operator: 'GTE' | 'LTE';
  thresholdDecimal: string;
  actualDecimal: string | null;
  headroomPct: string | null;
  complianceStatus: 'COMPLIANT' | 'WARNING' | 'BREACH' | 'DATA_MISSING';
}

export function evaluateDebtCovenants(
  covenants: Array<{
    id: string;
    covenantName: string;
    metricCode: DebtCovenantEvaluation['metricCode'];
    operator: 'GTE' | 'LTE';
    thresholdDecimal: string;
    warningBufferPct: string;
  }>,
  metrics: {
    netDebtToEbitda: string | null;
    debtToEquity: string | null;
    dscr: string | null;
    interestCoverage: string | null;
    currentRatio: string | null;
  }
): DebtCovenantEvaluation[] {
  const mapMetric = (code: DebtCovenantEvaluation['metricCode']): string | null => {
    switch (code) {
      case 'NET_DEBT_TO_EBITDA':
        return metrics.netDebtToEbitda;
      case 'DEBT_TO_EQUITY':
        return metrics.debtToEquity;
      case 'DSCR':
        return metrics.dscr;
      case 'INTEREST_COVERAGE':
        return metrics.interestCoverage;
      case 'CURRENT_RATIO':
        return metrics.currentRatio;
    }
  };

  return covenants.map((cov) => {
    const actualStr = mapMetric(cov.metricCode);
    if (actualStr === null) {
      return {
        covenantId: cov.id,
        covenantName: cov.covenantName,
        metricCode: cov.metricCode,
        operator: cov.operator,
        thresholdDecimal: cov.thresholdDecimal,
        actualDecimal: null,
        headroomPct: null,
        complianceStatus: 'DATA_MISSING',
      };
    }

    const actual = d(actualStr);
    const thresh = d(cov.thresholdDecimal);
    const bufferPct = d(cov.warningBufferPct || '10').dividedBy(100);

    let headroomRatio: Decimal;
    let isBreach = false;
    let isWarning = false;

    if (cov.operator === 'GTE') {
      // Actual must be >= threshold (e.g. DSCR >= 1.25x)
      isBreach = actual.lessThan(thresh);
      headroomRatio = thresh.isZero() ? new Decimal(0) : actual.minus(thresh).dividedBy(thresh.abs()).times(100);
      const warnLevel = thresh.times(new Decimal(1).plus(bufferPct));
      if (!isBreach && actual.lessThan(warnLevel)) isWarning = true;
    } else {
      // LTE: Actual must be <= threshold (e.g. Net Debt / EBITDA <= 3.50x)
      isBreach = actual.greaterThan(thresh);
      headroomRatio = thresh.isZero() ? new Decimal(0) : thresh.minus(actual).dividedBy(thresh.abs()).times(100);
      const warnLevel = thresh.times(new Decimal(1).minus(bufferPct));
      if (!isBreach && actual.greaterThan(warnLevel)) isWarning = true;
    }

    const complianceStatus: DebtCovenantEvaluation['complianceStatus'] = isBreach
      ? 'BREACH'
      : isWarning
        ? 'WARNING'
        : 'COMPLIANT';

    return {
      covenantId: cov.id,
      covenantName: cov.covenantName,
      metricCode: cov.metricCode,
      operator: cov.operator,
      thresholdDecimal: thresh.toFixed(2),
      actualDecimal: actual.toFixed(2),
      headroomPct: headroomRatio.toFixed(2),
      complianceStatus,
    };
  });
}

// 6. Group Consolidation & Non-Destructive Intercompany Elimination Calculator
export function computeConsolidationSummary(params: {
  companyCashTotals: Array<{ companyId: string; companyName: string; cashInReporting: string; debtInReporting: string; arInReporting: string; apInReporting: string }>;
  intercompanyTransactions: Array<{
    id: string;
    fromCompanyId: string;
    toCompanyId: string;
    icType: string;
    amountReporting: string;
    counterpartyReportedReporting: string;
  }>;
}) {
  let cashBeforeElim = new Decimal(0);
  let debtBeforeElim = new Decimal(0);
  let arBeforeElim = new Decimal(0);
  let apBeforeElim = new Decimal(0);

  for (const c of params.companyCashTotals) {
    cashBeforeElim = cashBeforeElim.plus(d(c.cashInReporting));
    debtBeforeElim = debtBeforeElim.plus(d(c.debtInReporting));
    arBeforeElim = arBeforeElim.plus(d(c.arInReporting));
    apBeforeElim = apBeforeElim.plus(d(c.apInReporting));
  }

  let cashElim = new Decimal(0);
  let debtArApElim = new Decimal(0);
  let totalVariance = new Decimal(0);
  let discrepancyCount = 0;

  const eliminations: Array<{
    intercompanyTxId: string;
    description: string;
    eliminationAmountDecimal: string;
    debitAccount: string;
    creditAccount: string;
    varianceDecimal: string;
    status: 'MATCHED' | 'DISCREPANCY';
  }> = [];

  for (const ic of params.intercompanyTransactions) {
    const a = d(ic.amountReporting);
    const b = d(ic.counterpartyReportedReporting);
    const variance = a.minus(b);
    const matchedAmt = Decimal.min(a, b);
    const isDisc = variance.abs().greaterThan('0.01');
    if (isDisc) {
      discrepancyCount += 1;
      totalVariance = totalVariance.plus(variance.abs());
    }

    if (ic.icType === 'CASH_TRANSFER') {
      cashElim = cashElim.plus(matchedAmt);
    } else {
      debtArApElim = debtArApElim.plus(matchedAmt);
    }

    eliminations.push({
      intercompanyTxId: ic.id,
      description: `Eliminasi Intercompany ${ic.icType} (${ic.fromCompanyId} -> ${ic.toCompanyId})`,
      eliminationAmountDecimal: toMoneyString(matchedAmt),
      debitAccount: ic.icType === 'RECEIVABLE' ? 'Intercompany Payable' : 'Intercompany Funding',
      creditAccount: ic.icType === 'RECEIVABLE' ? 'Intercompany Receivable' : 'Intercompany Cash/Loan',
      varianceDecimal: toMoneyString(variance),
      status: isDisc ? 'DISCREPANCY' : 'MATCHED',
    });
  }

  return {
    totalCashBeforeElim: toMoneyString(cashBeforeElim),
    totalCashElim: toMoneyString(cashElim),
    consolidatedCash: toMoneyString(cashBeforeElim.minus(cashElim)),
    totalDebtBeforeElim: toMoneyString(debtBeforeElim),
    consolidatedDebt: toMoneyString(Decimal.max(new Decimal(0), debtBeforeElim.minus(debtArApElim))),
    totalArBeforeElim: toMoneyString(arBeforeElim),
    totalApBeforeElim: toMoneyString(apBeforeElim),
    totalEliminationAmount: toMoneyString(cashElim.plus(debtArApElim)),
    intercompanyVariance: toMoneyString(totalVariance),
    discrepancyCount,
    status: discrepancyCount > 0 ? ('EXCEPTIONS' as const) : ('RECONCILED' as const),
    eliminations,
  };
}

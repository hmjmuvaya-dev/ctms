import crypto from 'crypto';
import Decimal from 'decimal.js';
import ExcelJS from 'exceljs';
import { DatabaseSync } from 'node:sqlite';
import { d, toMoneyString } from '../../lib/financial-engine/decimalUtils';
import {
  calculateConcentrationMetrics,
  calculateInterestRateSensitivity,
  computeConsolidationSummary,
  evaluateDebtCovenants,
} from '../../lib/financial-engine/phase3Engine';
import { CurrencyCode, RoleCode } from '../../types/ctms';
import { buildCompanyFinancialAnalytics, loadExchangeRates } from './companyContextService';
import { convertAmount } from '../../lib/financial-engine/calculations';

function placeholders(ids: string[]): string {
  return ids.map(() => '?').join(',');
}

// ============================================================================
// 1. ADVANCED FINANCIAL RISK MANAGEMENT & DEBT COVENANTS
// ============================================================================
export function loadRiskDashboard(
  db: DatabaseSync,
  tenantId: string,
  companyIds: string[],
  reportingCurrency: CurrencyCode
) {
  if (companyIds.length === 0) {
    return {
      liquidityRisk: {},
      fxRisk: {},
      interestRateRisk: {},
      concentrationRisk: {},
      debtMaturityCalendar: [],
      covenants: [],
      riskRegister: [],
      heatmapMatrix: [],
      reviewHistory: [],
    };
  }

  const ph = placeholders(companyIds);
  const analytics = buildCompanyFinancialAnalytics({
    db,
    tenantId,
    companyIds,
    reportingCurrency,
  });
  const rates = loadExchangeRates(db, tenantId);

  // Loans for Interest Rate Risk + Debt Maturity Calendar
  const loans = db
    .prepare(`SELECT * FROM loans WHERE tenant_id = ? AND company_id IN (${ph}) AND status = 'ACTIVE' ORDER BY maturity_date ASC`)
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const interestRateRisk = calculateInterestRateSensitivity(
    loans.map((l) => ({
      outstandingPrincipalDecimal: convertAmount(
        String(l.outstanding_principal_decimal),
        String(l.currency_code) as CurrencyCode,
        reportingCurrency,
        rates
      ).toFixed(2),
      interestRateType: (String(l.interest_rate_type) === 'FLOATING' ? 'FLOATING' : 'FIXED') as 'FIXED' | 'FLOATING',
      effectiveInterestRatePct: String(l.effective_interest_rate_pct),
    }))
  );

  // Debt Maturity Calendar buckets from today
  const today = new Date();
  const buckets: Record<string, Decimal> = {
    '0-30 Hari': new Decimal(0),
    '31-90 Hari': new Decimal(0),
    '91-180 Hari': new Decimal(0),
    '181-365 Hari': new Decimal(0),
    '> 365 Hari': new Decimal(0),
  };
  for (const l of loans) {
    const matDate = new Date(String(l.maturity_date));
    const days = Math.ceil((matDate.getTime() - today.getTime()) / 86_400_000);
    const amt = convertAmount(
      String(l.outstanding_principal_decimal),
      String(l.currency_code) as CurrencyCode,
      reportingCurrency,
      rates
    );
    if (days <= 30) buckets['0-30 Hari'] = buckets['0-30 Hari'].plus(amt);
    else if (days <= 90) buckets['31-90 Hari'] = buckets['31-90 Hari'].plus(amt);
    else if (days <= 180) buckets['91-180 Hari'] = buckets['91-180 Hari'].plus(amt);
    else if (days <= 365) buckets['181-365 Hari'] = buckets['181-365 Hari'].plus(amt);
    else buckets['> 365 Hari'] = buckets['> 365 Hari'].plus(amt);
  }
  const debtMaturityCalendar = Object.entries(buckets).map(([bucket, amt]) => ({
    bucket,
    amountDecimal: toMoneyString(amt),
    currencyCode: reportingCurrency,
  }));

  // FX Risk
  const fxRows = db
    .prepare(`SELECT * FROM fx_exposures WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY as_of_date DESC`)
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  let totalNetFxReporting = new Decimal(0);
  let totalUnhedgedShock10 = new Decimal(0);
  for (const fx of fxRows) {
    const netRep = d(String(fx.net_exposure_reporting_decimal));
    const hedgedPct = d(String(fx.hedge_coverage_pct || '0')).dividedBy(100);
    const unhedged = netRep.abs().times(new Decimal(1).minus(hedgedPct));
    totalNetFxReporting = totalNetFxReporting.plus(netRep);
    totalUnhedgedShock10 = totalUnhedgedShock10.plus(unhedged.times('0.10'));
  }

  // Concentration Metrics (Banks, Customers AR, Vendors AP)
  const bankAccs = db
    .prepare(`SELECT bank_name, currency_code, balance_decimal FROM bank_accounts WHERE tenant_id = ? AND company_id IN (${ph})`)
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;
  const bankConcentration = calculateConcentrationMetrics(
    bankAccs.map((a) => ({
      name: String(a.bank_name),
      amountDecimal: convertAmount(
        String(a.balance_decimal),
        String(a.currency_code) as CurrencyCode,
        reportingCurrency,
        rates
      ).toFixed(2),
    }))
  );

  const arItems = db
    .prepare(
      `SELECT c.customer_name as name, ci.currency_code, ci.outstanding_decimal
       FROM customer_invoices ci JOIN customers c ON c.id = ci.customer_id
       WHERE ci.tenant_id = ? AND ci.company_id IN (${ph}) AND ci.status != 'PAID'`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;
  const customerConcentration = calculateConcentrationMetrics(
    arItems.map((r) => ({
      name: String(r.name),
      amountDecimal: convertAmount(String(r.outstanding_decimal), String(r.currency_code) as CurrencyCode, reportingCurrency, rates).toFixed(2),
    }))
  );

  const apItems = db
    .prepare(
      `SELECT v.vendor_name as name, vi.currency_code, vi.outstanding_decimal
       FROM vendor_invoices vi JOIN vendors v ON v.id = vi.vendor_id
       WHERE vi.tenant_id = ? AND vi.company_id IN (${ph}) AND vi.payment_status != 'PAID'`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;
  const supplierConcentration = calculateConcentrationMetrics(
    apItems.map((r) => ({
      name: String(r.name),
      amountDecimal: convertAmount(String(r.outstanding_decimal), String(r.currency_code) as CurrencyCode, reportingCurrency, rates).toFixed(2),
    }))
  );

  // Debt Covenants Evaluation
  const covRows = db
    .prepare(`SELECT * FROM debt_covenants WHERE tenant_id = ? AND company_id IN (${ph}) AND status = 'ACTIVE' ORDER BY created_at DESC`)
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const evaluatedCovenants = evaluateDebtCovenants(
    covRows.map((c) => ({
      id: String(c.id),
      covenantName: String(c.covenant_name),
      metricCode: String(c.metric_code) as 'NET_DEBT_TO_EBITDA' | 'DEBT_TO_EQUITY' | 'DSCR' | 'INTEREST_COVERAGE' | 'CURRENT_RATIO',
      operator: String(c.operator) as 'GTE' | 'LTE',
      thresholdDecimal: String(c.threshold_decimal),
      warningBufferPct: String(c.warning_buffer_pct),
    })),
    {
      netDebtToEbitda: analytics.treasury.debtToEbitda,
      debtToEquity: analytics.treasury.debtToEquity,
      dscr: analytics.treasury.dscr,
      interestCoverage: analytics.treasury.interestCoverage,
      currentRatio: analytics.profitabilityLiquidity.currentRatio,
    }
  );

  // Risk Register + 5x5 Heatmap
  const riskRegister = db
    .prepare(`SELECT * FROM financial_risk_register WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY inherent_risk_score DESC, updated_at DESC`)
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const heatmapMatrix: number[][] = Array.from({ length: 5 }, () => Array(5).fill(0));
  for (const r of riskRegister) {
    if (String(r.status) === 'CLOSED') continue;
    const pIdx = Math.max(0, Math.min(4, Number(r.probability_score) - 1));
    const iIdx = Math.max(0, Math.min(4, Number(r.impact_score) - 1));
    heatmapMatrix[4 - pIdx][iIdx] += 1;
  }

  const reviewHistory = db
    .prepare(
      `SELECT h.*, r.risk_code, r.title
       FROM risk_review_history h
       JOIN financial_risk_register r ON r.id = h.risk_id
       WHERE r.tenant_id = ? AND r.company_id IN (${ph})
       ORDER BY h.reviewed_at DESC LIMIT 30`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  return {
    reportingCurrency,
    liquidityRisk: {
      availableCash: analytics.cashPosition.availableCash,
      minimumOperatingCash: analytics.cashPosition.minimumOperatingCash,
      excessCash: analytics.cashPosition.excessCash,
      cashPositionGap: analytics.cashPosition.cashPositionGap,
      cashRunwayMonths: analytics.profitabilityLiquidity.cashRunwayMonths,
      cashRunwayStatus: analytics.profitabilityLiquidity.cashRunwayStatus,
      currentRatio: analytics.profitabilityLiquidity.currentRatio,
    },
    fxRisk: {
      exposures: fxRows,
      totalNetExposureReporting: toMoneyString(totalNetFxReporting),
      unhedgedShock10PctImpact: toMoneyString(totalUnhedgedShock10),
    },
    interestRateRisk,
    concentrationRisk: {
      banks: bankConcentration,
      customers: customerConcentration,
      suppliers: supplierConcentration,
    },
    debtMaturityCalendar,
    covenants: evaluatedCovenants,
    riskRegister,
    heatmapMatrix,
    reviewHistory,
  };
}

export function createDebtCovenant(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  loanId?: string | null;
  covenantName: string;
  metricCode: 'NET_DEBT_TO_EBITDA' | 'DEBT_TO_EQUITY' | 'DSCR' | 'INTEREST_COVERAGE' | 'CURRENT_RATIO';
  operator: 'GTE' | 'LTE';
  thresholdDecimal: string;
  warningBufferPct: string;
  definitionNotes?: string;
}) {
  const id = crypto.randomUUID();
  params.db
    .prepare(
      `INSERT INTO debt_covenants (id, tenant_id, company_id, loan_id, covenant_name, metric_code, operator, threshold_decimal, warning_buffer_pct, definition_notes, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')`
    )
    .run(
      id,
      params.tenantId,
      params.companyId,
      params.loanId ?? null,
      params.covenantName,
      params.metricCode,
      params.operator,
      params.thresholdDecimal,
      params.warningBufferPct,
      params.definitionNotes ?? ''
    );
  return { id };
}

export function createRiskRegisterEntry(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  riskCode: string;
  category: string;
  title: string;
  description: string;
  probabilityScore: number;
  impactScore: number;
  mitigationPlan: string;
  residualProbability: number;
  residualImpact: number;
  dueDate?: string | null;
  ownerUserId?: string | null;
  evidenceReference?: string;
}) {
  const id = crypto.randomUUID();
  const inherent = params.probabilityScore * params.impactScore;
  const residual = params.residualProbability * params.residualImpact;
  params.db
    .prepare(
      `INSERT INTO financial_risk_register (
        id, tenant_id, company_id, risk_code, category, title, description,
        probability_score, impact_score, inherent_risk_score, mitigation_plan,
        residual_probability, residual_impact, residual_risk_score, owner_user_id, due_date, status, evidence_reference
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)`
    )
    .run(
      id,
      params.tenantId,
      params.companyId,
      params.riskCode.toUpperCase(),
      params.category,
      params.title,
      params.description,
      params.probabilityScore,
      params.impactScore,
      inherent,
      params.mitigationPlan,
      params.residualProbability,
      params.residualImpact,
      residual,
      params.ownerUserId ?? null,
      params.dueDate ?? null,
      params.evidenceReference ?? ''
    );
  return { id, inherentRiskScore: inherent, residualRiskScore: residual };
}

export function updateRiskRegisterStatus(params: {
  db: DatabaseSync;
  riskId: string;
  tenantId: string;
  reviewerId: string;
  newStatus: 'OPEN' | 'MITIGATING' | 'MONITORED' | 'CLOSED';
  mitigationPlan?: string;
  notes?: string;
}) {
  const existing = params.db
    .prepare(`SELECT status, mitigation_plan FROM financial_risk_register WHERE id = ? AND tenant_id = ?`)
    .get(params.riskId, params.tenantId) as { status: string; mitigation_plan: string } | undefined;
  if (!existing) throw new Error('Item Risk Register tidak ditemukan.');

  params.db.exec('BEGIN IMMEDIATE');
  try {
    params.db
      .prepare(
        `UPDATE financial_risk_register SET status = ?, mitigation_plan = ?, updated_at = datetime('now') WHERE id = ?`
      )
      .run(params.newStatus, params.mitigationPlan ?? existing.mitigation_plan, params.riskId);

    params.db
      .prepare(
        `INSERT INTO risk_review_history (id, risk_id, reviewer_id, previous_status, new_status, notes)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(crypto.randomUUID(), params.riskId, params.reviewerId, existing.status, params.newStatus, params.notes ?? '');
    params.db.exec('COMMIT');
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }
  return { id: params.riskId, previousStatus: existing.status, newStatus: params.newStatus };
}

// ============================================================================
// 2. EARLY WARNING SYSTEM (EWS) ENGINE
// ============================================================================
const DEFAULT_EWS_RULES = [
  { alertType: 'CASH_BELOW_MINIMUM', label: 'Kas Tersedia < Cadangan Minimum', threshold: '0.00', op: 'LT', severity: 'CRITICAL' },
  { alertType: 'OVERDUE_AR_HIGH', label: 'Piutang Jatuh Tempo (AR Overdue) Tinggi', threshold: '100000000.00', op: 'GT', severity: 'HIGH' },
  { alertType: 'COVENANT_BREACH', label: 'Pelanggaran / Mendekati Batas Debt Covenant', threshold: '0.00', op: 'LT', severity: 'CRITICAL' },
  { alertType: 'BANK_CONCENTRATION_HIGH', label: 'Konsentrasi Dana di 1 Bank (%) Tinggi', threshold: '65.00', op: 'GT', severity: 'MEDIUM' },
  { alertType: 'FX_UNHEDGED_RISK', label: 'Dampak +10% Kurs Valas Tak Terlindung', threshold: '250000000.00', op: 'GT', severity: 'HIGH' },
  { alertType: 'DEBT_MATURITY_30D', label: 'Utang Jatuh Tempo <= 30 Hari', threshold: '500000000.00', op: 'GT', severity: 'HIGH' },
  { alertType: 'IDLE_EXCESS_CASH', label: 'Kas Menganggur (Excess Cash) Berlebih', threshold: '5000000000.00', op: 'GT', severity: 'LOW' },
  { alertType: 'CRITICAL_MACRO_IMPACT', label: 'Dampak Makroekonomi Level CRITICAL', threshold: '80.00', op: 'GTE', severity: 'CRITICAL' },
];

export function ensureDefaultEwsRules(db: DatabaseSync, tenantId: string) {
  for (const r of DEFAULT_EWS_RULES) {
    db.prepare(
      `INSERT OR IGNORE INTO early_warning_rules (id, tenant_id, alert_type, label, threshold_decimal, comparison_op, severity, cooldown_hours, is_enabled)
       VALUES (?, ?, ?, ?, ?, ?, ?, 24, 1)`
    ).run(crypto.randomUUID(), tenantId, r.alertType, r.label, r.threshold, r.op, r.severity);
  }
  return db.prepare(`SELECT * FROM early_warning_rules WHERE tenant_id = ? ORDER BY severity DESC, alert_type`).all(tenantId) as Array<
    Record<string, unknown>
  >;
}

export function runEarlyWarningScan(params: {
  db: DatabaseSync;
  tenantId: string;
  companyIds: string[];
  reportingCurrency: CurrencyCode;
}) {
  const rules = ensureDefaultEwsRules(params.db, params.tenantId);
  const ruleMap = new Map(rules.map((r) => [String(r.alert_type), r]));
  const riskDash = loadRiskDashboard(params.db, params.tenantId, params.companyIds, params.reportingCurrency);

  const candidates: Array<{
    companyId: string | null;
    alertType: string;
    severity: string;
    relatedEntity: string;
    relatedRecordId: string;
    condition: string;
    value: string;
    threshold: string;
  }> = [];

  const firstComp = params.companyIds[0] ?? null;

  // Check 1: Cash Below Minimum
  const rCash = ruleMap.get('CASH_BELOW_MINIMUM');
  if (rCash && Number(rCash.is_enabled) === 1 && riskDash.liquidityRisk.excessCash !== undefined) {
    if (d(String(riskDash.liquidityRisk.excessCash)).lessThan(String(rCash.threshold_decimal))) {
      candidates.push({
        companyId: firstComp,
        alertType: 'CASH_BELOW_MINIMUM',
        severity: String(rCash.severity),
        relatedEntity: 'cash_position',
        relatedRecordId: firstComp ?? params.tenantId,
        condition: 'Available Cash berada di bawah Minimum Operating Cash.',
        value: String(riskDash.liquidityRisk.excessCash),
        threshold: String(rCash.threshold_decimal),
      });
    }
  }

  // Check 2: Covenant Breach or Warning
  const rCov = ruleMap.get('COVENANT_BREACH');
  if (rCov && Number(rCov.is_enabled) === 1) {
    for (const cov of riskDash.covenants) {
      if (cov.complianceStatus === 'BREACH' || cov.complianceStatus === 'WARNING') {
        candidates.push({
          companyId: firstComp,
          alertType: 'COVENANT_BREACH',
          severity: cov.complianceStatus === 'BREACH' ? 'CRITICAL' : 'HIGH',
          relatedEntity: 'debt_covenants',
          relatedRecordId: cov.covenantId,
          condition: `Covenant ${cov.covenantName} (${cov.metricCode}) status ${cov.complianceStatus}.`,
          value: cov.actualDecimal ?? '0.00',
          threshold: cov.thresholdDecimal,
        });
      }
    }
  }

  // Check 3: Bank Concentration
  const rBank = ruleMap.get('BANK_CONCENTRATION_HIGH');
  if (rBank && Number(rBank.is_enabled) === 1 && riskDash.concentrationRisk.banks) {
    const topPct = String(riskDash.concentrationRisk.banks.topSharePct || '0');
    if (d(topPct).greaterThan(String(rBank.threshold_decimal))) {
      candidates.push({
        companyId: firstComp,
        alertType: 'BANK_CONCENTRATION_HIGH',
        severity: String(rBank.severity),
        relatedEntity: 'bank_accounts',
        relatedRecordId: String(riskDash.concentrationRisk.banks.topCounterpartyName || 'BANK'),
        condition: `Konsentrasi pada ${riskDash.concentrationRisk.banks.topCounterpartyName} mencapai ${topPct}%.`,
        value: topPct,
        threshold: String(rBank.threshold_decimal),
      });
    }
  }

  // Check 4: Overdue AR
  const rAr = ruleMap.get('OVERDUE_AR_HIGH');
  if (rAr && Number(rAr.is_enabled) === 1 && params.companyIds.length > 0) {
    const analytics = buildCompanyFinancialAnalytics({
      db: params.db,
      tenantId: params.tenantId,
      companyIds: params.companyIds,
      reportingCurrency: params.reportingCurrency,
    });
    if (d(analytics.workingCapital.arOverdueTotal).greaterThan(String(rAr.threshold_decimal))) {
      candidates.push({
        companyId: firstComp,
        alertType: 'OVERDUE_AR_HIGH',
        severity: String(rAr.severity),
        relatedEntity: 'customer_invoices',
        relatedRecordId: firstComp ?? params.tenantId,
        condition: `Total AR Overdue sebesar ${analytics.workingCapital.arOverdueTotal} ${params.reportingCurrency}.`,
        value: analytics.workingCapital.arOverdueTotal,
        threshold: String(rAr.threshold_decimal),
      });
    }
  }

  // Check 5: Critical Macro Impact
  const rMacro = ruleMap.get('CRITICAL_MACRO_IMPACT');
  if (rMacro && Number(rMacro.is_enabled) === 1) {
    const critMacros = params.db
      .prepare(`SELECT id, headline, impact_score FROM macro_intelligence_items WHERE tenant_id = ? AND CAST(impact_score AS REAL) >= ? LIMIT 5`)
      .all(params.tenantId, Number(rMacro.threshold_decimal)) as Array<Record<string, unknown>>;
    for (const m of critMacros) {
      candidates.push({
        companyId: firstComp,
        alertType: 'CRITICAL_MACRO_IMPACT',
        severity: 'CRITICAL',
        relatedEntity: 'macro_intelligence_items',
        relatedRecordId: String(m.id),
        condition: `Indikator makro kritis: ${String(m.headline)}`,
        value: String(m.impact_score),
        threshold: String(rMacro.threshold_decimal),
      });
    }
  }

  let createdCount = 0;
  let deduplicatedCount = 0;

  for (const c of candidates) {
    const fp = crypto
      .createHash('sha256')
      .update(`${params.tenantId}|${c.alertType}|${c.relatedEntity}|${c.relatedRecordId}`)
      .digest('hex')
      .slice(0, 32);

    const existing = params.db
      .prepare(`SELECT id, status FROM early_warning_alerts WHERE tenant_id = ? AND fingerprint = ?`)
      .get(params.tenantId, fp) as { id: string; status: string } | undefined;

    if (existing) {
      deduplicatedCount += 1;
      continue;
    }

    params.db
      .prepare(
        `INSERT INTO early_warning_alerts (id, tenant_id, company_id, alert_type, severity, fingerprint, related_entity, related_record_id, trigger_condition, trigger_value_decimal, threshold_decimal, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN')`
      )
      .run(
        crypto.randomUUID(),
        params.tenantId,
        c.companyId,
        c.alertType,
        c.severity,
        fp,
        c.relatedEntity,
        c.relatedRecordId,
        c.condition,
        c.value,
        c.threshold
      );
    createdCount += 1;
  }

  const alerts = params.db
    .prepare(`SELECT * FROM early_warning_alerts WHERE tenant_id = ? ORDER BY CASE severity WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END, generated_at DESC`)
    .all(params.tenantId) as Array<Record<string, unknown>>;

  return { scannedCandidates: candidates.length, createdCount, deduplicatedCount, alerts };
}

export function transitionEwsAlert(params: {
  db: DatabaseSync;
  alertId: string;
  tenantId: string;
  status: 'OPEN' | 'ACKNOWLEDGED' | 'IN_PROGRESS' | 'RESOLVED' | 'DISMISSED';
  resolutionNote?: string;
  assignedTo?: string | null;
}) {
  const info = params.db
    .prepare(
      `UPDATE early_warning_alerts SET status = ?, resolution_note = COALESCE(?, resolution_note), assigned_to = COALESCE(?, assigned_to), updated_at = datetime('now') WHERE id = ? AND tenant_id = ?`
    )
    .run(params.status, params.resolutionNote ?? null, params.assignedTo ?? null, params.alertId, params.tenantId);
  if (info.changes === 0) throw new Error('Alert EWS tidak ditemukan.');
  return { id: params.alertId, status: params.status };
}

// ============================================================================
// 3. ENTERPRISE APPROVAL WORKFLOW ENGINE (STRICT MAKER-CHECKER & IMMUTABLE AUDIT)
// ============================================================================
export function createEnterpriseApprovalWorkflow(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  workflowType: string;
  title: string;
  relatedEntity: string;
  relatedRecordId: string;
  amountDecimal: string;
  currencyCode: string;
  requiredLevel?: number;
  dueDate?: string | null;
  evidenceRef?: string;
  initiatorId: string;
  submitImmediately?: boolean;
}) {
  const id = crypto.randomUUID();
  const initialStatus = params.submitImmediately ? 'SUBMITTED' : 'DRAFT';
  const reqLevel = params.requiredLevel ?? (d(params.amountDecimal).greaterThanOrEqualTo('1000000000') ? 2 : 1);

  params.db.exec('BEGIN IMMEDIATE');
  try {
    params.db
      .prepare(
        `INSERT INTO enterprise_approval_workflows (id, tenant_id, company_id, workflow_type, title, related_entity, related_record_id, amount_decimal, currency_code, current_level, required_level, status, initiator_id, due_date, evidence_ref)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        params.tenantId,
        params.companyId,
        params.workflowType,
        params.title,
        params.relatedEntity,
        params.relatedRecordId,
        toMoneyString(params.amountDecimal),
        params.currencyCode,
        reqLevel,
        initialStatus,
        params.initiatorId,
        params.dueDate ?? null,
        params.evidenceRef ?? ''
      );

    params.db
      .prepare(
        `INSERT INTO enterprise_approval_history (id, workflow_id, tenant_id, previous_status, new_status, actor_id, approval_level, comment)
         VALUES (?, ?, ?, 'NEW', ?, ?, 1, ?)`
      )
      .run(
        crypto.randomUUID(),
        id,
        params.tenantId,
        initialStatus,
        params.initiatorId,
        params.submitImmediately ? 'Dibuat & langsung diajukan untuk persetujuan' : 'Draft workflow dibuat'
      );

    params.db.exec('COMMIT');
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }
  return { id, status: initialStatus, requiredLevel: reqLevel };
}

export function transitionEnterpriseApprovalWorkflow(params: {
  db: DatabaseSync;
  workflowId: string;
  tenantId: string;
  action: 'SUBMIT' | 'START_REVIEW' | 'APPROVE' | 'REJECT' | 'RETURN_FOR_REVISION' | 'CANCEL' | 'EXECUTE';
  actorId: string;
  actorApprovalLimitDecimal: string;
  actorRoleCode: RoleCode;
  comment: string;
}) {
  const wf = params.db
    .prepare(`SELECT * FROM enterprise_approval_workflows WHERE id = ? AND tenant_id = ?`)
    .get(params.workflowId, params.tenantId) as Record<string, unknown> | undefined;
  if (!wf) throw new Error('Workflow persetujuan tidak ditemukan.');

  const prevStatus = String(wf.status);
  const initiatorId = String(wf.initiator_id);
  const amount = d(String(wf.amount_decimal));
  let curLevel = Number(wf.current_level);
  const reqLevel = Number(wf.required_level);
  let nextStatus = prevStatus;

  const isDecisionAction = ['START_REVIEW', 'APPROVE', 'REJECT', 'RETURN_FOR_REVISION'].includes(params.action);
  if (isDecisionAction && params.actorId === initiatorId) {
    const err = new Error('Pelanggaran pemisahan tugas (Maker-Checker): Initiator tidak boleh meninjau atau menyetujui pengajuannya sendiri.');
    (err as Error & { statusCode?: number }).statusCode = 403;
    throw err;
  }

  if (params.action === 'APPROVE') {
    if (prevStatus !== 'SUBMITTED' && prevStatus !== 'UNDER_REVIEW') {
      throw new Error(`Status ${prevStatus} tidak dapat disetujui.`);
    }
    const limit = d(params.actorApprovalLimitDecimal || '0');
    // Authority check: SUPER_ADMIN or limit >= amount (if amount > 0 and actor limit > 0)
    if (params.actorRoleCode !== 'SUPER_ADMIN' && limit.greaterThan(0) && amount.greaterThan(limit)) {
      const err = new Error(
        `Nilai transaksi (${toMoneyString(amount)}) melebihi batas otoritas persetujuan Anda (${toMoneyString(limit)}).`
      );
      (err as Error & { statusCode?: number }).statusCode = 403;
      throw err;
    }

    if (curLevel < reqLevel) {
      curLevel += 1;
      nextStatus = 'UNDER_REVIEW';
    } else {
      nextStatus = 'APPROVED';
    }
  } else if (params.action === 'SUBMIT') {
    if (prevStatus !== 'DRAFT' && prevStatus !== 'RETURNED_FOR_REVISION') {
      throw new Error(`Status ${prevStatus} tidak dapat diajukan.`);
    }
    nextStatus = 'SUBMITTED';
  } else if (params.action === 'START_REVIEW') {
    if (prevStatus !== 'SUBMITTED') throw new Error(`Hanya status SUBMITTED yang dapat mulai ditinjau.`);
    nextStatus = 'UNDER_REVIEW';
  } else if (params.action === 'REJECT') {
    if (!['SUBMITTED', 'UNDER_REVIEW'].includes(prevStatus)) throw new Error(`Status ${prevStatus} tidak dapat ditolak.`);
    nextStatus = 'REJECTED';
  } else if (params.action === 'RETURN_FOR_REVISION') {
    if (!['SUBMITTED', 'UNDER_REVIEW'].includes(prevStatus)) throw new Error(`Status ${prevStatus} tidak dapat dikembalikan.`);
    nextStatus = 'RETURNED_FOR_REVISION';
  } else if (params.action === 'CANCEL') {
    if (!['DRAFT', 'SUBMITTED', 'RETURNED_FOR_REVISION'].includes(prevStatus)) {
      throw new Error(`Status ${prevStatus} tidak dapat dibatalkan.`);
    }
    nextStatus = 'CANCELLED';
  } else if (params.action === 'EXECUTE') {
    if (prevStatus !== 'APPROVED') throw new Error(`Hanya workflow berstatus APPROVED yang dapat dieksekusi.`);
    nextStatus = 'EXECUTED';
  }

  params.db.exec('BEGIN IMMEDIATE');
  try {
    params.db
      .prepare(
        `UPDATE enterprise_approval_workflows
         SET status = ?, current_level = ?,
             reviewer_id = CASE WHEN ? IN ('START_REVIEW','RETURN_FOR_REVISION') THEN ? ELSE reviewer_id END,
             approver_id = CASE WHEN ? IN ('APPROVE','REJECT') THEN ? ELSE approver_id END,
             updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(nextStatus, curLevel, params.action, params.actorId, params.action, params.actorId, params.workflowId);

    params.db
      .prepare(
        `INSERT INTO enterprise_approval_history (id, workflow_id, tenant_id, previous_status, new_status, actor_id, approval_level, comment)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        crypto.randomUUID(),
        params.workflowId,
        params.tenantId,
        prevStatus,
        nextStatus,
        params.actorId,
        curLevel,
        params.comment || params.action
      );

    params.db.exec('COMMIT');
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }

  return { id: params.workflowId, previousStatus: prevStatus, newStatus: nextStatus, currentLevel: curLevel };
}

// ============================================================================
// 4. GROUP FINANCIAL CONSOLIDATION & INTERCOMPANY ELIMINATION
// ============================================================================
export function ensureDefaultTranslationPolicies(db: DatabaseSync, tenantId: string) {
  const defaults: Array<[string, string, string]> = [
    ['ASSET', 'CLOSING', 'Aset & Kas menggunakan Closing Rate akhir periode'],
    ['LIABILITY', 'CLOSING', 'Liabilitas & Pinjaman menggunakan Closing Rate akhir periode'],
    ['EQUITY', 'HISTORICAL', 'Ekuitas menggunakan Historical Rate saat setoran modal'],
    ['REVENUE', 'AVERAGE', 'Pendapatan menggunakan Average Rate periode berjalan'],
    ['EXPENSE', 'AVERAGE', 'Beban menggunakan Average Rate periode berjalan'],
    ['CASH_FLOW', 'AVERAGE', 'Arus kas operasi menggunakan Average Rate periode berjalan'],
  ];
  for (const [cls, rt, notes] of defaults) {
    db.prepare(
      `INSERT OR IGNORE INTO currency_translation_policies (id, tenant_id, account_class, rate_type, notes) VALUES (?, ?, ?, ?, ?)`
    ).run(crypto.randomUUID(), tenantId, cls, rt, notes);
  }
  return db.prepare(`SELECT * FROM currency_translation_policies WHERE tenant_id = ?`).all(tenantId) as Array<Record<string, unknown>>;
}

export function createIntercompanyTransaction(params: {
  db: DatabaseSync;
  tenantId: string;
  fromCompanyId: string;
  toCompanyId: string;
  periodCode: string;
  icType: 'RECEIVABLE' | 'PAYABLE' | 'LOAN' | 'INTEREST' | 'CASH_TRANSFER';
  referenceNo: string;
  currencyCode: string;
  amountDecimal: string;
  counterpartyReportedDecimal: string;
  createdBy: string;
}) {
  if (params.fromCompanyId === params.toCompanyId) {
    throw new Error('Transaksi intercompany harus melibatkan dua entitas perusahaan yang berbeda.');
  }
  const variance = d(params.amountDecimal).minus(d(params.counterpartyReportedDecimal));
  const matchStatus = variance.abs().greaterThan('0.01') ? 'DISCREPANCY' : 'MATCHED';
  const id = crypto.randomUUID();
  params.db
    .prepare(
      `INSERT INTO intercompany_transactions (id, tenant_id, from_company_id, to_company_id, period_code, ic_type, reference_no, currency_code, amount_decimal, counterparty_reported_decimal, variance_decimal, match_status, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      params.tenantId,
      params.fromCompanyId,
      params.toCompanyId,
      params.periodCode,
      params.icType,
      params.referenceNo,
      params.currencyCode,
      toMoneyString(params.amountDecimal),
      toMoneyString(params.counterpartyReportedDecimal),
      toMoneyString(variance),
      matchStatus,
      params.createdBy
    );
  return { id, matchStatus, varianceDecimal: toMoneyString(variance) };
}

export function runGroupConsolidation(params: {
  db: DatabaseSync;
  tenantId: string;
  groupId: string;
  periodCode: string;
  reportingCurrency: CurrencyCode;
  actorId: string;
}) {
  ensureDefaultTranslationPolicies(params.db, params.tenantId);
  const rates = loadExchangeRates(params.db, params.tenantId);

  const companies = params.db
    .prepare(`SELECT id, name, base_currency FROM companies WHERE tenant_id = ? AND group_id = ?`)
    .all(params.tenantId, params.groupId) as Array<{ id: string; name: string; base_currency: CurrencyCode }>;

  const companyTotals = companies.map((comp) => {
    const an = buildCompanyFinancialAnalytics({
      db: params.db,
      tenantId: params.tenantId,
      companyIds: [comp.id],
      reportingCurrency: params.reportingCurrency,
    });
    return {
      companyId: comp.id,
      companyName: comp.name,
      cashInReporting: an.cashPosition.totalCash,
      debtInReporting: an.treasury.totalDebtOutstanding,
      arInReporting: an.workingCapital.totalArOutstanding,
      apInReporting: an.workingCapital.totalApOutstanding,
    };
  });

  const icRows = params.db
    .prepare(`SELECT * FROM intercompany_transactions WHERE tenant_id = ? AND period_code = ?`)
    .all(params.tenantId, params.periodCode) as Array<Record<string, unknown>>;

  const icMapped = icRows.map((ic) => ({
    id: String(ic.id),
    fromCompanyId: String(ic.from_company_id),
    toCompanyId: String(ic.to_company_id),
    icType: String(ic.ic_type),
    amountReporting: convertAmount(
      String(ic.amount_decimal),
      String(ic.currency_code) as CurrencyCode,
      params.reportingCurrency,
      rates
    ).toFixed(2),
    counterpartyReportedReporting: convertAmount(
      String(ic.counterparty_reported_decimal),
      String(ic.currency_code) as CurrencyCode,
      params.reportingCurrency,
      rates
    ).toFixed(2),
  }));

  const summary = computeConsolidationSummary({
    companyCashTotals: companyTotals,
    intercompanyTransactions: icMapped,
  });

  const runId = crypto.randomUUID();
  params.db.exec('BEGIN IMMEDIATE');
  try {
    params.db
      .prepare(
        `INSERT INTO consolidation_runs (id, tenant_id, group_id, period_code, reporting_currency, status, total_cash_before_elim_decimal, total_elim_decimal, consolidated_cash_decimal, intercompany_variance_decimal, summary_json, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        runId,
        params.tenantId,
        params.groupId,
        params.periodCode,
        params.reportingCurrency,
        summary.status,
        summary.totalCashBeforeElim,
        summary.totalEliminationAmount,
        summary.consolidatedCash,
        summary.intercompanyVariance,
        JSON.stringify({ companyTotals, ...summary }),
        params.actorId
      );

    for (const elim of summary.eliminations) {
      params.db
        .prepare(
          `INSERT INTO elimination_entries (id, consolidation_run_id, tenant_id, intercompany_tx_id, description, currency_code, elimination_amount_decimal, debit_account, credit_account, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          crypto.randomUUID(),
          runId,
          params.tenantId,
          elim.intercompanyTxId,
          elim.description,
          params.reportingCurrency,
          elim.eliminationAmountDecimal,
          elim.debitAccount,
          elim.creditAccount,
          params.actorId
        );
    }
    params.db.exec('COMMIT');
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }

  return { runId, ...summary, companyTotals };
}

export function transitionConsolidationRun(params: {
  db: DatabaseSync;
  runId: string;
  tenantId: string;
  action: 'APPROVE' | 'PUBLISH';
  actorId: string;
}) {
  const run = params.db
    .prepare(`SELECT * FROM consolidation_runs WHERE id = ? AND tenant_id = ?`)
    .get(params.runId, params.tenantId) as Record<string, unknown> | undefined;
  if (!run) throw new Error('Run konsolidasi tidak ditemukan.');

  const cur = String(run.status);
  if (params.action === 'APPROVE') {
    if (cur === 'EXCEPTIONS' && d(String(run.intercompany_variance_decimal)).greaterThan('0.01')) {
      throw new Error('Tidak dapat menyetujui konsolidasi ketika masih terdapat selisih intercompany yang belum direkonsiliasi.');
    }
    if (!['RECONCILED', 'DRAFT', 'IN_PROGRESS'].includes(cur)) {
      throw new Error(`Status ${cur} tidak dapat disetujui.`);
    }
    params.db
      .prepare(`UPDATE consolidation_runs SET status = 'APPROVED', approved_by = ? WHERE id = ?`)
      .run(params.actorId, params.runId);
    return { id: params.runId, status: 'APPROVED' };
  }

  if (cur !== 'APPROVED') throw new Error('Konsolidasi harus berstatus APPROVED sebelum dipublikasikan.');
  const now = new Date().toISOString();
  params.db
    .prepare(`UPDATE consolidation_runs SET status = 'PUBLISHED', published_at = ? WHERE id = ?`)
    .run(now, params.runId);
  return { id: params.runId, status: 'PUBLISHED', publishedAt: now };
}

// ============================================================================
// 5. GENERIC CSV/XLSX DATA IMPORT WIZARD
// ============================================================================
export async function parseTabularInput(params: {
  fileFormat: 'CSV' | 'XLSX';
  rawContent: string; // CSV text or base64 XLSX
}): Promise<{ headers: string[]; rows: Array<Record<string, string>> }> {
  if (params.fileFormat === 'CSV') {
    const lines = params.rawContent
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) throw new Error('File CSV wajib memiliki header dan minimal 1 baris data.');
    const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
    const rows: Array<Record<string, string>> = [];
    for (let i = 1; i < lines.length; i += 1) {
      const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
      const obj: Record<string, string> = {};
      headers.forEach((h, idx) => {
        obj[h] = cols[idx] ?? '';
      });
      rows.push(obj);
    }
    return { headers, rows };
  }

  const wb = new ExcelJS.Workbook();
  const buf = Buffer.from(params.rawContent, 'base64');
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  const ws = wb.worksheets[0];
  if (!ws || ws.rowCount < 2) throw new Error('Worksheet XLSX kosong atau hanya berisi header.');

  const headers: string[] = [];
  const rows: Array<Record<string, string>> = [];
  ws.eachRow((row, rowNumber) => {
    const vals = row.values as unknown[];
    if (rowNumber === 1) {
      for (let c = 1; c < vals.length; c += 1) headers.push(String(vals[c] ?? `Col${c}`).trim());
    } else {
      const obj: Record<string, string> = {};
      headers.forEach((h, idx) => {
        const cellVal = vals[idx + 1];
        obj[h] = cellVal === null || cellVal === undefined ? '' : String(cellVal).trim();
      });
      rows.push(obj);
    }
  });
  return { headers, rows };
}

export async function previewOrCommitGenericImport(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  targetType: 'CASH_TRANSACTIONS' | 'BUDGET_LINES';
  fileName: string;
  fileFormat: 'CSV' | 'XLSX';
  rawContent: string;
  columnMapping: Record<string, string>;
  bankAccountId?: string;
  commit: boolean;
  actorId: string;
}) {
  const { headers, rows } = await parseTabularInput({
    fileFormat: params.fileFormat,
    rawContent: params.rawContent,
  });

  const errors: Array<{ rowNumber: number; message: string }> = [];
  let duplicateRows = 0;
  let validRows = 0;
  let importedRows = 0;

  const mapVal = (row: Record<string, string>, canonicalField: string, fallbacks: string[]): string => {
    const mappedCol = params.columnMapping[canonicalField];
    if (mappedCol && row[mappedCol] !== undefined) return row[mappedCol];
    for (const fb of fallbacks) {
      const key = Object.keys(row).find((k) => k.toLowerCase().includes(fb));
      if (key) return row[key];
    }
    return '';
  };

  const previewRows: Array<Record<string, unknown>> = [];

  if (params.targetType === 'CASH_TRANSACTIONS') {
    const acc =
      params.bankAccountId &&
      (params.db
        .prepare(`SELECT id, currency_code FROM bank_accounts WHERE id = ? AND tenant_id = ? AND company_id = ?`)
        .get(params.bankAccountId, params.tenantId, params.companyId) as { id: string; currency_code: string } | undefined);
    const defaultAcc =
      acc ||
      (params.db
        .prepare(`SELECT id, currency_code FROM bank_accounts WHERE tenant_id = ? AND company_id = ? LIMIT 1`)
        .get(params.tenantId, params.companyId) as { id: string; currency_code: string } | undefined);

    if (!defaultAcc) throw new Error('Rekening bank perusahaan tidak ditemukan untuk impor transaksi kas.');

    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i];
      const txDate = mapVal(r, 'date', ['date', 'tanggal', 'tgl']);
      const desc = mapVal(r, 'description', ['desc', 'uraian', 'keterangan']);
      const dir = (mapVal(r, 'direction', ['dir', 'arah']) || 'INFLOW').toUpperCase();
      const rawAmt = mapVal(r, 'amount', ['amount', 'nominal', 'nilai']);
      const ref = mapVal(r, 'reference', ['ref', 'referensi']);
      const cp = mapVal(r, 'counterparty', ['counterparty', 'mitra']) || 'Imported Counterparty';

      if (!txDate || !desc || !rawAmt || Number.isNaN(Number(rawAmt.replace(/[^\d.-]/g, '')))) {
        errors.push({ rowNumber: i + 2, message: 'Tanggal, deskripsi, atau nominal tidak valid.' });
        continue;
      }

      const amtDec = toMoneyString(rawAmt.replace(/[^\d.-]/g, ''));
      const idempKey = crypto
        .createHash('sha256')
        .update(`IMP|${params.companyId}|${txDate}|${desc}|${amtDec}|${ref}`)
        .digest('hex')
        .slice(0, 28);

      const dup = params.db
        .prepare(`SELECT id FROM cash_transactions WHERE idempotency_key = ?`)
        .get(idempKey);

      if (dup) {
        duplicateRows += 1;
        previewRows.push({ rowNumber: i + 2, txDate, desc, dir, amount: amtDec, status: 'DUPLICATE_SKIP' });
        continue;
      }

      validRows += 1;
      previewRows.push({ rowNumber: i + 2, txDate, desc, dir, amount: amtDec, status: 'VALID' });

      if (params.commit) {
        params.db
          .prepare(
            `INSERT INTO cash_transactions (id, tenant_id, company_id, bank_account_id, direction, category, direct_line_type, description, counterparty, reference_number, currency_code, amount_decimal, transaction_date, status, source_type, maker_id, idempotency_key)
             VALUES (?, ?, ?, ?, ?, 'OPERATING', ?, ?, ?, ?, ?, ?, ?, 'DRAFT', 'IMPORT_WIZARD', ?, ?)`
          )
          .run(
            crypto.randomUUID(),
            params.tenantId,
            params.companyId,
            defaultAcc.id,
            dir === 'OUTFLOW' ? 'OUTFLOW' : 'INFLOW',
            dir === 'OUTFLOW' ? 'SUPPLIER_PAYMENT' : 'CUSTOMER_COLLECTION',
            desc,
            cp,
            ref,
            defaultAcc.currency_code,
            amtDec,
            txDate.slice(0, 10),
            params.actorId,
            idempKey
          );
        importedRows += 1;
      }
    }
  } else {
    // BUDGET_LINES
    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i];
      const periodCode = mapVal(r, 'periodCode', ['period', 'periode']) || '2026-11';
      const categoryName = mapVal(r, 'categoryName', ['category', 'kategori', 'akun']);
      const nature = (mapVal(r, 'accountNature', ['nature', 'sifat']) || 'EXPENSE').toUpperCase();
      const budgetAmt = mapVal(r, 'budgetDecimal', ['budget', 'anggaran']);
      const actualAmt = mapVal(r, 'actualDecimal', ['actual', 'realisasi']) || '0';

      if (!categoryName || !budgetAmt || Number.isNaN(Number(budgetAmt.replace(/[^\d.-]/g, '')))) {
        errors.push({ rowNumber: i + 2, message: 'Nama kategori atau nilai anggaran tidak valid.' });
        continue;
      }
      validRows += 1;
      const bDec = toMoneyString(budgetAmt.replace(/[^\d.-]/g, ''));
      const aDec = toMoneyString(actualAmt.replace(/[^\d.-]/g, '') || '0');
      previewRows.push({ rowNumber: i + 2, periodCode, categoryName, nature, budget: bDec, actual: aDec, status: 'VALID' });

      if (params.commit) {
        params.db
          .prepare(
            `INSERT INTO budget_lines_legacy (id, tenant_id, company_id, period_code, category_name, account_nature, currency_code, budget_decimal, actual_decimal)
             VALUES (?, ?, ?, ?, ?, ?, 'IDR', ?, ?)`
          )
          .run(
            crypto.randomUUID(),
            params.tenantId,
            params.companyId,
            periodCode,
            categoryName,
            ['REVENUE', 'EXPENSE', 'CAPEX'].includes(nature) ? nature : 'EXPENSE',
            bDec,
            aDec
          );
        importedRows += 1;
      }
    }
  }

  const jobId = crypto.randomUUID();
  const jobStatus = params.commit ? (errors.length > 0 && importedRows > 0 ? 'PARTIAL' : importedRows > 0 ? 'COMPLETED' : 'FAILED') : 'PREVIEWED';
  params.db
    .prepare(
      `INSERT INTO data_import_jobs (id, tenant_id, company_id, target_type, file_name, file_format, total_rows, valid_rows, duplicate_rows, error_rows, imported_rows, status, error_summary_json, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      jobId,
      params.tenantId,
      params.companyId,
      params.targetType,
      params.fileName,
      params.fileFormat,
      rows.length,
      validRows,
      duplicateRows,
      errors.length,
      importedRows,
      jobStatus,
      JSON.stringify(errors.slice(0, 20)),
      params.actorId
    );

  return {
    jobId,
    headers,
    totalRows: rows.length,
    validRows,
    duplicateRows,
    errorRows: errors.length,
    importedRows,
    status: jobStatus,
    errors: errors.slice(0, 20),
    previewRows: previewRows.slice(0, 25),
  };
}

// ============================================================================
// 6. EXTERNAL CONNECTORS REGISTRY (HONEST NOT_CONNECTED DEFAULTS)
// ============================================================================
export function ensureDefaultConnectors(db: DatabaseSync, tenantId: string) {
  const defaults: Array<[string, string, string, string]> = [
    ['BANK_STATEMENT', 'BCA KlikBisnis / SNAP Open API', 'NOT_CONNECTED', ''],
    ['BANK_STATEMENT', 'Mandiri Kopra Host-to-Host', 'NOT_CONNECTED', ''],
    ['ERP_ACCOUNTING', 'Accurate Online / Mekari Jurnal ERP', 'NOT_CONNECTED', ''],
    ['PAYMENT_GATEWAY', 'Xendit / Midtrans Settlement Feed', 'NOT_CONNECTED', ''],
    ['MARKET_DATA', 'Yahoo Finance / Bloomberg FX Feed', 'NOT_CONNECTED', ''],
    ['ECONOMIC_DATA', 'World Bank Open Data & ANTARA RSS', 'CONNECTED', 'https://api.worldbank.org'],
    ['NOTIFICATION', 'SMTP / Webhook Alert Dispatch', 'NOT_CONNECTED', ''],
  ];
  for (const [cat, name, status, url] of defaults) {
    db.prepare(
      `INSERT OR IGNORE INTO external_connectors (id, tenant_id, connector_category, provider_name, status, endpoint_url, config_json)
       VALUES (?, ?, ?, ?, ?, ?, '{}')`
    ).run(crypto.randomUUID(), tenantId, cat, name, status, url);
  }
  return db
    .prepare(`SELECT * FROM external_connectors WHERE tenant_id = ? ORDER BY connector_category, provider_name`)
    .all(tenantId) as Array<Record<string, unknown>>;
}

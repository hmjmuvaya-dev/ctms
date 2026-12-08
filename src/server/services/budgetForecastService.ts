import crypto from 'crypto';
import Decimal from 'decimal.js';
import { DatabaseSync } from 'node:sqlite';
import { d, safeDiv, toMoneyString } from '../../lib/financial-engine/decimalUtils';
import {
  applyScenarioAdjustmentToBuckets,
  buildThirteenWeekForecast,
  calculateForecastAccuracyMetrics,
  ScenarioForecastType,
  ThirteenWeekBucketInput,
} from '../../lib/financial-engine/forecastScenarioEngine';
import { CurrencyCode } from '../../types/ctms';

function placeholders(ids: string[]): string {
  return ids.map(() => '?').join(',');
}

export type ForecastMethodCode =
  | 'HISTORICAL_TREND'
  | 'MOVING_AVERAGE'
  | 'GROWTH_RATE'
  | 'SEASONAL_PATTERN'
  | 'DRIVER_BASED'
  | 'CONTRACT_BASED'
  | 'RECEIVABLE_MATURITY'
  | 'PAYABLE_MATURITY'
  | 'MANUAL_ASSUMPTION';

export type ForecastCategoryCode =
  | 'DIRECT_CASH_FLOW'
  | 'INDIRECT_CASH_FLOW'
  | 'HYBRID_CASH_FLOW'
  | 'REVENUE'
  | 'EXPENSE'
  | 'AR_COLLECTION'
  | 'AP_PAYMENT'
  | 'DEBT_REPAYMENT'
  | 'INTEREST_EXPENSE'
  | 'WORKING_CAPITAL'
  | 'LIQUIDITY';

function appendBudgetRevisionHistory(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  budgetVersionId: string;
  changeType:
    | 'CREATE'
    | 'EDIT_DRAFT'
    | 'REVISE_LINE'
    | 'SYNC_ACTUALS'
    | 'SUBMIT'
    | 'APPROVE'
    | 'REJECT'
    | 'PUBLISH'
    | 'LOCK'
    | 'REOPEN'
    | 'DUPLICATE';
  reason: string;
  before?: unknown;
  after?: unknown;
  changedBy: string;
}) {
  const row = params.db
    .prepare(`SELECT COALESCE(MAX(revision_number), 0) as mr FROM budget_revision_histories WHERE budget_version_id = ?`)
    .get(params.budgetVersionId) as { mr: number };
  const nextRev = Number(row?.mr ?? 0) + 1;
  params.db
    .prepare(
      `INSERT INTO budget_revision_histories (id, tenant_id, company_id, budget_version_id, revision_number, change_type, reason, before_json, after_json, changed_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      crypto.randomUUID(),
      params.tenantId,
      params.companyId,
      params.budgetVersionId,
      nextRev,
      params.changeType,
      params.reason,
      params.before ? JSON.stringify(params.before) : null,
      params.after ? JSON.stringify(params.after) : null,
      params.changedBy
    );
}

export function loadBudgetingAndForecastOverview(db: DatabaseSync, tenantId: string, companyIds: string[]) {
  if (companyIds.length === 0) {
    return {
      budgetVersions: [],
      budgetLines: [],
      budgetAllocations: [],
      budgetRevisions: [],
      utilizationSummary: {
        totalExpenseBudget: '0.00',
        totalExpenseActual: '0.00',
        expenseUtilizationPct: null,
        totalRevenueBudget: '0.00',
        totalRevenueActual: '0.00',
        revenueAchievementPct: null,
        overspendingAlerts: [],
      },
      assumptions: [],
      capexPlans: [],
      opexPlans: [],
      revenuePlans: [],
      forecastModels: [],
      forecastVersions: [],
      forecastPeriods: [],
      forecastComparisons: [],
      stressTestRuns: [],
      scenarioComparisons: [],
      coaMappings: [],
    };
  }
  const ph = placeholders(companyIds);

  const budgetVersions = db
    .prepare(
      `SELECT * FROM budget_versions WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY fiscal_year DESC, version_number DESC, created_at DESC`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const budgetLinesRaw = db
    .prepare(
      `SELECT bl.*, bv.budget_code, bv.budget_name, bv.status as version_status, bv.version_number,
              coa.code as coa_code, coa.name as coa_name
       FROM budget_lines bl
       JOIN budget_versions bv ON bv.id = bl.budget_version_id
       LEFT JOIN chart_of_accounts coa ON coa.id = bl.coa_id
       WHERE bl.tenant_id = ? AND bl.company_id IN (${ph})
       ORDER BY bl.period_code DESC, bl.category_name`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  let totalExpBudget = new Decimal(0);
  let totalExpActual = new Decimal(0);
  let totalRevBudget = new Decimal(0);
  let totalRevActual = new Decimal(0);
  const overspendingAlerts: Array<Record<string, unknown>> = [];

  const budgetLines: Array<Record<string, unknown>> = budgetLinesRaw.map((line) => {
    const budget = d(String(line.budget_decimal));
    const actual = d(String(line.actual_decimal));
    const variance = actual.minus(budget);
    const variancePct = safeDiv(variance, budget.abs())?.times(100).toFixed(2) ?? null;
    const utilizationPct = safeDiv(actual, budget)?.times(100).toFixed(2) ?? null;
    const isRev = String(line.account_nature) === 'REVENUE';
    if (isRev) {
      totalRevBudget = totalRevBudget.plus(budget);
      totalRevActual = totalRevActual.plus(actual);
    } else {
      totalExpBudget = totalExpBudget.plus(budget);
      totalExpActual = totalExpActual.plus(actual);
      const alertThresh = d(String(line.utilization_alert_pct ?? '90'));
      if (budget.greaterThan(0) && utilizationPct !== null && d(utilizationPct).greaterThanOrEqualTo(alertThresh)) {
        overspendingAlerts.push({
          budgetLineId: String(line.id),
          budgetVersionId: String(line.budget_version_id),
          budgetName: String(line.budget_name),
          categoryName: String(line.category_name),
          accountNature: String(line.account_nature),
          budgetDecimal: toMoneyString(budget),
          actualDecimal: toMoneyString(actual),
          utilizationPct,
          thresholdPct: alertThresh.toFixed(0),
          severity: d(utilizationPct).greaterThan(100) ? 'OVER_BUDGET' : 'NEAR_LIMIT',
        });
      }
    }
    const favorability = variance.isZero()
      ? 'ON_TARGET'
      : isRev
        ? variance.greaterThan(0)
          ? 'FAVORABLE'
          : 'UNFAVORABLE'
        : variance.isNegative()
          ? 'FAVORABLE'
          : 'UNFAVORABLE';
    return {
      ...line,
      variance_decimal: toMoneyString(variance),
      variance_pct: variancePct,
      utilization_pct: utilizationPct,
      favorability,
    };
  });

  const budgetAllocations = db
    .prepare(
      `SELECT ba.*, dpt.name as department_name, coa.code as coa_code, coa.name as coa_name
       FROM budget_allocations ba
       LEFT JOIN departments dpt ON dpt.id = ba.department_id
       LEFT JOIN chart_of_accounts coa ON coa.id = ba.coa_id
       WHERE ba.tenant_id = ? AND ba.company_id IN (${ph})
       ORDER BY ba.period_code DESC, ba.created_at DESC`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const budgetRevisions = db
    .prepare(
      `SELECT br.*, u.full_name as actor_name
       FROM budget_revision_histories br
       LEFT JOIN users u ON u.id = br.changed_by
       WHERE br.tenant_id = ? AND br.company_id IN (${ph})
       ORDER BY br.created_at DESC LIMIT 80`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const assumptions = db
    .prepare(`SELECT * FROM financial_assumptions WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY updated_at DESC`)
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const capexPlans = db
    .prepare(`SELECT * FROM capex_plans WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY investment_date ASC`)
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const opexPlans = db
    .prepare(`SELECT * FROM opex_plans WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY period_code DESC`)
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const revenuePlans = db
    .prepare(`SELECT * FROM revenue_plans WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY period_code DESC`)
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const forecastModels = db
    .prepare(`SELECT * FROM forecast_models WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY created_at DESC`)
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const forecastVersions = db
    .prepare(
      `SELECT fv.*, fm.model_name, fm.granularity, fm.cash_flow_method, fm.currency_code
       FROM forecast_versions fv
       JOIN forecast_models fm ON fm.id = fv.forecast_model_id
       WHERE fv.tenant_id = ? AND fv.company_id IN (${ph})
       ORDER BY fv.created_at DESC`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const forecastPeriods = db
    .prepare(
      `SELECT fp.*
       FROM forecast_periods fp
       JOIN forecast_versions fv ON fv.id = fp.forecast_version_id
       WHERE fv.tenant_id = ? AND fv.company_id IN (${ph})
       ORDER BY fp.forecast_version_id, fp.period_index ASC`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const forecastComparisons = db
    .prepare(
      `SELECT * FROM forecast_actual_comparisons WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY created_at DESC, period_label DESC`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const stressTestRuns = db
    .prepare(
      `SELECT * FROM stress_test_runs WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY tested_at DESC LIMIT 30`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const scenarioComparisons = db
    .prepare(
      `SELECT * FROM scenario_comparisons WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY created_at DESC LIMIT 20`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const coaMappings = db
    .prepare(
      `SELECT m.*, coa.code as account_code, coa.name as account_name, coa.account_type
       FROM coa_statement_mappings m
       JOIN chart_of_accounts coa ON coa.id = m.coa_id
       WHERE m.tenant_id = ? AND m.company_id IN (${ph})
       ORDER BY coa.code`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  return {
    budgetVersions,
    budgetLines,
    budgetAllocations,
    budgetRevisions,
    utilizationSummary: {
      totalExpenseBudget: toMoneyString(totalExpBudget),
      totalExpenseActual: toMoneyString(totalExpActual),
      expenseUtilizationPct: safeDiv(totalExpActual.times(100), totalExpBudget)?.toFixed(2) ?? null,
      totalRevenueBudget: toMoneyString(totalRevBudget),
      totalRevenueActual: toMoneyString(totalRevActual),
      revenueAchievementPct: safeDiv(totalRevActual.times(100), totalRevBudget)?.toFixed(2) ?? null,
      overspendingAlerts,
    },
    assumptions,
    capexPlans,
    opexPlans,
    revenuePlans,
    forecastModels,
    forecastVersions,
    forecastPeriods,
    forecastComparisons,
    stressTestRuns,
    scenarioComparisons,
    coaMappings,
  };
}

export function createBudgetVersion(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  budgetCode: string;
  budgetName: string;
  budgetType: string;
  budgetScope?: string;
  projectCode?: string;
  businessUnit?: string;
  overspendingAlertPct?: string;
  fiscalYear: string;
  periodCode: string;
  currencyCode: string;
  lines: Array<{
    costCenterCode?: string;
    coaId?: string | null;
    projectCode?: string;
    projectName?: string;
    businessUnit?: string;
    utilizationAlertPct?: string;
    categoryName: string;
    accountNature: 'REVENUE' | 'EXPENSE' | 'CAPEX' | 'CASH_FLOW';
    budgetDecimal: string;
    actualDecimal?: string;
    notes?: string;
  }>;
  actorId: string;
}) {
  const maxRow = params.db
    .prepare(`SELECT COALESCE(MAX(version_number), 0) as mv FROM budget_versions WHERE company_id = ? AND budget_code = ?`)
    .get(params.companyId, params.budgetCode) as { mv: number };
  const nextVer = (maxRow?.mv ?? 0) + 1;
  const totalBudget = params.lines.reduce((acc, l) => acc.plus(d(l.budgetDecimal)), new Decimal(0));
  const totalActual = params.lines.reduce((acc, l) => acc.plus(d(l.actualDecimal ?? '0')), new Decimal(0));
  const id = crypto.randomUUID();
  const scope = params.budgetScope ?? (['ANNUAL', 'QUARTERLY', 'MONTHLY', 'DEPARTMENT', 'COST_CENTER'].includes(params.budgetType) ? params.budgetType : 'COMPANY');

  params.db.exec('BEGIN IMMEDIATE');
  try {
    params.db
      .prepare(
        `INSERT INTO budget_versions (
           id, tenant_id, company_id, budget_code, budget_name, budget_type, budget_scope,
           project_code, business_unit, overspending_alert_pct, fiscal_year, period_code,
           version_number, currency_code, total_budget_decimal, total_actual_decimal, status, maker_id
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?)`
      )
      .run(
        id,
        params.tenantId,
        params.companyId,
        params.budgetCode.toUpperCase(),
        params.budgetName,
        params.budgetType,
        scope,
        params.projectCode ?? '',
        params.businessUnit ?? '',
        params.overspendingAlertPct ?? '100.00',
        params.fiscalYear,
        params.periodCode,
        nextVer,
        params.currencyCode,
        toMoneyString(totalBudget),
        toMoneyString(totalActual),
        params.actorId
      );

    for (const l of params.lines) {
      params.db
        .prepare(
          `INSERT INTO budget_lines (
             id, tenant_id, company_id, budget_version_id, cost_center_code, coa_id,
             project_code, project_name, business_unit, utilization_alert_pct,
             period_code, category_name, account_nature, currency_code, budget_decimal, actual_decimal, notes
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          crypto.randomUUID(),
          params.tenantId,
          params.companyId,
          id,
          l.costCenterCode ?? '',
          l.coaId ?? null,
          l.projectCode ?? params.projectCode ?? '',
          l.projectName ?? '',
          l.businessUnit ?? params.businessUnit ?? '',
          l.utilizationAlertPct ?? '90.00',
          params.periodCode,
          l.categoryName,
          l.accountNature,
          params.currencyCode,
          toMoneyString(l.budgetDecimal),
          toMoneyString(l.actualDecimal ?? '0'),
          l.notes ?? ''
        );
    }

    appendBudgetRevisionHistory({
      db: params.db,
      tenantId: params.tenantId,
      companyId: params.companyId,
      budgetVersionId: id,
      changeType: 'CREATE',
      reason: `Pembuatan versi anggaran v${nextVer} (${params.budgetName})`,
      after: { totalBudget: toMoneyString(totalBudget), lineCount: params.lines.length },
      changedBy: params.actorId,
    });

    params.db.exec('COMMIT');
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }

  return { id, versionNumber: nextVer };
}

export function updateBudgetDraftVersion(params: {
  db: DatabaseSync;
  budgetVersionId: string;
  budgetName: string;
  budgetScope?: string;
  projectCode?: string;
  businessUnit?: string;
  overspendingAlertPct?: string;
  reason: string;
  lines: Array<{
    costCenterCode?: string;
    coaId?: string | null;
    projectCode?: string;
    projectName?: string;
    businessUnit?: string;
    utilizationAlertPct?: string;
    categoryName: string;
    accountNature: 'REVENUE' | 'EXPENSE' | 'CAPEX' | 'CASH_FLOW';
    budgetDecimal: string;
    actualDecimal?: string;
    notes?: string;
  }>;
  actorId: string;
}) {
  const existing = params.db.prepare(`SELECT * FROM budget_versions WHERE id = ?`).get(params.budgetVersionId) as
    | Record<string, unknown>
    | undefined;
  if (!existing) throw new Error('Versi anggaran tidak ditemukan.');
  const status = String(existing.status);
  if (!['DRAFT', 'REJECTED'].includes(status)) {
    throw new Error(`Anggaran berstatus ${status} tidak dapat diedit langsung. Buat revisi via Copy terlebih dahulu.`);
  }

  const prevLines = params.db
    .prepare(`SELECT * FROM budget_lines WHERE budget_version_id = ?`)
    .all(params.budgetVersionId) as Array<Record<string, unknown>>;

  const totalBudget = params.lines.reduce((acc, l) => acc.plus(d(l.budgetDecimal)), new Decimal(0));
  const totalActual = params.lines.reduce((acc, l) => acc.plus(d(l.actualDecimal ?? '0')), new Decimal(0));

  params.db.exec('BEGIN IMMEDIATE');
  try {
    params.db
      .prepare(
        `UPDATE budget_versions
         SET budget_name = ?,
             budget_scope = COALESCE(?, budget_scope),
             project_code = COALESCE(?, project_code),
             business_unit = COALESCE(?, business_unit),
             overspending_alert_pct = COALESCE(?, overspending_alert_pct),
             total_budget_decimal = ?,
             total_actual_decimal = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        params.budgetName,
        params.budgetScope ?? null,
        params.projectCode ?? null,
        params.businessUnit ?? null,
        params.overspendingAlertPct ?? null,
        toMoneyString(totalBudget),
        toMoneyString(totalActual),
        params.budgetVersionId
      );

    params.db.prepare(`DELETE FROM budget_lines WHERE budget_version_id = ?`).run(params.budgetVersionId);

    for (const l of params.lines) {
      params.db
        .prepare(
          `INSERT INTO budget_lines (
             id, tenant_id, company_id, budget_version_id, cost_center_code, coa_id,
             project_code, project_name, business_unit, utilization_alert_pct,
             period_code, category_name, account_nature, currency_code, budget_decimal, actual_decimal, notes
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          crypto.randomUUID(),
          String(existing.tenant_id),
          String(existing.company_id),
          params.budgetVersionId,
          l.costCenterCode ?? '',
          l.coaId ?? null,
          l.projectCode ?? params.projectCode ?? String(existing.project_code ?? ''),
          l.projectName ?? '',
          l.businessUnit ?? params.businessUnit ?? String(existing.business_unit ?? ''),
          l.utilizationAlertPct ?? '90.00',
          String(existing.period_code),
          l.categoryName,
          l.accountNature,
          String(existing.currency_code),
          toMoneyString(l.budgetDecimal),
          toMoneyString(l.actualDecimal ?? '0'),
          l.notes ?? ''
        );
    }

    appendBudgetRevisionHistory({
      db: params.db,
      tenantId: String(existing.tenant_id),
      companyId: String(existing.company_id),
      budgetVersionId: params.budgetVersionId,
      changeType: 'EDIT_DRAFT',
      reason: params.reason || 'Pembaruan draft baris anggaran',
      before: { budgetName: existing.budget_name, totalBudget: existing.total_budget_decimal, lineCount: prevLines.length },
      after: { budgetName: params.budgetName, totalBudget: toMoneyString(totalBudget), lineCount: params.lines.length },
      changedBy: params.actorId,
    });

    params.db.exec('COMMIT');
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }

  return { id: params.budgetVersionId, totalBudget: toMoneyString(totalBudget), lineCount: params.lines.length };
}

export function createBudgetAllocation(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  budgetVersionId: string;
  budgetLineId?: string | null;
  periodCode: string;
  departmentId?: string | null;
  costCenterCode?: string;
  coaId?: string | null;
  projectCode?: string;
  allocationPct: string;
  allocatedDecimal: string;
  currencyCode: CurrencyCode;
  notes?: string;
  actorId: string;
}) {
  const id = crypto.randomUUID();
  params.db
    .prepare(
      `INSERT INTO budget_allocations (
         id, tenant_id, company_id, budget_version_id, budget_line_id, period_code,
         department_id, cost_center_code, coa_id, project_code, allocation_pct,
         allocated_decimal, actual_decimal, currency_code, notes
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '0.00', ?, ?)`
    )
    .run(
      id,
      params.tenantId,
      params.companyId,
      params.budgetVersionId,
      params.budgetLineId ?? null,
      params.periodCode,
      params.departmentId ?? null,
      params.costCenterCode ?? '',
      params.coaId ?? null,
      params.projectCode ?? '',
      params.allocationPct,
      toMoneyString(params.allocatedDecimal),
      params.currencyCode,
      params.notes ?? ''
    );

  appendBudgetRevisionHistory({
    db: params.db,
    tenantId: params.tenantId,
    companyId: params.companyId,
    budgetVersionId: params.budgetVersionId,
    changeType: 'REVISE_LINE',
    reason: `Alokasi anggaran periode ${params.periodCode} (${params.allocationPct}%)`,
    after: { allocationId: id, allocatedDecimal: toMoneyString(params.allocatedDecimal) },
    changedBy: params.actorId,
  });

  return { id };
}

export function syncBudgetActualsFromTransactions(params: {
  db: DatabaseSync;
  budgetVersionId: string;
  actorId: string;
}) {
  const bv = params.db.prepare(`SELECT * FROM budget_versions WHERE id = ?`).get(params.budgetVersionId) as
    | Record<string, unknown>
    | undefined;
  if (!bv) throw new Error('Versi anggaran tidak ditemukan.');

  const tenantId = String(bv.tenant_id);
  const companyId = String(bv.company_id);
  const periodCode = String(bv.period_code);
  const periodPrefix = periodCode.length >= 7 ? periodCode.slice(0, 7) : periodCode.slice(0, 4);

  const lines = params.db
    .prepare(`SELECT * FROM budget_lines WHERE budget_version_id = ?`)
    .all(params.budgetVersionId) as Array<Record<string, unknown>>;

  const txs = params.db
    .prepare(
      `SELECT id, coa_id, direction, category, direct_line_type, amount_decimal, base_currency_amount_decimal, currency_code, description, transaction_date
       FROM cash_transactions
       WHERE tenant_id = ? AND company_id = ? AND status = 'APPROVED' AND is_internal_transfer = 0
         AND substr(transaction_date, 1, ?) = ?`
    )
    .all(tenantId, companyId, periodPrefix.length, periodPrefix) as Array<Record<string, unknown>>;

  let totalActual = new Decimal(0);
  const updatedLines: Array<{ id: string; categoryName: string; previousActual: string; newActual: string }> = [];

  params.db.exec('BEGIN IMMEDIATE');
  try {
    for (const line of lines) {
      const lineNature = String(line.account_nature);
      const lineCatLower = String(line.category_name).toLowerCase();
      const lineCoaId = line.coa_id ? String(line.coa_id) : null;

      let matchedSum = new Decimal(0);
      for (const tx of txs) {
        const txDir = String(tx.direction);
        const txCat = String(tx.category);
        const txLineType = String(tx.direct_line_type).toLowerCase();
        const txDesc = String(tx.description).toLowerCase();
        const txCoaId = tx.coa_id ? String(tx.coa_id) : null;

        let isMatch = false;
        if (lineCoaId && txCoaId) {
          isMatch = lineCoaId === txCoaId;
        } else if (lineNature === 'REVENUE') {
          isMatch =
            txDir === 'INFLOW' &&
            txCat === 'OPERATING' &&
            (lineCatLower.includes('pendapatan') ||
              lineCatLower.includes('revenue') ||
              lineCatLower.includes('penjualan') ||
              txDesc.includes(lineCatLower) ||
              txLineType.includes('customer'));
        } else if (lineNature === 'CAPEX') {
          isMatch = txDir === 'OUTFLOW' && (txCat === 'INVESTING' || txLineType.includes('capex') || lineCatLower.includes('capex'));
        } else if (lineNature === 'CASH_FLOW') {
          isMatch =
            (lineCatLower.includes('inflow') && txDir === 'INFLOW') ||
            (lineCatLower.includes('outflow') && txDir === 'OUTFLOW');
        } else {
          // EXPENSE
          if (txDir === 'OUTFLOW' && txCat === 'OPERATING') {
            if (lineCatLower.includes('gaji') || lineCatLower.includes('payroll')) {
              isMatch = txLineType.includes('employee') || txDesc.includes('gaji') || txDesc.includes('payroll');
            } else if (lineCatLower.includes('bahan') || lineCatLower.includes('cogs') || lineCatLower.includes('supplier')) {
              isMatch = txLineType.includes('supplier') || txDesc.includes('bahan') || txDesc.includes('cogs');
            } else if (lineCatLower.includes('pajak') || lineCatLower.includes('tax')) {
              isMatch = txLineType.includes('tax') || txDesc.includes('pajak');
            } else {
              isMatch = txLineType.includes('operating') || txDesc.includes(lineCatLower) || lineCatLower.includes('opex');
            }
          }
        }

        if (isMatch) {
          const amt = d(String(tx.base_currency_amount_decimal || tx.amount_decimal));
          matchedSum = matchedSum.plus(amt);
        }
      }

      const finalActual = matchedSum.greaterThan(0) ? matchedSum : d(String(line.actual_decimal));
      totalActual = totalActual.plus(finalActual);
      params.db
        .prepare(`UPDATE budget_lines SET actual_decimal = ? WHERE id = ?`)
        .run(toMoneyString(finalActual), String(line.id));

      updatedLines.push({
        id: String(line.id),
        categoryName: String(line.category_name),
        previousActual: String(line.actual_decimal),
        newActual: toMoneyString(finalActual),
      });
    }

    params.db
      .prepare(
        `UPDATE budget_versions SET total_actual_decimal = ?, last_actual_sync_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`
      )
      .run(toMoneyString(totalActual), params.budgetVersionId);

    appendBudgetRevisionHistory({
      db: params.db,
      tenantId,
      companyId,
      budgetVersionId: params.budgetVersionId,
      changeType: 'SYNC_ACTUALS',
      reason: `Sinkronisasi realisasi dari ${txs.length} transaksi kas APPROVED periode ${periodPrefix}`,
      before: { totalActual: String(bv.total_actual_decimal) },
      after: { totalActual: toMoneyString(totalActual), matchedTransactions: txs.length },
      changedBy: params.actorId,
    });

    params.db.exec('COMMIT');
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }

  return {
    budgetVersionId: params.budgetVersionId,
    periodPrefix,
    transactionsEvaluated: txs.length,
    totalActual: toMoneyString(totalActual),
    updatedLines,
  };
}

export function transitionBudgetVersion(params: {
  db: DatabaseSync;
  budgetVersionId: string;
  action: 'SUBMIT' | 'REVIEW' | 'APPROVE' | 'REJECT' | 'PUBLISH' | 'LOCK' | 'REOPEN' | 'COPY';
  actorId: string;
}) {
  const existing = params.db.prepare(`SELECT * FROM budget_versions WHERE id = ?`).get(params.budgetVersionId) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    throw new Error('Versi anggaran tidak ditemukan.');
  }

  const curStatus = String(existing.status);
  if (params.action === 'COPY') {
    const lines = params.db
      .prepare(`SELECT * FROM budget_lines WHERE budget_version_id = ?`)
      .all(params.budgetVersionId) as Array<Record<string, unknown>>;
    const copied = createBudgetVersion({
      db: params.db,
      tenantId: String(existing.tenant_id),
      companyId: String(existing.company_id),
      budgetCode: String(existing.budget_code),
      budgetName: `${String(existing.budget_name)} (Revisi)`,
      budgetType: String(existing.budget_type),
      budgetScope: String(existing.budget_scope ?? 'COMPANY'),
      projectCode: String(existing.project_code ?? ''),
      businessUnit: String(existing.business_unit ?? ''),
      fiscalYear: String(existing.fiscal_year),
      periodCode: String(existing.period_code),
      currencyCode: String(existing.currency_code),
      lines: lines.map((l) => ({
        costCenterCode: String(l.cost_center_code),
        coaId: l.coa_id ? String(l.coa_id) : null,
        projectCode: String(l.project_code ?? ''),
        projectName: String(l.project_name ?? ''),
        businessUnit: String(l.business_unit ?? ''),
        utilizationAlertPct: String(l.utilization_alert_pct ?? '90.00'),
        categoryName: String(l.category_name),
        accountNature: String(l.account_nature) as 'REVENUE' | 'EXPENSE' | 'CAPEX' | 'CASH_FLOW',
        budgetDecimal: String(l.budget_decimal),
        actualDecimal: String(l.actual_decimal),
        notes: String(l.notes),
      })),
      actorId: params.actorId,
    });
    appendBudgetRevisionHistory({
      db: params.db,
      tenantId: String(existing.tenant_id),
      companyId: String(existing.company_id),
      budgetVersionId: params.budgetVersionId,
      changeType: 'DUPLICATE',
      reason: `Duplikasi versi menjadi v${copied.versionNumber}`,
      after: copied,
      changedBy: params.actorId,
    });
    return copied;
  }

  if (curStatus === 'LOCKED' && params.action !== 'REOPEN') {
    throw new Error('Versi anggaran sudah LOCKED dan tidak dapat dimodifikasi langsung. Gunakan Copy atau Reopen oleh otoritas berwenang.');
  }

  const nextStatusMap: Record<string, string> = {
    SUBMIT: 'SUBMITTED',
    REVIEW: 'IN_REVIEW',
    APPROVE: 'APPROVED',
    REJECT: 'REJECTED',
    PUBLISH: 'PUBLISHED',
    LOCK: 'LOCKED',
    REOPEN: 'DRAFT',
  };
  const nextStatus = nextStatusMap[params.action];

  params.db
    .prepare(
      `UPDATE budget_versions SET
         status = ?,
         approver_id = CASE WHEN ? IN ('APPROVED','PUBLISHED') THEN ? ELSE approver_id END,
         published_at = CASE WHEN ? = 'PUBLISHED' THEN COALESCE(published_at, datetime('now')) ELSE published_at END,
         locked_at = CASE WHEN ? = 'LOCKED' THEN datetime('now') WHEN ? = 'DRAFT' THEN NULL ELSE locked_at END,
         updated_at = datetime('now')
       WHERE id = ?`
    )
    .run(nextStatus, nextStatus, params.actorId, nextStatus, nextStatus, nextStatus, params.budgetVersionId);

  const revAction =
    params.action === 'REVIEW' ? 'REVISE_LINE' : params.action;
  appendBudgetRevisionHistory({
    db: params.db,
    tenantId: String(existing.tenant_id),
    companyId: String(existing.company_id),
    budgetVersionId: params.budgetVersionId,
    changeType: revAction as 'SUBMIT' | 'APPROVE' | 'REJECT' | 'PUBLISH' | 'LOCK' | 'REOPEN' | 'REVISE_LINE',
    reason: `Transisi lifecycle: ${curStatus} -> ${nextStatus}`,
    before: { status: curStatus },
    after: { status: nextStatus },
    changedBy: params.actorId,
  });

  return { id: params.budgetVersionId, previousStatus: curStatus, status: nextStatus };
}

export function createCapexPlan(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  budgetVersionId?: string | null;
  projectName: string;
  assetCategory: string;
  currencyCode: CurrencyCode;
  plannedAmountDecimal: string;
  investmentDate: string;
  paymentSchedule?: string;
  usefulLifeYears?: number;
  approvalStatus?: 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED';
}) {
  const id = crypto.randomUUID();
  params.db
    .prepare(
      `INSERT INTO capex_plans (id, tenant_id, company_id, budget_version_id, project_name, asset_category, currency_code, planned_amount_decimal, investment_date, payment_schedule, useful_life_years, approval_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      params.tenantId,
      params.companyId,
      params.budgetVersionId ?? null,
      params.projectName,
      params.assetCategory,
      params.currencyCode,
      toMoneyString(params.plannedAmountDecimal),
      params.investmentDate,
      params.paymentSchedule ?? 'MILESTONE',
      params.usefulLifeYears ?? 5,
      params.approvalStatus ?? 'SUBMITTED'
    );
  return { id };
}

export function createOpexPlan(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  budgetVersionId?: string | null;
  costCenterCode?: string;
  expenseCategory: string;
  periodCode: string;
  currencyCode: CurrencyCode;
  plannedAmountDecimal: string;
  driverNotes?: string;
}) {
  const id = crypto.randomUUID();
  params.db
    .prepare(
      `INSERT INTO opex_plans (id, tenant_id, company_id, budget_version_id, cost_center_code, expense_category, period_code, currency_code, planned_amount_decimal, driver_notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      params.tenantId,
      params.companyId,
      params.budgetVersionId ?? null,
      params.costCenterCode ?? '',
      params.expenseCategory,
      params.periodCode,
      params.currencyCode,
      toMoneyString(params.plannedAmountDecimal),
      params.driverNotes ?? ''
    );
  return { id };
}

export function createRevenuePlan(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  budgetVersionId?: string | null;
  streamName: string;
  periodCode: string;
  currencyCode: CurrencyCode;
  volumeDecimal: string;
  unitPriceDecimal: string;
  plannedRevenueDecimal?: string;
  seasonalityFactor?: string;
}) {
  const computedRev =
    params.plannedRevenueDecimal && d(params.plannedRevenueDecimal).greaterThan(0)
      ? d(params.plannedRevenueDecimal)
      : d(params.volumeDecimal).times(d(params.unitPriceDecimal)).times(d(params.seasonalityFactor ?? '1.00'));
  const id = crypto.randomUUID();
  params.db
    .prepare(
      `INSERT INTO revenue_plans (id, tenant_id, company_id, budget_version_id, stream_name, period_code, currency_code, volume_decimal, unit_price_decimal, planned_revenue_decimal, seasonality_factor)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      params.tenantId,
      params.companyId,
      params.budgetVersionId ?? null,
      params.streamName,
      params.periodCode,
      params.currencyCode,
      params.volumeDecimal,
      toMoneyString(params.unitPriceDecimal),
      toMoneyString(computedRev),
      params.seasonalityFactor ?? '1.00'
    );
  return { id, plannedRevenueDecimal: toMoneyString(computedRev) };
}

function maxHorizonForGranularity(granularity: string): number {
  switch (granularity) {
    case 'DAILY':
      return 90;
    case 'WEEKLY':
      return 52;
    case 'THIRTEEN_WEEK':
      return 26;
    case 'MONTHLY':
      return 36;
    case 'QUARTERLY':
      return 16;
    default:
      return 10;
  }
}

export function generateAndSaveHybridForecast(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  modelName: string;
  granularity: 'DAILY' | 'WEEKLY' | 'THIRTEEN_WEEK' | 'MONTHLY' | 'QUARTERLY' | 'ANNUAL';
  cashFlowMethod: 'DIRECT' | 'INDIRECT' | 'HYBRID';
  forecastMethod?: ForecastMethodCode;
  forecastCategory?: ForecastCategoryCode;
  currencyCode: string;
  startDate: string;
  horizonCount: number;
  beginningCashDecimal?: string;
  scenarioType?: ScenarioForecastType;
  ownerName?: string;
  notes?: string;
  inflowFactorOverride?: string;
  outflowFactorOverride?: string;
  actorId: string;
}) {
  const forecastMethod: ForecastMethodCode = params.forecastMethod ?? 'DRIVER_BASED';
  const forecastCategory: ForecastCategoryCode =
    params.forecastCategory ??
    (params.cashFlowMethod === 'DIRECT'
      ? 'DIRECT_CASH_FLOW'
      : params.cashFlowMethod === 'INDIRECT'
        ? 'INDIRECT_CASH_FLOW'
        : 'HYBRID_CASH_FLOW');

  const bankAgg = params.db
    .prepare(
      `SELECT COALESCE(SUM(CAST(balance_decimal AS REAL) - CAST(restricted_decimal AS REAL) - CAST(blocked_decimal AS REAL)), 0) as avail,
              COALESCE(SUM(CAST(minimum_operating_decimal AS REAL)), 0) as min_buf
       FROM bank_accounts WHERE tenant_id = ? AND company_id = ? AND status = 'ACTIVE'`
    )
    .get(params.tenantId, params.companyId) as { avail: number; min_buf: number };

  // Historical Actual Cutoff Guard: exclude cash_transactions <= startDate from forward cash projection buckets
  const histStats = params.db
    .prepare(
      `SELECT COUNT(*) as cnt,
              COALESCE(AVG(CASE WHEN direction = 'INFLOW' THEN CAST(amount_decimal AS REAL) END), 0) as avg_in,
              COALESCE(AVG(CASE WHEN direction = 'OUTFLOW' THEN CAST(amount_decimal AS REAL) END), 0) as avg_out
       FROM cash_transactions
       WHERE tenant_id = ? AND company_id = ? AND status = 'APPROVED' AND is_internal_transfer = 0 AND transaction_date <= ?`
    )
    .get(params.tenantId, params.companyId, params.startDate.slice(0, 10)) as {
    cnt: number;
    avg_in: number;
    avg_out: number;
  };

  const arOpen = params.db
    .prepare(
      `SELECT due_date, outstanding_decimal, collection_probability
       FROM customer_invoices WHERE tenant_id = ? AND company_id = ? AND CAST(outstanding_decimal AS REAL) > 0 AND status NOT IN ('PAID','CANCELLED')`
    )
    .all(params.tenantId, params.companyId) as Array<Record<string, unknown>>;

  const apOpen = params.db
    .prepare(
      `SELECT due_date, outstanding_decimal
       FROM vendor_invoices WHERE tenant_id = ? AND company_id = ? AND CAST(outstanding_decimal AS REAL) > 0 AND payment_status <> 'PAID'`
    )
    .all(params.tenantId, params.companyId) as Array<Record<string, unknown>>;

  const loanInsts = params.db
    .prepare(
      `SELECT due_date, total_installment_decimal
       FROM loan_schedules WHERE tenant_id = ? AND company_id = ? AND status IN ('SCHEDULED','PARTIAL')`
    )
    .all(params.tenantId, params.companyId) as Array<Record<string, unknown>>;

  const deposits = params.db
    .prepare(
      `SELECT maturity_date, principal_decimal, projected_net_interest_decimal
       FROM deposits WHERE tenant_id = ? AND company_id = ? AND status = 'ACTIVE'`
    )
    .all(params.tenantId, params.companyId) as Array<Record<string, unknown>>;

  const capex = params.db
    .prepare(
      `SELECT investment_date, planned_amount_decimal
       FROM capex_plans WHERE tenant_id = ? AND company_id = ? AND approval_status IN ('APPROVED','SUBMITTED')`
    )
    .all(params.tenantId, params.companyId) as Array<Record<string, unknown>>;

  const revPlans = params.db
    .prepare(`SELECT period_code, planned_revenue_decimal FROM revenue_plans WHERE tenant_id = ? AND company_id = ?`)
    .all(params.tenantId, params.companyId) as Array<Record<string, unknown>>;

  const recurringRules = params.db
    .prepare(`SELECT * FROM recurring_cash_events WHERE tenant_id = ? AND company_id = ? AND status = 'ACTIVE'`)
    .all(params.tenantId, params.companyId) as Array<Record<string, unknown>>;

  const stmtInput = params.db
    .prepare(`SELECT * FROM financial_statement_inputs WHERE tenant_id = ? AND company_id = ? ORDER BY period_code DESC LIMIT 1`)
    .get(params.tenantId, params.companyId) as Record<string, unknown> | undefined;

  const daysPerStep =
    params.granularity === 'DAILY'
      ? 1
      : params.granularity === 'WEEKLY' || params.granularity === 'THIRTEEN_WEEK'
        ? 7
        : params.granularity === 'QUARTERLY'
          ? 90
          : params.granularity === 'ANNUAL'
            ? 365
            : 30;
  const maxAllowed = maxHorizonForGranularity(params.granularity);
  const count = Math.min(maxAllowed, Math.max(1, params.horizonCount));

  let committedTierSum = new Decimal(0);
  let expectedTierSum = new Decimal(0);
  let estimatedTierSum = new Decimal(0);
  let manualTierSum = new Decimal(0);

  const rawBuckets: ThirteenWeekBucketInput[] = [];
  for (let i = 0; i < count; i += 1) {
    const sDt = new Date(`${params.startDate.slice(0, 10)}T00:00:00Z`);
    sDt.setUTCDate(sDt.getUTCDate() + i * daysPerStep);
    const eDt = new Date(sDt);
    eDt.setUTCDate(eDt.getUTCDate() + daysPerStep - 1);
    const sIso = sDt.toISOString().slice(0, 10);
    const eIso = eDt.toISOString().slice(0, 10);
    const bucketPeriod = sIso.slice(0, 7);

    const arSum = arOpen
      .filter((r) => String(r.due_date) >= sIso && String(r.due_date) <= eIso)
      .reduce((acc, r) => acc.plus(d(String(r.outstanding_decimal)).times(d(String(r.collection_probability ?? '0.9')))), new Decimal(0));

    const apSum = apOpen
      .filter((r) => String(r.due_date) >= sIso && String(r.due_date) <= eIso)
      .reduce((acc, r) => acc.plus(d(String(r.outstanding_decimal))), new Decimal(0));

    const debtSum = loanInsts
      .filter((r) => String(r.due_date) >= sIso && String(r.due_date) <= eIso)
      .reduce((acc, r) => acc.plus(d(String(r.total_installment_decimal))), new Decimal(0));

    const depSum = deposits
      .filter((r) => String(r.maturity_date) >= sIso && String(r.maturity_date) <= eIso)
      .reduce((acc, r) => acc.plus(d(String(r.principal_decimal)).plus(d(String(r.projected_net_interest_decimal)))), new Decimal(0));

    const capexSum = capex
      .filter((r) => String(r.investment_date) >= sIso && String(r.investment_date) <= eIso)
      .reduce((acc, r) => acc.plus(d(String(r.planned_amount_decimal))), new Decimal(0));

    // Double-counting prevention: only include planned revenue in excess of open AR already scheduled in the same period
    const plannedRevMonth = revPlans
      .filter((rp) => String(rp.period_code).slice(0, 7) === bucketPeriod)
      .reduce((acc, rp) => acc.plus(d(String(rp.planned_revenue_decimal))), new Decimal(0));
    const proratedRev = plannedRevMonth.times(daysPerStep).dividedBy(30);
    const incrementalPlanRev = Decimal.max(0, proratedRev.minus(arSum));

    let recurringIn = new Decimal(0);
    let recurringOut = new Decimal(0);
    for (const rr of recurringRules) {
      const nextDate = String(rr.next_run_date);
      if (nextDate >= sIso && nextDate <= eIso) {
        const rAmt = d(String(rr.amount_decimal));
        if (String(rr.direction) === 'INFLOW') recurringIn = recurringIn.plus(rAmt);
        else recurringOut = recurringOut.plus(rAmt);
      }
    }

    // Method modifier for HISTORICAL_TREND / MOVING_AVERAGE / SEASONAL_PATTERN / GROWTH_RATE
    let trendIn = new Decimal(0);
    let trendOut = new Decimal(0);
    if (forecastMethod === 'HISTORICAL_TREND' || forecastMethod === 'MOVING_AVERAGE') {
      trendIn = d(histStats.avg_in || 0).times(daysPerStep).dividedBy(30);
      trendOut = d(histStats.avg_out || 0).times(daysPerStep).dividedBy(30);
    } else if (forecastMethod === 'SEASONAL_PATTERN') {
      const seasonalMult = (i % 4 === 3) ? '1.12' : '0.96';
      trendIn = incrementalPlanRev.times(seasonalMult);
    } else {
      trendIn = incrementalPlanRev;
    }

    const monthlyOpexEst = stmtInput ? d(String(stmtInput.opex)).times(daysPerStep).dividedBy(30) : new Decimal(0);

    // Track confidence tiers
    committedTierSum = committedTierSum.plus(apSum).plus(debtSum).plus(capexSum).plus(depSum);
    expectedTierSum = expectedTierSum.plus(arSum).plus(recurringIn).plus(recurringOut);
    estimatedTierSum = estimatedTierSum.plus(monthlyOpexEst).plus(trendOut);
    manualTierSum = manualTierSum.plus(trendIn);

    rawBuckets.push({
      weekIndex: i + 1,
      label:
        params.granularity === 'MONTHLY'
          ? `M${i + 1}`
          : params.granularity === 'DAILY'
            ? `D${i + 1}`
            : params.granularity === 'QUARTERLY'
              ? `Q${i + 1}`
              : params.granularity === 'ANNUAL'
                ? `Y${i + 1}`
                : `W${i + 1}`,
      startDate: sIso,
      endDate: eIso,
      arCollections: toMoneyString(arSum),
      otherOperatingInflows: toMoneyString(recurringIn.plus(trendIn)),
      apPayments: toMoneyString(apSum),
      payrollAndTax: toMoneyString(monthlyOpexEst.times('0.65').plus(recurringOut)),
      otherOpex: toMoneyString(monthlyOpexEst.times('0.35').plus(trendOut)),
      capexOutflow: toMoneyString(capexSum),
      depositMaturityInflow: toMoneyString(depSum),
      debtDrawdownInflow: '0.00',
      debtServiceOutflow: toMoneyString(debtSum),
    });
  }

  const scenType: ScenarioForecastType = params.scenarioType ?? 'BASE';
  const buckets = applyScenarioAdjustmentToBuckets(
    rawBuckets,
    scenType,
    params.inflowFactorOverride,
    params.outflowFactorOverride
  );

  const forecast = buildThirteenWeekForecast({
    beginningCash: params.beginningCashDecimal ?? toMoneyString(bankAgg.avail ?? 0),
    minimumOperatingCash: toMoneyString(bankAgg.min_buf ?? 0),
    buckets,
    indirectBaseline: stmtInput
      ? {
          netIncome: String(stmtInput.net_income),
          nonCashExpenses: String(stmtInput.non_cash_expenses),
          nonCashGains: String(stmtInput.non_cash_gains),
          changeInOperatingWorkingCapital: String(stmtInput.change_in_operating_working_capital),
        }
      : null,
  });

  const totalTierBase = committedTierSum.plus(expectedTierSum).plus(estimatedTierSum).plus(manualTierSum);
  const pct = (part: Decimal) => safeDiv(part.times(100), totalTierBase)?.toFixed(1) ?? '0.0';

  const confidenceBreakdown = {
    tiers: [
      { label: 'ACTUAL', note: 'Saldo kas pembuka & historis terverifikasi <= startDate', amountDecimal: forecast.beginningCash },
      { label: 'COMMITTED', note: 'AP, Jadwal Pinjaman, Deposito & CAPEX Disetujui', amountDecimal: toMoneyString(committedTierSum), sharePct: pct(committedTierSum) },
      { label: 'EXPECTED', note: 'Piutang Usaha (AR) & Jadwal Berulang Aktif', amountDecimal: toMoneyString(expectedTierSum), sharePct: pct(expectedTierSum) },
      { label: 'ESTIMATED', note: 'Ekstrapolasi OPEX & Tren Historis', amountDecimal: toMoneyString(estimatedTierSum), sharePct: pct(estimatedTierSum) },
      { label: 'MANUAL_ASSUMPTION', note: 'Rencana Pendapatan & Penyesuaian Skenario', amountDecimal: toMoneyString(manualTierSum), sharePct: pct(manualTierSum) },
    ],
  };

  const dataLineage = {
    forecastMethod,
    forecastCategory,
    cutoffDate: params.startDate.slice(0, 10),
    historicalTransactionsExcludedFromForward: histStats.cnt,
    doubleCountingGuard: 'Transaksi historis <= startDate hanya dipakai untuk kalibrasi/baseline dan dikeluarkan dari bucket proyeksi; Revenue Plan dipotong AR open agar tidak dihitung ganda.',
    sources: {
      bankAccountsAvailableCash: toMoneyString(bankAgg.avail ?? 0),
      openArInvoiceCount: arOpen.length,
      openApInvoiceCount: apOpen.length,
      scheduledLoanCount: loanInsts.length,
      activeDepositCount: deposits.length,
      approvedCapexCount: capex.length,
      revenuePlanCount: revPlans.length,
      recurringRuleCount: recurringRules.length,
    },
  };

  const modelId = crypto.randomUUID();
  const versionId = crypto.randomUUID();

  params.db.exec('BEGIN IMMEDIATE');
  try {
    params.db
      .prepare(
        `INSERT INTO forecast_models (id, tenant_id, company_id, model_name, granularity, cash_flow_method, currency_code, status, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`
      )
      .run(modelId, params.tenantId, params.companyId, params.modelName, params.granularity, params.cashFlowMethod, params.currencyCode, params.actorId);

    params.db
      .prepare(
        `INSERT INTO forecast_versions (
           id, tenant_id, company_id, forecast_model_id, version_number, version_label,
           start_date, horizon_count, reconciliation_status, beginning_cash_decimal, ending_cash_decimal,
           direct_ocf_total, indirect_ocf_total, variance_decimal, scenario_type,
           forecast_method, forecast_category, data_lineage_json, confidence_breakdown_json,
           owner_name, notes, approval_status, created_by
         ) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?)`
      )
      .run(
        versionId,
        params.tenantId,
        params.companyId,
        modelId,
        `${params.modelName} (${scenType}) v1`,
        params.startDate,
        count,
        forecast.reconciliationStatus,
        forecast.beginningCash,
        forecast.endingCash,
        forecast.directOcfTotal,
        forecast.indirectOcfTotal,
        forecast.varianceDecimal,
        scenType,
        forecastMethod,
        forecastCategory,
        JSON.stringify(dataLineage),
        JSON.stringify(confidenceBreakdown),
        params.ownerName ?? 'Treasury Team',
        params.notes ?? '',
        params.actorId
      );

    for (const p of forecast.periods) {
      const fpId = crypto.randomUUID();
      params.db
        .prepare(
          `INSERT INTO forecast_periods (id, forecast_version_id, period_index, period_label, start_date, end_date, beginning_cash_decimal, ending_cash_decimal)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(fpId, versionId, p.weekIndex, p.label, p.startDate, p.endDate, p.beginningCash, p.endingCash);

      params.db
        .prepare(
          `INSERT INTO forecast_lines (id, forecast_version_id, forecast_period_id, line_method, section, line_code, line_label, direction, amount_decimal, source_reference)
           VALUES (?, ?, ?, 'DIRECT', 'OPERATING', 'OP_INFLOW', 'AR Collections & Operating Inflow', 'INFLOW', ?, 'AR Ledger, Revenue Plan & Recurring (Dedup)')`
        )
        .run(crypto.randomUUID(), versionId, fpId, p.operatingInflows);

      params.db
        .prepare(
          `INSERT INTO forecast_lines (id, forecast_version_id, forecast_period_id, line_method, section, line_code, line_label, direction, amount_decimal, source_reference)
           VALUES (?, ?, ?, 'DIRECT', 'OPERATING', 'OP_OUTFLOW', 'AP, Payroll & OPEX Outflow', 'OUTFLOW', ?, 'AP, OPEX & Recurring')`
        )
        .run(crypto.randomUUID(), versionId, fpId, p.operatingOutflows);

      if (!d(p.investingCashFlow).isZero()) {
        params.db
          .prepare(
            `INSERT INTO forecast_lines (id, forecast_version_id, forecast_period_id, line_method, section, line_code, line_label, direction, amount_decimal, source_reference)
             VALUES (?, ?, ?, 'DIRECT', 'INVESTING', 'INV_NET', 'CAPEX & Deposit Maturity Net', ?, ?, 'CAPEX & Deposits')`
          )
          .run(
            crypto.randomUUID(),
            versionId,
            fpId,
            d(p.investingCashFlow).isNegative() ? 'OUTFLOW' : 'INFLOW',
            toMoneyString(d(p.investingCashFlow).abs())
          );
      }

      if (!d(p.financingCashFlow).isZero()) {
        params.db
          .prepare(
            `INSERT INTO forecast_lines (id, forecast_version_id, forecast_period_id, line_method, section, line_code, line_label, direction, amount_decimal, source_reference)
             VALUES (?, ?, ?, 'DIRECT', 'FINANCING', 'FIN_NET', 'Debt Drawdown & Repayment Net', ?, ?, 'Loan Schedules')`
          )
          .run(
            crypto.randomUUID(),
            versionId,
            fpId,
            d(p.financingCashFlow).isNegative() ? 'OUTFLOW' : 'INFLOW',
            toMoneyString(d(p.financingCashFlow).abs())
          );
      }
    }

    params.db.exec('COMMIT');
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }

  return { modelId, versionId, forecastMethod, forecastCategory, dataLineage, confidenceBreakdown, forecast };
}

export function transitionForecastVersion(params: {
  db: DatabaseSync;
  forecastVersionId: string;
  action: 'APPROVE' | 'PUBLISH' | 'LOCK' | 'UNLOCK';
  actorId: string;
}) {
  const existing = params.db.prepare(`SELECT * FROM forecast_versions WHERE id = ?`).get(params.forecastVersionId) as
    | Record<string, unknown>
    | undefined;
  if (!existing) throw new Error('Versi proyeksi kas tidak ditemukan.');

  if (Number(existing.is_locked) === 1 && params.action !== 'UNLOCK') {
    throw new Error('Snapshot proyeksi sudah LOCKED dan tidak dapat dimodifikasi.');
  }

  const nextApproval =
    params.action === 'APPROVE'
      ? 'APPROVED'
      : params.action === 'PUBLISH' || params.action === 'LOCK'
        ? 'PUBLISHED'
        : String(existing.approval_status);
  const nextLock = params.action === 'LOCK' ? 1 : params.action === 'UNLOCK' ? 0 : Number(existing.is_locked);

  params.db
    .prepare(
      `UPDATE forecast_versions
       SET approval_status = ?, is_locked = ?, approved_by = CASE WHEN ? IN ('APPROVED','PUBLISHED') THEN ? ELSE approved_by END
       WHERE id = ?`
    )
    .run(nextApproval, nextLock, nextApproval, params.actorId, params.forecastVersionId);

  return { id: params.forecastVersionId, approvalStatus: nextApproval, isLocked: nextLock === 1 };
}

export function computeAndSaveForecastActualComparison(params: {
  db: DatabaseSync;
  forecastVersionId: string;
}) {
  const version = params.db.prepare(`SELECT * FROM forecast_versions WHERE id = ?`).get(params.forecastVersionId) as
    | Record<string, unknown>
    | undefined;
  if (!version) throw new Error('Versi proyeksi tidak ditemukan.');

  const periods = params.db
    .prepare(`SELECT * FROM forecast_periods WHERE forecast_version_id = ? ORDER BY period_index ASC`)
    .all(params.forecastVersionId) as Array<Record<string, unknown>>;

  const periodInputs = periods.map((p) => {
    const fNet = d(String(p.ending_cash_decimal)).minus(d(String(p.beginning_cash_decimal)));
    const actualRow = params.db
      .prepare(
        `SELECT COUNT(*) as cnt,
                COALESCE(SUM(CASE WHEN direction = 'INFLOW' THEN CAST(amount_decimal AS REAL) ELSE -CAST(amount_decimal AS REAL) END), 0) as net_actual
         FROM cash_transactions
         WHERE tenant_id = ? AND company_id = ? AND status = 'APPROVED' AND is_internal_transfer = 0
           AND transaction_date >= ? AND transaction_date <= ?`
      )
      .get(
        String(version.tenant_id),
        String(version.company_id),
        String(p.start_date),
        String(p.end_date)
      ) as { cnt: number; net_actual: number };

    return {
      periodLabel: `${String(p.period_label)} (${String(p.start_date)}..${String(p.end_date)})`,
      forecastNetCashFlow: toMoneyString(fNet),
      actualNetCashFlow: toMoneyString(actualRow?.net_actual ?? 0),
      sourceCount: Number(actualRow?.cnt ?? 0),
    };
  });

  const metrics = calculateForecastAccuracyMetrics(
    periodInputs.map((x) => ({
      periodLabel: x.periodLabel,
      forecastNetCashFlow: x.forecastNetCashFlow,
      actualNetCashFlow: x.actualNetCashFlow,
    }))
  );

  params.db.exec('BEGIN IMMEDIATE');
  try {
    params.db.prepare(`DELETE FROM forecast_actual_comparisons WHERE forecast_version_id = ?`).run(params.forecastVersionId);

    for (let i = 0; i < metrics.rows.length; i += 1) {
      const r = metrics.rows[i];
      const srcCnt = periodInputs[i]?.sourceCount ?? 0;
      params.db
        .prepare(
          `INSERT INTO forecast_actual_comparisons (
             id, tenant_id, company_id, forecast_version_id, period_label,
             forecast_cash_flow_decimal, actual_cash_flow_decimal, variance_decimal, accuracy_pct,
             mae_decimal, wape_pct, methodology_note, actual_source_count
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          crypto.randomUUID(),
          String(version.tenant_id),
          String(version.company_id),
          params.forecastVersionId,
          r.periodLabel,
          r.forecastNetCashFlow,
          r.actualNetCashFlow,
          r.varianceDecimal,
          r.accuracyPct,
          metrics.maeDecimal,
          metrics.wapePct,
          metrics.methodologyNote,
          srcCnt
        );
    }

    params.db.exec('COMMIT');
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }

  return metrics;
}

export function updateScenarioAssumptionsWithHistory(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  scenarioId: string;
  assumptions: Record<string, string>;
  reason: string;
  actorEmail: string;
}) {
  const scen = params.db
    .prepare(`SELECT * FROM scenarios WHERE id = ? AND tenant_id = ? AND company_id = ?`)
    .get(params.scenarioId, params.tenantId, params.companyId) as Record<string, unknown> | undefined;
  if (!scen) throw new Error('Skenario tidak ditemukan pada perusahaan target.');

  const nextVersion = Number(scen.version || 1) + 1;
  const labelMap: Record<string, [string, string]> = {
    revenueGrowthPct: ['Pertumbuhan Pendapatan', '%'],
    salesVolumePct: ['Perubahan Volume Penjualan', '%'],
    sellingPricePct: ['Perubahan Harga Jual', '%'],
    cogsPct: ['Rasio COGS', '%'],
    opexInflationPct: ['Inflasi Biaya Operasional', '%'],
    fxShockPct: ['Perubahan Kurs Valas', '%'],
    interestRateShockBps: ['Perubahan Suku Bunga', 'bps'],
    commodityPriceShockPct: ['Kejutan Harga Komoditas', '%'],
    inflationPct: ['Asumsi Inflasi Umum', '%'],
    dsoDays: ['Target DSO', 'hari'],
    dpoDays: ['Target DPO', 'hari'],
    dioDays: ['Target DIO', 'hari'],
    collectionDelayDays: ['Penundaan Penagihan AR', 'hari'],
    paymentDelayDays: ['Penundaan Pembayaran AP', 'hari'],
  };

  params.db.exec('BEGIN IMMEDIATE');
  try {
    params.db.prepare(`UPDATE scenarios SET version = ? WHERE id = ?`).run(nextVersion, params.scenarioId);
    for (const [k, v] of Object.entries(params.assumptions)) {
      const meta = labelMap[k] ?? [k, 'unit'];
      params.db
        .prepare(
          `INSERT INTO assumptions (id, tenant_id, company_id, scenario_id, key, name, value_decimal, unit, effective_period, source, owner, confidence, approval_status, version)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, '12M Rolling', ?, ?, 'HIGH', 'APPROVED', ?)`
        )
        .run(
          crypto.randomUUID(),
          params.tenantId,
          params.companyId,
          params.scenarioId,
          k,
          meta[0],
          String(v),
          meta[1],
          params.reason || 'Revisi Asumsi Skenario',
          params.actorEmail,
          nextVersion
        );
    }
    params.db.exec('COMMIT');
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }

  return { scenarioId: params.scenarioId, version: nextVersion };
}

export function compareAndPersistScenarios(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  comparisonName: string;
  baseScenarioId: string;
  targetScenarioIds: string[];
  summaryNotes?: string;
  actorId: string;
}) {
  const allIds = Array.from(new Set([params.baseScenarioId, ...params.targetScenarioIds]));
  const scenariosData: Array<{
    scenarioId: string;
    name: string;
    scenarioType: string;
    version: number;
    endingCash: string;
    minimumCash: string;
    liquidityGap: string;
    directOcfTotal: string;
    indirectOcfTotal: string;
    cashRunwayMonths: string | null;
    cashRunwayStatus: string;
    assumptions: Record<string, string>;
  }> = [];

  for (const sid of allIds) {
    const scen = params.db
      .prepare(`SELECT * FROM scenarios WHERE id = ? AND tenant_id = ? AND company_id = ?`)
      .get(sid, params.tenantId, params.companyId) as Record<string, unknown> | undefined;
    if (!scen) continue;
    const snap = params.db
      .prepare(`SELECT * FROM forecast_snapshots WHERE scenario_id = ? ORDER BY version DESC, created_at DESC LIMIT 1`)
      .get(sid) as Record<string, unknown> | undefined;
    const assumpRows = params.db
      .prepare(`SELECT key, value_decimal FROM assumptions WHERE scenario_id = ? AND version = ?`)
      .all(sid, Number(scen.version || 1)) as Array<{ key: string; value_decimal: string }>;
    const assumpMap: Record<string, string> = {};
    for (const r of assumpRows) assumpMap[r.key] = r.value_decimal;

    scenariosData.push({
      scenarioId: sid,
      name: String(scen.name),
      scenarioType: String(scen.scenario_type),
      version: Number(scen.version || 1),
      endingCash: snap ? String(snap.ending_cash_decimal) : '0.00',
      minimumCash: snap ? String(snap.minimum_cash_decimal) : '0.00',
      liquidityGap: snap ? String(snap.liquidity_gap_decimal) : '0.00',
      directOcfTotal: snap ? String(snap.direct_ocf_total) : '0.00',
      indirectOcfTotal: snap ? String(snap.indirect_ocf_total) : '0.00',
      cashRunwayMonths: snap && snap.cash_runway_months !== null ? String(snap.cash_runway_months) : null,
      cashRunwayStatus: snap ? String(snap.cash_runway_status) : 'NO_SNAPSHOT',
      assumptions: assumpMap,
    });
  }

  if (scenariosData.length < 2) {
    throw new Error('Minimal dibutuhkan 2 skenario tersimpan pada perusahaan yang sama untuk dibandingkan.');
  }

  const base = scenariosData.find((s) => s.scenarioId === params.baseScenarioId) ?? scenariosData[0];
  const matrix = scenariosData.map((s) => {
    const endDelta = d(s.endingCash).minus(d(base.endingCash));
    const endDeltaPct = safeDiv(endDelta.times(100), d(base.endingCash).abs())?.toFixed(2) ?? null;
    const ocfDelta = d(s.directOcfTotal).minus(d(base.directOcfTotal));
    return {
      ...s,
      isBase: s.scenarioId === base.scenarioId,
      deltaEndingCashVsBase: toMoneyString(endDelta),
      deltaEndingCashPctVsBase: endDeltaPct,
      deltaDirectOcfVsBase: toMoneyString(ocfDelta),
    };
  });

  const id = crypto.randomUUID();
  params.db
    .prepare(
      `INSERT INTO scenario_comparisons (id, tenant_id, company_id, comparison_name, base_scenario_id, compared_scenario_ids_json, summary_json, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      params.tenantId,
      params.companyId,
      params.comparisonName,
      base.scenarioId,
      JSON.stringify(allIds),
      JSON.stringify({ matrix, summaryNotes: params.summaryNotes ?? '' }),
      params.actorId
    );

  return { id, comparisonName: params.comparisonName, baseScenarioId: base.scenarioId, matrix };
}

export function upsertCoaStatementMapping(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  coaId: string;
  statementBucket: string;
  signMultiplier: 1 | -1;
  isOperatingWc: boolean;
  notes?: string;
  actorId: string;
}) {
  const id = crypto.randomUUID();
  params.db
    .prepare(
      `INSERT INTO coa_statement_mappings (id, tenant_id, company_id, coa_id, statement_bucket, sign_multiplier, is_operating_wc, notes, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(company_id, coa_id) DO UPDATE SET
         statement_bucket = excluded.statement_bucket,
         sign_multiplier = excluded.sign_multiplier,
         is_operating_wc = excluded.is_operating_wc,
         notes = excluded.notes,
         updated_by = excluded.updated_by,
         updated_at = datetime('now')`
    )
    .run(
      id,
      params.tenantId,
      params.companyId,
      params.coaId,
      params.statementBucket,
      params.signMultiplier,
      params.isOperatingWc ? 1 : 0,
      params.notes ?? '',
      params.actorId
    );
  return { coaId: params.coaId, statementBucket: params.statementBucket };
}

export function listCoaMappingsWithAggregates(db: DatabaseSync, tenantId: string, companyId: string) {
  const mappings = db
    .prepare(
      `SELECT m.*, coa.code as account_code, coa.name as account_name, coa.account_type,
              COALESCE((SELECT SUM(CAST(ct.base_currency_amount_decimal AS REAL)) FROM cash_transactions ct WHERE ct.company_id = m.company_id AND ct.coa_id = m.coa_id AND ct.status = 'APPROVED' AND ct.is_internal_transfer = 0), 0) as tx_volume
       FROM coa_statement_mappings m
       JOIN chart_of_accounts coa ON coa.id = m.coa_id
       WHERE m.tenant_id = ? AND m.company_id = ?
       ORDER BY coa.code`
    )
    .all(tenantId, companyId) as Array<Record<string, unknown>>;

  const coaList = db
    .prepare(`SELECT id, code as account_code, name as account_name, account_type, is_active FROM chart_of_accounts WHERE tenant_id = ? AND is_active = 1 ORDER BY code`)
    .all(tenantId) as Array<Record<string, unknown>>;

  return { mappings, coaList };
}

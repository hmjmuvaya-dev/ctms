import crypto from 'crypto';
import Decimal from 'decimal.js';
import { DatabaseSync } from 'node:sqlite';
import { getIndustryTemplate, INDUSTRY_TEMPLATES } from '../../config/industryTemplates';
import { d, toMoneyString } from '../../lib/financial-engine/decimalUtils';
import {
  evaluateIndustryKpis,
  runBoundedSensitivityMatrix,
  runDeterministicScenarioSimulation,
  ScenarioSimulationInput,
  SensitivityVariableKey,
} from '../../lib/financial-engine/forecastScenarioEngine';
import { buildCompanyFinancialAnalytics } from './companyContextService';
import { CurrencyCode } from '../../types/ctms';

export function ensureIndustryCatalogSeeded(db: DatabaseSync): void {
  const row = db.prepare(`SELECT COUNT(*) as cnt FROM industries`).get() as { cnt: number };
  if ((row?.cnt ?? 0) >= INDUSTRY_TEMPLATES.length) return;

  for (const tpl of INDUSTRY_TEMPLATES) {
    db.prepare(
      `INSERT OR IGNORE INTO industries (code, name, sector_group, description) VALUES (?, ?, ?, ?)`
    ).run(tpl.code, tpl.name, tpl.sectorGroup, tpl.profile);
    db.prepare(
      `INSERT OR IGNORE INTO industry_templates (id, industry_code, profile, revenue_drivers_json, cost_drivers_json, working_capital_drivers_json, treasury_drivers_json)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `indtpl-${tpl.code.toLowerCase()}`,
      tpl.code,
      tpl.profile,
      JSON.stringify(tpl.revenueDrivers),
      JSON.stringify(tpl.costDrivers),
      JSON.stringify(tpl.workingCapitalDrivers),
      JSON.stringify(tpl.treasuryDrivers)
    );
    for (const kpi of tpl.kpis) {
      db.prepare(
        `INSERT OR IGNORE INTO industry_kpi_definitions (id, industry_code, kpi_key, label, unit, formula_expression, direction, benchmark_target, alert_threshold)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        `indkpi-${tpl.code.toLowerCase()}-${kpi.key}`,
        tpl.code,
        kpi.key,
        kpi.label,
        kpi.unit,
        kpi.key,
        kpi.direction,
        kpi.benchmarkTarget,
        kpi.alertThreshold
      );
    }
  }
}

export function buildBaseScenarioSimulationInput(
  db: DatabaseSync,
  tenantId: string,
  companyId: string,
  currencyCode: CurrencyCode = 'IDR',
  overrideAssumptions?: Partial<ScenarioSimulationInput['assumptions']>
): {
  baseInput: ScenarioSimulationInput;
  companyName: string;
  industryCode: string;
} {
  const compRow = db.prepare(`SELECT * FROM companies WHERE id = ? AND tenant_id = ?`).get(companyId, tenantId) as
    | Record<string, unknown>
    | undefined;
  if (!compRow) {
    throw new Error('Perusahaan tidak ditemukan.');
  }

  const industryCode = String(compRow.industry_code ?? 'MANUFACTURING');
  const template = getIndustryTemplate(industryCode);
  const analytics = buildCompanyFinancialAnalytics({
    db,
    tenantId,
    companyIds: [companyId],
    reportingCurrency: currencyCode,
    excludeIntercompany: false,
  });

  const stmt = db
    .prepare(`SELECT * FROM financial_statement_inputs WHERE tenant_id = ? AND company_id = ? ORDER BY period_code DESC LIMIT 1`)
    .get(tenantId, companyId) as Record<string, unknown> | undefined;

  const fxExp = db
    .prepare(`SELECT COALESCE(SUM(CAST(net_exposure_reporting_decimal AS REAL)), 0) as fx_net FROM fx_exposures WHERE tenant_id = ? AND company_id = ?`)
    .get(tenantId, companyId) as { fx_net: number };

  const monthlyRev = stmt ? d(String(stmt.revenue)) : new Decimal('20000000000');
  const annualRev = monthlyRev.times(12);
  const baseCogsPct = stmt && d(String(stmt.revenue)).greaterThan(0)
    ? d(String(stmt.cogs)).dividedBy(d(String(stmt.revenue))).times(100).toFixed(2)
    : template.defaultAssumptions.cogsPct;
  const annualOpex = stmt ? d(String(stmt.opex)).times(12) : annualRev.times(d(template.defaultAssumptions.opexPctOfRevenue).dividedBy(100));
  const annualCapex = stmt ? d(String(stmt.capex)).times(12) : annualRev.times(d(template.defaultAssumptions.capexPctOfRevenue).dividedBy(100));

  const baseInput: ScenarioSimulationInput = {
    startingCash: analytics.cashPosition.availableCash,
    minimumCashBuffer: analytics.cashPosition.minimumOperatingCash,
    annualBaseRevenue: toMoneyString(annualRev),
    baseCogsPct,
    baseOpexAmount: toMoneyString(annualOpex),
    baseCapexAmount: toMoneyString(annualCapex),
    totalDebt: analytics.treasury.totalDebtOutstanding,
    baseInterestRatePct: analytics.treasury.weightedAverageInterestRatePct || '8.50',
    fxExposedAmount: toMoneyString(fxExp.fx_net ?? 0),
    assumptions: {
      revenueGrowthPct: overrideAssumptions?.revenueGrowthPct ?? template.defaultAssumptions.revenueGrowthPct,
      cogsPct: overrideAssumptions?.cogsPct ?? baseCogsPct,
      dsoDays: overrideAssumptions?.dsoDays ?? template.defaultAssumptions.dsoDays,
      dpoDays: overrideAssumptions?.dpoDays ?? template.defaultAssumptions.dpoDays,
      dioDays: overrideAssumptions?.dioDays ?? template.defaultAssumptions.dioDays,
      interestRateShockBps: overrideAssumptions?.interestRateShockBps ?? '0',
      fxShockPct: overrideAssumptions?.fxShockPct ?? '0',
    },
    horizonMonths: 12,
  };

  return {
    baseInput,
    companyName: String(compRow.name),
    industryCode,
  };
}

export function executeAndPersistScenarioRun(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  scenarioId: string;
  currencyCode: CurrencyCode;
  assumptionsOverride?: Partial<ScenarioSimulationInput['assumptions']>;
  actorId: string;
}) {
  const scen = params.db
    .prepare(`SELECT * FROM scenarios WHERE id = ? AND tenant_id = ? AND company_id = ?`)
    .get(params.scenarioId, params.tenantId, params.companyId) as Record<string, unknown> | undefined;
  if (!scen) {
    throw new Error('Skenario tidak ditemukan pada perusahaan target.');
  }

  const savedAssumptionsRows = params.db
    .prepare(`SELECT key, value_decimal FROM assumptions WHERE scenario_id = ?`)
    .all(params.scenarioId) as Array<{ key: string; value_decimal: string }>;

  const mergedAssumptions: Partial<ScenarioSimulationInput['assumptions']> = {};
  for (const r of savedAssumptionsRows) {
    if (r.key === 'revenueGrowthPct') mergedAssumptions.revenueGrowthPct = r.value_decimal;
    if (r.key === 'cogsPct') mergedAssumptions.cogsPct = r.value_decimal;
    if (r.key === 'dsoDays') mergedAssumptions.dsoDays = r.value_decimal;
    if (r.key === 'dpoDays') mergedAssumptions.dpoDays = r.value_decimal;
    if (r.key === 'dioDays') mergedAssumptions.dioDays = r.value_decimal;
    if (r.key === 'interestRateShockBps') mergedAssumptions.interestRateShockBps = r.value_decimal;
    if (r.key === 'fxShockPct') mergedAssumptions.fxShockPct = r.value_decimal;
  }
  Object.assign(mergedAssumptions, params.assumptionsOverride ?? {});

  const { baseInput } = buildBaseScenarioSimulationInput(
    params.db,
    params.tenantId,
    params.companyId,
    params.currencyCode,
    mergedAssumptions
  );

  const output = runDeterministicScenarioSimulation(baseInput);
  const runId = crypto.randomUUID();

  params.db.exec('BEGIN IMMEDIATE');
  try {
    params.db
      .prepare(
        `INSERT INTO scenario_calculation_runs (id, tenant_id, company_id, scenario_id, run_status, input_snapshot_json, output_snapshot_json, completed_at, triggered_by)
         VALUES (?, ?, ?, ?, 'COMPLETED', ?, ?, datetime('now'), ?)`
      )
      .run(runId, params.tenantId, params.companyId, params.scenarioId, JSON.stringify(baseInput), JSON.stringify(output), params.actorId);

    params.db
      .prepare(
        `INSERT INTO scenario_results (id, run_id, tenant_id, company_id, currency_code, revenue_total, ebitda_total, net_income_total, operating_cash_flow_total, free_cash_flow_total, beginning_cash, ending_cash, minimum_cash, liquidity_gap, debt_outstanding, debt_service_total, ending_working_capital, dso_days, dpo_days, dio_days, ccc_days, cash_runway_months, monthly_series_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        crypto.randomUUID(),
        runId,
        params.tenantId,
        params.companyId,
        params.currencyCode,
        output.revenueTotal,
        output.ebitdaTotal,
        output.netIncomeTotal,
        output.operatingCashFlowTotal,
        output.freeCashFlowTotal,
        output.beginningCash,
        output.endingCash,
        output.minimumCash,
        output.liquidityGap,
        output.debtOutstanding,
        output.debtServiceTotal,
        output.endingWorkingCapital,
        baseInput.assumptions.dsoDays,
        baseInput.assumptions.dpoDays,
        baseInput.assumptions.dioDays,
        d(baseInput.assumptions.dioDays).plus(d(baseInput.assumptions.dsoDays)).minus(d(baseInput.assumptions.dpoDays)).toFixed(2),
        output.cashRunwayMonths,
        JSON.stringify(output.monthlySeries)
      );

    params.db.exec('COMMIT');
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }

  return { runId, scenarioName: String(scen.name), scenarioType: String(scen.scenario_type), input: baseInput, output };
}

export function executeAndPersistSensitivityRun(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  baseScenarioId: string;
  currencyCode: CurrencyCode;
  analysisMode: 'ONE_VARIABLE' | 'TWO_VARIABLE' | 'STRESS_TEST';
  variableX: SensitivityVariableKey;
  xValues: string[];
  variableY?: SensitivityVariableKey | null;
  yValues?: string[];
  actorId: string;
}) {
  const xCount = Math.min(7, params.xValues.length);
  const yCount = params.variableY && params.yValues?.length ? Math.min(7, params.yValues.length) : 1;
  const comboCount = xCount * yCount;
  if (comboCount > 49) {
    throw new Error('Kombinasi matriks sensitivitas dibatasi maksimal 49 titik (7x7).');
  }

  const { baseInput } = buildBaseScenarioSimulationInput(params.db, params.tenantId, params.companyId, params.currencyCode);
  const points = runBoundedSensitivityMatrix({
    baseInput,
    variableX: params.variableX,
    xValues: params.xValues.slice(0, 7),
    variableY: params.variableY,
    yValues: params.yValues?.slice(0, 7),
  });

  const sensRunId = crypto.randomUUID();
  params.db.exec('BEGIN IMMEDIATE');
  try {
    params.db
      .prepare(
        `INSERT INTO scenario_sensitivity_runs (id, tenant_id, company_id, base_scenario_id, analysis_mode, variable_x_key, variable_y_key, combination_count, status, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'COMPLETED', ?)`
      )
      .run(
        sensRunId,
        params.tenantId,
        params.companyId,
        params.baseScenarioId,
        params.analysisMode,
        params.variableX,
        params.variableY ?? null,
        points.length,
        params.actorId
      );

    for (const pt of points) {
      params.db
        .prepare(
          `INSERT INTO scenario_sensitivity_results (id, sensitivity_run_id, x_value, y_value, ending_cash, minimum_cash, liquidity_gap, ebitda, net_income, debt_service, working_capital, shortfall_period)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          crypto.randomUUID(),
          sensRunId,
          pt.xValue,
          pt.yValue,
          pt.endingCash,
          pt.minimumCash,
          pt.liquidityGap,
          pt.ebitda,
          pt.netIncome,
          pt.debtService,
          pt.workingCapital,
          pt.shortfallPeriod
        );
    }
    params.db.exec('COMMIT');
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }

  return { sensitivityRunId: sensRunId, combinationCount: points.length, points };
}

export function loadIndustryIntelligenceForCompany(
  db: DatabaseSync,
  tenantId: string,
  companyId: string,
  currencyCode: CurrencyCode = 'IDR'
) {
  ensureIndustryCatalogSeeded(db);

  const comp = db.prepare(`SELECT * FROM companies WHERE id = ? AND tenant_id = ?`).get(companyId, tenantId) as
    | Record<string, unknown>
    | undefined;
  if (!comp) {
    throw new Error('Perusahaan tidak ditemukan.');
  }

  const assignment = db
    .prepare(`SELECT * FROM company_industry_assignments WHERE company_id = ?`)
    .get(companyId) as Record<string, unknown> | undefined;

  const industryCode = String(assignment?.industry_code ?? comp.industry_code ?? 'MANUFACTURING');
  const template = getIndustryTemplate(industryCode);
  const customDrivers = assignment?.custom_drivers_json
    ? (JSON.parse(String(assignment.custom_drivers_json)) as Record<string, string>)
    : {};
  const enabledIndicators = assignment?.enabled_indicators_json
    ? (JSON.parse(String(assignment.enabled_indicators_json)) as string[])
    : [];
  const exposureParams = assignment?.exposure_params_json
    ? (JSON.parse(String(assignment.exposure_params_json)) as Record<string, string>)
    : {};

  const customDriverRows = db
    .prepare(`SELECT * FROM industry_forecast_drivers WHERE company_id = ? ORDER BY driver_key`)
    .all(companyId) as Array<Record<string, unknown>>;

  const analytics = buildCompanyFinancialAnalytics({
    db,
    tenantId,
    companyIds: [companyId],
    reportingCurrency: currencyCode,
    excludeIntercompany: false,
  });

  const metricsMap: Record<string, string | null | undefined> = {
    gross_margin: analytics.profitabilityLiquidity.grossMarginPct,
    ebitda_margin: analytics.profitabilityLiquidity.ebitdaMarginPct,
    dso_days: analytics.workingCapital.dsoDays,
    dpo_days: analytics.workingCapital.dpoDays,
    dio_days: analytics.workingCapital.dioDays,
    ccc_days: analytics.workingCapital.cccDays,
    inventory_days: analytics.workingCapital.dioDays,
    net_debt_ebitda: analytics.treasury.debtToEbitda,
    dscr: analytics.treasury.dscr,
    debt_to_equity: analytics.treasury.debtToEquity,
  };

  for (const dr of customDriverRows) {
    metricsMap[String(dr.driver_key)] = String(dr.driver_value);
  }

  const kpiEvaluations = evaluateIndustryKpis({
    template,
    metricsMap,
    customDrivers,
  });

  return {
    companyId,
    companyName: String(comp.name),
    industryCode,
    savedProfileName: assignment?.saved_profile_name ? String(assignment.saved_profile_name) : template.name,
    enabledIndicators,
    exposureParams,
    template,
    customDrivers,
    forecastDrivers: customDriverRows,
    kpiEvaluations,
    availableTemplates: INDUSTRY_TEMPLATES,
  };
}

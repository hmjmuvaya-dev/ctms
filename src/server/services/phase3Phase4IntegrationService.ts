import crypto from 'crypto';
import Decimal from 'decimal.js';
import { DatabaseSync } from 'node:sqlite';
import { getIndustryTemplate } from '../../config/industryTemplates';
import { convertAmount } from '../../lib/financial-engine/calculations';
import { d, safeDiv, toMoneyString } from '../../lib/financial-engine/decimalUtils';
import {
  calculateComprehensiveRatios,
  ExtendedFinancialStatementInput,
  runStressTestEngine,
  StressScenarioType,
  StressTestParameters,
} from '../../lib/financial-engine/ratiosAndStressEngine';
import { getGovernedFormulaRegistry } from '../../lib/financial-engine/registry';
import { CurrencyCode } from '../../types/ctms';
import { loadCommodityOverview, listSensitivityAnalyses } from './commoditySensitivityService';
import { buildCompanyFinancialAnalytics, loadExchangeRates } from './companyContextService';

export function syncCalculationRegistryToDb(db: DatabaseSync): number {
  const formulas = getGovernedFormulaRegistry();
  for (const f of formulas) {
    const existing = db.prepare(`SELECT id FROM calculation_definitions WHERE formula_id = ?`).get(f.id) as { id: string } | undefined;
    const calcId = existing?.id ?? crypto.randomUUID();
    db.prepare(
      `INSERT INTO calculation_definitions (id, formula_id, latest_version, category, name, description, unit, precision_scale, rounding_policy, null_handling, zero_denominator_handling)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(formula_id) DO UPDATE SET
         latest_version = excluded.latest_version,
         name = excluded.name,
         description = excluded.description,
         precision_scale = excluded.precision_scale,
         rounding_policy = excluded.rounding_policy,
         null_handling = excluded.null_handling,
         zero_denominator_handling = excluded.zero_denominator_handling`
    ).run(
      calcId,
      f.id,
      f.version,
      f.category,
      f.name,
      f.description,
      f.outputUnit,
      f.precisionScale,
      f.roundingPolicy,
      f.nullHandling,
      f.zeroDenominatorHandling
    );

    db.prepare(
      `INSERT OR IGNORE INTO calculation_versions (id, calculation_id, version, mathematical_formula, input_variables_json, output_variables_json, test_cases_json)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      calcId,
      f.version,
      f.mathematicalFormula,
      JSON.stringify(f.inputs),
      JSON.stringify(f.outputVariables),
      JSON.stringify(f.testCases)
    );
  }
  return formulas.length;
}

export function deriveIntegratedPhase4DriversForCompany(
  db: DatabaseSync,
  tenantId: string,
  companyId: string,
  reportingCurrency: CurrencyCode = 'IDR'
) {
  const comp = db.prepare(`SELECT id, name, industry_code, base_currency FROM companies WHERE id = ? AND tenant_id = ?`).get(companyId, tenantId) as
    | { id: string; name: string; industry_code: string; base_currency: CurrencyCode }
    | undefined;
  if (!comp) throw new Error('Perusahaan tidak ditemukan.');

  const assignment = db.prepare(`SELECT * FROM company_industry_assignments WHERE company_id = ?`).get(companyId) as
    | Record<string, unknown>
    | undefined;
  const industryCode = String(assignment?.industry_code ?? comp.industry_code ?? 'MANUFACTURING');
  const template = getIndustryTemplate(industryCode);
  const customDrivers = assignment?.custom_drivers_json
    ? (JSON.parse(String(assignment.custom_drivers_json)) as Record<string, string>)
    : {};

  // Read latest normalized macro observations
  const obsRows = db
    .prepare(
      `SELECT mi.code, mi.name, mi.topic, mi.unit, mi.frequency,
              (SELECT o.value_decimal FROM macro_observations o WHERE o.indicator_id = mi.id ORDER BY o.observation_date DESC LIMIT 1) as val,
              (SELECT o.historical_value_decimal FROM macro_observations o WHERE o.indicator_id = mi.id ORDER BY o.observation_date DESC LIMIT 1) as prev_val,
              (SELECT o.observation_date FROM macro_observations o WHERE o.indicator_id = mi.id ORDER BY o.observation_date DESC LIMIT 1) as obs_date,
              (SELECT o.retrieval_date FROM macro_observations o WHERE o.indicator_id = mi.id ORDER BY o.observation_date DESC LIMIT 1) as ret_date
       FROM macro_indicators mi`
    )
    .all() as Array<Record<string, unknown>>;

  const nowMs = Date.now();
  const staleWarnings: string[] = [];
  const lineageSources: Array<{ sourceType: string; code: string; value: string | null; observationDate: string | null; stale: boolean }> = [];

  let cpiPct = '3.00';
  let fxMovementPct = '0.00';
  let biRatePct = '6.00';

  for (const o of obsRows) {
    const code = String(o.code);
    const val = o.val !== null && o.val !== undefined ? String(o.val) : null;
    const prev = o.prev_val !== null && o.prev_val !== undefined ? String(o.prev_val) : null;
    const retDate = o.ret_date ? String(o.ret_date) : null;
    const obsDate = o.obs_date ? String(o.obs_date) : null;
    let isStale = false;
    if (retDate) {
      const ageDays = (nowMs - new Date(retDate).getTime()) / (1000 * 60 * 60 * 24);
      const maxDays = String(o.frequency) === 'DAILY' ? 7 : 30;
      if (ageDays > maxDays) {
        isStale = true;
        staleWarnings.push(`${code} terakhir disinkronkan ${Math.round(ageDays)} hari lalu (> ${maxDays} hari).`);
      }
    } else if (!val) {
      isStale = true;
    }

    if (val && code === 'FP.CPI.TOTL.ZG') cpiPct = d(val).toFixed(2);
    if (val && (code === 'ECB_USD_IDR' || code === 'PA.NUS.FCRF') && prev && !d(prev).isZero()) {
      fxMovementPct = safeDiv(d(val).minus(d(prev)).times(100), d(prev))?.toFixed(2) ?? fxMovementPct;
    }
    if (val && code === 'BI_7DRR') biRatePct = d(val).toFixed(2);

    lineageSources.push({
      sourceType: 'MACRO_INDICATOR',
      code,
      value: val,
      observationDate: obsDate,
      stale: isStale,
    });
  }

  // Commodity net impact -> % of annual COGS
  const cmdOverview = loadCommodityOverview(db, tenantId, [companyId], reportingCurrency);
  const stmt = db
    .prepare(`SELECT * FROM financial_statement_inputs WHERE tenant_id = ? AND company_id = ? ORDER BY period_code DESC LIMIT 1`)
    .get(tenantId, companyId) as Record<string, unknown> | undefined;
  const rates = loadExchangeRates(db, tenantId);
  const annualCogs = stmt ? convertAmount(String(stmt.cogs), String(stmt.currency_code) as CurrencyCode, reportingCurrency, rates).times(12) : new Decimal(0);

  let netCmdShockCostPct = new Decimal(0);
  if (cmdOverview.summaries.length > 0 && annualCogs.greaterThan(0)) {
    const net10PctSwing = cmdOverview.summaries.reduce((acc, s) => acc.plus(d(s.sensitivityPlus10Pct).abs()), new Decimal(0));
    netCmdShockCostPct = safeDiv(net10PctSwing.times(100), annualCogs) ?? new Decimal(0);
  }

  const macroImpactRows = db
    .prepare(`SELECT impact_score, impact_direction FROM macro_impact_assessments WHERE tenant_id = ? AND company_id = ? ORDER BY created_at DESC LIMIT 5`)
    .all(tenantId, companyId) as Array<{ impact_score: string; impact_direction: string }>;
  const avgMacroRiskScore =
    macroImpactRows.length > 0
      ? (macroImpactRows.reduce((acc, r) => acc + Number(r.impact_score || 0), 0) / macroImpactRows.length).toFixed(1)
      : '0.0';

  const recommendedAssumptions = {
    revenueGrowthPct: customDrivers.revenueGrowthPct ?? template.defaultAssumptions.revenueGrowthPct,
    cogsPct: customDrivers.cogsPct ?? template.defaultAssumptions.cogsPct,
    dsoDays: customDrivers.dsoDays ?? template.defaultAssumptions.dsoDays,
    dpoDays: customDrivers.dpoDays ?? template.defaultAssumptions.dpoDays,
    dioDays: customDrivers.dioDays ?? template.defaultAssumptions.dioDays,
    fxShockPct: fxMovementPct,
    interestRateShockBps: d(biRatePct).greaterThan('6.0') ? d(biRatePct).minus('6.0').times(100).toFixed(0) : '0',
    inflationPct: cpiPct,
    commodityPriceShockPct: netCmdShockCostPct.toFixed(2),
    opexInflationPct: cpiPct,
  };

  return {
    companyId,
    companyName: comp.name,
    industryCode,
    industryName: template.name,
    reportingCurrency,
    recommendedAssumptions,
    macroSummary: {
      latestInflationPct: cpiPct,
      fxDeltaPct: fxMovementPct,
      biRatePct,
      avgMacroImpactScore: avgMacroRiskScore,
      commoditySummaryCount: cmdOverview.summaries.length,
    },
    staleWarnings,
    lineageSources,
  };
}

export function executeAndSaveStressTest(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  currencyCode: CurrencyCode;
  stressParams: StressTestParameters;
  actorId: string;
}) {
  const analytics = buildCompanyFinancialAnalytics({
    db: params.db,
    tenantId: params.tenantId,
    companyIds: [params.companyId],
    reportingCurrency: params.currencyCode,
  });
  const rates = loadExchangeRates(params.db, params.tenantId);

  const stmt = params.db
    .prepare(`SELECT * FROM financial_statement_inputs WHERE tenant_id = ? AND company_id = ? ORDER BY period_code DESC LIMIT 1`)
    .get(params.tenantId, params.companyId) as Record<string, unknown> | undefined;

  const fxRow = params.db
    .prepare(`SELECT COALESCE(SUM(CAST(net_exposure_reporting_decimal AS REAL)), 0) as net_fx FROM fx_exposures WHERE tenant_id = ? AND company_id = ?`)
    .get(params.tenantId, params.companyId) as { net_fx: number };

  const cmdOverview = loadCommodityOverview(params.db, params.tenantId, [params.companyId], params.currencyCode);
  const netCmdVal = cmdOverview.summaries.reduce((acc, s) => acc.plus(d(s.netExposureValueReporting)), new Decimal(0));

  const stmtConv = (val: unknown) =>
    stmt ? convertAmount(String(val ?? '0'), String(stmt.currency_code) as CurrencyCode, params.currencyCode, rates) : new Decimal(0);

  const annualRev = stmt ? stmtConv(stmt.revenue).times(12) : new Decimal(analytics.cashFlow.totalCashInflow).greaterThan(0) ? d(analytics.cashFlow.totalCashInflow).times(12) : new Decimal(0);
  const annualCogs = stmt ? stmtConv(stmt.cogs).times(12) : new Decimal(0);
  const annualOpex = stmt ? stmtConv(stmt.opex).times(12) : new Decimal(analytics.cashFlow.totalCashOutflow).times(12);

  const result = runStressTestEngine(
    {
      currencyCode: params.currencyCode,
      availableCash: analytics.cashPosition.availableCash,
      minimumOperatingCash: analytics.cashPosition.minimumOperatingCash,
      annualRevenue: toMoneyString(annualRev),
      annualCogs: toMoneyString(annualCogs),
      annualOpex: toMoneyString(annualOpex),
      totalDebt: analytics.treasury.totalDebtOutstanding,
      annualInterestExpense: analytics.treasury.annualizedInterestExpense,
      tradeReceivables: stmt ? toMoneyString(stmtConv(stmt.tradeReceivables)) : analytics.workingCapital.totalArOutstanding,
      netFxExposure: toMoneyString(fxRow.net_fx ?? 0),
      netCommodityExposure: toMoneyString(netCmdVal),
      currentRatio: analytics.profitabilityLiquidity.currentRatio,
      dscr: analytics.treasury.dscr,
      debtToEquity: analytics.treasury.debtToEquity,
      totalEquity: stmt ? toMoneyString(stmtConv(stmt.totalEquity)) : '0.00',
      currentLiabilities: stmt ? toMoneyString(stmtConv(stmt.currentLiabilities)) : analytics.workingCapital.totalApOutstanding,
      currentAssets: stmt ? toMoneyString(stmtConv(stmt.currentAssets)) : analytics.cashPosition.availableCash,
      maturingDebt12M: toMoneyString(d(analytics.treasury.totalDebtOutstanding).times('0.25')),
    },
    params.stressParams
  );

  const id = crypto.randomUUID();
  params.db
    .prepare(
      `INSERT INTO stress_test_runs (
         id, tenant_id, company_id, stress_type, scenario_name, currency_code,
         baseline_json, stress_assumptions_json, affected_variables_json, calculation_result_json,
         liquidity_impact_decimal, cash_runway_impact_months, ratio_impact_json, risk_severity,
         mitigation_options_json, tested_by, tested_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      params.tenantId,
      params.companyId,
      result.stressType,
      result.scenarioName,
      result.currencyCode,
      JSON.stringify(result.baseline),
      JSON.stringify(result.stressAssumptions),
      JSON.stringify(result.affectedVariables),
      JSON.stringify(result.calculationResult),
      result.liquidityImpact,
      result.cashRunwayImpactMonths,
      JSON.stringify(result.ratioImpact),
      result.riskSeverity,
      JSON.stringify(result.mitigationOptions),
      params.actorId,
      result.testTimestamp
    );

  return { id, ...result };
}

export function buildIntegratedExecutiveSummary(params: {
  db: DatabaseSync;
  tenantId: string;
  companyIds: string[];
  reportingCurrency: CurrencyCode;
  departmentId?: string | null;
  dateFrom?: string | null;
  dateTo?: string | null;
}) {
  const analytics = buildCompanyFinancialAnalytics({
    db: params.db,
    tenantId: params.tenantId,
    companyIds: params.companyIds,
    reportingCurrency: params.reportingCurrency,
    departmentId: params.departmentId ?? null,
    dateFrom: params.dateFrom ?? null,
    dateTo: params.dateTo ?? null,
  });

  const rates = loadExchangeRates(params.db, params.tenantId);
  const ph = params.companyIds.length > 0 ? params.companyIds.map(() => '?').join(',') : "''";

  // 1. Extended statements for all 16 comprehensive ratios + previous period comparison (deterministic per-company aggregation)
  let latestStmtExt: ExtendedFinancialStatementInput | null = null;
  let prevStmtExt: ExtendedFinancialStatementInput | null = null;
  if (params.companyIds.length > 0) {
    const mapRow = (r: Record<string, unknown>): ExtendedFinancialStatementInput => ({
      id: String(r.id),
      tenantId: String(r.tenant_id),
      companyId: String(r.company_id),
      periodCode: String(r.period_code),
      currencyCode: String(r.currency_code) as CurrencyCode,
      revenue: String(r.revenue),
      cogs: String(r.cogs),
      opex: String(r.opex),
      depreciation: String(r.depreciation),
      amortization: String(r.amortization),
      interestIncome: String(r.interest_income),
      interestExpense: String(r.interest_expense),
      taxExpense: String(r.tax_expense),
      netIncome: String(r.net_income),
      nonCashExpenses: String(r.non_cash_expenses),
      nonCashGains: String(r.non_cash_gains),
      changeInOperatingWorkingCapital: String(r.change_in_operating_working_capital),
      currentAssets: String(r.current_assets),
      inventory: String(r.inventory),
      prepaidExpenses: String(r.prepaid_expenses),
      tradeReceivables: String(r.trade_receivables),
      tradePayables: String(r.trade_payables),
      currentLiabilities: String(r.current_liabilities),
      totalDebt: String(r.total_debt),
      totalEquity: String(r.total_equity),
      averageInvestedCapital: String(r.average_invested_capital),
      nopat: String(r.nopat),
      capex: String(r.capex),
      creditSales: String(r.credit_sales),
      creditPurchases: String(r.credit_purchases),
      periodDays: Number(r.period_days || 30),
      fixedCost: String(r.fixed_cost),
      variableCostRatio: String(r.variable_cost_ratio),
      openingTradeReceivables: r.opening_trade_receivables ? String(r.opening_trade_receivables) : null,
      openingTradePayables: r.opening_trade_payables ? String(r.opening_trade_payables) : null,
      openingInventory: r.opening_inventory ? String(r.opening_inventory) : null,
      openingTotalAssets: r.opening_total_assets ? String(r.opening_total_assets) : null,
      openingTotalEquity: r.opening_total_equity ? String(r.opening_total_equity) : null,
      totalAssets: r.total_assets ? String(r.total_assets) : '0.00',
      nonOperatingCurrentAssets: r.non_operating_current_assets ? String(r.non_operating_current_assets) : '0.00',
      longTermDebt: r.long_term_debt ? String(r.long_term_debt) : '0.00',
      operatingCashFlow: r.operating_cash_flow ? String(r.operating_cash_flow) : '0.00',
      laborExpense: r.labor_expense ? String(r.labor_expense) : '0.00',
      updatedAt: String(r.updated_at),
    });

    const aggregateStatements = (items: ExtendedFinancialStatementInput[], suffix: string): ExtendedFinancialStatementInput | null => {
      if (items.length === 0) return null;
      if (items.length === 1) return items[0];
      const sumMoney = (pick: (x: ExtendedFinancialStatementInput) => string | null | undefined): string => {
        let total = new Decimal(0);
        for (const item of items) {
          total = total.plus(convertAmount(String(pick(item) ?? '0'), item.currencyCode, params.reportingCurrency, rates));
        }
        return toMoneyString(total);
      };
      const sumNullableMoney = (pick: (x: ExtendedFinancialStatementInput) => string | null | undefined): string | null => {
        let hasAny = false;
        let total = new Decimal(0);
        for (const item of items) {
          const val = pick(item);
          if (val !== null && val !== undefined && val !== '') {
            hasAny = true;
            total = total.plus(convertAmount(val, item.currencyCode, params.reportingCurrency, rates));
          }
        }
        return hasAny ? toMoneyString(total) : null;
      };
      const sortedPeriods = items.map((x) => x.periodCode).sort();
      const topPeriod = sortedPeriods[sortedPeriods.length - 1] ?? '2026-11';
      const revSum = d(sumMoney((x) => x.revenue));
      const cogsSum = d(sumMoney((x) => x.cogs));
      return {
        id: `consolidated-${suffix}-${topPeriod}`,
        tenantId: params.tenantId,
        companyId: params.companyIds[0],
        periodCode: topPeriod,
        currencyCode: params.reportingCurrency,
        revenue: toMoneyString(revSum),
        cogs: toMoneyString(cogsSum),
        opex: sumMoney((x) => x.opex),
        depreciation: sumMoney((x) => x.depreciation),
        amortization: sumMoney((x) => x.amortization),
        interestIncome: sumMoney((x) => x.interestIncome),
        interestExpense: sumMoney((x) => x.interestExpense),
        taxExpense: sumMoney((x) => x.taxExpense),
        netIncome: sumMoney((x) => x.netIncome),
        nonCashExpenses: sumMoney((x) => x.nonCashExpenses),
        nonCashGains: sumMoney((x) => x.nonCashGains),
        changeInOperatingWorkingCapital: sumMoney((x) => x.changeInOperatingWorkingCapital),
        currentAssets: sumMoney((x) => x.currentAssets),
        inventory: sumMoney((x) => x.inventory),
        prepaidExpenses: sumMoney((x) => x.prepaidExpenses),
        tradeReceivables: sumMoney((x) => x.tradeReceivables),
        tradePayables: sumMoney((x) => x.tradePayables),
        currentLiabilities: sumMoney((x) => x.currentLiabilities),
        totalDebt: sumMoney((x) => x.totalDebt),
        totalEquity: sumMoney((x) => x.totalEquity),
        averageInvestedCapital: sumMoney((x) => x.averageInvestedCapital),
        nopat: sumMoney((x) => x.nopat),
        capex: sumMoney((x) => x.capex),
        creditSales: sumMoney((x) => x.creditSales),
        creditPurchases: sumMoney((x) => x.creditPurchases),
        periodDays: Math.max(...items.map((x) => x.periodDays || 30)),
        fixedCost: sumMoney((x) => x.fixedCost),
        variableCostRatio: revSum.greaterThan(0) ? cogsSum.dividedBy(revSum).toFixed(4) : '0.0000',
        openingTradeReceivables: sumNullableMoney((x) => x.openingTradeReceivables),
        openingTradePayables: sumNullableMoney((x) => x.openingTradePayables),
        openingInventory: sumNullableMoney((x) => x.openingInventory),
        openingTotalAssets: sumNullableMoney((x) => x.openingTotalAssets),
        openingTotalEquity: sumNullableMoney((x) => x.openingTotalEquity),
        totalAssets: sumMoney((x) => x.totalAssets),
        nonOperatingCurrentAssets: sumMoney((x) => x.nonOperatingCurrentAssets),
        longTermDebt: sumMoney((x) => x.longTermDebt),
        operatingCashFlow: sumMoney((x) => x.operatingCashFlow),
        laborExpense: sumMoney((x) => x.laborExpense),
        updatedAt: items[0].updatedAt,
      };
    };

    const companyLatestList: ExtendedFinancialStatementInput[] = [];
    const companyPrevList: ExtendedFinancialStatementInput[] = [];
    for (const cid of params.companyIds) {
      const compStmts = params.db
        .prepare(
          `SELECT * FROM financial_statement_inputs WHERE tenant_id = ? AND company_id = ? ORDER BY period_code DESC, updated_at DESC LIMIT 2`
        )
        .all(params.tenantId, cid) as Array<Record<string, unknown>>;
      if (compStmts.length > 0) {
        companyLatestList.push(mapRow(compStmts[0]));
        if (compStmts.length > 1 && String(compStmts[1].period_code) !== String(compStmts[0].period_code)) {
          companyPrevList.push(mapRow(compStmts[1]));
        }
      }
    }

    latestStmtExt = aggregateStatements(companyLatestList, 'latest');
    prevStmtExt = aggregateStatements(companyPrevList, 'prev');
  }

  const comprehensiveRatios = calculateComprehensiveRatios({
    statement: latestStmtExt,
    previousStatement: prevStmtExt,
    availableCash: analytics.cashPosition.availableCash,
    totalDebtOutstanding: analytics.treasury.totalDebtOutstanding,
    annualizedInterestExpense: analytics.treasury.annualizedInterestExpense,
    ocfDirect: analytics.cashFlow.ocfDirect,
    entityName: params.companyIds.length > 1 ? 'Konsolidasi Grup' : analytics.companies[0]?.name || 'Perusahaan',
    reportingCurrency: params.reportingCurrency,
    rates,
  });

  // 2. Budget Utilization Summary & Overspending Alerts
  const budgetLineRows =
    params.companyIds.length > 0
      ? (params.db
          .prepare(`SELECT bl.* FROM budget_lines bl JOIN budget_versions bv ON bv.id = bl.budget_version_id WHERE bl.tenant_id = ? AND bl.company_id IN (${ph})`)
          .all(params.tenantId, ...params.companyIds) as Array<Record<string, unknown>>)
      : [];

  let totalExpBudget = new Decimal(0);
  let totalExpActual = new Decimal(0);
  let overspendAlerts = 0;
  for (const bl of budgetLineRows) {
    const cur = String(bl.currency_code) as CurrencyCode;
    const bAmt = convertAmount(String(bl.budget_decimal), cur, params.reportingCurrency, rates);
    const aAmt = convertAmount(String(bl.actual_decimal), cur, params.reportingCurrency, rates);
    if (String(bl.account_nature) !== 'REVENUE') {
      totalExpBudget = totalExpBudget.plus(bAmt);
      totalExpActual = totalExpActual.plus(aAmt);
      const alertThresh = d(String(bl.utilization_alert_pct ?? '90')).dividedBy(100);
      if (bAmt.greaterThan(0) && aAmt.greaterThan(bAmt.times(alertThresh))) {
        overspendAlerts += 1;
      }
    }
  }
  const budgetUtilizationPct = safeDiv(totalExpActual.times(100), totalExpBudget)?.toFixed(1) ?? null;

  // 3. Stress Test Latest + Macro Impact + Commodity Exposure + Sensitivity
  const latestStress =
    params.companyIds.length > 0
      ? (params.db
          .prepare(`SELECT * FROM stress_test_runs WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY tested_at DESC LIMIT 5`)
          .all(params.tenantId, ...params.companyIds) as Array<Record<string, unknown>>)
      : [];

  const latestMacroAssessments =
    params.companyIds.length > 0
      ? (params.db
          .prepare(
            `SELECT a.*, m.headline, m.topic FROM macro_impact_assessments a LEFT JOIN macro_intelligence_items m ON m.id = a.macro_item_id WHERE a.tenant_id = ? AND a.company_id IN (${ph}) ORDER BY a.created_at DESC LIMIT 10`
          )
          .all(params.tenantId, ...params.companyIds) as Array<Record<string, unknown>>)
      : [];

  const cmdOverview = loadCommodityOverview(params.db, params.tenantId, params.companyIds, params.reportingCurrency);
  const netCommodityValue = cmdOverview.summaries.reduce((acc, s) => acc.plus(d(s.netExposureValueReporting)), new Decimal(0));
  const sensitivities = listSensitivityAnalyses(params.db, params.tenantId, params.companyIds);

  // 4. Data Freshness & Data Quality Warnings
  const lastSyncRow = params.db
    .prepare(`SELECT completed_at, source_code, status FROM macro_data_sync_logs WHERE tenant_id = ? ORDER BY completed_at DESC LIMIT 1`)
    .get(params.tenantId) as { completed_at: string; source_code: string; status: string } | undefined;

  const dataQualityWarnings: string[] = [];
  if (comprehensiveRatios.summaryCounts.unavailable > 0) {
    dataQualityWarnings.push(`${comprehensiveRatios.summaryCounts.unavailable} dari 16 rasio berstatus N/A karena komponen neraca/kredit belum lengkap.`);
  }
  if (!latestStmtExt?.openingTradeReceivables) {
    dataQualityWarnings.push('Saldo awal piutang/persediaan belum diisi; rasio perputaran menggunakan saldo akhir periode.');
  }
  if (!lastSyncRow) {
    dataQualityWarnings.push('Connector makro belum pernah disinkronkan pada tenant ini.');
  } else {
    const ageDays = (Date.now() - new Date(lastSyncRow.completed_at).getTime()) / (1000 * 60 * 60 * 24);
    if (ageDays > 7) {
      dataQualityWarnings.push(`Data makro eksternal berusia ${Math.round(ageDays)} hari (> 7 hari / stale).`);
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    dataFreshness: {
      analyticsTimestamp: new Date().toISOString(),
      lastMacroSyncAt: lastSyncRow?.completed_at ?? null,
      lastMacroSource: lastSyncRow?.source_code ?? null,
      dataQualityWarnings,
    },
    comprehensiveRatios,
    budgetSummary: {
      totalExpenseBudget: toMoneyString(totalExpBudget),
      totalExpenseActual: toMoneyString(totalExpActual),
      utilizationPct: budgetUtilizationPct,
      overspendAlertCount: overspendAlerts,
    },
    stressSummary: latestStress,
    macroAssessments: latestMacroAssessments,
    commoditySummary: {
      trackedCommodities: cmdOverview.summaries.length,
      netExposureReporting: toMoneyString(netCommodityValue),
      summaries: cmdOverview.summaries,
    },
    recentSensitivities: sensitivities.slice(0, 6),
  };
}

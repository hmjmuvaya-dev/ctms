import crypto from 'crypto';
import Decimal from 'decimal.js';
import { DatabaseSync } from 'node:sqlite';
import {
  calculateCommodityNetExposures,
  calculateFourDomainSensitivity,
  CommodityDirection,
  CommodityExposureEntry,
  CommodityExposureLayer,
  FourDomainSensitivityInput,
  SensitivityDomain,
} from '../../lib/financial-engine/commoditySensitivityEngine';
import { convertAmount } from '../../lib/financial-engine/calculations';
import { d, safeDiv, toMoneyString } from '../../lib/financial-engine/decimalUtils';
import { CurrencyCode } from '../../types/ctms';
import { buildCompanyFinancialAnalytics, loadExchangeRates } from './companyContextService';

export function loadCommodityOverview(
  db: DatabaseSync,
  tenantId: string,
  companyIds: string[],
  reportingCurrency: CurrencyCode = 'IDR',
  shockPct = '10'
) {
  const commodities = db
    .prepare(`SELECT * FROM commodity_master WHERE (tenant_id IS NULL OR tenant_id = ?) AND is_active = 1 ORDER BY category, name`)
    .all(tenantId) as Array<Record<string, unknown>>;

  const prices = db
    .prepare(
      `SELECT cp.*, cm.code as commodity_code, cm.name as commodity_name
       FROM commodity_prices cp
       JOIN commodity_master cm ON cm.id = cp.commodity_id
       WHERE cp.tenant_id = ?
       ORDER BY cp.price_date DESC, cp.created_at DESC LIMIT 120`
    )
    .all(tenantId) as Array<Record<string, unknown>>;

  const refPrices: Record<string, { price: string; currency: CurrencyCode; unit: string }> = {};
  for (const p of prices) {
    const cid = String(p.commodity_id);
    if (!refPrices[cid]) {
      refPrices[cid] = {
        price: String(p.price_decimal),
        currency: String(p.currency_code) as CurrencyCode,
        unit: String(p.unit),
      };
    }
  }

  const ph = companyIds.length > 0 ? companyIds.map(() => '?').join(',') : "''";
  const exposureRows =
    companyIds.length > 0
      ? (db
          .prepare(
            `SELECT ce.*, cm.code as commodity_code, cm.name as commodity_name, cm.standard_unit
             FROM commodity_exposures ce
             JOIN commodity_master cm ON cm.id = ce.commodity_id
             WHERE ce.tenant_id = ? AND ce.company_id IN (${ph})
             ORDER BY ce.updated_at DESC`
          )
          .all(tenantId, ...companyIds) as Array<Record<string, unknown>>)
      : [];

  const entries: CommodityExposureEntry[] = exposureRows.map((r) => ({
    id: String(r.id),
    commodityId: String(r.commodity_id),
    commodityCode: String(r.commodity_code),
    commodityName: String(r.commodity_name),
    standardUnit: String(r.standard_unit),
    exposureLayer: String(r.exposure_layer) as CommodityExposureLayer,
    direction: String(r.direction) as CommodityDirection,
    volumeDecimal: String(r.volume_decimal),
    unit: String(r.unit),
    priceAssumptionDecimal: String(r.price_assumption_decimal),
    currencyCode: String(r.currency_code) as CurrencyCode,
    exposurePeriod: String(r.exposure_period),
  }));

  const rates = loadExchangeRates(db, tenantId);
  const summaries = calculateCommodityNetExposures({
    entries,
    referencePricesByCommodityId: refPrices,
    reportingCurrency,
    rates,
    shockPct,
  });

  return { commodities, prices, exposures: exposureRows, summaries };
}

export function createCustomCommodity(params: {
  db: DatabaseSync;
  tenantId: string;
  code: string;
  name: string;
  category: 'ENERGY' | 'METALS' | 'AGRICULTURE' | 'SOFT_COMMODITY' | 'INDUSTRIAL_MATERIAL';
  standardUnit: string;
  defaultCurrency: CurrencyCode;
}) {
  const id = crypto.randomUUID();
  params.db
    .prepare(
      `INSERT INTO commodity_master (id, tenant_id, code, name, category, standard_unit, default_currency, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
    )
    .run(id, params.tenantId, params.code.toUpperCase().trim(), params.name.trim(), params.category, params.standardUnit.trim(), params.defaultCurrency);
  return { id, code: params.code.toUpperCase().trim() };
}

export function recordCommodityPrice(params: {
  db: DatabaseSync;
  tenantId: string;
  commodityId: string;
  priceDate: string;
  priceDecimal: string;
  unit: string;
  currencyCode: CurrencyCode;
  sourceName: string;
}) {
  const prev = params.db
    .prepare(
      `SELECT price_decimal FROM commodity_prices WHERE tenant_id = ? AND commodity_id = ? AND price_date < ? ORDER BY price_date DESC LIMIT 1`
    )
    .get(params.tenantId, params.commodityId, params.priceDate) as { price_decimal: string } | undefined;

  const prevPrice = prev ? prev.price_decimal : null;
  let changePct: string | null = null;
  if (prevPrice && !d(prevPrice).isZero()) {
    changePct = safeDiv(d(params.priceDecimal).minus(d(prevPrice)).times(100), d(prevPrice))?.toFixed(2) ?? null;
  }

  const id = crypto.randomUUID();
  params.db
    .prepare(
      `INSERT INTO commodity_prices (id, tenant_id, commodity_id, price_date, price_decimal, previous_price_decimal, price_change_pct, unit, currency_code, source_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(tenant_id, commodity_id, price_date) DO UPDATE SET
         price_decimal = excluded.price_decimal,
         previous_price_decimal = excluded.previous_price_decimal,
         price_change_pct = excluded.price_change_pct,
         unit = excluded.unit,
         currency_code = excluded.currency_code,
         source_name = excluded.source_name`
    )
    .run(
      id,
      params.tenantId,
      params.commodityId,
      params.priceDate,
      params.priceDecimal,
      prevPrice,
      changePct,
      params.unit,
      params.currencyCode,
      params.sourceName
    );
  return { id, previousPriceDecimal: prevPrice, priceChangePct: changePct };
}

export function createCommodityExposure(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  commodityId: string;
  exposureLayer: CommodityExposureLayer;
  direction: CommodityDirection;
  volumeDecimal: string;
  unit: string;
  priceAssumptionDecimal: string;
  currencyCode: CurrencyCode;
  exposurePeriod: string;
  hedgedRatioPct: string;
  notes?: string;
  actorId: string;
}) {
  const cmd = params.db
    .prepare(`SELECT standard_unit FROM commodity_master WHERE id = ?`)
    .get(params.commodityId) as { standard_unit: string } | undefined;
  if (!cmd) throw new Error('Komoditas tidak ditemukan di master.');
  if (cmd.standard_unit.toUpperCase() !== params.unit.toUpperCase()) {
    throw new Error(`Satuan tidak konsisten: ${params.unit}. Gunakan unit standar komoditas (${cmd.standard_unit}) agar kalkulasi net exposure akurat.`);
  }
  const id = crypto.randomUUID();
  params.db
    .prepare(
      `INSERT INTO commodity_exposures (
         id, tenant_id, company_id, commodity_id, exposure_layer, direction, volume_decimal, unit,
         price_assumption_decimal, currency_code, exposure_period, hedged_ratio_pct, notes, created_by
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      params.tenantId,
      params.companyId,
      params.commodityId,
      params.exposureLayer,
      params.direction,
      params.volumeDecimal,
      cmd.standard_unit,
      params.priceAssumptionDecimal,
      params.currencyCode,
      params.exposurePeriod,
      params.hedgedRatioPct,
      params.notes ?? '',
      params.actorId
    );
  return { id };
}

export function runAndSaveFourDomainSensitivity(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  domain: SensitivityDomain;
  analysisName: string;
  currencyCode: CurrencyCode;
  shockOverrides?: Partial<FourDomainSensitivityInput>;
  actorId: string;
}) {
  const analytics = buildCompanyFinancialAnalytics({
    db: params.db,
    tenantId: params.tenantId,
    companyIds: [params.companyId],
    reportingCurrency: params.currencyCode,
  });
  const rates = loadExchangeRates(params.db, params.tenantId);

  const fxExpRow = params.db
    .prepare(`SELECT COALESCE(SUM(CAST(net_exposure_reporting_decimal AS REAL)), 0) as net_fx FROM fx_exposures WHERE tenant_id = ? AND company_id = ?`)
    .get(params.tenantId, params.companyId) as { net_fx: number };

  const loans = params.db
    .prepare(`SELECT interest_rate_type, outstanding_principal_decimal, currency_code FROM loans WHERE tenant_id = ? AND company_id = ? AND status = 'ACTIVE'`)
    .all(params.tenantId, params.companyId) as Array<Record<string, unknown>>;

  let floatingDebt = new Decimal(0);
  let fixedDebt = new Decimal(0);
  for (const l of loans) {
    const amt = convertAmount(String(l.outstanding_principal_decimal), String(l.currency_code) as CurrencyCode, params.currencyCode, rates);
    if (String(l.interest_rate_type) === 'FLOATING') floatingDebt = floatingDebt.plus(amt);
    else fixedDebt = fixedDebt.plus(amt);
  }
  if (floatingDebt.isZero() && fixedDebt.isZero() && d(analytics.treasury.totalDebtOutstanding).greaterThan(0)) {
    floatingDebt = d(analytics.treasury.totalDebtOutstanding).times('0.5');
    fixedDebt = d(analytics.treasury.totalDebtOutstanding).times('0.5');
  }

  const cmdOverview = loadCommodityOverview(params.db, params.tenantId, [params.companyId], params.currencyCode);
  let cmdPurVal = new Decimal(0);
  let cmdSalVal = new Decimal(0);
  for (const s of cmdOverview.summaries) {
    const val = d(s.netExposureValueReporting);
    if (val.isNegative()) cmdPurVal = cmdPurVal.plus(val.abs());
    else cmdSalVal = cmdSalVal.plus(val);
  }

  const stmt = analytics.statement;
  const revAnnual = stmt ? convertAmount(stmt.revenue, stmt.currencyCode, params.currencyCode, rates).times(12) : new Decimal('0');
  const opexAnnual = stmt ? convertAmount(stmt.opex, stmt.currencyCode, params.currencyCode, rates).times(12) : new Decimal('0');
  const cogsAnnual = stmt ? convertAmount(stmt.cogs, stmt.currencyCode, params.currencyCode, rates).times(12) : new Decimal('0');
  const laborAnnual = stmt?.laborExpense
    ? convertAmount(stmt.laborExpense, stmt.currencyCode, params.currencyCode, rates).times(12)
    : opexAnnual.times('0.45');

  const input: FourDomainSensitivityInput = {
    domain: params.domain,
    analysisName: params.analysisName,
    currencyCode: params.currencyCode,
    baseCurrency: params.currencyCode,
    transactionCurrency: params.shockOverrides?.transactionCurrency ?? 'USD',
    netFxExposureDecimal: params.shockOverrides?.netFxExposureDecimal ?? toMoneyString(fxExpRow.net_fx ?? 0),
    fxMovementPct: params.shockOverrides?.fxMovementPct ?? '8',
    floatingDebtDecimal: params.shockOverrides?.floatingDebtDecimal ?? toMoneyString(floatingDebt),
    fixedDebtDecimal: params.shockOverrides?.fixedDebtDecimal ?? toMoneyString(fixedDebt),
    rateShockBps: params.shockOverrides?.rateShockBps ?? '150',
    currentAnnualDebtServiceDecimal: analytics.treasury.annualizedInterestExpense,
    commodityPurchaseValueDecimal: params.shockOverrides?.commodityPurchaseValueDecimal ?? toMoneyString(cmdPurVal),
    commoditySalesValueDecimal: params.shockOverrides?.commoditySalesValueDecimal ?? toMoneyString(cmdSalVal),
    commodityPriceChangePct: params.shockOverrides?.commodityPriceChangePct ?? '12',
    annualRevenueDecimal: params.shockOverrides?.annualRevenueDecimal ?? toMoneyString(revAnnual),
    operatingExpenseDecimal: params.shockOverrides?.operatingExpenseDecimal ?? toMoneyString(opexAnnual.times('0.55')),
    laborCostDecimal: params.shockOverrides?.laborCostDecimal ?? toMoneyString(laborAnnual),
    procurementCostDecimal: params.shockOverrides?.procurementCostDecimal ?? toMoneyString(cogsAnnual),
    inflationShockPct: params.shockOverrides?.inflationShockPct ?? '4.5',
    sellingPricePassThroughPct: params.shockOverrides?.sellingPricePassThroughPct ?? '40',
  };

  const result = calculateFourDomainSensitivity(input);
  const id = crypto.randomUUID();
  params.db
    .prepare(
      `INSERT INTO sensitivity_analyses (
         id, tenant_id, company_id, domain, analysis_name, currency_code,
         baseline_json, shock_assumption_json, methodology_note,
         affected_exposure_decimal, estimated_impact_decimal, confidence_level,
         limitations_text, scenario_comparison_json, created_by
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      params.tenantId,
      params.companyId,
      result.domain,
      result.analysisName,
      result.currencyCode,
      JSON.stringify(result.baseline),
      JSON.stringify(result.shockAssumption),
      result.methodologyNote,
      result.affectedExposureDecimal,
      result.estimatedFinancialImpactDecimal,
      result.confidenceLevel,
      result.limitationsText,
      JSON.stringify(result.scenarioComparison),
      params.actorId
    );

  return { id, ...result };
}

export function listSensitivityAnalyses(db: DatabaseSync, tenantId: string, companyIds: string[]) {
  if (companyIds.length === 0) return [];
  const ph = companyIds.map(() => '?').join(',');
  return db
    .prepare(`SELECT * FROM sensitivity_analyses WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY created_at DESC LIMIT 40`)
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;
}

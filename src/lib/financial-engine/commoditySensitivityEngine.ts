import Decimal from 'decimal.js';
import { convertAmount } from './calculations';
import { d, safeDiv, toMoneyString } from './decimalUtils';
import { CurrencyCode, ExchangeRate } from '../../types/ctms';

export type CommodityExposureLayer = 'PHYSICAL' | 'CONTRACTED' | 'FORECAST' | 'HEDGED';
export type CommodityDirection = 'PURCHASE' | 'SALES' | 'INVENTORY';

export interface CommodityExposureEntry {
  id: string;
  commodityId: string;
  commodityCode: string;
  commodityName: string;
  standardUnit: string;
  exposureLayer: CommodityExposureLayer;
  direction: CommodityDirection;
  volumeDecimal: string;
  unit: string;
  priceAssumptionDecimal: string;
  currencyCode: CurrencyCode;
  exposurePeriod: string;
}

export interface CommodityExposureSummary {
  commodityId: string;
  commodityCode: string;
  commodityName: string;
  unit: string;
  reportingCurrency: CurrencyCode;
  physicalPurchaseVol: string;
  physicalSalesVol: string;
  physicalInventoryVol: string;
  contractedPurchaseVol: string;
  contractedSalesVol: string;
  forecastPurchaseVol: string;
  forecastSalesVol: string;
  hedgedVol: string;
  grossCommercialNetVol: string;
  netExposureVol: string;
  netDirection: 'NET_BUYER' | 'NET_SELLER' | 'BALANCED';
  referencePricePerUnit: string;
  netExposureValueReporting: string;
  hedgeCoveragePct: string | null;
  sensitivityPlus10Pct: string;
  sensitivityMinus10Pct: string;
  customSensitivityImpact: string;
  customShockPct: string;
  doubleCountingPreventedNote: string;
}

export function calculateCommodityNetExposures(params: {
  entries: CommodityExposureEntry[];
  referencePricesByCommodityId: Record<string, { price: string; currency: CurrencyCode; unit: string }>;
  reportingCurrency: CurrencyCode;
  rates: ExchangeRate[];
  shockPct?: string;
}): CommodityExposureSummary[] {
  const shock = d(params.shockPct ?? '10');
  const byCommodity = new Map<string, CommodityExposureEntry[]>();
  for (const e of params.entries) {
    const arr = byCommodity.get(e.commodityId) ?? [];
    arr.push(e);
    byCommodity.set(e.commodityId, arr);
  }

  const summaries: CommodityExposureSummary[] = [];

  for (const [commodityId, items] of byCommodity.entries()) {
    const first = items[0];
    const unit = first.standardUnit || first.unit;
    const ref = params.referencePricesByCommodityId[commodityId];
    const refPriceConv = ref
      ? convertAmount(ref.price, ref.currency, params.reportingCurrency, params.rates)
      : convertAmount(first.priceAssumptionDecimal, first.currencyCode, params.reportingCurrency, params.rates);

    let physPur = new Decimal(0);
    let physSal = new Decimal(0);
    let physInv = new Decimal(0);
    let contPur = new Decimal(0);
    let contSal = new Decimal(0);
    let fcPur = new Decimal(0);
    let fcSal = new Decimal(0);
    let hedgedTotal = new Decimal(0);

    for (const item of items) {
      if (item.unit && item.unit !== unit) {
        // Skip mismatched unit from blind summation rather than summing inconsistent units
        continue;
      }
      const vol = d(item.volumeDecimal);
      if (item.exposureLayer === 'PHYSICAL') {
        if (item.direction === 'PURCHASE') physPur = physPur.plus(vol);
        else if (item.direction === 'SALES') physSal = physSal.plus(vol);
        else physInv = physInv.plus(vol);
      } else if (item.exposureLayer === 'CONTRACTED') {
        if (item.direction === 'PURCHASE') contPur = contPur.plus(vol);
        else if (item.direction === 'SALES') contSal = contSal.plus(vol);
      } else if (item.exposureLayer === 'FORECAST') {
        if (item.direction === 'PURCHASE') fcPur = fcPur.plus(vol);
        else if (item.direction === 'SALES') fcSal = fcSal.plus(vol);
      } else if (item.exposureLayer === 'HEDGED') {
        // Hedged offset reduces open directional position
        hedgedTotal = hedgedTotal.plus(vol);
      }
    }

    // NON-OVERLAPPING RULE (§4.6):
    // Committed baseline = max(PHYSICAL, CONTRACTED) for each side (never blind sum of physical + contracted + forecast).
    // If physical inventory exists, it offsets purchase needs / adds to sellable supply.
    const purchaseCommitted = Decimal.max(physPur, contPur);
    const salesCommitted = Decimal.max(physSal, contSal);
    // Incremental uncommitted forecast = max(0, forecast - committed)
    const purchaseIncrementalFc = Decimal.max(new Decimal(0), fcPur.minus(purchaseCommitted));
    const salesIncrementalFc = Decimal.max(new Decimal(0), fcSal.minus(salesCommitted));

    const totalPurchaseSide = purchaseCommitted.plus(purchaseIncrementalFc).minus(physInv);
    const totalSalesSide = salesCommitted.plus(salesIncrementalFc);

    // Directional convention: + = Net Seller / Long Commodity, - = Net Buyer / Short Commodity
    const grossCommercialNetVol = totalSalesSide.minus(totalPurchaseSide);
    const absGross = grossCommercialNetVol.abs();
    const absAfterHedge = Decimal.max(new Decimal(0), absGross.minus(hedgedTotal));
    const netVol = grossCommercialNetVol.isNegative() ? absAfterHedge.negated() : absAfterHedge;

    const netDirection: CommodityExposureSummary['netDirection'] = netVol.isZero()
      ? 'BALANCED'
      : netVol.isNegative()
        ? 'NET_BUYER'
        : 'NET_SELLER';

    const netVal = netVol.times(refPriceConv);
    const hedgeCoverage = safeDiv(hedgedTotal.times(100), absGross);
    const sensPlus10 = netVal.times('0.10'); // For net buyer (negative), price up = negative margin impact; for net seller (positive), price up = positive revenue impact
    const sensMinus10 = netVal.times('-0.10');
    const customSens = netVal.times(shock.dividedBy(100));

    summaries.push({
      commodityId,
      commodityCode: first.commodityCode,
      commodityName: first.commodityName,
      unit,
      reportingCurrency: params.reportingCurrency,
      physicalPurchaseVol: physPur.toFixed(2),
      physicalSalesVol: physSal.toFixed(2),
      physicalInventoryVol: physInv.toFixed(2),
      contractedPurchaseVol: contPur.toFixed(2),
      contractedSalesVol: contSal.toFixed(2),
      forecastPurchaseVol: fcPur.toFixed(2),
      forecastSalesVol: fcSal.toFixed(2),
      hedgedVol: hedgedTotal.toFixed(2),
      grossCommercialNetVol: grossCommercialNetVol.toFixed(2),
      netExposureVol: netVol.toFixed(2),
      netDirection,
      referencePricePerUnit: toMoneyString(refPriceConv),
      netExposureValueReporting: toMoneyString(netVal),
      hedgeCoveragePct: hedgeCoverage ? Decimal.min(new Decimal(100), hedgeCoverage).toFixed(2) : null,
      sensitivityPlus10Pct: toMoneyString(sensPlus10),
      sensitivityMinus10Pct: toMoneyString(sensMinus10),
      customSensitivityImpact: toMoneyString(customSens),
      customShockPct: shock.toFixed(2),
      doubleCountingPreventedNote:
        'Eksposur Physical, Contracted, Forecast, dan Hedged dipisahkan. Committed = MAX(Physical, Contracted) + selisih Forecast di atas Committed - Inventory, lalu dikurangi Hedged tanpa penjumlahan ganda.',
    });
  }

  return summaries;
}

export type SensitivityDomain = 'FX' | 'INTEREST_RATE' | 'COMMODITY' | 'INFLATION';

export interface FourDomainSensitivityInput {
  domain: SensitivityDomain;
  analysisName: string;
  currencyCode: CurrencyCode;
  // FX
  baseCurrency?: CurrencyCode;
  transactionCurrency?: CurrencyCode;
  netFxExposureDecimal?: string;
  fxMovementPct?: string;
  // Interest rate
  floatingDebtDecimal?: string;
  fixedDebtDecimal?: string;
  rateShockBps?: string;
  currentAnnualDebtServiceDecimal?: string;
  // Commodity
  commodityPurchaseValueDecimal?: string;
  commoditySalesValueDecimal?: string;
  commodityPriceChangePct?: string;
  annualRevenueDecimal?: string;
  // Inflation
  operatingExpenseDecimal?: string;
  laborCostDecimal?: string;
  procurementCostDecimal?: string;
  inflationShockPct?: string;
  sellingPricePassThroughPct?: string;
}

export interface FourDomainSensitivityResult {
  domain: SensitivityDomain;
  analysisName: string;
  currencyCode: CurrencyCode;
  classification: 'ESTIMATE_ONLY';
  baseline: Record<string, string>;
  shockAssumption: Record<string, string>;
  methodologyNote: string;
  affectedExposureDecimal: string;
  estimatedFinancialImpactDecimal: string;
  secondaryImpactLabel: string;
  secondaryImpactDecimal: string;
  scenarioComparison: Array<{
    stepLabel: string;
    shockValue: string;
    estimatedImpact: string;
    marginOrCashNote: string;
  }>;
  confidenceLevel: 'HIGH' | 'MEDIUM' | 'LOW';
  limitationsText: string;
}

export function calculateFourDomainSensitivity(input: FourDomainSensitivityInput): FourDomainSensitivityResult {
  if (input.domain === 'FX') {
    const exp = d(input.netFxExposureDecimal ?? '0');
    const movePct = d(input.fxMovementPct ?? '5');
    const fxGainLoss = exp.times(movePct.dividedBy(100));
    const steps = [-10, -5, 0, 5, 10].map((s) => ({
      stepLabel: `${s >= 0 ? '+' : ''}${s}% Kurs`,
      shockValue: `${s}%`,
      estimatedImpact: toMoneyString(exp.times(s).dividedBy(100)),
      marginOrCashNote: s === 0 ? 'Baseline kurs saat ini' : 'Estimasi translasi & arus kas valas',
    }));
    return {
      domain: 'FX',
      analysisName: input.analysisName,
      currencyCode: input.currencyCode,
      classification: 'ESTIMATE_ONLY',
      baseline: {
        baseCurrency: input.baseCurrency ?? input.currencyCode,
        transactionCurrency: input.transactionCurrency ?? 'USD',
        netFxExposure: toMoneyString(exp),
      },
      shockAssumption: { exchangeRateMovementPct: `${movePct.toFixed(2)}%` },
      methodologyNote: 'ESTIMASI (Bukan Aktual): Dampak FX = Net FX Exposure (Aset Valas - Liabilitas Valas) × Perubahan Kurs %.',
      affectedExposureDecimal: toMoneyString(exp),
      estimatedFinancialImpactDecimal: toMoneyString(fxGainLoss),
      secondaryImpactLabel: 'Dampak Arus Kas Tahunan (Estimasi)',
      secondaryImpactDecimal: toMoneyString(fxGainLoss),
      scenarioComparison: steps,
      confidenceLevel: exp.isZero() ? 'LOW' : 'HIGH',
      limitationsText: 'Belum memperhitungkan dinamika lindung nilai opsi non-linear maupun timing selisih kurs realisasi.',
    };
  }

  if (input.domain === 'INTEREST_RATE') {
    const floating = d(input.floatingDebtDecimal ?? '0');
    const fixed = d(input.fixedDebtDecimal ?? '0');
    const bps = d(input.rateShockBps ?? '100');
    const baseDebtService = d(input.currentAnnualDebtServiceDecimal ?? '0');
    const extraInterest = floating.times(bps.dividedBy(10000));
    const newDebtService = baseDebtService.plus(extraInterest);
    const steps = [-100, -50, 0, 100, 200].map((b) => ({
      stepLabel: `${b >= 0 ? '+' : ''}${b} bps`,
      shockValue: `${b} bps`,
      estimatedImpact: toMoneyString(floating.times(b).dividedBy(10000).negated()),
      marginOrCashNote: 'Dampak beban bunga tahunan (hanya porsi utang floating)',
    }));
    return {
      domain: 'INTEREST_RATE',
      analysisName: input.analysisName,
      currencyCode: input.currencyCode,
      classification: 'ESTIMATE_ONLY',
      baseline: {
        floatingRateDebt: toMoneyString(floating),
        fixedRateDebt: toMoneyString(fixed),
        currentAnnualDebtService: toMoneyString(baseDebtService),
      },
      shockAssumption: { interestRateShockBps: `${bps.toFixed(0)} bps` },
      methodologyNote: 'ESTIMASI (Bukan Aktual): Hanya utang suku bunga mengambang (Floating Debt) yang terdampak pada reset bunga berikutnya.',
      affectedExposureDecimal: toMoneyString(floating),
      estimatedFinancialImpactDecimal: toMoneyString(extraInterest.negated()),
      secondaryImpactLabel: 'Proyeksi Total Debt Service Tahunan',
      secondaryImpactDecimal: toMoneyString(newDebtService),
      scenarioComparison: steps,
      confidenceLevel: floating.plus(fixed).isZero() ? 'LOW' : 'HIGH',
      limitationsText: 'Utang suku bunga tetap (Fixed Debt) diasumsikan terlindungi hingga jatuh tempo atau tanggal reset berikutnya.',
    };
  }

  if (input.domain === 'COMMODITY') {
    const purVal = d(input.commodityPurchaseValueDecimal ?? '0');
    const salVal = d(input.commoditySalesValueDecimal ?? '0');
    const movePct = d(input.commodityPriceChangePct ?? '10');
    const costImpact = purVal.times(movePct.dividedBy(100));
    const revImpact = salVal.times(movePct.dividedBy(100));
    const netMarginImpact = revImpact.minus(costImpact);
    const steps = [-15, -10, 0, 10, 20].map((s) => ({
      stepLabel: `${s >= 0 ? '+' : ''}${s}% Harga`,
      shockValue: `${s}%`,
      estimatedImpact: toMoneyString(salVal.minus(purVal).times(s).dividedBy(100)),
      marginOrCashNote: 'Dampak bersih Revenue - Cost komoditas',
    }));
    return {
      domain: 'COMMODITY',
      analysisName: input.analysisName,
      currencyCode: input.currencyCode,
      classification: 'ESTIMATE_ONLY',
      baseline: {
        purchaseExposureValue: toMoneyString(purVal),
        salesExposureValue: toMoneyString(salVal),
      },
      shockAssumption: { commodityPriceMovementPct: `${movePct.toFixed(2)}%` },
      methodologyNote: 'ESTIMASI (Bukan Aktual): Dampak Margin Komoditas = (Eksposur Penjualan - Eksposur Pembelian) × % Pergerakan Harga.',
      affectedExposureDecimal: toMoneyString(salVal.minus(purVal).abs()),
      estimatedFinancialImpactDecimal: toMoneyString(netMarginImpact),
      secondaryImpactLabel: 'Estimasi Perubahan Biaya Bahan Baku',
      secondaryImpactDecimal: toMoneyString(costImpact),
      scenarioComparison: steps,
      confidenceLevel: purVal.plus(salVal).isZero() ? 'LOW' : 'MEDIUM',
      limitationsText: 'Mengasumsikan korelasi harga spot penuh tanpa penundaan penyesuaian kontrak offtaker.',
    };
  }

  // INFLATION
  const opex = d(input.operatingExpenseDecimal ?? '0');
  const labor = d(input.laborCostDecimal ?? '0');
  const procurement = d(input.procurementCostDecimal ?? '0');
  const rev = d(input.annualRevenueDecimal ?? '0');
  const infPct = d(input.inflationShockPct ?? '4.5');
  const passThrough = d(input.sellingPricePassThroughPct ?? '40').dividedBy(100);
  const affectedCostBase = opex.plus(labor).plus(procurement);
  const costIncrease = affectedCostBase.times(infPct.dividedBy(100));
  const revOffset = rev.times(infPct.dividedBy(100)).times(passThrough);
  const netMarginImpact = revOffset.minus(costIncrease);
  const steps = [2, 4, 6, 8, 10].map((inf) => ({
    stepLabel: `Inflasi ${inf}%`,
    shockValue: `${inf}%`,
    estimatedImpact: toMoneyString(
      rev.times(inf).dividedBy(100).times(passThrough).minus(affectedCostBase.times(inf).dividedBy(100))
    ),
    marginOrCashNote: `Dengan asumsi pass-through harga jual ${passThrough.times(100).toFixed(0)}%`,
  }));

  return {
    domain: 'INFLATION',
    analysisName: input.analysisName,
    currencyCode: input.currencyCode,
    classification: 'ESTIMATE_ONLY',
    baseline: {
      operatingExpense: toMoneyString(opex),
      laborCost: toMoneyString(labor),
      procurementCost: toMoneyString(procurement),
    },
    shockAssumption: {
      inflationShockPct: `${infPct.toFixed(2)}%`,
      sellingPricePassThroughPct: `${passThrough.times(100).toFixed(0)}%`,
    },
    methodologyNote: 'ESTIMASI (Bukan Aktual): Dampak Margin = (Pass-Through Pendapatan) - (Kenaikan Biaya OPEX, Tenaga Kerja, & Pengadaan akibat Inflasi).',
    affectedExposureDecimal: toMoneyString(affectedCostBase),
    estimatedFinancialImpactDecimal: toMoneyString(netMarginImpact),
    secondaryImpactLabel: 'Estimasi Kenaikan Total Biaya Operasional',
    secondaryImpactDecimal: toMoneyString(costIncrease),
    scenarioComparison: steps,
    confidenceLevel: affectedCostBase.isZero() ? 'LOW' : 'MEDIUM',
    limitationsText: 'Daya serap pasar terhadap kenaikan harga jual (elasticity of demand) bervariasi antar segmen pelanggan.',
  };
}

export function evaluateMacroConfidenceAndCompleteness(params: {
  hasOfficialSource: boolean;
  hasExposureData: boolean;
  isStaleData: boolean;
  hasHistoricalSeries: boolean;
}): {
  confidenceScore: number;
  dataCompletenessStatus: 'COMPLETE' | 'PARTIAL' | 'INSUFFICIENT';
  confidenceLabel: 'HIGH' | 'MEDIUM' | 'LOW';
  explanation: string;
} {
  let score = 40;
  if (params.hasOfficialSource) score += 25;
  if (params.hasExposureData) score += 20;
  if (params.hasHistoricalSeries) score += 15;
  if (params.isStaleData) score -= 25;
  const clamped = Math.max(0, Math.min(100, score));
  const completeness: 'COMPLETE' | 'PARTIAL' | 'INSUFFICIENT' =
    params.hasOfficialSource && params.hasExposureData && !params.isStaleData
      ? 'COMPLETE'
      : params.hasOfficialSource || params.hasExposureData
        ? 'PARTIAL'
        : 'INSUFFICIENT';
  const label: 'HIGH' | 'MEDIUM' | 'LOW' = clamped >= 75 ? 'HIGH' : clamped >= 50 ? 'MEDIUM' : 'LOW';
  const explanation =
    completeness === 'COMPLETE'
      ? 'Data sumber resmi mutakhir dan basis eksposur perusahaan tersedia lengkap.'
      : completeness === 'PARTIAL'
        ? 'Sebagian data eksposur perusahaan atau pembaruan terbaru belum lengkap; tidak diasumsikan nol risiko.'
        : 'Data pendukung minim; lengkapi eksposur perusahaan dan sinkronisasi sumber resmi.';
  return { confidenceScore: clamped, dataCompletenessStatus: completeness, confidenceLabel: label, explanation };
}

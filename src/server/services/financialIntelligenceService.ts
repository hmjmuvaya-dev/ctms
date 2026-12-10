import crypto from 'crypto';
import Decimal from 'decimal.js';
import { DatabaseSync } from 'node:sqlite';
import { convertAmount } from '../../lib/financial-engine/calculations';
import { d, formatCurrencyDisplay, toMoneyString } from '../../lib/financial-engine/decimalUtils';
import { FORMULA_REGISTRY } from '../../lib/financial-engine/registry';
import { CurrencyCode } from '../../types/ctms';
import { getAiServiceStatus } from './aiAnalystService';

export type DecisionStatus =
  | 'DRAFT'
  | 'PROPOSED'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'DEFERRED'
  | 'REJECTED'
  | 'IMPLEMENTED';

export const DECISION_ALLOWED_TRANSITIONS: Record<DecisionStatus, DecisionStatus[]> = {
  DRAFT: ['PROPOSED'],
  PROPOSED: ['UNDER_REVIEW', 'DEFERRED', 'REJECTED'],
  UNDER_REVIEW: ['APPROVED', 'DEFERRED', 'REJECTED', 'PROPOSED'],
  APPROVED: ['IMPLEMENTED', 'DEFERRED'],
  DEFERRED: ['PROPOSED', 'REJECTED'],
  REJECTED: ['DRAFT'],
  IMPLEMENTED: [],
};

/**
 * Weighted prioritization framework per Master Prompt Part 20:
 * Business impact 25%, Financial risk reduction 20%, User value 20%,
 * Security & governance 15%, Technical feasibility 10%, Implementation cost efficiency 10%.
 */
export function computeWeightedPriorityScore(scores: {
  businessImpact: number;
  riskReduction: number;
  userValue: number;
  securityGovernance: number;
  technicalFeasibility: number;
  costEfficiency: number;
}): { weightedScore: string; suggestedPriority: 'P0' | 'P1' | 'P2' | 'P3' | 'P4' } {
  const clamp = (v: number) => Math.max(0, Math.min(100, Number.isFinite(v) ? v : 0));
  const total = new Decimal(clamp(scores.businessImpact))
    .times('0.25')
    .plus(new Decimal(clamp(scores.riskReduction)).times('0.20'))
    .plus(new Decimal(clamp(scores.userValue)).times('0.20'))
    .plus(new Decimal(clamp(scores.securityGovernance)).times('0.15'))
    .plus(new Decimal(clamp(scores.technicalFeasibility)).times('0.10'))
    .plus(new Decimal(clamp(scores.costEfficiency)).times('0.10'));

  const n = total.toNumber();
  const suggestedPriority: 'P0' | 'P1' | 'P2' | 'P3' | 'P4' =
    n >= 88 ? 'P0' : n >= 75 ? 'P1' : n >= 58 ? 'P2' : n >= 40 ? 'P3' : 'P4';

  return { weightedScore: total.toFixed(2), suggestedPriority };
}

export interface FormulaLabSpec {
  id: string;
  name: string;
  version: string;
  category: string;
  mathematicalFormula: string;
  description: string;
  outputUnit: string;
  roundingPolicy: string;
  zeroDenominatorHandling: string;
  assumptionsAndLimitations: string;
  dependencies: string[];
  interactiveFields: Array<{ key: string; label: string; defaultValue: string; unitHint?: string }>;
  isInteractiveSupported: boolean;
}

const FORMULA_DEPENDENCIES: Record<string, string[]> = {
  AVAILABLE_CASH: ['TOTAL_CASH'],
  EXCESS_CASH: ['AVAILABLE_CASH'],
  CASH_POSITION_GAP: ['AVAILABLE_CASH'],
  NET_CASH_FLOW: ['OCF_DIRECT'],
  LIQUIDITY_RUNWAY: ['AVAILABLE_CASH', 'NET_CASH_FLOW'],
  WORKING_CAPITAL_REQUIREMENT: ['WORKING_CAPITAL_CYCLE'],
  FINANCIAL_HEALTH_SCORE: ['LIQUIDITY_RUNWAY', 'PROFITABILITY_RATIOS', 'DEBT_METRICS', 'WORKING_CAPITAL_CYCLE'],
  FINANCIAL_HEALTH_SCORE_V2: ['COMPREHENSIVE_RATIOS_16', 'WORKING_CAPITAL_CYCLE', 'NET_CASH_FLOW'],
  THIRTEEN_WEEK_FORECAST: ['AVAILABLE_CASH', 'COLLECTION_FORECAST', 'AR_AP_AGING'],
};

const INTERACTIVE_FIELDS: Record<string, Array<{ key: string; label: string; defaultValue: string; unitHint?: string }>> = {
  TOTAL_CASH: [
    { key: 'cashOnHand', label: 'Kas di Tangan', defaultValue: '250000000', unitHint: 'IDR' },
    { key: 'bankBalance', label: 'Saldo Rekening Bank', defaultValue: '18750000000', unitHint: 'IDR' },
  ],
  AVAILABLE_CASH: [
    { key: 'totalCash', label: 'Total Kas', defaultValue: '19000000000', unitHint: 'IDR' },
    { key: 'restrictedCash', label: 'Kas Terbatas (Escrow)', defaultValue: '1500000000', unitHint: 'IDR' },
    { key: 'blockedCash', label: 'Kas Diblokir', defaultValue: '500000000', unitHint: 'IDR' },
  ],
  EXCESS_CASH: [
    { key: 'availableCash', label: 'Kas Tersedia', defaultValue: '17000000000', unitHint: 'IDR' },
    { key: 'minimumOperatingCash', label: 'Kas Minimum Operasional', defaultValue: '5000000000', unitHint: 'IDR' },
  ],
  CASH_POSITION_GAP: [
    { key: 'availableCash', label: 'Kas Tersedia', defaultValue: '12000000000', unitHint: 'IDR' },
    { key: 'requiredLiquidity', label: 'Kebutuhan Likuiditas', defaultValue: '14500000000', unitHint: 'IDR' },
  ],
  NET_CASH_FLOW: [
    { key: 'beginningCash', label: 'Kas Awal', defaultValue: '15000000000', unitHint: 'IDR' },
    { key: 'totalCashInflow', label: 'Total Kas Masuk', defaultValue: '8400000000', unitHint: 'IDR' },
    { key: 'totalCashOutflow', label: 'Total Kas Keluar', defaultValue: '6900000000', unitHint: 'IDR' },
  ],
  OCF_DIRECT: [
    { key: 'operatingCashReceipts', label: 'Penerimaan Kas Operasi', defaultValue: '12500000000', unitHint: 'IDR' },
    { key: 'operatingCashPayments', label: 'Pengeluaran Kas Operasi', defaultValue: '9800000000', unitHint: 'IDR' },
  ],
  OCF_INDIRECT: [
    { key: 'netIncome', label: 'Laba Bersih', defaultValue: '2400000000', unitHint: 'IDR' },
    { key: 'nonCashExpenses', label: 'Beban Non-Kas (D&A)', defaultValue: '650000000', unitHint: 'IDR' },
    { key: 'nonCashGains', label: 'Keuntungan Non-Kas', defaultValue: '120000000', unitHint: 'IDR' },
    { key: 'changeInOperatingWorkingCapital', label: 'Perubahan Modal Kerja Operasi (+naik)', defaultValue: '230000000', unitHint: 'IDR' },
  ],
  WORKING_CAPITAL_CYCLE: [
    { key: 'avgReceivables', label: 'Rata-rata Piutang (AR)', defaultValue: '6200000000', unitHint: 'IDR' },
    { key: 'creditSales', label: 'Penjualan Kredit Periode', defaultValue: '48000000000', unitHint: 'IDR' },
    { key: 'avgInventory', label: 'Rata-rata Persediaan', defaultValue: '4100000000', unitHint: 'IDR' },
    { key: 'cogs', label: 'HPP (COGS)', defaultValue: '31000000000', unitHint: 'IDR' },
    { key: 'avgPayables', label: 'Rata-rata Utang Usaha (AP)', defaultValue: '3800000000', unitHint: 'IDR' },
    { key: 'creditPurchases', label: 'Pembelian Kredit Periode', defaultValue: '29500000000', unitHint: 'IDR' },
    { key: 'days', label: 'Jumlah Hari Periode', defaultValue: '365', unitHint: 'Hari' },
  ],
  NET_WORKING_CAPITAL: [
    { key: 'currentAssets', label: 'Aset Lancar', defaultValue: '28000000000', unitHint: 'IDR' },
    { key: 'currentLiabilities', label: 'Liabilitas Jangka Pendek', defaultValue: '16500000000', unitHint: 'IDR' },
    { key: 'tradeReceivables', label: 'Piutang Usaha', defaultValue: '6200000000', unitHint: 'IDR' },
    { key: 'inventory', label: 'Persediaan', defaultValue: '4100000000', unitHint: 'IDR' },
    { key: 'tradePayables', label: 'Utang Usaha', defaultValue: '3800000000', unitHint: 'IDR' },
  ],
  TREASURY_INTEREST: [
    { key: 'principal', label: 'Pokok Pinjaman / Deposito', defaultValue: '10000000000', unitHint: 'IDR' },
    { key: 'annualInterestRatePct', label: 'Suku Bunga Tahunan (%)', defaultValue: '8.25', unitHint: '%' },
    { key: 'days', label: 'Jumlah Hari', defaultValue: '90', unitHint: 'Hari' },
    { key: 'dayCountBasis', label: 'Basis Hari (360 / 365)', defaultValue: '365', unitHint: 'Hari' },
  ],
  DEPOSIT_COMPOUND_MATURITY: [
    { key: 'principal', label: 'Pokok Deposito', defaultValue: '5000000000', unitHint: 'IDR' },
    { key: 'annualRatePct', label: 'Bunga Tahunan (%)', defaultValue: '5.50', unitHint: '%' },
    { key: 'days', label: 'Tenor (Hari)', defaultValue: '180', unitHint: 'Hari' },
    { key: 'dayCountBasis', label: 'Basis Hari (360/365)', defaultValue: '365', unitHint: 'Hari' },
    { key: 'taxRatePct', label: 'Pajak Bunga Deposito (%)', defaultValue: '20', unitHint: '%' },
  ],
  PROFITABILITY_RATIOS: [
    { key: 'revenue', label: 'Pendapatan', defaultValue: '50000000000', unitHint: 'IDR' },
    { key: 'cogs', label: 'HPP (COGS)', defaultValue: '31000000000', unitHint: 'IDR' },
    { key: 'ebit', label: 'EBIT', defaultValue: '7500000000', unitHint: 'IDR' },
    { key: 'depreciation', label: 'Depresiasi', defaultValue: '1200000000', unitHint: 'IDR' },
    { key: 'amortization', label: 'Amortisasi', defaultValue: '300000000', unitHint: 'IDR' },
    { key: 'netIncome', label: 'Laba Bersih', defaultValue: '5100000000', unitHint: 'IDR' },
    { key: 'ocf', label: 'Arus Kas Operasi (OCF)', defaultValue: '6400000000', unitHint: 'IDR' },
    { key: 'capex', label: 'Capex', defaultValue: '2100000000', unitHint: 'IDR' },
  ],
  LIQUIDITY_RUNWAY: [
    { key: 'currentAssets', label: 'Aset Lancar', defaultValue: '28000000000', unitHint: 'IDR' },
    { key: 'inventory', label: 'Persediaan', defaultValue: '4100000000', unitHint: 'IDR' },
    { key: 'prepaidExpenses', label: 'Biaya Dibayar Dimuka', defaultValue: '900000000', unitHint: 'IDR' },
    { key: 'cashAndEquivalents', label: 'Kas & Setara Kas', defaultValue: '17000000000', unitHint: 'IDR' },
    { key: 'currentLiabilities', label: 'Liabilitas Jangka Pendek', defaultValue: '14000000000', unitHint: 'IDR' },
    { key: 'availableCash', label: 'Kas Tersedia', defaultValue: '17000000000', unitHint: 'IDR' },
    { key: 'avgMonthlyNetBurn', label: 'Rata-rata Burn Kas Bulanan (+defisit)', defaultValue: '1250000000', unitHint: 'IDR' },
  ],
  BUDGET_VARIANCE: [
    { key: 'actual', label: 'Realisasi (Actual)', defaultValue: '4650000000', unitHint: 'IDR' },
    { key: 'budget', label: 'Anggaran (Budget)', defaultValue: '4200000000', unitHint: 'IDR' },
  ],
  FX_EXPOSURE: [
    { key: 'foreignAssets', label: 'Aset Valas', defaultValue: '2500000', unitHint: 'Valas' },
    { key: 'foreignLiabilities', label: 'Liabilitas Valas', defaultValue: '1850000', unitHint: 'Valas' },
    { key: 'exchangeRateChange', label: 'Perubahan Kurs (IDR per unit valas)', defaultValue: '450', unitHint: 'IDR' },
  ],
  BREAK_EVEN: [
    { key: 'fixedCost', label: 'Biaya Tetap', defaultValue: '3600000000', unitHint: 'IDR' },
    { key: 'sellingPricePerUnit', label: 'Harga Jual / Unit', defaultValue: '250000', unitHint: 'IDR' },
    { key: 'variableCostPerUnit', label: 'Biaya Variabel / Unit', defaultValue: '150000', unitHint: 'IDR' },
  ],
  COLLECTION_FORECAST: [
    { key: 'outstandingAmount', label: 'Saldo Invoice Terbuka', defaultValue: '1850000000', unitHint: 'IDR' },
    { key: 'collectionProbability', label: 'Probabilitas Tertagih (0–1)', defaultValue: '0.88', unitHint: 'Rasio' },
    { key: 'manualAdjustment', label: 'Penyesuaian Manual', defaultValue: '-50000000', unitHint: 'IDR' },
  ],
  WORKING_CAPITAL_REQUIREMENT: [
    { key: 'projectedSales', label: 'Proyeksi Penjualan', defaultValue: '60000000000', unitHint: 'IDR' },
    { key: 'projectedCogs', label: 'Proyeksi HPP (COGS)', defaultValue: '38000000000', unitHint: 'IDR' },
    { key: 'targetDso', label: 'Target DSO (Hari)', defaultValue: '42', unitHint: 'Hari' },
    { key: 'targetDio', label: 'Target DIO (Hari)', defaultValue: '35', unitHint: 'Hari' },
    { key: 'targetDpo', label: 'Target DPO (Hari)', defaultValue: '45', unitHint: 'Hari' },
    { key: 'priorWorkingCapital', label: 'Modal Kerja Awal', defaultValue: '5500000000', unitHint: 'IDR' },
    { key: 'periodDays', label: 'Hari Periode', defaultValue: '365', unitHint: 'Hari' },
  ],
  COMMODITY_NET_EXPOSURE: [
    { key: 'longVolume', label: 'Volume Posisi Beli/Stok', defaultValue: '12000', unitHint: 'Unit' },
    { key: 'shortVolume', label: 'Volume Kontrak Jual/Hedge', defaultValue: '4500', unitHint: 'Unit' },
    { key: 'referencePrice', label: 'Harga Acuan / Unit', defaultValue: '1250000', unitHint: 'IDR' },
    { key: 'shockPct', label: 'Shock Harga (%)', defaultValue: '-12.5', unitHint: '%' },
  ],
  MACRO_IMPACT_SCORE: [
    { key: 'exposureScore', label: 'Skor Eksposur (0–100)', defaultValue: '75', unitHint: 'Skor' },
    { key: 'probabilityScore', label: 'Skor Probabilitas (0–100)', defaultValue: '65', unitHint: 'Skor' },
    { key: 'severityScore', label: 'Skor Severitas (0–100)', defaultValue: '80', unitHint: 'Skor' },
    { key: 'urgencyScore', label: 'Skor Urgensi (0–100)', defaultValue: '70', unitHint: 'Skor' },
    { key: 'exposureBase', label: 'Basis Eksposur Nominal', defaultValue: '25000000000', unitHint: 'IDR' },
  ],
  FOUR_DOMAIN_SENSITIVITY: [
    { key: 'baselineExposure', label: 'Eksposur Dasar', defaultValue: '20000000000', unitHint: 'IDR' },
    { key: 'shockPct', label: 'Asumsi Shock (%)', defaultValue: '3.5', unitHint: '%' },
  ],
};

export function getFormulaLabCatalog(): FormulaLabSpec[] {
  return FORMULA_REGISTRY.map((f) => ({
    id: f.id,
    name: f.name,
    version: f.version,
    category: f.category,
    mathematicalFormula: f.mathematicalFormula,
    description: f.description,
    outputUnit: f.outputUnit,
    roundingPolicy: f.roundingPolicy ?? 'ROUND_HALF_UP',
    zeroDenominatorHandling: f.zeroDenominatorHandling ?? 'Mengembalikan 0 / EDGE_GUARD jika penyebut bernilai nol.',
    assumptionsAndLimitations: f.assumptionsAndLimitations,
    dependencies: FORMULA_DEPENDENCIES[f.id] ?? [],
    interactiveFields: INTERACTIVE_FIELDS[f.id] ?? [],
    isInteractiveSupported: Boolean(INTERACTIVE_FIELDS[f.id]),
  }));
}

/**
 * Pure, safe Decimal.js formula evaluator — zero eval() / new Function().
 */
export function evaluateGovernedFormula(
  formulaId: string,
  rawInputs: Record<string, string>,
  expectedDecimal?: string | null
): {
  formulaId: string;
  formulaVersion: string;
  formulaName: string;
  outputDecimal: string;
  outputUnit: string;
  secondaryOutputs: Record<string, string>;
  expectedDecimal: string | null;
  varianceDecimal: string | null;
  validationStatus: 'COMPUTED' | 'PASSED' | 'VARIANCE' | 'EDGE_GUARD';
  roundingPolicy: string;
  guardMessage: string | null;
} {
  const def = FORMULA_REGISTRY.find((f) => f.id === formulaId);
  if (!def) {
    throw new Error(`Formula ID tidak terdaftar pada FORMULA_REGISTRY: ${formulaId}`);
  }

  const num = (key: string): Decimal => {
    const val = rawInputs[key];
    if (val === undefined || val === null || String(val).trim() === '') return new Decimal(0);
    return d(String(val).trim());
  };

  let out = new Decimal(0);
  const secondaryOutputs: Record<string, string> = {};
  let guardMessage: string | null = null;
  let scale = 2;

  switch (formulaId) {
    case 'TOTAL_CASH':
      out = num('cashOnHand').plus(num('bankBalance'));
      break;
    case 'AVAILABLE_CASH':
      out = num('totalCash').minus(num('restrictedCash')).minus(num('blockedCash'));
      break;
    case 'EXCESS_CASH':
      out = num('availableCash').minus(num('minimumOperatingCash'));
      secondaryOutputs.status = out.isNegative() ? 'DEFISIT_BUFFER' : 'SURPLUS_BUFFER';
      break;
    case 'CASH_POSITION_GAP':
      out = num('availableCash').minus(num('requiredLiquidity'));
      secondaryOutputs.status = out.isNegative() ? 'SHORTFALL' : 'COVERED';
      break;
    case 'NET_CASH_FLOW': {
      const ncf = num('totalCashInflow').minus(num('totalCashOutflow'));
      out = ncf;
      secondaryOutputs.endingCash = num('beginningCash').plus(ncf).toFixed(2);
      break;
    }
    case 'OCF_DIRECT':
      out = num('operatingCashReceipts').minus(num('operatingCashPayments'));
      break;
    case 'OCF_INDIRECT':
      out = num('netIncome')
        .plus(num('nonCashExpenses'))
        .minus(num('nonCashGains'))
        .minus(num('changeInOperatingWorkingCapital'));
      break;
    case 'WORKING_CAPITAL_CYCLE': {
      const days = num('days').isZero() ? new Decimal(365) : num('days');
      const dso = num('creditSales').isZero() ? null : num('avgReceivables').div(num('creditSales')).times(days);
      const dio = num('cogs').isZero() ? null : num('avgInventory').div(num('cogs')).times(days);
      const dpo = num('creditPurchases').isZero() ? null : num('avgPayables').div(num('creditPurchases')).times(days);
      if (!dso || !dio || !dpo) {
        guardMessage = 'Salah satu penyebut (creditSales / cogs / creditPurchases) bernilai nol — di-guard aman.';
      }
      const dsoV = dso ?? new Decimal(0);
      const dioV = dio ?? new Decimal(0);
      const dpoV = dpo ?? new Decimal(0);
      out = dsoV.plus(dioV).minus(dpoV);
      secondaryOutputs.DSO = `${dsoV.toFixed(2)} hari`;
      secondaryOutputs.DIO = `${dioV.toFixed(2)} hari`;
      secondaryOutputs.DPO = `${dpoV.toFixed(2)} hari`;
      break;
    }
    case 'NET_WORKING_CAPITAL': {
      out = num('currentAssets').minus(num('currentLiabilities'));
      const tradeWc = num('tradeReceivables').plus(num('inventory')).minus(num('tradePayables'));
      secondaryOutputs.operatingTradeWorkingCapital = tradeWc.toFixed(2);
      break;
    }
    case 'TREASURY_INTEREST': {
      const basis = num('dayCountBasis');
      if (basis.isZero()) {
        guardMessage = 'dayCountBasis bernilai nol — interest dikembalikan 0.00.';
        out = new Decimal(0);
      } else {
        out = num('principal').times(num('annualInterestRatePct').div(100)).times(num('days')).div(basis);
      }
      break;
    }
    case 'DEPOSIT_COMPOUND_MATURITY': {
      const basis = num('dayCountBasis');
      if (basis.isZero()) {
        guardMessage = 'dayCountBasis bernilai nol.';
        out = num('principal');
      } else {
        const grossInt = num('principal').times(num('annualRatePct').div(100)).times(num('days')).div(basis);
        const tax = grossInt.times(num('taxRatePct').div(100));
        const netInt = grossInt.minus(tax);
        out = num('principal').plus(netInt);
        secondaryOutputs.grossInterest = grossInt.toFixed(2);
        secondaryOutputs.withholdingTax = tax.toFixed(2);
        secondaryOutputs.netInterest = netInt.toFixed(2);
      }
      break;
    }
    case 'PROFITABILITY_RATIOS': {
      const rev = num('revenue');
      const gp = rev.minus(num('cogs'));
      const ebitda = num('ebit').plus(num('depreciation')).plus(num('amortization'));
      const fcf = num('ocf').minus(num('capex'));
      if (rev.isZero()) {
        guardMessage = 'Pendapatan (revenue) bernilai nol — margin dikembalikan 0.00%.';
        out = new Decimal(0);
      } else {
        out = ebitda.div(rev).times(100);
        secondaryOutputs.grossMarginPct = `${gp.div(rev).times(100).toFixed(2)}%`;
        secondaryOutputs.ebitdaMarginPct = `${out.toFixed(2)}%`;
        secondaryOutputs.netMarginPct = `${num('netIncome').div(rev).times(100).toFixed(2)}%`;
      }
      secondaryOutputs.EBITDA = ebitda.toFixed(2);
      secondaryOutputs.FCF = fcf.toFixed(2);
      break;
    }
    case 'LIQUIDITY_RUNWAY': {
      const cl = num('currentLiabilities');
      const burn = num('avgMonthlyNetBurn');
      if (cl.isZero()) {
        guardMessage = 'currentLiabilities bernilai nol.';
      } else {
        secondaryOutputs.currentRatio = `${num('currentAssets').div(cl).toFixed(2)}x`;
        secondaryOutputs.quickRatio = `${num('currentAssets').minus(num('inventory')).minus(num('prepaidExpenses')).div(cl).toFixed(2)}x`;
        secondaryOutputs.cashRatio = `${num('cashAndEquivalents').div(cl).toFixed(2)}x`;
      }
      if (burn.lte(0)) {
        out = new Decimal(999);
        secondaryOutputs.runwayNote = 'Arus kas bersih positif / tidak ada burn rate';
      } else {
        out = num('availableCash').div(burn);
      }
      break;
    }
    case 'BUDGET_VARIANCE': {
      const act = num('actual');
      const bud = num('budget');
      out = act.minus(bud);
      if (bud.isZero()) {
        guardMessage = 'Budget bernilai nol — persentase varians tidak terdefinisi.';
        secondaryOutputs.variancePct = 'N/A';
      } else {
        secondaryOutputs.variancePct = `${out.div(bud).times(100).toFixed(2)}%`;
      }
      break;
    }
    case 'FX_EXPOSURE': {
      const netOpen = num('foreignAssets').minus(num('foreignLiabilities'));
      out = netOpen.times(num('exchangeRateChange'));
      secondaryOutputs.netOpenPositionValas = netOpen.toFixed(2);
      break;
    }
    case 'BREAK_EVEN': {
      const cm = num('sellingPricePerUnit').minus(num('variableCostPerUnit'));
      if (cm.lte(0)) {
        guardMessage = 'Contribution margin <= 0; break-even unit tidak terdefinisi.';
        out = new Decimal(0);
      } else {
        out = num('fixedCost').div(cm);
        secondaryOutputs.contributionMarginPerUnit = cm.toFixed(2);
        secondaryOutputs.breakEvenRevenue = out.times(num('sellingPricePerUnit')).toFixed(2);
      }
      break;
    }
    case 'COLLECTION_FORECAST': {
      const prob = Decimal.max(0, Decimal.min(1, num('collectionProbability')));
      out = num('outstandingAmount').times(prob).plus(num('manualAdjustment'));
      break;
    }
    case 'WORKING_CAPITAL_REQUIREMENT': {
      const days = num('periodDays').isZero() ? new Decimal(365) : num('periodDays');
      const reqAr = num('projectedSales').times(num('targetDso')).div(days);
      const reqInv = num('projectedCogs').times(num('targetDio')).div(days);
      const reqAp = num('projectedCogs').times(num('targetDpo')).div(days);
      out = reqAr.plus(reqInv).minus(reqAp);
      secondaryOutputs.incrementalFundingNeeded = out.minus(num('priorWorkingCapital')).toFixed(2);
      secondaryOutputs.projectedAR = reqAr.toFixed(2);
      secondaryOutputs.projectedInventory = reqInv.toFixed(2);
      secondaryOutputs.projectedAP = reqAp.toFixed(2);
      break;
    }
    case 'COMMODITY_NET_EXPOSURE': {
      const netVol = num('longVolume').minus(num('shortVolume'));
      const baseVal = netVol.times(num('referencePrice'));
      out = baseVal.times(num('shockPct').div(100));
      secondaryOutputs.netVolume = netVol.toFixed(2);
      secondaryOutputs.baseExposureValue = baseVal.toFixed(2);
      break;
    }
    case 'MACRO_IMPACT_SCORE': {
      const score = num('exposureScore')
        .times('0.30')
        .plus(num('probabilityScore').times('0.25'))
        .plus(num('severityScore').times('0.25'))
        .plus(num('urgencyScore').times('0.20'));
      out = score;
      secondaryOutputs.estimatedImpactCurrency = num('exposureBase').times(score.div(1000)).toFixed(2);
      break;
    }
    case 'FOUR_DOMAIN_SENSITIVITY':
      out = num('baselineExposure').times(num('shockPct').div(100));
      break;
    default:
      throw new Error(`Formula ${formulaId} memerlukan dataset terstruktur batch (lihat dashboard terkait).`);
  }

  const outputDecimal = out.toDecimalPlaces(scale, Decimal.ROUND_HALF_UP).toFixed(scale);
  let varianceDecimal: string | null = null;
  let validationStatus: 'COMPUTED' | 'PASSED' | 'VARIANCE' | 'EDGE_GUARD' = guardMessage ? 'EDGE_GUARD' : 'COMPUTED';
  const normExpected =
    expectedDecimal !== undefined && expectedDecimal !== null && String(expectedDecimal).trim() !== ''
      ? d(String(expectedDecimal).trim()).toFixed(scale)
      : null;

  if (normExpected !== null) {
    const diff = d(outputDecimal).minus(d(normExpected));
    varianceDecimal = diff.toFixed(scale);
    if (!guardMessage) {
      validationStatus = diff.abs().lte('0.01') ? 'PASSED' : 'VARIANCE';
    }
  }

  return {
    formulaId: def.id,
    formulaVersion: def.version,
    formulaName: def.name,
    outputDecimal,
    outputUnit: def.outputUnit,
    secondaryOutputs,
    expectedDecimal: normExpected,
    varianceDecimal,
    validationStatus,
    roundingPolicy: def.roundingPolicy ?? 'ROUND_HALF_UP',
    guardMessage,
  };
}

function loadRates(db: DatabaseSync, tenantId: string) {
  return db
    .prepare(
      `SELECT id, tenant_id as tenantId, from_currency as fromCurrency, to_currency as toCurrency,
              rate, effective_date as effectiveDate, source, created_at as createdAt
       FROM exchange_rates
       WHERE tenant_id = ?
       ORDER BY effective_date DESC`
    )
    .all(tenantId) as Array<{
    id: string;
    tenantId: string;
    fromCurrency: CurrencyCode;
    toCurrency: CurrencyCode;
    rate: string;
    effectiveDate: string;
    source: string;
    createdAt: string;
  }>;
}

function makeConverter(db: DatabaseSync, tenantId: string, reportingCurrency: CurrencyCode) {
  const rates = loadRates(db, tenantId);
  return (amount: unknown, fromCur: unknown): Decimal => {
    const src = String(fromCur || 'IDR').toUpperCase() as CurrencyCode;
    const raw = d(amount === null || amount === undefined || amount === '' ? '0' : String(amount));
    if (src === reportingCurrency || raw.isZero()) return raw;
    try {
      return convertAmount(raw, src, reportingCurrency, rates);
    } catch {
      return raw;
    }
  };
}

export interface CashPoolEntityPosition {
  companyId: string;
  companyName: string;
  companyCode: string;
  accountCount: number;
  totalCashDecimal: string;
  restrictedCashDecimal: string;
  availableCashDecimal: string;
  minimumRequiredDecimal: string;
  effectiveBufferDecimal: string;
  netPositionDecimal: string;
  classification: 'SURPLUS' | 'DEFICIT' | 'BALANCED';
  idleCashDecimal: string;
}

export interface ProposedPoolTransfer {
  sequence: number;
  fromCompanyId: string;
  fromCompanyName: string;
  toCompanyId: string;
  toCompanyName: string;
  amountDecimal: string;
  amountFormatted: string;
  currencyCode: CurrencyCode;
  instrumentType: 'INTERCOMPANY_CASH_POOL_SWEEP';
  approvalRequired: 'GROUP_TREASURER_AND_CFO';
  constraintsChecklist: string[];
}

export function analyzeCashPooling(
  db: DatabaseSync,
  tenantId: string,
  companyIds: string[],
  reportingCurrency: CurrencyCode,
  safetyBufferPct = 0
) {
  const inSql = companyIds.length > 0 ? `(${companyIds.map(() => '?').join(',')})` : '(NULL)';
  const toRep = makeConverter(db, tenantId, reportingCurrency);
  const bufferFactor = new Decimal(1).plus(new Decimal(Math.max(0, Math.min(100, safetyBufferPct))).div(100));

  const compRows = db
    .prepare(`SELECT id, name, code FROM companies WHERE tenant_id = ? AND id IN ${inSql} ORDER BY name ASC`)
    .all(tenantId, ...companyIds) as Array<{ id: string; name: string; code: string }>;

  const bankRows = db
    .prepare(
      `SELECT company_id, currency_code, balance_decimal, restricted_decimal, blocked_decimal, minimum_operating_decimal
       FROM bank_accounts
       WHERE tenant_id = ? AND company_id IN ${inSql} AND COALESCE(status, 'ACTIVE') = 'ACTIVE'`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const agg = new Map<
    string,
    { count: number; total: Decimal; restricted: Decimal; minReq: Decimal }
  >();
  for (const c of compRows) {
    agg.set(c.id, { count: 0, total: new Decimal(0), restricted: new Decimal(0), minReq: new Decimal(0) });
  }
  for (const b of bankRows) {
    const cid = String(b.company_id);
    const cur = agg.get(cid) ?? { count: 0, total: new Decimal(0), restricted: new Decimal(0), minReq: new Decimal(0) };
    cur.count += 1;
    cur.total = cur.total.plus(toRep(b.balance_decimal, b.currency_code));
    cur.restricted = cur.restricted
      .plus(toRep(b.restricted_decimal, b.currency_code))
      .plus(toRep(b.blocked_decimal, b.currency_code));
    cur.minReq = cur.minReq.plus(toRep(b.minimum_operating_decimal, b.currency_code));
    agg.set(cid, cur);
  }

  const entities: CashPoolEntityPosition[] = [];
  const donors: Array<{ id: string; name: string; remaining: Decimal }> = [];
  const receivers: Array<{ id: string; name: string; needed: Decimal }> = [];

  let totalSurplus = new Decimal(0);
  let totalDeficit = new Decimal(0);
  let totalIdle = new Decimal(0);

  for (const c of compRows) {
    const a = agg.get(c.id)!;
    const avail = a.total.minus(a.restricted);
    const effectiveBuf = a.minReq.times(bufferFactor);
    const net = avail.minus(effectiveBuf);
    const idleThreshold = effectiveBuf.times('1.5');
    const idle = avail.gt(idleThreshold) ? avail.minus(idleThreshold) : new Decimal(0);
    totalIdle = totalIdle.plus(idle);

    let classification: CashPoolEntityPosition['classification'] = 'BALANCED';
    if (net.gt('0.01')) {
      classification = 'SURPLUS';
      totalSurplus = totalSurplus.plus(net);
      donors.push({ id: c.id, name: c.name, remaining: net });
    } else if (net.lt('-0.01')) {
      classification = 'DEFICIT';
      const need = net.abs();
      totalDeficit = totalDeficit.plus(need);
      receivers.push({ id: c.id, name: c.name, needed: need });
    }

    entities.push({
      companyId: c.id,
      companyName: c.name,
      companyCode: c.code,
      accountCount: a.count,
      totalCashDecimal: toMoneyString(a.total),
      restrictedCashDecimal: toMoneyString(a.restricted),
      availableCashDecimal: toMoneyString(avail),
      minimumRequiredDecimal: toMoneyString(a.minReq),
      effectiveBufferDecimal: toMoneyString(effectiveBuf),
      netPositionDecimal: toMoneyString(net),
      classification,
      idleCashDecimal: toMoneyString(idle),
    });
  }

  // Deterministic greedy transfer matching (largest surplus -> largest deficit)
  donors.sort((a, b) => b.remaining.comparedTo(a.remaining));
  receivers.sort((a, b) => b.needed.comparedTo(a.needed));

  const transfers: ProposedPoolTransfer[] = [];
  let proposedTotal = new Decimal(0);
  let seq = 1;

  for (const rec of receivers) {
    for (const don of donors) {
      if (rec.needed.lte('0.01')) break;
      if (don.remaining.lte('0.01')) continue;
      const amt = Decimal.min(don.remaining, rec.needed).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      if (amt.lte(0)) continue;
      don.remaining = don.remaining.minus(amt);
      rec.needed = rec.needed.minus(amt);
      proposedTotal = proposedTotal.plus(amt);
      transfers.push({
        sequence: seq++,
        fromCompanyId: don.id,
        fromCompanyName: don.name,
        toCompanyId: rec.id,
        toCompanyName: rec.name,
        amountDecimal: toMoneyString(amt),
        amountFormatted: formatCurrencyDisplay(amt, reportingCurrency),
        currencyCode: reportingCurrency,
        instrumentType: 'INTERCOMPANY_CASH_POOL_SWEEP',
        approvalRequired: 'GROUP_TREASURER_AND_CFO',
        constraintsChecklist: [
          'Perjanjian pinjaman/cash pooling antar-entitas aktif (UU PT & Anggaran Dasar)',
          'Kewajaran bunga afiliasi (arm’s-length transfer pricing PMK 172/2023)',
          'Kepatuhan pemotongan PPh Pasal 23 atas bunga intercompany',
          'Konfirmasi tidak ada pembatasan negative pledge / covenant bank pemberi dana',
          'Cut-off operasional RTGS/BI-FAST & saldo minimum bank tetap terpenuhi',
        ],
      });
    }
  }

  const unfundedGap = Decimal.max(0, totalDeficit.minus(proposedTotal));

  return {
    asOf: new Date().toISOString(),
    dataTag: 'SIMULATION_ADVISORY',
    reportingCurrency,
    safetyBufferPct: new Decimal(safetyBufferPct).toFixed(2),
    disclaimer:
      'Rekomendasi cash pooling bersifat simulasi penasihat dan TIDAK mengeksekusi transfer bank otomatis. Setiap pemindahan dana wajib melalui persetujuan berjenjang serta verifikasi legal, pajak, transfer pricing, dan covenant.',
    summary: {
      entityCount: entities.length,
      surplusEntities: entities.filter((e) => e.classification === 'SURPLUS').length,
      deficitEntities: entities.filter((e) => e.classification === 'DEFICIT').length,
      totalSurplusDecimal: toMoneyString(totalSurplus),
      totalDeficitDecimal: toMoneyString(totalDeficit),
      totalIdleCashDecimal: toMoneyString(totalIdle),
      proposedTransferTotalDecimal: toMoneyString(proposedTotal),
      unfundedGapDecimal: toMoneyString(unfundedGap),
      transferCount: transfers.length,
    },
    entities,
    proposedTransfers: transfers,
  };
}

export interface DigitalTwinInput {
  revenueShockPct: number;
  cogsShockPct: number;
  opexShockPct: number;
  dsoDeltaDays: number;
  dioDeltaDays: number;
  dpoDeltaDays: number;
  interestRateShockBps: number;
  fxShockPct: number;
  capexDeltaPct: number;
  baselineOverride?: {
    revenueDecimal?: string;
    cogsDecimal?: string;
    opexDecimal?: string;
    depreciationDecimal?: string;
    capexDecimal?: string;
    beginningCashDecimal?: string;
    totalDebtDecimal?: string;
    avgInterestRatePct?: string;
    fxNetExposureDecimal?: string;
    baseDsoDays?: number;
    baseDioDays?: number;
    baseDpoDays?: number;
  };
}

export function runFinancialDigitalTwin(
  db: DatabaseSync,
  tenantId: string,
  companyIds: string[],
  reportingCurrency: CurrencyCode,
  input: DigitalTwinInput
) {
  const inSql = companyIds.length > 0 ? `(${companyIds.map(() => '?').join(',')})` : '(NULL)';
  const toRep = makeConverter(db, tenantId, reportingCurrency);

  // Pull real baseline starting cash & debt from tenant DB
  const banks = db
    .prepare(
      `SELECT currency_code, balance_decimal, restricted_decimal, blocked_decimal
       FROM bank_accounts WHERE tenant_id = ? AND company_id IN ${inSql}`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;
  let dbCash = new Decimal(0);
  for (const b of banks) {
    dbCash = dbCash.plus(
      toRep(b.balance_decimal, b.currency_code)
        .minus(toRep(b.restricted_decimal, b.currency_code))
        .minus(toRep(b.blocked_decimal, b.currency_code))
    );
  }

  const loans = db
    .prepare(
      `SELECT currency_code, outstanding_principal_decimal, effective_interest_rate_pct
       FROM loans WHERE tenant_id = ? AND company_id IN ${inSql} AND COALESCE(status,'ACTIVE') = 'ACTIVE'`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;
  let dbDebt = new Decimal(0);
  let weightedRateNum = new Decimal(0);
  for (const l of loans) {
    const p = toRep(l.outstanding_principal_decimal, l.currency_code);
    dbDebt = dbDebt.plus(p);
    weightedRateNum = weightedRateNum.plus(p.times(d(String(l.effective_interest_rate_pct || '8.0'))));
  }
  const dbAvgRate = dbDebt.gt(0) ? weightedRateNum.div(dbDebt) : new Decimal('8.50');

  let stmt: Record<string, unknown> | undefined;
  try {
    stmt = db
      .prepare(
        `SELECT currency_code, revenue, cogs, opex, depreciation, amortization
         FROM financial_statement_inputs
         WHERE tenant_id = ? AND company_id IN ${inSql}
         ORDER BY period_code DESC LIMIT 1`
      )
      .get(tenantId, ...companyIds) as Record<string, unknown> | undefined;
  } catch {
    stmt = undefined;
  }

  const ov = input.baselineOverride ?? {};
  const stmtHasRevenue = stmt && d(String(stmt.revenue || '0')).gt(0);
  const usingDemoFallback = !stmtHasRevenue && !ov.revenueDecimal;
  const stmtCur = stmt?.currency_code ?? 'IDR';

  const baseRev = ov.revenueDecimal
    ? d(ov.revenueDecimal)
    : stmtHasRevenue
      ? toRep(stmt!.revenue, stmtCur)
      : new Decimal('120000000000');
  const baseCogs = ov.cogsDecimal
    ? d(ov.cogsDecimal)
    : stmtHasRevenue
      ? toRep(stmt!.cogs, stmtCur)
      : new Decimal('74000000000');
  const baseOpex = ov.opexDecimal
    ? d(ov.opexDecimal)
    : stmtHasRevenue
      ? toRep(stmt!.opex, stmtCur)
      : new Decimal('24000000000');
  const baseDep = ov.depreciationDecimal
    ? d(ov.depreciationDecimal)
    : stmtHasRevenue
      ? toRep(stmt!.depreciation, stmtCur).plus(toRep(stmt!.amortization, stmtCur))
      : new Decimal('4500000000');
  const baseCapex = d(ov.capexDecimal ?? '6000000000');
  const baseCash = ov.beginningCashDecimal ? d(ov.beginningCashDecimal) : dbCash.gt(0) ? dbCash : new Decimal('18000000000');
  const baseDebt = ov.totalDebtDecimal ? d(ov.totalDebtDecimal) : dbDebt.gt(0) ? dbDebt : new Decimal('35000000000');
  const baseRate = ov.avgInterestRatePct ? d(ov.avgInterestRatePct) : dbAvgRate;
  const baseFxExp = d(ov.fxNetExposureDecimal ?? '8000000000');
  const baseDso = new Decimal(ov.baseDsoDays ?? 45);
  const baseDio = new Decimal(ov.baseDioDays ?? 38);
  const baseDpo = new Decimal(ov.baseDpoDays ?? 42);

  const computeChain = (isSim: boolean) => {
    const rev = isSim ? baseRev.times(new Decimal(1).plus(new Decimal(input.revenueShockPct).div(100))) : baseRev;
    const cogs = isSim ? baseCogs.times(new Decimal(1).plus(new Decimal(input.cogsShockPct).div(100))) : baseCogs;
    const opex = isSim ? baseOpex.times(new Decimal(1).plus(new Decimal(input.opexShockPct).div(100))) : baseOpex;
    const grossProfit = rev.minus(cogs);
    const ebit = grossProfit.minus(opex); // D&A included in opex per PSAK/IFRS convention in PRODUCT.md
    const ebitda = ebit.plus(baseDep);

    const dso = Decimal.max(0, baseDso.plus(isSim ? input.dsoDeltaDays : 0));
    const dio = Decimal.max(0, baseDio.plus(isSim ? input.dioDeltaDays : 0));
    const dpo = Decimal.max(0, baseDpo.plus(isSim ? input.dpoDeltaDays : 0));
    const ccc = dso.plus(dio).minus(dpo);

    const baseWc = baseRev.times(baseDso).div(365).plus(baseCogs.times(baseDio).div(365)).minus(baseCogs.times(baseDpo).div(365));
    const curWc = rev.times(dso).div(365).plus(cogs.times(dio).div(365)).minus(cogs.times(dpo).div(365));
    const wcCashDelta = baseWc.minus(curWc); // positive = cash released

    const effRate = Decimal.max(0, baseRate.plus(isSim ? new Decimal(input.interestRateShockBps).div(100) : 0));
    const interestCost = baseDebt.times(effRate.div(100));
    const fxImpact = isSim ? baseFxExp.times(new Decimal(input.fxShockPct).div(100)) : new Decimal(0);
    const ebt = ebit.minus(interestCost).plus(fxImpact);
    const estTax = ebt.gt(0) ? ebt.times('0.22') : new Decimal(0); // Indonesian corporate tax 22%
    const ocf = ebitda.minus(interestCost).minus(estTax).plus(wcCashDelta).plus(fxImpact);
    const capex = isSim ? baseCapex.times(new Decimal(1).plus(new Decimal(input.capexDeltaPct).div(100))) : baseCapex;
    const fcf = ocf.minus(capex);
    const debtAmort = baseDebt.times('0.10'); // illustrative 10% annual principal amortization
    const endingCash = baseCash.plus(fcf).minus(debtAmort);
    const netDebt = Decimal.max(0, baseDebt.minus(debtAmort).minus(Decimal.max(0, endingCash)));

    const netDebtToEbitda = ebitda.gt(0) ? netDebt.div(ebitda) : null;
    const icr = interestCost.gt(0) ? ebit.div(interestCost) : null;
    const debtService = interestCost.plus(debtAmort);
    const dscr = debtService.gt(0) ? ocf.div(debtService) : null;

    return {
      revenueDecimal: toMoneyString(rev),
      cogsDecimal: toMoneyString(cogs),
      grossProfitDecimal: toMoneyString(grossProfit),
      opexDecimal: toMoneyString(opex),
      ebitDecimal: toMoneyString(ebit),
      ebitdaDecimal: toMoneyString(ebitda),
      dsoDays: dso.toFixed(1),
      dioDays: dio.toFixed(1),
      dpoDays: dpo.toFixed(1),
      cccDays: ccc.toFixed(1),
      workingCapitalCashDeltaDecimal: toMoneyString(wcCashDelta),
      effectiveInterestRatePct: effRate.toFixed(2),
      interestCostDecimal: toMoneyString(interestCost),
      fxImpactDecimal: toMoneyString(fxImpact),
      taxEstimatedDecimal: toMoneyString(estTax),
      operatingCashFlowDecimal: toMoneyString(ocf),
      capexDecimal: toMoneyString(capex),
      freeCashFlowDecimal: toMoneyString(fcf),
      debtAmortizationDecimal: toMoneyString(debtAmort),
      endingCashDecimal: toMoneyString(endingCash),
      netDebtDecimal: toMoneyString(netDebt),
      covenants: {
        netDebtToEbitda: netDebtToEbitda ? netDebtToEbitda.toFixed(2) : null,
        interestCoverage: icr ? icr.toFixed(2) : null,
        dscr: dscr ? dscr.toFixed(2) : null,
      },
    };
  };

  const baseline = computeChain(false);
  const simulated = computeChain(true);

  const covChecks = [
    {
      metric: 'Net Debt / EBITDA',
      threshold: '≤ 3.50x',
      baselineValue: baseline.covenants.netDebtToEbitda ? `${baseline.covenants.netDebtToEbitda}x` : 'N/A',
      simulatedValue: simulated.covenants.netDebtToEbitda ? `${simulated.covenants.netDebtToEbitda}x` : 'N/A',
      status: !simulated.covenants.netDebtToEbitda
        ? 'CRITICAL'
        : Number(simulated.covenants.netDebtToEbitda) > 3.5
          ? 'BREACH'
          : Number(simulated.covenants.netDebtToEbitda) > 3.0
            ? 'WARNING'
            : 'COMPLIANT',
    },
    {
      metric: 'DSCR (OCF / Debt Service)',
      threshold: '≥ 1.25x',
      baselineValue: baseline.covenants.dscr ? `${baseline.covenants.dscr}x` : 'N/A',
      simulatedValue: simulated.covenants.dscr ? `${simulated.covenants.dscr}x` : 'N/A',
      status: !simulated.covenants.dscr
        ? 'WARNING'
        : Number(simulated.covenants.dscr) < 1.25
          ? 'BREACH'
          : Number(simulated.covenants.dscr) < 1.5
            ? 'WARNING'
            : 'COMPLIANT',
    },
    {
      metric: 'Interest Coverage (EBIT / Interest)',
      threshold: '≥ 2.50x',
      baselineValue: baseline.covenants.interestCoverage ? `${baseline.covenants.interestCoverage}x` : 'N/A',
      simulatedValue: simulated.covenants.interestCoverage ? `${simulated.covenants.interestCoverage}x` : 'N/A',
      status: !simulated.covenants.interestCoverage
        ? 'WARNING'
        : Number(simulated.covenants.interestCoverage) < 2.5
          ? 'BREACH'
          : Number(simulated.covenants.interestCoverage) < 3.2
            ? 'WARNING'
            : 'COMPLIANT',
    },
  ];

  const nodes = [
    { step: '1. Revenue', baseline: baseline.revenueDecimal, simulated: simulated.revenueDecimal },
    { step: '2. COGS', baseline: baseline.cogsDecimal, simulated: simulated.cogsDecimal },
    { step: '3. EBITDA', baseline: baseline.ebitdaDecimal, simulated: simulated.ebitdaDecimal },
    { step: '4. WC Cash Delta', baseline: baseline.workingCapitalCashDeltaDecimal, simulated: simulated.workingCapitalCashDeltaDecimal },
    { step: '5. Operating Cash Flow', baseline: baseline.operatingCashFlowDecimal, simulated: simulated.operatingCashFlowDecimal },
    { step: '6. Free Cash Flow', baseline: baseline.freeCashFlowDecimal, simulated: simulated.freeCashFlowDecimal },
    { step: '7. Ending Cash', baseline: baseline.endingCashDecimal, simulated: simulated.endingCashDecimal },
  ].map((n) => ({
    ...n,
    deltaDecimal: toMoneyString(d(n.simulated).minus(d(n.baseline))),
  }));

  return {
    generatedAt: new Date().toISOString(),
    dataTag: 'SIMULATION',
    reportingCurrency,
    baselineSource: usingDemoFallback
      ? 'Saldo kas & utang aktual DB digabung dengan baseline P&L ilustratif (belum ada baris financial_statement_inputs).'
      : 'Disinkronkan dari financial_statement_inputs, bank_accounts, dan loans tenant aktif.',
    disclaimer:
      'Hasil Financial Digital Twin adalah SIMULASI WHAT-IF yang terpisah sepenuhnya dari catatan akuntansi resmi (asumsi PPh Badan 22% & amortisasi pokok 10%/tahun).',
    assumptions: input,
    baseline,
    simulated,
    chainNodes: nodes,
    covenantChecks: covChecks,
  };
}

export function getIntegrationOperationsStatus(db: DatabaseSync, tenantId: string) {
  const safeLatest = (sql: string, ...args: string[]): string | null => {
    try {
      const r = db.prepare(sql).get(...args) as { latest?: string | null } | undefined;
      return r?.latest ?? null;
    } catch {
      return null;
    }
  };

  const aiStat = getAiServiceStatus();
  const hasSupabase = Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY);
  const hasRedis = Boolean(process.env.RATE_LIMIT_REDIS_URL && process.env.RATE_LIMIT_REDIS_TOKEN);
  const hasSmtp = Boolean(process.env.SMTP_HOST);

  const lastTx = safeLatest(`SELECT MAX(created_at) as latest FROM cash_transactions WHERE tenant_id = ?`, tenantId);
  const lastRecon = safeLatest(`SELECT MAX(created_at) as latest FROM bank_reconciliations WHERE tenant_id = ?`, tenantId);
  const lastFx = safeLatest(`SELECT MAX(effective_date) as latest FROM exchange_rates WHERE tenant_id = ?`, tenantId);
  const lastMacro = safeLatest(`SELECT MAX(created_at) as latest FROM macro_intelligence_items WHERE tenant_id = ?`, tenantId);
  const lastCopilot = safeLatest(`SELECT MAX(created_at) as latest FROM ai_copilot_queries WHERE tenant_id = ?`, tenantId);

  return {
    asOf: new Date().toISOString(),
    honestyNotice:
      'Status konektor dibaca langsung dari konfigurasi lingkungan server dan tabel database aktual. Tidak ada koneksi bank live yang diklaim aktif tanpa kredensial partner terverifikasi.',
    connectors: [
      {
        code: 'SQLITE_RUNTIME',
        name: 'SQLite Local Runtime Engine (node:sqlite WAL)',
        category: 'Database',
        status: 'CONNECTED',
        credentialState: 'Active Local File',
        lastSuccessAt: lastTx ?? new Date().toISOString(),
        mode: 'Authoritative Local Runtime',
        note: 'Menjalankan migrasi 0001–0020 dengan PRAGMA foreign_keys = ON dan WAL mode.',
      },
      {
        code: 'FILE_IMPORT_HUB',
        name: 'Batch File Import (CSV / Excel / Statement Lines)',
        category: 'Data Ingestion',
        status: 'CONNECTED',
        credentialState: 'Built-in',
        lastSuccessAt: lastRecon ?? lastTx,
        mode: 'Manual / Batch Upload',
        note: 'Impor tervalidasi via Pusat Input Data dan Rekonsiliasi Bank.',
      },
      {
        code: 'GEMINI_AI_PROXY',
        name: 'Google Gemini AI Analyst & Copilot Proxy',
        category: 'AI Intelligence',
        status: aiStat.configured ? 'CONNECTED' : 'FALLBACK_DETERMINISTIC',
        credentialState: aiStat.configured ? 'Server Env Configured' : 'Missing GEMINI_API_KEY',
        lastSuccessAt: lastCopilot,
        mode: aiStat.configured ? `Live (${aiStat.model})` : 'Deterministic Grounded Fallback',
        note: aiStat.configured
          ? 'Kunci API tersimpan aman di server proxy /api/*.'
          : 'Berjalan dalam mode deterministik terverifikasi DB tanpa angka AI fiktif.',
      },
      {
        code: 'SUPABASE_POSTGRES',
        name: 'Supabase PostgreSQL Cloud (RLS Parity)',
        category: 'Database Cloud',
        status: hasSupabase ? 'CONFIGURED' : 'CREDENTIAL_GATED',
        credentialState: hasSupabase ? 'Server Env Configured' : 'Missing SUPABASE_URL / KEY',
        lastSuccessAt: null,
        mode: '43 Migrations · 100% RLS Ready',
        note: 'Siap diterapkan ke cloud Supabase; tidak ada dual-write otomatis tanpa ADR.',
      },
      {
        code: 'REDIS_RATE_LIMIT',
        name: 'Distributed Rate Limiter (Redis REST)',
        category: 'Security & Scale',
        status: hasRedis ? 'CONNECTED' : 'FALLBACK_IN_MEMORY',
        credentialState: hasRedis ? 'Server Env Configured' : 'Missing RATE_LIMIT_REDIS_URL',
        lastSuccessAt: null,
        mode: hasRedis ? 'redis-rest' : 'in-memory',
        note: hasRedis ? 'Terhubung ke store Redis REST.' : 'Menggunakan token bucket memori lokal (aman untuk single-instance).',
      },
      {
        code: 'FX_DATA_FEED',
        name: 'Foreign Exchange Rate Registry',
        category: 'Market Data',
        status: lastFx ? 'MANUAL_ACTIVE' : 'NOT_CONFIGURED',
        credentialState: 'Internal Table / Manual Feed',
        lastSuccessAt: lastFx,
        mode: 'Database Table (exchange_rates)',
        note: 'Kurs efektif terakhir tersimpan di exchange_rates; feed real-time BI/Bloomberg memerlukan kredensial.',
      },
      {
        code: 'MACRO_FEED',
        name: 'Macroeconomic Intelligence Feed',
        category: 'Market Data',
        status: lastMacro ? 'MANUAL_ACTIVE' : 'CREDENTIAL_GATED',
        credentialState: 'Database Seed / Manual Update',
        lastSuccessAt: lastMacro,
        mode: 'Internal Registry',
        note: 'Observasi makro dilengkapi sumber, tanggal publikasi, dan status kesegaran data.',
      },
      {
        code: 'BANK_H2H_OPEN_BANKING',
        name: 'Bank Host-to-Host / Open Banking SNAP BI (MT940/CAMT.053)',
        category: 'Banking',
        status: 'CREDENTIAL_GATED',
        credentialState: 'Requires Bank Partner Contract',
        lastSuccessAt: null,
        mode: 'Not Live (Use File Import)',
        note: 'Membutuhkan sertifikat mTLS/SNAP BI dan uji sandbox bank mitra.',
      },
      {
        code: 'ERP_GL_CONNECTOR',
        name: 'ERP / General Ledger Connector (SAP / Oracle / NetSuite)',
        category: 'ERP & Accounting',
        status: 'CREDENTIAL_GATED',
        credentialState: 'Requires Customer ERP Credentials',
        lastSuccessAt: null,
        mode: 'Schema & Mapping Ready',
        note: 'Gunakan impor CSV/Excel sampai kredensial API ERP diaktifkan.',
      },
      {
        code: 'SMTP_EMAIL_GATEWAY',
        name: 'SMTP Email Alerts & Board Pack Delivery',
        category: 'Notifications',
        status: hasSmtp ? 'CONFIGURED' : 'CREDENTIAL_GATED',
        credentialState: hasSmtp ? 'SMTP_HOST Configured' : 'Missing SMTP_HOST',
        lastSuccessAt: null,
        mode: hasSmtp ? 'SMTP Outbound' : 'In-App Notifications Only',
        note: hasSmtp ? 'Siap mengirim notifikasi email.' : 'Notifikasi tetap tercatat di pusat notifikasi dalam aplikasi.',
      },
    ],
  };
}

export function generateShortCode(prefix: string): string {
  const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `${prefix}-${stamp}-${rand}`;
}

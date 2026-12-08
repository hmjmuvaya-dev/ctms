import Decimal from 'decimal.js';
import { convertAmount } from './calculations';
import { d, safeDiv, toMoneyString, toRatioString } from './decimalUtils';
import { CurrencyCode, ExchangeRate, FinancialStatementInput } from '../../types/ctms';

export type RatioCategory = 'LIQUIDITY' | 'SOLVENCY' | 'PROFITABILITY' | 'EFFICIENCY';

export interface ExtendedFinancialStatementInput extends FinancialStatementInput {
  openingTradeReceivables?: string | null;
  openingTradePayables?: string | null;
  openingInventory?: string | null;
  openingTotalAssets?: string | null;
  openingTotalEquity?: string | null;
  totalAssets?: string;
  nonOperatingCurrentAssets?: string;
  longTermDebt?: string;
  operatingCashFlow?: string;
  laborExpense?: string;
}

export interface ComprehensiveRatioItem {
  code:
    | 'CURRENT_RATIO'
    | 'QUICK_RATIO'
    | 'CASH_RATIO'
    | 'DEBT_TO_EQUITY'
    | 'DEBT_RATIO'
    | 'INTEREST_COVERAGE'
    | 'DSCR'
    | 'GROSS_PROFIT_MARGIN'
    | 'OPERATING_PROFIT_MARGIN'
    | 'NET_PROFIT_MARGIN'
    | 'RETURN_ON_ASSETS'
    | 'RETURN_ON_EQUITY'
    | 'ASSET_TURNOVER'
    | 'INVENTORY_TURNOVER'
    | 'RECEIVABLE_TURNOVER'
    | 'PAYABLE_TURNOVER';
  category: RatioCategory;
  name: string;
  formula: string;
  numeratorLabel: string;
  numeratorValue: string;
  denominatorLabel: string;
  denominatorValue: string;
  accountSources: string[];
  reportingPeriod: string;
  entity: string;
  currency: CurrencyCode;
  result: string | null;
  unit: 'x' | '%';
  previousPeriodValue: string | null;
  delta: string | null;
  industryBenchmark: string | null;
  interpretation: string;
  naReason: string | null;
  dataQualityStatus: 'COMPLETE' | 'PARTIAL' | 'INSUFFICIENT_DATA';
  methodologyNote: string;
}

export interface ComprehensiveRatiosReport {
  formulaVersion: string;
  calculatedAt: string;
  entity: string;
  reportingPeriod: string;
  currency: CurrencyCode;
  usedOpeningBalanceAverage: boolean;
  ratios: ComprehensiveRatioItem[];
  summaryCounts: {
    total: number;
    available: number;
    unavailable: number;
  };
}

function avgBalance(openingRaw: string | null | undefined, closing: Decimal, rateFrom: CurrencyCode, rateTo: CurrencyCode, rates: ExchangeRate[]): {
  value: Decimal;
  usedAverage: boolean;
} {
  if (openingRaw !== null && openingRaw !== undefined && openingRaw !== '') {
    const opening = convertAmount(openingRaw, rateFrom, rateTo, rates);
    return { value: opening.plus(closing).dividedBy(2), usedAverage: true };
  }
  return { value: closing, usedAverage: false };
}

function buildSingleRatio(params: {
  code: ComprehensiveRatioItem['code'];
  category: RatioCategory;
  name: string;
  formula: string;
  numeratorLabel: string;
  numeratorDec: Decimal;
  denominatorLabel: string;
  denominatorDec: Decimal;
  multiply100?: boolean;
  unit: 'x' | '%';
  accountSources: string[];
  reportingPeriod: string;
  entity: string;
  currency: CurrencyCode;
  previousResult?: string | null;
  industryBenchmark?: string | null;
  interpretFn: (val: Decimal) => string;
  missingReason?: string | null;
  methodologyNote: string;
}): ComprehensiveRatioItem {
  let resultDec = params.missingReason ? null : safeDiv(params.numeratorDec, params.denominatorDec);
  if (resultDec !== null && params.multiply100) {
    resultDec = resultDec.times(100);
  }
  const resultStr = toRatioString(resultDec, 2);
  let deltaStr: string | null = null;
  if (resultDec !== null && params.previousResult !== null && params.previousResult !== undefined) {
    deltaStr = resultDec.minus(d(params.previousResult)).toFixed(2);
  }
  const naReason =
    resultStr === null
      ? params.missingReason ||
        (params.denominatorDec.isZero()
          ? `N/A — Penyebut (${params.denominatorLabel}) bernilai nol.`
          : 'N/A — Data komponen tidak mencukupi.')
      : null;

  return {
    code: params.code,
    category: params.category,
    name: params.name,
    formula: params.formula,
    numeratorLabel: params.numeratorLabel,
    numeratorValue: toMoneyString(params.numeratorDec),
    denominatorLabel: params.denominatorLabel,
    denominatorValue: toMoneyString(params.denominatorDec),
    accountSources: params.accountSources,
    reportingPeriod: params.reportingPeriod,
    entity: params.entity,
    currency: params.currency,
    result: resultStr,
    unit: params.unit,
    previousPeriodValue: params.previousResult ?? null,
    delta: deltaStr,
    industryBenchmark: params.industryBenchmark ?? null,
    interpretation: resultDec !== null ? params.interpretFn(resultDec) : naReason || 'Data belum lengkap.',
    naReason,
    dataQualityStatus: resultStr === null ? 'INSUFFICIENT_DATA' : params.methodologyNote.includes('closing') ? 'PARTIAL' : 'COMPLETE',
    methodologyNote: params.methodologyNote,
  };
}

export function calculateComprehensiveRatios(params: {
  statement: ExtendedFinancialStatementInput | null;
  previousStatement?: ExtendedFinancialStatementInput | null;
  availableCash: string;
  totalDebtOutstanding: string;
  annualizedInterestExpense: string;
  ocfDirect: string;
  entityName: string;
  reportingCurrency: CurrencyCode;
  rates: ExchangeRate[];
  industryBenchmarks?: Partial<Record<ComprehensiveRatioItem['code'], string>>;
}): ComprehensiveRatiosReport {
  const { statement, previousStatement, availableCash, totalDebtOutstanding, annualizedInterestExpense, ocfDirect, entityName, reportingCurrency, rates } = params;
  const nowIso = new Date().toISOString();

  if (!statement) {
    const emptyCodes: Array<[ComprehensiveRatioItem['code'], RatioCategory, string, string, 'x' | '%']> = [
      ['CURRENT_RATIO', 'LIQUIDITY', 'Current Ratio', 'Current Assets / Current Liabilities', 'x'],
      ['QUICK_RATIO', 'LIQUIDITY', 'Quick Ratio', '(Current Assets - Inventory - Prepaid) / Current Liabilities', 'x'],
      ['CASH_RATIO', 'LIQUIDITY', 'Cash Ratio', 'Cash & Equivalents / Current Liabilities', 'x'],
      ['DEBT_TO_EQUITY', 'SOLVENCY', 'Debt-to-Equity Ratio', 'Total Debt / Total Equity', 'x'],
      ['DEBT_RATIO', 'SOLVENCY', 'Debt Ratio', 'Total Debt / Total Assets', 'x'],
      ['INTEREST_COVERAGE', 'SOLVENCY', 'Interest Coverage Ratio', 'EBIT / Interest Expense', 'x'],
      ['DSCR', 'SOLVENCY', 'Debt Service Coverage Ratio', 'CADS (OCF / EBITDA-Tax) / Total Debt Service', 'x'],
      ['GROSS_PROFIT_MARGIN', 'PROFITABILITY', 'Gross Profit Margin', '(Revenue - COGS) / Revenue × 100%', '%'],
      ['OPERATING_PROFIT_MARGIN', 'PROFITABILITY', 'Operating Profit Margin', 'EBIT / Revenue × 100%', '%'],
      ['NET_PROFIT_MARGIN', 'PROFITABILITY', 'Net Profit Margin', 'Net Income / Revenue × 100%', '%'],
      ['RETURN_ON_ASSETS', 'PROFITABILITY', 'Return on Assets (ROA)', 'Net Income / Average Total Assets × 100%', '%'],
      ['RETURN_ON_EQUITY', 'PROFITABILITY', 'Return on Equity (ROE)', 'Net Income / Average Total Equity × 100%', '%'],
      ['ASSET_TURNOVER', 'EFFICIENCY', 'Asset Turnover', 'Revenue / Average Total Assets', 'x'],
      ['INVENTORY_TURNOVER', 'EFFICIENCY', 'Inventory Turnover', 'COGS / Average Inventory', 'x'],
      ['RECEIVABLE_TURNOVER', 'EFFICIENCY', 'Receivable Turnover', 'Net Credit Sales / Average Trade Receivables', 'x'],
      ['PAYABLE_TURNOVER', 'EFFICIENCY', 'Payable Turnover', 'Credit Purchases / Average Trade Payables', 'x'],
    ];
    return {
      formulaVersion: '3.0.0',
      calculatedAt: nowIso,
      entity: entityName,
      reportingPeriod: 'N/A',
      currency: reportingCurrency,
      usedOpeningBalanceAverage: false,
      ratios: emptyCodes.map(([code, category, name, formula, unit]) => ({
        code,
        category,
        name,
        formula,
        numeratorLabel: '-',
        numeratorValue: '0.00',
        denominatorLabel: '-',
        denominatorValue: '0.00',
        accountSources: [],
        reportingPeriod: 'N/A',
        entity: entityName,
        currency: reportingCurrency,
        result: null,
        unit,
        previousPeriodValue: null,
        delta: null,
        industryBenchmark: params.industryBenchmarks?.[code] ?? null,
        interpretation: 'N/A — Data laporan keuangan periode belum tersedia.',
        naReason: 'N/A — Input laporan keuangan periode belum diisi.',
        dataQualityStatus: 'INSUFFICIENT_DATA',
        methodologyNote: 'Menunggu input laporan keuangan periode berjalan.',
      })),
      summaryCounts: { total: 16, available: 0, unavailable: 16 },
    };
  }

  let prevMap: Partial<Record<ComprehensiveRatioItem['code'], string | null>> = {};
  if (previousStatement) {
    const prevReport = calculateComprehensiveRatios({
      statement: previousStatement,
      previousStatement: null,
      availableCash,
      totalDebtOutstanding,
      annualizedInterestExpense,
      ocfDirect,
      entityName,
      reportingCurrency,
      rates,
    });
    for (const r of prevReport.ratios) {
      prevMap[r.code] = r.result;
    }
  }

  const sc = statement.currencyCode;
  const rev = convertAmount(statement.revenue, sc, reportingCurrency, rates);
  const cogs = convertAmount(statement.cogs, sc, reportingCurrency, rates);
  const opex = convertAmount(statement.opex, sc, reportingCurrency, rates);
  const dep = convertAmount(statement.depreciation, sc, reportingCurrency, rates);
  const amort = convertAmount(statement.amortization, sc, reportingCurrency, rates);
  const intExpStmt = convertAmount(statement.interestExpense, sc, reportingCurrency, rates);
  const tax = convertAmount(statement.taxExpense, sc, reportingCurrency, rates);
  const netInc = convertAmount(statement.netIncome, sc, reportingCurrency, rates);
  const curAssets = convertAmount(statement.currentAssets, sc, reportingCurrency, rates);
  const inv = convertAmount(statement.inventory, sc, reportingCurrency, rates);
  const prepaid = convertAmount(statement.prepaidExpenses, sc, reportingCurrency, rates);
  const tradeAr = convertAmount(statement.tradeReceivables, sc, reportingCurrency, rates);
  const tradeAp = convertAmount(statement.tradePayables, sc, reportingCurrency, rates);
  const curLiab = convertAmount(statement.currentLiabilities, sc, reportingCurrency, rates);
  const stmtDebt = convertAmount(statement.totalDebt, sc, reportingCurrency, rates);
  const effDebt = stmtDebt.greaterThan(0) ? stmtDebt : d(totalDebtOutstanding);
  const equity = convertAmount(statement.totalEquity, sc, reportingCurrency, rates);
  const totalAssetsStmt = convertAmount(statement.totalAssets || '0', sc, reportingCurrency, rates);
  const totalAssets = totalAssetsStmt.greaterThan(0) ? totalAssetsStmt : curAssets;
  const creditSales = convertAmount(statement.creditSales, sc, reportingCurrency, rates);
  const creditPurchases = convertAmount(statement.creditPurchases, sc, reportingCurrency, rates);
  const cashAvail = d(availableCash);

  const avgAssetsInfo = avgBalance(statement.openingTotalAssets, totalAssets, sc, reportingCurrency, rates);
  const avgEquityInfo = avgBalance(statement.openingTotalEquity, equity, sc, reportingCurrency, rates);
  const avgInvInfo = avgBalance(statement.openingInventory, inv, sc, reportingCurrency, rates);
  const avgArInfo = avgBalance(statement.openingTradeReceivables, tradeAr, sc, reportingCurrency, rates);
  const avgApInfo = avgBalance(statement.openingTradePayables, tradeAp, sc, reportingCurrency, rates);

  const grossProfit = rev.minus(cogs);
  const ebit = grossProfit.minus(opex);
  const ebitda = ebit.plus(dep).plus(amort);
  const effIntExp = intExpStmt.greaterThan(0) ? intExpStmt : d(annualizedInterestExpense);
  const effOcf = d(ocfDirect).greaterThan(0) ? d(ocfDirect) : d(statement.operatingCashFlow || '0');
  const cads = effOcf.greaterThan(0) ? effOcf : ebitda.minus(tax);
  const totalDebtService = effIntExp.plus(effDebt.times('0.10'));

  const usedAvg = avgAssetsInfo.usedAverage || avgEquityInfo.usedAverage || avgInvInfo.usedAverage || avgArInfo.usedAverage || avgApInfo.usedAverage;
  const period = statement.periodCode;
  const b = params.industryBenchmarks || {};

  const ratios: ComprehensiveRatioItem[] = [
    buildSingleRatio({
      code: 'CURRENT_RATIO',
      category: 'LIQUIDITY',
      name: 'Current Ratio',
      formula: 'Current Assets / Current Liabilities',
      numeratorLabel: 'Current Assets',
      numeratorDec: curAssets,
      denominatorLabel: 'Current Liabilities',
      denominatorDec: curLiab,
      unit: 'x',
      accountSources: ['1100 Aset Lancar', '2100 Liabilitas Jangka Pendek'],
      reportingPeriod: period,
      entity: entityName,
      currency: reportingCurrency,
      previousResult: prevMap.CURRENT_RATIO,
      industryBenchmark: b.CURRENT_RATIO,
      interpretFn: (v) => (v.gte('1.5') ? 'Likuiditas jangka pendek kuat (>= 1.5x).' : v.gte('1.0') ? 'Likuiditas cukup namun ruang penyangga tipis (1.0–1.5x).' : 'Risiko likuiditas: aset lancar di bawah liabilitas jangka pendek.'),
      methodologyNote: 'Point-in-time balance sheet snapshot akhir periode.',
    }),
    buildSingleRatio({
      code: 'QUICK_RATIO',
      category: 'LIQUIDITY',
      name: 'Quick Ratio',
      formula: '(Current Assets - Inventory - Prepaid Expenses) / Current Liabilities',
      numeratorLabel: 'Quick Assets',
      numeratorDec: curAssets.minus(inv).minus(prepaid),
      denominatorLabel: 'Current Liabilities',
      denominatorDec: curLiab,
      unit: 'x',
      accountSources: ['1100 Aset Lancar', '1130 Persediaan', '1140 Biaya Dibayar di Muka', '2100 Liabilitas Lancar'],
      reportingPeriod: period,
      entity: entityName,
      currency: reportingCurrency,
      previousResult: prevMap.QUICK_RATIO,
      industryBenchmark: b.QUICK_RATIO,
      interpretFn: (v) => (v.gte('1.0') ? 'Aset sangat likuid mencukupi kewajiban lancar tanpa menjual stok.' : 'Ketergantungan likuiditas pada penjualan persediaan (< 1.0x).'),
      methodologyNote: 'Mengeluarkan persediaan dan biaya dibayar di muka untuk uji likuiditas ketat.',
    }),
    buildSingleRatio({
      code: 'CASH_RATIO',
      category: 'LIQUIDITY',
      name: 'Cash Ratio',
      formula: 'Available Cash / Current Liabilities',
      numeratorLabel: 'Available Cash',
      numeratorDec: cashAvail,
      denominatorLabel: 'Current Liabilities',
      denominatorDec: curLiab,
      unit: 'x',
      accountSources: ['1110 Kas & Bank (Available)', '2100 Liabilitas Jangka Pendek'],
      reportingPeriod: period,
      entity: entityName,
      currency: reportingCurrency,
      previousResult: prevMap.CASH_RATIO,
      industryBenchmark: b.CASH_RATIO,
      interpretFn: (v) => (v.gte('0.5') ? 'Penyangga kas tunai memadai terhadap kewajiban jangka pendek.' : 'Kas tunai langsung mencakup < 50% kewajiban lancar.'),
      methodologyNote: 'Menggunakan saldo Available Cash dari modul Bank Accounts (eksklusi kas terbatas/diblokir).',
    }),
    buildSingleRatio({
      code: 'DEBT_TO_EQUITY',
      category: 'SOLVENCY',
      name: 'Debt-to-Equity Ratio',
      formula: 'Total Debt / Total Equity',
      numeratorLabel: 'Total Debt',
      numeratorDec: effDebt,
      denominatorLabel: 'Total Equity',
      denominatorDec: equity,
      unit: 'x',
      accountSources: ['2120 Utang Jangka Pendek', '2210 Utang Jangka Panjang', '3100 Total Ekuitas'],
      reportingPeriod: period,
      entity: entityName,
      currency: reportingCurrency,
      previousResult: prevMap.DEBT_TO_EQUITY,
      industryBenchmark: b.DEBT_TO_EQUITY,
      interpretFn: (v) => (v.lte('1.0') ? 'Struktur permodalan konservatif (utang <= ekuitas).' : v.lte('2.0') ? 'Leverage moderat (1.0x–2.0x).' : 'Leverage tinggi (> 2.0x); perhatikan covenant.'),
      methodologyNote: 'Point-in-time total fasilitas utang berbunga dibanding total ekuitas.',
    }),
    buildSingleRatio({
      code: 'DEBT_RATIO',
      category: 'SOLVENCY',
      name: 'Debt Ratio',
      formula: 'Total Debt / Total Assets',
      numeratorLabel: 'Total Debt',
      numeratorDec: effDebt,
      denominatorLabel: 'Total Assets',
      denominatorDec: totalAssets,
      unit: 'x',
      accountSources: ['2120/2210 Total Debt', '1000 Total Aset'],
      reportingPeriod: period,
      entity: entityName,
      currency: reportingCurrency,
      previousResult: prevMap.DEBT_RATIO,
      industryBenchmark: b.DEBT_RATIO,
      missingReason: totalAssetsStmt.isZero() ? 'N/A — Total Aset neraca belum diisi eksplisit pada periode ini.' : null,
      interpretFn: (v) => (v.lte('0.5') ? 'Pendanaan aset didominasi modal sendiri (< 50% utang).' : 'Lebih dari setengah aset didanai oleh utang berbunga.'),
      methodologyNote: totalAssetsStmt.isZero() ? 'Total Aset belum tersedia pada input neraca.' : 'Point-in-time Total Debt dibagi Total Assets.',
    }),
    buildSingleRatio({
      code: 'INTEREST_COVERAGE',
      category: 'SOLVENCY',
      name: 'Interest Coverage Ratio',
      formula: 'EBIT / Interest Expense',
      numeratorLabel: 'EBIT',
      numeratorDec: ebit,
      denominatorLabel: 'Interest Expense',
      denominatorDec: effIntExp,
      unit: 'x',
      accountSources: ['4000 Pendapatan', '5000 HPP', '6000 OPEX', '7100 Beban Bunga'],
      reportingPeriod: period,
      entity: entityName,
      currency: reportingCurrency,
      previousResult: prevMap.INTEREST_COVERAGE,
      industryBenchmark: b.INTEREST_COVERAGE,
      interpretFn: (v) => (v.gte('3.0') ? 'Laba operasional sangat aman menutup beban bunga (>= 3.0x).' : v.gte('1.5') ? 'Kemampuan bayar bunga cukup ketat.' : 'Kritis: laba operasional hampir tidak menutup bunga.'),
      methodologyNote: 'Flow-to-flow periode yang sama (EBIT periode berjalan / Beban Bunga periode berjalan).',
    }),
    buildSingleRatio({
      code: 'DSCR',
      category: 'SOLVENCY',
      name: 'Debt Service Coverage Ratio (DSCR)',
      formula: 'Cash Available for Debt Service / (Interest + Annualized Principal)',
      numeratorLabel: 'CADS',
      numeratorDec: cads,
      denominatorLabel: 'Total Debt Service',
      denominatorDec: totalDebtService,
      unit: 'x',
      accountSources: ['OCF / EBITDA - Tax', '7100 Beban Bunga + Jadwal Cicilan Pokok'],
      reportingPeriod: period,
      entity: entityName,
      currency: reportingCurrency,
      previousResult: prevMap.DSCR,
      industryBenchmark: b.DSCR,
      interpretFn: (v) => (v.gte('1.25') ? 'Memenuhi standar covenant perbankan sehat (>= 1.25x).' : v.gte('1.0') ? 'Ruang aman tipis terhadap covenant DSCR.' : 'Pelanggaran/risiko gagal bayar kewajiban utang (< 1.0x).'),
      methodologyNote: 'Menggunakan OCF aktual (bila > 0) atau (EBITDA - Pajak) dibagi kewajiban bunga dan amortisasi pokok 10%.',
    }),
    buildSingleRatio({
      code: 'GROSS_PROFIT_MARGIN',
      category: 'PROFITABILITY',
      name: 'Gross Profit Margin',
      formula: '(Revenue - COGS) / Revenue × 100%',
      numeratorLabel: 'Gross Profit',
      numeratorDec: grossProfit,
      denominatorLabel: 'Revenue',
      denominatorDec: rev,
      multiply100: true,
      unit: '%',
      accountSources: ['4000 Pendapatan Usaha', '5000 Beban Pokok Penjualan'],
      reportingPeriod: period,
      entity: entityName,
      currency: reportingCurrency,
      previousResult: prevMap.GROSS_PROFIT_MARGIN,
      industryBenchmark: b.GROSS_PROFIT_MARGIN,
      interpretFn: (v) => (v.gte('30') ? 'Margin kotor sehat dengan daya tawar harga baik.' : 'Margin kotor ketat; awasi efisiensi HPP dan komoditas.'),
      methodologyNote: 'Flow-to-flow atas pendapatan dan HPP periode berjalan.',
    }),
    buildSingleRatio({
      code: 'OPERATING_PROFIT_MARGIN',
      category: 'PROFITABILITY',
      name: 'Operating Profit Margin',
      formula: 'EBIT / Revenue × 100%',
      numeratorLabel: 'Operating Income (EBIT)',
      numeratorDec: ebit,
      denominatorLabel: 'Revenue',
      denominatorDec: rev,
      multiply100: true,
      unit: '%',
      accountSources: ['4000 Pendapatan', '5000 HPP', '6000 Beban Operasional'],
      reportingPeriod: period,
      entity: entityName,
      currency: reportingCurrency,
      previousResult: prevMap.OPERATING_PROFIT_MARGIN,
      industryBenchmark: b.OPERATING_PROFIT_MARGIN,
      interpretFn: (v) => (v.gte('15') ? 'Efisiensi operasional inti sangat solid.' : v.gte('5') ? 'Profitabilitas operasional positif moderat.' : 'Margin operasional tertekan atau negatif.'),
      methodologyNote: 'Flow-to-flow EBIT terhadap total pendapatan.',
    }),
    buildSingleRatio({
      code: 'NET_PROFIT_MARGIN',
      category: 'PROFITABILITY',
      name: 'Net Profit Margin',
      formula: 'Net Income / Revenue × 100%',
      numeratorLabel: 'Net Income',
      numeratorDec: netInc,
      denominatorLabel: 'Revenue',
      denominatorDec: rev,
      multiply100: true,
      unit: '%',
      accountSources: ['4000 Pendapatan', '9000 Laba Bersih'],
      reportingPeriod: period,
      entity: entityName,
      currency: reportingCurrency,
      previousResult: prevMap.NET_PROFIT_MARGIN,
      industryBenchmark: b.NET_PROFIT_MARGIN,
      interpretFn: (v) => (v.gte('10') ? 'Konversi pendapatan menjadi laba bersih sangat baik.' : v.gte('0') ? 'Profitabilitas bersih positif.' : 'Perusahaan mengalami rugi bersih pada periode ini.'),
      methodologyNote: 'Flow-to-flow laba bersih terhadap total pendapatan.',
    }),
    buildSingleRatio({
      code: 'RETURN_ON_ASSETS',
      category: 'PROFITABILITY',
      name: 'Return on Assets (ROA)',
      formula: 'Net Income / Average Total Assets × 100%',
      numeratorLabel: 'Net Income',
      numeratorDec: netInc,
      denominatorLabel: 'Average Total Assets',
      denominatorDec: avgAssetsInfo.value,
      multiply100: true,
      unit: '%',
      accountSources: ['9000 Laba Bersih', '1000 Total Aset'],
      reportingPeriod: period,
      entity: entityName,
      currency: reportingCurrency,
      previousResult: prevMap.RETURN_ON_ASSETS,
      industryBenchmark: b.RETURN_ON_ASSETS,
      missingReason: totalAssetsStmt.isZero() ? 'N/A — Total Aset neraca belum diisi pada periode ini.' : null,
      interpretFn: (v) => (v.gte('5') ? 'Produktivitas pemanfaatan aset menghasilkan laba sangat baik.' : 'Imbal hasil atas aset relatif rendah.'),
      methodologyNote: avgAssetsInfo.usedAverage ? 'Flow terhadap rata-rata saldo awal & akhir Total Aset.' : 'Menggunakan closing Total Aset karena saldo awal belum tersedia.',
    }),
    buildSingleRatio({
      code: 'RETURN_ON_EQUITY',
      category: 'PROFITABILITY',
      name: 'Return on Equity (ROE)',
      formula: 'Net Income / Average Total Equity × 100%',
      numeratorLabel: 'Net Income',
      numeratorDec: netInc,
      denominatorLabel: 'Average Total Equity',
      denominatorDec: avgEquityInfo.value,
      multiply100: true,
      unit: '%',
      accountSources: ['9000 Laba Bersih', '3100 Total Ekuitas'],
      reportingPeriod: period,
      entity: entityName,
      currency: reportingCurrency,
      previousResult: prevMap.RETURN_ON_EQUITY,
      industryBenchmark: b.RETURN_ON_EQUITY,
      interpretFn: (v) => (v.gte('12') ? 'Imbal hasil bagi pemegang saham atraktif (>= 12%).' : 'Imbal hasil ekuitas moderat/rendah.'),
      methodologyNote: avgEquityInfo.usedAverage ? 'Flow terhadap rata-rata saldo awal & akhir Ekuitas.' : 'Menggunakan closing Ekuitas karena saldo awal belum tersedia.',
    }),
    buildSingleRatio({
      code: 'ASSET_TURNOVER',
      category: 'EFFICIENCY',
      name: 'Asset Turnover',
      formula: 'Revenue / Average Total Assets',
      numeratorLabel: 'Revenue',
      numeratorDec: rev,
      denominatorLabel: 'Average Total Assets',
      denominatorDec: avgAssetsInfo.value,
      unit: 'x',
      accountSources: ['4000 Pendapatan', '1000 Total Aset'],
      reportingPeriod: period,
      entity: entityName,
      currency: reportingCurrency,
      previousResult: prevMap.ASSET_TURNOVER,
      industryBenchmark: b.ASSET_TURNOVER,
      missingReason: totalAssetsStmt.isZero() ? 'N/A — Total Aset neraca belum diisi pada periode ini.' : null,
      interpretFn: (v) => (v.gte('1.0') ? 'Perputaran aset efektif menghasilkan pendapatan.' : 'Bisnis padat modal atau utilisasi aset dapat ditingkatkan.'),
      methodologyNote: avgAssetsInfo.usedAverage ? 'Revenue periode dibagi rata-rata Total Aset.' : 'Menggunakan closing Total Aset karena saldo awal belum tersedia.',
    }),
    buildSingleRatio({
      code: 'INVENTORY_TURNOVER',
      category: 'EFFICIENCY',
      name: 'Inventory Turnover',
      formula: 'COGS / Average Inventory',
      numeratorLabel: 'Cost of Goods Sold',
      numeratorDec: cogs,
      denominatorLabel: 'Average Inventory',
      denominatorDec: avgInvInfo.value,
      unit: 'x',
      accountSources: ['5000 Beban Pokok Penjualan', '1130 Persediaan'],
      reportingPeriod: period,
      entity: entityName,
      currency: reportingCurrency,
      previousResult: prevMap.INVENTORY_TURNOVER,
      industryBenchmark: b.INVENTORY_TURNOVER,
      interpretFn: (v) => (v.gte('6.0') ? 'Perputaran persediaan cepat, risiko stok usang rendah.' : 'Perputaran persediaan relatif lambat; evaluasi DIO.'),
      methodologyNote: avgInvInfo.usedAverage ? 'COGS dibagi rata-rata saldo awal & akhir Persediaan.' : 'Menggunakan closing Persediaan karena saldo awal belum tersedia.',
    }),
    buildSingleRatio({
      code: 'RECEIVABLE_TURNOVER',
      category: 'EFFICIENCY',
      name: 'Receivable Turnover',
      formula: 'Net Credit Sales / Average Trade Receivables',
      numeratorLabel: 'Net Credit Sales',
      numeratorDec: creditSales,
      denominatorLabel: 'Average Trade Receivables',
      denominatorDec: avgArInfo.value,
      unit: 'x',
      accountSources: ['4100 Penjualan Kredit', '1120 Piutang Usaha'],
      reportingPeriod: period,
      entity: entityName,
      currency: reportingCurrency,
      previousResult: prevMap.RECEIVABLE_TURNOVER,
      industryBenchmark: b.RECEIVABLE_TURNOVER,
      missingReason: creditSales.isZero() ? 'N/A — Data Net Credit Sales belum diisi eksplisit.' : null,
      interpretFn: (v) => (v.gte('8.0') ? 'Penagihan piutang pelanggan sangat efisien.' : 'Kecepatan penagihan piutang perlu dipantau.'),
      methodologyNote: avgArInfo.usedAverage ? 'Penjualan kredit dibagi rata-rata saldo awal & akhir Piutang Usaha.' : 'Menggunakan closing Piutang Usaha karena saldo awal belum tersedia.',
    }),
    buildSingleRatio({
      code: 'PAYABLE_TURNOVER',
      category: 'EFFICIENCY',
      name: 'Payable Turnover',
      formula: 'Credit Purchases / Average Trade Payables',
      numeratorLabel: 'Credit Purchases',
      numeratorDec: creditPurchases,
      denominatorLabel: 'Average Trade Payables',
      denominatorDec: avgApInfo.value,
      unit: 'x',
      accountSources: ['5100 Pembelian Kredit Pemasok', '2110 Utang Usaha'],
      reportingPeriod: period,
      entity: entityName,
      currency: reportingCurrency,
      previousResult: prevMap.PAYABLE_TURNOVER,
      industryBenchmark: b.PAYABLE_TURNOVER,
      missingReason: creditPurchases.isZero() ? 'N/A — Data Credit Purchases belum diisi (tidak boleh diasumsikan = COGS tanpa dasar).' : null,
      interpretFn: (v) => (v.lte('8.0') ? 'Perusahaan mengoptimalkan jangka waktu pembayaran pemasok.' : 'Pembayaran ke pemasok sangat cepat; peluang negosiasi DPO.'),
      methodologyNote: avgApInfo.usedAverage ? 'Pembelian kredit dibagi rata-rata saldo awal & akhir Utang Usaha.' : 'Menggunakan closing Utang Usaha karena saldo awal belum tersedia.',
    }),
  ];

  const available = ratios.filter((r) => r.result !== null).length;
  return {
    formulaVersion: '3.0.0',
    calculatedAt: nowIso,
    entity: entityName,
    reportingPeriod: period,
    currency: reportingCurrency,
    usedOpeningBalanceAverage: usedAvg,
    ratios,
    summaryCounts: {
      total: ratios.length,
      available,
      unavailable: ratios.length - available,
    },
  };
}

export type StressScenarioType =
  | 'REVENUE_DECLINE'
  | 'COLLECTION_DELAY'
  | 'CUSTOMER_DEFAULT'
  | 'OP_COST_INCREASE'
  | 'SUPPLIER_PRICE_INCREASE'
  | 'INTEREST_RATE_HIKE'
  | 'FX_DEPRECIATION'
  | 'FX_APPRECIATION'
  | 'COMMODITY_PRICE_SHOCK'
  | 'DEBT_REFINANCING_FAILURE'
  | 'LIQUIDITY_SHORTAGE'
  | 'COMBINED_STRESS';

export interface StressTestParameters {
  stressType: StressScenarioType;
  scenarioName: string;
  revenueDeclinePct?: string;
  collectionDelayDays?: number;
  customerDefaultPct?: string;
  opCostIncreasePct?: string;
  supplierPriceIncreasePct?: string;
  interestRateHikeBps?: string;
  fxShockPct?: string; // positive = depreciation of local currency vs USD
  commodityShockPct?: string;
  refinancingShortfallPct?: string;
  emergencyCashFreezeDecimal?: string;
}

export interface StressTestBaselineInput {
  currencyCode: CurrencyCode;
  availableCash: string;
  minimumOperatingCash: string;
  annualRevenue: string;
  annualCogs: string;
  annualOpex: string;
  totalDebt: string;
  annualInterestExpense: string;
  tradeReceivables: string;
  netFxExposure: string;
  netCommodityExposure: string;
  currentRatio: string | null;
  dscr: string | null;
  debtToEquity: string | null;
  totalEquity: string;
  currentLiabilities: string;
  currentAssets: string;
  maturingDebt12M: string;
}

export interface StressTestOutput {
  stressType: StressScenarioType;
  scenarioName: string;
  currencyCode: CurrencyCode;
  baseline: StressTestBaselineInput;
  stressAssumptions: Record<string, string | number>;
  affectedVariables: string[];
  calculationResult: {
    stressedRevenue: string;
    stressedCogs: string;
    stressedOpex: string;
    stressedEbitda: string;
    stressedInterestExpense: string;
    stressedEndingCash: string;
    netCashImpact: string;
  };
  liquidityImpact: string;
  cashRunwayImpactMonths: string | null;
  ratioImpact: {
    baselineCurrentRatio: string | null;
    stressedCurrentRatio: string | null;
    baselineDscr: string | null;
    stressedDscr: string | null;
    baselineNetMarginPct: string | null;
    stressedNetMarginPct: string | null;
  };
  riskSeverity: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';
  mitigationOptions: string[];
  testTimestamp: string;
}

export function runStressTestEngine(baseline: StressTestBaselineInput, params: StressTestParameters): StressTestOutput {
  const cash0 = d(baseline.availableCash);
  const minCash = d(baseline.minimumOperatingCash);
  const rev0 = d(baseline.annualRevenue);
  const cogs0 = d(baseline.annualCogs);
  const opex0 = d(baseline.annualOpex);
  const debt0 = d(baseline.totalDebt);
  const int0 = d(baseline.annualInterestExpense);
  const ar0 = d(baseline.tradeReceivables);
  const fx0 = d(baseline.netFxExposure);
  const cmd0 = d(baseline.netCommodityExposure);
  const cl0 = d(baseline.currentLiabilities);
  const ca0 = d(baseline.currentAssets);
  const maturing0 = d(baseline.maturingDebt12M);

  const defaults: Record<StressScenarioType, Record<string, string | number>> = {
    REVENUE_DECLINE: { revenueDeclinePct: params.revenueDeclinePct ?? '20' },
    COLLECTION_DELAY: { collectionDelayDays: params.collectionDelayDays ?? 30 },
    CUSTOMER_DEFAULT: { customerDefaultPct: params.customerDefaultPct ?? '15' },
    OP_COST_INCREASE: { opCostIncreasePct: params.opCostIncreasePct ?? '18' },
    SUPPLIER_PRICE_INCREASE: { supplierPriceIncreasePct: params.supplierPriceIncreasePct ?? '15' },
    INTEREST_RATE_HIKE: { interestRateHikeBps: params.interestRateHikeBps ?? '250' },
    FX_DEPRECIATION: { fxShockPct: params.fxShockPct ?? '12' },
    FX_APPRECIATION: { fxShockPct: params.fxShockPct ?? '-10' },
    COMMODITY_PRICE_SHOCK: { commodityShockPct: params.commodityShockPct ?? '22' },
    DEBT_REFINANCING_FAILURE: { refinancingShortfallPct: params.refinancingShortfallPct ?? '100' },
    LIQUIDITY_SHORTAGE: { emergencyCashFreezeDecimal: params.emergencyCashFreezeDecimal ?? toMoneyString(cash0.times('0.35')) },
    COMBINED_STRESS: {
      revenueDeclinePct: params.revenueDeclinePct ?? '15',
      collectionDelayDays: params.collectionDelayDays ?? 21,
      opCostIncreasePct: params.opCostIncreasePct ?? '10',
      interestRateHikeBps: params.interestRateHikeBps ?? '175',
      fxShockPct: params.fxShockPct ?? '10',
      commodityShockPct: params.commodityShockPct ?? '15',
    },
  };

  const assumptions = defaults[params.stressType];
  let stressedRev = rev0;
  let stressedCogs = cogs0;
  let stressedOpex = opex0;
  let stressedInt = int0;
  let directCashDrain = new Decimal(0);
  const affectedVariables: string[] = [];

  const revDecline = d(assumptions.revenueDeclinePct ?? 0).dividedBy(100);
  if (!revDecline.isZero()) {
    stressedRev = rev0.times(new Decimal(1).minus(revDecline));
    // Variable COGS scales 70% with revenue decline; 30% fixed overhead remains
    stressedCogs = cogs0.times(new Decimal(1).minus(revDecline.times('0.70')));
    affectedVariables.push('Revenue (-' + d(assumptions.revenueDeclinePct ?? 0).toFixed(1) + '%)', 'Gross Margin');
  }

  const delayDays = Number(assumptions.collectionDelayDays ?? 0);
  if (delayDays > 0) {
    const delayedCash = rev0.dividedBy(365).times(delayDays);
    directCashDrain = directCashDrain.plus(delayedCash);
    affectedVariables.push(`AR Collection Delay (+${delayDays} hari)`);
  }

  const defaultPct = d(assumptions.customerDefaultPct ?? 0).dividedBy(100);
  if (!defaultPct.isZero()) {
    const writeOff = ar0.times(defaultPct);
    directCashDrain = directCashDrain.plus(writeOff);
    stressedOpex = stressedOpex.plus(writeOff);
    affectedVariables.push(`Customer Bad Debt Write-Off (${d(assumptions.customerDefaultPct ?? 0).toFixed(1)}% AR)`);
  }

  const opCostInc = d(assumptions.opCostIncreasePct ?? 0).dividedBy(100);
  if (!opCostInc.isZero()) {
    stressedOpex = stressedOpex.times(new Decimal(1).plus(opCostInc));
    affectedVariables.push(`Operating Expense (+${d(assumptions.opCostIncreasePct ?? 0).toFixed(1)}%)`);
  }

  const supplierInc = d(assumptions.supplierPriceIncreasePct ?? 0).dividedBy(100);
  if (!supplierInc.isZero()) {
    stressedCogs = stressedCogs.times(new Decimal(1).plus(supplierInc));
    affectedVariables.push(`COGS / Supplier Price (+${d(assumptions.supplierPriceIncreasePct ?? 0).toFixed(1)}%)`);
  }

  const rateHikeBps = d(assumptions.interestRateHikeBps ?? 0);
  if (!rateHikeBps.isZero()) {
    const extraInt = debt0.times(rateHikeBps.dividedBy(10000));
    stressedInt = stressedInt.plus(extraInt);
    affectedVariables.push(`Interest Expense (+${rateHikeBps.toFixed(0)} bps)`);
  }

  const fxShock = d(assumptions.fxShockPct ?? 0).dividedBy(100);
  if (!fxShock.isZero()) {
    // Negative netFxExposure means net liability in FX -> depreciation causes loss
    const fxImpact = fx0.times(fxShock);
    if (fxImpact.isNegative()) {
      directCashDrain = directCashDrain.plus(fxImpact.abs());
    } else if (params.stressType === 'FX_APPRECIATION') {
      // Appreciation reduces value of net positive foreign receivables/revenue
      directCashDrain = directCashDrain.plus(fxImpact.abs());
    }
    affectedVariables.push(`FX Rate Movement (${d(assumptions.fxShockPct ?? 0).toFixed(1)}%)`);
  }

  const cmdShock = d(assumptions.commodityShockPct ?? 0).dividedBy(100);
  if (!cmdShock.isZero()) {
    const cmdImpact = cmd0.abs().times(cmdShock);
    stressedCogs = stressedCogs.plus(cmdImpact);
    affectedVariables.push(`Commodity Cost Shock (${d(assumptions.commodityShockPct ?? 0).toFixed(1)}%)`);
  }

  const refiShortfall = d(assumptions.refinancingShortfallPct ?? 0).dividedBy(100);
  if (!refiShortfall.isZero()) {
    const matCashOut = (maturing0.greaterThan(0) ? maturing0 : debt0.times('0.25')).times(refiShortfall);
    directCashDrain = directCashDrain.plus(matCashOut);
    affectedVariables.push('Maturing Debt Principal Refinancing Shortfall');
  }

  const cashFreeze = d(assumptions.emergencyCashFreezeDecimal ?? 0);
  if (!cashFreeze.isZero()) {
    directCashDrain = directCashDrain.plus(cashFreeze);
    affectedVariables.push('Available Cash Restriction / Liquidity Freeze');
  }

  const baseEbitda = rev0.minus(cogs0).minus(opex0);
  const stressedEbitda = stressedRev.minus(stressedCogs).minus(stressedOpex);
  const ebitdaDelta = stressedEbitda.minus(baseEbitda);
  const interestDelta = stressedInt.minus(int0);

  const netCashImpact = ebitdaDelta.minus(interestDelta).minus(directCashDrain);
  const stressedEndingCash = cash0.plus(netCashImpact);
  const liquidityGapAfterStress = stressedEndingCash.minus(minCash);

  // Stressed monthly net burn -> Cash Runway
  const stressedAnnualNetCf = stressedEbitda.minus(stressedInt).minus(directCashDrain.dividedBy(2));
  const stressedMonthlyCf = stressedAnnualNetCf.dividedBy(12);
  let stressedRunwayMonths: string | null = null;
  if (stressedMonthlyCf.isNegative()) {
    const baseCashForRunway = stressedEndingCash.greaterThan(0) ? stressedEndingCash : cash0;
    const burn = stressedMonthlyCf.abs();
    stressedRunwayMonths = burn.greaterThan(0) ? baseCashForRunway.dividedBy(burn).toFixed(1) : null;
  }

  const stressedCa = ca0.plus(netCashImpact).lessThan(0) ? new Decimal(0) : ca0.plus(netCashImpact);
  const stressedCr = cl0.greaterThan(0) ? toRatioString(stressedCa.dividedBy(cl0), 2) : null;
  const totalDebtService = stressedInt.plus(debt0.times('0.10'));
  const stressedDscr = totalDebtService.greaterThan(0) ? toRatioString(stressedEbitda.dividedBy(totalDebtService), 2) : null;
  const baseNetMargin = rev0.greaterThan(0) ? toRatioString(baseEbitda.minus(int0).dividedBy(rev0).times(100), 2) : null;
  const stressedNetMargin = stressedRev.greaterThan(0) ? toRatioString(stressedEbitda.minus(stressedInt).dividedBy(stressedRev).times(100), 2) : null;

  let severity: 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL' = 'LOW';
  if (stressedEndingCash.isNegative() || (stressedDscr !== null && d(stressedDscr).lessThan('1.0'))) {
    severity = 'CRITICAL';
  } else if (liquidityGapAfterStress.isNegative() || (stressedCurrentBelow(stressedCr))) {
    severity = 'HIGH';
  } else if (netCashImpact.abs().greaterThan(cash0.times('0.15'))) {
    severity = 'MODERATE';
  }

  const mitigations = buildStressMitigations(params.stressType, severity);

  return {
    stressType: params.stressType,
    scenarioName: params.scenarioName,
    currencyCode: baseline.currencyCode,
    baseline,
    stressAssumptions: assumptions,
    affectedVariables,
    calculationResult: {
      stressedRevenue: toMoneyString(stressedRev),
      stressedCogs: toMoneyString(stressedCogs),
      stressedOpex: toMoneyString(stressedOpex),
      stressedEbitda: toMoneyString(stressedEbitda),
      stressedInterestExpense: toMoneyString(stressedInt),
      stressedEndingCash: toMoneyString(stressedEndingCash),
      netCashImpact: toMoneyString(netCashImpact),
    },
    liquidityImpact: toMoneyString(liquidityGapAfterStress),
    cashRunwayImpactMonths: stressedRunwayMonths,
    ratioImpact: {
      baselineCurrentRatio: baseline.currentRatio,
      stressedCurrentRatio: stressedCr,
      baselineDscr: baseline.dscr,
      stressedDscr,
      baselineNetMarginPct: baseNetMargin,
      stressedNetMarginPct: stressedNetMargin,
    },
    riskSeverity: severity,
    mitigationOptions: mitigations,
    testTimestamp: new Date().toISOString(),
  };
}

function stressedCurrentBelow(cr: string | null): boolean {
  return cr !== null && d(cr).lessThan('1.1');
}

function buildStressMitigations(stressType: StressScenarioType, severity: string): string[] {
  const base: Record<StressScenarioType, string[]> = {
    REVENUE_DECLINE: ['Aktifkan program efisiensi OPEX non-esensial dan tunda CAPEX ekspansi', 'Optimalkan kanal penjualan margin tinggi'],
    COLLECTION_DELAY: ['Perketat kredit limit pelanggan berisiko dan tawarkan diskon pelunasan cepat', 'Aktifkan fasilitas anjak piutang / SCF'],
    CUSTOMER_DEFAULT: ['Eksekusi jaminan bank garansi / asuransi kredit dagang', 'Review provisi piutang dan hentikan pengiriman kredit baru'],
    OP_COST_INCREASE: ['Renegosiasi kontrak vendor logistik/utilitas dan kunci tarif energi', 'Otomatisasi proses operasional berbiaya tinggi'],
    SUPPLIER_PRICE_INCREASE: ['Terapkan multi-sourcing pemasok alternatif dan kontrak harga jangka menengah', 'Tinjau mekanisme pass-through harga jual'],
    INTEREST_RATE_HIKE: ['Konversi utang floating ke fixed rate atau interest rate swap', 'Gunakan excess cash untuk pelunasan sebagian utang berbunga tinggi'],
    FX_DEPRECIATION: ['Tingkatkan rasio hedging FX (Forward/NDF) minimal 60–80% eksposur bersih', 'Cocokkan mata uang pendapatan dan beban (natural hedging)'],
    FX_APPRECIATION: ['Lindungi nilai penerimaan ekspor berdenominasi valas dengan forward contract', 'Revisi anggaran pendapatan ekspor pada nilai tukar konservatif'],
    COMMODITY_PRICE_SHOCK: ['Kunci harga bahan baku melalui kontrak offtake/swap jangka pendek', 'Jaga stok pengaman strategis pada level biaya rendah'],
    DEBT_REFINANCING_FAILURE: ['Siapkan committed standby credit facility 6 bulan sebelum jatuh tempo', 'Pertahankan kas minimum di atas jadwal cicilan kuartalan'],
    LIQUIDITY_SHORTAGE: ['Sentralisasi kas anak usaha via cash pooling ke rekening induk', 'Prioritaskan pembayaran esensial dan tunda dividen/CAPEX'],
    COMBINED_STRESS: ['Bentuk komite krisis likuiditas mingguan dan aktivasi seluruh fasilitas kredit siaga', 'Terapkan pemotongan biaya bertahap serta akselerasi penagihan AR'],
  };
  const opts = [...base[stressType]];
  if (severity === 'CRITICAL') {
    opts.unshift('DARURAT: Proyeksi kas menembus batas negatif atau melanggar DSCR — wajib eskalasi segera ke CFO/Direksi.');
  }
  return opts;
}

export interface ScenarioCompareMetricRow {
  metricKey: string;
  metricLabel: string;
  baseValue: string | null;
  targetValue: string | null;
  diffAmount: string | null;
  diffPct: string | null;
  unit: string;
}

export interface ScenarioComparisonReport {
  baseScenarioId: string;
  baseScenarioName: string;
  targetScenarioId: string;
  targetScenarioName: string;
  currencyCode: CurrencyCode;
  metrics: ScenarioCompareMetricRow[];
  impactSummary: string;
}

export function compareScenariosEngine(params: {
  currencyCode: CurrencyCode;
  base: {
    id: string;
    name: string;
    revenue: string;
    expenses: string;
    netCashFlow: string;
    closingCash: string;
    liquidityGap: string;
    debt: string;
    workingCapital: string;
    currentRatio: string | null;
    dscr: string | null;
  };
  target: {
    id: string;
    name: string;
    revenue: string;
    expenses: string;
    netCashFlow: string;
    closingCash: string;
    liquidityGap: string;
    debt: string;
    workingCapital: string;
    currentRatio: string | null;
    dscr: string | null;
  };
}): ScenarioComparisonReport {
  const buildRow = (key: string, label: string, bVal: string | null, tVal: string | null, unit: string): ScenarioCompareMetricRow => {
    if (bVal === null || tVal === null) {
      return { metricKey: key, metricLabel: label, baseValue: bVal, targetValue: tVal, diffAmount: null, diffPct: null, unit };
    }
    const bv = d(bVal);
    const tv = d(tVal);
    const diff = tv.minus(bv);
    const pct = safeDiv(diff, bv.abs())?.times(100).toFixed(2) ?? null;
    return {
      metricKey: key,
      metricLabel: label,
      baseValue: unit === 'x' ? bv.toFixed(2) : toMoneyString(bv),
      targetValue: unit === 'x' ? tv.toFixed(2) : toMoneyString(tv),
      diffAmount: unit === 'x' ? diff.toFixed(2) : toMoneyString(diff),
      diffPct: pct,
      unit,
    };
  };

  const metrics: ScenarioCompareMetricRow[] = [
    buildRow('revenue', 'Pendapatan (Revenue)', params.base.revenue, params.target.revenue, params.currencyCode),
    buildRow('expenses', 'Total Beban (COGS + OPEX)', params.base.expenses, params.target.expenses, params.currencyCode),
    buildRow('netCashFlow', 'Arus Kas Bersih (OCF/FCF)', params.base.netCashFlow, params.target.netCashFlow, params.currencyCode),
    buildRow('closingCash', 'Saldo Kas Akhir (Closing Cash)', params.base.closingCash, params.target.closingCash, params.currencyCode),
    buildRow('liquidityGap', 'Liquidity Gap vs Min Cash', params.base.liquidityGap, params.target.liquidityGap, params.currencyCode),
    buildRow('debt', 'Total Utang Berbunga', params.base.debt, params.target.debt, params.currencyCode),
    buildRow('workingCapital', 'Modal Kerja (Working Capital)', params.base.workingCapital, params.target.workingCapital, params.currencyCode),
    buildRow('currentRatio', 'Current Ratio', params.base.currentRatio, params.target.currentRatio, 'x'),
    buildRow('dscr', 'DSCR', params.base.dscr, params.target.dscr, 'x'),
  ];

  const cashDiff = d(params.target.closingCash).minus(d(params.base.closingCash));
  const impactSummary =
    cashDiff.greaterThan(0)
      ? `Skenario ${params.target.name} meningkatkan proyeksi kas akhir sebesar +${toMoneyString(cashDiff)} ${params.currencyCode} dibanding ${params.base.name}.`
      : cashDiff.isNegative()
        ? `Skenario ${params.target.name} menekan proyeksi kas akhir sebesar ${toMoneyString(cashDiff)} ${params.currencyCode} dibanding ${params.base.name}.`
        : `Skenario ${params.target.name} menghasilkan saldo kas akhir identik dengan ${params.base.name}.`;

  return {
    baseScenarioId: params.base.id,
    baseScenarioName: params.base.name,
    targetScenarioId: params.target.id,
    targetScenarioName: params.target.name,
    currencyCode: params.currencyCode,
    metrics,
    impactSummary,
  };
}

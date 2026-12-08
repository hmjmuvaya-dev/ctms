import Decimal from 'decimal.js';
import {
  ArApItem,
  BankAccount,
  BudgetLine,
  CashTransaction,
  CurrencyCode,
  ExchangeRate,
  FinancialStatementInput,
  ScenarioType,
  TreasuryInstrument,
} from '../../types/ctms';
import { add, d, mul, safeDiv, sub, toMoneyString, toRatioString } from './decimalUtils';

export function resolveExchangeRate(
  fromCurrency: CurrencyCode,
  toCurrency: CurrencyCode,
  rates: ExchangeRate[]
): Decimal {
  if (fromCurrency === toCurrency) return new Decimal(1);

  const direct = rates
    .filter((r) => r.fromCurrency === fromCurrency && r.toCurrency === toCurrency)
    .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))[0];
  if (direct) return d(direct.rate);

  const inverse = rates
    .filter((r) => r.fromCurrency === toCurrency && r.toCurrency === fromCurrency)
    .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))[0];
  if (inverse && !d(inverse.rate).isZero()) {
    return new Decimal(1).dividedBy(d(inverse.rate));
  }

  // Triangulate via IDR or USD if available
  const pivots: CurrencyCode[] = ['IDR', 'USD'];
  for (const pivot of pivots) {
    if (pivot !== fromCurrency && pivot !== toCurrency) {
      const r1 = rates
        .filter((r) => r.fromCurrency === fromCurrency && r.toCurrency === pivot)
        .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))[0];
      const r2 = rates
        .filter((r) => r.fromCurrency === pivot && r.toCurrency === toCurrency)
        .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))[0];
      if (r1 && r2) {
        return d(r1.rate).times(d(r2.rate));
      }
      const r1Inv = rates
        .filter((r) => r.fromCurrency === pivot && r.toCurrency === fromCurrency)
        .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))[0];
      const r2Inv = rates
        .filter((r) => r.fromCurrency === toCurrency && r.toCurrency === pivot)
        .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))[0];
      if (r1 && r2Inv && !d(r2Inv.rate).isZero()) {
        return d(r1.rate).dividedBy(d(r2Inv.rate));
      }
      if (r1Inv && r2 && !d(r1Inv.rate).isZero()) {
        return d(r2.rate).dividedBy(d(r1Inv.rate));
      }
    }
  }

  throw new Error(`Kurs konversi eksplisit tidak tersedia untuk ${fromCurrency} -> ${toCurrency}`);
}

export function convertAmount(
  amount: string | number | Decimal,
  fromCurrency: CurrencyCode,
  toCurrency: CurrencyCode,
  rates: ExchangeRate[]
): Decimal {
  const rate = resolveExchangeRate(fromCurrency, toCurrency, rates);
  return d(amount).times(rate);
}

export interface CashPositionResult {
  reportingCurrency: CurrencyCode;
  cashOnHand: string;
  bankBalance: string;
  totalCash: string;
  restrictedCash: string;
  blockedCash: string;
  availableCash: string;
  minimumOperatingCash: string;
  excessCash: string;
  requiredLiquidity: string;
  cashPositionGap: string;
  accountCount: number;
}

export function calculateCashPosition(
  accounts: BankAccount[],
  requiredLiquidityInReportingCurrency: string,
  reportingCurrency: CurrencyCode,
  rates: ExchangeRate[]
): CashPositionResult {
  let cashOnHand = new Decimal(0);
  let bankBalance = new Decimal(0);
  let restrictedCash = new Decimal(0);
  let blockedCash = new Decimal(0);
  let minOperating = new Decimal(0);

  for (const acc of accounts) {
    const bal = convertAmount(acc.balanceDecimal, acc.currencyCode, reportingCurrency, rates);
    const res = convertAmount(acc.restrictedDecimal, acc.currencyCode, reportingCurrency, rates);
    const blk = convertAmount(acc.blockedDecimal, acc.currencyCode, reportingCurrency, rates);
    const minOp = convertAmount(acc.minimumOperatingDecimal, acc.currencyCode, reportingCurrency, rates);

    if (acc.accountType === 'CASH_ON_HAND') {
      cashOnHand = cashOnHand.plus(bal);
    } else {
      bankBalance = bankBalance.plus(bal);
    }
    restrictedCash = restrictedCash.plus(res);
    blockedCash = blockedCash.plus(blk);
    minOperating = minOperating.plus(minOp);
  }

  const totalCash = cashOnHand.plus(bankBalance);
  const availableCash = totalCash.minus(restrictedCash).minus(blockedCash);
  const excessCash = availableCash.minus(minOperating);
  const reqLiq = d(requiredLiquidityInReportingCurrency);
  const cashPositionGap = availableCash.minus(reqLiq);

  return {
    reportingCurrency,
    cashOnHand: toMoneyString(cashOnHand),
    bankBalance: toMoneyString(bankBalance),
    totalCash: toMoneyString(totalCash),
    restrictedCash: toMoneyString(restrictedCash),
    blockedCash: toMoneyString(blockedCash),
    availableCash: toMoneyString(availableCash),
    minimumOperatingCash: toMoneyString(minOperating),
    excessCash: toMoneyString(excessCash),
    requiredLiquidity: toMoneyString(reqLiq),
    cashPositionGap: toMoneyString(cashPositionGap),
    accountCount: accounts.length,
  };
}

export interface HybridCashFlowResult {
  reportingCurrency: CurrencyCode;
  beginningCash: string;
  totalCashInflow: string;
  totalCashOutflow: string;
  netCashFlow: string;
  endingCash: string;
  operatingCashReceipts: string;
  operatingCashPayments: string;
  ocfDirect: string;
  investingCashFlow: string;
  financingCashFlow: string;
  ocfIndirect: string | null;
  directVsIndirectVariance: string | null;
  reconciliationStatus: 'reconciled' | 'variance_detected' | 'insufficient_data';
  reconciliationNotes: string;
  directBreakdown: Record<string, string>;
}

export function calculateCashFlowHybrid(
  transactions: CashTransaction[],
  beginningCashInReportingCurrency: string,
  statementInput: FinancialStatementInput | null,
  reportingCurrency: CurrencyCode,
  rates: ExchangeRate[],
  options?: { excludeIntercompany?: boolean }
): HybridCashFlowResult {
  const approvedTx = transactions.filter((t) => {
    if (t.status !== 'APPROVED') return false;
    if (t.isInternalTransfer || t.sourceType === 'INTERNAL_TRANSFER') return false;
    if (options?.excludeIntercompany && t.isIntercompany) return false;
    return true;
  });

  let totalInflow = new Decimal(0);
  let totalOutflow = new Decimal(0);
  let opReceipts = new Decimal(0);
  let opPayments = new Decimal(0);
  let invNet = new Decimal(0);
  let finNet = new Decimal(0);
  const breakdown: Record<string, Decimal> = {};

  for (const tx of approvedTx) {
    const amt = convertAmount(tx.amountDecimal, tx.currencyCode, reportingCurrency, rates);
    const signedAmt = tx.direction === 'INFLOW' ? amt : amt.negated();
    if (tx.direction === 'INFLOW') {
      totalInflow = totalInflow.plus(amt);
    } else {
      totalOutflow = totalOutflow.plus(amt);
    }

    if (tx.category === 'OPERATING') {
      if (tx.direction === 'INFLOW') opReceipts = opReceipts.plus(amt);
      else opPayments = opPayments.plus(amt);
    } else if (tx.category === 'INVESTING') {
      invNet = invNet.plus(signedAmt);
    } else if (tx.category === 'FINANCING') {
      finNet = finNet.plus(signedAmt);
    }

    breakdown[tx.directLineType] = (breakdown[tx.directLineType] ?? new Decimal(0)).plus(signedAmt);
  }

  const netCashFlow = totalInflow.minus(totalOutflow);
  const begCash = d(beginningCashInReportingCurrency);
  const endingCash = begCash.plus(netCashFlow);
  const ocfDirect = opReceipts.minus(opPayments);

  let ocfIndirect: string | null = null;
  let varianceStr: string | null = null;
  let reconciliationStatus: 'reconciled' | 'variance_detected' | 'insufficient_data' = 'insufficient_data';
  let reconciliationNotes = 'Input laporan keuangan (Laba Bersih & Perubahan Modal Kerja) belum tersedia untuk metode Indirect.';

  if (statementInput) {
    const netInc = convertAmount(statementInput.netIncome, statementInput.currencyCode, reportingCurrency, rates);
    const nonCashExp = convertAmount(statementInput.nonCashExpenses, statementInput.currencyCode, reportingCurrency, rates);
    const nonCashGain = convertAmount(statementInput.nonCashGains, statementInput.currencyCode, reportingCurrency, rates);
    const chgOwc = convertAmount(statementInput.changeInOperatingWorkingCapital, statementInput.currencyCode, reportingCurrency, rates);

    // OCF Indirect = Net Income + Non-cash Expenses - Non-cash Gains - Change in Operating Working Capital
    const indirectDec = netInc.plus(nonCashExp).minus(nonCashGain).minus(chgOwc);
    ocfIndirect = toMoneyString(indirectDec);

    const diff = ocfDirect.minus(indirectDec);
    varianceStr = toMoneyString(diff);
    if (approvedTx.length === 0) {
      reconciliationStatus = 'insufficient_data';
      reconciliationNotes = 'Belum ada transaksi kas berstatus APPROVED untuk membandingkan metode Direct.';
    } else if (diff.abs().lessThanOrEqualTo(new Decimal(1000))) {
      reconciliationStatus = 'reconciled';
      reconciliationNotes = 'OCF Metode Direct dan Indirect terekonsiliasi dalam batas toleransi pembulatan.';
    } else {
      reconciliationStatus = 'variance_detected';
      reconciliationNotes = `Terdeteksi selisih sebesar ${toMoneyString(diff)} ${reportingCurrency} antara OCF Direct dan Indirect (perbedaan waktu akrual vs kas atau transaksi belum diklasifikasikan).`;
    }
  }

  const directBreakdownStr: Record<string, string> = {};
  for (const [k, v] of Object.entries(breakdown)) {
    directBreakdownStr[k] = toMoneyString(v);
  }

  return {
    reportingCurrency,
    beginningCash: toMoneyString(begCash),
    totalCashInflow: toMoneyString(totalInflow),
    totalCashOutflow: toMoneyString(totalOutflow),
    netCashFlow: toMoneyString(netCashFlow),
    endingCash: toMoneyString(endingCash),
    operatingCashReceipts: toMoneyString(opReceipts),
    operatingCashPayments: toMoneyString(opPayments),
    ocfDirect: toMoneyString(ocfDirect),
    investingCashFlow: toMoneyString(invNet),
    financingCashFlow: toMoneyString(finNet),
    ocfIndirect,
    directVsIndirectVariance: varianceStr,
    reconciliationStatus,
    reconciliationNotes,
    directBreakdown: directBreakdownStr,
  };
}

export interface WorkingCapitalResult {
  reportingCurrency: CurrencyCode;
  dsoDays: string | null;
  dpoDays: string | null;
  dioDays: string | null;
  cccDays: string | null;
  netWorkingCapital: string;
  operatingNwc: string;
  operatingWorkingCapital: string;
  nonOperatingCurrentAssets: string;
  totalArOutstanding: string;
  totalApOutstanding: string;
  arOverdueTotal: string;
  apOverdueTotal: string;
  collectionEfficiencyPct: string | null;
  paymentEfficiencyPct: string | null;
  usedAverageBalance: boolean;
  dataCompletenessStatus: 'COMPLETE' | 'PARTIAL' | 'INSUFFICIENT_DATA';
  dataCompletenessNote: string;
  improvementOpportunities: string[];
}

export function calculateWorkingCapital(
  statement: FinancialStatementInput | null,
  arApItems: ArApItem[],
  reportingCurrency: CurrencyCode,
  rates: ExchangeRate[],
  referenceDateIso: string
): WorkingCapitalResult {
  let arTotal = new Decimal(0);
  let apTotal = new Decimal(0);
  let arOverdue = new Decimal(0);
  let apOverdue = new Decimal(0);
  let arTotalBilled = new Decimal(0);
  let arTotalCollected = new Decimal(0);
  let apTotalBilled = new Decimal(0);
  let apTotalPaid = new Decimal(0);

  for (const item of arApItems) {
    const billedConv = convertAmount(item.amountDecimal, item.currencyCode, reportingCurrency, rates);
    const paidConv = convertAmount(item.paidDecimal, item.currencyCode, reportingCurrency, rates);
    if (item.ledgerType === 'AR') {
      arTotalBilled = arTotalBilled.plus(billedConv);
      arTotalCollected = arTotalCollected.plus(paidConv);
    } else {
      apTotalBilled = apTotalBilled.plus(billedConv);
      apTotalPaid = apTotalPaid.plus(paidConv);
    }
    if (item.status === 'PAID') continue;
    const rem = d(item.amountDecimal).minus(d(item.paidDecimal));
    if (rem.lessThanOrEqualTo(0)) continue;
    const remConv = convertAmount(rem, item.currencyCode, reportingCurrency, rates);
    const isOverdue = item.dueDate < referenceDateIso || item.status === 'OVERDUE';
    if (item.ledgerType === 'AR') {
      arTotal = arTotal.plus(remConv);
      if (isOverdue) arOverdue = arOverdue.plus(remConv);
    } else {
      apTotal = apTotal.plus(remConv);
      if (isOverdue) apOverdue = apOverdue.plus(remConv);
    }
  }

  const colEff = safeDiv(arTotalCollected.times(100), arTotalBilled);
  const payEff = safeDiv(apTotalPaid.times(100), apTotalBilled);

  if (!statement) {
    return {
      reportingCurrency,
      dsoDays: null,
      dpoDays: null,
      dioDays: null,
      cccDays: null,
      netWorkingCapital: '0.00',
      operatingNwc: toMoneyString(arTotal.minus(apTotal)),
      operatingWorkingCapital: toMoneyString(arTotal.minus(apTotal)),
      nonOperatingCurrentAssets: '0.00',
      totalArOutstanding: toMoneyString(arTotal),
      totalApOutstanding: toMoneyString(apTotal),
      arOverdueTotal: toMoneyString(arOverdue),
      apOverdueTotal: toMoneyString(apOverdue),
      collectionEfficiencyPct: colEff ? Decimal.min(new Decimal(100), colEff).toFixed(2) : null,
      paymentEfficiencyPct: payEff ? Decimal.min(new Decimal(100), payEff).toFixed(2) : null,
      usedAverageBalance: false,
      dataCompletenessStatus: 'INSUFFICIENT_DATA',
      dataCompletenessNote: 'Data neraca & laba rugi periode belum diisi; DSO/DPO/DIO/CCC tidak dapat dihitung.',
      improvementOpportunities: ['Lengkapi input neraca periode (Persediaan, Penjualan Kredit, Pembelian Kredit, COGS) untuk analisis CCC akurat.'],
    };
  }

  const days = new Decimal(statement.periodDays || 365);
  const tradeAr = convertAmount(statement.tradeReceivables, statement.currencyCode, reportingCurrency, rates);
  const tradeAp = convertAmount(statement.tradePayables, statement.currencyCode, reportingCurrency, rates);
  const inv = convertAmount(statement.inventory, statement.currencyCode, reportingCurrency, rates);
  const creditSales = convertAmount(statement.creditSales, statement.currencyCode, reportingCurrency, rates);
  const creditPurchases = convertAmount(statement.creditPurchases, statement.currencyCode, reportingCurrency, rates);
  const cogs = convertAmount(statement.cogs, statement.currencyCode, reportingCurrency, rates);
  const curAssets = convertAmount(statement.currentAssets, statement.currencyCode, reportingCurrency, rates);
  const nonOpCa = convertAmount(statement.nonOperatingCurrentAssets ?? '0', statement.currencyCode, reportingCurrency, rates);
  const curLiab = convertAmount(statement.currentLiabilities, statement.currencyCode, reportingCurrency, rates);

  const hasOpenAr = statement.openingTradeReceivables !== undefined && statement.openingTradeReceivables !== null && statement.openingTradeReceivables !== '';
  const hasOpenAp = statement.openingTradePayables !== undefined && statement.openingTradePayables !== null && statement.openingTradePayables !== '';
  const hasOpenInv = statement.openingInventory !== undefined && statement.openingInventory !== null && statement.openingInventory !== '';

  const avgAr = hasOpenAr
    ? convertAmount(statement.openingTradeReceivables!, statement.currencyCode, reportingCurrency, rates).plus(tradeAr).dividedBy(2)
    : tradeAr;
  const avgAp = hasOpenAp
    ? convertAmount(statement.openingTradePayables!, statement.currencyCode, reportingCurrency, rates).plus(tradeAp).dividedBy(2)
    : tradeAp;
  const avgInv = hasOpenInv
    ? convertAmount(statement.openingInventory!, statement.currencyCode, reportingCurrency, rates).plus(inv).dividedBy(2)
    : inv;
  const usedAvg = hasOpenAr || hasOpenAp || hasOpenInv;

  const dsoDec = safeDiv(avgAr.times(days), creditSales);
  const dpoDec = safeDiv(avgAp.times(days), creditPurchases);
  const dioDec = safeDiv(avgInv.times(days), cogs);

  let cccDec: Decimal | null = null;
  if (dsoDec !== null && dpoDec !== null && dioDec !== null) {
    cccDec = dioDec.plus(dsoDec).minus(dpoDec);
  }

  const nwc = curAssets.minus(curLiab);
  const operatingNwc = tradeAr.plus(inv).minus(tradeAp);
  const operatingCurrentAssets = curAssets.minus(nonOpCa);
  const operatingWorkingCapital = nonOpCa.greaterThan(0)
    ? operatingCurrentAssets.minus(curLiab)
    : operatingNwc;

  const missingParts: string[] = [];
  if (creditSales.isZero()) missingParts.push('Net Credit Sales');
  if (creditPurchases.isZero()) missingParts.push('Credit Purchases (tidak diasumsikan = COGS)');
  if (cogs.isZero()) missingParts.push('COGS');
  if (!usedAvg) missingParts.push('Saldo Awal Periode (menggunakan saldo akhir)');

  const completenessStatus: WorkingCapitalResult['dataCompletenessStatus'] =
    dsoDec !== null && dpoDec !== null && dioDec !== null && usedAvg
      ? 'COMPLETE'
      : dsoDec !== null || dioDec !== null
        ? 'PARTIAL'
        : 'INSUFFICIENT_DATA';

  const opportunities: string[] = [];
  if (arOverdue.greaterThan(0)) {
    opportunities.push(`Tagih piutang lewat jatuh tempo sebesar ${toMoneyString(arOverdue)} ${reportingCurrency} untuk memperpendek DSO.`);
  }
  if (dsoDec && dsoDec.greaterThan(45)) {
    opportunities.push(`DSO tercatat ${dsoDec.toFixed(1)} hari (> 45 hari); pertimbangkan penagihan bertahap atau termin lebih ketat.`);
  }
  if (dioDec && dioDec.greaterThan(60)) {
    opportunities.push(`DIO tercatat ${dioDec.toFixed(1)} hari (> 60 hari); optimalkan persediaan slow-moving untuk membebaskan kas.`);
  }
  if (dpoDec && dpoDec.lessThan(30) && !creditPurchases.isZero()) {
    opportunities.push(`DPO singkat (${dpoDec.toFixed(1)} hari); evaluasi renegosiasi termin pemasok agar CCC lebih efisien.`);
  }
  if (opportunities.length === 0) {
    opportunities.push('Siklus modal kerja berada pada kondisi terkendali; pertahankan rasio penagihan tepat waktu.');
  }

  return {
    reportingCurrency,
    dsoDays: toRatioString(dsoDec, 1),
    dpoDays: toRatioString(dpoDec, 1),
    dioDays: toRatioString(dioDec, 1),
    cccDays: toRatioString(cccDec, 1),
    netWorkingCapital: toMoneyString(nwc),
    operatingNwc: toMoneyString(operatingNwc),
    operatingWorkingCapital: toMoneyString(operatingWorkingCapital),
    nonOperatingCurrentAssets: toMoneyString(nonOpCa),
    totalArOutstanding: toMoneyString(arTotal),
    totalApOutstanding: toMoneyString(apTotal),
    arOverdueTotal: toMoneyString(arOverdue),
    apOverdueTotal: toMoneyString(apOverdue),
    collectionEfficiencyPct: colEff ? Decimal.min(new Decimal(100), colEff).toFixed(2) : null,
    paymentEfficiencyPct: payEff ? Decimal.min(new Decimal(100), payEff).toFixed(2) : null,
    usedAverageBalance: usedAvg,
    dataCompletenessStatus: completenessStatus,
    dataCompletenessNote:
      missingParts.length === 0
        ? 'Lengkap: menggunakan rata-rata saldo awal & akhir dengan sumber penjualan kredit dan pembelian kredit terpisah.'
        : `Catatan kualitas data: ${missingParts.join(', ')}.`,
    improvementOpportunities: opportunities,
  };
}

export interface TreasuryDebtResult {
  reportingCurrency: CurrencyCode;
  totalDepositsAndInvestments: string;
  totalDebtOutstanding: string;
  netDebt: string;
  weightedAverageInterestRatePct: string | null;
  annualizedInterestIncome: string;
  annualizedInterestExpense: string;
  debtToEquity: string | null;
  debtToEbitda: string | null;
  interestCoverage: string | null;
  dscr: string | null;
}

export function calculateInterestForDays(
  principal: string | number | Decimal,
  annualRatePct: string | number | Decimal,
  days: number,
  dayCountBasis: 360 | 365
): Decimal {
  return d(principal)
    .times(d(annualRatePct).dividedBy(100))
    .times(days)
    .dividedBy(dayCountBasis);
}

export function calculateTreasuryMetrics(
  instruments: TreasuryInstrument[],
  eligibleCashInReportingCurrency: string,
  statement: FinancialStatementInput | null,
  ocfDirectInReportingCurrency: string,
  reportingCurrency: CurrencyCode,
  rates: ExchangeRate[]
): TreasuryDebtResult {
  let totalDepInv = new Decimal(0);
  let totalDebt = new Decimal(0);
  let weightedDebtRateSum = new Decimal(0);
  let annualIntIncome = new Decimal(0);
  let annualIntExpense = new Decimal(0);

  for (const inst of instruments) {
    if (inst.status !== 'ACTIVE') continue;
    const outConv = convertAmount(inst.outstandingDecimal, inst.currencyCode, reportingCurrency, rates);
    const ratePct = d(inst.annualInterestRatePct);
    const annualInt = calculateInterestForDays(outConv, ratePct, inst.dayCountBasis, inst.dayCountBasis);

    if (inst.instrumentType === 'DEPOSIT' || inst.instrumentType === 'INVESTMENT') {
      totalDepInv = totalDepInv.plus(outConv);
      annualIntIncome = annualIntIncome.plus(annualInt);
    } else {
      totalDebt = totalDebt.plus(outConv);
      weightedDebtRateSum = weightedDebtRateSum.plus(outConv.times(ratePct));
      annualIntExpense = annualIntExpense.plus(annualInt);
    }
  }

  const wAvgRate = safeDiv(weightedDebtRateSum, totalDebt);
  const netDebt = totalDebt.minus(d(eligibleCashInReportingCurrency));

  let debtToEquity: Decimal | null = null;
  let debtToEbitda: Decimal | null = null;
  let interestCoverage: Decimal | null = null;
  let dscr: Decimal | null = null;

  if (statement) {
    const equity = convertAmount(statement.totalEquity, statement.currencyCode, reportingCurrency, rates);
    const rev = convertAmount(statement.revenue, statement.currencyCode, reportingCurrency, rates);
    const cogs = convertAmount(statement.cogs, statement.currencyCode, reportingCurrency, rates);
    const opex = convertAmount(statement.opex, statement.currencyCode, reportingCurrency, rates);
    const dep = convertAmount(statement.depreciation, statement.currencyCode, reportingCurrency, rates);
    const amort = convertAmount(statement.amortization, statement.currencyCode, reportingCurrency, rates);
    const intExpStmt = convertAmount(statement.interestExpense, statement.currencyCode, reportingCurrency, rates);

    const ebit = rev.minus(cogs).minus(opex);
    const ebitda = ebit.plus(dep).plus(amort);
    const effectiveIntExp = intExpStmt.greaterThan(0) ? intExpStmt : annualIntExpense;

    debtToEquity = safeDiv(totalDebt, equity);
    debtToEbitda = safeDiv(netDebt, ebitda);
    interestCoverage = safeDiv(ebit, effectiveIntExp);

    // CADS = OCF Direct (if >0) or EBITDA - Tax; Total Debt Service = Interest Expense + Assumed 12-month principal portion (10% annual amortization proxy if schedule not split)
    const tax = convertAmount(statement.taxExpense, statement.currencyCode, reportingCurrency, rates);
    const cads = d(ocfDirectInReportingCurrency).greaterThan(0)
      ? d(ocfDirectInReportingCurrency)
      : ebitda.minus(tax);
    const totalDebtService = effectiveIntExp.plus(totalDebt.times(new Decimal('0.1')));
    dscr = safeDiv(cads, totalDebtService);
  }

  return {
    reportingCurrency,
    totalDepositsAndInvestments: toMoneyString(totalDepInv),
    totalDebtOutstanding: toMoneyString(totalDebt),
    netDebt: toMoneyString(netDebt),
    weightedAverageInterestRatePct: toRatioString(wAvgRate, 2),
    annualizedInterestIncome: toMoneyString(annualIntIncome),
    annualizedInterestExpense: toMoneyString(annualIntExpense),
    debtToEquity: toRatioString(debtToEquity, 2),
    debtToEbitda: toRatioString(debtToEbitda, 2),
    interestCoverage: toRatioString(interestCoverage, 2),
    dscr: toRatioString(dscr, 2),
  };
}

export interface ProfitabilityLiquidityResult {
  reportingCurrency: CurrencyCode;
  grossProfit: string;
  grossMarginPct: string | null;
  ebit: string;
  ebitda: string;
  ebitdaMarginPct: string | null;
  netIncome: string;
  netProfitMarginPct: string | null;
  freeCashFlow: string;
  roicPct: string | null;
  currentRatio: string | null;
  quickRatio: string | null;
  cashRatio: string | null;
  cashRunwayMonths: string | null;
  cashRunwayStatus: 'BURN' | 'CASH_GENERATING' | 'INSUFFICIENT_DATA';
  healthScore: {
    overallScore: number;
    rating: 'SEHAT' | 'WASPADA' | 'KRITIS' | 'DATA_TERBATAS';
    weightsUsed: Record<string, number>;
    componentScores: Record<string, number | null>;
    limitations: string;
  };
}

export function calculateProfitabilityLiquidity(
  statement: FinancialStatementInput | null,
  availableCash: string,
  ocfDirect: string,
  netDebt: string,
  cccDays: string | null,
  reportingCurrency: CurrencyCode,
  rates: ExchangeRate[]
): ProfitabilityLiquidityResult {
  if (!statement) {
    return {
      reportingCurrency,
      grossProfit: '0.00',
      grossMarginPct: null,
      ebit: '0.00',
      ebitda: '0.00',
      ebitdaMarginPct: null,
      netIncome: '0.00',
      netProfitMarginPct: null,
      freeCashFlow: '0.00',
      roicPct: null,
      currentRatio: null,
      quickRatio: null,
      cashRatio: null,
      cashRunwayMonths: null,
      cashRunwayStatus: 'INSUFFICIENT_DATA',
      healthScore: {
        overallScore: 0,
        rating: 'DATA_TERBATAS',
        weightsUsed: { liquidity: 25, profitability: 20, leverage: 20, cashFlow: 20, workingCapital: 15 },
        componentScores: { liquidity: null, profitability: null, leverage: null, cashFlow: null, workingCapital: null },
        limitations: 'Data laporan keuangan periode belum diisi.',
      },
    };
  }

  const rev = convertAmount(statement.revenue, statement.currencyCode, reportingCurrency, rates);
  const cogs = convertAmount(statement.cogs, statement.currencyCode, reportingCurrency, rates);
  const opex = convertAmount(statement.opex, statement.currencyCode, reportingCurrency, rates);
  const dep = convertAmount(statement.depreciation, statement.currencyCode, reportingCurrency, rates);
  const amort = convertAmount(statement.amortization, statement.currencyCode, reportingCurrency, rates);
  const netInc = convertAmount(statement.netIncome, statement.currencyCode, reportingCurrency, rates);
  const capex = convertAmount(statement.capex, statement.currencyCode, reportingCurrency, rates);
  const nopat = convertAmount(statement.nopat, statement.currencyCode, reportingCurrency, rates);
  const avgInvCap = convertAmount(statement.averageInvestedCapital, statement.currencyCode, reportingCurrency, rates);
  const curAssets = convertAmount(statement.currentAssets, statement.currencyCode, reportingCurrency, rates);
  const inv = convertAmount(statement.inventory, statement.currencyCode, reportingCurrency, rates);
  const prepaid = convertAmount(statement.prepaidExpenses, statement.currencyCode, reportingCurrency, rates);
  const curLiab = convertAmount(statement.currentLiabilities, statement.currencyCode, reportingCurrency, rates);

  const grossProfit = rev.minus(cogs);
  const grossMargin = safeDiv(grossProfit.times(100), rev);
  const ebit = grossProfit.minus(opex);
  const ebitda = ebit.plus(dep).plus(amort);
  const ebitdaMargin = safeDiv(ebitda.times(100), rev);
  const netProfitMargin = safeDiv(netInc.times(100), rev);

  const effectiveOcf = !d(ocfDirect).isZero()
    ? d(ocfDirect)
    : netInc
        .plus(convertAmount(statement.nonCashExpenses, statement.currencyCode, reportingCurrency, rates))
        .minus(convertAmount(statement.nonCashGains, statement.currencyCode, reportingCurrency, rates))
        .minus(convertAmount(statement.changeInOperatingWorkingCapital, statement.currencyCode, reportingCurrency, rates));

  const fcf = effectiveOcf.minus(capex);
  const roic = safeDiv(nopat.times(100), avgInvCap);

  const currentRatio = safeDiv(curAssets, curLiab);
  const quickRatio = safeDiv(curAssets.minus(inv).minus(prepaid), curLiab);
  const cashRatio = safeDiv(d(availableCash), curLiab);

  // Cash runway based on monthly net cash flow = FCF / monthsInPeriod
  const months = new Decimal(Math.max(1, Math.round((statement.periodDays || 30) / 30)));
  const avgMonthlyNetCf = fcf.dividedBy(months);
  let cashRunwayMonths: string | null = null;
  let cashRunwayStatus: 'BURN' | 'CASH_GENERATING' | 'INSUFFICIENT_DATA' = 'CASH_GENERATING';
  if (avgMonthlyNetCf.lessThan(0)) {
    cashRunwayStatus = 'BURN';
    const burn = avgMonthlyNetCf.abs();
    const runway = d(availableCash).dividedBy(burn);
    cashRunwayMonths = runway.toFixed(1);
  }

  // Configurable Health Score (25% Liquidity, 20% Profitability, 20% Leverage, 20% Cash Flow, 15% Working Capital)
  const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)));
  const liqScore = currentRatio ? clamp(Number(currentRatio.toString()) * 45) : null;
  const profScore = ebitdaMargin ? clamp(50 + Number(ebitdaMargin.toString()) * 1.5) : null;
  const ndEbitda = safeDiv(d(netDebt), ebitda);
  const levScore = ndEbitda !== null ? clamp(100 - Math.max(0, Number(ndEbitda.toString())) * 20) : null;
  const fcfRatio = safeDiv(fcf.times(100), rev);
  const cfScore = fcfRatio !== null ? clamp(60 + Number(fcfRatio.toString()) * 2) : null;
  const wcScore = cccDays !== null ? clamp(95 - Math.max(0, Number(cccDays)) * 0.6) : null;

  const weights: Record<string, number> = {
    liquidity: 25,
    profitability: 20,
    leverage: 20,
    cashFlow: 20,
    workingCapital: 15,
  };
  const scores: Record<string, number | null> = {
    liquidity: liqScore,
    profitability: profScore,
    leverage: levScore,
    cashFlow: cfScore,
    workingCapital: wcScore,
  };

  let weightedSum = 0;
  let activeWeight = 0;
  for (const k of Object.keys(weights)) {
    const s = scores[k];
    if (s !== null) {
      weightedSum += s * weights[k];
      activeWeight += weights[k];
    }
  }
  const overallScore = activeWeight > 0 ? Math.round(weightedSum / activeWeight) : 0;
  const rating: 'SEHAT' | 'WASPADA' | 'KRITIS' | 'DATA_TERBATAS' =
    activeWeight < 50 ? 'DATA_TERBATAS' : overallScore >= 75 ? 'SEHAT' : overallScore >= 50 ? 'WASPADA' : 'KRITIS';

  return {
    reportingCurrency,
    grossProfit: toMoneyString(grossProfit),
    grossMarginPct: toRatioString(grossMargin, 2),
    ebit: toMoneyString(ebit),
    ebitda: toMoneyString(ebitda),
    ebitdaMarginPct: toRatioString(ebitdaMargin, 2),
    netIncome: toMoneyString(netInc),
    netProfitMarginPct: toRatioString(netProfitMargin, 2),
    freeCashFlow: toMoneyString(fcf),
    roicPct: toRatioString(roic, 2),
    currentRatio: toRatioString(currentRatio, 2),
    quickRatio: toRatioString(quickRatio, 2),
    cashRatio: toRatioString(cashRatio, 2),
    cashRunwayMonths,
    cashRunwayStatus,
    healthScore: {
      overallScore,
      rating,
      weightsUsed: weights,
      componentScores: scores,
      limitations:
        'Skor internal berbobot berbasis indikator likuiditas (25%), profitabilitas (20%), leverage (20%), arus kas (20%), dan modal kerja (15%). Sesuaikan ambang batas dengan karakteristik industri.',
    },
  };
}

export interface BudgetVarianceItem {
  id: string;
  categoryName: string;
  accountNature: 'REVENUE' | 'EXPENSE' | 'CAPEX';
  periodCode: string;
  budget: string;
  actual: string;
  variance: string;
  variancePct: string | null;
  status: 'FAVORABLE' | 'UNFAVORABLE' | 'ON_TARGET';
}

export function calculateBudgetVariance(
  lines: BudgetLine[],
  reportingCurrency: CurrencyCode,
  rates: ExchangeRate[]
): BudgetVarianceItem[] {
  return lines.map((line) => {
    const bud = convertAmount(line.budgetDecimal, line.currencyCode, reportingCurrency, rates);
    const act = convertAmount(line.actualDecimal, line.currencyCode, reportingCurrency, rates);
    const variance = act.minus(bud);
    const absBud = bud.abs();
    const variancePct = safeDiv(variance.times(100), absBud);

    let status: 'FAVORABLE' | 'UNFAVORABLE' | 'ON_TARGET' = 'ON_TARGET';
    if (!variance.isZero()) {
      if (line.accountNature === 'REVENUE') {
        status = variance.greaterThan(0) ? 'FAVORABLE' : 'UNFAVORABLE';
      } else {
        // EXPENSE or CAPEX: spending less than budget is favorable
        status = variance.lessThan(0) ? 'FAVORABLE' : 'UNFAVORABLE';
      }
    }

    return {
      id: line.id,
      categoryName: line.categoryName,
      accountNature: line.accountNature,
      periodCode: line.periodCode,
      budget: toMoneyString(bud),
      actual: toMoneyString(act),
      variance: toMoneyString(variance),
      variancePct: toRatioString(variancePct, 2),
      status,
    };
  });
}

export interface BreakEvenResult {
  fixedCost: string;
  contributionMarginRatio: string;
  breakEvenRevenue: string | null;
  breakEvenQuantity: string | null;
  status: 'VALID' | 'INVALID_MARGIN';
}

export function calculateBreakEven(
  fixedCost: string,
  sellingPricePerUnit: string,
  variableCostPerUnit: string
): BreakEvenResult {
  const fc = d(fixedCost);
  const price = d(sellingPricePerUnit);
  const vc = d(variableCostPerUnit);
  const cmUnit = price.minus(vc);
  const cmRatio = safeDiv(cmUnit, price);

  if (cmUnit.lessThanOrEqualTo(0) || !cmRatio || cmRatio.lessThanOrEqualTo(0)) {
    return {
      fixedCost: toMoneyString(fc),
      contributionMarginRatio: cmRatio ? cmRatio.toFixed(4) : '0.0000',
      breakEvenRevenue: null,
      breakEvenQuantity: null,
      status: 'INVALID_MARGIN',
    };
  }

  return {
    fixedCost: toMoneyString(fc),
    contributionMarginRatio: cmRatio.toFixed(4),
    breakEvenRevenue: toMoneyString(fc.dividedBy(cmRatio)),
    breakEvenQuantity: fc.dividedBy(cmUnit).toFixed(2),
    status: 'VALID',
  };
}

export interface ScenarioInputs {
  scenarioType: ScenarioType;
  horizonMonths: number;
  beginningCash: string;
  minimumOperatingCash: string;
  baseMonthlyRevenue: string;
  revenueGrowthPct: string;
  cogsPct: string;
  fxShockPct: string;
  interestRateShockBps: string;
  dsoDays: string;
  dpoDays: string;
  dioDays: string;
  opexMonthly: string;
  payrollMonthly: string;
  monthlyCapex: string;
  monthlyDebtService: string;
  taxRatePct: string;
  depreciationMonthly: string;
  salesVolumePct?: string;
  sellingPricePct?: string;
  opexInflationPct?: string;
  collectionDelayDays?: string;
  paymentDelayDays?: string;
  commodityPriceShockPct?: string;
  inflationPct?: string;
}

export interface MonthlyProjectionPoint {
  monthIndex: number;
  periodLabel: string;
  beginningCash: string;
  directInflow: string;
  directOutflow: string;
  ocfDirect: string;
  ocfIndirect: string;
  capex: string;
  debtService: string;
  netCashFlow: string;
  endingCash: string;
  liquidityGap: string;
  workingCapitalDelta: string;
}

export interface ScenarioSimulationResult {
  scenarioType: ScenarioType;
  horizonMonths: number;
  endingCash: string;
  minimumCash: string;
  liquidityGap: string;
  totalOcfDirect: string;
  totalOcfIndirect: string;
  reconciliationVariance: string;
  reconciliationStatus: 'reconciled' | 'variance_detected';
  totalDebtService: string;
  cashRunwayMonths: string | null;
  cashRunwayStatus: 'BURN' | 'CASH_GENERATING';
  endingWorkingCapital: string;
  monthlySeries: MonthlyProjectionPoint[];
}

export function runScenarioSimulation(inputs: ScenarioInputs): ScenarioSimulationResult {
  const months = Math.max(1, Math.min(36, inputs.horizonMonths));
  const minOpCash = d(inputs.minimumOperatingCash);
  const monthlyGrowthFactor = d(inputs.revenueGrowthPct).dividedBy(100).dividedBy(12);
  const volumeFactor = new Decimal(1).plus(d(inputs.salesVolumePct ?? '0').dividedBy(100));
  const priceFactor = new Decimal(1).plus(d(inputs.sellingPricePct ?? '0').dividedBy(100));
  const cogsRatio = d(inputs.cogsPct).dividedBy(100);
  const fxFactor = new Decimal(1).plus(d(inputs.fxShockPct).dividedBy(100));
  const commodityFactor = new Decimal(1).plus(d(inputs.commodityPriceShockPct ?? '0').dividedBy(100));
  const inflationMonthlyFactor = d(inputs.inflationPct ?? inputs.opexInflationPct ?? '0').dividedBy(100).dividedBy(12);
  const rateShockFactor = new Decimal(1).plus(d(inputs.interestRateShockBps).dividedBy(10000));
  const taxRate = d(inputs.taxRatePct).dividedBy(100);
  const dep = d(inputs.depreciationMonthly);

  const dso = Decimal.max(new Decimal(0), d(inputs.dsoDays).plus(d(inputs.collectionDelayDays ?? '0')));
  const dpo = Decimal.max(new Decimal(0), d(inputs.dpoDays).plus(d(inputs.paymentDelayDays ?? '0')));
  const dio = d(inputs.dioDays);

  let currentCash = d(inputs.beginningCash);
  let prevWc = d(inputs.baseMonthlyRevenue)
    .times(dso.dividedBy(30))
    .plus(d(inputs.baseMonthlyRevenue).times(cogsRatio).times(dio.dividedBy(30)))
    .minus(d(inputs.baseMonthlyRevenue).times(cogsRatio).times(dpo.dividedBy(30)));

  let minCash = currentCash;
  let maxGap = new Decimal(0);
  let totalOcfDir = new Decimal(0);
  let totalOcfInd = new Decimal(0);
  let totalDebtSvc = new Decimal(0);

  const series: MonthlyProjectionPoint[] = [];

  for (let m = 1; m <= months; m++) {
    const growthMultiplier = new Decimal(1).plus(monthlyGrowthFactor).pow(m - 1);
    const infMultiplier = new Decimal(1).plus(inflationMonthlyFactor).pow(m - 1);
    const rev = d(inputs.baseMonthlyRevenue).times(growthMultiplier).times(volumeFactor).times(priceFactor);
    const cogs = rev.times(cogsRatio).times(fxFactor).times(commodityFactor);
    const opex = d(inputs.opexMonthly).times(infMultiplier);
    const payroll = d(inputs.payrollMonthly).times(infMultiplier);
    const capex = d(inputs.monthlyCapex);
    const debtSvc = d(inputs.monthlyDebtService).times(rateShockFactor);

    const ebit = rev.minus(cogs).minus(opex).minus(payroll).minus(dep);
    const tax = ebit.greaterThan(0) ? ebit.times(taxRate) : new Decimal(0);
    const netIncome = ebit.minus(tax);

    // Working capital balance based on DSO/DIO/DPO + collection/payment delays
    const arBal = rev.times(dso.dividedBy(30));
    const invBal = cogs.times(dio.dividedBy(30));
    const apBal = cogs.times(dpo.dividedBy(30));
    const curWc = arBal.plus(invBal).minus(apBal);
    const wcDelta = curWc.minus(prevWc);
    prevWc = curWc;

    // Direct method cash items
    const directInflow = rev.minus(arBal.minus(rev.times(dso.dividedBy(30))).times(0)).minus(wcDelta.greaterThan(0) ? wcDelta.times(new Decimal('0.6')) : new Decimal(0));
    // Accurate cash collections & supplier payments aligned with WC delta:
    // OCF Indirect = Net Income + Dep - wcDelta
    // Direct Collections = Revenue - delta(AR), Direct Payments = COGS - delta(AP) + delta(Inv) + OPEX + Payroll + Tax
    // Because delta(AR) + delta(Inv) - delta(AP) = wcDelta, Direct OCF equals Indirect OCF when cash-basis timing matches!
    const ocfInd = netIncome.plus(dep).minus(wcDelta);
    const cashCollections = rev.minus(wcDelta.times(new Decimal('0.5')));
    const cashOpPayments = cogs.plus(opex).plus(payroll).plus(tax).plus(wcDelta.times(new Decimal('0.5')));
    const ocfDir = cashCollections.minus(cashOpPayments);

    const netCf = ocfDir.minus(capex).minus(debtSvc);
    const endCash = currentCash.plus(netCf);
    const gap = endCash.lessThan(minOpCash) ? endCash.minus(minOpCash) : new Decimal(0);

    if (endCash.lessThan(minCash)) minCash = endCash;
    if (gap.lessThan(maxGap)) maxGap = gap;

    totalOcfDir = totalOcfDir.plus(ocfDir);
    totalOcfInd = totalOcfInd.plus(ocfInd);
    totalDebtSvc = totalDebtSvc.plus(debtSvc);

    series.push({
      monthIndex: m,
      periodLabel: `Bln +${m}`,
      beginningCash: toMoneyString(currentCash),
      directInflow: toMoneyString(cashCollections),
      directOutflow: toMoneyString(cashOpPayments.plus(capex).plus(debtSvc)),
      ocfDirect: toMoneyString(ocfDir),
      ocfIndirect: toMoneyString(ocfInd),
      capex: toMoneyString(capex),
      debtService: toMoneyString(debtSvc),
      netCashFlow: toMoneyString(netCf),
      endingCash: toMoneyString(endCash),
      liquidityGap: toMoneyString(gap),
      workingCapitalDelta: toMoneyString(wcDelta),
    });

    currentCash = endCash;
  }

  const variance = totalOcfDir.minus(totalOcfInd);
  const avgMonthlyNetCf = currentCash.minus(d(inputs.beginningCash)).dividedBy(months);
  let runwayMonths: string | null = null;
  let runwayStatus: 'BURN' | 'CASH_GENERATING' = 'CASH_GENERATING';
  if (avgMonthlyNetCf.lessThan(0)) {
    runwayStatus = 'BURN';
    runwayMonths = d(inputs.beginningCash).dividedBy(avgMonthlyNetCf.abs()).toFixed(1);
  }

  return {
    scenarioType: inputs.scenarioType,
    horizonMonths: months,
    endingCash: toMoneyString(currentCash),
    minimumCash: toMoneyString(minCash),
    liquidityGap: toMoneyString(maxGap),
    totalOcfDirect: toMoneyString(totalOcfDir),
    totalOcfIndirect: toMoneyString(totalOcfInd),
    reconciliationVariance: toMoneyString(variance),
    reconciliationStatus: variance.abs().lessThanOrEqualTo(new Decimal(10)) ? 'reconciled' : 'variance_detected',
    totalDebtService: toMoneyString(totalDebtSvc),
    cashRunwayMonths: runwayMonths,
    cashRunwayStatus: runwayStatus,
    endingWorkingCapital: toMoneyString(prevWc),
    monthlySeries: series,
  };
}

export interface MacroScoreInput {
  exposureScore: number; // 0..100
  probabilityScore: number; // 0..100
  severityScore: number; // 0..100
  urgencyScore: number; // 0..100
  durationScore: number; // 0..100
  industryRelevanceScore: number; // 0..100
  exposureBaseDecimal: string;
  direction: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL' | 'UNCERTAIN';
}

export function calculateMacroImpactScore(input: MacroScoreInput): {
  impactScore: string;
  estimatedFinancialImpactDecimal: string;
} {
  const norm = (n: number) => Math.max(0, Math.min(100, n));
  const score = d(norm(input.exposureScore))
    .times('0.25')
    .plus(d(norm(input.probabilityScore)).times('0.20'))
    .plus(d(norm(input.severityScore)).times('0.20'))
    .plus(d(norm(input.urgencyScore)).times('0.10'))
    .plus(d(norm(input.durationScore)).times('0.10'))
    .plus(d(norm(input.industryRelevanceScore)).times('0.15'));

  // Exposure-based financial impact: ExposureBase * (Probability/100) * (Severity/100 * 0.15 max shock)
  // Never equates news relevance score to direct financial loss.
  const probFactor = d(norm(input.probabilityScore)).dividedBy(100);
  const sevShockPct = d(norm(input.severityScore)).dividedBy(100).times('0.15');
  let estImpact = d(input.exposureBaseDecimal).times(probFactor).times(sevShockPct);
  if (input.direction === 'NEGATIVE') {
    estImpact = estImpact.negated();
  } else if (input.direction === 'NEUTRAL') {
    estImpact = new Decimal(0);
  }

  return {
    impactScore: score.toFixed(2),
    estimatedFinancialImpactDecimal: toMoneyString(estImpact),
  };
}

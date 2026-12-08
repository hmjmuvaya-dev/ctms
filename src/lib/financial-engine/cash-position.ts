import Decimal from 'decimal.js';
import { BankAccount, CashTransaction, CurrencyCode, ExchangeRate } from '../../types/ctms';
import {
  BankCutoffBalanceResult,
  CalculationMetadata,
  CurrencyConversionDetail,
  DetailedCashPositionOutput,
} from './calculation-types';
import { convertCurrencySafe } from './currency-conversion';
import { d, roundMoney } from './rounding';

export function calculateBankBalanceAtCutoff(
  account: BankAccount,
  transactions: CashTransaction[],
  cutoffDate: string
): BankCutoffBalanceResult {
  // Only approved transactions matching this account & currency up to cutoffDate are eligible
  const eligible = transactions.filter(
    (t) =>
      t.bankAccountId === account.id &&
      t.status === 'APPROVED' &&
      t.currencyCode === account.currencyCode &&
      (t.valueDate || t.transactionDate) <= cutoffDate
  );

  // If account uses openingBalanceDecimal explicitly and transactions occurred after openingBalanceDate
  const hasOpeningLedger = account.openingBalanceDecimal !== undefined && account.openingBalanceDate !== undefined;
  const opening = hasOpeningLedger ? d(account.openingBalanceDecimal!) : d(account.balanceDecimal);

  let approvedInflows = new Decimal(0);
  let approvedOutflows = new Decimal(0);
  let transfersIn = new Decimal(0);
  let transfersOut = new Decimal(0);
  const includedIds: string[] = [];

  for (const tx of eligible) {
    if (hasOpeningLedger && (tx.valueDate || tx.transactionDate) < account.openingBalanceDate!) {
      continue;
    }
    const amt = d(tx.amountDecimal);
    const isTransfer = Boolean(tx.isInternalTransfer || tx.sourceType === 'INTERNAL_TRANSFER');
    if (isTransfer) {
      if (tx.direction === 'INFLOW') transfersIn = transfersIn.plus(amt);
      else transfersOut = transfersOut.plus(amt);
    } else if (tx.direction === 'INFLOW') {
      approvedInflows = approvedInflows.plus(amt);
    } else {
      approvedOutflows = approvedOutflows.plus(amt);
    }
    includedIds.push(tx.id);
  }

  const netTransfer = transfersIn.minus(transfersOut);
  const computedEnding = hasOpeningLedger
    ? opening.plus(approvedInflows).minus(approvedOutflows).plus(netTransfer)
    : opening;

  return {
    accountId: account.id,
    accountName: account.accountName,
    currencyCode: account.currencyCode,
    openingBalance: roundMoney(opening),
    approvedInflows: roundMoney(approvedInflows),
    approvedOutflows: roundMoney(approvedOutflows),
    transfersIn: roundMoney(transfersIn),
    transfersOut: roundMoney(transfersOut),
    netTransfer: roundMoney(netTransfer),
    endingBalance: roundMoney(computedEnding),
    cutoffDate,
    includedTransactionIds: includedIds,
  };
}

export function calculateDetailedCashPosition(params: {
  accounts: BankAccount[];
  transactions?: CashTransaction[];
  reportingCurrency: CurrencyCode;
  rates: ExchangeRate[];
  cutoffDate: string;
  requiredLiquidity?: string | null;
  useCutoffLedger?: boolean;
}): CalculationMetadata<DetailedCashPositionOutput> {
  const {
    accounts,
    transactions = [],
    reportingCurrency,
    rates,
    cutoffDate,
    requiredLiquidity = null,
    useCutoffLedger = false,
  } = params;

  let cashOnHand = new Decimal(0);
  let bankBalance = new Decimal(0);
  let restrictedCash = new Decimal(0);
  let blockedCash = new Decimal(0);
  let minOperating = new Decimal(0);

  const conversions: CurrencyConversionDetail[] = [];
  const unconvertedMap = new Map<CurrencyCode, Decimal>();
  const sourceIds: string[] = [];
  const accountBreakdown: BankCutoffBalanceResult[] = [];

  for (const acc of accounts) {
    sourceIds.push(acc.id);
    const cutoffResult = calculateBankBalanceAtCutoff(acc, transactions, cutoffDate);
    accountBreakdown.push(cutoffResult);

    const nativeBalance = useCutoffLedger ? d(cutoffResult.endingBalance) : d(acc.balanceDecimal);

    const convBal = convertCurrencySafe(nativeBalance, acc.currencyCode, reportingCurrency, rates, cutoffDate);
    conversions.push(convBal);

    if (convBal.conversionMethod === 'UNAVAILABLE' || convBal.convertedAmount === null) {
      unconvertedMap.set(
        acc.currencyCode,
        (unconvertedMap.get(acc.currencyCode) ?? new Decimal(0)).plus(nativeBalance)
      );
      continue;
    }

    const bal = d(convBal.convertedAmount);
    const convRes = convertCurrencySafe(acc.restrictedDecimal, acc.currencyCode, reportingCurrency, rates, cutoffDate);
    const convBlk = convertCurrencySafe(acc.blockedDecimal, acc.currencyCode, reportingCurrency, rates, cutoffDate);
    const convMin = convertCurrencySafe(acc.minimumOperatingDecimal, acc.currencyCode, reportingCurrency, rates, cutoffDate);

    if (acc.accountType === 'CASH_ON_HAND') {
      cashOnHand = cashOnHand.plus(bal);
    } else {
      bankBalance = bankBalance.plus(bal);
    }
    if (convRes.convertedAmount) restrictedCash = restrictedCash.plus(d(convRes.convertedAmount));
    if (convBlk.convertedAmount) blockedCash = blockedCash.plus(d(convBlk.convertedAmount));
    if (convMin.convertedAmount) minOperating = minOperating.plus(d(convMin.convertedAmount));
  }

  const totalCash = cashOnHand.plus(bankBalance);
  const availableCash = totalCash.minus(restrictedCash).minus(blockedCash);
  const excessCash = availableCash.minus(minOperating);

  const hasReq = requiredLiquidity !== null && requiredLiquidity !== undefined && requiredLiquidity.trim() !== '';
  const reqVal = hasReq ? d(requiredLiquidity!) : null;
  const gapVal = reqVal ? availableCash.minus(reqVal) : null;

  const unconvertedCurrencies = Array.from(unconvertedMap.entries()).map(([currencyCode, val]) => ({
    currencyCode,
    nativeTotalBalance: roundMoney(val),
    reason: `Kurs ${currencyCode} -> ${reportingCurrency} belum tersedia`,
  }));

  return {
    formula_code: 'CTMS_CASH_POSITION',
    formula_version: '1.1.0',
    calculation_date: cutoffDate,
    source_record_ids: sourceIds,
    currency: reportingCurrency,
    precision: 2,
    result: {
      reportingCurrency,
      cutoffDate,
      cashOnHand: roundMoney(cashOnHand),
      bankBalance: roundMoney(bankBalance),
      totalCash: roundMoney(totalCash),
      restrictedCash: roundMoney(restrictedCash),
      blockedCash: roundMoney(blockedCash),
      availableCash: roundMoney(availableCash),
      minimumOperatingCash: roundMoney(minOperating),
      excessCash: roundMoney(excessCash),
      requiredLiquidity: reqVal ? roundMoney(reqVal) : null,
      cashPositionGap: gapVal ? roundMoney(gapVal) : null,
      gapStatus: gapVal ? 'CONFIGURED' : 'NOT_CONFIGURED',
      unconvertedCurrencies,
      conversions,
      accountCount: accounts.length,
      accountBreakdown,
    },
  };
}

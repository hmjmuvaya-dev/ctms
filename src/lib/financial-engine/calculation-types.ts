import { CurrencyCode } from '../../types/ctms';

export interface CalculationMetadata<T> {
  formula_code: string;
  formula_version: string;
  calculation_date: string;
  source_record_ids: string[];
  currency: CurrencyCode;
  precision: number;
  result: T;
}

export interface CurrencyConversionDetail {
  sourceCurrency: CurrencyCode;
  sourceAmount: string;
  baseCurrency: CurrencyCode;
  exchangeRate: string | null;
  rateDate: string | null;
  conversionMethod: 'IDENTITY' | 'DIRECT' | 'INVERSE' | 'TRIANGULATED' | 'UNAVAILABLE';
  convertedAmount: string | null;
}

export interface BankCutoffBalanceResult {
  accountId: string;
  accountName: string;
  currencyCode: CurrencyCode;
  openingBalance: string;
  approvedInflows: string;
  approvedOutflows: string;
  transfersIn?: string;
  transfersOut?: string;
  netTransfer?: string;
  endingBalance: string;
  cutoffDate: string;
  includedTransactionIds: string[];
}

export interface DetailedCashPositionOutput {
  reportingCurrency: CurrencyCode;
  cutoffDate: string;
  cashOnHand: string;
  bankBalance: string;
  totalCash: string;
  restrictedCash: string;
  blockedCash: string;
  availableCash: string;
  minimumOperatingCash: string;
  excessCash: string;
  requiredLiquidity: string | null;
  cashPositionGap: string | null;
  gapStatus: 'CONFIGURED' | 'NOT_CONFIGURED';
  unconvertedCurrencies: Array<{
    currencyCode: CurrencyCode;
    nativeTotalBalance: string;
    reason: string;
  }>;
  conversions: CurrencyConversionDetail[];
  accountCount: number;
  accountBreakdown?: BankCutoffBalanceResult[];
}

export type CashFlowGrouping = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'ANNUAL';

export interface DirectCashFlowSectionSummary {
  section: 'OPERATING' | 'INVESTING' | 'FINANCING';
  inflows: string;
  outflows: string;
  netCashFlow: string;
  byLineType: Array<{
    directLineType: string;
    inflows: string;
    outflows: string;
    netAmount: string;
    transactionIds: string[];
  }>;
}

export interface DirectCashFlowPeriodRow {
  periodKey: string;
  inflows: string;
  outflows: string;
  netCashFlow: string;
  transactionIds: string[];
}

export interface DirectCashFlowReportResult {
  reportingCurrency: CurrencyCode;
  grouping: CashFlowGrouping;
  startDate: string;
  endDate: string;
  beginningCash: string;
  totalInflow: string;
  totalOutflow: string;
  netOperatingCashFlow: string;
  netInvestingCashFlow: string;
  netFinancingCashFlow: string;
  netCashFlow: string;
  endingCash: string;
  sections: DirectCashFlowSectionSummary[];
  periods: DirectCashFlowPeriodRow[];
  unconvertedTransactionIds: string[];
  includedTransactionIds: string[];
}

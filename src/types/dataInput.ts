export type DataInputDomain =
  | 'organization'
  | 'bank_accounts'
  | 'cash_transactions'
  | 'treasury_instruments'
  | 'ar_ap_items'
  | 'budgets'
  | 'statement_inputs'
  | 'exchange_rates';

export type BatchImportDomain =
  | 'branches'
  | 'departments'
  | 'bank_accounts'
  | 'cash_transactions'
  | 'treasury_instruments'
  | 'ar_ap_items'
  | 'budgets'
  | 'exchange_rates';

export type DataInputMode = 'single' | 'batch' | 'csv' | 'history';

export type CoreCurrencyCode = 'IDR' | 'USD' | 'SGD' | 'EUR' | 'JPY' | 'AUD';

export interface DataInputDomainCounts {
  companies: number;
  branches: number;
  departments: number;
  bank_accounts: number;
  cash_transactions: number;
  treasury_instruments: number;
  ar_ap_items: number;
  budgets: number;
  statement_inputs: number;
  exchange_rates: number;
}

export interface DataInputBranchOption {
  id: string;
  companyId: string;
  name: string;
  code: string;
  city: string;
}

export interface DataInputDepartmentOption {
  id: string;
  companyId: string;
  branchId: string | null;
  name: string;
  costCenterCode: string;
  profitCenterCode: string | null;
}

export interface DataInputCoaOption {
  id: string;
  code: string;
  name: string;
  accountType: string;
}

export interface DataInputAuditEntry {
  id: string;
  companyId: string | null;
  actorEmail: string;
  action: string;
  entity: string;
  entityId: string;
  summary: string;
  correlationId: string;
  createdAt: string;
}

export interface StatementInputRecord {
  id: string;
  companyId: string;
  periodCode: string;
  currencyCode: string;
  revenue: string;
  cogs: string;
  opex: string;
  depreciation: string;
  amortization: string;
  interestExpense: string;
  taxExpense: string;
  netIncome: string;
  nonCashExpenses: string;
  nonCashGains: string;
  changeInOperatingWorkingCapital: string;
  currentAssets: string;
  inventory: string;
  prepaidExpenses: string;
  tradeReceivables: string;
  tradePayables: string;
  currentLiabilities: string;
  totalDebt: string;
  totalEquity: string;
  capex: string;
  periodDays: number;
  updatedAt: string;
}

export interface DataInputSummaryResponse {
  tenantId: string;
  companyId: string | null;
  counts: DataInputDomainCounts;
  branches: DataInputBranchOption[];
  departments: DataInputDepartmentOption[];
  coaAccounts: DataInputCoaOption[];
  lockedPeriods: Array<{ companyId: string; periodCode: string }>;
  statementInputs: StatementInputRecord[];
  recentLogs: DataInputAuditEntry[];
}

export interface BatchRowError {
  rowIndex: number; // 1-based row number for display
  field: string;
  message: string;
}

export interface BatchImportResponse {
  domain: BatchImportDomain;
  dryRun: boolean;
  totalRows: number;
  validCount: number;
  errorCount: number;
  insertedCount: number;
  duplicateSkipped: number;
  errors: BatchRowError[];
  insertedIds: string[];
  message: string;
}

export interface DataInputRecordsResponse {
  domain: string;
  total: number;
  rows: Array<Record<string, unknown>>;
}

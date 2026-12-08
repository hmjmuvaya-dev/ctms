-- CTMS Enterprise Phase 2 Runtime Migration 0004: Treasury, Bank Transactions, Reconciliation, Deposits & Loans
PRAGMA foreign_keys = ON;

ALTER TABLE bank_accounts ADD COLUMN account_category TEXT NOT NULL DEFAULT 'CURRENT'
  CHECK (account_category IN ('CURRENT','SAVINGS','TIME_DEPOSIT','ESCROW','RESTRICTED','FX_ACCOUNT','OTHER','CASH_ON_HAND'));
ALTER TABLE bank_accounts ADD COLUMN pending_decimal TEXT NOT NULL DEFAULT '0.00';

CREATE TABLE IF NOT EXISTS bank_account_balances (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  bank_account_id TEXT NOT NULL REFERENCES bank_accounts(id) ON DELETE CASCADE,
  as_of_date TEXT NOT NULL,
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  ledger_balance_decimal TEXT NOT NULL,
  available_balance_decimal TEXT NOT NULL,
  restricted_balance_decimal TEXT NOT NULL DEFAULT '0.00',
  blocked_balance_decimal TEXT NOT NULL DEFAULT '0.00',
  pending_balance_decimal TEXT NOT NULL DEFAULT '0.00',
  source_reference TEXT NOT NULL DEFAULT 'MANUAL',
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(bank_account_id, as_of_date)
);

CREATE TABLE IF NOT EXISTS bank_transactions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  bank_account_id TEXT NOT NULL REFERENCES bank_accounts(id) ON DELETE CASCADE,
  transaction_date TEXT NOT NULL,
  value_date TEXT NOT NULL,
  description TEXT NOT NULL,
  reference_number TEXT NOT NULL DEFAULT '',
  debit_decimal TEXT NOT NULL DEFAULT '0.00',
  credit_decimal TEXT NOT NULL DEFAULT '0.00',
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  counterparty TEXT NOT NULL DEFAULT '',
  transaction_category TEXT NOT NULL DEFAULT 'OTHER_OPERATING',
  reconciliation_status TEXT NOT NULL DEFAULT 'UNMATCHED' CHECK (reconciliation_status IN ('UNMATCHED','AUTO_MATCHED','MANUAL_MATCHED','PARTIAL_MATCHED','RECONCILED','EXCLUDED')),
  matched_cash_tx_id TEXT REFERENCES cash_transactions(id) ON DELETE SET NULL,
  fingerprint TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'CSV_IMPORT',
  attachment_ref TEXT NOT NULL DEFAULT '',
  is_corrected INTEGER NOT NULL DEFAULT 0 CHECK (is_corrected IN (0, 1)),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','REVERSED','ARCHIVED')),
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(bank_account_id, fingerprint)
);

CREATE TABLE IF NOT EXISTS bank_reconciliations (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  bank_account_id TEXT NOT NULL REFERENCES bank_accounts(id) ON DELETE CASCADE,
  period_code TEXT NOT NULL,
  statement_date TEXT NOT NULL,
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  statement_opening_balance TEXT NOT NULL DEFAULT '0.00',
  statement_closing_balance TEXT NOT NULL DEFAULT '0.00',
  book_closing_balance TEXT NOT NULL DEFAULT '0.00',
  reconciled_difference TEXT NOT NULL DEFAULT '0.00',
  explained_variance_notes TEXT NOT NULL DEFAULT '',
  matched_count INTEGER NOT NULL DEFAULT 0,
  unmatched_count INTEGER NOT NULL DEFAULT 0,
  duplicate_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','IN_REVIEW','APPROVED','LOCKED','VARIANCE_OPEN')),
  approved_by TEXT REFERENCES users(id),
  approved_at TEXT,
  locked_by TEXT REFERENCES users(id),
  locked_at TEXT,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(bank_account_id, period_code)
);

CREATE TABLE IF NOT EXISTS bank_reconciliation_items (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  reconciliation_id TEXT NOT NULL REFERENCES bank_reconciliations(id) ON DELETE CASCADE,
  bank_transaction_id TEXT NOT NULL REFERENCES bank_transactions(id) ON DELETE CASCADE,
  cash_transaction_id TEXT REFERENCES cash_transactions(id) ON DELETE SET NULL,
  match_type TEXT NOT NULL CHECK (match_type IN ('AUTO','MANUAL','PARTIAL','UNMATCHED','ADJUSTMENT')),
  matched_amount_decimal TEXT NOT NULL DEFAULT '0.00',
  difference_decimal TEXT NOT NULL DEFAULT '0.00',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS deposits (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  instrument_id TEXT REFERENCES treasury_instruments(id) ON DELETE SET NULL,
  bank_name TEXT NOT NULL,
  deposit_number TEXT NOT NULL,
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  principal_decimal TEXT NOT NULL,
  interest_rate_pct TEXT NOT NULL,
  start_date TEXT NOT NULL,
  maturity_date TEXT NOT NULL,
  day_count_convention INTEGER NOT NULL DEFAULT 365 CHECK (day_count_convention IN (360, 365)),
  interest_payment_frequency TEXT NOT NULL DEFAULT 'AT_MATURITY' CHECK (interest_payment_frequency IN ('MONTHLY','QUARTERLY','SEMI_ANNUAL','ANNUAL','AT_MATURITY')),
  compounding_convention TEXT NOT NULL DEFAULT 'SIMPLE' CHECK (compounding_convention IN ('SIMPLE','MONTHLY','QUARTERLY','ANNUAL')),
  tax_rate_pct TEXT NOT NULL DEFAULT '20.00',
  early_withdrawal_penalty_pct TEXT NOT NULL DEFAULT '0.50',
  accrued_gross_interest_decimal TEXT NOT NULL DEFAULT '0.00',
  projected_net_interest_decimal TEXT NOT NULL DEFAULT '0.00',
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','MATURED','WITHDRAWN_EARLY','ROLLED_OVER')),
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, deposit_number)
);

CREATE TABLE IF NOT EXISTS deposit_schedules (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  deposit_id TEXT NOT NULL REFERENCES deposits(id) ON DELETE CASCADE,
  period_no INTEGER NOT NULL,
  accrual_date TEXT NOT NULL,
  days_count INTEGER NOT NULL,
  opening_principal_decimal TEXT NOT NULL,
  gross_interest_decimal TEXT NOT NULL,
  tax_withheld_decimal TEXT NOT NULL,
  net_interest_decimal TEXT NOT NULL,
  closing_balance_decimal TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PROJECTED' CHECK (status IN ('PROJECTED','PAID','CAPITALIZED')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS credit_facilities (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  lender_name TEXT NOT NULL,
  facility_code TEXT NOT NULL,
  facility_type TEXT NOT NULL CHECK (facility_type IN ('TERM_LOAN','REVOLVING','WORKING_CAPITAL','OVERDRAFT','SYNDICATION','LC_LINE')),
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  facility_limit_decimal TEXT NOT NULL,
  drawn_amount_decimal TEXT NOT NULL DEFAULT '0.00',
  available_limit_decimal TEXT NOT NULL DEFAULT '0.00',
  commitment_fee_pct TEXT NOT NULL DEFAULT '0.00',
  maturity_date TEXT NOT NULL,
  covenant_min_dscr TEXT,
  covenant_max_debt_equity TEXT,
  collateral_reference TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','EXPIRED','SUSPENDED','CLOSED')),
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, facility_code)
);

CREATE TABLE IF NOT EXISTS loans (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  facility_id TEXT REFERENCES credit_facilities(id) ON DELETE SET NULL,
  instrument_id TEXT REFERENCES treasury_instruments(id) ON DELETE SET NULL,
  lender_name TEXT NOT NULL,
  loan_number TEXT NOT NULL,
  facility_type TEXT NOT NULL DEFAULT 'TERM_LOAN',
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  facility_limit_decimal TEXT NOT NULL,
  principal_drawn_decimal TEXT NOT NULL,
  outstanding_principal_decimal TEXT NOT NULL,
  interest_rate_type TEXT NOT NULL DEFAULT 'FIXED' CHECK (interest_rate_type IN ('FIXED','FLOATING')),
  benchmark_rate_name TEXT NOT NULL DEFAULT '',
  benchmark_rate_pct TEXT NOT NULL DEFAULT '0.0000',
  spread_pct TEXT NOT NULL DEFAULT '0.0000',
  effective_interest_rate_pct TEXT NOT NULL,
  day_count_basis INTEGER NOT NULL DEFAULT 360 CHECK (day_count_basis IN (360, 365)),
  amortization_method TEXT NOT NULL DEFAULT 'EQUAL_PRINCIPAL' CHECK (amortization_method IN ('EQUAL_PRINCIPAL','ANNUITY','BULLET','INTEREST_ONLY','CUSTOM')),
  repayment_frequency TEXT NOT NULL DEFAULT 'MONTHLY' CHECK (repayment_frequency IN ('MONTHLY','QUARTERLY','SEMI_ANNUAL','ANNUAL','AT_MATURITY')),
  term_months INTEGER NOT NULL DEFAULT 12 CHECK (term_months >= 1),
  grace_period_months INTEGER NOT NULL DEFAULT 0 CHECK (grace_period_months >= 0),
  upfront_fee_decimal TEXT NOT NULL DEFAULT '0.00',
  covenant_min_dscr TEXT,
  collateral_reference TEXT NOT NULL DEFAULT '',
  start_date TEXT NOT NULL,
  maturity_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SETTLED','RESTRUCTURED','DEFAULTED')),
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, loan_number)
);

CREATE TABLE IF NOT EXISTS loan_drawdowns (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  loan_id TEXT NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  drawdown_date TEXT NOT NULL,
  amount_decimal TEXT NOT NULL,
  reference_number TEXT NOT NULL DEFAULT '',
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS loan_repayments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  loan_id TEXT NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  payment_date TEXT NOT NULL,
  principal_paid_decimal TEXT NOT NULL,
  interest_paid_decimal TEXT NOT NULL,
  fee_paid_decimal TEXT NOT NULL DEFAULT '0.00',
  total_paid_decimal TEXT NOT NULL,
  reference_number TEXT NOT NULL DEFAULT '',
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS loan_schedules (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  loan_id TEXT NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  installment_no INTEGER NOT NULL,
  due_date TEXT NOT NULL,
  opening_principal_decimal TEXT NOT NULL,
  principal_due_decimal TEXT NOT NULL,
  interest_due_decimal TEXT NOT NULL,
  total_installment_decimal TEXT NOT NULL,
  closing_principal_decimal TEXT NOT NULL,
  is_grace_period INTEGER NOT NULL DEFAULT 0 CHECK (is_grace_period IN (0, 1)),
  status TEXT NOT NULL DEFAULT 'SCHEDULED' CHECK (status IN ('SCHEDULED','PAID','OVERDUE','PARTIAL')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(loan_id, installment_no)
);

CREATE TABLE IF NOT EXISTS interest_rate_histories (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('LOAN','DEPOSIT','BENCHMARK')),
  entity_id TEXT NOT NULL,
  effective_date TEXT NOT NULL,
  benchmark_rate_pct TEXT NOT NULL DEFAULT '0.0000',
  spread_pct TEXT NOT NULL DEFAULT '0.0000',
  total_rate_pct TEXT NOT NULL,
  source_reference TEXT NOT NULL DEFAULT 'MANUAL',
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS cash_pooling_rules (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  rule_name TEXT NOT NULL,
  header_account_id TEXT NOT NULL REFERENCES bank_accounts(id) ON DELETE CASCADE,
  participant_account_id TEXT NOT NULL REFERENCES bank_accounts(id) ON DELETE CASCADE,
  pooling_type TEXT NOT NULL CHECK (pooling_type IN ('ZERO_BALANCE','TARGET_BALANCE','NOTIONAL')),
  target_balance_decimal TEXT NOT NULL DEFAULT '0.00',
  sweep_trigger_decimal TEXT NOT NULL DEFAULT '0.00',
  frequency TEXT NOT NULL DEFAULT 'DAILY' CHECK (frequency IN ('DAILY','WEEKLY','MONTHLY')),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE')),
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS treasury_forecasts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  forecast_date TEXT NOT NULL,
  horizon_days INTEGER NOT NULL DEFAULT 91,
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  projected_inflow_decimal TEXT NOT NULL,
  projected_outflow_decimal TEXT NOT NULL,
  projected_debt_service_decimal TEXT NOT NULL DEFAULT '0.00',
  projected_interest_income_decimal TEXT NOT NULL DEFAULT '0.00',
  projected_ending_cash_decimal TEXT NOT NULL,
  liquidity_gap_decimal TEXT NOT NULL DEFAULT '0.00',
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS fx_exposures (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  as_of_date TEXT NOT NULL,
  foreign_currency TEXT NOT NULL CHECK (foreign_currency IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  reporting_currency TEXT NOT NULL CHECK (reporting_currency IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  foreign_assets_decimal TEXT NOT NULL DEFAULT '0.00',
  foreign_liabilities_decimal TEXT NOT NULL DEFAULT '0.00',
  net_exposure_foreign_decimal TEXT NOT NULL DEFAULT '0.00',
  spot_rate_decimal TEXT NOT NULL,
  net_exposure_reporting_decimal TEXT NOT NULL DEFAULT '0.00',
  hedge_coverage_pct TEXT NOT NULL DEFAULT '0.00',
  shock_10pct_impact_decimal TEXT NOT NULL DEFAULT '0.00',
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS treasury_limits (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  limit_type TEXT NOT NULL CHECK (limit_type IN ('COUNTERPARTY_EXPOSURE','SINGLE_TX_LIMIT','FX_OPEN_POSITION','MIN_CASH_BUFFER','DEBT_LEVERAGE')),
  entity_name TEXT NOT NULL,
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  limit_amount_decimal TEXT NOT NULL,
  current_utilization_decimal TEXT NOT NULL DEFAULT '0.00',
  warning_threshold_pct TEXT NOT NULL DEFAULT '80.00',
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','BREACHED','INACTIVE')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_bank_tx_account_date ON bank_transactions(bank_account_id, transaction_date);
CREATE INDEX IF NOT EXISTS idx_bank_tx_recon_status ON bank_transactions(company_id, reconciliation_status);
CREATE INDEX IF NOT EXISTS idx_deposits_company_maturity ON deposits(company_id, maturity_date, status);
CREATE INDEX IF NOT EXISTS idx_loans_company_status ON loans(company_id, status, maturity_date);
CREATE INDEX IF NOT EXISTS idx_loan_schedules_due ON loan_schedules(loan_id, due_date, status);
CREATE INDEX IF NOT EXISTS idx_fx_exposures_company ON fx_exposures(tenant_id, company_id, as_of_date);

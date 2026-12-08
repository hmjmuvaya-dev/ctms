-- CTMS Enterprise Runtime Relational Schema (SQLite Strict Foreign Keys & Decimal Text Precision)
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tenants (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  default_currency TEXT NOT NULL CHECK (default_currency IN ('IDR','USD','SGD','EUR','JPY','AUD')),
  is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS corporate_groups (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  reporting_currency TEXT NOT NULL CHECK (reporting_currency IN ('IDR','USD','SGD','EUR','JPY','AUD')),
  is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(tenant_id, code)
);

CREATE TABLE IF NOT EXISTS companies (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  group_id TEXT NOT NULL REFERENCES corporate_groups(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  legal_entity_name TEXT NOT NULL,
  tax_id TEXT NOT NULL DEFAULT '',
  code TEXT NOT NULL,
  industry_code TEXT NOT NULL,
  base_currency TEXT NOT NULL CHECK (base_currency IN ('IDR','USD','SGD','EUR','JPY','AUD')),
  fiscal_year_start_month INTEGER NOT NULL DEFAULT 1 CHECK (fiscal_year_start_month BETWEEN 1 AND 12),
  is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(tenant_id, code)
);

CREATE TABLE IF NOT EXISTS branches (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, code)
);

CREATE TABLE IF NOT EXISTS departments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id TEXT REFERENCES branches(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  cost_center_code TEXT NOT NULL,
  profit_center_code TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS fiscal_periods (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  period_code TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'LOCKED')),
  locked_by TEXT,
  locked_at TEXT,
  UNIQUE(company_id, period_code)
);

CREATE TABLE IF NOT EXISTS exchange_rates (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  from_currency TEXT NOT NULL CHECK (from_currency IN ('IDR','USD','SGD','EUR','JPY','AUD')),
  to_currency TEXT NOT NULL CHECK (to_currency IN ('IDR','USD','SGD','EUR','JPY','AUD')),
  rate TEXT NOT NULL,
  effective_date TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'Bank Indonesia JISDOR',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  is_super_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_super_admin IN (0, 1)),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS memberships (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  group_id TEXT REFERENCES corporate_groups(id) ON DELETE CASCADE,
  company_id TEXT REFERENCES companies(id) ON DELETE CASCADE,
  branch_id TEXT REFERENCES branches(id) ON DELETE SET NULL,
  department_id TEXT REFERENCES departments(id) ON DELETE SET NULL,
  role_code TEXT NOT NULL,
  scope TEXT NOT NULL CHECK (scope IN ('GROUP','COMPANY','BRANCH','DEPARTMENT','OWN')),
  approval_limit_decimal TEXT NOT NULL DEFAULT '0.00',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS user_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS bank_accounts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id TEXT REFERENCES branches(id) ON DELETE SET NULL,
  account_name TEXT NOT NULL,
  bank_name TEXT NOT NULL,
  account_number TEXT NOT NULL,
  account_type TEXT NOT NULL CHECK (account_type IN ('OPERATING','CASH_ON_HAND','ESCROW','TREASURY_POOL')),
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','AUD')),
  balance_decimal TEXT NOT NULL DEFAULT '0.00',
  restricted_decimal TEXT NOT NULL DEFAULT '0.00',
  blocked_decimal TEXT NOT NULL DEFAULT '0.00',
  minimum_operating_decimal TEXT NOT NULL DEFAULT '0.00',
  last_synced_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS cash_transactions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id TEXT REFERENCES branches(id) ON DELETE SET NULL,
  department_id TEXT REFERENCES departments(id) ON DELETE SET NULL,
  bank_account_id TEXT NOT NULL REFERENCES bank_accounts(id) ON DELETE CASCADE,
  fiscal_period_id TEXT REFERENCES fiscal_periods(id) ON DELETE SET NULL,
  direction TEXT NOT NULL CHECK (direction IN ('INFLOW','OUTFLOW')),
  category TEXT NOT NULL CHECK (category IN ('OPERATING','INVESTING','FINANCING')),
  direct_line_type TEXT NOT NULL,
  description TEXT NOT NULL,
  counterparty TEXT NOT NULL DEFAULT '',
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','AUD')),
  amount_decimal TEXT NOT NULL,
  transaction_date TEXT NOT NULL,
  is_intercompany INTEGER NOT NULL DEFAULT 0 CHECK (is_intercompany IN (0, 1)),
  intercompany_counterparty_id TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL' CHECK (status IN ('DRAFT','PENDING_APPROVAL','APPROVED','REJECTED')),
  maker_id TEXT NOT NULL REFERENCES users(id),
  checker_id TEXT REFERENCES users(id),
  idempotency_key TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS treasury_instruments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  instrument_type TEXT NOT NULL CHECK (instrument_type IN ('DEPOSIT','INVESTMENT','LOAN','CREDIT_FACILITY')),
  name TEXT NOT NULL,
  counterparty_bank TEXT NOT NULL,
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','AUD')),
  principal_decimal TEXT NOT NULL,
  outstanding_decimal TEXT NOT NULL,
  annual_interest_rate_pct TEXT NOT NULL,
  day_count_basis INTEGER NOT NULL DEFAULT 365 CHECK (day_count_basis IN (360, 365)),
  start_date TEXT NOT NULL,
  maturity_date TEXT NOT NULL,
  covenant_min_dscr TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','MATURED','SETTLED')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ar_ap_items (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  ledger_type TEXT NOT NULL CHECK (ledger_type IN ('AR','AP')),
  counterparty_name TEXT NOT NULL,
  invoice_number TEXT NOT NULL,
  issue_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','AUD')),
  amount_decimal TEXT NOT NULL,
  paid_decimal TEXT NOT NULL DEFAULT '0.00',
  credit_risk_rating TEXT NOT NULL DEFAULT 'LOW' CHECK (credit_risk_rating IN ('LOW','MEDIUM','HIGH')),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','PARTIAL','PAID','OVERDUE','DISPUTED')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS budgets (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  period_code TEXT NOT NULL,
  category_name TEXT NOT NULL,
  account_nature TEXT NOT NULL CHECK (account_nature IN ('REVENUE','EXPENSE','CAPEX')),
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','AUD')),
  budget_decimal TEXT NOT NULL,
  actual_decimal TEXT NOT NULL DEFAULT '0.00',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS financial_statement_inputs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  period_code TEXT NOT NULL,
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','AUD')),
  revenue TEXT NOT NULL DEFAULT '0.00',
  cogs TEXT NOT NULL DEFAULT '0.00',
  opex TEXT NOT NULL DEFAULT '0.00',
  depreciation TEXT NOT NULL DEFAULT '0.00',
  amortization TEXT NOT NULL DEFAULT '0.00',
  interest_income TEXT NOT NULL DEFAULT '0.00',
  interest_expense TEXT NOT NULL DEFAULT '0.00',
  tax_expense TEXT NOT NULL DEFAULT '0.00',
  net_income TEXT NOT NULL DEFAULT '0.00',
  non_cash_expenses TEXT NOT NULL DEFAULT '0.00',
  non_cash_gains TEXT NOT NULL DEFAULT '0.00',
  change_in_operating_working_capital TEXT NOT NULL DEFAULT '0.00',
  current_assets TEXT NOT NULL DEFAULT '0.00',
  inventory TEXT NOT NULL DEFAULT '0.00',
  prepaid_expenses TEXT NOT NULL DEFAULT '0.00',
  trade_receivables TEXT NOT NULL DEFAULT '0.00',
  trade_payables TEXT NOT NULL DEFAULT '0.00',
  current_liabilities TEXT NOT NULL DEFAULT '0.00',
  total_debt TEXT NOT NULL DEFAULT '0.00',
  total_equity TEXT NOT NULL DEFAULT '0.00',
  average_invested_capital TEXT NOT NULL DEFAULT '0.00',
  nopat TEXT NOT NULL DEFAULT '0.00',
  capex TEXT NOT NULL DEFAULT '0.00',
  credit_sales TEXT NOT NULL DEFAULT '0.00',
  credit_purchases TEXT NOT NULL DEFAULT '0.00',
  period_days INTEGER NOT NULL DEFAULT 30,
  fixed_cost TEXT NOT NULL DEFAULT '0.00',
  variable_cost_ratio TEXT NOT NULL DEFAULT '0.50',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, period_code)
);

CREATE TABLE IF NOT EXISTS scenarios (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  scenario_type TEXT NOT NULL CHECK (scenario_type IN ('BASE','OPTIMISTIC','PESSIMISTIC','STRESS','CUSTOM')),
  horizon_months INTEGER NOT NULL DEFAULT 12 CHECK (horizon_months BETWEEN 1 AND 36),
  is_published INTEGER NOT NULL DEFAULT 0 CHECK (is_published IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 1,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS assumptions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  scenario_id TEXT NOT NULL REFERENCES scenarios(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  name TEXT NOT NULL,
  value_decimal TEXT NOT NULL,
  unit TEXT NOT NULL,
  currency_code TEXT,
  effective_period TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'Manual Treasury Input',
  owner TEXT NOT NULL DEFAULT 'Treasury Team',
  confidence TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (confidence IN ('HIGH','MEDIUM','LOW')),
  approval_status TEXT NOT NULL DEFAULT 'APPROVED' CHECK (approval_status IN ('DRAFT','PENDING_APPROVAL','APPROVED','REJECTED')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS forecast_snapshots (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  scenario_id TEXT NOT NULL REFERENCES scenarios(id) ON DELETE CASCADE,
  scenario_name TEXT NOT NULL,
  version INTEGER NOT NULL,
  currency_code TEXT NOT NULL,
  reconciliation_status TEXT NOT NULL CHECK (reconciliation_status IN ('reconciled','variance_detected','insufficient_data')),
  direct_ocf_total TEXT NOT NULL,
  indirect_ocf_total TEXT NOT NULL,
  variance_decimal TEXT NOT NULL,
  ending_cash_decimal TEXT NOT NULL,
  minimum_cash_decimal TEXT NOT NULL,
  liquidity_gap_decimal TEXT NOT NULL,
  cash_runway_months TEXT,
  cash_runway_status TEXT NOT NULL CHECK (cash_runway_status IN ('BURN','CASH_GENERATING','INSUFFICIENT_DATA')),
  monthly_projection_json TEXT NOT NULL,
  is_published INTEGER NOT NULL DEFAULT 0 CHECK (is_published IN (0, 1)),
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS macro_intelligence_items (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT REFERENCES companies(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  original_url TEXT NOT NULL,
  publication_date TEXT NOT NULL,
  retrieval_date TEXT NOT NULL,
  headline TEXT NOT NULL,
  summary TEXT NOT NULL,
  topic TEXT NOT NULL CHECK (topic IN ('INFLATION','INTEREST_RATE','FX','COMMODITY','REGULATION','MACRO_OUTLOOK','INDUSTRY_NEWS')),
  industry_relevance_code TEXT NOT NULL,
  reliability TEXT NOT NULL CHECK (reliability IN ('OFFICIAL','VERIFIED_MEDIA','ANALYST')),
  verification_status TEXT NOT NULL DEFAULT 'PENDING_REVIEW' CHECK (verification_status IN ('VERIFIED','PENDING_REVIEW','FLAGGED')),
  exposure_score INTEGER NOT NULL CHECK (exposure_score BETWEEN 0 AND 100),
  probability_score INTEGER NOT NULL CHECK (probability_score BETWEEN 0 AND 100),
  severity_score INTEGER NOT NULL CHECK (severity_score BETWEEN 0 AND 100),
  urgency_score INTEGER NOT NULL CHECK (urgency_score BETWEEN 0 AND 100),
  duration_score INTEGER NOT NULL CHECK (duration_score BETWEEN 0 AND 100),
  industry_relevance_score INTEGER NOT NULL CHECK (industry_relevance_score BETWEEN 0 AND 100),
  impact_score TEXT NOT NULL,
  impact_direction TEXT NOT NULL CHECK (impact_direction IN ('POSITIVE','NEGATIVE','NEUTRAL','UNCERTAIN')),
  affected_financial_driver TEXT NOT NULL,
  exposure_base_decimal TEXT NOT NULL DEFAULT '0.00',
  estimated_financial_impact_decimal TEXT NOT NULL DEFAULT '0.00',
  currency_code TEXT NOT NULL DEFAULT 'IDR',
  confidence TEXT NOT NULL CHECK (confidence IN ('HIGH','MEDIUM','LOW')),
  evidence TEXT NOT NULL DEFAULT '',
  recommended_action TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ai_analysis_logs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id),
  analysis_type TEXT NOT NULL,
  prompt_question TEXT NOT NULL,
  ringkasan TEXT NOT NULL,
  bukti_data_json TEXT NOT NULL,
  asumsi_json TEXT NOT NULL,
  tingkat_keyakinan TEXT NOT NULL,
  keterbatasan_json TEXT NOT NULL,
  rekomendasi_json TEXT NOT NULL,
  waktu_analisis TEXT NOT NULL,
  correlation_id TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  company_id TEXT,
  actor_id TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  ip_address TEXT NOT NULL DEFAULT '',
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_companies_tenant ON companies(tenant_id, group_id);
CREATE INDEX IF NOT EXISTS idx_memberships_user ON memberships(user_id, tenant_id);
CREATE INDEX IF NOT EXISTS idx_bank_accounts_company ON bank_accounts(tenant_id, company_id);
CREATE INDEX IF NOT EXISTS idx_cash_tx_company_date ON cash_transactions(tenant_id, company_id, transaction_date);
CREATE INDEX IF NOT EXISTS idx_cash_tx_status ON cash_transactions(company_id, status);
CREATE INDEX IF NOT EXISTS idx_treasury_company ON treasury_instruments(tenant_id, company_id, status);
CREATE INDEX IF NOT EXISTS idx_arap_company ON ar_ap_items(tenant_id, company_id, ledger_type, status);
CREATE INDEX IF NOT EXISTS idx_audit_tenant_date ON audit_logs(tenant_id, created_at);

-- CTMS Enterprise Phase 1 Extension Schema (SQLite Runtime Parity with Supabase PostgreSQL)
-- Safe additive migration extending 0001_initial_schema.sql

-- 1. Currencies & Financial Master Data
CREATE TABLE IF NOT EXISTS currencies (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  symbol TEXT NOT NULL,
  decimal_places INTEGER NOT NULL DEFAULT 2 CHECK (decimal_places BETWEEN 0 AND 4),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO currencies (code, name, symbol, decimal_places, is_active) VALUES
  ('IDR', 'Indonesian Rupiah', 'Rp', 2, 1),
  ('USD', 'US Dollar', '$', 2, 1),
  ('EUR', 'Euro', '€', 2, 1),
  ('SGD', 'Singapore Dollar', 'S$', 2, 1),
  ('JPY', 'Japanese Yen', '¥', 0, 1),
  ('CNY', 'Chinese Yuan', '¥', 2, 1),
  ('AUD', 'Australian Dollar', 'A$', 2, 1),
  ('GBP', 'British Pound Sterling', '£', 2, 1);

CREATE TABLE IF NOT EXISTS bank_master (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  swift_code TEXT NOT NULL DEFAULT '',
  country_code TEXT NOT NULL DEFAULT 'ID',
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO bank_master (id, code, name, swift_code, country_code, is_active) VALUES
  ('bank-bmri', 'BMRI', 'Bank Mandiri (Persero) Tbk', 'BMRIIDJA', 'ID', 1),
  ('bank-bbca', 'BBCA', 'Bank Central Asia Tbk', 'CENAIDJA', 'ID', 1),
  ('bank-bbni', 'BBNI', 'Bank Negara Indonesia (Persero) Tbk', 'BNINIDJA', 'ID', 1),
  ('bank-bbri', 'BBRI', 'Bank Rakyat Indonesia (Persero) Tbk', 'BRINIDJA', 'ID', 1),
  ('bank-dbs', 'DBSS', 'DBS Bank Ltd', 'DBSSSGSG', 'SG', 1),
  ('bank-citi', 'CITI', 'Citibank N.A.', 'CITIIDJX', 'US', 1),
  ('bank-cash', 'CASH', 'Kas Tunai Internal (Petty & Vault Cash)', 'INTERNAL', 'ID', 1);

CREATE TABLE IF NOT EXISTS cash_flow_categories (
  id TEXT PRIMARY KEY,
  category_code TEXT NOT NULL UNIQUE,
  category_name TEXT NOT NULL,
  cash_flow_section TEXT NOT NULL CHECK (cash_flow_section IN ('OPERATING', 'INVESTING', 'FINANCING')),
  direction_rule TEXT NOT NULL CHECK (direction_rule IN ('INFLOW', 'OUTFLOW', 'BOTH')),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO cash_flow_categories (id, category_code, category_name, cash_flow_section, direction_rule, is_active) VALUES
  ('cfc-cust', 'CUSTOMER_COLLECTION', 'Customer Receipts', 'OPERATING', 'INFLOW', 1),
  ('cfc-supp', 'SUPPLIER_PAYMENT', 'Supplier Payments', 'OPERATING', 'OUTFLOW', 1),
  ('cfc-pay', 'PAYROLL', 'Payroll', 'OPERATING', 'OUTFLOW', 1),
  ('cfc-opex', 'OPERATING_EXPENSE', 'Operating Expenses', 'OPERATING', 'OUTFLOW', 1),
  ('cfc-tax', 'TAX_PAYMENT', 'Tax Payments', 'OPERATING', 'OUTFLOW', 1),
  ('cfc-other-op', 'OTHER_OPERATING', 'Other Operating Cash Flow', 'OPERATING', 'BOTH', 1),
  ('cfc-capex', 'CAPEX', 'CAPEX', 'INVESTING', 'OUTFLOW', 1),
  ('cfc-asset-sale', 'ASSET_SALE', 'Asset Sale', 'INVESTING', 'INFLOW', 1),
  ('cfc-inv-buy', 'INVESTMENT_PURCHASE', 'Investment Purchase', 'INVESTING', 'OUTFLOW', 1),
  ('cfc-inv-red', 'INVESTMENT_REDEMPTION', 'Investment Redemption', 'INVESTING', 'INFLOW', 1),
  ('cfc-loan-in', 'LOAN_PROCEEDS', 'Loan Proceeds', 'FINANCING', 'INFLOW', 1),
  ('cfc-loan-rep', 'PRINCIPAL_REPAYMENT', 'Principal Repayment', 'FINANCING', 'OUTFLOW', 1),
  ('cfc-int-pay', 'INTEREST_PAYMENT', 'Interest Payment', 'FINANCING', 'OUTFLOW', 1),
  ('cfc-eq-in', 'EQUITY_INJECTION', 'Equity Injection', 'FINANCING', 'INFLOW', 1),
  ('cfc-div-pay', 'DIVIDEND_PAYMENT', 'Dividend Payment', 'FINANCING', 'OUTFLOW', 1);

CREATE TABLE IF NOT EXISTS transaction_categories (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  cash_flow_category_id TEXT REFERENCES cash_flow_categories(id),
  direction TEXT NOT NULL CHECK (direction IN ('INFLOW', 'OUTFLOW', 'BOTH')),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(tenant_id, code)
);

CREATE TABLE IF NOT EXISTS account_categories (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  statement_type TEXT NOT NULL CHECK (statement_type IN ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE')),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(tenant_id, code)
);

CREATE TABLE IF NOT EXISTS payment_methods (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))
);

INSERT OR IGNORE INTO payment_methods (id, code, name, is_active) VALUES
  ('pm-rtgs', 'RTGS', 'Bank Indonesia RTGS', 1),
  ('pm-sknbi', 'SKNBI', 'Kliring Nasional (SKNBI)', 1),
  ('pm-bifast', 'BIFAST', 'BI-FAST Real-Time Transfer', 1),
  ('pm-swift', 'SWIFT', 'SWIFT Cross-Border Wire', 1),
  ('pm-va', 'VIRTUAL_ACCOUNT', 'Virtual Account Collection', 1),
  ('pm-cash', 'CASH', 'Kas Tunai', 1);

CREATE TABLE IF NOT EXISTS counterparty_master (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT REFERENCES companies(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  counterparty_type TEXT NOT NULL CHECK (counterparty_type IN ('CUSTOMER', 'SUPPLIER', 'BANK', 'TAX_AUTHORITY', 'INTERCOMPANY', 'OTHER')),
  tax_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(tenant_id, code)
);

-- 2. Extended Organization Entities (Legal Entities, Business Units, Cost/Profit Centers, Fiscal Years)
CREATE TABLE IF NOT EXISTS legal_entities (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  tax_id TEXT NOT NULL DEFAULT '',
  registration_number TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'ARCHIVED')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(tenant_id, code)
);

CREATE TABLE IF NOT EXISTS business_units (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'ARCHIVED')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, code)
);

CREATE TABLE IF NOT EXISTS cost_centers (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  department_id TEXT REFERENCES departments(id) ON DELETE SET NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'ARCHIVED')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, code)
);

CREATE TABLE IF NOT EXISTS profit_centers (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  business_unit_id TEXT REFERENCES business_units(id) ON DELETE SET NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'ARCHIVED')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, code)
);

CREATE TABLE IF NOT EXISTS fiscal_years (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED', 'LOCKED')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, code)
);

-- 3. Formal RBAC Catalog Tables (module.resource.action) & Assignments
CREATE TABLE IF NOT EXISTS roles (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  default_scope TEXT NOT NULL CHECK (default_scope IN ('GROUP', 'COMPANY', 'BRANCH', 'DEPARTMENT', 'OWN')),
  is_system INTEGER NOT NULL DEFAULT 1 CHECK (is_system IN (0, 1))
);

CREATE TABLE IF NOT EXISTS permissions (
  code TEXT PRIMARY KEY,
  module TEXT NOT NULL,
  resource TEXT NOT NULL,
  action TEXT NOT NULL,
  description TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_code TEXT NOT NULL REFERENCES roles(code) ON DELETE CASCADE,
  permission_code TEXT NOT NULL REFERENCES permissions(code) ON DELETE CASCADE,
  PRIMARY KEY (role_code, permission_code)
);

CREATE TABLE IF NOT EXISTS user_role_assignments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_code TEXT NOT NULL REFERENCES roles(code) ON DELETE CASCADE,
  scope TEXT NOT NULL CHECK (scope IN ('TENANT', 'GROUP', 'COMPANY', 'BRANCH', 'DEPARTMENT', 'OWN')),
  company_id TEXT REFERENCES companies(id) ON DELETE CASCADE,
  branch_id TEXT REFERENCES branches(id) ON DELETE CASCADE,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS user_branch_assignments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, branch_id)
);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 4. Cash Position Snapshots & Approval Foundation
CREATE TABLE IF NOT EXISTS cash_position_snapshots (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT REFERENCES companies(id) ON DELETE CASCADE,
  snapshot_date TEXT NOT NULL,
  currency_code TEXT NOT NULL,
  total_cash TEXT NOT NULL,
  restricted_cash TEXT NOT NULL,
  blocked_cash TEXT NOT NULL,
  available_cash TEXT NOT NULL,
  minimum_operating_cash TEXT NOT NULL,
  excess_cash TEXT NOT NULL,
  required_liquidity TEXT,
  cash_position_gap TEXT,
  calculation_version TEXT NOT NULL DEFAULT '1.0.0',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  calculated_at TEXT NOT NULL DEFAULT (datetime('now')),
  calculated_by TEXT NOT NULL REFERENCES users(id),
  UNIQUE(tenant_id, company_id, snapshot_date, currency_code)
);

CREATE TABLE IF NOT EXISTS approval_requests (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'CANCELLED')),
  requested_by TEXT NOT NULL REFERENCES users(id),
  requested_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS approval_actions (
  id TEXT PRIMARY KEY,
  approval_request_id TEXT NOT NULL REFERENCES approval_requests(id) ON DELETE CASCADE,
  actor_user_id TEXT NOT NULL REFERENCES users(id),
  action TEXT NOT NULL CHECK (action IN ('SUBMIT', 'APPROVE', 'REJECT', 'CANCEL', 'REVERSE')),
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 5. Extend bank_accounts with encrypted account number, masked display, opening balance & status
ALTER TABLE bank_accounts ADD COLUMN bank_master_id TEXT;
ALTER TABLE bank_accounts ADD COLUMN account_number_encrypted TEXT;
ALTER TABLE bank_accounts ADD COLUMN account_number_masked TEXT NOT NULL DEFAULT '****';
ALTER TABLE bank_accounts ADD COLUMN opening_balance_decimal TEXT NOT NULL DEFAULT '0.00';
ALTER TABLE bank_accounts ADD COLUMN opening_balance_date TEXT NOT NULL DEFAULT '2026-11-01';
ALTER TABLE bank_accounts ADD COLUMN status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE'));

UPDATE bank_accounts
SET account_number_masked = CASE
  WHEN length(account_number) <= 4 THEN '****'
  ELSE '****' || substr(account_number, length(account_number) - 3)
END
WHERE account_number_masked = '****' AND account_number IS NOT NULL;

UPDATE bank_accounts
SET opening_balance_decimal = balance_decimal
WHERE opening_balance_decimal = '0.00' AND balance_decimal != '0.00';

-- 6. Rebuild cash_transactions to support full Phase 1 statuses (DRAFT, SUBMITTED, PENDING_APPROVAL, APPROVED, REJECTED, CANCELLED) + metadata
CREATE TABLE IF NOT EXISTS cash_transactions_v2 (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id TEXT REFERENCES branches(id) ON DELETE SET NULL,
  department_id TEXT REFERENCES departments(id) ON DELETE SET NULL,
  bank_account_id TEXT NOT NULL REFERENCES bank_accounts(id) ON DELETE RESTRICT,
  fiscal_period_id TEXT REFERENCES fiscal_periods(id) ON DELETE SET NULL,
  transaction_number TEXT,
  direction TEXT NOT NULL CHECK (direction IN ('INFLOW','OUTFLOW')),
  category TEXT NOT NULL CHECK (category IN ('OPERATING','INVESTING','FINANCING')),
  direct_line_type TEXT NOT NULL,
  category_id TEXT REFERENCES cash_flow_categories(id),
  description TEXT NOT NULL,
  counterparty TEXT NOT NULL DEFAULT '',
  counterparty_id TEXT REFERENCES counterparty_master(id) ON DELETE SET NULL,
  reference_number TEXT,
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  amount_decimal TEXT NOT NULL,
  exchange_rate_decimal TEXT,
  base_currency_amount_decimal TEXT,
  transaction_date TEXT NOT NULL,
  value_date TEXT,
  is_intercompany INTEGER NOT NULL DEFAULT 0 CHECK (is_intercompany IN (0, 1)),
  intercompany_counterparty_id TEXT,
  status TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('DRAFT','SUBMITTED','PENDING_APPROVAL','APPROVED','REJECTED','CANCELLED')),
  source_type TEXT NOT NULL DEFAULT 'MANUAL',
  maker_id TEXT NOT NULL REFERENCES users(id),
  submitted_by TEXT REFERENCES users(id),
  submitted_at TEXT,
  checker_id TEXT REFERENCES users(id),
  approved_at TEXT,
  reversal_of_id TEXT,
  idempotency_key TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, idempotency_key)
);

INSERT OR IGNORE INTO cash_transactions_v2 (
  id, tenant_id, company_id, branch_id, department_id, bank_account_id, fiscal_period_id,
  direction, category, direct_line_type, description, counterparty, currency_code, amount_decimal,
  transaction_date, value_date, is_intercompany, intercompany_counterparty_id, status,
  maker_id, checker_id, idempotency_key, created_at
)
SELECT
  id, tenant_id, company_id, branch_id, department_id, bank_account_id, fiscal_period_id,
  direction, category, direct_line_type, description, counterparty, currency_code, amount_decimal,
  transaction_date, transaction_date, is_intercompany, intercompany_counterparty_id, status,
  maker_id, checker_id, idempotency_key, created_at
FROM cash_transactions;

DROP TABLE cash_transactions;
ALTER TABLE cash_transactions_v2 RENAME TO cash_transactions;

CREATE INDEX IF NOT EXISTS idx_cash_tx_company_date ON cash_transactions(tenant_id, company_id, transaction_date);
CREATE INDEX IF NOT EXISTS idx_cash_tx_status ON cash_transactions(company_id, status);
CREATE INDEX IF NOT EXISTS idx_cash_snapshots_lookup ON cash_position_snapshots(tenant_id, company_id, snapshot_date);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(tenant_id, entity, entity_id);

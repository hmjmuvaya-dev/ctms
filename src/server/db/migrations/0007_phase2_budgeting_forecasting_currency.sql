-- CTMS Enterprise Phase 2 Runtime Migration 0007: Budgeting, Financial Assumptions, Hybrid Cash Flow Forecasts & Currency Extensions
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS budget_versions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  budget_code TEXT NOT NULL,
  budget_name TEXT NOT NULL,
  budget_type TEXT NOT NULL DEFAULT 'ANNUAL' CHECK (budget_type IN ('ANNUAL','QUARTERLY','MONTHLY','DEPARTMENT','COST_CENTER','CAPEX','OPEX','REVENUE','CASH_FLOW')),
  fiscal_year TEXT NOT NULL,
  period_code TEXT NOT NULL,
  version_number INTEGER NOT NULL DEFAULT 1,
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  total_budget_decimal TEXT NOT NULL DEFAULT '0.00',
  total_actual_decimal TEXT NOT NULL DEFAULT '0.00',
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','SUBMITTED','IN_REVIEW','APPROVED','REJECTED','PUBLISHED','LOCKED')),
  copied_from_version_id TEXT,
  maker_id TEXT REFERENCES users(id),
  reviewer_id TEXT REFERENCES users(id),
  approver_id TEXT REFERENCES users(id),
  published_at TEXT,
  locked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, budget_code, version_number)
);

CREATE TABLE IF NOT EXISTS budget_lines (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  budget_version_id TEXT NOT NULL REFERENCES budget_versions(id) ON DELETE CASCADE,
  department_id TEXT REFERENCES departments(id) ON DELETE SET NULL,
  cost_center_code TEXT NOT NULL DEFAULT '',
  period_code TEXT NOT NULL,
  category_name TEXT NOT NULL,
  account_nature TEXT NOT NULL CHECK (account_nature IN ('REVENUE','EXPENSE','CAPEX','CASH_FLOW')),
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  budget_decimal TEXT NOT NULL,
  actual_decimal TEXT NOT NULL DEFAULT '0.00',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS budget_assumptions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  budget_version_id TEXT NOT NULL REFERENCES budget_versions(id) ON DELETE CASCADE,
  assumption_key TEXT NOT NULL,
  assumption_value TEXT NOT NULL,
  unit TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'Budget Planning',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS financial_assumptions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('REVENUE','COST','WORKING_CAPITAL','TREASURY','MACRO','CAPEX')),
  assumption_key TEXT NOT NULL,
  assumption_name TEXT NOT NULL,
  value_decimal TEXT NOT NULL,
  unit TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'Manual',
  effective_period TEXT NOT NULL,
  owner TEXT NOT NULL,
  confidence TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (confidence IN ('HIGH','MEDIUM','LOW')),
  approval_status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (approval_status IN ('DRAFT','SUBMITTED','APPROVED','REJECTED')),
  version_number INTEGER NOT NULL DEFAULT 1,
  scenario_id TEXT REFERENCES scenarios(id) ON DELETE SET NULL,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS assumption_versions (
  id TEXT PRIMARY KEY,
  assumption_id TEXT NOT NULL REFERENCES financial_assumptions(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  value_decimal TEXT NOT NULL,
  source TEXT NOT NULL,
  confidence TEXT NOT NULL,
  changed_by TEXT REFERENCES users(id),
  change_reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(assumption_id, version_number)
);

CREATE TABLE IF NOT EXISTS capex_plans (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  budget_version_id TEXT REFERENCES budget_versions(id) ON DELETE SET NULL,
  project_name TEXT NOT NULL,
  asset_category TEXT NOT NULL DEFAULT 'MACHINERY',
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  planned_amount_decimal TEXT NOT NULL,
  investment_date TEXT NOT NULL,
  payment_schedule TEXT NOT NULL DEFAULT 'MILESTONE',
  useful_life_years INTEGER NOT NULL DEFAULT 5,
  approval_status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (approval_status IN ('DRAFT','SUBMITTED','APPROVED','REJECTED')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS opex_plans (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  budget_version_id TEXT REFERENCES budget_versions(id) ON DELETE SET NULL,
  cost_center_code TEXT NOT NULL DEFAULT '',
  expense_category TEXT NOT NULL,
  period_code TEXT NOT NULL,
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  planned_amount_decimal TEXT NOT NULL,
  driver_notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS revenue_plans (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  budget_version_id TEXT REFERENCES budget_versions(id) ON DELETE SET NULL,
  stream_name TEXT NOT NULL,
  period_code TEXT NOT NULL,
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  volume_decimal TEXT NOT NULL DEFAULT '1.00',
  unit_price_decimal TEXT NOT NULL DEFAULT '0.00',
  planned_revenue_decimal TEXT NOT NULL,
  seasonality_factor TEXT NOT NULL DEFAULT '1.00',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS expense_plans (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  budget_version_id TEXT REFERENCES budget_versions(id) ON DELETE SET NULL,
  expense_type TEXT NOT NULL CHECK (expense_type IN ('COGS','PAYROLL','ENERGY','LOGISTICS','RAW_MATERIAL','OTHER')),
  period_code TEXT NOT NULL,
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  planned_amount_decimal TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS forecast_models (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  model_name TEXT NOT NULL,
  granularity TEXT NOT NULL CHECK (granularity IN ('DAILY','WEEKLY','THIRTEEN_WEEK','MONTHLY','QUARTERLY','ANNUAL')),
  cash_flow_method TEXT NOT NULL DEFAULT 'HYBRID' CHECK (cash_flow_method IN ('DIRECT','INDIRECT','HYBRID')),
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS forecast_versions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  forecast_model_id TEXT NOT NULL REFERENCES forecast_models(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL DEFAULT 1,
  version_label TEXT NOT NULL,
  start_date TEXT NOT NULL,
  horizon_count INTEGER NOT NULL DEFAULT 13,
  reconciliation_status TEXT NOT NULL DEFAULT 'RECONCILED' CHECK (reconciliation_status IN ('RECONCILED','VARIANCE_DETECTED','INSUFFICIENT_DATA','MAPPING_REQUIRED')),
  beginning_cash_decimal TEXT NOT NULL,
  ending_cash_decimal TEXT NOT NULL,
  direct_ocf_total TEXT NOT NULL,
  indirect_ocf_total TEXT,
  variance_decimal TEXT DEFAULT '0.00',
  approval_status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (approval_status IN ('DRAFT','SUBMITTED','APPROVED','PUBLISHED')),
  is_locked INTEGER NOT NULL DEFAULT 0 CHECK (is_locked IN (0, 1)),
  created_by TEXT REFERENCES users(id),
  approved_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(forecast_model_id, version_number)
);

CREATE TABLE IF NOT EXISTS forecast_periods (
  id TEXT PRIMARY KEY,
  forecast_version_id TEXT NOT NULL REFERENCES forecast_versions(id) ON DELETE CASCADE,
  period_index INTEGER NOT NULL,
  period_label TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  beginning_cash_decimal TEXT NOT NULL,
  ending_cash_decimal TEXT NOT NULL,
  UNIQUE(forecast_version_id, period_index)
);

CREATE TABLE IF NOT EXISTS forecast_lines (
  id TEXT PRIMARY KEY,
  forecast_version_id TEXT NOT NULL REFERENCES forecast_versions(id) ON DELETE CASCADE,
  forecast_period_id TEXT NOT NULL REFERENCES forecast_periods(id) ON DELETE CASCADE,
  line_method TEXT NOT NULL CHECK (line_method IN ('DIRECT','INDIRECT')),
  section TEXT NOT NULL CHECK (section IN ('OPERATING','INVESTING','FINANCING')),
  line_code TEXT NOT NULL,
  line_label TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('INFLOW','OUTFLOW','ADJUSTMENT')),
  amount_decimal TEXT NOT NULL,
  source_reference TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS forecast_actual_comparisons (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  forecast_version_id TEXT NOT NULL REFERENCES forecast_versions(id) ON DELETE CASCADE,
  period_label TEXT NOT NULL,
  forecast_cash_flow_decimal TEXT NOT NULL,
  actual_cash_flow_decimal TEXT NOT NULL,
  variance_decimal TEXT NOT NULL,
  accuracy_pct TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Multi-currency extensions (currencies & exchange_rates already exist)
ALTER TABLE exchange_rates ADD COLUMN rate_type TEXT NOT NULL DEFAULT 'SPOT'
  CHECK (rate_type IN ('SPOT','CLOSING','AVERAGE','HISTORICAL','BUDGET','FORECAST','MANUAL_OVERRIDE'));
ALTER TABLE exchange_rates ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'APPROVED'
  CHECK (approval_status IN ('DRAFT','SUBMITTED','APPROVED','REJECTED'));
ALTER TABLE exchange_rates ADD COLUMN retrieval_date TEXT;

CREATE TABLE IF NOT EXISTS exchange_rate_sources (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  reliability_tier TEXT NOT NULL DEFAULT 'OFFICIAL' CHECK (reliability_tier IN ('OFFICIAL','MARKET_FEED','TREASURY_MANUAL')),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO exchange_rate_sources (id, code, name, reliability_tier) VALUES
  ('fxsrc-bi', 'BI_JISDOR', 'Bank Indonesia JISDOR', 'OFFICIAL'),
  ('fxsrc-ecb', 'ECB_REF', 'European Central Bank Reference', 'OFFICIAL'),
  ('fxsrc-manual', 'TREASURY_OVERRIDE', 'Treasury Approved Manual Rate', 'TREASURY_MANUAL');

CREATE TABLE IF NOT EXISTS fx_conversion_records (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT REFERENCES companies(id) ON DELETE CASCADE,
  source_currency TEXT NOT NULL,
  target_currency TEXT NOT NULL,
  source_amount_decimal TEXT NOT NULL,
  exchange_rate_decimal TEXT NOT NULL,
  rate_type TEXT NOT NULL DEFAULT 'SPOT',
  converted_amount_decimal TEXT NOT NULL,
  rate_effective_date TEXT NOT NULL,
  context_entity TEXT NOT NULL DEFAULT '',
  context_entity_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS currency_revaluation_runs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  period_code TEXT NOT NULL,
  revaluation_date TEXT NOT NULL,
  reporting_currency TEXT NOT NULL,
  unrealized_fx_gain_loss_decimal TEXT NOT NULL,
  details_json TEXT NOT NULL DEFAULT '[]',
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_budget_versions_company ON budget_versions(tenant_id, company_id, period_code, status);
CREATE INDEX IF NOT EXISTS idx_forecast_versions_company ON forecast_versions(tenant_id, company_id, created_at);
CREATE INDEX IF NOT EXISTS idx_fin_assumptions_company ON financial_assumptions(tenant_id, company_id, category);

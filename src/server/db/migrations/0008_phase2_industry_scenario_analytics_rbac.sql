-- CTMS Enterprise Phase 2 Runtime Migration 0008: Industry Templates, Scenario Runs, Sensitivity, Financial Analytics, Reporting & Phase 2 RBAC
PRAGMA foreign_keys = ON;

-- 1. Industry Templates Engine
CREATE TABLE IF NOT EXISTS industries (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sector_group TEXT NOT NULL,
  description TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS industry_templates (
  id TEXT PRIMARY KEY,
  industry_code TEXT NOT NULL UNIQUE REFERENCES industries(code) ON DELETE CASCADE,
  template_version TEXT NOT NULL DEFAULT '2.0.0',
  profile TEXT NOT NULL,
  revenue_drivers_json TEXT NOT NULL,
  cost_drivers_json TEXT NOT NULL,
  working_capital_drivers_json TEXT NOT NULL,
  treasury_drivers_json TEXT NOT NULL,
  dashboard_config_json TEXT NOT NULL DEFAULT '{}',
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS industry_kpi_definitions (
  id TEXT PRIMARY KEY,
  industry_code TEXT NOT NULL REFERENCES industries(code) ON DELETE CASCADE,
  kpi_key TEXT NOT NULL,
  label TEXT NOT NULL,
  unit TEXT NOT NULL,
  formula_expression TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('HIGHER_BETTER','LOWER_BETTER')),
  benchmark_target TEXT NOT NULL,
  alert_threshold TEXT NOT NULL,
  UNIQUE(industry_code, kpi_key)
);

CREATE TABLE IF NOT EXISTS industry_assumptions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT REFERENCES companies(id) ON DELETE CASCADE,
  industry_code TEXT NOT NULL REFERENCES industries(code) ON DELETE CASCADE,
  assumption_key TEXT NOT NULL,
  value_decimal TEXT NOT NULL,
  unit TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 1 CHECK (is_default IN (0, 1)),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS industry_thresholds (
  id TEXT PRIMARY KEY,
  industry_code TEXT NOT NULL REFERENCES industries(code) ON DELETE CASCADE,
  metric_key TEXT NOT NULL,
  green_min TEXT,
  amber_min TEXT,
  red_threshold TEXT NOT NULL,
  UNIQUE(industry_code, metric_key)
);

CREATE TABLE IF NOT EXISTS company_industry_assignments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL UNIQUE REFERENCES companies(id) ON DELETE CASCADE,
  industry_code TEXT NOT NULL REFERENCES industries(code),
  custom_drivers_json TEXT NOT NULL DEFAULT '{}',
  custom_thresholds_json TEXT NOT NULL DEFAULT '{}',
  assigned_by TEXT REFERENCES users(id),
  assigned_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS industry_forecast_drivers (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  industry_code TEXT NOT NULL REFERENCES industries(code),
  driver_key TEXT NOT NULL,
  driver_label TEXT NOT NULL,
  driver_value TEXT NOT NULL,
  unit TEXT NOT NULL,
  impact_target TEXT NOT NULL CHECK (impact_target IN ('REVENUE','COGS','OPEX','CAPEX','DSO','DIO','DPO')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, driver_key)
);

-- 2. Scenario Engine & Sensitivity Runs
CREATE TABLE IF NOT EXISTS scenario_versions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  scenario_id TEXT NOT NULL REFERENCES scenarios(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  owner_id TEXT REFERENCES users(id),
  period_label TEXT NOT NULL DEFAULT '12M',
  approval_status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (approval_status IN ('DRAFT','SUBMITTED','APPROVED','LOCKED')),
  calculation_status TEXT NOT NULL DEFAULT 'COMPLETED' CHECK (calculation_status IN ('PENDING','RUNNING','COMPLETED','FAILED')),
  assumptions_snapshot_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(scenario_id, version_number)
);

CREATE TABLE IF NOT EXISTS scenario_assumptions (
  id TEXT PRIMARY KEY,
  scenario_version_id TEXT NOT NULL REFERENCES scenario_versions(id) ON DELETE CASCADE,
  variable_key TEXT NOT NULL,
  variable_label TEXT NOT NULL,
  value_decimal TEXT NOT NULL,
  unit TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'Scenario Input'
);

CREATE TABLE IF NOT EXISTS scenario_variables (
  id TEXT PRIMARY KEY,
  industry_code TEXT,
  variable_key TEXT NOT NULL UNIQUE,
  variable_name TEXT NOT NULL,
  unit TEXT NOT NULL,
  min_allowed TEXT NOT NULL,
  max_allowed TEXT NOT NULL,
  default_step TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scenario_calculation_runs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  scenario_id TEXT NOT NULL REFERENCES scenarios(id) ON DELETE CASCADE,
  scenario_version_id TEXT REFERENCES scenario_versions(id) ON DELETE SET NULL,
  run_status TEXT NOT NULL CHECK (run_status IN ('QUEUED','RUNNING','COMPLETED','FAILED')),
  input_snapshot_json TEXT NOT NULL,
  output_snapshot_json TEXT,
  error_message TEXT,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT,
  triggered_by TEXT REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS scenario_results (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES scenario_calculation_runs(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  currency_code TEXT NOT NULL,
  revenue_total TEXT NOT NULL,
  ebitda_total TEXT NOT NULL,
  net_income_total TEXT NOT NULL,
  operating_cash_flow_total TEXT NOT NULL,
  free_cash_flow_total TEXT NOT NULL,
  beginning_cash TEXT NOT NULL,
  ending_cash TEXT NOT NULL,
  minimum_cash TEXT NOT NULL,
  liquidity_gap TEXT NOT NULL,
  debt_outstanding TEXT NOT NULL,
  debt_service_total TEXT NOT NULL,
  ending_working_capital TEXT NOT NULL,
  dso_days TEXT NOT NULL,
  dpo_days TEXT NOT NULL,
  dio_days TEXT NOT NULL,
  ccc_days TEXT NOT NULL,
  cash_runway_months TEXT,
  monthly_series_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scenario_comparisons (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  comparison_name TEXT NOT NULL,
  base_scenario_id TEXT NOT NULL REFERENCES scenarios(id) ON DELETE CASCADE,
  compared_scenario_ids_json TEXT NOT NULL,
  summary_json TEXT NOT NULL,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS scenario_sensitivity_runs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  base_scenario_id TEXT NOT NULL REFERENCES scenarios(id) ON DELETE CASCADE,
  analysis_mode TEXT NOT NULL CHECK (analysis_mode IN ('ONE_VARIABLE','TWO_VARIABLE','STRESS_TEST')),
  variable_x_key TEXT NOT NULL,
  variable_y_key TEXT,
  combination_count INTEGER NOT NULL CHECK (combination_count <= 49),
  status TEXT NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('RUNNING','COMPLETED','FAILED')),
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS scenario_sensitivity_results (
  id TEXT PRIMARY KEY,
  sensitivity_run_id TEXT NOT NULL REFERENCES scenario_sensitivity_runs(id) ON DELETE CASCADE,
  x_value TEXT NOT NULL,
  y_value TEXT,
  ending_cash TEXT NOT NULL,
  minimum_cash TEXT NOT NULL,
  liquidity_gap TEXT NOT NULL,
  ebitda TEXT NOT NULL,
  net_income TEXT NOT NULL,
  debt_service TEXT NOT NULL,
  working_capital TEXT NOT NULL,
  shortfall_period TEXT
);

-- 3. Financial Analytics & Reporting
CREATE TABLE IF NOT EXISTS financial_metric_definitions (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  formula_version TEXT NOT NULL DEFAULT '2.0.0',
  normalization_method TEXT NOT NULL DEFAULT 'THRESHOLD_BANDS',
  default_weight_pct TEXT NOT NULL DEFAULT '0.00',
  threshold_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS financial_calculation_runs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT REFERENCES companies(id) ON DELETE CASCADE,
  run_type TEXT NOT NULL,
  currency_code TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('COMPLETED','FAILED')),
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT,
  triggered_by TEXT REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS financial_metrics (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  run_id TEXT REFERENCES financial_calculation_runs(id) ON DELETE SET NULL,
  metric_code TEXT NOT NULL REFERENCES financial_metric_definitions(code),
  period_code TEXT NOT NULL,
  currency_code TEXT,
  value_decimal TEXT,
  status_label TEXT NOT NULL DEFAULT 'NORMAL',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS financial_ratio_snapshots (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  period_code TEXT NOT NULL,
  currency_code TEXT NOT NULL,
  gross_margin_pct TEXT,
  ebitda_margin_pct TEXT,
  net_margin_pct TEXT,
  roic_pct TEXT,
  current_ratio TEXT,
  quick_ratio TEXT,
  cash_ratio TEXT,
  debt_to_equity TEXT,
  debt_to_ebitda TEXT,
  interest_coverage TEXT,
  dscr TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS cash_flow_snapshots (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  period_code TEXT NOT NULL,
  currency_code TEXT NOT NULL,
  beginning_cash TEXT NOT NULL,
  ocf_direct TEXT NOT NULL,
  ocf_indirect TEXT,
  investing_cf TEXT NOT NULL,
  financing_cf TEXT NOT NULL,
  net_cash_flow TEXT NOT NULL,
  ending_cash TEXT NOT NULL,
  reconciliation_status TEXT NOT NULL,
  variance_decimal TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS liquidity_snapshots (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  as_of_date TEXT NOT NULL,
  currency_code TEXT NOT NULL,
  total_cash TEXT NOT NULL,
  available_cash TEXT NOT NULL,
  restricted_cash TEXT NOT NULL,
  blocked_cash TEXT NOT NULL,
  required_liquidity TEXT NOT NULL,
  liquidity_gap TEXT NOT NULL,
  cash_runway_months TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS financial_health_snapshots (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  calculation_date TEXT NOT NULL,
  formula_version TEXT NOT NULL DEFAULT '2.0.0',
  overall_score INTEGER NOT NULL,
  rating TEXT NOT NULL,
  components_json TEXT NOT NULL,
  limitations TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS report_definitions (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  supports_csv INTEGER NOT NULL DEFAULT 1,
  supports_xlsx INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS report_runs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT REFERENCES companies(id) ON DELETE CASCADE,
  report_code TEXT NOT NULL REFERENCES report_definitions(code),
  reporting_period TEXT NOT NULL,
  currency_code TEXT NOT NULL,
  export_format TEXT NOT NULL CHECK (export_format IN ('JSON','CSV','XLSX')),
  filter_criteria_json TEXT NOT NULL DEFAULT '{}',
  source_data_reference TEXT NOT NULL,
  row_count INTEGER NOT NULL DEFAULT 0,
  generated_by TEXT REFERENCES users(id),
  generated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Seed 18 Canonical Report Definitions
INSERT OR IGNORE INTO report_definitions (code, name, category, description) VALUES
  ('DAILY_CASH_POSITION', 'Daily Cash Position', 'CASH', 'Posisi kas harian per rekening, mata uang, dan perusahaan (Ledger, Available, Restricted, Blocked)'),
  ('WEEKLY_CASH_FORECAST', 'Weekly Cash Forecast', 'FORECAST', 'Proyeksi arus kas mingguan dengan pembuka, arus masuk, arus keluar, dan kas akhir'),
  ('THIRTEEN_WEEK_CASH_FLOW', '13-Week Cash Flow Forecast', 'FORECAST', 'Proyeksi arus kas treasury 13 minggu bergulir (Direct & kebutuhan likuiditas)'),
  ('MONTHLY_CASH_FLOW', 'Monthly Cash Flow', 'CASH', 'Laporan arus kas bulanan Hybrid Direct + Indirect beserta status rekonsiliasi'),
  ('TREASURY_POSITION', 'Treasury Position', 'TREASURY', 'Ringkasan kas, deposito, investasi, pinjaman, net debt, dan bunga berjalan'),
  ('BANK_BALANCE_REPORT', 'Bank Balance Report', 'TREASURY', 'Rincian saldo seluruh rekening bank dan status rekonsiliasi statement'),
  ('LOAN_SCHEDULE', 'Loan Schedule', 'TREASURY', 'Jadwal amortisasi pokok, bunga, fasilitas kredit, dan covenant DSCR'),
  ('DEPOSIT_MATURITY_REPORT', 'Deposit Maturity Report', 'TREASURY', 'Kalender jatuh tempo deposito, estimasi bunga bersih setelah pajak, dan penalti'),
  ('AR_AGING', 'AR Aging', 'AR', 'Analisis umur piutang pelanggan per bucket berdasarkan tanggal referensi'),
  ('AP_AGING', 'AP Aging', 'AP', 'Analisis umur utang pemasok per bucket dan jadwal prioritas pembayaran'),
  ('WORKING_CAPITAL_REPORT', 'Working Capital Report', 'WORKING_CAPITAL', 'Laporan DSO, DPO, DIO, CCC, Operating NWC, dan valuasi persediaan'),
  ('BUDGET_VS_ACTUAL', 'Budget vs Actual', 'BUDGET', 'Perbandingan anggaran vs realisasi dengan status Favorable/Unfavorable'),
  ('FORECAST_VS_ACTUAL', 'Forecast vs Actual', 'FORECAST', 'Evaluasi akurasi proyeksi kas terhadap realisasi aktual'),
  ('FINANCIAL_RATIOS', 'Financial Ratios', 'ANALYTICS', 'Rasio profitabilitas, likuiditas, leverage, debt service, dan Financial Health Score'),
  ('SCENARIO_COMPARISON', 'Scenario Comparison', 'SCENARIO', 'Perbandingan antar skenario Base, Optimistic, Pessimistic, Stress, dan Custom'),
  ('FX_EXPOSURE', 'FX Exposure', 'CURRENCY', 'Analisis aset vs liabilitas valuta asing dan sensitivitas perubahan kurs'),
  ('LIQUIDITY_STRESS_REPORT', 'Liquidity Stress Report', 'RISK', 'Hasil uji tekanan likuiditas, shortfall period, dan kebutuhan pendanaan darurat'),
  ('INDUSTRY_KPI_REPORT', 'Industry KPI Report', 'INDUSTRY', 'Laporan driver, benchmark KPI, dan ambang peringatan risiko per industri');

-- Seed Formal Phase 2 Permissions
INSERT OR IGNORE INTO permissions (code, module, resource, action, description) VALUES
  ('treasury.view', 'treasury', 'instrument', 'view', 'View treasury accounts, deposits, loans, and metrics'),
  ('treasury.create', 'treasury', 'instrument', 'create', 'Create treasury instruments, bank imports, and rules'),
  ('treasury.update', 'treasury', 'instrument', 'update', 'Update treasury instruments and rates'),
  ('treasury.approve', 'treasury', 'reconciliation', 'approve', 'Approve bank reconciliations and treasury items'),
  ('treasury.reconcile', 'treasury', 'reconciliation', 'reconcile', 'Perform auto and manual bank reconciliation'),
  ('treasury.export', 'treasury', 'report', 'export', 'Export treasury reports'),
  ('ar.view', 'ar', 'invoice', 'view', 'View customers, invoices, receipts, and AR aging'),
  ('ar.create', 'ar', 'invoice', 'create', 'Create customers, AR invoices, and receipts'),
  ('ar.update', 'ar', 'invoice', 'update', 'Update AR invoices and allocate receipts'),
  ('ar.submit', 'ar', 'invoice', 'submit', 'Submit AR invoices for approval'),
  ('ar.approve', 'ar', 'invoice', 'approve', 'Approve AR invoices and snapshots'),
  ('ar.export', 'ar', 'report', 'export', 'Export AR aging and collection reports'),
  ('ap.view', 'ap', 'invoice', 'view', 'View vendors, supplier invoices, and AP aging'),
  ('ap.create', 'ap', 'invoice', 'create', 'Create vendors, AP invoices, and payment plans'),
  ('ap.update', 'ap', 'invoice', 'update', 'Update AP invoices and allocate payments'),
  ('ap.submit', 'ap', 'invoice', 'submit', 'Submit supplier invoices and payment plans'),
  ('ap.approve', 'ap', 'invoice', 'approve', 'Approve supplier invoices and payment plans'),
  ('ap.export', 'ap', 'report', 'export', 'Export AP aging and payment reports'),
  ('budget.view', 'budget', 'version', 'view', 'View budgets and variances'),
  ('budget.create', 'budget', 'version', 'create', 'Create or copy budget versions'),
  ('budget.update', 'budget', 'version', 'update', 'Update draft budgets and assumptions'),
  ('budget.submit', 'budget', 'version', 'submit', 'Submit budget versions for review'),
  ('budget.approve', 'budget', 'version', 'approve', 'Approve submitted budgets'),
  ('budget.publish', 'budget', 'version', 'publish', 'Publish approved budgets'),
  ('budget.lock', 'budget', 'version', 'lock', 'Lock published budget versions'),
  ('forecast.view', 'forecast', 'model', 'view', 'View cash flow forecasts and snapshots'),
  ('forecast.create', 'forecast', 'model', 'create', 'Create forecast models and snapshots'),
  ('forecast.update', 'forecast', 'model', 'update', 'Update draft forecasts'),
  ('forecast.submit', 'forecast', 'model', 'submit', 'Submit forecasts'),
  ('forecast.approve', 'forecast', 'model', 'approve', 'Approve forecasts'),
  ('forecast.publish', 'forecast', 'model', 'publish', 'Publish immutable forecast snapshots'),
  ('scenario.view', 'scenarios', 'model', 'view', 'View scenarios and sensitivity results'),
  ('scenario.create', 'scenarios', 'model', 'create', 'Create scenario models and versions'),
  ('scenario.update', 'scenarios', 'model', 'update', 'Update draft scenario assumptions'),
  ('scenario.run', 'scenarios', 'simulation', 'run', 'Execute server-side scenario and stress simulations'),
  ('scenario.approve', 'scenarios', 'model', 'approve', 'Approve scenario models'),
  ('scenario.export', 'scenarios', 'report', 'export', 'Export scenario comparison reports'),
  ('reporting.view', 'reporting', 'report', 'view', 'View 18 financial and treasury reports'),
  ('reporting.export', 'reporting', 'report', 'export', 'Export financial reports to CSV and XLSX');

INSERT OR IGNORE INTO role_permissions (role_code, permission_code)
SELECT 'SUPER_ADMIN', code FROM permissions;

INSERT OR IGNORE INTO role_permissions (role_code, permission_code)
SELECT 'GROUP_CFO', code FROM permissions WHERE module IN ('treasury','ar','ap','budget','forecast','scenarios','reporting');

INSERT OR IGNORE INTO role_permissions (role_code, permission_code)
SELECT 'TREASURY_MANAGER', code FROM permissions WHERE code IN (
  'treasury.view','treasury.create','treasury.update','treasury.reconcile','treasury.export',
  'forecast.view','forecast.create','scenario.view','scenario.create','scenario.run','reporting.view','reporting.export'
);

INSERT OR IGNORE INTO scenario_variables (id, industry_code, variable_key, variable_name, unit, min_allowed, max_allowed, default_step) VALUES
  ('sv-rev', NULL, 'revenueGrowthPct', 'Pertumbuhan Pendapatan', '%', '-80', '200', '5'),
  ('sv-cogs', NULL, 'cogsPct', 'Rasio COGS terhadap Revenue', '%', '0', '100', '3'),
  ('sv-dso', NULL, 'dsoDays', 'Days Sales Outstanding (DSO)', 'hari', '0', '365', '10'),
  ('sv-dpo', NULL, 'dpoDays', 'Days Payable Outstanding (DPO)', 'hari', '0', '365', '10'),
  ('sv-dio', NULL, 'dioDays', 'Days Inventory Outstanding (DIO)', 'hari', '0', '365', '10'),
  ('sv-rate', NULL, 'interestRateShockBps', 'Interest Rate Shock', 'bps', '-500', '1000', '100'),
  ('sv-fx', NULL, 'fxShockPct', 'FX Exchange Rate Shock', '%', '-50', '100', '5');

INSERT OR IGNORE INTO financial_metric_definitions (code, name, category, formula_version, normalization_method, default_weight_pct) VALUES
  ('LIQUIDITY_CURRENT_RATIO', 'Current Ratio', 'LIQUIDITY', '2.0.0', 'THRESHOLD_BANDS', '25.00'),
  ('PROFITABILITY_EBITDA_MARGIN', 'EBITDA Margin', 'PROFITABILITY', '2.0.0', 'LINEAR_BOUNDED', '20.00'),
  ('LEVERAGE_NET_DEBT_EBITDA', 'Net Debt / EBITDA', 'LEVERAGE', '2.0.0', 'INVERSE_BOUNDED', '20.00'),
  ('CASH_FLOW_FCF_MARGIN', 'FCF / Revenue', 'CASH_FLOW', '2.0.0', 'LINEAR_BOUNDED', '20.00'),
  ('WORKING_CAPITAL_CCC', 'Cash Conversion Cycle', 'WORKING_CAPITAL', '2.0.0', 'INVERSE_BOUNDED', '15.00');

CREATE INDEX IF NOT EXISTS idx_scen_runs_company ON scenario_calculation_runs(tenant_id, company_id, started_at);
CREATE INDEX IF NOT EXISTS idx_report_runs_company ON report_runs(tenant_id, company_id, generated_at);
CREATE INDEX IF NOT EXISTS idx_ind_drivers_company ON industry_forecast_drivers(tenant_id, company_id, industry_code);


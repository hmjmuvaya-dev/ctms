-- CTMS Enterprise Phase 3 & Phase 4 Completeness Migration 0013 (SQLite Runtime)
PRAGMA foreign_keys = ON;

-- 1. Budgeting Structure, Allocations, Revision History & Monitoring
ALTER TABLE budget_versions ADD COLUMN budget_scope TEXT NOT NULL DEFAULT 'COMPANY'
  CHECK (budget_scope IN ('ANNUAL','QUARTERLY','MONTHLY','DEPARTMENT','BUSINESS_UNIT','COMPANY','CONSOLIDATED','PROJECT','COST_CENTER'));
ALTER TABLE budget_versions ADD COLUMN project_code TEXT NOT NULL DEFAULT '';
ALTER TABLE budget_versions ADD COLUMN business_unit TEXT NOT NULL DEFAULT '';
ALTER TABLE budget_versions ADD COLUMN last_actual_sync_at TEXT;
ALTER TABLE budget_versions ADD COLUMN overspending_alert_pct TEXT NOT NULL DEFAULT '100.00';

ALTER TABLE budget_lines ADD COLUMN coa_id TEXT REFERENCES chart_of_accounts(id) ON DELETE SET NULL;
ALTER TABLE budget_lines ADD COLUMN project_code TEXT NOT NULL DEFAULT '';
ALTER TABLE budget_lines ADD COLUMN project_name TEXT NOT NULL DEFAULT '';
ALTER TABLE budget_lines ADD COLUMN business_unit TEXT NOT NULL DEFAULT '';
ALTER TABLE budget_lines ADD COLUMN utilization_alert_pct TEXT NOT NULL DEFAULT '90.00';

CREATE TABLE IF NOT EXISTS budget_allocations (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  budget_version_id TEXT NOT NULL REFERENCES budget_versions(id) ON DELETE CASCADE,
  budget_line_id TEXT REFERENCES budget_lines(id) ON DELETE CASCADE,
  period_code TEXT NOT NULL,
  department_id TEXT REFERENCES departments(id) ON DELETE SET NULL,
  cost_center_code TEXT NOT NULL DEFAULT '',
  coa_id TEXT REFERENCES chart_of_accounts(id) ON DELETE SET NULL,
  project_code TEXT NOT NULL DEFAULT '',
  allocation_pct TEXT NOT NULL DEFAULT '100.00',
  allocated_decimal TEXT NOT NULL DEFAULT '0.00',
  actual_decimal TEXT NOT NULL DEFAULT '0.00',
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS budget_revision_histories (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  budget_version_id TEXT NOT NULL REFERENCES budget_versions(id) ON DELETE CASCADE,
  revision_number INTEGER NOT NULL DEFAULT 1,
  change_type TEXT NOT NULL CHECK (change_type IN ('CREATE','EDIT_DRAFT','REVISE_LINE','SYNC_ACTUALS','SUBMIT','APPROVE','REJECT','PUBLISH','LOCK','REOPEN','DUPLICATE')),
  reason TEXT NOT NULL DEFAULT '',
  before_json TEXT,
  after_json TEXT,
  changed_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 2. Working Capital & Financial Statements Opening/Asset/Debt/Cash Extensions + COA Mapping
ALTER TABLE financial_statement_inputs ADD COLUMN opening_trade_receivables TEXT;
ALTER TABLE financial_statement_inputs ADD COLUMN opening_trade_payables TEXT;
ALTER TABLE financial_statement_inputs ADD COLUMN opening_inventory TEXT;
ALTER TABLE financial_statement_inputs ADD COLUMN opening_total_assets TEXT;
ALTER TABLE financial_statement_inputs ADD COLUMN opening_total_equity TEXT;
ALTER TABLE financial_statement_inputs ADD COLUMN total_assets TEXT NOT NULL DEFAULT '0.00';
ALTER TABLE financial_statement_inputs ADD COLUMN non_operating_current_assets TEXT NOT NULL DEFAULT '0.00';
ALTER TABLE financial_statement_inputs ADD COLUMN long_term_debt TEXT NOT NULL DEFAULT '0.00';
ALTER TABLE financial_statement_inputs ADD COLUMN operating_cash_flow TEXT NOT NULL DEFAULT '0.00';
ALTER TABLE financial_statement_inputs ADD COLUMN labor_expense TEXT NOT NULL DEFAULT '0.00';

CREATE TABLE IF NOT EXISTS coa_statement_mappings (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  coa_id TEXT NOT NULL REFERENCES chart_of_accounts(id) ON DELETE CASCADE,
  statement_bucket TEXT NOT NULL CHECK (statement_bucket IN (
    'REVENUE','CREDIT_SALES','COGS','CREDIT_PURCHASES','OPEX','LABOR_EXPENSE','DEPRECIATION','AMORTIZATION',
    'INTEREST_EXPENSE','INTEREST_INCOME','TAX_EXPENSE','NET_INCOME','CURRENT_ASSETS','NON_OPERATING_CURRENT_ASSETS',
    'CASH_AND_EQUIVALENTS','TRADE_RECEIVABLES','INVENTORY','PREPAID_EXPENSES','TOTAL_ASSETS',
    'CURRENT_LIABILITIES','TRADE_PAYABLES','SHORT_TERM_DEBT','LONG_TERM_DEBT','TOTAL_EQUITY','CAPEX'
  )),
  sign_multiplier INTEGER NOT NULL DEFAULT 1 CHECK (sign_multiplier IN (1, -1)),
  is_operating_wc INTEGER NOT NULL DEFAULT 0 CHECK (is_operating_wc IN (0, 1)),
  notes TEXT NOT NULL DEFAULT '',
  updated_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, coa_id)
);

-- 3. Forecast Engine Methods, Confidence Tiers & Lineage
ALTER TABLE forecast_versions ADD COLUMN forecast_method TEXT NOT NULL DEFAULT 'DRIVER_BASED'
  CHECK (forecast_method IN (
    'HISTORICAL_TREND','MOVING_AVERAGE','GROWTH_RATE','SEASONAL_PATTERN',
    'DRIVER_BASED','CONTRACT_BASED','RECEIVABLE_MATURITY','PAYABLE_MATURITY','MANUAL_ASSUMPTION'
  ));
ALTER TABLE forecast_versions ADD COLUMN forecast_category TEXT NOT NULL DEFAULT 'HYBRID_CASH_FLOW'
  CHECK (forecast_category IN (
    'DIRECT_CASH_FLOW','INDIRECT_CASH_FLOW','HYBRID_CASH_FLOW','REVENUE','EXPENSE',
    'AR_COLLECTION','AP_PAYMENT','DEBT_REPAYMENT','INTEREST_EXPENSE','WORKING_CAPITAL','LIQUIDITY'
  ));
ALTER TABLE forecast_versions ADD COLUMN data_lineage_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE forecast_versions ADD COLUMN confidence_breakdown_json TEXT NOT NULL DEFAULT '{}';

-- 4. Scenario Management, Comparisons & Stress Testing (12 Scenarios)
ALTER TABLE scenarios ADD COLUMN scenario_profile TEXT NOT NULL DEFAULT 'STANDARD'
  CHECK (scenario_profile IN ('STANDARD','MANAGEMENT','STRESS_TEST'));
ALTER TABLE scenarios ADD COLUMN description TEXT NOT NULL DEFAULT '';
ALTER TABLE scenarios ADD COLUMN base_scenario_id TEXT;
ALTER TABLE scenarios ADD COLUMN entity_scope TEXT NOT NULL DEFAULT 'COMPANY';
ALTER TABLE scenarios ADD COLUMN forecast_period_label TEXT NOT NULL DEFAULT '12M Rolling';
ALTER TABLE scenarios ADD COLUMN status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('DRAFT','ACTIVE','APPROVED','ARCHIVED'));

-- Canonical scenario_comparisons table already defined in 0008_phase2_industry_scenario_analytics_rbac.sql (compared_scenario_ids_json, summary_json)

CREATE TABLE IF NOT EXISTS stress_test_runs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  stress_type TEXT NOT NULL CHECK (stress_type IN (
    'REVENUE_DECLINE','COLLECTION_DELAY','CUSTOMER_DEFAULT','OP_COST_INCREASE',
    'SUPPLIER_PRICE_INCREASE','INTEREST_RATE_HIKE','FX_DEPRECIATION','FX_APPRECIATION',
    'COMMODITY_PRICE_SHOCK','DEBT_REFINANCING_FAILURE','LIQUIDITY_SHORTAGE','COMBINED_STRESS'
  )),
  scenario_name TEXT NOT NULL,
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  baseline_json TEXT NOT NULL,
  stress_assumptions_json TEXT NOT NULL,
  affected_variables_json TEXT NOT NULL,
  calculation_result_json TEXT NOT NULL,
  liquidity_impact_decimal TEXT NOT NULL,
  cash_runway_impact_months TEXT,
  ratio_impact_json TEXT NOT NULL,
  risk_severity TEXT NOT NULL CHECK (risk_severity IN ('LOW','MODERATE','HIGH','CRITICAL')),
  mitigation_options_json TEXT NOT NULL,
  tested_by TEXT REFERENCES users(id),
  tested_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 5. Phase 4 Macro Connectors (Frankfurter/ECB FX), Observation Revisions, 12 News Topics & Override Governance
INSERT OR IGNORE INTO macro_sources (id, code, name, jurisdiction, source_type, base_url, reliability) VALUES
  ('ms-frankfurter', 'FRANKFURTER_ECB', 'Frankfurter / ECB Reference FX API', 'GLOBAL', 'OFFICIAL_API', 'https://api.frankfurter.app', 'OFFICIAL');

INSERT OR IGNORE INTO macro_indicators (id, source_id, code, name, topic, unit, currency_code, frequency) VALUES
  ('mi-ecb-usd', 'ms-frankfurter', 'ECB_USD_IDR', 'Kurs Referensi ECB USD/IDR (Live API)', 'FX', 'IDR/USD', 'IDR', 'DAILY'),
  ('mi-ecb-eur', 'ms-frankfurter', 'ECB_EUR_IDR', 'Kurs Referensi ECB EUR/IDR (Live API)', 'FX', 'IDR/EUR', 'IDR', 'DAILY'),
  ('mi-ecb-sgd', 'ms-frankfurter', 'ECB_SGD_IDR', 'Kurs Referensi ECB SGD/IDR (Live API)', 'FX', 'IDR/SGD', 'IDR', 'DAILY'),
  ('mi-ecb-jpy', 'ms-frankfurter', 'ECB_JPY_IDR', 'Kurs Referensi ECB JPY/IDR (Live API)', 'FX', 'IDR/JPY', 'IDR', 'DAILY');

CREATE TABLE IF NOT EXISTS macro_observation_revisions (
  id TEXT PRIMARY KEY,
  indicator_id TEXT NOT NULL REFERENCES macro_indicators(id) ON DELETE CASCADE,
  observation_date TEXT NOT NULL,
  revision_type TEXT NOT NULL CHECK (revision_type IN ('INITIAL','REVISED')),
  previous_value_decimal TEXT,
  revised_value_decimal TEXT NOT NULL,
  source_url TEXT NOT NULL,
  detected_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO macro_news_categories (code, name, description) VALUES
  ('INFLATION', 'Inflasi & Harga Konsumen', 'IHK, inflasi inti, dan tekanan biaya hidup'),
  ('INTEREST_RATES', 'Suku Bunga & Imbal Hasil', 'BI-Rate, Fed Funds Rate, SOFR, dan yield SBN'),
  ('ENERGY', 'Energi & Kelistrikan', 'Minyak mentah, gas alam, batu bara, dan tarif energi'),
  ('TRADE', 'Perdagangan & Ekspor-Impor', 'Neraca dagang, tarif ekspor, bea masuk, dan kuota'),
  ('SUPPLY_CHAIN', 'Rantai Pasok & Logistik', 'Tarif kontainer, pelabuhan, dan gangguan pasokan bahan baku'),
  ('GEOPOLITICAL', 'Peristiwa Geopolitik', 'Sanksi dagang, ketegangan wilayah, dan risiko lintas negara'),
  ('INDUSTRY', 'Perkembangan Industri & Sektor', 'Dinamika sektor manufaktur, pertambangan, perkebunan, dan jasa');

ALTER TABLE macro_news ADD COLUMN topic TEXT NOT NULL DEFAULT 'MACRO_OUTLOOK';
ALTER TABLE macro_news ADD COLUMN country TEXT NOT NULL DEFAULT 'ID';
ALTER TABLE macro_news ADD COLUMN industry_codes_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE macro_news ADD COLUMN extracted_entities_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE macro_news ADD COLUMN related_indicator_codes_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE macro_news ADD COLUMN relevance_score INTEGER NOT NULL DEFAULT 50;

ALTER TABLE macro_impact_assessments ADD COLUMN confidence_score INTEGER NOT NULL DEFAULT 75;
ALTER TABLE macro_impact_assessments ADD COLUMN data_completeness_status TEXT NOT NULL DEFAULT 'COMPLETE'
  CHECK (data_completeness_status IN ('COMPLETE','PARTIAL','INSUFFICIENT'));
ALTER TABLE macro_impact_assessments ADD COLUMN is_manual_override INTEGER NOT NULL DEFAULT 0 CHECK (is_manual_override IN (0, 1));
ALTER TABLE macro_impact_assessments ADD COLUMN override_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE macro_impact_assessments ADD COLUMN override_by TEXT REFERENCES users(id);
ALTER TABLE macro_impact_assessments ADD COLUMN override_at TEXT;
ALTER TABLE macro_impact_assessments ADD COLUMN original_impact_score TEXT;

-- 6. Industry Templates Completion (13+ Required Sectors incl. Professional Services)
INSERT OR IGNORE INTO industries (code, name, sector_group, description) VALUES
  ('PROFESSIONAL_SERVICES', 'Professional Services', 'Jasa & Konsultansi', 'Konsultansi manajemen, hukum, audit, dan layanan B2B berbasis billable hours dan retensi proyek.');

INSERT OR IGNORE INTO industry_templates (id, industry_code, profile, revenue_drivers_json, cost_drivers_json, working_capital_drivers_json, treasury_drivers_json) VALUES
  ('indtpl-professional_services', 'PROFESSIONAL_SERVICES',
   'Perusahaan jasa profesional berbasis kontrak retainer, termin proyek konsultansi, dan utilisasi tenaga ahli.',
   '["Tingkat utilisasi konsultan (billable hours)","Tarif harian / retainer fee bulanan","Tingkat konversi proposal menjadi kontrak"]',
   '["Gaji & bonus tenaga ahli senior","Beban subkontraktor spesialis","Biaya perjalanan dinas & lisensi software"]',
   '["Termin penagihan invoice jasa korporasi (DSO)","Unbilled work-in-progress (WIP) proyek","Uang muka kontrak (retainer deposit)"]',
   '["Cadangan kas penggajian bulanan","Pembiayaan modal kerja menunggu termin klien"]'
  );

INSERT OR IGNORE INTO industry_kpi_definitions (id, industry_code, kpi_key, label, unit, formula_expression, direction, benchmark_target, alert_threshold) VALUES
  ('indkpi-professional_services-utilization', 'PROFESSIONAL_SERVICES', 'billable_utilization', 'Billable Utilization Rate', '%', 'billable_hours / available_hours * 100', 'HIGHER_BETTER', '78', '60'),
  ('indkpi-professional_services-dso', 'PROFESSIONAL_SERVICES', 'dso_days', 'Days Sales Outstanding', 'hari', 'trade_ar / credit_sales * days', 'LOWER_BETTER', '40', '65');

ALTER TABLE company_industry_assignments ADD COLUMN enabled_indicators_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE company_industry_assignments ADD COLUMN exposure_params_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE company_industry_assignments ADD COLUMN saved_profile_name TEXT NOT NULL DEFAULT '';
ALTER TABLE company_industry_assignments ADD COLUMN updated_at TEXT NOT NULL DEFAULT (datetime('now'));

-- 7. Commodity Exposure Management
CREATE TABLE IF NOT EXISTS commodity_master (
  id TEXT PRIMARY KEY,
  tenant_id TEXT REFERENCES tenants(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('ENERGY','METALS','AGRICULTURE','SOFT_COMMODITY','INDUSTRIAL_MATERIAL')),
  standard_unit TEXT NOT NULL,
  default_currency TEXT NOT NULL DEFAULT 'USD' CHECK (default_currency IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO commodity_master (id, tenant_id, code, name, category, standard_unit, default_currency) VALUES
  ('cmd-brent', NULL, 'CRUDE_OIL_BRENT', 'Minyak Mentah Brent (Crude Oil)', 'ENERGY', 'BBL', 'USD'),
  ('cmd-natgas', NULL, 'NATURAL_GAS', 'Gas Alam (Henry Hub / LNG)', 'ENERGY', 'MMBTU', 'USD'),
  ('cmd-coal', NULL, 'THERMAL_COAL', 'Batu Bara Termal (ICI / Newcastle)', 'ENERGY', 'MT', 'USD'),
  ('cmd-cpo', NULL, 'PALM_OIL_CPO', 'Minyak Sawit Mentah (CPO)', 'AGRICULTURE', 'MT', 'IDR'),
  ('cmd-rubber', NULL, 'NATURAL_RUBBER', 'Karet Alam (TSR20)', 'AGRICULTURE', 'KG', 'USD'),
  ('cmd-nickel', NULL, 'NICKEL', 'Nikel LME', 'METALS', 'MT', 'USD'),
  ('cmd-copper', NULL, 'COPPER', 'Tembaga LME', 'METALS', 'MT', 'USD'),
  ('cmd-gold', NULL, 'GOLD', 'Emas Batangan (XAU)', 'METALS', 'TOZ', 'USD'),
  ('cmd-wheat', NULL, 'WHEAT', 'Gandum (CBOT Wheat)', 'SOFT_COMMODITY', 'MT', 'USD'),
  ('cmd-sugar', NULL, 'SUGAR', 'Gula Mentah (ICE Raw Sugar)', 'SOFT_COMMODITY', 'MT', 'USD');

CREATE TABLE IF NOT EXISTS commodity_prices (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  commodity_id TEXT NOT NULL REFERENCES commodity_master(id) ON DELETE CASCADE,
  price_date TEXT NOT NULL,
  price_decimal TEXT NOT NULL,
  previous_price_decimal TEXT,
  price_change_pct TEXT,
  unit TEXT NOT NULL,
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  source_name TEXT NOT NULL DEFAULT 'Market Reference Verified',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(tenant_id, commodity_id, price_date)
);

CREATE TABLE IF NOT EXISTS commodity_exposures (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  commodity_id TEXT NOT NULL REFERENCES commodity_master(id) ON DELETE CASCADE,
  exposure_layer TEXT NOT NULL CHECK (exposure_layer IN ('PHYSICAL','CONTRACTED','FORECAST','HEDGED')),
  direction TEXT NOT NULL CHECK (direction IN ('PURCHASE','SALES','INVENTORY')),
  volume_decimal TEXT NOT NULL,
  unit TEXT NOT NULL,
  price_assumption_decimal TEXT NOT NULL,
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  exposure_period TEXT NOT NULL,
  hedged_ratio_pct TEXT NOT NULL DEFAULT '0.00',
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 8. Unified 4-Domain Financial Sensitivity Engine & Calculation Governance Registry
CREATE TABLE IF NOT EXISTS sensitivity_analyses (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  domain TEXT NOT NULL CHECK (domain IN ('FX','INTEREST_RATE','COMMODITY','INFLATION')),
  analysis_name TEXT NOT NULL,
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  baseline_json TEXT NOT NULL,
  shock_assumption_json TEXT NOT NULL,
  methodology_note TEXT NOT NULL,
  affected_exposure_decimal TEXT NOT NULL,
  estimated_impact_decimal TEXT NOT NULL,
  confidence_level TEXT NOT NULL CHECK (confidence_level IN ('HIGH','MEDIUM','LOW')),
  limitations_text TEXT NOT NULL,
  scenario_comparison_json TEXT NOT NULL DEFAULT '[]',
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS calculation_definitions (
  id TEXT PRIMARY KEY,
  formula_id TEXT NOT NULL UNIQUE,
  latest_version TEXT NOT NULL,
  category TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  unit TEXT NOT NULL,
  precision_scale INTEGER NOT NULL DEFAULT 2,
  rounding_policy TEXT NOT NULL DEFAULT 'ROUND_HALF_UP',
  null_handling TEXT NOT NULL,
  zero_denominator_handling TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS calculation_versions (
  id TEXT PRIMARY KEY,
  calculation_id TEXT NOT NULL REFERENCES calculation_definitions(id) ON DELETE CASCADE,
  version TEXT NOT NULL,
  mathematical_formula TEXT NOT NULL,
  input_variables_json TEXT NOT NULL,
  output_variables_json TEXT NOT NULL,
  test_cases_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(calculation_id, version)
);

-- 9. Indexes for Query Performance
CREATE INDEX IF NOT EXISTS idx_budget_alloc_ver ON budget_allocations(tenant_id, budget_version_id, period_code);
CREATE INDEX IF NOT EXISTS idx_budget_rev_ver ON budget_revision_histories(tenant_id, budget_version_id, created_at);
CREATE INDEX IF NOT EXISTS idx_coa_map_comp ON coa_statement_mappings(tenant_id, company_id);
CREATE INDEX IF NOT EXISTS idx_stress_runs_comp ON stress_test_runs(tenant_id, company_id, tested_at);
CREATE INDEX IF NOT EXISTS idx_cmd_prices_comp ON commodity_prices(tenant_id, commodity_id, price_date);
CREATE INDEX IF NOT EXISTS idx_cmd_exp_comp ON commodity_exposures(tenant_id, company_id, commodity_id, exposure_layer);
CREATE INDEX IF NOT EXISTS idx_sens_analyses_comp ON sensitivity_analyses(tenant_id, company_id, domain, created_at);
CREATE INDEX IF NOT EXISTS idx_scen_comp_comp ON scenario_comparisons(tenant_id, company_id, created_at);

-- CTMS Enterprise Phase 3 Runtime Migration 0010:
-- Gemini AI Governance, Macro Intelligence & Impact Scoring, Risk Management & Covenants,
-- Early Warning System, Enterprise Approval Workflows, Group Consolidation,
-- 28 Canonical Reports, Data Import Jobs, External Connectors & Operational Telemetry.
PRAGMA foreign_keys = ON;

-- 1. Upgrade AI Analysis Governance & Action Items
ALTER TABLE ai_analysis_logs ADD COLUMN prompt_version TEXT NOT NULL DEFAULT '3.0.0';
ALTER TABLE ai_analysis_logs ADD COLUMN model_identifier TEXT NOT NULL DEFAULT 'gemini-4-hydrogen';
ALTER TABLE ai_analysis_logs ADD COLUMN entity_scope TEXT NOT NULL DEFAULT '';
ALTER TABLE ai_analysis_logs ADD COLUMN period_label TEXT NOT NULL DEFAULT '2026-11';
ALTER TABLE ai_analysis_logs ADD COLUMN context_reference TEXT NOT NULL DEFAULT '{}';
ALTER TABLE ai_analysis_logs ADD COLUMN structured_output_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE ai_analysis_logs ADD COLUMN usage_metadata_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE ai_analysis_logs ADD COLUMN review_status TEXT NOT NULL DEFAULT 'GENERATED' CHECK (review_status IN ('GENERATED','REVIEWED','FLAGGED'));
ALTER TABLE ai_analysis_logs ADD COLUMN reviewed_by TEXT REFERENCES users(id);
ALTER TABLE ai_analysis_logs ADD COLUMN reviewed_at TEXT;
ALTER TABLE ai_analysis_logs ADD COLUMN user_feedback TEXT CHECK (user_feedback IN ('HELPFUL','NEEDS_REVISION'));
ALTER TABLE ai_analysis_logs ADD COLUMN feedback_note TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS ai_action_items (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  analysis_id TEXT NOT NULL REFERENCES ai_analysis_logs(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'HIGH' CHECK (priority IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','IN_PROGRESS','COMPLETED','DISMISSED')),
  assigned_to TEXT REFERENCES users(id),
  due_date TEXT,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 2. Macro Intelligence Normalized Tables & Sync Logs
CREATE TABLE IF NOT EXISTS macro_sources (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  jurisdiction TEXT NOT NULL CHECK (jurisdiction IN ('ID','GLOBAL')),
  source_type TEXT NOT NULL CHECK (source_type IN ('OFFICIAL_API','RSS','MANUAL_VERIFIED')),
  base_url TEXT NOT NULL,
  reliability TEXT NOT NULL CHECK (reliability IN ('OFFICIAL','VERIFIED_MEDIA','ANALYST')),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO macro_sources (id, code, name, jurisdiction, source_type, base_url, reliability) VALUES
  ('ms-wb', 'WORLD_BANK', 'World Bank Open Data API', 'GLOBAL', 'OFFICIAL_API', 'https://api.worldbank.org', 'OFFICIAL'),
  ('ms-bi', 'BANK_INDONESIA', 'Bank Indonesia (BI Rate & JISDOR)', 'ID', 'MANUAL_VERIFIED', 'https://www.bi.go.id', 'OFFICIAL'),
  ('ms-bps', 'BPS_RI', 'Badan Pusat Statistik (BPS)', 'ID', 'MANUAL_VERIFIED', 'https://www.bps.go.id', 'OFFICIAL'),
  ('ms-ojk', 'OJK_RI', 'Otoritas Jasa Keuangan (OJK)', 'ID', 'MANUAL_VERIFIED', 'https://www.ojk.go.id', 'OFFICIAL'),
  ('ms-kemenkeu', 'KEMENKEU_RI', 'Kementerian Keuangan RI', 'ID', 'MANUAL_VERIFIED', 'https://www.kemenkeu.go.id', 'OFFICIAL'),
  ('ms-imf', 'IMF_DATA', 'International Monetary Fund', 'GLOBAL', 'MANUAL_VERIFIED', 'https://www.imf.org', 'OFFICIAL'),
  ('ms-antara', 'ANTARA_ECON', 'ANTARA News Ekonomi RSS', 'ID', 'RSS', 'https://www.antaranews.com', 'VERIFIED_MEDIA');

CREATE TABLE IF NOT EXISTS macro_indicators (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES macro_sources(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  topic TEXT NOT NULL CHECK (topic IN ('INFLATION','INTEREST_RATE','FX','COMMODITY','REGULATION','MACRO_OUTLOOK','INDUSTRY_NEWS')),
  unit TEXT NOT NULL,
  currency_code TEXT,
  frequency TEXT NOT NULL CHECK (frequency IN ('DAILY','WEEKLY','MONTHLY','QUARTERLY','ANNUAL')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO macro_indicators (id, source_id, code, name, topic, unit, currency_code, frequency) VALUES
  ('mi-cpi', 'ms-wb', 'FP.CPI.TOTL.ZG', 'Inflasi IHK Tahunan Indonesia', 'INFLATION', '%', NULL, 'ANNUAL'),
  ('mi-fx', 'ms-wb', 'PA.NUS.FCRF', 'Kurs Rata-Rata Resmi IDR/USD', 'FX', 'IDR/USD', 'IDR', 'ANNUAL'),
  ('mi-gdp', 'ms-wb', 'NY.GDP.MKTP.KD.ZG', 'Pertumbuhan PDB Riil Indonesia', 'MACRO_OUTLOOK', '%', NULL, 'ANNUAL'),
  ('mi-birate', 'ms-bi', 'BI_7DRR', 'BI-Rate (Suku Bunga Acuan)', 'INTEREST_RATE', '%', 'IDR', 'MONTHLY'),
  ('mi-jisdor', 'ms-bi', 'BI_JISDOR_USD', 'Kurs Referensi JISDOR USD/IDR', 'FX', 'IDR/USD', 'IDR', 'DAILY');

CREATE TABLE IF NOT EXISTS macro_observations (
  id TEXT PRIMARY KEY,
  indicator_id TEXT NOT NULL REFERENCES macro_indicators(id) ON DELETE CASCADE,
  observation_date TEXT NOT NULL,
  publication_date TEXT NOT NULL,
  retrieval_date TEXT NOT NULL,
  value_decimal TEXT NOT NULL,
  historical_value_decimal TEXT,
  validation_status TEXT NOT NULL DEFAULT 'VERIFIED' CHECK (validation_status IN ('VERIFIED','PENDING_VERIFICATION','STALE','INVALID','FAILED')),
  original_url TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(indicator_id, observation_date)
);

CREATE TABLE IF NOT EXISTS macro_news_categories (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL
);

INSERT OR IGNORE INTO macro_news_categories (code, name, description) VALUES
  ('MONETARY', 'Kebijakan Moneter & Suku Bunga', 'Suku bunga acuan, likuiditas perbankan, dan GWM'),
  ('FISCAL', 'Kebijakan Fiskal & Pajak', 'APBN, insentif pajak, dan tarif bea'),
  ('FX_MARKET', 'Pasar Valuta Asing', 'Nilai tukar IDR terhadap mata uang utama'),
  ('COMMODITY', 'Komoditas & Bahan Baku', 'Minyak mentah, batu bara, CPO, emas, dan logam'),
  ('INDUSTRY_REG', 'Regulasi Sektor Industri', 'Kebijakan perdagangan, TKDN, dan perizinan sektor');

CREATE TABLE IF NOT EXISTS macro_news (
  id TEXT PRIMARY KEY,
  tenant_id TEXT REFERENCES tenants(id) ON DELETE CASCADE,
  source_id TEXT NOT NULL REFERENCES macro_sources(id),
  category_code TEXT REFERENCES macro_news_categories(code),
  headline TEXT NOT NULL,
  summary TEXT NOT NULL,
  original_url TEXT NOT NULL,
  publication_date TEXT NOT NULL,
  retrieval_date TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'VERIFIED' CHECK (verification_status IN ('VERIFIED','PENDING_VERIFICATION','STALE','INVALID','FAILED')),
  fingerprint TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS macro_industry_mapping (
  id TEXT PRIMARY KEY,
  topic TEXT NOT NULL,
  industry_code TEXT NOT NULL,
  affected_driver TEXT NOT NULL,
  default_relevance_score INTEGER NOT NULL CHECK (default_relevance_score BETWEEN 0 AND 100),
  UNIQUE(topic, industry_code)
);

CREATE TABLE IF NOT EXISTS macro_company_exposure (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  topic TEXT NOT NULL,
  currency_code TEXT NOT NULL DEFAULT 'IDR',
  gross_exposure_decimal TEXT NOT NULL DEFAULT '0.00',
  hedged_pct TEXT NOT NULL DEFAULT '0.00',
  sensitivity_pct TEXT NOT NULL DEFAULT '5.00',
  payment_timing_days INTEGER NOT NULL DEFAULT 30,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, topic, currency_code)
);

CREATE TABLE IF NOT EXISTS macro_scoring_configs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL UNIQUE REFERENCES tenants(id) ON DELETE CASCADE,
  weight_exposure INTEGER NOT NULL DEFAULT 25,
  weight_probability INTEGER NOT NULL DEFAULT 20,
  weight_severity INTEGER NOT NULL DEFAULT 20,
  weight_urgency INTEGER NOT NULL DEFAULT 10,
  weight_duration INTEGER NOT NULL DEFAULT 10,
  weight_industry_relevance INTEGER NOT NULL DEFAULT 15,
  threshold_very_low INTEGER NOT NULL DEFAULT 20,
  threshold_low INTEGER NOT NULL DEFAULT 40,
  threshold_moderate INTEGER NOT NULL DEFAULT 60,
  threshold_high INTEGER NOT NULL DEFAULT 80,
  updated_by TEXT REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS macro_impact_assessments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  macro_item_id TEXT REFERENCES macro_intelligence_items(id) ON DELETE SET NULL,
  impact_score TEXT NOT NULL,
  impact_level TEXT NOT NULL CHECK (impact_level IN ('VERY_LOW','LOW','MODERATE','HIGH','CRITICAL')),
  impact_direction TEXT NOT NULL CHECK (impact_direction IN ('POSITIVE','NEGATIVE','NEUTRAL','UNCERTAIN')),
  affected_driver TEXT NOT NULL,
  gross_exposure_decimal TEXT NOT NULL,
  net_exposure_decimal TEXT NOT NULL,
  estimated_financial_impact_decimal TEXT NOT NULL,
  currency_code TEXT NOT NULL,
  review_status TEXT NOT NULL DEFAULT 'PENDING_REVIEW' CHECK (review_status IN ('PENDING_REVIEW','REVIEWED','MITIGATED')),
  reviewed_by TEXT REFERENCES users(id),
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS macro_alerts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT REFERENCES companies(id) ON DELETE CASCADE,
  assessment_id TEXT REFERENCES macro_impact_assessments(id) ON DELETE CASCADE,
  severity TEXT NOT NULL CHECK (severity IN ('HIGH','CRITICAL')),
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','ACKNOWLEDGED','RESOLVED')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS macro_analysis_history (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT REFERENCES companies(id) ON DELETE CASCADE,
  summary TEXT NOT NULL,
  parameters_json TEXT NOT NULL,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS macro_data_sync_logs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT REFERENCES tenants(id) ON DELETE CASCADE,
  source_code TEXT NOT NULL,
  sync_mode TEXT NOT NULL CHECK (sync_mode IN ('MANUAL','SCHEDULED')),
  status TEXT NOT NULL CHECK (status IN ('SUCCESS','PARTIAL','FAILED')),
  records_fetched INTEGER NOT NULL DEFAULT 0,
  records_inserted INTEGER NOT NULL DEFAULT 0,
  duplicates_skipped INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);

-- 3. Advanced Financial Risk Management & Debt Covenants
CREATE TABLE IF NOT EXISTS debt_covenants (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  loan_id TEXT REFERENCES loans(id) ON DELETE CASCADE,
  covenant_name TEXT NOT NULL,
  metric_code TEXT NOT NULL CHECK (metric_code IN ('NET_DEBT_TO_EBITDA','DEBT_TO_EQUITY','DSCR','INTEREST_COVERAGE','CURRENT_RATIO')),
  operator TEXT NOT NULL CHECK (operator IN ('GTE','LTE')),
  threshold_decimal TEXT NOT NULL,
  warning_buffer_pct TEXT NOT NULL DEFAULT '10.00',
  definition_notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS financial_risk_register (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  risk_code TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('LIQUIDITY','FX','INTEREST_RATE','COUNTERPARTY','DEBT_COVENANT','MACRO','OPERATIONAL')),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  probability_score INTEGER NOT NULL CHECK (probability_score BETWEEN 1 AND 5),
  impact_score INTEGER NOT NULL CHECK (impact_score BETWEEN 1 AND 5),
  inherent_risk_score INTEGER NOT NULL,
  mitigation_plan TEXT NOT NULL DEFAULT '',
  residual_probability INTEGER NOT NULL CHECK (residual_probability BETWEEN 1 AND 5),
  residual_impact INTEGER NOT NULL CHECK (residual_impact BETWEEN 1 AND 5),
  residual_risk_score INTEGER NOT NULL,
  owner_user_id TEXT REFERENCES users(id),
  due_date TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','MITIGATING','MONITORED','CLOSED')),
  evidence_reference TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(tenant_id, risk_code)
);

CREATE TABLE IF NOT EXISTS risk_review_history (
  id TEXT PRIMARY KEY,
  risk_id TEXT NOT NULL REFERENCES financial_risk_register(id) ON DELETE CASCADE,
  reviewer_id TEXT NOT NULL REFERENCES users(id),
  previous_status TEXT NOT NULL,
  new_status TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  reviewed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 4. Early Warning System (EWS)
CREATE TABLE IF NOT EXISTS early_warning_rules (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  alert_type TEXT NOT NULL,
  label TEXT NOT NULL,
  threshold_decimal TEXT NOT NULL,
  comparison_op TEXT NOT NULL CHECK (comparison_op IN ('LT','GT','LTE','GTE')),
  severity TEXT NOT NULL CHECK (severity IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  cooldown_hours INTEGER NOT NULL DEFAULT 24,
  is_enabled INTEGER NOT NULL DEFAULT 1 CHECK (is_enabled IN (0, 1)),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(tenant_id, alert_type)
);

CREATE TABLE IF NOT EXISTS early_warning_alerts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT REFERENCES companies(id) ON DELETE CASCADE,
  alert_type TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  fingerprint TEXT NOT NULL,
  related_entity TEXT NOT NULL,
  related_record_id TEXT NOT NULL,
  trigger_condition TEXT NOT NULL,
  trigger_value_decimal TEXT NOT NULL,
  threshold_decimal TEXT NOT NULL,
  assigned_to TEXT REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','ACKNOWLEDGED','IN_PROGRESS','RESOLVED','DISMISSED')),
  resolution_note TEXT NOT NULL DEFAULT '',
  generated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(tenant_id, fingerprint)
);

-- 5. Enterprise Approval Workflow Center (Immutable History)
CREATE TABLE IF NOT EXISTS enterprise_approval_rules (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  workflow_type TEXT NOT NULL,
  min_amount_decimal TEXT NOT NULL DEFAULT '0.00',
  max_amount_decimal TEXT,
  required_level INTEGER NOT NULL DEFAULT 1,
  required_role_code TEXT NOT NULL,
  enforce_maker_checker INTEGER NOT NULL DEFAULT 1 CHECK (enforce_maker_checker IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS enterprise_approval_workflows (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  workflow_type TEXT NOT NULL CHECK (workflow_type IN (
    'BUDGET_APPROVAL','FORECAST_APPROVAL','SCENARIO_PUBLICATION','PAYMENT_PROPOSAL',
    'TREASURY_PLACEMENT','LOAN_APPROVAL','JOURNAL_ADJUSTMENT','MASTER_DATA',
    'PERIOD_LOCK','REPORT_PUBLICATION','RISK_MITIGATION'
  )),
  title TEXT NOT NULL,
  related_entity TEXT NOT NULL,
  related_record_id TEXT NOT NULL,
  amount_decimal TEXT NOT NULL DEFAULT '0.00',
  currency_code TEXT NOT NULL DEFAULT 'IDR',
  current_level INTEGER NOT NULL DEFAULT 1,
  required_level INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN (
    'DRAFT','SUBMITTED','UNDER_REVIEW','APPROVED','REJECTED','RETURNED_FOR_REVISION','CANCELLED','EXECUTED'
  )),
  initiator_id TEXT NOT NULL REFERENCES users(id),
  reviewer_id TEXT REFERENCES users(id),
  approver_id TEXT REFERENCES users(id),
  due_date TEXT,
  evidence_ref TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS enterprise_approval_history (
  id TEXT PRIMARY KEY,
  workflow_id TEXT NOT NULL REFERENCES enterprise_approval_workflows(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  previous_status TEXT NOT NULL,
  new_status TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES users(id),
  approval_level INTEGER NOT NULL DEFAULT 1,
  comment TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 6. Group Financial Consolidation & Intercompany Elimination
CREATE TABLE IF NOT EXISTS currency_translation_policies (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  account_class TEXT NOT NULL CHECK (account_class IN ('ASSET','LIABILITY','EQUITY','REVENUE','EXPENSE','CASH_FLOW')),
  rate_type TEXT NOT NULL CHECK (rate_type IN ('CLOSING','AVERAGE','HISTORICAL')),
  notes TEXT NOT NULL DEFAULT '',
  UNIQUE(tenant_id, account_class)
);

CREATE TABLE IF NOT EXISTS intercompany_transactions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  from_company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  to_company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  period_code TEXT NOT NULL,
  ic_type TEXT NOT NULL CHECK (ic_type IN ('RECEIVABLE','PAYABLE','LOAN','INTEREST','CASH_TRANSFER')),
  reference_no TEXT NOT NULL,
  currency_code TEXT NOT NULL,
  amount_decimal TEXT NOT NULL,
  counterparty_reported_decimal TEXT NOT NULL,
  variance_decimal TEXT NOT NULL DEFAULT '0.00',
  match_status TEXT NOT NULL DEFAULT 'MATCHED' CHECK (match_status IN ('MATCHED','DISCREPANCY','ELIMINATED')),
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS consolidation_runs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  group_id TEXT NOT NULL REFERENCES corporate_groups(id) ON DELETE CASCADE,
  period_code TEXT NOT NULL,
  reporting_currency TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','IN_PROGRESS','RECONCILED','EXCEPTIONS','APPROVED','PUBLISHED')),
  total_cash_before_elim_decimal TEXT NOT NULL,
  total_elim_decimal TEXT NOT NULL,
  consolidated_cash_decimal TEXT NOT NULL,
  intercompany_variance_decimal TEXT NOT NULL DEFAULT '0.00',
  summary_json TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id),
  approved_by TEXT REFERENCES users(id),
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS elimination_entries (
  id TEXT PRIMARY KEY,
  consolidation_run_id TEXT NOT NULL REFERENCES consolidation_runs(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  intercompany_tx_id TEXT REFERENCES intercompany_transactions(id) ON DELETE SET NULL,
  description TEXT NOT NULL,
  currency_code TEXT NOT NULL,
  elimination_amount_decimal TEXT NOT NULL,
  debit_account TEXT NOT NULL,
  credit_account TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 7. Extended 28 Canonical Reports + Saved Filters + Data Import Jobs + Connectors + Telemetry
INSERT OR IGNORE INTO report_definitions (code, name, category, description) VALUES
  ('GROUP_CASH_POSITION', 'Group Cash Position', 'CASH', 'Posisi kas konsolidasi lintas entitas dalam satu grup korporasi'),
  ('ANNUAL_CASH_FLOW', 'Annual Cash Flow', 'CASH', 'Ringkasan arus kas tahunan terakumulasi beserta arus kas bebas (FCF)'),
  ('DIRECT_CASH_FLOW', 'Direct Cash Flow Statement', 'CASH', 'Laporan arus kas metode langsung berbasis transaksi kas terotorisasi'),
  ('INDIRECT_CASH_FLOW', 'Indirect Cash Flow Statement', 'CASH', 'Laporan arus kas metode tidak langsung dari Net Income dan modal kerja'),
  ('INTEREST_EXPENSE_REPORT', 'Interest Expense & Cost of Funds Report', 'TREASURY', 'Laporan beban bunga fasilitas utang dan rata-rata tertimbang cost of funds'),
  ('LIQUIDITY_RISK_REPORT', 'Liquidity Risk & Runway Report', 'RISK', 'Evaluasi cadangan kas minimum, volatilitas arus kas, dan runway likuiditas'),
  ('INTEREST_RATE_RISK_REPORT', 'Interest Rate Risk Sensitivity Report', 'RISK', 'Analisis sensitivitas pinjaman fixed vs floating terhadap kenaikan suku bunga'),
  ('MACRO_INTELLIGENCE_REPORT', 'Macro Intelligence & Impact Report', 'MACRO', 'Ringkasan indikator makroekonomi, sumber resmi, dan estimasi dampak perusahaan'),
  ('GROUP_CONSOLIDATION_REPORT', 'Group Financial Consolidation Report', 'CONSOLIDATION', 'Hasil konsolidasi grup, kurs translasi, dan jurnal eliminasi intercompany'),
  ('FINANCIAL_HEALTH_REPORT', 'Financial Health & Covenant Report', 'ANALYTICS', 'Skor kesehatan keuangan komposit beserta headroom covenant pinjaman'),
  ('AUDIT_TRAIL_REPORT', 'Audit Trail Report', 'GOVERNANCE', 'Jejak audit immutable seluruh aktivitas sistem dan perubahan data'),
  ('APPROVAL_HISTORY_REPORT', 'Approval History Report', 'GOVERNANCE', 'Histori lengkap persetujuan Maker-Checker dan batas otoritas');

CREATE TABLE IF NOT EXISTS saved_report_filters (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  report_code TEXT NOT NULL,
  filter_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS data_import_jobs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK (target_type IN ('CASH_TRANSACTIONS','AR_INVOICES','AP_INVOICES','BUDGET_LINES')),
  file_name TEXT NOT NULL,
  file_format TEXT NOT NULL CHECK (file_format IN ('CSV','XLSX')),
  total_rows INTEGER NOT NULL DEFAULT 0,
  valid_rows INTEGER NOT NULL DEFAULT 0,
  duplicate_rows INTEGER NOT NULL DEFAULT 0,
  error_rows INTEGER NOT NULL DEFAULT 0,
  imported_rows INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('PREVIEWED','COMPLETED','FAILED','PARTIAL')),
  error_summary_json TEXT NOT NULL DEFAULT '[]',
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS external_connectors (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  connector_category TEXT NOT NULL CHECK (connector_category IN ('BANK_STATEMENT','ERP_ACCOUNTING','PAYMENT_GATEWAY','MARKET_DATA','ECONOMIC_DATA','NOTIFICATION')),
  provider_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'NOT_CONNECTED' CHECK (status IN ('CONNECTED','NOT_CONNECTED','ERROR','DISABLED')),
  endpoint_url TEXT NOT NULL DEFAULT '',
  config_json TEXT NOT NULL DEFAULT '{}',
  last_checked_at TEXT,
  updated_by TEXT REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(tenant_id, connector_category, provider_name)
);

CREATE TABLE IF NOT EXISTS operational_telemetry (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL CHECK (event_type IN ('API_REQUEST','DB_ERROR','AI_ERROR','SYNC_FAILURE','IMPORT_FAILURE','AUTH_ERROR')),
  route_path TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Seed Phase 3 Permissions into RBAC Catalog
INSERT OR IGNORE INTO permissions (code, module, resource, action, description) VALUES
  ('ai_analyst.view', 'ai_analyst', 'analysis', 'view', 'View Gemini AI financial analysis history'),
  ('ai_analyst.create', 'ai_analyst', 'analysis', 'create', 'Execute Gemini AI financial analysis'),
  ('ai_analyst.update', 'ai_analyst', 'analysis', 'update', 'Mark AI analysis reviewed, give feedback, create action item'),
  ('macro.view', 'macro', 'intelligence', 'view', 'View macro indicators, news, and impact assessments'),
  ('macro.create', 'macro', 'intelligence', 'create', 'Sync official macro feeds and record macro impacts'),
  ('macro.update', 'macro', 'intelligence', 'update', 'Update macro weights, exposures, and review status'),
  ('risk.view', 'risk', 'register', 'view', 'View liquidity, FX, interest rate, covenant risks, and EWS alerts'),
  ('risk.create', 'risk', 'register', 'create', 'Create risk register entries, covenants, and trigger EWS scan'),
  ('risk.update', 'risk', 'register', 'update', 'Update risk mitigation, alert statuses, and thresholds'),
  ('approval.view', 'approval', 'workflow', 'view', 'View enterprise approval workflows and history'),
  ('approval.create', 'approval', 'workflow', 'create', 'Create and submit approval workflows'),
  ('approval.approve', 'approval', 'workflow', 'approve', 'Approve, reject, or return approval workflows'),
  ('consolidation.view', 'consolidation', 'run', 'view', 'View group financial consolidation and intercompany matching'),
  ('consolidation.create', 'consolidation', 'run', 'create', 'Execute consolidation runs and create elimination entries'),
  ('consolidation.approve', 'consolidation', 'run', 'approve', 'Approve and publish group consolidation results');

INSERT OR IGNORE INTO role_permissions (role_code, permission_code)
SELECT 'SUPER_ADMIN', code FROM permissions;

INSERT OR IGNORE INTO role_permissions (role_code, permission_code)
SELECT 'GROUP_CFO', code FROM permissions WHERE module IN ('ai_analyst','macro','risk','approval','consolidation','reporting');

-- Performance Indexes
CREATE INDEX IF NOT EXISTS idx_macro_obs_ind ON macro_observations(indicator_id, observation_date);
CREATE INDEX IF NOT EXISTS idx_macro_assess_comp ON macro_impact_assessments(tenant_id, company_id, created_at);
CREATE INDEX IF NOT EXISTS idx_risk_reg_comp ON financial_risk_register(tenant_id, company_id, status);
CREATE INDEX IF NOT EXISTS idx_ews_alerts_tenant ON early_warning_alerts(tenant_id, status, severity);
CREATE INDEX IF NOT EXISTS idx_ent_approval_tenant ON enterprise_approval_workflows(tenant_id, status, workflow_type);
CREATE INDEX IF NOT EXISTS idx_consol_tenant ON consolidation_runs(tenant_id, group_id, period_code);
CREATE INDEX IF NOT EXISTS idx_ic_tx_tenant ON intercompany_transactions(tenant_id, period_code);
CREATE INDEX IF NOT EXISTS idx_telemetry_type_date ON operational_telemetry(event_type, created_at);

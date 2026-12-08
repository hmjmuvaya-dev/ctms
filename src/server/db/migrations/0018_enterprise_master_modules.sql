-- Migration 0018: Enterprise Master Prompt Shared & Automation Modules
-- Covers Module 37 (Scheduled Reports), Module 38 (Notification & Automation Rules),
-- Module 45 (Approval Delegations & SLA), Module 46 (Intercompany Ownership Matrix),
-- Module 50 (Enterprise Document Registry), and Module 52 (System Preferences & Macro Weights)

CREATE TABLE IF NOT EXISTS scheduled_reports (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT REFERENCES companies(id) ON DELETE SET NULL,
  report_code TEXT NOT NULL,
  title TEXT NOT NULL,
  frequency TEXT NOT NULL CHECK (frequency IN ('DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'ANNUAL', 'CUSTOM')),
  cron_expression TEXT NOT NULL DEFAULT '0 8 * * 1',
  output_format TEXT NOT NULL CHECK (output_format IN ('PDF', 'XLSX', 'CSV')),
  currency_code TEXT NOT NULL DEFAULT 'IDR',
  recipients_json TEXT NOT NULL DEFAULT '[]',
  is_active INTEGER NOT NULL DEFAULT 1,
  last_run_at TEXT,
  next_run_at TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_scheduled_reports_tenant ON scheduled_reports(tenant_id, is_active);

CREATE TABLE IF NOT EXISTS scheduled_report_runs (
  id TEXT PRIMARY KEY,
  schedule_id TEXT NOT NULL REFERENCES scheduled_reports(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  report_code TEXT NOT NULL,
  output_format TEXT NOT NULL,
  row_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('SUCCESS', 'FAILED')),
  checksum_sha256 TEXT,
  triggered_by TEXT,
  error_message TEXT,
  executed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_scheduled_report_runs_sched ON scheduled_report_runs(schedule_id, executed_at DESC);
CREATE INDEX IF NOT EXISTS idx_scheduled_report_runs_tenant ON scheduled_report_runs(tenant_id, executed_at DESC);

CREATE TABLE IF NOT EXISTS intercompany_relationships (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  parent_company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  child_company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  relationship_type TEXT NOT NULL CHECK (relationship_type IN ('HOLDING_SUBSIDIARY', 'FELLOW_SUBSIDIARY', 'JOINT_VENTURE', 'ASSOCIATE', 'BRANCH_ALLOCATION')),
  ownership_pct REAL NOT NULL CHECK (ownership_pct >= 0 AND ownership_pct <= 100),
  elimination_method TEXT NOT NULL CHECK (elimination_method IN ('FULL', 'PROPORTIONAL', 'EQUITY', 'NONE')),
  default_settlement_currency TEXT NOT NULL DEFAULT 'IDR',
  credit_limit_decimal TEXT NOT NULL DEFAULT '0',
  is_active INTEGER NOT NULL DEFAULT 1,
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (tenant_id, parent_company_id, child_company_id)
);

CREATE INDEX IF NOT EXISTS idx_ic_rel_tenant ON intercompany_relationships(tenant_id, is_active);

CREATE TABLE IF NOT EXISTS enterprise_documents (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT REFERENCES companies(id) ON DELETE SET NULL,
  category TEXT NOT NULL CHECK (category IN ('CONTRACT', 'INVOICE', 'BANK_STATEMENT', 'APPROVAL', 'POLICY', 'LOAN_AGREEMENT', 'REPORT', 'OTHER')),
  title TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'application/pdf',
  size_bytes INTEGER NOT NULL DEFAULT 0,
  version_number INTEGER NOT NULL DEFAULT 1,
  checksum_sha256 TEXT NOT NULL DEFAULT '',
  linked_entity TEXT NOT NULL DEFAULT '',
  linked_entity_id TEXT NOT NULL DEFAULT '',
  access_level TEXT NOT NULL DEFAULT 'COMPANY' CHECK (access_level IN ('TENANT', 'COMPANY', 'RESTRICTED', 'CONFIDENTIAL')),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ARCHIVED', 'SUPERSEDED')),
  notes TEXT NOT NULL DEFAULT '',
  uploaded_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_enterprise_docs_tenant ON enterprise_documents(tenant_id, category, status);

CREATE TABLE IF NOT EXISTS notification_automation_rules (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT REFERENCES companies(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('IN_APP', 'EMAIL', 'WEBHOOK')),
  event_type TEXT NOT NULL CHECK (event_type IN (
    'APPROVAL_REQUEST',
    'APPROVAL_RESULT',
    'CASH_WARNING',
    'LIQUIDITY_ALERT',
    'PAYMENT_REMINDER',
    'COLLECTION_REMINDER',
    'DEBT_MATURITY',
    'FORECAST_DEVIATION',
    'MACRO_RISK'
  )),
  threshold_value TEXT NOT NULL DEFAULT '',
  escalation_role TEXT NOT NULL DEFAULT 'FINANCE_MANAGER',
  webhook_url TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  last_triggered_at TEXT,
  trigger_count INTEGER NOT NULL DEFAULT 0,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_notif_rules_tenant ON notification_automation_rules(tenant_id, is_active);

CREATE TABLE IF NOT EXISTS approval_delegations (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT REFERENCES companies(id) ON DELETE SET NULL,
  delegator_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  delegate_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  module_scope TEXT NOT NULL DEFAULT 'ALL',
  max_amount_decimal TEXT NOT NULL DEFAULT '0',
  sla_hours INTEGER NOT NULL DEFAULT 24 CHECK (sla_hours >= 1 AND sla_hours <= 720),
  valid_from TEXT NOT NULL,
  valid_to TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_approval_deleg_tenant ON approval_delegations(tenant_id, is_active);

CREATE TABLE IF NOT EXISTS system_preferences (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL UNIQUE REFERENCES tenants(id) ON DELETE CASCADE,
  default_base_currency TEXT NOT NULL DEFAULT 'IDR',
  fiscal_year_start_month INTEGER NOT NULL DEFAULT 1 CHECK (fiscal_year_start_month >= 1 AND fiscal_year_start_month <= 12),
  timezone TEXT NOT NULL DEFAULT 'Asia/Jakarta',
  locale TEXT NOT NULL DEFAULT 'id-ID',
  date_format TEXT NOT NULL DEFAULT 'DD/MM/YYYY',
  approval_sla_default_hours INTEGER NOT NULL DEFAULT 24 CHECK (approval_sla_default_hours >= 1 AND approval_sla_default_hours <= 720),
  macro_weights_json TEXT NOT NULL DEFAULT '{"exposure":25,"probability":20,"severity":20,"urgency":10,"duration":10,"industryRelevance":15}',
  feature_flags_json TEXT NOT NULL DEFAULT '{"scheduledReports":true,"pdfExport":true,"globalSearch":true,"aiRecommendations":true,"extendedDashboards":true}',
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

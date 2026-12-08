-- Migration 0017: CTMS Module Inventory & System Audit (13 normalized tables)
-- Strict tenant isolation, 5 separate status dimensions, append-only audit_history

CREATE TABLE IF NOT EXISTS audit_phases (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  phase_number INTEGER NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by TEXT,
  updated_by TEXT,
  UNIQUE(tenant_id, phase_number)
);
CREATE INDEX IF NOT EXISTS idx_audit_phases_tenant ON audit_phases(tenant_id, sort_order);

CREATE TABLE IF NOT EXISTS audit_modules (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  phase_id TEXT NOT NULL REFERENCES audit_phases(id) ON DELETE CASCADE,
  phase_number INTEGER NOT NULL,
  module_number INTEGER NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  priority TEXT NOT NULL DEFAULT 'HIGH' CHECK (priority IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')),
  is_checked INTEGER NOT NULL DEFAULT 0 CHECK (is_checked IN (0, 1)),
  availability_status TEXT NOT NULL DEFAULT 'UNVERIFIED'
    CHECK (availability_status IN ('NOT_AVAILABLE', 'AVAILABLE', 'PARTIAL', 'UNVERIFIED')),
  activation_status TEXT NOT NULL DEFAULT 'UNKNOWN'
    CHECK (activation_status IN ('ACTIVE', 'INACTIVE', 'UNCONFIGURED', 'UNKNOWN')),
  functionality_status TEXT NOT NULL DEFAULT 'NOT_TESTED'
    CHECK (functionality_status IN ('NORMAL', 'PARTIAL', 'NOT_WORKING', 'ERROR', 'NOT_TESTED')),
  integration_status TEXT NOT NULL DEFAULT 'UNVERIFIED'
    CHECK (integration_status IN ('FRONTEND_ONLY', 'BACKEND_ONLY', 'DATABASE_CONNECTED', 'API_CONNECTED', 'FULL', 'BROKEN', 'UNVERIFIED')),
  testing_status TEXT NOT NULL DEFAULT 'NOT_TESTED'
    CHECK (testing_status IN ('UNIT_PASSED', 'INTEGRATION_PASSED', 'E2E_PASSED', 'SECURITY_PASSED', 'UAT_PASSED', 'NOT_TESTED', 'FAILED')),
  frontend_connected INTEGER NOT NULL DEFAULT 0 CHECK (frontend_connected IN (0, 1)),
  backend_connected INTEGER NOT NULL DEFAULT 0 CHECK (backend_connected IN (0, 1)),
  database_connected INTEGER NOT NULL DEFAULT 0 CHECK (database_connected IN (0, 1)),
  api_connected INTEGER NOT NULL DEFAULT 0 CHECK (api_connected IN (0, 1)),
  progress_pct REAL NOT NULL DEFAULT 0,
  frontend_location TEXT NOT NULL DEFAULT '',
  route_path TEXT NOT NULL DEFAULT '',
  components_json TEXT NOT NULL DEFAULT '[]',
  api_endpoints_json TEXT NOT NULL DEFAULT '[]',
  db_tables_json TEXT NOT NULL DEFAULT '[]',
  migrations_json TEXT NOT NULL DEFAULT '[]',
  dependencies_json TEXT NOT NULL DEFAULT '[]',
  required_permissions_json TEXT NOT NULL DEFAULT '[]',
  check_result_summary TEXT NOT NULL DEFAULT '',
  error_found TEXT NOT NULL DEFAULT '',
  evidence_summary TEXT NOT NULL DEFAULT '',
  remediation_notes TEXT NOT NULL DEFAULT '',
  target_date TEXT,
  final_status TEXT NOT NULL DEFAULT 'UNVERIFIED',
  owner_name TEXT NOT NULL DEFAULT '',
  last_audited_at TEXT,
  last_auditor TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by TEXT,
  updated_by TEXT,
  UNIQUE(tenant_id, module_number)
);
CREATE INDEX IF NOT EXISTS idx_audit_modules_tenant_phase ON audit_modules(tenant_id, phase_number, module_number);
CREATE INDEX IF NOT EXISTS idx_audit_modules_statuses ON audit_modules(tenant_id, availability_status, activation_status, functionality_status);

CREATE TABLE IF NOT EXISTS audit_submodules (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  phase_id TEXT NOT NULL REFERENCES audit_phases(id) ON DELETE CASCADE,
  module_id TEXT NOT NULL REFERENCES audit_modules(id) ON DELETE CASCADE,
  phase_number INTEGER NOT NULL,
  module_number INTEGER NOT NULL,
  submodule_order INTEGER NOT NULL,
  code TEXT NOT NULL,
  group_name TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  priority TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')),
  is_checked INTEGER NOT NULL DEFAULT 0 CHECK (is_checked IN (0, 1)),
  availability_status TEXT NOT NULL DEFAULT 'UNVERIFIED'
    CHECK (availability_status IN ('NOT_AVAILABLE', 'AVAILABLE', 'PARTIAL', 'UNVERIFIED')),
  activation_status TEXT NOT NULL DEFAULT 'UNKNOWN'
    CHECK (activation_status IN ('ACTIVE', 'INACTIVE', 'UNCONFIGURED', 'UNKNOWN')),
  functionality_status TEXT NOT NULL DEFAULT 'NOT_TESTED'
    CHECK (functionality_status IN ('NORMAL', 'PARTIAL', 'NOT_WORKING', 'ERROR', 'NOT_TESTED')),
  integration_status TEXT NOT NULL DEFAULT 'UNVERIFIED'
    CHECK (integration_status IN ('FRONTEND_ONLY', 'BACKEND_ONLY', 'DATABASE_CONNECTED', 'API_CONNECTED', 'FULL', 'BROKEN', 'UNVERIFIED')),
  testing_status TEXT NOT NULL DEFAULT 'NOT_TESTED'
    CHECK (testing_status IN ('UNIT_PASSED', 'INTEGRATION_PASSED', 'E2E_PASSED', 'SECURITY_PASSED', 'UAT_PASSED', 'NOT_TESTED', 'FAILED')),
  frontend_connected INTEGER NOT NULL DEFAULT 0 CHECK (frontend_connected IN (0, 1)),
  backend_connected INTEGER NOT NULL DEFAULT 0 CHECK (backend_connected IN (0, 1)),
  database_connected INTEGER NOT NULL DEFAULT 0 CHECK (database_connected IN (0, 1)),
  api_connected INTEGER NOT NULL DEFAULT 0 CHECK (api_connected IN (0, 1)),
  progress_pct REAL NOT NULL DEFAULT 0,
  frontend_location TEXT NOT NULL DEFAULT '',
  route_path TEXT NOT NULL DEFAULT '',
  components_json TEXT NOT NULL DEFAULT '[]',
  api_endpoints_json TEXT NOT NULL DEFAULT '[]',
  db_tables_json TEXT NOT NULL DEFAULT '[]',
  migrations_json TEXT NOT NULL DEFAULT '[]',
  dependencies_json TEXT NOT NULL DEFAULT '[]',
  required_permissions_json TEXT NOT NULL DEFAULT '[]',
  check_result_summary TEXT NOT NULL DEFAULT '',
  error_found TEXT NOT NULL DEFAULT '',
  evidence_summary TEXT NOT NULL DEFAULT '',
  remediation_notes TEXT NOT NULL DEFAULT '',
  target_date TEXT,
  final_status TEXT NOT NULL DEFAULT 'UNVERIFIED',
  last_audited_at TEXT,
  last_auditor TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by TEXT,
  updated_by TEXT,
  UNIQUE(tenant_id, module_id, submodule_order)
);
CREATE INDEX IF NOT EXISTS idx_audit_submodules_tenant_mod ON audit_submodules(tenant_id, module_id, submodule_order);
CREATE INDEX IF NOT EXISTS idx_audit_submodules_phase ON audit_submodules(tenant_id, phase_number, module_number);
CREATE INDEX IF NOT EXISTS idx_audit_submodules_statuses ON audit_submodules(tenant_id, availability_status, functionality_status, testing_status);

CREATE TABLE IF NOT EXISTS audit_items (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  module_id TEXT REFERENCES audit_modules(id) ON DELETE CASCADE,
  submodule_id TEXT REFERENCES audit_submodules(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL CHECK (item_type IN ('FRONTEND', 'BACKEND', 'DATABASE', 'API', 'SECURITY', 'BUSINESS_LOGIC', 'INTEGRATION', 'TESTING')),
  item_key TEXT NOT NULL,
  label TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'UNVERIFIED' CHECK (status IN ('PASSED', 'PARTIAL', 'FAILED', 'NOT_AVAILABLE', 'UNVERIFIED')),
  evidence_text TEXT NOT NULL DEFAULT '',
  checked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by TEXT,
  updated_by TEXT,
  UNIQUE(tenant_id, item_type, item_key)
);
CREATE INDEX IF NOT EXISTS idx_audit_items_tenant_type ON audit_items(tenant_id, item_type, status);

CREATE TABLE IF NOT EXISTS audit_test_runs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  run_type TEXT NOT NULL DEFAULT 'FULL' CHECK (run_type IN ('FULL', 'MODULE', 'FINANCIAL', 'INTEGRATION', 'SECURITY', 'DATABASE')),
  scope_module_id TEXT REFERENCES audit_modules(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED', 'RUNNING', 'COMPLETED', 'FAILED')),
  progress_pct INTEGER NOT NULL DEFAULT 0,
  current_stage TEXT NOT NULL DEFAULT 'Queued',
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  auditor_name TEXT NOT NULL DEFAULT 'System Auditor',
  app_version TEXT NOT NULL DEFAULT '6.0.0',
  total_phases INTEGER NOT NULL DEFAULT 8,
  total_modules INTEGER NOT NULL DEFAULT 66,
  total_submodules INTEGER NOT NULL DEFAULT 0,
  completion_rate_pct REAL NOT NULL DEFAULT 0,
  verified_pass_rate_pct REAL NOT NULL DEFAULT 0,
  unverified_count INTEGER NOT NULL DEFAULT 0,
  availability_score REAL NOT NULL DEFAULT 0,
  activation_score REAL NOT NULL DEFAULT 0,
  functionality_score REAL NOT NULL DEFAULT 0,
  integration_score REAL NOT NULL DEFAULT 0,
  testing_score REAL NOT NULL DEFAULT 0,
  security_score REAL NOT NULL DEFAULT 0,
  financial_accuracy_score REAL NOT NULL DEFAULT 0,
  final_system_status TEXT NOT NULL DEFAULT 'Not Started',
  readiness_reason TEXT NOT NULL DEFAULT '',
  summary_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by TEXT,
  updated_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_audit_runs_tenant_started ON audit_test_runs(tenant_id, started_at DESC);

CREATE TABLE IF NOT EXISTS audit_results (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  run_id TEXT NOT NULL REFERENCES audit_test_runs(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK (target_type IN ('MODULE', 'SUBMODULE')),
  target_id TEXT NOT NULL,
  availability_status TEXT NOT NULL,
  activation_status TEXT NOT NULL,
  functionality_status TEXT NOT NULL,
  integration_status TEXT NOT NULL,
  testing_status TEXT NOT NULL,
  progress_pct REAL NOT NULL DEFAULT 0,
  passed INTEGER NOT NULL DEFAULT 0 CHECK (passed IN (0, 1)),
  verified INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0, 1)),
  details_json TEXT NOT NULL DEFAULT '{}',
  error_detail TEXT NOT NULL DEFAULT '',
  audited_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by TEXT,
  updated_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_audit_results_run_target ON audit_results(tenant_id, run_id, target_type, target_id);

CREATE TABLE IF NOT EXISTS audit_evidence (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('MODULE', 'SUBMODULE', 'FINDING', 'RUN')),
  target_id TEXT NOT NULL,
  run_id TEXT REFERENCES audit_test_runs(id) ON DELETE SET NULL,
  evidence_type TEXT NOT NULL CHECK (evidence_type IN ('STATIC_SCAN', 'HTTP_PROBE', 'DB_INSPECT', 'CALC_TEST', 'UPLOAD', 'NOTE', 'SCREENSHOT')),
  title TEXT NOT NULL,
  content_text TEXT NOT NULL DEFAULT '',
  file_name TEXT,
  mime_type TEXT,
  file_size_bytes INTEGER DEFAULT 0,
  attachment_base64 TEXT,
  source_ref TEXT NOT NULL DEFAULT '',
  redacted INTEGER NOT NULL DEFAULT 0 CHECK (redacted IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by TEXT,
  updated_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_audit_evidence_target ON audit_evidence(tenant_id, target_type, target_id, created_at DESC);

CREATE TABLE IF NOT EXISTS audit_findings (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  run_id TEXT REFERENCES audit_test_runs(id) ON DELETE SET NULL,
  finding_code TEXT NOT NULL,
  title TEXT NOT NULL,
  module_id TEXT REFERENCES audit_modules(id) ON DELETE SET NULL,
  module_name TEXT NOT NULL DEFAULT '',
  submodule_id TEXT REFERENCES audit_submodules(id) ON DELETE SET NULL,
  submodule_name TEXT NOT NULL DEFAULT '',
  risk_level TEXT NOT NULL CHECK (risk_level IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')),
  category TEXT NOT NULL DEFAULT 'GENERAL',
  description TEXT NOT NULL DEFAULT '',
  evidence_text TEXT NOT NULL DEFAULT '',
  impact TEXT NOT NULL DEFAULT '',
  recommendation TEXT NOT NULL DEFAULT '',
  pic_user TEXT NOT NULL DEFAULT '',
  target_date TEXT,
  remediation_status TEXT NOT NULL DEFAULT 'OPEN'
    CHECK (remediation_status IN ('OPEN', 'MARKED_FOR_CORRECTION', 'IN_PROGRESS', 'VERIFIED', 'CLOSED')),
  verified_at TEXT,
  verified_by TEXT,
  reaudit_result TEXT NOT NULL DEFAULT '',
  closed_at TEXT,
  closed_by TEXT,
  is_auto_generated INTEGER NOT NULL DEFAULT 1 CHECK (is_auto_generated IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by TEXT,
  updated_by TEXT,
  UNIQUE(tenant_id, finding_code)
);
CREATE INDEX IF NOT EXISTS idx_audit_findings_tenant_risk ON audit_findings(tenant_id, risk_level, remediation_status);

CREATE TABLE IF NOT EXISTS audit_test_cases (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  code TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'FINANCIAL_CALC'
    CHECK (category IN ('FINANCIAL_CALC', 'INTEGRATION', 'SECURITY', 'DATABASE', 'FUNCTIONAL')),
  formula_name TEXT NOT NULL,
  module_number INTEGER NOT NULL DEFAULT 1,
  engine_function TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  input_json TEXT NOT NULL DEFAULT '{}',
  expected_output_json TEXT NOT NULL DEFAULT '{}',
  tolerance REAL NOT NULL DEFAULT 0.01,
  actual_output_json TEXT NOT NULL DEFAULT '{}',
  diff_detail TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'NOT_TESTED'
    CHECK (status IN ('PASSED', 'FAILED', 'NOT_AVAILABLE', 'NOT_TESTED', 'ERROR')),
  last_run_id TEXT REFERENCES audit_test_runs(id) ON DELETE SET NULL,
  last_run_at TEXT,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by TEXT,
  updated_by TEXT,
  UNIQUE(tenant_id, code)
);
CREATE INDEX IF NOT EXISTS idx_audit_test_cases_tenant_cat ON audit_test_cases(tenant_id, category, status);

CREATE TABLE IF NOT EXISTS audit_dependencies (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  code TEXT NOT NULL,
  source_module_number INTEGER NOT NULL,
  source_module_name TEXT NOT NULL,
  target_module_number INTEGER NOT NULL,
  target_module_name TEXT NOT NULL,
  data_flow_label TEXT NOT NULL,
  flow_type TEXT NOT NULL DEFAULT 'DATA_FLOW',
  status TEXT NOT NULL DEFAULT 'NOT_VERIFIED'
    CHECK (status IN ('CONNECTED', 'PARTIALLY_CONNECTED', 'DISCONNECTED', 'NOT_VERIFIED')),
  evidence_text TEXT NOT NULL DEFAULT '',
  api_verified INTEGER NOT NULL DEFAULT 0 CHECK (api_verified IN (0, 1)),
  db_verified INTEGER NOT NULL DEFAULT 0 CHECK (db_verified IN (0, 1)),
  logic_verified INTEGER NOT NULL DEFAULT 0 CHECK (logic_verified IN (0, 1)),
  last_checked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by TEXT,
  updated_by TEXT,
  UNIQUE(tenant_id, code)
);
CREATE INDEX IF NOT EXISTS idx_audit_deps_tenant ON audit_dependencies(tenant_id, status);

CREATE TABLE IF NOT EXISTS audit_history (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL,
  actor_id TEXT,
  actor_name TEXT NOT NULL DEFAULT 'System',
  actor_role TEXT NOT NULL DEFAULT 'SYSTEM',
  before_json TEXT,
  after_json TEXT,
  note TEXT NOT NULL DEFAULT '',
  correlation_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_history_tenant_created ON audit_history(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_history_entity ON audit_history(tenant_id, entity_type, entity_id);

CREATE TRIGGER IF NOT EXISTS trg_audit_history_no_update
BEFORE UPDATE ON audit_history
BEGIN
  SELECT RAISE(ABORT, 'audit_history is append-only and cannot be updated');
END;

CREATE TRIGGER IF NOT EXISTS trg_audit_history_no_delete
BEFORE DELETE ON audit_history
BEGIN
  SELECT RAISE(ABORT, 'audit_history is append-only and cannot be deleted');
END;

CREATE TABLE IF NOT EXISTS audit_assignments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('MODULE', 'SUBMODULE', 'FINDING')),
  target_id TEXT NOT NULL,
  assignee_name TEXT NOT NULL,
  assignee_email TEXT NOT NULL DEFAULT '',
  assignee_role TEXT NOT NULL DEFAULT 'MODULE_OWNER',
  assigned_by TEXT,
  due_date TEXT,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'COMPLETED', 'REASSIGNED')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by TEXT,
  updated_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_audit_assignments_tenant ON audit_assignments(tenant_id, target_type, target_id, status);

CREATE TABLE IF NOT EXISTS audit_configurations (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  config_key TEXT NOT NULL DEFAULT 'DEFAULT',
  numeric_tolerance REAL NOT NULL DEFAULT 0.01,
  enable_live_http_probe INTEGER NOT NULL DEFAULT 1 CHECK (enable_live_http_probe IN (0, 1)),
  probe_timeout_ms INTEGER NOT NULL DEFAULT 1500,
  min_availability_for_ready REAL NOT NULL DEFAULT 95,
  min_functionality_for_ready REAL NOT NULL DEFAULT 90,
  min_integration_for_ready REAL NOT NULL DEFAULT 90,
  min_testing_for_ready REAL NOT NULL DEFAULT 85,
  min_security_for_ready REAL NOT NULL DEFAULT 95,
  min_financial_for_ready REAL NOT NULL DEFAULT 100,
  require_zero_critical_findings INTEGER NOT NULL DEFAULT 1 CHECK (require_zero_critical_findings IN (0, 1)),
  require_zero_high_findings INTEGER NOT NULL DEFAULT 1 CHECK (require_zero_high_findings IN (0, 1)),
  app_version TEXT NOT NULL DEFAULT '6.0.0-enterprise',
  organization_label TEXT NOT NULL DEFAULT 'CTMS Enterprise Holding Group',
  catalog_version TEXT NOT NULL DEFAULT 'master-2026-8p-66m-998s',
  settings_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by TEXT,
  updated_by TEXT,
  UNIQUE(tenant_id, config_key)
);

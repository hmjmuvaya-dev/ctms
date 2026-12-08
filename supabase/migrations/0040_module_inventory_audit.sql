-- Supabase PostgreSQL Migration 0040: CTMS Module Inventory & System Audit (Parity with SQLite 0017)
-- Enables Row Level Security (RLS) on ALL 13 tables with tenant isolation via public.current_user_tenant_ids()

CREATE TABLE IF NOT EXISTS public.audit_phases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  phase_number INTEGER NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  UNIQUE(tenant_id, phase_number)
);
CREATE INDEX IF NOT EXISTS idx_pg_audit_phases_tenant ON public.audit_phases(tenant_id, sort_order);

CREATE TABLE IF NOT EXISTS public.audit_modules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  phase_id UUID NOT NULL REFERENCES public.audit_phases(id) ON DELETE CASCADE,
  phase_number INTEGER NOT NULL,
  module_number INTEGER NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  priority TEXT NOT NULL DEFAULT 'HIGH' CHECK (priority IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')),
  is_checked BOOLEAN NOT NULL DEFAULT FALSE,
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
  frontend_connected BOOLEAN NOT NULL DEFAULT FALSE,
  backend_connected BOOLEAN NOT NULL DEFAULT FALSE,
  database_connected BOOLEAN NOT NULL DEFAULT FALSE,
  api_connected BOOLEAN NOT NULL DEFAULT FALSE,
  progress_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  frontend_location TEXT NOT NULL DEFAULT '',
  route_path TEXT NOT NULL DEFAULT '',
  components_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  api_endpoints_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  db_tables_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  migrations_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  dependencies_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  required_permissions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  check_result_summary TEXT NOT NULL DEFAULT '',
  error_found TEXT NOT NULL DEFAULT '',
  evidence_summary TEXT NOT NULL DEFAULT '',
  remediation_notes TEXT NOT NULL DEFAULT '',
  target_date DATE,
  final_status TEXT NOT NULL DEFAULT 'UNVERIFIED',
  owner_name TEXT NOT NULL DEFAULT '',
  last_audited_at TIMESTAMPTZ,
  last_auditor TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  UNIQUE(tenant_id, module_number)
);
CREATE INDEX IF NOT EXISTS idx_pg_audit_modules_tenant_phase ON public.audit_modules(tenant_id, phase_number, module_number);
CREATE INDEX IF NOT EXISTS idx_pg_audit_modules_statuses ON public.audit_modules(tenant_id, availability_status, activation_status, functionality_status);

CREATE TABLE IF NOT EXISTS public.audit_submodules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  phase_id UUID NOT NULL REFERENCES public.audit_phases(id) ON DELETE CASCADE,
  module_id UUID NOT NULL REFERENCES public.audit_modules(id) ON DELETE CASCADE,
  phase_number INTEGER NOT NULL,
  module_number INTEGER NOT NULL,
  submodule_order INTEGER NOT NULL,
  code TEXT NOT NULL,
  group_name TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  priority TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')),
  is_checked BOOLEAN NOT NULL DEFAULT FALSE,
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
  frontend_connected BOOLEAN NOT NULL DEFAULT FALSE,
  backend_connected BOOLEAN NOT NULL DEFAULT FALSE,
  database_connected BOOLEAN NOT NULL DEFAULT FALSE,
  api_connected BOOLEAN NOT NULL DEFAULT FALSE,
  progress_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  frontend_location TEXT NOT NULL DEFAULT '',
  route_path TEXT NOT NULL DEFAULT '',
  components_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  api_endpoints_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  db_tables_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  migrations_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  dependencies_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  required_permissions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  check_result_summary TEXT NOT NULL DEFAULT '',
  error_found TEXT NOT NULL DEFAULT '',
  evidence_summary TEXT NOT NULL DEFAULT '',
  remediation_notes TEXT NOT NULL DEFAULT '',
  target_date DATE,
  final_status TEXT NOT NULL DEFAULT 'UNVERIFIED',
  last_audited_at TIMESTAMPTZ,
  last_auditor TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  UNIQUE(tenant_id, module_id, submodule_order)
);
CREATE INDEX IF NOT EXISTS idx_pg_audit_submodules_tenant_mod ON public.audit_submodules(tenant_id, module_id, submodule_order);
CREATE INDEX IF NOT EXISTS idx_pg_audit_submodules_phase ON public.audit_submodules(tenant_id, phase_number, module_number);

CREATE TABLE IF NOT EXISTS public.audit_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  module_id UUID REFERENCES public.audit_modules(id) ON DELETE CASCADE,
  submodule_id UUID REFERENCES public.audit_submodules(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL CHECK (item_type IN ('FRONTEND', 'BACKEND', 'DATABASE', 'API', 'SECURITY', 'BUSINESS_LOGIC', 'INTEGRATION', 'TESTING')),
  item_key TEXT NOT NULL,
  label TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'UNVERIFIED' CHECK (status IN ('PASSED', 'PARTIAL', 'FAILED', 'NOT_AVAILABLE', 'UNVERIFIED')),
  evidence_text TEXT NOT NULL DEFAULT '',
  checked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  UNIQUE(tenant_id, item_type, item_key)
);

CREATE TABLE IF NOT EXISTS public.audit_test_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  run_type TEXT NOT NULL DEFAULT 'FULL' CHECK (run_type IN ('FULL', 'MODULE', 'FINANCIAL', 'INTEGRATION', 'SECURITY', 'DATABASE')),
  scope_module_id UUID REFERENCES public.audit_modules(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED', 'RUNNING', 'COMPLETED', 'FAILED')),
  progress_pct INTEGER NOT NULL DEFAULT 0 CHECK (progress_pct >= 0 AND progress_pct <= 100),
  current_stage TEXT NOT NULL DEFAULT 'Queued',
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  auditor_name TEXT NOT NULL DEFAULT 'System Auditor',
  app_version TEXT NOT NULL DEFAULT '6.0.0',
  total_phases INTEGER NOT NULL DEFAULT 8,
  total_modules INTEGER NOT NULL DEFAULT 66,
  total_submodules INTEGER NOT NULL DEFAULT 0,
  completion_rate_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  verified_pass_rate_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  unverified_count INTEGER NOT NULL DEFAULT 0,
  availability_score NUMERIC(5,2) NOT NULL DEFAULT 0,
  activation_score NUMERIC(5,2) NOT NULL DEFAULT 0,
  functionality_score NUMERIC(5,2) NOT NULL DEFAULT 0,
  integration_score NUMERIC(5,2) NOT NULL DEFAULT 0,
  testing_score NUMERIC(5,2) NOT NULL DEFAULT 0,
  security_score NUMERIC(5,2) NOT NULL DEFAULT 0,
  financial_accuracy_score NUMERIC(5,2) NOT NULL DEFAULT 0,
  final_system_status TEXT NOT NULL DEFAULT 'Not Started',
  readiness_reason TEXT NOT NULL DEFAULT '',
  summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_pg_audit_runs_tenant_started ON public.audit_test_runs(tenant_id, started_at DESC);

CREATE TABLE IF NOT EXISTS public.audit_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  run_id UUID NOT NULL REFERENCES public.audit_test_runs(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK (target_type IN ('MODULE', 'SUBMODULE')),
  target_id UUID NOT NULL,
  availability_status TEXT NOT NULL,
  activation_status TEXT NOT NULL,
  functionality_status TEXT NOT NULL,
  integration_status TEXT NOT NULL,
  testing_status TEXT NOT NULL,
  progress_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  passed BOOLEAN NOT NULL DEFAULT FALSE,
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_detail TEXT NOT NULL DEFAULT '',
  audited_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_pg_audit_results_run_target ON public.audit_results(tenant_id, run_id, target_type, target_id);

CREATE TABLE IF NOT EXISTS public.audit_evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK (target_type IN ('MODULE', 'SUBMODULE', 'FINDING', 'RUN')),
  target_id UUID NOT NULL,
  run_id UUID REFERENCES public.audit_test_runs(id) ON DELETE SET NULL,
  evidence_type TEXT NOT NULL CHECK (evidence_type IN ('STATIC_SCAN', 'HTTP_PROBE', 'DB_INSPECT', 'CALC_TEST', 'UPLOAD', 'NOTE', 'SCREENSHOT')),
  title TEXT NOT NULL,
  content_text TEXT NOT NULL DEFAULT '',
  file_name TEXT,
  mime_type TEXT,
  file_size_bytes INTEGER DEFAULT 0,
  attachment_base64 TEXT,
  source_ref TEXT NOT NULL DEFAULT '',
  redacted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_pg_audit_evidence_target ON public.audit_evidence(tenant_id, target_type, target_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.audit_findings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  run_id UUID REFERENCES public.audit_test_runs(id) ON DELETE SET NULL,
  finding_code TEXT NOT NULL,
  title TEXT NOT NULL,
  module_id UUID REFERENCES public.audit_modules(id) ON DELETE SET NULL,
  module_name TEXT NOT NULL DEFAULT '',
  submodule_id UUID REFERENCES public.audit_submodules(id) ON DELETE SET NULL,
  submodule_name TEXT NOT NULL DEFAULT '',
  risk_level TEXT NOT NULL CHECK (risk_level IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')),
  category TEXT NOT NULL DEFAULT 'GENERAL',
  description TEXT NOT NULL DEFAULT '',
  evidence_text TEXT NOT NULL DEFAULT '',
  impact TEXT NOT NULL DEFAULT '',
  recommendation TEXT NOT NULL DEFAULT '',
  pic_user TEXT NOT NULL DEFAULT '',
  target_date DATE,
  remediation_status TEXT NOT NULL DEFAULT 'OPEN'
    CHECK (remediation_status IN ('OPEN', 'MARKED_FOR_CORRECTION', 'IN_PROGRESS', 'VERIFIED', 'CLOSED')),
  verified_at TIMESTAMPTZ,
  verified_by TEXT,
  reaudit_result TEXT NOT NULL DEFAULT '',
  closed_at TIMESTAMPTZ,
  closed_by TEXT,
  is_auto_generated BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  UNIQUE(tenant_id, finding_code)
);
CREATE INDEX IF NOT EXISTS idx_pg_audit_findings_tenant_risk ON public.audit_findings(tenant_id, risk_level, remediation_status);

CREATE TABLE IF NOT EXISTS public.audit_test_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'FINANCIAL_CALC'
    CHECK (category IN ('FINANCIAL_CALC', 'INTEGRATION', 'SECURITY', 'DATABASE', 'FUNCTIONAL')),
  formula_name TEXT NOT NULL,
  module_number INTEGER NOT NULL DEFAULT 1,
  engine_function TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  input_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  expected_output_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  tolerance NUMERIC(12,6) NOT NULL DEFAULT 0.01,
  actual_output_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  diff_detail TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'NOT_TESTED'
    CHECK (status IN ('PASSED', 'FAILED', 'NOT_AVAILABLE', 'NOT_TESTED', 'ERROR')),
  last_run_id UUID REFERENCES public.audit_test_runs(id) ON DELETE SET NULL,
  last_run_at TIMESTAMPTZ,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  UNIQUE(tenant_id, code)
);

CREATE TABLE IF NOT EXISTS public.audit_dependencies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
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
  api_verified BOOLEAN NOT NULL DEFAULT FALSE,
  db_verified BOOLEAN NOT NULL DEFAULT FALSE,
  logic_verified BOOLEAN NOT NULL DEFAULT FALSE,
  last_checked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  UNIQUE(tenant_id, code)
);

CREATE TABLE IF NOT EXISTS public.audit_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL,
  actor_id TEXT,
  actor_name TEXT NOT NULL DEFAULT 'System',
  actor_role TEXT NOT NULL DEFAULT 'SYSTEM',
  before_json JSONB,
  after_json JSONB,
  note TEXT NOT NULL DEFAULT '',
  correlation_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_pg_audit_history_tenant_created ON public.audit_history(tenant_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.prevent_audit_history_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'public.audit_history is append-only and immutable';
END;
$$;

DROP TRIGGER IF EXISTS trg_pg_audit_history_immutable ON public.audit_history;
CREATE TRIGGER trg_pg_audit_history_immutable
  BEFORE UPDATE OR DELETE ON public.audit_history
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_history_mutation();

CREATE TABLE IF NOT EXISTS public.audit_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK (target_type IN ('MODULE', 'SUBMODULE', 'FINDING')),
  target_id UUID NOT NULL,
  assignee_name TEXT NOT NULL,
  assignee_email TEXT NOT NULL DEFAULT '',
  assignee_role TEXT NOT NULL DEFAULT 'MODULE_OWNER',
  assigned_by TEXT,
  due_date DATE,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'COMPLETED', 'REASSIGNED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS public.audit_configurations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  config_key TEXT NOT NULL DEFAULT 'DEFAULT',
  numeric_tolerance NUMERIC(12,6) NOT NULL DEFAULT 0.01,
  enable_live_http_probe BOOLEAN NOT NULL DEFAULT TRUE,
  probe_timeout_ms INTEGER NOT NULL DEFAULT 1500,
  min_availability_for_ready NUMERIC(5,2) NOT NULL DEFAULT 95,
  min_functionality_for_ready NUMERIC(5,2) NOT NULL DEFAULT 90,
  min_integration_for_ready NUMERIC(5,2) NOT NULL DEFAULT 90,
  min_testing_for_ready NUMERIC(5,2) NOT NULL DEFAULT 85,
  min_security_for_ready NUMERIC(5,2) NOT NULL DEFAULT 95,
  min_financial_for_ready NUMERIC(5,2) NOT NULL DEFAULT 100,
  require_zero_critical_findings BOOLEAN NOT NULL DEFAULT TRUE,
  require_zero_high_findings BOOLEAN NOT NULL DEFAULT TRUE,
  app_version TEXT NOT NULL DEFAULT '6.0.0-enterprise',
  organization_label TEXT NOT NULL DEFAULT 'CTMS Enterprise Holding Group',
  catalog_version TEXT NOT NULL DEFAULT 'master-2026-8p-66m-998s',
  settings_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  UNIQUE(tenant_id, config_key)
);

-- Enable Row Level Security on ALL 13 tables
ALTER TABLE public.audit_phases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_submodules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_test_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_findings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_test_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_dependencies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_configurations ENABLE ROW LEVEL SECURITY;

-- Tenant-scoped RLS policies (append-only SELECT + INSERT on audit_history)
CREATE POLICY audit_phases_tenant_select ON public.audit_phases FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY audit_phases_tenant_insert ON public.audit_phases FOR INSERT WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY audit_phases_tenant_update ON public.audit_phases FOR UPDATE USING (tenant_id IN (SELECT public.current_user_tenant_ids())) WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

CREATE POLICY audit_modules_tenant_select ON public.audit_modules FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY audit_modules_tenant_insert ON public.audit_modules FOR INSERT WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY audit_modules_tenant_update ON public.audit_modules FOR UPDATE USING (tenant_id IN (SELECT public.current_user_tenant_ids())) WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

CREATE POLICY audit_submodules_tenant_select ON public.audit_submodules FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY audit_submodules_tenant_insert ON public.audit_submodules FOR INSERT WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY audit_submodules_tenant_update ON public.audit_submodules FOR UPDATE USING (tenant_id IN (SELECT public.current_user_tenant_ids())) WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

CREATE POLICY audit_items_tenant_select ON public.audit_items FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY audit_items_tenant_insert ON public.audit_items FOR INSERT WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY audit_items_tenant_update ON public.audit_items FOR UPDATE USING (tenant_id IN (SELECT public.current_user_tenant_ids())) WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

CREATE POLICY audit_test_runs_tenant_select ON public.audit_test_runs FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY audit_test_runs_tenant_insert ON public.audit_test_runs FOR INSERT WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY audit_test_runs_tenant_update ON public.audit_test_runs FOR UPDATE USING (tenant_id IN (SELECT public.current_user_tenant_ids())) WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

CREATE POLICY audit_results_tenant_select ON public.audit_results FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY audit_results_tenant_insert ON public.audit_results FOR INSERT WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

CREATE POLICY audit_evidence_tenant_select ON public.audit_evidence FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY audit_evidence_tenant_insert ON public.audit_evidence FOR INSERT WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

CREATE POLICY audit_findings_tenant_select ON public.audit_findings FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY audit_findings_tenant_insert ON public.audit_findings FOR INSERT WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY audit_findings_tenant_update ON public.audit_findings FOR UPDATE USING (tenant_id IN (SELECT public.current_user_tenant_ids())) WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

CREATE POLICY audit_test_cases_tenant_select ON public.audit_test_cases FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY audit_test_cases_tenant_insert ON public.audit_test_cases FOR INSERT WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY audit_test_cases_tenant_update ON public.audit_test_cases FOR UPDATE USING (tenant_id IN (SELECT public.current_user_tenant_ids())) WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

CREATE POLICY audit_dependencies_tenant_select ON public.audit_dependencies FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY audit_dependencies_tenant_insert ON public.audit_dependencies FOR INSERT WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY audit_dependencies_tenant_update ON public.audit_dependencies FOR UPDATE USING (tenant_id IN (SELECT public.current_user_tenant_ids())) WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

CREATE POLICY audit_history_tenant_select ON public.audit_history FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY audit_history_tenant_insert ON public.audit_history FOR INSERT WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

CREATE POLICY audit_assignments_tenant_select ON public.audit_assignments FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY audit_assignments_tenant_insert ON public.audit_assignments FOR INSERT WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY audit_assignments_tenant_update ON public.audit_assignments FOR UPDATE USING (tenant_id IN (SELECT public.current_user_tenant_ids())) WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

CREATE POLICY audit_configurations_tenant_select ON public.audit_configurations FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY audit_configurations_tenant_insert ON public.audit_configurations FOR INSERT WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY audit_configurations_tenant_update ON public.audit_configurations FOR UPDATE USING (tenant_id IN (SELECT public.current_user_tenant_ids())) WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

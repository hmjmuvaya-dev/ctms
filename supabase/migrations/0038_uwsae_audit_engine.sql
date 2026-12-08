-- Supabase PostgreSQL Migration 0038: Universal Web System Audit Engine (Parity with SQLite 0016)

CREATE TABLE IF NOT EXISTS public.uwsae_audit_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  environment TEXT NOT NULL DEFAULT 'LOCAL' CHECK (environment IN ('LOCAL', 'STAGING', 'PRODUCTION')),
  mode TEXT NOT NULL DEFAULT 'FULL' CHECK (mode IN ('FULL', 'MODULE', 'RETEST', 'SELF_AUDIT')),
  status TEXT NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED', 'RUNNING', 'PAUSED', 'STOPPED', 'COMPLETED', 'FAILED')),
  target_scope TEXT NOT NULL DEFAULT 'REPOSITORY',
  parent_run_id UUID REFERENCES public.uwsae_audit_runs(id) ON DELETE SET NULL,
  selected_modules_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  options_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  progress_pct INTEGER NOT NULL DEFAULT 0 CHECK (progress_pct >= 0 AND progress_pct <= 100),
  current_stage TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  overall_score NUMERIC(5,2),
  classification TEXT NOT NULL DEFAULT 'NOT_TESTED',
  coverage_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  confidence_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  production_ready BOOLEAN NOT NULL DEFAULT FALSE,
  readiness_reason TEXT NOT NULL DEFAULT '',
  critical_count INTEGER NOT NULL DEFAULT 0,
  high_count INTEGER NOT NULL DEFAULT 0,
  medium_count INTEGER NOT NULL DEFAULT 0,
  low_count INTEGER NOT NULL DEFAULT 0,
  info_count INTEGER NOT NULL DEFAULT 0,
  passed_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  warning_count INTEGER NOT NULL DEFAULT 0,
  blocked_count INTEGER NOT NULL DEFAULT 0,
  not_tested_count INTEGER NOT NULL DEFAULT 0,
  not_applicable_count INTEGER NOT NULL DEFAULT 0,
  repo_summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  stack_summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  scores_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  performance_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  compatibility_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  intelligence_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  tool_availability_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  logs_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  error_message TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pg_uwsae_runs_tenant_started
  ON public.uwsae_audit_runs (tenant_id, started_at DESC);

CREATE TABLE IF NOT EXISTS public.uwsae_audit_tests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id UUID NOT NULL REFERENCES public.uwsae_audit_runs(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  test_code TEXT NOT NULL,
  dimension TEXT NOT NULL,
  category TEXT NOT NULL,
  scenario TEXT NOT NULL,
  test_type TEXT NOT NULL DEFAULT 'AUTOMATED' CHECK (test_type IN ('AUTOMATED', 'STATIC', 'DYNAMIC', 'BENCHMARK', 'MANUAL_REQUIRED')),
  test_input TEXT NOT NULL DEFAULT '',
  expected_result TEXT NOT NULL DEFAULT '',
  actual_result TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('PASS', 'FAIL', 'WARNING', 'NOT_TESTED', 'BLOCKED', 'NOT_APPLICABLE')),
  duration_ms INTEGER NOT NULL DEFAULT 0,
  error_detail TEXT,
  evidence_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pg_uwsae_tests_run_dim
  ON public.uwsae_audit_tests (run_id, dimension, status);

CREATE TABLE IF NOT EXISTS public.uwsae_audit_findings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id UUID NOT NULL REFERENCES public.uwsae_audit_runs(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  finding_code TEXT NOT NULL,
  module TEXT NOT NULL,
  dimension TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO')),
  cvss_score NUMERIC(3,1),
  likelihood INTEGER NOT NULL DEFAULT 2 CHECK (likelihood >= 1 AND likelihood <= 5),
  impact INTEGER NOT NULL DEFAULT 2 CHECK (impact >= 1 AND impact <= 5),
  risk_score INTEGER NOT NULL DEFAULT 4 CHECK (risk_score >= 1 AND risk_score <= 25),
  risk_category TEXT NOT NULL CHECK (risk_category IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')),
  symptom TEXT NOT NULL DEFAULT '',
  root_cause TEXT NOT NULL DEFAULT '',
  affected_file TEXT,
  affected_line INTEGER,
  technical_impact TEXT NOT NULL DEFAULT '',
  business_impact TEXT NOT NULL DEFAULT '',
  reproduction_steps TEXT NOT NULL DEFAULT '',
  evidence_text TEXT NOT NULL DEFAULT '',
  remediation_priority TEXT NOT NULL DEFAULT 'P2',
  proposed_solution TEXT NOT NULL DEFAULT '',
  validation_criteria TEXT NOT NULL DEFAULT '',
  remediation_status TEXT NOT NULL DEFAULT 'OPEN' CHECK (remediation_status IN ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'ACCEPTED_RISK')),
  resolved_at TIMESTAMPTZ,
  notes TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pg_uwsae_findings_run_sev
  ON public.uwsae_audit_findings (run_id, severity, remediation_status);

ALTER TABLE public.uwsae_audit_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.uwsae_audit_tests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.uwsae_audit_findings ENABLE ROW LEVEL SECURITY;

CREATE POLICY uwsae_runs_tenant_select ON public.uwsae_audit_runs
  FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY uwsae_runs_tenant_insert ON public.uwsae_audit_runs
  FOR INSERT WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY uwsae_runs_tenant_update ON public.uwsae_audit_runs
  FOR UPDATE USING (tenant_id IN (SELECT public.current_user_tenant_ids()))
  WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

CREATE POLICY uwsae_tests_tenant_select ON public.uwsae_audit_tests
  FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY uwsae_tests_tenant_insert ON public.uwsae_audit_tests
  FOR INSERT WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

CREATE POLICY uwsae_findings_tenant_select ON public.uwsae_audit_findings
  FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY uwsae_findings_tenant_insert ON public.uwsae_audit_findings
  FOR INSERT WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY uwsae_findings_tenant_update ON public.uwsae_audit_findings
  FOR UPDATE USING (tenant_id IN (SELECT public.current_user_tenant_ids()))
  WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

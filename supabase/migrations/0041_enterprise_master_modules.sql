-- Supabase PostgreSQL Migration 0041: Enterprise Master Prompt Shared & Automation Modules
-- Full schema & Row Level Security (RLS) parity with SQLite migration 0018

CREATE TABLE IF NOT EXISTS public.scheduled_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID REFERENCES public.companies(id) ON DELETE SET NULL,
  report_code TEXT NOT NULL,
  title TEXT NOT NULL,
  frequency TEXT NOT NULL CHECK (frequency IN ('DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'ANNUAL', 'CUSTOM')),
  cron_expression TEXT NOT NULL DEFAULT '0 8 * * 1',
  output_format TEXT NOT NULL CHECK (output_format IN ('PDF', 'XLSX', 'CSV')),
  currency_code TEXT NOT NULL DEFAULT 'IDR',
  recipients_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_run_at TIMESTAMPTZ,
  next_run_at TIMESTAMPTZ,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_scheduled_reports_tenant ON public.scheduled_reports(tenant_id, is_active);

CREATE TABLE IF NOT EXISTS public.scheduled_report_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id UUID NOT NULL REFERENCES public.scheduled_reports(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  report_code TEXT NOT NULL,
  output_format TEXT NOT NULL,
  row_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('SUCCESS', 'FAILED')),
  checksum_sha256 TEXT,
  triggered_by UUID,
  error_message TEXT,
  executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_scheduled_report_runs_sched ON public.scheduled_report_runs(schedule_id, executed_at DESC);

CREATE TABLE IF NOT EXISTS public.intercompany_relationships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  parent_company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  child_company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  relationship_type TEXT NOT NULL CHECK (relationship_type IN ('HOLDING_SUBSIDIARY', 'FELLOW_SUBSIDIARY', 'JOINT_VENTURE', 'ASSOCIATE', 'BRANCH_ALLOCATION')),
  ownership_pct NUMERIC(5,2) NOT NULL CHECK (ownership_pct >= 0 AND ownership_pct <= 100),
  elimination_method TEXT NOT NULL CHECK (elimination_method IN ('FULL', 'PROPORTIONAL', 'EQUITY', 'NONE')),
  default_settlement_currency TEXT NOT NULL DEFAULT 'IDR',
  credit_limit_decimal NUMERIC(24,4) NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT NOT NULL DEFAULT '',
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, parent_company_id, child_company_id)
);

CREATE INDEX IF NOT EXISTS idx_ic_rel_tenant ON public.intercompany_relationships(tenant_id, is_active);

CREATE TABLE IF NOT EXISTS public.enterprise_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID REFERENCES public.companies(id) ON DELETE SET NULL,
  category TEXT NOT NULL CHECK (category IN ('CONTRACT', 'INVOICE', 'BANK_STATEMENT', 'APPROVAL', 'POLICY', 'LOAN_AGREEMENT', 'REPORT', 'OTHER')),
  title TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'application/pdf',
  size_bytes BIGINT NOT NULL DEFAULT 0,
  version_number INTEGER NOT NULL DEFAULT 1,
  checksum_sha256 TEXT NOT NULL DEFAULT '',
  linked_entity TEXT NOT NULL DEFAULT '',
  linked_entity_id TEXT NOT NULL DEFAULT '',
  access_level TEXT NOT NULL DEFAULT 'COMPANY' CHECK (access_level IN ('TENANT', 'COMPANY', 'RESTRICTED', 'CONFIDENTIAL')),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ARCHIVED', 'SUPERSEDED')),
  notes TEXT NOT NULL DEFAULT '',
  uploaded_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_enterprise_docs_tenant ON public.enterprise_documents(tenant_id, category, status);

CREATE TABLE IF NOT EXISTS public.notification_automation_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID REFERENCES public.companies(id) ON DELETE SET NULL,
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
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_triggered_at TIMESTAMPTZ,
  trigger_count INTEGER NOT NULL DEFAULT 0,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notif_rules_tenant ON public.notification_automation_rules(tenant_id, is_active);

CREATE TABLE IF NOT EXISTS public.approval_delegations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID REFERENCES public.companies(id) ON DELETE SET NULL,
  delegator_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  delegate_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  module_scope TEXT NOT NULL DEFAULT 'ALL',
  max_amount_decimal NUMERIC(24,4) NOT NULL DEFAULT 0,
  sla_hours INTEGER NOT NULL DEFAULT 24 CHECK (sla_hours >= 1 AND sla_hours <= 720),
  valid_from DATE NOT NULL,
  valid_to DATE NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_approval_deleg_tenant ON public.approval_delegations(tenant_id, is_active);

CREATE TABLE IF NOT EXISTS public.system_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL UNIQUE REFERENCES public.tenants(id) ON DELETE CASCADE,
  default_base_currency TEXT NOT NULL DEFAULT 'IDR',
  fiscal_year_start_month INTEGER NOT NULL DEFAULT 1 CHECK (fiscal_year_start_month >= 1 AND fiscal_year_start_month <= 12),
  timezone TEXT NOT NULL DEFAULT 'Asia/Jakarta',
  locale TEXT NOT NULL DEFAULT 'id-ID',
  date_format TEXT NOT NULL DEFAULT 'DD/MM/YYYY',
  approval_sla_default_hours INTEGER NOT NULL DEFAULT 24 CHECK (approval_sla_default_hours >= 1 AND approval_sla_default_hours <= 720),
  macro_weights_json JSONB NOT NULL DEFAULT '{"exposure":25,"probability":20,"severity":20,"urgency":10,"duration":10,"industryRelevance":15}'::jsonb,
  feature_flags_json JSONB NOT NULL DEFAULT '{"scheduledReports":true,"pdfExport":true,"globalSearch":true,"aiRecommendations":true,"extendedDashboards":true}'::jsonb,
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable Row Level Security (RLS) on all 7 tables
ALTER TABLE public.scheduled_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheduled_report_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.intercompany_relationships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enterprise_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_automation_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.approval_delegations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_preferences ENABLE ROW LEVEL SECURITY;

-- Strict tenant-isolated RLS policies
CREATE POLICY scheduled_reports_tenant_select ON public.scheduled_reports
  FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY scheduled_reports_tenant_write ON public.scheduled_reports
  FOR ALL USING (tenant_id IN (SELECT public.current_user_tenant_ids()))
  WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

CREATE POLICY scheduled_report_runs_tenant_select ON public.scheduled_report_runs
  FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY scheduled_report_runs_tenant_write ON public.scheduled_report_runs
  FOR ALL USING (tenant_id IN (SELECT public.current_user_tenant_ids()))
  WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

CREATE POLICY ic_relationships_tenant_select ON public.intercompany_relationships
  FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY ic_relationships_tenant_write ON public.intercompany_relationships
  FOR ALL USING (tenant_id IN (SELECT public.current_user_tenant_ids()))
  WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

CREATE POLICY enterprise_documents_tenant_select ON public.enterprise_documents
  FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY enterprise_documents_tenant_write ON public.enterprise_documents
  FOR ALL USING (tenant_id IN (SELECT public.current_user_tenant_ids()))
  WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

CREATE POLICY notif_rules_tenant_select ON public.notification_automation_rules
  FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY notif_rules_tenant_write ON public.notification_automation_rules
  FOR ALL USING (tenant_id IN (SELECT public.current_user_tenant_ids()))
  WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

CREATE POLICY approval_delegations_tenant_select ON public.approval_delegations
  FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY approval_delegations_tenant_write ON public.approval_delegations
  FOR ALL USING (tenant_id IN (SELECT public.current_user_tenant_ids()))
  WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

CREATE POLICY system_preferences_tenant_select ON public.system_preferences
  FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY system_preferences_tenant_write ON public.system_preferences
  FOR ALL USING (tenant_id IN (SELECT public.current_user_tenant_ids()))
  WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

-- Supabase PostgreSQL Migration 0031: Phase 3 — Financial Risk, Early Warning, Enterprise Approval Workflow & Group Consolidation
-- Rollback guidance: DROP TABLE IF EXISTS public.elimination_entries, public.consolidation_runs, public.intercompany_transactions,
--   public.currency_translation_policies, public.enterprise_approval_history, public.enterprise_approval_workflows,
--   public.enterprise_approval_rules, public.early_warning_alerts, public.early_warning_rules,
--   public.risk_review_history, public.financial_risk_register, public.debt_covenants CASCADE;

CREATE TABLE IF NOT EXISTS public.debt_covenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  loan_id UUID REFERENCES public.loans(id) ON DELETE CASCADE,
  covenant_name TEXT NOT NULL,
  metric_code TEXT NOT NULL CHECK (metric_code IN ('NET_DEBT_TO_EBITDA','DEBT_TO_EQUITY','DSCR','INTEREST_COVERAGE','CURRENT_RATIO')),
  operator TEXT NOT NULL CHECK (operator IN ('GTE','LTE')),
  threshold_decimal NUMERIC(12,4) NOT NULL,
  warning_buffer_pct NUMERIC(6,2) NOT NULL DEFAULT 10.00,
  definition_notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.financial_risk_register (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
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
  owner_user_id UUID REFERENCES public.users(id),
  due_date DATE,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','MITIGATING','MONITORED','CLOSED')),
  evidence_reference TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(tenant_id, risk_code)
);

CREATE TABLE IF NOT EXISTS public.risk_review_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  risk_id UUID NOT NULL REFERENCES public.financial_risk_register(id) ON DELETE CASCADE,
  reviewer_id UUID NOT NULL REFERENCES public.users(id),
  previous_status TEXT NOT NULL,
  new_status TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.early_warning_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  alert_type TEXT NOT NULL,
  label TEXT NOT NULL,
  threshold_decimal NUMERIC(20,4) NOT NULL,
  comparison_op TEXT NOT NULL CHECK (comparison_op IN ('LT','GT','LTE','GTE')),
  severity TEXT NOT NULL CHECK (severity IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  cooldown_hours INTEGER NOT NULL DEFAULT 24,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(tenant_id, alert_type)
);

CREATE TABLE IF NOT EXISTS public.early_warning_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
  alert_type TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  fingerprint TEXT NOT NULL,
  related_entity TEXT NOT NULL,
  related_record_id TEXT NOT NULL,
  trigger_condition TEXT NOT NULL,
  trigger_value_decimal NUMERIC(20,4) NOT NULL,
  threshold_decimal NUMERIC(20,4) NOT NULL,
  assigned_to UUID REFERENCES public.users(id),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','ACKNOWLEDGED','IN_PROGRESS','RESOLVED','DISMISSED')),
  resolution_note TEXT NOT NULL DEFAULT '',
  generated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(tenant_id, fingerprint)
);

CREATE TABLE IF NOT EXISTS public.enterprise_approval_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  workflow_type TEXT NOT NULL,
  min_amount_decimal NUMERIC(20,2) NOT NULL DEFAULT 0,
  max_amount_decimal NUMERIC(20,2),
  required_level INTEGER NOT NULL DEFAULT 1,
  required_role_code TEXT NOT NULL,
  enforce_maker_checker BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.enterprise_approval_workflows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  workflow_type TEXT NOT NULL CHECK (workflow_type IN (
    'BUDGET_APPROVAL','FORECAST_APPROVAL','SCENARIO_PUBLICATION','PAYMENT_PROPOSAL',
    'TREASURY_PLACEMENT','LOAN_APPROVAL','JOURNAL_ADJUSTMENT','MASTER_DATA',
    'PERIOD_LOCK','REPORT_PUBLICATION','RISK_MITIGATION'
  )),
  title TEXT NOT NULL,
  related_entity TEXT NOT NULL,
  related_record_id TEXT NOT NULL,
  amount_decimal NUMERIC(20,2) NOT NULL DEFAULT 0,
  currency_code TEXT NOT NULL DEFAULT 'IDR',
  current_level INTEGER NOT NULL DEFAULT 1,
  required_level INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN (
    'DRAFT','SUBMITTED','UNDER_REVIEW','APPROVED','REJECTED','RETURNED_FOR_REVISION','CANCELLED','EXECUTED'
  )),
  initiator_id UUID NOT NULL REFERENCES public.users(id),
  reviewer_id UUID REFERENCES public.users(id),
  approver_id UUID REFERENCES public.users(id),
  due_date DATE,
  evidence_ref TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.enterprise_approval_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id UUID NOT NULL REFERENCES public.enterprise_approval_workflows(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  previous_status TEXT NOT NULL,
  new_status TEXT NOT NULL,
  actor_id UUID NOT NULL REFERENCES public.users(id),
  approval_level INTEGER NOT NULL DEFAULT 1,
  comment TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enforce append-only immutability on approval history in PostgreSQL
CREATE OR REPLACE FUNCTION public.prevent_approval_history_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Histori approval bersifat immutable dan tidak dapat diubah atau dihapus.';
END;
$$;

DROP TRIGGER IF EXISTS trg_approval_history_immutable ON public.enterprise_approval_history;
CREATE TRIGGER trg_approval_history_immutable
  BEFORE UPDATE OR DELETE ON public.enterprise_approval_history
  FOR EACH ROW EXECUTE FUNCTION public.prevent_approval_history_mutation();

CREATE TABLE IF NOT EXISTS public.currency_translation_policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  account_class TEXT NOT NULL CHECK (account_class IN ('ASSET','LIABILITY','EQUITY','REVENUE','EXPENSE','CASH_FLOW')),
  rate_type TEXT NOT NULL CHECK (rate_type IN ('CLOSING','AVERAGE','HISTORICAL')),
  notes TEXT NOT NULL DEFAULT '',
  UNIQUE(tenant_id, account_class)
);

CREATE TABLE IF NOT EXISTS public.intercompany_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  from_company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  to_company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  period_code TEXT NOT NULL,
  ic_type TEXT NOT NULL CHECK (ic_type IN ('RECEIVABLE','PAYABLE','LOAN','INTEREST','CASH_TRANSFER')),
  reference_no TEXT NOT NULL,
  currency_code TEXT NOT NULL,
  amount_decimal NUMERIC(20,2) NOT NULL,
  counterparty_reported_decimal NUMERIC(20,2) NOT NULL,
  variance_decimal NUMERIC(20,2) NOT NULL DEFAULT 0,
  match_status TEXT NOT NULL DEFAULT 'MATCHED' CHECK (match_status IN ('MATCHED','DISCREPANCY','ELIMINATED')),
  created_by UUID NOT NULL REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.consolidation_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  group_id UUID NOT NULL REFERENCES public.corporate_groups(id) ON DELETE CASCADE,
  period_code TEXT NOT NULL,
  reporting_currency TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','IN_PROGRESS','RECONCILED','EXCEPTIONS','APPROVED','PUBLISHED')),
  total_cash_before_elim_decimal NUMERIC(20,2) NOT NULL,
  total_elim_decimal NUMERIC(20,2) NOT NULL,
  consolidated_cash_decimal NUMERIC(20,2) NOT NULL,
  intercompany_variance_decimal NUMERIC(20,2) NOT NULL DEFAULT 0,
  summary_json JSONB NOT NULL,
  created_by UUID NOT NULL REFERENCES public.users(id),
  approved_by UUID REFERENCES public.users(id),
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.elimination_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  consolidation_run_id UUID NOT NULL REFERENCES public.consolidation_runs(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  intercompany_tx_id UUID REFERENCES public.intercompany_transactions(id) ON DELETE SET NULL,
  description TEXT NOT NULL,
  currency_code TEXT NOT NULL,
  elimination_amount_decimal NUMERIC(20,2) NOT NULL,
  debit_account TEXT NOT NULL,
  credit_account TEXT NOT NULL,
  created_by UUID NOT NULL REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_risk_reg_comp ON public.financial_risk_register(tenant_id, company_id, status);
CREATE INDEX IF NOT EXISTS idx_ews_alerts_tenant ON public.early_warning_alerts(tenant_id, status, severity);
CREATE INDEX IF NOT EXISTS idx_ent_approval_tenant ON public.enterprise_approval_workflows(tenant_id, status, workflow_type);
CREATE INDEX IF NOT EXISTS idx_consol_tenant ON public.consolidation_runs(tenant_id, group_id, period_code);

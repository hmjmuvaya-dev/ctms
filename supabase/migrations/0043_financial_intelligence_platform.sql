-- Supabase PostgreSQL Migration 0043: Financial Intelligence 2.0
-- Full schema, append-only immutability trigger & Row Level Security (RLS) parity with SQLite migration 0020

CREATE TABLE IF NOT EXISTS public.formula_lab_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID REFERENCES public.companies(id) ON DELETE SET NULL,
  formula_id TEXT NOT NULL,
  formula_version TEXT NOT NULL DEFAULT '1.0.0',
  inputs_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  output_decimal NUMERIC(28,8) NOT NULL DEFAULT 0,
  output_unit TEXT NOT NULL,
  secondary_outputs_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  expected_decimal NUMERIC(28,8),
  variance_decimal NUMERIC(28,8),
  validation_status TEXT NOT NULL DEFAULT 'COMPUTED' CHECK (validation_status IN ('COMPUTED', 'PASSED', 'VARIANCE', 'EDGE_GUARD')),
  rounding_policy TEXT NOT NULL DEFAULT 'ROUND_HALF_UP',
  notes TEXT NOT NULL DEFAULT '',
  actor_id UUID NOT NULL,
  actor_email TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_formula_lab_tenant_created
  ON public.formula_lab_runs(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_formula_lab_formula
  ON public.formula_lab_runs(tenant_id, formula_id);

CREATE TABLE IF NOT EXISTS public.cash_pooling_simulations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  simulation_code TEXT NOT NULL,
  reporting_currency TEXT NOT NULL DEFAULT 'IDR',
  safety_buffer_pct NUMERIC(10,4) NOT NULL DEFAULT 0,
  total_surplus_decimal NUMERIC(24,4) NOT NULL DEFAULT 0,
  total_deficit_decimal NUMERIC(24,4) NOT NULL DEFAULT 0,
  proposed_transfer_total_decimal NUMERIC(24,4) NOT NULL DEFAULT 0,
  unfunded_gap_decimal NUMERIC(24,4) NOT NULL DEFAULT 0,
  transfer_count INTEGER NOT NULL DEFAULT 0,
  constraints_note TEXT NOT NULL DEFAULT '',
  transfers_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'SIMULATED' CHECK (status IN ('SIMULATED', 'SUBMITTED', 'APPROVED', 'REJECTED')),
  created_by UUID NOT NULL,
  created_by_email TEXT NOT NULL,
  approved_by UUID,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, simulation_code)
);

CREATE INDEX IF NOT EXISTS idx_cash_pool_sim_tenant
  ON public.cash_pooling_simulations(tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.executive_decisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID REFERENCES public.companies(id) ON DELETE SET NULL,
  decision_code TEXT NOT NULL,
  category TEXT NOT NULL CHECK (
    category IN ('LIQUIDITY', 'CAPITAL_ALLOCATION', 'DEBT_COVENANT', 'WORKING_CAPITAL', 'FX_RISK', 'CASH_POOLING', 'COST_OPTIMIZATION', 'GOVERNANCE')
  ),
  priority TEXT NOT NULL DEFAULT 'P2' CHECK (priority IN ('P0', 'P1', 'P2', 'P3', 'P4')),
  weighted_score NUMERIC(6,2) NOT NULL DEFAULT 0,
  title TEXT NOT NULL,
  problem_statement TEXT NOT NULL,
  supporting_evidence TEXT NOT NULL DEFAULT '',
  financial_exposure_decimal NUMERIC(24,4) NOT NULL DEFAULT 0,
  currency_code TEXT NOT NULL DEFAULT 'IDR',
  root_cause_analysis TEXT NOT NULL DEFAULT '',
  alternatives_summary TEXT NOT NULL DEFAULT '',
  scenario_outcomes TEXT NOT NULL DEFAULT '',
  recommendation TEXT NOT NULL DEFAULT '',
  approval_requirement TEXT NOT NULL DEFAULT 'CFO',
  owner_user_id UUID,
  owner_name TEXT NOT NULL DEFAULT '',
  expected_outcome TEXT NOT NULL DEFAULT '',
  followup_monitoring TEXT NOT NULL DEFAULT '',
  target_date DATE,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (
    status IN ('DRAFT', 'PROPOSED', 'UNDER_REVIEW', 'APPROVED', 'DEFERRED', 'REJECTED', 'IMPLEMENTED')
  ),
  created_by UUID NOT NULL,
  created_by_email TEXT NOT NULL,
  approved_by UUID,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, decision_code)
);

CREATE INDEX IF NOT EXISTS idx_exec_dec_tenant_status
  ON public.executive_decisions(tenant_id, status, priority);

CREATE TABLE IF NOT EXISTS public.executive_decision_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  decision_id UUID NOT NULL REFERENCES public.executive_decisions(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status TEXT NOT NULL CHECK (
    to_status IN ('DRAFT', 'PROPOSED', 'UNDER_REVIEW', 'APPROVED', 'DEFERRED', 'REJECTED', 'IMPLEMENTED')
  ),
  actor_id UUID NOT NULL,
  actor_email TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  sod_override_reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_exec_dec_events_dec
  ON public.executive_decision_events(decision_id, created_at ASC);

CREATE OR REPLACE FUNCTION public.prevent_exec_dec_events_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'executive_decision_events is append-only and cannot be modified or deleted';
END;
$$;

DROP TRIGGER IF EXISTS trg_exec_dec_events_no_mutation ON public.executive_decision_events;
CREATE TRIGGER trg_exec_dec_events_no_mutation
  BEFORE UPDATE OR DELETE ON public.executive_decision_events
  FOR EACH ROW EXECUTE FUNCTION public.prevent_exec_dec_events_mutation();

ALTER TABLE public.formula_lab_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_pooling_simulations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.executive_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.executive_decision_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY formula_lab_runs_tenant_select ON public.formula_lab_runs
  FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY formula_lab_runs_tenant_insert ON public.formula_lab_runs
  FOR INSERT WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

CREATE POLICY cash_pool_sim_tenant_select ON public.cash_pooling_simulations
  FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY cash_pool_sim_tenant_write ON public.cash_pooling_simulations
  FOR ALL USING (tenant_id IN (SELECT public.current_user_tenant_ids()))
  WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

CREATE POLICY exec_dec_tenant_select ON public.executive_decisions
  FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY exec_dec_tenant_write ON public.executive_decisions
  FOR ALL USING (tenant_id IN (SELECT public.current_user_tenant_ids()))
  WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

CREATE POLICY exec_dec_events_tenant_select ON public.executive_decision_events
  FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY exec_dec_events_tenant_insert ON public.executive_decision_events
  FOR INSERT WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

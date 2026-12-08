-- Supabase PostgreSQL Migration 0042: Financial Control Tower & AI Treasury Copilot Governance
-- Full schema, immutability trigger & Row Level Security (RLS) parity with SQLite migration 0019

CREATE TABLE IF NOT EXISTS public.financial_exceptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID REFERENCES public.companies(id) ON DELETE SET NULL,
  exception_code TEXT NOT NULL,
  fingerprint TEXT,
  category TEXT NOT NULL CHECK (
    category IN (
      'CASH',
      'PAYMENT',
      'COLLECTION',
      'RECONCILIATION',
      'APPROVAL',
      'LIQUIDITY',
      'COMPLIANCE',
      'AUDIT',
      'DATA_QUALITY',
      'ANOMALY'
    )
  ),
  severity TEXT NOT NULL CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  status TEXT NOT NULL DEFAULT 'DETECTED' CHECK (
    status IN (
      'DETECTED',
      'CLASSIFIED',
      'ASSIGNED',
      'UNDER_REVIEW',
      'RESOLVED',
      'VERIFIED',
      'CLOSED'
    )
  ),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  amount_decimal NUMERIC(24,4) NOT NULL DEFAULT 0,
  currency_code TEXT NOT NULL DEFAULT 'IDR',
  source_entity TEXT NOT NULL DEFAULT '',
  source_record_id TEXT NOT NULL DEFAULT '',
  owner_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  owner_name TEXT NOT NULL DEFAULT '',
  due_date DATE,
  evidence_notes TEXT NOT NULL DEFAULT '',
  resolution_summary TEXT NOT NULL DEFAULT '',
  detected_by TEXT NOT NULL DEFAULT 'SYSTEM_SCAN',
  resolved_by UUID,
  resolved_at TIMESTAMPTZ,
  verified_by UUID,
  verified_at TIMESTAMPTZ,
  closed_by UUID,
  closed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, exception_code)
);

CREATE INDEX IF NOT EXISTS idx_fin_exc_tenant_status
  ON public.financial_exceptions(tenant_id, status, severity);
CREATE INDEX IF NOT EXISTS idx_fin_exc_tenant_company
  ON public.financial_exceptions(tenant_id, company_id, category);
CREATE INDEX IF NOT EXISTS idx_fin_exc_fingerprint
  ON public.financial_exceptions(tenant_id, fingerprint);

CREATE TABLE IF NOT EXISTS public.financial_exception_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exception_id UUID NOT NULL REFERENCES public.financial_exceptions(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status TEXT NOT NULL CHECK (
    to_status IN (
      'DETECTED',
      'CLASSIFIED',
      'ASSIGNED',
      'UNDER_REVIEW',
      'RESOLVED',
      'VERIFIED',
      'CLOSED'
    )
  ),
  actor_id UUID NOT NULL,
  actor_email TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  evidence_ref TEXT NOT NULL DEFAULT '',
  sod_override_reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fin_exc_events_exc
  ON public.financial_exception_events(exception_id, created_at ASC);

CREATE OR REPLACE FUNCTION public.prevent_fin_exc_events_mutation()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'financial_exception_events is append-only and cannot be modified or deleted';
END;
$$;

DROP TRIGGER IF EXISTS trg_fin_exc_events_no_update ON public.financial_exception_events;
CREATE TRIGGER trg_fin_exc_events_no_update
  BEFORE UPDATE OR DELETE ON public.financial_exception_events
  FOR EACH ROW EXECUTE FUNCTION public.prevent_fin_exc_events_mutation();

CREATE TABLE IF NOT EXISTS public.ai_copilot_queries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID REFERENCES public.companies(id) ON DELETE SET NULL,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  user_email TEXT NOT NULL,
  intent_code TEXT NOT NULL,
  question TEXT NOT NULL,
  answer_mode TEXT NOT NULL CHECK (answer_mode IN ('DETERMINISTIC_GROUNDED', 'GEMINI_GROUNDED', 'INSUFFICIENT_DATA')),
  confidence TEXT NOT NULL CHECK (confidence IN ('HIGH', 'MEDIUM', 'LOW', 'INSUFFICIENT_DATA')),
  answer_summary TEXT NOT NULL,
  sources_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  model_id TEXT NOT NULL DEFAULT 'ctms-deterministic-engine-v1',
  prompt_version TEXT NOT NULL DEFAULT '3.1.0',
  correlation_id TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_copilot_tenant_created
  ON public.ai_copilot_queries(tenant_id, created_at DESC);

ALTER TABLE public.financial_exceptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_exception_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_copilot_queries ENABLE ROW LEVEL SECURITY;

CREATE POLICY fin_exc_tenant_select ON public.financial_exceptions
  FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY fin_exc_tenant_write ON public.financial_exceptions
  FOR ALL USING (tenant_id IN (SELECT public.current_user_tenant_ids()))
  WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

CREATE POLICY fin_exc_events_tenant_select ON public.financial_exception_events
  FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY fin_exc_events_tenant_insert ON public.financial_exception_events
  FOR INSERT WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

CREATE POLICY ai_copilot_queries_tenant_select ON public.ai_copilot_queries
  FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));
CREATE POLICY ai_copilot_queries_tenant_insert ON public.ai_copilot_queries
  FOR INSERT WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

-- Supabase PostgreSQL Migration 0018: Phase 2 Chart of Accounts & Indirect Cash Flow Extension Point
CREATE TABLE IF NOT EXISTS public.chart_of_accounts_placeholder (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  account_category_id UUID REFERENCES public.account_categories(id),
  account_code VARCHAR(32) NOT NULL,
  account_name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, account_code)
);

ALTER TABLE public.chart_of_accounts_placeholder ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS coa_placeholder_select ON public.chart_of_accounts_placeholder;
CREATE POLICY coa_placeholder_select ON public.chart_of_accounts_placeholder
  FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));

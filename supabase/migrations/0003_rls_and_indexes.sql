-- Supabase PostgreSQL Migration 0003: Non-Recursive RLS Helper Functions & Row-Level Security Policies
CREATE OR REPLACE FUNCTION public.has_tenant_company_access(
  target_tenant_id UUID,
  target_company_id UUID DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.is_super_admin = TRUE AND p.is_active = TRUE
  )
  OR EXISTS (
    SELECT 1 FROM public.memberships m
    WHERE m.user_id = auth.uid()
      AND m.tenant_id = target_tenant_id
      AND (
        m.scope = 'GROUP'
        OR (target_company_id IS NOT NULL AND m.company_id = target_company_id)
      )
  );
$$;

ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.corporate_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bank_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.treasury_instruments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_companies ON public.companies
  FOR ALL USING (public.has_tenant_company_access(tenant_id, id));

CREATE POLICY tenant_isolation_bank_accounts ON public.bank_accounts
  FOR ALL USING (public.has_tenant_company_access(tenant_id, company_id));

CREATE POLICY tenant_isolation_cash_tx ON public.cash_transactions
  FOR ALL USING (public.has_tenant_company_access(tenant_id, company_id));

CREATE POLICY tenant_isolation_treasury ON public.treasury_instruments
  FOR ALL USING (public.has_tenant_company_access(tenant_id, company_id));

CREATE POLICY tenant_isolation_audit ON public.audit_logs
  FOR SELECT USING (public.has_tenant_company_access(tenant_id, company_id));

CREATE INDEX IF NOT EXISTS idx_pg_cash_tx_company_date ON public.cash_transactions(tenant_id, company_id, transaction_date);
CREATE INDEX IF NOT EXISTS idx_pg_bank_company ON public.bank_accounts(tenant_id, company_id);
CREATE INDEX IF NOT EXISTS idx_pg_memberships_user ON public.memberships(user_id, tenant_id);

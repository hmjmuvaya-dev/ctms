-- Supabase PostgreSQL Migration 0039: Enable Row-Level Security on remaining 11 tables
-- Achieves 100% RLS coverage across all public tables (global reference catalogs, macro data, risk history, and telemetry).

-- 1. Global read-only reference catalogs (authenticated SELECT only; writes restricted to service_role)
DO $$
DECLARE
  ref_tbl TEXT;
BEGIN
  FOREACH ref_tbl IN ARRAY ARRAY[
    'roles',
    'permissions',
    'role_permissions',
    'currencies',
    'bank_master',
    'cash_flow_categories',
    'payment_methods',
    'macro_observation_revisions'
  ] LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = ref_tbl
    ) THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', ref_tbl);
      IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = ref_tbl AND policyname = ref_tbl || '_authenticated_read'
      ) THEN
        EXECUTE format(
          'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (true);',
          ref_tbl || '_authenticated_read',
          ref_tbl
        );
      END IF;
    END IF;
  END LOOP;
END $$;

-- 2. macro_news (nullable tenant_id: NULL = shared official macro news, non-NULL = tenant-scoped)
ALTER TABLE IF EXISTS public.macro_news ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'macro_news' AND policyname = 'macro_news_tenant_or_public_select'
  ) THEN
    CREATE POLICY macro_news_tenant_or_public_select ON public.macro_news
      FOR SELECT TO authenticated
      USING (tenant_id IS NULL OR tenant_id IN (SELECT public.current_user_tenant_ids()));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'macro_news' AND policyname = 'macro_news_tenant_insert'
  ) THEN
    CREATE POLICY macro_news_tenant_insert ON public.macro_news
      FOR INSERT TO authenticated
      WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));
  END IF;
END $$;

-- 3. risk_review_history (scoped via parent financial_risk_register.tenant_id)
ALTER TABLE IF EXISTS public.risk_review_history ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'risk_review_history' AND policyname = 'risk_review_history_tenant_select'
  ) THEN
    CREATE POLICY risk_review_history_tenant_select ON public.risk_review_history
      FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.financial_risk_register frr
          WHERE frr.id = risk_review_history.risk_id
            AND frr.tenant_id IN (SELECT public.current_user_tenant_ids())
        )
      );
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'risk_review_history' AND policyname = 'risk_review_history_tenant_insert'
  ) THEN
    CREATE POLICY risk_review_history_tenant_insert ON public.risk_review_history
      FOR INSERT TO authenticated
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.financial_risk_register frr
          WHERE frr.id = risk_review_history.risk_id
            AND frr.tenant_id IN (SELECT public.current_user_tenant_ids())
        )
      );
  END IF;
END $$;

-- 4. operational_telemetry (deny-all for client JWT roles; server service_role bypasses RLS)
ALTER TABLE IF EXISTS public.operational_telemetry ENABLE ROW LEVEL SECURITY;

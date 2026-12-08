-- Supabase PostgreSQL Migration 0037: Dashboard Personalization & Presets (Parity with SQLite 0015)

CREATE TABLE IF NOT EXISTS public.dashboard_user_layouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  dashboard_key TEXT NOT NULL,
  preset_name TEXT NOT NULL DEFAULT 'DEFAULT',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_favorite BOOLEAN NOT NULL DEFAULT FALSE,
  role_template TEXT NOT NULL DEFAULT 'EXECUTIVE',
  widget_order_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  hidden_widgets_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  widget_sizes_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  filter_preset_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(tenant_id, user_id, dashboard_key, preset_name)
);

CREATE INDEX IF NOT EXISTS idx_pg_dashboard_user_layouts_lookup
  ON public.dashboard_user_layouts (tenant_id, user_id, dashboard_key);

ALTER TABLE public.dashboard_user_layouts ENABLE ROW LEVEL SECURITY;

CREATE POLICY dashboard_user_layouts_select_own ON public.dashboard_user_layouts
  FOR SELECT
  USING (
    user_id = auth.uid()
    AND tenant_id IN (SELECT public.current_user_tenant_ids())
  );

CREATE POLICY dashboard_user_layouts_insert_own ON public.dashboard_user_layouts
  FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    AND tenant_id IN (SELECT public.current_user_tenant_ids())
  );

CREATE POLICY dashboard_user_layouts_update_own ON public.dashboard_user_layouts
  FOR UPDATE
  USING (
    user_id = auth.uid()
    AND tenant_id IN (SELECT public.current_user_tenant_ids())
  )
  WITH CHECK (
    user_id = auth.uid()
    AND tenant_id IN (SELECT public.current_user_tenant_ids())
  );

CREATE POLICY dashboard_user_layouts_delete_own ON public.dashboard_user_layouts
  FOR DELETE
  USING (
    user_id = auth.uid()
    AND tenant_id IN (SELECT public.current_user_tenant_ids())
  );

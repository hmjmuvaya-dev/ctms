-- Supabase PostgreSQL Migration 0036: Phase 4 Connector Sync Logs & Phase 6 Backup/DR Governance + Strict Tenant RLS
ALTER TABLE public.external_connectors
  ADD COLUMN IF NOT EXISTS last_error TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public.connector_sync_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  connector_id UUID NOT NULL REFERENCES public.external_connectors(id) ON DELETE CASCADE,
  action VARCHAR(20) NOT NULL CHECK (action IN ('CONFIGURE','TEST','SYNC','DISABLE','RESET')),
  status VARCHAR(20) NOT NULL CHECK (status IN ('SUCCESS','FAILED')),
  records_processed INTEGER NOT NULL DEFAULT 0,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  detail TEXT NOT NULL DEFAULT '',
  executed_by UUID REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.backup_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  size_bytes BIGINT NOT NULL DEFAULT 0,
  sha256_hash VARCHAR(128) NOT NULL,
  table_counts_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  runtime_mode VARCHAR(40) NOT NULL DEFAULT 'postgres',
  status VARCHAR(20) NOT NULL DEFAULT 'CREATED' CHECK (status IN ('CREATED','VERIFIED','FAILED','ARCHIVED')),
  created_by UUID REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.dr_restore_drills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  backup_id UUID NOT NULL REFERENCES public.backup_snapshots(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  integrity_status VARCHAR(20) NOT NULL CHECK (integrity_status IN ('PASSED','FAILED')),
  rto_ms INTEGER NOT NULL DEFAULT 0,
  rpo_minutes INTEGER NOT NULL DEFAULT 0,
  target_rto_ms INTEGER NOT NULL DEFAULT 30000,
  target_rpo_minutes INTEGER NOT NULL DEFAULT 60,
  verified_tables INTEGER NOT NULL DEFAULT 0,
  verified_rows INTEGER NOT NULL DEFAULT 0,
  sla_passed BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT NOT NULL DEFAULT '',
  executed_by UUID REFERENCES public.users(id),
  executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.dr_policies (
  tenant_id UUID PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  target_rpo_minutes INTEGER NOT NULL DEFAULT 60,
  target_rto_ms INTEGER NOT NULL DEFAULT 30000,
  retention_count INTEGER NOT NULL DEFAULT 10,
  auto_verify_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by UUID REFERENCES public.users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.connector_sync_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.backup_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dr_restore_drills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dr_policies ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['connector_sync_logs','backup_snapshots','dr_restore_drills','dr_policies']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS phase6_tenant_select_%I ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY phase6_tenant_select_%I ON public.%I FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_has_permission(''governance.admin'', tenant_id));',
      tbl, tbl
    );
    EXECUTE format('DROP POLICY IF EXISTS phase6_tenant_write_%I ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY phase6_tenant_write_%I ON public.%I FOR ALL USING (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_has_permission(''governance.admin'', tenant_id)) WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_has_permission(''governance.admin'', tenant_id));',
      tbl, tbl
    );
  END LOOP;
END $$;

CREATE INDEX IF NOT EXISTS idx_pg_conn_logs_tenant ON public.connector_sync_logs(tenant_id, connector_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pg_backup_snap_tenant ON public.backup_snapshots(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pg_dr_drills_tenant ON public.dr_restore_drills(tenant_id, executed_at DESC);

-- Supabase PostgreSQL Migration 0032: Phase 3 — Reporting Extensions, Data Import Jobs, Connectors, Telemetry & Complete RLS Policies
-- Rollback guidance: DROP POLICY statements for Phase 3 tables and DROP TABLE IF EXISTS public.operational_telemetry,
--   public.external_connectors, public.data_import_jobs, public.saved_report_filters CASCADE;

CREATE TABLE IF NOT EXISTS public.saved_report_filters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  report_code TEXT NOT NULL,
  filter_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.data_import_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK (target_type IN ('CASH_TRANSACTIONS','AR_INVOICES','AP_INVOICES','BUDGET_LINES')),
  file_name TEXT NOT NULL,
  file_format TEXT NOT NULL CHECK (file_format IN ('CSV','XLSX')),
  total_rows INTEGER NOT NULL DEFAULT 0,
  valid_rows INTEGER NOT NULL DEFAULT 0,
  duplicate_rows INTEGER NOT NULL DEFAULT 0,
  error_rows INTEGER NOT NULL DEFAULT 0,
  imported_rows INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('PREVIEWED','COMPLETED','FAILED','PARTIAL')),
  error_summary_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by UUID NOT NULL REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.external_connectors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  connector_category TEXT NOT NULL CHECK (connector_category IN ('BANK_STATEMENT','ERP_ACCOUNTING','PAYMENT_GATEWAY','MARKET_DATA','ECONOMIC_DATA','NOTIFICATION')),
  provider_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'NOT_CONNECTED' CHECK (status IN ('CONNECTED','NOT_CONNECTED','ERROR','DISABLED')),
  endpoint_url TEXT NOT NULL DEFAULT '',
  config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_checked_at TIMESTAMPTZ,
  updated_by UUID REFERENCES public.users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(tenant_id, connector_category, provider_name)
);

CREATE TABLE IF NOT EXISTS public.operational_telemetry (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL CHECK (event_type IN ('API_REQUEST','DB_ERROR','AI_ERROR','SYNC_FAILURE','IMPORT_FAILURE','AUTH_ERROR')),
  route_path TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  detail TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Public macro catalog read-only for authenticated users
DO $$
DECLARE
  pub_tbl TEXT;
  pub_tables TEXT[] := ARRAY['macro_sources','macro_indicators','macro_observations','macro_news_categories','macro_industry_mapping'];
BEGIN
  FOREACH pub_tbl IN ARRAY pub_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', pub_tbl);
    EXECUTE format('DROP POLICY IF EXISTS phase3_pub_select_%I ON public.%I;', pub_tbl, pub_tbl);
    EXECUTE format('CREATE POLICY phase3_pub_select_%I ON public.%I FOR SELECT TO authenticated USING (true);', pub_tbl, pub_tbl);
  END LOOP;
END $$;

-- Company-scoped RLS policies
DO $$
DECLARE
  tbl TEXT;
  comp_tables TEXT[] := ARRAY['ai_action_items','macro_company_exposure','macro_impact_assessments','debt_covenants','financial_risk_register','enterprise_approval_workflows','data_import_jobs'];
BEGIN
  FOREACH tbl IN ARRAY comp_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS phase3_comp_select_%I ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY phase3_comp_select_%I ON public.%I FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id));',
      tbl, tbl
    );
  END LOOP;
END $$;

-- Tenant-scoped RLS policies
DO $$
DECLARE
  ttbl TEXT;
  tenant_tables TEXT[] := ARRAY[
    'macro_scoring_configs','macro_alerts','macro_analysis_history','macro_data_sync_logs',
    'early_warning_rules','early_warning_alerts','enterprise_approval_rules',
    'currency_translation_policies','intercompany_transactions','consolidation_runs',
    'elimination_entries','saved_report_filters','external_connectors'
  ];
BEGIN
  FOREACH ttbl IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', ttbl);
    EXECUTE format('DROP POLICY IF EXISTS phase3_tenant_select_%I ON public.%I;', ttbl, ttbl);
    EXECUTE format(
      'CREATE POLICY phase3_tenant_select_%I ON public.%I FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));',
      ttbl, ttbl
    );
  END LOOP;
END $$;

-- Immutable approval history SELECT + INSERT only (no UPDATE/DELETE)
ALTER TABLE public.enterprise_approval_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY approval_history_select ON public.enterprise_approval_history FOR SELECT USING (
  tenant_id IN (SELECT public.current_user_tenant_ids())
);
CREATE POLICY approval_history_insert ON public.enterprise_approval_history FOR INSERT WITH CHECK (
  tenant_id IN (SELECT public.current_user_tenant_ids())
);

-- Seed 12 Additional Canonical Report Definitions (Total 30 in catalog, covering all 28+ required reports)
INSERT INTO public.report_definitions (code, name, category, description) VALUES
  ('GROUP_CASH_POSITION', 'Group Cash Position', 'CASH', 'Posisi kas konsolidasi lintas entitas dalam satu grup korporasi'),
  ('ANNUAL_CASH_FLOW', 'Annual Cash Flow', 'CASH', 'Ringkasan arus kas tahunan terakumulasi beserta arus kas bebas (FCF)'),
  ('DIRECT_CASH_FLOW', 'Direct Cash Flow Statement', 'CASH', 'Laporan arus kas metode langsung berbasis transaksi kas terotorisasi'),
  ('INDIRECT_CASH_FLOW', 'Indirect Cash Flow Statement', 'CASH', 'Laporan arus kas metode tidak langsung dari Net Income dan modal kerja'),
  ('INTEREST_EXPENSE_REPORT', 'Interest Expense & Cost of Funds Report', 'TREASURY', 'Laporan beban bunga fasilitas utang dan rata-rata tertimbang cost of funds'),
  ('LIQUIDITY_RISK_REPORT', 'Liquidity Risk & Runway Report', 'RISK', 'Evaluasi cadangan kas minimum, volatilitas arus kas, dan runway likuiditas'),
  ('INTEREST_RATE_RISK_REPORT', 'Interest Rate Risk Sensitivity Report', 'RISK', 'Analisis sensitivitas pinjaman fixed vs floating terhadap kenaikan suku bunga'),
  ('MACRO_INTELLIGENCE_REPORT', 'Macro Intelligence & Impact Report', 'MACRO', 'Ringkasan indikator makroekonomi, sumber resmi, dan estimasi dampak perusahaan'),
  ('GROUP_CONSOLIDATION_REPORT', 'Group Financial Consolidation Report', 'CONSOLIDATION', 'Hasil konsolidasi grup, kurs translasi, dan jurnal eliminasi intercompany'),
  ('FINANCIAL_HEALTH_REPORT', 'Financial Health & Covenant Report', 'ANALYTICS', 'Skor kesehatan keuangan komposit beserta headroom covenant pinjaman'),
  ('AUDIT_TRAIL_REPORT', 'Audit Trail Report', 'GOVERNANCE', 'Jejak audit immutable seluruh aktivitas sistem dan perubahan data'),
  ('APPROVAL_HISTORY_REPORT', 'Approval History Report', 'GOVERNANCE', 'Histori lengkap persetujuan Maker-Checker dan batas otoritas')
ON CONFLICT (code) DO NOTHING;

CREATE INDEX IF NOT EXISTS idx_telemetry_type_date ON public.operational_telemetry(event_type, created_at DESC);

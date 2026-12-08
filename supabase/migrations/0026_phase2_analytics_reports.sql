-- Supabase PostgreSQL Migration 0026: Phase 2 Financial Analytics, Health Snapshots & 18 Reports Center
CREATE TABLE IF NOT EXISTS public.financial_metric_definitions (
  code VARCHAR(64) PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  category VARCHAR(48) NOT NULL,
  formula_version VARCHAR(16) NOT NULL DEFAULT '2.0.0',
  normalization_method VARCHAR(32) NOT NULL DEFAULT 'THRESHOLD_BANDS',
  default_weight_pct NUMERIC(6,2) NOT NULL DEFAULT 0,
  threshold_json JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS public.financial_calculation_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
  run_type VARCHAR(48) NOT NULL,
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  status VARCHAR(24) NOT NULL CHECK (status IN ('COMPLETED','FAILED')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  triggered_by UUID REFERENCES public.profiles(id)
);

CREATE TABLE IF NOT EXISTS public.financial_metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  run_id UUID REFERENCES public.financial_calculation_runs(id) ON DELETE SET NULL,
  metric_code VARCHAR(64) NOT NULL REFERENCES public.financial_metric_definitions(code),
  period_code VARCHAR(16) NOT NULL,
  currency_code VARCHAR(3),
  value_decimal NUMERIC(20,6),
  status_label VARCHAR(24) NOT NULL DEFAULT 'NORMAL',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.financial_ratio_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  period_code VARCHAR(16) NOT NULL,
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  gross_margin_pct NUMERIC(10,4),
  ebitda_margin_pct NUMERIC(10,4),
  net_margin_pct NUMERIC(10,4),
  roic_pct NUMERIC(10,4),
  current_ratio NUMERIC(10,4),
  quick_ratio NUMERIC(10,4),
  cash_ratio NUMERIC(10,4),
  debt_to_equity NUMERIC(10,4),
  debt_to_ebitda NUMERIC(10,4),
  interest_coverage NUMERIC(10,4),
  dscr NUMERIC(10,4),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.cash_flow_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  period_code VARCHAR(16) NOT NULL,
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  beginning_cash NUMERIC(20,4) NOT NULL,
  ocf_direct NUMERIC(20,4) NOT NULL,
  ocf_indirect NUMERIC(20,4),
  investing_cf NUMERIC(20,4) NOT NULL,
  financing_cf NUMERIC(20,4) NOT NULL,
  net_cash_flow NUMERIC(20,4) NOT NULL,
  ending_cash NUMERIC(20,4) NOT NULL,
  reconciliation_status VARCHAR(32) NOT NULL,
  variance_decimal NUMERIC(20,4),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.liquidity_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  as_of_date DATE NOT NULL,
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  total_cash NUMERIC(20,4) NOT NULL,
  available_cash NUMERIC(20,4) NOT NULL,
  restricted_cash NUMERIC(20,4) NOT NULL,
  blocked_cash NUMERIC(20,4) NOT NULL,
  required_liquidity NUMERIC(20,4) NOT NULL,
  liquidity_gap NUMERIC(20,4) NOT NULL,
  cash_runway_months NUMERIC(10,2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.financial_health_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  calculation_date DATE NOT NULL,
  formula_version VARCHAR(16) NOT NULL DEFAULT '2.0.0',
  overall_score INTEGER NOT NULL CHECK (overall_score BETWEEN 0 AND 100),
  rating VARCHAR(24) NOT NULL,
  components_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  limitations TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.report_definitions (
  code VARCHAR(48) PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  category VARCHAR(32) NOT NULL,
  description TEXT NOT NULL,
  supports_csv BOOLEAN NOT NULL DEFAULT TRUE,
  supports_xlsx BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS public.report_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
  report_code VARCHAR(48) NOT NULL REFERENCES public.report_definitions(code),
  reporting_period VARCHAR(32) NOT NULL,
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  export_format VARCHAR(16) NOT NULL CHECK (export_format IN ('JSON','CSV','XLSX')),
  filter_criteria_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  source_data_reference VARCHAR(160) NOT NULL,
  row_count INTEGER NOT NULL DEFAULT 0,
  generated_by UUID REFERENCES public.profiles(id),
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Supabase PostgreSQL Migration 0025: Phase 2 Industry Templates, Scenario Versions & Sensitivity Engine
CREATE TABLE IF NOT EXISTS public.industries (
  code VARCHAR(48) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  sector_group VARCHAR(64) NOT NULL,
  description TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.industry_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  industry_code VARCHAR(48) NOT NULL UNIQUE REFERENCES public.industries(code) ON DELETE CASCADE,
  template_version VARCHAR(16) NOT NULL DEFAULT '2.0.0',
  profile TEXT NOT NULL,
  revenue_drivers_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  cost_drivers_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  working_capital_drivers_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  treasury_drivers_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  dashboard_config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.industry_kpi_definitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  industry_code VARCHAR(48) NOT NULL REFERENCES public.industries(code) ON DELETE CASCADE,
  kpi_key VARCHAR(64) NOT NULL,
  label VARCHAR(160) NOT NULL,
  unit VARCHAR(24) NOT NULL,
  formula_expression TEXT NOT NULL,
  direction VARCHAR(24) NOT NULL CHECK (direction IN ('HIGHER_BETTER','LOWER_BETTER')),
  benchmark_target NUMERIC(16,4) NOT NULL,
  alert_threshold NUMERIC(16,4) NOT NULL,
  UNIQUE (industry_code, kpi_key)
);

CREATE TABLE IF NOT EXISTS public.industry_assumptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
  industry_code VARCHAR(48) NOT NULL REFERENCES public.industries(code) ON DELETE CASCADE,
  assumption_key VARCHAR(64) NOT NULL,
  value_decimal NUMERIC(20,6) NOT NULL,
  unit VARCHAR(24) NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.industry_thresholds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  industry_code VARCHAR(48) NOT NULL REFERENCES public.industries(code) ON DELETE CASCADE,
  metric_key VARCHAR(64) NOT NULL,
  green_min NUMERIC(16,4),
  amber_min NUMERIC(16,4),
  red_threshold NUMERIC(16,4) NOT NULL,
  UNIQUE (industry_code, metric_key)
);

CREATE TABLE IF NOT EXISTS public.company_industry_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL UNIQUE REFERENCES public.companies(id) ON DELETE CASCADE,
  industry_code VARCHAR(48) NOT NULL REFERENCES public.industries(code),
  custom_drivers_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  custom_thresholds_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  assigned_by UUID REFERENCES public.profiles(id),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.industry_forecast_drivers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  industry_code VARCHAR(48) NOT NULL REFERENCES public.industries(code),
  driver_key VARCHAR(64) NOT NULL,
  driver_label VARCHAR(160) NOT NULL,
  driver_value NUMERIC(20,6) NOT NULL,
  unit VARCHAR(24) NOT NULL,
  impact_target VARCHAR(24) NOT NULL CHECK (impact_target IN ('REVENUE','COGS','OPEX','CAPEX','DSO','DIO','DPO')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, driver_key)
);

CREATE TABLE IF NOT EXISTS public.scenario_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  scenario_id UUID NOT NULL REFERENCES public.scenarios(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  owner_id UUID REFERENCES public.profiles(id),
  period_label VARCHAR(32) NOT NULL DEFAULT '12M',
  approval_status VARCHAR(24) NOT NULL DEFAULT 'DRAFT' CHECK (approval_status IN ('DRAFT','SUBMITTED','APPROVED','LOCKED')),
  calculation_status VARCHAR(24) NOT NULL DEFAULT 'COMPLETED' CHECK (calculation_status IN ('PENDING','RUNNING','COMPLETED','FAILED')),
  assumptions_snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (scenario_id, version_number)
);

CREATE TABLE IF NOT EXISTS public.scenario_assumptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scenario_version_id UUID NOT NULL REFERENCES public.scenario_versions(id) ON DELETE CASCADE,
  variable_key VARCHAR(64) NOT NULL,
  variable_label VARCHAR(160) NOT NULL,
  value_decimal NUMERIC(20,6) NOT NULL,
  unit VARCHAR(24) NOT NULL,
  source VARCHAR(120) NOT NULL DEFAULT 'Scenario Input'
);

CREATE TABLE IF NOT EXISTS public.scenario_variables (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  industry_code VARCHAR(48),
  variable_key VARCHAR(64) NOT NULL UNIQUE,
  variable_name VARCHAR(160) NOT NULL,
  unit VARCHAR(24) NOT NULL,
  min_allowed NUMERIC(16,4) NOT NULL,
  max_allowed NUMERIC(16,4) NOT NULL,
  default_step NUMERIC(16,4) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.scenario_calculation_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  scenario_id UUID NOT NULL REFERENCES public.scenarios(id) ON DELETE CASCADE,
  scenario_version_id UUID REFERENCES public.scenario_versions(id) ON DELETE SET NULL,
  run_status VARCHAR(24) NOT NULL CHECK (run_status IN ('QUEUED','RUNNING','COMPLETED','FAILED')),
  input_snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  output_snapshot_json JSONB,
  error_message TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  triggered_by UUID REFERENCES public.profiles(id)
);

CREATE TABLE IF NOT EXISTS public.scenario_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id UUID NOT NULL REFERENCES public.scenario_calculation_runs(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  revenue_total NUMERIC(20,4) NOT NULL,
  ebitda_total NUMERIC(20,4) NOT NULL,
  net_income_total NUMERIC(20,4) NOT NULL,
  operating_cash_flow_total NUMERIC(20,4) NOT NULL,
  free_cash_flow_total NUMERIC(20,4) NOT NULL,
  beginning_cash NUMERIC(20,4) NOT NULL,
  ending_cash NUMERIC(20,4) NOT NULL,
  minimum_cash NUMERIC(20,4) NOT NULL,
  liquidity_gap NUMERIC(20,4) NOT NULL,
  debt_outstanding NUMERIC(20,4) NOT NULL,
  debt_service_total NUMERIC(20,4) NOT NULL,
  ending_working_capital NUMERIC(20,4) NOT NULL,
  dso_days NUMERIC(8,2) NOT NULL,
  dpo_days NUMERIC(8,2) NOT NULL,
  dio_days NUMERIC(8,2) NOT NULL,
  ccc_days NUMERIC(8,2) NOT NULL,
  cash_runway_months NUMERIC(10,2),
  monthly_series_json JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS public.scenario_comparisons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  comparison_name VARCHAR(160) NOT NULL,
  base_scenario_id UUID NOT NULL REFERENCES public.scenarios(id) ON DELETE CASCADE,
  compared_scenario_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.scenario_sensitivity_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  base_scenario_id UUID NOT NULL REFERENCES public.scenarios(id) ON DELETE CASCADE,
  analysis_mode VARCHAR(24) NOT NULL CHECK (analysis_mode IN ('ONE_VARIABLE','TWO_VARIABLE','STRESS_TEST')),
  variable_x_key VARCHAR(64) NOT NULL,
  variable_y_key VARCHAR(64),
  combination_count INTEGER NOT NULL CHECK (combination_count <= 49),
  status VARCHAR(24) NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('RUNNING','COMPLETED','FAILED')),
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.scenario_sensitivity_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sensitivity_run_id UUID NOT NULL REFERENCES public.scenario_sensitivity_runs(id) ON DELETE CASCADE,
  x_value NUMERIC(20,6) NOT NULL,
  y_value NUMERIC(20,6),
  ending_cash NUMERIC(20,4) NOT NULL,
  minimum_cash NUMERIC(20,4) NOT NULL,
  liquidity_gap NUMERIC(20,4) NOT NULL,
  ebitda NUMERIC(20,4) NOT NULL,
  net_income NUMERIC(20,4) NOT NULL,
  debt_service NUMERIC(20,4) NOT NULL,
  working_capital NUMERIC(20,4) NOT NULL,
  shortfall_period VARCHAR(32)
);

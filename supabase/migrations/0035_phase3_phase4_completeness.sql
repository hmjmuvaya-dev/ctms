-- Supabase PostgreSQL Migration 0035: Phase 3 & Phase 4 Completeness, Commodity Exposure, Sensitivity, Stress Testing & RLS
-- Additive migration with tenant-scoped & company-scoped RLS policies matching 0014-0034 conventions.

-- 1. Budgeting Structure, Allocations & Revision History
ALTER TABLE public.budget_versions
  ADD COLUMN IF NOT EXISTS budget_scope VARCHAR(30) NOT NULL DEFAULT 'COMPANY'
    CHECK (budget_scope IN ('ANNUAL','QUARTERLY','MONTHLY','DEPARTMENT','BUSINESS_UNIT','COMPANY','CONSOLIDATED','PROJECT','COST_CENTER')),
  ADD COLUMN IF NOT EXISTS project_code VARCHAR(60) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS business_unit VARCHAR(120) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS last_actual_sync_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS overspending_alert_pct NUMERIC(8,2) NOT NULL DEFAULT 100.00;

ALTER TABLE public.budget_lines
  ADD COLUMN IF NOT EXISTS coa_id UUID REFERENCES public.chart_of_accounts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS project_code VARCHAR(60) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS project_name VARCHAR(160) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS business_unit VARCHAR(120) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS utilization_alert_pct NUMERIC(8,2) NOT NULL DEFAULT 90.00;

CREATE TABLE IF NOT EXISTS public.budget_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  budget_version_id UUID NOT NULL REFERENCES public.budget_versions(id) ON DELETE CASCADE,
  budget_line_id UUID REFERENCES public.budget_lines(id) ON DELETE CASCADE,
  period_code VARCHAR(20) NOT NULL,
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  cost_center_code VARCHAR(60) NOT NULL DEFAULT '',
  coa_id UUID REFERENCES public.chart_of_accounts(id) ON DELETE SET NULL,
  project_code VARCHAR(60) NOT NULL DEFAULT '',
  allocation_pct NUMERIC(8,4) NOT NULL DEFAULT 100.0000,
  allocated_decimal NUMERIC(20,2) NOT NULL DEFAULT 0.00,
  actual_decimal NUMERIC(20,2) NOT NULL DEFAULT 0.00,
  currency_code VARCHAR(8) NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.budget_revision_histories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  budget_version_id UUID NOT NULL REFERENCES public.budget_versions(id) ON DELETE CASCADE,
  revision_number INTEGER NOT NULL DEFAULT 1,
  change_type VARCHAR(30) NOT NULL CHECK (change_type IN ('CREATE','EDIT_DRAFT','REVISE_LINE','SYNC_ACTUALS','SUBMIT','APPROVE','REJECT','PUBLISH','LOCK','REOPEN','DUPLICATE')),
  reason TEXT NOT NULL DEFAULT '',
  before_json JSONB,
  after_json JSONB,
  changed_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Working Capital Opening Balances & Configurable COA Statement Mapping
ALTER TABLE public.financial_statement_inputs
  ADD COLUMN IF NOT EXISTS opening_trade_receivables NUMERIC(20,2),
  ADD COLUMN IF NOT EXISTS opening_trade_payables NUMERIC(20,2),
  ADD COLUMN IF NOT EXISTS opening_inventory NUMERIC(20,2),
  ADD COLUMN IF NOT EXISTS opening_total_assets NUMERIC(20,2),
  ADD COLUMN IF NOT EXISTS opening_total_equity NUMERIC(20,2),
  ADD COLUMN IF NOT EXISTS total_assets NUMERIC(20,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS non_operating_current_assets NUMERIC(20,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS long_term_debt NUMERIC(20,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS operating_cash_flow NUMERIC(20,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS labor_expense NUMERIC(20,2) NOT NULL DEFAULT 0.00;

CREATE TABLE IF NOT EXISTS public.coa_statement_mappings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  coa_id UUID NOT NULL REFERENCES public.chart_of_accounts(id) ON DELETE CASCADE,
  statement_bucket VARCHAR(50) NOT NULL,
  sign_multiplier SMALLINT NOT NULL DEFAULT 1 CHECK (sign_multiplier IN (1, -1)),
  is_operating_wc BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT NOT NULL DEFAULT '',
  updated_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(company_id, coa_id)
);

-- 3. Forecast Method, Lineage, Scenario Profile & Stress Testing
ALTER TABLE public.forecast_versions
  ADD COLUMN IF NOT EXISTS forecast_method VARCHAR(40) NOT NULL DEFAULT 'DRIVER_BASED',
  ADD COLUMN IF NOT EXISTS forecast_category VARCHAR(40) NOT NULL DEFAULT 'HYBRID_CASH_FLOW',
  ADD COLUMN IF NOT EXISTS data_lineage_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS confidence_breakdown_json JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.scenarios
  ADD COLUMN IF NOT EXISTS scenario_profile VARCHAR(30) NOT NULL DEFAULT 'STANDARD',
  ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS base_scenario_id UUID,
  ADD COLUMN IF NOT EXISTS entity_scope VARCHAR(30) NOT NULL DEFAULT 'COMPANY',
  ADD COLUMN IF NOT EXISTS forecast_period_label VARCHAR(40) NOT NULL DEFAULT '12M Rolling',
  ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE';

-- Canonical public.scenario_comparisons already defined in 0025_phase2_industry_scenarios.sql (compared_scenario_ids_json, summary_json)

CREATE TABLE IF NOT EXISTS public.stress_test_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  stress_type VARCHAR(40) NOT NULL,
  scenario_name VARCHAR(180) NOT NULL,
  currency_code VARCHAR(8) NOT NULL,
  baseline_json JSONB NOT NULL,
  stress_assumptions_json JSONB NOT NULL,
  affected_variables_json JSONB NOT NULL,
  calculation_result_json JSONB NOT NULL,
  liquidity_impact_decimal NUMERIC(20,2) NOT NULL,
  cash_runway_impact_months NUMERIC(10,2),
  ratio_impact_json JSONB NOT NULL,
  risk_severity VARCHAR(20) NOT NULL CHECK (risk_severity IN ('LOW','MODERATE','HIGH','CRITICAL')),
  mitigation_options_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  tested_by UUID,
  tested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Macro Revisions, News Metadata, Override Governance & Commodity Exposure
CREATE TABLE IF NOT EXISTS public.macro_observation_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  indicator_id UUID NOT NULL,
  observation_date DATE NOT NULL,
  revision_type VARCHAR(20) NOT NULL CHECK (revision_type IN ('INITIAL','REVISED')),
  previous_value_decimal NUMERIC(20,6),
  revised_value_decimal NUMERIC(20,6) NOT NULL,
  source_url TEXT NOT NULL,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.macro_news
  ADD COLUMN IF NOT EXISTS topic VARCHAR(40) NOT NULL DEFAULT 'MACRO_OUTLOOK',
  ADD COLUMN IF NOT EXISTS country VARCHAR(10) NOT NULL DEFAULT 'ID',
  ADD COLUMN IF NOT EXISTS industry_codes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS extracted_entities_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS related_indicator_codes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS relevance_score INTEGER NOT NULL DEFAULT 50;

ALTER TABLE public.macro_impact_assessments
  ADD COLUMN IF NOT EXISTS confidence_score INTEGER NOT NULL DEFAULT 75,
  ADD COLUMN IF NOT EXISTS data_completeness_status VARCHAR(20) NOT NULL DEFAULT 'COMPLETE',
  ADD COLUMN IF NOT EXISTS is_manual_override BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS override_reason TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS override_by UUID,
  ADD COLUMN IF NOT EXISTS override_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS original_impact_score NUMERIC(8,2);

ALTER TABLE public.company_industry_assignments
  ADD COLUMN IF NOT EXISTS enabled_indicators_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS exposure_params_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS saved_profile_name VARCHAR(160) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE TABLE IF NOT EXISTS public.commodity_master (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
  code VARCHAR(60) NOT NULL UNIQUE,
  name VARCHAR(160) NOT NULL,
  category VARCHAR(30) NOT NULL CHECK (category IN ('ENERGY','METALS','AGRICULTURE','SOFT_COMMODITY','INDUSTRIAL_MATERIAL')),
  standard_unit VARCHAR(20) NOT NULL,
  default_currency VARCHAR(8) NOT NULL DEFAULT 'USD',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.commodity_prices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  commodity_id UUID NOT NULL REFERENCES public.commodity_master(id) ON DELETE CASCADE,
  price_date DATE NOT NULL,
  price_decimal NUMERIC(20,4) NOT NULL,
  previous_price_decimal NUMERIC(20,4),
  price_change_pct NUMERIC(10,4),
  unit VARCHAR(20) NOT NULL,
  currency_code VARCHAR(8) NOT NULL,
  source_name VARCHAR(140) NOT NULL DEFAULT 'Market Reference Verified',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(tenant_id, commodity_id, price_date)
);

CREATE TABLE IF NOT EXISTS public.commodity_exposures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  commodity_id UUID NOT NULL REFERENCES public.commodity_master(id) ON DELETE CASCADE,
  exposure_layer VARCHAR(20) NOT NULL CHECK (exposure_layer IN ('PHYSICAL','CONTRACTED','FORECAST','HEDGED')),
  direction VARCHAR(20) NOT NULL CHECK (direction IN ('PURCHASE','SALES','INVENTORY')),
  volume_decimal NUMERIC(20,4) NOT NULL,
  unit VARCHAR(20) NOT NULL,
  price_assumption_decimal NUMERIC(20,4) NOT NULL,
  currency_code VARCHAR(8) NOT NULL,
  exposure_period VARCHAR(30) NOT NULL,
  hedged_ratio_pct NUMERIC(8,2) NOT NULL DEFAULT 0.00,
  notes TEXT NOT NULL DEFAULT '',
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sensitivity_analyses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  domain VARCHAR(25) NOT NULL CHECK (domain IN ('FX','INTEREST_RATE','COMMODITY','INFLATION')),
  analysis_name VARCHAR(180) NOT NULL,
  currency_code VARCHAR(8) NOT NULL,
  baseline_json JSONB NOT NULL,
  shock_assumption_json JSONB NOT NULL,
  methodology_note TEXT NOT NULL,
  affected_exposure_decimal NUMERIC(20,2) NOT NULL,
  estimated_impact_decimal NUMERIC(20,2) NOT NULL,
  confidence_level VARCHAR(20) NOT NULL CHECK (confidence_level IN ('HIGH','MEDIUM','LOW')),
  limitations_text TEXT NOT NULL,
  scenario_comparison_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.calculation_definitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  formula_id VARCHAR(80) NOT NULL UNIQUE,
  latest_version VARCHAR(20) NOT NULL,
  category VARCHAR(40) NOT NULL,
  name VARCHAR(160) NOT NULL,
  description TEXT NOT NULL,
  unit VARCHAR(40) NOT NULL,
  precision_scale SMALLINT NOT NULL DEFAULT 2,
  rounding_policy VARCHAR(40) NOT NULL DEFAULT 'ROUND_HALF_UP',
  null_handling TEXT NOT NULL,
  zero_denominator_handling TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.calculation_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  calculation_id UUID NOT NULL REFERENCES public.calculation_definitions(id) ON DELETE CASCADE,
  version VARCHAR(20) NOT NULL,
  mathematical_formula TEXT NOT NULL,
  input_variables_json JSONB NOT NULL,
  output_variables_json JSONB NOT NULL,
  test_cases_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(calculation_id, version)
);

-- 5. Indexes
CREATE INDEX IF NOT EXISTS idx_pg_budget_alloc_ver ON public.budget_allocations(tenant_id, budget_version_id, period_code);
CREATE INDEX IF NOT EXISTS idx_pg_budget_rev_ver ON public.budget_revision_histories(tenant_id, budget_version_id, created_at);
CREATE INDEX IF NOT EXISTS idx_pg_coa_map_comp ON public.coa_statement_mappings(tenant_id, company_id);
CREATE INDEX IF NOT EXISTS idx_pg_stress_runs_comp ON public.stress_test_runs(tenant_id, company_id, tested_at);
CREATE INDEX IF NOT EXISTS idx_pg_cmd_prices_comp ON public.commodity_prices(tenant_id, commodity_id, price_date);
CREATE INDEX IF NOT EXISTS idx_pg_cmd_exp_comp ON public.commodity_exposures(tenant_id, company_id, commodity_id, exposure_layer);
CREATE INDEX IF NOT EXISTS idx_pg_sens_analyses_comp ON public.sensitivity_analyses(tenant_id, company_id, domain, created_at);
CREATE INDEX IF NOT EXISTS idx_pg_scen_comp_comp ON public.scenario_comparisons(tenant_id, company_id, created_at);

-- 6. Row-Level Security Policies (Tenant & Company Isolation)
ALTER TABLE public.budget_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budget_revision_histories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coa_statement_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scenario_comparisons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stress_test_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commodity_master ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commodity_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commodity_exposures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sensitivity_analyses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calculation_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calculation_versions ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'budget_allocations',
    'budget_revision_histories',
    'coa_statement_mappings',
    'scenario_comparisons',
    'stress_test_runs',
    'commodity_exposures',
    'sensitivity_analyses'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I_select ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY %I_select ON public.%I FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id));',
      tbl, tbl
    );
    EXECUTE format('DROP POLICY IF EXISTS %I_write ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY %I_write ON public.%I FOR ALL USING (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id)) WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id));',
      tbl, tbl
    );
  END LOOP;
END $$;

DROP POLICY IF EXISTS commodity_prices_tenant ON public.commodity_prices;
CREATE POLICY commodity_prices_tenant ON public.commodity_prices
  FOR ALL USING (tenant_id IN (SELECT public.current_user_tenant_ids()))
  WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

DROP POLICY IF EXISTS commodity_master_read ON public.commodity_master;
CREATE POLICY commodity_master_read ON public.commodity_master
  FOR SELECT USING (tenant_id IS NULL OR tenant_id IN (SELECT public.current_user_tenant_ids()));

DROP POLICY IF EXISTS commodity_master_write ON public.commodity_master;
CREATE POLICY commodity_master_write ON public.commodity_master
  FOR ALL USING (tenant_id IN (SELECT public.current_user_tenant_ids()))
  WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()));

DROP POLICY IF EXISTS calculation_definitions_read ON public.calculation_definitions;
CREATE POLICY calculation_definitions_read ON public.calculation_definitions
  FOR SELECT USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS calculation_versions_read ON public.calculation_versions;
CREATE POLICY calculation_versions_read ON public.calculation_versions
  FOR SELECT USING (auth.uid() IS NOT NULL);

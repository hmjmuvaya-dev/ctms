-- Supabase PostgreSQL Migration 0023: Phase 2 Budgeting, Assumptions & Hybrid Cash Flow Forecasts
CREATE TABLE IF NOT EXISTS public.budget_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  budget_code VARCHAR(48) NOT NULL,
  budget_name VARCHAR(160) NOT NULL,
  budget_type VARCHAR(24) NOT NULL DEFAULT 'ANNUAL' CHECK (budget_type IN ('ANNUAL','QUARTERLY','MONTHLY','DEPARTMENT','COST_CENTER','CAPEX','OPEX','REVENUE','CASH_FLOW')),
  fiscal_year VARCHAR(8) NOT NULL,
  period_code VARCHAR(16) NOT NULL,
  version_number INTEGER NOT NULL DEFAULT 1,
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  total_budget_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  total_actual_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  status VARCHAR(24) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','SUBMITTED','IN_REVIEW','APPROVED','REJECTED','PUBLISHED','LOCKED')),
  copied_from_version_id UUID,
  maker_id UUID REFERENCES public.profiles(id),
  reviewer_id UUID REFERENCES public.profiles(id),
  approver_id UUID REFERENCES public.profiles(id),
  published_at TIMESTAMPTZ,
  locked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, budget_code, version_number)
);

CREATE TABLE IF NOT EXISTS public.budget_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  budget_version_id UUID NOT NULL REFERENCES public.budget_versions(id) ON DELETE CASCADE,
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  cost_center_code VARCHAR(32) NOT NULL DEFAULT '',
  period_code VARCHAR(16) NOT NULL,
  category_name VARCHAR(160) NOT NULL,
  account_nature VARCHAR(24) NOT NULL CHECK (account_nature IN ('REVENUE','EXPENSE','CAPEX','CASH_FLOW')),
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  budget_decimal NUMERIC(20,4) NOT NULL,
  actual_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.budget_assumptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  budget_version_id UUID NOT NULL REFERENCES public.budget_versions(id) ON DELETE CASCADE,
  assumption_key VARCHAR(64) NOT NULL,
  assumption_value NUMERIC(20,6) NOT NULL,
  unit VARCHAR(32) NOT NULL,
  source VARCHAR(120) NOT NULL DEFAULT 'Budget Planning',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.financial_assumptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  category VARCHAR(24) NOT NULL CHECK (category IN ('REVENUE','COST','WORKING_CAPITAL','TREASURY','MACRO','CAPEX')),
  assumption_key VARCHAR(64) NOT NULL,
  assumption_name VARCHAR(160) NOT NULL,
  value_decimal NUMERIC(20,6) NOT NULL,
  unit VARCHAR(32) NOT NULL,
  source VARCHAR(120) NOT NULL DEFAULT 'Manual',
  effective_period VARCHAR(32) NOT NULL,
  owner VARCHAR(120) NOT NULL,
  confidence VARCHAR(16) NOT NULL DEFAULT 'MEDIUM' CHECK (confidence IN ('HIGH','MEDIUM','LOW')),
  approval_status VARCHAR(16) NOT NULL DEFAULT 'DRAFT' CHECK (approval_status IN ('DRAFT','SUBMITTED','APPROVED','REJECTED')),
  version_number INTEGER NOT NULL DEFAULT 1,
  scenario_id UUID REFERENCES public.scenarios(id) ON DELETE SET NULL,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.assumption_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assumption_id UUID NOT NULL REFERENCES public.financial_assumptions(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  value_decimal NUMERIC(20,6) NOT NULL,
  source VARCHAR(120) NOT NULL,
  confidence VARCHAR(16) NOT NULL,
  changed_by UUID REFERENCES public.profiles(id),
  change_reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (assumption_id, version_number)
);

CREATE TABLE IF NOT EXISTS public.capex_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  budget_version_id UUID REFERENCES public.budget_versions(id) ON DELETE SET NULL,
  project_name VARCHAR(160) NOT NULL,
  asset_category VARCHAR(48) NOT NULL DEFAULT 'MACHINERY',
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  planned_amount_decimal NUMERIC(20,4) NOT NULL,
  investment_date DATE NOT NULL,
  payment_schedule VARCHAR(48) NOT NULL DEFAULT 'MILESTONE',
  useful_life_years INTEGER NOT NULL DEFAULT 5,
  approval_status VARCHAR(16) NOT NULL DEFAULT 'DRAFT' CHECK (approval_status IN ('DRAFT','SUBMITTED','APPROVED','REJECTED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.opex_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  budget_version_id UUID REFERENCES public.budget_versions(id) ON DELETE SET NULL,
  cost_center_code VARCHAR(32) NOT NULL DEFAULT '',
  expense_category VARCHAR(120) NOT NULL,
  period_code VARCHAR(16) NOT NULL,
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  planned_amount_decimal NUMERIC(20,4) NOT NULL,
  driver_notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.revenue_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  budget_version_id UUID REFERENCES public.budget_versions(id) ON DELETE SET NULL,
  stream_name VARCHAR(120) NOT NULL,
  period_code VARCHAR(16) NOT NULL,
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  volume_decimal NUMERIC(20,4) NOT NULL DEFAULT 1,
  unit_price_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  planned_revenue_decimal NUMERIC(20,4) NOT NULL,
  seasonality_factor NUMERIC(8,4) NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.expense_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  budget_version_id UUID REFERENCES public.budget_versions(id) ON DELETE SET NULL,
  expense_type VARCHAR(24) NOT NULL CHECK (expense_type IN ('COGS','PAYROLL','ENERGY','LOGISTICS','RAW_MATERIAL','OTHER')),
  period_code VARCHAR(16) NOT NULL,
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  planned_amount_decimal NUMERIC(20,4) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.forecast_models (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  model_name VARCHAR(160) NOT NULL,
  granularity VARCHAR(24) NOT NULL CHECK (granularity IN ('DAILY','WEEKLY','THIRTEEN_WEEK','MONTHLY','QUARTERLY','ANNUAL')),
  cash_flow_method VARCHAR(16) NOT NULL DEFAULT 'HYBRID' CHECK (cash_flow_method IN ('DIRECT','INDIRECT','HYBRID')),
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE',
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.forecast_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  forecast_model_id UUID NOT NULL REFERENCES public.forecast_models(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL DEFAULT 1,
  version_label VARCHAR(120) NOT NULL,
  start_date DATE NOT NULL,
  horizon_count INTEGER NOT NULL DEFAULT 13,
  reconciliation_status VARCHAR(24) NOT NULL DEFAULT 'RECONCILED' CHECK (reconciliation_status IN ('RECONCILED','VARIANCE_DETECTED','INSUFFICIENT_DATA','MAPPING_REQUIRED')),
  beginning_cash_decimal NUMERIC(20,4) NOT NULL,
  ending_cash_decimal NUMERIC(20,4) NOT NULL,
  direct_ocf_total NUMERIC(20,4) NOT NULL,
  indirect_ocf_total NUMERIC(20,4),
  variance_decimal NUMERIC(20,4) DEFAULT 0,
  approval_status VARCHAR(16) NOT NULL DEFAULT 'DRAFT' CHECK (approval_status IN ('DRAFT','SUBMITTED','APPROVED','PUBLISHED')),
  is_locked BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES public.profiles(id),
  approved_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (forecast_model_id, version_number)
);

CREATE TABLE IF NOT EXISTS public.forecast_periods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  forecast_version_id UUID NOT NULL REFERENCES public.forecast_versions(id) ON DELETE CASCADE,
  period_index INTEGER NOT NULL,
  period_label VARCHAR(48) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  beginning_cash_decimal NUMERIC(20,4) NOT NULL,
  ending_cash_decimal NUMERIC(20,4) NOT NULL,
  UNIQUE (forecast_version_id, period_index)
);

CREATE TABLE IF NOT EXISTS public.forecast_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  forecast_version_id UUID NOT NULL REFERENCES public.forecast_versions(id) ON DELETE CASCADE,
  forecast_period_id UUID NOT NULL REFERENCES public.forecast_periods(id) ON DELETE CASCADE,
  line_method VARCHAR(16) NOT NULL CHECK (line_method IN ('DIRECT','INDIRECT')),
  section VARCHAR(16) NOT NULL CHECK (section IN ('OPERATING','INVESTING','FINANCING')),
  line_code VARCHAR(48) NOT NULL,
  line_label VARCHAR(160) NOT NULL,
  direction VARCHAR(16) NOT NULL CHECK (direction IN ('INFLOW','OUTFLOW','ADJUSTMENT')),
  amount_decimal NUMERIC(20,4) NOT NULL,
  source_reference VARCHAR(120) NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS public.forecast_actual_comparisons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  forecast_version_id UUID NOT NULL REFERENCES public.forecast_versions(id) ON DELETE CASCADE,
  period_label VARCHAR(48) NOT NULL,
  forecast_cash_flow_decimal NUMERIC(20,4) NOT NULL,
  actual_cash_flow_decimal NUMERIC(20,4) NOT NULL,
  variance_decimal NUMERIC(20,4) NOT NULL,
  accuracy_pct NUMERIC(8,2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Supabase PostgreSQL Migration 0022: Phase 2 Inventory & Working Capital
CREATE TABLE IF NOT EXISTS public.inventory_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  code VARCHAR(32) NOT NULL,
  name VARCHAR(120) NOT NULL,
  location_type VARCHAR(24) NOT NULL DEFAULT 'WAREHOUSE' CHECK (location_type IN ('WAREHOUSE','PLANT','STORE','PORT_STOCKPILE')),
  status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, code)
);

CREATE TABLE IF NOT EXISTS public.inventory_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  sku VARCHAR(48) NOT NULL,
  item_name VARCHAR(160) NOT NULL,
  category VARCHAR(48) NOT NULL DEFAULT 'RAW_MATERIAL',
  unit_of_measure VARCHAR(24) NOT NULL DEFAULT 'UNIT',
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  valuation_method VARCHAR(24) NOT NULL DEFAULT 'WEIGHTED_AVERAGE' CHECK (valuation_method IN ('FIFO','WEIGHTED_AVERAGE')),
  standard_unit_cost_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  reorder_level_qty NUMERIC(16,4) NOT NULL DEFAULT 0,
  status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE')),
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, sku)
);

CREATE TABLE IF NOT EXISTS public.inventory_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES public.inventory_items(id) ON DELETE RESTRICT,
  location_id UUID NOT NULL REFERENCES public.inventory_locations(id) ON DELETE RESTRICT,
  movement_type VARCHAR(24) NOT NULL CHECK (movement_type IN ('OPENING','RECEIPT','ISSUE','TRANSFER_IN','TRANSFER_OUT','ADJUSTMENT')),
  movement_date DATE NOT NULL,
  quantity_decimal NUMERIC(16,4) NOT NULL,
  unit_cost_decimal NUMERIC(20,4) NOT NULL CHECK (unit_cost_decimal >= 0),
  total_cost_decimal NUMERIC(20,4) NOT NULL,
  reference_number VARCHAR(120) NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.inventory_balances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES public.inventory_items(id) ON DELETE CASCADE,
  location_id UUID NOT NULL REFERENCES public.inventory_locations(id) ON DELETE CASCADE,
  quantity_on_hand NUMERIC(16,4) NOT NULL DEFAULT 0,
  weighted_avg_cost_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  total_value_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  last_movement_date DATE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (item_id, location_id)
);

CREATE TABLE IF NOT EXISTS public.inventory_valuations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  valuation_date DATE NOT NULL,
  valuation_method VARCHAR(24) NOT NULL CHECK (valuation_method IN ('FIFO','WEIGHTED_AVERAGE')),
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  total_quantity NUMERIC(16,4) NOT NULL,
  total_value_decimal NUMERIC(20,4) NOT NULL,
  cogs_recognized_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  breakdown_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.inventory_forecasts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  period_code VARCHAR(16) NOT NULL,
  target_dio_days NUMERIC(8,2) NOT NULL,
  projected_cogs_decimal NUMERIC(20,4) NOT NULL,
  projected_ending_inventory_decimal NUMERIC(20,4) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.working_capital_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  period_code VARCHAR(16) NOT NULL,
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  dso_days NUMERIC(8,2),
  dpo_days NUMERIC(8,2),
  dio_days NUMERIC(8,2),
  ccc_days NUMERIC(8,2),
  operating_nwc_decimal NUMERIC(20,4) NOT NULL,
  nwc_change_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  wc_requirement_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  ar_turnover NUMERIC(10,4),
  ap_turnover NUMERIC(10,4),
  inventory_turnover NUMERIC(10,4),
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, period_code, currency_code)
);

CREATE TABLE IF NOT EXISTS public.working_capital_assumptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  target_dso_days NUMERIC(8,2) NOT NULL DEFAULT 45,
  target_dpo_days NUMERIC(8,2) NOT NULL DEFAULT 40,
  target_dio_days NUMERIC(8,2) NOT NULL DEFAULT 45,
  safety_stock_buffer_pct NUMERIC(6,2) NOT NULL DEFAULT 10,
  revenue_growth_assumption_pct NUMERIC(8,4) NOT NULL DEFAULT 8,
  effective_period VARCHAR(16) NOT NULL,
  owner VARCHAR(120) NOT NULL DEFAULT 'Finance Manager',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, effective_period)
);

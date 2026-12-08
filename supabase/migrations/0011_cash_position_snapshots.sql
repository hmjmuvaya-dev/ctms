-- Supabase PostgreSQL Migration 0011: Cash Position Snapshots
CREATE TABLE IF NOT EXISTS public.cash_position_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
  snapshot_date DATE NOT NULL,
  currency_code CHAR(3) NOT NULL CHECK (currency_code ~ '^[A-Z]{3}$'),
  total_cash NUMERIC(20, 4) NOT NULL,
  restricted_cash NUMERIC(20, 4) NOT NULL,
  blocked_cash NUMERIC(20, 4) NOT NULL DEFAULT 0,
  available_cash NUMERIC(20, 4) NOT NULL,
  minimum_operating_cash NUMERIC(20, 4) NOT NULL DEFAULT 0,
  excess_cash NUMERIC(20, 4) NOT NULL,
  required_liquidity NUMERIC(20, 4),
  cash_position_gap NUMERIC(20, 4),
  calculation_version VARCHAR(24) NOT NULL DEFAULT '1.0.0',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  calculated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  calculated_by UUID NOT NULL REFERENCES public.profiles(id),
  UNIQUE (tenant_id, company_id, snapshot_date, currency_code)
);

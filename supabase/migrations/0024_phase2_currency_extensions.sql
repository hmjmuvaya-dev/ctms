-- Supabase PostgreSQL Migration 0024: Phase 2 Currency Extensions, Sources, Conversions & Revaluation Runs
ALTER TABLE public.exchange_rates
  ADD COLUMN IF NOT EXISTS rate_type VARCHAR(24) NOT NULL DEFAULT 'SPOT'
    CHECK (rate_type IN ('SPOT','CLOSING','AVERAGE','HISTORICAL','BUDGET','FORECAST','MANUAL_OVERRIDE')),
  ADD COLUMN IF NOT EXISTS approval_status VARCHAR(24) NOT NULL DEFAULT 'APPROVED'
    CHECK (approval_status IN ('DRAFT','SUBMITTED','APPROVED','REJECTED')),
  ADD COLUMN IF NOT EXISTS retrieval_date TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.exchange_rate_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(48) NOT NULL UNIQUE,
  name VARCHAR(160) NOT NULL,
  reliability_tier VARCHAR(24) NOT NULL DEFAULT 'OFFICIAL' CHECK (reliability_tier IN ('OFFICIAL','MARKET_FEED','TREASURY_MANUAL')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.fx_conversion_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
  source_currency VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  target_currency VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  source_amount_decimal NUMERIC(20,4) NOT NULL,
  exchange_rate_decimal NUMERIC(20,8) NOT NULL,
  rate_type VARCHAR(24) NOT NULL DEFAULT 'SPOT',
  converted_amount_decimal NUMERIC(20,4) NOT NULL,
  rate_effective_date DATE NOT NULL,
  context_entity VARCHAR(64) NOT NULL DEFAULT '',
  context_entity_id VARCHAR(64) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.currency_revaluation_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  period_code VARCHAR(16) NOT NULL,
  revaluation_date DATE NOT NULL,
  reporting_currency VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  unrealized_fx_gain_loss_decimal NUMERIC(20,4) NOT NULL,
  details_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

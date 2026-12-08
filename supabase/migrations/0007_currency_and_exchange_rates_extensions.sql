-- Supabase PostgreSQL Migration 0007: Currencies & Exchange Rate Constraints
CREATE TABLE IF NOT EXISTS public.currencies (
  code CHAR(3) PRIMARY KEY CHECK (code ~ '^[A-Z]{3}$'),
  name TEXT NOT NULL,
  symbol VARCHAR(8) NOT NULL,
  decimal_places SMALLINT NOT NULL DEFAULT 2 CHECK (decimal_places BETWEEN 0 AND 4),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.exchange_rates
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.profiles(id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'uq_exchange_rates_tenant_pair_date'
  ) THEN
    ALTER TABLE public.exchange_rates
      ADD CONSTRAINT uq_exchange_rates_tenant_pair_date
      UNIQUE (tenant_id, from_currency, to_currency, effective_date);
  END IF;
END $$;

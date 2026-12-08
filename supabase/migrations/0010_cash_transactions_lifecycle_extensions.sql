-- Supabase PostgreSQL Migration 0010: Cash Transaction Lifecycle Extensions (DRAFT/SUBMITTED/APPROVED/REJECTED/CANCELLED)
ALTER TABLE public.cash_transactions
  ADD COLUMN IF NOT EXISTS transaction_number VARCHAR(40),
  ADD COLUMN IF NOT EXISTS value_date DATE,
  ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES public.cash_flow_categories(id),
  ADD COLUMN IF NOT EXISTS exchange_rate NUMERIC(20, 8),
  ADD COLUMN IF NOT EXISTS base_currency_amount NUMERIC(20, 4),
  ADD COLUMN IF NOT EXISTS counterparty_id UUID REFERENCES public.counterparty_master(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reference_number TEXT,
  ADD COLUMN IF NOT EXISTS source_type VARCHAR(24) NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN IF NOT EXISTS submitted_by UUID REFERENCES public.profiles(id),
  ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reversal_of_id UUID REFERENCES public.cash_transactions(id),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.cash_transactions
  DROP CONSTRAINT IF EXISTS cash_transactions_status_check;

ALTER TABLE public.cash_transactions
  ADD CONSTRAINT cash_transactions_status_check
  CHECK (status IN ('DRAFT', 'SUBMITTED', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'CANCELLED'));

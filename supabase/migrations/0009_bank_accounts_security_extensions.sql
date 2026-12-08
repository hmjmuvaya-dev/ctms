-- Supabase PostgreSQL Migration 0009: Bank Account Security & Opening Balance Extensions
ALTER TABLE public.bank_accounts
  ADD COLUMN IF NOT EXISTS bank_master_id UUID REFERENCES public.bank_master(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS account_number_encrypted TEXT,
  ADD COLUMN IF NOT EXISTS account_number_masked VARCHAR(64) NOT NULL DEFAULT '****',
  ADD COLUMN IF NOT EXISTS opening_balance NUMERIC(20, 4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS opening_balance_date DATE NOT NULL DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.profiles(id);

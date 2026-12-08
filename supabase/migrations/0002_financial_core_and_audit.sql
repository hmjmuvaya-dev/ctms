-- Supabase PostgreSQL Migration 0002: Profiles, RBAC Memberships, Cash, Treasury, Planning & Audit
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  is_super_admin BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  group_id UUID REFERENCES public.corporate_groups(id) ON DELETE CASCADE,
  company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  role_code VARCHAR(40) NOT NULL,
  scope VARCHAR(20) NOT NULL CHECK (scope IN ('GROUP','COMPANY','BRANCH','DEPARTMENT','OWN')),
  approval_limit NUMERIC(20, 4) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.bank_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  account_name TEXT NOT NULL,
  bank_name TEXT NOT NULL,
  account_number TEXT NOT NULL,
  account_type VARCHAR(24) NOT NULL CHECK (account_type IN ('OPERATING','CASH_ON_HAND','ESCROW','TREASURY_POOL')),
  currency_code VARCHAR(3) NOT NULL,
  balance NUMERIC(20, 4) NOT NULL DEFAULT 0,
  restricted_amount NUMERIC(20, 4) NOT NULL DEFAULT 0,
  blocked_amount NUMERIC(20, 4) NOT NULL DEFAULT 0,
  minimum_operating_cash NUMERIC(20, 4) NOT NULL DEFAULT 0,
  last_synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.cash_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  bank_account_id UUID NOT NULL REFERENCES public.bank_accounts(id) ON DELETE CASCADE,
  fiscal_period_id UUID REFERENCES public.fiscal_periods(id) ON DELETE SET NULL,
  direction VARCHAR(12) NOT NULL CHECK (direction IN ('INFLOW','OUTFLOW')),
  category VARCHAR(20) NOT NULL CHECK (category IN ('OPERATING','INVESTING','FINANCING')),
  direct_line_type VARCHAR(40) NOT NULL,
  description TEXT NOT NULL,
  counterparty TEXT NOT NULL DEFAULT '',
  currency_code VARCHAR(3) NOT NULL,
  amount NUMERIC(20, 4) NOT NULL CHECK (amount >= 0),
  transaction_date DATE NOT NULL,
  is_intercompany BOOLEAN NOT NULL DEFAULT FALSE,
  intercompany_counterparty_id UUID REFERENCES public.companies(id),
  status VARCHAR(24) NOT NULL DEFAULT 'PENDING_APPROVAL' CHECK (status IN ('DRAFT','PENDING_APPROVAL','APPROVED','REJECTED')),
  maker_id UUID NOT NULL REFERENCES public.profiles(id),
  checker_id UUID REFERENCES public.profiles(id),
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(company_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS public.treasury_instruments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  instrument_type VARCHAR(24) NOT NULL CHECK (instrument_type IN ('DEPOSIT','INVESTMENT','LOAN','CREDIT_FACILITY')),
  name TEXT NOT NULL,
  counterparty_bank TEXT NOT NULL,
  currency_code VARCHAR(3) NOT NULL,
  principal NUMERIC(20, 4) NOT NULL,
  outstanding NUMERIC(20, 4) NOT NULL,
  annual_interest_rate_pct NUMERIC(8, 4) NOT NULL,
  day_count_basis INT NOT NULL DEFAULT 365 CHECK (day_count_basis IN (360, 365)),
  start_date DATE NOT NULL,
  maturity_date DATE NOT NULL,
  covenant_min_dscr NUMERIC(8, 4),
  status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','MATURED','SETTLED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  company_id UUID,
  actor_id UUID NOT NULL,
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  before_json JSONB,
  after_json JSONB,
  ip_address INET,
  correlation_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

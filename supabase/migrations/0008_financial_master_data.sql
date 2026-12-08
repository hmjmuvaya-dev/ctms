-- Supabase PostgreSQL Migration 0008: Financial Master Data Tables
CREATE TABLE IF NOT EXISTS public.bank_master (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(24) NOT NULL UNIQUE,
  name TEXT NOT NULL,
  swift_code VARCHAR(16) NOT NULL DEFAULT '',
  country_code CHAR(2) NOT NULL DEFAULT 'ID',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.cash_flow_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_code VARCHAR(40) NOT NULL UNIQUE,
  category_name TEXT NOT NULL,
  cash_flow_section VARCHAR(20) NOT NULL CHECK (cash_flow_section IN ('OPERATING', 'INVESTING', 'FINANCING')),
  direction_rule VARCHAR(12) NOT NULL CHECK (direction_rule IN ('INFLOW', 'OUTFLOW', 'BOTH')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.transaction_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  code VARCHAR(40) NOT NULL,
  name TEXT NOT NULL,
  cash_flow_category_id UUID REFERENCES public.cash_flow_categories(id),
  direction VARCHAR(12) NOT NULL CHECK (direction IN ('INFLOW', 'OUTFLOW', 'BOTH')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, code)
);

CREATE TABLE IF NOT EXISTS public.account_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  code VARCHAR(40) NOT NULL,
  name TEXT NOT NULL,
  statement_type VARCHAR(20) NOT NULL CHECK (statement_type IN ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, code)
);

CREATE TABLE IF NOT EXISTS public.payment_methods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(32) NOT NULL UNIQUE,
  name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.counterparty_master (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
  code VARCHAR(32) NOT NULL,
  name TEXT NOT NULL,
  counterparty_type VARCHAR(24) NOT NULL CHECK (counterparty_type IN ('CUSTOMER', 'SUPPLIER', 'BANK', 'TAX_AUTHORITY', 'INTERCOMPANY', 'OTHER')),
  tax_id TEXT NOT NULL DEFAULT '',
  status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, code)
);

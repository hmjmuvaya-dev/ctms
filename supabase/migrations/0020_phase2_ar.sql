-- Supabase PostgreSQL Migration 0020: Phase 2 Accounts Receivable
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  customer_code VARCHAR(48) NOT NULL,
  customer_name VARCHAR(160) NOT NULL,
  customer_type VARCHAR(24) NOT NULL DEFAULT 'CORPORATE' CHECK (customer_type IN ('CORPORATE','RETAIL','GOVERNMENT','INTERCOMPANY','EXPORT')),
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  credit_limit_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  payment_terms_days INTEGER NOT NULL DEFAULT 30 CHECK (payment_terms_days >= 0),
  credit_risk_category VARCHAR(16) NOT NULL DEFAULT 'LOW' CHECK (credit_risk_category IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  contact_email VARCHAR(160) NOT NULL DEFAULT '',
  contact_phone VARCHAR(48) NOT NULL DEFAULT '',
  tax_id VARCHAR(64) NOT NULL DEFAULT '',
  status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','ON_HOLD','INACTIVE')),
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, customer_code)
);

CREATE TABLE IF NOT EXISTS public.customer_credit_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL UNIQUE REFERENCES public.customers(id) ON DELETE CASCADE,
  avg_collection_delay_days NUMERIC(8,2) NOT NULL DEFAULT 0,
  historical_collection_rate_pct NUMERIC(6,2) NOT NULL DEFAULT 95.00,
  default_collection_probability NUMERIC(6,4) NOT NULL DEFAULT 0.9200,
  credit_score INTEGER NOT NULL DEFAULT 80 CHECK (credit_score BETWEEN 0 AND 100),
  last_reviewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID REFERENCES public.profiles(id)
);

CREATE TABLE IF NOT EXISTS public.customer_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  invoice_number VARCHAR(64) NOT NULL,
  invoice_date DATE NOT NULL,
  due_date DATE NOT NULL,
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  subtotal_decimal NUMERIC(20,4) NOT NULL,
  tax_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  invoice_amount_decimal NUMERIC(20,4) NOT NULL CHECK (invoice_amount_decimal > 0),
  paid_amount_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  credited_amount_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  written_off_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  outstanding_decimal NUMERIC(20,4) NOT NULL,
  collection_probability NUMERIC(6,4) NOT NULL DEFAULT 0.9000,
  probability_source VARCHAR(64) NOT NULL DEFAULT 'HISTORICAL_PROFILE',
  status VARCHAR(24) NOT NULL DEFAULT 'POSTED' CHECK (status IN ('DRAFT','SUBMITTED','APPROVED','POSTED','PARTIALLY_PAID','PAID','OVERDUE','CANCELLED')),
  source_reference VARCHAR(120) NOT NULL DEFAULT '',
  supporting_document_ref TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES public.profiles(id),
  approved_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, invoice_number)
);

CREATE TABLE IF NOT EXISTS public.customer_invoice_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_invoice_id UUID NOT NULL REFERENCES public.customer_invoices(id) ON DELETE CASCADE,
  line_no INTEGER NOT NULL,
  description TEXT NOT NULL,
  quantity_decimal NUMERIC(16,4) NOT NULL DEFAULT 1,
  unit_price_decimal NUMERIC(20,4) NOT NULL,
  tax_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  line_total_decimal NUMERIC(20,4) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.customer_receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  bank_account_id UUID REFERENCES public.bank_accounts(id) ON DELETE SET NULL,
  receipt_number VARCHAR(64) NOT NULL,
  receipt_date DATE NOT NULL,
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  amount_decimal NUMERIC(20,4) NOT NULL CHECK (amount_decimal > 0),
  allocated_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  unallocated_decimal NUMERIC(20,4) NOT NULL,
  payment_method VARCHAR(32) NOT NULL DEFAULT 'BANK_TRANSFER',
  reference_number VARCHAR(120) NOT NULL DEFAULT '',
  status VARCHAR(16) NOT NULL DEFAULT 'POSTED' CHECK (status IN ('DRAFT','POSTED','REVERSED')),
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, receipt_number)
);

CREATE TABLE IF NOT EXISTS public.customer_receipt_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  receipt_id UUID NOT NULL REFERENCES public.customer_receipts(id) ON DELETE CASCADE,
  invoice_id UUID NOT NULL REFERENCES public.customer_invoices(id) ON DELETE RESTRICT,
  allocated_amount_decimal NUMERIC(20,4) NOT NULL CHECK (allocated_amount_decimal > 0),
  allocation_date DATE NOT NULL,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (receipt_id, invoice_id)
);

CREATE TABLE IF NOT EXISTS public.customer_credit_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  invoice_id UUID REFERENCES public.customer_invoices(id) ON DELETE SET NULL,
  credit_note_number VARCHAR(64) NOT NULL,
  issue_date DATE NOT NULL,
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  amount_decimal NUMERIC(20,4) NOT NULL CHECK (amount_decimal > 0),
  reason TEXT NOT NULL DEFAULT '',
  status VARCHAR(16) NOT NULL DEFAULT 'POSTED' CHECK (status IN ('DRAFT','POSTED','VOID')),
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, credit_note_number)
);

CREATE TABLE IF NOT EXISTS public.collection_forecasts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  invoice_id UUID NOT NULL REFERENCES public.customer_invoices(id) ON DELETE CASCADE,
  scenario_case VARCHAR(24) NOT NULL CHECK (scenario_case IN ('OPTIMISTIC','BASE','CONSERVATIVE')),
  expected_date DATE NOT NULL,
  outstanding_decimal NUMERIC(20,4) NOT NULL,
  collection_probability NUMERIC(6,4) NOT NULL,
  manual_adjustment_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  expected_collection_decimal NUMERIC(20,4) NOT NULL,
  probability_source VARCHAR(64) NOT NULL DEFAULT 'HISTORICAL_BEHAVIOR',
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.receivable_aging_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  reference_date DATE NOT NULL,
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  current_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  bucket_1_30_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  bucket_31_60_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  bucket_61_90_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  bucket_91_120_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  bucket_over_120_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  total_ar_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  snapshot_payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, reference_date, currency_code)
);

CREATE TABLE IF NOT EXISTS public.collection_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  invoice_id UUID REFERENCES public.customer_invoices(id) ON DELETE SET NULL,
  action_type VARCHAR(24) NOT NULL CHECK (action_type IN ('REMINDER_EMAIL','CALL','ESCALATION','PAYMENT_PROMISE','DISPUTE_REVIEW')),
  action_date DATE NOT NULL,
  promised_payment_date DATE,
  notes TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

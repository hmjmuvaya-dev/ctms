-- Supabase PostgreSQL Migration 0021: Phase 2 Accounts Payable
CREATE TABLE IF NOT EXISTS public.vendors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  vendor_code VARCHAR(48) NOT NULL,
  vendor_name VARCHAR(160) NOT NULL,
  vendor_category VARCHAR(32) NOT NULL DEFAULT 'RAW_MATERIAL' CHECK (vendor_category IN ('RAW_MATERIAL','LOGISTICS','UTILITY','CONTRACTOR','IT_SAAS','PROFESSIONAL','OTHER')),
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  payment_terms_days INTEGER NOT NULL DEFAULT 30 CHECK (payment_terms_days >= 0),
  bank_name VARCHAR(120) NOT NULL DEFAULT '',
  bank_account_encrypted TEXT,
  bank_account_masked VARCHAR(32) NOT NULL DEFAULT '****',
  tax_id VARCHAR(64) NOT NULL DEFAULT '',
  risk_classification VARCHAR(16) NOT NULL DEFAULT 'LOW' CHECK (risk_classification IN ('LOW','MEDIUM','HIGH')),
  status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','BLOCKED','INACTIVE')),
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, vendor_code)
);

CREATE TABLE IF NOT EXISTS public.vendor_credit_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  vendor_id UUID NOT NULL UNIQUE REFERENCES public.vendors(id) ON DELETE CASCADE,
  early_discount_pct NUMERIC(6,2) NOT NULL DEFAULT 0,
  early_discount_days INTEGER NOT NULL DEFAULT 0,
  criticality_tier VARCHAR(24) NOT NULL DEFAULT 'STANDARD' CHECK (criticality_tier IN ('CRITICAL','STRATEGIC','STANDARD')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.vendor_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  vendor_id UUID NOT NULL REFERENCES public.vendors(id) ON DELETE RESTRICT,
  invoice_number VARCHAR(64) NOT NULL,
  invoice_date DATE NOT NULL,
  due_date DATE NOT NULL,
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  subtotal_decimal NUMERIC(20,4) NOT NULL,
  tax_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  invoice_amount_decimal NUMERIC(20,4) NOT NULL CHECK (invoice_amount_decimal > 0),
  paid_amount_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  credited_amount_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  outstanding_decimal NUMERIC(20,4) NOT NULL,
  early_discount_pct NUMERIC(6,2) NOT NULL DEFAULT 0,
  early_discount_deadline DATE,
  payment_priority VARCHAR(16) NOT NULL DEFAULT 'NORMAL' CHECK (payment_priority IN ('CRITICAL','HIGH','NORMAL','DEFERRABLE')),
  payment_status VARCHAR(24) NOT NULL DEFAULT 'UNPAID' CHECK (payment_status IN ('UNPAID','PARTIAL','PAID','SCHEDULED','OVERDUE')),
  approval_status VARCHAR(24) NOT NULL DEFAULT 'SUBMITTED' CHECK (approval_status IN ('DRAFT','SUBMITTED','APPROVED','REJECTED')),
  attachment_ref TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES public.profiles(id),
  approved_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, vendor_id, invoice_number)
);

CREATE TABLE IF NOT EXISTS public.vendor_invoice_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_invoice_id UUID NOT NULL REFERENCES public.vendor_invoices(id) ON DELETE CASCADE,
  line_no INTEGER NOT NULL,
  description TEXT NOT NULL,
  quantity_decimal NUMERIC(16,4) NOT NULL DEFAULT 1,
  unit_price_decimal NUMERIC(20,4) NOT NULL,
  tax_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  line_total_decimal NUMERIC(20,4) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.vendor_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  vendor_id UUID NOT NULL REFERENCES public.vendors(id) ON DELETE RESTRICT,
  bank_account_id UUID REFERENCES public.bank_accounts(id) ON DELETE SET NULL,
  payment_number VARCHAR(64) NOT NULL,
  payment_date DATE NOT NULL,
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  amount_decimal NUMERIC(20,4) NOT NULL CHECK (amount_decimal > 0),
  allocated_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  status VARCHAR(24) NOT NULL DEFAULT 'RECORDED' CHECK (status IN ('PLANNED','APPROVED','RECORDED','CANCELLED')),
  reference_number VARCHAR(120) NOT NULL DEFAULT '',
  created_by UUID REFERENCES public.profiles(id),
  approved_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, payment_number)
);

CREATE TABLE IF NOT EXISTS public.vendor_payment_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  payment_id UUID NOT NULL REFERENCES public.vendor_payments(id) ON DELETE CASCADE,
  invoice_id UUID NOT NULL REFERENCES public.vendor_invoices(id) ON DELETE RESTRICT,
  allocated_amount_decimal NUMERIC(20,4) NOT NULL CHECK (allocated_amount_decimal > 0),
  allocation_date DATE NOT NULL,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (payment_id, invoice_id)
);

CREATE TABLE IF NOT EXISTS public.vendor_credit_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  vendor_id UUID NOT NULL REFERENCES public.vendors(id) ON DELETE RESTRICT,
  invoice_id UUID REFERENCES public.vendor_invoices(id) ON DELETE SET NULL,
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

CREATE TABLE IF NOT EXISTS public.payment_forecasts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  invoice_id UUID NOT NULL REFERENCES public.vendor_invoices(id) ON DELETE CASCADE,
  planned_payment_date DATE NOT NULL,
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  planned_amount_decimal NUMERIC(20,4) NOT NULL,
  discount_captured_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  cash_available_before NUMERIC(20,4) NOT NULL DEFAULT 0,
  cash_available_after NUMERIC(20,4) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.payable_aging_snapshots (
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
  total_ap_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  snapshot_payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, reference_date, currency_code)
);

CREATE TABLE IF NOT EXISTS public.payment_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  plan_name VARCHAR(120) NOT NULL,
  vendor_invoice_id UUID NOT NULL REFERENCES public.vendor_invoices(id) ON DELETE CASCADE,
  proposed_payment_date DATE NOT NULL,
  proposed_amount_decimal NUMERIC(20,4) NOT NULL CHECK (proposed_amount_decimal > 0),
  priority VARCHAR(16) NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('CRITICAL','HIGH','NORMAL','DEFERRABLE')),
  cash_check_status VARCHAR(16) NOT NULL DEFAULT 'SUFFICIENT' CHECK (cash_check_status IN ('SUFFICIENT','TIGHT','DEFICIT')),
  approval_status VARCHAR(16) NOT NULL DEFAULT 'DRAFT' CHECK (approval_status IN ('DRAFT','SUBMITTED','APPROVED','REJECTED','CANCELLED')),
  notes TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES public.profiles(id),
  approved_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

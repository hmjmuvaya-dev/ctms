-- CTMS Enterprise Phase 2 Runtime Migration 0005: Accounts Receivable & Accounts Payable
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  customer_code TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_type TEXT NOT NULL DEFAULT 'CORPORATE' CHECK (customer_type IN ('CORPORATE','RETAIL','GOVERNMENT','INTERCOMPANY','EXPORT')),
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  credit_limit_decimal TEXT NOT NULL DEFAULT '0.00',
  payment_terms_days INTEGER NOT NULL DEFAULT 30 CHECK (payment_terms_days >= 0),
  credit_risk_category TEXT NOT NULL DEFAULT 'LOW' CHECK (credit_risk_category IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  contact_email TEXT NOT NULL DEFAULT '',
  contact_phone TEXT NOT NULL DEFAULT '',
  tax_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','ON_HOLD','INACTIVE')),
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, customer_code)
);

CREATE TABLE IF NOT EXISTS customer_credit_profiles (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  customer_id TEXT NOT NULL UNIQUE REFERENCES customers(id) ON DELETE CASCADE,
  avg_collection_delay_days TEXT NOT NULL DEFAULT '0.0',
  historical_collection_rate_pct TEXT NOT NULL DEFAULT '95.00',
  default_collection_probability TEXT NOT NULL DEFAULT '0.9200',
  credit_score INTEGER NOT NULL DEFAULT 80 CHECK (credit_score BETWEEN 0 AND 100),
  last_reviewed_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS customer_invoices (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  invoice_number TEXT NOT NULL,
  invoice_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  subtotal_decimal TEXT NOT NULL,
  tax_decimal TEXT NOT NULL DEFAULT '0.00',
  invoice_amount_decimal TEXT NOT NULL,
  paid_amount_decimal TEXT NOT NULL DEFAULT '0.00',
  credited_amount_decimal TEXT NOT NULL DEFAULT '0.00',
  written_off_decimal TEXT NOT NULL DEFAULT '0.00',
  outstanding_decimal TEXT NOT NULL,
  collection_probability TEXT NOT NULL DEFAULT '0.9000',
  probability_source TEXT NOT NULL DEFAULT 'HISTORICAL_PROFILE',
  status TEXT NOT NULL DEFAULT 'POSTED' CHECK (status IN ('DRAFT','SUBMITTED','APPROVED','POSTED','PARTIALLY_PAID','PAID','OVERDUE','CANCELLED')),
  source_reference TEXT NOT NULL DEFAULT '',
  supporting_document_ref TEXT NOT NULL DEFAULT '',
  created_by TEXT REFERENCES users(id),
  approved_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, invoice_number)
);

CREATE TABLE IF NOT EXISTS customer_invoice_lines (
  id TEXT PRIMARY KEY,
  customer_invoice_id TEXT NOT NULL REFERENCES customer_invoices(id) ON DELETE CASCADE,
  line_no INTEGER NOT NULL,
  description TEXT NOT NULL,
  quantity_decimal TEXT NOT NULL DEFAULT '1.00',
  unit_price_decimal TEXT NOT NULL,
  tax_decimal TEXT NOT NULL DEFAULT '0.00',
  line_total_decimal TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customer_receipts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  bank_account_id TEXT REFERENCES bank_accounts(id) ON DELETE SET NULL,
  receipt_number TEXT NOT NULL,
  receipt_date TEXT NOT NULL,
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  amount_decimal TEXT NOT NULL,
  allocated_decimal TEXT NOT NULL DEFAULT '0.00',
  unallocated_decimal TEXT NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'BANK_TRANSFER',
  reference_number TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'POSTED' CHECK (status IN ('DRAFT','POSTED','REVERSED')),
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, receipt_number)
);

CREATE TABLE IF NOT EXISTS customer_receipt_allocations (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  receipt_id TEXT NOT NULL REFERENCES customer_receipts(id) ON DELETE CASCADE,
  invoice_id TEXT NOT NULL REFERENCES customer_invoices(id) ON DELETE RESTRICT,
  allocated_amount_decimal TEXT NOT NULL,
  allocation_date TEXT NOT NULL,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(receipt_id, invoice_id)
);

CREATE TABLE IF NOT EXISTS customer_credit_notes (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  invoice_id TEXT REFERENCES customer_invoices(id) ON DELETE SET NULL,
  credit_note_number TEXT NOT NULL,
  issue_date TEXT NOT NULL,
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  amount_decimal TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'POSTED' CHECK (status IN ('DRAFT','POSTED','VOID')),
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, credit_note_number)
);

CREATE TABLE IF NOT EXISTS collection_forecasts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  invoice_id TEXT NOT NULL REFERENCES customer_invoices(id) ON DELETE CASCADE,
  scenario_case TEXT NOT NULL CHECK (scenario_case IN ('OPTIMISTIC','BASE','CONSERVATIVE')),
  expected_date TEXT NOT NULL,
  outstanding_decimal TEXT NOT NULL,
  collection_probability TEXT NOT NULL,
  manual_adjustment_decimal TEXT NOT NULL DEFAULT '0.00',
  expected_collection_decimal TEXT NOT NULL,
  probability_source TEXT NOT NULL DEFAULT 'HISTORICAL_BEHAVIOR',
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS receivable_aging_snapshots (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  reference_date TEXT NOT NULL,
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  current_decimal TEXT NOT NULL DEFAULT '0.00',
  bucket_1_30_decimal TEXT NOT NULL DEFAULT '0.00',
  bucket_31_60_decimal TEXT NOT NULL DEFAULT '0.00',
  bucket_61_90_decimal TEXT NOT NULL DEFAULT '0.00',
  bucket_91_120_decimal TEXT NOT NULL DEFAULT '0.00',
  bucket_over_120_decimal TEXT NOT NULL DEFAULT '0.00',
  total_ar_decimal TEXT NOT NULL DEFAULT '0.00',
  snapshot_payload_json TEXT NOT NULL DEFAULT '{}',
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, reference_date, currency_code)
);

CREATE TABLE IF NOT EXISTS collection_actions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  invoice_id TEXT REFERENCES customer_invoices(id) ON DELETE SET NULL,
  action_type TEXT NOT NULL CHECK (action_type IN ('REMINDER_EMAIL','CALL','ESCALATION','PAYMENT_PROMISE','DISPUTE_REVIEW')),
  action_date TEXT NOT NULL,
  promised_payment_date TEXT,
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS vendors (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  vendor_code TEXT NOT NULL,
  vendor_name TEXT NOT NULL,
  vendor_category TEXT NOT NULL DEFAULT 'SUPPLIER' CHECK (vendor_category IN ('RAW_MATERIAL','LOGISTICS','UTILITY','CONTRACTOR','IT_SAAS','PROFESSIONAL','OTHER')),
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  payment_terms_days INTEGER NOT NULL DEFAULT 30 CHECK (payment_terms_days >= 0),
  bank_name TEXT NOT NULL DEFAULT '',
  bank_account_encrypted TEXT,
  bank_account_masked TEXT NOT NULL DEFAULT '****',
  tax_id TEXT NOT NULL DEFAULT '',
  risk_classification TEXT NOT NULL DEFAULT 'LOW' CHECK (risk_classification IN ('LOW','MEDIUM','HIGH')),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','BLOCKED','INACTIVE')),
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, vendor_code)
);

CREATE TABLE IF NOT EXISTS vendor_credit_profiles (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  vendor_id TEXT NOT NULL UNIQUE REFERENCES vendors(id) ON DELETE CASCADE,
  early_discount_pct TEXT NOT NULL DEFAULT '0.00',
  early_discount_days INTEGER NOT NULL DEFAULT 0,
  criticality_tier TEXT NOT NULL DEFAULT 'STANDARD' CHECK (criticality_tier IN ('CRITICAL','STRATEGIC','STANDARD')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS vendor_invoices (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE RESTRICT,
  invoice_number TEXT NOT NULL,
  invoice_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  subtotal_decimal TEXT NOT NULL,
  tax_decimal TEXT NOT NULL DEFAULT '0.00',
  invoice_amount_decimal TEXT NOT NULL,
  paid_amount_decimal TEXT NOT NULL DEFAULT '0.00',
  credited_amount_decimal TEXT NOT NULL DEFAULT '0.00',
  outstanding_decimal TEXT NOT NULL,
  early_discount_pct TEXT NOT NULL DEFAULT '0.00',
  early_discount_deadline TEXT,
  payment_priority TEXT NOT NULL DEFAULT 'NORMAL' CHECK (payment_priority IN ('CRITICAL','HIGH','NORMAL','DEFERRABLE')),
  payment_status TEXT NOT NULL DEFAULT 'UNPAID' CHECK (payment_status IN ('UNPAID','PARTIAL','PAID','SCHEDULED','OVERDUE')),
  approval_status TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK (approval_status IN ('DRAFT','SUBMITTED','APPROVED','REJECTED')),
  attachment_ref TEXT NOT NULL DEFAULT '',
  created_by TEXT REFERENCES users(id),
  approved_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, vendor_id, invoice_number)
);

CREATE TABLE IF NOT EXISTS vendor_invoice_lines (
  id TEXT PRIMARY KEY,
  vendor_invoice_id TEXT NOT NULL REFERENCES vendor_invoices(id) ON DELETE CASCADE,
  line_no INTEGER NOT NULL,
  description TEXT NOT NULL,
  quantity_decimal TEXT NOT NULL DEFAULT '1.00',
  unit_price_decimal TEXT NOT NULL,
  tax_decimal TEXT NOT NULL DEFAULT '0.00',
  line_total_decimal TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vendor_payments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE RESTRICT,
  bank_account_id TEXT REFERENCES bank_accounts(id) ON DELETE SET NULL,
  payment_number TEXT NOT NULL,
  payment_date TEXT NOT NULL,
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  amount_decimal TEXT NOT NULL,
  allocated_decimal TEXT NOT NULL DEFAULT '0.00',
  status TEXT NOT NULL DEFAULT 'RECORDED' CHECK (status IN ('PLANNED','APPROVED','RECORDED','CANCELLED')),
  reference_number TEXT NOT NULL DEFAULT '',
  created_by TEXT REFERENCES users(id),
  approved_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, payment_number)
);

CREATE TABLE IF NOT EXISTS vendor_payment_allocations (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  payment_id TEXT NOT NULL REFERENCES vendor_payments(id) ON DELETE CASCADE,
  invoice_id TEXT NOT NULL REFERENCES vendor_invoices(id) ON DELETE RESTRICT,
  allocated_amount_decimal TEXT NOT NULL,
  allocation_date TEXT NOT NULL,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(payment_id, invoice_id)
);

CREATE TABLE IF NOT EXISTS vendor_credit_notes (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE RESTRICT,
  invoice_id TEXT REFERENCES vendor_invoices(id) ON DELETE SET NULL,
  credit_note_number TEXT NOT NULL,
  issue_date TEXT NOT NULL,
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  amount_decimal TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'POSTED' CHECK (status IN ('DRAFT','POSTED','VOID')),
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, credit_note_number)
);

CREATE TABLE IF NOT EXISTS payment_forecasts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  invoice_id TEXT NOT NULL REFERENCES vendor_invoices(id) ON DELETE CASCADE,
  planned_payment_date TEXT NOT NULL,
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  planned_amount_decimal TEXT NOT NULL,
  discount_captured_decimal TEXT NOT NULL DEFAULT '0.00',
  cash_available_before TEXT NOT NULL DEFAULT '0.00',
  cash_available_after TEXT NOT NULL DEFAULT '0.00',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS payable_aging_snapshots (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  reference_date TEXT NOT NULL,
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  current_decimal TEXT NOT NULL DEFAULT '0.00',
  bucket_1_30_decimal TEXT NOT NULL DEFAULT '0.00',
  bucket_31_60_decimal TEXT NOT NULL DEFAULT '0.00',
  bucket_61_90_decimal TEXT NOT NULL DEFAULT '0.00',
  bucket_91_120_decimal TEXT NOT NULL DEFAULT '0.00',
  bucket_over_120_decimal TEXT NOT NULL DEFAULT '0.00',
  total_ap_decimal TEXT NOT NULL DEFAULT '0.00',
  snapshot_payload_json TEXT NOT NULL DEFAULT '{}',
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(company_id, reference_date, currency_code)
);

CREATE TABLE IF NOT EXISTS payment_plans (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  plan_name TEXT NOT NULL,
  vendor_invoice_id TEXT NOT NULL REFERENCES vendor_invoices(id) ON DELETE CASCADE,
  proposed_payment_date TEXT NOT NULL,
  proposed_amount_decimal TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('CRITICAL','HIGH','NORMAL','DEFERRABLE')),
  cash_check_status TEXT NOT NULL DEFAULT 'SUFFICIENT' CHECK (cash_check_status IN ('SUFFICIENT','TIGHT','DEFICIT')),
  approval_status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (approval_status IN ('DRAFT','SUBMITTED','APPROVED','REJECTED','CANCELLED')),
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT REFERENCES users(id),
  approved_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_cust_inv_company_due ON customer_invoices(company_id, due_date, status);
CREATE INDEX IF NOT EXISTS idx_vend_inv_company_due ON vendor_invoices(company_id, due_date, payment_status);
CREATE INDEX IF NOT EXISTS idx_payment_plans_company ON payment_plans(company_id, proposed_payment_date, approval_status);

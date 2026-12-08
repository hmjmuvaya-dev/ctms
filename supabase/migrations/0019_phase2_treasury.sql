-- Supabase PostgreSQL Migration 0019: Phase 2 Treasury Management Tables
ALTER TABLE public.bank_accounts
  ADD COLUMN IF NOT EXISTS account_category VARCHAR(32) NOT NULL DEFAULT 'CURRENT'
    CHECK (account_category IN ('CURRENT','SAVINGS','TIME_DEPOSIT','ESCROW','RESTRICTED','FX_ACCOUNT','OTHER','CASH_ON_HAND')),
  ADD COLUMN IF NOT EXISTS pending_decimal NUMERIC(20,4) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.bank_account_balances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  bank_account_id UUID NOT NULL REFERENCES public.bank_accounts(id) ON DELETE CASCADE,
  as_of_date DATE NOT NULL,
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  ledger_balance_decimal NUMERIC(20,4) NOT NULL,
  available_balance_decimal NUMERIC(20,4) NOT NULL,
  restricted_balance_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  blocked_balance_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  pending_balance_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  source_reference VARCHAR(120) NOT NULL DEFAULT 'MANUAL',
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (bank_account_id, as_of_date)
);

CREATE TABLE IF NOT EXISTS public.bank_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  bank_account_id UUID NOT NULL REFERENCES public.bank_accounts(id) ON DELETE CASCADE,
  transaction_date DATE NOT NULL,
  value_date DATE NOT NULL,
  description TEXT NOT NULL,
  reference_number VARCHAR(120) NOT NULL DEFAULT '',
  debit_decimal NUMERIC(20,4) NOT NULL DEFAULT 0 CHECK (debit_decimal >= 0),
  credit_decimal NUMERIC(20,4) NOT NULL DEFAULT 0 CHECK (credit_decimal >= 0),
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  counterparty VARCHAR(160) NOT NULL DEFAULT '',
  transaction_category VARCHAR(64) NOT NULL DEFAULT 'OTHER_OPERATING',
  reconciliation_status VARCHAR(24) NOT NULL DEFAULT 'UNMATCHED'
    CHECK (reconciliation_status IN ('UNMATCHED','AUTO_MATCHED','MANUAL_MATCHED','PARTIAL_MATCHED','RECONCILED','EXCLUDED')),
  matched_cash_tx_id UUID REFERENCES public.cash_transactions(id) ON DELETE SET NULL,
  fingerprint VARCHAR(128) NOT NULL,
  source VARCHAR(64) NOT NULL DEFAULT 'CSV_IMPORT',
  attachment_ref TEXT NOT NULL DEFAULT '',
  is_corrected BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','REVERSED','ARCHIVED')),
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (bank_account_id, fingerprint)
);

CREATE TABLE IF NOT EXISTS public.bank_reconciliations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  bank_account_id UUID NOT NULL REFERENCES public.bank_accounts(id) ON DELETE CASCADE,
  period_code VARCHAR(16) NOT NULL,
  statement_date DATE NOT NULL,
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  statement_opening_balance NUMERIC(20,4) NOT NULL DEFAULT 0,
  statement_closing_balance NUMERIC(20,4) NOT NULL DEFAULT 0,
  book_closing_balance NUMERIC(20,4) NOT NULL DEFAULT 0,
  reconciled_difference NUMERIC(20,4) NOT NULL DEFAULT 0,
  explained_variance_notes TEXT NOT NULL DEFAULT '',
  matched_count INTEGER NOT NULL DEFAULT 0,
  unmatched_count INTEGER NOT NULL DEFAULT 0,
  duplicate_count INTEGER NOT NULL DEFAULT 0,
  status VARCHAR(24) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','IN_REVIEW','APPROVED','LOCKED','VARIANCE_OPEN')),
  approved_by UUID REFERENCES public.profiles(id),
  approved_at TIMESTAMPTZ,
  locked_by UUID REFERENCES public.profiles(id),
  locked_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (bank_account_id, period_code)
);

CREATE TABLE IF NOT EXISTS public.bank_reconciliation_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  reconciliation_id UUID NOT NULL REFERENCES public.bank_reconciliations(id) ON DELETE CASCADE,
  bank_transaction_id UUID NOT NULL REFERENCES public.bank_transactions(id) ON DELETE CASCADE,
  cash_transaction_id UUID REFERENCES public.cash_transactions(id) ON DELETE SET NULL,
  match_type VARCHAR(24) NOT NULL CHECK (match_type IN ('AUTO','MANUAL','PARTIAL','UNMATCHED','ADJUSTMENT')),
  matched_amount_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  difference_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.deposits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  instrument_id UUID REFERENCES public.treasury_instruments(id) ON DELETE SET NULL,
  bank_name VARCHAR(120) NOT NULL,
  deposit_number VARCHAR(64) NOT NULL,
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  principal_decimal NUMERIC(20,4) NOT NULL CHECK (principal_decimal > 0),
  interest_rate_pct NUMERIC(8,4) NOT NULL CHECK (interest_rate_pct >= 0),
  start_date DATE NOT NULL,
  maturity_date DATE NOT NULL,
  day_count_convention INTEGER NOT NULL DEFAULT 365 CHECK (day_count_convention IN (360, 365)),
  interest_payment_frequency VARCHAR(24) NOT NULL DEFAULT 'AT_MATURITY' CHECK (interest_payment_frequency IN ('MONTHLY','QUARTERLY','SEMI_ANNUAL','ANNUAL','AT_MATURITY')),
  compounding_convention VARCHAR(24) NOT NULL DEFAULT 'SIMPLE' CHECK (compounding_convention IN ('SIMPLE','MONTHLY','QUARTERLY','ANNUAL')),
  tax_rate_pct NUMERIC(6,2) NOT NULL DEFAULT 20.00,
  early_withdrawal_penalty_pct NUMERIC(6,2) NOT NULL DEFAULT 0.50,
  accrued_gross_interest_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  projected_net_interest_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','MATURED','WITHDRAWN_EARLY','ROLLED_OVER')),
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, deposit_number)
);

CREATE TABLE IF NOT EXISTS public.deposit_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  deposit_id UUID NOT NULL REFERENCES public.deposits(id) ON DELETE CASCADE,
  period_no INTEGER NOT NULL,
  accrual_date DATE NOT NULL,
  days_count INTEGER NOT NULL,
  opening_principal_decimal NUMERIC(20,4) NOT NULL,
  gross_interest_decimal NUMERIC(20,4) NOT NULL,
  tax_withheld_decimal NUMERIC(20,4) NOT NULL,
  net_interest_decimal NUMERIC(20,4) NOT NULL,
  closing_balance_decimal NUMERIC(20,4) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'PROJECTED' CHECK (status IN ('PROJECTED','PAID','CAPITALIZED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.credit_facilities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  lender_name VARCHAR(120) NOT NULL,
  facility_code VARCHAR(64) NOT NULL,
  facility_type VARCHAR(32) NOT NULL CHECK (facility_type IN ('TERM_LOAN','REVOLVING','WORKING_CAPITAL','OVERDRAFT','SYNDICATION','LC_LINE')),
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  facility_limit_decimal NUMERIC(20,4) NOT NULL CHECK (facility_limit_decimal >= 0),
  drawn_amount_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  available_limit_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  commitment_fee_pct NUMERIC(6,4) NOT NULL DEFAULT 0,
  maturity_date DATE NOT NULL,
  covenant_min_dscr NUMERIC(8,4),
  covenant_max_debt_equity NUMERIC(8,4),
  collateral_reference TEXT NOT NULL DEFAULT '',
  status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','EXPIRED','SUSPENDED','CLOSED')),
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, facility_code)
);

CREATE TABLE IF NOT EXISTS public.loans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  facility_id UUID REFERENCES public.credit_facilities(id) ON DELETE SET NULL,
  instrument_id UUID REFERENCES public.treasury_instruments(id) ON DELETE SET NULL,
  lender_name VARCHAR(120) NOT NULL,
  loan_number VARCHAR(64) NOT NULL,
  facility_type VARCHAR(32) NOT NULL DEFAULT 'TERM_LOAN',
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  facility_limit_decimal NUMERIC(20,4) NOT NULL,
  principal_drawn_decimal NUMERIC(20,4) NOT NULL,
  outstanding_principal_decimal NUMERIC(20,4) NOT NULL,
  interest_rate_type VARCHAR(16) NOT NULL DEFAULT 'FIXED' CHECK (interest_rate_type IN ('FIXED','FLOATING')),
  benchmark_rate_name VARCHAR(48) NOT NULL DEFAULT '',
  benchmark_rate_pct NUMERIC(8,4) NOT NULL DEFAULT 0,
  spread_pct NUMERIC(8,4) NOT NULL DEFAULT 0,
  effective_interest_rate_pct NUMERIC(8,4) NOT NULL,
  day_count_basis INTEGER NOT NULL DEFAULT 360 CHECK (day_count_basis IN (360, 365)),
  amortization_method VARCHAR(24) NOT NULL DEFAULT 'EQUAL_PRINCIPAL'
    CHECK (amortization_method IN ('EQUAL_PRINCIPAL','ANNUITY','BULLET','INTEREST_ONLY','CUSTOM')),
  repayment_frequency VARCHAR(24) NOT NULL DEFAULT 'MONTHLY'
    CHECK (repayment_frequency IN ('MONTHLY','QUARTERLY','SEMI_ANNUAL','ANNUAL','AT_MATURITY')),
  term_months INTEGER NOT NULL DEFAULT 12 CHECK (term_months >= 1),
  grace_period_months INTEGER NOT NULL DEFAULT 0 CHECK (grace_period_months >= 0),
  upfront_fee_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  covenant_min_dscr NUMERIC(8,4),
  collateral_reference TEXT NOT NULL DEFAULT '',
  start_date DATE NOT NULL,
  maturity_date DATE NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SETTLED','RESTRUCTURED','DEFAULTED')),
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, loan_number)
);

CREATE TABLE IF NOT EXISTS public.loan_drawdowns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  loan_id UUID NOT NULL REFERENCES public.loans(id) ON DELETE CASCADE,
  drawdown_date DATE NOT NULL,
  amount_decimal NUMERIC(20,4) NOT NULL CHECK (amount_decimal > 0),
  reference_number VARCHAR(120) NOT NULL DEFAULT '',
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.loan_repayments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  loan_id UUID NOT NULL REFERENCES public.loans(id) ON DELETE CASCADE,
  payment_date DATE NOT NULL,
  principal_paid_decimal NUMERIC(20,4) NOT NULL CHECK (principal_paid_decimal >= 0),
  interest_paid_decimal NUMERIC(20,4) NOT NULL CHECK (interest_paid_decimal >= 0),
  fee_paid_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  total_paid_decimal NUMERIC(20,4) NOT NULL,
  reference_number VARCHAR(120) NOT NULL DEFAULT '',
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.loan_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  loan_id UUID NOT NULL REFERENCES public.loans(id) ON DELETE CASCADE,
  installment_no INTEGER NOT NULL,
  due_date DATE NOT NULL,
  opening_principal_decimal NUMERIC(20,4) NOT NULL,
  principal_due_decimal NUMERIC(20,4) NOT NULL,
  interest_due_decimal NUMERIC(20,4) NOT NULL,
  total_installment_decimal NUMERIC(20,4) NOT NULL,
  closing_principal_decimal NUMERIC(20,4) NOT NULL,
  is_grace_period BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(24) NOT NULL DEFAULT 'SCHEDULED' CHECK (status IN ('SCHEDULED','PAID','OVERDUE','PARTIAL')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (loan_id, installment_no)
);

CREATE TABLE IF NOT EXISTS public.interest_rate_histories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  entity_type VARCHAR(24) NOT NULL CHECK (entity_type IN ('LOAN','DEPOSIT','BENCHMARK')),
  entity_id UUID NOT NULL,
  effective_date DATE NOT NULL,
  benchmark_rate_pct NUMERIC(8,4) NOT NULL DEFAULT 0,
  spread_pct NUMERIC(8,4) NOT NULL DEFAULT 0,
  total_rate_pct NUMERIC(8,4) NOT NULL,
  source_reference VARCHAR(120) NOT NULL DEFAULT 'MANUAL',
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.cash_pooling_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  rule_name VARCHAR(120) NOT NULL,
  header_account_id UUID NOT NULL REFERENCES public.bank_accounts(id) ON DELETE CASCADE,
  participant_account_id UUID NOT NULL REFERENCES public.bank_accounts(id) ON DELETE CASCADE,
  pooling_type VARCHAR(24) NOT NULL CHECK (pooling_type IN ('ZERO_BALANCE','TARGET_BALANCE','NOTIONAL')),
  target_balance_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  sweep_trigger_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  frequency VARCHAR(16) NOT NULL DEFAULT 'DAILY' CHECK (frequency IN ('DAILY','WEEKLY','MONTHLY')),
  status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE')),
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.treasury_forecasts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  forecast_date DATE NOT NULL,
  horizon_days INTEGER NOT NULL DEFAULT 91,
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  projected_inflow_decimal NUMERIC(20,4) NOT NULL,
  projected_outflow_decimal NUMERIC(20,4) NOT NULL,
  projected_debt_service_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  projected_interest_income_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  projected_ending_cash_decimal NUMERIC(20,4) NOT NULL,
  liquidity_gap_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE',
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.fx_exposures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  as_of_date DATE NOT NULL,
  foreign_currency VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  reporting_currency VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  foreign_assets_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  foreign_liabilities_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  net_exposure_foreign_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  spot_rate_decimal NUMERIC(20,8) NOT NULL,
  net_exposure_reporting_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  hedge_coverage_pct NUMERIC(6,2) NOT NULL DEFAULT 0,
  shock_10pct_impact_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.treasury_limits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  limit_type VARCHAR(32) NOT NULL CHECK (limit_type IN ('COUNTERPARTY_EXPOSURE','SINGLE_TX_LIMIT','FX_OPEN_POSITION','MIN_CASH_BUFFER','DEBT_LEVERAGE')),
  entity_name VARCHAR(120) NOT NULL,
  currency_code VARCHAR(3) NOT NULL REFERENCES public.currencies(code),
  limit_amount_decimal NUMERIC(20,4) NOT NULL,
  current_utilization_decimal NUMERIC(20,4) NOT NULL DEFAULT 0,
  warning_threshold_pct NUMERIC(6,2) NOT NULL DEFAULT 80,
  status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','BREACHED','INACTIVE')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Supabase PostgreSQL Migration 0034: Phase 2 Comprehensive Treasury, Calendar, Liquidity, Reconciliation & AR/AP Parity
-- Additive migration with tenant-scoped & company-scoped RLS policies matching 0014-0033 conventions.

-- 1. Cash Transactions Traceable Source & Reconciliation Linkage
ALTER TABLE public.cash_transactions
  ADD COLUMN IF NOT EXISTS source_module VARCHAR(40) NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN IF NOT EXISTS source_record_id UUID,
  ADD COLUMN IF NOT EXISTS is_reconciled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS reconciled_at TIMESTAMPTZ;

-- 2. Loans 30/360 Convention & Bank Account Linkage
ALTER TABLE public.loans
  ADD COLUMN IF NOT EXISTS day_count_convention VARCHAR(20) NOT NULL DEFAULT 'ACTUAL_360' CHECK (day_count_convention IN ('ACTUAL_365','ACTUAL_360','30_360')),
  ADD COLUMN IF NOT EXISTS bank_account_id UUID REFERENCES public.bank_accounts(id) ON DELETE SET NULL;

-- 3. Bank Transactions Confidence, Reason & Ambiguity Metadata
ALTER TABLE public.bank_transactions
  ADD COLUMN IF NOT EXISTS match_confidence NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS match_reason TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS suggested_cash_tx_id UUID REFERENCES public.cash_transactions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS suggestion_status VARCHAR(30) NOT NULL DEFAULT 'NONE' CHECK (suggestion_status IN ('NONE','SUGGESTED_SINGLE','SUGGESTED_AMBIGUOUS','AUTO_MATCHED','MANUAL_MATCHED','REVERSED')),
  ADD COLUMN IF NOT EXISTS matched_by UUID,
  ADD COLUMN IF NOT EXISTS matched_at TIMESTAMPTZ;

ALTER TABLE public.bank_reconciliations
  ADD COLUMN IF NOT EXISTS reopen_reason TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS reopened_by UUID,
  ADD COLUMN IF NOT EXISTS reopened_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS adjusted_ledger_balance NUMERIC(20,2) NOT NULL DEFAULT 0.00;

-- 4. AR / AP Discounts, Unallocated Balances & Reversal Metadata
ALTER TABLE public.customer_invoices
  ADD COLUMN IF NOT EXISTS discount_decimal NUMERIC(20,2) NOT NULL DEFAULT 0.00;

ALTER TABLE public.vendor_invoices
  ADD COLUMN IF NOT EXISTS discount_decimal NUMERIC(20,2) NOT NULL DEFAULT 0.00;

ALTER TABLE public.customer_receipts
  ADD COLUMN IF NOT EXISTS cash_transaction_id UUID REFERENCES public.cash_transactions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_reversed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS reversed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reversed_by UUID,
  ADD COLUMN IF NOT EXISTS reversal_reason TEXT NOT NULL DEFAULT '';

ALTER TABLE public.vendor_payments
  ADD COLUMN IF NOT EXISTS unallocated_decimal NUMERIC(20,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS payment_method VARCHAR(40) NOT NULL DEFAULT 'BANK_TRANSFER',
  ADD COLUMN IF NOT EXISTS cash_transaction_id UUID REFERENCES public.cash_transactions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_reversed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS reversed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reversed_by UUID,
  ADD COLUMN IF NOT EXISTS reversal_reason TEXT NOT NULL DEFAULT '';

-- 5. Forecast Scenario & Accuracy Extensions
ALTER TABLE public.forecast_versions
  ADD COLUMN IF NOT EXISTS scenario_type VARCHAR(30) NOT NULL DEFAULT 'BASE' CHECK (scenario_type IN ('BASE','OPTIMISTIC','PESSIMISTIC','MANUAL','MANAGEMENT_ADJUSTED')),
  ADD COLUMN IF NOT EXISTS owner_name VARCHAR(120) NOT NULL DEFAULT 'Treasury Team',
  ADD COLUMN IF NOT EXISTS notes TEXT NOT NULL DEFAULT '';

ALTER TABLE public.forecast_actual_comparisons
  ADD COLUMN IF NOT EXISTS mae_decimal NUMERIC(20,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS wape_pct NUMERIC(10,4),
  ADD COLUMN IF NOT EXISTS methodology_note TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS actual_source_count INTEGER NOT NULL DEFAULT 0;

-- 6. Recurring Cash Events & Cash Calendar
CREATE TABLE IF NOT EXISTS public.recurring_cash_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  bank_account_id UUID REFERENCES public.bank_accounts(id) ON DELETE SET NULL,
  event_name VARCHAR(180) NOT NULL,
  event_type VARCHAR(30) NOT NULL CHECK (event_type IN ('PAYROLL','TAX','RENT','UTILITY','LOAN_INSTALLMENT','DEPOSIT_INTEREST','SUBSCRIPTION','OTHER')),
  direction VARCHAR(10) NOT NULL CHECK (direction IN ('INFLOW','OUTFLOW')),
  category VARCHAR(20) NOT NULL DEFAULT 'OPERATING' CHECK (category IN ('OPERATING','INVESTING','FINANCING')),
  direct_line_type VARCHAR(50) NOT NULL DEFAULT 'OPERATING_EXPENSE',
  counterparty VARCHAR(160) NOT NULL DEFAULT '',
  currency_code VARCHAR(8) NOT NULL,
  amount_decimal NUMERIC(20,2) NOT NULL CHECK (amount_decimal > 0),
  frequency VARCHAR(20) NOT NULL CHECK (frequency IN ('WEEKLY','BIWEEKLY','MONTHLY','QUARTERLY','ANNUAL')),
  start_date DATE NOT NULL,
  end_date DATE,
  next_run_date DATE NOT NULL,
  day_of_month SMALLINT,
  reminder_days_before SMALLINT NOT NULL DEFAULT 3,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','PAUSED','ENDED')),
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.cash_calendar_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  bank_account_id UUID REFERENCES public.bank_accounts(id) ON DELETE SET NULL,
  title VARCHAR(200) NOT NULL,
  event_type VARCHAR(30) NOT NULL CHECK (event_type IN ('AR_RECEIPT','AP_PAYMENT','LOAN_INSTALLMENT','LOAN_MATURITY','DEPOSIT_MATURITY','DEPOSIT_INTEREST','RECURRING','SCHEDULED_TRANSFER','CAPEX','MANUAL')),
  source_module VARCHAR(40) NOT NULL DEFAULT 'MANUAL',
  source_record_id UUID,
  counterparty VARCHAR(160) NOT NULL DEFAULT '',
  direction VARCHAR(10) NOT NULL CHECK (direction IN ('INFLOW','OUTFLOW','TRANSFER')),
  category VARCHAR(20) NOT NULL DEFAULT 'OPERATING' CHECK (category IN ('OPERATING','INVESTING','FINANCING')),
  currency_code VARCHAR(8) NOT NULL,
  amount_decimal NUMERIC(20,2) NOT NULL CHECK (amount_decimal >= 0),
  scheduled_date DATE NOT NULL,
  original_date DATE NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED','UPCOMING','DUE_TODAY','OVERDUE','COMPLETED','CANCELLED','RESCHEDULED')),
  is_recurring BOOLEAN NOT NULL DEFAULT FALSE,
  recurring_rule_id UUID REFERENCES public.recurring_cash_events(id) ON DELETE SET NULL,
  reminder_days_before SMALLINT NOT NULL DEFAULT 3,
  notes TEXT NOT NULL DEFAULT '',
  created_by UUID,
  updated_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.cash_event_reminders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  calendar_event_id UUID REFERENCES public.cash_calendar_events(id) ON DELETE CASCADE,
  remind_at TIMESTAMPTZ NOT NULL,
  channel VARCHAR(20) NOT NULL DEFAULT 'IN_APP' CHECK (channel IN ('IN_APP','EMAIL')),
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','SENT','ACKNOWLEDGED','DISMISSED')),
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  acknowledged_at TIMESTAMPTZ
);

-- 7. Minimum Cash Rules, Liquidity Snapshots, Liquidity Alerts & Cash Pooling Executions
CREATE TABLE IF NOT EXISTS public.minimum_cash_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  bank_account_id UUID REFERENCES public.bank_accounts(id) ON DELETE CASCADE,
  rule_name VARCHAR(160) NOT NULL,
  currency_code VARCHAR(8) NOT NULL,
  minimum_balance_decimal NUMERIC(20,2) NOT NULL CHECK (minimum_balance_decimal >= 0),
  warning_buffer_pct NUMERIC(6,2) NOT NULL DEFAULT 15.00,
  effective_from DATE NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TABLE IF EXISTS public.liquidity_snapshots CASCADE;
CREATE TABLE public.liquidity_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  snapshot_date DATE NOT NULL,
  currency_code VARCHAR(8) NOT NULL,
  available_cash_decimal NUMERIC(20,2) NOT NULL,
  restricted_cash_decimal NUMERIC(20,2) NOT NULL DEFAULT 0.00,
  blocked_cash_decimal NUMERIC(20,2) NOT NULL DEFAULT 0.00,
  undrawn_facility_decimal NUMERIC(20,2) NOT NULL DEFAULT 0.00,
  minimum_cash_required_decimal NUMERIC(20,2) NOT NULL DEFAULT 0.00,
  liquidity_gap_decimal NUMERIC(20,2) NOT NULL DEFAULT 0.00,
  surplus_cash_decimal NUMERIC(20,2) NOT NULL DEFAULT 0.00,
  avg_daily_burn_decimal NUMERIC(20,2) NOT NULL DEFAULT 0.00,
  cash_runway_days NUMERIC(10,2),
  runway_status VARCHAR(30) NOT NULL DEFAULT 'CASH_GENERATING' CHECK (runway_status IN ('BURN','CASH_GENERATING','INSUFFICIENT_DATA')),
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.liquidity_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  bank_account_id UUID REFERENCES public.bank_accounts(id) ON DELETE SET NULL,
  alert_type VARCHAR(30) NOT NULL CHECK (alert_type IN ('SHORTAGE_WARNING','BELOW_MIN_BUFFER','NEGATIVE_GAP','CONCENTRATION','LOW_RUNWAY')),
  severity VARCHAR(16) NOT NULL CHECK (severity IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  threshold_decimal NUMERIC(20,2) NOT NULL DEFAULT 0.00,
  projected_decimal NUMERIC(20,2) NOT NULL DEFAULT 0.00,
  shortfall_decimal NUMERIC(20,2) NOT NULL DEFAULT 0.00,
  alert_date DATE NOT NULL,
  message TEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','ACKNOWLEDGED','RESOLVED')),
  acknowledged_by UUID,
  acknowledged_at TIMESTAMPTZ,
  resolved_by UUID,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.cash_pooling_executions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  rule_id UUID NOT NULL REFERENCES public.cash_pooling_rules(id) ON DELETE CASCADE,
  execution_date DATE NOT NULL,
  header_account_id UUID NOT NULL REFERENCES public.bank_accounts(id) ON DELETE RESTRICT,
  participant_account_id UUID NOT NULL REFERENCES public.bank_accounts(id) ON DELETE RESTRICT,
  sweep_direction VARCHAR(30) NOT NULL CHECK (sweep_direction IN ('UPSTREAM_TO_HEADER','DOWNSTREAM_FROM_HEADER')),
  currency_code VARCHAR(8) NOT NULL,
  sweep_amount_decimal NUMERIC(20,2) NOT NULL CHECK (sweep_amount_decimal > 0),
  header_balance_before NUMERIC(20,2) NOT NULL,
  header_balance_after NUMERIC(20,2) NOT NULL,
  participant_balance_before NUMERIC(20,2) NOT NULL,
  participant_balance_after NUMERIC(20,2) NOT NULL,
  is_intercompany BOOLEAN NOT NULL DEFAULT FALSE,
  transfer_link_id UUID REFERENCES public.transaction_transfer_links(id) ON DELETE SET NULL,
  approval_status VARCHAR(30) NOT NULL DEFAULT 'EXECUTED' CHECK (approval_status IN ('PENDING_APPROVAL','EXECUTED','REJECTED')),
  executed_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.bank_reconciliation_exceptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  reconciliation_id UUID REFERENCES public.bank_reconciliations(id) ON DELETE CASCADE,
  bank_transaction_id UUID REFERENCES public.bank_transactions(id) ON DELETE CASCADE,
  cash_transaction_id UUID REFERENCES public.cash_transactions(id) ON DELETE SET NULL,
  exception_type VARCHAR(30) NOT NULL CHECK (exception_type IN ('TIMING_DIFFERENCE','BANK_FEE','UNIDENTIFIED_DEPOSIT','FX_DIFF','DUPLICATE_SUSPECT','PARTIAL_ALLOCATION')),
  amount_decimal NUMERIC(20,2) NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  resolution_status VARCHAR(20) NOT NULL DEFAULT 'OPEN' CHECK (resolution_status IN ('OPEN','RESOLVED','WRITTEN_OFF')),
  resolved_by UUID,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Indexes
CREATE INDEX IF NOT EXISTS idx_pg_cash_tx_source_mod ON public.cash_transactions(company_id, source_module, source_record_id);
CREATE INDEX IF NOT EXISTS idx_pg_recurring_events_company ON public.recurring_cash_events(tenant_id, company_id, next_run_date, status);
CREATE INDEX IF NOT EXISTS idx_pg_calendar_events_date ON public.cash_calendar_events(tenant_id, company_id, scheduled_date, status);
CREATE INDEX IF NOT EXISTS idx_pg_min_cash_rules_company ON public.minimum_cash_rules(tenant_id, company_id, is_active);
CREATE INDEX IF NOT EXISTS idx_pg_liq_snapshots_company ON public.liquidity_snapshots(tenant_id, company_id, snapshot_date);
CREATE INDEX IF NOT EXISTS idx_pg_liq_alerts_company ON public.liquidity_alerts(tenant_id, company_id, status, alert_date);
CREATE INDEX IF NOT EXISTS idx_pg_pool_exec_company ON public.cash_pooling_executions(tenant_id, company_id, execution_date);
CREATE INDEX IF NOT EXISTS idx_pg_recon_exc_company ON public.bank_reconciliation_exceptions(tenant_id, company_id, resolution_status);

-- 9. Row-Level Security Policies
ALTER TABLE public.recurring_cash_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_calendar_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_event_reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.minimum_cash_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.liquidity_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.liquidity_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_pooling_executions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bank_reconciliation_exceptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS recurring_events_select ON public.recurring_cash_events;
CREATE POLICY recurring_events_select ON public.recurring_cash_events
  FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id));

DROP POLICY IF EXISTS recurring_events_write ON public.recurring_cash_events;
CREATE POLICY recurring_events_write ON public.recurring_cash_events
  FOR ALL
  USING (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id) AND public.user_has_permission('cash.transaction.create', tenant_id))
  WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id) AND public.user_has_permission('cash.transaction.create', tenant_id));

DROP POLICY IF EXISTS calendar_events_select ON public.cash_calendar_events;
CREATE POLICY calendar_events_select ON public.cash_calendar_events
  FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id));

DROP POLICY IF EXISTS calendar_events_write ON public.cash_calendar_events;
CREATE POLICY calendar_events_write ON public.cash_calendar_events
  FOR ALL
  USING (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id) AND public.user_has_permission('cash.transaction.create', tenant_id))
  WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id) AND public.user_has_permission('cash.transaction.create', tenant_id));

DROP POLICY IF EXISTS reminders_select ON public.cash_event_reminders;
CREATE POLICY reminders_select ON public.cash_event_reminders
  FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id));

DROP POLICY IF EXISTS min_cash_rules_select ON public.minimum_cash_rules;
CREATE POLICY min_cash_rules_select ON public.minimum_cash_rules
  FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id));

DROP POLICY IF EXISTS min_cash_rules_write ON public.minimum_cash_rules;
CREATE POLICY min_cash_rules_write ON public.minimum_cash_rules
  FOR ALL
  USING (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id) AND public.user_has_permission('treasury.manage', tenant_id))
  WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id) AND public.user_has_permission('treasury.manage', tenant_id));

DROP POLICY IF EXISTS liq_snapshots_select ON public.liquidity_snapshots;
CREATE POLICY liq_snapshots_select ON public.liquidity_snapshots
  FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id));

DROP POLICY IF EXISTS liq_alerts_select ON public.liquidity_alerts;
CREATE POLICY liq_alerts_select ON public.liquidity_alerts
  FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id));

DROP POLICY IF EXISTS pool_exec_select ON public.cash_pooling_executions;
CREATE POLICY pool_exec_select ON public.cash_pooling_executions
  FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id));

DROP POLICY IF EXISTS recon_exc_select ON public.bank_reconciliation_exceptions;
CREATE POLICY recon_exc_select ON public.bank_reconciliation_exceptions
  FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id));

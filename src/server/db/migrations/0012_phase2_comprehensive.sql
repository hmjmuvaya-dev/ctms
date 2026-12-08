-- CTMS Enterprise Phase 2 Comprehensive Runtime Migration 0012 (SQLite)
-- Covers Cash Calendar, Recurring Cash Events, Reminders, Liquidity Rules/Snapshots/Alerts,
-- Cash Pooling Executions, Bank Reconciliation Confidence/Ambiguity/Exceptions/Reopen,
-- Debt 30/360 & Ledger Linkage, AR/AP Reversal & Discount Columns, and Forecast Accuracy Metadata.
PRAGMA foreign_keys = ON;

-- 1. Cash Transactions Traceable Source & Reconciliation Linkage
ALTER TABLE cash_transactions ADD COLUMN source_module TEXT NOT NULL DEFAULT 'MANUAL';
ALTER TABLE cash_transactions ADD COLUMN source_record_id TEXT;
ALTER TABLE cash_transactions ADD COLUMN is_reconciled INTEGER NOT NULL DEFAULT 0 CHECK (is_reconciled IN (0, 1));
ALTER TABLE cash_transactions ADD COLUMN reconciled_at TEXT;

-- 2. Loans 30/360 Day-Count Convention & Optional Bank Account Linkage
ALTER TABLE loans ADD COLUMN day_count_convention TEXT NOT NULL DEFAULT 'ACTUAL_360'
  CHECK (day_count_convention IN ('ACTUAL_365','ACTUAL_360','30_360'));
ALTER TABLE loans ADD COLUMN bank_account_id TEXT REFERENCES bank_accounts(id) ON DELETE SET NULL;

-- 3. Bank Transactions Confidence, Reason, Ambiguity Suggestions & Reconciliation Item Tracking
ALTER TABLE bank_transactions ADD COLUMN match_confidence REAL;
ALTER TABLE bank_transactions ADD COLUMN match_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE bank_transactions ADD COLUMN suggested_cash_tx_id TEXT REFERENCES cash_transactions(id) ON DELETE SET NULL;
ALTER TABLE bank_transactions ADD COLUMN suggestion_status TEXT NOT NULL DEFAULT 'NONE'
  CHECK (suggestion_status IN ('NONE','SUGGESTED_SINGLE','SUGGESTED_AMBIGUOUS','AUTO_MATCHED','MANUAL_MATCHED','REVERSED'));
ALTER TABLE bank_transactions ADD COLUMN matched_by TEXT REFERENCES users(id);
ALTER TABLE bank_transactions ADD COLUMN matched_at TEXT;

-- 4. Bank Reconciliations Reopen Audit & Adjusted Ledger Balance
ALTER TABLE bank_reconciliations ADD COLUMN reopen_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE bank_reconciliations ADD COLUMN reopened_by TEXT REFERENCES users(id);
ALTER TABLE bank_reconciliations ADD COLUMN reopened_at TEXT;
ALTER TABLE bank_reconciliations ADD COLUMN adjusted_ledger_balance TEXT NOT NULL DEFAULT '0.00';

-- 5. AR / AP Discount, Unallocated Advance, Ledger Linkage & Reversal Columns
ALTER TABLE customer_invoices ADD COLUMN discount_decimal TEXT NOT NULL DEFAULT '0.00';
ALTER TABLE vendor_invoices ADD COLUMN discount_decimal TEXT NOT NULL DEFAULT '0.00';

ALTER TABLE customer_receipts ADD COLUMN cash_transaction_id TEXT REFERENCES cash_transactions(id) ON DELETE SET NULL;
ALTER TABLE customer_receipts ADD COLUMN is_reversed INTEGER NOT NULL DEFAULT 0 CHECK (is_reversed IN (0, 1));
ALTER TABLE customer_receipts ADD COLUMN reversed_at TEXT;
ALTER TABLE customer_receipts ADD COLUMN reversed_by TEXT REFERENCES users(id);
ALTER TABLE customer_receipts ADD COLUMN reversal_reason TEXT NOT NULL DEFAULT '';

ALTER TABLE vendor_payments ADD COLUMN unallocated_decimal TEXT NOT NULL DEFAULT '0.00';
ALTER TABLE vendor_payments ADD COLUMN payment_method TEXT NOT NULL DEFAULT 'BANK_TRANSFER';
ALTER TABLE vendor_payments ADD COLUMN cash_transaction_id TEXT REFERENCES cash_transactions(id) ON DELETE SET NULL;
ALTER TABLE vendor_payments ADD COLUMN is_reversed INTEGER NOT NULL DEFAULT 0 CHECK (is_reversed IN (0, 1));
ALTER TABLE vendor_payments ADD COLUMN reversed_at TEXT;
ALTER TABLE vendor_payments ADD COLUMN reversed_by TEXT REFERENCES users(id);
ALTER TABLE vendor_payments ADD COLUMN reversal_reason TEXT NOT NULL DEFAULT '';

-- 6. Direct Forecast Scenario Metadata & Accuracy Metrics
ALTER TABLE forecast_versions ADD COLUMN scenario_type TEXT NOT NULL DEFAULT 'BASE'
  CHECK (scenario_type IN ('BASE','OPTIMISTIC','PESSIMISTIC','MANUAL','MANAGEMENT_ADJUSTED'));
ALTER TABLE forecast_versions ADD COLUMN owner_name TEXT NOT NULL DEFAULT 'Treasury Team';
ALTER TABLE forecast_versions ADD COLUMN notes TEXT NOT NULL DEFAULT '';

ALTER TABLE forecast_actual_comparisons ADD COLUMN mae_decimal TEXT NOT NULL DEFAULT '0.00';
ALTER TABLE forecast_actual_comparisons ADD COLUMN wape_pct TEXT;
ALTER TABLE forecast_actual_comparisons ADD COLUMN methodology_note TEXT NOT NULL DEFAULT '';
ALTER TABLE forecast_actual_comparisons ADD COLUMN actual_source_count INTEGER NOT NULL DEFAULT 0;

-- 7. Recurring Cash Events & Cash Calendar Tables
CREATE TABLE IF NOT EXISTS recurring_cash_events (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  bank_account_id TEXT REFERENCES bank_accounts(id) ON DELETE SET NULL,
  event_name TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('PAYROLL','TAX','RENT','UTILITY','LOAN_INSTALLMENT','DEPOSIT_INTEREST','SUBSCRIPTION','OTHER')),
  direction TEXT NOT NULL CHECK (direction IN ('INFLOW','OUTFLOW')),
  category TEXT NOT NULL DEFAULT 'OPERATING' CHECK (category IN ('OPERATING','INVESTING','FINANCING')),
  direct_line_type TEXT NOT NULL DEFAULT 'OPERATING_EXPENSE',
  counterparty TEXT NOT NULL DEFAULT '',
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  amount_decimal TEXT NOT NULL,
  frequency TEXT NOT NULL CHECK (frequency IN ('WEEKLY','BIWEEKLY','MONTHLY','QUARTERLY','ANNUAL')),
  start_date TEXT NOT NULL,
  end_date TEXT,
  next_run_date TEXT NOT NULL,
  day_of_month INTEGER,
  reminder_days_before INTEGER NOT NULL DEFAULT 3 CHECK (reminder_days_before >= 0),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','PAUSED','ENDED')),
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS cash_calendar_events (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  bank_account_id TEXT REFERENCES bank_accounts(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('AR_RECEIPT','AP_PAYMENT','LOAN_INSTALLMENT','LOAN_MATURITY','DEPOSIT_MATURITY','DEPOSIT_INTEREST','RECURRING','SCHEDULED_TRANSFER','CAPEX','MANUAL')),
  source_module TEXT NOT NULL DEFAULT 'MANUAL',
  source_record_id TEXT,
  counterparty TEXT NOT NULL DEFAULT '',
  direction TEXT NOT NULL CHECK (direction IN ('INFLOW','OUTFLOW','TRANSFER')),
  category TEXT NOT NULL DEFAULT 'OPERATING' CHECK (category IN ('OPERATING','INVESTING','FINANCING')),
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  amount_decimal TEXT NOT NULL,
  scheduled_date TEXT NOT NULL,
  original_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED','UPCOMING','DUE_TODAY','OVERDUE','COMPLETED','CANCELLED','RESCHEDULED')),
  is_recurring INTEGER NOT NULL DEFAULT 0 CHECK (is_recurring IN (0, 1)),
  recurring_rule_id TEXT REFERENCES recurring_cash_events(id) ON DELETE SET NULL,
  reminder_days_before INTEGER NOT NULL DEFAULT 3 CHECK (reminder_days_before >= 0),
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT REFERENCES users(id),
  updated_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS cash_event_reminders (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  calendar_event_id TEXT REFERENCES cash_calendar_events(id) ON DELETE CASCADE,
  remind_at TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'IN_APP' CHECK (channel IN ('IN_APP','EMAIL')),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','SENT','ACKNOWLEDGED','DISMISSED')),
  message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  acknowledged_at TEXT
);

-- 8. Liquidity Minimum Rules, Snapshots, Alerts & Cash Pooling Execution Ledger
CREATE TABLE IF NOT EXISTS minimum_cash_rules (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  bank_account_id TEXT REFERENCES bank_accounts(id) ON DELETE CASCADE,
  rule_name TEXT NOT NULL,
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  minimum_balance_decimal TEXT NOT NULL,
  warning_buffer_pct TEXT NOT NULL DEFAULT '15.00',
  effective_from TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

DROP TABLE IF EXISTS liquidity_snapshots;
CREATE TABLE liquidity_snapshots (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  snapshot_date TEXT NOT NULL,
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  available_cash_decimal TEXT NOT NULL,
  restricted_cash_decimal TEXT NOT NULL DEFAULT '0.00',
  blocked_cash_decimal TEXT NOT NULL DEFAULT '0.00',
  undrawn_facility_decimal TEXT NOT NULL DEFAULT '0.00',
  minimum_cash_required_decimal TEXT NOT NULL DEFAULT '0.00',
  liquidity_gap_decimal TEXT NOT NULL DEFAULT '0.00',
  surplus_cash_decimal TEXT NOT NULL DEFAULT '0.00',
  avg_daily_burn_decimal TEXT NOT NULL DEFAULT '0.00',
  cash_runway_days TEXT,
  runway_status TEXT NOT NULL DEFAULT 'CASH_GENERATING' CHECK (runway_status IN ('BURN','CASH_GENERATING','INSUFFICIENT_DATA')),
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS liquidity_alerts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  bank_account_id TEXT REFERENCES bank_accounts(id) ON DELETE SET NULL,
  alert_type TEXT NOT NULL CHECK (alert_type IN ('SHORTAGE_WARNING','BELOW_MIN_BUFFER','NEGATIVE_GAP','CONCENTRATION','LOW_RUNWAY')),
  severity TEXT NOT NULL CHECK (severity IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  threshold_decimal TEXT NOT NULL DEFAULT '0.00',
  projected_decimal TEXT NOT NULL DEFAULT '0.00',
  shortfall_decimal TEXT NOT NULL DEFAULT '0.00',
  alert_date TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','ACKNOWLEDGED','RESOLVED')),
  acknowledged_by TEXT REFERENCES users(id),
  acknowledged_at TEXT,
  resolved_by TEXT REFERENCES users(id),
  resolved_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS cash_pooling_executions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  rule_id TEXT NOT NULL REFERENCES cash_pooling_rules(id) ON DELETE CASCADE,
  execution_date TEXT NOT NULL,
  header_account_id TEXT NOT NULL REFERENCES bank_accounts(id) ON DELETE RESTRICT,
  participant_account_id TEXT NOT NULL REFERENCES bank_accounts(id) ON DELETE RESTRICT,
  sweep_direction TEXT NOT NULL CHECK (sweep_direction IN ('UPSTREAM_TO_HEADER','DOWNSTREAM_FROM_HEADER')),
  currency_code TEXT NOT NULL CHECK (currency_code IN ('IDR','USD','SGD','EUR','JPY','CNY','AUD','GBP')),
  sweep_amount_decimal TEXT NOT NULL,
  header_balance_before TEXT NOT NULL,
  header_balance_after TEXT NOT NULL,
  participant_balance_before TEXT NOT NULL,
  participant_balance_after TEXT NOT NULL,
  is_intercompany INTEGER NOT NULL DEFAULT 0 CHECK (is_intercompany IN (0, 1)),
  transfer_link_id TEXT REFERENCES transaction_transfer_links(id) ON DELETE SET NULL,
  approval_status TEXT NOT NULL DEFAULT 'EXECUTED' CHECK (approval_status IN ('PENDING_APPROVAL','EXECUTED','REJECTED')),
  executed_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 9. Bank Reconciliation Exceptions
CREATE TABLE IF NOT EXISTS bank_reconciliation_exceptions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  reconciliation_id TEXT REFERENCES bank_reconciliations(id) ON DELETE CASCADE,
  bank_transaction_id TEXT REFERENCES bank_transactions(id) ON DELETE CASCADE,
  cash_transaction_id TEXT REFERENCES cash_transactions(id) ON DELETE SET NULL,
  exception_type TEXT NOT NULL CHECK (exception_type IN ('TIMING_DIFFERENCE','BANK_FEE','UNIDENTIFIED_DEPOSIT','FX_DIFF','DUPLICATE_SUSPECT','PARTIAL_ALLOCATION')),
  amount_decimal TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  resolution_status TEXT NOT NULL DEFAULT 'OPEN' CHECK (resolution_status IN ('OPEN','RESOLVED','WRITTEN_OFF')),
  resolved_by TEXT REFERENCES users(id),
  resolved_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 10. Indexes for Phase 2 Performance & Query Isolation
CREATE INDEX IF NOT EXISTS idx_cash_tx_source_mod ON cash_transactions(company_id, source_module, source_record_id);
CREATE INDEX IF NOT EXISTS idx_cash_tx_reconciled ON cash_transactions(bank_account_id, is_reconciled, status);
CREATE INDEX IF NOT EXISTS idx_recurring_events_company ON recurring_cash_events(tenant_id, company_id, next_run_date, status);
CREATE INDEX IF NOT EXISTS idx_calendar_events_date ON cash_calendar_events(tenant_id, company_id, scheduled_date, status);
CREATE INDEX IF NOT EXISTS idx_min_cash_rules_company ON minimum_cash_rules(tenant_id, company_id, is_active);
CREATE INDEX IF NOT EXISTS idx_liq_snapshots_company ON liquidity_snapshots(tenant_id, company_id, snapshot_date);
CREATE INDEX IF NOT EXISTS idx_liq_alerts_company ON liquidity_alerts(tenant_id, company_id, status, alert_date);
CREATE INDEX IF NOT EXISTS idx_pool_exec_company ON cash_pooling_executions(tenant_id, company_id, execution_date);
CREATE INDEX IF NOT EXISTS idx_recon_exc_company ON bank_reconciliation_exceptions(tenant_id, company_id, resolution_status);

-- SQLite Migration 0020: Financial Intelligence 2.0
-- Adds Formula Laboratory evidence runs, Cash Pooling simulation proposals,
-- and Executive Decision Workspace with append-only audit event triggers.

CREATE TABLE IF NOT EXISTS formula_lab_runs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT REFERENCES companies(id) ON DELETE SET NULL,
  formula_id TEXT NOT NULL,
  formula_version TEXT NOT NULL DEFAULT '1.0.0',
  inputs_json TEXT NOT NULL,
  output_decimal TEXT NOT NULL,
  output_unit TEXT NOT NULL,
  secondary_outputs_json TEXT NOT NULL DEFAULT '{}',
  expected_decimal TEXT,
  variance_decimal TEXT,
  validation_status TEXT NOT NULL DEFAULT 'COMPUTED' CHECK (validation_status IN ('COMPUTED', 'PASSED', 'VARIANCE', 'EDGE_GUARD')),
  rounding_policy TEXT NOT NULL DEFAULT 'ROUND_HALF_UP',
  notes TEXT NOT NULL DEFAULT '',
  actor_id TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_formula_lab_tenant_created
  ON formula_lab_runs(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_formula_lab_formula
  ON formula_lab_runs(tenant_id, formula_id);

CREATE TABLE IF NOT EXISTS cash_pooling_simulations (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  simulation_code TEXT NOT NULL,
  reporting_currency TEXT NOT NULL DEFAULT 'IDR',
  safety_buffer_pct TEXT NOT NULL DEFAULT '0.00',
  total_surplus_decimal TEXT NOT NULL DEFAULT '0.00',
  total_deficit_decimal TEXT NOT NULL DEFAULT '0.00',
  proposed_transfer_total_decimal TEXT NOT NULL DEFAULT '0.00',
  unfunded_gap_decimal TEXT NOT NULL DEFAULT '0.00',
  transfer_count INTEGER NOT NULL DEFAULT 0,
  constraints_note TEXT NOT NULL DEFAULT '',
  transfers_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'SIMULATED' CHECK (status IN ('SIMULATED', 'SUBMITTED', 'APPROVED', 'REJECTED')),
  created_by TEXT NOT NULL,
  created_by_email TEXT NOT NULL,
  approved_by TEXT,
  approved_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (tenant_id, simulation_code)
);

CREATE INDEX IF NOT EXISTS idx_cash_pool_sim_tenant
  ON cash_pooling_simulations(tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS executive_decisions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT REFERENCES companies(id) ON DELETE SET NULL,
  decision_code TEXT NOT NULL,
  category TEXT NOT NULL CHECK (
    category IN ('LIQUIDITY', 'CAPITAL_ALLOCATION', 'DEBT_COVENANT', 'WORKING_CAPITAL', 'FX_RISK', 'CASH_POOLING', 'COST_OPTIMIZATION', 'GOVERNANCE')
  ),
  priority TEXT NOT NULL DEFAULT 'P2' CHECK (priority IN ('P0', 'P1', 'P2', 'P3', 'P4')),
  weighted_score TEXT NOT NULL DEFAULT '0.00',
  title TEXT NOT NULL,
  problem_statement TEXT NOT NULL,
  supporting_evidence TEXT NOT NULL DEFAULT '',
  financial_exposure_decimal TEXT NOT NULL DEFAULT '0.00',
  currency_code TEXT NOT NULL DEFAULT 'IDR',
  root_cause_analysis TEXT NOT NULL DEFAULT '',
  alternatives_summary TEXT NOT NULL DEFAULT '',
  scenario_outcomes TEXT NOT NULL DEFAULT '',
  recommendation TEXT NOT NULL DEFAULT '',
  approval_requirement TEXT NOT NULL DEFAULT 'CFO',
  owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  owner_name TEXT NOT NULL DEFAULT '',
  expected_outcome TEXT NOT NULL DEFAULT '',
  followup_monitoring TEXT NOT NULL DEFAULT '',
  target_date TEXT,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (
    status IN ('DRAFT', 'PROPOSED', 'UNDER_REVIEW', 'APPROVED', 'DEFERRED', 'REJECTED', 'IMPLEMENTED')
  ),
  created_by TEXT NOT NULL,
  created_by_email TEXT NOT NULL,
  approved_by TEXT,
  approved_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (tenant_id, decision_code)
);

CREATE INDEX IF NOT EXISTS idx_exec_dec_tenant_status
  ON executive_decisions(tenant_id, status, priority);

CREATE TABLE IF NOT EXISTS executive_decision_events (
  id TEXT PRIMARY KEY,
  decision_id TEXT NOT NULL REFERENCES executive_decisions(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status TEXT NOT NULL CHECK (
    to_status IN ('DRAFT', 'PROPOSED', 'UNDER_REVIEW', 'APPROVED', 'DEFERRED', 'REJECTED', 'IMPLEMENTED')
  ),
  actor_id TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  sod_override_reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_exec_dec_events_dec
  ON executive_decision_events(decision_id, created_at ASC);

CREATE TRIGGER IF NOT EXISTS trg_exec_dec_events_no_update
BEFORE UPDATE ON executive_decision_events
BEGIN
  SELECT RAISE(ABORT, 'executive_decision_events is append-only and cannot be updated');
END;

CREATE TRIGGER IF NOT EXISTS trg_exec_dec_events_no_delete
BEFORE DELETE ON executive_decision_events
BEGIN
  SELECT RAISE(ABORT, 'executive_decision_events is append-only and cannot be deleted');
END;

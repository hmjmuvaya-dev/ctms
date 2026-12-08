-- Migration 0019: Financial Control Tower (7-Stage Exception Lifecycle) & AI Treasury Copilot Governance
-- Additive, idempotent migration preserving all existing 0001..0018 structures

CREATE TABLE IF NOT EXISTS financial_exceptions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT REFERENCES companies(id) ON DELETE SET NULL,
  exception_code TEXT NOT NULL,
  fingerprint TEXT,
  category TEXT NOT NULL CHECK (
    category IN (
      'CASH',
      'PAYMENT',
      'COLLECTION',
      'RECONCILIATION',
      'APPROVAL',
      'LIQUIDITY',
      'COMPLIANCE',
      'AUDIT',
      'DATA_QUALITY',
      'ANOMALY'
    )
  ),
  severity TEXT NOT NULL CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  status TEXT NOT NULL DEFAULT 'DETECTED' CHECK (
    status IN (
      'DETECTED',
      'CLASSIFIED',
      'ASSIGNED',
      'UNDER_REVIEW',
      'RESOLVED',
      'VERIFIED',
      'CLOSED'
    )
  ),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  amount_decimal TEXT NOT NULL DEFAULT '0.00',
  currency_code TEXT NOT NULL DEFAULT 'IDR',
  source_entity TEXT NOT NULL DEFAULT '',
  source_record_id TEXT NOT NULL DEFAULT '',
  owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  owner_name TEXT NOT NULL DEFAULT '',
  due_date TEXT,
  evidence_notes TEXT NOT NULL DEFAULT '',
  resolution_summary TEXT NOT NULL DEFAULT '',
  detected_by TEXT NOT NULL DEFAULT 'SYSTEM_SCAN',
  resolved_by TEXT,
  resolved_at TEXT,
  verified_by TEXT,
  verified_at TEXT,
  closed_by TEXT,
  closed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (tenant_id, exception_code)
);

CREATE INDEX IF NOT EXISTS idx_fin_exc_tenant_status
  ON financial_exceptions(tenant_id, status, severity);
CREATE INDEX IF NOT EXISTS idx_fin_exc_tenant_company
  ON financial_exceptions(tenant_id, company_id, category);
CREATE INDEX IF NOT EXISTS idx_fin_exc_fingerprint
  ON financial_exceptions(tenant_id, fingerprint);

-- Append-only immutable transition history for every financial exception
CREATE TABLE IF NOT EXISTS financial_exception_events (
  id TEXT PRIMARY KEY,
  exception_id TEXT NOT NULL REFERENCES financial_exceptions(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status TEXT NOT NULL CHECK (
    to_status IN (
      'DETECTED',
      'CLASSIFIED',
      'ASSIGNED',
      'UNDER_REVIEW',
      'RESOLVED',
      'VERIFIED',
      'CLOSED'
    )
  ),
  actor_id TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  evidence_ref TEXT NOT NULL DEFAULT '',
  sod_override_reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_fin_exc_events_exc
  ON financial_exception_events(exception_id, created_at ASC);

CREATE TRIGGER IF NOT EXISTS trg_fin_exc_events_no_update
BEFORE UPDATE ON financial_exception_events
BEGIN
  SELECT RAISE(ABORT, 'financial_exception_events is append-only and cannot be updated');
END;

CREATE TRIGGER IF NOT EXISTS trg_fin_exc_events_no_delete
BEFORE DELETE ON financial_exception_events
BEGIN
  SELECT RAISE(ABORT, 'financial_exception_events is append-only and cannot be deleted');
END;

-- Governed AI Treasury Copilot query audit log (Part 5 Module 10.5)
CREATE TABLE IF NOT EXISTS ai_copilot_queries (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT REFERENCES companies(id) ON DELETE SET NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_email TEXT NOT NULL,
  intent_code TEXT NOT NULL,
  question TEXT NOT NULL,
  answer_mode TEXT NOT NULL CHECK (answer_mode IN ('DETERMINISTIC_GROUNDED', 'GEMINI_GROUNDED', 'INSUFFICIENT_DATA')),
  confidence TEXT NOT NULL CHECK (confidence IN ('HIGH', 'MEDIUM', 'LOW', 'INSUFFICIENT_DATA')),
  answer_summary TEXT NOT NULL,
  sources_json TEXT NOT NULL DEFAULT '[]',
  model_id TEXT NOT NULL DEFAULT 'ctms-deterministic-engine-v1',
  prompt_version TEXT NOT NULL DEFAULT '3.1.0',
  correlation_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_ai_copilot_tenant_created
  ON ai_copilot_queries(tenant_id, created_at DESC);

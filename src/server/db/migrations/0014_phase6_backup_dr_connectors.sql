-- CTMS Enterprise Migration 0014: Phase 4 Connector Adapters & Logs + Phase 6 Backup & Disaster Recovery (RPO/RTO)
PRAGMA foreign_keys = ON;

ALTER TABLE external_connectors ADD COLUMN last_error TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS connector_sync_logs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  connector_id TEXT NOT NULL REFERENCES external_connectors(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('CONFIGURE','TEST','SYNC','DISABLE','RESET')),
  status TEXT NOT NULL CHECK (status IN ('SUCCESS','FAILED')),
  records_processed INTEGER NOT NULL DEFAULT 0,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  detail TEXT NOT NULL DEFAULT '',
  executed_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS backup_snapshots (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  sha256_hash TEXT NOT NULL,
  table_counts_json TEXT NOT NULL DEFAULT '{}',
  runtime_mode TEXT NOT NULL DEFAULT 'sqlite',
  status TEXT NOT NULL DEFAULT 'CREATED' CHECK (status IN ('CREATED','VERIFIED','FAILED','ARCHIVED')),
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS dr_restore_drills (
  id TEXT PRIMARY KEY,
  backup_id TEXT NOT NULL REFERENCES backup_snapshots(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  integrity_status TEXT NOT NULL CHECK (integrity_status IN ('PASSED','FAILED')),
  rto_ms INTEGER NOT NULL DEFAULT 0,
  rpo_minutes INTEGER NOT NULL DEFAULT 0,
  target_rto_ms INTEGER NOT NULL DEFAULT 30000,
  target_rpo_minutes INTEGER NOT NULL DEFAULT 60,
  verified_tables INTEGER NOT NULL DEFAULT 0,
  verified_rows INTEGER NOT NULL DEFAULT 0,
  sla_passed INTEGER NOT NULL DEFAULT 1 CHECK (sla_passed IN (0, 1)),
  notes TEXT NOT NULL DEFAULT '',
  executed_by TEXT REFERENCES users(id),
  executed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS dr_policies (
  tenant_id TEXT PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  target_rpo_minutes INTEGER NOT NULL DEFAULT 60,
  target_rto_ms INTEGER NOT NULL DEFAULT 30000,
  retention_count INTEGER NOT NULL DEFAULT 10,
  auto_verify_enabled INTEGER NOT NULL DEFAULT 1 CHECK (auto_verify_enabled IN (0, 1)),
  updated_by TEXT REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_conn_logs_tenant ON connector_sync_logs(tenant_id, connector_id, created_at);
CREATE INDEX IF NOT EXISTS idx_backup_snap_tenant ON backup_snapshots(tenant_id, created_at);
CREATE INDEX IF NOT EXISTS idx_dr_drills_tenant ON dr_restore_drills(tenant_id, executed_at);

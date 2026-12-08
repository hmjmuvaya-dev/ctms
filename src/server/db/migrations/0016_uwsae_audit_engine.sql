-- Migration 0016: Universal Web System Audit Engine (UWSAE)
-- Evidence-based audit runs, executed test cases, findings, and remediation lifecycle.

CREATE TABLE IF NOT EXISTS uwsae_audit_runs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  environment TEXT NOT NULL DEFAULT 'LOCAL' CHECK (environment IN ('LOCAL', 'STAGING', 'PRODUCTION')),
  mode TEXT NOT NULL DEFAULT 'FULL' CHECK (mode IN ('FULL', 'MODULE', 'RETEST', 'SELF_AUDIT')),
  status TEXT NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED', 'RUNNING', 'PAUSED', 'STOPPED', 'COMPLETED', 'FAILED')),
  target_scope TEXT NOT NULL DEFAULT 'REPOSITORY',
  parent_run_id TEXT REFERENCES uwsae_audit_runs(id) ON DELETE SET NULL,
  selected_modules_json TEXT NOT NULL DEFAULT '[]',
  options_json TEXT NOT NULL DEFAULT '{}',
  progress_pct INTEGER NOT NULL DEFAULT 0 CHECK (progress_pct >= 0 AND progress_pct <= 100),
  current_stage TEXT,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  overall_score REAL,
  classification TEXT NOT NULL DEFAULT 'NOT_TESTED',
  coverage_pct REAL NOT NULL DEFAULT 0,
  confidence_pct REAL NOT NULL DEFAULT 0,
  production_ready INTEGER NOT NULL DEFAULT 0 CHECK (production_ready IN (0, 1)),
  readiness_reason TEXT NOT NULL DEFAULT '',
  critical_count INTEGER NOT NULL DEFAULT 0,
  high_count INTEGER NOT NULL DEFAULT 0,
  medium_count INTEGER NOT NULL DEFAULT 0,
  low_count INTEGER NOT NULL DEFAULT 0,
  info_count INTEGER NOT NULL DEFAULT 0,
  passed_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  warning_count INTEGER NOT NULL DEFAULT 0,
  blocked_count INTEGER NOT NULL DEFAULT 0,
  not_tested_count INTEGER NOT NULL DEFAULT 0,
  not_applicable_count INTEGER NOT NULL DEFAULT 0,
  repo_summary_json TEXT NOT NULL DEFAULT '{}',
  stack_summary_json TEXT NOT NULL DEFAULT '{}',
  scores_json TEXT NOT NULL DEFAULT '[]',
  performance_json TEXT NOT NULL DEFAULT '{}',
  compatibility_json TEXT NOT NULL DEFAULT '{}',
  intelligence_json TEXT NOT NULL DEFAULT '{}',
  tool_availability_json TEXT NOT NULL DEFAULT '[]',
  logs_json TEXT NOT NULL DEFAULT '[]',
  error_message TEXT,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_uwsae_runs_tenant_started
  ON uwsae_audit_runs (tenant_id, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_uwsae_runs_status
  ON uwsae_audit_runs (tenant_id, status);

CREATE TABLE IF NOT EXISTS uwsae_audit_tests (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES uwsae_audit_runs(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  test_code TEXT NOT NULL,
  dimension TEXT NOT NULL,
  category TEXT NOT NULL,
  scenario TEXT NOT NULL,
  test_type TEXT NOT NULL DEFAULT 'AUTOMATED' CHECK (test_type IN ('AUTOMATED', 'STATIC', 'DYNAMIC', 'BENCHMARK', 'MANUAL_REQUIRED')),
  test_input TEXT NOT NULL DEFAULT '',
  expected_result TEXT NOT NULL DEFAULT '',
  actual_result TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('PASS', 'FAIL', 'WARNING', 'NOT_TESTED', 'BLOCKED', 'NOT_APPLICABLE')),
  duration_ms INTEGER NOT NULL DEFAULT 0,
  error_detail TEXT,
  evidence_json TEXT NOT NULL DEFAULT '{}',
  executed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_uwsae_tests_run_dim
  ON uwsae_audit_tests (run_id, dimension, status);

CREATE TABLE IF NOT EXISTS uwsae_audit_findings (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES uwsae_audit_runs(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  finding_code TEXT NOT NULL,
  module TEXT NOT NULL,
  dimension TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO')),
  cvss_score REAL,
  likelihood INTEGER NOT NULL DEFAULT 2 CHECK (likelihood >= 1 AND likelihood <= 5),
  impact INTEGER NOT NULL DEFAULT 2 CHECK (impact >= 1 AND impact <= 5),
  risk_score INTEGER NOT NULL DEFAULT 4 CHECK (risk_score >= 1 AND risk_score <= 25),
  risk_category TEXT NOT NULL CHECK (risk_category IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW')),
  symptom TEXT NOT NULL DEFAULT '',
  root_cause TEXT NOT NULL DEFAULT '',
  affected_file TEXT,
  affected_line INTEGER,
  technical_impact TEXT NOT NULL DEFAULT '',
  business_impact TEXT NOT NULL DEFAULT '',
  reproduction_steps TEXT NOT NULL DEFAULT '',
  evidence_text TEXT NOT NULL DEFAULT '',
  remediation_priority TEXT NOT NULL DEFAULT 'P2',
  proposed_solution TEXT NOT NULL DEFAULT '',
  validation_criteria TEXT NOT NULL DEFAULT '',
  remediation_status TEXT NOT NULL DEFAULT 'OPEN' CHECK (remediation_status IN ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'ACCEPTED_RISK')),
  resolved_at TEXT,
  notes TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_uwsae_findings_run_sev
  ON uwsae_audit_findings (run_id, severity, remediation_status);

CREATE INDEX IF NOT EXISTS idx_uwsae_findings_tenant
  ON uwsae_audit_findings (tenant_id, remediation_status);

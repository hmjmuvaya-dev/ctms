-- CTMS Enterprise Phase 1 Completeness Migration (SQLite Runtime)
PRAGMA foreign_keys = ON;

-- 1. User status (ACTIVE | INACTIVE | SUSPENDED)
ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'SUSPENDED'));
UPDATE users SET status = CASE WHEN is_active = 1 THEN 'ACTIVE' ELSE 'INACTIVE' END;

-- 2. Tenant organization settings (timezone, fiscal year start, status)
ALTER TABLE tenants ADD COLUMN timezone TEXT NOT NULL DEFAULT 'Asia/Jakarta';
ALTER TABLE tenants ADD COLUMN fiscal_year_start_month INTEGER NOT NULL DEFAULT 1;
ALTER TABLE tenants ADD COLUMN status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE'));

-- 3. Bank account metadata extensions
ALTER TABLE bank_accounts ADD COLUMN account_holder TEXT NOT NULL DEFAULT '';
ALTER TABLE bank_accounts ADD COLUMN description TEXT NOT NULL DEFAULT '';

-- 4. Chart of Accounts (COA)
CREATE TABLE IF NOT EXISTS chart_of_accounts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  parent_id TEXT REFERENCES chart_of_accounts(id) ON DELETE SET NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  account_type TEXT NOT NULL CHECK (account_type IN ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE')),
  cash_flow_section TEXT CHECK (cash_flow_section IN ('OPERATING', 'INVESTING', 'FINANCING')),
  normal_balance TEXT NOT NULL DEFAULT 'DEBIT' CHECK (normal_balance IN ('DEBIT', 'CREDIT')),
  is_header INTEGER NOT NULL DEFAULT 0 CHECK (is_header IN (0, 1)),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(tenant_id, code)
);

-- 5. Cash transaction COA & Internal Transfer link columns
ALTER TABLE cash_transactions ADD COLUMN coa_id TEXT REFERENCES chart_of_accounts(id) ON DELETE SET NULL;
ALTER TABLE cash_transactions ADD COLUMN is_internal_transfer INTEGER NOT NULL DEFAULT 0 CHECK (is_internal_transfer IN (0, 1));
ALTER TABLE cash_transactions ADD COLUMN transfer_link_id TEXT;

-- 6. Atomic Internal Bank Transfer Links
CREATE TABLE IF NOT EXISTS transaction_transfer_links (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  from_bank_account_id TEXT NOT NULL REFERENCES bank_accounts(id) ON DELETE RESTRICT,
  to_bank_account_id TEXT NOT NULL REFERENCES bank_accounts(id) ON DELETE RESTRICT,
  outflow_transaction_id TEXT NOT NULL REFERENCES cash_transactions(id) ON DELETE CASCADE,
  inflow_transaction_id TEXT NOT NULL REFERENCES cash_transactions(id) ON DELETE CASCADE,
  currency_code TEXT NOT NULL,
  amount_decimal TEXT NOT NULL,
  transfer_date TEXT NOT NULL,
  reference_number TEXT,
  status TEXT NOT NULL DEFAULT 'APPROVED' CHECK (status IN ('DRAFT', 'SUBMITTED', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'CANCELLED')),
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 7. Transaction Attachments Metadata
CREATE TABLE IF NOT EXISTS transaction_attachments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  transaction_id TEXT NOT NULL REFERENCES cash_transactions(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL CHECK (mime_type IN ('application/pdf', 'image/png', 'image/jpeg')),
  file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 5242880),
  storage_path TEXT NOT NULL,
  sha256_checksum TEXT NOT NULL,
  uploaded_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 8. Per-Tenant Dynamic RBAC Permission Overrides
CREATE TABLE IF NOT EXISTS tenant_role_permissions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  role_code TEXT NOT NULL,
  module_code TEXT NOT NULL,
  action_code TEXT NOT NULL,
  allowed INTEGER NOT NULL CHECK (allowed IN (0, 1)),
  updated_by TEXT REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(tenant_id, role_code, module_code, action_code)
);

-- 9. Performance & Lookup Indexes
CREATE INDEX IF NOT EXISTS idx_coa_tenant_code ON chart_of_accounts(tenant_id, code);
CREATE INDEX IF NOT EXISTS idx_transfer_links_company ON transaction_transfer_links(tenant_id, company_id, transfer_date);
CREATE INDEX IF NOT EXISTS idx_tx_attachments_tx ON transaction_attachments(tenant_id, transaction_id);
CREATE INDEX IF NOT EXISTS idx_cash_tx_transfer_link ON cash_transactions(transfer_link_id);
CREATE INDEX IF NOT EXISTS idx_cash_tx_coa ON cash_transactions(coa_id);
CREATE INDEX IF NOT EXISTS idx_tenant_rbac_lookup ON tenant_role_permissions(tenant_id, role_code);

-- 10. Runtime Audit Log Immutability Triggers (Append-Only Enforcement)
CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_update
BEFORE UPDATE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'audit_logs table is append-only; UPDATE is prohibited');
END;

CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_delete
BEFORE DELETE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'audit_logs table is append-only; DELETE is prohibited');
END;

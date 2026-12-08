-- Migration 0003: Seed 15 Canonical Enterprise RBAC Roles & Baseline Permissions
INSERT OR IGNORE INTO roles (code, name, description, default_scope, is_system) VALUES
  ('SUPER_ADMIN', 'Super Admin', 'Full platform and tenant administration', 'GROUP', 1),
  ('GROUP_ADMIN', 'Group Admin', 'Corporate group organization and user administration', 'GROUP', 1),
  ('GROUP_CFO', 'Group CFO', 'Consolidated group financial oversight and approvals', 'GROUP', 1),
  ('COMPANY_CFO', 'Company CFO', 'Entity CFO with company approval authority', 'COMPANY', 1),
  ('FINANCE_DIRECTOR', 'Finance Director', 'Operational finance director approvals', 'COMPANY', 1),
  ('TREASURY_MANAGER', 'Treasury Manager', 'Bank accounts, liquidity, and cash execution', 'COMPANY', 1),
  ('FINANCE_MANAGER', 'Finance Manager', 'Daily cash and working capital operations', 'COMPANY', 1),
  ('FINANCIAL_CONTROLLER', 'Financial Controller', 'Accounting control, reconciliation, period lock', 'COMPANY', 1),
  ('ACCOUNTANT', 'Accountant', 'Transaction entry and ledger reconciliation', 'BRANCH', 1),
  ('AP_OFFICER', 'AP Officer', 'Payables and supplier disbursement requests', 'BRANCH', 1),
  ('AR_OFFICER', 'AR Officer', 'Receivables and customer receipt tracking', 'BRANCH', 1),
  ('BUDGET_ANALYST', 'Budget Analyst', 'Budgeting and variance reporting', 'COMPANY', 1),
  ('RISK_MANAGER', 'Risk Manager', 'Liquidity, FX, and macro risk monitoring', 'GROUP', 1),
  ('AUDITOR', 'Auditor', 'Read-only access to financials and audit trail', 'GROUP', 1),
  ('EXECUTIVE_VIEWER', 'Executive Viewer', 'Read-only executive dashboard and reports', 'GROUP', 1);

INSERT OR IGNORE INTO permissions (code, module, resource, action, description) VALUES
  ('organization.company.view', 'organization', 'company', 'view', 'View organization and companies'),
  ('organization.company.create', 'organization', 'company', 'create', 'Create company or branch entities'),
  ('organization.company.update', 'organization', 'company', 'update', 'Update organization attributes'),
  ('organization.user.manage', 'organization', 'user', 'administer', 'Manage users, memberships, and assignments'),
  ('organization.role.manage', 'organization', 'role', 'administer', 'Manage roles and permission mappings'),
  ('cash.bank_account.view', 'cash', 'bank_account', 'view', 'View bank accounts'),
  ('cash.bank_account.create', 'cash', 'bank_account', 'create', 'Create bank accounts'),
  ('cash.bank_account.update', 'cash', 'bank_account', 'update', 'Update or toggle bank account status'),
  ('cash.transaction.view', 'cash', 'transaction', 'view', 'View cash transactions'),
  ('cash.transaction.create', 'cash', 'transaction', 'create', 'Create draft cash transactions'),
  ('cash.transaction.update', 'cash', 'transaction', 'update', 'Update draft cash transactions'),
  ('cash.transaction.submit', 'cash', 'transaction', 'submit', 'Submit transactions for approval'),
  ('cash.transaction.approve', 'cash', 'transaction', 'approve', 'Approve submitted cash transactions'),
  ('cash.transaction.reject', 'cash', 'transaction', 'reject', 'Reject submitted cash transactions'),
  ('cash.position.view', 'cash', 'position', 'view', 'View and refresh cash position'),
  ('cash.position.export', 'cash', 'position', 'export', 'Export cash position reports'),
  ('cash.cash_flow.view', 'cash', 'cash_flow', 'view', 'View direct cash flow reports'),
  ('audit.log.view', 'audit', 'log', 'view', 'View immutable audit trail');

INSERT OR IGNORE INTO role_permissions (role_code, permission_code)
SELECT 'SUPER_ADMIN', code FROM permissions;

-- Supabase PostgreSQL Migration 0017: Reference Seed Data (Currencies, Banks, Cash Flow Categories, Roles & Permissions)
INSERT INTO public.currencies (code, name, symbol, decimal_places, is_active) VALUES
  ('IDR', 'Indonesian Rupiah', 'Rp', 2, TRUE),
  ('USD', 'US Dollar', '$', 2, TRUE),
  ('EUR', 'Euro', '€', 2, TRUE),
  ('SGD', 'Singapore Dollar', 'S$', 2, TRUE),
  ('JPY', 'Japanese Yen', '¥', 0, TRUE),
  ('CNY', 'Chinese Yuan', '¥', 2, TRUE),
  ('AUD', 'Australian Dollar', 'A$', 2, TRUE),
  ('GBP', 'British Pound Sterling', '£', 2, TRUE)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.bank_master (code, name, swift_code, country_code, is_active) VALUES
  ('BMRI', 'Bank Mandiri (Persero) Tbk', 'BMRIIDJA', 'ID', TRUE),
  ('BBCA', 'Bank Central Asia Tbk', 'CENAIDJA', 'ID', TRUE),
  ('BBNI', 'Bank Negara Indonesia (Persero) Tbk', 'BNINIDJA', 'ID', TRUE),
  ('BBRI', 'Bank Rakyat Indonesia (Persero) Tbk', 'BRINIDJA', 'ID', TRUE),
  ('DBSS', 'DBS Bank Ltd', 'DBSSSGSG', 'SG', TRUE),
  ('CITI', 'Citibank N.A.', 'CITIIDJX', 'US', TRUE),
  ('CASH', 'Kas Tunai Internal', 'INTERNAL', 'ID', TRUE)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.cash_flow_categories (category_code, category_name, cash_flow_section, direction_rule, is_active) VALUES
  ('CUSTOMER_COLLECTION', 'Customer Receipts', 'OPERATING', 'INFLOW', TRUE),
  ('SUPPLIER_PAYMENT', 'Supplier Payments', 'OPERATING', 'OUTFLOW', TRUE),
  ('PAYROLL', 'Payroll', 'OPERATING', 'OUTFLOW', TRUE),
  ('OPERATING_EXPENSE', 'Operating Expenses', 'OPERATING', 'OUTFLOW', TRUE),
  ('TAX_PAYMENT', 'Tax Payments', 'OPERATING', 'OUTFLOW', TRUE),
  ('OTHER_OPERATING', 'Other Operating Cash Flow', 'OPERATING', 'BOTH', TRUE),
  ('CAPEX', 'CAPEX', 'INVESTING', 'OUTFLOW', TRUE),
  ('ASSET_SALE', 'Asset Sale', 'INVESTING', 'INFLOW', TRUE),
  ('INVESTMENT_PURCHASE', 'Investment Purchase', 'INVESTING', 'OUTFLOW', TRUE),
  ('INVESTMENT_REDEMPTION', 'Investment Redemption', 'INVESTING', 'INFLOW', TRUE),
  ('LOAN_PROCEEDS', 'Loan Proceeds', 'FINANCING', 'INFLOW', TRUE),
  ('PRINCIPAL_REPAYMENT', 'Principal Repayment', 'FINANCING', 'OUTFLOW', TRUE),
  ('INTEREST_PAYMENT', 'Interest Payment', 'FINANCING', 'OUTFLOW', TRUE),
  ('EQUITY_INJECTION', 'Equity Injection', 'FINANCING', 'INFLOW', TRUE),
  ('DIVIDEND_PAYMENT', 'Dividend Payment', 'FINANCING', 'OUTFLOW', TRUE)
ON CONFLICT (category_code) DO NOTHING;

INSERT INTO public.payment_methods (code, name, is_active) VALUES
  ('RTGS', 'Bank Indonesia RTGS', TRUE),
  ('SKNBI', 'Kliring Nasional (SKNBI)', TRUE),
  ('BIFAST', 'BI-FAST Real-Time Transfer', TRUE),
  ('SWIFT', 'SWIFT Cross-Border Wire', TRUE),
  ('VIRTUAL_ACCOUNT', 'Virtual Account Collection', TRUE),
  ('CASH', 'Kas Tunai', TRUE)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.roles (code, name, description, default_scope) VALUES
  ('SUPER_ADMIN', 'Super Admin', 'Full platform and tenant administration', 'GROUP'),
  ('GROUP_ADMIN', 'Group Admin', 'Corporate group organization and user administration', 'GROUP'),
  ('GROUP_CFO', 'Group CFO', 'Consolidated group financial oversight and approvals', 'GROUP'),
  ('COMPANY_CFO', 'Company CFO', 'Entity CFO with company approval authority', 'COMPANY'),
  ('FINANCE_DIRECTOR', 'Finance Director', 'Operational finance director approvals', 'COMPANY'),
  ('TREASURY_MANAGER', 'Treasury Manager', 'Bank accounts, liquidity, and cash execution', 'COMPANY'),
  ('FINANCE_MANAGER', 'Finance Manager', 'Daily cash and working capital operations', 'COMPANY'),
  ('FINANCIAL_CONTROLLER', 'Financial Controller', 'Accounting control, reconciliation, period lock', 'COMPANY'),
  ('ACCOUNTANT', 'Accountant', 'Transaction entry and ledger reconciliation', 'BRANCH'),
  ('AP_OFFICER', 'AP Officer', 'Payables and supplier disbursement requests', 'BRANCH'),
  ('AR_OFFICER', 'AR Officer', 'Receivables and customer receipt tracking', 'BRANCH'),
  ('BUDGET_ANALYST', 'Budget Analyst', 'Budgeting and variance reporting', 'COMPANY'),
  ('RISK_MANAGER', 'Risk Manager', 'Liquidity, FX, and macro risk monitoring', 'GROUP'),
  ('AUDITOR', 'Auditor', 'Read-only access to financials and audit trail', 'GROUP'),
  ('EXECUTIVE_VIEWER', 'Executive Viewer', 'Read-only executive dashboard and reports', 'GROUP')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.permissions (code, module, resource, action, description) VALUES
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
  ('audit.log.view', 'audit', 'log', 'view', 'View immutable audit trail')
ON CONFLICT (code) DO NOTHING;

-- Baseline role permissions (never grants approve to Accountant/Viewer/Auditor)
INSERT INTO public.role_permissions (role_code, permission_code)
SELECT 'SUPER_ADMIN', code FROM public.permissions
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_code, permission_code) VALUES
  ('GROUP_ADMIN', 'organization.company.view'),
  ('GROUP_ADMIN', 'organization.company.create'),
  ('GROUP_ADMIN', 'organization.company.update'),
  ('GROUP_ADMIN', 'organization.user.manage'),
  ('GROUP_ADMIN', 'organization.role.manage'),
  ('GROUP_ADMIN', 'cash.bank_account.view'),
  ('GROUP_ADMIN', 'cash.transaction.view'),
  ('GROUP_ADMIN', 'cash.position.view'),
  ('GROUP_ADMIN', 'cash.cash_flow.view'),
  ('GROUP_ADMIN', 'audit.log.view'),
  ('GROUP_CFO', 'organization.company.view'),
  ('GROUP_CFO', 'cash.bank_account.view'),
  ('GROUP_CFO', 'cash.transaction.view'),
  ('GROUP_CFO', 'cash.transaction.create'),
  ('GROUP_CFO', 'cash.transaction.submit'),
  ('GROUP_CFO', 'cash.transaction.approve'),
  ('GROUP_CFO', 'cash.transaction.reject'),
  ('GROUP_CFO', 'cash.position.view'),
  ('GROUP_CFO', 'cash.position.export'),
  ('GROUP_CFO', 'cash.cash_flow.view'),
  ('GROUP_CFO', 'audit.log.view'),
  ('COMPANY_CFO', 'organization.company.view'),
  ('COMPANY_CFO', 'cash.bank_account.view'),
  ('COMPANY_CFO', 'cash.bank_account.create'),
  ('COMPANY_CFO', 'cash.bank_account.update'),
  ('COMPANY_CFO', 'cash.transaction.view'),
  ('COMPANY_CFO', 'cash.transaction.create'),
  ('COMPANY_CFO', 'cash.transaction.submit'),
  ('COMPANY_CFO', 'cash.transaction.approve'),
  ('COMPANY_CFO', 'cash.transaction.reject'),
  ('COMPANY_CFO', 'cash.position.view'),
  ('COMPANY_CFO', 'cash.position.export'),
  ('COMPANY_CFO', 'cash.cash_flow.view'),
  ('TREASURY_MANAGER', 'organization.company.view'),
  ('TREASURY_MANAGER', 'cash.bank_account.view'),
  ('TREASURY_MANAGER', 'cash.bank_account.create'),
  ('TREASURY_MANAGER', 'cash.bank_account.update'),
  ('TREASURY_MANAGER', 'cash.transaction.view'),
  ('TREASURY_MANAGER', 'cash.transaction.create'),
  ('TREASURY_MANAGER', 'cash.transaction.update'),
  ('TREASURY_MANAGER', 'cash.transaction.submit'),
  ('TREASURY_MANAGER', 'cash.position.view'),
  ('TREASURY_MANAGER', 'cash.position.export'),
  ('TREASURY_MANAGER', 'cash.cash_flow.view'),
  ('FINANCIAL_CONTROLLER', 'organization.company.view'),
  ('FINANCIAL_CONTROLLER', 'cash.bank_account.view'),
  ('FINANCIAL_CONTROLLER', 'cash.transaction.view'),
  ('FINANCIAL_CONTROLLER', 'cash.transaction.approve'),
  ('FINANCIAL_CONTROLLER', 'cash.transaction.reject'),
  ('FINANCIAL_CONTROLLER', 'cash.position.view'),
  ('FINANCIAL_CONTROLLER', 'cash.cash_flow.view'),
  ('FINANCIAL_CONTROLLER', 'audit.log.view'),
  ('ACCOUNTANT', 'organization.company.view'),
  ('ACCOUNTANT', 'cash.bank_account.view'),
  ('ACCOUNTANT', 'cash.transaction.view'),
  ('ACCOUNTANT', 'cash.transaction.create'),
  ('ACCOUNTANT', 'cash.transaction.update'),
  ('ACCOUNTANT', 'cash.transaction.submit'),
  ('ACCOUNTANT', 'cash.position.view'),
  ('ACCOUNTANT', 'cash.cash_flow.view'),
  ('AUDITOR', 'organization.company.view'),
  ('AUDITOR', 'cash.bank_account.view'),
  ('AUDITOR', 'cash.transaction.view'),
  ('AUDITOR', 'cash.position.view'),
  ('AUDITOR', 'cash.position.export'),
  ('AUDITOR', 'cash.cash_flow.view'),
  ('AUDITOR', 'audit.log.view'),
  ('EXECUTIVE_VIEWER', 'organization.company.view'),
  ('EXECUTIVE_VIEWER', 'cash.bank_account.view'),
  ('EXECUTIVE_VIEWER', 'cash.transaction.view'),
  ('EXECUTIVE_VIEWER', 'cash.position.view'),
  ('EXECUTIVE_VIEWER', 'cash.cash_flow.view')
ON CONFLICT DO NOTHING;

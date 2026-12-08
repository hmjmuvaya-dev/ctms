-- Supabase PostgreSQL Migration 0033: Phase 1 Completeness & Audit Parity
-- Additive migration for COA, atomic bank transfers, transaction attachments, dynamic RBAC, and tenant/user settings

ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Jakarta',
  ADD COLUMN IF NOT EXISTS fiscal_year_start_month SMALLINT NOT NULL DEFAULT 1 CHECK (fiscal_year_start_month BETWEEN 1 AND 12),
  ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE'));

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'SUSPENDED'));

ALTER TABLE public.bank_accounts
  ADD COLUMN IF NOT EXISTS account_holder VARCHAR(160) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public.chart_of_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  parent_id UUID REFERENCES public.chart_of_accounts(id) ON DELETE SET NULL,
  code VARCHAR(40) NOT NULL,
  name VARCHAR(160) NOT NULL,
  account_type VARCHAR(20) NOT NULL CHECK (account_type IN ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE')),
  cash_flow_section VARCHAR(20) CHECK (cash_flow_section IN ('OPERATING', 'INVESTING', 'FINANCING')),
  normal_balance VARCHAR(10) NOT NULL DEFAULT 'DEBIT' CHECK (normal_balance IN ('DEBIT', 'CREDIT')),
  is_header BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, code)
);

ALTER TABLE public.cash_transactions
  ADD COLUMN IF NOT EXISTS coa_id UUID REFERENCES public.chart_of_accounts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_internal_transfer BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS transfer_link_id UUID;

CREATE TABLE IF NOT EXISTS public.transaction_transfer_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  from_bank_account_id UUID NOT NULL REFERENCES public.bank_accounts(id) ON DELETE RESTRICT,
  to_bank_account_id UUID NOT NULL REFERENCES public.bank_accounts(id) ON DELETE RESTRICT,
  outflow_transaction_id UUID NOT NULL REFERENCES public.cash_transactions(id) ON DELETE CASCADE,
  inflow_transaction_id UUID NOT NULL REFERENCES public.cash_transactions(id) ON DELETE CASCADE,
  currency_code VARCHAR(8) NOT NULL,
  amount_decimal NUMERIC(20, 2) NOT NULL CHECK (amount_decimal > 0),
  transfer_date DATE NOT NULL,
  reference_number VARCHAR(80),
  status VARCHAR(30) NOT NULL DEFAULT 'APPROVED' CHECK (status IN ('DRAFT', 'SUBMITTED', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'CANCELLED')),
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.transaction_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  transaction_id UUID NOT NULL REFERENCES public.cash_transactions(id) ON DELETE CASCADE,
  file_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(80) NOT NULL CHECK (mime_type IN ('application/pdf', 'image/png', 'image/jpeg')),
  file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 5242880),
  storage_path TEXT NOT NULL,
  sha256_checksum VARCHAR(64) NOT NULL,
  uploaded_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tenant_role_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  role_code VARCHAR(40) NOT NULL,
  module_code VARCHAR(40) NOT NULL,
  action_code VARCHAR(30) NOT NULL,
  allowed BOOLEAN NOT NULL,
  updated_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, role_code, module_code, action_code)
);

CREATE INDEX IF NOT EXISTS idx_pg_coa_tenant_code ON public.chart_of_accounts(tenant_id, code);
CREATE INDEX IF NOT EXISTS idx_pg_transfer_links_company ON public.transaction_transfer_links(tenant_id, company_id, transfer_date);
CREATE INDEX IF NOT EXISTS idx_pg_tx_attachments_tx ON public.transaction_attachments(tenant_id, transaction_id);
CREATE INDEX IF NOT EXISTS idx_pg_cash_tx_transfer_link ON public.cash_transactions(transfer_link_id);
CREATE INDEX IF NOT EXISTS idx_pg_tenant_rbac_lookup ON public.tenant_role_permissions(tenant_id, role_code);

ALTER TABLE public.chart_of_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaction_transfer_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaction_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_role_permissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS coa_select_policy ON public.chart_of_accounts;
CREATE POLICY coa_select_policy ON public.chart_of_accounts
  FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));

DROP POLICY IF EXISTS coa_write_policy ON public.chart_of_accounts;
CREATE POLICY coa_write_policy ON public.chart_of_accounts
  FOR ALL
  USING (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_has_permission('organization.master_data.update', tenant_id))
  WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_has_permission('organization.master_data.update', tenant_id));

DROP POLICY IF EXISTS transfer_links_select_policy ON public.transaction_transfer_links;
CREATE POLICY transfer_links_select_policy ON public.transaction_transfer_links
  FOR SELECT USING (
    tenant_id IN (SELECT public.current_user_tenant_ids())
    AND public.user_can_access_company(company_id)
    AND public.user_has_permission('cash.transaction.view', tenant_id)
  );

DROP POLICY IF EXISTS transfer_links_insert_policy ON public.transaction_transfer_links;
CREATE POLICY transfer_links_insert_policy ON public.transaction_transfer_links
  FOR INSERT WITH CHECK (
    tenant_id IN (SELECT public.current_user_tenant_ids())
    AND public.user_can_access_company(company_id)
    AND public.user_has_permission('cash.transaction.create', tenant_id)
  );

DROP POLICY IF EXISTS attachments_select_policy ON public.transaction_attachments;
CREATE POLICY attachments_select_policy ON public.transaction_attachments
  FOR SELECT USING (
    tenant_id IN (SELECT public.current_user_tenant_ids())
    AND public.user_can_access_company(company_id)
    AND public.user_has_permission('cash.transaction.view', tenant_id)
  );

DROP POLICY IF EXISTS attachments_insert_policy ON public.transaction_attachments;
CREATE POLICY attachments_insert_policy ON public.transaction_attachments
  FOR INSERT WITH CHECK (
    tenant_id IN (SELECT public.current_user_tenant_ids())
    AND public.user_can_access_company(company_id)
    AND public.user_has_permission('cash.transaction.create', tenant_id)
  );

DROP POLICY IF EXISTS tenant_rbac_select_policy ON public.tenant_role_permissions;
CREATE POLICY tenant_rbac_select_policy ON public.tenant_role_permissions
  FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));

DROP POLICY IF EXISTS tenant_rbac_write_policy ON public.tenant_role_permissions;
CREATE POLICY tenant_rbac_write_policy ON public.tenant_role_permissions
  FOR ALL
  USING (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_has_permission('organization.user.manage', tenant_id))
  WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_has_permission('organization.user.manage', tenant_id));

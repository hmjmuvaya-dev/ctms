-- Supabase PostgreSQL Migration 0015: Comprehensive Row-Level Security Policies
ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiscal_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiscal_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exchange_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_company_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_branch_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_role_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.legal_entities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cost_centers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profit_centers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaction_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.counterparty_master ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_position_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.approval_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.approval_actions ENABLE ROW LEVEL SECURITY;

-- Tenant & Corporate Group Read/Admin Policies
DROP POLICY IF EXISTS tenant_read_policy ON public.tenants;
CREATE POLICY tenant_read_policy ON public.tenants
  FOR SELECT USING (id IN (SELECT public.current_user_tenant_ids()));

DROP POLICY IF EXISTS group_read_policy ON public.corporate_groups;
CREATE POLICY group_read_policy ON public.corporate_groups
  FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));

-- Profiles: user reads own profile or tenant admins read tenant profiles
DROP POLICY IF EXISTS profile_self_or_admin_select ON public.profiles;
CREATE POLICY profile_self_or_admin_select ON public.profiles
  FOR SELECT USING (
    id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.memberships m
      WHERE m.user_id = public.profiles.id
        AND m.tenant_id IN (SELECT public.current_user_tenant_ids())
    )
  );

-- Memberships & Role Assignments (Strict Tenant Check + No Self-Escalation)
DROP POLICY IF EXISTS memberships_select_policy ON public.memberships;
CREATE POLICY memberships_select_policy ON public.memberships
  FOR SELECT USING (
    user_id = auth.uid()
    OR (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_has_permission('organization.user.manage', tenant_id))
  );

DROP POLICY IF EXISTS memberships_admin_write_policy ON public.memberships;
CREATE POLICY memberships_admin_write_policy ON public.memberships
  FOR ALL
  USING (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_has_permission('organization.user.manage', tenant_id))
  WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_has_permission('organization.user.manage', tenant_id));

-- Company-scoped policies replacing broad FOR ALL on sensitive business tables
DROP POLICY IF EXISTS tenant_isolation_bank_accounts ON public.bank_accounts;
CREATE POLICY bank_accounts_select_policy ON public.bank_accounts
  FOR SELECT USING (
    tenant_id IN (SELECT public.current_user_tenant_ids())
    AND public.user_can_access_company(company_id)
    AND public.user_has_permission('cash.bank_account.view', tenant_id)
  );

CREATE POLICY bank_accounts_insert_policy ON public.bank_accounts
  FOR INSERT WITH CHECK (
    tenant_id IN (SELECT public.current_user_tenant_ids())
    AND public.user_can_access_company(company_id)
    AND public.user_has_permission('cash.bank_account.create', tenant_id)
  );

CREATE POLICY bank_accounts_update_policy ON public.bank_accounts
  FOR UPDATE
  USING (
    tenant_id IN (SELECT public.current_user_tenant_ids())
    AND public.user_can_access_company(company_id)
    AND public.user_has_permission('cash.bank_account.update', tenant_id)
  )
  WITH CHECK (
    tenant_id IN (SELECT public.current_user_tenant_ids())
    AND public.user_can_access_company(company_id)
    AND public.user_has_permission('cash.bank_account.update', tenant_id)
  );

DROP POLICY IF EXISTS tenant_isolation_cash_tx ON public.cash_transactions;
CREATE POLICY cash_tx_select_policy ON public.cash_transactions
  FOR SELECT USING (
    tenant_id IN (SELECT public.current_user_tenant_ids())
    AND public.user_can_access_company(company_id)
    AND public.user_has_permission('cash.transaction.view', tenant_id)
  );

CREATE POLICY cash_tx_insert_policy ON public.cash_transactions
  FOR INSERT WITH CHECK (
    tenant_id IN (SELECT public.current_user_tenant_ids())
    AND public.user_can_access_company(company_id)
    AND public.user_has_permission('cash.transaction.create', tenant_id)
  );

CREATE POLICY cash_tx_update_policy ON public.cash_transactions
  FOR UPDATE
  USING (
    tenant_id IN (SELECT public.current_user_tenant_ids())
    AND public.user_can_access_company(company_id)
    AND (
      public.user_has_permission('cash.transaction.update', tenant_id)
      OR public.user_has_permission('cash.transaction.approve', tenant_id)
    )
  )
  WITH CHECK (
    tenant_id IN (SELECT public.current_user_tenant_ids())
    AND public.user_can_access_company(company_id)
  );

-- Cash Position Snapshots
DROP POLICY IF EXISTS snapshots_select_policy ON public.cash_position_snapshots;
CREATE POLICY snapshots_select_policy ON public.cash_position_snapshots
  FOR SELECT USING (
    tenant_id IN (SELECT public.current_user_tenant_ids())
    AND (company_id IS NULL OR public.user_can_access_company(company_id))
    AND public.user_has_permission('cash.position.view', tenant_id)
  );

CREATE POLICY snapshots_write_policy ON public.cash_position_snapshots
  FOR INSERT WITH CHECK (
    tenant_id IN (SELECT public.current_user_tenant_ids())
    AND (company_id IS NULL OR public.user_can_access_company(company_id))
    AND public.user_has_permission('cash.position.view', tenant_id)
  );

-- Branches, Fiscal Periods, Exchange Rates
DROP POLICY IF EXISTS branches_select_policy ON public.branches;
CREATE POLICY branches_select_policy ON public.branches
  FOR SELECT USING (
    tenant_id IN (SELECT public.current_user_tenant_ids())
    AND public.user_can_access_branch(id)
  );

DROP POLICY IF EXISTS fiscal_periods_select_policy ON public.fiscal_periods;
CREATE POLICY fiscal_periods_select_policy ON public.fiscal_periods
  FOR SELECT USING (
    tenant_id IN (SELECT public.current_user_tenant_ids())
    AND public.user_can_access_company(company_id)
  );

DROP POLICY IF EXISTS exchange_rates_select_policy ON public.exchange_rates;
CREATE POLICY exchange_rates_select_policy ON public.exchange_rates
  FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()));

-- Audit logs strictly read-only for authorized auditors/admins (no UPDATE/DELETE)
DROP POLICY IF EXISTS tenant_isolation_audit ON public.audit_logs;
CREATE POLICY audit_logs_select_policy ON public.audit_logs
  FOR SELECT USING (
    tenant_id IN (SELECT public.current_user_tenant_ids())
    AND public.user_has_permission('audit.log.view', tenant_id)
    AND (company_id IS NULL OR public.user_can_access_company(company_id))
  );

CREATE POLICY audit_logs_insert_policy ON public.audit_logs
  FOR INSERT WITH CHECK (
    tenant_id IN (SELECT public.current_user_tenant_ids())
  );

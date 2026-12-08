-- Supabase PostgreSQL Migration 0016: Composite Indexes & Integrity Constraints
CREATE INDEX IF NOT EXISTS idx_pg_cash_tx_cutoff ON public.cash_transactions(tenant_id, company_id, status, transaction_date);
CREATE INDEX IF NOT EXISTS idx_pg_cash_snapshots_date ON public.cash_position_snapshots(tenant_id, company_id, snapshot_date DESC);
CREATE INDEX IF NOT EXISTS idx_pg_audit_filter ON public.audit_logs(tenant_id, module, action, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pg_branches_company ON public.branches(tenant_id, company_id);
CREATE INDEX IF NOT EXISTS idx_pg_role_assignments_user ON public.user_role_assignments(tenant_id, user_id, is_active);
CREATE INDEX IF NOT EXISTS idx_pg_approval_entity ON public.approval_requests(tenant_id, entity_type, entity_id);

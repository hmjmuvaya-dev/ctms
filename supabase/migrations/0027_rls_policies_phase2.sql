-- Supabase PostgreSQL Migration 0027: Comprehensive RLS Policies for Phase 2 Tables
-- Uses non-recursive SECURITY DEFINER helpers from 0014_rls_helper_functions.sql

DO $$
DECLARE
  tbl TEXT;
  company_scoped_tables TEXT[] := ARRAY[
    'bank_account_balances','bank_transactions','bank_reconciliations','bank_reconciliation_items',
    'deposits','deposit_schedules','credit_facilities','loans','loan_drawdowns','loan_repayments',
    'loan_schedules','interest_rate_histories','cash_pooling_rules','treasury_forecasts','fx_exposures','treasury_limits',
    'customers','customer_credit_profiles','customer_invoices','customer_receipts','customer_receipt_allocations',
    'customer_credit_notes','collection_forecasts','receivable_aging_snapshots','collection_actions',
    'vendors','vendor_credit_profiles','vendor_invoices','vendor_payments','vendor_payment_allocations',
    'vendor_credit_notes','payment_forecasts','payable_aging_snapshots','payment_plans',
    'inventory_locations','inventory_items','inventory_movements','inventory_balances','inventory_valuations',
    'inventory_forecasts','working_capital_snapshots','working_capital_assumptions',
    'budget_versions','budget_lines','budget_assumptions','financial_assumptions','capex_plans','opex_plans',
    'revenue_plans','expense_plans','forecast_models','forecast_versions','forecast_actual_comparisons',
    'currency_revaluation_runs','company_industry_assignments','industry_forecast_drivers',
    'scenario_versions','scenario_calculation_runs','scenario_results','scenario_comparisons',
    'scenario_sensitivity_runs','financial_metrics','financial_ratio_snapshots','cash_flow_snapshots',
    'liquidity_snapshots','financial_health_snapshots'
  ];
BEGIN
  FOREACH tbl IN ARRAY company_scoped_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS phase2_select_%I ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY phase2_select_%I ON public.%I FOR SELECT USING (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id));',
      tbl, tbl
    );
  END LOOP;
END $$;

-- Granular write policies by module permission
CREATE POLICY treasury_tx_write ON public.bank_transactions FOR INSERT WITH CHECK (
  tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id) AND public.user_has_permission('treasury.create', tenant_id)
);
CREATE POLICY treasury_recon_write ON public.bank_reconciliations FOR ALL USING (
  tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id) AND public.user_has_permission('treasury.reconcile', tenant_id)
) WITH CHECK (
  tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id) AND public.user_has_permission('treasury.reconcile', tenant_id)
);
CREATE POLICY treasury_deposits_write ON public.deposits FOR ALL USING (
  tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id) AND public.user_has_permission('treasury.create', tenant_id)
) WITH CHECK (
  tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id)
);
CREATE POLICY treasury_loans_write ON public.loans FOR ALL USING (
  tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id) AND public.user_has_permission('treasury.create', tenant_id)
) WITH CHECK (
  tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id)
);

-- AR & AP write separation
CREATE POLICY ar_customers_write ON public.customers FOR ALL USING (
  tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id) AND public.user_has_permission('ar.create', tenant_id)
) WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id));

CREATE POLICY ar_invoices_write ON public.customer_invoices FOR ALL USING (
  tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id) AND (public.user_has_permission('ar.create', tenant_id) OR public.user_has_permission('ar.approve', tenant_id))
) WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id));

CREATE POLICY ap_vendors_write ON public.vendors FOR ALL USING (
  tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id) AND public.user_has_permission('ap.update', tenant_id)
) WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id) AND public.user_has_permission('ap.create', tenant_id));

CREATE POLICY ap_invoices_write ON public.vendor_invoices FOR ALL USING (
  tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id) AND (public.user_has_permission('ap.create', tenant_id) OR public.user_has_permission('ap.approve', tenant_id))
) WITH CHECK (tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id));

-- Budgeting & Forecasting write policies (immutable when LOCKED)
CREATE POLICY budget_versions_write ON public.budget_versions FOR INSERT WITH CHECK (
  tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id) AND public.user_has_permission('budget.create', tenant_id)
);
CREATE POLICY budget_versions_update ON public.budget_versions FOR UPDATE USING (
  tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id) AND status <> 'LOCKED' AND (public.user_has_permission('budget.update', tenant_id) OR public.user_has_permission('budget.approve', tenant_id) OR public.user_has_permission('budget.lock', tenant_id))
);

CREATE POLICY forecast_versions_write ON public.forecast_versions FOR INSERT WITH CHECK (
  tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id) AND public.user_has_permission('forecast.create', tenant_id)
);
CREATE POLICY forecast_versions_update ON public.forecast_versions FOR UPDATE USING (
  tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(company_id) AND is_locked = FALSE
);

-- Immutable Run/Snapshot logs (INSERT + SELECT only, no UPDATE/DELETE)
ALTER TABLE public.report_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY report_runs_select ON public.report_runs FOR SELECT USING (
  tenant_id IN (SELECT public.current_user_tenant_ids()) AND (company_id IS NULL OR public.user_can_access_company(company_id)) AND public.user_has_permission('reporting.view', tenant_id)
);
CREATE POLICY report_runs_insert ON public.report_runs FOR INSERT WITH CHECK (
  tenant_id IN (SELECT public.current_user_tenant_ids()) AND (company_id IS NULL OR public.user_can_access_company(company_id)) AND public.user_has_permission('reporting.view', tenant_id)
);

-- Reference catalog read policies & child-table tenant isolation via parent FK
ALTER TABLE public.industries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.industry_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.industry_kpi_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.industry_thresholds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scenario_variables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_metric_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exchange_rate_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fx_conversion_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_calculation_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_invoice_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendor_invoice_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assumption_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.forecast_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.forecast_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scenario_assumptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scenario_sensitivity_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.industry_assumptions ENABLE ROW LEVEL SECURITY;

CREATE POLICY catalog_industries_read ON public.industries FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY catalog_templates_read ON public.industry_templates FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY catalog_kpis_read ON public.industry_kpi_definitions FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY catalog_thresholds_read ON public.industry_thresholds FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY catalog_scen_vars_read ON public.scenario_variables FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY catalog_metric_defs_read ON public.financial_metric_definitions FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY catalog_report_defs_read ON public.report_definitions FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY catalog_fx_sources_read ON public.exchange_rate_sources FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY fx_conversion_select ON public.fx_conversion_records FOR SELECT USING (
  tenant_id IN (SELECT public.current_user_tenant_ids()) AND (company_id IS NULL OR public.user_can_access_company(company_id))
);
CREATE POLICY fin_calc_runs_select ON public.financial_calculation_runs FOR SELECT USING (
  tenant_id IN (SELECT public.current_user_tenant_ids()) AND (company_id IS NULL OR public.user_can_access_company(company_id))
);
CREATE POLICY forecast_periods_select ON public.forecast_periods FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.forecast_versions fv WHERE fv.id = forecast_version_id AND fv.tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(fv.company_id))
);
CREATE POLICY forecast_lines_select ON public.forecast_lines FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.forecast_versions fv WHERE fv.id = forecast_version_id AND fv.tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(fv.company_id))
);
CREATE POLICY scenario_sens_results_select ON public.scenario_sensitivity_results FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.scenario_sensitivity_runs sr WHERE sr.id = sensitivity_run_id AND sr.tenant_id IN (SELECT public.current_user_tenant_ids()) AND public.user_can_access_company(sr.company_id))
);
CREATE POLICY industry_assumptions_select ON public.industry_assumptions FOR SELECT USING (
  tenant_id IS NULL OR (tenant_id IN (SELECT public.current_user_tenant_ids()) AND (company_id IS NULL OR public.user_can_access_company(company_id)))
);

-- Supabase PostgreSQL Migration 0028: Performance Indexes, Phase 2 RBAC Permissions & Reference Seeds
CREATE INDEX IF NOT EXISTS idx_pg_bank_tx_company_date ON public.bank_transactions(tenant_id, company_id, bank_account_id, transaction_date);
CREATE INDEX IF NOT EXISTS idx_pg_bank_recon_company ON public.bank_reconciliations(tenant_id, company_id, period_code);
CREATE INDEX IF NOT EXISTS idx_pg_deposits_maturity ON public.deposits(tenant_id, company_id, maturity_date, status);
CREATE INDEX IF NOT EXISTS idx_pg_loans_company ON public.loans(tenant_id, company_id, status);
CREATE INDEX IF NOT EXISTS idx_pg_ar_inv_due ON public.customer_invoices(tenant_id, company_id, due_date, status);
CREATE INDEX IF NOT EXISTS idx_pg_ap_inv_due ON public.vendor_invoices(tenant_id, company_id, due_date, payment_status);
CREATE INDEX IF NOT EXISTS idx_pg_inv_mov_item ON public.inventory_movements(tenant_id, company_id, item_id, movement_date);
CREATE INDEX IF NOT EXISTS idx_pg_budget_ver_company ON public.budget_versions(tenant_id, company_id, period_code, status);
CREATE INDEX IF NOT EXISTS idx_pg_forecast_ver_company ON public.forecast_versions(tenant_id, company_id, created_at);
CREATE INDEX IF NOT EXISTS idx_pg_scen_runs_company ON public.scenario_calculation_runs(tenant_id, company_id, started_at);
CREATE INDEX IF NOT EXISTS idx_pg_report_runs_company ON public.report_runs(tenant_id, company_id, generated_at);

INSERT INTO public.exchange_rate_sources (code, name, reliability_tier) VALUES
  ('BI_JISDOR', 'Bank Indonesia JISDOR', 'OFFICIAL'),
  ('ECB_REF', 'European Central Bank Reference', 'OFFICIAL'),
  ('TREASURY_OVERRIDE', 'Treasury Approved Manual Rate', 'TREASURY_MANUAL')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.report_definitions (code, name, category, description) VALUES
  ('DAILY_CASH_POSITION', 'Daily Cash Position', 'CASH', 'Posisi kas harian per rekening, mata uang, dan perusahaan'),
  ('WEEKLY_CASH_FORECAST', 'Weekly Cash Forecast', 'FORECAST', 'Proyeksi arus kas mingguan dengan pembuka, arus masuk, arus keluar, dan kas akhir'),
  ('THIRTEEN_WEEK_CASH_FLOW', '13-Week Cash Flow Forecast', 'FORECAST', 'Proyeksi arus kas treasury 13 minggu bergulir'),
  ('MONTHLY_CASH_FLOW', 'Monthly Cash Flow', 'CASH', 'Laporan arus kas bulanan Hybrid Direct + Indirect beserta status rekonsiliasi'),
  ('TREASURY_POSITION', 'Treasury Position', 'TREASURY', 'Ringkasan kas, deposito, investasi, pinjaman, net debt, dan bunga berjalan'),
  ('BANK_BALANCE_REPORT', 'Bank Balance Report', 'TREASURY', 'Rincian saldo seluruh rekening bank dan status rekonsiliasi statement'),
  ('LOAN_SCHEDULE', 'Loan Schedule', 'TREASURY', 'Jadwal amortisasi pokok, bunga, fasilitas kredit, dan covenant DSCR'),
  ('DEPOSIT_MATURITY_REPORT', 'Deposit Maturity Report', 'TREASURY', 'Kalender jatuh tempo deposito dan estimasi bunga bersih'),
  ('AR_AGING', 'AR Aging', 'AR', 'Analisis umur piutang pelanggan per bucket berdasarkan tanggal referensi'),
  ('AP_AGING', 'AP Aging', 'AP', 'Analisis umur utang pemasok per bucket dan jadwal prioritas pembayaran'),
  ('WORKING_CAPITAL_REPORT', 'Working Capital Report', 'WORKING_CAPITAL', 'Laporan DSO, DPO, DIO, CCC, Operating NWC, dan valuasi persediaan'),
  ('BUDGET_VS_ACTUAL', 'Budget vs Actual', 'BUDGET', 'Perbandingan anggaran vs realisasi dengan status Favorable/Unfavorable'),
  ('FORECAST_VS_ACTUAL', 'Forecast vs Actual', 'FORECAST', 'Evaluasi akurasi proyeksi kas terhadap realisasi aktual'),
  ('FINANCIAL_RATIOS', 'Financial Ratios', 'ANALYTICS', 'Rasio profitabilitas, likuiditas, leverage, debt service, dan Financial Health Score'),
  ('SCENARIO_COMPARISON', 'Scenario Comparison', 'SCENARIO', 'Perbandingan antar skenario Base, Optimistic, Pessimistic, Stress, dan Custom'),
  ('FX_EXPOSURE', 'FX Exposure', 'CURRENCY', 'Analisis aset vs liabilitas valuta asing dan sensitivitas perubahan kurs'),
  ('LIQUIDITY_STRESS_REPORT', 'Liquidity Stress Report', 'RISK', 'Hasil uji tekanan likuiditas, shortfall period, dan kebutuhan pendanaan darurat'),
  ('INDUSTRY_KPI_REPORT', 'Industry KPI Report', 'INDUSTRY', 'Laporan driver, benchmark KPI, dan ambang peringatan risiko per industri')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.permissions (code, module, resource, action, description) VALUES
  ('treasury.view', 'treasury', 'instrument', 'view', 'View treasury accounts, deposits, loans, and metrics'),
  ('treasury.create', 'treasury', 'instrument', 'create', 'Create treasury instruments, bank imports, and rules'),
  ('treasury.update', 'treasury', 'instrument', 'update', 'Update treasury instruments and rates'),
  ('treasury.approve', 'treasury', 'reconciliation', 'approve', 'Approve bank reconciliations and treasury items'),
  ('treasury.reconcile', 'treasury', 'reconciliation', 'reconcile', 'Perform auto and manual bank reconciliation'),
  ('treasury.export', 'treasury', 'report', 'export', 'Export treasury reports'),
  ('ar.view', 'ar', 'invoice', 'view', 'View customers, invoices, receipts, and AR aging'),
  ('ar.create', 'ar', 'invoice', 'create', 'Create customers, AR invoices, and receipts'),
  ('ar.update', 'ar', 'invoice', 'update', 'Update AR invoices and allocate receipts'),
  ('ar.submit', 'ar', 'invoice', 'submit', 'Submit AR invoices for approval'),
  ('ar.approve', 'ar', 'invoice', 'approve', 'Approve AR invoices and snapshots'),
  ('ar.export', 'ar', 'report', 'export', 'Export AR aging and collection reports'),
  ('ap.view', 'ap', 'invoice', 'view', 'View vendors, supplier invoices, and AP aging'),
  ('ap.create', 'ap', 'invoice', 'create', 'Create vendors, AP invoices, and payment plans'),
  ('ap.update', 'ap', 'invoice', 'update', 'Update AP invoices and allocate payments'),
  ('ap.submit', 'ap', 'invoice', 'submit', 'Submit supplier invoices and payment plans'),
  ('ap.approve', 'ap', 'invoice', 'approve', 'Approve supplier invoices and payment plans'),
  ('ap.export', 'ap', 'report', 'export', 'Export AP aging and payment reports'),
  ('budget.view', 'budget', 'version', 'view', 'View budgets and variances'),
  ('budget.create', 'budget', 'version', 'create', 'Create or copy budget versions'),
  ('budget.update', 'budget', 'version', 'update', 'Update draft budgets and assumptions'),
  ('budget.submit', 'budget', 'version', 'submit', 'Submit budget versions for review'),
  ('budget.approve', 'budget', 'version', 'approve', 'Approve submitted budgets'),
  ('budget.publish', 'budget', 'version', 'publish', 'Publish approved budgets'),
  ('budget.lock', 'budget', 'version', 'lock', 'Lock published budget versions'),
  ('forecast.view', 'forecast', 'model', 'view', 'View cash flow forecasts and snapshots'),
  ('forecast.create', 'forecast', 'model', 'create', 'Create forecast models and snapshots'),
  ('forecast.update', 'forecast', 'model', 'update', 'Update draft forecasts'),
  ('forecast.submit', 'forecast', 'model', 'submit', 'Submit forecasts'),
  ('forecast.approve', 'forecast', 'model', 'approve', 'Approve forecasts'),
  ('forecast.publish', 'forecast', 'model', 'publish', 'Publish immutable forecast snapshots'),
  ('scenario.view', 'scenarios', 'model', 'view', 'View scenarios and sensitivity results'),
  ('scenario.create', 'scenarios', 'model', 'create', 'Create scenario models and versions'),
  ('scenario.update', 'scenarios', 'model', 'update', 'Update draft scenario assumptions'),
  ('scenario.run', 'scenarios', 'simulation', 'run', 'Execute server-side scenario and stress simulations'),
  ('scenario.approve', 'scenarios', 'model', 'approve', 'Approve scenario models'),
  ('scenario.export', 'scenarios', 'report', 'export', 'Export scenario comparison reports'),
  ('reporting.view', 'reporting', 'report', 'view', 'View 18 financial and treasury reports'),
  ('reporting.export', 'reporting', 'report', 'export', 'Export financial reports to CSV and XLSX')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.role_permissions (role_code, permission_code)
SELECT 'SUPER_ADMIN', code FROM public.permissions
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_code, permission_code)
SELECT 'GROUP_CFO', code FROM public.permissions WHERE module IN ('treasury','ar','ap','budget','forecast','scenarios','reporting')
ON CONFLICT DO NOTHING;

INSERT INTO public.scenario_variables (variable_key, variable_name, unit, min_allowed, max_allowed, default_step) VALUES
  ('revenueGrowthPct', 'Pertumbuhan Pendapatan', '%', -80, 200, 5),
  ('cogsPct', 'Rasio COGS terhadap Revenue', '%', 0, 100, 3),
  ('dsoDays', 'Days Sales Outstanding (DSO)', 'hari', 0, 365, 10),
  ('dpoDays', 'Days Payable Outstanding (DPO)', 'hari', 0, 365, 10),
  ('dioDays', 'Days Inventory Outstanding (DIO)', 'hari', 0, 365, 10),
  ('interestRateShockBps', 'Interest Rate Shock', 'bps', -500, 1000, 100),
  ('fxShockPct', 'FX Exchange Rate Shock', '%', -50, 100, 5)
ON CONFLICT (variable_key) DO NOTHING;

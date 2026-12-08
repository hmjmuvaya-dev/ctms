import crypto from 'crypto';
import ExcelJS from 'exceljs';
import { DatabaseSync } from 'node:sqlite';
import { CurrencyCode } from '../../types/ctms';
import { buildCompanyFinancialAnalytics, loadBankAccounts } from './companyContextService';
import { loadTreasuryOverview } from './treasuryPhase2Service';
import { loadArApInventoryOverview } from './arApInventoryService';
import { loadBudgetingAndForecastOverview } from './budgetForecastService';
import { buildBaseScenarioSimulationInput, loadIndustryIntelligenceForCompany } from './scenarioIndustryService';
import { runDeterministicScenarioSimulation } from '../../lib/financial-engine/forecastScenarioEngine';

import { loadRiskDashboard } from './phase3EnterpriseService';
import { loadMacroDashboard } from './macroFeedService';

export type CanonicalReportCode =
  | 'DAILY_CASH_POSITION'
  | 'GROUP_CASH_POSITION'
  | 'WEEKLY_CASH_FORECAST'
  | 'THIRTEEN_WEEK_CASH_FLOW'
  | 'MONTHLY_CASH_FLOW'
  | 'ANNUAL_CASH_FLOW'
  | 'DIRECT_CASH_FLOW'
  | 'INDIRECT_CASH_FLOW'
  | 'TREASURY_POSITION'
  | 'BANK_BALANCE_REPORT'
  | 'LOAN_SCHEDULE'
  | 'DEPOSIT_MATURITY_REPORT'
  | 'INTEREST_EXPENSE_REPORT'
  | 'AR_AGING'
  | 'AP_AGING'
  | 'WORKING_CAPITAL_REPORT'
  | 'BUDGET_VS_ACTUAL'
  | 'FORECAST_VS_ACTUAL'
  | 'FINANCIAL_RATIOS'
  | 'SCENARIO_COMPARISON'
  | 'FX_EXPOSURE'
  | 'LIQUIDITY_RISK_REPORT'
  | 'INTEREST_RATE_RISK_REPORT'
  | 'LIQUIDITY_STRESS_REPORT'
  | 'INDUSTRY_KPI_REPORT'
  | 'MACRO_INTELLIGENCE_REPORT'
  | 'GROUP_CONSOLIDATION_REPORT'
  | 'FINANCIAL_HEALTH_REPORT'
  | 'AUDIT_TRAIL_REPORT'
  | 'APPROVAL_HISTORY_REPORT';

export interface ReportPayload {
  reportCode: CanonicalReportCode;
  reportName: string;
  metadata: {
    reportingPeriod: string;
    tenantName: string;
    companyName: string;
    currencyCode: CurrencyCode;
    generatedAt: string;
    dataAsOf: string;
    formulaVersion: string;
    publicationStatus: string;
    filterCriteria: Record<string, string>;
    sourceDataReference: string;
    rowCount: number;
  };
  columns: Array<{ key: string; label: string }>;
  rows: Array<Record<string, string | number | null>>;
}

export function listReportDefinitions(db: DatabaseSync) {
  return db.prepare(`SELECT * FROM report_definitions ORDER BY category, name`).all() as Array<Record<string, unknown>>;
}

export function generateCanonicalReport(params: {
  db: DatabaseSync;
  tenantId: string;
  companyIds: string[];
  selectedCompanyId: string | null;
  reportCode: CanonicalReportCode;
  currencyCode: CurrencyCode;
  periodCode?: string;
  referenceDate?: string;
  actorId: string;
}): ReportPayload {
  const period = params.periodCode || '2026-11';
  const refDate = params.referenceDate || new Date().toISOString().slice(0, 10);

  const tenant = params.db.prepare(`SELECT name FROM tenants WHERE id = ?`).get(params.tenantId) as
    | { name: string }
    | undefined;

  let companyLabel = `Konsolidasi (${params.companyIds.length} Entitas)`;
  if (params.selectedCompanyId) {
    const comp = params.db.prepare(`SELECT name FROM companies WHERE id = ?`).get(params.selectedCompanyId) as
      | { name: string }
      | undefined;
    if (comp) companyLabel = comp.name;
  }

  const def = params.db.prepare(`SELECT * FROM report_definitions WHERE code = ?`).get(params.reportCode) as
    | Record<string, unknown>
    | undefined;
  const reportName = def ? String(def.name) : params.reportCode;

  let columns: Array<{ key: string; label: string }> = [];
  let rows: Array<Record<string, string | number | null>> = [];
  let sourceRef = 'ctms.db';

  const analytics = buildCompanyFinancialAnalytics({
    db: params.db,
    tenantId: params.tenantId,
    companyIds: params.companyIds,
    reportingCurrency: params.currencyCode,
    excludeIntercompany: false,
  });

  switch (params.reportCode) {
    case 'DAILY_CASH_POSITION':
    case 'BANK_BALANCE_REPORT': {
      sourceRef = 'bank_accounts + bank_account_balances';
      const accs = loadBankAccounts(params.db, params.tenantId, params.companyIds, false);
      columns = [
        { key: 'bankName', label: 'Bank' },
        { key: 'accountName', label: 'Nama Rekening' },
        { key: 'accountNumberMasked', label: 'No. Rekening' },
        { key: 'accountType', label: 'Kategori' },
        { key: 'currencyCode', label: 'Mata Uang' },
        { key: 'balanceDecimal', label: 'Saldo Buku (Ledger)' },
        { key: 'restrictedDecimal', label: 'Kas Terbatas' },
        { key: 'blockedDecimal', label: 'Kas Terblokir' },
        { key: 'minimumOperatingDecimal', label: 'Cadangan Minimum' },
        { key: 'status', label: 'Status' },
      ];
      rows = accs.map((a) => ({
        bankName: a.bankName,
        accountName: a.accountName,
        accountNumberMasked: a.accountNumberMasked ?? a.accountNumber,
        accountType: a.accountType,
        currencyCode: a.currencyCode,
        balanceDecimal: a.balanceDecimal,
        restrictedDecimal: a.restrictedDecimal,
        blockedDecimal: a.blockedDecimal,
        minimumOperatingDecimal: a.minimumOperatingDecimal,
        status: a.status ?? 'ACTIVE',
      }));
      break;
    }

    case 'WEEKLY_CASH_FORECAST':
    case 'THIRTEEN_WEEK_CASH_FLOW': {
      sourceRef = 'forecast_models + forecast_versions + forecast_periods';
      const bf = loadBudgetingAndForecastOverview(params.db, params.tenantId, params.companyIds);
      columns = [
        { key: 'period_label', label: 'Periode' },
        { key: 'start_date', label: 'Tanggal Mulai' },
        { key: 'end_date', label: 'Tanggal Akhir' },
        { key: 'beginning_cash_decimal', label: 'Kas Awal' },
        { key: 'ending_cash_decimal', label: 'Kas Akhir' },
      ];
      const latestVerId = bf.forecastVersions[0] ? String(bf.forecastVersions[0].id) : null;
      const periods = latestVerId
        ? bf.forecastPeriods.filter((p) => String(p.forecast_version_id) === latestVerId)
        : bf.forecastPeriods;
      rows = periods.map((p) => ({
        period_label: String(p.period_label),
        start_date: String(p.start_date),
        end_date: String(p.end_date),
        beginning_cash_decimal: String(p.beginning_cash_decimal),
        ending_cash_decimal: String(p.ending_cash_decimal),
      }));
      break;
    }

    case 'MONTHLY_CASH_FLOW': {
      sourceRef = 'cash_transactions + financial_statement_inputs (Direct + Indirect)';
      columns = [
        { key: 'section', label: 'Komponen Arus Kas' },
        { key: 'method', label: 'Metode' },
        { key: 'currencyCode', label: 'Mata Uang' },
        { key: 'amount', label: 'Nilai' },
        { key: 'note', label: 'Keterangan' },
      ];
      rows = [
        { section: 'Saldo Kas Awal', method: 'POSITION', currencyCode: params.currencyCode, amount: analytics.cashFlow.beginningCash, note: 'Opening Period Balance' },
        { section: 'Operating Cash Flow (Direct)', method: 'DIRECT', currencyCode: params.currencyCode, amount: analytics.cashFlow.ocfDirect, note: 'Transaksi Kas Operasional Disetujui' },
        { section: 'Operating Cash Flow (Indirect)', method: 'INDIRECT', currencyCode: params.currencyCode, amount: analytics.cashFlow.ocfIndirect, note: `Status Rekonsiliasi: ${analytics.cashFlow.reconciliationStatus}` },
        { section: 'Investing Cash Flow', method: 'DIRECT', currencyCode: params.currencyCode, amount: analytics.cashFlow.investingCashFlow, note: 'CAPEX & Deposito' },
        { section: 'Financing Cash Flow', method: 'DIRECT', currencyCode: params.currencyCode, amount: analytics.cashFlow.financingCashFlow, note: 'Pinjaman & Debt Service' },
        { section: 'Net Cash Flow', method: 'DIRECT', currencyCode: params.currencyCode, amount: analytics.cashFlow.netCashFlow, note: 'OCF + ICF + FCF' },
        { section: 'Saldo Kas Akhir', method: 'POSITION', currencyCode: params.currencyCode, amount: analytics.cashFlow.endingCash, note: 'Beginning + Net Cash Flow' },
      ];
      break;
    }

    case 'TREASURY_POSITION': {
      sourceRef = 'bank_accounts + deposits + loans + treasury_instruments';
      columns = [
        { key: 'metric', label: 'Metrik Treasury' },
        { key: 'currencyCode', label: 'Mata Uang' },
        { key: 'value', label: 'Nilai' },
        { key: 'unit', label: 'Satuan' },
      ];
      rows = [
        { metric: 'Total Cash (Gross)', currencyCode: params.currencyCode, value: analytics.cashPosition.totalCash, unit: params.currencyCode },
        { metric: 'Available Cash', currencyCode: params.currencyCode, value: analytics.cashPosition.availableCash, unit: params.currencyCode },
        { metric: 'Excess Cash', currencyCode: params.currencyCode, value: analytics.cashPosition.excessCash, unit: params.currencyCode },
        { metric: 'Total Deposits & Investments', currencyCode: params.currencyCode, value: analytics.treasury.totalDepositsAndInvestments, unit: params.currencyCode },
        { metric: 'Total Debt', currencyCode: params.currencyCode, value: analytics.treasury.totalDebtOutstanding, unit: params.currencyCode },
        { metric: 'Net Debt', currencyCode: params.currencyCode, value: analytics.treasury.netDebt, unit: params.currencyCode },
        { metric: 'Weighted Avg Interest Rate', currencyCode: params.currencyCode, value: analytics.treasury.weightedAverageInterestRatePct, unit: '%' },
        { metric: 'DSCR', currencyCode: params.currencyCode, value: analytics.treasury.dscr, unit: 'x' },
      ];
      break;
    }

    case 'LOAN_SCHEDULE': {
      sourceRef = 'loans + loan_schedules';
      const tr = loadTreasuryOverview(params.db, params.tenantId, params.companyIds);
      columns = [
        { key: 'loan_number', label: 'No. Pinjaman' },
        { key: 'lender_name', label: 'Bank / Kreditur' },
        { key: 'installment_no', label: 'Angsuran Ke-' },
        { key: 'due_date', label: 'Jatuh Tempo' },
        { key: 'currency_code', label: 'Mata Uang' },
        { key: 'opening_principal_decimal', label: 'Pokok Awal' },
        { key: 'principal_due_decimal', label: 'Pokok Jatuh Tempo' },
        { key: 'interest_due_decimal', label: 'Bunga Jatuh Tempo' },
        { key: 'total_installment_decimal', label: 'Total Angsuran' },
        { key: 'closing_principal_decimal', label: 'Pokok Akhir' },
        { key: 'status', label: 'Status' },
      ];
      rows = tr.loanSchedules.map((s) => ({
        loan_number: String(s.loan_number),
        lender_name: String(s.lender_name),
        installment_no: Number(s.installment_no),
        due_date: String(s.due_date),
        currency_code: String(s.currency_code),
        opening_principal_decimal: String(s.opening_principal_decimal),
        principal_due_decimal: String(s.principal_due_decimal),
        interest_due_decimal: String(s.interest_due_decimal),
        total_installment_decimal: String(s.total_installment_decimal),
        closing_principal_decimal: String(s.closing_principal_decimal),
        status: String(s.status),
      }));
      break;
    }

    case 'DEPOSIT_MATURITY_REPORT': {
      sourceRef = 'deposits';
      const tr = loadTreasuryOverview(params.db, params.tenantId, params.companyIds);
      columns = [
        { key: 'deposit_number', label: 'No. Deposito' },
        { key: 'bank_name', label: 'Bank' },
        { key: 'currency_code', label: 'Mata Uang' },
        { key: 'principal_decimal', label: 'Pokok Deposito' },
        { key: 'interest_rate_pct', label: 'Suku Bunga (%)' },
        { key: 'compounding_convention', label: 'Konvensi Bunga' },
        { key: 'start_date', label: 'Mulai' },
        { key: 'maturity_date', label: 'Jatuh Tempo' },
        { key: 'projected_net_interest_decimal', label: 'Estimasi Bunga Neto' },
        { key: 'status', label: 'Status' },
      ];
      rows = tr.deposits.map((dRow) => ({
        deposit_number: String(dRow.deposit_number),
        bank_name: String(dRow.bank_name),
        currency_code: String(dRow.currency_code),
        principal_decimal: String(dRow.principal_decimal),
        interest_rate_pct: String(dRow.interest_rate_pct),
        compounding_convention: String(dRow.compounding_convention),
        start_date: String(dRow.start_date),
        maturity_date: String(dRow.maturity_date),
        projected_net_interest_decimal: String(dRow.projected_net_interest_decimal),
        status: String(dRow.status),
      }));
      break;
    }

    case 'AR_AGING': {
      sourceRef = 'customer_invoices + customers';
      const wc = loadArApInventoryOverview(params.db, params.tenantId, params.companyIds, refDate);
      columns = [
        { key: 'invoice_number', label: 'No. Faktur' },
        { key: 'customer_name', label: 'Pelanggan' },
        { key: 'due_date', label: 'Jatuh Tempo' },
        { key: 'currency_code', label: 'Mata Uang' },
        { key: 'invoice_amount_decimal', label: 'Nominal Faktur' },
        { key: 'paid_amount_decimal', label: 'Terbayar' },
        { key: 'outstanding_decimal', label: 'Sisa Piutang' },
        { key: 'credit_risk_category', label: 'Risiko Kredit' },
        { key: 'status', label: 'Status' },
      ];
      rows = wc.arInvoices.map((inv) => ({
        invoice_number: String(inv.invoice_number),
        customer_name: String(inv.customer_name),
        due_date: String(inv.due_date),
        currency_code: String(inv.currency_code),
        invoice_amount_decimal: String(inv.invoice_amount_decimal),
        paid_amount_decimal: String(inv.paid_amount_decimal),
        outstanding_decimal: String(inv.outstanding_decimal),
        credit_risk_category: String(inv.credit_risk_category),
        status: String(inv.status),
      }));
      break;
    }

    case 'AP_AGING': {
      sourceRef = 'vendor_invoices + vendors';
      const wc = loadArApInventoryOverview(params.db, params.tenantId, params.companyIds, refDate);
      columns = [
        { key: 'invoice_number', label: 'No. Faktur' },
        { key: 'vendor_name', label: 'Pemasok' },
        { key: 'due_date', label: 'Jatuh Tempo' },
        { key: 'currency_code', label: 'Mata Uang' },
        { key: 'invoice_amount_decimal', label: 'Nominal Faktur' },
        { key: 'outstanding_decimal', label: 'Sisa Utang' },
        { key: 'payment_priority', label: 'Prioritas' },
        { key: 'payment_status', label: 'Status Pembayaran' },
      ];
      rows = wc.apInvoices.map((inv) => ({
        invoice_number: String(inv.invoice_number),
        vendor_name: String(inv.vendor_name),
        due_date: String(inv.due_date),
        currency_code: String(inv.currency_code),
        invoice_amount_decimal: String(inv.invoice_amount_decimal),
        outstanding_decimal: String(inv.outstanding_decimal),
        payment_priority: String(inv.payment_priority),
        payment_status: String(inv.payment_status),
      }));
      break;
    }

    case 'WORKING_CAPITAL_REPORT': {
      sourceRef = 'financial_statement_inputs + inventory_balances + ar/ap';
      columns = [
        { key: 'indicator', label: 'Indikator Modal Kerja' },
        { key: 'value', label: 'Nilai' },
        { key: 'unit', label: 'Satuan' },
      ];
      rows = [
        { indicator: 'Days Sales Outstanding (DSO)', value: analytics.workingCapital.dsoDays, unit: 'hari' },
        { indicator: 'Days Inventory Outstanding (DIO)', value: analytics.workingCapital.dioDays, unit: 'hari' },
        { indicator: 'Days Payable Outstanding (DPO)', value: analytics.workingCapital.dpoDays, unit: 'hari' },
        { indicator: 'Cash Conversion Cycle (CCC)', value: analytics.workingCapital.cccDays, unit: 'hari' },
        { indicator: 'Net Working Capital (NWC)', value: analytics.workingCapital.netWorkingCapital, unit: params.currencyCode },
        { indicator: 'Operating Net Working Capital', value: analytics.workingCapital.operatingNwc, unit: params.currencyCode },
        { indicator: 'AR Total Outstanding (Aging)', value: analytics.workingCapital.totalArOutstanding, unit: params.currencyCode },
        { indicator: 'AP Total Outstanding (Aging)', value: analytics.workingCapital.totalApOutstanding, unit: params.currencyCode },
      ];
      break;
    }

    case 'BUDGET_VS_ACTUAL': {
      sourceRef = 'budget_versions + budget_lines';
      const bf = loadBudgetingAndForecastOverview(params.db, params.tenantId, params.companyIds);
      columns = [
        { key: 'budget_code', label: 'Kode Anggaran' },
        { key: 'period_code', label: 'Periode' },
        { key: 'category_name', label: 'Kategori / Akun' },
        { key: 'account_nature', label: 'Sifat Akun' },
        { key: 'currency_code', label: 'Mata Uang' },
        { key: 'budget_decimal', label: 'Anggaran' },
        { key: 'actual_decimal', label: 'Realisasi' },
        { key: 'variance_decimal', label: 'Varians' },
        { key: 'variance_pct', label: 'Varians (%)' },
        { key: 'favorability', label: 'Status' },
      ];
      rows = bf.budgetLines.map((l) => ({
        budget_code: String(l.budget_code),
        period_code: String(l.period_code),
        category_name: String(l.category_name),
        account_nature: String(l.account_nature),
        currency_code: String(l.currency_code),
        budget_decimal: String(l.budget_decimal),
        actual_decimal: String(l.actual_decimal),
        variance_decimal: String(l.variance_decimal),
        variance_pct: l.variance_pct === null ? 'N/A' : String(l.variance_pct),
        favorability: String(l.favorability),
      }));
      break;
    }

    case 'FORECAST_VS_ACTUAL': {
      sourceRef = 'forecast_actual_comparisons';
      const bf = loadBudgetingAndForecastOverview(params.db, params.tenantId, params.companyIds);
      columns = [
        { key: 'period_label', label: 'Periode' },
        { key: 'forecast_cash_flow_decimal', label: 'Proyeksi Arus Kas' },
        { key: 'actual_cash_flow_decimal', label: 'Aktual Arus Kas' },
        { key: 'variance_decimal', label: 'Selisih' },
        { key: 'accuracy_pct', label: 'Akurasi (%)' },
      ];
      rows = bf.forecastComparisons.map((c) => ({
        period_label: String(c.period_label),
        forecast_cash_flow_decimal: String(c.forecast_cash_flow_decimal),
        actual_cash_flow_decimal: String(c.actual_cash_flow_decimal),
        variance_decimal: String(c.variance_decimal),
        accuracy_pct: String(c.accuracy_pct ?? '0.00'),
      }));
      break;
    }

    case 'FINANCIAL_RATIOS': {
      sourceRef = 'financial_statement_inputs + treasury + health_score';
      columns = [
        { key: 'category', label: 'Kategori' },
        { key: 'ratioName', label: 'Nama Rasio / Skor' },
        { key: 'value', label: 'Nilai' },
        { key: 'unit', label: 'Satuan' },
      ];
      rows = [
        { category: 'Profitability', ratioName: 'Gross Margin', value: analytics.profitabilityLiquidity.grossMarginPct, unit: '%' },
        { category: 'Profitability', ratioName: 'EBITDA Margin', value: analytics.profitabilityLiquidity.ebitdaMarginPct, unit: '%' },
        { category: 'Profitability', ratioName: 'Net Profit Margin', value: analytics.profitabilityLiquidity.netProfitMarginPct, unit: '%' },
        { category: 'Profitability', ratioName: 'ROIC', value: analytics.profitabilityLiquidity.roicPct, unit: '%' },
        { category: 'Liquidity', ratioName: 'Current Ratio', value: analytics.profitabilityLiquidity.currentRatio, unit: 'x' },
        { category: 'Liquidity', ratioName: 'Quick Ratio', value: analytics.profitabilityLiquidity.quickRatio, unit: 'x' },
        { category: 'Liquidity', ratioName: 'Cash Ratio', value: analytics.profitabilityLiquidity.cashRatio, unit: 'x' },
        { category: 'Leverage', ratioName: 'Debt / Equity', value: analytics.treasury.debtToEquity, unit: 'x' },
        { category: 'Leverage', ratioName: 'Debt / EBITDA', value: analytics.treasury.debtToEbitda, unit: 'x' },
        { category: 'Leverage', ratioName: 'Interest Coverage', value: analytics.treasury.interestCoverage, unit: 'x' },
        { category: 'Health Score', ratioName: `Composite Health Score (${analytics.profitabilityLiquidity.healthScore.rating})`, value: analytics.profitabilityLiquidity.healthScore.overallScore, unit: '0-100' },
      ];
      break;
    }

    case 'SCENARIO_COMPARISON': {
      sourceRef = 'scenarios + scenario_calculation_runs + scenario_results';
      const ph = params.companyIds.map(() => '?').join(',');
      const scens = params.db
        .prepare(`SELECT * FROM scenarios WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY created_at DESC`)
        .all(params.tenantId, ...params.companyIds) as Array<Record<string, unknown>>;
      columns = [
        { key: 'scenarioName', label: 'Nama Skenario' },
        { key: 'scenarioType', label: 'Tipe' },
        { key: 'revenueTotal', label: 'Total Revenue 12M' },
        { key: 'ebitdaTotal', label: 'Total EBITDA 12M' },
        { key: 'endingCash', label: 'Kas Akhir' },
        { key: 'minimumCash', label: 'Kas Minimum' },
        { key: 'liquidityGap', label: 'Liquidity Gap' },
        { key: 'shortfallPeriod', label: 'Periode Shortfall' },
      ];
      rows = scens.map((s) => {
        const compId = String(s.company_id);
        const assumpRows = params.db
          .prepare(`SELECT key, value_decimal FROM assumptions WHERE scenario_id = ?`)
          .all(String(s.id)) as Array<{ key: string; value_decimal: string }>;
        const map: Record<string, string> = {};
        for (const a of assumpRows) map[a.key] = a.value_decimal;
        const { baseInput } = buildBaseScenarioSimulationInput(params.db, params.tenantId, compId, params.currencyCode, map);
        const sim = runDeterministicScenarioSimulation(baseInput);
        return {
          scenarioName: String(s.name),
          scenarioType: String(s.scenario_type),
          revenueTotal: sim.revenueTotal,
          ebitdaTotal: sim.ebitdaTotal,
          endingCash: sim.endingCash,
          minimumCash: sim.minimumCash,
          liquidityGap: sim.liquidityGap,
          shortfallPeriod: sim.shortfallPeriod ?? 'Tidak Ada',
        };
      });
      break;
    }

    case 'FX_EXPOSURE': {
      sourceRef = 'fx_exposures + exchange_rates';
      const tr = loadTreasuryOverview(params.db, params.tenantId, params.companyIds);
      columns = [
        { key: 'as_of_date', label: 'Tanggal' },
        { key: 'foreign_currency', label: 'Mata Uang Asing' },
        { key: 'reporting_currency', label: 'Pelaporan' },
        { key: 'foreign_assets_decimal', label: 'Aset Valas' },
        { key: 'foreign_liabilities_decimal', label: 'Liabilitas Valas' },
        { key: 'net_exposure_foreign_decimal', label: 'Net Eksposur (Valas)' },
        { key: 'spot_rate_decimal', label: 'Kurs Spot' },
        { key: 'net_exposure_reporting_decimal', label: 'Net Eksposur (Pelaporan)' },
        { key: 'hedge_coverage_pct', label: 'Cakupan Hedge (%)' },
        { key: 'shock_10pct_impact_decimal', label: 'Dampak Shock +10%' },
      ];
      rows = tr.fxExposures.map((fx) => ({
        as_of_date: String(fx.as_of_date),
        foreign_currency: String(fx.foreign_currency),
        reporting_currency: String(fx.reporting_currency),
        foreign_assets_decimal: String(fx.foreign_assets_decimal),
        foreign_liabilities_decimal: String(fx.foreign_liabilities_decimal),
        net_exposure_foreign_decimal: String(fx.net_exposure_foreign_decimal),
        spot_rate_decimal: String(fx.spot_rate_decimal),
        net_exposure_reporting_decimal: String(fx.net_exposure_reporting_decimal),
        hedge_coverage_pct: String(fx.hedge_coverage_pct),
        shock_10pct_impact_decimal: String(fx.shock_10pct_impact_decimal),
      }));
      break;
    }

    case 'LIQUIDITY_STRESS_REPORT': {
      sourceRef = 'stress_simulation_engine';
      const targetCompanyId = params.selectedCompanyId ?? params.companyIds[0];
      columns = [
        { key: 'stressCase', label: 'Kasus Stress Test' },
        { key: 'endingCash', label: 'Kas Akhir' },
        { key: 'minimumCash', label: 'Kas Minimum' },
        { key: 'liquidityGap', label: 'Liquidity Gap' },
        { key: 'shortfallPeriod', label: 'Periode Shortfall' },
        { key: 'requiredEmergencyFunding', label: 'Kebutuhan Dana Darurat' },
        { key: 'recoveryPeriod', label: 'Periode Pemulihan' },
      ];
      if (targetCompanyId) {
        const cases: Array<{ label: string; override: Record<string, string> }> = [
          { label: 'Base Case', override: {} },
          { label: 'Mild Downturn (-10% Rev, +150bps, +15d DSO)', override: { revenueGrowthPct: '-10', interestRateShockBps: '150', dsoDays: '60' } },
          { label: 'Severe Liquidity Shock (-20% Rev, +12% FX, +300bps, +30d DSO)', override: { revenueGrowthPct: '-20', fxShockPct: '12', interestRateShockBps: '300', dsoDays: '75', cogsPct: '72' } },
        ];
        rows = cases.map((c) => {
          const { baseInput } = buildBaseScenarioSimulationInput(params.db, params.tenantId, targetCompanyId, params.currencyCode, c.override);
          const sim = runDeterministicScenarioSimulation(baseInput);
          return {
            stressCase: c.label,
            endingCash: sim.endingCash,
            minimumCash: sim.minimumCash,
            liquidityGap: sim.liquidityGap,
            shortfallPeriod: sim.shortfallPeriod ?? 'Aman',
            requiredEmergencyFunding: sim.requiredEmergencyFunding,
            recoveryPeriod: sim.recoveryPeriod ?? 'N/A',
          };
        });
      }
      break;
    }

    case 'INDUSTRY_KPI_REPORT': {
      sourceRef = 'industry_templates + company_industry_assignments';
      const targetCompanyId = params.selectedCompanyId ?? params.companyIds[0];
      columns = [
        { key: 'industryCode', label: 'Industri' },
        { key: 'kpiLabel', label: 'KPI Industri' },
        { key: 'actualValue', label: 'Nilai Aktual' },
        { key: 'benchmarkTarget', label: 'Target Benchmark' },
        { key: 'alertThreshold', label: 'Ambang Peringatan' },
        { key: 'unit', label: 'Satuan' },
        { key: 'status', label: 'Status' },
      ];
      if (targetCompanyId) {
        const ind = loadIndustryIntelligenceForCompany(params.db, params.tenantId, targetCompanyId, params.currencyCode);
        rows = ind.kpiEvaluations.map((k) => ({
          industryCode: ind.industryCode,
          kpiLabel: k.label,
          actualValue: k.actualValue ?? 'DATA_MISSING',
          benchmarkTarget: k.benchmarkTarget,
          alertThreshold: k.alertThreshold,
          unit: k.unit,
          status: k.status,
        }));
      }
      break;
    }

    case 'GROUP_CASH_POSITION': {
      sourceRef = 'companies + bank_accounts (Consolidated)';
      const ph = params.companyIds.map(() => '?').join(',');
      const compRows = params.db
        .prepare(`SELECT id, name, base_currency FROM companies WHERE tenant_id = ? AND id IN (${ph})`)
        .all(params.tenantId, ...params.companyIds) as Array<{ id: string; name: string; base_currency: CurrencyCode }>;
      columns = [
        { key: 'companyName', label: 'Entitas Perusahaan' },
        { key: 'totalCash', label: 'Total Kas' },
        { key: 'restrictedCash', label: 'Kas Terbatas' },
        { key: 'availableCash', label: 'Kas Tersedia' },
        { key: 'excessCash', label: 'Excess Cash' },
        { key: 'currencyCode', label: 'Pelaporan' },
      ];
      rows = compRows.map((c) => {
        const an = buildCompanyFinancialAnalytics({
          db: params.db,
          tenantId: params.tenantId,
          companyIds: [c.id],
          reportingCurrency: params.currencyCode,
        });
        return {
          companyName: c.name,
          totalCash: an.cashPosition.totalCash,
          restrictedCash: an.cashPosition.restrictedCash,
          availableCash: an.cashPosition.availableCash,
          excessCash: an.cashPosition.excessCash,
          currencyCode: params.currencyCode,
        };
      });
      break;
    }

    case 'ANNUAL_CASH_FLOW':
    case 'DIRECT_CASH_FLOW': {
      sourceRef = 'cash_transactions (Approved Direct Method)';
      columns = [
        { key: 'lineItem', label: 'Pos Arus Kas Langsung' },
        { key: 'amount', label: 'Nilai' },
        { key: 'currencyCode', label: 'Mata Uang' },
      ];
      rows = [
        { lineItem: 'Penerimaan Kas Operasional', amount: analytics.cashFlow.operatingCashReceipts, currencyCode: params.currencyCode },
        { lineItem: 'Pengeluaran Kas Operasional', amount: analytics.cashFlow.operatingCashPayments, currencyCode: params.currencyCode },
        { lineItem: 'Arus Kas Operasi (OCF Direct)', amount: analytics.cashFlow.ocfDirect, currencyCode: params.currencyCode },
        { lineItem: 'Arus Kas Investasi (ICF)', amount: analytics.cashFlow.investingCashFlow, currencyCode: params.currencyCode },
        { lineItem: 'Arus Kas Pendanaan (FCF)', amount: analytics.cashFlow.financingCashFlow, currencyCode: params.currencyCode },
        { lineItem: 'Kenaikan / Penurunan Kas Bersih', amount: analytics.cashFlow.netCashFlow, currencyCode: params.currencyCode },
        { lineItem: 'Free Cash Flow (FCF)', amount: analytics.profitabilityLiquidity.freeCashFlow, currencyCode: params.currencyCode },
      ];
      break;
    }

    case 'INDIRECT_CASH_FLOW': {
      sourceRef = 'financial_statement_inputs (Indirect Reconciliation)';
      columns = [
        { key: 'lineItem', label: 'Rekonsiliasi Arus Kas Tidak Langsung' },
        { key: 'amount', label: 'Nilai' },
        { key: 'status', label: 'Status' },
      ];
      rows = [
        { lineItem: 'Laba Bersih (Net Income)', amount: analytics.profitabilityLiquidity.netIncome, status: 'INPUT' },
        { lineItem: 'OCF Metode Tidak Langsung (Indirect)', amount: analytics.cashFlow.ocfIndirect ?? '0.00', status: analytics.cashFlow.reconciliationStatus },
        { lineItem: 'OCF Metode Langsung (Direct)', amount: analytics.cashFlow.ocfDirect, status: 'ACTUAL' },
        { lineItem: 'Selisih Rekonsiliasi Direct vs Indirect', amount: analytics.cashFlow.directVsIndirectVariance ?? '0.00', status: analytics.cashFlow.reconciliationStatus },
      ];
      break;
    }

    case 'INTEREST_EXPENSE_REPORT':
    case 'INTEREST_RATE_RISK_REPORT': {
      sourceRef = 'loans + interest_rate_sensitivity_engine';
      const risk = loadRiskDashboard(params.db, params.tenantId, params.companyIds, params.currencyCode);
      columns = [
        { key: 'metric', label: 'Metrik Risiko Suku Bunga' },
        { key: 'value', label: 'Nilai' },
        { key: 'unit', label: 'Satuan' },
      ];
      const ir = risk.interestRateRisk as {
        fixedPrincipal: string;
        floatingPrincipal: string;
        floatingSharePct: string;
        currentAnnualInterest: string;
        scenarios: Array<{ shockBps: number; incrementalAnnualExpense: string; projectedAnnualExpense: string }>;
      };
      rows = [
        { metric: 'Total Pokok Pinjaman Fixed Rate', value: ir.fixedPrincipal, unit: params.currencyCode },
        { metric: 'Total Pokok Pinjaman Floating Rate', value: ir.floatingPrincipal, unit: params.currencyCode },
        { metric: 'Porsi Utang Floating (%)', value: ir.floatingSharePct, unit: '%' },
        { metric: 'Beban Bunga Tahunan Saat Ini', value: ir.currentAnnualInterest, unit: params.currencyCode },
        ...ir.scenarios.map((s) => ({
          metric: `Dampak Tambahan Bunga (+${s.shockBps} bps)`,
          value: s.incrementalAnnualExpense,
          unit: `${params.currencyCode}/thn (Total: ${s.projectedAnnualExpense})`,
        })),
      ];
      break;
    }

    case 'LIQUIDITY_RISK_REPORT': {
      sourceRef = 'bank_accounts + loans + risk_engine';
      const risk = loadRiskDashboard(params.db, params.tenantId, params.companyIds, params.currencyCode);
      columns = [
        { key: 'indicator', label: 'Indikator Risiko Likuiditas' },
        { key: 'value', label: 'Nilai' },
        { key: 'notes', label: 'Keterangan' },
      ];
      const lr = risk.liquidityRisk as Record<string, string | null>;
      rows = [
        { indicator: 'Kas Tersedia', value: lr.availableCash ?? '0.00', notes: params.currencyCode },
        { indicator: 'Cadangan Kas Minimum', value: lr.minimumOperatingCash ?? '0.00', notes: params.currencyCode },
        { indicator: 'Excess Cash / Buffer', value: lr.excessCash ?? '0.00', notes: params.currencyCode },
        { indicator: 'Cash Runway (Bulan)', value: lr.cashRunwayMonths ?? lr.cashRunwayStatus ?? 'CASH_GENERATING', notes: String(lr.cashRunwayStatus ?? '') },
        { indicator: 'Current Ratio', value: lr.currentRatio ?? 'N/A', notes: 'x' },
        { indicator: 'Konsentrasi Bank Tertinggi (%)', value: (risk.concentrationRisk as { banks?: { topSharePct?: string; topCounterpartyName?: string } })?.banks?.topSharePct ?? '0.00', notes: String((risk.concentrationRisk as { banks?: { topCounterpartyName?: string } })?.banks?.topCounterpartyName ?? '') },
      ];
      break;
    }

    case 'MACRO_INTELLIGENCE_REPORT': {
      sourceRef = 'macro_intelligence_items + macro_impact_assessments';
      const mac = loadMacroDashboard(params.db, params.tenantId, params.companyIds);
      columns = [
        { key: 'source', label: 'Sumber' },
        { key: 'topic', label: 'Topik' },
        { key: 'headline', label: 'Judul Indikator / Berita' },
        { key: 'publication_date', label: 'Tanggal Rilis' },
        { key: 'impact_score', label: 'Skor Dampak' },
        { key: 'impact_direction', label: 'Arah' },
        { key: 'estimated_financial_impact_decimal', label: 'Estimasi Dampak Keuangan' },
      ];
      rows = mac.items.map((m) => ({
        source: String(m.source),
        topic: String(m.topic),
        headline: String(m.headline),
        publication_date: String(m.publication_date),
        impact_score: String(m.impact_score),
        impact_direction: String(m.impact_direction),
        estimated_financial_impact_decimal: String(m.estimated_financial_impact_decimal),
      }));
      break;
    }

    case 'GROUP_CONSOLIDATION_REPORT': {
      sourceRef = 'consolidation_runs + elimination_entries';
      const runs = params.db
        .prepare(`SELECT * FROM consolidation_runs WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 20`)
        .all(params.tenantId) as Array<Record<string, unknown>>;
      columns = [
        { key: 'period_code', label: 'Periode' },
        { key: 'reporting_currency', label: 'Mata Uang' },
        { key: 'total_cash_before_elim_decimal', label: 'Kas Sebelum Eliminasi' },
        { key: 'total_elim_decimal', label: 'Total Eliminasi' },
        { key: 'consolidated_cash_decimal', label: 'Kas Konsolidasi' },
        { key: 'intercompany_variance_decimal', label: 'Selisih IC' },
        { key: 'status', label: 'Status' },
      ];
      rows = runs.map((r) => ({
        period_code: String(r.period_code),
        reporting_currency: String(r.reporting_currency),
        total_cash_before_elim_decimal: String(r.total_cash_before_elim_decimal),
        total_elim_decimal: String(r.total_elim_decimal),
        consolidated_cash_decimal: String(r.consolidated_cash_decimal),
        intercompany_variance_decimal: String(r.intercompany_variance_decimal),
        status: String(r.status),
      }));
      break;
    }

    case 'FINANCIAL_HEALTH_REPORT': {
      sourceRef = 'health_score_engine + debt_covenants';
      const risk = loadRiskDashboard(params.db, params.tenantId, params.companyIds, params.currencyCode);
      columns = [
        { key: 'component', label: 'Komponen Kesehatan & Covenant' },
        { key: 'scoreOrActual', label: 'Skor / Aktual' },
        { key: 'thresholdOrWeight', label: 'Bobot / Batas' },
        { key: 'status', label: 'Status' },
      ];
      rows = [
        {
          component: `Skor Kesehatan Keuangan Komposit (${analytics.profitabilityLiquidity.healthScore.rating})`,
          scoreOrActual: String(analytics.profitabilityLiquidity.healthScore.overallScore),
          thresholdOrWeight: '0 - 100',
          status: analytics.profitabilityLiquidity.healthScore.rating,
        },
        ...risk.covenants.map((c) => ({
          component: `Covenant: ${c.covenantName} (${c.metricCode})`,
          scoreOrActual: c.actualDecimal ?? 'N/A',
          thresholdOrWeight: `${c.operator} ${c.thresholdDecimal}`,
          status: `${c.complianceStatus} (Headroom: ${c.headroomPct ?? 'N/A'}%)`,
        })),
      ];
      break;
    }

    case 'AUDIT_TRAIL_REPORT': {
      sourceRef = 'audit_logs (Append-Only)';
      const logs = params.db
        .prepare(`SELECT created_at, actor_email, action, entity, entity_id, correlation_id FROM audit_logs WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 100`)
        .all(params.tenantId) as Array<Record<string, unknown>>;
      columns = [
        { key: 'created_at', label: 'Waktu' },
        { key: 'actor_email', label: 'Aktor' },
        { key: 'action', label: 'Aksi' },
        { key: 'entity', label: 'Entitas' },
        { key: 'entity_id', label: 'ID Rekord' },
        { key: 'correlation_id', label: 'Correlation ID' },
      ];
      rows = logs.map((l) => ({
        created_at: String(l.created_at),
        actor_email: String(l.actor_email),
        action: String(l.action),
        entity: String(l.entity),
        entity_id: String(l.entity_id),
        correlation_id: String(l.correlation_id),
      }));
      break;
    }

    case 'APPROVAL_HISTORY_REPORT': {
      sourceRef = 'enterprise_approval_workflows + enterprise_approval_history';
      const hist = params.db
        .prepare(
          `SELECT h.created_at, w.workflow_type, w.title, h.previous_status, h.new_status, u.full_name as actor_name, h.comment
           FROM enterprise_approval_history h
           JOIN enterprise_approval_workflows w ON w.id = h.workflow_id
           JOIN users u ON u.id = h.actor_id
           WHERE h.tenant_id = ? ORDER BY h.created_at DESC LIMIT 100`
        )
        .all(params.tenantId) as Array<Record<string, unknown>>;
      columns = [
        { key: 'created_at', label: 'Waktu' },
        { key: 'workflow_type', label: 'Jenis Workflow' },
        { key: 'title', label: 'Judul' },
        { key: 'previous_status', label: 'Status Sebelum' },
        { key: 'new_status', label: 'Status Sesudah' },
        { key: 'actor_name', label: 'Eksekutor' },
        { key: 'comment', label: 'Catatan' },
      ];
      rows = hist.map((h) => ({
        created_at: String(h.created_at),
        workflow_type: String(h.workflow_type),
        title: String(h.title),
        previous_status: String(h.previous_status),
        new_status: String(h.new_status),
        actor_name: String(h.actor_name),
        comment: String(h.comment),
      }));
      break;
    }
  }

  const nowIso = new Date().toISOString();
  const metadata = {
    reportingPeriod: period,
    tenantName: tenant?.name ?? params.tenantId,
    companyName: companyLabel,
    currencyCode: params.currencyCode,
    generatedAt: nowIso,
    dataAsOf: refDate,
    formulaVersion: 'CTMS-FIN-3.0.0',
    publicationStatus: 'DRAFT_OR_VERIFIED',
    filterCriteria: {
      companyScope: params.selectedCompanyId ?? 'CONSOLIDATED',
      periodCode: period,
      referenceDate: refDate,
      currencyCode: params.currencyCode,
    },
    sourceDataReference: sourceRef,
    rowCount: rows.length,
  };

  // Log immutable report run
  params.db
    .prepare(
      `INSERT INTO report_runs (id, tenant_id, company_id, report_code, reporting_period, currency_code, export_format, filter_criteria_json, source_data_reference, row_count, generated_by)
       VALUES (?, ?, ?, ?, ?, ?, 'JSON', ?, ?, ?, ?)`
    )
    .run(
      crypto.randomUUID(),
      params.tenantId,
      params.selectedCompanyId,
      params.reportCode,
      period,
      params.currencyCode,
      JSON.stringify(metadata.filterCriteria),
      sourceRef,
      rows.length,
      params.actorId
    );

  return {
    reportCode: params.reportCode,
    reportName,
    metadata,
    columns,
    rows,
  };
}

export function reportToCsv(payload: ReportPayload): string {
  const esc = (val: unknown): string => {
    const s = val === null || val === undefined ? '' : String(val);
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const metaLines = [
    `Laporan,${esc(payload.reportName)} (${esc(payload.reportCode)})`,
    `Tenant,${esc(payload.metadata.tenantName)}`,
    `Entitas,${esc(payload.metadata.companyName)}`,
    `Periode,${esc(payload.metadata.reportingPeriod)}`,
    `Mata Uang,${esc(payload.metadata.currencyCode)}`,
    `Dihasilkan Pada,${esc(payload.metadata.generatedAt)}`,
    `Data Per Tanggal,${esc(payload.metadata.dataAsOf)}`,
    `Referensi Sumber,${esc(payload.metadata.sourceDataReference)}`,
    '',
  ];
  const header = payload.columns.map((c) => esc(c.label)).join(',');
  const body = payload.rows.map((r) => payload.columns.map((c) => esc(r[c.key])).join(','));
  return [...metaLines, header, ...body].join('\n');
}

export async function reportToXlsxBuffer(payload: ReportPayload): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'CTMS Enterprise';
  wb.created = new Date();
  const ws = wb.addWorksheet(payload.reportCode.slice(0, 31));

  ws.addRow([`Laporan: ${payload.reportName} (${payload.reportCode})`]);
  ws.addRow([`Tenant: ${payload.metadata.tenantName}`, `Entitas: ${payload.metadata.companyName}`]);
  ws.addRow([`Periode: ${payload.metadata.reportingPeriod}`, `Mata Uang: ${payload.metadata.currencyCode}`, `As Of: ${payload.metadata.dataAsOf}`]);
  ws.addRow([`Generated: ${payload.metadata.generatedAt}`, `Source: ${payload.metadata.sourceDataReference}`]);
  ws.addRow([]);

  const headerRow = ws.addRow(payload.columns.map((c) => c.label));
  headerRow.font = { bold: true };
  for (const r of payload.rows) {
    ws.addRow(payload.columns.map((c) => r[c.key] ?? ''));
  }

  ws.columns.forEach((col) => {
    col.width = 22;
  });

  const arr = await wb.xlsx.writeBuffer();
  return Buffer.from(arr);
}

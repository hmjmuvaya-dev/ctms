import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch } from '../../lib/apiClient';
import { KpiCard, EmptyState, StatusBadge } from '../../components/UiPrimitives';
import { getIndustryTemplate } from '../../config/industryTemplates';
import { formatCompactNumber } from '../../lib/charts/chartTheme';
import { formatCurrencyDisplay } from '../../lib/financial-engine/decimalUtils';
import { Company, CurrencyCode } from '../../types/ctms';

export interface AnalyticsPayload {
  reportingCurrency: CurrencyCode;
  companyCount: number;
  cashPosition: {
    cashOnHand: string;
    bankBalance: string;
    totalCash: string;
    restrictedCash: string;
    blockedCash: string;
    availableCash: string;
    minimumOperatingCash: string;
    excessCash: string;
    requiredLiquidity: string;
    cashPositionGap: string;
    accountCount: number;
  };
  cashFlow: {
    beginningCash: string;
    totalCashInflow: string;
    totalCashOutflow: string;
    netCashFlow: string;
    endingCash: string;
    ocfDirect: string;
    ocfIndirect: string | null;
    directVsIndirectVariance: string | null;
    reconciliationStatus: 'reconciled' | 'variance_detected' | 'insufficient_data';
    reconciliationNotes: string;
    investingCashFlow: string;
    financingCashFlow: string;
    directBreakdown: Record<string, string>;
  };
  workingCapital: {
    dsoDays: string | null;
    dpoDays: string | null;
    dioDays: string | null;
    cccDays: string | null;
    netWorkingCapital: string;
    operatingNwc: string;
    operatingWorkingCapital?: string;
    nonOperatingCurrentAssets?: string;
    totalArOutstanding: string;
    totalApOutstanding: string;
    arOverdueTotal: string;
    apOverdueTotal: string;
    collectionEfficiencyPct?: string | null;
    paymentEfficiencyPct?: string | null;
    usedAverageBalance?: boolean;
    dataCompletenessStatus?: 'COMPLETE' | 'PARTIAL' | 'INSUFFICIENT_DATA';
    dataCompletenessNote?: string;
    improvementOpportunities?: string[];
  };
  workingCapitalTrend?: Array<{
    periodCode: string;
    netWorkingCapital: string;
    operatingWorkingCapital: string;
  }>;
  treasury: {
    totalDepositsAndInvestments: string;
    totalDebtOutstanding: string;
    netDebt: string;
    weightedAverageInterestRatePct: string | null;
    annualizedInterestIncome: string;
    annualizedInterestExpense: string;
    debtToEquity: string | null;
    debtToEbitda: string | null;
    interestCoverage: string | null;
    dscr: string | null;
  };
  profitabilityLiquidity: {
    grossProfit: string;
    grossMarginPct: string | null;
    ebitda: string;
    ebitdaMarginPct: string | null;
    netIncome: string;
    netProfitMarginPct: string | null;
    freeCashFlow: string;
    roicPct: string | null;
    currentRatio: string | null;
    quickRatio: string | null;
    cashRatio: string | null;
    cashRunwayMonths: string | null;
    cashRunwayStatus: 'BURN' | 'CASH_GENERATING' | 'INSUFFICIENT_DATA';
    healthScore: {
      overallScore: number;
      rating: string;
      weightsUsed: Record<string, number>;
      componentScores: Record<string, number | null>;
      limitations: string;
    };
  };
  budgetVariance: Array<{
    id: string;
    categoryName: string;
    accountNature: 'REVENUE' | 'EXPENSE' | 'CAPEX';
    periodCode: string;
    budget: string;
    actual: string;
    variance: string;
    variancePct: string | null;
    status: 'FAVORABLE' | 'UNFAVORABLE' | 'ON_TARGET';
  }>;
  counts: {
    bankAccounts: number;
    transactions: number;
    pendingApprovals: number;
    treasuryInstruments: number;
    arApItems: number;
  };
}

type DashboardPerspective =
  | 'EXECUTIVE'
  | 'CFO'
  | 'TREASURY'
  | 'CONTROLLER'
  | 'RISK'
  | 'CASHFLOW'
  | 'INDUSTRY'
  | 'SCENARIO';

interface DrillDownItem {
  title: string;
  formulaId?: string;
  targetTab: string;
  summary: string;
  rows: Array<{ label: string; value: string }>;
}

interface IntegratedExecutiveOverviewPayload {
  generatedAt: string;
  dataFreshness: {
    analyticsTimestamp: string;
    lastMacroSyncAt: string | null;
    lastMacroSource: string | null;
    dataQualityWarnings: string[];
  };
  comprehensiveRatios: {
    summaryCounts: { total: number; available: number; unavailable: number };
    ratios: Array<{
      key: string;
      name: string;
      category: string;
      value: string | null;
      unit: string;
      previousValue: string | null;
      deltaPct: string | null;
      dataQuality: string;
      naReason: string | null;
    }>;
  };
  budgetSummary: {
    totalExpenseBudget: string;
    totalExpenseActual: string;
    utilizationPct: string | null;
    overspendAlertCount: number;
  };
  stressSummary: Array<Record<string, unknown>>;
  macroAssessments: Array<Record<string, unknown>>;
  commoditySummary: {
    trackedCommodities: number;
    netExposureReporting: string;
    summaries: Array<Record<string, unknown>>;
  };
  recentSensitivities: Array<Record<string, unknown>>;
}

export const ExecutiveDashboardView: React.FC<{
  token?: string;
  tenantId?: string;
  selectedCompanyId?: string | null;
  analytics: AnalyticsPayload | null;
  loading: boolean;
  selectedCompany: Company | null;
  excludeIntercompany: boolean;
  onToggleIntercompany: (v: boolean) => void;
  onInspectFormula: (id: string) => void;
  onNavigate: (tab: string) => void;
}> = ({
  token,
  tenantId,
  selectedCompanyId,
  analytics,
  loading,
  selectedCompany,
  excludeIntercompany,
  onToggleIntercompany,
  onInspectFormula,
  onNavigate,
}) => {
  const [perspective, setPerspective] = useState<DashboardPerspective>('EXECUTIVE');
  const [drillDown, setDrillDown] = useState<DrillDownItem | null>(null);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [integrated, setIntegrated] = useState<IntegratedExecutiveOverviewPayload | null>(null);

  useEffect(() => {
    if (!token || !tenantId || !analytics) return;
    const qs = new URLSearchParams({
      tenantId,
      currency: analytics.reportingCurrency,
    });
    if (selectedCompanyId) qs.set('companyId', selectedCompanyId);
    if (dateFrom) qs.set('dateFrom', dateFrom);
    if (dateTo) qs.set('dateTo', dateTo);
    apiFetch<IntegratedExecutiveOverviewPayload>(`/api/phase3/executive/integrated-overview?${qs.toString()}`, { token })
      .then(setIntegrated)
      .catch(() => setIntegrated(null));
  }, [token, tenantId, selectedCompanyId, analytics?.reportingCurrency, dateFrom, dateTo]);

  if (loading && !analytics) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-32 rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] animate-pulse" />
        ))}
      </div>
    );
  }

  if (!analytics) {
    return (
      <EmptyState
        title="Data Analitik Keuangan Belum Tersedia"
        description="Mulai dengan menambahkan rekening bank, transaksi kas, atau pilih entitas perusahaan pada bilah atas."
        actionLabel="Buka Manajemen Kas"
        onAction={() => onNavigate('cash')}
      />
    );
  }

  const cur = analytics.reportingCurrency;
  const fmt = (val: string) => formatCurrencyDisplay(val, cur);
  const gapNegative = Number(analytics.cashPosition.cashPositionGap) < 0;
  const netCfNegative = Number(analytics.cashFlow.netCashFlow) < 0;
  const industry = selectedCompany ? getIndustryTemplate(selectedCompany.industryCode) : null;

  const cfComparisonData = [
    { name: 'OCF Direct', nilai: Number(analytics.cashFlow.ocfDirect) },
    { name: 'OCF Indirect', nilai: analytics.cashFlow.ocfIndirect ? Number(analytics.cashFlow.ocfIndirect) : 0 },
    { name: 'Investing', nilai: Number(analytics.cashFlow.investingCashFlow) },
    { name: 'Financing', nilai: Number(analytics.cashFlow.financingCashFlow) },
    { name: 'Free Cash Flow', nilai: Number(analytics.profitabilityLiquidity.freeCashFlow) },
  ];

  const budgetChartData = analytics.budgetVariance.map((b) => ({
    name: b.categoryName.length > 18 ? `${b.categoryName.slice(0, 18)}…` : b.categoryName,
    Budget: Number(b.budget),
    Actual: Number(b.actual),
  }));

  const perspectives: Array<{ id: DashboardPerspective; label: string }> = [
    { id: 'EXECUTIVE', label: 'Executive' },
    { id: 'CFO', label: 'CFO' },
    { id: 'TREASURY', label: 'Treasury' },
    { id: 'CONTROLLER', label: 'Controller' },
    { id: 'RISK', label: 'Risk' },
    { id: 'CASHFLOW', label: 'Cash Flow' },
    { id: 'INDUSTRY', label: 'Industry' },
    { id: 'SCENARIO', label: 'Scenario' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800">
          {perspectives.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPerspective(p.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                perspective === p.id
                  ? 'bg-white dark:bg-[#151D27] text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 dark:text-slate-400">Periode:</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="Filter tanggal mulai"
              className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2 py-1 font-mono"
            />
            <span className="text-slate-500">–</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="Filter tanggal selesai"
              className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2 py-1 font-mono"
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={excludeIntercompany}
              onChange={(e) => onToggleIntercompany(e.target.checked)}
              className="rounded border-slate-300 text-[#0F4C81]"
            />
            <span>Eliminasi Transaksi Intercompany (Konsolidasi)</span>
          </label>
        </div>
      </div>

      {integrated && integrated.dataFreshness.dataQualityWarnings.length > 0 && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-semibold">Kualitas & Kesegaran Data: </span>
            <span>{integrated.dataFreshness.dataQualityWarnings.join(' · ')}</span>
          </div>
          <span className="font-mono text-[11px] text-amber-800 dark:text-amber-300">
            Macro Sync: {integrated.dataFreshness.lastMacroSyncAt ? integrated.dataFreshness.lastMacroSyncAt.slice(0, 16) : 'Belum Pernah'}
          </span>
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Total Kas & Saldo Bank"
          value={fmt(analytics.cashPosition.totalCash)}
          subtitle={`${analytics.cashPosition.accountCount} rekening aktif · ${cur}`}
          formulaId="TOTAL_CASH"
          onInspectFormula={onInspectFormula}
          onDrillDown={() =>
            setDrillDown({
              title: 'Rincian Posisi Kas & Saldo Bank',
              formulaId: 'TOTAL_CASH',
              targetTab: 'cash',
              summary: `Agregasi dari ${analytics.cashPosition.accountCount} rekening aktif (${cur}).`,
              rows: [
                { label: 'Kas Tunai (Cash on Hand)', value: fmt(analytics.cashPosition.cashOnHand) },
                { label: 'Saldo Bank (Bank Balance)', value: fmt(analytics.cashPosition.bankBalance) },
                { label: 'Total Kas Bruto', value: fmt(analytics.cashPosition.totalCash) },
                { label: 'Kas Terbatas (Restricted)', value: fmt(analytics.cashPosition.restrictedCash) },
                { label: 'Kas Terblokir (Blocked)', value: fmt(analytics.cashPosition.blockedCash) },
              ],
            })
          }
        />
        <KpiCard
          title="Kas Tersedia (Available Cash)"
          value={fmt(analytics.cashPosition.availableCash)}
          subtitle={`Dikurangi kas terbatas ${fmt(analytics.cashPosition.restrictedCash)}`}
          formulaId="AVAILABLE_CASH"
          tone="positive"
          onInspectFormula={onInspectFormula}
          onDrillDown={() =>
            setDrillDown({
              title: 'Komposisi Kas Tersedia & Excess Cash',
              formulaId: 'AVAILABLE_CASH',
              targetTab: 'treasury',
              summary: 'Saldo likuid yang dapat segera digunakan setelah dikurangi saldo terbatas, terblokir, dan cadangan minimum.',
              rows: [
                { label: 'Available Cash', value: fmt(analytics.cashPosition.availableCash) },
                { label: 'Cadangan Operasi Minimum', value: fmt(analytics.cashPosition.minimumOperatingCash) },
                { label: 'Excess Cash Siap Penempatan', value: fmt(analytics.cashPosition.excessCash) },
              ],
            })
          }
        />
        <KpiCard
          title="Arus Kas Bersih Periode"
          value={fmt(analytics.cashFlow.netCashFlow)}
          subtitle={`OCF Direct: ${fmt(analytics.cashFlow.ocfDirect)}`}
          formulaId="NET_CASH_FLOW"
          tone={netCfNegative ? 'warning' : 'positive'}
          onInspectFormula={onInspectFormula}
          onDrillDown={() =>
            setDrillDown({
              title: 'Breakdown Arus Kas Direct vs Indirect',
              formulaId: 'NET_CASH_FLOW',
              targetTab: 'cash',
              summary: `Status Rekonsiliasi: ${analytics.cashFlow.reconciliationStatus.toUpperCase()}`,
              rows: [
                { label: 'Arus Kas Masuk (Total Inflow)', value: fmt(analytics.cashFlow.totalCashInflow) },
                { label: 'Arus Kas Keluar (Total Outflow)', value: fmt(analytics.cashFlow.totalCashOutflow) },
                { label: 'OCF Metode Direct', value: fmt(analytics.cashFlow.ocfDirect) },
                { label: 'OCF Metode Indirect', value: analytics.cashFlow.ocfIndirect ? fmt(analytics.cashFlow.ocfIndirect) : 'N/A' },
                { label: 'Selisih Direct vs Indirect', value: analytics.cashFlow.directVsIndirectVariance ? fmt(analytics.cashFlow.directVsIndirectVariance) : 'N/A' },
                { label: 'Investing Cash Flow', value: fmt(analytics.cashFlow.investingCashFlow) },
                { label: 'Financing Cash Flow', value: fmt(analytics.cashFlow.financingCashFlow) },
              ],
            })
          }
        />
        <KpiCard
          title="Cash Position Gap vs Kewajiban"
          value={fmt(analytics.cashPosition.cashPositionGap)}
          subtitle={`Kewajiban AP aktif: ${fmt(analytics.cashPosition.requiredLiquidity)}`}
          formulaId="CASH_POSITION_GAP"
          tone={gapNegative ? 'danger' : 'positive'}
          onInspectFormula={onInspectFormula}
          onDrillDown={() =>
            setDrillDown({
              title: 'Analisis Kecukupan Likuiditas vs Kewajiban',
              formulaId: 'CASH_POSITION_GAP',
              targetTab: 'working-capital',
              summary: 'Perbandingan kas tersedia terhadap kewajiban AP aktif dan utang jatuh tempo terdekat.',
              rows: [
                { label: 'Available Cash', value: fmt(analytics.cashPosition.availableCash) },
                { label: 'Required Liquidity (AP Aktif)', value: fmt(analytics.cashPosition.requiredLiquidity) },
                { label: 'Cash Position Gap', value: fmt(analytics.cashPosition.cashPositionGap) },
                { label: 'Total AR Aktif', value: fmt(analytics.workingCapital.totalArOutstanding) },
                { label: 'Total AP Aktif', value: fmt(analytics.workingCapital.totalApOutstanding) },
              ],
            })
          }
        />
      </div>

      {/* Perspective-specific Secondary Metrics */}
      {perspective === 'TREASURY' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            title="Deposito & Investasi Aktif"
            value={fmt(analytics.treasury.totalDepositsAndInvestments)}
            subtitle={`Est. Bunga Tahunan: ${fmt(analytics.treasury.annualizedInterestIncome)}`}
            formulaId="TREASURY_INTEREST"
            onInspectFormula={onInspectFormula}
          />
          <KpiCard
            title="Total Utang Berbunga"
            value={fmt(analytics.treasury.totalDebtOutstanding)}
            subtitle={`WAvg Rate: ${analytics.treasury.weightedAverageInterestRatePct ?? 'N/A'}%`}
            formulaId="DEBT_METRICS"
            onInspectFormula={onInspectFormula}
          />
          <KpiCard
            title="Net Debt"
            value={fmt(analytics.treasury.netDebt)}
            subtitle={`Debt/EBITDA: ${analytics.treasury.debtToEbitda ?? 'N/A'}x`}
            formulaId="DEBT_METRICS"
            onInspectFormula={onInspectFormula}
          />
          <KpiCard
            title="DSCR & Interest Coverage"
            value={`${analytics.treasury.dscr ?? 'N/A'}x`}
            subtitle={`Interest Coverage: ${analytics.treasury.interestCoverage ?? 'N/A'}x`}
            formulaId="DEBT_METRICS"
            tone={analytics.treasury.dscr && Number(analytics.treasury.dscr) < 1.2 ? 'danger' : 'positive'}
            onInspectFormula={onInspectFormula}
          />
        </div>
      )}

      {(perspective === 'CFO' || perspective === 'EXECUTIVE') && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            title="EBITDA & Margin"
            value={fmt(analytics.profitabilityLiquidity.ebitda)}
            subtitle={`EBITDA Margin: ${analytics.profitabilityLiquidity.ebitdaMarginPct ?? 'N/A'}% · ROIC: ${analytics.profitabilityLiquidity.roicPct ?? 'N/A'}%`}
            formulaId="PROFITABILITY_RATIOS"
            onInspectFormula={onInspectFormula}
          />
          <KpiCard
            title="Free Cash Flow (FCF)"
            value={fmt(analytics.profitabilityLiquidity.freeCashFlow)}
            subtitle={
              analytics.profitabilityLiquidity.cashRunwayStatus === 'CASH_GENERATING'
                ? 'Runway: Cash Generating (Positif)'
                : analytics.profitabilityLiquidity.cashRunwayMonths
                  ? `Cash Runway: ${analytics.profitabilityLiquidity.cashRunwayMonths} bulan`
                  : 'Runway: Data terbatas'
            }
            formulaId="LIQUIDITY_RUNWAY"
            onInspectFormula={onInspectFormula}
          />
          <KpiCard
            title="Cash Conversion Cycle (CCC)"
            value={analytics.workingCapital.cccDays ? `${analytics.workingCapital.cccDays} hari` : 'N/A'}
            subtitle={`DSO ${analytics.workingCapital.dsoDays ?? '-'} · DIO ${analytics.workingCapital.dioDays ?? '-'} · DPO ${analytics.workingCapital.dpoDays ?? '-'}`}
            formulaId="WORKING_CAPITAL_CYCLE"
            onInspectFormula={onInspectFormula}
          />
          <KpiCard
            title="Skor Kesehatan Keuangan"
            value={`${analytics.profitabilityLiquidity.healthScore.overallScore} / 100`}
            subtitle={`Status: ${analytics.profitabilityLiquidity.healthScore.rating} · Current Ratio ${analytics.profitabilityLiquidity.currentRatio ?? 'N/A'}x`}
            formulaId="FINANCIAL_HEALTH_SCORE"
            tone={
              analytics.profitabilityLiquidity.healthScore.rating === 'SEHAT'
                ? 'positive'
                : analytics.profitabilityLiquidity.healthScore.rating === 'KRITIS'
                  ? 'danger'
                  : 'warning'
            }
            onInspectFormula={onInspectFormula}
          />
        </div>
      )}

      {perspective === 'CONTROLLER' && (
        <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Rekonsiliasi Arus Kas Hybrid (Direct vs Indirect)
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {analytics.cashFlow.reconciliationNotes}
              </p>
            </div>
            <div className="text-right font-mono tabular-nums text-xs">
              <div className="text-slate-500 dark:text-slate-400">Status Rekonsiliasi</div>
              <div className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                {analytics.cashFlow.reconciliationStatus.toUpperCase()} · Selisih:{' '}
                {analytics.cashFlow.directVsIndirectVariance ? fmt(analytics.cashFlow.directVsIndirectVariance) : 'N/A'}
              </div>
            </div>
          </div>
        </div>
      )}

      {perspective === 'RISK' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <KpiCard
            title="Piutang Jatuh Tempo (AR Overdue)"
            value={fmt(analytics.workingCapital.arOverdueTotal)}
            subtitle={`Total AR Aktif: ${fmt(analytics.workingCapital.totalArOutstanding)}`}
            tone={Number(analytics.workingCapital.arOverdueTotal) > 0 ? 'warning' : 'positive'}
          />
          <KpiCard
            title="Utang Jatuh Tempo (AP Overdue)"
            value={fmt(analytics.workingCapital.apOverdueTotal)}
            subtitle={`Total AP Aktif: ${fmt(analytics.workingCapital.totalApOutstanding)}`}
            tone={Number(analytics.workingCapital.apOverdueTotal) > 0 ? 'danger' : 'positive'}
          />
          <KpiCard
            title="Quick & Cash Ratio"
            value={`${analytics.profitabilityLiquidity.quickRatio ?? 'N/A'}x`}
            subtitle={`Cash Ratio: ${analytics.profitabilityLiquidity.cashRatio ?? 'N/A'}x · Menunggu Approval: ${analytics.counts.pendingApprovals}`}
            formulaId="LIQUIDITY_RUNWAY"
            onInspectFormula={onInspectFormula}
          />
        </div>
      )}

      {perspective === 'INDUSTRY' && industry && (
        <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Template Industri Aktif · {industry.sectorGroup}
              </div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">{industry.name}</h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('industries')}
              className="text-xs font-medium text-[#0F4C81] dark:text-sky-400 hover:underline"
            >
              Lihat 19 Template Industri
            </button>
          </div>
          <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">{industry.profile}</p>
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {industry.kpis.map((kpi) => (
              <div key={kpi.key} className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3">
                <div className="text-xs text-slate-500 dark:text-slate-400">{kpi.label}</div>
                <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-white">
                  Target: {kpi.benchmarkTarget} {kpi.unit}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  Ambang Peringatan: {kpi.alertThreshold} {kpi.unit}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Komposisi Arus Kas ({cur})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Perbandingan OCF Direct, OCF Indirect, Investing, Financing & FCF
              </p>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={cfComparisonData} margin={{ top: 10, right: 12, left: 10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => formatCompactNumber(Number(v), cur)} />
                <Tooltip formatter={(value) => fmt(String(value ?? 0))} />
                <Bar dataKey="nilai" radius={[4, 4, 0, 0]}>
                  {cfComparisonData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.nilai >= 0 ? '#0F4C81' : '#DC2626'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Actual vs Budget ({cur})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pelacakan realisasi anggaran seluruh lini pendapatan, beban, dan CAPEX
              </p>
            </div>
          </div>
          {budgetChartData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
              Belum ada data anggaran pada entitas terpilih.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={budgetChartData} margin={{ top: 10, right: 12, left: 10, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => formatCompactNumber(Number(v), cur)} />
                  <Tooltip formatter={(value) => fmt(String(value ?? 0))} />
                  <Bar dataKey="Budget" fill="#94A3B8" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Actual" fill="#0F4C81" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {perspective === 'SCENARIO' && (
        <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Lensa Simulasi & Ketahanan Likuiditas</div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Skenario 12 Bulan, Sensitivity Matrix 7x7 & Uji Tekanan Kas
              </h3>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Uji dampak perubahan pendapatan, COGS, DSO/DPO/DIO, suku bunga (bps), dan fluktuasi valas terhadap Ending Cash, Debt Service Coverage, dan Cash Runway.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('planning')}
                className="rounded-lg bg-[#0F4C81] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0c3c66] whitespace-nowrap shrink-0"
              >
                Buka Simulasi & Sensitivity Matrix
              </button>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
              >
                Lihat 18 Laporan Resmi
              </button>
            </div>
          </div>
        </div>
      )}

      {integrated && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            title="Utilisasi Anggaran Beban"
            value={integrated.budgetSummary.utilizationPct ? `${integrated.budgetSummary.utilizationPct}%` : 'N/A'}
            subtitle={`Aktual ${fmt(integrated.budgetSummary.totalExpenseActual)} · Overspend Alert: ${integrated.budgetSummary.overspendAlertCount}`}
            tone={integrated.budgetSummary.overspendAlertCount > 0 ? 'warning' : 'positive'}
            onDrillDown={() => onNavigate('planning')}
          />
          <KpiCard
            title="Kelengkapan 16 Rasio Keuangan"
            value={`${integrated.comprehensiveRatios.summaryCounts.available} / ${integrated.comprehensiveRatios.summaryCounts.total}`}
            subtitle={`Rasio N/A: ${integrated.comprehensiveRatios.summaryCounts.unavailable} · Klik untuk rincian`}
            onDrillDown={() => onNavigate('planning')}
          />
          <KpiCard
            title="Uji Stres Likuiditas Terakhir"
            value={integrated.stressSummary[0] ? String(integrated.stressSummary[0].risk_severity) : 'Belum Diuji'}
            subtitle={
              integrated.stressSummary[0]
                ? `${String(integrated.stressSummary[0].scenario_name)} · Dampak: ${fmt(String(integrated.stressSummary[0].liquidity_impact_decimal))}`
                : 'Jalankan 12 skenario di Perencanaan'
            }
            tone={
              integrated.stressSummary[0] && ['HIGH', 'CRITICAL'].includes(String(integrated.stressSummary[0].risk_severity))
                ? 'danger'
                : 'neutral'
            }
            onDrillDown={() => onNavigate('planning')}
          />
          <KpiCard
            title="Eksposur Komoditas & Sensitivitas"
            value={fmt(integrated.commoditySummary.netExposureReporting)}
            subtitle={`${integrated.commoditySummary.trackedCommodities} komoditas · ${integrated.recentSensitivities.length} analisis 4-domain`}
            onDrillDown={() => onNavigate('risk')}
          />
        </div>
      )}

      {perspective === 'RISK' && integrated && integrated.macroAssessments.length > 0 && (
        <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Penilaian Dampak Makro & Sensitivitas Terkini
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('macro-ai')}
              className="text-xs font-medium text-[#0F4C81] dark:text-sky-400 hover:underline"
            >
              Buka Intelijen Makro
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {integrated.macroAssessments.slice(0, 4).map((ma) => (
              <div key={String(ma.id)} className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 dark:text-white truncate">{String(ma.headline || ma.affected_driver)}</div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    {String(ma.topic || 'MACRO')} · Confidence: {String(ma.confidence_score || '-')}%
                  </div>
                </div>
                <div className="text-right shrink-0 font-mono tabular-nums">
                  <StatusBadge status={String(ma.impact_level)} />
                  <div className="mt-1 text-[11px] font-semibold">{String(ma.impact_score)}/100</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Methodology & Transparency Note */}
      <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-4 text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-3">
        <span>
          <strong>Metodologi Skor Kesehatan ({analytics.profitabilityLiquidity.healthScore.overallScore}/100):</strong>{' '}
          {analytics.profitabilityLiquidity.healthScore.limitations}
        </span>
        <button
          type="button"
          onClick={() => onInspectFormula('FINANCIAL_HEALTH_SCORE')}
          className="text-[#0F4C81] dark:text-sky-400 font-medium hover:underline whitespace-nowrap shrink-0"
        >
          Detail Formula & Bobot
        </button>
      </div>

      {/* KPI Drill-Down Modal */}
      {drillDown && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="exec-drilldown-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrillDown(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setDrillDown(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
        >
          <div className="max-h-[90dvh] w-full max-w-lg space-y-4 overflow-y-auto rounded-xl border border-[#DCE3EC] bg-white p-6 shadow-2xl dark:border-[#293544] dark:bg-[#151D27]">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h3 id="exec-drilldown-title" className="font-display text-base font-semibold text-slate-900 dark:text-[#F4F7FB]">{drillDown.title}</h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-[#A6B1BF]">{drillDown.summary}</p>
              </div>
              <button
                type="button"
                autoFocus
                onClick={() => setDrillDown(null)}
                className="shrink-0 whitespace-nowrap rounded-lg border border-[#DCE3EC] px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:border-[#293544] dark:text-[#A6B1BF] dark:hover:bg-[#1B2633] dark:hover:text-[#F4F7FB]"
              >
                Tutup
              </button>
            </div>
            <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {drillDown.rows.map((r) => (
                <div key={r.label} className="py-2 flex items-center justify-between gap-4">
                  <dt className="text-slate-600 dark:text-slate-300">{r.label}</dt>
                  <dd className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">{r.value}</dd>
                </div>
              ))}
            </dl>
            <div className="flex items-center justify-between pt-2">
              {drillDown.formulaId ? (
                <button
                  type="button"
                  onClick={() => {
                    const fid = drillDown.formulaId!;
                    setDrillDown(null);
                    onInspectFormula(fid);
                  }}
                  className="text-xs font-medium text-[#0F4C81] dark:text-sky-400 hover:underline"
                >
                  Inspeksi Definisi Formula
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => {
                  const tab = drillDown.targetTab;
                  setDrillDown(null);
                  onNavigate(tab);
                }}
                className="rounded-lg bg-[#0F4C81] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#0c3c66]"
              >
                Buka Modul Terkait
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

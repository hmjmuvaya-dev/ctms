import React, { useMemo, useState } from 'react';
import {
  FinancialAreaChart,
  FinancialBarChart,
  FinancialBulletChart,
  FinancialDonutChart,
  FinancialGauge,
  FinancialLineChart,
  FinancialRadarChart,
  FinancialTreemap,
  FinancialWaterfallChart,
} from '../../components/charts/FinancialCharts';
import { formatCompactNumber, getChartPalette } from '../../lib/charts/chartTheme';
import {
  DashboardLayoutPreference,
  DataViewMode,
  VisualDashboardBundle,
  WidgetSize,
} from '../../types/visualDashboard';
import {
  DashboardHeaderBar,
  DrillDownDrawer,
  DrillDownState,
  ExecKpiCard,
  ExecutiveInsightsPanel,
  PersonalizationDrawer,
  WidgetCatalogItem,
  widgetSpanClass,
} from './VisualDashboardPrimitives';

const EXEC_WIDGETS: WidgetCatalogItem[] = [
  { id: 'w-cash-trend', label: 'Tren Posisi Kas & Proyeksi', defaultSize: 'lg' },
  { id: 'w-currency-donut', label: 'Distribusi Mata Uang Kas', defaultSize: 'sm' },
  { id: 'w-inflow-outflow', label: 'Arus Kas Masuk vs Keluar Bulanan', defaultSize: 'md' },
  { id: 'w-net-cf', label: 'Arus Kas Bersih (Diverging)', defaultSize: 'md' },
  { id: 'w-cash-bridge', label: 'Cash Flow Bridge (Waterfall)', defaultSize: 'md' },
  { id: 'w-entity-treemap', label: 'Konsentrasi Kas per Entitas', defaultSize: 'md' },
  { id: 'w-bank-exposure', label: 'Saldo Kas per Bank', defaultSize: 'md' },
  { id: 'w-budget-bullet', label: 'Realisasi Anggaran vs Pagu', defaultSize: 'md' },
  { id: 'w-budget-gauge', label: 'Utilisasi Anggaran Beban', defaultSize: 'sm' },
  { id: 'w-ratios-radar', label: 'Radar Kesehatan Keuangan', defaultSize: 'sm' },
  { id: 'w-wc-trend', label: 'Tren Modal Kerja & CCC', defaultSize: 'sm' },
  { id: 'w-stress-bar', label: 'Dampak Stress Test Likuiditas', defaultSize: 'md' },
  { id: 'w-macro-trend', label: 'Tren Indikator Makro Utama', defaultSize: 'md' },
];

export const ExecutiveOverviewVisual: React.FC<{
  bundle: VisualDashboardBundle | null;
  loading: boolean;
  error: string | null;
  isDark: boolean;
  tenantName: string;
  scopeLabel: string;
  dataMode: DataViewMode;
  isFavorite: boolean;
  savedPresets: DashboardLayoutPreference[];
  onToggleFavorite: () => void;
  onSaveLayout: (payload: {
    presetName: string;
    roleTemplate: string;
    widgetOrder: string[];
    hiddenWidgets: string[];
    widgetSizes: Record<string, WidgetSize>;
  }) => Promise<void>;
  onDeletePreset: (id: string) => Promise<void>;
  onNavigate: (tab: string) => void;
}> = ({
  bundle,
  loading,
  error,
  isDark,
  tenantName,
  scopeLabel,
  dataMode,
  isFavorite,
  savedPresets,
  onToggleFavorite,
  onSaveLayout,
  onDeletePreset,
  onNavigate,
}) => {
  const activePreset = savedPresets.find((p) => p.isActive) || savedPresets[0];
  const [widgetOrder, setWidgetOrder] = useState<string[]>(
    activePreset?.widgetOrder?.length ? activePreset.widgetOrder : EXEC_WIDGETS.map((w) => w.id)
  );
  const [hiddenWidgets, setHiddenWidgets] = useState<string[]>(activePreset?.hiddenWidgets || []);
  const [widgetSizes, setWidgetSizes] = useState<Record<string, WidgetSize>>(
    activePreset?.widgetSizes || {}
  );
  const [personalizeOpen, setPersonalizeOpen] = useState(false);
  const [drill, setDrill] = useState<DrillDownState | null>(null);

  const p = getChartPalette(isDark);
  const cur = bundle?.filters.reportingCurrency || 'IDR';
  const cp = bundle?.analytics.cashPosition;
  const cf = bundle?.analytics.cashFlow;
  const wc = bundle?.analytics.workingCapital;
  const ratios = bundle?.analytics.ratios;

  const dailyClosing = useMemo(
    () => (bundle?.cashFlow.dailySeries || []).map((d) => d.closingBalance),
    [bundle]
  );
  const monthlyInflows = useMemo(
    () => (bundle?.cashFlow.monthlySeries || []).map((m) => m.inflow),
    [bundle]
  );
  const monthlyOutflows = useMemo(
    () => (bundle?.cashFlow.monthlySeries || []).map((m) => m.outflow),
    [bundle]
  );
  const monthlyNets = useMemo(
    () => (bundle?.cashFlow.monthlySeries || []).map((m) => m.net),
    [bundle]
  );

  const totalDebt = useMemo(
    () => (bundle?.treasury.debtMaturity || []).reduce((acc, d) => acc + d.outstanding, 0),
    [bundle]
  );
  const totalCashNum = Number(cp?.totalCash ?? 0);
  const availCashNum = Number(cp?.availableCash ?? 0);
  const cashGapNum = Number(cp?.cashPositionGap ?? 0);
  const netCfNum = Number(cf?.netCashFlow ?? 0);
  const ocfNum = Number(cf?.directOperatingCashFlow ?? 0);
  const netWcNum = Number(wc?.netWorkingCapital ?? 0);
  const utilPct =
    bundle?.budgetSummary?.utilizationPct !== null && bundle?.budgetSummary?.utilizationPct !== undefined
      ? Number(bundle.budgetSummary.utilizationPct)
      : null;

  const latestForecast = bundle?.scenarios?.[0];
  const runwayText =
    latestForecast?.runwayStatus === 'CASH_GENERATING'
      ? 'Cash Generating'
      : latestForecast?.runwayMonths !== null && latestForecast?.runwayMonths !== undefined
      ? `${latestForecast.runwayMonths.toFixed(1)} bln`
      : 'N/A';

  const dscrItem = (bundle?.comprehensiveRatios?.ratios || []).find(
    (r) => String(r.key || r.code).toUpperCase().includes('DSCR')
  );
  const pl = bundle?.analytics.profitabilityLiquidity;
  const trMetrics = bundle?.analytics.treasury;
  const ratioPick = (needle: string) => {
    const f = (bundle?.comprehensiveRatios?.ratios || []).find((r) =>
      String(r.key || r.code || r.label).toUpperCase().includes(needle)
    );
    return f?.value !== null && f?.value !== undefined && Number.isFinite(Number(f.value))
      ? Number(f.value)
      : null;
  };
  const currentRatioVal =
    ratios?.currentRatio ?? pl?.currentRatio
      ? Number(ratios?.currentRatio ?? pl?.currentRatio)
      : ratioPick('CURRENT_RATIO');
  const dteVal =
    ratios?.debtToEquity ?? trMetrics?.debtToEquity
      ? Number(ratios?.debtToEquity ?? trMetrics?.debtToEquity)
      : ratioPick('DEBT_TO_EQUITY');
  const grossMarginVal =
    ratios?.grossProfitMarginPct ?? pl?.grossMarginPct
      ? Number(ratios?.grossProfitMarginPct ?? pl?.grossMarginPct)
      : ratioPick('GROSS');
  const netMarginVal =
    ratios?.netProfitMarginPct ?? pl?.netMarginPct
      ? Number(ratios?.netProfitMarginPct ?? pl?.netMarginPct)
      : ratioPick('NET_PROFIT');

  // Combined cash trend (actual daily/snapshots + forecast scenario monthly)
  const cashTrendData = useMemo(() => {
    const snaps = bundle?.cashPosition.snapshots || [];
    const daily = bundle?.cashFlow.dailySeries || [];
    const baseDates = snaps.length >= 2 ? snaps.map((s) => s.date) : daily.map((d) => d.date);
    const baseTotals = snaps.length >= 2 ? snaps.map((s) => s.totalCash) : daily.map((d) => d.closingBalance);
    const fcPeriods = bundle?.forecast.periods.slice(0, 6) || [];
    if (dataMode === 'FORECAST' && fcPeriods.length > 0) {
      return {
        labels: fcPeriods.map((f) => f.label),
        actual: fcPeriods.map((f) => f.actualClosingCash),
        forecast: fcPeriods.map((f) => f.closingCash),
      };
    }
    if (dataMode === 'COMBINED' && fcPeriods.length > 0 && baseDates.length > 0) {
      return {
        labels: [...baseDates, ...fcPeriods.map((f) => f.label)],
        actual: [...baseTotals, ...fcPeriods.map(() => null)],
        forecast: [
          ...baseTotals.map((_, i) => (i === baseTotals.length - 1 ? baseTotals[i] : null)),
          ...fcPeriods.map((f) => f.closingCash),
        ],
      };
    }
    return {
      labels: baseDates,
      actual: baseTotals,
      forecast: [] as Array<number | null>,
    };
  }, [bundle, dataMode]);

  const cashWaterfallSteps = useMemo(() => {
    if (!cf || !cp) return [];
    const op = Number(cf.directOperatingCashFlow || 0);
    const inv = Number(cf.investingCashFlow || 0);
    const fin = Number(cf.financingCashFlow || 0);
    const closing = Number(cp.totalCash || 0);
    const opening = closing - (op + inv + fin);
    if (closing === 0 && op === 0 && inv === 0 && fin === 0) return [];
    return [
      { label: 'Kas Awal', value: opening, isTotal: true },
      { label: 'Operasi', value: op },
      { label: 'Investasi', value: inv },
      { label: 'Pendanaan', value: fin },
      { label: 'Kas Akhir', value: closing, isTotal: true },
    ];
  }, [cf, cp]);

  const budgetBulletRows = useMemo(() => {
    const map = new Map<string, { actual: number; budget: number; nature: string }>();
    for (const l of bundle?.budget.lines || []) {
      const k = l.categoryName || l.department;
      const prev = map.get(k) || { actual: 0, budget: 0, nature: l.accountNature };
      prev.actual += l.actual;
      prev.budget += l.budget;
      map.set(k, prev);
    }
    return Array.from(map.entries())
      .map(([label, v]) => ({
        label,
        actual: Number(v.actual.toFixed(2)),
        target: Number(v.budget.toFixed(2)),
        favorable: v.nature === 'REVENUE' ? v.actual >= v.budget : v.actual <= v.budget,
      }))
      .sort((a, b) => b.target - a.target)
      .slice(0, 7);
  }, [bundle]);

  const macroTrend = useMemo(() => {
    const obs = bundle?.macro.observations || [];
    const byCode = new Map<string, Array<{ date: string; val: number }>>();
    for (const o of obs) {
      const code = String(o.indicator_code || o.code || '');
      const date = String(o.observation_date || o.observed_at || '').slice(0, 10);
      const val = Number(o.value_decimal ?? o.value ?? 0);
      if (!code || !date || !Number.isFinite(val)) continue;
      const arr = byCode.get(code) || [];
      arr.push({ date, val });
      byCode.set(code, arr);
    }
    const targetCode = Array.from(byCode.keys()).find((k) => k.includes('USD') || k.includes('FX')) || Array.from(byCode.keys())[0];
    if (!targetCode) return { code: '', dates: [] as string[], values: [] as number[] };
    const sorted = (byCode.get(targetCode) || []).sort((a, b) => a.date.localeCompare(b.date));
    return {
      code: targetCode,
      dates: sorted.map((s) => s.date),
      values: sorted.map((s) => s.val),
    };
  }, [bundle]);

  const radarData = useMemo(() => {
    const list = [
      { name: 'Current Ratio (x)', val: Math.min(currentRatioVal ?? 0, 4), max: 4 },
      { name: 'Gross Margin (%)', val: Math.min(Math.max(grossMarginVal ?? 0, 0), 80), max: 80 },
      { name: 'Net Margin (%)', val: Math.min(Math.max(netMarginVal ?? 0, 0), 50), max: 50 },
      { name: 'DSCR (x)', val: Math.min(Math.max(Number(dscrItem?.value ?? 0), 0), 5), max: 5 },
      { name: 'Budget Eff. (%)', val: utilPct !== null ? Math.max(0, 120 - utilPct) : 0, max: 120 },
    ];
    const hasAny = list.some((i) => i.val > 0);
    return hasAny ? list : [];
  }, [currentRatioVal, grossMarginVal, netMarginVal, dscrItem, utilPct]);

  const activeWidgetIds = useMemo(() => {
    const valid = new Set(EXEC_WIDGETS.map((w) => w.id));
    const ordered = [
      ...widgetOrder.filter((id) => valid.has(id)),
      ...EXEC_WIDGETS.map((w) => w.id).filter((id) => !widgetOrder.includes(id)),
    ];
    return ordered.filter((id) => !hiddenWidgets.includes(id));
  }, [widgetOrder, hiddenWidgets]);

  const sizeOf = (id: string): WidgetSize =>
    widgetSizes[id] || EXEC_WIDGETS.find((w) => w.id === id)?.defaultSize || 'md';

  const exportRows: Array<Array<string | number>> = [
    ['Total Kas & Setara Kas', totalCashNum, cur, 'Data Aktual'],
    ['Kas Tersedia (Available)', availCashNum, cur, 'Data Aktual'],
    ['Cash Position Gap', cashGapNum, cur, 'Data Aktual'],
    ['Total Arus Kas Masuk', Number(cf?.totalCashInflow ?? 0), cur, 'Data Aktual'],
    ['Total Arus Kas Keluar', Number(cf?.totalCashOutflow ?? 0), cur, 'Data Aktual'],
    ['Arus Kas Bersih', netCfNum, cur, 'Data Aktual'],
    ['Operating Cash Flow (Direct)', ocfNum, cur, 'Data Aktual'],
    ['Net Working Capital', netWcNum, cur, 'Data Aktual'],
    ['Total Saldo Utang Aktif', totalDebt, cur, 'Data Aktual'],
    ['Utilisasi Anggaran Beban', utilPct ?? 0, '%', 'Data Aktual'],
    ['Current Ratio', currentRatioVal ?? 0, 'x', 'Data Aktual'],
    ['Debt to Equity', dteVal ?? 0, 'x', 'Data Aktual'],
    ['Skor Risiko Makro', bundle?.macro.riskScore ?? 0, '/100', 'Data Pasar'],
  ];

  const renderWidget = (id: string) => {
    switch (id) {
      case 'w-cash-trend':
        return (
          <FinancialAreaChart
            title="Tren Posisi Kas & Proyeksi"
            subtitle={`Mode ${dataMode} · Klik untuk buka Cash Position`}
            categories={cashTrendData.labels}
            series={[
              { name: 'Kas Aktual', data: cashTrendData.actual, color: p.cyan, area: true },
              ...(cashTrendData.forecast.length > 0
                ? [{ name: 'Proyeksi Kas', data: cashTrendData.forecast, color: p.blue, dashed: true, area: false }]
                : []),
            ]}
            currency={cur}
            enableZoom={cashTrendData.labels.length > 10}
            referenceLine={
              Number(cp?.minimumOperatingCash ?? 0) > 0
                ? { value: Number(cp?.minimumOperatingCash), label: 'Min. Operasional', color: p.yellow }
                : undefined
            }
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag={dataMode === 'FORECAST' ? 'Proyeksi' : 'Data Aktual'}
            sourceLabel="Cash Position Snapshots & Forecast Engine"
            updatedAt={bundle?.generatedAt}
            formula="Kas Akhir(t) = Kas Awal(t) + Inflow(t) − Outflow(t)"
            summaryText={`Total kas saat ini ${formatCompactNumber(totalCashNum, cur)} dengan kas tersedia ${formatCompactNumber(availCashNum, cur)}.`}
            onPointClick={() => onNavigate('cash-position')}
          />
        );
      case 'w-currency-donut':
        return (
          <FinancialDonutChart
            title="Distribusi Mata Uang Kas"
            subtitle="Dikonversi ke mata uang pelaporan"
            items={(bundle?.cashPosition.byCurrency || []).map((c) => ({
              name: c.currency,
              value: c.reporting,
            }))}
            currency={cur}
            centerLabel="Total Kas"
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            sourceLabel="Bank Accounts × FX Rates"
            updatedAt={bundle?.generatedAt}
            onPointClick={(pt) => {
              const rows = (bundle?.cashPosition.accounts || [])
                .filter((a) => !pt.name || a.currencyCode === pt.name)
                .map((a) => [
                  a.bankName,
                  a.accountName,
                  a.accountNumberMasked,
                  a.currencyCode,
                  formatCompactNumber(a.balanceReporting, cur),
                ]);
              setDrill({
                title: `Rekening Mata Uang ${pt.name || ''}`,
                subtitle: 'Nomor rekening dimasking untuk keamanan',
                columns: ['Bank', 'Nama Rekening', 'No. Rekening', 'CCY', `Saldo (${cur})`],
                rows,
              });
            }}
          />
        );
      case 'w-inflow-outflow':
        return (
          <FinancialBarChart
            title="Arus Kas Masuk vs Keluar Bulanan"
            subtitle="Transaksi berstatus APPROVED"
            categories={(bundle?.cashFlow.monthlySeries || []).map((m) => m.period)}
            series={[
              { name: 'Cash Inflow', data: monthlyInflows, color: p.green },
              { name: 'Cash Outflow', data: monthlyOutflows, color: p.red },
            ]}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            sourceLabel="Direct Cash Ledger"
            updatedAt={bundle?.generatedAt}
            onPointClick={(pt) => {
              const period = pt.name || '';
              const rows = (bundle?.cashFlow.recentTransactions || [])
                .filter((t) => !period || t.date.startsWith(period))
                .slice(0, 20)
                .map((t) => [
                  t.date,
                  t.direction,
                  t.label,
                  t.counterparty || '-',
                  formatCompactNumber(t.amountReporting, cur),
                ]);
              setDrill({
                title: `Rincian Transaksi Periode ${period}`,
                subtitle: `${rows.length} transaksi terbaru`,
                columns: ['Tanggal', 'Arah', 'Pos Arus Kas', 'Mitra', `Nilai (${cur})`],
                rows,
              });
            }}
          />
        );
      case 'w-net-cf':
        return (
          <FinancialBarChart
            title="Arus Kas Bersih Bulanan"
            subtitle="Hijau = surplus · Merah = defisit"
            categories={(bundle?.cashFlow.monthlySeries || []).map((m) => m.period)}
            series={[{ name: 'Net Cash Flow', data: monthlyNets }]}
            currency={cur}
            diverging
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            sourceLabel="Direct Cash Flow Engine"
            updatedAt={bundle?.generatedAt}
            formula="Net Cash Flow = Total Cash Inflow − Total Cash Outflow"
          />
        );
      case 'w-cash-bridge':
        return (
          <FinancialWaterfallChart
            title="Cash Flow Bridge (Waterfall)"
            subtitle="Rekonsiliasi saldo awal ke saldo kas akhir"
            steps={cashWaterfallSteps}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            sourceLabel="PSA / Direct Cash Flow Bridge"
            updatedAt={bundle?.generatedAt}
            formula="Kas Akhir = Kas Awal + OCF + ICF + FCF"
          />
        );
      case 'w-entity-treemap':
        return (
          <FinancialTreemap
            title="Konsentrasi Kas per Entitas"
            subtitle="Proporsi saldo kas anak perusahaan"
            items={(bundle?.cashPosition.byEntity || []).map((e) => ({
              name: e.name,
              value: e.balance,
            }))}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            sourceLabel="Multi-Entity Cash Consolidation"
            updatedAt={bundle?.generatedAt}
            onPointClick={() => onNavigate('cash-position')}
          />
        );
      case 'w-bank-exposure':
        return (
          <FinancialBarChart
            title="Saldo Kas per Bank"
            subtitle="Peringkat eksposur perbankan aktif"
            categories={(bundle?.cashPosition.byBank || []).map((b) => b.bankName)}
            series={[
              {
                name: 'Saldo Kas',
                data: (bundle?.cashPosition.byBank || []).map((b) => b.balance),
                color: p.blue,
              },
            ]}
            currency={cur}
            horizontal
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            sourceLabel="Bank Account Ledger"
            updatedAt={bundle?.generatedAt}
          />
        );
      case 'w-budget-bullet':
        return (
          <FinancialBulletChart
            title="Realisasi Anggaran vs Pagu"
            subtitle="Hijau = favorable · Merah = unfavorable"
            rows={budgetBulletRows}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            sourceLabel="Budget Variance Engine"
            updatedAt={bundle?.generatedAt}
            onPointClick={() => onNavigate('budget')}
          />
        );
      case 'w-budget-gauge':
        return (
          <FinancialGauge
            title="Utilisasi Anggaran Beban"
            subtitle={`${bundle?.budgetSummary.overspendAlertCount ?? 0} pos melebihi pagu`}
            value={utilPct}
            min={0}
            max={130}
            unit="%"
            label="Serapan Pagu"
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            sourceLabel="Budget Control Engine"
            updatedAt={bundle?.generatedAt}
            formula="Utilisasi = (Actual Expense / Budget Expense) × 100%"
          />
        );
      case 'w-ratios-radar':
        return (
          <FinancialRadarChart
            title="Radar Kesehatan Keuangan"
            subtitle="5 dimensi rasio inti dari laporan aktual"
            indicators={radarData.map((r) => ({ name: r.name, max: r.max }))}
            series={radarData.length ? [{ name: 'Posisi Aktual', values: radarData.map((r) => r.val), color: p.teal }] : []}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            sourceLabel="Comprehensive Ratio Engine"
            updatedAt={bundle?.generatedAt}
            onPointClick={() => onNavigate('financial-ratios')}
          />
        );
      case 'w-wc-trend':
        return (
          <FinancialLineChart
            title="Tren Modal Kerja & CCC"
            subtitle="Cash Conversion Cycle (hari)"
            categories={(bundle?.ratioTrend || []).map((r) => r.period)}
            series={[
              {
                name: 'CCC (Hari)',
                data: (bundle?.ratioTrend || []).map((r) => r.cccDays),
                color: p.purple,
              },
              {
                name: 'DSO (Hari)',
                data: (bundle?.ratioTrend || []).map((r) => r.dsoDays),
                color: p.cyan,
                dashed: true,
              },
            ]}
            unit="hari"
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            sourceLabel="Working Capital Engine"
            updatedAt={bundle?.generatedAt}
            onPointClick={() => onNavigate('working-capital')}
          />
        );
      case 'w-stress-bar':
        return (
          <FinancialBarChart
            title="Dampak Stress Test Likuiditas"
            subtitle="Perbandingan kas baseline vs kas setelah shock"
            categories={(bundle?.stressTests || []).slice(0, 6).map((s) => s.scenarioName)}
            series={[
              {
                name: 'Baseline Cash',
                data: (bundle?.stressTests || []).slice(0, 6).map((s) => s.baselineCash),
                color: p.blue,
              },
              {
                name: 'Stressed Cash',
                data: (bundle?.stressTests || []).slice(0, 6).map((s) => s.stressedCash),
                color: p.orange,
              },
            ]}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Simulasi"
            sourceLabel="Stress Testing Engine"
            updatedAt={bundle?.generatedAt}
            onPointClick={() => onNavigate('stress-testing')}
          />
        );
      case 'w-macro-trend':
        return (
          <FinancialLineChart
            title={`Tren Indikator Makro (${macroTrend.code || 'FX / Suku Bunga'})`}
            subtitle="Observasi data pasar terbaru"
            categories={macroTrend.dates}
            series={[{ name: macroTrend.code || 'Indikator', data: macroTrend.values, color: p.yellow, area: true }]}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Pasar"
            sourceLabel="Macro Data Feed"
            updatedAt={bundle?.generatedAt}
            onPointClick={() => onNavigate('macro-intelligence')}
          />
        );
      default:
        return null;
    }
  };

  return (
    <div className="space-y-5">
      <DashboardHeaderBar
        title="Executive Overview"
        subtitle="Pusat analitik eksekutif terintegrasi — kas, arus kas, modal kerja, anggaran, rasio, skenario, stress test & makro"
        generatedAt={bundle?.generatedAt}
        metaLine={`${tenantName} · ${scopeLabel} · ${cur} · Mode ${dataMode}`}
        isFavorite={isFavorite}
        onToggleFavorite={onToggleFavorite}
        onOpenPersonalize={() => setPersonalizeOpen(true)}
        exportConfig={{
          meta: {
            dashboardTitle: 'Executive Overview',
            tenantName,
            scopeLabel,
            currency: cur,
            dateRange:
              bundle?.filters.dateFrom || bundle?.filters.dateTo
                ? `${bundle?.filters.dateFrom || '...'} s/d ${bundle?.filters.dateTo || '...'}`
                : 'Semua Periode',
            mode: dataMode,
            excludeIntercompany: bundle?.filters.excludeIntercompany ?? true,
            generatedAt: bundle?.generatedAt || new Date().toISOString(),
            sourceNote: 'CTMS Phase 1–4 Calculation Engine (Apache ECharts Visual Bundle)',
          },
          columns: ['Indikator KPI', 'Nilai', 'Satuan / CCY', 'Klasifikasi Data'],
          rows: exportRows,
          filePrefix: 'ctms_executive_overview',
        }}
      />

      {/* 12 Executive KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <ExecKpiCard
          label="Total Kas & Bank"
          value={formatCompactNumber(totalCashNum, cur)}
          secondary={`${bundle?.cashPosition.accounts.length ?? 0} rekening aktif`}
          tone="info"
          sparkline={dailyClosing}
          formula="Σ Saldo seluruh rekening aktif dikonversi FX pelaporan"
          dataTag="Aktual"
          isDark={isDark}
          onClick={() => onNavigate('cash-position')}
        />
        <ExecKpiCard
          label="Kas Tersedia"
          value={formatCompactNumber(availCashNum, cur)}
          secondary={`Restricted: ${formatCompactNumber(Number(cp?.restrictedCash ?? 0), cur)}`}
          tone={availCashNum > 0 ? 'positive' : 'warning'}
          sparkline={dailyClosing}
          formula="Total Kas − Restricted Cash − Blocked Cash"
          dataTag="Aktual"
          isDark={isDark}
          onClick={() => onNavigate('cash-position')}
        />
        <ExecKpiCard
          label="Liquidity Gap"
          value={formatCompactNumber(cashGapNum, cur)}
          delta={cashGapNum >= 0 ? 'Surplus Buffer' : 'Defisit Likuiditas'}
          tone={cashGapNum >= 0 ? 'positive' : 'negative'}
          formula="Available Cash − Minimum Operating Cash"
          dataTag="Aktual"
          isDark={isDark}
          onClick={() => onNavigate('treasury')}
        />
        <ExecKpiCard
          label="Arus Kas Bersih"
          value={formatCompactNumber(netCfNum, cur)}
          delta={`In ${formatCompactNumber(Number(cf?.totalCashInflow ?? 0), cur)}`}
          tone={netCfNum >= 0 ? 'positive' : 'negative'}
          sparkline={monthlyNets}
          formula="Total Cash Inflow − Total Cash Outflow (Approved)"
          dataTag="Aktual"
          isDark={isDark}
          onClick={() => onNavigate('cash-flow')}
        />
        <ExecKpiCard
          label="Operating Cash Flow"
          value={formatCompactNumber(ocfNum, cur)}
          secondary={`Rekonsiliasi: ${cf?.reconciliationStatus ?? 'N/A'}`}
          tone={ocfNum >= 0 ? 'positive' : 'negative'}
          sparkline={monthlyInflows}
          formula="Metode Langsung: Penerimaan Operasi − Pengeluaran Operasi"
          dataTag="Aktual"
          isDark={isDark}
          onClick={() => onNavigate('cash-flow')}
        />
        <ExecKpiCard
          label="Cash Runway"
          value={runwayText}
          secondary={latestForecast ? latestForecast.scenarioName : 'Belum ada snapshot'}
          tone={latestForecast?.runwayStatus === 'CASH_GENERATING' ? 'positive' : 'info'}
          formula="Available Cash / Rata-rata Net Burn Bulanan"
          dataTag="Proyeksi"
          isDark={isDark}
          onClick={() => onNavigate('forecast')}
        />
        <ExecKpiCard
          label="Net Working Capital"
          value={formatCompactNumber(netWcNum, cur)}
          secondary={`CCC: ${wc?.cccDays ?? 'N/A'} hari`}
          tone={netWcNum >= 0 ? 'positive' : 'negative'}
          formula="Aset Lancar − Liabilitas Jangka Pendek"
          dataTag="Aktual"
          isDark={isDark}
          onClick={() => onNavigate('working-capital')}
        />
        <ExecKpiCard
          label="Total Utang Aktif"
          value={formatCompactNumber(totalDebt, cur)}
          secondary={`${bundle?.treasury.debtMaturity.length ?? 0} fasilitas · D/E ${dteVal?.toFixed(2) ?? 'N/A'}x`}
          tone={dteVal !== null && dteVal > 2.5 ? 'warning' : 'neutral'}
          formula="Σ Outstanding principal seluruh pinjaman & fasilitas"
          dataTag="Aktual"
          isDark={isDark}
          onClick={() => onNavigate('treasury')}
        />
        <ExecKpiCard
          label="Utilisasi Anggaran"
          value={utilPct !== null ? `${utilPct.toFixed(1)}%` : 'N/A'}
          delta={`${bundle?.budgetSummary.overspendAlertCount ?? 0} pos overspend`}
          tone={utilPct !== null && utilPct > 100 ? 'negative' : utilPct !== null && utilPct > 85 ? 'warning' : 'positive'}
          formula="(Actual Expense / Budget Expense) × 100%"
          dataTag="Aktual"
          isDark={isDark}
          onClick={() => onNavigate('budget')}
        />
        <ExecKpiCard
          label="Current Ratio"
          value={currentRatioVal !== null ? `${currentRatioVal.toFixed(2)}x` : 'N/A'}
          secondary={`Quick: ${ratios?.quickRatio ?? 'N/A'}x`}
          tone={currentRatioVal !== null && currentRatioVal >= 1.2 ? 'positive' : 'warning'}
          formula="Current Assets / Current Liabilities"
          dataTag="Aktual"
          isDark={isDark}
          onClick={() => onNavigate('financial-ratios')}
        />
        <ExecKpiCard
          label="Net Profit Margin"
          value={netMarginVal !== null ? `${netMarginVal.toFixed(1)}%` : 'N/A'}
          secondary={`Gross: ${grossMarginVal !== null ? `${grossMarginVal.toFixed(1)}%` : 'N/A'}`}
          tone={netMarginVal !== null && netMarginVal >= 0 ? 'positive' : 'negative'}
          formula="(Net Income / Revenue) × 100%"
          dataTag="Aktual"
          isDark={isDark}
          onClick={() => onNavigate('financial-ratios')}
        />
        <ExecKpiCard
          label="Skor Risiko Makro"
          value={`${(bundle?.macro.riskScore ?? 0).toFixed(0)} / 100`}
          secondary={`${bundle?.notifications.length ?? 0} alert & approval aktif`}
          tone={(bundle?.macro.riskScore ?? 0) >= 70 ? 'warning' : 'info'}
          formula="Rata-rata tertimbang impact_score indikator & berita makro"
          dataTag="Pasar"
          isDark={isDark}
          onClick={() => onNavigate('macro-intelligence')}
        />
      </div>

      {/* Personalized Dynamic 12-Column Visual Grid */}
      <div className="grid grid-cols-12 gap-4">
        {activeWidgetIds.map((wid) => (
          <div key={wid} className={widgetSpanClass(sizeOf(wid))}>
            {renderWidget(wid)}
          </div>
        ))}
      </div>

      {/* Dynamic Calculation-Engine Executive Insights */}
      <ExecutiveInsightsPanel insights={bundle?.insights || []} onNavigate={onNavigate} />

      <DrillDownDrawer state={drill} onClose={() => setDrill(null)} />

      <PersonalizationDrawer
        open={personalizeOpen}
        onClose={() => setPersonalizeOpen(false)}
        dashboardKey="executive"
        catalog={EXEC_WIDGETS}
        widgetOrder={widgetOrder}
        hiddenWidgets={hiddenWidgets}
        widgetSizes={widgetSizes}
        savedPresets={savedPresets}
        onChangeLayout={(next) => {
          setWidgetOrder(next.widgetOrder);
          setHiddenWidgets(next.hiddenWidgets);
          setWidgetSizes(next.widgetSizes);
        }}
        onSavePreset={async (presetName, roleTemplate) => {
          await onSaveLayout({
            presetName,
            roleTemplate,
            widgetOrder,
            hiddenWidgets,
            widgetSizes,
          });
        }}
        onLoadPreset={(pr) => {
          setWidgetOrder(pr.widgetOrder.length ? pr.widgetOrder : EXEC_WIDGETS.map((w) => w.id));
          setHiddenWidgets(pr.hiddenWidgets || []);
          setWidgetSizes(pr.widgetSizes || {});
        }}
        onDeletePreset={onDeletePreset}
        onResetDefault={() => {
          setWidgetOrder(EXEC_WIDGETS.map((w) => w.id));
          setHiddenWidgets([]);
          setWidgetSizes({});
        }}
      />
    </div>
  );
};

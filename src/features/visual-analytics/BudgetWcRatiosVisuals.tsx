import React, { useMemo, useState } from 'react';
import {
  FinancialAreaChart,
  FinancialBarChart,
  FinancialBulletChart,
  FinancialDonutChart,
  FinancialGauge,
  FinancialHeatmap,
  FinancialLineChart,
  FinancialRadarChart,
  FinancialSunburstChart,
  FinancialTreemap,
  SunburstNode,
} from '../../components/charts/FinancialCharts';
import { formatCompactNumber, getChartPalette } from '../../lib/charts/chartTheme';
import {
  CrossFilterState,
  DataViewMode,
  VisualDashboardBundle,
} from '../../types/visualDashboard';
import {
  CrossFilterBanner,
  DashboardHeaderBar,
  ExecKpiCard,
} from './VisualDashboardPrimitives';

interface CommonProps {
  bundle: VisualDashboardBundle | null;
  loading: boolean;
  error: string | null;
  isDark: boolean;
  tenantName: string;
  scopeLabel: string;
  dataMode: DataViewMode;
  isFavorite: boolean;
  onToggleFavorite: () => void;
  onOpenOperational?: () => void;
}

// ========================= #5 BUDGET & PERFORMANCE DASHBOARD =========================
export const BudgetPerformanceVisual: React.FC<CommonProps> = ({
  bundle,
  loading,
  error,
  isDark,
  tenantName,
  scopeLabel,
  dataMode,
  isFavorite,
  onToggleFavorite,
  onOpenOperational,
}) => {
  const [cfFilter, setCfFilter] = useState<CrossFilterState>({});
  const p = getChartPalette(isDark);
  const cur = bundle?.filters.reportingCurrency || 'IDR';

  const lines = useMemo(() => {
    return (bundle?.budget.lines || []).filter((l) => {
      if (cfFilter.department && l.department !== cfFilter.department) return false;
      if (cfFilter.period && l.periodCode !== cfFilter.period) return false;
      return true;
    });
  }, [bundle, cfFilter]);

  const expLines = lines.filter((l) => l.accountNature === 'EXPENSE' || l.accountNature === 'CAPEX');
  const revLines = lines.filter((l) => l.accountNature === 'REVENUE');
  const totBudExp = expLines.reduce((a, l) => a + l.budget, 0);
  const totActExp = expLines.reduce((a, l) => a + l.actual, 0);
  const totBudRev = revLines.reduce((a, l) => a + l.budget, 0);
  const totActRev = revLines.reduce((a, l) => a + l.actual, 0);
  const expVar = totActExp - totBudExp; // <= 0 favorable
  const revVar = totActRev - totBudRev; // >= 0 favorable
  const utilPct = totBudExp > 0 ? (totActExp / totBudExp) * 100 : null;
  const overspendCount = expLines.filter((l) => l.actual > l.budget).length;

  const byPeriod = useMemo(() => {
    const m = new Map<string, { period: string; budget: number; actual: number; variance: number }>();
    for (const l of expLines) {
      const prev = m.get(l.periodCode) || { period: l.periodCode, budget: 0, actual: 0, variance: 0 };
      prev.budget += l.budget;
      prev.actual += l.actual;
      prev.variance += l.budget - l.actual; // positive = under-budget (favorable)
      m.set(l.periodCode, prev);
    }
    return Array.from(m.values()).sort((a, b) => a.period.localeCompare(b.period));
  }, [expLines]);

  const byDept = useMemo(() => {
    const m = new Map<string, { dept: string; budget: number; actual: number }>();
    for (const l of expLines) {
      const prev = m.get(l.department) || { dept: l.department, budget: 0, actual: 0 };
      prev.budget += l.budget;
      prev.actual += l.actual;
      m.set(l.department, prev);
    }
    return Array.from(m.values()).sort((a, b) => b.actual - a.actual);
  }, [expLines]);

  const byCategory = useMemo(() => {
    const m = new Map<string, { cat: string; actual: number; budget: number; nature: string }>();
    for (const l of lines) {
      const prev = m.get(l.categoryName) || { cat: l.categoryName, actual: 0, budget: 0, nature: l.accountNature };
      prev.actual += l.actual;
      prev.budget += l.budget;
      m.set(l.categoryName, prev);
    }
    return Array.from(m.values()).sort((a, b) => b.budget - a.budget);
  }, [lines]);

  const sunburstData = useMemo<SunburstNode[]>(() => {
    const natureMap = new Map<string, Map<string, number>>();
    for (const l of lines) {
      if (l.actual <= 0) continue;
      const dMap = natureMap.get(l.accountNature) || new Map<string, number>();
      dMap.set(l.categoryName, (dMap.get(l.categoryName) || 0) + l.actual);
      natureMap.set(l.accountNature, dMap);
    }
    return Array.from(natureMap.entries()).map(([nature, cats]) => ({
      name: nature,
      children: Array.from(cats.entries()).map(([name, value]) => ({
        name,
        value: Number(value.toFixed(2)),
      })),
    }));
  }, [lines]);

  return (
    <div className="space-y-5">
      <DashboardHeaderBar
        title="Budget & Performance Dashboard"
        subtitle="Realisasi anggaran vs pagu dengan pemisahan semantik akurat: Revenue (actual ≥ budget = favorable) vs Expense (actual ≤ budget = favorable)"
        generatedAt={bundle?.generatedAt}
        metaLine={`${tenantName} · ${scopeLabel} · ${cur}`}
        isFavorite={isFavorite}
        onToggleFavorite={onToggleFavorite}
        operationalLabel="Kelola Versi & Pos Anggaran"
        onOpenOperational={onOpenOperational}
        exportConfig={{
          meta: {
            dashboardTitle: 'Budget & Performance Dashboard',
            tenantName,
            scopeLabel,
            currency: cur,
            dateRange: bundle?.filters.periodCode || 'Semua Periode',
            mode: dataMode,
            excludeIntercompany: bundle?.filters.excludeIntercompany ?? true,
            generatedAt: bundle?.generatedAt || new Date().toISOString(),
            sourceNote: 'CTMS Budgeting & Variance Engine',
          },
          columns: ['Periode', 'Entitas', 'Departemen', 'Kategori', 'Sifat Akun', `Budget (${cur})`, `Actual (${cur})`, 'Selisih', 'Serapan (%)', 'Status'],
          rows: lines.map((l) => [
            l.periodCode,
            l.companyName,
            l.department,
            l.categoryName,
            l.accountNature,
            l.budget,
            l.actual,
            l.variance,
            l.utilizationPct,
            l.status,
          ]),
          filePrefix: 'ctms_budget_variance',
        }}
      />

      <CrossFilterBanner
        filters={cfFilter}
        onClearKey={(k) => setCfFilter((prev) => ({ ...prev, [k]: undefined }))}
        onClearAll={() => setCfFilter({})}
      />

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <ExecKpiCard label="Total Pagu Beban" value={formatCompactNumber(totBudExp, cur)} secondary={`${expLines.length} pos beban`} tone="neutral" isDark={isDark} />
        <ExecKpiCard label="Realisasi Beban" value={formatCompactNumber(totActExp, cur)} delta={expVar <= 0 ? 'Favorable' : 'Overspend'} tone={expVar <= 0 ? 'positive' : 'negative'} isDark={isDark} />
        <ExecKpiCard label="Utilisasi Pagu" value={utilPct !== null ? `${utilPct.toFixed(1)}%` : 'N/A'} tone={utilPct !== null && utilPct > 100 ? 'negative' : utilPct !== null && utilPct > 85 ? 'warning' : 'positive'} isDark={isDark} />
        <ExecKpiCard label="Pos Overspend" value={`${overspendCount}`} secondary="Melebihi anggaran" tone={overspendCount > 0 ? 'warning' : 'positive'} isDark={isDark} />
        <ExecKpiCard label="Target Pendapatan" value={formatCompactNumber(totBudRev, cur)} secondary={`${revLines.length} pos revenue`} tone="info" isDark={isDark} />
        <ExecKpiCard label="Realisasi Pendapatan" value={formatCompactNumber(totActRev, cur)} delta={revVar >= 0 ? 'Favorable' : 'Di bawah target'} tone={revVar >= 0 ? 'positive' : 'warning'} isDark={isDark} />
      </div>

      {/* 8 ECharts Charts */}
      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-12 lg:col-span-8">
          <FinancialBulletChart
            title="Bullet Chart — Realisasi vs Anggaran per Kategori"
            subtitle="Hijau = favorable · Merah = unfavorable (sesuai sifat akun Revenue/Expense)"
            rows={byCategory.slice(0, 8).map((c) => ({
              label: c.cat,
              actual: c.actual,
              target: c.budget,
              favorable: c.nature === 'REVENUE' ? c.actual >= c.budget : c.actual <= c.budget,
            }))}
            currency={cur}
            height={310}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            sourceLabel="Budget Lines"
          />
        </div>
        <div className="col-span-12 lg:col-span-4">
          <FinancialGauge
            title="Gauge Utilisasi Anggaran Beban"
            subtitle="Ambang hijau ≤ 80% · kuning ≤ 100% · merah > 100%"
            value={utilPct}
            min={0}
            max={130}
            unit="%"
            label="Total Serapan"
            height={310}
            zones={[
              [80 / 130, p.green],
              [100 / 130, p.yellow],
              [1, p.red],
            ]}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialBarChart
            title="Belanja Bulanan: Budget vs Actual"
            subtitle="Klik periode untuk cross-filter"
            categories={byPeriod.map((b) => b.period)}
            series={[
              { name: 'Budget Beban', data: byPeriod.map((b) => b.budget), color: p.blue },
              { name: 'Actual Beban', data: byPeriod.map((b) => b.actual), color: p.cyan },
            ]}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            onPointClick={(pt) =>
              setCfFilter((prev) => ({ ...prev, period: prev.period === pt.name ? undefined : pt.name }))
            }
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialBarChart
            title="Belanja per Departemen / Cost Center"
            subtitle="Klik departemen untuk cross-filter"
            categories={byDept.slice(0, 8).map((d) => d.dept)}
            series={[
              { name: 'Actual', data: byDept.slice(0, 8).map((d) => d.actual), color: p.orange },
              { name: 'Budget', data: byDept.slice(0, 8).map((d) => d.budget), color: p.blue },
            ]}
            currency={cur}
            horizontal
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            onPointClick={(pt) =>
              setCfFilter((prev) => ({ ...prev, department: prev.department === pt.name ? undefined : pt.name }))
            }
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialTreemap
            title="Struktur Biaya Aktual (Treemap)"
            subtitle="Proporsi pengeluaran aktual berdasarkan kategori"
            items={byCategory
              .filter((c) => c.nature !== 'REVENUE' && c.actual > 0)
              .map((c) => ({ name: c.cat, value: c.actual }))}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialLineChart
            title="Tren Variansi Anggaran (Penghematan / Overspend)"
            subtitle="Positif = hemat (under-budget) · Negatif = overspend"
            categories={byPeriod.map((b) => b.period)}
            series={[{ name: 'Budget − Actual', data: byPeriod.map((b) => b.variance), color: p.teal, area: true }]}
            currency={cur}
            referenceLine={{ value: 0, label: 'Target Pagu', color: p.yellow }}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
          />
        </div>
        <div className="col-span-12 lg:col-span-5">
          <FinancialDonutChart
            title="Komposisi Beban Aktual (Donut)"
            subtitle="Distribusi berdasarkan sifat & pos utama"
            items={byCategory
              .filter((c) => c.nature !== 'REVENUE' && c.actual > 0)
              .slice(0, 7)
              .map((c) => ({ name: c.cat, value: c.actual }))}
            currency={cur}
            centerLabel="Beban"
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
          />
        </div>
        <div className="col-span-12 lg:col-span-7">
          <FinancialSunburstChart
            title="Alokasi Hierarkis Anggaran (Sunburst)"
            subtitle="Sifat akun (Revenue / Expense / CAPEX) → Kategori"
            data={sunburstData}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
          />
        </div>
      </div>

      {/* Variance Table */}
      <section className="rounded-xl border border-[#DCE3EC] bg-white dark:border-[#293544] dark:bg-[#151D27]">
        <div className="border-b border-[#DCE3EC]/70 px-4 py-3 dark:border-[#293544]/80">
          <h3 className="font-display text-[13.5px] font-semibold text-slate-900 dark:text-[#F4F7FB]">
            Rincian Variansi Pos Anggaran ({lines.length})
          </h3>
        </div>
        <div className="max-h-72 overflow-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-slate-50 text-[10.5px] uppercase tracking-wider text-slate-500 dark:bg-[#111821] dark:text-[#A6B1BF]">
              <tr>
                <th className="px-4 py-2 font-semibold">Periode</th>
                <th className="px-4 py-2 font-semibold">Departemen</th>
                <th className="px-4 py-2 font-semibold">Kategori</th>
                <th className="px-4 py-2 font-semibold">Sifat</th>
                <th className="px-4 py-2 text-right font-semibold">Budget</th>
                <th className="px-4 py-2 text-right font-semibold">Actual</th>
                <th className="px-4 py-2 text-right font-semibold">Serapan</th>
                <th className="px-4 py-2 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE3EC]/70 dark:divide-[#293544]/70">
              {lines.slice(0, 40).map((l) => (
                <tr key={l.id} className="hover:bg-slate-50 dark:hover:bg-[#1B2633]">
                  <td className="px-4 py-2 font-mono text-[11px] text-slate-500 dark:text-[#A6B1BF]">{l.periodCode}</td>
                  <td className="px-4 py-2 text-slate-700 dark:text-[#F4F7FB]">{l.department}</td>
                  <td className="px-4 py-2 font-medium text-slate-900 dark:text-[#F4F7FB]">{l.categoryName}</td>
                  <td className="px-4 py-2 text-[10.5px] text-slate-500 dark:text-[#8C9AB0]">{l.accountNature}</td>
                  <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-600 dark:text-[#A6B1BF]">
                    {formatCompactNumber(l.budget, cur)}
                  </td>
                  <td className="px-4 py-2 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-[#F4F7FB]">
                    {formatCompactNumber(l.actual, cur)}
                  </td>
                  <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-600 dark:text-[#A6B1BF]">
                    {l.utilizationPct.toFixed(1)}%
                  </td>
                  <td
                    className={`px-4 py-2 text-[10.5px] font-semibold ${
                      l.status === 'FAVORABLE'
                        ? 'text-emerald-600 dark:text-[#35C78A]'
                        : l.status === 'UNFAVORABLE'
                        ? 'text-rose-600 dark:text-[#F06470]'
                        : 'text-slate-500 dark:text-[#A6B1BF]'
                    }`}
                  >
                    {l.status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

// ========================= #6 WORKING CAPITAL DASHBOARD =========================
function extractAgingBuckets(aging: Record<string, unknown> | null): Array<{ label: string; value: number }> {
  if (!aging) return [];
  const buckets = (aging.buckets || aging) as Record<string, unknown>;
  const map: Array<[string, string[]]> = [
    ['Current', ['current', 'notDue', 'not_due', 'CURRENT']],
    ['1–30 hr', ['days1To30', 'd1_30', '1_30', 'bucket_1_30']],
    ['31–60 hr', ['days31To60', 'd31_60', '31_60', 'bucket_31_60']],
    ['61–90 hr', ['days61To90', 'd61_90', '61_90', 'bucket_61_90']],
    ['> 90 hr', ['over90', 'daysOver90', 'd90_plus', 'over_90', 'bucket_over_90']],
  ];
  return map.map(([label, keys]) => {
    let val = 0;
    for (const k of keys) {
      if (buckets[k] !== undefined && buckets[k] !== null) {
        val = Number(buckets[k]);
        if (Number.isFinite(val)) break;
      }
    }
    return { label, value: Number.isFinite(val) ? val : 0 };
  });
}

export const WorkingCapitalVisual: React.FC<CommonProps> = ({
  bundle,
  loading,
  error,
  isDark,
  tenantName,
  scopeLabel,
  dataMode,
  isFavorite,
  onToggleFavorite,
  onOpenOperational,
}) => {
  const p = getChartPalette(isDark);
  const cur = bundle?.filters.reportingCurrency || 'IDR';
  const wc = bundle?.analytics.workingCapital;
  const wcd = bundle?.workingCapital;
  const trend = bundle?.ratioTrend || [];

  const arBuckets = useMemo(() => extractAgingBuckets(wcd?.arAging ?? null), [wcd]);
  const apBuckets = useMemo(() => extractAgingBuckets(wcd?.apAging ?? null), [wcd]);

  const arTotal = Number(wc?.arTotal ?? 0);
  const apTotal = Number(wc?.apTotal ?? 0);
  const invTotal = wcd?.totalInventoryValue || (trend[trend.length - 1]?.inventory ?? 0);
  const nwc = Number(wc?.netWorkingCapital ?? 0);
  const dso = wc?.dsoDays ? Number(wc.dsoDays) : null;
  const dpo = wc?.dpoDays ? Number(wc.dpoDays) : null;
  const dio = wc?.dioDays ? Number(wc.dioDays) : null;
  const ccc = wc?.cccDays ? Number(wc.cccDays) : null;

  return (
    <div className="space-y-5">
      <DashboardHeaderBar
        title="Working Capital Dashboard"
        subtitle="Siklus konversi kas (DSO, DIO, DPO, CCC), aging piutang & utang usaha, konsentrasi pelanggan/pemasok & persediaan"
        generatedAt={bundle?.generatedAt}
        metaLine={`${tenantName} · ${scopeLabel} · ${cur}`}
        isFavorite={isFavorite}
        onToggleFavorite={onToggleFavorite}
        operationalLabel="Kelola Invoice AR/AP & Persediaan"
        onOpenOperational={onOpenOperational}
        exportConfig={{
          meta: {
            dashboardTitle: 'Working Capital Dashboard',
            tenantName,
            scopeLabel,
            currency: cur,
            dateRange: bundle?.filters.dateTo ? `Per ${bundle.filters.dateTo}` : 'Terkini',
            mode: dataMode,
            excludeIntercompany: bundle?.filters.excludeIntercompany ?? true,
            generatedAt: bundle?.generatedAt || new Date().toISOString(),
            sourceNote: 'CTMS AR/AP Sub-ledger & Inventory Valuation Engine',
          },
          columns: ['No. Invoice', 'Tipe', 'Mitra', 'Jatuh Tempo', 'CCY', `Outstanding (${cur})`, 'Status'],
          rows: [
            ...(wcd?.customerAgingRows || []).map((r) => [r.invoiceNumber, 'AR', r.customerName, r.dueDate, r.currencyCode, r.outstanding, r.status]),
            ...(wcd?.vendorAgingRows || []).map((r) => [r.invoiceNumber, 'AP', r.vendorName, r.dueDate, r.currencyCode, r.outstanding, r.status]),
          ],
          filePrefix: 'ctms_working_capital',
        }}
      />

      {/* 8 KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <ExecKpiCard label="Net Working Capital" value={formatCompactNumber(nwc, cur)} tone={nwc >= 0 ? 'positive' : 'negative'} sparkline={trend.map((t) => t.netWorkingCapital)} isDark={isDark} />
        <ExecKpiCard label="Total Piutang (AR)" value={formatCompactNumber(arTotal, cur)} secondary={`Overdue: ${formatCompactNumber(Number(wc?.arOverdueTotal ?? 0), cur)}`} tone="info" isDark={isDark} />
        <ExecKpiCard label="Total Utang Usaha (AP)" value={formatCompactNumber(apTotal, cur)} secondary={`Overdue: ${formatCompactNumber(Number(wc?.apOverdueTotal ?? 0), cur)}`} tone="warning" isDark={isDark} />
        <ExecKpiCard label="Nilai Persediaan" value={formatCompactNumber(invTotal, cur)} secondary={`${wcd?.inventoryByCategory.length ?? 0} kategori`} tone="neutral" isDark={isDark} />
        <ExecKpiCard label="DSO (Piutang)" value={dso !== null ? `${dso.toFixed(1)} hr` : 'N/A'} formula="(Trade Receivables / Credit Sales) × Period Days" tone="info" isDark={isDark} />
        <ExecKpiCard label="DIO (Persediaan)" value={dio !== null ? `${dio.toFixed(1)} hr` : 'N/A'} formula="(Inventory / COGS) × Period Days" tone="neutral" isDark={isDark} />
        <ExecKpiCard label="DPO (Utang Usaha)" value={dpo !== null ? `${dpo.toFixed(1)} hr` : 'N/A'} formula="(Trade Payables / Credit Purchases) × Period Days" tone="positive" isDark={isDark} />
        <ExecKpiCard label="Cash Conversion Cycle" value={ccc !== null ? `${ccc.toFixed(1)} hr` : 'N/A'} formula="CCC = DSO + DIO − DPO" tone={ccc !== null && ccc <= 45 ? 'positive' : 'warning'} isDark={isDark} />
      </div>

      {/* 10 ECharts Charts */}
      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-12 lg:col-span-7">
          <FinancialLineChart
            title="Tren Komponen Modal Kerja (Multi-Series)"
            subtitle="AR, AP, Inventory & Net Working Capital per periode"
            categories={trend.map((t) => t.period)}
            series={[
              { name: 'Net WC', data: trend.map((t) => t.netWorkingCapital), color: p.cyan },
              { name: 'Piutang (AR)', data: trend.map((t) => t.ar), color: p.green },
              { name: 'Persediaan', data: trend.map((t) => t.inventory), color: p.purple },
              { name: 'Utang Usaha (AP)', data: trend.map((t) => t.ap), color: p.orange },
            ]}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
          />
        </div>
        <div className="col-span-12 lg:col-span-5">
          <FinancialBarChart
            title="Perbandingan DSO · DIO · DPO (Hari)"
            subtitle="Komponen efisiensi perputaran kas"
            categories={trend.map((t) => t.period)}
            series={[
              { name: 'DSO', data: trend.map((t) => t.dsoDays), color: p.cyan },
              { name: 'DIO', data: trend.map((t) => t.dioDays), color: p.purple },
              { name: 'DPO', data: trend.map((t) => t.dpoDays), color: p.green },
            ]}
            unit="hari"
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
          />
        </div>
        <div className="col-span-12 lg:col-span-4">
          <FinancialAreaChart
            title="Tren Cash Conversion Cycle (CCC)"
            subtitle="Makin rendah = konversi kas makin cepat"
            categories={trend.map((t) => t.period)}
            series={[{ name: 'CCC (Hari)', data: trend.map((t) => t.cccDays), color: p.teal }]}
            unit="hari"
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
          />
        </div>
        <div className="col-span-12 lg:col-span-4">
          <FinancialBarChart
            title="AR Aging Distribution"
            subtitle="Umur piutang usaha aktif"
            categories={arBuckets.map((b) => b.label)}
            series={[{ name: 'Piutang (AR)', data: arBuckets.map((b) => b.value) }]}
            colorByPoint={[p.green, p.cyan, p.yellow, p.orange, p.red]}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
          />
        </div>
        <div className="col-span-12 lg:col-span-4">
          <FinancialBarChart
            title="AP Aging Distribution"
            subtitle="Umur utang usaha ke pemasok"
            categories={apBuckets.map((b) => b.label)}
            series={[{ name: 'Utang (AP)', data: apBuckets.map((b) => b.value) }]}
            colorByPoint={[p.blue, p.cyan, p.yellow, p.orange, p.red]}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
          />
        </div>
        <div className="col-span-12 lg:col-span-4">
          <FinancialTreemap
            title="Konsentrasi Piutang per Pelanggan"
            subtitle="Risiko kredit customer top"
            items={(wcd?.arByCustomer || []).slice(0, 10)}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
          />
        </div>
        <div className="col-span-12 lg:col-span-4">
          <FinancialTreemap
            title="Konsentrasi Utang per Pemasok"
            subtitle="Eksposur kewajiban vendor top"
            items={(wcd?.apByVendor || []).slice(0, 10)}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
          />
        </div>
        <div className="col-span-12 lg:col-span-4">
          <FinancialDonutChart
            title="Komposisi Persediaan (Inventory)"
            subtitle="Raw material, WIP & finished goods"
            items={wcd?.inventoryByCategory || []}
            currency={cur}
            centerLabel="Persediaan"
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialBarChart
            title="Perbandingan Aging AR vs AP (Stacked)"
            subtitle="Keseimbangan jadwal tagih vs bayar"
            categories={arBuckets.map((b) => b.label)}
            series={[
              { name: 'AR Outstanding', data: arBuckets.map((b) => b.value), color: p.green },
              { name: 'AP Outstanding', data: apBuckets.map((b) => b.value), color: p.red },
            ]}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialLineChart
            title="Tren Collection vs Payment"
            subtitle="Penerimaan vs pembayaran bulanan"
            categories={(bundle?.cashFlow.monthlySeries || []).map((m) => m.period)}
            series={[
              { name: 'Penerimaan (Inflow)', data: (bundle?.cashFlow.monthlySeries || []).map((m) => m.inflow), color: p.green },
              { name: 'Pembayaran (Outflow)', data: (bundle?.cashFlow.monthlySeries || []).map((m) => m.outflow), color: p.orange },
            ]}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
          />
        </div>
      </div>

      {/* AR & AP Top Invoices Tables */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-[#DCE3EC] bg-white dark:border-[#293544] dark:bg-[#151D27]">
          <div className="border-b border-[#DCE3EC]/70 px-4 py-3 dark:border-[#293544]/80">
            <h3 className="font-display text-[13px] font-semibold text-slate-900 dark:text-[#F4F7FB]">
              Piutang Usaha (AR) · {wcd?.customerAgingRows.length ?? 0} invoice
            </h3>
          </div>
          <div className="max-h-60 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-[#111821] dark:text-[#A6B1BF]">
                <tr>
                  <th className="px-3 py-2">Invoice</th>
                  <th className="px-3 py-2">Pelanggan</th>
                  <th className="px-3 py-2">Jatuh Tempo</th>
                  <th className="px-3 py-2 text-right">Saldo ({cur})</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE3EC]/70 dark:divide-[#293544]/70">
                {(wcd?.customerAgingRows || []).slice(0, 12).map((r) => (
                  <tr key={r.invoiceNumber}>
                    <td className="px-3 py-2 font-mono text-[11px]">{r.invoiceNumber}</td>
                    <td className="px-3 py-2">{r.customerName}</td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-500 dark:text-[#A6B1BF]">{r.dueDate}</td>
                    <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">{formatCompactNumber(r.outstanding, cur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="rounded-xl border border-[#DCE3EC] bg-white dark:border-[#293544] dark:bg-[#151D27]">
          <div className="border-b border-[#DCE3EC]/70 px-4 py-3 dark:border-[#293544]/80">
            <h3 className="font-display text-[13px] font-semibold text-slate-900 dark:text-[#F4F7FB]">
              Utang Usaha (AP) · {wcd?.vendorAgingRows.length ?? 0} invoice
            </h3>
          </div>
          <div className="max-h-60 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-[#111821] dark:text-[#A6B1BF]">
                <tr>
                  <th className="px-3 py-2">Invoice</th>
                  <th className="px-3 py-2">Pemasok</th>
                  <th className="px-3 py-2">Jatuh Tempo</th>
                  <th className="px-3 py-2 text-right">Saldo ({cur})</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE3EC]/70 dark:divide-[#293544]/70">
                {(wcd?.vendorAgingRows || []).slice(0, 12).map((r) => (
                  <tr key={r.invoiceNumber}>
                    <td className="px-3 py-2 font-mono text-[11px]">{r.invoiceNumber}</td>
                    <td className="px-3 py-2">{r.vendorName}</td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-500 dark:text-[#A6B1BF]">{r.dueDate}</td>
                    <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">{formatCompactNumber(r.outstanding, cur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
};

// ========================= #7 FINANCIAL RATIOS DASHBOARD =========================
export const FinancialRatiosVisual: React.FC<CommonProps> = ({
  bundle,
  loading,
  error,
  isDark,
  tenantName,
  scopeLabel,
  dataMode,
  isFavorite,
  onToggleFavorite,
}) => {
  const [catFilter, setCatFilter] = useState<string>('ALL');
  const p = getChartPalette(isDark);
  const cur = bundle?.filters.reportingCurrency || 'IDR';
  const ratiosList = bundle?.comprehensiveRatios?.ratios || [];
  const trend = bundle?.ratioTrend || [];

  const filteredRatios = useMemo(
    () =>
      catFilter === 'ALL'
        ? ratiosList
        : ratiosList.filter((r) => String(r.category).toUpperCase() === catFilter),
    [ratiosList, catFilter]
  );

  const dscrItem = ratiosList.find((r) => String(r.key || r.code).toUpperCase().includes('DSCR'));
  const dscrVal = dscrItem?.value !== null && dscrItem?.value !== undefined ? Number(dscrItem.value) : null;

  const radarIndicators = useMemo(() => {
    const pick = (needle: string, label: string, max: number) => {
      const f = ratiosList.find((r) => String(r.key || r.code || r.label).toUpperCase().includes(needle));
      const v = f?.value !== null && f?.value !== undefined ? Number(f.value) : 0;
      return { name: label, max, val: Number.isFinite(v) ? Math.max(0, Math.min(max, v)) : 0 };
    };
    const arr = [
      pick('CURRENT_RATIO', 'Current Ratio', 4),
      pick('QUICK_RATIO', 'Quick Ratio', 3),
      pick('GROSS_MARGIN', 'Gross Margin', 80),
      pick('NET_MARGIN', 'Net Margin', 50),
      pick('ROE', 'ROE (%)', 40),
      pick('DSCR', 'DSCR (x)', 5),
    ];
    return arr.some((a) => a.val > 0) ? arr : [];
  }, [ratiosList]);

  const ratioHeatmap = useMemo(() => {
    if (!trend.length) return { x: [] as string[], y: [] as string[], data: [] as Array<[number, number, number]> };
    const x = trend.map((t) => t.period);
    const y = ['Current Ratio (x)', 'Quick Ratio (x)', 'Gross Margin (%)', 'Net Margin (%)', 'Debt/Equity (x)'];
    const data: Array<[number, number, number]> = [];
    trend.forEach((t, xi) => {
      const vals = [t.currentRatio, t.quickRatio, t.grossMarginPct, t.netMarginPct, t.debtToEquity];
      vals.forEach((v, yi) => {
        if (v !== null && Number.isFinite(v)) data.push([xi, yi, v]);
      });
    });
    return { x, y, data };
  }, [trend]);

  const availCount = ratiosList.filter((r) => r.value !== null && r.value !== undefined && r.status !== 'UNAVAILABLE').length;

  return (
    <div className="space-y-5">
      <DashboardHeaderBar
        title="Financial Ratios Dashboard (16 Rasio Inti)"
        subtitle="Likuiditas, solvabilitas, profitabilitas & efisiensi langsung dari mesin rasio server — tanpa benchmark buatan"
        generatedAt={bundle?.generatedAt}
        metaLine={`${tenantName} · ${scopeLabel} · ${availCount}/${ratiosList.length} rasio tersedia`}
        isFavorite={isFavorite}
        onToggleFavorite={onToggleFavorite}
        exportConfig={{
          meta: {
            dashboardTitle: 'Financial Ratios Dashboard',
            tenantName,
            scopeLabel,
            currency: cur,
            dateRange: bundle?.comprehensiveRatios?.periodCode || 'Periode Terkini',
            mode: dataMode,
            excludeIntercompany: bundle?.filters.excludeIntercompany ?? true,
            generatedAt: bundle?.generatedAt || new Date().toISOString(),
            sourceNote: 'CTMS Comprehensive Ratio Engine (decimal.js)',
            limitationsNote: 'Tidak menampilkan benchmark industri buatan; seluruh rasio dihitung dari input laporan aktual.',
          },
          columns: ['Kategori', 'Rasio', 'Nilai', 'Satuan', 'Status', 'Rumus'],
          rows: ratiosList.map((r) => [r.category, r.label, r.value ?? 'N/A', r.unit, r.status, r.formula]),
          filePrefix: 'ctms_financial_ratios',
        }}
      />

      {/* Category Filter */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {['ALL', 'LIQUIDITY', 'SOLVENCY', 'PROFITABILITY', 'EFFICIENCY'].map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCatFilter(c)}
            className={`rounded-lg border px-3 py-1.5 font-semibold transition ${
              catFilter === c
                ? 'border-cyan-500 bg-cyan-500/15 text-cyan-700 dark:border-[#28C7D9] dark:text-[#28C7D9]'
                : 'border-[#DCE3EC] bg-white text-slate-600 hover:bg-slate-50 dark:border-[#293544] dark:bg-[#151D27] dark:text-[#A6B1BF]'
            }`}
          >
            {c === 'ALL' ? `Semua (${ratiosList.length})` : c}
          </button>
        ))}
      </div>

      {/* 16 Ratio Cards Grid */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {filteredRatios.map((r) => {
          const isAvail = r.value !== null && r.value !== undefined && r.status !== 'UNAVAILABLE';
          const numVal = isAvail ? Number(r.value) : null;
          const formatted =
            numVal !== null && Number.isFinite(numVal)
              ? `${numVal.toFixed(r.unit === 'days' || r.unit === 'hari' ? 1 : 2)}${
                  r.unit === '%' || r.unit === 'PCT' ? '%' : r.unit === 'x' || r.unit === 'RATIO' ? 'x' : ` ${r.unit}`
                }`
              : 'N/A';
          return (
            <ExecKpiCard
              key={r.key || r.label}
              label={`${r.category} · ${r.label}`}
              value={formatted}
              secondary={isAvail ? r.definition || 'Terhitung dari laporan aktual' : r.reason || 'Input belum lengkap'}
              tone={!isAvail ? 'neutral' : numVal! >= 0 ? 'info' : 'negative'}
              formula={r.formula}
              isDark={isDark}
            />
          );
        })}
      </div>

      {/* 6 ECharts Charts */}
      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-12 lg:col-span-4">
          <FinancialRadarChart
            title="Financial Health Radar"
            subtitle="6 rasio kunci aktual (tanpa target buatan)"
            indicators={radarIndicators.map((i) => ({ name: i.name, max: i.max }))}
            series={
              radarIndicators.length
                ? [{ name: 'Aktual', values: radarIndicators.map((i) => i.val), color: p.cyan }]
                : []
            }
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
          />
        </div>
        <div className="col-span-12 lg:col-span-4">
          <FinancialBarChart
            title="Perbandingan Rasio Likuiditas"
            subtitle="Current · Quick · Cash Ratio per periode"
            categories={trend.map((t) => t.period)}
            series={[
              { name: 'Current (x)', data: trend.map((t) => t.currentRatio), color: p.cyan },
              { name: 'Quick (x)', data: trend.map((t) => t.quickRatio), color: p.blue },
              { name: 'Cash (x)', data: trend.map((t) => t.cashRatio), color: p.teal },
            ]}
            unit="x"
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
          />
        </div>
        <div className="col-span-12 lg:col-span-4">
          <FinancialGauge
            title="Gauge Solvabilitas (DSCR)"
            subtitle="Debt Service Coverage Ratio aktual"
            value={dscrVal}
            min={0}
            max={5}
            unit="x"
            label="DSCR"
            zones={[
              [0.2, p.red],
              [0.3, p.yellow],
              [1, p.green],
            ]}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            formula={dscrItem?.formula}
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialLineChart
            title="Tren Profitabilitas (Margin %)"
            subtitle="Gross · Operating · Net Profit Margin historis"
            categories={trend.map((t) => t.period)}
            series={[
              { name: 'Gross Margin %', data: trend.map((t) => t.grossMarginPct), color: p.green },
              { name: 'Operating Margin %', data: trend.map((t) => t.operatingMarginPct), color: p.cyan },
              { name: 'Net Margin %', data: trend.map((t) => t.netMarginPct), color: p.purple },
            ]}
            unit="%"
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialLineChart
            title="Tren Solvabilitas (Debt-to-Equity)"
            subtitle="Perbandingan rasio leverage antar periode"
            categories={trend.map((t) => t.period)}
            series={[{ name: 'Debt / Equity (x)', data: trend.map((t) => t.debtToEquity), color: p.orange, area: true }]}
            unit="x"
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
          />
        </div>
        <div className="col-span-12">
          <FinancialHeatmap
            title="Matriks Rasio Keuangan per Periode (Heatmap)"
            subtitle="Evolusi seluruh indikator inti lintas periode akuntansi"
            xLabels={ratioHeatmap.x}
            yLabels={ratioHeatmap.y}
            data={ratioHeatmap.data}
            height={260}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
          />
        </div>
      </div>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import { Play } from 'lucide-react';
import {
  FinancialAreaChart,
  FinancialBarChart,
  FinancialHeatmap,
  FinancialLineChart,
  FinancialRadarChart,
  FinancialTreemap,
  FinancialWaterfallChart,
} from '../../components/charts/FinancialCharts';
import { formatCompactNumber, getChartPalette } from '../../lib/charts/chartTheme';
import { apiFetch } from '../../lib/apiClient';
import { DataViewMode, VisualDashboardBundle } from '../../types/visualDashboard';
import { DashboardHeaderBar, ExecKpiCard } from './VisualDashboardPrimitives';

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
  onRefreshBundle?: () => Promise<void> | void;
  token?: string | null;
}

// ========================= #8 FINANCIAL FORECAST DASHBOARD =========================
export const FinancialForecastVisual: React.FC<CommonProps> = ({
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
  const versions = bundle?.forecast.versions || [];
  const [selectedVersionId, setSelectedVersionId] = useState<string>('');

  const activeVersionId = selectedVersionId || String(versions[0]?.id || '');
  const activeVersion = versions.find((v) => String(v.id) === activeVersionId) || versions[0];

  const periods = useMemo(() => {
    const all = bundle?.forecast.periods || [];
    if (!activeVersionId) return all;
    const matched = all.filter((fp) => fp.versionId === activeVersionId);
    return matched.length ? matched : all;
  }, [bundle, activeVersionId]);

  const totalIn = periods.reduce((a, f) => a + f.inflow, 0);
  const totalOut = periods.reduce((a, f) => a + f.outflow, 0);
  const totalNet = periods.reduce((a, f) => a + f.net, 0);
  const minClosing = periods.length ? Math.min(...periods.map((f) => f.closingCash)) : 0;
  const endClosing = periods.length ? periods[periods.length - 1].closingCash : 0;

  const deviations = periods
    .filter((f) => f.actualClosingCash !== null)
    .map((f) => {
      const act = f.actualClosingCash!;
      const diff = act - f.closingCash;
      const absErrPct = act !== 0 ? (Math.abs(diff) / Math.abs(act)) * 100 : 0;
      return { label: f.label, diff, accuracyPct: Math.max(0, 100 - absErrPct) };
    });
  const avgAccuracy =
    deviations.length > 0
      ? deviations.reduce((a, d) => a + d.accuracyPct, 0) / deviations.length
      : null;

  // Build historical scenario spread range ONLY when multiple valid scenarios exist
  const scenarioSpread = useMemo(() => {
    const scs = (bundle?.scenarios || []).filter((s) => s.monthly.length > 0);
    if (scs.length < 2) return null;
    const len = Math.min(...scs.map((s) => s.monthly.length));
    const labels: string[] = [];
    const highs: number[] = [];
    const mids: number[] = [];
    const lows: number[] = [];
    for (let i = 0; i < len; i++) {
      labels.push(scs[0].monthly[i].label);
      const vals = scs.map((s) => s.monthly[i].endingCash);
      highs.push(Math.max(...vals));
      lows.push(Math.min(...vals));
      mids.push(vals.reduce((a, v) => a + v, 0) / vals.length);
    }
    return { labels, highs, mids, lows };
  }, [bundle]);

  const horizonNote = activeVersion
    ? `Metode: ${String(activeVersion.method || activeVersion.forecast_method || 'Driver-based Direct Cash')} · Horizon: ${periods.length} periode`
    : 'Pilih atau buat versi forecast pada modul Planning & Scenarios';

  return (
    <div className="space-y-5">
      <DashboardHeaderBar
        title="Financial Forecast Dashboard"
        subtitle="Proyeksi arus kas mingguan/bulanan, perbandingan actual vs forecast, dan evaluasi deviasi historis"
        generatedAt={bundle?.generatedAt}
        metaLine={`${tenantName} · ${scopeLabel} · ${cur} · ${horizonNote}`}
        isFavorite={isFavorite}
        onToggleFavorite={onToggleFavorite}
        operationalLabel="Kelola Model Forecast"
        onOpenOperational={onOpenOperational}
        extraActions={
          versions.length > 1 ? (
            <select
              value={activeVersionId}
              onChange={(e) => setSelectedVersionId(e.target.value)}
              className="rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-[#293544] dark:bg-[#151D27] dark:text-[#F4F7FB]"
            >
              {versions.map((v) => (
                <option key={String(v.id)} value={String(v.id)}>
                  {String(v.version_name || v.name || v.id)}
                </option>
              ))}
            </select>
          ) : undefined
        }
        exportConfig={{
          meta: {
            dashboardTitle: 'Financial Forecast Dashboard',
            tenantName,
            scopeLabel,
            currency: cur,
            dateRange: `${periods.length} periode proyeksi`,
            mode: dataMode,
            excludeIntercompany: bundle?.filters.excludeIntercompany ?? true,
            generatedAt: bundle?.generatedAt || new Date().toISOString(),
            sourceNote: `CTMS Forecast Engine (${horizonNote})`,
            limitationsNote: 'Nilai proyeksi bergantung pada asumsi input manajemen dan bukan jaminan hasil aktual.',
          },
          columns: ['Periode', `Projected Inflow (${cur})`, `Projected Outflow (${cur})`, `Projected Net (${cur})`, `Projected Closing (${cur})`, `Actual Closing (${cur})`],
          rows: periods.map((f) => [f.label, f.inflow, f.outflow, f.net, f.closingCash, f.actualClosingCash ?? '']),
          filePrefix: 'ctms_financial_forecast',
        }}
      />

      {/* 7 KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        <ExecKpiCard label="Projected Inflow" value={formatCompactNumber(totalIn, cur)} tone="positive" dataTag="Proyeksi" isDark={isDark} />
        <ExecKpiCard label="Projected Outflow" value={formatCompactNumber(totalOut, cur)} tone="negative" dataTag="Proyeksi" isDark={isDark} />
        <ExecKpiCard label="Projected Net CF" value={formatCompactNumber(totalNet, cur)} tone={totalNet >= 0 ? 'positive' : 'negative'} dataTag="Proyeksi" isDark={isDark} />
        <ExecKpiCard label="Ending Cash Horizon" value={formatCompactNumber(endClosing, cur)} tone="info" sparkline={periods.map((f) => f.closingCash)} dataTag="Proyeksi" isDark={isDark} />
        <ExecKpiCard label="Minimum Cash Point" value={formatCompactNumber(minClosing, cur)} tone={minClosing >= Number(bundle?.analytics.cashPosition.minimumOperatingCash ?? 0) ? 'positive' : 'warning'} dataTag="Proyeksi" isDark={isDark} />
        <ExecKpiCard label="Akurasi Historis" value={avgAccuracy !== null ? `${avgAccuracy.toFixed(1)}%` : 'N/A'} secondary={`${deviations.length} periode terukur`} tone="info" isDark={isDark} />
        <ExecKpiCard label="Versi Model" value={`${versions.length}`} secondary={`${periods.length} titik waktu`} tone="neutral" isDark={isDark} />
      </div>

      {/* Forecast Charts */}
      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-12 lg:col-span-8">
          <FinancialLineChart
            title="Actual vs Forecast Closing Cash"
            subtitle="Garis putus-putus = proyeksi · Garis solid = realisasi aktual"
            categories={periods.map((f) => f.label)}
            series={[
              { name: 'Forecast Closing Cash', data: periods.map((f) => f.closingCash), color: p.blue, dashed: true, area: true },
              { name: 'Actual Closing Cash', data: periods.map((f) => f.actualClosingCash), color: p.green },
            ]}
            currency={cur}
            referenceLine={
              Number(bundle?.analytics.cashPosition.minimumOperatingCash ?? 0) > 0
                ? { value: Number(bundle?.analytics.cashPosition.minimumOperatingCash), label: 'Min. Kas Operasional', color: p.yellow }
                : undefined
            }
            enableZoom={periods.length > 10}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Proyeksi"
            sourceLabel={horizonNote}
          />
        </div>
        <div className="col-span-12 lg:col-span-4">
          <FinancialBarChart
            title="Proyeksi Net Cash Flow"
            subtitle="Surplus vs defisit per periode proyeksi"
            categories={periods.map((f) => f.label)}
            series={[{ name: 'Net Forecast', data: periods.map((f) => f.net) }]}
            currency={cur}
            diverging
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Proyeksi"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialBarChart
            title="Komposisi Proyeksi Inflow vs Outflow"
            subtitle="Arus kas masuk dan keluar terjadwal"
            categories={periods.map((f) => f.label)}
            series={[
              { name: 'Projected Inflow', data: periods.map((f) => f.inflow), color: p.teal },
              { name: 'Projected Outflow', data: periods.map((f) => f.outflow), color: p.orange },
            ]}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Proyeksi"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialLineChart
            title="Rentang Skenario Kas (Upper / Mean / Lower)"
            subtitle="Hanya tampil jika tersedia ≥ 2 snapshot skenario valid"
            categories={scenarioSpread?.labels || []}
            series={
              scenarioSpread
                ? [
                    { name: 'Batas Atas (Optimis)', data: scenarioSpread.highs, color: p.green, dashed: true },
                    { name: 'Rata-rata Skenario', data: scenarioSpread.mids, color: p.cyan },
                    { name: 'Batas Bawah (Pesimis)', data: scenarioSpread.lows, color: p.red, dashed: true },
                  ]
                : []
            }
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Proyeksi"
            emptyTitle="Rentang skenario memerlukan ≥ 2 skenario"
            emptyMessage="Jalankan minimal 2 skenario (mis. Base & Pessimistic) untuk menampilkan rentang proyeksi riil."
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialLineChart
            title="Tren Akurasi Forecast (%)"
            subtitle="100% − |Actual − Forecast| / |Actual|"
            categories={deviations.map((d) => d.label)}
            series={[{ name: 'Akurasi (%)', data: deviations.map((d) => Number(d.accuracyPct.toFixed(1))), color: p.purple, area: true }]}
            unit="%"
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            emptyMessage="Belum ada periode forecast yang memiliki realisasi actual_closing_cash."
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialBarChart
            title="Deviasi Actual vs Forecast (Diverging)"
            subtitle="Positif = kas aktual melampaui proyeksi"
            categories={deviations.map((d) => d.label)}
            series={[{ name: 'Deviasi', data: deviations.map((d) => d.diff) }]}
            currency={cur}
            diverging
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            emptyMessage="Menunggu input nilai aktual penutupan kas pada periode forecast."
          />
        </div>
      </div>

      <p className="rounded-lg border border-[#DCE3EC] bg-slate-50 px-4 py-2.5 text-[11px] text-slate-500 dark:border-[#293544] dark:bg-[#111821] dark:text-[#8C9AB0]">
        <strong className="text-slate-700 dark:text-[#A6B1BF]">Catatan Metodologi & Keterbatasan:</strong> {horizonNote}. Proyeksi dihitung oleh mesin server CTMS dari jadwal penerimaan/pembayaran dan asumsi model. Deviasi akurasi hanya dihitung pada periode yang memiliki realisasi aktual terverifikasi.
      </p>
    </div>
  );
};

// ========================= #9 SCENARIO ANALYSIS DASHBOARD =========================
export const ScenarioAnalysisVisual: React.FC<CommonProps> = ({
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
  const scenarios = bundle?.scenarios || [];

  // Deduplicate latest snapshot per scenario name
  const uniqueScenarios = useMemo(() => {
    const map = new Map<string, (typeof scenarios)[number]>();
    for (const s of scenarios) {
      const key = `${s.companyName} · ${s.scenarioName}`;
      if (!map.has(key)) map.set(key, s);
    }
    return Array.from(map.values()).slice(0, 6);
  }, [scenarios]);

  const baseSc = uniqueScenarios.find((s) => s.scenarioType === 'BASE') || uniqueScenarios[0];
  const optSc = uniqueScenarios.find((s) => s.scenarioType === 'OPTIMISTIC');
  const pessSc = uniqueScenarios.find((s) => s.scenarioType === 'PESSIMISTIC' || s.scenarioType === 'STRESS');

  const monthLabels = useMemo(() => {
    const longest = [...uniqueScenarios].sort((a, b) => b.monthly.length - a.monthly.length)[0];
    return longest ? longest.monthly.map((m) => m.label) : [];
  }, [uniqueScenarios]);

  const varianceWaterfall = useMemo(() => {
    if (!baseSc || uniqueScenarios.length < 2) return [];
    const steps: Array<{ label: string; value: number; isTotal?: boolean }> = [
      { label: baseSc.scenarioName, value: baseSc.endingCash, isTotal: true },
    ];
    for (const s of uniqueScenarios) {
      if (s.id === baseSc.id) continue;
      steps.push({ label: `Δ ${s.scenarioName}`, value: Number((s.endingCash - baseSc.endingCash).toFixed(2)) });
    }
    return steps;
  }, [baseSc, uniqueScenarios]);

  const radarIndicators = [
    { name: 'Ending Cash', max: Math.max(...uniqueScenarios.map((s) => Math.max(0, s.endingCash)), 1) },
    { name: 'Direct OCF', max: Math.max(...uniqueScenarios.map((s) => Math.max(0, s.directOcf)), 1) },
    { name: 'Min. Buffer', max: Math.max(...uniqueScenarios.map((s) => Math.max(0, s.liquidityGap + s.minimumCash)), 1) },
    { name: 'Runway (bln)', max: 36 },
  ];

  const riskHeatmap = useMemo(() => {
    const x = ['Ending Cash', 'Direct OCF', 'Liquidity Gap'];
    const y = uniqueScenarios.map((s) => `${s.scenarioName} (${s.scenarioType})`);
    const data: Array<[number, number, number]> = [];
    uniqueScenarios.forEach((s, yi) => {
      data.push([0, yi, s.endingCash]);
      data.push([1, yi, s.directOcf]);
      data.push([2, yi, s.liquidityGap]);
    });
    return { x, y, data };
  }, [uniqueScenarios]);

  return (
    <div className="space-y-5">
      <DashboardHeaderBar
        title="Scenario Analysis Dashboard"
        subtitle="Komparasi multi-skenario (Base, Optimistic, Pessimistic, Stress & Custom) lengkap dengan asumsi driver"
        generatedAt={bundle?.generatedAt}
        metaLine={`${tenantName} · ${scopeLabel} · ${cur} · ${uniqueScenarios.length} skenario aktif`}
        isFavorite={isFavorite}
        onToggleFavorite={onToggleFavorite}
        operationalLabel="Edit Asumsi & Jalankan Skenario"
        onOpenOperational={onOpenOperational}
        exportConfig={{
          meta: {
            dashboardTitle: 'Scenario Analysis Dashboard',
            tenantName,
            scopeLabel,
            currency: cur,
            dateRange: `${monthLabels.length} bulan horizon`,
            mode: dataMode,
            excludeIntercompany: bundle?.filters.excludeIntercompany ?? true,
            generatedAt: bundle?.generatedAt || new Date().toISOString(),
            sourceNote: 'CTMS Scenario Snapshots & Assumptions Engine',
          },
          columns: ['Entitas', 'Skenario', 'Tipe', `Ending Cash (${cur})`, `Direct OCF (${cur})`, `Liquidity Gap (${cur})`, 'Runway', 'Status'],
          rows: uniqueScenarios.map((s) => [
            s.companyName,
            s.scenarioName,
            s.scenarioType,
            s.endingCash,
            s.directOcf,
            s.liquidityGap,
            s.runwayMonths ?? 'Cash Generating',
            s.runwayStatus,
          ]),
          filePrefix: 'ctms_scenario_analysis',
        }}
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <ExecKpiCard
          label="Base Ending Cash"
          value={baseSc ? formatCompactNumber(baseSc.endingCash, cur) : 'N/A'}
          secondary={baseSc?.scenarioName}
          tone="info"
          dataTag="Simulasi"
          isDark={isDark}
        />
        <ExecKpiCard
          label="Optimistic Upside"
          value={optSc ? formatCompactNumber(optSc.endingCash, cur) : 'N/A'}
          delta={optSc && baseSc ? formatCompactNumber(optSc.endingCash - baseSc.endingCash, cur) : undefined}
          tone="positive"
          dataTag="Simulasi"
          isDark={isDark}
        />
        <ExecKpiCard
          label="Pessimistic / Stress"
          value={pessSc ? formatCompactNumber(pessSc.endingCash, cur) : 'N/A'}
          delta={pessSc && baseSc ? formatCompactNumber(pessSc.endingCash - baseSc.endingCash, cur) : undefined}
          tone="warning"
          dataTag="Simulasi"
          isDark={isDark}
        />
        <ExecKpiCard
          label="Spread Risiko (Opt − Pess)"
          value={optSc && pessSc ? formatCompactNumber(optSc.endingCash - pessSc.endingCash, cur) : 'N/A'}
          secondary={`${uniqueScenarios.length} skenario dibandingkan`}
          tone="neutral"
          dataTag="Simulasi"
          isDark={isDark}
        />
      </div>

      {/* 6 ECharts Charts */}
      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-12 lg:col-span-8">
          <FinancialLineChart
            title="Trajektori Ending Cash Multi-Skenario"
            subtitle="Perbandingan saldo kas akhir bulanan antar skenario"
            categories={monthLabels}
            series={uniqueScenarios.map((s, idx) => ({
              name: `${s.scenarioName} (${s.scenarioType})`,
              data: monthLabels.map((_, mi) => s.monthly[mi]?.endingCash ?? null),
              color:
                s.scenarioType === 'OPTIMISTIC'
                  ? p.green
                  : s.scenarioType === 'PESSIMISTIC' || s.scenarioType === 'STRESS'
                  ? p.red
                  : s.scenarioType === 'BASE'
                  ? p.cyan
                  : p.series[idx % p.series.length],
              dashed: s.scenarioType !== 'BASE',
            }))}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Simulasi"
          />
        </div>
        <div className="col-span-12 lg:col-span-4">
          <FinancialRadarChart
            title="Radar Dampak Multi-Dimensi"
            subtitle="Ending Cash, OCF, Buffer & Runway"
            indicators={radarIndicators}
            series={uniqueScenarios.slice(0, 4).map((s, idx) => ({
              name: s.scenarioName,
              values: [
                Math.max(0, s.endingCash),
                Math.max(0, s.directOcf),
                Math.max(0, s.liquidityGap + s.minimumCash),
                s.runwayStatus === 'CASH_GENERATING' ? 36 : Math.min(36, s.runwayMonths ?? 0),
              ],
              color: p.series[idx % p.series.length],
            }))}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Simulasi"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialBarChart
            title="Perbandingan Ending Cash & OCF (Grouped)"
            subtitle="Output agregat setiap skenario"
            categories={uniqueScenarios.map((s) => s.scenarioName)}
            series={[
              { name: 'Ending Cash', data: uniqueScenarios.map((s) => s.endingCash), color: p.cyan },
              { name: 'Direct OCF', data: uniqueScenarios.map((s) => s.directOcf), color: p.green },
              { name: 'Liquidity Gap', data: uniqueScenarios.map((s) => s.liquidityGap), color: p.purple },
            ]}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Simulasi"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialAreaChart
            title="Closing Cash Area — Base vs Stress"
            subtitle="Selisih penyangga kas sepanjang horizon"
            categories={monthLabels}
            series={[
              ...(baseSc ? [{ name: baseSc.scenarioName, data: monthLabels.map((_, i) => baseSc.monthly[i]?.endingCash ?? null), color: p.cyan }] : []),
              ...(pessSc ? [{ name: pessSc.scenarioName, data: monthLabels.map((_, i) => pessSc.monthly[i]?.endingCash ?? null), color: p.red }] : []),
            ]}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Simulasi"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialWaterfallChart
            title="Scenario Variance Waterfall (vs Base)"
            subtitle="Selisih saldo akhir terhadap skenario dasar"
            steps={varianceWaterfall}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Simulasi"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialHeatmap
            title="Matriks Risiko & Likuiditas Skenario"
            subtitle="Ending Cash, Direct OCF & Liquidity Gap"
            xLabels={riskHeatmap.x}
            yLabels={riskHeatmap.y}
            data={riskHeatmap.data}
            currency={cur}
            colorScale="diverging"
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Simulasi"
          />
        </div>
      </div>

      {/* Assumptions Comparison Table */}
      <section className="rounded-xl border border-[#DCE3EC] bg-white dark:border-[#293544] dark:bg-[#151D27]">
        <div className="border-b border-[#DCE3EC]/70 px-4 py-3 dark:border-[#293544]/80">
          <h3 className="font-display text-[13.5px] font-semibold text-slate-900 dark:text-[#F4F7FB]">
            Ringkasan Asumsi & Output Skenario
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[10.5px] uppercase text-slate-500 dark:bg-[#111821] dark:text-[#A6B1BF]">
              <tr>
                <th className="px-4 py-2.5">Skenario</th>
                <th className="px-4 py-2.5">Tipe</th>
                <th className="px-4 py-2.5">Entitas</th>
                <th className="px-4 py-2.5 text-right">Ending Cash</th>
                <th className="px-4 py-2.5 text-right">Liquidity Gap</th>
                <th className="px-4 py-2.5">Runway</th>
                <th className="px-4 py-2.5">Asumsi Utama</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE3EC]/70 dark:divide-[#293544]/70">
              {uniqueScenarios.map((s) => {
                const aText = Object.entries(s.assumptions)
                  .slice(0, 4)
                  .map(([k, v]) => `${k}: ${String(v)}`)
                  .join(' · ');
                return (
                  <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-[#1B2633]">
                    <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-[#F4F7FB]">{s.scenarioName}</td>
                    <td className="px-4 py-2.5 text-[10.5px] font-semibold text-cyan-600 dark:text-[#28C7D9]">{s.scenarioType}</td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-[#A6B1BF]">{s.companyName}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums">{formatCompactNumber(s.endingCash, cur)}</td>
                    <td className={`px-4 py-2.5 text-right font-mono tabular-nums ${s.liquidityGap >= 0 ? 'text-emerald-600 dark:text-[#35C78A]' : 'text-rose-600 dark:text-[#F06470]'}`}>
                      {formatCompactNumber(s.liquidityGap, cur)}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">
                      {s.runwayStatus === 'CASH_GENERATING' ? 'Cash Gen' : s.runwayMonths !== null ? `${s.runwayMonths} bln` : 'N/A'}
                    </td>
                    <td className="max-w-xs truncate px-4 py-2.5 text-[11px] text-slate-500 dark:text-[#8C9AB0]">
                      {aText || 'Default driver'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

// ========================= #10 STRESS TESTING DASHBOARD =========================
const STRESS_TYPES = [
  'REVENUE_DECLINE',
  'COLLECTION_DELAY',
  'CUSTOMER_DEFAULT',
  'OP_COST_INCREASE',
  'INTEREST_RATE_HIKE',
  'FX_DEPRECIATION',
  'COMMODITY_PRICE_SHOCK',
  'COMBINED_STRESS',
] as const;

export const StressTestingVisual: React.FC<CommonProps> = ({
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
  onRefreshBundle,
  token,
}) => {
  const p = getChartPalette(isDark);
  const cur = bundle?.filters.reportingCurrency || 'IDR';
  const runs = bundle?.stressTests || [];

  const [stressType, setStressType] = useState<(typeof STRESS_TYPES)[number]>('COMBINED_STRESS');
  const [revDecline, setRevDecline] = useState('20');
  const [costInc, setCostInc] = useState('10');
  const [fxDep, setFxDep] = useState('12');
  const [rateBps, setRateBps] = useState('150');
  const [running, setRunning] = useState(false);
  const [runMsg, setRunMsg] = useState<string | null>(null);

  const runShock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle?.filters.tenantId || !bundle?.filters.companyIds[0]) return;
    setRunning(true);
    setRunMsg(null);
    try {
      await apiFetch('/api/phase3/stress-tests/run', {
        method: 'POST',
        token,
        body: {
          tenantId: bundle.filters.tenantId,
          companyId: bundle.filters.companyIds[0],
          currencyCode: cur,
          stressType,
          scenarioName: `${stressType.replace(/_/g, ' ')} (${new Date().toISOString().slice(0, 10)})`,
          revenueDeclinePct: revDecline,
          opCostIncreasePct: costInc,
          fxDepreciationPct: fxDep,
          interestRateHikeBps: rateBps,
          collectionDelayDays: 25,
          commodityShockPct: '15',
        },
      });
      setRunMsg('Simulasi stress test selesai & tersimpan ke database.');
      if (onRefreshBundle) await onRefreshBundle();
    } catch (err) {
      setRunMsg(err instanceof Error ? err.message : 'Gagal menjalankan stress test.');
    } finally {
      setRunning(false);
    }
  };

  const worstRun = useMemo(() => {
    if (!runs.length) return null;
    return [...runs].sort((a, b) => a.cashImpact - b.cashImpact)[0];
  }, [runs]);

  const severityScore = (sev: string) =>
    sev === 'CRITICAL' ? 95 : sev === 'HIGH' ? 75 : sev === 'MODERATE' ? 45 : 20;

  const severityMatrix = useMemo(() => {
    const x = ['Severity Index', 'Abs Impact %'];
    const y = runs.slice(0, 8).map((r) => r.scenarioName);
    const data: Array<[number, number, number]> = [];
    runs.slice(0, 8).forEach((r, yi) => {
      data.push([0, yi, severityScore(r.severity)]);
      const pct = r.baselineCash > 0 ? Math.min(100, (Math.abs(r.cashImpact) / r.baselineCash) * 100) : 0;
      data.push([1, yi, Number(pct.toFixed(1))]);
    });
    return { x, y, data };
  }, [runs]);

  const waterfallSteps = useMemo(() => {
    if (!worstRun) return [];
    return [
      { label: 'Baseline Cash', value: worstRun.baselineCash, isTotal: true },
      { label: 'Shock Likuiditas', value: worstRun.cashImpact },
      { label: 'Stressed Cash', value: worstRun.stressedCash, isTotal: true },
    ];
  }, [worstRun]);

  return (
    <div className="space-y-5">
      <DashboardHeaderBar
        title="Stress Testing Dashboard"
        subtitle="Uji ketahanan likuiditas terhadap shock pendapatan, biaya, bunga, kurs, komoditas & gagal bayar"
        generatedAt={bundle?.generatedAt}
        metaLine={`${tenantName} · ${scopeLabel} · ${cur} · ${runs.length} simulasi tersimpan`}
        isFavorite={isFavorite}
        onToggleFavorite={onToggleFavorite}
        operationalLabel="Risk Register & EWS"
        onOpenOperational={onOpenOperational}
        exportConfig={{
          meta: {
            dashboardTitle: 'Stress Testing Dashboard',
            tenantName,
            scopeLabel,
            currency: cur,
            dateRange: 'Riwayat Simulasi Terkini',
            mode: dataMode,
            excludeIntercompany: bundle?.filters.excludeIntercompany ?? true,
            generatedAt: bundle?.generatedAt || new Date().toISOString(),
            sourceNote: 'CTMS Phase 3 Stress Testing Engine',
          },
          columns: ['Skenario', 'Tipe Shock', 'Entitas', `Baseline Cash (${cur})`, `Stressed Cash (${cur})`, `Dampak Kas (${cur})`, 'Severity', 'Tanggal'],
          rows: runs.map((r) => [r.scenarioName, r.stressType, r.companyName, r.baselineCash, r.stressedCash, r.cashImpact, r.severity, r.createdAt.slice(0, 10)]),
          filePrefix: 'ctms_stress_testing',
        }}
      />

      {/* Interactive Live Shock Runner */}
      <form
        onSubmit={runShock}
        className="grid grid-cols-1 gap-3 rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27] md:grid-cols-6 md:items-end print:hidden"
      >
        <div className="md:col-span-2">
          <label className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#A6B1BF]">
            Tipe Shock Stress Test
          </label>
          <select
            value={stressType}
            onChange={(e) => setStressType(e.target.value as (typeof STRESS_TYPES)[number])}
            className="w-full rounded-lg border border-[#DCE3EC] bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#293544] dark:bg-[#111821] dark:text-[#F4F7FB]"
          >
            {STRESS_TYPES.map((st) => (
              <option key={st} value={st}>
                {st.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#A6B1BF]">
            Turun Revenue (%)
          </label>
          <input
            type="number"
            min="0"
            max="90"
            value={revDecline}
            onChange={(e) => setRevDecline(e.target.value)}
            className="w-full rounded-lg border border-[#DCE3EC] bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-[#293544] dark:bg-[#111821] dark:text-[#F4F7FB]"
          />
        </div>
        <div>
          <label className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#A6B1BF]">
            Naik Biaya (%)
          </label>
          <input
            type="number"
            min="0"
            max="100"
            value={costInc}
            onChange={(e) => setCostInc(e.target.value)}
            className="w-full rounded-lg border border-[#DCE3EC] bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-[#293544] dark:bg-[#111821] dark:text-[#F4F7FB]"
          />
        </div>
        <div>
          <label className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#A6B1BF]">
            FX Shock (%) · Bps
          </label>
          <div className="flex gap-1.5">
            <input
              type="number"
              min="0"
              max="80"
              value={fxDep}
              onChange={(e) => setFxDep(e.target.value)}
              title="Depresiasi FX (%)"
              className="w-1/2 rounded-lg border border-[#DCE3EC] bg-slate-50 px-2 py-1.5 font-mono text-xs text-slate-900 dark:border-[#293544] dark:bg-[#111821] dark:text-[#F4F7FB]"
            />
            <input
              type="number"
              min="0"
              max="1000"
              value={rateBps}
              onChange={(e) => setRateBps(e.target.value)}
              title="Kenaikan suku bunga (bps)"
              className="w-1/2 rounded-lg border border-[#DCE3EC] bg-slate-50 px-2 py-1.5 font-mono text-xs text-slate-900 dark:border-[#293544] dark:bg-[#111821] dark:text-[#F4F7FB]"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={running || !bundle?.filters.companyIds[0]}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#28C7D9] px-3 py-2 text-xs font-semibold text-[#0B0F14] transition hover:brightness-110 disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" />
          {running ? 'Menghitung...' : 'Jalankan Shock'}
        </button>
        {runMsg && (
          <p className="text-[11px] font-medium text-cyan-600 dark:text-[#28C7D9] md:col-span-6">{runMsg}</p>
        )}
      </form>

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <ExecKpiCard
          label="Baseline Cash"
          value={worstRun ? formatCompactNumber(worstRun.baselineCash, cur) : 'N/A'}
          tone="info"
          isDark={isDark}
        />
        <ExecKpiCard
          label="Worst-Case Stressed Cash"
          value={worstRun ? formatCompactNumber(worstRun.stressedCash, cur) : 'N/A'}
          secondary={worstRun?.scenarioName}
          tone="warning"
          dataTag="Simulasi"
          isDark={isDark}
        />
        <ExecKpiCard
          label="Dampak Likuiditas Terberat"
          value={worstRun ? formatCompactNumber(worstRun.cashImpact, cur) : 'N/A'}
          delta={worstRun?.severity}
          tone="negative"
          dataTag="Simulasi"
          isDark={isDark}
        />
        <ExecKpiCard
          label="Total Simulasi Kritis/Tinggi"
          value={`${runs.filter((r) => r.severity === 'CRITICAL' || r.severity === 'HIGH').length} / ${runs.length}`}
          tone={runs.some((r) => r.severity === 'CRITICAL') ? 'negative' : 'warning'}
          isDark={isDark}
        />
      </div>

      {/* 7 ECharts Charts */}
      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-12 lg:col-span-7">
          <FinancialBarChart
            title="Baseline vs Stressed Cash (Grouped)"
            subtitle="Perbandingan saldo kas sebelum dan sesudah guncangan"
            categories={runs.slice(0, 8).map((r) => r.scenarioName)}
            series={[
              { name: 'Baseline Cash', data: runs.slice(0, 8).map((r) => r.baselineCash), color: p.blue },
              { name: 'Stressed Cash', data: runs.slice(0, 8).map((r) => r.stressedCash), color: p.red },
            ]}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Simulasi"
          />
        </div>
        <div className="col-span-12 lg:col-span-5">
          <FinancialWaterfallChart
            title={`Stress Waterfall: ${worstRun?.scenarioName || 'Terberat'}`}
            subtitle="Jembatan penggerusan kas pada skenario terberat"
            steps={waterfallSteps}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Simulasi"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialHeatmap
            title="Heatmap Tingkat Keparahan Risiko (Severity)"
            subtitle="Skor keparahan (0–100) vs persentase dampak terhadap kas"
            xLabels={severityMatrix.x}
            yLabels={severityMatrix.y}
            data={severityMatrix.data}
            unit="%"
            colorScale="risk"
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Simulasi"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialBarChart
            title="Dampak Kas per Simulasi (Diverging)"
            subtitle="Besarnya penurunan atau perubahan likuiditas"
            categories={runs.slice(0, 8).map((r) => r.stressType.replace(/_/g, ' '))}
            series={[{ name: 'Cash Impact', data: runs.slice(0, 8).map((r) => r.cashImpact) }]}
            currency={cur}
            diverging
            horizontal
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Simulasi"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialLineChart
            title="Dampak Cash Runway (Bulan)"
            subtitle="Perbandingan estimasi ketahanan kas baseline vs stress"
            categories={runs.slice(0, 8).map((r) => r.scenarioName)}
            series={[
              { name: 'Baseline Runway', data: runs.slice(0, 8).map((r) => r.baselineRunwayMonths), color: p.green },
              { name: 'Stressed Runway', data: runs.slice(0, 8).map((r) => r.stressedRunwayMonths), color: p.orange, dashed: true },
            ]}
            unit="bln"
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Simulasi"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialTreemap
            title="Distribusi Eksposur Dampak Shock (Treemap)"
            subtitle="Proporsi absolut dampak kas lintas jenis stress test"
            items={runs
              .filter((r) => Math.abs(r.cashImpact) > 0)
              .slice(0, 10)
              .map((r) => ({ name: r.scenarioName, value: Math.abs(r.cashImpact) }))}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Simulasi"
          />
        </div>
      </div>
    </div>
  );
};

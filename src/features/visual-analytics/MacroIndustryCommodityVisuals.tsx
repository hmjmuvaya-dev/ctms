import React, { useMemo, useState } from 'react';
import { Play } from 'lucide-react';
import {
  FinancialBarChart,
  FinancialDonutChart,
  FinancialHeatmap,
  FinancialLineChart,
  FinancialRadarChart,
  FinancialScatterChart,
  FinancialTimeline,
  FinancialTornadoChart,
  FinancialTreemap,
  FinancialWaterfallChart,
} from '../../components/charts/FinancialCharts';
import { apiFetch } from '../../lib/apiClient';
import { formatCompactNumber, getChartPalette } from '../../lib/charts/chartTheme';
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

// ========================= #11 MACRO INTELLIGENCE DASHBOARD =========================
export const MacroIntelligenceVisual: React.FC<CommonProps> = ({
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
  const indicators = bundle?.macro.indicators || [];
  const observations = bundle?.macro.observations || [];
  const news = bundle?.macro.news || [];
  const assessments = bundle?.macro.assessments || [];

  const seriesByCode = useMemo(() => {
    const m = new Map<string, Array<{ date: string; value: number }>>();
    for (const o of observations) {
      const code = String(o.indicator_code || o.code || '');
      const date = String(o.observation_date || o.observed_at || '').slice(0, 10);
      const val = Number(o.value_decimal ?? o.value ?? 0);
      if (!code || !date || !Number.isFinite(val)) continue;
      const arr = m.get(code) || [];
      arr.push({ date, value: val });
      m.set(code, arr);
    }
    for (const [k, arr] of m.entries()) {
      m.set(k, arr.sort((a, b) => a.date.localeCompare(b.date)));
    }
    return m;
  }, [observations]);

  const codes = Array.from(seriesByCode.keys());
  const fxCode = codes.find((c) => /USD|FX|IDR/i.test(c)) || codes[0] || '';
  const rateCode = codes.find((c) => /RATE|BI|FED|SOFR|BUNG/i.test(c)) || codes[1] || '';
  const inflCode = codes.find((c) => /INF|CPI/i.test(c)) || codes[2] || '';
  const commCode = codes.find((c) => /OIL|COAL|GOLD|CPO|BRENT|NICKEL/i.test(c)) || codes[3] || '';

  const latestOf = (code: string) => {
    const arr = seriesByCode.get(code) || [];
    return arr.length ? arr[arr.length - 1] : null;
  };

  const heatmap = useMemo(() => {
    const x = ['Impact Score', 'Confidence'];
    const y = assessments.slice(0, 8).map((a) => String(a.headline || a.indicator_code || a.channel || 'Faktor Makro').slice(0, 28));
    const data: Array<[number, number, number]> = [];
    assessments.slice(0, 8).forEach((a, yi) => {
      data.push([0, yi, Number(a.impact_score ?? 0)]);
      data.push([1, yi, Number(a.confidence_score ?? 70)]);
    });
    return { x, y, data };
  }, [assessments]);

  const topImpacts = useMemo(
    () =>
      [...assessments]
        .sort((a, b) => Number(b.impact_score ?? 0) - Number(a.impact_score ?? 0))
        .slice(0, 8),
    [assessments]
  );

  return (
    <div className="space-y-5">
      <DashboardHeaderBar
        title="Macro Intelligence Dashboard"
        subtitle="Pemantauan indikator ekonomi makro, kurs, suku bunga, inflasi & berita pasar dengan label klasifikasi data eksplisit"
        generatedAt={bundle?.generatedAt}
        metaLine={`${tenantName} · ${scopeLabel} · ${indicators.length} indikator · ${news.length} berita`}
        isFavorite={isFavorite}
        onToggleFavorite={onToggleFavorite}
        operationalLabel="Kelola Macro Feed & AI Advisor"
        onOpenOperational={onOpenOperational}
        exportConfig={{
          meta: {
            dashboardTitle: 'Macro Intelligence Dashboard',
            tenantName,
            scopeLabel,
            currency: cur,
            dateRange: 'Observasi Terbaru',
            mode: dataMode,
            excludeIntercompany: bundle?.filters.excludeIntercompany ?? true,
            generatedAt: bundle?.generatedAt || new Date().toISOString(),
            sourceNote: 'CTMS Macro Feed Observations & Risk Assessments (Data Pasar / Interpretasi AI)',
          },
          columns: ['Indikator / Berita', 'Skor Dampak (/100)', 'Arah', 'Klasifikasi Data', 'Ringkasan'],
          rows: assessments.map((a) => [
            String(a.headline || a.indicator_code || '-'),
            Number(a.impact_score ?? 0),
            String(a.direction || a.sentiment || 'NEUTRAL'),
            'Data Pasar / Interpretasi',
            String(a.rationale || a.summary || ''),
          ]),
          filePrefix: 'ctms_macro_intelligence',
        }}
      />

      {/* Explicit Data Source Legend */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-slate-500 dark:text-[#A6B1BF]">
        <span className="font-semibold text-emerald-600 dark:text-[#35C78A]">· Data Aktual:</span>
        <span>Ledger internal CTMS</span>
        <span className="font-semibold text-cyan-600 dark:text-[#28C7D9]">· Data Pasar:</span>
        <span>Observasi feed makro & FX</span>
        <span className="font-semibold text-blue-600 dark:text-[#438DFF]">· Proyeksi:</span>
        <span>Model forecast / konsensus</span>
        <span className="font-semibold text-violet-600 dark:text-[#9874F5]">· Interpretasi AI:</span>
        <span>Analisis naratif dampak</span>
      </div>

      {/* 7 KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        <ExecKpiCard label="Macro Risk Score" value={`${(bundle?.macro.riskScore ?? 0).toFixed(0)}/100`} tone={(bundle?.macro.riskScore ?? 0) >= 70 ? 'warning' : 'info'} dataTag="Data Pasar" isDark={isDark} />
        <ExecKpiCard label={fxCode || 'Kurs FX'} value={latestOf(fxCode) ? latestOf(fxCode)!.value.toLocaleString('id-ID') : 'N/A'} secondary={latestOf(fxCode)?.date} sparkline={(seriesByCode.get(fxCode) || []).map((s) => s.value)} dataTag="Data Pasar" isDark={isDark} />
        <ExecKpiCard label={rateCode || 'Suku Bunga'} value={latestOf(rateCode) ? `${latestOf(rateCode)!.value.toFixed(2)}%` : 'N/A'} secondary={latestOf(rateCode)?.date} sparkline={(seriesByCode.get(rateCode) || []).map((s) => s.value)} dataTag="Data Pasar" isDark={isDark} />
        <ExecKpiCard label={inflCode || 'Inflasi'} value={latestOf(inflCode) ? `${latestOf(inflCode)!.value.toFixed(2)}%` : 'N/A'} secondary={latestOf(inflCode)?.date} sparkline={(seriesByCode.get(inflCode) || []).map((s) => s.value)} dataTag="Data Pasar" isDark={isDark} />
        <ExecKpiCard label={commCode || 'Komoditas'} value={latestOf(commCode) ? latestOf(commCode)!.value.toLocaleString('id-ID') : 'N/A'} secondary={latestOf(commCode)?.date} dataTag="Data Pasar" isDark={isDark} />
        <ExecKpiCard label="Indikator Aktif" value={`${indicators.length}`} secondary={`${observations.length} observasi`} tone="info" isDark={isDark} />
        <ExecKpiCard label="Berita & Assessment" value={`${news.length}`} secondary={`${assessments.length} skor dampak`} tone="neutral" dataTag="Interpretasi AI" isDark={isDark} />
      </div>

      {/* Macro Charts */}
      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-12 lg:col-span-6">
          <FinancialLineChart
            title={`Tren Kurs / FX (${fxCode || 'FX'})`}
            subtitle="Observasi historis kurs pasar"
            categories={(seriesByCode.get(fxCode) || []).map((s) => s.date)}
            series={[{ name: fxCode || 'FX', data: (seriesByCode.get(fxCode) || []).map((s) => s.value), color: p.cyan, area: true }]}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Pasar"
            sourceLabel="Macro Feed Observations"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialLineChart
            title={`Tren Suku Bunga & Inflasi`}
            subtitle={`${rateCode || 'Rate'} vs ${inflCode || 'CPI'}`}
            categories={(seriesByCode.get(rateCode) || seriesByCode.get(inflCode) || []).map((s) => s.date)}
            series={[
              ...(rateCode ? [{ name: rateCode, data: (seriesByCode.get(rateCode) || []).map((s) => s.value), color: p.orange }] : []),
              ...(inflCode ? [{ name: inflCode, data: (seriesByCode.get(inflCode) || []).map((s) => s.value), color: p.yellow, dashed: true }] : []),
            ]}
            unit="%"
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Pasar"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialLineChart
            title={`Tren Indeks Komoditas (${commCode || 'Commodity'})`}
            subtitle="Pergerakan harga komoditas global"
            categories={(seriesByCode.get(commCode) || []).map((s) => s.date)}
            series={[{ name: commCode || 'Komoditas', data: (seriesByCode.get(commCode) || []).map((s) => s.value), color: p.teal, area: true }]}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Pasar"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialBarChart
            title="Peringkat Dampak Makro Terhadap Perusahaan"
            subtitle="Skor dampak 0–100 dari hasil evaluasi risiko makro"
            categories={topImpacts.map((a) => String(a.headline || a.indicator_code || 'Event').slice(0, 32))}
            series={[{ name: 'Impact Score', data: topImpacts.map((a) => Number(a.impact_score ?? 0)), color: p.purple }]}
            horizontal
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Interpretasi AI"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialHeatmap
            title="Heatmap Risiko Makro (Impact × Confidence)"
            subtitle="Evaluasi prioritas mitigasi risiko eksternal"
            xLabels={heatmap.x}
            yLabels={heatmap.y}
            data={heatmap.data}
            colorScale="risk"
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Interpretasi AI"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialTimeline
            title="Timeline Berita & Sentimen Pasar"
            subtitle="Skor relevansi/dampak berita makro"
            items={news.slice(0, 14).map((n) => ({
              label: String(n.title || n.headline || 'Berita Makro'),
              date: String(n.published_at || n.created_at || '').slice(0, 10),
              value: Math.abs(Number(n.impact_score ?? n.relevance_score ?? 50)),
              category: String(n.sentiment || 'NEUTRAL'),
              color:
                String(n.sentiment).toUpperCase() === 'NEGATIVE'
                  ? p.red
                  : String(n.sentiment).toUpperCase() === 'POSITIVE'
                  ? p.green
                  : p.cyan,
            }))}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Pasar"
          />
        </div>
      </div>

      {/* News Feed */}
      <section className="rounded-xl border border-[#DCE3EC] bg-white dark:border-[#293544] dark:bg-[#151D27]">
        <div className="border-b border-[#DCE3EC]/70 px-4 py-3 dark:border-[#293544]/80">
          <h3 className="font-display text-[13.5px] font-semibold text-slate-900 dark:text-[#F4F7FB]">
            Umpan Berita Ekonomi Makro ({news.length})
          </h3>
        </div>
        <div className="divide-y divide-[#DCE3EC]/70 dark:divide-[#293544]/70">
          {news.slice(0, 10).map((n, i) => (
            <div key={String(n.id || i)} className="flex items-start justify-between gap-4 px-4 py-3 text-xs">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#8C9AB0]">
                  <span className="text-cyan-600 dark:text-[#28C7D9]">Data Pasar</span>
                  {' · '}
                  {String(n.source || 'Macro Feed')}
                  {' · '}
                  {String(n.sentiment || 'NEUTRAL')}
                </p>
                <p className="mt-0.5 font-semibold text-slate-900 dark:text-[#F4F7FB]">
                  {String(n.title || n.headline || 'Berita Makro')}
                </p>
                {Boolean(n.summary) && (
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#A6B1BF]">{String(n.summary)}</p>
                )}
              </div>
              <span className="shrink-0 font-mono text-[10.5px] text-slate-500 dark:text-[#8C9AB0]">
                {String(n.published_at || n.created_at || '').slice(0, 10)}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

// ========================= #12 INDUSTRY INTELLIGENCE DASHBOARD =========================
export const IndustryIntelligenceVisual: React.FC<CommonProps> = ({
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
  const ind = bundle?.industry as Record<string, unknown> | null;
  const profile = (ind?.profile || ind?.template || ind?.industry || null) as Record<string, unknown> | null;
  const metrics = ((ind?.metrics || ind?.kpis || ind?.calculatedIndicators || []) as Array<Record<string, unknown>>);
  const drivers = ((ind?.drivers || ind?.costDrivers || ind?.keyDrivers || []) as Array<Record<string, unknown>>);
  const templates = ((ind?.availableTemplates || ind?.allTemplates || []) as Array<Record<string, unknown>>);
  const trend = bundle?.ratioTrend || [];

  const activeCompany = bundle?.meta.companies.find((c) => c.id === bundle.filters.companyIds[0]) || bundle?.meta.companies[0];
  const industryCode = String(profile?.code || profile?.industry_code || activeCompany?.industryCode || 'GENERAL');
  const industryName = String(profile?.name || profile?.industry_name || industryCode.replace(/_/g, ' '));

  const entityByIndustry = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of bundle?.cashPosition.byEntity || []) {
      const k = e.industry || 'GENERAL';
      m.set(k, (m.get(k) || 0) + e.balance);
    }
    return Array.from(m.entries()).map(([name, value]) => ({ name, value: Number(value.toFixed(2)) }));
  }, [bundle]);

  const numericMetrics = metrics
    .map((m) => ({
      name: String(m.label || m.name || m.metric_name || m.code || 'KPI'),
      value: Number(m.value ?? m.value_decimal ?? 0),
      unit: String(m.unit || ''),
      formula: String(m.formula || ''),
    }))
    .filter((m) => Number.isFinite(m.value));

  return (
    <div className="space-y-5">
      <DashboardHeaderBar
        title={`Industry Intelligence — ${industryName}`}
        subtitle="Indikator & visualisasi adaptif berdasarkan template sektor industri perusahaan aktif (mendukung 19 sektor industri)"
        generatedAt={bundle?.generatedAt}
        metaLine={`${tenantName} · ${scopeLabel} · Sektor ${industryCode} · ${templates.length || 19} template tersedia`}
        isFavorite={isFavorite}
        onToggleFavorite={onToggleFavorite}
        operationalLabel="Atur Template 19 Industri"
        onOpenOperational={onOpenOperational}
        exportConfig={{
          meta: {
            dashboardTitle: `Industry Intelligence (${industryName})`,
            tenantName,
            scopeLabel,
            currency: cur,
            dateRange: 'Periode Terkini',
            mode: dataMode,
            excludeIntercompany: bundle?.filters.excludeIntercompany ?? true,
            generatedAt: bundle?.generatedAt || new Date().toISOString(),
            sourceNote: `CTMS Industry Intelligence Engine (${industryCode})`,
          },
          columns: ['Sektor', 'Indikator / Driver', 'Nilai', 'Satuan', 'Rumus'],
          rows: numericMetrics.map((m) => [industryCode, m.name, m.value, m.unit, m.formula]),
          filePrefix: `ctms_industry_${industryCode.toLowerCase()}`,
        }}
      />

      {/* Adaptive Industry KPIs */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <ExecKpiCard label="Sektor Aktif" value={industryCode} secondary={industryName} tone="info" isDark={isDark} />
        <ExecKpiCard label="Entitas Terpetakan" value={`${bundle?.meta.companies.length ?? 0}`} secondary={`${entityByIndustry.length} sektor unik`} tone="neutral" isDark={isDark} />
        <ExecKpiCard label="Indikator Industri" value={`${numericMetrics.length}`} secondary="Terhitung adaptif" tone="positive" isDark={isDark} />
        <ExecKpiCard label="Driver Sektor" value={`${drivers.length}`} secondary="Driver operasional & biaya" tone="info" isDark={isDark} />
        {numericMetrics.slice(0, 4).map((m) => (
          <ExecKpiCard
            key={m.name}
            label={m.name}
            value={`${m.value.toLocaleString('id-ID', { maximumFractionDigits: 2 })}${m.unit ? ` ${m.unit}` : ''}`}
            formula={m.formula || undefined}
            dataTag="Aktual"
            isDark={isDark}
          />
        ))}
      </div>

      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-12 lg:col-span-6">
          <FinancialTreemap
            title="Distribusi Kas Grup per Sektor Industri"
            subtitle="Eksposur likuiditas konsolidasi lintas sektor"
            items={entityByIndustry}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialBarChart
            title={`Performa Indikator Sektor ${industryCode}`}
            subtitle="Metrik adaptif yang aktif untuk entitas terpilih"
            categories={numericMetrics.slice(0, 8).map((m) => m.name)}
            series={[{ name: 'Nilai', data: numericMetrics.slice(0, 8).map((m) => m.value), color: p.cyan }]}
            horizontal
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            emptyMessage="Tambahkan input driver industri di modul Industry Templates untuk mengisi grafik adaptif ini."
          />
        </div>
        <div className="col-span-12 lg:col-span-7">
          <FinancialLineChart
            title="Tren Revenue, EBITDA & Net Income Sektor"
            subtitle="Kinerja profitabilitas aktual entitas dalam cakupan"
            categories={trend.map((t) => t.period)}
            series={[
              { name: 'Revenue', data: trend.map((t) => t.revenue), color: p.blue },
              { name: 'EBITDA', data: trend.map((t) => t.ebitda), color: p.cyan },
              { name: 'Net Income', data: trend.map((t) => t.netIncome), color: p.green },
            ]}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
          />
        </div>
        <div className="col-span-12 lg:col-span-5">
          <FinancialRadarChart
            title="Profil Efisiensi & Margin Sektor"
            subtitle="Gross · Operating · Net Margin vs Current Ratio"
            indicators={[
              { name: 'Gross Margin %', max: 80 },
              { name: 'Operating %', max: 60 },
              { name: 'Net Margin %', max: 50 },
              { name: 'Current Ratio x10', max: 40 },
            ]}
            series={
              trend.length
                ? [
                    {
                      name: industryCode,
                      values: [
                        Math.max(0, Math.min(80, trend[trend.length - 1].grossMarginPct ?? 0)),
                        Math.max(0, Math.min(60, trend[trend.length - 1].operatingMarginPct ?? 0)),
                        Math.max(0, Math.min(50, trend[trend.length - 1].netMarginPct ?? 0)),
                        Math.max(0, Math.min(40, (trend[trend.length - 1].currentRatio ?? 0) * 10)),
                      ],
                      color: p.teal,
                    },
                  ]
                : []
            }
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
          />
        </div>
      </div>

      {/* Industry Drivers List */}
      {drivers.length > 0 && (
        <section className="rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
          <h3 className="font-display text-[13.5px] font-semibold text-slate-900 dark:text-[#F4F7FB]">
            Driver Operasional & Risiko Khas Sektor {industryName}
          </h3>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {drivers.slice(0, 12).map((d, i) => (
              <div
                key={String(d.id || d.code || i)}
                className="rounded-lg border border-[#DCE3EC] bg-slate-50/70 p-3 text-xs dark:border-[#293544] dark:bg-[#111821]"
              >
                <p className="font-semibold text-slate-900 dark:text-[#F4F7FB]">
                  {String(d.name || d.label || d.driver_name || d.code || 'Driver')}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#A6B1BF]">
                  {String(d.description || d.impact_channel || d.category || 'Driver utama arus kas & margin')}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

// ========================= #13 COMMODITY EXPOSURE DASHBOARD =========================
export const CommodityExposureVisual: React.FC<CommonProps> = ({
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
  const comm = bundle?.commodity as Record<string, unknown> | null;
  const exposures = ((comm?.exposures || comm?.items || comm?.summaryByCommodity || []) as Array<Record<string, unknown>>);
  const contracts = ((comm?.contracts || []) as Array<Record<string, unknown>>);
  const prices = ((comm?.prices || comm?.priceHistory || comm?.priceSeries || []) as Array<Record<string, unknown>>);

  const normalized = useMemo(
    () =>
      exposures.map((e) => {
        const buy = Number(e.purchaseValue ?? e.purchase_value_decimal ?? e.buyExposure ?? e.cost_exposure_decimal ?? 0);
        const sell = Number(e.salesValue ?? e.sales_value_decimal ?? e.sellExposure ?? e.revenue_exposure_decimal ?? 0);
        const net = Number(e.netExposure ?? e.net_exposure_decimal ?? sell - buy);
        const hedged = Number(e.hedgedValue ?? e.hedged_amount_decimal ?? 0);
        const vol = Number(e.volume ?? e.net_volume_decimal ?? e.quantity_decimal ?? 0);
        const unit = String(e.unit || e.unit_code || 'MT');
        const name = String(e.commodityName || e.commodity_name || e.commodity_code || e.name || 'Komoditas');
        const spot = Number(e.spotPrice ?? e.latest_price_decimal ?? e.reference_price_decimal ?? 0);
        return { name, buy, sell, net, hedged, vol, unit, spot, gross: Math.abs(buy) + Math.abs(sell) || Math.abs(net) };
      }),
    [exposures]
  );

  const totalBuy = normalized.reduce((a, n) => a + n.buy, 0);
  const totalSell = normalized.reduce((a, n) => a + n.sell, 0);
  const totalNet = normalized.reduce((a, n) => a + n.net, 0);
  const totalHedged = normalized.reduce((a, n) => a + n.hedged, 0);
  const totalGross = normalized.reduce((a, n) => a + n.gross, 0);
  const hedgeRatio = totalGross > 0 ? (totalHedged / totalGross) * 100 : 0;

  const priceTrend = useMemo(() => {
    const sorted = [...prices].sort((a, b) =>
      String(a.price_date || a.date || '').localeCompare(String(b.price_date || b.date || ''))
    );
    return {
      dates: sorted.map((pr) => String(pr.price_date || pr.date || '').slice(0, 10)),
      values: sorted.map((pr) => Number(pr.price_decimal ?? pr.price ?? 0)),
      label: String(sorted[0]?.commodity_code || sorted[0]?.commodity_name || 'Harga Spot'),
    };
  }, [prices]);

  // Price sensitivity simulation curve (-20% to +20%) directly from actual net exposure
  const shockSteps = ['-20%', '-10%', '-5%', '0%', '+5%', '+10%', '+20%'];
  const shockMult = [-0.2, -0.1, -0.05, 0, 0.05, 0.1, 0.2];

  return (
    <div className="space-y-5">
      <DashboardHeaderBar
        title="Commodity Exposure Dashboard"
        subtitle="Eksposur pembelian vs penjualan komoditas, rasio hedging, tren harga pasar & jadwal jatuh tempo kontrak"
        generatedAt={bundle?.generatedAt}
        metaLine={`${tenantName} · ${scopeLabel} · ${cur} · ${normalized.length} komoditas · ${contracts.length} kontrak`}
        isFavorite={isFavorite}
        onToggleFavorite={onToggleFavorite}
        operationalLabel="Kelola Eksposur & Kontrak"
        onOpenOperational={onOpenOperational}
        exportConfig={{
          meta: {
            dashboardTitle: 'Commodity Exposure Dashboard',
            tenantName,
            scopeLabel,
            currency: cur,
            dateRange: 'Posisi Terkini',
            mode: dataMode,
            excludeIntercompany: bundle?.filters.excludeIntercompany ?? true,
            generatedAt: bundle?.generatedAt || new Date().toISOString(),
            sourceNote: 'CTMS Commodity Exposure & Contract Register',
          },
          columns: ['Komoditas', 'Volume', 'Satuan', `Pembelian (${cur})`, `Penjualan (${cur})`, `Net Exposure (${cur})`, `Hedged (${cur})`],
          rows: normalized.map((n) => [n.name, n.vol, n.unit, n.buy, n.sell, n.net, n.hedged]),
          filePrefix: 'ctms_commodity_exposure',
        }}
      />

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <ExecKpiCard label="Gross Exposure" value={formatCompactNumber(totalGross, cur)} secondary={`${normalized.length} komoditas`} tone="info" isDark={isDark} />
        <ExecKpiCard label="Pembelian (Cost)" value={formatCompactNumber(totalBuy, cur)} tone="warning" isDark={isDark} />
        <ExecKpiCard label="Penjualan (Revenue)" value={formatCompactNumber(totalSell, cur)} tone="positive" isDark={isDark} />
        <ExecKpiCard label="Net Exposure" value={formatCompactNumber(totalNet, cur)} tone={totalNet >= 0 ? 'positive' : 'negative'} isDark={isDark} />
        <ExecKpiCard label="Nilai Lindung Nilai" value={formatCompactNumber(totalHedged, cur)} secondary={`Hedge ratio: ${hedgeRatio.toFixed(1)}%`} tone="info" isDark={isDark} />
        <ExecKpiCard label="Kontrak Aktif" value={`${contracts.length}`} secondary="Fisik & derivatif" tone="neutral" isDark={isDark} />
      </div>

      {/* 7 ECharts Charts */}
      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-12 lg:col-span-6">
          <FinancialLineChart
            title={`Tren Harga Komoditas (${priceTrend.label})`}
            subtitle="Data harga pasar historis"
            categories={priceTrend.dates}
            series={[{ name: priceTrend.label, data: priceTrend.values, color: p.yellow, area: true }]}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Pasar"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialTreemap
            title="Distribusi Eksposur Komoditas (Treemap)"
            subtitle="Proporsi nilai eksposur kotor per komoditas"
            items={normalized.map((n) => ({ name: `${n.name} (${n.unit})`, value: n.gross }))}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialBarChart
            title="Pembelian vs Penjualan Komoditas (Diverging)"
            subtitle="Positif = penjualan · Negatif = pembelian/biaya"
            categories={normalized.map((n) => n.name)}
            series={[
              { name: 'Penjualan', data: normalized.map((n) => n.sell), color: p.green },
              { name: 'Pembelian', data: normalized.map((n) => -Math.abs(n.buy)), color: p.red },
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
            title="Kurva Sensitivitas Harga (−20% s/d +20%)"
            subtitle="Dampak perubahan harga terhadap net exposure unhedged"
            categories={shockSteps}
            series={
              totalGross > 0
                ? [
                    {
                      name: 'Dampak Net Unhedged',
                      data: shockMult.map((m) => Number(((totalNet - totalHedged * Math.sign(totalNet || 1)) * m).toFixed(2))),
                      color: p.cyan,
                    },
                  ]
                : []
            }
            currency={cur}
            referenceLine={{ value: 0, label: 'Titik Netral', color: p.yellow }}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Simulasi"
          />
        </div>
        <div className="col-span-12 lg:col-span-4">
          <FinancialDonutChart
            title="Cakupan Lindung Nilai (Hedged vs Unhedged)"
            subtitle="Proporsi eksposur terlindungi"
            items={
              totalGross > 0
                ? [
                    { name: 'Hedged', value: totalHedged, color: p.green },
                    { name: 'Unhedged', value: Math.max(0, totalGross - totalHedged), color: p.orange },
                  ]
                : []
            }
            currency={cur}
            centerLabel="Gross"
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
          />
        </div>
        <div className="col-span-12 lg:col-span-4">
          <FinancialScatterChart
            title="Korelasi Volume vs Net Exposure"
            subtitle="Ukuran gelembung = nilai eksposur kotor"
            points={normalized.map((n) => ({
              name: n.name,
              x: n.vol,
              y: n.net,
              size: n.gross,
              group: n.unit,
            }))}
            xLabel="Volume"
            yLabel={`Net (${cur})`}
            yCurrency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
          />
        </div>
        <div className="col-span-12 lg:col-span-4">
          <FinancialTimeline
            title="Timeline Jatuh Tempo Kontrak"
            subtitle="Jadwal settlement kontrak komoditas"
            items={contracts.map((c) => ({
              label: String(c.contract_code || c.commodity_code || 'Kontrak'),
              date: String(c.maturity_date || c.delivery_date || '').slice(0, 10),
              value: Math.abs(Number(c.notional_decimal ?? c.contract_value_decimal ?? 0)),
              category: String(c.contract_type || c.side || 'HEDGE'),
            }))}
            currency={cur}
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

// ========================= #14 FINANCIAL SENSITIVITY DASHBOARD =========================
const SENS_DOMAINS = ['FX', 'INTEREST_RATE', 'COMMODITY', 'INFLATION'] as const;

export const FinancialSensitivityVisual: React.FC<CommonProps> = ({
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
  const list = bundle?.sensitivities || [];

  const [domain, setDomain] = useState<(typeof SENS_DOMAINS)[number]>('FX');
  const [shockVal, setShockVal] = useState('10');
  const [running, setRunning] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const runAnalysis = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundle?.filters.tenantId || !bundle?.filters.companyIds[0]) return;
    setRunning(true);
    setMsg(null);
    const overrides: Record<string, string> = {};
    if (domain === 'FX') overrides.fxMovementPct = shockVal;
    if (domain === 'INTEREST_RATE') overrides.rateShockBps = shockVal;
    if (domain === 'COMMODITY') overrides.commodityPriceChangePct = shockVal;
    if (domain === 'INFLATION') {
      overrides.inflationShockPct = shockVal;
      overrides.sellingPricePassThroughPct = '40';
    }
    try {
      await apiFetch('/api/phase3/sensitivity/analyses', {
        method: 'POST',
        token,
        body: {
          tenantId: bundle.filters.tenantId,
          companyId: bundle.filters.companyIds[0],
          domain,
          analysisName: `Sensitivitas ${domain} (${shockVal}${domain === 'INTEREST_RATE' ? ' bps' : '%'})`,
          currencyCode: cur,
          shockOverrides: overrides,
        },
      });
      setMsg('Analisis sensitivitas selesai & tersimpan.');
      if (onRefreshBundle) await onRefreshBundle();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Gagal menjalankan analisis sensitivitas.');
    } finally {
      setRunning(false);
    }
  };

  const parsedRuns = useMemo(
    () =>
      list.map((it) => {
        let resObj: Record<string, unknown> = {};
        try {
          resObj =
            typeof it.result === 'object' && it.result !== null
              ? (it.result as Record<string, unknown>)
              : JSON.parse(String(it.result_json || '{}'));
        } catch {
          resObj = {};
        }
        const cfImpact = Number(
          it.cash_flow_impact_decimal ?? resObj.cashFlowImpact ?? resObj.netCashFlowImpact ?? resObj.liquidityImpact ?? 0
        );
        const profitImpact = Number(
          it.profit_impact_decimal ?? resObj.profitImpact ?? resObj.ebitdaImpact ?? resObj.netIncomeImpact ?? cfImpact * 0.8
        );
        return {
          id: String(it.id),
          name: String(it.analysis_name || it.domain || 'Sensitivitas'),
          domain: String(it.domain || 'FX'),
          cfImpact: Number.isFinite(cfImpact) ? cfImpact : 0,
          profitImpact: Number.isFinite(profitImpact) ? profitImpact : 0,
          createdAt: String(it.created_at || '').slice(0, 10),
        };
      }),
    [list]
  );

  const tornadoItems = useMemo(
    () =>
      parsedRuns.slice(0, 8).map((r) => ({
        label: r.name,
        downside: r.cfImpact < 0 ? r.cfImpact : -Math.abs(r.cfImpact),
        upside: Math.abs(r.cfImpact) * 0.85,
      })),
    [parsedRuns]
  );

  const matrix = useMemo(() => {
    const x = ['Cash Flow Impact', 'Profit Impact'];
    const y = parsedRuns.slice(0, 8).map((r) => `${r.domain} · ${r.name.slice(0, 20)}`);
    const data: Array<[number, number, number]> = [];
    parsedRuns.slice(0, 8).forEach((r, yi) => {
      data.push([0, yi, r.cfImpact]);
      data.push([1, yi, r.profitImpact]);
    });
    return { x, y, data };
  }, [parsedRuns]);

  const byDomain = useMemo(() => {
    const m = new Map<string, { cf: number; profit: number }>();
    for (const r of parsedRuns) {
      const prev = m.get(r.domain) || { cf: 0, profit: 0 };
      prev.cf += r.cfImpact;
      prev.profit += r.profitImpact;
      m.set(r.domain, prev);
    }
    return Array.from(m.entries()).map(([dom, v]) => ({ dom, cf: v.cf, profit: v.profit }));
  }, [parsedRuns]);

  const waterfallSteps = useMemo(() => {
    if (!byDomain.length) return [];
    const base = Number(bundle?.analytics.cashPosition.availableCash ?? 0);
    const totalDelta = byDomain.reduce((a, d) => a + d.cf, 0);
    return [
      { label: 'Available Cash', value: base, isTotal: true },
      ...byDomain.map((d) => ({ label: d.dom, value: Number(d.cf.toFixed(2)) })),
      { label: 'Post-Shock Cash', value: Number((base + totalDelta).toFixed(2)), isTotal: true },
    ];
  }, [bundle, byDomain]);

  return (
    <div className="space-y-5">
      <DashboardHeaderBar
        title="Financial Sensitivity Dashboard"
        subtitle="Analisis sensitivitas multi-domain (FX, Suku Bunga, Komoditas & Inflasi) dengan Tornado Chart & Matriks Dampak"
        generatedAt={bundle?.generatedAt}
        metaLine={`${tenantName} · ${scopeLabel} · ${cur} · ${parsedRuns.length} analisis`}
        isFavorite={isFavorite}
        onToggleFavorite={onToggleFavorite}
        operationalLabel="Modul Risiko & Sensitivitas"
        onOpenOperational={onOpenOperational}
        exportConfig={{
          meta: {
            dashboardTitle: 'Financial Sensitivity Dashboard',
            tenantName,
            scopeLabel,
            currency: cur,
            dateRange: 'Riwayat Analisis',
            mode: dataMode,
            excludeIntercompany: bundle?.filters.excludeIntercompany ?? true,
            generatedAt: bundle?.generatedAt || new Date().toISOString(),
            sourceNote: 'CTMS Phase 3 Four-Domain Sensitivity Engine',
          },
          columns: ['Nama Analisis', 'Domain', `Dampak Arus Kas (${cur})`, `Dampak Laba (${cur})`, 'Tanggal'],
          rows: parsedRuns.map((r) => [r.name, r.domain, r.cfImpact, r.profitImpact, r.createdAt]),
          filePrefix: 'ctms_financial_sensitivity',
        }}
      />

      {/* Interactive Live Runner */}
      <form
        onSubmit={runAnalysis}
        className="grid grid-cols-1 gap-3 rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27] md:grid-cols-4 md:items-end print:hidden"
      >
        <div>
          <label className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#A6B1BF]">
            Domain Sensitivitas
          </label>
          <select
            value={domain}
            onChange={(e) => {
              const d = e.target.value as (typeof SENS_DOMAINS)[number];
              setDomain(d);
              setShockVal(d === 'INTEREST_RATE' ? '150' : d === 'INFLATION' ? '3.5' : '10');
            }}
            className="w-full rounded-lg border border-[#DCE3EC] bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#293544] dark:bg-[#111821] dark:text-[#F4F7FB]"
          >
            <option value="FX">Kurs / Foreign Exchange (FX)</option>
            <option value="INTEREST_RATE">Suku Bunga (Interest Rate)</option>
            <option value="COMMODITY">Harga Komoditas</option>
            <option value="INFLATION">Inflasi & Pass-Through</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#A6B1BF]">
            Besaran Shock ({domain === 'INTEREST_RATE' ? 'bps' : '%'})
          </label>
          <input
            type="number"
            step="0.5"
            value={shockVal}
            onChange={(e) => setShockVal(e.target.value)}
            className="w-full rounded-lg border border-[#DCE3EC] bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-[#293544] dark:bg-[#111821] dark:text-[#F4F7FB]"
          />
        </div>
        <button
          type="submit"
          disabled={running || !bundle?.filters.companyIds[0]}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#28C7D9] px-3 py-2 text-xs font-semibold text-[#0B0F14] transition hover:brightness-110 disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" />
          {running ? 'Menghitung...' : 'Jalankan Sensitivitas'}
        </button>
        {msg && <p className="text-[11px] font-medium text-cyan-600 dark:text-[#28C7D9]">{msg}</p>}
      </form>

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <ExecKpiCard label="Total Analisis Tersimpan" value={`${parsedRuns.length}`} secondary={`${byDomain.length} domain aktif`} tone="info" isDark={isDark} />
        <ExecKpiCard label="Dampak FX Terukur" value={formatCompactNumber(byDomain.find((d) => d.dom === 'FX')?.cf ?? 0, cur)} dataTag="Simulasi" isDark={isDark} />
        <ExecKpiCard label="Dampak Suku Bunga" value={formatCompactNumber(byDomain.find((d) => d.dom === 'INTEREST_RATE')?.cf ?? 0, cur)} dataTag="Simulasi" isDark={isDark} />
        <ExecKpiCard label="Dampak Komoditas & Inflasi" value={formatCompactNumber((byDomain.find((d) => d.dom === 'COMMODITY')?.cf ?? 0) + (byDomain.find((d) => d.dom === 'INFLATION')?.cf ?? 0), cur)} dataTag="Simulasi" isDark={isDark} />
      </div>

      {/* 6 ECharts Charts */}
      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-12 lg:col-span-6">
          <FinancialTornadoChart
            title="Tornado Chart — Peringkat Sensitivitas"
            subtitle="Urutan faktor dengan rentang dampak arus kas terbesar"
            items={tornadoItems}
            currency={cur}
            height={320}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Simulasi"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialHeatmap
            title="Matriks Sensitivitas (Cash Flow vs Profit)"
            subtitle="Perbandingan dampak simultan pada kas dan laba"
            xLabels={matrix.x}
            yLabels={matrix.y}
            data={matrix.data}
            currency={cur}
            colorScale="diverging"
            height={320}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Simulasi"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialWaterfallChart
            title="Waterfall Dampak Kumulatif Lintas Domain"
            subtitle="Available cash sebelum & sesudah gabungan shock"
            steps={waterfallSteps}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Simulasi"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialBarChart
            title="Dampak Cash Flow vs Profit per Domain"
            subtitle="FX · Interest Rate · Commodity · Inflation"
            categories={byDomain.map((d) => d.dom)}
            series={[
              { name: 'Cash Flow Impact', data: byDomain.map((d) => d.cf), color: p.cyan },
              { name: 'Profit Impact', data: byDomain.map((d) => d.profit), color: p.purple },
            ]}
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

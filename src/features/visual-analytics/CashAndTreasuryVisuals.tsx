import React, { useMemo, useState } from 'react';
import {
  FinancialAreaChart,
  FinancialBarChart,
  FinancialCalendarHeatmap,
  FinancialDonutChart,
  FinancialHeatmap,
  FinancialLineChart,
  FinancialSankey,
  FinancialTimeline,
  FinancialTreemap,
  FinancialWaterfallChart,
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
  DrillDownDrawer,
  DrillDownState,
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

// ========================= #2 CASH POSITION DASHBOARD =========================
export const CashPositionVisual: React.FC<CommonProps> = ({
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
  const cp = bundle?.analytics.cashPosition;

  const filteredAccounts = useMemo(() => {
    return (bundle?.cashPosition.accounts || []).filter((a) => {
      if (cfFilter.bankName && a.bankName !== cfFilter.bankName) return false;
      if (cfFilter.entityName && a.companyName !== cfFilter.entityName) return false;
      if (cfFilter.currency && a.currencyCode !== cfFilter.currency) return false;
      return true;
    });
  }, [bundle, cfFilter]);

  const byBank = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of filteredAccounts) {
      if (a.status === 'INACTIVE') continue;
      m.set(a.bankName, (m.get(a.bankName) || 0) + a.balanceReporting);
    }
    return Array.from(m.entries())
      .map(([bankName, balance]) => ({ bankName, balance: Number(balance.toFixed(2)) }))
      .sort((a, b) => b.balance - a.balance);
  }, [filteredAccounts]);

  const byEntity = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of filteredAccounts) {
      if (a.status === 'INACTIVE') continue;
      m.set(a.companyName, (m.get(a.companyName) || 0) + a.balanceReporting);
    }
    return Array.from(m.entries())
      .map(([name, value]) => ({ name, value: Number(value.toFixed(2)) }))
      .sort((a, b) => b.value - a.value);
  }, [filteredAccounts]);

  const byCurrency = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of filteredAccounts) {
      if (a.status === 'INACTIVE') continue;
      m.set(a.currencyCode, (m.get(a.currencyCode) || 0) + a.balanceReporting);
    }
    return Array.from(m.entries()).map(([name, value]) => ({ name, value: Number(value.toFixed(2)) }));
  }, [filteredAccounts]);

  const totalBal = filteredAccounts.reduce((acc, a) => acc + (a.status === 'INACTIVE' ? 0 : a.balanceReporting), 0);
  const restrictedBal = filteredAccounts.reduce((acc, a) => acc + a.restrictedReporting, 0);
  const minOpBal = filteredAccounts.reduce((acc, a) => acc + a.minimumReporting, 0);
  const availBal = totalBal - restrictedBal;
  const excessBal = availBal - minOpBal;

  const snaps = bundle?.cashPosition.snapshots || [];
  const daily = bundle?.cashFlow.dailySeries || [];

  const movementWaterfall = useMemo(() => {
    if (!bundle) return [];
    const totalIn = Number(bundle.analytics.cashFlow.totalCashInflow || 0);
    const totalOut = Number(bundle.analytics.cashFlow.totalCashOutflow || 0);
    const closing = Number(cp?.totalCash || 0);
    const opening = closing - totalIn + totalOut;
    if (closing === 0 && totalIn === 0 && totalOut === 0) return [];
    return [
      { label: 'Saldo Awal', value: opening, isTotal: true },
      { label: 'Total Inflow', value: totalIn },
      { label: 'Total Outflow', value: -totalOut },
      { label: 'Saldo Akhir', value: closing, isTotal: true },
    ];
  }, [bundle, cp]);

  return (
    <div className="space-y-5">
      <DashboardHeaderBar
        title="Cash Position Dashboard"
        subtitle="Visibilitas saldo kas real-time per bank, entitas, dan mata uang dengan nomor rekening termasking"
        generatedAt={bundle?.generatedAt}
        metaLine={`${tenantName} · ${scopeLabel} · ${cur}`}
        isFavorite={isFavorite}
        onToggleFavorite={onToggleFavorite}
        operationalLabel="Kelola Rekening & Ledger"
        onOpenOperational={onOpenOperational}
        exportConfig={{
          meta: {
            dashboardTitle: 'Cash Position Dashboard',
            tenantName,
            scopeLabel,
            currency: cur,
            dateRange: bundle?.filters.dateTo ? `Per ${bundle.filters.dateTo}` : 'Posisi Terkini',
            mode: dataMode,
            excludeIntercompany: bundle?.filters.excludeIntercompany ?? true,
            generatedAt: bundle?.generatedAt || new Date().toISOString(),
            sourceNote: 'CTMS Bank Accounts & Cash Position Snapshots (masked account numbers)',
          },
          columns: ['Entitas', 'Bank', 'Nama Rekening', 'No. Rekening', 'Tipe', 'CCY', 'Saldo Native', `Saldo (${cur})`, `Restricted (${cur})`, 'Status'],
          rows: filteredAccounts.map((a) => [
            a.companyName,
            a.bankName,
            a.accountName,
            a.accountNumberMasked,
            a.accountType,
            a.currencyCode,
            a.balanceNative,
            a.balanceReporting,
            a.restrictedReporting,
            a.status,
          ]),
          filePrefix: 'ctms_cash_position',
        }}
      />

      <CrossFilterBanner
        filters={cfFilter}
        onClearKey={(k) => setCfFilter((prev) => ({ ...prev, [k]: undefined }))}
        onClearAll={() => setCfFilter({})}
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <ExecKpiCard
          label="Total Kas"
          value={formatCompactNumber(totalBal, cur)}
          secondary={`${filteredAccounts.length} rekening`}
          tone="info"
          sparkline={daily.map((d) => d.closingBalance)}
          isDark={isDark}
        />
        <ExecKpiCard
          label="Kas Tersedia"
          value={formatCompactNumber(availBal, cur)}
          secondary={totalBal > 0 ? `${((availBal / totalBal) * 100).toFixed(1)}% dari total` : undefined}
          tone="positive"
          isDark={isDark}
        />
        <ExecKpiCard
          label="Restricted / Escrow"
          value={formatCompactNumber(restrictedBal, cur)}
          tone={restrictedBal > 0 ? 'warning' : 'neutral'}
          isDark={isDark}
        />
        <ExecKpiCard
          label="Minimum Operasional"
          value={formatCompactNumber(minOpBal, cur)}
          tone="neutral"
          isDark={isDark}
        />
        <ExecKpiCard
          label="Excess / Gap Kas"
          value={formatCompactNumber(excessBal, cur)}
          delta={excessBal >= 0 ? 'Surplus' : 'Defisit'}
          tone={excessBal >= 0 ? 'positive' : 'negative'}
          isDark={isDark}
        />
        <ExecKpiCard
          label="Cakupan Bank"
          value={`${byBank.length} Bank`}
          secondary={`${byCurrency.length} mata uang`}
          tone="info"
          isDark={isDark}
        />
      </div>

      {/* 7 ECharts Charts */}
      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-12 lg:col-span-8">
          <FinancialAreaChart
            title="Tren Total & Available Cash"
            subtitle="Snapshot historis posisi kas konsolidasi"
            categories={snaps.length >= 2 ? snaps.map((s) => s.date) : daily.map((d) => d.date)}
            series={
              snaps.length >= 2
                ? [
                    { name: 'Total Cash', data: snaps.map((s) => s.totalCash), color: p.cyan },
                    { name: 'Available Cash', data: snaps.map((s) => s.availableCash), color: p.green },
                  ]
                : [{ name: 'Closing Cash', data: daily.map((d) => d.closingBalance), color: p.cyan }]
            }
            currency={cur}
            enableZoom
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            sourceLabel="Cash Position Snapshots"
            updatedAt={bundle?.generatedAt}
          />
        </div>
        <div className="col-span-12 lg:col-span-4">
          <FinancialDonutChart
            title="Komposisi Mata Uang"
            subtitle="Klik slice untuk cross-filter"
            items={byCurrency}
            currency={cur}
            centerLabel="Saldo Kas"
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            sourceLabel="Multi-Currency FX Translation"
            updatedAt={bundle?.generatedAt}
            onPointClick={(pt) =>
              setCfFilter((prev) => ({
                ...prev,
                currency: prev.currency === pt.name ? undefined : pt.name,
              }))
            }
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialBarChart
            title="Saldo Kas per Bank (Horizontal)"
            subtitle="Klik bank untuk cross-filter tabel & chart"
            categories={byBank.map((b) => b.bankName)}
            series={[{ name: 'Saldo', data: byBank.map((b) => b.balance), color: p.blue }]}
            currency={cur}
            horizontal
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            sourceLabel="Bank Account Ledger"
            updatedAt={bundle?.generatedAt}
            onPointClick={(pt) =>
              setCfFilter((prev) => ({
                ...prev,
                bankName: prev.bankName === pt.name ? undefined : pt.name,
              }))
            }
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialTreemap
            title="Distribusi Kas per Entitas (Treemap)"
            subtitle="Klik entitas untuk cross-filter"
            items={byEntity}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            sourceLabel="Entity Cash Consolidation"
            updatedAt={bundle?.generatedAt}
            onPointClick={(pt) =>
              setCfFilter((prev) => ({
                ...prev,
                entityName: prev.entityName === pt.name ? undefined : pt.name,
              }))
            }
          />
        </div>
        <div className="col-span-12 lg:col-span-5">
          <FinancialWaterfallChart
            title="Pergerakan Saldo Kas (Waterfall)"
            subtitle="Saldo awal → inflow → outflow → saldo akhir"
            steps={movementWaterfall}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            sourceLabel="Cash Position Reconciliation"
            updatedAt={bundle?.generatedAt}
          />
        </div>
        <div className="col-span-12 lg:col-span-7">
          <FinancialLineChart
            title="Saldo Harian Berjalan (Running Balance)"
            subtitle="Pergerakan harian berdasarkan transaksi disetujui"
            categories={daily.map((d) => d.date)}
            series={[{ name: 'Saldo Harian', data: daily.map((d) => d.closingBalance), color: p.teal }]}
            currency={cur}
            referenceLine={
              minOpBal > 0 ? { value: minOpBal, label: 'Minimum Operating Cash', color: p.yellow } : undefined
            }
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            sourceLabel="Approved Cash Ledger"
            updatedAt={bundle?.generatedAt}
          />
        </div>
        <div className="col-span-12">
          <FinancialHeatmap
            title="Heatmap Konsentrasi Kas (Entitas × Bank)"
            subtitle="Identifikasi risiko konsentrasi simpanan pada satu mitra perbankan"
            xLabels={bundle?.cashPosition.concentration.banks || []}
            yLabels={bundle?.cashPosition.concentration.entities || []}
            data={bundle?.cashPosition.concentration.matrix || []}
            currency={cur}
            height={260}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            sourceLabel="Counterparty Concentration Matrix"
            updatedAt={bundle?.generatedAt}
          />
        </div>
      </div>

      {/* Masked Bank Accounts Table */}
      <section className="rounded-xl border border-[#DCE3EC] bg-white dark:border-[#293544] dark:bg-[#151D27]">
        <div className="flex items-center justify-between border-b border-[#DCE3EC]/70 px-4 py-3 dark:border-[#293544]/80">
          <h3 className="font-display text-[13.5px] font-semibold text-slate-900 dark:text-[#F4F7FB]">
            Daftar Rekening Bank Aktif ({filteredAccounts.length})
          </h3>
          <span className="text-[11px] text-slate-500 dark:text-[#8C9AB0]">
            Nomor rekening dimasking otomatis (keamanan)
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-slate-50 text-[10.5px] uppercase tracking-wider text-slate-500 dark:bg-[#111821] dark:text-[#A6B1BF]">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Entitas</th>
                <th className="px-4 py-2.5 font-semibold">Bank</th>
                <th className="px-4 py-2.5 font-semibold">Rekening</th>
                <th className="px-4 py-2.5 font-semibold">No. Rekening</th>
                <th className="px-4 py-2.5 font-semibold">Tipe</th>
                <th className="px-4 py-2.5 text-right font-semibold">Saldo Native</th>
                <th className="px-4 py-2.5 text-right font-semibold">Saldo ({cur})</th>
                <th className="px-4 py-2.5 text-right font-semibold">Restricted</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE3EC]/70 dark:divide-[#293544]/70">
              {filteredAccounts.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-slate-500 dark:text-[#8C9AB0]">
                    Tidak ada rekening untuk filter saat ini.
                  </td>
                </tr>
              ) : (
                filteredAccounts.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/70 dark:hover:bg-[#1B2633]/60">
                    <td className="px-4 py-2.5 font-medium text-slate-800 dark:text-[#F4F7FB]">{a.companyName}</td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-[#A6B1BF]">{a.bankName}</td>
                    <td className="px-4 py-2.5 text-slate-700 dark:text-[#F4F7FB]">{a.accountName}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 dark:text-[#8C9AB0]">
                      {a.accountNumberMasked}
                    </td>
                    <td className="px-4 py-2.5 text-[11px] text-slate-500 dark:text-[#A6B1BF]">{a.accountType}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-[#A6B1BF]">
                      {formatCompactNumber(a.balanceNative, a.currencyCode)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-[#F4F7FB]">
                      {formatCompactNumber(a.balanceReporting, cur)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-amber-600 dark:text-[#F4C95D]">
                      {formatCompactNumber(a.restrictedReporting, cur)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

// ========================= #3 CASH FLOW ANALYTICS DASHBOARD =========================
export const CashFlowAnalyticsVisual: React.FC<CommonProps> = ({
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
  const [drill, setDrill] = useState<DrillDownState | null>(null);
  const p = getChartPalette(isDark);
  const cur = bundle?.filters.reportingCurrency || 'IDR';
  const cf = bundle?.analytics.cashFlow;

  const monthly = bundle?.cashFlow.monthlySeries || [];
  const daily = bundle?.cashFlow.dailySeries || [];
  const filteredTx = useMemo(
    () =>
      (bundle?.cashFlow.recentTransactions || []).filter((t) => {
        if (cfFilter.period && !t.date.startsWith(cfFilter.period)) return false;
        if (cfFilter.category && t.category !== cfFilter.category) return false;
        if (cfFilter.direction && t.direction !== cfFilter.direction) return false;
        return true;
      }),
    [bundle, cfFilter]
  );

  const totalIn = Number(cf?.totalCashInflow ?? 0);
  const totalOut = Number(cf?.totalCashOutflow ?? 0);
  const netCf = Number(cf?.netCashFlow ?? 0);
  const directOcf = Number(cf?.directOperatingCashFlow ?? 0);
  const indirectOcf = Number(cf?.indirectOperatingCashFlow ?? 0);
  const icf = Number(cf?.investingCashFlow ?? 0);
  const fcf = Number(cf?.financingCashFlow ?? 0);
  const variance = Number(cf?.reconciliationVariance ?? 0);

  const bridgeSteps = useMemo(() => {
    if (!cf) return [];
    const closing = Number(bundle?.analytics.cashPosition.totalCash ?? 0);
    const opening = closing - netCf;
    return [
      { label: 'Saldo Awal', value: opening, isTotal: true },
      { label: 'Operasi (OCF)', value: directOcf },
      { label: 'Investasi (ICF)', value: icf },
      { label: 'Pendanaan (FCF)', value: fcf },
      { label: 'Saldo Akhir', value: closing, isTotal: true },
    ];
  }, [bundle, cf, directOcf, icf, fcf, netCf]);

  const fcPeriods = bundle?.forecast.periods.slice(0, 8) || [];

  return (
    <div className="space-y-5">
      <DashboardHeaderBar
        title="Cash Flow Analytics"
        subtitle="Analisis mendalam arus kas metode langsung & tidak langsung, aliran dana Sankey, dan rekonsiliasi"
        generatedAt={bundle?.generatedAt}
        metaLine={`${tenantName} · ${scopeLabel} · ${cur}`}
        isFavorite={isFavorite}
        onToggleFavorite={onToggleFavorite}
        operationalLabel="Input / Approval Transaksi"
        onOpenOperational={onOpenOperational}
        exportConfig={{
          meta: {
            dashboardTitle: 'Cash Flow Analytics',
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
            sourceNote: 'CTMS Approved Cash Transactions Ledger',
          },
          columns: ['Tanggal', 'Entitas', 'Arah', 'Kategori', 'Pos', 'Deskripsi', 'Mitra', 'CCY', `Nilai (${cur})`, 'Status'],
          rows: filteredTx.map((t) => [
            t.date,
            t.companyName,
            t.direction,
            t.category,
            t.label,
            t.description,
            t.counterparty,
            t.currencyCode,
            t.amountReporting,
            t.status,
          ]),
          filePrefix: 'ctms_cash_flow',
        }}
      />

      <CrossFilterBanner
        filters={cfFilter}
        onClearKey={(k) => setCfFilter((prev) => ({ ...prev, [k]: undefined }))}
        onClearAll={() => setCfFilter({})}
      />

      {/* 8 KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <ExecKpiCard label="Total Cash Inflow" value={formatCompactNumber(totalIn, cur)} tone="positive" sparkline={monthly.map((m) => m.inflow)} isDark={isDark} />
        <ExecKpiCard label="Total Cash Outflow" value={formatCompactNumber(totalOut, cur)} tone="negative" sparkline={monthly.map((m) => m.outflow)} isDark={isDark} />
        <ExecKpiCard label="Net Cash Flow" value={formatCompactNumber(netCf, cur)} tone={netCf >= 0 ? 'positive' : 'negative'} sparkline={monthly.map((m) => m.net)} isDark={isDark} />
        <ExecKpiCard label="Operating CF (Direct)" value={formatCompactNumber(directOcf, cur)} tone={directOcf >= 0 ? 'positive' : 'negative'} isDark={isDark} />
        <ExecKpiCard label="Operating CF (Indirect)" value={formatCompactNumber(indirectOcf, cur)} secondary={`Status: ${cf?.reconciliationStatus ?? 'N/A'}`} tone="info" isDark={isDark} />
        <ExecKpiCard label="Investing CF" value={formatCompactNumber(icf, cur)} tone={icf >= 0 ? 'positive' : 'warning'} isDark={isDark} />
        <ExecKpiCard label="Financing CF" value={formatCompactNumber(fcf, cur)} tone="neutral" isDark={isDark} />
        <ExecKpiCard
          label="Selisih Rekonsiliasi"
          value={formatCompactNumber(variance, cur)}
          secondary="Direct vs Indirect OCF"
          tone={Math.abs(variance) < 1 ? 'positive' : 'warning'}
          isDark={isDark}
        />
      </div>

      {/* 9 ECharts Charts */}
      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-12 lg:col-span-6">
          <FinancialBarChart
            title="Cash Inflow vs Outflow (Grouped)"
            subtitle="Klik periode untuk cross-filter tabel transaksi"
            categories={monthly.map((m) => m.period)}
            series={[
              { name: 'Inflow', data: monthly.map((m) => m.inflow), color: p.green },
              { name: 'Outflow', data: monthly.map((m) => m.outflow), color: p.red },
            ]}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            sourceLabel="Direct Cash Ledger"
            onPointClick={(pt) =>
              setCfFilter((prev) => ({ ...prev, period: prev.period === pt.name ? undefined : pt.name }))
            }
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialBarChart
            title="Net Cash Flow Bulanan (Diverging)"
            subtitle="Surplus vs defisit kas bersih per bulan"
            categories={monthly.map((m) => m.period)}
            series={[{ name: 'Net CF', data: monthly.map((m) => m.net) }]}
            currency={cur}
            diverging
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            sourceLabel="Cash Flow Engine"
          />
        </div>
        <div className="col-span-12 lg:col-span-7">
          <FinancialSankey
            title="Aliran Komposisi Arus Kas (Sankey)"
            subtitle="Sumber penerimaan → pool kas korporasi → pos pengeluaran aktual"
            nodes={bundle?.cashFlow.sankey.nodes || []}
            links={bundle?.cashFlow.sankey.links || []}
            currency={cur}
            height={320}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            sourceLabel="Categorized Direct Line Types"
            emptyMessage="Belum ada link arus kas terklasifikasi untuk periode ini."
          />
        </div>
        <div className="col-span-12 lg:col-span-5">
          <FinancialWaterfallChart
            title="Cash Flow Bridge (Waterfall)"
            subtitle="Jembatan OCF, ICF & FCF terhadap saldo kas"
            steps={bridgeSteps}
            currency={cur}
            height={320}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            sourceLabel="PSA Direct Method"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialAreaChart
            title="Tren Kumulatif Arus Kas Masuk & Keluar"
            subtitle="Perbandingan volume harian"
            categories={daily.map((d) => d.date)}
            series={[
              { name: 'Inflow Harian', data: daily.map((d) => d.inflow), color: p.teal },
              { name: 'Outflow Harian', data: daily.map((d) => d.outflow), color: p.orange },
            ]}
            currency={cur}
            enableZoom
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            sourceLabel="Daily Cash Ledger"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialBarChart
            title="Arus Kas Bulanan per Aktivitas (Stacked)"
            subtitle="Operasi · Investasi · Pendanaan"
            categories={monthly.map((m) => m.period)}
            series={[
              { name: 'Operating', data: monthly.map((m) => m.operating), color: p.cyan },
              { name: 'Investing', data: monthly.map((m) => m.investing), color: p.purple },
              { name: 'Financing', data: monthly.map((m) => m.financing), color: p.yellow },
            ]}
            currency={cur}
            stacked
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            sourceLabel="PSA / IAS 7 Classification"
          />
        </div>
        <div className="col-span-12 lg:col-span-4">
          <FinancialLineChart
            title="Pergerakan Saldo Kas Harian"
            subtitle="Closing balance running series"
            categories={daily.map((d) => d.date)}
            series={[{ name: 'Net Harian', data: daily.map((d) => d.net), color: p.blue }]}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
          />
        </div>
        <div className="col-span-12 lg:col-span-4">
          <FinancialBarChart
            title="Perbandingan Direct vs Indirect OCF"
            subtitle="Validasi rekonsiliasi arus kas operasi"
            categories={['Direct OCF', 'Indirect OCF', 'Selisih']}
            series={[{ name: 'OCF', data: [directOcf, indirectOcf, variance] }]}
            colorByPoint={[p.cyan, p.blue, Math.abs(variance) < 1 ? p.green : p.yellow]}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            formula="Variance = Direct OCF − Indirect OCF"
          />
        </div>
        <div className="col-span-12 lg:col-span-4">
          <FinancialLineChart
            title="Actual vs Forecast Cash Flow"
            subtitle="Perbandingan proyeksi kas periodik"
            categories={fcPeriods.map((f) => f.label)}
            series={[
              { name: 'Forecast Net', data: fcPeriods.map((f) => f.net), color: p.blue, dashed: true },
              { name: 'Forecast Closing', data: fcPeriods.map((f) => f.closingCash), color: p.cyan },
            ]}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Proyeksi"
          />
        </div>
      </div>

      {/* Category Top Bar & Drill-down */}
      <section className="rounded-xl border border-[#DCE3EC] bg-white dark:border-[#293544] dark:bg-[#151D27]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE3EC]/70 px-4 py-3 dark:border-[#293544]/80">
          <h3 className="font-display text-[13.5px] font-semibold text-slate-900 dark:text-[#F4F7FB]">
            Rincian Transaksi Arus Kas ({filteredTx.length})
          </h3>
          <div className="flex items-center gap-2 text-xs">
            {(['OPERATING', 'INVESTING', 'FINANCING'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() =>
                  setCfFilter((prev) => ({ ...prev, category: prev.category === cat ? undefined : cat }))
                }
                className={`rounded-md border px-2 py-1 text-[10.5px] font-semibold transition ${
                  cfFilter.category === cat
                    ? 'border-cyan-500 bg-cyan-500/15 text-cyan-700 dark:border-[#28C7D9] dark:text-[#28C7D9]'
                    : 'border-[#DCE3EC] text-slate-500 hover:text-slate-800 dark:border-[#293544] dark:text-[#A6B1BF]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
        <div className="max-h-80 overflow-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-slate-50 text-[10.5px] uppercase tracking-wider text-slate-500 dark:bg-[#111821] dark:text-[#A6B1BF]">
              <tr>
                <th className="px-4 py-2 font-semibold">Tanggal</th>
                <th className="px-4 py-2 font-semibold">Entitas</th>
                <th className="px-4 py-2 font-semibold">Pos / Kategori</th>
                <th className="px-4 py-2 font-semibold">Mitra</th>
                <th className="px-4 py-2 text-right font-semibold">Nilai ({cur})</th>
                <th className="px-4 py-2 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE3EC]/70 dark:divide-[#293544]/70">
              {filteredTx.slice(0, 35).map((t) => (
                <tr
                  key={t.id}
                  onClick={() =>
                    setDrill({
                      title: t.description || t.label,
                      subtitle: `${t.companyName} · ${t.date}`,
                      columns: ['Atribut', 'Nilai'],
                      rows: [
                        ['Arah', t.direction],
                        ['Kategori', t.category],
                        ['Pos Arus Kas', t.label],
                        ['Mitra / Counterparty', t.counterparty || '-'],
                        ['Nilai Asli', formatCompactNumber(t.amountNative, t.currencyCode)],
                        [`Nilai Pelaporan (${cur})`, formatCompactNumber(t.amountReporting, cur)],
                        ['Status', t.status],
                      ],
                    })
                  }
                  className="cursor-pointer hover:bg-slate-50 dark:hover:bg-[#1B2633]"
                >
                  <td className="px-4 py-2 font-mono text-[11px] text-slate-500 dark:text-[#A6B1BF]">{t.date}</td>
                  <td className="px-4 py-2 text-slate-800 dark:text-[#F4F7FB]">{t.companyName}</td>
                  <td className="px-4 py-2">
                    <span className="font-medium text-slate-800 dark:text-[#F4F7FB]">{t.label}</span>
                    <span className="ml-1.5 text-[10.5px] text-slate-500 dark:text-[#8C9AB0]">· {t.category}</span>
                  </td>
                  <td className="px-4 py-2 text-slate-600 dark:text-[#A6B1BF]">{t.counterparty || '-'}</td>
                  <td
                    className={`px-4 py-2 text-right font-mono font-semibold tabular-nums ${
                      t.direction === 'INFLOW'
                        ? 'text-emerald-600 dark:text-[#35C78A]'
                        : 'text-rose-600 dark:text-[#F06470]'
                    }`}
                  >
                    {t.direction === 'INFLOW' ? '+' : '-'}
                    {formatCompactNumber(t.amountReporting, cur)}
                  </td>
                  <td className="px-4 py-2 text-[10.5px] font-semibold text-slate-500 dark:text-[#A6B1BF]">
                    {t.status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <DrillDownDrawer state={drill} onClose={() => setDrill(null)} />
    </div>
  );
};

// ========================= #4 TREASURY MANAGEMENT DASHBOARD =========================
export const TreasuryVisual: React.FC<CommonProps> = ({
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
  const tr = bundle?.treasury;
  const loans = tr?.debtMaturity || [];
  const facilities = tr?.creditFacilities || [];
  const deposits = tr?.deposits || [];

  const totalDebt = loans.reduce((a, l) => a + l.outstanding, 0);
  const totalFacilityLimit = facilities.reduce((a, f) => a + f.limit, 0);
  const totalFacilityDrawn = facilities.reduce((a, f) => a + f.drawn, 0);
  const totalFacilityUndrawn = Math.max(0, totalFacilityLimit - totalFacilityDrawn);
  const totalDeposits = deposits.reduce((a, d) => a + d.principal, 0);
  const weightedRate =
    totalDebt > 0 ? loans.reduce((a, l) => a + l.outstanding * l.ratePct, 0) / totalDebt : 0;
  const totalAvailable = Number(bundle?.analytics.cashPosition.availableCash ?? 0);
  const liquidityHeadroom = totalAvailable + totalFacilityUndrawn + totalDeposits;
  const cashGap = Number(bundle?.analytics.cashPosition.cashPositionGap ?? 0);

  const debtByType = useMemo(() => {
    const map = new Map<string, { lender: string; fixed: number; floating: number }>();
    for (const l of loans) {
      const prev = map.get(l.lender) || { lender: l.lender, fixed: 0, floating: 0 };
      if (l.type.toUpperCase().includes('FLOAT')) prev.floating += l.outstanding;
      else prev.fixed += l.outstanding;
      map.set(l.lender, prev);
    }
    return Array.from(map.values());
  }, [loans]);

  const paymentCal = tr?.paymentCalendar || [];

  return (
    <div className="space-y-5">
      <DashboardHeaderBar
        title="Treasury Management Dashboard"
        subtitle="Likuiditas korporasi, profil jatuh tempo utang, fasilitas kredit, deposito, FX exposure & cash pooling"
        generatedAt={bundle?.generatedAt}
        metaLine={`${tenantName} · ${scopeLabel} · ${cur}`}
        isFavorite={isFavorite}
        onToggleFavorite={onToggleFavorite}
        operationalLabel="Kelola Pinjaman, Deposito & Pooling"
        onOpenOperational={onOpenOperational}
        exportConfig={{
          meta: {
            dashboardTitle: 'Treasury Management Dashboard',
            tenantName,
            scopeLabel,
            currency: cur,
            dateRange: bundle?.filters.dateTo ? `Per ${bundle.filters.dateTo}` : 'Terkini',
            mode: dataMode,
            excludeIntercompany: bundle?.filters.excludeIntercompany ?? true,
            generatedAt: bundle?.generatedAt || new Date().toISOString(),
            sourceNote: 'CTMS Treasury, Debt Schedule, Credit Facilities & Liquidity Alerts',
          },
          columns: ['Fasilitas / Pinjaman', 'Lender', 'Entitas', 'Tipe', 'Bunga (%)', 'Jatuh Tempo', `Outstanding (${cur})`, 'Status'],
          rows: loans.map((l) => [l.name, l.lender, l.company, l.type, l.ratePct, l.maturityDate, l.outstanding, l.status]),
          filePrefix: 'ctms_treasury_debt',
        }}
      />

      {/* 8 KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <ExecKpiCard label="Total Headroom Likuiditas" value={formatCompactNumber(liquidityHeadroom, cur)} secondary="Kas + Undrawn + Deposito" tone="positive" isDark={isDark} />
        <ExecKpiCard label="Total Utang Aktif" value={formatCompactNumber(totalDebt, cur)} secondary={`${loans.length} pinjaman`} tone="warning" isDark={isDark} />
        <ExecKpiCard label="Avg. Cost of Debt" value={totalDebt > 0 ? `${weightedRate.toFixed(2)}%` : 'N/A'} secondary="Rata-rata tertimbang" tone="info" isDark={isDark} />
        <ExecKpiCard label="Deposito Berjangka" value={formatCompactNumber(totalDeposits, cur)} secondary={`${deposits.length} penempatan`} tone="positive" isDark={isDark} />
        <ExecKpiCard label="Plafon Kredit (Limit)" value={formatCompactNumber(totalFacilityLimit, cur)} secondary={`${facilities.length} fasilitas`} tone="neutral" isDark={isDark} />
        <ExecKpiCard label="Kredit Belum Ditarik" value={formatCompactNumber(totalFacilityUndrawn, cur)} secondary={totalFacilityLimit > 0 ? `${((totalFacilityUndrawn / totalFacilityLimit) * 100).toFixed(0)}% tersedia` : undefined} tone="positive" isDark={isDark} />
        <ExecKpiCard label="Liquidity Gap" value={formatCompactNumber(cashGap, cur)} tone={cashGap >= 0 ? 'positive' : 'negative'} isDark={isDark} />
        <ExecKpiCard label="Alert Likuiditas" value={`${tr?.liquidityAlerts.length ?? 0}`} secondary="Memerlukan tinjauan" tone={(tr?.liquidityAlerts.length ?? 0) > 0 ? 'warning' : 'positive'} isDark={isDark} />
      </div>

      {/* 9 ECharts Charts */}
      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-12 lg:col-span-7">
          <FinancialAreaChart
            title="Tren Likuiditas Harian"
            subtitle="Proyeksi saldo penutupan kalender kas"
            categories={paymentCal.map((c) => c.date)}
            series={[{ name: 'Saldo Likuiditas', data: paymentCal.map((c) => c.closingBalance), color: p.cyan }]}
            currency={cur}
            enableZoom
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            sourceLabel="Cash Calendar & Liquidity Engine"
          />
        </div>
        <div className="col-span-12 lg:col-span-5">
          <FinancialBarChart
            title="Liquidity Gap & Fasilitas Kredit"
            subtitle="Drawn vs Undrawn per lender"
            categories={facilities.map((f) => `${f.lender} (${f.code})`)}
            series={[
              { name: 'Terpakai (Drawn)', data: facilities.map((f) => f.drawn), color: p.orange },
              { name: 'Tersedia (Undrawn)', data: facilities.map((f) => Math.max(0, f.limit - f.drawn)), color: p.green },
            ]}
            currency={cur}
            stacked
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            sourceLabel="Credit Facilities Register"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialTimeline
            title="Timeline Jatuh Tempo Utang"
            subtitle="Profil maturity pinjaman aktif"
            items={loans.map((l) => ({
              label: `${l.name} (${l.lender})`,
              date: l.maturityDate,
              value: l.outstanding,
              category: `${l.ratePct}% · ${l.type}`,
            }))}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            sourceLabel="Debt Maturity Schedule"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialTreemap
            title="Eksposur Simpanan per Bank"
            subtitle="Distribusi risiko counterparty perbankan"
            items={(bundle?.cashPosition.byBank || []).map((b) => ({ name: b.bankName, value: b.balance }))}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            sourceLabel="Bank Balances"
          />
        </div>
        <div className="col-span-12 lg:col-span-4">
          <FinancialDonutChart
            title="Eksposur Mata Uang"
            subtitle="Komposisi kas per valuta"
            items={(bundle?.cashPosition.byCurrency || []).map((c) => ({ name: c.currency, value: c.reporting }))}
            currency={cur}
            centerLabel="Valuta"
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
          />
        </div>
        <div className="col-span-12 lg:col-span-4">
          <FinancialBarChart
            title="Struktur Utang per Lender (Fixed vs Floating)"
            subtitle="Risiko suku bunga pinjaman"
            categories={debtByType.map((d) => d.lender)}
            series={[
              { name: 'Fixed / Term', data: debtByType.map((d) => d.fixed), color: p.blue },
              { name: 'Floating', data: debtByType.map((d) => d.floating), color: p.purple },
            ]}
            currency={cur}
            stacked
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
          />
        </div>
        <div className="col-span-12 lg:col-span-4">
          <FinancialLineChart
            title="Proyeksi Inflow vs Outflow Harian"
            subtitle="Kalender pembayaran & penerimaan"
            categories={paymentCal.slice(0, 30).map((c) => c.date)}
            series={[
              { name: 'Inflow', data: paymentCal.slice(0, 30).map((c) => c.inflow), color: p.green },
              { name: 'Outflow', data: paymentCal.slice(0, 30).map((c) => c.outflow), color: p.red },
            ]}
            currency={cur}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Proyeksi"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialCalendarHeatmap
            title="Kalender Jadwal Pembayaran (Heatmap)"
            subtitle="Intensitas outflow harian pada periode aktif"
            entries={paymentCal.map((c) => ({ date: c.date, value: c.outflow }))}
            currency={cur}
            height={260}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Proyeksi"
            sourceLabel="Cash Calendar Engine"
          />
        </div>
        <div className="col-span-12 lg:col-span-6">
          <FinancialSankey
            title="Aliran Cash Pooling (Sankey)"
            subtitle="Aturan & eksekusi sweep antar rekening ke master pool"
            nodes={tr?.poolingSankey.nodes || []}
            links={tr?.poolingSankey.links || []}
            currency={cur}
            height={260}
            isDark={isDark}
            loading={loading}
            error={error}
            dataTag="Data Aktual"
            emptyTitle="Belum ada aliran cash pooling"
            emptyMessage="Tambahkan aturan cash pooling di modul operasional Treasury untuk melihat aliran sweep."
            sourceLabel="Cash Pooling Rules & Executions"
          />
        </div>
      </div>

      {/* Active Liquidity Alerts */}
      {(tr?.liquidityAlerts.length ?? 0) > 0 && (
        <section className="rounded-xl border border-[#DCE3EC] bg-white dark:border-[#293544] dark:bg-[#151D27]">
          <div className="border-b border-[#DCE3EC]/70 px-4 py-3 dark:border-[#293544]/80">
            <h3 className="font-display text-[13.5px] font-semibold text-slate-900 dark:text-[#F4F7FB]">
              Alert Likuiditas & Ambang Batas ({tr?.liquidityAlerts.length})
            </h3>
          </div>
          <div className="divide-y divide-[#DCE3EC]/70 dark:divide-[#293544]/70">
            {tr!.liquidityAlerts.slice(0, 8).map((a, idx) => (
              <div key={String(a.id || idx)} className="flex items-start justify-between gap-4 px-4 py-2.5 text-xs">
                <div>
                  <span
                    className={`text-[10.5px] font-semibold uppercase tracking-wider ${
                      String(a.severity) === 'CRITICAL'
                        ? 'text-rose-600 dark:text-[#F06470]'
                        : 'text-amber-600 dark:text-[#F4C95D]'
                    }`}
                  >
                    {String(a.severity || 'WARNING')} · {String(a.alert_type || 'LIQUIDITY')}
                  </span>
                  <p className="mt-0.5 text-slate-700 dark:text-[#F4F7FB]">{String(a.message || '')}</p>
                </div>
                <span className="shrink-0 font-mono text-[10.5px] text-slate-500 dark:text-[#8C9AB0]">
                  {String(a.created_at || '').slice(0, 10)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

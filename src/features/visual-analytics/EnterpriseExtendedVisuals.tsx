import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, RefreshCw } from 'lucide-react';
import { apiFetch } from '../../lib/apiClient';
import { CurrencyCode } from '../../types/ctms';
import { ExtendedVisualBundle, VisualDashboardBundle } from '../../types/visualDashboard';
import {
  FinancialBarChart,
  FinancialDonutChart,
  FinancialGauge,
  FinancialLineChart,
} from '../../components/charts/FinancialCharts';
import {
  FinancialComboChart,
  FinancialDotMatrixChart,
  FinancialFunnelChart,
  FinancialMarimekkoChart,
  FinancialNetworkGraphChart,
} from '../../components/charts/AdvancedFinancialCharts';

interface ExtendedDashProps {
  token: string;
  tenantId: string;
  currency: CurrencyCode;
  isDark: boolean;
  bundle: VisualDashboardBundle | null;
  onNavigate: (tab: string) => void;
}

function formatMoney(value: number, currency: CurrencyCode): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000_000_000) return `${sign}${currency} ${(abs / 1_000_000_000_000).toFixed(2)} T`;
  if (abs >= 1_000_000_000) return `${sign}${currency} ${(abs / 1_000_000_000).toFixed(2)} M`;
  if (abs >= 1_000_000) return `${sign}${currency} ${(abs / 1_000_000).toFixed(1)} Jt`;
  return `${sign}${currency} ${abs.toLocaleString('id-ID', { maximumFractionDigits: 0 })}`;
}

function useExtendedVisuals(token: string, tenantId: string, currency: CurrencyCode) {
  const [data, setData] = useState<ExtendedVisualBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (!token || !tenantId) return;
    let active = true;
    setLoading(true);
    setError(null);
    apiFetch<ExtendedVisualBundle>(
      `/api/dashboard/extended-visuals?tenantId=${encodeURIComponent(tenantId)}&currency=${encodeURIComponent(currency)}`,
      { token }
    )
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Gagal memuat data dasbor.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, tenantId, currency, reloadTick]);

  return { data, loading, error, reload: () => setReloadTick((t) => t + 1) };
}

const DashHeader: React.FC<{
  indexLabel: string;
  title: string;
  subtitle: string;
  meta: string;
  onReload: () => void;
  actionLabel: string;
  onAction: () => void;
}> = ({ indexLabel, title, subtitle, meta, onReload, actionLabel, onAction }) => (
  <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
    <div className="min-w-0">
      <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">{indexLabel} · {meta}</div>
      <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">{title}</h2>
      <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{subtitle}</p>
    </div>
    <div className="flex items-center gap-2 shrink-0">
      <button
        type="button"
        onClick={onReload}
        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#DCE3EC] dark:border-[#293544] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1B2633] transition-colors whitespace-nowrap"
      >
        <RefreshCw className="w-3.5 h-3.5" />
        Muat Ulang
      </button>
      <button
        type="button"
        onClick={onAction}
        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#0D6EFD] text-white hover:bg-[#0B5ED7] transition-colors whitespace-nowrap"
      >
        {actionLabel}
        <ArrowUpRight className="w-3.5 h-3.5" />
      </button>
    </div>
  </div>
);

const KpiTile: React.FC<{ label: string; value: string; note: string; tone?: 'neutral' | 'positive' | 'warning' | 'danger' }> = ({
  label,
  value,
  note,
  tone = 'neutral',
}) => {
  const valueColor =
    tone === 'positive'
      ? 'text-emerald-600 dark:text-emerald-400'
      : tone === 'warning'
        ? 'text-amber-600 dark:text-amber-400'
        : tone === 'danger'
          ? 'text-rose-600 dark:text-rose-400'
          : 'text-slate-900 dark:text-white';
  return (
    <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-4">
      <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
      <div className={`mt-1.5 text-xl font-bold font-mono tabular-nums ${valueColor}`}>{value}</div>
      <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">{note}</div>
    </div>
  );
};

// ============================================================================
// DASHBOARD 15 — AI FINANCIAL INTELLIGENCE
// ============================================================================
export const AiIntelligenceVisual: React.FC<ExtendedDashProps> = ({
  token,
  tenantId,
  currency,
  isDark,
  bundle,
  onNavigate,
}) => {
  const { data, loading, error, reload } = useExtendedVisuals(token, tenantId, currency);
  const ai = data?.aiIntelligence;

  const actionStatusCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of ai?.actionItems || []) {
      const st = String(a.status || 'OPEN');
      map.set(st, (map.get(st) ?? 0) + 1);
    }
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [ai]);

  const ewsSeverity = useMemo(() => {
    const counts = { CRITICAL: 0, HIGH: 0, WARNING: 0, INFO: 0 };
    for (const a of ai?.ewsAlerts || []) {
      const sev = String(a.severity || 'INFO').toUpperCase();
      if (sev === 'CRITICAL') counts.CRITICAL += 1;
      else if (sev === 'HIGH') counts.HIGH += 1;
      else if (sev === 'WARNING' || sev === 'MEDIUM') counts.WARNING += 1;
      else counts.INFO += 1;
    }
    return [
      { label: 'Kritis', count: counts.CRITICAL, color: '#F06470' },
      { label: 'Tinggi', count: counts.HIGH, color: '#F2994A' },
      { label: 'Peringatan', count: counts.WARNING, color: '#F4C95D' },
      { label: 'Info', count: counts.INFO, color: '#28C7D9' },
    ];
  }, [ai]);

  const topBudgetVariances = useMemo(() => {
    const lines = bundle?.budget?.lines || [];
    return [...lines]
      .sort((a, b) => Math.abs(b.variance) - Math.abs(a.variance))
      .slice(0, 8);
  }, [bundle]);

  const macroScores = useMemo(
    () =>
      (ai?.macroAssessments || []).slice(0, 8).map((m) => ({
        topic: String(m.topic || 'Umum').slice(0, 18),
        score: Number(m.manual_override_score ?? m.impact_score ?? 0),
        confidence: Math.round(Number(m.confidence_score ?? 0.7) * (Number(m.confidence_score ?? 0.7) <= 1 ? 100 : 1)),
      })),
    [ai]
  );

  if (loading && !data) {
    return <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">Memuat Dashboard AI Financial Intelligence...</div>;
  }

  return (
    <div className="space-y-4">
      <DashHeader
        indexLabel="Dashboard 15"
        title="AI Financial Intelligence"
        subtitle="Ringkasan analis keuangan Gemini (read-only), deteksi varians, rekomendasi tindakan & peringatan dini makro."
        meta={ai?.geminiConfigured ? 'Gemini API Terkonfigurasi' : 'Mode Audit Terstruktur (Butuh GEMINI_API_KEY untuk Live)'}
        onReload={reload}
        actionLabel="Buka Analis AI"
        onAction={() => onNavigate('macro-ai')}
      />

      {error && (
        <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiTile label="Total Riwayat Analisis AI" value={String(ai?.logs.length ?? 0)} note="Tercatat pada ai_analysis_logs" />
        <KpiTile
          label="Rekomendasi Tindakan"
          value={String(ai?.actionItems.length ?? 0)}
          note="Wajib review & persetujuan manusia"
          tone="positive"
        />
        <KpiTile
          label="Peringatan Dini (EWS)"
          value={String(ai?.ewsAlerts.length ?? 0)}
          note="Pemindaian ambang batas aktual"
          tone={(ai?.ewsAlerts.length ?? 0) > 0 ? 'warning' : 'neutral'}
        />
        <KpiTile
          label="Skor Dampak Makro"
          value={String(bundle?.macro?.riskScore ?? 0)}
          note={`${ai?.macroAssessments.length ?? 0} asesmen dengan sumber`}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <FinancialComboChart
          title="Skor Dampak Makro vs Tingkat Keyakinan"
          subtitle="Nilai akhir setelah override analis dibandingkan confidence score (%)"
          isDark={isDark}
          dataTag="Interpretasi AI"
          sourceLabel="macro_impact_assessments"
          labels={macroScores.map((m) => m.topic)}
          barName="Skor Dampak"
          barData={macroScores.map((m) => m.score)}
          lineName="Keyakinan (%)"
          lineData={macroScores.map((m) => m.confidence)}
        />
        <FinancialBarChart
          title="Deteksi Varians Anggaran Terbesar"
          subtitle="Kandidat prioritas untuk penjelasan akar masalah AI (Actual - Budget)"
          isDark={isDark}
          dataTag="Data Aktual"
          sourceLabel="budget_lines"
          categories={topBudgetVariances.map((l) => `${l.department.slice(0, 10)} · ${l.categoryName.slice(0, 10)}`)}
          series={[
            {
              name: `Varians (${currency})`,
              data: topBudgetVariances.map((l) => l.variance),
            },
          ]}
          horizontal
          currency={currency}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <FinancialDonutChart
          title="Status Workflow Rekomendasi AI"
          subtitle="Alur AI Recommendation -> Review -> Approval -> Implementasi"
          isDark={isDark}
          dataTag="Interpretasi AI"
          sourceLabel="ai_action_items"
          items={
            actionStatusCounts.length > 0
              ? actionStatusCounts
              : [{ name: 'Belum ada rekomendasi', value: 1 }]
          }
        />
        <FinancialDotMatrixChart
          title="Distribusi Keparahan Early Warning System"
          subtitle="Setiap titik merepresentasikan alert risiko aktif atau historis"
          isDark={isDark}
          dataTag="Data Aktual"
          sourceLabel="early_warning_alerts"
          segments={ewsSeverity}
        />
      </div>

      <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#DCE3EC] dark:border-[#293544] flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Insight &amp; Bukti Sumber Terkini</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              AI tidak pernah mengubah transaksi, saldo, atau data keuangan secara langsung.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {(bundle?.insights || []).length} insight aktif
          </span>
        </div>
        <div className="divide-y divide-[#DCE3EC] dark:divide-[#293544]">
          {(bundle?.insights || []).length === 0 ? (
            <div className="px-5 py-6 text-xs text-slate-500 dark:text-slate-400">
              Belum ada insight dinamis pada filter saat ini. Buka Analis AI untuk menjalankan analisis baru.
            </div>
          ) : (
            (bundle?.insights || []).slice(0, 8).map((ins) => (
              <div key={ins.id} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {ins.category} · {ins.severity} · Sumber: {ins.source}
                  </div>
                  <div className="text-sm font-medium text-slate-900 dark:text-white">{ins.title}</div>
                  <div className="text-xs text-slate-600 dark:text-slate-300">{ins.description}</div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                    {ins.metricValue}
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate(ins.targetDashboard || 'executive')}
                    className="text-xs text-[#0D6EFD] hover:underline"
                  >
                    Telusuri
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// DASHBOARD 16 — GROUP CONSOLIDATION
// ============================================================================
export const GroupConsolidationVisual: React.FC<ExtendedDashProps> = ({
  token,
  tenantId,
  currency,
  isDark,
  bundle,
  onNavigate,
}) => {
  const { data, loading, error, reload } = useExtendedVisuals(token, tenantId, currency);
  const gc = data?.groupConsolidation;
  const entities = bundle?.cashPosition?.byEntity || [];
  const currencies = bundle?.cashPosition?.byCurrency || [];

  const totalGrossCash = entities.reduce((acc, e) => acc + e.balance, 0);
  const totalIcAmount = (gc?.intercompanyTransactions || []).reduce(
    (acc, t) => acc + Math.abs(Number(t.amount_decimal ?? 0)),
    0
  );
  const latestRun = gc?.consolidationRuns?.[0];

  const networkData = useMemo(() => {
    const nodeNames = new Set<string>();
    const links: Array<{ source: string; target: string; value: number; label?: string }> = [];
    for (const rel of gc?.relationships || []) {
      const p = String(rel.parent_name || 'Induk');
      const c = String(rel.child_name || 'Anak');
      nodeNames.add(p);
      nodeNames.add(c);
      links.push({ source: p, target: c, value: Number(rel.ownership_pct ?? 100), label: `${rel.ownership_pct}%` });
    }
    for (const tx of gc?.intercompanyTransactions || []) {
      const f = String(tx.from_company_name || 'Entitas A');
      const t = String(tx.to_company_name || 'Entitas B');
      if (f === t) continue;
      nodeNames.add(f);
      nodeNames.add(t);
      links.push({ source: f, target: t, value: Math.max(1, Number(tx.amount_decimal ?? 1)) });
    }
    if (nodeNames.size === 0) {
      for (const e of entities) nodeNames.add(e.name);
    }
    return {
      nodes: Array.from(nodeNames).map((name) => ({ name })),
      links,
    };
  }, [gc, entities]);

  if (loading && !data) {
    return <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">Memuat Dashboard Group Consolidation...</div>;
  }

  return (
    <div className="space-y-4">
      <DashHeader
        indexLabel="Dashboard 16"
        title="Group Consolidation"
        subtitle="Posisi kas grup terkonsolidasi, perbandingan antar-entitas, relasi kepemilikan, eliminasi intercompany & eksposur kurs."
        meta={`${entities.length} Entitas · ${gc?.relationships.length ?? 0} Relasi Kepemilikan`}
        onReload={reload}
        actionLabel="Kelola Konsolidasi"
        onAction={() => onNavigate('consolidation')}
      />

      {error && (
        <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiTile label="Total Kas Grup" value={formatMoney(totalGrossCash, currency)} note={`Lintas ${entities.length} entitas`} />
        <KpiTile
          label="Volume Intercompany"
          value={formatMoney(totalIcAmount, currency)}
          note={`${gc?.intercompanyTransactions.length ?? 0} transaksi IC tercatat`}
        />
        <KpiTile
          label="Eliminasi Terakhir"
          value={latestRun ? formatMoney(Number(latestRun.total_eliminations_decimal ?? 0), currency) : 'N/A'}
          note={latestRun ? `Periode ${String(latestRun.period_code)} · ${String(latestRun.status)}` : 'Belum ada run konsolidasi'}
        />
        <KpiTile
          label="Matriks Kepemilikan"
          value={`${gc?.relationships.length ?? 0} relasi`}
          note="Atur di Enterprise Hub -> Intercompany"
          tone="positive"
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <FinancialBarChart
          title="Perbandingan Kas & Arus Kas per Entitas"
          subtitle="Saldo kas, inflow & outflow pada mata uang pelaporan"
          isDark={isDark}
          dataTag="Data Aktual"
          sourceLabel="bank_accounts, cash_transactions"
          categories={entities.map((e) => e.name)}
          series={[
            { name: 'Saldo Kas', data: entities.map((e) => e.balance) },
            { name: 'Inflow', data: entities.map((e) => e.inflow) },
            { name: 'Outflow', data: entities.map((e) => e.outflow) },
          ]}
          currency={currency}
        />
        <FinancialNetworkGraphChart
          title="Diagram Chord Relasi & Aliran Intercompany"
          subtitle="Menampilkan persentase kepemilikan dan transaksi antar-entitas"
          isDark={isDark}
          dataTag="Data Aktual"
          sourceLabel="intercompany_relationships, intercompany_transactions"
          layout="circular"
          nodes={networkData.nodes}
          links={networkData.links}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <FinancialDonutChart
          title="Eksposur Kas per Mata Uang (Konsolidasi)"
          subtitle={`Nilai ekuivalen dalam ${currency}`}
          isDark={isDark}
          dataTag="Data Aktual"
          sourceLabel="bank_accounts, exchange_rates"
          items={currencies.map((c) => ({ name: c.currency, value: Math.max(0, c.reporting) }))}
          currency={currency}
        />
        <FinancialMarimekkoChart
          title="Proporsi Tersedia vs Terbatas per Entitas (Marimekko 100%)"
          subtitle="Menunjukkan fleksibilitas likuiditas konsolidasi setiap entitas"
          isDark={isDark}
          dataTag="Data Aktual"
          sourceLabel="bank_accounts"
          categories={entities.map((e) => e.name)}
          seriesList={[
            { name: 'Tersedia', data: entities.map((e) => Math.max(0, e.available)) },
            { name: 'Terbatas', data: entities.map((e) => Math.max(0, e.restricted)) },
          ]}
        />
      </div>

      <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#DCE3EC] dark:border-[#293544] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Riwayat Consolidation Runs</h3>
          <button
            type="button"
            onClick={() => onNavigate('enterprise-hub')}
            className="text-xs text-[#0D6EFD] hover:underline"
          >
            Atur Matriks Kepemilikan
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-[#111821] text-slate-600 dark:text-slate-300 border-b border-[#DCE3EC] dark:border-[#293544]">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium">Periode</th>
                <th className="text-left px-4 py-2.5 font-medium">Mata Uang</th>
                <th className="text-right px-4 py-2.5 font-medium">Kas Bruto</th>
                <th className="text-right px-4 py-2.5 font-medium">Eliminasi IC</th>
                <th className="text-right px-4 py-2.5 font-medium">Kas Konsolidasi</th>
                <th className="text-left px-4 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE3EC] dark:divide-[#293544]">
              {(gc?.consolidationRuns || []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-5 text-center text-slate-500 dark:text-slate-400">
                    Belum ada run konsolidasi tersimpan. Jalankan dari modul Konsolidasi Grup.
                  </td>
                </tr>
              ) : (
                (gc?.consolidationRuns || []).map((r) => (
                  <tr key={String(r.id)} className="hover:bg-slate-50 dark:hover:bg-[#1B2633]">
                    <td className="px-4 py-2.5 font-mono tabular-nums text-slate-900 dark:text-white">{String(r.period_code)}</td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{String(r.reporting_currency)}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{Number(r.total_gross_cash_decimal ?? 0).toLocaleString('id-ID')}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">{Number(r.total_eliminations_decimal ?? 0).toLocaleString('id-ID')}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">{Number(r.total_consolidated_cash_decimal ?? 0).toLocaleString('id-ID')}</td>
                    <td className="px-4 py-2.5 text-slate-700 dark:text-slate-200">{String(r.status)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// DASHBOARD 17 — APPROVAL & GOVERNANCE
// ============================================================================
export const ApprovalGovernanceVisual: React.FC<ExtendedDashProps> = ({
  token,
  tenantId,
  currency,
  isDark,
  bundle,
  onNavigate,
}) => {
  const { data, loading, error, reload } = useExtendedVisuals(token, tenantId, currency);
  const ag = data?.approvalGovernance;

  const statusMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const row of ag?.txStatusCounts || []) m.set(row.status, row.total);
    return m;
  }, [ag]);

  const pendingCount = (statusMap.get('SUBMITTED') ?? 0) + (statusMap.get('UNDER_REVIEW') ?? 0) +
    (ag?.workflows || []).filter((w) => ['SUBMITTED', 'UNDER_REVIEW', 'PENDING'].includes(String(w.status))).length;
  const approvedCount = (statusMap.get('APPROVED') ?? 0) + (statusMap.get('POSTED') ?? 0) +
    (ag?.workflows || []).filter((w) => ['APPROVED', 'EXECUTED'].includes(String(w.status))).length;
  const rejectedCount = (statusMap.get('REJECTED') ?? 0) +
    (ag?.workflows || []).filter((w) => String(w.status) === 'REJECTED').length;
  const totalDecisions = approvedCount + rejectedCount;
  const approvalRate = totalDecisions > 0 ? Math.round((approvedCount / totalDecisions) * 100) : 100;

  const funnelData = useMemo(() => {
    const totalTx = (ag?.txStatusCounts || []).reduce((a, b) => a + b.total, 0);
    const submittedOrBeyond = Math.max(0, totalTx - (statusMap.get('DRAFT') ?? 0));
    const approved = (statusMap.get('APPROVED') ?? 0) + (statusMap.get('POSTED') ?? 0);
    const posted = statusMap.get('POSTED') ?? approved;
    return [
      { name: 'Total Dibuat', value: totalTx },
      { name: 'Diajukan (Submit)', value: submittedOrBeyond },
      { name: 'Disetujui (Maker-Checker)', value: approved },
      { name: 'Tercatat / Posted', value: posted },
    ].filter((d) => d.value > 0);
  }, [ag, statusMap]);

  if (loading && !data) {
    return <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">Memuat Dashboard Approval &amp; Governance...</div>;
  }

  return (
    <div className="space-y-4">
      <DashHeader
        indexLabel="Dashboard 17"
        title="Approval & Governance"
        subtitle="Pemantauan antrean persetujuan multi-level, kepatuhan maker-checker, delegasi SLA & aktivitas audit trail."
        meta={`${ag?.totalAuditLogs ?? 0} entri audit append-only`}
        onReload={reload}
        actionLabel="Pusat Persetujuan"
        onAction={() => onNavigate('approval')}
      />

      {error && (
        <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiTile
          label="Menunggu Persetujuan"
          value={String(pendingCount)}
          note={`${bundle?.analytics?.counts?.pendingApprovals ?? 0} transaksi kas pending`}
          tone={pendingCount > 0 ? 'warning' : 'positive'}
        />
        <KpiTile label="Tingkat Persetujuan" value={`${approvalRate}%`} note={`${approvedCount} disetujui`} tone="positive" />
        <KpiTile
          label="Transaksi Ditolak"
          value={String(rejectedCount)}
          note="Wajib alasan penolakan teraudit"
          tone={rejectedCount > 0 ? 'danger' : 'neutral'}
        />
        <KpiTile
          label="Delegasi Aktif"
          value={String((ag?.delegations || []).filter((d) => Boolean(d.is_active)).length)}
          note="Atur SLA & delegasi di Enterprise Hub"
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <FinancialFunnelChart
          title="Corong Workflow Persetujuan (Maker-Checker)"
          subtitle="Konversi dari draft hingga posted"
          isDark={isDark}
          dataTag="Data Aktual"
          sourceLabel="cash_transactions"
          data={funnelData}
        />
        <FinancialLineChart
          title="Aktivitas Jejak Audit Harian (14 Hari Terakhir)"
          subtitle="Seluruh perubahan data penting tercatat append-only"
          isDark={isDark}
          dataTag="Data Aktual"
          sourceLabel="audit_logs"
          categories={(ag?.auditByDay || []).map((d) => d.day)}
          series={[{ name: 'Entri Audit', data: (ag?.auditByDay || []).map((d) => d.total) }]}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <FinancialBarChart
          title="Top 10 Aksi Audit Trail"
          subtitle="Frekuensi aktivitas teraudit per jenis aksi"
          isDark={isDark}
          dataTag="Data Aktual"
          sourceLabel="audit_logs"
          categories={(ag?.auditByAction || []).map((a) => a.action.slice(0, 26))}
          series={[{ name: 'Jumlah', data: (ag?.auditByAction || []).map((a) => a.total) }]}
          horizontal
        />
        <FinancialGauge
          title="Kepatuhan Maker-Checker & Approval Rate"
          subtitle="Persentase transaksi yang lolos persetujuan tanpa penolakan"
          isDark={isDark}
          dataTag="Data Aktual"
          sourceLabel="cash_transactions, enterprise_approval_workflows"
          value={approvalRate}
          min={0}
          max={100}
          unit="%"
        />
      </div>
    </div>
  );
};

// ============================================================================
// DASHBOARD 18 — SYSTEM MONITORING
// ============================================================================
export const SystemMonitoringVisual: React.FC<ExtendedDashProps> = ({
  token,
  tenantId,
  currency,
  isDark,
  onNavigate,
}) => {
  const { data, loading, error, reload } = useExtendedVisuals(token, tenantId, currency);
  const sm = data?.systemMonitoring;

  const connectorSegments = useMemo(() => {
    const list = sm?.connectors || [];
    const connected = list.filter((c) => String(c.status) === 'CONNECTED').length;
    const configured = list.filter((c) => String(c.status) === 'CONFIGURED').length;
    const err = list.filter((c) => String(c.status) === 'ERROR').length;
    const rest = Math.max(0, list.length - connected - configured - err);
    return [
      { label: 'Terhubung', count: connected, color: '#35C78A' },
      { label: 'Terkonfigurasi', count: configured, color: '#438DFF' },
      { label: 'Belum Aktif', count: rest, color: '#8C9AB0' },
      { label: 'Error', count: err, color: '#F06470' },
    ];
  }, [sm]);

  const backupTrend = useMemo(
    () =>
      [...(sm?.backups || [])]
        .reverse()
        .map((b) => ({
          label: String(b.created_at || '').slice(5, 16),
          mb: Number((Number(b.file_size_bytes ?? 0) / (1024 * 1024)).toFixed(2)),
        })),
    [sm]
  );

  const uptimeMinutes = Math.floor((sm?.uptimeSeconds ?? 0) / 60);

  if (loading && !data) {
    return <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">Memuat Dashboard System Monitoring...</div>;
  }

  return (
    <div className="space-y-4">
      <DashHeader
        indexLabel="Dashboard 18"
        title="System Monitoring"
        subtitle="Kesehatan aplikasi, skema SQLite & Supabase RLS, status konektor, jadwal laporan, backup DR & log keamanan."
        meta={`Node ${sm?.nodeVersion || '-'} · Uptime ${uptimeMinutes} menit`}
        onReload={reload}
        actionLabel="Tata Kelola & Backup"
        onAction={() => onNavigate('governance')}
      />

      {error && (
        <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiTile
          label="Skema SQLite Aktif"
          value={`${sm?.sqliteMigrations ?? 0} migrasi`}
          note={`${sm?.sqliteTables ?? 0} tabel · WAL auto-recovery`}
          tone="positive"
        />
        <KpiTile
          label="Paritas Supabase RLS"
          value={`${sm?.supabaseMigrationCount ?? 0} SQL`}
          note={`${sm?.supabaseRlsPoliciesCount ?? 0} policy RLS · ${sm?.supabaseConfigured ? 'Cloud Aktif' : 'Lokal SQLite'}`}
        />
        <KpiTile
          label="Memori Runtime (RSS)"
          value={`${sm?.memoryRssMb ?? 0} MB`}
          note={`Heap terpakai: ${sm?.memoryHeapUsedMb ?? 0} MB`}
        />
        <KpiTile
          label="Backup & DR Drills"
          value={`${sm?.backups.length ?? 0} / ${sm?.drDrills.length ?? 0}`}
          note={`${sm?.scheduledReportsCount ?? 0} jadwal laporan · ${sm?.automationRulesCount ?? 0} aturan`}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <FinancialDotMatrixChart
          title="Status Konektor Eksternal (Bank / ERP / Pasar)"
          subtitle="Klasifikasi kesiapan seluruh adapter konektor tenant"
          isDark={isDark}
          dataTag="Data Aktual"
          sourceLabel="external_connectors"
          segments={connectorSegments}
        />
        <FinancialBarChart
          title="Ukuran Snapshot Backup Database (MB)"
          subtitle="Snapshot konsisten VACUUM INTO terverifikasi SHA-256"
          isDark={isDark}
          dataTag="Data Aktual"
          sourceLabel="backup_snapshots"
          categories={backupTrend.map((b) => b.label)}
          series={[{ name: 'Ukuran (MB)', data: backupTrend.map((b) => b.mb) }]}
        />
      </div>

      <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#DCE3EC] dark:border-[#293544] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Log Aktivitas Keamanan &amp; Autentikasi Terkini</h3>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {(sm?.securityEvents || []).length} kejadian terakhir
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-[#111821] text-slate-600 dark:text-slate-300 border-b border-[#DCE3EC] dark:border-[#293544]">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium">Waktu</th>
                <th className="text-left px-4 py-2.5 font-medium">Aksi</th>
                <th className="text-left px-4 py-2.5 font-medium">Aktor</th>
                <th className="text-left px-4 py-2.5 font-medium">Entitas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE3EC] dark:divide-[#293544]">
              {(sm?.securityEvents || []).length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-5 text-center text-slate-500 dark:text-slate-400">
                    Belum ada kejadian keamanan tercatat pada tenant ini.
                  </td>
                </tr>
              ) : (
                (sm?.securityEvents || []).map((ev) => (
                  <tr key={String(ev.id)} className="hover:bg-slate-50 dark:hover:bg-[#1B2633]">
                    <td className="px-4 py-2.5 font-mono tabular-nums text-slate-500 dark:text-slate-400">{String(ev.created_at || '').slice(0, 19)}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-white">{String(ev.action)}</td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{String(ev.actor_email || '-')}</td>
                    <td className="px-4 py-2.5 text-slate-500 dark:text-slate-400">{String(ev.entity || '-')}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

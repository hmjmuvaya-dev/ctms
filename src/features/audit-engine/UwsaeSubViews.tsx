import React, { useMemo, useState } from 'react';
import * as echarts from 'echarts';
import {
  ChevronDown,
  ChevronRight,
  Download,
  FileCode2,
  FileJson,
  FileSpreadsheet,
  GitCompare,
  Printer,
  Search,
} from 'lucide-react';
import { EChartCard } from '../../components/charts/EChartCard';
import { escapeHtml, getChartPalette } from '../../lib/charts/chartTheme';
import {
  AuditFindingRecord,
  AuditRunComparison,
  AuditRunDetail,
  AuditRunSummaryItem,
  RemediationStatus,
} from '../../types/uwsae';

export function statusColorClass(status: string): string {
  switch (status) {
    case 'PASS':
    case 'COMPLETED':
    case 'RESOLVED':
      return 'text-emerald-600 dark:text-emerald-400';
    case 'FAIL':
    case 'FAILED':
    case 'CRITICAL':
      return 'text-rose-600 dark:text-rose-400';
    case 'WARNING':
    case 'HIGH':
    case 'PAUSED':
    case 'IN_PROGRESS':
      return 'text-amber-600 dark:text-amber-400';
    case 'MEDIUM':
      return 'text-sky-600 dark:text-sky-400';
    default:
      return 'text-slate-500 dark:text-slate-400';
  }
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

/* ============================================================================
 * 4. FINDINGS & VULNERABILITY CENTER + 5x5 RISK HEATMAP
 * ============================================================================ */
export const FindingsSubView: React.FC<{
  run: AuditRunDetail;
  isDark: boolean;
  onUpdateFinding: (findingId: string, status: RemediationStatus, notes?: string) => Promise<void>;
}> = ({ run, isDark, onUpdateFinding }) => {
  const palette = getChartPalette(isDark);
  const [sevFilter, setSevFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return run.findings.filter((f) => {
      if (sevFilter !== 'ALL' && f.severity !== sevFilter) return false;
      if (statusFilter !== 'ALL' && f.remediationStatus !== statusFilter) return false;
      if (q) {
        const hay = `${f.findingCode} ${f.title} ${f.module} ${f.affectedFile ?? ''} ${f.rootCause}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [run.findings, sevFilter, statusFilter, query]);

  // 5x5 Risk Assessment Matrix Heatmap option (Likelihood 1..5 x Impact 1..5)
  const riskHeatmapOption = useMemo<echarts.EChartsOption>(() => {
    const counts = new Map<string, number>();
    for (const f of run.findings) {
      if (f.remediationStatus === 'RESOLVED') continue;
      const key = `${f.likelihood - 1}:${f.impact - 1}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const data: Array<[number, number, number, number]> = [];
    for (let l = 0; l < 5; l++) {
      for (let i = 0; i < 5; i++) {
        const riskVal = (l + 1) * (i + 1);
        const cnt = counts.get(`${l}:${i}`) ?? 0;
        data.push([i, l, riskVal, cnt]);
      }
    }

    return {
      tooltip: {
        backgroundColor: palette.tooltipBg,
        borderColor: palette.tooltipBorder,
        textStyle: { color: palette.tooltipText, fontFamily: palette.fontSans, fontSize: 12 },
        formatter: (params: unknown) => {
          const p = params as { value: [number, number, number, number] };
          const [impIdx, likIdx, score, cnt] = p.value;
          const cat = score >= 20 ? 'CRITICAL' : score >= 15 ? 'HIGH' : score >= 8 ? 'MEDIUM' : 'LOW';
          return `<div><strong>Skor Risiko ${escapeHtml(score)}/25 (${escapeHtml(cat)})</strong><br/>Likelihood: ${escapeHtml(likIdx + 1)} · Impact: ${escapeHtml(impIdx + 1)}<br/>Temuan Aktif: <strong>${escapeHtml(cnt)}</strong></div>`;
        },
      },
      grid: { top: 18, right: 20, bottom: 42, left: 68 },
      xAxis: {
        type: 'category',
        name: 'Impact (1–5)',
        nameLocation: 'middle',
        nameGap: 26,
        nameTextStyle: { color: palette.textSecondary, fontSize: 11 },
        data: ['1 Minimal', '2 Minor', '3 Moderat', '4 Mayor', '5 Kritis'],
        axisLabel: { color: palette.textSecondary, fontSize: 10 },
        axisLine: { lineStyle: { color: palette.border } },
      },
      yAxis: {
        type: 'category',
        name: 'Likelihood',
        nameTextStyle: { color: palette.textSecondary, fontSize: 11 },
        data: ['1 Jarang', '2 Rendah', '3 Sedang', '4 Tinggi', '5 Pasti'],
        axisLabel: { color: palette.textSecondary, fontSize: 10 },
        axisLine: { lineStyle: { color: palette.border } },
      },
      visualMap: {
        show: false,
        min: 1,
        max: 25,
        dimension: 2,
        pieces: [
          { min: 1, max: 7, color: isDark ? '#14332A' : '#D1FAE5' },
          { min: 8, max: 14, color: isDark ? '#3B2F12' : '#FEF3C7' },
          { min: 15, max: 19, color: isDark ? '#4A2511' : '#FFEDD5' },
          { min: 20, max: 25, color: isDark ? '#4C1821' : '#FFE4E6' },
        ],
      },
      series: [
        {
          type: 'heatmap',
          data,
          itemStyle: { borderColor: palette.bgCard, borderWidth: 2, borderRadius: 4 },
          label: {
            show: true,
            fontFamily: palette.fontMono,
            fontSize: 11,
            color: palette.textPrimary,
            formatter: (params: unknown) => {
              const p = params as { value: [number, number, number, number] };
              return p.value[3] > 0 ? `${p.value[3]} (${p.value[2]})` : `${p.value[2]}`;
            },
          },
        },
      ],
    };
  }, [run.findings, palette, isDark]);

  const handleStatusChange = async (f: AuditFindingRecord, next: RemediationStatus) => {
    setSavingId(f.id);
    try {
      await onUpdateFinding(f.id, next, f.notes);
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <EChartCard
            title="Matriks Risiko 5×5 (Likelihood × Impact)"
            subtitle="Format sel: jumlah temuan aktif (skor risiko 1–25)"
            option={riskHeatmapOption}
            isDark={isDark}
            height={270}
            dataTag="Data Aktual"
            sourceLabel="UWSAE Risk Engine"
          />
        </div>
        <div className="lg:col-span-7 rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Ringkasan Distribusi Severity & Remediasi</h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Mengubah status temuan ke RESOLVED secara otomatis menghitung ulang skor berbobot & Critical Gate.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              { label: 'CRITICAL', val: run.counts.critical, cls: 'text-rose-600 dark:text-rose-400' },
              { label: 'HIGH', val: run.counts.high, cls: 'text-amber-600 dark:text-amber-400' },
              { label: 'MEDIUM', val: run.counts.medium, cls: 'text-sky-600 dark:text-sky-400' },
              { label: 'LOW', val: run.counts.low, cls: 'text-slate-700 dark:text-slate-300' },
              { label: 'TOTAL RECORD', val: run.findings.length, cls: 'text-slate-900 dark:text-slate-100' },
            ].map((item) => (
              <div key={item.label} className="rounded-lg border border-[#DCE3EC] bg-slate-50 p-3 dark:border-[#293544] dark:bg-[#0F151D]">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{item.label}</div>
                <div className={`mt-1 font-mono text-2xl font-bold tabular-nums ${item.cls}`}>{item.val}</div>
              </div>
            ))}
          </div>
          <div className="mt-4 border-t border-[#DCE3EC] pt-3 text-xs text-slate-600 dark:border-[#293544] dark:text-slate-300">
            <span className="font-semibold">Ambang Risiko:</span>{' '}
            <span className="font-mono">20–25 CRITICAL</span> · <span className="font-mono">15–19 HIGH</span> ·{' '}
            <span className="font-mono">8–14 MEDIUM</span> · <span className="font-mono">1–7 LOW</span>.
            Temuan rahasia/secret selalu disensor otomatis (<span className="font-mono">***REDACTED***</span>).
          </div>
        </div>
      </div>

      {/* Filters & Register Table */}
      <div className="rounded-xl border border-[#DCE3EC] bg-white dark:border-[#293544] dark:bg-[#151D27]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE3EC] p-3.5 dark:border-[#293544]">
          <div className="relative min-w-[220px] flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari kode, judul, file, akar masalah..."
              aria-label="Cari temuan audit"
              className="w-full rounded-lg border border-[#DCE3EC] bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-[#293544] dark:bg-[#0B0F14] dark:text-slate-100"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={sevFilter}
              onChange={(e) => setSevFilter(e.target.value)}
              aria-label="Filter severity temuan"
              className="rounded-lg border border-[#DCE3EC] bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 dark:border-[#293544] dark:bg-[#0B0F14] dark:text-slate-200"
            >
              <option value="ALL">Semua Severity</option>
              <option value="CRITICAL">CRITICAL</option>
              <option value="HIGH">HIGH</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="LOW">LOW</option>
              <option value="INFO">INFO</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter status remediasi"
              className="rounded-lg border border-[#DCE3EC] bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 dark:border-[#293544] dark:bg-[#0B0F14] dark:text-slate-200"
            >
              <option value="ALL">Semua Status</option>
              <option value="OPEN">OPEN</option>
              <option value="IN_PROGRESS">IN_PROGRESS</option>
              <option value="RESOLVED">RESOLVED</option>
              <option value="ACCEPTED_RISK">ACCEPTED_RISK</option>
            </select>
            <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {filtered.length}/{run.findings.length}
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#DCE3EC] bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-[#293544] dark:bg-[#111821] dark:text-slate-400">
                <th className="w-8 px-3 py-2.5" />
                <th className="px-3 py-2.5">Kode</th>
                <th className="px-3 py-2.5">Severity · Prio</th>
                <th className="px-3 py-2.5">Risiko</th>
                <th className="px-3 py-2.5">Temuan & Lokasi</th>
                <th className="px-3 py-2.5">Dimensi</th>
                <th className="px-3 py-2.5">Status Remediasi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE3EC] dark:divide-[#293544]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                    {run.findings.length === 0
                      ? 'Tidak ada temuan/kerentanan yang tercatat pada sesi audit ini.'
                      : 'Tidak ada temuan yang cocok dengan filter pencarian.'}
                  </td>
                </tr>
              ) : (
                filtered.map((f) => {
                  const isOpen = expandedId === f.id;
                  return (
                    <React.Fragment key={f.id}>
                      <tr className="hover:bg-slate-50/70 dark:hover:bg-[#1B2633]/50">
                        <td className="px-3 py-2.5">
                          <button
                            type="button"
                            onClick={() => setExpandedId(isOpen ? null : f.id)}
                            aria-label={isOpen ? `Tutup detail ${f.findingCode}` : `Buka detail ${f.findingCode}`}
                            className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                          >
                            {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                          </button>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                          {f.findingCode}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] font-semibold">
                          <span className={statusColorClass(f.severity)}>{f.severity}</span>
                          <span className="mx-1 text-slate-500">·</span>
                          <span className="text-slate-600 dark:text-slate-300">{f.remediationPriority}</span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono tabular-nums text-[11px]">
                          <span className={statusColorClass(f.riskCategory)}>{f.riskScore}/25</span>
                          <span className="ml-1 text-slate-500">({f.likelihood}×{f.impact})</span>
                        </td>
                        <td className="px-3 py-2.5">
                          <button
                            type="button"
                            onClick={() => setExpandedId(isOpen ? null : f.id)}
                            className="text-left font-medium text-slate-900 hover:text-cyan-600 dark:text-slate-100 dark:hover:text-cyan-400"
                          >
                            {f.title}
                          </button>
                          <div className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {f.affectedFile ? `${f.affectedFile}${f.affectedLine ? `:${f.affectedLine}` : ''}` : f.module}
                            {f.cvssScore !== null ? ` · CVSS ${f.cvssScore}` : ''}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-slate-600 dark:text-slate-300">{f.dimension}</td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <select
                            value={f.remediationStatus}
                            disabled={savingId === f.id}
                            aria-label={`Ubah status remediasi ${f.findingCode}`}
                            onChange={(e) => void handleStatusChange(f, e.target.value as RemediationStatus)}
                            className={`rounded border border-[#DCE3EC] bg-transparent px-2 py-1 font-mono text-[11px] font-semibold dark:border-[#293544] ${statusColorClass(f.remediationStatus)}`}
                          >
                            <option value="OPEN">OPEN</option>
                            <option value="IN_PROGRESS">IN_PROGRESS</option>
                            <option value="RESOLVED">RESOLVED</option>
                            <option value="ACCEPTED_RISK">ACCEPTED_RISK</option>
                          </select>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-slate-50/70 dark:bg-[#0F151D]">
                          <td colSpan={7} className="px-6 py-4">
                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                              <div className="space-y-2 text-xs">
                                <div>
                                  <span className="font-semibold text-slate-700 dark:text-slate-200">Gejala:</span>{' '}
                                  <span className="text-slate-600 dark:text-slate-300">{f.symptom || f.description}</span>
                                </div>
                                <div>
                                  <span className="font-semibold text-slate-700 dark:text-slate-200">Akar Masalah (RCA):</span>{' '}
                                  <span className="text-slate-600 dark:text-slate-300">{f.rootCause}</span>
                                </div>
                                <div>
                                  <span className="font-semibold text-slate-700 dark:text-slate-200">Dampak Teknis:</span>{' '}
                                  <span className="text-slate-600 dark:text-slate-300">{f.technicalImpact}</span>
                                </div>
                                <div>
                                  <span className="font-semibold text-slate-700 dark:text-slate-200">Dampak Bisnis:</span>{' '}
                                  <span className="text-slate-600 dark:text-slate-300">{f.businessImpact}</span>
                                </div>
                              </div>
                              <div className="space-y-2 text-xs">
                                <div>
                                  <span className="font-semibold text-slate-700 dark:text-slate-200">Langkah Reproduksi:</span>{' '}
                                  <span className="text-slate-600 dark:text-slate-300">{f.reproductionSteps}</span>
                                </div>
                                <div>
                                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">Solusi Rekomendasi:</span>{' '}
                                  <span className="text-slate-600 dark:text-slate-300">{f.proposedSolution}</span>
                                </div>
                                <div>
                                  <span className="font-semibold text-slate-700 dark:text-slate-200">Kriteria Validasi:</span>{' '}
                                  <span className="text-slate-600 dark:text-slate-300">{f.validationCriteria}</span>
                                </div>
                                {f.evidenceText && (
                                  <pre className="mt-2 max-h-32 overflow-auto rounded-lg border border-[#DCE3EC] bg-white p-2 font-mono text-[10.5px] text-slate-700 dark:border-[#293544] dark:bg-[#0B0F14] dark:text-slate-300">
                                    {f.evidenceText}
                                  </pre>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 5. PERFORMANCE OBSERVATORY
 * ============================================================================ */
export const PerformanceSubView: React.FC<{
  run: AuditRunDetail;
  isDark: boolean;
}> = ({ run, isDark }) => {
  const palette = getChartPalette(isDark);
  const perf = run.performance;

  const latencyOption = useMemo<echarts.EChartsOption | null>(() => {
    if (!perf || perf.apiBenchmarks.length === 0) return null;
    const labels = perf.apiBenchmarks.map((b) => `${b.endpoint.split('?')[0]}\n(c=${b.concurrency})`);
    return {
      tooltip: {
        trigger: 'axis',
        backgroundColor: palette.tooltipBg,
        borderColor: palette.tooltipBorder,
        textStyle: { color: palette.tooltipText, fontSize: 12 },
      },
      legend: { top: 0, textStyle: { color: palette.textSecondary, fontSize: 11 } },
      grid: { top: 34, right: 18, bottom: 42, left: 48 },
      xAxis: {
        type: 'category',
        data: labels,
        axisLabel: { color: palette.textSecondary, fontSize: 10 },
        axisLine: { lineStyle: { color: palette.border } },
      },
      yAxis: {
        type: 'value',
        name: 'ms',
        nameTextStyle: { color: palette.textSecondary, fontSize: 10 },
        axisLabel: { color: palette.textSecondary, fontFamily: palette.fontMono, fontSize: 10 },
        splitLine: { lineStyle: { color: palette.gridLine } },
      },
      series: [
        { name: 'Avg', type: 'bar', data: perf.apiBenchmarks.map((b) => b.avgMs), itemStyle: { color: palette.cyan } },
        { name: 'P50', type: 'bar', data: perf.apiBenchmarks.map((b) => b.p50Ms), itemStyle: { color: palette.teal } },
        { name: 'P90', type: 'bar', data: perf.apiBenchmarks.map((b) => b.p90Ms), itemStyle: { color: palette.blue } },
        { name: 'P95', type: 'bar', data: perf.apiBenchmarks.map((b) => b.p95Ms), itemStyle: { color: palette.yellow } },
        { name: 'P99', type: 'bar', data: perf.apiBenchmarks.map((b) => b.p99Ms), itemStyle: { color: palette.red } },
      ],
    };
  }, [perf, palette]);

  const chunkOption = useMemo<echarts.EChartsOption | null>(() => {
    if (!perf || perf.largestChunks.length === 0) return null;
    const top = perf.largestChunks.slice(0, 8).reverse();
    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: palette.tooltipBg,
        borderColor: palette.tooltipBorder,
        textStyle: { color: palette.tooltipText, fontSize: 12 },
      },
      grid: { top: 12, right: 32, bottom: 26, left: 165 },
      xAxis: {
        type: 'value',
        name: 'KB',
        axisLabel: { color: palette.textSecondary, fontFamily: palette.fontMono, fontSize: 10 },
        splitLine: { lineStyle: { color: palette.gridLine } },
      },
      yAxis: {
        type: 'category',
        data: top.map((c) => c.file.replace('assets/', '')),
        axisLabel: { color: palette.textSecondary, fontFamily: palette.fontMono, fontSize: 10 },
        axisLine: { lineStyle: { color: palette.border } },
      },
      series: [
        {
          name: 'Ukuran Raw (KB)',
          type: 'bar',
          data: top.map((c) => c.kb),
          itemStyle: { color: palette.purple, borderRadius: [0, 3, 3, 0] },
        },
      ],
    };
  }, [perf, palette]);

  if (!perf) {
    return (
      <div className="rounded-xl border border-[#DCE3EC] bg-white p-8 text-center text-sm text-slate-500 dark:border-[#293544] dark:bg-[#151D27] dark:text-slate-400">
        Modul Performance belum dieksekusi pada sesi audit ini. Jalankan audit penuh atau modul <span className="font-mono">performance</span>.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="rounded-xl border border-[#DCE3EC] bg-white p-3.5 dark:border-[#293544] dark:bg-[#151D27]">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Bundle JS (dist/)</div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {perf.distExists ? `${(perf.jsBundleBytes / 1024).toFixed(0)} KB` : 'N/A'}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">{perf.chunkCount} chunk aset</div>
        </div>
        <div className="rounded-xl border border-[#DCE3EC] bg-white p-3.5 dark:border-[#293544] dark:bg-[#151D27]">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Bundle CSS</div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {perf.distExists ? `${(perf.cssBundleBytes / 1024).toFixed(1)} KB` : 'N/A'}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">Tailwind v4 output</div>
        </div>
        <div className="rounded-xl border border-[#DCE3EC] bg-white p-3.5 dark:border-[#293544] dark:bg-[#151D27]">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Node.js RSS Memory</div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {perf.runtimeResources.rssMb} MB
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
            Heap {perf.runtimeResources.heapUsedMb}/{perf.runtimeResources.heapTotalMb} MB
          </div>
        </div>
        <div className="rounded-xl border border-[#DCE3EC] bg-white p-3.5 dark:border-[#293544] dark:bg-[#151D27]">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Host CPU Load (1m)</div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {perf.runtimeResources.cpuLoad1m}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">{perf.runtimeResources.cpuCount} core · {perf.runtimeResources.nodeVersion}</div>
        </div>
        <div className="rounded-xl border border-[#DCE3EC] bg-white p-3.5 dark:border-[#293544] dark:bg-[#151D27]">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Core Web Vitals (Lab)</div>
          <div className={`mt-1 font-mono text-xl font-bold ${statusColorClass(perf.coreWebVitals.status)}`}>
            {perf.coreWebVitals.status}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            API TTFB avg: {perf.coreWebVitals.ttfbMs !== null ? `${perf.coreWebVitals.ttfbMs}ms` : 'N/A'}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <EChartCard
          title="Persentil Latensi API Nyata (ms)"
          subtitle="Pengukuran loopback terkendali: Avg, P50, P90, P95, P99"
          option={latencyOption}
          isDark={isDark}
          height={290}
          dataTag="Data Aktual"
          emptyMessage="Aktifkan benchmark API lokal untuk menampilkan persentil latensi."
        />
        <EChartCard
          title="Distribusi Chunk Bundle Terbesar (Raw KB)"
          subtitle="Artefak produksi dist/assets (sebelum kompresi gzip/brotli)"
          option={chunkOption}
          isDark={isDark}
          height={290}
          dataTag="Data Aktual"
          emptyMessage="Jalankan `npm run build` agar folder dist/ dapat dianalisis."
        />
      </div>

      {/* Load Profiles + SQLite Query Benchmarks */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Profil Uji Beban (Load & Stress)</h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Profil tanpa tool k6 berstatus jujur BLOCKED — tidak ada angka RPS yang difabrikasi.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#DCE3EC] text-[11px] text-slate-500 dark:border-[#293544] dark:text-slate-400">
                  <th className="py-2 pr-2">Profil</th>
                  <th className="py-2 pr-2">Status</th>
                  <th className="py-2 pr-2 text-right">P95</th>
                  <th className="py-2 text-right">RPS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE3EC] dark:divide-[#293544]">
                {perf.loadProfiles.map((lp) => (
                  <tr key={lp.profile}>
                    <td className="py-2 pr-2">
                      <div className="font-medium text-slate-800 dark:text-slate-200">{lp.profile}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{lp.note}</div>
                    </td>
                    <td className={`py-2 pr-2 font-mono text-[11px] font-semibold ${statusColorClass(lp.status)}`}>
                      {lp.status}
                    </td>
                    <td className="py-2 pr-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {lp.p95Ms !== undefined ? `${lp.p95Ms}ms` : '-'}
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {lp.rps !== undefined ? `${lp.rps}/s` : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Benchmark Query SQLite (15 Iterasi)</h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Durasi eksekusi query langsung terhadap engine `node:sqlite`.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#DCE3EC] text-[11px] text-slate-500 dark:border-[#293544] dark:text-slate-400">
                  <th className="py-2 pr-2">Query</th>
                  <th className="py-2 pr-2 text-right">Baris</th>
                  <th className="py-2 pr-2 text-right">Avg (ms)</th>
                  <th className="py-2 text-right">P95 (ms)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE3EC] dark:divide-[#293544]">
                {perf.sqliteBenchmarks.map((q) => (
                  <tr key={q.queryName}>
                    <td className="py-2 pr-2 font-mono text-[11px] text-slate-800 dark:text-slate-200">{q.queryName}</td>
                    <td className="py-2 pr-2 text-right font-mono tabular-nums text-slate-500">{q.rowCount}</td>
                    <td className="py-2 pr-2 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">{q.avgMs}</td>
                    <td className="py-2 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">{q.p95Ms}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 rounded-lg border border-[#DCE3EC] bg-slate-50 p-3 text-xs text-slate-600 dark:border-[#293544] dark:bg-[#0F151D] dark:text-slate-300">
            <strong>Core Web Vitals Notice:</strong> {perf.coreWebVitals.reason}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 6. COMPATIBILITY & ACCESSIBILITY (WCAG 2.2 AA) MATRIX
 * ============================================================================ */
export const CompatibilitySubView: React.FC<{ run: AuditRunDetail }> = ({ run }) => {
  const compat = run.compatibility;
  if (!compat) {
    return (
      <div className="rounded-xl border border-[#DCE3EC] bg-white p-8 text-center text-sm text-slate-500 dark:border-[#293544] dark:bg-[#151D27] dark:text-slate-400">
        Modul Accessibility / Compatibility belum dijalankan pada sesi audit ini.
      </div>
    );
  }
  const m = compat.staticA11yMetrics;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 text-xs text-slate-600 dark:border-[#293544] dark:bg-[#151D27] dark:text-slate-300">
        <strong className="text-slate-900 dark:text-slate-100">Pemisahan Jujur Otomatis vs Manual:</strong>{' '}
        {compat.automatedVsManualNote}
      </div>

      {/* Static A11y KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { k: 'HTML lang', v: m.hasHtmlLang ? 'PASS' : 'MISSING', ok: m.hasHtmlLang },
          { k: 'Pinch-Zoom', v: m.blocksPinchZoom ? 'BLOCKED' : 'ALLOWED', ok: !m.blocksPinchZoom },
          { k: 'img tanpa alt', v: `${m.imgMissingAlt}/${m.imgCount}`, ok: m.imgMissingAlt === 0 },
          { k: 'Dialog aria-modal', v: `${m.dialogCount - m.dialogMissingAriaModal}/${m.dialogCount}`, ok: m.dialogMissingAriaModal === 0 },
          { k: 'Icon btn suspect', v: String(m.iconButtonSuspects), ok: m.iconButtonSuspects === 0 },
          { k: 'Focus / Motion', v: `${m.hasFocusVisibleSupport ? 'F✓' : 'F✗'} · ${m.hasReducedMotionSupport ? 'M✓' : 'M✗'}`, ok: m.hasFocusVisibleSupport },
        ].map((item) => (
          <div key={item.k} className="rounded-xl border border-[#DCE3EC] bg-white p-3 dark:border-[#293544] dark:bg-[#151D27]">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{item.k}</div>
            <div className={`mt-1 font-mono text-base font-bold tabular-nums ${item.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
              {item.v}
            </div>
          </div>
        ))}
      </div>

      {/* WCAG 2.2 AA Contrast Ratios */}
      <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Verifikasi Matematis Rasio Kontras WCAG 2.2 AA (Luminansi Relatif)
        </h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#DCE3EC] text-[11px] text-slate-500 dark:border-[#293544] dark:text-slate-400">
                <th className="py-2 pr-3">Tema</th>
                <th className="py-2 pr-3">Pasangan Token</th>
                <th className="py-2 pr-3">Pratinjau</th>
                <th className="py-2 pr-3 text-right">Rasio</th>
                <th className="py-2 pr-3 text-right">Min AA</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE3EC] dark:divide-[#293544]">
              {compat.contrastChecks.map((c) => (
                <tr key={`${c.theme}-${c.pairName}`}>
                  <td className="py-2 pr-3 font-mono text-[11px] uppercase text-slate-600 dark:text-slate-300">{c.theme}</td>
                  <td className="py-2 pr-3 text-slate-800 dark:text-slate-200">{c.pairName}</td>
                  <td className="py-2 pr-3 font-mono text-[11px]">
                    <span
                      className="rounded px-2 py-0.5 border border-slate-500/30"
                      style={{ color: c.foreground, backgroundColor: c.background }}
                    >
                      Aa 123
                    </span>
                  </td>
                  <td className="py-2 pr-3 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {c.ratio}:1
                  </td>
                  <td className="py-2 pr-3 text-right font-mono tabular-nums text-slate-500">{c.requiredRatio}:1</td>
                  <td className={`py-2 font-mono text-[11px] font-semibold ${c.passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                    {c.passed ? 'PASS' : 'FAIL'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Browser Matrix & 9 Viewports */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Matriks Browser Desktop & Mobile</h3>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#DCE3EC] text-[11px] text-slate-500 dark:border-[#293544] dark:text-slate-400">
                  <th className="py-2 pr-2">Browser</th>
                  <th className="py-2 pr-2">Engine</th>
                  <th className="py-2 pr-2">Status Live</th>
                  <th className="py-2">Catatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE3EC] dark:divide-[#293544]">
                {compat.browsers.map((b) => (
                  <tr key={`${b.platform}-${b.browser}`}>
                    <td className="py-2 pr-2 font-medium text-slate-800 dark:text-slate-200">
                      {b.browser} <span className="text-[10px] text-slate-500">· {b.platform}</span>
                    </td>
                    <td className="py-2 pr-2 font-mono text-[11px] text-slate-500">{b.engine}</td>
                    <td className={`py-2 pr-2 font-mono text-[11px] font-semibold ${statusColorClass(b.status)}`}>{b.status}</td>
                    <td className="py-2 text-[11px] text-slate-500 dark:text-slate-400">{b.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Matriks 9 Viewport Responsif (320–1920px)</h3>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#DCE3EC] text-[11px] text-slate-500 dark:border-[#293544] dark:text-slate-400">
                  <th className="py-2 pr-2">Lebar</th>
                  <th className="py-2 pr-2">Kategori</th>
                  <th className="py-2 pr-2 text-right">Util CSS</th>
                  <th className="py-2">Live Render</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE3EC] dark:divide-[#293544]">
                {compat.viewports.map((v) => (
                  <tr key={v.widthPx}>
                    <td className="py-2 pr-2 font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                      {v.widthPx}px <span className="font-sans font-normal text-slate-500">· {v.label}</span>
                    </td>
                    <td className="py-2 pr-2 text-slate-600 dark:text-slate-300">{v.category}</td>
                    <td className="py-2 pr-2 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                      {v.cssClassesDetected}
                    </td>
                    <td className={`py-2 font-mono text-[11px] ${statusColorClass(v.liveRenderStatus)}`}>{v.liveRenderStatus}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 7. REPOSITORY INTELLIGENCE & 18-SECTION REPORTS
 * ============================================================================ */
export const RepoAndReportsSubView: React.FC<{
  run: AuditRunDetail;
  isDark: boolean;
  onExport: (format: 'json' | 'csv' | 'html') => Promise<void>;
}> = ({ run, isDark, onExport }) => {
  const palette = getChartPalette(isDark);
  const repo = run.repoSummary;
  const stack = run.stackSummary;

  const langOption = useMemo<echarts.EChartsOption | null>(() => {
    if (!repo || repo.languageBreakdown.length === 0) return null;
    return {
      tooltip: {
        trigger: 'item',
        backgroundColor: palette.tooltipBg,
        borderColor: palette.tooltipBorder,
        textStyle: { color: palette.tooltipText, fontSize: 12 },
      },
      legend: { bottom: 0, textStyle: { color: palette.textSecondary, fontSize: 11 } },
      series: [
        {
          type: 'pie',
          radius: ['48%', '72%'],
          center: ['50%', '44%'],
          label: { color: palette.textPrimary, fontSize: 11, formatter: '{b}: {d}%' },
          data: repo.languageBreakdown.map((l, idx) => ({
            name: l.language,
            value: l.lines,
            itemStyle: { color: palette.series[idx % palette.series.length] },
          })),
        },
      ],
    };
  }, [repo, palette]);

  return (
    <div className="space-y-4">
      {/* 18-Section Report Export Bar */}
      <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Ekspor Laporan Audit Komprehensif (18 Bagian)
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Seluruh ekspor HTML disanitasi anti-XSS dan CSV dinetralkan dari formula injection.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void onExport('html')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500"
            >
              <FileCode2 className="h-3.5 w-3.5" /> Unduh HTML
            </button>
            <button
              type="button"
              onClick={() => void onExport('json')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-[#293544] dark:text-slate-200 dark:hover:bg-[#1B2633]"
            >
              <FileJson className="h-3.5 w-3.5" /> Unduh JSON
            </button>
            <button
              type="button"
              onClick={() => void onExport('csv')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-[#293544] dark:text-slate-200 dark:hover:bg-[#1B2633]"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" /> Unduh CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-[#293544] dark:text-slate-200 dark:hover:bg-[#1B2633]"
            >
              <Printer className="h-3.5 w-3.5" /> Cetak / PDF
            </button>
          </div>
        </div>
      </div>

      {repo && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {[
            { label: 'Total Berkas', val: repo.totalFiles.toLocaleString('id-ID') },
            { label: 'Total Baris', val: repo.totalLines.toLocaleString('id-ID') },
            { label: 'API Routes', val: String(repo.apiRoutes.length) },
            { label: 'Migrasi SQLite/PG', val: `${repo.migrationFiles.sqlite} / ${repo.migrationFiles.supabase}` },
            { label: 'Circular Deps', val: String(repo.circularDependencies.length) },
            { label: 'Broken Imports', val: String(repo.brokenImports.length) },
          ].map((k) => (
            <div key={k.label} className="rounded-xl border border-[#DCE3EC] bg-white p-3 dark:border-[#293544] dark:bg-[#151D27]">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">{k.label}</div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">{k.val}</div>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <EChartCard
          title="Komposisi Bahasa Kode (Baris)"
          subtitle={repo?.scopeSubdir ? `Scope: ${repo.scopeSubdir}` : 'Full repository scan (mengabaikan .env rahasia)'}
          option={langOption}
          isDark={isDark}
          height={280}
          dataTag="Data Aktual"
        />

        {/* Stack Adapters Registry */}
        <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Adaptor Multi-Stack Terdeteksi (Python · JS/TS · DB · Infra · API)
          </h3>
          {stack ? (
            <div className="mt-3 max-h-[228px] overflow-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#DCE3EC] text-[11px] text-slate-500 dark:border-[#293544] dark:text-slate-400">
                    <th className="py-1.5 pr-2">Adaptor</th>
                    <th className="py-1.5 pr-2">Ekosistem</th>
                    <th className="py-1.5 pr-2">Status</th>
                    <th className="py-1.5">Rekomendasi Tool</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3EC] dark:divide-[#293544]">
                  {stack.adapters
                    .sort((a, b) => Number(b.detected) - Number(a.detected))
                    .map((a) => (
                      <tr key={a.id}>
                        <td className="py-1.5 pr-2 font-medium text-slate-800 dark:text-slate-200">{a.name}</td>
                        <td className="py-1.5 pr-2 font-mono text-[10.5px] text-slate-500">{a.ecosystem}</td>
                        <td className={`py-1.5 pr-2 font-mono text-[11px] font-semibold ${a.detected ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500'}`}>
                          {a.detected ? 'TERDETEKSI' : 'READY'}
                        </td>
                        <td className="py-1.5 font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                          {a.recommendedTools.slice(0, 3).join(', ')}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="mt-3 text-xs text-slate-500">Data stack belum tersedia.</p>
          )}
        </div>
      </div>

      {/* Tool Availability Table */}
      <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Ketersediaan Toolchain Container (Transparansi Honest Gate)
        </h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#DCE3EC] text-[11px] text-slate-500 dark:border-[#293544] dark:text-slate-400">
                <th className="py-2 pr-3">Tool / Binary</th>
                <th className="py-2 pr-3">Kategori</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Path / Dampak Bila Tidak Ada</th>
                <th className="py-2">Panduan Pasang</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE3EC] dark:divide-[#293544]">
              {run.toolAvailability.map((t) => (
                <tr key={t.tool}>
                  <td className="py-2 pr-3 font-medium text-slate-800 dark:text-slate-200">{t.tool}</td>
                  <td className="py-2 pr-3 font-mono text-[11px] text-slate-500">{t.category}</td>
                  <td className={`py-2 pr-3 font-mono text-[11px] font-semibold ${t.available ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}>
                    {t.available ? 'TERSEDIA' : 'BLOCKED'}
                  </td>
                  <td className="py-2 pr-3 text-[11px] text-slate-600 dark:text-slate-300">
                    {t.available ? <span className="font-mono">{t.path}</span> : t.impactWhenMissing}
                  </td>
                  <td className="py-2 font-mono text-[10.5px] text-slate-500">{t.installHint}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Largest files & Env & Unused */}
      {repo && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">File Sumber Terbesar (Top 10)</h3>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#DCE3EC] text-[11px] text-slate-500 dark:border-[#293544]">
                    <th className="py-1.5 pr-2">File</th>
                    <th className="py-1.5 pr-2 text-right">Baris</th>
                    <th className="py-1.5 text-right">KB</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3EC] dark:divide-[#293544]">
                  {repo.largestFiles.slice(0, 10).map((f) => (
                    <tr key={f.file}>
                      <td className="py-1.5 pr-2 font-mono text-[11px] text-slate-800 dark:text-slate-200">{f.file}</td>
                      <td className={`py-1.5 pr-2 text-right font-mono tabular-nums ${f.lines > 900 ? 'text-amber-600 dark:text-amber-400 font-semibold' : 'text-slate-600 dark:text-slate-300'}`}>
                        {f.lines}
                      </td>
                      <td className="py-1.5 text-right font-mono tabular-nums text-slate-500">{(f.bytes / 1024).toFixed(1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27] space-y-3 text-xs">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Hygiene Dependensi & Environment</h3>
            <div>
              <span className="font-semibold text-slate-700 dark:text-slate-200">Key `.env.example` ({repo.envExampleKeys.length}):</span>
              <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400 break-words">
                {repo.envExampleKeys.join(', ') || 'Tidak ada'}
              </p>
            </div>
            <div>
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Env var belum terdokumentasi ({repo.undocumentedEnvKeys.length}):
              </span>
              <p className="mt-1 font-mono text-[11px] text-amber-600 dark:text-amber-400 break-words">
                {repo.undocumentedEnvKeys.join(', ') || '0 — semua terdokumentasi'}
              </p>
            </div>
            <div>
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Unused dependencies kandidat ({repo.unusedDependencies.length}):
              </span>
              <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400 break-words">
                {repo.unusedDependencies.join(', ') || '0'}
              </p>
            </div>
            <div>
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Orphan source files kandidat ({repo.unusedFiles.length}):
              </span>
              <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400 break-words">
                {repo.unusedFiles.slice(0, 12).join(', ') || '0'}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * 8. AUDIT HISTORY & BEFORE/AFTER DIFF
 * ============================================================================ */
export const HistoryAndDiffSubView: React.FC<{
  runs: AuditRunSummaryItem[];
  activeRunId: string | null;
  isDark: boolean;
  onSelectRun: (runId: string) => void;
  onCompare: (baseId: string, targetId: string) => Promise<void>;
  comparison: AuditRunComparison | null;
  comparing: boolean;
  onExportRun: (runId: string, format: 'json' | 'csv' | 'html') => Promise<void>;
}> = ({ runs, activeRunId, isDark, onSelectRun, onCompare, comparison, comparing, onExportRun }) => {
  const palette = getChartPalette(isDark);
  const completed = useMemo(() => runs.filter((r) => r.status === 'COMPLETED'), [runs]);
  const [baseId, setBaseId] = useState<string>(() => completed[1]?.id ?? completed[0]?.id ?? '');
  const [targetId, setTargetId] = useState<string>(() => completed[0]?.id ?? '');

  const trendOption = useMemo<echarts.EChartsOption | null>(() => {
    const ordered = [...completed].reverse().slice(-15);
    if (ordered.length === 0) return null;
    return {
      tooltip: {
        trigger: 'axis',
        backgroundColor: palette.tooltipBg,
        borderColor: palette.tooltipBorder,
        textStyle: { color: palette.tooltipText, fontSize: 12 },
      },
      legend: { top: 0, textStyle: { color: palette.textSecondary, fontSize: 11 } },
      grid: { top: 34, right: 20, bottom: 32, left: 42 },
      xAxis: {
        type: 'category',
        data: ordered.map((r) => `#${r.id.slice(0, 6)}`),
        axisLabel: { color: palette.textSecondary, fontFamily: palette.fontMono, fontSize: 10 },
        axisLine: { lineStyle: { color: palette.border } },
      },
      yAxis: {
        type: 'value',
        min: 0,
        max: 100,
        axisLabel: { color: palette.textSecondary, fontFamily: palette.fontMono, fontSize: 10 },
        splitLine: { lineStyle: { color: palette.gridLine } },
      },
      series: [
        { name: 'Skor Berbobot', type: 'line', smooth: true, data: ordered.map((r) => r.overallScore), itemStyle: { color: palette.cyan } },
        { name: 'Cakupan (%)', type: 'line', smooth: true, data: ordered.map((r) => r.coveragePct), itemStyle: { color: palette.green } },
        { name: 'Keyakinan (%)', type: 'line', smooth: true, data: ordered.map((r) => r.confidencePct), itemStyle: { color: palette.purple } },
      ],
    };
  }, [completed, palette]);

  return (
    <div className="space-y-4">
      <EChartCard
        title="Tren Historis Skor Audit, Cakupan & Keyakinan Bukti"
        subtitle="Diambil dari riwayat eksekusi nyata tersimpan di database"
        option={trendOption}
        isDark={isDark}
        height={250}
        dataTag="Data Aktual"
        emptyMessage="Minimal 1 sesi audit COMPLETED diperlukan untuk grafik tren."
      />

      {/* Side-by-side comparison */}
      <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Perbandingan Sebelum vs Sesudah (Regression & Improvement Diff)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pilih dua sesi audit untuk melihat delta skor 8 dimensi, temuan baru, terselesaikan, dan regresi uji.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={baseId}
              onChange={(e) => setBaseId(e.target.value)}
              aria-label="Pilih sesi audit baseline"
              className="rounded-lg border border-[#DCE3EC] bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] dark:border-[#293544] dark:bg-[#0B0F14] dark:text-slate-200"
            >
              <option value="">Baseline...</option>
              {completed.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.id.slice(0, 8)} · {r.mode} · {r.overallScore ?? 'N/A'}/100
                </option>
              ))}
            </select>
            <span className="text-slate-500">→</span>
            <select
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              aria-label="Pilih sesi audit target"
              className="rounded-lg border border-[#DCE3EC] bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] dark:border-[#293544] dark:bg-[#0B0F14] dark:text-slate-200"
            >
              <option value="">Target...</option>
              {completed.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.id.slice(0, 8)} · {r.mode} · {r.overallScore ?? 'N/A'}/100
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!baseId || !targetId || comparing}
              onClick={() => void onCompare(baseId, targetId)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50"
            >
              <GitCompare className="h-3.5 w-3.5" /> {comparing ? 'Membandingkan...' : 'Bandingkan'}
            </button>
          </div>
        </div>

        {comparison && (
          <div className="mt-4 space-y-3 border-t border-[#DCE3EC] pt-4 dark:border-[#293544]">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 text-xs">
              <div className="rounded-lg border border-[#DCE3EC] bg-slate-50 p-2.5 dark:border-[#293544] dark:bg-[#0F151D]">
                <div className="text-[11px] text-slate-500">Delta Skor</div>
                <div className={`mt-0.5 font-mono text-lg font-bold tabular-nums ${(comparison.overallScoreDelta ?? 0) >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  {comparison.overallScoreDelta === null ? 'N/A' : `${comparison.overallScoreDelta >= 0 ? '+' : ''}${comparison.overallScoreDelta}`}
                </div>
              </div>
              <div className="rounded-lg border border-[#DCE3EC] bg-slate-50 p-2.5 dark:border-[#293544] dark:bg-[#0F151D]">
                <div className="text-[11px] text-slate-500">Delta Cakupan</div>
                <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {comparison.coverageDelta >= 0 ? `+${comparison.coverageDelta}%` : `${comparison.coverageDelta}%`}
                </div>
              </div>
              <div className="rounded-lg border border-[#DCE3EC] bg-slate-50 p-2.5 dark:border-[#293544] dark:bg-[#0F151D]">
                <div className="text-[11px] text-slate-500">Temuan Baru</div>
                <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-rose-600 dark:text-rose-400">
                  {comparison.newFindings.length}
                </div>
              </div>
              <div className="rounded-lg border border-[#DCE3EC] bg-slate-50 p-2.5 dark:border-[#293544] dark:bg-[#0F151D]">
                <div className="text-[11px] text-slate-500">Terselesaikan</div>
                <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {comparison.resolvedFindings.length}
                </div>
              </div>
              <div className="rounded-lg border border-[#DCE3EC] bg-slate-50 p-2.5 dark:border-[#293544] dark:bg-[#0F151D]">
                <div className="text-[11px] text-slate-500">Regresi Uji</div>
                <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-amber-600 dark:text-amber-400">
                  {comparison.testRegressions.length}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#DCE3EC] text-[11px] text-slate-500 dark:border-[#293544]">
                    <th className="py-1.5 pr-2">Dimensi</th>
                    <th className="py-1.5 pr-2 text-right">Baseline</th>
                    <th className="py-1.5 pr-2 text-right">Target</th>
                    <th className="py-1.5 text-right">Delta</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3EC] dark:divide-[#293544]">
                  {comparison.dimensionDeltas.map((d) => (
                    <tr key={d.dimension}>
                      <td className="py-1.5 pr-2 text-slate-800 dark:text-slate-200">{d.labelId}</td>
                      <td className="py-1.5 pr-2 text-right font-mono tabular-nums text-slate-500">{d.baseScore ?? 'N/A'}</td>
                      <td className="py-1.5 pr-2 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">{d.targetScore ?? 'N/A'}</td>
                      <td className={`py-1.5 text-right font-mono font-semibold tabular-nums ${d.delta === null ? 'text-slate-500' : d.delta > 0 ? 'text-emerald-600 dark:text-emerald-400' : d.delta < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500'}`}>
                        {d.delta === null ? '-' : d.delta > 0 ? `+${d.delta}` : String(d.delta)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* History Table */}
      <div className="rounded-xl border border-[#DCE3EC] bg-white dark:border-[#293544] dark:bg-[#151D27]">
        <div className="border-b border-[#DCE3EC] px-4 py-3 text-sm font-semibold text-slate-900 dark:border-[#293544] dark:text-slate-100">
          Riwayat Eksekusi Audit ({runs.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#DCE3EC] bg-slate-50/80 text-[11px] text-slate-500 dark:border-[#293544] dark:bg-[#111821] dark:text-slate-400">
                <th className="px-3 py-2">Run ID</th>
                <th className="px-3 py-2">Mode · Env</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2 text-right">Skor</th>
                <th className="px-3 py-2 text-right">Cakupan</th>
                <th className="px-3 py-2 text-right">P / W / F / B</th>
                <th className="px-3 py-2">Waktu</th>
                <th className="px-3 py-2 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE3EC] dark:divide-[#293544]">
              {runs.map((r) => (
                <tr key={r.id} className={r.id === activeRunId ? 'bg-cyan-50/50 dark:bg-cyan-950/20' : ''}>
                  <td className="px-3 py-2 font-mono text-[11px] text-slate-700 dark:text-slate-300">{r.id.slice(0, 8)}</td>
                  <td className="px-3 py-2 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                    {r.mode} · {r.environment}
                  </td>
                  <td className={`px-3 py-2 font-mono text-[11px] font-semibold ${statusColorClass(r.status)}`}>{r.status}</td>
                  <td className="px-3 py-2 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {r.overallScore === null ? 'N/A' : `${r.overallScore}`}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">{r.coveragePct}%</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-[11px]">
                    <span className="text-emerald-600 dark:text-emerald-400">{r.counts.passed}</span> /{' '}
                    <span className="text-amber-600 dark:text-amber-400">{r.counts.warning}</span> /{' '}
                    <span className="text-rose-600 dark:text-rose-400">{r.counts.failed}</span> /{' '}
                    <span className="text-slate-500">{r.counts.blocked}</span>
                  </td>
                  <td className="px-3 py-2 text-[11px] text-slate-500 dark:text-slate-400">{formatShortDate(r.startedAt)}</td>
                  <td className="px-3 py-2 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectRun(r.id)}
                        className="font-semibold text-cyan-600 hover:underline dark:text-cyan-400"
                      >
                        Buka
                      </button>
                      <button
                        type="button"
                        onClick={() => void onExportRun(r.id, 'html')}
                        aria-label={`Unduh laporan HTML ${r.id.slice(0, 8)}`}
                        className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

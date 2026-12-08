import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as echarts from 'echarts';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cpu,
  FolderGit2,
  Gauge,
  History,
  Layers,
  MonitorSmartphone,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Square,
  Terminal,
} from 'lucide-react';
import { EChartCard } from '../../components/charts/EChartCard';
import { apiFetch, downloadWithAuth } from '../../lib/apiClient';
import { getChartPalette } from '../../lib/charts/chartTheme';
import {
  AuditDimensionId,
  AuditEnvironment,
  AuditMode,
  AuditRunComparison,
  AuditRunDetail,
  AuditRunSummaryItem,
  RemediationStatus,
} from '../../types/uwsae';
import {
  CompatibilitySubView,
  FindingsSubView,
  formatShortDate,
  HistoryAndDiffSubView,
  PerformanceSubView,
  RepoAndReportsSubView,
  statusColorClass,
} from './UwsaeSubViews';

type SubTabId =
  | 'overview'
  | 'modules'
  | 'execution'
  | 'findings'
  | 'performance'
  | 'compat'
  | 'repo'
  | 'history';

const DIMENSION_META: Array<{ id: AuditDimensionId; label: string; weight: number }> = [
  { id: 'functional', label: 'Integritas Fungsional & API/DB', weight: 25 },
  { id: 'security', label: 'Keamanan (OWASP & ASVS)', weight: 20 },
  { id: 'performance', label: 'Performa & Efisiensi', weight: 15 },
  { id: 'code_quality', label: 'Kualitas Kode & Arsitektur', weight: 10 },
  { id: 'reliability', label: 'Keandalan & Ketahanan', weight: 10 },
  { id: 'accessibility', label: 'Aksesibilitas (WCAG 2.2 AA)', weight: 8 },
  { id: 'compatibility', label: 'Kompatibilitas & Responsivitas', weight: 7 },
  { id: 'deployment', label: 'Kesiapan Deployment', weight: 5 },
];

export interface UwsaeDashboardViewProps {
  token: string;
  tenantId: string;
  isDark: boolean;
}

export const UwsaeDashboardView: React.FC<UwsaeDashboardViewProps> = ({ token, tenantId, isDark }) => {
  const palette = getChartPalette(isDark);
  const [subTab, setSubTab] = useState<SubTabId>('overview');

  const [runs, setRuns] = useState<AuditRunSummaryItem[]>([]);
  const [activeRun, setActiveRun] = useState<AuditRunDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [starting, setStarting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Execution configuration state
  const [environment, setEnvironment] = useState<AuditEnvironment>('LOCAL');
  const [mode, setMode] = useState<AuditMode>('FULL');
  const [selectedModules, setSelectedModules] = useState<AuditDimensionId[]>(DIMENSION_META.map((d) => d.id));
  const [runVitest, setRunVitest] = useState(false);
  const [includeLoadTest, setIncludeLoadTest] = useState(true);
  const [confirmProdLoad, setConfirmProdLoad] = useState(false);

  // Test evidence filter & module intelligence expand
  const [testStatusFilter, setTestStatusFilter] = useState<string>('ALL');
  const [testDimFilter, setTestDimFilter] = useState<string>('ALL');
  const [expandedModule, setExpandedModule] = useState<AuditDimensionId | null>('functional');

  // Comparison state
  const [comparison, setComparison] = useState<AuditRunComparison | null>(null);
  const [comparing, setComparing] = useState(false);

  const loadRunDetail = useCallback(
    async (runId: string) => {
      if (!token || !tenantId) return;
      try {
        const res = await apiFetch<{ run: AuditRunDetail }>(
          `/api/audit-engine/runs/${encodeURIComponent(runId)}?tenantId=${encodeURIComponent(tenantId)}`,
          { token }
        );
        setActiveRun(res.run);
      } catch (err: unknown) {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat detail audit.');
      }
    },
    [token, tenantId]
  );

  const loadRunsList = useCallback(
    async (autoSelectLatest = false) => {
      if (!token || !tenantId) return;
      setLoading(true);
      try {
        const res = await apiFetch<{ runs: AuditRunSummaryItem[] }>(
          `/api/audit-engine/runs?tenantId=${encodeURIComponent(tenantId)}&limit=30`,
          { token }
        );
        setRuns(res.runs);
        if (autoSelectLatest && res.runs.length > 0) {
          await loadRunDetail(res.runs[0].id);
        }
      } catch (err: unknown) {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat riwayat audit.');
      } finally {
        setLoading(false);
      }
    },
    [token, tenantId, loadRunDetail]
  );

  useEffect(() => {
    void loadRunsList(true);
  }, [loadRunsList]);

  // Poll active run while RUNNING or PAUSED or QUEUED
  useEffect(() => {
    if (!activeRun || !['RUNNING', 'PAUSED', 'QUEUED'].includes(activeRun.status)) return;
    const timer = setInterval(() => {
      void loadRunDetail(activeRun.id);
      void loadRunsList(false);
    }, 1500);
    return () => clearInterval(timer);
  }, [activeRun, loadRunDetail, loadRunsList]);

  const handleStartAudit = async (override?: { mode?: AuditMode; modules?: AuditDimensionId[]; label?: string }) => {
    setErrorMsg(null);
    setNoticeMsg(null);
    setStarting(true);
    try {
      const targetMode = override?.mode ?? mode;
      const targetMods = override?.modules ?? (targetMode === 'FULL' ? DIMENSION_META.map((d) => d.id) : selectedModules);
      const res = await apiFetch<{ run: AuditRunDetail }>('/api/audit-engine/runs', {
        method: 'POST',
        token,
        body: {
          tenantId,
          environment,
          mode: targetMode,
          modules: targetMods,
          runVitest,
          includeLoadTest,
          confirmProductionLoad: confirmProdLoad,
          sync: false,
        },
      });
      setActiveRun(res.run);
      setNoticeMsg(override?.label ?? `Audit ${targetMode} dimulai (ID ${res.run.id.slice(0, 8)}).`);
      void loadRunsList(false);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memulai audit.');
    } finally {
      setStarting(false);
    }
  };

  const handleSelfAudit = async () => {
    setErrorMsg(null);
    setNoticeMsg(null);
    setStarting(true);
    try {
      const res = await apiFetch<{ run: AuditRunDetail }>('/api/audit-engine/self-audit', {
        method: 'POST',
        token,
        body: { tenantId, sync: false },
      });
      setActiveRun(res.run);
      setNoticeMsg(`Self-Audit UWSAE dimulai (ID ${res.run.id.slice(0, 8)}).`);
      void loadRunsList(false);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memulai self-audit.');
    } finally {
      setStarting(false);
    }
  };

  const handleControl = async (action: 'PAUSE' | 'RESUME' | 'STOP') => {
    if (!activeRun) return;
    try {
      const res = await apiFetch<{ message: string }>(`/api/audit-engine/runs/${activeRun.id}/control`, {
        method: 'POST',
        token,
        body: { tenantId, action },
      });
      setNoticeMsg(res.message);
      await loadRunDetail(activeRun.id);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengontrol eksekusi audit.');
    }
  };

  const handleRerunFailed = async () => {
    if (!activeRun) return;
    setStarting(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ run: AuditRunDetail; retestedModules: string[] }>(
        `/api/audit-engine/runs/${activeRun.id}/rerun-failed`,
        {
          method: 'POST',
          token,
          body: { tenantId, sync: false },
        }
      );
      setActiveRun(res.run);
      setNoticeMsg(`Retest dimulai untuk modul: ${res.retestedModules.join(', ')}.`);
      setSubTab('execution');
      void loadRunsList(false);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menjalankan ulang pengujian.');
    } finally {
      setStarting(false);
    }
  };

  const handleUpdateFinding = async (findingId: string, status: RemediationStatus, notes?: string) => {
    if (!activeRun) return;
    try {
      await apiFetch(`/api/audit-engine/findings/${findingId}`, {
        method: 'PATCH',
        token,
        body: { tenantId, remediationStatus: status, notes },
      });
      await loadRunDetail(activeRun.id);
      void loadRunsList(false);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui status temuan.');
    }
  };

  const handleExport = async (runId: string, format: 'json' | 'csv' | 'html') => {
    try {
      await downloadWithAuth(
        `/api/audit-engine/runs/${encodeURIComponent(runId)}/export?format=${format}&tenantId=${encodeURIComponent(tenantId)}`,
        token,
        `uwsae-audit-${runId.slice(0, 8)}.${format}`,
        'Gagal mengekspor laporan.'
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengekspor laporan.');
    }
  };

  const handleCompare = async (baseId: string, targetId: string) => {
    setComparing(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ comparison: AuditRunComparison }>(
        `/api/audit-engine/compare?tenantId=${encodeURIComponent(tenantId)}&baseRunId=${encodeURIComponent(baseId)}&targetRunId=${encodeURIComponent(targetId)}`,
        { token }
      );
      setComparison(res.comparison);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membandingkan sesi audit.');
    } finally {
      setComparing(false);
    }
  };

  // --- Executive Overview Charts ---
  const gaugeOption = useMemo<echarts.EChartsOption | null>(() => {
    if (!activeRun || activeRun.overallScore === null) return null;
    const score = activeRun.overallScore;
    const color =
      score >= 85 ? palette.green : score >= 75 ? palette.cyan : score >= 60 ? palette.yellow : palette.red;
    return {
      series: [
        {
          type: 'gauge',
          startAngle: 205,
          endAngle: -25,
          min: 0,
          max: 100,
          radius: '92%',
          center: ['50%', '62%'],
          progress: { show: true, width: 14, roundCap: true, itemStyle: { color } },
          axisLine: { lineStyle: { width: 14, color: [[1, isDark ? '#1F2B3A' : '#E2E8F0']] } },
          pointer: { show: false },
          axisTick: { show: false },
          splitLine: { show: false },
          axisLabel: { show: false },
          detail: {
            valueAnimation: true,
            offsetCenter: [0, '-8%'],
            fontSize: 32,
            fontWeight: 700,
            fontFamily: palette.fontMono,
            color: palette.textPrimary,
            formatter: '{value}',
          },
          title: {
            offsetCenter: [0, '26%'],
            fontSize: 12,
            color: palette.textSecondary,
          },
          data: [{ value: score, name: activeRun.classification }],
        },
      ],
    };
  }, [activeRun, palette, isDark]);

  const radarOption = useMemo<echarts.EChartsOption | null>(() => {
    if (!activeRun || activeRun.scores.length === 0) return null;
    return {
      tooltip: {
        backgroundColor: palette.tooltipBg,
        borderColor: palette.tooltipBorder,
        textStyle: { color: palette.tooltipText, fontSize: 12 },
      },
      radar: {
        radius: '64%',
        indicator: activeRun.scores.map((d) => ({
          name: `${d.labelId.split(' ')[0]}\n(${d.weightPct}%)`,
          max: 100,
        })),
        axisName: { color: palette.textSecondary, fontSize: 10.5 },
        splitLine: { lineStyle: { color: palette.gridLine } },
        axisLine: { lineStyle: { color: palette.border } },
        splitArea: { show: false },
      },
      series: [
        {
          type: 'radar',
          data: [
            {
              name: 'Skor Terukur',
              value: activeRun.scores.map((d) => d.score ?? 0),
              areaStyle: { color: isDark ? 'rgba(40,199,217,0.18)' : 'rgba(8,145,178,0.14)' },
              lineStyle: { color: palette.cyan, width: 2 },
              itemStyle: { color: palette.cyan },
            },
            {
              name: 'Cakupan (%)',
              value: activeRun.scores.map((d) => d.coveragePct),
              lineStyle: { color: palette.purple, width: 1.5, type: 'dashed' },
              itemStyle: { color: palette.purple },
            },
          ],
        },
      ],
    };
  }, [activeRun, palette, isDark]);

  const barOption = useMemo<echarts.EChartsOption | null>(() => {
    if (!activeRun || activeRun.scores.length === 0) return null;
    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: palette.tooltipBg,
        borderColor: palette.tooltipBorder,
        textStyle: { color: palette.tooltipText, fontSize: 12 },
      },
      grid: { top: 14, right: 24, bottom: 26, left: 175 },
      xAxis: {
        type: 'value',
        max: 100,
        axisLabel: { color: palette.textSecondary, fontFamily: palette.fontMono, fontSize: 10 },
        splitLine: { lineStyle: { color: palette.gridLine } },
      },
      yAxis: {
        type: 'category',
        data: activeRun.scores.map((d) => `${d.labelId.slice(0, 24)} (${d.weightPct}%)`).reverse(),
        axisLabel: { color: palette.textSecondary, fontSize: 10.5 },
        axisLine: { lineStyle: { color: palette.border } },
      },
      series: [
        {
          name: 'Skor',
          type: 'bar',
          data: [...activeRun.scores]
            .reverse()
            .map((d) => ({
              value: d.score ?? 0,
              itemStyle: {
                color:
                  d.score === null
                    ? palette.textMuted
                    : d.score >= 85
                      ? palette.green
                      : d.score >= 75
                        ? palette.cyan
                        : d.score >= 60
                          ? palette.yellow
                          : palette.red,
                borderRadius: [0, 3, 3, 0],
              },
            })),
        },
      ],
    };
  }, [activeRun, palette]);

  const filteredTests = useMemo(() => {
    if (!activeRun) return [];
    return activeRun.tests.filter((t) => {
      if (testStatusFilter !== 'ALL' && t.status !== testStatusFilter) return false;
      if (testDimFilter !== 'ALL' && t.dimension !== testDimFilter) return false;
      return true;
    });
  }, [activeRun, testStatusFilter, testDimFilter]);

  const isRunning = Boolean(activeRun && ['RUNNING', 'PAUSED', 'QUEUED'].includes(activeRun.status));

  const subTabs: Array<{ id: SubTabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: 'Executive Overview', icon: Gauge },
    { id: 'modules', label: 'Modul & Intelligence', icon: Layers },
    { id: 'execution', label: 'Execution Center', icon: Terminal },
    { id: 'findings', label: `Temuan (${activeRun?.counts.totalFindings ?? 0})`, icon: ShieldAlert },
    { id: 'performance', label: 'Performance', icon: Activity },
    { id: 'compat', label: 'A11y & Kompatibilitas', icon: MonitorSmartphone },
    { id: 'repo', label: 'Repo & Laporan 18-Bagian', icon: FolderGit2 },
    { id: 'history', label: `Riwayat & Diff (${runs.length})`, icon: History },
  ];

  const toggleModule = (id: AuditDimensionId) => {
    setSelectedModules((prev) =>
      prev.includes(id) ? (prev.length > 1 ? prev.filter((x) => x !== id) : prev) : [...prev, id]
    );
  };

  return (
    <div className="space-y-4">
      {/* Top Control Header */}
      <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-cyan-600 dark:text-cyan-400" />
              <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Universal Web System Audit Engine (UWSAE)
              </h1>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Audit otomatis berbasis bukti nyata · Zero fabricated PASS · 8 dimensi berbobot (100%)
              {activeRun && (
                <>
                  {' '}· Sesi aktif <span className="font-mono text-slate-700 dark:text-slate-200">{activeRun.id.slice(0, 8)}</span> ·{' '}
                  <span className="font-mono">{activeRun.mode}</span> · <span className="font-mono">{activeRun.environment}</span> ·{' '}
                  {formatShortDate(activeRun.startedAt)}
                </>
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={starting || isRunning}
              onClick={() => void handleStartAudit({ mode: 'FULL', modules: DIMENSION_META.map((d) => d.id), label: 'Audit penuh 8 dimensi dimulai.' })}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" /> {starting ? 'Memulai...' : 'Jalankan Audit Penuh'}
            </button>
            <button
              type="button"
              disabled={starting || isRunning}
              onClick={() => void handleSelfAudit()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE3EC] px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-[#293544] dark:text-slate-200 dark:hover:bg-[#1B2633]"
            >
              <Cpu className="h-3.5 w-3.5" /> Self-Audit UWSAE
            </button>
            {activeRun && activeRun.status === 'COMPLETED' && (
              <button
                type="button"
                disabled={starting || isRunning}
                onClick={() => void handleRerunFailed()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE3EC] px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-[#293544] dark:text-slate-200 dark:hover:bg-[#1B2633]"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Rerun Gagal/Warn
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadRunsList(false)}
              aria-label="Muat ulang daftar audit"
              className="inline-flex items-center justify-center rounded-lg border border-[#DCE3EC] p-2 text-slate-600 hover:bg-slate-50 dark:border-[#293544] dark:text-slate-300 dark:hover:bg-[#1B2633]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Live Progress Strip when running */}
        {isRunning && activeRun && (
          <div className="mt-3 rounded-lg border border-cyan-500/30 bg-cyan-50/60 p-3 dark:bg-cyan-950/20">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="font-medium text-slate-900 dark:text-slate-100">
                Status: <span className={`font-mono font-bold ${statusColorClass(activeRun.status)}`}>{activeRun.status}</span> ·{' '}
                {activeRun.currentStage ?? 'Memproses...'} (<span className="font-mono tabular-nums">{activeRun.progressPct}%</span>)
              </div>
              <div className="flex items-center gap-1.5">
                {activeRun.status === 'RUNNING' ? (
                  <button
                    type="button"
                    onClick={() => void handleControl('PAUSE')}
                    className="inline-flex items-center gap-1 rounded border border-[#DCE3EC] bg-white px-2.5 py-1 text-[11px] font-medium dark:border-[#293544] dark:bg-[#151D27]"
                  >
                    <Pause className="h-3 w-3" /> Jeda
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleControl('RESUME')}
                    className="inline-flex items-center gap-1 rounded border border-[#DCE3EC] bg-white px-2.5 py-1 text-[11px] font-medium dark:border-[#293544] dark:bg-[#151D27]"
                  >
                    <Play className="h-3 w-3" /> Lanjutkan
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleControl('STOP')}
                  className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-600 dark:bg-rose-950/30 dark:text-rose-400"
                >
                  <Square className="h-3 w-3" /> Hentikan
                </button>
              </div>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#1F2B3A]">
              <div
                className="h-full bg-cyan-500 transition-all duration-300"
                style={{ width: `${activeRun.progressPct}%` }}
              />
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/30 dark:text-rose-300">
            {errorMsg}
          </div>
        )}
        {noticeMsg && !errorMsg && (
          <div className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:bg-emerald-950/20 dark:text-emerald-300">
            {noticeMsg}
          </div>
        )}

        {/* 8 Sub-View Navigation Bar */}
        <div className="mt-3 flex gap-1 overflow-x-auto border-t border-[#DCE3EC] pt-3 dark:border-[#293544]">
          {subTabs.map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-cyan-500/20 dark:text-cyan-300'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-[#1B2633] dark:hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Empty State when no audit has been run yet */}
      {!activeRun && subTab !== 'execution' && (
        <div className="rounded-xl border border-[#DCE3EC] bg-white p-10 text-center dark:border-[#293544] dark:bg-[#151D27]">
          <ShieldCheck className="mx-auto h-10 w-10 text-cyan-500" />
          <h2 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
            Belum Ada Sesi Audit Tersimpan
          </h2>
          <p className="mx-auto mt-1 max-w-lg text-xs text-slate-500 dark:text-slate-400">
            Klik <strong>Jalankan Audit Penuh</strong> untuk memindai repositori, menjalankan `tsc --noEmit`, memeriksa integritas SQLite & RLS PostgreSQL, audit keamanan OWASP Top 10, benchmark latensi API loopback, dan rasio kontras WCAG 2.2 AA secara nyata.
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <button
              type="button"
              onClick={() => void handleStartAudit({ mode: 'FULL' })}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500"
            >
              <Play className="h-3.5 w-3.5" /> Mulai Audit Penuh Pertama
            </button>
            <button
              type="button"
              onClick={() => setSubTab('execution')}
              className="rounded-lg border border-[#DCE3EC] px-4 py-2 text-xs font-medium text-slate-700 dark:border-[#293544] dark:text-slate-200"
            >
              Kustomisasi Modul
            </button>
          </div>
        </div>
      )}

      {/* 1. EXECUTIVE OVERVIEW */}
      {activeRun && subTab === 'overview' && (
        <div className="space-y-4">
          {/* Production Readiness Verdict Banner */}
          <div
            className={`rounded-xl border p-4 ${
              activeRun.productionReady
                ? 'border-emerald-500/40 bg-emerald-50/70 dark:bg-emerald-950/20'
                : 'border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/20'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-2.5">
                {activeRun.productionReady ? (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
                )}
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {activeRun.intelligence?.readinessHeadline ?? (activeRun.productionReady ? 'Siap Produksi' : 'Belum Siap Produksi')}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-700 dark:text-slate-300">{activeRun.readinessReason}</p>
                </div>
              </div>
              <div className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                Durasi: {activeRun.durationMs}ms · Scope: {activeRun.targetScope}
              </div>
            </div>
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
            {[
              { label: 'Skor Total', val: activeRun.overallScore === null ? 'N/A' : `${activeRun.overallScore}`, sub: activeRun.classification, cls: 'text-cyan-600 dark:text-cyan-400' },
              { label: 'Cakupan', val: `${activeRun.coveragePct}%`, sub: 'Uji tereksekusi', cls: 'text-slate-900 dark:text-slate-100' },
              { label: 'Keyakinan', val: `${activeRun.confidencePct}%`, sub: 'Bobot × cakupan', cls: 'text-slate-900 dark:text-slate-100' },
              { label: 'PASS', val: String(activeRun.counts.passed), sub: `dari ${activeRun.counts.totalTests} uji`, cls: 'text-emerald-600 dark:text-emerald-400' },
              { label: 'WARNING', val: String(activeRun.counts.warning), sub: 'Perlu perhatian', cls: 'text-amber-600 dark:text-amber-400' },
              { label: 'FAIL', val: String(activeRun.counts.failed), sub: 'Wajib diperbaiki', cls: 'text-rose-600 dark:text-rose-400' },
              { label: 'BLOCKED / N-T', val: `${activeRun.counts.blocked} / ${activeRun.counts.notTested}`, sub: 'Jujur tanpa palsu', cls: 'text-slate-600 dark:text-slate-300' },
              { label: 'CRITICAL', val: String(activeRun.counts.critical), sub: `High: ${activeRun.counts.high}`, cls: activeRun.counts.critical > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400' },
            ].map((k) => (
              <div key={k.label} className="rounded-xl border border-[#DCE3EC] bg-white p-3 dark:border-[#293544] dark:bg-[#151D27]">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">{k.label}</div>
                <div className={`mt-1 font-mono text-xl font-bold tabular-nums ${k.cls}`}>{k.val}</div>
                <div className="mt-0.5 truncate text-[10.5px] text-slate-500 dark:text-slate-400">{k.sub}</div>
              </div>
            ))}
          </div>

          {/* 3 Visual Charts Row */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-3">
              <EChartCard
                title="Overall Audit Score"
                subtitle="Hanya dimensi teruji"
                option={gaugeOption}
                isDark={isDark}
                height={280}
                dataTag="Data Aktual"
              />
            </div>
            <div className="lg:col-span-4">
              <EChartCard
                title="Radar 8 Dimensi vs Cakupan"
                subtitle="Garis solid: skor · putus: cakupan %"
                option={radarOption}
                isDark={isDark}
                height={280}
                dataTag="Data Aktual"
              />
            </div>
            <div className="lg:col-span-5">
              <EChartCard
                title="Skor Berbobot per Dimensi"
                subtitle="Total bobot 100% sesuai standar UWSAE"
                option={barOption}
                isDark={isDark}
                height={280}
                dataTag="Data Aktual"
              />
            </div>
          </div>

          {/* Executive Automated Audit Intelligence */}
          {activeRun.intelligence && (
            <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27] space-y-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Ringkasan Eksekutif Automated Audit Intelligence
              </h2>
              <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                {activeRun.intelligence.summaryParagraph}
              </p>
              <div className="grid grid-cols-1 gap-4 pt-2 md:grid-cols-3 text-xs">
                <div>
                  <div className="font-semibold text-emerald-700 dark:text-emerald-400">Kekuatan Utama</div>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-600 dark:text-slate-300">
                    {activeRun.intelligence.topStrengths.length > 0 ? (
                      activeRun.intelligence.topStrengths.map((s) => <li key={s}>{s}</li>)
                    ) : (
                      <li>Jalankan audit penuh untuk memetakan kekuatan lintas dimensi.</li>
                    )}
                  </ul>
                </div>
                <div>
                  <div className="font-semibold text-amber-700 dark:text-amber-400">Risiko Prioritas Terbuka</div>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-600 dark:text-slate-300">
                    {activeRun.intelligence.topRisks.length > 0 ? (
                      activeRun.intelligence.topRisks.map((r) => <li key={r}>{r}</li>)
                    ) : (
                      <li>Tidak ada temuan risiko terbuka tercatat pada cakupan teruji.</li>
                    )}
                  </ul>
                </div>
                <div>
                  <div className="font-semibold text-slate-700 dark:text-slate-200">Keterbatasan & Kebutuhan Manual</div>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-500 dark:text-slate-400">
                    {activeRun.intelligence.limitationsAndManualNeeds.slice(0, 4).map((l) => (
                      <li key={l}>{l}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. AUDIT MODULE EXPLORER & 5-PART INTELLIGENCE */}
      {activeRun && subTab === 'modules' && (
        <div className="space-y-3">
          {activeRun.scores.map((ds) => {
            const intel = activeRun.intelligence?.dimensions?.[ds.dimension];
            const isOpen = expandedModule === ds.dimension;
            return (
              <div
                key={ds.dimension}
                className="rounded-xl border border-[#DCE3EC] bg-white dark:border-[#293544] dark:bg-[#151D27]"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <button
                    type="button"
                    onClick={() => setExpandedModule(isOpen ? null : ds.dimension)}
                    className="flex items-center gap-2.5 text-left"
                  >
                    {isOpen ? <ChevronDown className="h-4 w-4 text-slate-500" /> : <ChevronRight className="h-4 w-4 text-slate-500" />}
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {ds.labelId}{' '}
                        <span className="font-mono text-xs font-normal text-slate-500">· Bobot {ds.weightPct}%</span>
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        Status {ds.status} · Cakupan {ds.coveragePct}% · PASS {ds.passed} · WARN {ds.warning} · FAIL {ds.failed} · BLOCKED {ds.blocked} · Temuan {ds.findingsCount}
                      </div>
                    </div>
                  </button>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <div className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {ds.score === null ? 'N/A' : `${ds.score}/100`}
                      </div>
                      <div className="text-[10.5px] text-slate-500">{ds.classification}</div>
                    </div>
                    <button
                      type="button"
                      disabled={starting || isRunning}
                      onClick={() =>
                        void handleStartAudit({
                          mode: 'MODULE',
                          modules: [ds.dimension],
                          label: `Audit modul ${ds.labelId} dimulai.`,
                        })
                      }
                      className="rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-[#293544] dark:text-slate-200 dark:hover:bg-[#1B2633]"
                    >
                      Jalankan Modul
                    </button>
                  </div>
                </div>

                {isOpen && intel && (
                  <div className="border-t border-[#DCE3EC] bg-slate-50/70 p-4 dark:border-[#293544] dark:bg-[#0F151D] space-y-3 text-xs">
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                      <div className="rounded-lg border border-[#DCE3EC] bg-white p-3 dark:border-[#293544] dark:bg-[#151D27]">
                        <div className="font-semibold text-cyan-700 dark:text-cyan-400">A. Analisis Deskriptif</div>
                        <p className="mt-1 text-slate-600 dark:text-slate-300">{intel.descriptive}</p>
                      </div>
                      <div className="rounded-lg border border-[#DCE3EC] bg-white p-3 dark:border-[#293544] dark:bg-[#151D27]">
                        <div className="font-semibold text-amber-700 dark:text-amber-400">B. Analisis Diagnostik</div>
                        <p className="mt-1 text-slate-600 dark:text-slate-300">{intel.diagnostic}</p>
                      </div>
                      <div className="rounded-lg border border-[#DCE3EC] bg-white p-3 dark:border-[#293544] dark:bg-[#151D27]">
                        <div className="font-semibold text-rose-700 dark:text-rose-400">C. Analisis Dampak</div>
                        <p className="mt-1 text-slate-600 dark:text-slate-300">{intel.impact}</p>
                      </div>
                    </div>

                    <div className="rounded-lg border border-[#DCE3EC] bg-white p-3 dark:border-[#293544] dark:bg-[#151D27]">
                      <div className="font-semibold text-emerald-700 dark:text-emerald-400">D. Tindakan Preskriptif</div>
                      <ul className="mt-1 list-disc space-y-1 pl-4 text-slate-600 dark:text-slate-300">
                        {intel.prescriptive.map((p) => (
                          <li key={p}>{p}</li>
                        ))}
                      </ul>
                    </div>

                    <div>
                      <div className="mb-2 font-semibold text-slate-900 dark:text-slate-100">
                        E. 4 Alternatif Rekomendasi Strategis (Trade-Off Engineering)
                      </div>
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
                        {intel.strategicOptions.map((opt) => (
                          <div
                            key={opt.tier}
                            className="rounded-lg border border-[#DCE3EC] bg-white p-3 dark:border-[#293544] dark:bg-[#151D27] space-y-1.5"
                          >
                            <div className="font-mono text-[10px] font-semibold text-cyan-600 dark:text-cyan-400">
                              {opt.tier.replace(/_/g, ' ')} · {opt.effortEstimate}
                            </div>
                            <div className="font-semibold text-slate-900 dark:text-slate-100">{opt.title}</div>
                            <p className="text-[11px] text-slate-600 dark:text-slate-300">{opt.summary}</p>
                            <div className="text-[10.5px] text-emerald-700 dark:text-emerald-400">
                              + {opt.pros.join('; ')}
                            </div>
                            <div className="text-[10.5px] text-amber-700 dark:text-amber-400">
                              − {opt.cons.join('; ')}
                            </div>
                            <div className="text-[10.5px] text-slate-500">
                              Risiko: <span className="font-mono">{opt.riskLevel}</span> · Kapan: {opt.whenToUse}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 3. TEST EXECUTION CENTER */}
      {subTab === 'execution' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Launcher Panel */}
            <div className="lg:col-span-5 rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27] space-y-3 text-xs">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Konfigurasi Eksekusi Audit</h2>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Lingkungan</span>
                  <select
                    value={environment}
                    onChange={(e) => setEnvironment(e.target.value as AuditEnvironment)}
                    className="mt-1 w-full rounded-lg border border-[#DCE3EC] bg-slate-50 px-2.5 py-1.5 text-xs dark:border-[#293544] dark:bg-[#0B0F14] dark:text-slate-100"
                  >
                    <option value="LOCAL">LOCAL</option>
                    <option value="STAGING">STAGING</option>
                    <option value="PRODUCTION">PRODUCTION (Safe Mode)</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Mode Audit</span>
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value as AuditMode)}
                    className="mt-1 w-full rounded-lg border border-[#DCE3EC] bg-slate-50 px-2.5 py-1.5 text-xs dark:border-[#293544] dark:bg-[#0B0F14] dark:text-slate-100"
                  >
                    <option value="FULL">FULL (Semua 8 Dimensi)</option>
                    <option value="MODULE">MODULE (Pilihan Kustom)</option>
                    <option value="SELF_AUDIT">SELF_AUDIT (Kode UWSAE)</option>
                  </select>
                </label>
              </div>

              {mode === 'MODULE' && (
                <div>
                  <div className="mb-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">Pilih Modul Dimensi:</div>
                  <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                    {DIMENSION_META.map((d) => (
                      <label key={d.id} className="flex items-center gap-2 rounded border border-[#DCE3EC] px-2 py-1.5 dark:border-[#293544]">
                        <input
                          type="checkbox"
                          checked={selectedModules.includes(d.id)}
                          onChange={() => toggleModule(d.id)}
                          className="accent-cyan-600"
                        />
                        <span className="truncate text-[11px] text-slate-700 dark:text-slate-200">
                          {d.label.split(' ')[0]} ({d.weight}%)
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1.5 border-t border-[#DCE3EC] pt-2.5 dark:border-[#293544]">
                <label className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                  <input type="checkbox" checked={includeLoadTest} onChange={(e) => setIncludeLoadTest(e.target.checked)} className="accent-cyan-600" />
                  <span>Jalankan benchmark API loopback terkendali (1/10/25 konkuren)</span>
                </label>
                <label className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                  <input type="checkbox" checked={runVitest} onChange={(e) => setRunVitest(e.target.checked)} className="accent-cyan-600" />
                  <span>Eksekusi suite Vitest penuh (~15–30 detik tambahan)</span>
                </label>
                {environment === 'PRODUCTION' && includeLoadTest && (
                  <label className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
                    <input type="checkbox" checked={confirmProdLoad} onChange={(e) => setConfirmProdLoad(e.target.checked)} className="accent-amber-500" />
                    <span>Konfirmasi eksplisit uji beban ringan pada PRODUCTION</span>
                  </label>
                )}
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={starting || isRunning}
                  onClick={() => void handleStartAudit()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" /> Start Audit
                </button>
                <button
                  type="button"
                  disabled={!isRunning || activeRun?.status === 'PAUSED'}
                  onClick={() => void handleControl('PAUSE')}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] px-2.5 py-2 text-xs disabled:opacity-40 dark:border-[#293544]"
                >
                  <Pause className="h-3.5 w-3.5" /> Pause
                </button>
                <button
                  type="button"
                  disabled={activeRun?.status !== 'PAUSED'}
                  onClick={() => void handleControl('RESUME')}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] px-2.5 py-2 text-xs disabled:opacity-40 dark:border-[#293544]"
                >
                  <Play className="h-3.5 w-3.5" /> Resume
                </button>
                <button
                  type="button"
                  disabled={!isRunning}
                  onClick={() => void handleControl('STOP')}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-2 text-xs text-rose-600 disabled:opacity-40 dark:text-rose-400"
                >
                  <Square className="h-3.5 w-3.5" /> Stop
                </button>
              </div>
            </div>

            {/* Real-Time Execution Logs Console */}
            <div className="lg:col-span-7 rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27] flex flex-col">
              <div className="flex items-center justify-between text-xs">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Log Eksekusi Real-Time</h2>
                <span className="font-mono text-[11px] text-slate-500">
                  {activeRun ? `${activeRun.logs.length} entri · ${activeRun.status}` : 'Idle'}
                </span>
              </div>
              <div className="mt-2 h-60 overflow-auto rounded-lg border border-[#DCE3EC] bg-slate-950 p-3 font-mono text-[11px] text-slate-200 dark:border-[#293544]">
                {!activeRun || activeRun.logs.length === 0 ? (
                  <div className="text-slate-500">Menunggu eksekusi audit...</div>
                ) : (
                  activeRun.logs.map((entry, idx) => (
                    <div key={`${entry.timestamp}-${idx}`} className="leading-5">
                      <span className="text-slate-500">{entry.timestamp.slice(11, 19)}</span>{' '}
                      <span
                        className={
                          entry.level === 'SUCCESS'
                            ? 'text-emerald-400'
                            : entry.level === 'ERROR'
                              ? 'text-rose-400'
                              : entry.level === 'WARN'
                                ? 'text-amber-400'
                                : 'text-cyan-400'
                        }
                      >
                        [{entry.level}]
                      </span>{' '}
                      <span className="text-slate-500">{entry.stage}:</span> {entry.message}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Evidence Test Cases Table */}
          {activeRun && (
            <div className="rounded-xl border border-[#DCE3EC] bg-white dark:border-[#293544] dark:bg-[#151D27]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE3EC] p-3.5 dark:border-[#293544]">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Register Bukti Kasus Uji ({filteredTests.length}/{activeRun.tests.length})
                </h3>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <select
                    value={testDimFilter}
                    onChange={(e) => setTestDimFilter(e.target.value)}
                    aria-label="Filter dimensi kasus uji"
                    className="rounded-lg border border-[#DCE3EC] bg-slate-50 px-2.5 py-1.5 text-xs dark:border-[#293544] dark:bg-[#0B0F14] dark:text-slate-200"
                  >
                    <option value="ALL">Semua Dimensi</option>
                    {DIMENSION_META.map((d) => (
                      <option key={d.id} value={d.id}>{d.label}</option>
                    ))}
                  </select>
                  <select
                    value={testStatusFilter}
                    onChange={(e) => setTestStatusFilter(e.target.value)}
                    aria-label="Filter status kasus uji"
                    className="rounded-lg border border-[#DCE3EC] bg-slate-50 px-2.5 py-1.5 text-xs dark:border-[#293544] dark:bg-[#0B0F14] dark:text-slate-200"
                  >
                    <option value="ALL">Semua Status</option>
                    <option value="PASS">PASS</option>
                    <option value="WARNING">WARNING</option>
                    <option value="FAIL">FAIL</option>
                    <option value="BLOCKED">BLOCKED</option>
                    <option value="NOT_TESTED">NOT_TESTED</option>
                    <option value="NOT_APPLICABLE">NOT_APPLICABLE</option>
                  </select>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[840px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#DCE3EC] bg-slate-50/80 text-[11px] text-slate-500 dark:border-[#293544] dark:bg-[#111821] dark:text-slate-400">
                      <th className="px-3 py-2">Kode</th>
                      <th className="px-3 py-2">Dimensi · Tipe</th>
                      <th className="px-3 py-2">Skenario</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Hasil Aktual (Bukti)</th>
                      <th className="px-3 py-2 text-right">Durasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE3EC] dark:divide-[#293544]">
                    {filteredTests.map((t) => (
                      <tr key={t.id}>
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-slate-700 dark:text-slate-300">{t.testCode}</td>
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-[10.5px] text-slate-500">
                          {t.dimension} · {t.testType}
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-medium text-slate-800 dark:text-slate-200">{t.scenario}</div>
                          <div className="text-[10.5px] text-slate-500">{t.category}</div>
                        </td>
                        <td className={`whitespace-nowrap px-3 py-2 font-mono text-[11px] font-bold ${statusColorClass(t.status)}`}>
                          {t.status}
                        </td>
                        <td className="px-3 py-2 text-[11px] text-slate-600 dark:text-slate-300">{t.actualResult}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-right font-mono tabular-nums text-[11px] text-slate-500">
                          {t.durationMs}ms
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4. FINDINGS & RISK MATRIX */}
      {activeRun && subTab === 'findings' && (
        <FindingsSubView run={activeRun} isDark={isDark} onUpdateFinding={handleUpdateFinding} />
      )}

      {/* 5. PERFORMANCE OBSERVATORY */}
      {activeRun && subTab === 'performance' && <PerformanceSubView run={activeRun} isDark={isDark} />}

      {/* 6. COMPATIBILITY & ACCESSIBILITY */}
      {activeRun && subTab === 'compat' && <CompatibilitySubView run={activeRun} />}

      {/* 7. REPOSITORY INTELLIGENCE & 18-SECTION REPORTS */}
      {activeRun && subTab === 'repo' && (
        <RepoAndReportsSubView
          run={activeRun}
          isDark={isDark}
          onExport={(fmt) => handleExport(activeRun.id, fmt)}
        />
      )}

      {/* 8. HISTORY & BEFORE/AFTER DIFF */}
      {subTab === 'history' && (
        <HistoryAndDiffSubView
          runs={runs}
          activeRunId={activeRun?.id ?? null}
          isDark={isDark}
          onSelectRun={(id) => {
            void loadRunDetail(id);
            setSubTab('overview');
          }}
          onCompare={handleCompare}
          comparison={comparison}
          comparing={comparing}
          onExportRun={handleExport}
        />
      )}
    </div>
  );
};

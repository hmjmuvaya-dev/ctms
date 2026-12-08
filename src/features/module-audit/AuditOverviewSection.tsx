import React, { useMemo } from 'react';
import type * as echarts from 'echarts';
import { CheckCircle2, XCircle } from 'lucide-react';
import { EChartCard } from '../../components/charts/EChartCard';
import type { AuditOverviewPayload } from '../../types/moduleAudit';
import {
  AuditBar,
  AVAILABILITY_META,
  FINAL_STATUS_TONE,
  formatAuditDate,
  FUNCTIONALITY_META,
  StatusTag,
} from './ModuleAuditShared';

interface AuditOverviewSectionProps {
  overview: AuditOverviewPayload;
  isDark: boolean;
  onDrillPhase: (phaseNumber: number) => void;
  onInspectModule: (moduleId: string) => void;
}

export const AuditOverviewSection: React.FC<AuditOverviewSectionProps> = ({
  overview,
  isDark,
  onDrillPhase,
  onInspectModule,
}) => {
  const { kpis, progress, scores, phases, moduleMatrix } = overview;

  const axisColor = isDark ? '#94a3b8' : '#475569';
  const gridLine = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.08)';

  // Phase Completion Stacked Bar Chart
  const phaseChartOption = useMemo<echarts.EChartsOption>(
    () => ({
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      legend: {
        top: 0,
        textStyle: { color: axisColor, fontSize: 11 },
      },
      grid: { left: 40, right: 16, top: 36, bottom: 28 },
      xAxis: {
        type: 'category',
        data: phases.map((p) => p.code),
        axisLabel: { color: axisColor, fontSize: 11 },
        axisLine: { lineStyle: { color: gridLine } },
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: axisColor, fontSize: 11 },
        splitLine: { lineStyle: { color: gridLine } },
      },
      series: [
        {
          name: 'Tersedia Penuh',
          type: 'bar',
          stack: 'subs',
          itemStyle: { color: '#10b981' },
          data: phases.map((p) => p.submoduleAvailable),
        },
        {
          name: 'Sebagian',
          type: 'bar',
          stack: 'subs',
          itemStyle: { color: '#f59e0b' },
          data: phases.map((p) => p.submodulePartial),
        },
        {
          name: 'Belum Tersedia',
          type: 'bar',
          stack: 'subs',
          itemStyle: { color: '#ef4444' },
          data: phases.map((p) => p.submoduleNotAvailable),
        },
        {
          name: 'Belum Diverifikasi',
          type: 'bar',
          stack: 'subs',
          itemStyle: { color: '#64748b' },
          data: phases.map((p) => p.submoduleUnverified),
        },
      ],
    }),
    [phases, axisColor, gridLine]
  );

  // Module Availability Donut
  const availDonutOption = useMemo<echarts.EChartsOption>(
    () => ({
      tooltip: { trigger: 'item', formatter: '{b}: {c} modul ({d}%)' },
      legend: { bottom: 0, textStyle: { color: axisColor, fontSize: 11 } },
      series: [
        {
          name: 'Availability',
          type: 'pie',
          radius: ['52%', '76%'],
          center: ['50%', '43%'],
          label: { show: false },
          data: [
            { value: kpis.modulesAvailable, name: 'Tersedia', itemStyle: { color: '#10b981' } },
            { value: kpis.modulesPartial, name: 'Sebagian', itemStyle: { color: '#f59e0b' } },
            { value: kpis.modulesNotAvailable, name: 'Belum Tersedia', itemStyle: { color: '#ef4444' } },
            { value: kpis.modulesUnverified, name: 'Belum Diverifikasi', itemStyle: { color: '#64748b' } },
          ].filter((d) => d.value > 0),
        },
      ],
    }),
    [kpis, axisColor]
  );

  // 7 Separate Audit Scores Horizontal Bar
  const scoreBarOption = useMemo<echarts.EChartsOption>(
    () => ({
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v) => `${v}%` },
      grid: { left: 135, right: 32, top: 10, bottom: 24 },
      xAxis: {
        type: 'value',
        max: 100,
        axisLabel: { color: axisColor, fontSize: 10, formatter: '{value}%' },
        splitLine: { lineStyle: { color: gridLine } },
      },
      yAxis: {
        type: 'category',
        data: [
          'Testing',
          'Integration',
          'Functionality',
          'Activation',
          'Availability',
          'Security',
          'Financial Calc',
        ],
        axisLabel: { color: axisColor, fontSize: 11 },
        axisLine: { lineStyle: { color: gridLine } },
      },
      series: [
        {
          type: 'bar',
          barWidth: 14,
          data: [
            scores.testingScore,
            scores.integrationScore,
            scores.functionalityScore,
            scores.activationScore,
            scores.availabilityScore,
            scores.securityScore,
            scores.financialAccuracyScore,
          ].map((v) => ({
            value: v,
            itemStyle: {
              color: v >= 85 ? '#10b981' : v >= 60 ? '#3b82f6' : v >= 35 ? '#f59e0b' : '#ef4444',
              borderRadius: [0, 3, 3, 0],
            },
          })),
          label: { show: true, position: 'right', formatter: '{c}%', color: axisColor, fontSize: 10 },
        },
      ],
    }),
    [scores, axisColor, gridLine]
  );

  // 12 Required KPI Cards (Section 6)
  const kpiCards: Array<{ label: string; value: number; sub: string; accent?: string }> = [
    { label: 'Total Phase', value: kpis.totalPhases, sub: 'Master architecture' },
    { label: 'Total Modul', value: kpis.totalModules, sub: 'Katalog resmi 1–66' },
    { label: 'Total Submodul', value: kpis.totalSubmodules, sub: 'Verifikasi granular' },
    { label: 'Modul Tersedia', value: kpis.modulesAvailable, sub: `Sebagian: ${kpis.modulesPartial}`, accent: 'text-emerald-600 dark:text-emerald-400' },
    { label: 'Modul Belum Tersedia', value: kpis.modulesNotAvailable, sub: `Unverified: ${kpis.modulesUnverified}`, accent: kpis.modulesNotAvailable > 0 ? 'text-rose-600 dark:text-rose-400' : undefined },
    { label: 'Modul Aktif', value: kpis.modulesActive, sub: `Unconfigured: ${kpis.modulesUnconfigured}`, accent: 'text-emerald-600 dark:text-emerald-400' },
    { label: 'Modul Nonaktif', value: kpis.modulesInactive, sub: `Unknown: ${kpis.modulesUnknownActivation}` },
    { label: 'Berfungsi Normal', value: kpis.modulesNormal, sub: `Sebagian: ${kpis.modulesPartialFunction}`, accent: 'text-emerald-600 dark:text-emerald-400' },
    { label: 'Modul Bermasalah', value: kpis.modulesProblematic, sub: 'Error / parsial / mati', accent: kpis.modulesProblematic > 0 ? 'text-amber-600 dark:text-amber-400' : undefined },
    { label: 'Modul Belum Diuji', value: kpis.modulesNotTested, sub: 'Tidak dihitung lulus', accent: kpis.modulesNotTested > 0 ? 'text-slate-600 dark:text-slate-300' : undefined },
    { label: 'Modul Lulus Audit', value: kpis.modulesPassedAudit, sub: `Dari ${kpis.totalModules} modul`, accent: 'text-blue-600 dark:text-blue-400' },
    { label: 'Modul Gagal Audit', value: kpis.modulesFailedAudit, sub: 'Error / test failed', accent: kpis.modulesFailedAudit > 0 ? 'text-rose-600 dark:text-rose-400' : undefined },
  ];

  return (
    <div className="space-y-6">
      {/* Honest Dual Rate + Final System Status Strip */}
      <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] p-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Status Akhir Sistem
              </span>
              <StatusTag label={scores.finalSystemStatus} tone={FINAL_STATUS_TONE[scores.finalSystemStatus]} />
              {overview.latestRun && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  Audit terakhir: {formatAuditDate(overview.latestRun.completedAt || overview.latestRun.startedAt)} ({overview.latestRun.durationMs} ms)
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">{scores.readinessReason}</p>
          </div>
          <div className="grid grid-cols-3 gap-5 shrink-0 border-t lg:border-t-0 lg:border-l border-[#DCE3EC] dark:border-[#293544] pt-3 lg:pt-0 lg:pl-6">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">Completion Rate</div>
              <div className="text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {scores.completionRatePct.toFixed(1)}%
              </div>
              <div className="text-[10px] text-slate-500 tabular-nums">dari {scores.totalCatalogItems} item</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">Verified Pass Rate</div>
              <div className="text-xl font-bold tabular-nums text-blue-600 dark:text-blue-400">
                {scores.verifiedPassRatePct.toFixed(1)}%
              </div>
              <div className="text-[10px] text-slate-500 tabular-nums">
                {scores.passedVerifiedItemsCount}/{scores.verifiedItemsCount} terverifikasi
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">Belum Diverifikasi</div>
              <div className="text-xl font-bold tabular-nums text-slate-700 dark:text-slate-200">
                {scores.unverifiedItemsCount}
              </div>
              <div className="text-[10px] text-slate-500">tidak masuk lulus</div>
            </div>
          </div>
        </div>
      </div>

      {/* 12 Dynamic KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {kpiCards.map((c) => (
          <div
            key={c.label}
            className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] px-3.5 py-3"
          >
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">{c.label}</div>
            <div className={`text-2xl font-bold tabular-nums mt-1 ${c.accent ?? 'text-slate-900 dark:text-slate-100'}`}>
              {c.value.toLocaleString('id-ID')}
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate tabular-nums">{c.sub}</div>
          </div>
        ))}
      </div>

      {/* 8 Progress Bars + 7 Separate Audit Scores */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Progress Overview (8 Dimensi)</h3>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">Otomatis dari DB</span>
          </div>
          <AuditBar label="Kelengkapan Modul" value={progress.moduleCompletenessPct} detail={`${kpis.modulesAvailable} penuh / ${kpis.modulesPartial} sebagian`} />
          <AuditBar label="Kelengkapan Submodul" value={progress.submoduleCompletenessPct} detail={`${kpis.submodulesAvailable} penuh / ${kpis.submodulesPartial} sebagian`} />
          <AuditBar label="Aktivasi Modul" value={progress.moduleActivationPct} detail={`${kpis.modulesActive}/${kpis.totalModules} aktif`} />
          <AuditBar label="Fungsionalitas" value={progress.functionalityPct} detail={`${kpis.modulesNormal}/${kpis.totalModules} normal`} />
          <AuditBar label="Integrasi Antarmodul" value={progress.integrationPct} detail={`${overview.integrationSummary.connected}/${overview.integrationSummary.total} connected`} />
          <AuditBar label="Pengujian & Verifikasi" value={progress.testingPct} detail={`${kpis.totalModules - kpis.modulesNotTested}/${kpis.totalModules} modul teruji`} />
          <AuditBar label="Security Validation" value={progress.securityValidationPct} detail="RBAC, RLS, Auth, CSP" />
          <AuditBar label="Financial Calculation Validation" value={progress.financialCalculationPct} detail={`${overview.financialCalcSummary.passed}/${overview.financialCalcSummary.total} formula`} />
        </div>

        <EChartCard
          title="7 Skor Audit Terpisah"
          subtitle="Setiap dimensi dihitung independen tanpa menyembunyikan item yang belum diuji"
          option={scoreBarOption}
          isDark={isDark}
          height={295}
          dataTag="Data Aktual"
          sourceLabel="CTMS Module Audit DB"
        />
      </div>

      {/* Phase Completion Chart + Availability Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          <EChartCard
            title="Kemajuan Submodul per Phase (Phase 1–8)"
            subtitle="Klik batang Phase untuk langsung memfilter Master Checklist"
            option={phaseChartOption}
            isDark={isDark}
            height={285}
            dataTag="Data Aktual"
            sourceLabel="audit_submodules"
            onPointClick={(p) => {
              const idx = p.dataIndex;
              if (typeof idx === 'number' && phases[idx]) onDrillPhase(phases[idx].phaseNumber);
            }}
          />
        </div>
        <EChartCard
          title="Distribusi Keberadaan 66 Modul"
          subtitle="Tersedia penuh, sebagian, belum tersedia, atau unverified"
          option={availDonutOption}
          isDark={isDark}
          height={285}
          dataTag="Data Aktual"
          sourceLabel="audit_modules"
        />
      </div>

      {/* Phase Completion Table */}
      <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#DCE3EC] dark:border-[#293544] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Ringkasan Phase Completion (Phase 1–8)</h3>
          <span className="text-[11px] text-slate-500">Klik baris untuk drill-down</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-[#0B0F14] text-slate-500 dark:text-slate-400 border-b border-[#DCE3EC] dark:border-[#293544]">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium">Phase</th>
                <th className="text-right px-3 py-2.5 font-medium">Modul</th>
                <th className="text-right px-3 py-2.5 font-medium">Submodul</th>
                <th className="text-right px-3 py-2.5 font-medium">Tersedia</th>
                <th className="text-right px-3 py-2.5 font-medium">Belum</th>
                <th className="text-right px-3 py-2.5 font-medium">Aktif</th>
                <th className="text-right px-3 py-2.5 font-medium">Nonaktif</th>
                <th className="text-right px-3 py-2.5 font-medium">Normal</th>
                <th className="text-right px-3 py-2.5 font-medium">Bermasalah</th>
                <th className="text-right px-3 py-2.5 font-medium">Blm Diuji</th>
                <th className="text-right px-3 py-2.5 font-medium">Kelengkapan</th>
                <th className="text-right px-4 py-2.5 font-medium">Lulus Audit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {phases.map((p) => (
                <tr
                  key={p.id}
                  onClick={() => onDrillPhase(p.phaseNumber)}
                  className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <td className="px-4 py-2.5">
                    <span className="font-mono text-[11px] text-slate-500 mr-2">{p.code}</span>
                    <span className="font-medium text-slate-900 dark:text-slate-100">{p.name}</span>
                  </td>
                  <td className="text-right px-3 py-2.5 tabular-nums">{p.totalModules}</td>
                  <td className="text-right px-3 py-2.5 tabular-nums">{p.totalSubmodules}</td>
                  <td className="text-right px-3 py-2.5 tabular-nums text-emerald-600 dark:text-emerald-400">{p.availableModules}</td>
                  <td className="text-right px-3 py-2.5 tabular-nums">{p.notAvailableModules}</td>
                  <td className="text-right px-3 py-2.5 tabular-nums text-emerald-600 dark:text-emerald-400">{p.activeModules}</td>
                  <td className="text-right px-3 py-2.5 tabular-nums">{p.inactiveModules}</td>
                  <td className="text-right px-3 py-2.5 tabular-nums">{p.normalModules}</td>
                  <td className="text-right px-3 py-2.5 tabular-nums text-amber-600 dark:text-amber-400">{p.problematicModules}</td>
                  <td className="text-right px-3 py-2.5 tabular-nums text-slate-500">{p.notTestedModules}</td>
                  <td className="text-right px-3 py-2.5 tabular-nums font-semibold">{p.completionPct.toFixed(1)}%</td>
                  <td className="text-right px-4 py-2.5 tabular-nums font-semibold text-blue-600 dark:text-blue-400">{p.auditPassPct.toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 66-Module Status Heatmap Matrix */}
      <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Module Status Matrix (Heatmap 66 Modul)</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Klik sel modul untuk membuka 20 atribut detail audit & bukti</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />Normal &amp; Teruji</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-blue-500" />Tersedia / Blm Diuji</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-amber-500" />Sebagian</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-rose-500" />Error / Belum Ada</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-slate-400" />Unverified</span>
          </div>
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-6 md:grid-cols-11 gap-1.5">
          {moduleMatrix.map((m) => {
            const cellStyle =
              m.availabilityStatus === 'UNVERIFIED'
                ? 'bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                : m.functionalityStatus === 'ERROR' || m.testingStatus === 'FAILED' || m.availabilityStatus === 'NOT_AVAILABLE'
                  ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35'
                  : m.availabilityStatus === 'PARTIAL' || m.functionalityStatus === 'PARTIAL'
                    ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35'
                    : m.functionalityStatus === 'NORMAL' && m.testingStatus !== 'NOT_TESTED'
                      ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/35'
                      : 'bg-blue-500/15 text-blue-800 dark:text-blue-300 border-blue-500/35';

            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onInspectModule(m.id)}
                title={`${m.code} ${m.name} | Avail: ${AVAILABILITY_META[m.availabilityStatus].label} | Func: ${FUNCTIONALITY_META[m.functionalityStatus].label} | ${m.progressPct}% (${m.submoduleCount} submodul)`}
                className={`rounded border px-2 py-1.5 text-left transition-opacity hover:opacity-80 ${cellStyle}`}
              >
                <div className="flex items-center justify-between text-[10px] font-mono font-semibold">
                  <span>{m.code}</span>
                  <span className="tabular-nums">{Math.round(m.progressPct)}%</span>
                </div>
                <div className="text-[10px] truncate mt-0.5 leading-tight">{m.name}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Production Readiness Gates */}
      <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#DCE3EC] dark:border-[#293544]">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Gerbang Wajib Kesiapan Produksi</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Status Production Ready hanya diberikan apabila seluruh gerbang wajib keamanan, RLS, 34 formula keuangan, integrasi, dan testing lulus.
          </p>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
          {scores.readinessGates.map((g) => (
            <div key={g.gate} className="px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                {g.passed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 text-amber-500 shrink-0" />
                )}
                <span className="font-medium text-slate-800 dark:text-slate-100">{g.gate}</span>
              </div>
              <div className="flex items-center gap-4 tabular-nums text-[11px]">
                <span className="text-slate-500 dark:text-slate-400">Target: {g.required}</span>
                <span className="font-medium text-slate-900 dark:text-slate-100">{g.actual}</span>
                <StatusTag label={g.passed ? 'Lulus' : 'Belum'} tone={g.passed ? 'green' : 'amber'} compact />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

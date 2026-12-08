import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, ChevronDown, ChevronRight, Search } from 'lucide-react';
import { MODULE_INVENTORY, ModuleInventoryItem, ModuleReadinessStatus } from '../../config/moduleInventory';
import {
  CROSS_MODULE_FLOWS_19,
  DASHBOARD_18_CATALOG,
  GLOBAL_BUSINESS_RULES_20,
  GLOBAL_FILTERS_15,
  MASTER_PROMPT_52_COUNTS,
  MASTER_PROMPT_52_MODULES,
  MasterPromptModuleSpec,
} from '../../config/masterPrompt52Catalog';
import {
  CHART_COMPONENT_REGISTRY,
  FinancialBoxPlotChart,
  FinancialCandlestickChart,
  FinancialFunnelChart,
  FinancialRangeChart,
} from '../../components/charts/AdvancedFinancialCharts';
import { hasRolePermission } from '../../config/rbac';
import { apiFetch } from '../../lib/apiClient';
import { AuthenticatedUser, RoleCode } from '../../types/ctms';

type InventorySubTab = 'readiness' | 'master52' | 'dashboards40' | 'governance-rules';
type MasterPhaseFilter = 'ALL' | 'P1' | 'P2' | 'P3' | 'P4' | 'P5' | 'P6' | 'SHARED';

interface ReadySnapshot {
  status?: string;
  database?: string;
  migrationsApplied?: number;
  rateLimiterMode?: string;
  backupDrReady?: boolean;
  supabaseMigrationsCount?: number;
  supabaseRlsPoliciesCount?: number;
  geminiConfigured?: boolean;
  supabaseConfigured?: boolean;
  environment?: {
    redisConfigured?: boolean;
  };
}

const STATUS_META: Record<
  ModuleReadinessStatus,
  { label: string; textClass: string }
> = {
  COMPLETE: {
    label: 'Lengkap',
    textClass: 'text-emerald-600 dark:text-emerald-400',
  },
  PARTIAL: {
    label: 'Sebagian',
    textClass: 'text-amber-600 dark:text-amber-400',
  },
  NOT_AVAILABLE: {
    label: 'Belum Tersedia',
    textClass: 'text-rose-600 dark:text-rose-400',
  },
  BROKEN: {
    label: 'Perlu Perbaikan',
    textClass: 'text-red-600 dark:text-red-400',
  },
  NEEDS_VERIFICATION: {
    label: 'Perlu Verifikasi',
    textClass: 'text-sky-600 dark:text-sky-400',
  },
};

export const ModuleInventoryView: React.FC<{
  token: string;
  tenantId: string;
  user: AuthenticatedUser;
  activeRoleCode?: RoleCode;
  isDark?: boolean;
  onNavigate: (tab: string) => void;
}> = ({ token, tenantId, user, activeRoleCode, isDark = false, onNavigate }) => {
  const [activeSubTab, setActiveSubTab] = useState<InventorySubTab>('readiness');
  const [phaseFilter, setPhaseFilter] = useState<'ALL' | 1 | 2 | 3 | 4 | 5 | 6>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ModuleReadinessStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [readyInfo, setReadyInfo] = useState<ReadySnapshot | null>(null);
  const [connectedCount, setConnectedCount] = useState<{ connected: number; total: number } | null>(null);

  // Master 52 Explorer state
  const [mpPhase, setMpPhase] = useState<MasterPhaseFilter>('ALL');
  const [mpStatus, setMpStatus] = useState<'ALL' | 'COMPLETE' | 'PARTIAL'>('ALL');
  const [mpSearch, setMpSearch] = useState('');
  const [expandedMpCode, setExpandedMpCode] = useState<string | null>('MP-01');

  // 40 Charts Explorer state
  const [chartTier, setChartTier] = useState<'ALL' | 'CORE' | 'ADVANCED'>('ALL');
  const [showLiveChartPreview, setShowLiveChartPreview] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch<ReadySnapshot>('/api/ready')
      .then((res) => {
        if (active) setReadyInfo(res);
      })
      .catch(() => undefined);

    const overrides = activeRoleCode ? user.customPermissions?.[`${tenantId}:${activeRoleCode}`] : undefined;
    const canViewGovernance =
      user.isSuperAdmin ||
      (activeRoleCode ? hasRolePermission(activeRoleCode, 'governance', 'view', overrides) : false);

    if (token && tenantId && canViewGovernance) {
      apiFetch<{ connectors: Array<{ status: string }> }>(`/api/phase3/connectors?tenantId=${tenantId}`, { token })
        .then((res) => {
          if (!active) return;
          const total = res.connectors.length;
          const connected = res.connectors.filter((c) => c.status === 'CONNECTED').length;
          setConnectedCount({ connected, total });
        })
        .catch(() => undefined);
    }

    return () => {
      active = false;
    };
  }, [token, tenantId, user.isSuperAdmin, user.customPermissions, activeRoleCode]);

  const summary = useMemo(() => {
    const total = MODULE_INVENTORY.length;
    let complete = 0;
    let partial = 0;
    let notAvailable = 0;
    let broken = 0;
    let needsVerification = 0;

    for (const item of MODULE_INVENTORY) {
      if (item.status === 'COMPLETE') complete += 1;
      else if (item.status === 'PARTIAL') partial += 1;
      else if (item.status === 'NOT_AVAILABLE') notAvailable += 1;
      else if (item.status === 'BROKEN') broken += 1;
      else if (item.status === 'NEEDS_VERIFICATION') needsVerification += 1;
    }

    const readinessPct = total > 0 ? Math.round(((complete + partial * 0.5) / total) * 1000) / 10 : 0;
    return { total, complete, partial, notAvailable, broken, needsVerification, readinessPct };
  }, []);

  const phaseMetrics = useMemo(() => {
    return ([1, 2, 3, 4, 5, 6] as const).map((phase) => {
      const items = MODULE_INVENTORY.filter((m) => m.phase === phase);
      const comp = items.filter((m) => m.status === 'COMPLETE').length;
      const part = items.filter((m) => m.status === 'PARTIAL').length;
      const pct = items.length > 0 ? Math.round(((comp + part * 0.5) / items.length) * 100) : 0;
      return { phase, total: items.length, complete: comp, pct };
    });
  }, []);

  const filteredModules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return MODULE_INVENTORY.filter((item) => {
      if (phaseFilter !== 'ALL' && item.phase !== phaseFilter) return false;
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (q) {
        const hay = `${item.name} ${item.domain} ${item.rbacLabel} ${item.gapSummary} ${item.backendRef}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [phaseFilter, statusFilter, searchQuery]);

  const isAllowed = (item: ModuleInventoryItem): boolean => {
    if (user.isSuperAdmin) return true;
    if (!activeRoleCode) return false;
    const overrides = user.customPermissions?.[`${tenantId}:${activeRoleCode}`];
    return hasRolePermission(activeRoleCode, item.rbacModule, item.rbacAction, overrides);
  };

  const mpStats = useMemo(() => {
    const complete = MASTER_PROMPT_52_MODULES.filter((m) => m.status === 'COMPLETE').length;
    const partial = MASTER_PROMPT_52_MODULES.filter((m) => m.status === 'PARTIAL').length;
    return {
      total: MASTER_PROMPT_52_MODULES.length,
      complete,
      partial,
      groups: MASTER_PROMPT_52_COUNTS.groups,
      submodules: MASTER_PROMPT_52_COUNTS.submodules,
    };
  }, []);

  const filteredMaster52 = useMemo<MasterPromptModuleSpec[]>(() => {
    const q = mpSearch.trim().toLowerCase();
    return MASTER_PROMPT_52_MODULES.filter((mod) => {
      if (mpPhase !== 'ALL' && mod.phaseCode !== mpPhase) return false;
      if (mpStatus !== 'ALL' && mod.status !== mpStatus) return false;
      if (!q) return true;
      if (
        mod.code.toLowerCase().includes(q) ||
        mod.name.toLowerCase().includes(q) ||
        mod.note.toLowerCase().includes(q) ||
        mod.merged.some((tag) => tag.toLowerCase().includes(q))
      ) {
        return true;
      }
      return mod.groups.some(
        (g) =>
          g.title.toLowerCase().includes(q) ||
          g.items.some((sub) => sub.toLowerCase().includes(q))
      );
    });
  }, [mpPhase, mpStatus, mpSearch]);

  const filteredCharts = useMemo(() => {
    if (chartTier === 'ALL') return CHART_COMPONENT_REGISTRY;
    return CHART_COMPONENT_REGISTRY.filter((c) => c.tier === chartTier);
  }, [chartTier]);

  return (
    <div className="space-y-4">
      {/* Top Architecture Segmented Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] px-4 py-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0F14] border border-[#DCE3EC] dark:border-[#293544]">
          {(
            [
              { id: 'readiness', label: 'Kesiapan Sistem' },
              { id: 'master52', label: `52 Modul & ${mpStats.submodules.toLocaleString('id-ID')} Submodul` },
              { id: 'dashboards40', label: '18 Dasbor & 40 Chart' },
              { id: 'governance-rules', label: 'Integrasi & Aturan' },
            ] as const
          ).map((tabItem) => {
            const active = activeSubTab === tabItem.id;
            return (
              <button
                key={tabItem.id}
                type="button"
                onClick={() => setActiveSubTab(tabItem.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#0F4C81] text-white dark:bg-cyan-600 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tabItem.label}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-600 dark:text-slate-400 font-mono tabular-nums">
          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{mpStats.complete} COMPLETE</span>
          <span aria-hidden="true">·</span>
          <span className="text-amber-600 dark:text-amber-400 font-semibold">{mpStats.partial} PARTIAL</span>
          <span aria-hidden="true">·</span>
          <span>Terpadu ke 66 Modul Audit (998 Submodul)</span>
        </div>
      </div>

      {/* TAB 1: Preserved System Readiness Inventory */}
      {activeSubTab === 'readiness' && (
      <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] overflow-hidden">
        {/* Header Bar */}
        <div className="p-5 border-b border-[#DCE3EC] dark:border-[#293544] flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
              Inventaris Modul &amp; Kesiapan Sistem
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Arsitektur navigasi lengkap CTMS Enterprise yang dipetakan ke fase implementasi, kelengkapan aktual, dan kontrol akses RBAC.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {/* Phase Filter Segmented Control */}
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0F14] border border-[#DCE3EC] dark:border-[#293544]">
              {(
                [
                  { id: 'ALL', label: 'Semua' },
                  { id: 1, label: 'Phase 1' },
                  { id: 2, label: 'Phase 2' },
                  { id: 3, label: 'Phase 3' },
                  { id: 4, label: 'Phase 4' },
                  { id: 5, label: 'Phase 5' },
                  { id: 6, label: 'Phase 6' },
                ] as const
              ).map((tab) => {
                const active = phaseFilter === tab.id;
                return (
                  <button
                    key={String(tab.id)}
                    type="button"
                    onClick={() => setPhaseFilter(tab.id)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#0F4C81] text-white dark:bg-slate-800 dark:text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Status Filter */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
            >
              <option value="ALL">Semua Status ({summary.total})</option>
              <option value="COMPLETE">Lengkap ({summary.complete})</option>
              <option value="PARTIAL">Sebagian ({summary.partial})</option>
              <option value="NOT_AVAILABLE">Belum Tersedia ({summary.notAvailable})</option>
              <option value="BROKEN">Perlu Perbaikan ({summary.broken})</option>
              <option value="NEEDS_VERIFICATION">Perlu Verifikasi ({summary.needsVerification})</option>
            </select>

            {/* Search Input */}
            <div className="flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-1.5 w-full sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari modul..."
                className="w-full bg-transparent text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Clean Typographic Readiness & Live Runtime Bar */}
        <div className="px-5 py-3 bg-slate-50/80 dark:bg-[#0B0F14]/60 border-b border-[#DCE3EC] dark:border-[#293544] flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600 dark:text-slate-300">
            <span>
              Kesiapan Sistem:{' '}
              <strong className="font-mono tabular-nums text-slate-900 dark:text-white">{summary.readinessPct}%</strong>
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
            <span className="text-emerald-600 dark:text-emerald-400 font-medium font-mono tabular-nums">
              {summary.complete} Lengkap
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
            <span className="text-amber-600 dark:text-amber-400 font-medium font-mono tabular-nums">
              {summary.partial} Sebagian
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
            <span className="text-rose-600 dark:text-rose-400 font-medium font-mono tabular-nums">
              {summary.notAvailable} Belum Tersedia
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
            <span className="text-red-600 dark:text-red-400 font-medium font-mono tabular-nums">
              {summary.broken} Perlu Perbaikan
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
            <span className="text-sky-600 dark:text-sky-400 font-medium font-mono tabular-nums">
              {summary.needsVerification} Perlu Verifikasi
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-slate-500 dark:text-slate-400">
            <span>
              DB Runtime:{' '}
              <strong className="text-slate-800 dark:text-slate-200">
                {readyInfo?.database === 'sqlite_connected' ? `SQLite (${readyInfo.migrationsApplied ?? 11} migrasi)` : 'Memeriksa...'}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Supabase Env:{' '}
              <strong className={readyInfo?.supabaseConfigured ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                {readyInfo ? (readyInfo.supabaseConfigured ? 'Tersedia' : 'Belum Aktif') : '—'}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Gemini AI:{' '}
              <strong className={readyInfo?.geminiConfigured ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                {readyInfo ? (readyInfo.geminiConfigured ? 'Key Terpasang' : 'Belum Konfigurasi') : '—'}
              </strong>
            </span>
            {connectedCount && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  Konektor:{' '}
                  <strong className="text-slate-800 dark:text-slate-200">
                    {connectedCount.connected}/{connectedCount.total} Aktif
                  </strong>
                </span>
              </>
            )}
            {readyInfo && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  Limiter:{' '}
                  <strong className="text-slate-800 dark:text-slate-200">
                    {readyInfo.rateLimiterMode === 'redis-rest' ? 'Redis REST' : 'Memory+Redis Ready'}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  RLS SQL:{' '}
                  <strong className="text-emerald-600 dark:text-emerald-400">
                    {readyInfo.supabaseMigrationsCount ?? 36} ({readyInfo.supabaseRlsPoliciesCount ?? 0} policies)
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  DR Drill:{' '}
                  <strong className={readyInfo.backupDrReady ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                    {readyInfo.backupDrReady ? 'Siap' : '—'}
                  </strong>
                </span>
              </>
            )}
          </div>
        </div>

        {/* Per-Phase Completion Micro-Strip */}
        <div className="px-5 py-2.5 border-b border-[#DCE3EC] dark:border-[#293544] grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-[11px]">
          {phaseMetrics.map((pm) => (
            <button
              key={pm.phase}
              type="button"
              onClick={() => setPhaseFilter((prev) => (prev === pm.phase ? 'ALL' : pm.phase))}
              className={`text-left rounded-lg px-2.5 py-1.5 border transition-colors ${
                phaseFilter === pm.phase
                  ? 'border-[#0F4C81] bg-sky-50/70 dark:bg-slate-800 dark:border-sky-500'
                  : 'border-[#DCE3EC] dark:border-[#293544] hover:bg-slate-50 dark:hover:bg-slate-800/50'
              }`}
            >
              <div className="flex items-center justify-between font-medium text-slate-700 dark:text-slate-200">
                <span>Phase {pm.phase}</span>
                <span className="font-mono tabular-nums">{pm.pct}%</span>
              </div>
              <div className="mt-1 h-1 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-[#0F4C81] dark:bg-sky-400"
                  style={{ width: `${pm.pct}%` }}
                />
              </div>
              <div className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                {pm.complete}/{pm.total} lengkap
              </div>
            </button>
          ))}
        </div>

        {/* Main Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500 dark:text-slate-400 bg-slate-50/50 dark:bg-[#0B0F14]/30">
                <th className="py-3 pl-5 pr-3 font-medium">Modul</th>
                <th className="py-3 px-3 font-medium">Domain</th>
                <th className="py-3 px-3 font-medium">Izin Akses (RBAC)</th>
                <th className="py-3 pl-3 pr-5 font-medium text-right">Fase &amp; Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredModules.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-slate-500 dark:text-slate-400">
                    Tidak ada modul yang cocok dengan filter fase, status, atau kata kunci pencarian.
                  </td>
                </tr>
              ) : (
                filteredModules.map((item) => {
                  const allowed = isAllowed(item);
                  const statusMeta = STATUS_META[item.status];
                  const isExpanded = expandedId === item.id;

                  return (
                    <React.Fragment key={item.id}>
                      <tr
                        onClick={() => setExpandedId(isExpanded ? null : item.id)}
                        className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 pl-5 pr-3">
                          <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100">
                            {isExpanded ? (
                              <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            )}
                            <span>{item.name}</span>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {item.domain}
                        </td>
                        <td className="py-3 px-3 font-mono whitespace-nowrap">
                          <span className="text-slate-500 dark:text-slate-400">{item.rbacLabel}</span>
                          <span className="mx-1.5 text-slate-300 dark:text-slate-700">/</span>
                          <span
                            className={
                              allowed
                                ? 'font-medium text-emerald-600 dark:text-emerald-400'
                                : 'font-medium text-amber-600 dark:text-amber-400'
                            }
                          >
                            {allowed ? 'Diizinkan' : 'Dibatasi'}
                          </span>
                        </td>
                        <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap font-mono">
                          <span className="text-slate-500 dark:text-slate-400">Phase {item.phase}</span>
                          <span className="mx-1.5 text-slate-300 dark:text-slate-700">·</span>
                          <span className={`font-sans font-semibold ${statusMeta.textClass}`}>
                            {statusMeta.label}
                          </span>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/90 dark:bg-[#0B0F14]/70">
                          <td colSpan={4} className="px-5 py-3.5 text-xs">
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                              <div>
                                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Frontend</div>
                                <div className="mt-0.5 font-mono text-[11px] text-slate-800 dark:text-slate-200 break-words">
                                  {item.frontendRef}
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Backend / API</div>
                                <div className="mt-0.5 font-mono text-[11px] text-slate-800 dark:text-slate-200 break-words">
                                  {item.backendRef}
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Tabel Database</div>
                                <div className="mt-0.5 font-mono text-[11px] text-slate-800 dark:text-slate-200 break-words">
                                  {item.databaseRef}
                                </div>
                              </div>
                              <div>
                                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Bukti Pengujian</div>
                                <div className="mt-0.5 text-[11px] text-slate-800 dark:text-slate-200 break-words">
                                  {item.testEvidence}
                                </div>
                              </div>
                            </div>

                            <div className="mt-3 pt-2.5 border-t border-[#DCE3EC] dark:border-[#293544] flex flex-wrap items-center justify-between gap-3">
                              <div className="text-slate-700 dark:text-slate-300">
                                <strong className="text-slate-900 dark:text-white">Catatan Audit:</strong> {item.gapSummary}
                              </div>
                              {item.targetTab && allowed && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onNavigate(item.targetTab!);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg bg-[#0F4C81] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0c3c66] whitespace-nowrap shrink-0"
                                >
                                  Buka Modul <ArrowUpRight className="w-3.5 h-3.5" />
                                </button>
                              )}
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
      )}

      {/* TAB 2: 52 Master Prompt Modules & 1,353 Verbatim Submodules */}
      {activeSubTab === 'master52' && (
        <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] overflow-hidden">
          <div className="p-5 border-b border-[#DCE3EC] dark:border-[#293544] flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
                Arsitektur Master Induk — 52 Modul &amp; {mpStats.submodules.toLocaleString('id-ID')} Submodul
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Digabung tanpa bentrok ke katalog audit inti (M01–M66 / 998 submodul). Klik baris modul untuk menelusuri seluruh grup dan kapabilitas submodul.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0F14] border border-[#DCE3EC] dark:border-[#293544]">
                {(['ALL', 'P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'SHARED'] as const).map((ph) => (
                  <button
                    key={ph}
                    type="button"
                    onClick={() => setMpPhase(ph)}
                    className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                      mpPhase === ph
                        ? 'bg-[#0F4C81] text-white dark:bg-slate-800 dark:text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {ph === 'ALL' ? 'Semua' : ph === 'SHARED' ? 'Shared (45–52)' : ph}
                  </button>
                ))}
              </div>
              <select
                value={mpStatus}
                onChange={(e) => setMpStatus(e.target.value as typeof mpStatus)}
                aria-label="Filter status modul master"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
              >
                <option value="ALL">Semua ({mpStats.total})</option>
                <option value="COMPLETE">COMPLETE ({mpStats.complete})</option>
                <option value="PARTIAL">PARTIAL ({mpStats.partial})</option>
              </select>
              <div className="flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-1.5 w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <input
                  value={mpSearch}
                  onChange={(e) => setMpSearch(e.target.value)}
                  placeholder="Cari 52 modul / 1.353 submodul..."
                  className="w-full bg-transparent text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="px-5 py-2.5 bg-slate-50/80 dark:bg-[#0B0F14]/60 border-b border-[#DCE3EC] dark:border-[#293544] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
            <span>
              Menampilkan <strong className="text-slate-900 dark:text-white">{filteredMaster52.length}</strong> dari 52 modul ·{' '}
              <strong className="text-slate-900 dark:text-white">
                {filteredMaster52.reduce((acc, m) => acc + m.groupCount, 0)}
              </strong>{' '}
              grup ·{' '}
              <strong className="text-slate-900 dark:text-white">
                {filteredMaster52.reduce((acc, m) => acc + m.itemCount, 0).toLocaleString('id-ID')}
              </strong>{' '}
              submodul
            </span>
            <span>0 BROKEN · 0 NOT_AVAILABLE · 0 UI_ONLY</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <th className="px-4 py-3">Modul</th>
                  <th className="px-4 py-3">Fase &amp; Gabungan</th>
                  <th className="px-4 py-3 text-right">Cakupan</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE3EC] dark:divide-[#293544]">
                {filteredMaster52.map((mod) => {
                  const isOpen = expandedMpCode === mod.code;
                  return (
                    <React.Fragment key={mod.code}>
                      <tr
                        onClick={() => setExpandedMpCode(isOpen ? null : mod.code)}
                        className="cursor-pointer hover:bg-slate-50 dark:hover:bg-[#1B2633]/60 transition-colors"
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-start gap-2">
                            {isOpen ? (
                              <ChevronDown className="w-3.5 h-3.5 mt-0.5 text-slate-400 shrink-0" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 mt-0.5 text-slate-400 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 dark:text-white">
                                <span className="font-mono text-cyan-700 dark:text-[#28C7D9] mr-1.5">{mod.code}</span>
                                {mod.name}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                                {mod.note}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-medium text-slate-700 dark:text-slate-200">{mod.phaseCode}</div>
                          <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {mod.merged.join(' · ')}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap text-slate-700 dark:text-slate-200">
                          {mod.groupCount} grup · {mod.itemCount} item
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap font-mono text-[11px] font-semibold">
                          <span
                            className={
                              mod.status === 'COMPLETE'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }
                          >
                            {mod.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigate(mod.tab);
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-[#DCE3EC] dark:border-[#293544] px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1B2633]"
                          >
                            Buka <ArrowUpRight className="w-3 h-3" />
                          </button>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-slate-50/90 dark:bg-[#0B0F14]/70">
                          <td colSpan={5} className="px-5 py-4 space-y-3">
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-[11px] border-b border-[#DCE3EC] dark:border-[#293544] pb-3">
                              <div>
                                <div className="text-slate-500 dark:text-slate-400">UI / Komponen</div>
                                <div className="font-mono text-slate-800 dark:text-slate-200 break-words mt-0.5">{mod.ui}</div>
                              </div>
                              <div>
                                <div className="text-slate-500 dark:text-slate-400">API Endpoint</div>
                                <div className="font-mono text-slate-800 dark:text-slate-200 break-words mt-0.5">{mod.api}</div>
                              </div>
                              <div>
                                <div className="text-slate-500 dark:text-slate-400">Tabel DB</div>
                                <div className="font-mono text-slate-800 dark:text-slate-200 break-words mt-0.5">{mod.db}</div>
                              </div>
                              <div>
                                <div className="text-slate-500 dark:text-slate-400">Pengujian</div>
                                <div className="font-mono text-slate-800 dark:text-slate-200 break-words mt-0.5">{mod.test}</div>
                              </div>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                              {mod.groups.map((grp) => (
                                <div
                                  key={grp.title}
                                  className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-3"
                                >
                                  <div className="font-semibold text-slate-900 dark:text-white text-[11px] mb-1.5">
                                    {grp.title}{' '}
                                    <span className="font-mono text-slate-500 dark:text-slate-400">({grp.items.length})</span>
                                  </div>
                                  <ul className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                                    {grp.items.map((sub) => (
                                      <li key={sub} className="leading-snug">
                                        · {sub}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
                {filteredMaster52.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-5 py-8 text-center text-slate-500 dark:text-slate-400">
                      Tidak ada modul atau submodul yang cocok dengan filter pencarian.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: 18 Visual Dashboards & 40 Apache ECharts Library */}
      {activeSubTab === 'dashboards40' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  18 Dasbor Analitik Visual (Apache ECharts)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  14 dasbor inti + 4 dasbor lanjutan baru (AI Intelligence, Group Consolidation, Approval &amp; Governance, System Monitoring).
                </p>
              </div>
              <span className="font-mono text-xs tabular-nums text-emerald-600 dark:text-emerald-400 font-semibold">
                18 / 18 AKTIF
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {DASHBOARD_18_CATALOG.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onNavigate(d.tab)}
                  className="text-left rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3.5 hover:border-cyan-600 dark:hover:border-[#28C7D9] transition-colors bg-slate-50/40 dark:bg-[#0B0F14]/40 flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      <span>
                        #{String(d.number).padStart(2, '0')} · {d.domain}
                        {d.isNewlyAdded ? ' · BARU' : ''}
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-cyan-700 dark:text-[#28C7D9]" />
                    </div>
                    <div className="font-semibold text-sm text-slate-900 dark:text-white mt-1">{d.name}</div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                      {d.metricsSummary}
                    </p>
                  </div>
                  <div className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                    {d.component}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] overflow-hidden">
            <div className="p-5 border-b border-[#DCE3EC] dark:border-[#293544] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Registri 40 Jenis Visualisasi Apache ECharts
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  21 Core Charts + 19 Advanced Financial Charts dengan tema terang/gelap &amp; ekspor PNG.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0F14] border border-[#DCE3EC] dark:border-[#293544]">
                  {(['ALL', 'CORE', 'ADVANCED'] as const).map((tier) => (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => setChartTier(tier)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md ${
                        chartTier === tier
                          ? 'bg-[#0F4C81] text-white dark:bg-slate-800 dark:text-white'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {tier === 'ALL' ? 'Semua (40)' : tier === 'CORE' ? 'Core (21)' : 'Advanced (19)'}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setShowLiveChartPreview((v) => !v)}
                  className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1B2633]"
                >
                  {showLiveChartPreview ? 'Sembunyikan Pratinjau Chart' : 'Uji Pratinjau Live Chart'}
                </button>
              </div>
            </div>

            {showLiveChartPreview && (
              <div className="p-5 border-b border-[#DCE3EC] dark:border-[#293544] bg-slate-50/60 dark:bg-[#0B0F14]/50 grid grid-cols-1 lg:grid-cols-2 gap-4">
                <FinancialFunnelChart
                  title="Contoh Corong Persetujuan (Funnel #19)"
                  subtitle="Ilustrasi alur maker-checker & posting"
                  isDark={isDark}
                  height={240}
                  dataTag="Simulasi"
                  data={[
                    { name: 'Draft Diajukan', value: 120 },
                    { name: 'Review Manajer', value: 98 },
                    { name: 'Disetujui CFO', value: 86 },
                    { name: 'Diposting ke Ledger', value: 82 },
                  ]}
                />
                <FinancialCandlestickChart
                  title="Contoh OHLC USD/IDR (Candlestick #22)"
                  subtitle="Ilustrasi volatilitas kurs harian"
                  isDark={isDark}
                  height={240}
                  dataTag="Simulasi"
                  dates={['Sen', 'Sel', 'Rab', 'Kam', 'Jum']}
                  values={[
                    [15720, 15790, 15690, 15810],
                    [15790, 15750, 15710, 15830],
                    [15750, 15840, 15730, 15860],
                    [15840, 15810, 15780, 15890],
                    [15810, 15875, 15795, 15905],
                  ]}
                />
                <FinancialBoxPlotChart
                  title="Sebaran Kuartil Nominal Transaksi (Box Plot #23)"
                  subtitle="Min / Q1 / Median / Q3 / Max (Juta IDR)"
                  isDark={isDark}
                  height={240}
                  dataTag="Simulasi"
                  categories={['Operasi', 'CAPEX', 'Payroll', 'Pajak']}
                  boxes={[
                    [12, 45, 78, 125, 240],
                    [80, 160, 290, 410, 620],
                    [95, 110, 130, 148, 175],
                    [20, 55, 85, 140, 210],
                  ]}
                />
                <FinancialRangeChart
                  title="Confidence Band Forecast Kas (Range #29)"
                  subtitle="Rentang bawah · tengah · atas (Miliar IDR)"
                  isDark={isDark}
                  height={240}
                  dataTag="Simulasi"
                  labels={['M1', 'M2', 'M3', 'M4', 'M5', 'M6']}
                  lower={[42, 40, 39, 41, 44, 46]}
                  mid={[45, 46, 48, 51, 55, 59]}
                  upper={[49, 52, 56, 61, 67, 73]}
                />
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <th className="px-4 py-2.5 w-12">#</th>
                    <th className="px-4 py-2.5">Jenis Visualisasi</th>
                    <th className="px-4 py-2.5">Tier</th>
                    <th className="px-4 py-2.5">Komponen React / ECharts</th>
                    <th className="px-4 py-2.5">Kasus Penggunaan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3EC] dark:divide-[#293544]">
                  {filteredCharts.map((c) => (
                    <tr key={c.number} className="hover:bg-slate-50 dark:hover:bg-[#1B2633]/50">
                      <td className="px-4 py-2 font-mono tabular-nums text-slate-500">{c.number}</td>
                      <td className="px-4 py-2 font-semibold text-slate-900 dark:text-white">{c.name}</td>
                      <td className="px-4 py-2 font-mono text-[11px] text-slate-600 dark:text-slate-300">{c.tier}</td>
                      <td className="px-4 py-2 font-mono text-[11px] text-cyan-700 dark:text-[#28C7D9]">
                        {c.component} <span className="text-slate-400">· {c.file}</span>
                      </td>
                      <td className="px-4 py-2 text-slate-600 dark:text-slate-300">{c.useCase}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: 15 Global Filters, 19 Cross-Module Flows & 20 Global Business Rules */}
      {activeSubTab === 'governance-rules' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#DCE3EC] dark:border-[#293544]">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                15 Filter Global &amp; Dimensi Analitik
              </h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 divide-y md:divide-y-0 gap-px bg-[#DCE3EC] dark:bg-[#293544]">
              {GLOBAL_FILTERS_15.map((f, idx) => (
                <div key={f.name} className="bg-white dark:bg-[#151D27] p-3.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      <span className="font-mono text-slate-400 mr-1.5">{String(idx + 1).padStart(2, '0')}</span>
                      {f.name}
                    </span>
                    <span className="font-mono text-[10.5px] font-semibold text-emerald-600 dark:text-emerald-400">
                      {f.status}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{f.location}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#DCE3EC] dark:border-[#293544]">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                19 Aliran Data Lintas Modul (Cross-Module Integration)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <th className="px-4 py-2.5 w-10">#</th>
                    <th className="px-4 py-2.5">Aliran Modul</th>
                    <th className="px-4 py-2.5">Mekanisme Sinkronisasi</th>
                    <th className="px-4 py-2.5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3EC] dark:divide-[#293544]">
                  {CROSS_MODULE_FLOWS_19.map((fl) => (
                    <tr key={fl.order} className="hover:bg-slate-50 dark:hover:bg-[#1B2633]/50">
                      <td className="px-4 py-2 font-mono tabular-nums text-slate-500">{fl.order}</td>
                      <td className="px-4 py-2 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        {fl.from} → {fl.to}
                      </td>
                      <td className="px-4 py-2 text-slate-600 dark:text-slate-300">{fl.mechanism}</td>
                      <td className="px-4 py-2 text-right font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                        {fl.verified ? 'VERIFIED' : 'PENDING'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#DCE3EC] dark:border-[#293544]">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                20 Aturan Bisnis Global (Global Business Rules)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <th className="px-4 py-2.5 w-10">#</th>
                    <th className="px-4 py-2.5">Aturan Bisnis</th>
                    <th className="px-4 py-2.5">Penegakan Sistem</th>
                    <th className="px-4 py-2.5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3EC] dark:divide-[#293544]">
                  {GLOBAL_BUSINESS_RULES_20.map((r) => (
                    <tr key={r.number} className="hover:bg-slate-50 dark:hover:bg-[#1B2633]/50">
                      <td className="px-4 py-2 font-mono tabular-nums text-slate-500">{r.number}</td>
                      <td className="px-4 py-2 font-semibold text-slate-900 dark:text-white">{r.rule}</td>
                      <td className="px-4 py-2 text-slate-600 dark:text-slate-300">{r.enforcement}</td>
                      <td className="px-4 py-2 text-right font-mono text-[11px] font-semibold">
                        <span
                          className={
                            r.status === 'ENFORCED'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }
                        >
                          {r.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

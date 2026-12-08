import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  CheckSquare,
  Database,
  FileSpreadsheet,
  FlaskConical,
  GitFork,
  History,
  LayoutDashboard,
  ListChecks,
  Play,
  RefreshCw,
  Settings,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import type { AuditOverviewPayload, AuditSubmenuId } from '../../types/moduleAudit';
import { AuditOverviewSection } from './AuditOverviewSection';
import { FindingsReportsConfigSection } from './FindingsReportsConfigSection';
import { MasterChecklistSection } from './MasterChecklistSection';
import {
  AuditDetailDrawer,
  auditFetch as authorizedFetch,
  FINAL_STATUS_TONE,
  setModuleAuditToken,
  StatusTag,
} from './ModuleAuditShared';
import { SpecializedAuditsSection } from './SpecializedAuditsSection';

interface ModuleAuditHubViewProps {
  token?: string | null;
  tenantId: string;
  isDark: boolean;
}

const SUBMENUS: Array<{ id: AuditSubmenuId; num: string; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', num: '01', label: 'Audit Overview', icon: LayoutDashboard },
  { id: 'master-checklist', num: '02', label: 'Master Module Checklist', icon: ListChecks },
  { id: 'submodule-checklist', num: '03', label: 'Submodule Checklist', icon: CheckSquare },
  { id: 'functionality', num: '04', label: 'Functionality Audit', icon: Wrench },
  { id: 'integration', num: '05', label: 'Integration Audit', icon: GitFork },
  { id: 'database', num: '06', label: 'Database Audit', icon: Database },
  { id: 'security', num: '07', label: 'Security & Permission', icon: ShieldCheck },
  { id: 'financial-calc', num: '08', label: 'Financial Calculation', icon: Calculator },
  { id: 'testing', num: '09', label: 'Testing & Validation', icon: FlaskConical },
  { id: 'history', num: '10', label: 'Audit History', icon: History },
  { id: 'findings', num: '11', label: 'Audit Findings', icon: AlertTriangle },
  { id: 'reports', num: '12', label: 'Audit Reports', icon: FileSpreadsheet },
  { id: 'configuration', num: '13', label: 'Audit Configuration', icon: Settings },
];

export const ModuleAuditHubView: React.FC<ModuleAuditHubViewProps> = ({ token, tenantId, isDark }) => {
  if (token !== undefined) {
    setModuleAuditToken(token);
  }
  const [activeSubmenu, setActiveSubmenu] = useState<AuditSubmenuId>('overview');
  const [phaseDrill, setPhaseDrill] = useState<number | null>(null);
  const [overview, setOverview] = useState<AuditOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [runningFull, setRunningFull] = useState(false);
  const [runProgressLabel, setRunProgressLabel] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [detailTarget, setDetailTarget] = useState<{ type: 'MODULE' | 'SUBMODULE'; id: string } | null>(null);

  const loadOverview = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await authorizedFetch(`/api/module-audit/overview?tenantId=${encodeURIComponent(tenantId)}`);
      if (!res.ok) {
        const b = await res.json().catch(() => ({}));
        throw new Error(b.error || 'Gagal memuat Audit Overview.');
      }
      const data: AuditOverviewPayload = await res.json();
      setOverview(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat overview audit.');
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleDataChanged = useCallback(() => {
    void loadOverview();
    setRefreshKey((k) => k + 1);
  }, [loadOverview]);

  const handleRunFullAudit = async () => {
    if (!tenantId || runningFull) return;
    setRunningFull(true);
    setError(null);
    const t0 = Date.now();
    setRunProgressLabel('Menjalankan audit penuh: 8 Phase, 66 modul, 998 submodul, 34 formula, 16 integrasi, DB & RLS...');
    try {
      const res = await authorizedFetch('/api/module-audit/run-full-audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenantId, enableLiveProbe: true }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Run Full System Audit gagal.');
      const elapsed = body.run?.durationMs ?? Date.now() - t0;
      setRunProgressLabel(`Audit selesai dalam ${elapsed} ms — Status: ${body.run?.finalSystemStatus ?? 'OK'}.`);
      handleDataChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal menjalankan system audit.');
      setRunProgressLabel('');
    } finally {
      setRunningFull(false);
    }
  };

  const perms = overview?.permissions ?? {
    canView: true,
    canEditNotes: false,
    canRunAudit: false,
    canManageConfig: false,
    canVerifyCloseFindings: false,
    role: 'EXECUTIVE_VIEWER',
  };

  return (
    <div className="space-y-5">
      {/* Page Header + Run Full System Audit CTA */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-4 border-b border-[#DCE3EC] dark:border-[#293544]">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Module Inventory &amp; System Audit
            </h1>
            {overview && (
              <StatusTag
                label={overview.scores.finalSystemStatus}
                tone={FINAL_STATUS_TONE[overview.scores.finalSystemStatus]}
              />
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Pusat kontrol audit menyeluruh CTMS Enterprise — 8 Phase, 66 Modul, 998 Submodul, 34 Formula Keuangan, 16 Integrasi, Database &amp; RLS, dan 13 Laporan Ekspor.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDataChanged}
            disabled={loading || runningFull}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#11161D] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Segarkan
          </button>
          <button
            type="button"
            onClick={handleRunFullAudit}
            disabled={runningFull || !perms.canRunAudit}
            title={perms.canRunAudit ? 'Jalankan pemeriksaan otomatis read-only seluruh sistem' : `Peran ${perms.role} tidak dapat menjalankan audit`}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            {runningFull ? 'Menjalankan Audit Penuh...' : 'Run Full System Audit'}
          </button>
        </div>
      </div>

      {/* Run Progress Bar */}
      {(runningFull || runProgressLabel) && (
        <div className="rounded-lg border border-blue-500/25 bg-blue-500/8 px-4 py-2.5 text-xs space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-blue-800 dark:text-blue-200">
            <span>{runProgressLabel}</span>
            {!runningFull && (
              <button type="button" onClick={() => setRunProgressLabel('')} className="text-[11px] underline">
                Tutup
              </button>
            )}
          </div>
          {runningFull && (
            <div className="h-1.5 w-full rounded bg-blue-200 dark:bg-blue-950 overflow-hidden">
              <div className="h-full w-2/3 rounded bg-blue-600 animate-pulse" />
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* 13 Mandatory Submenus Navigation Rail */}
      <nav aria-label="Submenu Module Inventory dan Audit" className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] p-1.5">
        <div className="flex flex-wrap gap-1">
          {SUBMENUS.map((sm) => {
            const Icon = sm.icon;
            const active = activeSubmenu === sm.id;
            const badgeCount =
              sm.id === 'findings' && overview
                ? overview.findingsSummary.open
                : sm.id === 'financial-calc' && overview
                  ? overview.financialCalcSummary.total
                  : null;
            return (
              <button
                key={sm.id}
                type="button"
                onClick={() => setActiveSubmenu(sm.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-[11px] font-medium transition-colors ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="font-mono text-[10px] opacity-65">{sm.num}</span>
                <span>{sm.label}</span>
                {badgeCount !== null && badgeCount > 0 && (
                  <span
                    className={`ml-0.5 px-1 rounded text-[10px] tabular-nums ${
                      active
                        ? 'bg-white/20 dark:bg-[#151D27]/20'
                        : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Active Submenu Body */}
      {activeSubmenu === 'overview' && (
        overview ? (
          <AuditOverviewSection
            overview={overview}
            isDark={isDark}
            onDrillPhase={(pNum) => {
              setPhaseDrill(pNum);
              setActiveSubmenu('master-checklist');
            }}
            onInspectModule={(modId) => setDetailTarget({ type: 'MODULE', id: modId })}
          />
        ) : (
          <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] p-12 text-center text-xs text-slate-500">
            Menyiapkan katalog master 8 Phase, 66 modul, dan 998 submodul...
          </div>
        )
      )}

      {activeSubmenu === 'master-checklist' && (
        <MasterChecklistSection
          key={`mods-${refreshKey}`}
          tenantId={tenantId}
          mode="modules"
          initialPhaseFilter={phaseDrill}
          canRunAudit={perms.canRunAudit}
          onInspectItem={(type, id) => setDetailTarget({ type, id })}
          onDataChanged={handleDataChanged}
        />
      )}

      {activeSubmenu === 'submodule-checklist' && (
        <MasterChecklistSection
          key={`subs-${refreshKey}`}
          tenantId={tenantId}
          mode="submodules"
          initialPhaseFilter={phaseDrill}
          canRunAudit={perms.canRunAudit}
          onInspectItem={(type, id) => setDetailTarget({ type, id })}
          onDataChanged={handleDataChanged}
        />
      )}

      {(activeSubmenu === 'functionality' ||
        activeSubmenu === 'integration' ||
        activeSubmenu === 'database' ||
        activeSubmenu === 'security' ||
        activeSubmenu === 'financial-calc' ||
        activeSubmenu === 'testing') && (
        <SpecializedAuditsSection
          tenantId={tenantId}
          activeTab={activeSubmenu}
          isDark={isDark}
          canRunAudit={perms.canRunAudit}
          refreshKey={refreshKey}
          onInspectModule={(modId) => setDetailTarget({ type: 'MODULE', id: modId })}
          onDataChanged={handleDataChanged}
        />
      )}

      {(activeSubmenu === 'history' ||
        activeSubmenu === 'findings' ||
        activeSubmenu === 'reports' ||
        activeSubmenu === 'configuration') && (
        <FindingsReportsConfigSection
          tenantId={tenantId}
          activeTab={activeSubmenu}
          permissions={perms}
          refreshKey={refreshKey}
          onDataChanged={handleDataChanged}
        />
      )}

      {/* 20-Field Audit Detail & Evidence Drawer */}
      <AuditDetailDrawer
        tenantId={tenantId}
        target={detailTarget}
        canRunAudit={perms.canRunAudit}
        canEditNotes={perms.canEditNotes}
        onClose={() => setDetailTarget(null)}
        onUpdated={handleDataChanged}
      />
    </div>
  );
};

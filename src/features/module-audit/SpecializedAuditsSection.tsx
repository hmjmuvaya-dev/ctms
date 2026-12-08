import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type * as echarts from 'echarts';
import { Eye, Play, Search } from 'lucide-react';
import { EChartCard } from '../../components/charts/EChartCard';
import type {
  AuditDependencyRecord,
  AuditModuleRecord,
  AuditRunRecord,
  AuditSubmenuId,
  AuditTestCaseRecord,
  DatabaseAuditPayload,
  SecurityAuditPayload,
} from '../../types/moduleAudit';
import {
  ACTIVATION_META,
  auditFetch as authorizedFetch,
  DEP_STATUS_META,
  FINAL_STATUS_TONE,
  formatAuditDate,
  FUNCTIONALITY_META,
  StatusTag,
  TC_STATUS_META,
  TESTING_META,
} from './ModuleAuditShared';

interface SpecializedAuditsSectionProps {
  tenantId: string;
  activeTab: Extract<
    AuditSubmenuId,
    'functionality' | 'integration' | 'database' | 'security' | 'financial-calc' | 'testing'
  >;
  isDark: boolean;
  canRunAudit: boolean;
  refreshKey: number;
  onInspectModule: (moduleId: string) => void;
  onDataChanged: () => void;
}

export const SpecializedAuditsSection: React.FC<SpecializedAuditsSectionProps> = ({
  tenantId,
  activeTab,
  isDark,
  canRunAudit,
  refreshKey,
  onInspectModule,
  onDataChanged,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [runningFc, setRunningFc] = useState(false);

  const [funcModules, setFuncModules] = useState<AuditModuleRecord[]>([]);
  const [funcFilter, setFuncFilter] = useState('');
  const [deps, setDeps] = useState<AuditDependencyRecord[]>([]);
  const [depSummary, setDepSummary] = useState({ total: 0, connected: 0, partiallyConnected: 0, disconnected: 0, notVerified: 0 });
  const [dbAudit, setDbAudit] = useState<DatabaseAuditPayload | null>(null);
  const [dbSearch, setDbSearch] = useState('');
  const [secAudit, setSecAudit] = useState<SecurityAuditPayload | null>(null);
  const [fcItems, setFcItems] = useState<AuditTestCaseRecord[]>([]);
  const [fcSummary, setFcSummary] = useState({ total: 0, passed: 0, failed: 0, notAvailable: 0, notTested: 0, error: 0, scorePct: 0 });
  const [testingData, setTestingData] = useState<{
    runs: AuditRunRecord[];
    testSuites: Array<{ file: string; caseCount: number; kind: string; sizeBytes: number }>;
    totalSuiteFiles: number;
    totalStaticTestCases: number;
    moduleTestingBreakdown: Array<{ testing_status: string; c: number }>;
  } | null>(null);

  const loadTab = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (activeTab === 'functionality') {
        const res = await authorizedFetch(`/api/module-audit/checklist?tenantId=${encodeURIComponent(tenantId)}&view=modules&pageSize=100`);
        if (!res.ok) throw new Error('Gagal memuat Functionality Audit.');
        const data = await res.json();
        setFuncModules(data.items ?? []);
      } else if (activeTab === 'integration') {
        const res = await authorizedFetch(`/api/module-audit/integration-audit?tenantId=${encodeURIComponent(tenantId)}`);
        if (!res.ok) throw new Error('Gagal memuat Integration Audit.');
        const data = await res.json();
        setDeps(data.items ?? []);
        setDepSummary(data.summary ?? { total: 0, connected: 0, partiallyConnected: 0, disconnected: 0, notVerified: 0 });
      } else if (activeTab === 'database') {
        const res = await authorizedFetch(`/api/module-audit/database-audit?tenantId=${encodeURIComponent(tenantId)}`);
        if (!res.ok) throw new Error('Gagal memuat Database Audit.');
        setDbAudit(await res.json());
      } else if (activeTab === 'security') {
        const res = await authorizedFetch(`/api/module-audit/security-audit?tenantId=${encodeURIComponent(tenantId)}`);
        if (!res.ok) throw new Error('Gagal memuat Security Audit.');
        setSecAudit(await res.json());
      } else if (activeTab === 'financial-calc') {
        const res = await authorizedFetch(`/api/module-audit/financial-audit?tenantId=${encodeURIComponent(tenantId)}`);
        if (!res.ok) throw new Error('Gagal memuat Financial Calculation Audit.');
        const data = await res.json();
        setFcItems(data.items ?? []);
        setFcSummary(data.summary ?? { total: 0, passed: 0, failed: 0, notAvailable: 0, notTested: 0, error: 0, scorePct: 0 });
      } else if (activeTab === 'testing') {
        const res = await authorizedFetch(`/api/module-audit/testing?tenantId=${encodeURIComponent(tenantId)}`);
        if (!res.ok) throw new Error('Gagal memuat Testing & Validation.');
        setTestingData(await res.json());
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat data.');
    } finally {
      setLoading(false);
    }
  }, [activeTab, tenantId]);

  useEffect(() => {
    void loadTab();
  }, [loadTab, refreshKey]);

  const handleRunFinancialAudit = async () => {
    setRunningFc(true);
    setError(null);
    try {
      const res = await authorizedFetch('/api/module-audit/financial-audit/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenantId }),
      });
      if (!res.ok) {
        const b = await res.json();
        throw new Error(b.error || 'Gagal menjalankan pengujian formula.');
      }
      await loadTab();
      onDataChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal menjalankan pengujian formula.');
    } finally {
      setRunningFc(false);
    }
  };

  // Interactive ECharts Dependency Graph for Integration Audit
  const depGraphOption = useMemo<echarts.EChartsOption | null>(() => {
    if (deps.length === 0) return null;
    const nodeMap = new Map<string, { name: string; label: string; category: number }>();
    const pickCat = (mNum: number) =>
      mNum <= 8 ? 0 : mNum <= 17 ? 1 : mNum <= 24 ? 2 : mNum <= 32 ? 3 : mNum <= 39 ? 4 : mNum <= 58 ? 5 : 6;
    for (const d of deps) {
      const sKey = `M${String(d.sourceModuleNumber).padStart(2, '0')}`;
      const tKey = `M${String(d.targetModuleNumber).padStart(2, '0')}`;
      if (!nodeMap.has(sKey)) nodeMap.set(sKey, { name: sKey, label: `${sKey}\n${d.sourceModuleName.slice(0, 18)}`, category: pickCat(d.sourceModuleNumber) });
      if (!nodeMap.has(tKey)) nodeMap.set(tKey, { name: tKey, label: `${tKey}\n${d.targetModuleName.slice(0, 18)}`, category: pickCat(d.targetModuleNumber) });
    }
    const edgeColor: Record<string, string> = {
      CONNECTED: '#10b981',
      PARTIALLY_CONNECTED: '#f59e0b',
      DISCONNECTED: '#ef4444',
      NOT_VERIFIED: '#64748b',
    };
    const nodes = [...nodeMap.values()].map((n) => ({
      name: n.name,
      category: n.category,
      symbolSize: n.name === 'M45' || n.name === 'M06' || n.name === 'M33' ? 44 : 34,
      label: { show: true, formatter: n.name, fontSize: 10, color: '#ffffff', fontWeight: 600 },
      tooltip: { formatter: n.label.replace('\n', ' — ') },
    }));
    const links = deps.map((d) => ({
      source: `M${String(d.sourceModuleNumber).padStart(2, '0')}`,
      target: `M${String(d.targetModuleNumber).padStart(2, '0')}`,
      lineStyle: { color: edgeColor[d.status] ?? '#64748b', width: 2, curveness: 0.14 },
      tooltip: {
        formatter: `<b>${d.code}</b>: ${d.sourceModuleName} → ${d.targetModuleName}<br/>${d.dataFlowLabel}<br/>Status: <b>${d.status}</b>`,
      },
    }));

    return {
      tooltip: { trigger: 'item' },
      legend: {
        top: 0,
        textStyle: { color: isDark ? '#94a3b8' : '#475569', fontSize: 10 },
        data: ['Core P1', 'Treasury P2', 'Planning P3', 'Macro P4', 'AI P5', 'Dashboard P7', 'Shared P8'],
      },
      series: [
        {
          type: 'graph',
          layout: 'circular',
          roam: true,
          circular: { rotateLabel: false },
          edgeSymbol: ['circle', 'arrow'],
          edgeSymbolSize: [3, 8],
          categories: [
            { name: 'Core P1', itemStyle: { color: '#0284c7' } },
            { name: 'Treasury P2', itemStyle: { color: '#0d9488' } },
            { name: 'Planning P3', itemStyle: { color: '#4f46e5' } },
            { name: 'Macro P4', itemStyle: { color: '#d97706' } },
            { name: 'AI P5', itemStyle: { color: '#7c3aed' } },
            { name: 'Dashboard P7', itemStyle: { color: '#059669' } },
            { name: 'Shared P8', itemStyle: { color: '#475569' } },
          ],
          data: nodes,
          links,
          emphasis: { focus: 'adjacency' },
        },
      ],
    };
  }, [deps, isDark]);

  if (loading) {
    return (
      <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] p-10 text-center text-xs text-slate-500">
        Memuat data audit aktual dari server...
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
        {error}
      </div>
    );
  }

  // (4) Functionality Audit
  if (activeTab === 'functionality') {
    const filtered = funcFilter
      ? funcModules.filter((m) => m.functionalityStatus === funcFilter)
      : funcModules;
    const countOf = (st: string) => funcModules.filter((m) => m.functionalityStatus === st).length;

    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            ['', 'Total Modul', funcModules.length, 'text-slate-900 dark:text-slate-100'],
            ['NORMAL', 'Berfungsi Normal', countOf('NORMAL'), 'text-emerald-600 dark:text-emerald-400'],
            ['PARTIAL', 'Berfungsi Sebagian', countOf('PARTIAL'), 'text-amber-600 dark:text-amber-400'],
            ['ERROR', 'Error / Gagal', countOf('ERROR') + countOf('NOT_WORKING'), 'text-rose-600 dark:text-rose-400'],
            ['NOT_TESTED', 'Belum Diuji', countOf('NOT_TESTED'), 'text-slate-500'],
          ].map(([key, label, val, cls]) => (
            <button
              key={String(key)}
              type="button"
              onClick={() => setFuncFilter(String(key))}
              className={`rounded-lg border p-3 text-left transition-colors ${
                funcFilter === key
                  ? 'border-blue-500 bg-blue-500/5'
                  : 'border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D]'
              }`}
            >
              <div className="text-[11px] text-slate-500 dark:text-slate-400">{label}</div>
              <div className={`text-2xl font-bold tabular-nums mt-0.5 ${cls}`}>{val}</div>
            </button>
          ))}
        </div>

        <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-[#0B0F14] text-slate-500 dark:text-slate-400 border-b border-[#DCE3EC] dark:border-[#293544]">
                <tr>
                  <th className="text-left px-4 py-2.5 font-medium">Modul</th>
                  <th className="text-left px-3 py-2.5 font-medium">Activation</th>
                  <th className="text-left px-3 py-2.5 font-medium">Functionality</th>
                  <th className="text-center px-2 py-2.5 font-medium">UI</th>
                  <th className="text-center px-2 py-2.5 font-medium">API</th>
                  <th className="text-center px-2 py-2.5 font-medium">DB</th>
                  <th className="text-left px-3 py-2.5 font-medium">Hasil Pemeriksaan &amp; Error</th>
                  <th className="text-right px-4 py-2.5 font-medium">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filtered.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-2">
                      <span className="font-mono text-[10px] text-slate-500 mr-1.5">{m.code}</span>
                      <span className="font-medium text-slate-900 dark:text-slate-100">{m.name}</span>
                    </td>
                    <td className="px-3 py-2"><StatusTag compact {...ACTIVATION_META[m.activationStatus]} /></td>
                    <td className="px-3 py-2"><StatusTag compact {...FUNCTIONALITY_META[m.functionalityStatus]} /></td>
                    <td className="px-2 py-2 text-center font-mono text-[10px]">{m.frontendConnected ? '✓' : '—'}</td>
                    <td className="px-2 py-2 text-center font-mono text-[10px]">{m.apiConnected ? '✓' : '—'}</td>
                    <td className="px-2 py-2 text-center font-mono text-[10px]">{m.databaseConnected ? '✓' : '—'}</td>
                    <td className="px-3 py-2 text-[11px] max-w-md">
                      <div className="text-slate-600 dark:text-slate-300 truncate" title={m.checkResultSummary}>
                        {m.checkResultSummary || 'Belum diperiksa'}
                      </div>
                      {m.errorFound && (
                        <div className="text-rose-600 dark:text-rose-400 text-[10px] truncate" title={m.errorFound}>
                          {m.errorFound}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => onInspectModule(m.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Eye className="w-3 h-3" /> Detail
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // (5) Integration Audit + ECharts Dependency Graph
  if (activeTab === 'integration') {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <MetricTile label="Total Aliran Data" value={depSummary.total} />
          <MetricTile label="Connected" value={depSummary.connected} cls="text-emerald-600 dark:text-emerald-400" />
          <MetricTile label="Partially Connected" value={depSummary.partiallyConnected} cls="text-amber-600 dark:text-amber-400" />
          <MetricTile label="Disconnected" value={depSummary.disconnected} cls="text-rose-600 dark:text-rose-400" />
          <MetricTile label="Not Verified" value={depSummary.notVerified} cls="text-slate-500" />
        </div>

        <EChartCard
          title="Dependency Graph Antarmodul CTMS (Aliran Data Aktual)"
          subtitle="Arah panah menunjukkan dependensi tabel, endpoint API, dan engine/service — bukan sekadar tautan menu"
          option={depGraphOption}
          isDark={isDark}
          height={360}
          dataTag="Data Aktual"
          sourceLabel="audit_dependencies"
        />

        <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-[#0B0F14] text-slate-500 dark:text-slate-400 border-b border-[#DCE3EC] dark:border-[#293544]">
                <tr>
                  <th className="text-left px-3 py-2.5 font-medium">Kode</th>
                  <th className="text-left px-3 py-2.5 font-medium">Sumber → Tujuan</th>
                  <th className="text-left px-3 py-2.5 font-medium">Aliran Data</th>
                  <th className="text-center px-2 py-2.5 font-medium">DB</th>
                  <th className="text-center px-2 py-2.5 font-medium">API</th>
                  <th className="text-center px-2 py-2.5 font-medium">Logic</th>
                  <th className="text-left px-3 py-2.5 font-medium">Status</th>
                  <th className="text-left px-3 py-2.5 font-medium">Bukti Teknis</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {deps.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-500">{d.code}</td>
                    <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                      M{String(d.sourceModuleNumber).padStart(2, '0')} {d.sourceModuleName} → M{String(d.targetModuleNumber).padStart(2, '0')} {d.targetModuleName}
                    </td>
                    <td className="px-3 py-2 text-slate-600 dark:text-slate-300 text-[11px]">{d.dataFlowLabel}</td>
                    <td className="px-2 py-2 text-center font-mono text-[11px]">{d.dbVerified ? '✓' : '—'}</td>
                    <td className="px-2 py-2 text-center font-mono text-[11px]">{d.apiVerified ? '✓' : '—'}</td>
                    <td className="px-2 py-2 text-center font-mono text-[11px]">{d.logicVerified ? '✓' : '—'}</td>
                    <td className="px-3 py-2"><StatusTag compact {...DEP_STATUS_META[d.status]} /></td>
                    <td className="px-3 py-2 text-[11px] text-slate-500">{d.evidenceText || 'Belum diperiksa'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // (6) Database Audit
  if (activeTab === 'database' && dbAudit) {
    const filteredTables = dbSearch.trim()
      ? dbAudit.sqlite.tables.filter((t) => t.name.toLowerCase().includes(dbSearch.trim().toLowerCase()))
      : dbAudit.sqlite.tables;

    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <MetricTile label="Tabel SQLite" value={dbAudit.sqlite.totalTables} />
          <MetricTile label="Migration SQLite" value={dbAudit.sqlite.migrationsApplied} />
          <MetricTile label="Index & Trigger" value={`${dbAudit.sqlite.totalIndexes} / ${dbAudit.sqlite.totalTriggers}`} />
          <MetricTile label="Migration Supabase" value={dbAudit.supabase.migrationCount} />
          <MetricTile
            label="Cakupan RLS"
            value={`${dbAudit.supabase.rlsCoveragePct}%`}
            cls={dbAudit.supabase.missingRlsTables.length === 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600'}
          />
          <MetricTile label="RLS Policies" value={dbAudit.supabase.policyCount} />
        </div>

        {/* 13 Audit Tables Parity */}
        <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#DCE3EC] dark:border-[#293544] flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Paritas 13 Tabel Modul Audit (SQLite 0017 ↔ Supabase 0040)
            </h3>
            <StatusTag
              label={dbAudit.supabase.missingRlsTables.length === 0 ? '100% RLS Aktif' : `${dbAudit.supabase.missingRlsTables.length} Tanpa RLS`}
              tone={dbAudit.supabase.missingRlsTables.length === 0 ? 'green' : 'red'}
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-[#0B0F14] text-slate-500 border-b border-[#DCE3EC] dark:border-[#293544]">
                <tr>
                  <th className="text-left px-4 py-2 font-medium">Nama Tabel</th>
                  <th className="text-center px-3 py-2 font-medium">SQLite</th>
                  <th className="text-center px-3 py-2 font-medium">Supabase SQL</th>
                  <th className="text-center px-3 py-2 font-medium">RLS Enabled</th>
                  <th className="text-right px-4 py-2 font-medium">Baris Tersimpan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {dbAudit.auditTablesStatus.map((t) => (
                  <tr key={t.name}>
                    <td className="px-4 py-2 font-mono text-[11px]">{t.name}</td>
                    <td className="px-3 py-2 text-center"><StatusTag compact label={t.existsInSqlite ? 'OK' : 'Missing'} tone={t.existsInSqlite ? 'green' : 'red'} /></td>
                    <td className="px-3 py-2 text-center"><StatusTag compact label={t.existsInSupabase ? 'OK' : 'Missing'} tone={t.existsInSupabase ? 'green' : 'red'} /></td>
                    <td className="px-3 py-2 text-center"><StatusTag compact label={t.rlsEnabledInSupabase ? 'RLS ON' : 'OFF'} tone={t.rlsEnabledInSupabase ? 'green' : 'red'} /></td>
                    <td className="px-4 py-2 text-right tabular-nums font-medium">{t.rowCount.toLocaleString('id-ID')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Full SQLite Table Inspector */}
        <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#DCE3EC] dark:border-[#293544] flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Inspeksi Seluruh Tabel Database ({filteredTables.length}/{dbAudit.sqlite.totalTables})
            </h3>
            <div className="relative w-64">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={dbSearch}
                onChange={(e) => setDbSearch(e.target.value)}
                placeholder="Filter nama tabel..."
                className="w-full pl-8 pr-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] text-xs"
              />
            </div>
          </div>
          <div className="overflow-x-auto max-h-96 overflow-y-auto">
            <table className="w-full text-[11px]">
              <thead className="sticky top-0 bg-slate-50 dark:bg-[#0B0F14] text-slate-500 border-b border-[#DCE3EC] dark:border-[#293544]">
                <tr>
                  <th className="text-left px-4 py-2 font-medium">Tabel</th>
                  <th className="text-right px-3 py-2 font-medium">Kolom</th>
                  <th className="text-right px-3 py-2 font-medium">Index</th>
                  <th className="text-right px-3 py-2 font-medium">FK</th>
                  <th className="text-right px-3 py-2 font-medium">Baris</th>
                  <th className="text-center px-3 py-2 font-medium">tenant_id</th>
                  <th className="text-center px-3 py-2 font-medium">created_at</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredTables.map((t) => (
                  <tr key={t.name}>
                    <td className="px-4 py-1.5 font-mono">{t.name}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{t.columnCount}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{t.indexCount}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{t.foreignKeyCount}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{t.rowCount.toLocaleString('id-ID')}</td>
                    <td className="px-3 py-1.5 text-center">{t.hasTenantId ? '✓' : '—'}</td>
                    <td className="px-3 py-1.5 text-center">{t.hasCreatedAt ? '✓' : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // (7) Security & Permission Audit
  if (activeTab === 'security' && secAudit) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <MetricTile label="Security Score" value={`${secAudit.overallScore}%`} cls={secAudit.overallScore >= 90 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600'} />
          <MetricTile label="SESSION_SECRET" value={secAudit.environmentFlags.sessionSecretConfigured ? 'Aktif' : 'Fallback'} cls={secAudit.environmentFlags.sessionSecretConfigured ? 'text-emerald-600' : 'text-amber-600'} />
          <MetricTile label="Supabase Env" value={secAudit.environmentFlags.supabaseConfigured ? 'Terhubung' : 'Lokal'} />
          <MetricTile label="Redis Rate Limit" value={secAudit.environmentFlags.redisConfigured ? 'Aktif' : 'In-Memory'} />
          <MetricTile label="Gemini Server Key" value={secAudit.environmentFlags.geminiConfigured ? 'Aktif' : 'Belum Set'} />
        </div>

        <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#DCE3EC] dark:border-[#293544]">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Pemeriksaan Kontrol Keamanan (10 Kontrol)</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-[#0B0F14] text-slate-500 border-b border-[#DCE3EC] dark:border-[#293544]">
                <tr>
                  <th className="text-left px-4 py-2 font-medium">Kode</th>
                  <th className="text-left px-3 py-2 font-medium">Kontrol</th>
                  <th className="text-left px-3 py-2 font-medium">Kategori</th>
                  <th className="text-left px-3 py-2 font-medium">Status</th>
                  <th className="text-left px-3 py-2 font-medium">Detail &amp; Bukti</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {secAudit.checks.map((c) => (
                  <tr key={c.code}>
                    <td className="px-4 py-2 font-mono text-[11px]">{c.code}</td>
                    <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">{c.name}</td>
                    <td className="px-3 py-2 text-slate-500">{c.category}</td>
                    <td className="px-3 py-2">
                      <StatusTag
                        compact
                        label={c.status}
                        tone={c.status === 'PASSED' ? 'green' : c.status === 'WARNING' ? 'amber' : 'red'}
                      />
                    </td>
                    <td className="px-3 py-2 text-[11px]">
                      <div className="text-slate-700 dark:text-slate-200">{c.detail}</div>
                      <div className="text-slate-500 font-mono text-[10px]">{c.evidence}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#DCE3EC] dark:border-[#293544]">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Matriks RBAC Audit ({secAudit.rbacRoles.length} Peran)</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[11px]">
                <thead className="bg-slate-50 dark:bg-[#0B0F14] text-slate-500 border-b border-[#DCE3EC] dark:border-[#293544]">
                  <tr>
                    <th className="text-left px-3 py-2 font-medium">Role</th>
                    <th className="text-center px-2 py-2 font-medium">View</th>
                    <th className="text-center px-2 py-2 font-medium">Notes</th>
                    <th className="text-center px-2 py-2 font-medium">Run</th>
                    <th className="text-center px-2 py-2 font-medium">Verify/Close</th>
                    <th className="text-center px-2 py-2 font-medium">Config</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {secAudit.rbacRoles.map((r) => (
                    <tr key={r.role}>
                      <td className="px-3 py-1.5 font-mono text-[10px]">{r.role}</td>
                      <td className="px-2 py-1.5 text-center">{r.canViewAudit ? '✓' : '—'}</td>
                      <td className="px-2 py-1.5 text-center">{r.canEditNotes ? '✓' : '—'}</td>
                      <td className="px-2 py-1.5 text-center">{r.canRunAudit ? '✓' : '—'}</td>
                      <td className="px-2 py-1.5 text-center">{r.canVerifyCloseFindings ? '✓' : '—'}</td>
                      <td className="px-2 py-1.5 text-center">{r.canManageConfig ? '✓' : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#DCE3EC] dark:border-[#293544]">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Proteksi File Route Backend</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[11px]">
                <thead className="bg-slate-50 dark:bg-[#0B0F14] text-slate-500 border-b border-[#DCE3EC] dark:border-[#293544]">
                  <tr>
                    <th className="text-left px-3 py-2 font-medium">File Route</th>
                    <th className="text-right px-3 py-2 font-medium">Endpoints</th>
                    <th className="text-center px-3 py-2 font-medium">requireAuth</th>
                    <th className="text-center px-3 py-2 font-medium">Zod</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {secAudit.protectedRouteFiles.map((rf) => (
                    <tr key={rf.file}>
                      <td className="px-3 py-1.5 font-mono text-[10px]">{rf.file}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{rf.routeCount}</td>
                      <td className="px-3 py-1.5 text-center"><StatusTag compact label={rf.hasRequireAuth ? 'ON' : 'OFF'} tone={rf.hasRequireAuth ? 'green' : 'red'} /></td>
                      <td className="px-3 py-1.5 text-center"><StatusTag compact label={rf.hasZodValidation ? 'ON' : 'OFF'} tone={rf.hasZodValidation ? 'green' : 'amber'} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // (8) Financial Calculation Audit (ALL 34 Formulas)
  if (activeTab === 'financial-calc') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5 flex-1">
            <MetricTile label="Total Formula" value={fcSummary.total} />
            <MetricTile label="Lulus" value={fcSummary.passed} cls="text-emerald-600 dark:text-emerald-400" />
            <MetricTile label="Gagal" value={fcSummary.failed + fcSummary.error} cls={fcSummary.failed + fcSummary.error > 0 ? 'text-rose-600' : undefined} />
            <MetricTile label="Belum Tersedia" value={fcSummary.notAvailable} />
            <MetricTile label="Belum Diuji" value={fcSummary.notTested} />
            <MetricTile label="Akurasi" value={`${fcSummary.scorePct}%`} cls="text-blue-600 dark:text-blue-400" />
          </div>
          {canRunAudit && (
            <button
              type="button"
              onClick={handleRunFinancialAudit}
              disabled={runningFc}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              {runningFc ? 'Menguji 34 Formula...' : 'Jalankan 34 Formula'}
            </button>
          )}
        </div>

        <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-50 dark:bg-[#0B0F14] text-slate-500 dark:text-slate-400 border-b border-[#DCE3EC] dark:border-[#293544]">
                <tr>
                  <th className="text-left px-3 py-2.5 font-medium">Kode</th>
                  <th className="text-left px-3 py-2.5 font-medium">Formula Keuangan</th>
                  <th className="text-left px-2 py-2.5 font-medium">Fungsi Produksi</th>
                  <th className="text-left px-3 py-2.5 font-medium">Expected</th>
                  <th className="text-left px-3 py-2.5 font-medium">Actual</th>
                  <th className="text-right px-2 py-2.5 font-medium">Tol.</th>
                  <th className="text-left px-2 py-2.5 font-medium">Status</th>
                  <th className="text-left px-3 py-2.5 font-medium">Detail Selisih</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {fcItems.map((tc) => (
                  <tr key={tc.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                    <td className="px-3 py-2 font-mono text-slate-500">{tc.code}</td>
                    <td className="px-3 py-2">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{tc.formulaName}</div>
                      <div className="text-[10px] text-slate-500">{tc.description}</div>
                    </td>
                    <td className="px-2 py-2 font-mono text-[10px] text-slate-600 dark:text-slate-300">{tc.engineFunction}</td>
                    <td className="px-3 py-2 font-mono text-[10px] tabular-nums max-w-[160px] break-all">
                      {JSON.stringify(tc.expectedOutputJson)}
                    </td>
                    <td className="px-3 py-2 font-mono text-[10px] tabular-nums max-w-[160px] break-all">
                      {Object.keys(tc.actualOutputJson).length > 0 ? JSON.stringify(tc.actualOutputJson) : '—'}
                    </td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums">{tc.tolerance}</td>
                    <td className="px-2 py-2"><StatusTag compact {...TC_STATUS_META[tc.status]} /></td>
                    <td className="px-3 py-2 text-[10px] text-slate-600 dark:text-slate-300">{tc.diffDetail || 'Belum dijalankan'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // (9) Testing & Validation
  if (activeTab === 'testing' && testingData) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <MetricTile label="File Vitest Suite" value={testingData.totalSuiteFiles} />
          <MetricTile label="Total Test Case (Statis)" value={testingData.totalStaticTestCases} />
          <MetricTile label="Riwayat Audit Run" value={testingData.runs.length} />
          <MetricTile
            label="Modul Teruji"
            value={testingData.moduleTestingBreakdown
              .filter((b) => b.testing_status !== 'NOT_TESTED' && b.testing_status !== 'FAILED')
              .reduce((s, b) => s + b.c, 0)}
            cls="text-emerald-600 dark:text-emerald-400"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#DCE3EC] dark:border-[#293544]">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Suite Pengujian Repositori (src/tests)</h3>
            </div>
            <div className="overflow-x-auto max-h-80 overflow-y-auto">
              <table className="w-full text-[11px]">
                <thead className="bg-slate-50 dark:bg-[#0B0F14] text-slate-500 border-b border-[#DCE3EC] dark:border-[#293544]">
                  <tr>
                    <th className="text-left px-3 py-2 font-medium">File</th>
                    <th className="text-left px-2 py-2 font-medium">Jenis</th>
                    <th className="text-right px-3 py-2 font-medium">Cases</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {testingData.testSuites.map((ts) => (
                    <tr key={ts.file}>
                      <td className="px-3 py-1.5 font-mono text-[10px]">{ts.file}</td>
                      <td className="px-2 py-1.5"><StatusTag compact label={ts.kind} tone={ts.kind === 'Security' ? 'blue' : 'gray'} /></td>
                      <td className="px-3 py-1.5 text-right tabular-nums font-medium">{ts.caseCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#DCE3EC] dark:border-[#293544]">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Distribusi Status Pengujian 66 Modul</h3>
            </div>
            <div className="p-4 space-y-2">
              {testingData.moduleTestingBreakdown.map((b) => {
                const meta = TESTING_META[b.testing_status as keyof typeof TESTING_META] ?? { label: b.testing_status, tone: 'gray' as const };
                return (
                  <div key={b.testing_status} className="flex items-center justify-between text-xs py-1 border-b border-slate-100 dark:border-[#293544]/70">
                    <StatusTag compact {...meta} />
                    <span className="tabular-nums font-semibold">{b.c} modul</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#DCE3EC] dark:border-[#293544]">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Riwayat Eksekusi Audit Run</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[11px]">
              <thead className="bg-slate-50 dark:bg-[#0B0F14] text-slate-500 border-b border-[#DCE3EC] dark:border-[#293544]">
                <tr>
                  <th className="text-left px-3 py-2 font-medium">Waktu</th>
                  <th className="text-left px-2 py-2 font-medium">Tipe</th>
                  <th className="text-left px-2 py-2 font-medium">Auditor</th>
                  <th className="text-right px-2 py-2 font-medium">Durasi</th>
                  <th className="text-right px-2 py-2 font-medium">Completion</th>
                  <th className="text-right px-2 py-2 font-medium">Verified Pass</th>
                  <th className="text-right px-2 py-2 font-medium">Calc</th>
                  <th className="text-left px-3 py-2 font-medium">Status Akhir</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {testingData.runs.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500">Belum ada audit run tercatat. Klik Run Full System Audit di atas.</td>
                  </tr>
                ) : (
                  testingData.runs.map((r) => (
                    <tr key={r.id}>
                      <td className="px-3 py-2 tabular-nums">{formatAuditDate(r.startedAt)}</td>
                      <td className="px-2 py-2 font-mono">{r.runType}</td>
                      <td className="px-2 py-2">{r.auditorName}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{r.durationMs} ms</td>
                      <td className="px-2 py-2 text-right tabular-nums">{r.completionRatePct.toFixed(1)}%</td>
                      <td className="px-2 py-2 text-right tabular-nums">{r.verifiedPassRatePct.toFixed(1)}%</td>
                      <td className="px-2 py-2 text-right tabular-nums">{r.financialAccuracyScore.toFixed(0)}%</td>
                      <td className="px-3 py-2"><StatusTag compact label={r.finalSystemStatus} tone={FINAL_STATUS_TONE[r.finalSystemStatus]} /></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return null;
};

const MetricTile: React.FC<{ label: string; value: string | number; cls?: string }> = ({ label, value, cls }) => (
  <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] px-3.5 py-2.5">
    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{label}</div>
    <div className={`text-xl font-bold tabular-nums mt-0.5 ${cls ?? 'text-slate-900 dark:text-slate-100'}`}>{value}</div>
  </div>
);

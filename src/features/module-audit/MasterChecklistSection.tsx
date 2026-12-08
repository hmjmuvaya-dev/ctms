import React, { useCallback, useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  RefreshCw,
  Search,
} from 'lucide-react';
import type {
  ActivationStatus,
  AuditModuleRecord,
  AuditPriority,
  AuditSubmoduleRecord,
  AvailabilityStatus,
  FunctionalityStatus,
  IntegrationStatus,
  TestingStatus,
} from '../../types/moduleAudit';
import {
  ACTIVATION_META,
  auditDownload as downloadWithAuth,
  auditFetch as authorizedFetch,
  AVAILABILITY_META,
  formatAuditDate,
  FUNCTIONALITY_META,
  INTEGRATION_META,
  PRIORITY_META,
  StatusTag,
  TESTING_META,
} from './ModuleAuditShared';

interface MasterChecklistSectionProps {
  tenantId: string;
  mode: 'modules' | 'submodules';
  initialPhaseFilter?: number | null;
  canRunAudit: boolean;
  onInspectItem: (type: 'MODULE' | 'SUBMODULE', id: string) => void;
  onDataChanged: () => void;
}

export const MasterChecklistSection: React.FC<MasterChecklistSectionProps> = ({
  tenantId,
  mode,
  initialPhaseFilter = null,
  canRunAudit,
  onInspectItem,
  onDataChanged,
}) => {
  const [search, setSearch] = useState('');
  const [phaseFilter, setPhaseFilter] = useState<string>(initialPhaseFilter ? String(initialPhaseFilter) : '');
  const [availabilityFilter, setAvailabilityFilter] = useState('');
  const [activationFilter, setActivationFilter] = useState('');
  const [functionalityFilter, setFunctionalityFilter] = useState('');
  const [testingFilter, setTestingFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [sortBy, setSortBy] = useState<'number' | 'name' | 'progress'>('number');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const pageSize = mode === 'modules' ? 70 : 50;

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [phases, setPhases] = useState<Array<{ id: string; phaseNumber: number; code: string; name: string }>>([]);
  const [modules, setModules] = useState<AuditModuleRecord[]>([]);
  const [submodules, setSubmodules] = useState<AuditSubmoduleRecord[]>([]);

  // Expandable phases & modules (in modules mode)
  const [collapsedPhases, setCollapsedPhases] = useState<Set<number>>(new Set());
  const [expandedModules, setExpandedModules] = useState<Map<string, AuditSubmoduleRecord[]>>(new Map());
  const [loadingModSubs, setLoadingModSubs] = useState<Set<string>>(new Set());
  const [reauditingId, setReauditingId] = useState<string | null>(null);

  // Bulk administrative update state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkPriority, setBulkPriority] = useState<string>('');
  const [bulkAvail, setBulkAvail] = useState<string>('');
  const [bulkAct, setBulkAct] = useState<string>('');
  const [bulkChecked, setBulkChecked] = useState<string>('');
  const [bulkSaving, setBulkSaving] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);

  useEffect(() => {
    if (initialPhaseFilter) {
      setPhaseFilter(String(initialPhaseFilter));
      setPage(1);
    }
  }, [initialPhaseFilter]);

  const fetchList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        tenantId,
        view: mode,
        page: String(page),
        pageSize: String(pageSize),
        sortBy,
        sortDir,
      });
      if (search.trim()) qs.set('q', search.trim());
      if (phaseFilter) qs.set('phase', phaseFilter);
      if (availabilityFilter) qs.set('availability', availabilityFilter);
      if (activationFilter) qs.set('activation', activationFilter);
      if (functionalityFilter) qs.set('functionality', functionalityFilter);
      if (testingFilter) qs.set('testing', testingFilter);
      if (priorityFilter) qs.set('priority', priorityFilter);

      const res = await authorizedFetch(`/api/module-audit/checklist?${qs.toString()}`);
      if (!res.ok) throw new Error('Gagal memuat checklist audit.');
      const data = await res.json();
      setPhases(data.phases ?? []);
      setTotal(Number(data.total ?? 0));
      setTotalPages(Number(data.totalPages ?? 1));
      if (mode === 'modules') {
        setModules(data.items ?? []);
      } else {
        setSubmodules(data.items ?? []);
      }
      setSelectedIds(new Set());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat data.');
    } finally {
      setLoading(false);
    }
  }, [
    tenantId,
    mode,
    page,
    pageSize,
    sortBy,
    sortDir,
    search,
    phaseFilter,
    availabilityFilter,
    activationFilter,
    functionalityFilter,
    testingFilter,
    priorityFilter,
  ]);

  useEffect(() => {
    void fetchList();
  }, [fetchList]);

  const toggleModuleExpand = async (modId: string) => {
    if (expandedModules.has(modId)) {
      const next = new Map(expandedModules);
      next.delete(modId);
      setExpandedModules(next);
      return;
    }
    const nextLoading = new Set(loadingModSubs);
    nextLoading.add(modId);
    setLoadingModSubs(nextLoading);
    try {
      const res = await authorizedFetch(
        `/api/module-audit/modules/${modId}/submodules?tenantId=${encodeURIComponent(tenantId)}`
      );
      if (!res.ok) throw new Error('Gagal memuat submodul.');
      const data = await res.json();
      const next = new Map(expandedModules);
      next.set(modId, data.items ?? []);
      setExpandedModules(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat submodul.');
    } finally {
      const done = new Set(loadingModSubs);
      done.delete(modId);
      setLoadingModSubs(done);
    }
  };

  const handleToggleCheckbox = async (type: 'MODULE' | 'SUBMODULE', id: string, nextVal: boolean, parentModId?: string) => {
    if (!canRunAudit) return;
    try {
      const res = await authorizedFetch(`/api/module-audit/items/${type}/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenantId, isChecked: nextVal }),
      });
      if (!res.ok) {
        const b = await res.json();
        throw new Error(b.error || 'Gagal memperbarui checkbox.');
      }
      if (type === 'MODULE') {
        setModules((prev) => prev.map((m) => (m.id === id ? { ...m, isChecked: nextVal } : m)));
      } else if (parentModId) {
        setExpandedModules((prev) => {
          const next = new Map(prev);
          const list = next.get(parentModId) ?? [];
          next.set(parentModId, list.map((s) => (s.id === id ? { ...s, isChecked: nextVal } : s)));
          return next;
        });
      } else {
        setSubmodules((prev) => prev.map((s) => (s.id === id ? { ...s, isChecked: nextVal } : s)));
      }
      onDataChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal update checkbox.');
    }
  };

  const handleReauditModule = async (modId: string) => {
    if (!canRunAudit) return;
    setReauditingId(modId);
    setError(null);
    try {
      const res = await authorizedFetch('/api/module-audit/run-full-audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenantId, moduleId: modId }),
      });
      if (!res.ok) {
        const b = await res.json();
        throw new Error(b.error || 'Audit ulang gagal.');
      }
      await fetchList();
      if (expandedModules.has(modId)) {
        const sr = await authorizedFetch(
          `/api/module-audit/modules/${modId}/submodules?tenantId=${encodeURIComponent(tenantId)}`
        );
        if (sr.ok) {
          const sd = await sr.json();
          setExpandedModules((prev) => new Map(prev).set(modId, sd.items ?? []));
        }
      }
      onDataChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Audit ulang gagal.');
    } finally {
      setReauditingId(null);
    }
  };

  const handleBulkApply = async () => {
    if (selectedIds.size === 0 || !canRunAudit) return;
    const payload: Record<string, unknown> = {
      tenantId,
      targetType: mode === 'modules' ? 'MODULE' : 'SUBMODULE',
      ids: [...selectedIds],
    };
    if (bulkPriority) payload.priority = bulkPriority as AuditPriority;
    if (bulkAvail) payload.availabilityStatus = bulkAvail as AvailabilityStatus;
    if (bulkAct) payload.activationStatus = bulkAct as ActivationStatus;
    if (bulkChecked === 'yes') payload.isChecked = true;
    if (bulkChecked === 'no') payload.isChecked = false;

    if (Object.keys(payload).length <= 3) return;
    setBulkSaving(true);
    try {
      const res = await authorizedFetch('/api/module-audit/checklist/bulk-update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const b = await res.json();
        throw new Error(b.error || 'Bulk update gagal.');
      }
      setBulkPriority('');
      setBulkAvail('');
      setBulkAct('');
      setBulkChecked('');
      await fetchList();
      onDataChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Bulk update gagal.');
    } finally {
      setBulkSaving(false);
    }
  };

  const handleExport = async (format: 'xlsx' | 'csv' | 'html') => {
    const reportType = mode === 'modules' ? 'module_availability' : 'submodule_availability';
    setExporting(format);
    try {
      await downloadWithAuth(
        `/api/module-audit/reports/export?tenantId=${encodeURIComponent(tenantId)}&reportType=${reportType}&format=${format}`,
        `ctms-${reportType}.${format}`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ekspor gagal.');
    } finally {
      setExporting(null);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Group modules by phaseNumber for collapsible tree
  const groupedPhases = mode === 'modules'
    ? phases
        .map((p) => ({
          phase: p,
          items: modules.filter((m) => m.phaseNumber === p.phaseNumber),
        }))
        .filter((g) => g.items.length > 0)
    : [];

  return (
    <div className="space-y-4">
      {/* Toolbar & Filters */}
      <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={mode === 'modules' ? 'Cari kode/nama modul atau submodul...' : 'Cari dari 998 submodul...'}
              className="w-full pl-8 pr-3 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] text-xs"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {mode === 'modules' && (
              <>
                <button
                  type="button"
                  onClick={() => setCollapsedPhases(new Set())}
                  className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 text-[11px] hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Expand Phases
                </button>
                <button
                  type="button"
                  onClick={() => setCollapsedPhases(new Set(phases.map((p) => p.phaseNumber)))}
                  className="px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 text-[11px] hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Collapse Phases
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => handleExport('xlsx')}
              disabled={exporting !== null}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="w-3 h-3" /> Excel
            </button>
            <button
              type="button"
              onClick={() => handleExport('csv')}
              disabled={exporting !== null}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="w-3 h-3" /> CSV
            </button>
            <button
              type="button"
              onClick={() => handleExport('html')}
              disabled={exporting !== null}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="w-3 h-3" /> PDF
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-xs">
          <select value={phaseFilter} onChange={(e) => { setPhaseFilter(e.target.value); setPage(1); }} className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5 text-[11px]">
            <option value="">Semua Phase (1–8)</option>
            {phases.map((p) => (
              <option key={p.id} value={String(p.phaseNumber)}>{p.code} — {p.name}</option>
            ))}
          </select>
          <select value={availabilityFilter} onChange={(e) => { setAvailabilityFilter(e.target.value); setPage(1); }} className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5 text-[11px]">
            <option value="">Availability: Semua</option>
            {Object.entries(AVAILABILITY_META).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
          </select>
          <select value={activationFilter} onChange={(e) => { setActivationFilter(e.target.value); setPage(1); }} className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5 text-[11px]">
            <option value="">Activation: Semua</option>
            {Object.entries(ACTIVATION_META).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
          </select>
          <select value={functionalityFilter} onChange={(e) => { setFunctionalityFilter(e.target.value); setPage(1); }} className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5 text-[11px]">
            <option value="">Functionality: Semua</option>
            {Object.entries(FUNCTIONALITY_META).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
          </select>
          <select value={testingFilter} onChange={(e) => { setTestingFilter(e.target.value); setPage(1); }} className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5 text-[11px]">
            <option value="">Testing: Semua</option>
            {Object.entries(TESTING_META).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
          </select>
          <select value={priorityFilter} onChange={(e) => { setPriorityFilter(e.target.value); setPage(1); }} className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5 text-[11px]">
            <option value="">Prioritas: Semua</option>
            {Object.entries(PRIORITY_META).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
          </select>
          <select
            value={`${sortBy}:${sortDir}`}
            onChange={(e) => {
              const [sb, sd] = e.target.value.split(':');
              setSortBy(sb as 'number' | 'name' | 'progress');
              setSortDir(sd as 'asc' | 'desc');
            }}
            className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5 text-[11px]"
          >
            <option value="number:asc">Urut: Nomor (1→66)</option>
            <option value="name:asc">Urut: Nama (A→Z)</option>
            <option value="name:desc">Urut: Nama (Z→A)</option>
            <option value="progress:desc">Urut: Progres Tertinggi</option>
            <option value="progress:asc">Urut: Progres Terendah</option>
          </select>
        </div>

        {/* Bulk Update Bar */}
        {canRunAudit && selectedIds.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#DCE3EC] dark:border-[#293544] text-xs">
            <span className="font-medium text-blue-600 dark:text-blue-400 tabular-nums">{selectedIds.size} dipilih:</span>
            <select value={bulkChecked} onChange={(e) => setBulkChecked(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1 text-[11px]">
              <option value="">Checklist...</option>
              <option value="yes">Centang Semua</option>
              <option value="no">Hapus Centang</option>
            </select>
            <select value={bulkPriority} onChange={(e) => setBulkPriority(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1 text-[11px]">
              <option value="">Prioritas...</option>
              {Object.entries(PRIORITY_META).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
            </select>
            <select value={bulkAvail} onChange={(e) => setBulkAvail(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1 text-[11px]">
              <option value="">Availability...</option>
              {Object.entries(AVAILABILITY_META).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
            </select>
            <select value={bulkAct} onChange={(e) => setBulkAct(e.target.value)} className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1 text-[11px]">
              <option value="">Activation...</option>
              {Object.entries(ACTIVATION_META).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
            </select>
            <button
              type="button"
              onClick={handleBulkApply}
              disabled={bulkSaving}
              className="px-3 py-1 rounded bg-blue-600 text-white text-[11px] font-medium hover:bg-blue-700 disabled:opacity-50"
            >
              {bulkSaving ? 'Menerapkan...' : 'Terapkan Bulk Update'}
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="p-3 rounded text-xs bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Checklist Table (all 14 mandatory columns from Section 7) */}
      <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[#DCE3EC] dark:border-[#293544] flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span className="tabular-nums">
            Menampilkan <strong className="text-slate-900 dark:text-slate-100">{mode === 'modules' ? modules.length : submodules.length}</strong> dari{' '}
            <strong className="text-slate-900 dark:text-slate-100">{total.toLocaleString('id-ID')}</strong> {mode === 'modules' ? 'modul' : 'submodul'}
          </span>
          <span className="tabular-nums">Halaman {page} / {totalPages}</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-[11px]">
            <thead className="bg-slate-50 dark:bg-[#0B0F14] text-slate-500 dark:text-slate-400 border-b border-[#DCE3EC] dark:border-[#293544]">
              <tr>
                {canRunAudit && <th className="w-7 px-2 py-2.5 text-center" title="Pilih untuk bulk update">Sel</th>}
                <th className="w-8 px-2 py-2.5 text-center">Cek</th>
                <th className="text-left px-2 py-2.5 font-medium">Phase</th>
                <th className="text-left px-2.5 py-2.5 font-medium min-w-[200px]">Modul</th>
                <th className="text-left px-2.5 py-2.5 font-medium min-w-[160px]">Submodul</th>
                <th className="text-left px-2 py-2.5 font-medium">Availability</th>
                <th className="text-left px-2 py-2.5 font-medium">Activation</th>
                <th className="text-left px-2 py-2.5 font-medium">Functionality</th>
                <th className="text-left px-2 py-2.5 font-medium">Integration</th>
                <th className="text-left px-2 py-2.5 font-medium">Testing</th>
                <th className="text-right px-2 py-2.5 font-medium">Progress</th>
                <th className="text-left px-2 py-2.5 font-medium min-w-[140px]">Evidence</th>
                <th className="text-left px-2 py-2.5 font-medium">Last Audit</th>
                <th className="text-left px-2 py-2.5 font-medium">Auditor</th>
                <th className="text-right px-3 py-2.5 font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {loading ? (
                <tr>
                  <td colSpan={15} className="py-10 text-center text-slate-500">Memuat checklist dari database...</td>
                </tr>
              ) : mode === 'modules' ? (
                groupedPhases.length === 0 ? (
                  <tr>
                    <td colSpan={15} className="py-10 text-center text-slate-500">Tidak ada modul yang cocok dengan filter.</td>
                  </tr>
                ) : (
                  groupedPhases.map(({ phase, items }) => {
                    const isCollapsed = collapsedPhases.has(phase.phaseNumber);
                    const totalSubs = items.reduce((s, m) => s + (m.submoduleCount ?? 0), 0);
                    return (
                      <React.Fragment key={phase.id}>
                        <tr className="bg-slate-100/80 dark:bg-slate-800/45 font-semibold text-slate-800 dark:text-slate-100">
                          <td colSpan={15} className="px-3 py-2">
                            <button
                              type="button"
                              onClick={() => {
                                setCollapsedPhases((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(phase.phaseNumber)) next.delete(phase.phaseNumber);
                                  else next.add(phase.phaseNumber);
                                  return next;
                                });
                              }}
                              className="inline-flex items-center gap-2 w-full text-left"
                            >
                              {isCollapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                              <span className="font-mono text-blue-600 dark:text-blue-400">PHASE {phase.phaseNumber}</span>
                              <span>— {phase.name}</span>
                              <span className="ml-auto text-[10px] font-normal text-slate-500 dark:text-slate-400 tabular-nums">
                                {items.length} modul · {totalSubs} submodul
                              </span>
                            </button>
                          </td>
                        </tr>

                        {!isCollapsed &&
                          items.map((m) => {
                            const isExpanded = expandedModules.has(m.id);
                            const childSubs = expandedModules.get(m.id) ?? [];
                            const isLoadingChild = loadingModSubs.has(m.id);
                            return (
                              <React.Fragment key={m.id}>
                                <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                                  {canRunAudit && (
                                    <td className="px-2 py-2 text-center">
                                      <input
                                        type="checkbox"
                                        aria-label={`Pilih ${m.code}`}
                                        checked={selectedIds.has(m.id)}
                                        onChange={() => toggleSelect(m.id)}
                                      />
                                    </td>
                                  )}
                                  <td className="px-2 py-2 text-center">
                                    <input
                                      type="checkbox"
                                      aria-label={`Checklist ${m.code}`}
                                      checked={m.isChecked}
                                      disabled={!canRunAudit}
                                      onChange={(e) => handleToggleCheckbox('MODULE', m.id, e.target.checked)}
                                    />
                                  </td>
                                  <td className="px-2 py-2 font-mono text-slate-500">P{m.phaseNumber}</td>
                                  <td className="px-2.5 py-2">
                                    <div className="flex items-start gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => toggleModuleExpand(m.id)}
                                        aria-label={`Expand submodul ${m.name}`}
                                        className="mt-0.5 text-slate-500 hover:text-slate-700 dark:hover:text-slate-200"
                                      >
                                        {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                                      </button>
                                      <div>
                                        <button
                                          type="button"
                                          onClick={() => onInspectItem('MODULE', m.id)}
                                          className="font-medium text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 text-left"
                                        >
                                          {m.moduleNumber}. {m.name}
                                        </button>
                                        <div className="text-[10px] text-slate-500">{m.code} · {m.priority}</div>
                                      </div>
                                    </div>
                                  </td>
                                  <td className="px-2.5 py-2 tabular-nums text-slate-600 dark:text-slate-300">
                                    <button
                                      type="button"
                                      onClick={() => toggleModuleExpand(m.id)}
                                      className="underline decoration-dotted hover:text-blue-600 dark:hover:text-blue-400"
                                    >
                                      {isLoadingChild
                                        ? 'Memuat...'
                                        : `${m.submoduleCount ?? 0} sub (${m.submoduleAvailableCount ?? 0} penuh / ${m.submodulePartialCount ?? 0} seb)`}
                                    </button>
                                  </td>
                                  <td className="px-2 py-2"><StatusTag compact {...AVAILABILITY_META[m.availabilityStatus]} /></td>
                                  <td className="px-2 py-2"><StatusTag compact {...ACTIVATION_META[m.activationStatus]} /></td>
                                  <td className="px-2 py-2"><StatusTag compact {...FUNCTIONALITY_META[m.functionalityStatus]} /></td>
                                  <td className="px-2 py-2"><StatusTag compact {...INTEGRATION_META[m.integrationStatus]} /></td>
                                  <td className="px-2 py-2"><StatusTag compact {...TESTING_META[m.testingStatus]} /></td>
                                  <td className="px-2 py-2 text-right tabular-nums font-semibold">{m.progressPct.toFixed(0)}%</td>
                                  <td className="px-2 py-2 max-w-[180px] truncate text-slate-500 dark:text-slate-400" title={m.evidenceSummary}>
                                    {m.evidenceSummary || '—'}
                                  </td>
                                  <td className="px-2 py-2 whitespace-nowrap tabular-nums text-slate-500">{formatAuditDate(m.lastAuditedAt)}</td>
                                  <td className="px-2 py-2 whitespace-nowrap text-slate-500">{m.lastAuditor || '—'}</td>
                                  <td className="px-3 py-2 text-right whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => onInspectItem('MODULE', m.id)}
                                        className="p-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                                        title="Detail audit (20 field)"
                                      >
                                        <Eye className="w-3 h-3" />
                                      </button>
                                      {canRunAudit && (
                                        <button
                                          type="button"
                                          onClick={() => handleReauditModule(m.id)}
                                          disabled={reauditingId === m.id}
                                          className="p-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                                          title="Audit ulang modul ini"
                                        >
                                          <RefreshCw className={`w-3 h-3 ${reauditingId === m.id ? 'animate-spin' : ''}`} />
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>

                                {isExpanded &&
                                  childSubs.map((s) => (
                                    <tr key={s.id} className="bg-slate-50/70 dark:bg-[#0B0F14]/70 hover:bg-slate-100/70 dark:hover:bg-slate-800/40">
                                      {canRunAudit && <td className="px-2 py-1.5" />}
                                      <td className="px-2 py-1.5 text-center">
                                        <input
                                          type="checkbox"
                                          checked={s.isChecked}
                                          disabled={!canRunAudit}
                                          onChange={(e) => handleToggleCheckbox('SUBMODULE', s.id, e.target.checked, m.id)}
                                        />
                                      </td>
                                      <td className="px-2 py-1.5 font-mono text-[10px] text-slate-500">P{s.phaseNumber}</td>
                                      <td className="px-2.5 py-1.5 pl-7 text-slate-500 text-[10px] font-mono">{s.code}</td>
                                      <td className="px-2.5 py-1.5">
                                        <button
                                          type="button"
                                          onClick={() => onInspectItem('SUBMODULE', s.id)}
                                          className="text-left text-slate-800 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400"
                                        >
                                          {s.groupName ? <span className="text-[10px] text-slate-500 mr-1">[{s.groupName}]</span> : null}
                                          {s.name}
                                        </button>
                                      </td>
                                      <td className="px-2 py-1.5"><StatusTag compact {...AVAILABILITY_META[s.availabilityStatus]} /></td>
                                      <td className="px-2 py-1.5"><StatusTag compact {...ACTIVATION_META[s.activationStatus]} /></td>
                                      <td className="px-2 py-1.5"><StatusTag compact {...FUNCTIONALITY_META[s.functionalityStatus]} /></td>
                                      <td className="px-2 py-1.5"><StatusTag compact {...INTEGRATION_META[s.integrationStatus]} /></td>
                                      <td className="px-2 py-1.5"><StatusTag compact {...TESTING_META[s.testingStatus]} /></td>
                                      <td className="px-2 py-1.5 text-right tabular-nums text-slate-600 dark:text-slate-300">{s.progressPct.toFixed(0)}%</td>
                                      <td className="px-2 py-1.5 max-w-[180px] truncate text-slate-500" title={s.evidenceSummary}>
                                        {s.evidenceSummary || '—'}
                                      </td>
                                      <td className="px-2 py-1.5 whitespace-nowrap tabular-nums text-slate-500">{formatAuditDate(s.lastAuditedAt)}</td>
                                      <td className="px-2 py-1.5 whitespace-nowrap text-slate-500">{s.lastAuditor || '—'}</td>
                                      <td className="px-3 py-1.5 text-right">
                                        <button
                                          type="button"
                                          onClick={() => onInspectItem('SUBMODULE', s.id)}
                                          className="p-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-800"
                                          title="Detail audit submodul"
                                        >
                                          <Eye className="w-3 h-3" />
                                        </button>
                                      </td>
                                    </tr>
                                  ))}
                              </React.Fragment>
                            );
                          })}
                      </React.Fragment>
                    );
                  })
                )
              ) : submodules.length === 0 ? (
                <tr>
                  <td colSpan={15} className="py-10 text-center text-slate-500">Tidak ada submodul yang cocok dengan filter.</td>
                </tr>
              ) : (
                submodules.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                    {canRunAudit && (
                      <td className="px-2 py-2 text-center">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(s.id)}
                          onChange={() => toggleSelect(s.id)}
                        />
                      </td>
                    )}
                    <td className="px-2 py-2 text-center">
                      <input
                        type="checkbox"
                        checked={s.isChecked}
                        disabled={!canRunAudit}
                        onChange={(e) => handleToggleCheckbox('SUBMODULE', s.id, e.target.checked)}
                      />
                    </td>
                    <td className="px-2 py-2 font-mono text-slate-500">P{s.phaseNumber}</td>
                    <td className="px-2.5 py-2 text-slate-600 dark:text-slate-300">
                      <span className="font-mono text-[10px] text-slate-500 mr-1">M{String(s.moduleNumber).padStart(2, '0')}</span>
                      {s.moduleName}
                    </td>
                    <td className="px-2.5 py-2">
                      <button
                        type="button"
                        onClick={() => onInspectItem('SUBMODULE', s.id)}
                        className="font-medium text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 text-left"
                      >
                        <span className="font-mono text-[10px] text-slate-500 mr-1">{s.code}</span>
                        {s.groupName ? <span className="text-[10px] text-slate-500 mr-1">[{s.groupName}]</span> : null}
                        {s.name}
                      </button>
                    </td>
                    <td className="px-2 py-2"><StatusTag compact {...AVAILABILITY_META[s.availabilityStatus]} /></td>
                    <td className="px-2 py-2"><StatusTag compact {...ACTIVATION_META[s.activationStatus]} /></td>
                    <td className="px-2 py-2"><StatusTag compact {...FUNCTIONALITY_META[s.functionalityStatus]} /></td>
                    <td className="px-2 py-2"><StatusTag compact {...INTEGRATION_META[s.integrationStatus]} /></td>
                    <td className="px-2 py-2"><StatusTag compact {...TESTING_META[s.testingStatus]} /></td>
                    <td className="px-2 py-2 text-right tabular-nums font-semibold">{s.progressPct.toFixed(0)}%</td>
                    <td className="px-2 py-2 max-w-[180px] truncate text-slate-500" title={s.evidenceSummary}>
                      {s.evidenceSummary || '—'}
                    </td>
                    <td className="px-2 py-2 whitespace-nowrap tabular-nums text-slate-500">{formatAuditDate(s.lastAuditedAt)}</td>
                    <td className="px-2 py-2 whitespace-nowrap text-slate-500">{s.lastAuditor || '—'}</td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => onInspectItem('SUBMODULE', s.id)}
                        className="p-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title="Detail audit submodul"
                      >
                        <Eye className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="px-4 py-2.5 border-t border-[#DCE3EC] dark:border-[#293544] flex items-center justify-between text-xs">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40"
            >
              Sebelumnya
            </button>
            <span className="tabular-nums text-slate-500">Halaman {page} dari {totalPages}</span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1 rounded border border-slate-200 dark:border-slate-700 disabled:opacity-40"
            >
              Berikutnya
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

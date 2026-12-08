import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Plus,
  RefreshCw,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import {
  AUDIT_REPORT_CATALOG,
  type AuditConfigurationRecord,
  type AuditFindingRecord,
  type AuditHistoryRecord,
  type AuditReportType,
  type AuditSubmenuId,
  type FindingRiskLevel,
} from '../../types/moduleAudit';
import {
  auditDownload as downloadWithAuth,
  auditFetch as authorizedFetch,
  formatAuditDate,
  PRIORITY_META,
  REMEDIATION_META,
  StatusTag,
} from './ModuleAuditShared';

interface FindingsReportsConfigSectionProps {
  tenantId: string;
  activeTab: Extract<AuditSubmenuId, 'history' | 'findings' | 'reports' | 'configuration'>;
  permissions: {
    canEditNotes: boolean;
    canRunAudit: boolean;
    canManageConfig: boolean;
    canVerifyCloseFindings: boolean;
  };
  refreshKey: number;
  onDataChanged: () => void;
}

export const FindingsReportsConfigSection: React.FC<FindingsReportsConfigSectionProps> = ({
  tenantId,
  activeTab,
  permissions,
  refreshKey,
  onDataChanged,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // History
  const [history, setHistory] = useState<AuditHistoryRecord[]>([]);
  const [entityFilter, setEntityFilter] = useState('');

  // Findings
  const [findings, setFindings] = useState<AuditFindingRecord[]>([]);
  const [riskFilter, setRiskFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [findingQuery, setFindingQuery] = useState('');
  const [busyFindingId, setBusyFindingId] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newFinding, setNewFinding] = useState({
    title: '',
    moduleName: '',
    riskLevel: 'MEDIUM' as FindingRiskLevel,
    description: '',
    evidenceText: '',
    impact: '',
    recommendation: '',
    picUser: '',
    targetDate: '',
  });
  const [assignModal, setAssignModal] = useState<{ id: string; code: string; pic: string; targetDate: string } | null>(null);
  const [editModal, setEditModal] = useState<AuditFindingRecord | null>(null);

  // Reports
  const [exportingKey, setExportingKey] = useState<string | null>(null);

  // Config
  const [config, setConfig] = useState<AuditConfigurationRecord | null>(null);
  const [savingCfg, setSavingCfg] = useState(false);
  const [importJson, setImportJson] = useState('');
  const [importVersion, setImportVersion] = useState('custom-catalog-v1');

  const loadTab = useCallback(async () => {
    if (activeTab === 'reports') return;
    setLoading(true);
    setError(null);
    try {
      if (activeTab === 'history') {
        const qs = new URLSearchParams({ tenantId, limit: '120' });
        if (entityFilter) qs.set('entityType', entityFilter);
        const res = await authorizedFetch(`/api/module-audit/history?${qs.toString()}`);
        if (!res.ok) throw new Error('Gagal memuat Audit History.');
        const data = await res.json();
        setHistory(data.items ?? []);
      } else if (activeTab === 'findings') {
        const qs = new URLSearchParams({ tenantId });
        if (riskFilter) qs.set('riskLevel', riskFilter);
        if (statusFilter) qs.set('status', statusFilter);
        if (findingQuery.trim()) qs.set('q', findingQuery.trim());
        const res = await authorizedFetch(`/api/module-audit/findings?${qs.toString()}`);
        if (!res.ok) throw new Error('Gagal memuat Audit Findings.');
        const data = await res.json();
        setFindings(data.items ?? []);
      } else if (activeTab === 'configuration') {
        const res = await authorizedFetch(`/api/module-audit/config?tenantId=${encodeURIComponent(tenantId)}`);
        if (!res.ok) throw new Error('Gagal memuat konfigurasi audit.');
        const data = await res.json();
        setConfig(data.config ?? null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat data.');
    } finally {
      setLoading(false);
    }
  }, [activeTab, tenantId, entityFilter, riskFilter, statusFilter, findingQuery]);

  useEffect(() => {
    setNotice(null);
    void loadTab();
  }, [loadTab, refreshKey]);

  const runFindingAction = async (
    id: string,
    action: 'audit_again' | 'mark_correction' | 'assign' | 'verify_fix' | 'close',
    extra?: { picUser?: string; targetDate?: string | null; note?: string }
  ) => {
    setBusyFindingId(id);
    setError(null);
    setNotice(null);
    try {
      const res = await authorizedFetch(`/api/module-audit/findings/${id}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenantId, action, ...extra }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Aksi temuan gagal.');
      setNotice(`Aksi "${action}" berhasil dijalankan dan dicatat ke Audit History.`);
      setAssignModal(null);
      await loadTab();
      onDataChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Aksi gagal.');
    } finally {
      setBusyFindingId(null);
    }
  };

  const handleCreateFinding = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const res = await authorizedFetch('/api/module-audit/findings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId,
          ...newFinding,
          targetDate: newFinding.targetDate || null,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Gagal membuat temuan.');
      setShowCreateForm(false);
      setNewFinding({ title: '', moduleName: '', riskLevel: 'MEDIUM', description: '', evidenceText: '', impact: '', recommendation: '', picUser: '', targetDate: '' });
      setNotice(`Temuan ${body.item.findingCode} berhasil disimpan.`);
      await loadTab();
      onDataChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal membuat temuan.');
    }
  };

  const handleSaveEditFinding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editModal) return;
    setError(null);
    try {
      const res = await authorizedFetch(`/api/module-audit/findings/${editModal.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId,
          title: editModal.title,
          riskLevel: editModal.riskLevel,
          description: editModal.description,
          impact: editModal.impact,
          recommendation: editModal.recommendation,
          picUser: editModal.picUser,
          targetDate: editModal.targetDate || null,
          reauditResult: editModal.reauditResult,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Gagal menyimpan perubahan temuan.');
      setEditModal(null);
      setNotice(`Temuan ${editModal.findingCode} berhasil diperbarui.`);
      await loadTab();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal update temuan.');
    }
  };

  const handleExportReport = async (reportType: AuditReportType, format: 'xlsx' | 'csv' | 'html') => {
    const key = `${reportType}:${format}`;
    setExportingKey(key);
    setError(null);
    try {
      await downloadWithAuth(
        `/api/module-audit/reports/export?tenantId=${encodeURIComponent(tenantId)}&reportType=${reportType}&format=${format}`,
        `ctms-audit-${reportType.replace(/_/g, '-')}.${format}`
      );
      setNotice(`Laporan ${reportType} (${format.toUpperCase()}) berhasil diunduh.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ekspor laporan gagal.');
    } finally {
      setExportingKey(null);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    setSavingCfg(true);
    setError(null);
    setNotice(null);
    try {
      const res = await authorizedFetch('/api/module-audit/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId,
          numericTolerance: config.numericTolerance,
          enableLiveHttpProbe: config.enableLiveHttpProbe,
          probeTimeoutMs: config.probeTimeoutMs,
          minAvailabilityForReady: config.minAvailabilityForReady,
          minFunctionalityForReady: config.minFunctionalityForReady,
          minIntegrationForReady: config.minIntegrationForReady,
          minTestingForReady: config.minTestingForReady,
          minSecurityForReady: config.minSecurityForReady,
          minFinancialForReady: config.minFinancialForReady,
          requireZeroCriticalFindings: config.requireZeroCriticalFindings,
          requireZeroHighFindings: config.requireZeroHighFindings,
          appVersion: config.appVersion,
          organizationLabel: config.organizationLabel,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Gagal menyimpan konfigurasi.');
      setNotice('Konfigurasi audit berhasil disimpan ke database.');
      onDataChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal menyimpan konfigurasi.');
    } finally {
      setSavingCfg(false);
    }
  };

  const handleImportCatalog = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const parsed = JSON.parse(importJson);
      const phases = Array.isArray(parsed) ? parsed : parsed.phases;
      if (!Array.isArray(phases)) throw new Error('JSON harus berisi array phases atau objek { phases: [...] }.');
      const res = await authorizedFetch('/api/module-audit/catalog/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenantId, catalogVersion: importVersion.trim() || 'custom', phases }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Impor katalog gagal.');
      setNotice(
        `Impor berhasil: +${body.result.seededPhases} phase, +${body.result.seededModules} modul, +${body.result.seededSubmodules} submodul baru.`
      );
      setImportJson('');
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'JSON tidak valid.');
    }
  };

  const feedbackBanner = (
    <>
      {error && (
        <div className="p-3 rounded-lg text-xs bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-lg text-xs bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {notice}
        </div>
      )}
    </>
  );

  // (10) Audit History (Append-Only Timeline)
  if (activeTab === 'history') {
    return (
      <div className="space-y-4">
        {feedbackBanner}
        <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] p-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Riwayat Audit Immutable (Append-Only Log)
            </h3>
            <p className="text-xs text-slate-500">Dilindungi trigger database SQLite &amp; PostgreSQL — tidak dapat diubah atau dihapus.</p>
          </div>
          <select
            value={entityFilter}
            onChange={(e) => setEntityFilter(e.target.value)}
            className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 text-xs"
          >
            <option value="">Semua Entitas</option>
            <option value="AUDIT_RUN">Audit Runs</option>
            <option value="MODULE">Modul</option>
            <option value="SUBMODULE">Submodul</option>
            <option value="FINDING">Temuan</option>
            <option value="FINANCIAL_AUDIT">Financial Calc</option>
            <option value="CONFIGURATION">Konfigurasi</option>
            <option value="CATALOG">Master Catalog</option>
          </select>
        </div>

        <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] overflow-hidden">
          {loading ? (
            <div className="p-10 text-center text-xs text-slate-500">Memuat riwayat...</div>
          ) : history.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">Belum ada histori audit tercatat.</div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {history.map((h) => (
                <div key={h.id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2 text-xs">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusTag compact label={h.entityType} tone="blue" />
                      <span className="font-semibold text-slate-900 dark:text-slate-100">{h.action}</span>
                      <span className="text-slate-500">oleh {h.actorName} ({h.actorRole})</span>
                    </div>
                    {h.note && <p className="text-slate-600 dark:text-slate-300 text-[11px]">{h.note}</p>}
                  </div>
                  <span className="text-[11px] text-slate-500 tabular-nums shrink-0">{formatAuditDate(h.createdAt)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // (11) Audit Findings & Remediation
  if (activeTab === 'findings') {
    const counts = {
      CRITICAL: findings.filter((f) => f.riskLevel === 'CRITICAL').length,
      HIGH: findings.filter((f) => f.riskLevel === 'HIGH').length,
      MEDIUM: findings.filter((f) => f.riskLevel === 'MEDIUM').length,
      LOW: findings.filter((f) => f.riskLevel === 'LOW').length,
    };

    return (
      <div className="space-y-4">
        {feedbackBanner}
        <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="text"
              value={findingQuery}
              onChange={(e) => setFindingQuery(e.target.value)}
              placeholder="Cari kode, judul, modul..."
              className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 text-xs w-52"
            />
            <select value={riskFilter} onChange={(e) => setRiskFilter(e.target.value)} className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5 text-xs">
              <option value="">Semua Risiko ({findings.length})</option>
              <option value="CRITICAL">Critical ({counts.CRITICAL})</option>
              <option value="HIGH">High ({counts.HIGH})</option>
              <option value="MEDIUM">Medium ({counts.MEDIUM})</option>
              <option value="LOW">Low ({counts.LOW})</option>
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5 text-xs">
              <option value="">Semua Status</option>
              {Object.entries(REMEDIATION_META).map(([k, m]) => (
                <option key={k} value={k}>{m.label}</option>
              ))}
            </select>
          </div>
          {permissions.canRunAudit && (
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
            >
              <Plus className="w-3.5 h-3.5" /> Tambah Temuan Manual
            </button>
          )}
        </div>

        {showCreateForm && (
          <form onSubmit={handleCreateFinding} className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] p-4 space-y-3 text-xs">
            <h4 className="font-semibold text-slate-900 dark:text-slate-100">Buat Temuan Audit Baru</h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input required placeholder="Judul masalah *" value={newFinding.title} onChange={(e) => setNewFinding({ ...newFinding, title: e.target.value })} className="sm:col-span-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5" />
              <select value={newFinding.riskLevel} onChange={(e) => setNewFinding({ ...newFinding, riskLevel: e.target.value as FindingRiskLevel })} className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5">
                <option value="CRITICAL">Critical</option>
                <option value="HIGH">High</option>
                <option value="MEDIUM">Medium</option>
                <option value="LOW">Low</option>
              </select>
              <input placeholder="Modul terkait" value={newFinding.moduleName} onChange={(e) => setNewFinding({ ...newFinding, moduleName: e.target.value })} className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5" />
              <input placeholder="PIC penanggung jawab" value={newFinding.picUser} onChange={(e) => setNewFinding({ ...newFinding, picUser: e.target.value })} className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5" />
              <input type="date" value={newFinding.targetDate} onChange={(e) => setNewFinding({ ...newFinding, targetDate: e.target.value })} className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5" />
            </div>
            <textarea required rows={2} placeholder="Deskripsi masalah *" value={newFinding.description} onChange={(e) => setNewFinding({ ...newFinding, description: e.target.value })} className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input placeholder="Bukti teknis (secret otomatis disensor)" value={newFinding.evidenceText} onChange={(e) => setNewFinding({ ...newFinding, evidenceText: e.target.value })} className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5" />
              <input placeholder="Dampak bisnis/teknis" value={newFinding.impact} onChange={(e) => setNewFinding({ ...newFinding, impact: e.target.value })} className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5" />
            </div>
            <input placeholder="Rekomendasi perbaikan" value={newFinding.recommendation} onChange={(e) => setNewFinding({ ...newFinding, recommendation: e.target.value })} className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowCreateForm(false)} className="px-3 py-1.5 rounded border border-slate-200 dark:border-slate-700">Batal</button>
              <button type="submit" className="px-4 py-1.5 rounded bg-blue-600 text-white font-medium">Simpan Temuan</button>
            </div>
          </form>
        )}

        <div className="space-y-2.5">
          {loading ? (
            <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] p-10 text-center text-xs text-slate-500">Memuat temuan audit...</div>
          ) : findings.length === 0 ? (
            <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] p-10 text-center text-xs text-slate-500">
              Tidak ada temuan untuk filter saat ini.
            </div>
          ) : (
            findings.map((f) => {
              const isBusy = busyFindingId === f.id;
              const isVerified = Boolean(f.verifiedAt) || f.remediationStatus === 'VERIFIED';
              return (
                <div key={f.id} className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] p-4 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[10px] text-slate-500">{f.findingCode}</span>
                        <StatusTag compact {...PRIORITY_META[f.riskLevel]} />
                        <StatusTag compact {...REMEDIATION_META[f.remediationStatus]} />
                        {f.moduleName && <span className="text-[11px] text-slate-500">· {f.moduleName}</span>}
                      </div>
                      <h4 className="font-semibold text-slate-900 dark:text-slate-100 text-sm">{f.title}</h4>
                    </div>
                    <div className="text-[11px] text-slate-500 text-right tabular-nums shrink-0">
                      <div>PIC: <strong className="text-slate-800 dark:text-slate-200">{f.picUser || 'Belum ditetapkan'}</strong></div>
                      <div>Target: {f.targetDate || '—'}</div>
                    </div>
                  </div>

                  <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{f.description}</p>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-[11px] text-slate-600 dark:text-slate-400 pt-1">
                    <div><strong className="text-slate-800 dark:text-slate-200">Bukti:</strong> {f.evidenceText || '—'}</div>
                    <div><strong className="text-slate-800 dark:text-slate-200">Dampak:</strong> {f.impact || '—'}</div>
                    <div><strong className="text-slate-800 dark:text-slate-200">Rekomendasi:</strong> {f.recommendation || '—'}</div>
                  </div>
                  {f.reauditResult && (
                    <div className="text-[11px] text-blue-700 dark:text-blue-300 bg-blue-500/8 border border-blue-500/20 rounded px-2.5 py-1.5">
                      <strong>Hasil Audit Ulang / Verifikasi:</strong> {f.reauditResult}
                      {f.verifiedBy ? ` (Verified by ${f.verifiedBy})` : ''}
                    </div>
                  )}

                  {/* All 6 Required Action Buttons (Section 12) */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-[#293544]">
                    <button
                      type="button"
                      disabled={isBusy || !permissions.canRunAudit}
                      onClick={() => runFindingAction(f.id, 'audit_again')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                    >
                      <RefreshCw className={`w-3 h-3 ${isBusy ? 'animate-spin' : ''}`} /> Audit Again
                    </button>
                    <button
                      type="button"
                      disabled={isBusy || !permissions.canEditNotes || f.remediationStatus === 'CLOSED'}
                      onClick={() => runFindingAction(f.id, 'mark_correction')}
                      className="px-2.5 py-1 rounded border border-amber-500/35 text-amber-700 dark:text-amber-300 text-[11px] hover:bg-amber-500/10 disabled:opacity-40"
                    >
                      Mark for Correction
                    </button>
                    <button
                      type="button"
                      disabled={isBusy || !permissions.canEditNotes}
                      onClick={() => setAssignModal({ id: f.id, code: f.findingCode, pic: f.picUser, targetDate: f.targetDate ?? '' })}
                      className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                    >
                      Assign Responsible User
                    </button>
                    <button
                      type="button"
                      disabled={isBusy || !permissions.canEditNotes}
                      onClick={() => setEditModal(f)}
                      className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                    >
                      Update Finding
                    </button>
                    <button
                      type="button"
                      disabled={isBusy || !permissions.canVerifyCloseFindings || f.remediationStatus === 'CLOSED'}
                      onClick={() => runFindingAction(f.id, 'verify_fix')}
                      className="px-2.5 py-1 rounded border border-emerald-500/35 text-emerald-700 dark:text-emerald-300 text-[11px] hover:bg-emerald-500/10 disabled:opacity-40"
                    >
                      Verify Fix
                    </button>
                    <button
                      type="button"
                      disabled={isBusy || !permissions.canVerifyCloseFindings || f.remediationStatus === 'CLOSED'}
                      onClick={() => runFindingAction(f.id, 'close')}
                      title={isVerified ? 'Tutup temuan terverifikasi' : 'Wajib Verify Fix terlebih dahulu sebelum ditutup'}
                      className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-600 text-[11px] hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                    >
                      Close Finding {!isVerified && f.remediationStatus !== 'CLOSED' ? '(Perlu Verify)' : ''}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Assign PIC Modal */}
        {assignModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
            <div className="w-full max-w-md rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#11161D] p-5 space-y-3 text-xs">
              <h4 className="font-semibold text-sm text-slate-900 dark:text-slate-100">Assign Responsible User — {assignModal.code}</h4>
              <input
                type="text"
                placeholder="Nama PIC / Module Owner"
                value={assignModal.pic}
                onChange={(e) => setAssignModal({ ...assignModal, pic: e.target.value })}
                className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2"
              />
              <input
                type="date"
                value={assignModal.targetDate}
                onChange={(e) => setAssignModal({ ...assignModal, targetDate: e.target.value })}
                className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setAssignModal(null)} className="px-3 py-1.5 rounded border border-slate-200 dark:border-slate-700">Batal</button>
                <button
                  type="button"
                  disabled={!assignModal.pic.trim()}
                  onClick={() => runFindingAction(assignModal.id, 'assign', { picUser: assignModal.pic, targetDate: assignModal.targetDate || null })}
                  className="px-4 py-1.5 rounded bg-blue-600 text-white font-medium disabled:opacity-40"
                >
                  Simpan PIC
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Update Finding Modal */}
        {editModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
            <form onSubmit={handleSaveEditFinding} className="w-full max-w-lg rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#11161D] p-5 space-y-3 text-xs">
              <h4 className="font-semibold text-sm text-slate-900 dark:text-slate-100">Update Finding — {editModal.findingCode}</h4>
              <input required value={editModal.title} onChange={(e) => setEditModal({ ...editModal, title: e.target.value })} className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5" />
              <textarea rows={3} value={editModal.description} onChange={(e) => setEditModal({ ...editModal, description: e.target.value })} className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5" />
              <input placeholder="Dampak" value={editModal.impact} onChange={(e) => setEditModal({ ...editModal, impact: e.target.value })} className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5" />
              <input placeholder="Rekomendasi" value={editModal.recommendation} onChange={(e) => setEditModal({ ...editModal, recommendation: e.target.value })} className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5" />
              <input placeholder="Catatan hasil audit ulang" value={editModal.reauditResult} onChange={(e) => setEditModal({ ...editModal, reauditResult: e.target.value })} className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setEditModal(null)} className="px-3 py-1.5 rounded border border-slate-200 dark:border-slate-700">Batal</button>
                <button type="submit" className="px-4 py-1.5 rounded bg-blue-600 text-white font-medium">Simpan</button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // (12) Audit Reports — ALL 13 Report Types in Excel / CSV / PDF
  if (activeTab === 'reports') {
    return (
      <div className="space-y-4">
        {feedbackBanner}
        <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] p-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Audit Report Generator — 13 Laporan Resmi CTMS
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Setiap laporan menyertakan tanggal &amp; waktu audit, organisasi, versi aplikasi, auditor, total modul/submodul, status masing-masing, temuan, bukti, kesimpulan, dan rekomendasi. Ekspor CSV/Excel dilindungi anti formula-injection.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {AUDIT_REPORT_CATALOG.map((rep) => (
            <div key={rep.type} className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between text-[10px] font-medium uppercase tracking-wider text-slate-500">
                  <span className="font-mono">RPT-{String(rep.number).padStart(2, '0')}</span>
                  <span>{rep.category}</span>
                </div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">{rep.title}</h4>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">{rep.description}</p>
              </div>
              <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-[#293544]">
                {(['xlsx', 'csv', 'html'] as const).map((fmt) => {
                  const key = `${rep.type}:${fmt}`;
                  const busy = exportingKey === key;
                  return (
                    <button
                      key={fmt}
                      type="button"
                      disabled={exportingKey !== null}
                      onClick={() => handleExportReport(rep.type, fmt)}
                      className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                    >
                      <Download className="w-3 h-3" />
                      {busy ? '...' : fmt === 'xlsx' ? 'Excel' : fmt === 'csv' ? 'CSV' : 'PDF'}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // (13) Audit Configuration & Master Catalog Import
  return (
    <div className="space-y-4">
      {feedbackBanner}
      {loading || !config ? (
        <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] p-10 text-center text-xs text-slate-500">Memuat konfigurasi...</div>
      ) : (
        <form onSubmit={handleSaveConfig} className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] p-5 space-y-4 text-xs">
          <div className="flex items-center justify-between border-b border-[#DCE3EC] dark:border-[#293544] pb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Konfigurasi Parameter &amp; Gerbang Kesiapan Produksi</h3>
              <p className="text-[11px] text-slate-500">Versi katalog aktif: <span className="font-mono">{config.catalogVersion}</span></p>
            </div>
            {permissions.canManageConfig && (
              <button
                type="submit"
                disabled={savingCfg}
                className="px-4 py-1.5 rounded bg-blue-600 text-white font-medium hover:bg-blue-700 disabled:opacity-50"
              >
                {savingCfg ? 'Menyimpan...' : 'Simpan Konfigurasi'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <NumField label="Organisasi (Header Laporan)" type="text" value={config.organizationLabel} disabled={!permissions.canManageConfig} onChange={(v) => setConfig({ ...config, organizationLabel: v })} />
            <NumField label="Versi Aplikasi" type="text" value={config.appVersion} disabled={!permissions.canManageConfig} onChange={(v) => setConfig({ ...config, appVersion: v })} />
            <NumField label="Toleransi Numerik Formula" type="number" step="0.0001" value={String(config.numericTolerance)} disabled={!permissions.canManageConfig} onChange={(v) => setConfig({ ...config, numericTolerance: Number(v) || 0.01 })} />
            <NumField label="Timeout Live Probe (ms)" type="number" step="100" value={String(config.probeTimeoutMs)} disabled={!permissions.canManageConfig} onChange={(v) => setConfig({ ...config, probeTimeoutMs: Number(v) || 1500 })} />
            <NumField label="Min. Availability (%)" type="number" value={String(config.minAvailabilityForReady)} disabled={!permissions.canManageConfig} onChange={(v) => setConfig({ ...config, minAvailabilityForReady: Number(v) })} />
            <NumField label="Min. Functionality (%)" type="number" value={String(config.minFunctionalityForReady)} disabled={!permissions.canManageConfig} onChange={(v) => setConfig({ ...config, minFunctionalityForReady: Number(v) })} />
            <NumField label="Min. Integration (%)" type="number" value={String(config.minIntegrationForReady)} disabled={!permissions.canManageConfig} onChange={(v) => setConfig({ ...config, minIntegrationForReady: Number(v) })} />
            <NumField label="Min. Testing (%)" type="number" value={String(config.minTestingForReady)} disabled={!permissions.canManageConfig} onChange={(v) => setConfig({ ...config, minTestingForReady: Number(v) })} />
            <NumField label="Min. Security (%)" type="number" value={String(config.minSecurityForReady)} disabled={!permissions.canManageConfig} onChange={(v) => setConfig({ ...config, minSecurityForReady: Number(v) })} />
            <NumField label="Min. Financial Accuracy (%)" type="number" value={String(config.minFinancialForReady)} disabled={!permissions.canManageConfig} onChange={(v) => setConfig({ ...config, minFinancialForReady: Number(v) })} />
          </div>

          <div className="flex flex-wrap gap-5 pt-2">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={config.enableLiveHttpProbe} disabled={!permissions.canManageConfig} onChange={(e) => setConfig({ ...config, enableLiveHttpProbe: e.target.checked })} />
              Aktifkan Safe Live HTTP GET Probe (read-only loopback)
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={config.requireZeroCriticalFindings} disabled={!permissions.canManageConfig} onChange={(e) => setConfig({ ...config, requireZeroCriticalFindings: e.target.checked })} />
              Wajib 0 Temuan Critical untuk Production Ready
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={config.requireZeroHighFindings} disabled={!permissions.canManageConfig} onChange={(e) => setConfig({ ...config, requireZeroHighFindings: e.target.checked })} />
              Wajib 0 Temuan High untuk Production Ready
            </label>
          </div>
        </form>
      )}

      {/* Master Catalog JSON Importer */}
      <form onSubmit={handleImportCatalog} className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#11161D] p-5 space-y-3 text-xs">
        <div className="flex items-center gap-2">
          <Upload className="w-4 h-4 text-slate-500" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Impor / Ekstensi Master Catalog (JSON)</h3>
        </div>
        <p className="text-[11px] text-slate-500">
          Katalog bawaan sudah memuat 8 Phase, 66 modul, dan 998 submodul secara lengkap. Gunakan form ini untuk menambah phase/modul/submodul baru tanpa menghapus status audit yang sudah ada.
        </p>
        <input
          type="text"
          value={importVersion}
          disabled={!permissions.canManageConfig}
          onChange={(e) => setImportVersion(e.target.value)}
          placeholder="Label versi katalog"
          className="w-full max-w-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5"
        />
        <textarea
          rows={5}
          value={importJson}
          disabled={!permissions.canManageConfig}
          onChange={(e) => setImportJson(e.target.value)}
          placeholder='{"phases":[{"phaseNumber":9,"name":"Extension Phase","modules":[{"moduleNumber":67,"name":"New Module","submodules":[{"order":1,"name":"Submodule A"}]}]}]}'
          className="w-full font-mono text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-2"
        />
        {permissions.canManageConfig && (
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!importJson.trim()}
              className="px-4 py-1.5 rounded bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-medium disabled:opacity-40"
            >
              Impor ke Database
            </button>
          </div>
        )}
      </form>
    </div>
  );
};

const NumField: React.FC<{
  label: string;
  type: 'text' | 'number';
  step?: string;
  value: string;
  disabled?: boolean;
  onChange: (v: string) => void;
}> = ({ label, type, step, value, disabled, onChange }) => (
  <div>
    <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">{label}</label>
    <input
      type={type}
      step={step}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 text-xs tabular-nums disabled:opacity-60"
    />
  </div>
);

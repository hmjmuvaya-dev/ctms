import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  FileUp,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  authorizedFetch as baseAuthorizedFetch,
  downloadWithAuth as baseDownloadWithAuth,
  getActiveSessionToken,
} from '../../lib/apiClient';

let moduleAuditTokenOverride: string | null = null;

export function setModuleAuditToken(token: string | null): void {
  moduleAuditTokenOverride = token;
}

export function auditFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const token = moduleAuditTokenOverride ?? getActiveSessionToken();
  return baseAuthorizedFetch(path, token, init);
}

export function auditDownload(path: string, filename: string): Promise<void> {
  const token = moduleAuditTokenOverride ?? getActiveSessionToken() ?? '';
  return baseDownloadWithAuth(path, token, filename);
}

const authorizedFetch = auditFetch;
import type {
  ActivationStatus,
  AuditEvidenceRecord,
  AuditFindingRecord,
  AuditHistoryRecord,
  AuditModuleRecord,
  AuditPriority,
  AuditSubmoduleRecord,
  AvailabilityStatus,
  DependencyStatus,
  FinalSystemStatus,
  FindingRemediationStatus,
  FindingRiskLevel,
  FunctionalityStatus,
  IntegrationStatus,
  TestCaseStatus,
  TestingStatus,
} from '../../types/moduleAudit';

type Tone = 'green' | 'amber' | 'red' | 'gray' | 'blue';

const TONE_CLASS: Record<Tone, string> = {
  green: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25',
  amber: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/25',
  red: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border border-rose-500/25',
  gray: 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border border-slate-400/25',
  blue: 'bg-blue-500/12 text-blue-700 dark:text-blue-300 border border-blue-500/25',
};

export const AVAILABILITY_META: Record<AvailabilityStatus, { label: string; tone: Tone }> = {
  AVAILABLE: { label: 'Tersedia', tone: 'green' },
  PARTIAL: { label: 'Sebagian', tone: 'amber' },
  NOT_AVAILABLE: { label: 'Belum Tersedia', tone: 'red' },
  UNVERIFIED: { label: 'Belum Diverifikasi', tone: 'gray' },
};

export const ACTIVATION_META: Record<ActivationStatus, { label: string; tone: Tone }> = {
  ACTIVE: { label: 'Aktif', tone: 'green' },
  UNCONFIGURED: { label: 'Blm Dikonfigurasi', tone: 'amber' },
  INACTIVE: { label: 'Nonaktif', tone: 'red' },
  UNKNOWN: { label: 'Tidak Diketahui', tone: 'gray' },
};

export const FUNCTIONALITY_META: Record<FunctionalityStatus, { label: string; tone: Tone }> = {
  NORMAL: { label: 'Berfungsi Normal', tone: 'green' },
  PARTIAL: { label: 'Berfungsi Sebagian', tone: 'amber' },
  NOT_WORKING: { label: 'Tidak Berfungsi', tone: 'red' },
  ERROR: { label: 'Error', tone: 'red' },
  NOT_TESTED: { label: 'Belum Diuji', tone: 'gray' },
};

export const INTEGRATION_META: Record<IntegrationStatus, { label: string; tone: Tone }> = {
  FULL: { label: 'Integrasi Lengkap', tone: 'green' },
  API_CONNECTED: { label: 'API Terhubung', tone: 'blue' },
  DATABASE_CONNECTED: { label: 'DB Terhubung', tone: 'blue' },
  FRONTEND_ONLY: { label: 'Frontend Only', tone: 'amber' },
  BACKEND_ONLY: { label: 'Backend Only', tone: 'amber' },
  BROKEN: { label: 'Bermasalah', tone: 'red' },
  UNVERIFIED: { label: 'Belum Diverifikasi', tone: 'gray' },
};

export const TESTING_META: Record<TestingStatus, { label: string; tone: Tone }> = {
  UNIT_PASSED: { label: 'Unit Passed', tone: 'green' },
  INTEGRATION_PASSED: { label: 'Integration Passed', tone: 'green' },
  E2E_PASSED: { label: 'E2E Passed', tone: 'green' },
  SECURITY_PASSED: { label: 'Security Passed', tone: 'blue' },
  UAT_PASSED: { label: 'UAT Passed', tone: 'green' },
  NOT_TESTED: { label: 'Belum Diuji', tone: 'gray' },
  FAILED: { label: 'Test Gagal', tone: 'red' },
};

export const PRIORITY_META: Record<AuditPriority | FindingRiskLevel, { label: string; tone: Tone }> = {
  CRITICAL: { label: 'Critical', tone: 'red' },
  HIGH: { label: 'High', tone: 'amber' },
  MEDIUM: { label: 'Medium', tone: 'blue' },
  LOW: { label: 'Low', tone: 'gray' },
};

export const DEP_STATUS_META: Record<DependencyStatus, { label: string; tone: Tone }> = {
  CONNECTED: { label: 'Connected', tone: 'green' },
  PARTIALLY_CONNECTED: { label: 'Partially Connected', tone: 'amber' },
  DISCONNECTED: { label: 'Disconnected', tone: 'red' },
  NOT_VERIFIED: { label: 'Not Verified', tone: 'gray' },
};

export const TC_STATUS_META: Record<TestCaseStatus, { label: string; tone: Tone }> = {
  PASSED: { label: 'Lulus', tone: 'green' },
  FAILED: { label: 'Gagal', tone: 'red' },
  NOT_AVAILABLE: { label: 'Belum Tersedia', tone: 'amber' },
  NOT_TESTED: { label: 'Belum Diuji', tone: 'gray' },
  ERROR: { label: 'Error', tone: 'red' },
};

export const REMEDIATION_META: Record<FindingRemediationStatus, { label: string; tone: Tone }> = {
  OPEN: { label: 'Terbuka', tone: 'red' },
  MARKED_FOR_CORRECTION: { label: 'Perlu Perbaikan', tone: 'amber' },
  IN_PROGRESS: { label: 'Dalam Proses', tone: 'blue' },
  VERIFIED: { label: 'Terverifikasi', tone: 'green' },
  CLOSED: { label: 'Ditutup', tone: 'gray' },
};

export const FINAL_STATUS_TONE: Record<FinalSystemStatus, Tone> = {
  'Not Started': 'gray',
  'In Progress': 'blue',
  'Partially Complete': 'amber',
  'Implemented, Not Fully Verified': 'blue',
  'Audit Failed': 'red',
  'Audit Passed': 'green',
  'Production Ready': 'green',
};

export const StatusTag: React.FC<{ label: string; tone: Tone; compact?: boolean }> = ({
  label,
  tone,
  compact = false,
}) => (
  <span
    className={`inline-flex items-center rounded font-medium whitespace-nowrap ${
      compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
    } ${TONE_CLASS[tone]}`}
  >
    {label}
  </span>
);

export function formatAuditDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const AuditBar: React.FC<{ label: string; value: number; detail?: string }> = ({
  label,
  value,
  detail,
}) => {
  const clamped = Math.max(0, Math.min(100, value));
  const barColor =
    clamped >= 85
      ? 'bg-emerald-500'
      : clamped >= 55
        ? 'bg-blue-500'
        : clamped >= 30
          ? 'bg-amber-500'
          : 'bg-rose-500';
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs gap-2">
        <span className="font-medium text-slate-700 dark:text-slate-200 truncate">{label}</span>
        <span className="tabular-nums font-semibold text-slate-900 dark:text-slate-100 shrink-0">
          {clamped.toFixed(1)}%
          {detail ? <span className="ml-1.5 font-normal text-slate-500 dark:text-slate-400">({detail})</span> : null}
        </span>
      </div>
      <div className="h-1.5 w-full rounded bg-slate-200 dark:bg-slate-800 overflow-hidden">
        <div className={`h-full rounded transition-all duration-300 ${barColor}`} style={{ width: `${clamped}%` }} />
      </div>
    </div>
  );
};

interface AuditDetailDrawerProps {
  tenantId: string;
  target: { type: 'MODULE' | 'SUBMODULE'; id: string } | null;
  canRunAudit: boolean;
  canEditNotes: boolean;
  onClose: () => void;
  onUpdated: () => void;
}

export const AuditDetailDrawer: React.FC<AuditDetailDrawerProps> = ({
  tenantId,
  target,
  canRunAudit,
  canEditNotes,
  onClose,
  onUpdated,
}) => {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reauditing, setReauditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [item, setItem] = useState<AuditModuleRecord | AuditSubmoduleRecord | null>(null);
  const [evidence, setEvidence] = useState<AuditEvidenceRecord[]>([]);
  const [findings, setFindings] = useState<AuditFindingRecord[]>([]);
  const [history, setHistory] = useState<AuditHistoryRecord[]>([]);

  // Editable form state
  const [availability, setAvailability] = useState<AvailabilityStatus>('UNVERIFIED');
  const [activation, setActivation] = useState<ActivationStatus>('UNKNOWN');
  const [functionality, setFunctionality] = useState<FunctionalityStatus>('NOT_TESTED');
  const [integration, setIntegration] = useState<IntegrationStatus>('UNVERIFIED');
  const [testing, setTesting] = useState<TestingStatus>('NOT_TESTED');
  const [priority, setPriority] = useState<AuditPriority>('MEDIUM');
  const [isChecked, setIsChecked] = useState(false);
  const [remediationNotes, setRemediationNotes] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [ownerName, setOwnerName] = useState('');

  // Evidence upload state
  const [evTitle, setEvTitle] = useState('');
  const [evType, setEvType] = useState<AuditEvidenceRecord['evidenceType']>('NOTE');
  const [evContent, setEvContent] = useState('');
  const [evFile, setEvFile] = useState<{ name: string; mime: string; base64: string } | null>(null);

  const loadDetail = async () => {
    if (!target) return;
    setLoading(true);
    setError(null);
    try {
      const res = await authorizedFetch(
        `/api/module-audit/items/${target.type}/${target.id}?tenantId=${encodeURIComponent(tenantId)}`
      );
      if (!res.ok) throw new Error('Gagal memuat detail audit.');
      const data = await res.json();
      setItem(data.item);
      setEvidence(data.evidence ?? []);
      setFindings(data.findings ?? []);
      setHistory(data.history ?? []);
      setAvailability(data.item.availabilityStatus);
      setActivation(data.item.activationStatus);
      setFunctionality(data.item.functionalityStatus);
      setIntegration(data.item.integrationStatus);
      setTesting(data.item.testingStatus);
      setPriority(data.item.priority);
      setIsChecked(Boolean(data.item.isChecked));
      setRemediationNotes(data.item.remediationNotes ?? '');
      setTargetDate(data.item.targetDate ?? '');
      setOwnerName(data.item.ownerName ?? '');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Terjadi kesalahan.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setNotice(null);
    setError(null);
    if (target) void loadDetail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.id, target?.type, tenantId]);

  useEffect(() => {
    if (!target) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [target, onClose]);

  if (!target) return null;

  const handleSave = async () => {
    if (!item) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const payload: Record<string, unknown> = {
        tenantId,
        remediationNotes,
        targetDate: targetDate || null,
        priority,
      };
      if (target.type === 'MODULE') payload.ownerName = ownerName;
      if (canRunAudit) {
        payload.availabilityStatus = availability;
        payload.activationStatus = activation;
        payload.functionalityStatus = functionality;
        payload.integrationStatus = integration;
        payload.testingStatus = testing;
        payload.isChecked = isChecked;
      }
      const res = await authorizedFetch(`/api/module-audit/items/${target.type}/${target.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Gagal menyimpan perubahan.');
      setNotice('Perubahan tersimpan ke database dan dicatat di Audit History.');
      await loadDetail();
      onUpdated();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal menyimpan.');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim()) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await authorizedFetch(`/api/module-audit/items/${target.type}/${target.id}/evidence`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId,
          evidenceType: evFile ? 'UPLOAD' : evType,
          title: evTitle.trim(),
          contentText: evContent.trim(),
          fileName: evFile?.name,
          mimeType: evFile?.mime,
          attachmentBase64: evFile?.base64,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Gagal mengunggah bukti.');
      setEvTitle('');
      setEvContent('');
      setEvFile(null);
      setNotice(
        body.redacted
          ? 'Bukti tersimpan. Peringatan: pola kredensial/token terdeteksi dan otomatis disensor.'
          : 'Bukti audit berhasil disimpan ke database.'
      );
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal unggah bukti.');
    } finally {
      setSaving(false);
    }
  };

  const handleReaudit = async () => {
    if (!item) return;
    const modId = target.type === 'MODULE' ? item.id : (item as AuditSubmoduleRecord).moduleId;
    setReauditing(true);
    setError(null);
    setNotice(null);
    try {
      const res = await authorizedFetch('/api/module-audit/run-full-audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenantId, moduleId: modId }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Gagal menjalankan audit ulang.');
      setNotice(`Audit ulang selesai (${body.run?.durationMs ?? 0} ms).`);
      await loadDetail();
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal audit ulang.');
    } finally {
      setReauditing(false);
    }
  };

  const onFilePick = (file: File | null) => {
    if (!file) {
      setEvFile(null);
      return;
    }
    if (file.size > 1_800_000) {
      setError('Ukuran lampiran maksimal 1.8 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result ?? '');
      const base64 = raw.includes(',') ? raw.split(',')[1] : raw;
      setEvFile({ name: file.name, mime: file.type || 'application/octet-stream', base64 });
    };
    reader.readAsDataURL(file);
  };

  const isSub = target.type === 'SUBMODULE';
  const subItem = isSub ? (item as AuditSubmoduleRecord | null) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Detail Audit Item"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="h-full w-full max-w-3xl space-y-5 overflow-y-auto border-l border-[#DCE3EC] bg-white p-6 shadow-2xl dark:border-[#293544] dark:bg-[#111821]">
        <div className="flex items-start justify-between gap-4 border-b border-[#DCE3EC] pb-4 dark:border-[#293544]">
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-slate-600 dark:text-[#8C9AB0]">
              {isSub ? 'Detail Audit Submodul' : 'Detail Audit Modul'} · <span className="font-mono">{item?.code ?? '...'}</span>
            </div>
            <h2 className="mt-0.5 truncate font-display text-lg font-semibold text-slate-900 dark:text-[#F4F7FB]">
              {item?.name ?? 'Memuat...'}
            </h2>
            {item && (
              <p className="mt-1 text-xs text-slate-600 dark:text-[#A6B1BF]">
                Phase {item.phaseNumber}: {item.phaseName}
                {subItem?.moduleName ? ` · Modul ${subItem.moduleNumber}: ${subItem.moduleName}` : ''}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {canRunAudit && item && (
              <button
                type="button"
                onClick={handleReaudit}
                disabled={reauditing}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0F4C81] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#0c3c66] disabled:opacity-50 dark:bg-[#28C7D9] dark:text-[#0B0F14] dark:hover:brightness-110"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${reauditing ? 'animate-spin' : ''}`} />
                {reauditing ? 'Memeriksa...' : 'Audit Ulang'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup detail audit"
              className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded text-xs bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}
        {notice && (
          <div className="p-3 rounded text-xs bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {notice}
          </div>
        )}

        {loading || !item ? (
          <div className="py-12 text-center text-xs text-slate-500">Memuat 20 atribut audit dari database...</div>
        ) : (
          <>
            {/* 20 Mandatory Audit Detail Fields */}
            <section className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-3 text-xs border-b border-[#DCE3EC] dark:border-[#293544] pb-5">
              <Field label="1. Nama Phase" value={`Phase ${item.phaseNumber} — ${item.phaseName ?? ''}`} />
              <Field label="2. Nama Modul" value={isSub ? `${subItem?.moduleNumber}. ${subItem?.moduleName ?? ''}` : `${item.moduleNumber}. ${item.name}`} />
              <Field label="3. Nama Submodul" value={isSub ? `${item.code} ${item.name}${subItem?.groupName ? ` (${subItem.groupName})` : ''}` : '— (Level Modul)'} />
              <Field label="20. Status Final & Progres" value={`${item.finalStatus} (${item.progressPct.toFixed(1)}%)`} mono />
              <div className="md:col-span-2">
                <Field label="4. Deskripsi Fungsi" value={item.description || '—'} />
              </div>
              <Field label="5. Lokasi Halaman Frontend" value={item.frontendLocation || '—'} mono />
              <Field label="6. Route" value={item.routePath || '—'} mono />
              <Field label="7. Komponen Terkait" value={item.components.join(', ') || '—'} mono />
              <Field label="8. API Endpoint Terkait" value={item.apiEndpoints.join(', ') || '—'} mono />
              <Field label="9. Tabel Database Terkait" value={item.dbTables.join(', ') || '—'} mono />
              <Field label="10. Migration Terkait" value={item.migrations.join(', ') || '—'} mono />
              <Field label="11. Dependency Modul" value={item.dependencies.join(', ') || 'Tidak ada'} mono />
              <Field label="12. Permission Diperlukan" value={item.requiredPermissions.join(', ') || '—'} mono />
              <div className="md:col-span-2">
                <Field label="13. Hasil Pemeriksaan" value={item.checkResultSummary || 'Belum diperiksa'} />
              </div>
              <div className="md:col-span-2">
                <Field label="14. Error yang Ditemukan" value={item.errorFound || 'Tidak ada error tercatat'} danger={Boolean(item.errorFound)} />
              </div>
              <div className="md:col-span-2">
                <Field label="15. Bukti Pengujian / Deteksi" value={item.evidenceSummary || 'Belum ada bukti'} mono />
              </div>
              <Field label="16. Tanggal Audit Terakhir" value={formatAuditDate(item.lastAuditedAt)} mono />
              <Field label="17. Auditor" value={item.lastAuditor || '—'} />
            </section>

            {/* 5 Separate Status Dimensions Editor */}
            <section className="space-y-3 border-b border-[#DCE3EC] dark:border-[#293544] pb-5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Pembaruan 5 Dimensi Status & Catatan (Item 18–19)
                </h3>
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={isChecked}
                    disabled={!canRunAudit}
                    onChange={(e) => setIsChecked(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-600"
                  />
                  Tandai Diperiksa
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                <SelectBox label="Availability" value={availability} disabled={!canRunAudit} onChange={(v) => setAvailability(v as AvailabilityStatus)} options={Object.entries(AVAILABILITY_META).map(([k, m]) => [k, m.label])} />
                <SelectBox label="Activation" value={activation} disabled={!canRunAudit} onChange={(v) => setActivation(v as ActivationStatus)} options={Object.entries(ACTIVATION_META).map(([k, m]) => [k, m.label])} />
                <SelectBox label="Functionality" value={functionality} disabled={!canRunAudit} onChange={(v) => setFunctionality(v as FunctionalityStatus)} options={Object.entries(FUNCTIONALITY_META).map(([k, m]) => [k, m.label])} />
                <SelectBox label="Integration" value={integration} disabled={!canRunAudit} onChange={(v) => setIntegration(v as IntegrationStatus)} options={Object.entries(INTEGRATION_META).map(([k, m]) => [k, m.label])} />
                <SelectBox label="Testing" value={testing} disabled={!canRunAudit} onChange={(v) => setTesting(v as TestingStatus)} options={Object.entries(TESTING_META).map(([k, m]) => [k, m.label])} />
                <SelectBox label="Prioritas" value={priority} disabled={!canEditNotes} onChange={(v) => setPriority(v as AuditPriority)} options={Object.entries(PRIORITY_META).map(([k, m]) => [k, m.label])} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">19. Target Penyelesaian</label>
                  <input
                    type="date"
                    value={targetDate}
                    disabled={!canEditNotes}
                    onChange={(e) => setTargetDate(e.target.value)}
                    className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 text-xs"
                  />
                </div>
                {!isSub && (
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">PIC / Module Owner</label>
                    <input
                      type="text"
                      value={ownerName}
                      disabled={!canEditNotes}
                      onChange={(e) => setOwnerName(e.target.value)}
                      placeholder="Nama penanggung jawab"
                      className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  18. Catatan Perbaikan (jangan masukkan API key/password/token — otomatis disensor)
                </label>
                <textarea
                  rows={3}
                  value={remediationNotes}
                  disabled={!canEditNotes}
                  onChange={(e) => setRemediationNotes(e.target.value)}
                  className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 text-xs"
                  placeholder="Tulis rencana perbaikan, hasil verifikasi, atau catatan teknis..."
                />
              </div>

              {canEditNotes && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={saving}
                    className="px-4 py-1.5 rounded text-xs font-medium bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    {saving ? 'Menyimpan...' : 'Simpan ke Database'}
                  </button>
                </div>
              )}
            </section>

            {/* Evidence & Attachment Upload */}
            <section className="space-y-3 border-b border-[#DCE3EC] dark:border-[#293544] pb-5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                Bukti & Lampiran ({evidence.length})
              </h3>
              {canEditNotes && (
                <form onSubmit={handleUploadEvidence} className="space-y-2 p-3 rounded border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14]">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      required
                      value={evTitle}
                      onChange={(e) => setEvTitle(e.target.value)}
                      placeholder="Judul bukti pemeriksaan"
                      className="sm:col-span-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#11161D] px-2.5 py-1.5 text-xs"
                    />
                    <select
                      value={evType}
                      onChange={(e) => setEvType(e.target.value as AuditEvidenceRecord['evidenceType'])}
                      className="rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#11161D] px-2 py-1.5 text-xs"
                    >
                      <option value="NOTE">Catatan Audit</option>
                      <option value="CALC_TEST">Bukti Kalkulasi</option>
                      <option value="HTTP_PROBE">Bukti API</option>
                      <option value="DB_INSPECT">Bukti DB</option>
                      <option value="SCREENSHOT">Screenshot</option>
                    </select>
                  </div>
                  <textarea
                    rows={2}
                    value={evContent}
                    onChange={(e) => setEvContent(e.target.value)}
                    placeholder="Ringkasan hasil verifikasi (secret/token otomatis disensor)..."
                    className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#11161D] px-2.5 py-1.5 text-xs"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                      <FileUp className="w-3.5 h-3.5" />
                      <span>{evFile ? evFile.name : 'Lampiran opsional (maks 1.8 MB)'}</span>
                      <input type="file" className="hidden" onChange={(e) => onFilePick(e.target.files?.[0] ?? null)} />
                    </label>
                    <button
                      type="submit"
                      disabled={saving || !evTitle.trim()}
                      className="px-3 py-1 rounded text-xs font-medium bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 disabled:opacity-50"
                    >
                      Unggah Bukti
                    </button>
                  </div>
                </form>
              )}

              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {evidence.length === 0 ? (
                  <p className="text-xs text-slate-500">Belum ada bukti tersimpan.</p>
                ) : (
                  evidence.map((ev) => (
                    <div key={ev.id} className="p-2.5 rounded border border-[#DCE3EC] dark:border-[#293544] text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-800 dark:text-slate-100">{ev.title}</span>
                        <span className="text-[10px] text-slate-500 tabular-nums">{formatAuditDate(ev.createdAt)}</span>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 break-words">{ev.contentText}</p>
                      <div className="flex items-center gap-2 mt-1 text-[10px] text-slate-500">
                        <span>{ev.evidenceType}</span>
                        {ev.fileName && <span>· File: {ev.fileName}</span>}
                        {ev.redacted && <StatusTag label="Secret Disensor" tone="amber" compact />}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* Related Findings & History */}
            {findings.length > 0 && (
              <section className="space-y-2 border-b border-[#DCE3EC] dark:border-[#293544] pb-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Temuan Terkait ({findings.length})
                </h3>
                {findings.map((f) => (
                  <div key={f.id} className="flex items-center justify-between gap-2 py-1.5 text-xs border-t border-slate-100 dark:border-[#293544]/70">
                    <div className="min-w-0">
                      <span className="font-mono text-[10px] text-slate-500 mr-1.5">{f.findingCode}</span>
                      <span className="text-slate-800 dark:text-slate-100">{f.title}</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <StatusTag label={f.riskLevel} tone={PRIORITY_META[f.riskLevel]?.tone ?? 'gray'} compact />
                      <StatusTag label={REMEDIATION_META[f.remediationStatus]?.label ?? f.remediationStatus} tone={REMEDIATION_META[f.remediationStatus]?.tone ?? 'gray'} compact />
                    </div>
                  </div>
                ))}
              </section>
            )}

            <section className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                Riwayat Perubahan (Append-Only · {history.length})
              </h3>
              <div className="space-y-1 max-h-40 overflow-y-auto">
                {history.length === 0 ? (
                  <p className="text-xs text-slate-500">Belum ada perubahan manual pada item ini.</p>
                ) : (
                  history.map((h) => (
                    <div key={h.id} className="text-[11px] py-1 border-t border-slate-100 dark:border-[#293544]/60 flex items-start justify-between gap-2">
                      <div>
                        <span className="font-medium text-slate-800 dark:text-slate-200">{h.action}</span>
                        <span className="text-slate-500"> oleh {h.actorName} ({h.actorRole})</span>
                        {h.note && <div className="text-slate-600 dark:text-slate-400">{h.note}</div>}
                      </div>
                      <span className="text-[10px] text-slate-500 tabular-nums shrink-0">{formatAuditDate(h.createdAt)}</span>
                    </div>
                  ))
                )}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
};

const Field: React.FC<{ label: string; value: string; mono?: boolean; danger?: boolean }> = ({
  label,
  value,
  mono,
  danger,
}) => (
  <div className="min-w-0">
    <div className="text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">{label}</div>
    <div
      className={`mt-0.5 break-words ${mono ? 'font-mono text-[11px]' : 'text-xs'} ${
        danger ? 'text-rose-600 dark:text-rose-400 font-medium' : 'text-slate-800 dark:text-slate-100'
      }`}
    >
      {value}
    </div>
  </div>
);

const SelectBox: React.FC<{
  label: string;
  value: string;
  disabled?: boolean;
  onChange: (val: string) => void;
  options: Array<[string, string]>;
}> = ({ label, value, disabled, onChange, options }) => (
  <div>
    <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">{label}</label>
    <select
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      className="w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5 text-xs disabled:opacity-60"
    >
      {options.map(([k, lbl]) => (
        <option key={k} value={k}>
          {lbl}
        </option>
      ))}
    </select>
  </div>
);

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  History,
  Plus,
  Radar,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { authorizedFetch } from '../../lib/apiClient';
import { formatCurrencyDisplay } from '../../lib/financial-engine/decimalUtils';
import { Company, CurrencyCode } from '../../types/ctms';

type SubTab = 'overview' | 'exceptions' | 'anomalies' | 'copilot';

type ExceptionStatus =
  | 'DETECTED'
  | 'CLASSIFIED'
  | 'ASSIGNED'
  | 'UNDER_REVIEW'
  | 'RESOLVED'
  | 'VERIFIED'
  | 'CLOSED';

type ExceptionCategory =
  | 'CASH'
  | 'PAYMENT'
  | 'COLLECTION'
  | 'RECONCILIATION'
  | 'APPROVAL'
  | 'LIQUIDITY'
  | 'COMPLIANCE'
  | 'AUDIT'
  | 'DATA_QUALITY'
  | 'ANOMALY';

type ExceptionSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

interface MonitoringPanel {
  id: string;
  title: string;
  status: 'HEALTHY' | 'WARNING' | 'CRITICAL';
  primaryLabel: string;
  primaryValue: string;
  secondaryText: string;
  targetTab: string;
}

interface ControlTowerOverview {
  asOf: string;
  reportingCurrency: CurrencyCode;
  entityCount: number;
  panels: MonitoringPanel[];
  stageCounts: Record<ExceptionStatus, number>;
  totals: {
    totalCashDecimal: string;
    availableCashDecimal: string;
    restrictedCashDecimal: string;
    apOpenDecimal: string;
    apOverdueDecimal: string;
    arOpenDecimal: string;
    arOverdueDecimal: string;
    openExceptions: number;
    pendingApprovals: number;
    unmatchedReconItems: number;
  };
  aiStatus: {
    configured: boolean;
    model?: string;
    provider?: string;
  };
}

interface FinancialExceptionRow {
  id: string;
  tenant_id: string;
  company_id: string | null;
  company_name?: string;
  exception_code: string;
  category: ExceptionCategory;
  severity: ExceptionSeverity;
  status: ExceptionStatus;
  title: string;
  description: string;
  amount_decimal: string;
  currency_code: string;
  source_entity: string;
  source_record_id: string;
  owner_user_id: string | null;
  owner_name: string;
  due_date: string | null;
  evidence_notes: string;
  resolution_summary: string;
  detected_by: string;
  resolved_by: string | null;
  resolved_at: string | null;
  verified_by: string | null;
  verified_at: string | null;
  closed_by: string | null;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
}

interface ExceptionEventRow {
  id: string;
  from_status: string | null;
  to_status: string;
  actor_id: string | null;
  actor_email: string;
  note: string;
  evidence_ref: string;
  sod_override_reason: string;
  created_at: string;
}

interface TenantUserOption {
  id: string;
  full_name: string;
  email: string;
  role_code: string;
}

interface AnomalySignal {
  id: string;
  fingerprint: string;
  ruleCode: string;
  title: string;
  explanation: string;
  signalMetric: string;
  severity: ExceptionSeverity;
  category: ExceptionCategory;
  companyId: string | null;
  companyName: string;
  amountDecimal: string;
  currencyCode: string;
  sourceEntity: string;
  sourceRecordId: string;
  detectedDate: string;
  disclaimer: string;
  alreadyEscalated: boolean;
}

interface CopilotReply {
  id: string;
  intent: string;
  question: string;
  answerMode: 'DETERMINISTIC_GROUNDED' | 'GEMINI_GROUNDED' | 'INSUFFICIENT_DATA';
  modelId: string;
  promptVersion: string;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW' | 'INSUFFICIENT_DATA';
  aiGeneratedLabel: string;
  answerSummary: string;
  aiCommentary: string | null;
  highlights: Array<{ label: string; value: string; note?: string }>;
  rows: Array<Record<string, string>>;
  sources: string[];
  limitations: string;
  generatedAt: string;
}

interface CopilotHistoryRow {
  id: string;
  user_email: string;
  intent_code: string;
  question: string;
  answer_mode: string;
  confidence: string;
  answer_summary: string;
  sources: string[];
  model_id: string;
  created_at: string;
}

interface FinancialControlTowerViewProps {
  token: string;
  tenantId: string;
  companyId: string | null;
  companies: Company[];
  currency: CurrencyCode;
  isSuperAdmin: boolean;
  currentUserId: string;
  onNavigate: (tab: string) => void;
}

const STAGES: Array<{ key: ExceptionStatus; label: string }> = [
  { key: 'DETECTED', label: '1. Detected' },
  { key: 'CLASSIFIED', label: '2. Classified' },
  { key: 'ASSIGNED', label: '3. Assigned' },
  { key: 'UNDER_REVIEW', label: '4. Under Review' },
  { key: 'RESOLVED', label: '5. Resolved' },
  { key: 'VERIFIED', label: '6. Verified' },
  { key: 'CLOSED', label: '7. Closed' },
];

const CATEGORIES: ExceptionCategory[] = [
  'CASH',
  'PAYMENT',
  'COLLECTION',
  'RECONCILIATION',
  'APPROVAL',
  'LIQUIDITY',
  'COMPLIANCE',
  'AUDIT',
  'DATA_QUALITY',
  'ANOMALY',
];

const SEVERITIES: ExceptionSeverity[] = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];

const COPILOT_QUICK_PROMPTS: Array<{ label: string; question: string }> = [
  { label: 'Posisi kas saat ini', question: 'Berapa total posisi kas dan kas tersedia saat ini?' },
  { label: 'Likuiditas terendah', question: 'Entitas mana yang memiliki likuiditas tersedia terendah?' },
  { label: 'Kewajiban pembayaran', question: 'Apa kewajiban pembayaran AP terbesar yang akan jatuh tempo?' },
  { label: 'Tren proyeksi kas', question: 'Bagaimana tren proyeksi cash flow forecast terbaru?' },
  { label: 'Piutang overdue', question: 'Daftar piutang pelanggan AR yang sudah lewat jatuh tempo (overdue)?' },
  { label: 'Rekonsiliasi belum cocok', question: 'Berapa transaksi bank yang belum cocok pada rekonsiliasi?' },
  { label: 'Jatuh tempo pinjaman', question: 'Kapan jadwal jatuh tempo fasilitas pinjaman aktif terdekat?' },
  { label: 'Status debt covenant', question: 'Bagaimana status kepatuhan debt covenant saat ini?' },
];

function panelStatusTone(status: 'HEALTHY' | 'WARNING' | 'CRITICAL'): string {
  if (status === 'CRITICAL') return 'text-rose-700 dark:text-rose-400';
  if (status === 'WARNING') return 'text-amber-700 dark:text-amber-400';
  return 'text-emerald-700 dark:text-emerald-400';
}

function panelStatusLabel(status: 'HEALTHY' | 'WARNING' | 'CRITICAL'): string {
  if (status === 'CRITICAL') return 'Kritis';
  if (status === 'WARNING') return 'Perlu Perhatian';
  return 'Normal';
}

function severityTone(sev: ExceptionSeverity): string {
  if (sev === 'CRITICAL') return 'text-rose-700 dark:text-rose-400 font-semibold';
  if (sev === 'HIGH') return 'text-amber-700 dark:text-amber-400 font-semibold';
  if (sev === 'MEDIUM') return 'text-sky-700 dark:text-sky-400 font-medium';
  return 'text-slate-600 dark:text-slate-400';
}

function stageTone(status: ExceptionStatus): string {
  if (status === 'CLOSED') return 'text-slate-500 dark:text-slate-400';
  if (status === 'VERIFIED') return 'text-emerald-700 dark:text-emerald-400 font-medium';
  if (status === 'RESOLVED') return 'text-teal-700 dark:text-teal-400 font-medium';
  if (status === 'UNDER_REVIEW') return 'text-sky-700 dark:text-sky-400 font-medium';
  if (status === 'ASSIGNED') return 'text-indigo-700 dark:text-indigo-400 font-medium';
  if (status === 'CLASSIFIED') return 'text-amber-700 dark:text-amber-400 font-medium';
  return 'text-rose-700 dark:text-rose-400 font-semibold';
}

function formatDateTimeId(iso?: string | null): string {
  if (!iso) return '—';
  const normalized = iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z';
  const dt = new Date(normalized);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

async function readJsonSafe<T>(res: Response): Promise<T & { error?: string }> {
  try {
    return (await res.json()) as T & { error?: string };
  } catch {
    return {} as T & { error?: string };
  }
}

export const FinancialControlTowerView: React.FC<FinancialControlTowerViewProps> = ({
  token,
  tenantId,
  companyId,
  companies,
  currency,
  isSuperAdmin,
  currentUserId,
  onNavigate,
}) => {
  const [subTab, setSubTab] = useState<SubTab>('overview');

  // Overview state
  const [overview, setOverview] = useState<ControlTowerOverview | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [scanBusy, setScanBusy] = useState(false);
  const [banner, setBanner] = useState<{ kind: 'success' | 'error' | 'info'; text: string } | null>(null);

  // Exception Center state
  const [exceptions, setExceptions] = useState<FinancialExceptionRow[]>([]);
  const [tenantUsers, setTenantUsers] = useState<TenantUserOption[]>([]);
  const [allowedTransitions, setAllowedTransitions] = useState<Record<ExceptionStatus, ExceptionStatus[]>>({
    DETECTED: ['CLASSIFIED'],
    CLASSIFIED: ['ASSIGNED'],
    ASSIGNED: ['UNDER_REVIEW'],
    UNDER_REVIEW: ['RESOLVED', 'ASSIGNED'],
    RESOLVED: ['VERIFIED', 'UNDER_REVIEW'],
    VERIFIED: ['CLOSED', 'UNDER_REVIEW'],
    CLOSED: [],
  });
  const [excLoading, setExcLoading] = useState(false);
  const [filterStatus, setFilterStatus] = useState<string>('');
  const [filterCategory, setFilterCategory] = useState<string>('');
  const [filterSeverity, setFilterSeverity] = useState<string>('');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createBusy, setCreateBusy] = useState(false);
  const [createForm, setCreateForm] = useState({
    companyId: companyId ?? '',
    category: 'CASH' as ExceptionCategory,
    severity: 'MEDIUM' as ExceptionSeverity,
    title: '',
    description: '',
    amountDecimal: '0.00',
    currencyCode: currency,
    dueDate: '',
    evidenceNotes: '',
  });

  // Transition drawer state
  const [activeException, setActiveException] = useState<FinancialExceptionRow | null>(null);
  const [exceptionEvents, setExceptionEvents] = useState<ExceptionEventRow[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [transitionBusy, setTransitionBusy] = useState(false);
  const [transitionForm, setTransitionForm] = useState({
    toStatus: '' as ExceptionStatus | '',
    ownerUserId: '',
    dueDate: '',
    severity: '' as ExceptionSeverity | '',
    note: '',
    evidenceRef: '',
    resolutionSummary: '',
    sodOverrideReason: '',
  });

  // Anomaly detection state
  const [anomalies, setAnomalies] = useState<AnomalySignal[]>([]);
  const [anomalyDisclaimer, setAnomalyDisclaimer] = useState(
    'Sinyal anomali statistik untuk tinjauan manusia — bukan indikasi kecurangan otomatis.'
  );
  const [anomalyAsOf, setAnomalyAsOf] = useState<string>('');
  const [anomalyLoading, setAnomalyLoading] = useState(false);
  const [escalatingFp, setEscalatingFp] = useState<string | null>(null);

  // Copilot state
  const [question, setQuestion] = useState('');
  const [copilotBusy, setCopilotBusy] = useState(false);
  const [copilotReply, setCopilotReply] = useState<CopilotReply | null>(null);
  const [copilotHistory, setCopilotHistory] = useState<CopilotHistoryRow[]>([]);
  const [showHistory, setShowHistory] = useState(false);

  const scopeQuery = useMemo(() => {
    const p = new URLSearchParams();
    p.set('tenantId', tenantId);
    if (companyId) p.set('companyId', companyId);
    p.set('currency', currency);
    return p.toString();
  }, [tenantId, companyId, currency]);

  const loadOverview = useCallback(async () => {
    if (!token || !tenantId) return;
    setOverviewLoading(true);
    try {
      const res = await authorizedFetch(`/api/control-tower/overview?${scopeQuery}`, token);
      const data = await readJsonSafe<ControlTowerOverview>(res);
      if (!res.ok) throw new Error(data.error || 'Gagal memuat Control Tower overview.');
      setOverview(data);
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : 'Gagal memuat data Control Tower.' });
    } finally {
      setOverviewLoading(false);
    }
  }, [token, tenantId, scopeQuery]);

  const loadExceptions = useCallback(async () => {
    if (!token || !tenantId) return;
    setExcLoading(true);
    try {
      const p = new URLSearchParams();
      p.set('tenantId', tenantId);
      if (companyId) p.set('companyId', companyId);
      if (filterStatus) p.set('status', filterStatus);
      if (filterCategory) p.set('category', filterCategory);
      if (filterSeverity) p.set('severity', filterSeverity);

      const res = await authorizedFetch(`/api/control-tower/exceptions?${p.toString()}`, token);
      const data = await readJsonSafe<{
        exceptions: FinancialExceptionRow[];
        users: TenantUserOption[];
        allowedTransitions: Record<ExceptionStatus, ExceptionStatus[]>;
      }>(res);
      if (!res.ok) throw new Error(data.error || 'Gagal memuat daftar exception.');
      setExceptions(data.exceptions ?? []);
      setTenantUsers(data.users ?? []);
      if (data.allowedTransitions) setAllowedTransitions(data.allowedTransitions);
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : 'Gagal memuat daftar exception.' });
    } finally {
      setExcLoading(false);
    }
  }, [token, tenantId, companyId, filterStatus, filterCategory, filterSeverity]);

  const loadAnomalies = useCallback(async () => {
    if (!token || !tenantId) return;
    setAnomalyLoading(true);
    try {
      const p = new URLSearchParams({ tenantId });
      if (companyId) p.set('companyId', companyId);
      const res = await authorizedFetch(`/api/control-tower/anomalies?${p.toString()}`, token);
      const data = await readJsonSafe<{
        asOf: string;
        disclaimer: string;
        signals: AnomalySignal[];
      }>(res);
      if (!res.ok) throw new Error(data.error || 'Gagal memuat hasil deteksi anomali.');
      setAnomalies(data.signals ?? []);
      if (data.disclaimer) setAnomalyDisclaimer(data.disclaimer);
      setAnomalyAsOf(data.asOf ?? '');
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : 'Gagal memuat anomali.' });
    } finally {
      setAnomalyLoading(false);
    }
  }, [token, tenantId, companyId]);

  const loadCopilotHistory = useCallback(async () => {
    if (!token || !tenantId) return;
    try {
      const p = new URLSearchParams({ tenantId });
      if (companyId) p.set('companyId', companyId);
      const res = await authorizedFetch(`/api/control-tower/copilot/history?${p.toString()}`, token);
      const data = await readJsonSafe<{ history: CopilotHistoryRow[] }>(res);
      if (res.ok) setCopilotHistory(data.history ?? []);
    } catch {
      // Non-blocking history fetch
    }
  }, [token, tenantId, companyId]);

  const openExceptionDrawer = useCallback(
    async (exc: FinancialExceptionRow) => {
      setActiveException(exc);
      const nextList = allowedTransitions[exc.status] ?? [];
      setTransitionForm({
        toStatus: nextList[0] ?? '',
        ownerUserId: exc.owner_user_id ?? '',
        dueDate: exc.due_date ?? '',
        severity: exc.severity,
        note: '',
        evidenceRef: '',
        resolutionSummary: exc.resolution_summary ?? '',
        sodOverrideReason: '',
      });
      setEventsLoading(true);
      try {
        const p = new URLSearchParams({ tenantId });
        if (companyId) p.set('companyId', companyId);
        const res = await authorizedFetch(`/api/control-tower/exceptions/${exc.id}/events?${p.toString()}`, token);
        const data = await readJsonSafe<{ events: ExceptionEventRow[] }>(res);
        setExceptionEvents(res.ok ? data.events ?? [] : []);
      } catch {
        setExceptionEvents([]);
      } finally {
        setEventsLoading(false);
      }
    },
    [allowedTransitions, tenantId, companyId, token]
  );

  // Sync default companyId/currency when global filter changes
  useEffect(() => {
    setCreateForm((prev) => ({
      ...prev,
      companyId: companyId ?? '',
      currencyCode: currency,
    }));
  }, [companyId, currency]);

  // Initial & tab-driven loading
  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (subTab === 'exceptions') void loadExceptions();
    if (subTab === 'anomalies') void loadAnomalies();
    if (subTab === 'copilot') void loadCopilotHistory();
  }, [subTab, loadExceptions, loadAnomalies, loadCopilotHistory]);

  // Escape key closes drawer or modal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeException) setActiveException(null);
        else if (showCreateForm) setShowCreateForm(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeException, showCreateForm]);

  const handleRunScan = async () => {
    setScanBusy(true);
    setBanner(null);
    try {
      const res = await authorizedFetch(`/api/control-tower/scan?${scopeQuery}`, token, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenantId, companyId }),
      });
      const data = await readJsonSafe<{
        createdCount: number;
        skippedDuplicates: number;
        totalSignalsEvaluated: number;
      }>(res);
      if (!res.ok) throw new Error(data.error || 'Gagal memindai exception otomatis.');
      setBanner({
        kind: 'success',
        text: `Pemindaian selesai: ${data.createdCount} exception baru dicatat, ${data.skippedDuplicates} sinyal sudah aktif sebelumnya (${data.totalSignalsEvaluated} sinyal dievaluasi).`,
      });
      await loadOverview();
      if (subTab === 'exceptions') await loadExceptions();
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : 'Gagal menjalankan scan.' });
    } finally {
      setScanBusy(false);
    }
  };

  const handleCreateException = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createForm.title.trim().length < 3) {
      setBanner({ kind: 'error', text: 'Judul exception minimal 3 karakter.' });
      return;
    }
    setCreateBusy(true);
    setBanner(null);
    try {
      const res = await authorizedFetch(`/api/control-tower/exceptions?tenantId=${encodeURIComponent(tenantId)}`, token, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId,
          companyId: createForm.companyId || null,
          category: createForm.category,
          severity: createForm.severity,
          title: createForm.title.trim(),
          description: createForm.description.trim(),
          amountDecimal: createForm.amountDecimal.trim() || '0.00',
          currencyCode: createForm.currencyCode,
          dueDate: createForm.dueDate || null,
          evidenceNotes: createForm.evidenceNotes.trim(),
        }),
      });
      const data = await readJsonSafe<{ exceptionCode: string }>(res);
      if (!res.ok) throw new Error(data.error || 'Gagal mencatat exception manual.');
      setBanner({ kind: 'success', text: `Exception ${data.exceptionCode} berhasil dicatat pada tahap DETECTED.` });
      setShowCreateForm(false);
      setCreateForm({
        companyId: companyId ?? '',
        category: 'CASH',
        severity: 'MEDIUM',
        title: '',
        description: '',
        amountDecimal: '0.00',
        currencyCode: currency,
        dueDate: '',
        evidenceNotes: '',
      });
      await Promise.all([loadExceptions(), loadOverview()]);
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : 'Gagal membuat exception.' });
    } finally {
      setCreateBusy(false);
    }
  };

  const isSelfVerifyBlocked =
    Boolean(activeException) &&
    transitionForm.toStatus === 'VERIFIED' &&
    Boolean(activeException?.resolved_by) &&
    activeException?.resolved_by === currentUserId;

  const handleTransition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeException || !transitionForm.toStatus) return;
    if (transitionForm.note.trim().length < 2) {
      setBanner({ kind: 'error', text: 'Catatan transisi minimal 2 karakter.' });
      return;
    }
    setTransitionBusy(true);
    setBanner(null);
    try {
      const res = await authorizedFetch(
        `/api/control-tower/exceptions/${activeException.id}/transition?tenantId=${encodeURIComponent(tenantId)}`,
        token,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tenantId,
            toStatus: transitionForm.toStatus,
            severity: transitionForm.severity || undefined,
            ownerUserId: transitionForm.ownerUserId || null,
            dueDate: transitionForm.dueDate || null,
            note: transitionForm.note.trim(),
            evidenceRef: transitionForm.evidenceRef.trim(),
            resolutionSummary: transitionForm.resolutionSummary.trim() || undefined,
            sodOverrideReason: transitionForm.sodOverrideReason.trim(),
          }),
        }
      );
      const data = await readJsonSafe<{ fromStatus: string; toStatus: string }>(res);
      if (!res.ok) throw new Error(data.error || 'Transisi status exception ditolak.');

      setBanner({
        kind: 'success',
        text: `${activeException.exception_code} berpindah dari ${data.fromStatus} ke ${data.toStatus}.`,
      });
      await Promise.all([loadExceptions(), loadOverview()]);
      // Refresh active drawer with updated row
      const p = new URLSearchParams({ tenantId });
      if (companyId) p.set('companyId', companyId);
      const listRes = await authorizedFetch(`/api/control-tower/exceptions?${p.toString()}`, token);
      const listData = await readJsonSafe<{ exceptions: FinancialExceptionRow[] }>(listRes);
      const updated = (listData.exceptions ?? []).find((r) => r.id === activeException.id);
      if (updated) {
        await openExceptionDrawer(updated);
      } else {
        setActiveException(null);
      }
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : 'Gagal memperbarui status exception.' });
    } finally {
      setTransitionBusy(false);
    }
  };

  const handleEscalateAnomaly = async (signal: AnomalySignal) => {
    setEscalatingFp(signal.fingerprint);
    setBanner(null);
    try {
      const res = await authorizedFetch(
        `/api/control-tower/anomalies/escalate?tenantId=${encodeURIComponent(tenantId)}`,
        token,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tenantId,
            fingerprint: signal.fingerprint,
            companyId: signal.companyId,
            category: signal.category,
            severity: signal.severity,
            title: signal.title,
            explanation: signal.explanation,
            signalMetric: signal.signalMetric,
            amountDecimal: signal.amountDecimal,
            currencyCode: signal.currencyCode,
            sourceEntity: signal.sourceEntity,
            sourceRecordId: signal.sourceRecordId,
          }),
        }
      );
      const data = await readJsonSafe<{ exceptionCode: string; created: boolean }>(res);
      if (!res.ok) throw new Error(data.error || 'Gagal mengeskalasi sinyal anomali.');
      setAnomalies((prev) =>
        prev.map((a) => (a.fingerprint === signal.fingerprint ? { ...a, alreadyEscalated: true } : a))
      );
      setBanner({
        kind: data.created ? 'success' : 'info',
        text: data.created
          ? `Sinyal dieskalasi ke Exception Center dengan kode ${data.exceptionCode}.`
          : `Sinyal ini sudah tercatat sebelumnya pada ${data.exceptionCode}.`,
      });
      await loadOverview();
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : 'Gagal mengeskalasi anomali.' });
    } finally {
      setEscalatingFp(null);
    }
  };

  const submitCopilotQuery = async (rawQuestion: string) => {
    const q = rawQuestion.trim();
    if (q.length < 3) {
      setBanner({ kind: 'error', text: 'Masukkan pertanyaan minimal 3 karakter.' });
      return;
    }
    setQuestion(q);
    setCopilotBusy(true);
    setBanner(null);
    try {
      const res = await authorizedFetch(`/api/control-tower/copilot/query?${scopeQuery}`, token, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenantId, companyId, question: q, currency }),
      });
      const data = await readJsonSafe<CopilotReply>(res);
      if (!res.ok) throw new Error(data.error || 'Gagal memproses pertanyaan Copilot.');
      setCopilotReply(data);
      void loadCopilotHistory();
    } catch (err) {
      setBanner({ kind: 'error', text: err instanceof Error ? err.message : 'Gagal menjalankan AI Copilot.' });
    } finally {
      setCopilotBusy(false);
    }
  };

  const jumpToExceptionStage = (stage: ExceptionStatus) => {
    setFilterStatus(stage);
    setSubTab('exceptions');
  };

  const handlePanelOpen = (panel: MonitoringPanel) => {
    if (panel.id === 'exceptions' || panel.id === 'exception-center' || panel.targetTab === 'control-tower') {
      setFilterStatus('');
      setSubTab('exceptions');
      return;
    }
    onNavigate(panel.targetTab);
  };

  const validNextTransitions = activeException ? allowedTransitions[activeException.status] ?? [] : [];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#DCE3EC] bg-white p-5 dark:border-[#293544] dark:bg-[#151D27] lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-[#0F3D5E] dark:text-teal-400">
            <Radar className="h-4 w-4" />
            <span>Enterprise Command · Modul 10 &amp; 11</span>
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Financial Control Tower &amp; AI Treasury Copilot
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            10 panel pemantauan operasional langsung, siklus hidup exception 7 tahap dengan Segregation of Duties, deteksi anomali statistik, dan Copilot terverifikasi data CTMS.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void loadOverview();
              if (subTab === 'exceptions') void loadExceptions();
              if (subTab === 'anomalies') void loadAnomalies();
              if (subTab === 'copilot') void loadCopilotHistory();
            }}
            disabled={overviewLoading || excLoading || anomalyLoading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-[#293544] dark:bg-[#1A2431] dark:text-slate-200 dark:hover:bg-[#223041]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${overviewLoading ? 'animate-spin' : ''}`} />
            Muat Ulang
          </button>
          <button
            type="button"
            onClick={() => void handleRunScan()}
            disabled={scanBusy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F3D5E] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0B2E48] disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
          >
            <Activity className={`h-3.5 w-3.5 ${scanBusy ? 'animate-spin' : ''}`} />
            {scanBusy ? 'Memindai...' : 'Pindai Exception Otomatis'}
          </button>
        </div>
      </div>

      {/* Inline Feedback Banner */}
      {banner && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${
            banner.kind === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200'
              : banner.kind === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
                : 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-200'
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            aria-label="Tutup notifikasi"
            onClick={() => setBanner(null)}
            className="shrink-0 opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 border-b border-[#DCE3EC] dark:border-[#293544]">
        {(
          [
            { id: 'overview', label: '10 Panel Monitoring', icon: Radar },
            {
              id: 'exceptions',
              label: `Exception Center${overview ? ` (${overview.totals.openExceptions})` : ''}`,
              icon: ShieldAlert,
            },
            { id: 'anomalies', label: 'Deteksi Anomali', icon: AlertTriangle },
            { id: 'copilot', label: 'AI Treasury Copilot', icon: Sparkles },
          ] as Array<{ id: SubTab; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`-mb-px inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
                active
                  ? 'border-[#0F3D5E] text-[#0F3D5E] dark:border-teal-400 dark:text-teal-300'
                  : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: 10-PANEL MONITORING */}
      {subTab === 'overview' && (
        <div className="space-y-5">
          {/* Top KPI Strip */}
          {overview && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Kas Tersedia</div>
                <div className="mt-1 text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {formatCurrencyDisplay(overview.totals.availableCashDecimal, overview.reportingCurrency)}
                </div>
                <div className="mt-1 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  Total {formatCurrencyDisplay(overview.totals.totalCashDecimal, overview.reportingCurrency)} · {overview.entityCount} entitas
                </div>
              </div>
              <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Kewajiban AP Terbuka</div>
                <div className="mt-1 text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {formatCurrencyDisplay(overview.totals.apOpenDecimal, overview.reportingCurrency)}
                </div>
                <div className="mt-1 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  Overdue {formatCurrencyDisplay(overview.totals.apOverdueDecimal, overview.reportingCurrency)}
                </div>
              </div>
              <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Piutang AR Terbuka</div>
                <div className="mt-1 text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {formatCurrencyDisplay(overview.totals.arOpenDecimal, overview.reportingCurrency)}
                </div>
                <div className="mt-1 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  Overdue {formatCurrencyDisplay(overview.totals.arOverdueDecimal, overview.reportingCurrency)}
                </div>
              </div>
              <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Exception &amp; Persetujuan</div>
                <div className="mt-1 text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {overview.totals.openExceptions} terbuka
                </div>
                <div className="mt-1 text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  {overview.totals.pendingApprovals} menunggu approval · {overview.totals.unmatchedReconItems} belum cocok
                </div>
              </div>
            </div>
          )}

          {/* 7-Stage Unified Exception Lifecycle Bar */}
          {overview && (
            <div className="rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Siklus Hidup Exception (7 Tahap Terstandar)
                </div>
                <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <Clock className="h-3.5 w-3.5" />
                  <span>Pembaruan data: {formatDateTimeId(overview.asOf)}</span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                {STAGES.map((st, idx) => {
                  const count = overview.stageCounts?.[st.key] ?? 0;
                  return (
                    <button
                      key={st.key}
                      type="button"
                      onClick={() => jumpToExceptionStage(st.key)}
                      className="flex flex-col items-start rounded-lg border border-[#E5EAF1] bg-slate-50/70 p-3 text-left transition-colors hover:border-[#0F3D5E]/40 hover:bg-slate-100/70 dark:border-[#293544] dark:bg-[#101720] dark:hover:border-teal-500/40"
                    >
                      <div className="flex w-full items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        <span className="truncate">{st.label}</span>
                        {idx < STAGES.length - 1 && <ArrowRight className="hidden h-3 w-3 shrink-0 opacity-40 lg:inline" />}
                      </div>
                      <div className={`mt-1.5 text-xl font-semibold tabular-nums ${count > 0 ? stageTone(st.key) : 'text-slate-400 dark:text-slate-500'}`}>
                        {count}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 10 Live Monitoring Panels Grid */}
          {overviewLoading && !overview ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
              {Array.from({ length: 10 }).map((_, i) => (
                <div key={i} className="h-36 rounded-xl border border-[#DCE3EC] bg-white dark:border-[#293544] dark:bg-[#151D27]" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
              {(overview?.panels ?? []).map((panel) => (
                <div
                  key={panel.id}
                  className="flex flex-col justify-between rounded-xl border border-[#DCE3EC] bg-white p-4 transition-colors hover:border-[#0F3D5E]/40 dark:border-[#293544] dark:bg-[#151D27] dark:hover:border-teal-500/40"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-xs font-semibold leading-snug text-slate-800 dark:text-slate-100">
                        {panel.title}
                      </h3>
                      <span className={`shrink-0 text-[11px] font-semibold ${panelStatusTone(panel.status)}`}>
                        {panelStatusLabel(panel.status)}
                      </span>
                    </div>
                    <div className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">{panel.primaryLabel}</div>
                    <div className="mt-0.5 text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {panel.primaryValue}
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {panel.secondaryText}
                    </p>
                  </div>
                  <div className="mt-3 border-t border-[#EDF1F7] pt-2.5 dark:border-[#243040]">
                    <button
                      type="button"
                      onClick={() => handlePanelOpen(panel)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#0F3D5E] hover:underline dark:text-teal-400"
                    >
                      Buka
                      <ExternalLink className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: EXCEPTION CENTER (7-STAGE LIFECYCLE) */}
      {subTab === 'exceptions' && (
        <div className="space-y-4">
          {/* Toolbar & Filters */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DCE3EC] bg-white p-4 dark:border-[#293544] dark:bg-[#151D27]">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter tahap exception"
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="rounded-lg border border-[#DCE3EC] bg-white px-3 py-1.5 text-xs text-slate-700 dark:border-[#293544] dark:bg-[#101720] dark:text-slate-200"
              >
                <option value="">Semua Tahap (7)</option>
                {STAGES.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter kategori exception"
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                className="rounded-lg border border-[#DCE3EC] bg-white px-3 py-1.5 text-xs text-slate-700 dark:border-[#293544] dark:bg-[#101720] dark:text-slate-200"
              >
                <option value="">Semua Kategori</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter severitas exception"
                value={filterSeverity}
                onChange={(e) => setFilterSeverity(e.target.value)}
                className="rounded-lg border border-[#DCE3EC] bg-white px-3 py-1.5 text-xs text-slate-700 dark:border-[#293544] dark:bg-[#101720] dark:text-slate-200"
              >
                <option value="">Semua Severitas</option>
                {SEVERITIES.map((sv) => (
                  <option key={sv} value={sv}>
                    {sv}
                  </option>
                ))}
              </select>
              {(filterStatus || filterCategory || filterSeverity) && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterStatus('');
                    setFilterCategory('');
                    setFilterSeverity('');
                  }}
                  className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                >
                  Reset filter
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F3D5E] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0B2E48] dark:bg-teal-600 dark:hover:bg-teal-500"
            >
              <Plus className="h-3.5 w-3.5" />
              Catat Exception Manual
            </button>
          </div>

          {/* Inline Create Manual Exception Form */}
          {showCreateForm && (
            <form
              onSubmit={handleCreateException}
              className="space-y-3 rounded-xl border border-[#0F3D5E]/30 bg-white p-5 dark:border-teal-500/40 dark:bg-[#151D27]"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Catat Exception Operasional Baru (Tahap Awal: DETECTED)
                </h3>
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  aria-label="Tutup form"
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
                <div className="md:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Judul Exception *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={180}
                    value={createForm.title}
                    onChange={(e) => setCreateForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="Contoh: Selisih transfer kliring rekening Mandiri"
                    className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#293544] dark:bg-[#101720] dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Entitas
                  </label>
                  <select
                    value={createForm.companyId}
                    onChange={(e) => setCreateForm((p) => ({ ...p, companyId: e.target.value }))}
                    className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#293544] dark:bg-[#101720] dark:text-slate-100"
                  >
                    <option value="">Grup / Lintas Entitas</option>
                    {companies.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Jatuh Tempo Tindak Lanjut
                  </label>
                  <input
                    type="date"
                    value={createForm.dueDate}
                    onChange={(e) => setCreateForm((p) => ({ ...p, dueDate: e.target.value }))}
                    className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#293544] dark:bg-[#101720] dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Kategori
                  </label>
                  <select
                    value={createForm.category}
                    onChange={(e) => setCreateForm((p) => ({ ...p, category: e.target.value as ExceptionCategory }))}
                    className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#293544] dark:bg-[#101720] dark:text-slate-100"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Severitas
                  </label>
                  <select
                    value={createForm.severity}
                    onChange={(e) => setCreateForm((p) => ({ ...p, severity: e.target.value as ExceptionSeverity }))}
                    className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#293544] dark:bg-[#101720] dark:text-slate-100"
                  >
                    {SEVERITIES.map((sv) => (
                      <option key={sv} value={sv}>
                        {sv}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Nominal (Desimal)
                  </label>
                  <input
                    type="text"
                    value={createForm.amountDecimal}
                    onChange={(e) => setCreateForm((p) => ({ ...p, amountDecimal: e.target.value }))}
                    placeholder="1500000.00"
                    className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-sm tabular-nums text-slate-900 dark:border-[#293544] dark:bg-[#101720] dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Mata Uang
                  </label>
                  <select
                    value={createForm.currencyCode}
                    onChange={(e) => setCreateForm((p) => ({ ...p, currencyCode: e.target.value as CurrencyCode }))}
                    className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#293544] dark:bg-[#101720] dark:text-slate-100"
                  >
                    {(['IDR', 'USD', 'SGD', 'EUR', 'JPY', 'GBP', 'AUD', 'CNY'] as CurrencyCode[]).map((cur) => (
                      <option key={cur} value={cur}>
                        {cur}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Deskripsi &amp; Konteks
                  </label>
                  <textarea
                    rows={2}
                    value={createForm.description}
                    onChange={(e) => setCreateForm((p) => ({ ...p, description: e.target.value }))}
                    placeholder="Jelaskan temuan, nomor bukti, atau dampak kas..."
                    className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#293544] dark:bg-[#101720] dark:text-slate-100"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Referensi Bukti Awal
                  </label>
                  <textarea
                    rows={2}
                    value={createForm.evidenceNotes}
                    onChange={(e) => setCreateForm((p) => ({ ...p, evidenceNotes: e.target.value }))}
                    placeholder="Nomor rekening koran, ID batch pembayaran, atau tautan tiket internal"
                    className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#293544] dark:bg-[#101720] dark:text-slate-100"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#293544] dark:text-slate-200 dark:hover:bg-[#1E2A38]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={createBusy}
                  className="rounded-lg bg-[#0F3D5E] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#0B2E48] disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
                >
                  {createBusy ? 'Menyimpan...' : 'Simpan Exception'}
                </button>
              </div>
            </form>
          )}

          {/* Exceptions Table */}
          <div className="overflow-x-auto rounded-xl border border-[#DCE3EC] bg-white dark:border-[#293544] dark:bg-[#151D27]">
            <table className="w-full min-w-[920px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#DCE3EC] bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-[#293544] dark:bg-[#101720] dark:text-slate-400">
                  <th className="px-4 py-3">Kode</th>
                  <th className="px-4 py-3">Judul &amp; Kategori</th>
                  <th className="px-4 py-3">Entitas</th>
                  <th className="px-4 py-3 text-right">Nominal</th>
                  <th className="px-4 py-3">Penanggung Jawab</th>
                  <th className="px-4 py-3">Jatuh Tempo</th>
                  <th className="px-4 py-3">Severitas</th>
                  <th className="px-4 py-3">Tahap</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF1F7] dark:divide-[#243040]">
                {excLoading ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                      Memuat daftar exception...
                    </td>
                  </tr>
                ) : exceptions.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-10 text-center text-slate-500 dark:text-slate-400">
                      Tidak ada exception untuk filter saat ini. Klik <strong>Pindai Exception Otomatis</strong> untuk mendeteksi isu operasional atau catat manual.
                    </td>
                  </tr>
                ) : (
                  exceptions.map((row) => (
                    <tr
                      key={row.id}
                      onClick={() => void openExceptionDrawer(row)}
                      className="cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-[#1A2431]"
                    >
                      <td className="px-4 py-3 font-mono text-[11px] font-medium text-slate-700 dark:text-slate-300">
                        {row.exception_code}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{row.title}</div>
                        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {row.category} · {row.detected_by}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {row.company_name || 'Grup / Lintas Entitas'}
                      </td>
                      <td className="px-4 py-3 text-right font-medium tabular-nums text-slate-900 dark:text-slate-100">
                        {formatCurrencyDisplay(row.amount_decimal, row.currency_code)}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {row.owner_name || <span className="text-slate-400">Belum ditetapkan</span>}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-slate-600 dark:text-slate-300">
                        {row.due_date || '—'}
                      </td>
                      <td className={`px-4 py-3 ${severityTone(row.severity)}`}>{row.severity}</td>
                      <td className={`px-4 py-3 ${stageTone(row.status)}`}>{row.status}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void openExceptionDrawer(row);
                          }}
                          className="font-medium text-[#0F3D5E] hover:underline dark:text-teal-400"
                        >
                          Kelola
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: EXPLAINABLE ANOMALY DETECTION */}
      {subTab === 'anomalies' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
              <div>
                <div className="font-semibold">Pernyataan Non-Akusatif (Deteksi Statistik)</div>
                <p className="mt-0.5 opacity-90">{anomalyDisclaimer}</p>
              </div>
            </div>
            {anomalyAsOf && (
              <div className="shrink-0 text-[11px] opacity-80">Dipindai: {formatDateTimeId(anomalyAsOf)}</div>
            )}
          </div>

          <div className="rounded-xl border border-[#DCE3EC] bg-white dark:border-[#293544] dark:bg-[#151D27]">
            {anomalyLoading ? (
              <div className="px-5 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                Mengevaluasi 6 aturan anomali statistik pada data transaksi &amp; rekonsiliasi...
              </div>
            ) : anomalies.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-5 py-12 text-center">
                <CheckCircle2 className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Tidak ada sinyal anomali statistik pada cakupan saat ini
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Seluruh transaksi, invoice pemasok, dan rekonsiliasi berada dalam batas normal 6 aturan deteksi.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#EDF1F7] dark:divide-[#243040]">
                {anomalies.map((sig) => (
                  <div
                    key={sig.id}
                    className="flex flex-col gap-3 p-4 lg:flex-row lg:items-start lg:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                        <span className={severityTone(sig.severity)}>{sig.severity}</span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono text-slate-600 dark:text-slate-300">{sig.ruleCode}</span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-600 dark:text-slate-400">{sig.companyName}</span>
                        <span className="text-slate-400">·</span>
                        <span className="tabular-nums text-slate-500 dark:text-slate-400">{sig.detectedDate}</span>
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{sig.title}</h3>
                      <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">{sig.explanation}</p>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Metrik sinyal: <strong className="font-medium text-slate-700 dark:text-slate-200">{sig.signalMetric}</strong> · Sumber: {sig.sourceEntity}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-row items-center justify-between gap-4 lg:flex-col lg:items-end">
                      <div className="text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatCurrencyDisplay(sig.amountDecimal, sig.currencyCode)}
                      </div>
                      {sig.alreadyEscalated ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Tereskalasi
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={escalatingFp === sig.fingerprint}
                          onClick={() => void handleEscalateAnomaly(sig)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#0F3D5E] px-3 py-1.5 text-xs font-medium text-[#0F3D5E] hover:bg-[#0F3D5E] hover:text-white disabled:opacity-60 dark:border-teal-500 dark:text-teal-300 dark:hover:bg-teal-600 dark:hover:text-white"
                        >
                          <ShieldAlert className="h-3.5 w-3.5" />
                          {escalatingFp === sig.fingerprint ? 'Mengeskalasi...' : 'Eskalasi ke Exception'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: GOVERNED AI TREASURY COPILOT */}
      {subTab === 'copilot' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#DCE3EC] bg-white p-5 dark:border-[#293544] dark:bg-[#151D27]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  AI Treasury Copilot (Terisolasi Tenant &amp; Terverifikasi Database)
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Setiap jawaban dihitung langsung dari tabel operasional CTMS dengan presisi Decimal dan dicatat ke jejak audit.
                </p>
              </div>
              <span
                className={`text-xs font-medium ${
                  overview?.aiStatus.configured
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {overview?.aiStatus.configured
                  ? `Narasi AI aktif · ${overview.aiStatus.model || 'Gemini'}`
                  : 'Mode Deterministik Terverifikasi'}
              </span>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitCopilotQuery(question);
              }}
              className="mt-4 flex flex-col gap-2 sm:flex-row"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  maxLength={1000}
                  placeholder="Tanyakan posisi kas, entitas likuiditas terendah, AP jatuh tempo, piutang overdue, atau debt covenant..."
                  className="w-full rounded-lg border border-[#DCE3EC] bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0F3D5E] focus:outline-none dark:border-[#293544] dark:bg-[#101720] dark:text-slate-100 dark:focus:border-teal-400"
                />
              </div>
              <button
                type="submit"
                disabled={copilotBusy}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F3D5E] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#0B2E48] disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                <Send className="h-4 w-4" />
                {copilotBusy ? 'Memproses...' : 'Tanya'}
              </button>
            </form>

            {/* 8 Quick Prompts (Module 10.1) */}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {COPILOT_QUICK_PROMPTS.map((qp) => (
                <button
                  key={qp.label}
                  type="button"
                  disabled={copilotBusy}
                  onClick={() => void submitCopilotQuery(qp.question)}
                  className="rounded-md border border-[#DCE3EC] bg-slate-50 px-2.5 py-1 text-xs text-slate-700 transition-colors hover:border-[#0F3D5E]/40 hover:bg-slate-100 disabled:opacity-50 dark:border-[#293544] dark:bg-[#101720] dark:text-slate-300 dark:hover:border-teal-500/40"
                >
                  {qp.label}
                </button>
              ))}
            </div>
          </div>

          {/* Copilot Structured Answer */}
          {copilotReply && (
            <div className="space-y-4 rounded-xl border border-[#DCE3EC] bg-white p-5 dark:border-[#293544] dark:bg-[#151D27]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EDF1F7] pb-3 text-xs dark:border-[#243040]">
                <div className="font-medium text-[#0F3D5E] dark:text-teal-400">{copilotReply.aiGeneratedLabel}</div>
                <div className="text-slate-500 dark:text-slate-400">
                  {copilotReply.intent} · Confidence {copilotReply.confidence} · {formatDateTimeId(copilotReply.generatedAt)}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Pertanyaan: &ldquo;{copilotReply.question}&rdquo;
                </div>
                <p className="text-sm leading-relaxed text-slate-900 dark:text-slate-100">
                  {copilotReply.answerSummary}
                </p>
                {copilotReply.aiCommentary && (
                  <div className="rounded-lg border border-teal-200/70 bg-teal-50/50 p-3 text-xs leading-relaxed text-slate-800 dark:border-teal-900/60 dark:bg-teal-950/30 dark:text-slate-200">
                    <div className="mb-1 font-semibold text-teal-800 dark:text-teal-300">
                      Komentar Eksekutif AI ({copilotReply.modelId})
                    </div>
                    {copilotReply.aiCommentary}
                  </div>
                )}
              </div>

              {copilotReply.highlights.length > 0 && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {copilotReply.highlights.map((h) => (
                    <div
                      key={h.label}
                      className="rounded-lg border border-[#E5EAF1] bg-slate-50/70 p-3 dark:border-[#293544] dark:bg-[#101720]"
                    >
                      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{h.label}</div>
                      <div className="mt-1 text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {h.value}
                      </div>
                      {h.note && <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{h.note}</div>}
                    </div>
                  ))}
                </div>
              )}

              {copilotReply.rows.length > 0 && (
                <div className="overflow-x-auto rounded-lg border border-[#E5EAF1] dark:border-[#293544]">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E5EAF1] bg-slate-50 text-[11px] font-semibold text-slate-600 dark:border-[#293544] dark:bg-[#101720] dark:text-slate-300">
                        {Object.keys(copilotReply.rows[0]).map((col) => (
                          <th key={col} className="px-3 py-2">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EDF1F7] dark:divide-[#243040]">
                      {copilotReply.rows.map((r, idx) => (
                        <tr key={idx}>
                          {Object.entries(r).map(([k, v]) => (
                            <td key={k} className="px-3 py-2 tabular-nums text-slate-700 dark:text-slate-200">
                              {v}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EDF1F7] pt-3 text-[11px] text-slate-500 dark:border-[#243040] dark:text-slate-400">
                <div>
                  Sumber tabel: <span className="font-mono text-slate-700 dark:text-slate-300">{copilotReply.sources.join(', ')}</span>
                </div>
                <div>{copilotReply.limitations}</div>
              </div>
            </div>
          )}

          {/* Collapsible Tenant-Isolated Query Audit History */}
          <div className="rounded-xl border border-[#DCE3EC] bg-white dark:border-[#293544] dark:bg-[#151D27]">
            <button
              type="button"
              onClick={() => setShowHistory((v) => !v)}
              className="flex w-full items-center justify-between px-5 py-3 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-[#1A2431]"
            >
              <span className="inline-flex items-center gap-2">
                <History className="h-4 w-4 text-slate-500" />
                Riwayat Audit Pertanyaan Copilot ({copilotHistory.length})
              </span>
              {showHistory ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            {showHistory && (
              <div className="divide-y divide-[#EDF1F7] border-t border-[#EDF1F7] dark:divide-[#243040] dark:border-[#243040]">
                {copilotHistory.length === 0 ? (
                  <div className="px-5 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    Belum ada riwayat pertanyaan pada tenant ini.
                  </div>
                ) : (
                  copilotHistory.map((h) => (
                    <div key={h.id} className="flex flex-col gap-1 px-5 py-3 text-xs sm:flex-row sm:items-center sm:justify-between">
                      <div className="space-y-0.5">
                        <button
                          type="button"
                          onClick={() => void submitCopilotQuery(h.question)}
                          className="text-left font-medium text-[#0F3D5E] hover:underline dark:text-teal-400"
                        >
                          {h.question}
                        </button>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {h.user_email} · {h.intent_code} · {h.answer_mode} · {formatDateTimeId(h.created_at)}
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {h.confidence}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* EXCEPTION TRANSITION & APPEND-ONLY HISTORY DRAWER */}
      {activeException && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/40"
          role="dialog"
          aria-modal="true"
          aria-label={`Detail exception ${activeException.exception_code}`}
          onClick={() => setActiveException(null)}
        >
          <div
            className="flex h-full w-full max-w-xl flex-col overflow-y-auto border-l border-[#DCE3EC] bg-white p-6 dark:border-[#293544] dark:bg-[#151D27]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#EDF1F7] pb-4 dark:border-[#243040]">
              <div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                    {activeException.exception_code}
                  </span>
                  <span className="text-slate-400">·</span>
                  <span className={severityTone(activeException.severity)}>{activeException.severity}</span>
                  <span className="text-slate-400">·</span>
                  <span className={stageTone(activeException.status)}>{activeException.status}</span>
                </div>
                <h2 className="mt-1 text-base font-semibold text-slate-900 dark:text-slate-100">
                  {activeException.title}
                </h2>
                <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {activeException.company_name || 'Grup / Lintas Entitas'} · {activeException.category} ·{' '}
                  <span className="font-medium tabular-nums text-slate-800 dark:text-slate-200">
                    {formatCurrencyDisplay(activeException.amount_decimal, activeException.currency_code)}
                  </span>
                </div>
              </div>
              <button
                type="button"
                aria-label="Tutup panel"
                onClick={() => setActiveException(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#1E2A38] dark:hover:text-slate-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Metadata Details */}
            <div className="mt-4 space-y-2 rounded-lg border border-[#E5EAF1] bg-slate-50/70 p-3.5 text-xs dark:border-[#293544] dark:bg-[#101720]">
              {activeException.description && (
                <p className="leading-relaxed text-slate-700 dark:text-slate-300">{activeException.description}</p>
              )}
              <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                <div>
                  Owner: <strong className="text-slate-700 dark:text-slate-200">{activeException.owner_name || 'Belum ditetapkan'}</strong>
                </div>
                <div>
                  Jatuh tempo: <strong className="tabular-nums text-slate-700 dark:text-slate-200">{activeException.due_date || '—'}</strong>
                </div>
                <div>
                  Sumber: <strong className="text-slate-700 dark:text-slate-200">{activeException.source_entity || 'Manual'}</strong>
                </div>
                <div>
                  Dibuat: <strong className="tabular-nums text-slate-700 dark:text-slate-200">{formatDateTimeId(activeException.created_at)}</strong>
                </div>
              </div>
              {activeException.evidence_notes && (
                <div className="border-t border-[#E5EAF1] pt-2 text-[11px] text-slate-600 dark:border-[#243040] dark:text-slate-300">
                  <strong>Bukti:</strong> {activeException.evidence_notes}
                </div>
              )}
              {activeException.resolution_summary && (
                <div className="border-t border-[#E5EAF1] pt-2 text-[11px] text-slate-600 dark:border-[#243040] dark:text-slate-300">
                  <strong>Ringkasan Penyelesaian:</strong> {activeException.resolution_summary}
                </div>
              )}
            </div>

            {/* Transition Form */}
            {validNextTransitions.length > 0 ? (
              <form onSubmit={handleTransition} className="mt-5 space-y-3 border-b border-[#EDF1F7] pb-5 dark:border-[#243040]">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Transisi Tahap Berikutnya
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Status Tujuan *
                    </label>
                    <select
                      required
                      value={transitionForm.toStatus}
                      onChange={(e) =>
                        setTransitionForm((p) => ({ ...p, toStatus: e.target.value as ExceptionStatus }))
                      }
                      className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#293544] dark:bg-[#101720] dark:text-slate-100"
                    >
                      {validNextTransitions.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Severitas
                    </label>
                    <select
                      value={transitionForm.severity}
                      onChange={(e) =>
                        setTransitionForm((p) => ({ ...p, severity: e.target.value as ExceptionSeverity }))
                      }
                      className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#293544] dark:bg-[#101720] dark:text-slate-100"
                    >
                      {SEVERITIES.map((sv) => (
                        <option key={sv} value={sv}>
                          {sv}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Penanggung Jawab {transitionForm.toStatus === 'ASSIGNED' ? '*' : ''}
                    </label>
                    <select
                      required={transitionForm.toStatus === 'ASSIGNED' && !activeException.owner_name}
                      value={transitionForm.ownerUserId}
                      onChange={(e) => setTransitionForm((p) => ({ ...p, ownerUserId: e.target.value }))}
                      className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#293544] dark:bg-[#101720] dark:text-slate-100"
                    >
                      <option value="">-- Pertahankan / Pilih User --</option>
                      {tenantUsers.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.full_name} ({u.role_code})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Target Selesai
                    </label>
                    <input
                      type="date"
                      value={transitionForm.dueDate}
                      onChange={(e) => setTransitionForm((p) => ({ ...p, dueDate: e.target.value }))}
                      className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#293544] dark:bg-[#101720] dark:text-slate-100"
                    />
                  </div>
                </div>

                {transitionForm.toStatus === 'RESOLVED' && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Ringkasan Penyelesaian *
                    </label>
                    <textarea
                      rows={2}
                      required
                      value={transitionForm.resolutionSummary}
                      onChange={(e) => setTransitionForm((p) => ({ ...p, resolutionSummary: e.target.value }))}
                      placeholder="Uraikan akar masalah dan tindakan korektif yang telah dilakukan..."
                      className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#293544] dark:bg-[#101720] dark:text-slate-100"
                    />
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Catatan Audit *
                  </label>
                  <textarea
                    rows={2}
                    required
                    minLength={2}
                    value={transitionForm.note}
                    onChange={(e) => setTransitionForm((p) => ({ ...p, note: e.target.value }))}
                    placeholder="Catat alasan transisi tahap (tersimpan permanen / append-only)..."
                    className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#293544] dark:bg-[#101720] dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Referensi Bukti (Opsional)
                  </label>
                  <input
                    type="text"
                    value={transitionForm.evidenceRef}
                    onChange={(e) => setTransitionForm((p) => ({ ...p, evidenceRef: e.target.value }))}
                    placeholder="Contoh: JRN-2026-0142 / MT940-08DEC"
                    className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-xs text-slate-900 dark:border-[#293544] dark:bg-[#101720] dark:text-slate-100"
                  />
                </div>

                {isSelfVerifyBlocked && (
                  <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <ShieldCheck className="h-4 w-4" />
                      Segregation of Duties (SoD) Aktif
                    </div>
                    <p>
                      Anda adalah penyelesai (<em>resolved_by</em>) exception ini. Verifikasi wajib dilakukan oleh pemeriksa independen.
                    </p>
                    {isSuperAdmin && (
                      <div>
                        <label className="mb-1 block font-medium">
                          Alasan Override Darurat Super-Admin (min. 10 karakter, dicatat di audit trail):
                        </label>
                        <input
                          type="text"
                          value={transitionForm.sodOverrideReason}
                          onChange={(e) =>
                            setTransitionForm((p) => ({ ...p, sodOverrideReason: e.target.value }))
                          }
                          placeholder="Masukkan justifikasi tertulis override darurat..."
                          className="w-full rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-amber-700 dark:bg-[#101720] dark:text-slate-100"
                        />
                      </div>
                    )}
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={
                      transitionBusy ||
                      (isSelfVerifyBlocked && (!isSuperAdmin || transitionForm.sodOverrideReason.trim().length < 10))
                    }
                    className="rounded-lg bg-[#0F3D5E] px-4 py-2 text-xs font-medium text-white hover:bg-[#0B2E48] disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
                  >
                    {transitionBusy ? 'Memproses...' : `Pindahkan ke ${transitionForm.toStatus}`}
                  </button>
                </div>
              </form>
            ) : (
              <div className="mt-4 rounded-lg border border-[#E5EAF1] bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 dark:border-[#293544] dark:bg-[#101720] dark:text-slate-400">
                Status final <strong>CLOSED</strong> telah tercapai. Riwayat audit bersifat permanen (<em>append-only</em>).
              </div>
            )}

            {/* Chronological Append-Only Event History */}
            <div className="mt-5 space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                <History className="h-3.5 w-3.5" />
                Jejak Riwayat Permanen ({exceptionEvents.length})
              </div>
              {eventsLoading ? (
                <div className="text-xs text-slate-500 dark:text-slate-400">Memuat riwayat...</div>
              ) : exceptionEvents.length === 0 ? (
                <div className="text-xs text-slate-500 dark:text-slate-400">Belum ada catatan peristiwa.</div>
              ) : (
                <ol className="space-y-2.5">
                  {exceptionEvents.map((ev) => (
                    <li
                      key={ev.id}
                      className="rounded-lg border border-[#E5EAF1] bg-slate-50/50 p-3 text-xs dark:border-[#293544] dark:bg-[#101720]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                        <span className="font-semibold text-slate-800 dark:text-slate-100">
                          {ev.from_status ? `${ev.from_status} → ${ev.to_status}` : ev.to_status}
                        </span>
                        <span className="tabular-nums text-slate-500 dark:text-slate-400">
                          {formatDateTimeId(ev.created_at)}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{ev.actor_email}</div>
                      {ev.note && <p className="mt-1.5 text-slate-700 dark:text-slate-300">{ev.note}</p>}
                      {ev.evidence_ref && (
                        <div className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          Bukti: {ev.evidence_ref}
                        </div>
                      )}
                      {ev.sod_override_reason && (
                        <div className="mt-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                          SoD Override: {ev.sod_override_reason}
                        </div>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

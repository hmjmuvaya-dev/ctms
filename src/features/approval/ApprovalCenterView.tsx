import React, { useEffect, useState } from 'react';
import { CheckCircle2, ClipboardCheck, Plus, RotateCcw, XCircle } from 'lucide-react';
import { apiFetch, ApiError } from '../../lib/apiClient';
import { formatCurrencyDisplay } from '../../lib/financial-engine/decimalUtils';
import { Company, CurrencyCode } from '../../types/ctms';
import { EmptyState, ErrorState, LoadingSkeleton, StatusBadge } from '../../components/UiPrimitives';

const WORKFLOW_TYPES = [
  'PAYMENT_PROPOSAL',
  'TREASURY_PLACEMENT',
  'BUDGET_APPROVAL',
  'FORECAST_APPROVAL',
  'SCENARIO_PUBLICATION',
  'LOAN_APPROVAL',
  'JOURNAL_ADJUSTMENT',
  'MASTER_DATA',
  'PERIOD_LOCK',
  'REPORT_PUBLICATION',
  'RISK_MITIGATION',
] as const;

export const ApprovalCenterView: React.FC<{
  token: string;
  tenantId: string;
  companies: Company[];
  selectedCompanyId: string | null;
  reportingCurrency: CurrencyCode;
}> = ({ token, tenantId, companies, selectedCompanyId, reportingCurrency }) => {
  const [subTab, setSubTab] = useState<'QUEUE' | 'CREATE' | 'HISTORY'>('QUEUE');
  const [workflows, setWorkflows] = useState<Array<Record<string, unknown>>>([]);
  const [history, setHistory] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [commentMap, setCommentMap] = useState<Record<string, string>>({});

  // Create form
  const targetCompId = selectedCompanyId || companies[0]?.id || '';
  const [wfType, setWfType] = useState<(typeof WORKFLOW_TYPES)[number]>('PAYMENT_PROPOSAL');
  const [title, setTitle] = useState('');
  const [relatedEntity, setRelatedEntity] = useState('vendor_invoices');
  const [relatedRecordId, setRelatedRecordId] = useState('REF-2026-01');
  const [amountDecimal, setAmountDecimal] = useState('150000000.00');

  const loadApprovals = async () => {
    if (!token || !tenantId) return;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ tenantId });
      if (selectedCompanyId) qs.set('companyId', selectedCompanyId);
      const res = await apiFetch<{ workflows: Array<Record<string, unknown>>; history: Array<Record<string, unknown>> }>(
        `/api/phase3/approvals?${qs.toString()}`,
        { token }
      );
      setWorkflows(res.workflows);
      setHistory(res.history);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memuat pusat persetujuan.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadApprovals();
  }, [token, tenantId, selectedCompanyId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetCompId) return;
    setError(null);
    setSuccess(null);
    try {
      await apiFetch('/api/phase3/approvals', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: targetCompId,
          workflowType: wfType,
          title,
          relatedEntity,
          relatedRecordId,
          amountDecimal,
          currencyCode: reportingCurrency,
          submitImmediately: true,
        },
      });
      setTitle('');
      setSuccess('Pengajuan workflow persetujuan berhasil dikirim ke antrean Checker.');
      setSubTab('QUEUE');
      await loadApprovals();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal membuat workflow persetujuan.');
    }
  };

  const handleTransition = async (
    workflowId: string,
    action: 'APPROVE' | 'REJECT' | 'RETURN_FOR_REVISION' | 'EXECUTE'
  ) => {
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/phase3/approvals/${workflowId}/transition`, {
        method: 'POST',
        token,
        body: {
          action,
          comment: commentMap[workflowId] || action,
        },
      });
      setSuccess(`Aksi ${action} berhasil dicatat secara immutable.`);
      await loadApprovals();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memproses persetujuan.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800">
          {[
            { id: 'QUEUE', label: `Daftar Persetujuan (${workflows.length})` },
            { id: 'CREATE', label: 'Ajukan Persetujuan Baru' },
            { id: 'HISTORY', label: `Jejak Persetujuan Immutable (${history.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as typeof subTab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                subTab === t.id ? 'bg-white dark:bg-[#151D27] text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {error && <ErrorState message={error} onRetry={() => void loadApprovals()} />}
      {success && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/50 p-3 text-xs text-emerald-800 dark:text-emerald-300">
          {success}
        </div>
      )}

      {subTab === 'CREATE' && (
        <form onSubmit={handleCreate} className="max-w-xl rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4 text-xs">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-[#0F4C81]" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Pengajuan Approval Maker-Checker Baru</h3>
          </div>
          <div>
            <label className="block text-slate-500 mb-1">Jenis Workflow (11 Kategori Enterprise)</label>
            <select value={wfType} onChange={(e) => setWfType(e.target.value as typeof wfType)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono">
              {WORKFLOW_TYPES.map((w) => (
                <option key={w} value={w}>{w}</option>
              ))}
            </select>
          </div>
          <input required placeholder="Judul Pengajuan (cth: Persetujuan Penempatan Deposito Q4)" value={title} onChange={(e) => setTitle(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2" />
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="Entitas Terkait" value={relatedEntity} onChange={(e) => setRelatedEntity(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono" />
            <input required placeholder="Nomor Referensi" value={relatedRecordId} onChange={(e) => setRelatedRecordId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono" />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">Nilai Nominal ({reportingCurrency})</label>
            <input required value={amountDecimal} onChange={(e) => setAmountDecimal(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono" />
          </div>
          <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F4C81] px-4 py-2 font-medium text-white">
            <Plus className="w-3.5 h-3.5" /> Ajukan untuk Persetujuan
          </button>
        </form>
      )}

      {subTab === 'QUEUE' && (
        loading && workflows.length === 0 ? (
          <LoadingSkeleton rows={5} />
        ) : workflows.length === 0 ? (
          <EmptyState
            title="Antrean Persetujuan Kosong"
            description="Ajukan workflow persetujuan baru untuk memvalidasi mekanisme Maker ≠ Checker, batas otoritas nominal, dan histori immutable."
            actionLabel="Ajukan Workflow Baru"
            onAction={() => setSubTab('CREATE')}
          />
        ) : (
          <div className="space-y-3">
            {workflows.map((wf) => {
              const wid = String(wf.id);
              const status = String(wf.status);
              const canDecide = status === 'SUBMITTED' || status === 'UNDER_REVIEW';
              return (
                <div key={wid} className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-[#0F4C81] dark:text-sky-400">{String(wf.workflow_type)}</span>
                      <StatusBadge status={status} />
                      <span className="font-mono text-slate-500">Level {String(wf.current_level)}/{String(wf.required_level)}</span>
                    </div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">{String(wf.title)}</div>
                    <div className="text-slate-500">
                      Maker: <strong className="text-slate-800 dark:text-slate-200">{String(wf.initiator_name)}</strong> · Ref: <span className="font-mono">{String(wf.related_record_id)}</span> · Nilai:{' '}
                      <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
                        {formatCurrencyDisplay(String(wf.amount_decimal), String(wf.currency_code) as CurrencyCode)}
                      </strong>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {canDecide && (
                      <>
                        <input
                          placeholder="Catatan persetujuan / alasan..."
                          value={commentMap[wid] || ''}
                          onChange={(e) => setCommentMap((m) => ({ ...m, [wid]: e.target.value }))}
                          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => void handleTransition(wid, 'APPROVE')}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 font-medium text-white hover:bg-emerald-800"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Setujui
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleTransition(wid, 'RETURN_FOR_REVISION')}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> Revisi
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleTransition(wid, 'REJECT')}
                          className="inline-flex items-center gap-1 rounded-lg bg-red-700 px-3 py-1.5 font-medium text-white hover:bg-red-800"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Tolak
                        </button>
                      </>
                    )}
                    {status === 'APPROVED' && (
                      <button
                        type="button"
                        onClick={() => void handleTransition(wid, 'EXECUTE')}
                        className="rounded-lg bg-[#0F4C81] px-3 py-1.5 font-medium text-white"
                      >
                        Eksekusi
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}

      {subTab === 'HISTORY' && (
        <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 overflow-x-auto">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
            Log Transisi Persetujuan Immutable (Append-Only)
          </h3>
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                <th className="py-2 font-medium">Waktu</th>
                <th className="py-2 font-medium">Aktor</th>
                <th className="py-2 font-medium">Transisi Status</th>
                <th className="py-2 font-medium">Level</th>
                <th className="py-2 font-medium">Catatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {history.map((h) => (
                <tr key={String(h.id)}>
                  <td className="py-2 font-mono text-slate-500">{String(h.created_at)}</td>
                  <td className="py-2 font-medium">{String(h.actor_name)}</td>
                  <td className="py-2 font-mono">{String(h.previous_status)} → <strong>{String(h.new_status)}</strong></td>
                  <td className="py-2 font-mono">{String(h.approval_level)}</td>
                  <td className="py-2 text-slate-600 dark:text-slate-300">{String(h.comment)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

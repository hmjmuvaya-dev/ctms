import React, { useEffect, useState } from 'react';
import { GitMerge, Play, Plus } from 'lucide-react';
import { apiFetch, ApiError } from '../../lib/apiClient';
import { formatCurrencyDisplay } from '../../lib/financial-engine/decimalUtils';
import { Company, CorporateGroup, CurrencyCode } from '../../types/ctms';
import { EmptyState, ErrorState, LoadingSkeleton, StatusBadge } from '../../components/UiPrimitives';

export const ConsolidationView: React.FC<{
  token: string;
  tenantId: string;
  groups: CorporateGroup[];
  companies: Company[];
  reportingCurrency: CurrencyCode;
}> = ({ token, tenantId, groups, companies, reportingCurrency }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [policies, setPolicies] = useState<Array<Record<string, unknown>>>([]);
  const [icTransactions, setIcTransactions] = useState<Array<Record<string, unknown>>>([]);
  const [runs, setRuns] = useState<Array<Record<string, unknown>>>([]);
  const [eliminations, setEliminations] = useState<Array<Record<string, unknown>>>([]);

  const [periodCode, setPeriodCode] = useState('2026-11');
  const [fromCompanyId, setFromCompanyId] = useState(companies[0]?.id || '');
  const [toCompanyId, setToCompanyId] = useState(companies[1]?.id || companies[0]?.id || '');
  const [icType, setIcType] = useState<'RECEIVABLE' | 'PAYABLE' | 'LOAN' | 'INTEREST' | 'CASH_TRANSFER'>('CASH_TRANSFER');
  const [icRef, setIcRef] = useState('IC-2026-001');
  const [icAmount, setIcAmount] = useState('250000000.00');
  const [icCpAmount, setIcCpAmount] = useState('250000000.00');

  const loadConsolidation = async () => {
    if (!token || !tenantId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{
        policies: Array<Record<string, unknown>>;
        icTransactions: Array<Record<string, unknown>>;
        runs: Array<Record<string, unknown>>;
        eliminations: Array<Record<string, unknown>>;
      }>(`/api/phase3/consolidation/overview?tenantId=${tenantId}`, { token });
      setPolicies(res.policies);
      setIcTransactions(res.icTransactions);
      setRuns(res.runs);
      setEliminations(res.eliminations);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memuat data konsolidasi grup.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadConsolidation();
  }, [token, tenantId]);

  const handleRunConsolidation = async () => {
    const groupId = groups[0]?.id;
    if (!groupId) return;
    setError(null);
    setSuccess(null);
    try {
      await apiFetch('/api/phase3/consolidation/runs', {
        method: 'POST',
        token,
        body: { tenantId, groupId, periodCode, reportingCurrency },
      });
      setSuccess('Konsolidasi grup & jurnal eliminasi non-destruktif berhasil dihitung.');
      await loadConsolidation();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menjalankan konsolidasi.');
    }
  };

  const handleAddIntercompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiFetch('/api/phase3/consolidation/intercompany', {
        method: 'POST',
        token,
        body: {
          tenantId,
          fromCompanyId,
          toCompanyId,
          periodCode,
          icType,
          referenceNo: icRef,
          currencyCode: reportingCurrency,
          amountDecimal: icAmount,
          counterpartyReportedDecimal: icCpAmount,
        },
      });
      setSuccess('Transaksi intercompany dicatat & diperiksa kecocokannya.');
      await loadConsolidation();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyimpan transaksi intercompany.');
    }
  };

  const handleTransitionRun = async (runId: string, action: 'APPROVE' | 'PUBLISH') => {
    setError(null);
    try {
      await apiFetch(`/api/phase3/consolidation/runs/${runId}/transition`, {
        method: 'POST',
        token,
        body: { action },
      });
      await loadConsolidation();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengubah status konsolidasi.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-4">
        <div className="flex items-center gap-2.5">
          <GitMerge className="w-5 h-5 text-[#0F4C81]" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Konsolidasi Keuangan Grup ({companies.length} Entitas)
            </h2>
            <p className="text-xs text-slate-500">
              Translasi multi-kurs (Closing/Average/Historical), pencocokan intercompany, dan jurnal eliminasi terpisah non-destruktif.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <input value={periodCode} onChange={(e) => setPeriodCode(e.target.value)} className="w-24 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 font-mono" />
          <button type="button" onClick={() => void handleRunConsolidation()} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F4C81] px-3.5 py-2 font-medium text-white">
            <Play className="w-3.5 h-3.5" /> Jalankan Konsolidasi
          </button>
        </div>
      </div>

      {error && <ErrorState message={error} onRetry={() => void loadConsolidation()} />}
      {success && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{success}</div>}

      {loading && runs.length === 0 ? (
        <LoadingSkeleton rows={5} />
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form onSubmit={handleAddIntercompany} className="lg:col-span-5 rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3 text-xs">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Catat Transaksi Intercompany</h3>
              <div className="grid grid-cols-2 gap-2">
                <select value={fromCompanyId} onChange={(e) => setFromCompanyId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-2">
                  {companies.map((c) => <option key={c.id} value={c.id}>Dari: {c.name}</option>)}
                </select>
                <select value={toCompanyId} onChange={(e) => setToCompanyId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-2">
                  {companies.map((c) => <option key={c.id} value={c.id}>Ke: {c.name}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select value={icType} onChange={(e) => setIcType(e.target.value as typeof icType)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-2 font-mono">
                  <option value="CASH_TRANSFER">CASH_TRANSFER</option>
                  <option value="LOAN">LOAN</option>
                  <option value="RECEIVABLE">RECEIVABLE</option>
                  <option value="PAYABLE">PAYABLE</option>
                  <option value="INTEREST">INTEREST</option>
                </select>
                <input required placeholder="No. Referensi" value={icRef} onChange={(e) => setIcRef(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-2 font-mono" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-500 mb-1">Nominal Entitas Pengirim</label>
                  <input required value={icAmount} onChange={(e) => setIcAmount(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-2 font-mono" />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Dilaporkan Lawan Transaksi</label>
                  <input required value={icCpAmount} onChange={(e) => setIcCpAmount(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-2 font-mono" />
                </div>
              </div>
              <button type="submit" className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F4C81] py-2 font-medium text-white">
                <Plus className="w-3.5 h-3.5" /> Simpan &amp; Cocokkan Intercompany
              </button>
            </form>

            <div className="lg:col-span-7 rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Kebijakan Translasi Kurs Mata Uang</h3>
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                    <th className="py-2 font-medium">Kelas Akun</th>
                    <th className="py-2 font-medium">Jenis Kurs</th>
                    <th className="py-2 font-medium">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {policies.map((p) => (
                    <tr key={String(p.id)}>
                      <td className="py-2 font-mono font-medium">{String(p.account_class)}</td>
                      <td className="py-2"><StatusBadge status={String(p.rate_type)} /></td>
                      <td className="py-2 text-slate-600 dark:text-slate-300">{String(p.notes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Riwayat Run Konsolidasi Grup</h3>
            {runs.length === 0 ? (
              <EmptyState title="Belum Ada Run Konsolidasi" description="Klik Jalankan Konsolidasi di atas untuk menghasilkan ringkasan konsolidasi dan jurnal eliminasi." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                      <th className="py-2 font-medium">Periode</th>
                      <th className="py-2 text-right font-medium">Kas Sebelum Eliminasi</th>
                      <th className="py-2 text-right font-medium">Total Eliminasi</th>
                      <th className="py-2 text-right font-medium">Kas Konsolidasi</th>
                      <th className="py-2 text-right font-medium">Selisih IC</th>
                      <th className="py-2 font-medium">Status</th>
                      <th className="py-2 text-right font-medium">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {runs.map((r) => {
                      const rid = String(r.id);
                      const cur = String(r.reporting_currency) as CurrencyCode;
                      const st = String(r.status);
                      return (
                        <tr key={rid}>
                          <td className="py-2.5 font-mono font-medium">{String(r.period_code)} ({cur})</td>
                          <td className="py-2.5 text-right font-mono tabular-nums">{formatCurrencyDisplay(String(r.total_cash_before_elim_decimal), cur)}</td>
                          <td className="py-2.5 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">{formatCurrencyDisplay(String(r.total_elim_decimal), cur)}</td>
                          <td className="py-2.5 text-right font-mono tabular-nums font-bold">{formatCurrencyDisplay(String(r.consolidated_cash_decimal), cur)}</td>
                          <td className="py-2.5 text-right font-mono tabular-nums">{formatCurrencyDisplay(String(r.intercompany_variance_decimal), cur)}</td>
                          <td className="py-2.5"><StatusBadge status={st} /></td>
                          <td className="py-2.5 text-right space-x-1.5">
                            {st === 'RECONCILED' && (
                              <button type="button" onClick={() => void handleTransitionRun(rid, 'APPROVE')} className="rounded bg-emerald-700 px-2.5 py-1 text-white">Approve</button>
                            )}
                            {st === 'APPROVED' && (
                              <button type="button" onClick={() => void handleTransitionRun(rid, 'PUBLISH')} className="rounded bg-[#0F4C81] px-2.5 py-1 text-white">Publish</button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {icTransactions.length > 0 && (
            <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Rekonsiliasi Transaksi Intercompany &amp; Jurnal Eliminasi ({eliminations.length})</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                      <th className="py-2 font-medium">Referensi</th>
                      <th className="py-2 font-medium">Entitas Pengirim → Penerima</th>
                      <th className="py-2 text-right font-medium">Nominal</th>
                      <th className="py-2 text-right font-medium">Selisih</th>
                      <th className="py-2 font-medium">Kecocokan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {icTransactions.map((ic) => (
                      <tr key={String(ic.id)}>
                        <td className="py-2 font-mono">{String(ic.reference_no)} ({String(ic.ic_type)})</td>
                        <td className="py-2">{String(ic.from_company_name)} → {String(ic.to_company_name)}</td>
                        <td className="py-2 text-right font-mono tabular-nums">{formatCurrencyDisplay(String(ic.amount_decimal), String(ic.currency_code) as CurrencyCode)}</td>
                        <td className="py-2 text-right font-mono tabular-nums">{formatCurrencyDisplay(String(ic.variance_decimal), String(ic.currency_code) as CurrencyCode)}</td>
                        <td className="py-2"><StatusBadge status={String(ic.match_status)} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

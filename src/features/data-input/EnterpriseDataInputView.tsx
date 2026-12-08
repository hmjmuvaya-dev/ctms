import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  FilePlus2,
  FileSpreadsheet,
  History,
  RefreshCw,
  Search,
  Table2,
  Upload,
} from 'lucide-react';
import { apiFetch } from '../../lib/apiClient';
import { BankAccount, Company, CorporateGroup } from '../../types/ctms';
import {
  BatchImportDomain,
  DataInputDomain,
  DataInputMode,
  DataInputRecordsResponse,
  DataInputSummaryResponse,
} from '../../types/dataInput';
import { BatchAndCsvPanel } from './BatchAndCsvPanel';
import { DATA_INPUT_DOMAINS, formatMoneyPreview } from './dataInputSchemas';
import { SingleEntryForms } from './SingleEntryForms';

interface EnterpriseDataInputViewProps {
  token: string;
  tenantId: string;
  groups: CorporateGroup[];
  companies: Company[];
  selectedCompanyId: string | null;
  accounts: BankAccount[];
  onDataChanged: () => void;
}

type RecordSubDomain =
  | 'companies'
  | 'branches'
  | 'departments'
  | 'bank_accounts'
  | 'cash_transactions'
  | 'treasury_instruments'
  | 'ar_ap_items'
  | 'budgets'
  | 'statement_inputs'
  | 'exchange_rates';

export const EnterpriseDataInputView: React.FC<EnterpriseDataInputViewProps> = ({
  token,
  tenantId,
  groups,
  companies,
  selectedCompanyId,
  accounts,
  onDataChanged,
}) => {
  const [activeDomain, setActiveDomain] = useState<DataInputDomain>('cash_transactions');
  const [activeMode, setActiveMode] = useState<DataInputMode>('single');
  const [orgBatchDomain, setOrgBatchDomain] = useState<'branches' | 'departments'>('branches');
  const [orgRecordDomain, setOrgRecordDomain] = useState<'companies' | 'branches' | 'departments'>('companies');
  const [localCompanyId, setLocalCompanyId] = useState<string>(
    selectedCompanyId || companies[0]?.id || ''
  );

  const [summary, setSummary] = useState<DataInputSummaryResponse | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Records & History tab state
  const [historyView, setHistoryView] = useState<'records' | 'audit'>('records');
  const [recordSearch, setRecordSearch] = useState('');
  const [records, setRecords] = useState<Array<Record<string, unknown>>>([]);
  const [loadingRecords, setLoadingRecords] = useState(false);

  // Sync when global company selector changes
  useEffect(() => {
    if (selectedCompanyId && companies.some((c) => c.id === selectedCompanyId)) {
      setLocalCompanyId(selectedCompanyId);
    } else if (!localCompanyId && companies.length > 0) {
      setLocalCompanyId(companies[0].id);
    }
  }, [selectedCompanyId, companies, localCompanyId]);

  const targetCompany = useMemo(
    () => companies.find((c) => c.id === localCompanyId) ?? null,
    [companies, localCompanyId]
  );

  const companyBanks = useMemo(
    () => accounts.filter((a) => (!localCompanyId || a.companyId === localCompanyId) && a.status !== 'INACTIVE'),
    [accounts, localCompanyId]
  );

  const domainMeta = useMemo(
    () => DATA_INPUT_DOMAINS.find((d) => d.id === activeDomain) ?? DATA_INPUT_DOMAINS[0],
    [activeDomain]
  );

  // If user switches to statement_inputs (no batch/csv), snap back to single
  useEffect(() => {
    if (!domainMeta.supportsBatch && (activeMode === 'batch' || activeMode === 'csv')) {
      setActiveMode('single');
    }
  }, [domainMeta.supportsBatch, activeMode]);

  const activeBatchDomain: BatchImportDomain =
    activeDomain === 'organization'
      ? orgBatchDomain
      : (domainMeta.defaultBatchDomain ?? 'cash_transactions');

  const activeRecordDomain: RecordSubDomain =
    activeDomain === 'organization' ? orgRecordDomain : activeDomain;

  const loadSummary = useCallback(async () => {
    if (!token || !tenantId) return;
    setLoadingSummary(true);
    setErrorBanner(null);
    try {
      const qs = new URLSearchParams({ tenantId });
      if (localCompanyId) qs.set('companyId', localCompanyId);
      const data = await apiFetch<DataInputSummaryResponse>(
        `/api/data-input/summary?${qs.toString()}`,
        { token }
      );
      setSummary(data);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Gagal memuat ringkasan input data.');
    } finally {
      setLoadingSummary(false);
    }
  }, [token, tenantId, localCompanyId]);

  const loadRecords = useCallback(async () => {
    if (!token || !tenantId || activeMode !== 'history' || historyView !== 'records') return;
    setLoadingRecords(true);
    try {
      const qs = new URLSearchParams({ tenantId, limit: '60' });
      if (localCompanyId && activeRecordDomain !== 'exchange_rates' && activeRecordDomain !== 'companies') {
        qs.set('companyId', localCompanyId);
      }
      if (recordSearch.trim()) qs.set('q', recordSearch.trim());
      const res = await apiFetch<DataInputRecordsResponse>(
        `/api/data-input/records/${activeRecordDomain}?${qs.toString()}`,
        { token }
      );
      setRecords(res.rows);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Gagal memuat daftar catatan.');
    } finally {
      setLoadingRecords(false);
    }
  }, [token, tenantId, activeMode, historyView, localCompanyId, activeRecordDomain, recordSearch]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  const handleSaved = (message: string, createdCompanyId?: string) => {
    setSuccessBanner(message);
    setErrorBanner(null);
    if (createdCompanyId) {
      setLocalCompanyId(createdCompanyId);
    }
    onDataChanged();
    void loadSummary();
    if (activeMode === 'history') {
      void loadRecords();
    }
  };

  const getDomainCount = (id: DataInputDomain): number => {
    if (!summary) return 0;
    const c = summary.counts;
    switch (id) {
      case 'organization':
        return c.companies + c.branches + c.departments;
      case 'bank_accounts':
        return c.bank_accounts;
      case 'cash_transactions':
        return c.cash_transactions;
      case 'treasury_instruments':
        return c.treasury_instruments;
      case 'ar_ap_items':
        return c.ar_ap_items;
      case 'budgets':
        return c.budgets;
      case 'statement_inputs':
        return c.statement_inputs;
      case 'exchange_rates':
        return c.exchange_rates;
    }
  };

  const totalEnterpriseRecords = useMemo(() => {
    if (!summary) return 0;
    const c = summary.counts;
    return (
      c.companies +
      c.branches +
      c.departments +
      c.bank_accounts +
      c.cash_transactions +
      c.treasury_instruments +
      c.ar_ap_items +
      c.budgets +
      c.statement_inputs +
      c.exchange_rates
    );
  }, [summary]);

  const populatedDomainCount = useMemo(() => {
    if (!summary) return 0;
    return DATA_INPUT_DOMAINS.filter((d) => getDomainCount(d.id) > 0).length;
  }, [summary]);

  const lockedCount = summary?.lockedPeriods.length ?? 0;

  return (
    <div className="space-y-5">
      {/* Header Strip */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#DCE3EC] pb-4 dark:border-[#293544]">
        <div className="space-y-1">
          <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-[#F4F7FB]">
            Pusat Input Data Enterprise
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-[#A6B1BF]">
            <span>Input terpadu 8 domain inti</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{populatedDomainCount}/8 domain terisi</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{totalEnterpriseRecords.toLocaleString('id-ID')} total catatan</span>
            {lockedCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-amber-600 dark:text-amber-400">
                  {lockedCount} periode terkunci
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-[#A6B1BF]">
            <span className="whitespace-nowrap">Entitas Target</span>
            <select
              aria-label="Pilih entitas perusahaan target input data"
              value={localCompanyId}
              onChange={(e) => setLocalCompanyId(e.target.value)}
              className="max-w-[260px] rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-xs font-medium text-slate-900 dark:border-[#293544] dark:bg-[#151D27] dark:text-[#F4F7FB]"
            >
              {companies.length === 0 && <option value="">Belum ada perusahaan</option>}
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name} ({c.baseCurrency})
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={() => {
              void loadSummary();
              if (activeMode === 'history') void loadRecords();
              onDataChanged();
            }}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#DCE3EC] bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#293544] dark:bg-[#151D27] dark:text-[#F4F7FB] dark:hover:bg-[#1B2633]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingSummary ? 'animate-spin' : ''}`} />
            Segarkan
          </button>
        </div>
      </div>

      {/* Feedback Banners */}
      {successBanner && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-300/80 bg-emerald-50/80 px-4 py-2.5 text-xs text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/30 dark:text-emerald-200">
          <div className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{successBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessBanner(null)}
            className="text-xs underline whitespace-nowrap shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {errorBanner && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-rose-300/80 bg-rose-50/80 px-4 py-2.5 text-xs text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/30 dark:text-rose-200">
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="text-xs underline whitespace-nowrap shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {/* 8-Domain Summary & Switcher Grid (flat hairline dividers, single elevation, zero pill badges) */}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[#DCE3EC] bg-[#DCE3EC] sm:grid-cols-4 xl:grid-cols-8 dark:border-[#293544] dark:bg-[#293544]">
        {DATA_INPUT_DOMAINS.map((dom) => {
          const isActive = dom.id === activeDomain;
          const count = getDomainCount(dom.id);
          return (
            <button
              key={dom.id}
              type="button"
              onClick={() => {
                setActiveDomain(dom.id);
                setSuccessBanner(null);
              }}
              className={`flex flex-col justify-between gap-1.5 px-3.5 py-3 text-left transition-colors ${
                isActive
                  ? 'bg-[#ECFEFF] text-slate-900 dark:bg-[#162733] dark:text-[#F4F7FB]'
                  : 'bg-white text-slate-700 hover:bg-[#F8FAFC] dark:bg-[#151D27] dark:text-[#A6B1BF] dark:hover:bg-[#1B2633]'
              }`}
            >
              <span
                className={`truncate text-xs font-semibold ${
                  isActive ? 'text-[#0891B2] dark:text-[#28C7D9]' : 'text-slate-800 dark:text-[#F4F7FB]'
                }`}
              >
                {dom.shortLabel}
              </span>
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-mono text-lg font-semibold tabular-nums leading-none text-slate-900 dark:text-[#F4F7FB]">
                  {loadingSummary && !summary ? '—' : count.toLocaleString('id-ID')}
                </span>
                <span
                  className={`text-[11px] ${
                    count > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-[#8C9AB0]'
                  }`}
                >
                  {count > 0 ? 'Terisi' : 'Kosong'}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Main Active Domain Workspace Card (single-elevation hairline frame) */}
      <section className="rounded-xl border border-[#DCE3EC] bg-white dark:border-[#293544] dark:bg-[#151D27]">
        {/* Domain Info & Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DCE3EC] px-5 py-4 dark:border-[#293544]">
          <div className="min-w-0 space-y-0.5">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-[#F4F7FB]">
              {domainMeta.label}
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#A6B1BF]">
              {domainMeta.description}
              <span className="hidden md:inline text-slate-500 dark:text-[#8C9AB0]">
                {' '}— Memperbarui: {domainMeta.impacts}
              </span>
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Mode input data"
            className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-[#F4F6F9] p-1 dark:border-[#293544] dark:bg-[#0B0F14]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeMode === 'single'}
              onClick={() => setActiveMode('single')}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                activeMode === 'single'
                  ? 'bg-white text-slate-900 dark:bg-[#1B2633] dark:text-[#F4F7FB]'
                  : 'text-slate-600 hover:text-slate-900 dark:text-[#A6B1BF] dark:hover:text-[#F4F7FB]'
              }`}
            >
              <FilePlus2 className="h-3.5 w-3.5" /> Form Tunggal
            </button>

            {domainMeta.supportsBatch && (
              <>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeMode === 'batch'}
                  onClick={() => setActiveMode('batch')}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    activeMode === 'batch'
                      ? 'bg-white text-slate-900 dark:bg-[#1B2633] dark:text-[#F4F7FB]'
                      : 'text-slate-600 hover:text-slate-900 dark:text-[#A6B1BF] dark:hover:text-[#F4F7FB]'
                  }`}
                >
                  <Table2 className="h-3.5 w-3.5" /> Grid Batch
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeMode === 'csv'}
                  onClick={() => setActiveMode('csv')}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    activeMode === 'csv'
                      ? 'bg-white text-slate-900 dark:bg-[#1B2633] dark:text-[#F4F7FB]'
                      : 'text-slate-600 hover:text-slate-900 dark:text-[#A6B1BF] dark:hover:text-[#F4F7FB]'
                  }`}
                >
                  <Upload className="h-3.5 w-3.5" /> Impor CSV
                </button>
              </>
            )}

            <button
              type="button"
              role="tab"
              aria-selected={activeMode === 'history'}
              onClick={() => setActiveMode('history')}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                activeMode === 'history'
                  ? 'bg-white text-slate-900 dark:bg-[#1B2633] dark:text-[#F4F7FB]'
                  : 'text-slate-600 hover:text-slate-900 dark:text-[#A6B1BF] dark:hover:text-[#F4F7FB]'
              }`}
            >
              <History className="h-3.5 w-3.5" /> Daftar & Riwayat
            </button>
          </div>
        </div>

        {/* Workspace Content */}
        <div className="p-5">
          {activeMode === 'single' && (
            <SingleEntryForms
              domain={activeDomain}
              token={token}
              tenantId={tenantId}
              groups={groups}
              companies={companies}
              targetCompany={targetCompany}
              companyBanks={companyBanks}
              branches={summary?.branches ?? []}
              coaAccounts={summary?.coaAccounts ?? []}
              lockedPeriods={summary?.lockedPeriods ?? []}
              statementInputs={summary?.statementInputs ?? []}
              onSaved={handleSaved}
            />
          )}

          {(activeMode === 'batch' || activeMode === 'csv') && domainMeta.supportsBatch && (
            <BatchAndCsvPanel
              mode={activeMode}
              token={token}
              tenantId={tenantId}
              companyId={localCompanyId || null}
              companyCurrency={targetCompany?.baseCurrency ?? 'IDR'}
              domain={activeBatchDomain}
              companyBanks={companyBanks}
              isOrganizationGroup={activeDomain === 'organization'}
              onDomainSwitch={(next) => {
                if (next === 'branches' || next === 'departments') setOrgBatchDomain(next);
              }}
              onSaved={(msg) => handleSaved(msg)}
            />
          )}

          {activeMode === 'history' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center rounded-lg border border-[#DCE3EC] bg-[#F4F6F9] p-0.5 dark:border-[#293544] dark:bg-[#0B0F14]">
                    <button
                      type="button"
                      onClick={() => setHistoryView('records')}
                      className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium ${
                        historyView === 'records'
                          ? 'bg-white text-slate-900 dark:bg-[#1B2633] dark:text-[#F4F7FB]'
                          : 'text-slate-600 dark:text-[#A6B1BF]'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <FileSpreadsheet className="h-3.5 w-3.5" /> Data Tersimpan
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setHistoryView('audit')}
                      className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium ${
                        historyView === 'audit'
                          ? 'bg-white text-slate-900 dark:bg-[#1B2633] dark:text-[#F4F7FB]'
                          : 'text-slate-600 dark:text-[#A6B1BF]'
                      }`}
                    >
                      Log Aktivitas Input ({summary?.recentLogs.length ?? 0})
                    </button>
                  </div>

                  {historyView === 'records' && activeDomain === 'organization' && (
                    <div className="inline-flex items-center rounded-lg border border-[#DCE3EC] bg-[#F4F6F9] p-0.5 dark:border-[#293544] dark:bg-[#0B0F14]">
                      {(
                        [
                          ['companies', 'Perusahaan'],
                          ['branches', 'Cabang'],
                          ['departments', 'Departemen'],
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setOrgRecordDomain(id)}
                          className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium ${
                            orgRecordDomain === id
                              ? 'bg-white text-slate-900 dark:bg-[#1B2633] dark:text-[#F4F7FB]'
                              : 'text-slate-600 dark:text-[#A6B1BF]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {historyView === 'records' && (
                  <div className="relative w-full sm:w-64">
                    <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
                    <input
                      type="search"
                      aria-label="Cari data tersimpan"
                      value={recordSearch}
                      onChange={(e) => setRecordSearch(e.target.value)}
                      placeholder="Cari kode, nama, atau referensi..."
                      className="w-full rounded-lg border border-[#DCE3EC] bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 dark:border-[#293544] dark:bg-[#0B0F14] dark:text-[#F4F7FB]"
                    />
                  </div>
                )}
              </div>

              {historyView === 'records' ? (
                loadingRecords ? (
                  <div className="space-y-2">
                    {[0, 1, 2, 3, 4].map((i) => (
                      <div key={i} className="h-9 rounded bg-slate-100 dark:bg-[#1B2633]" />
                    ))}
                  </div>
                ) : records.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-2 border-t border-[#E8EDF4] py-10 text-center dark:border-[#1E2A38]">
                    <p className="text-sm font-medium text-slate-800 dark:text-[#F4F7FB]">
                      Belum ada data untuk domain ini
                    </p>
                    <p className="text-xs text-slate-500 dark:text-[#A6B1BF]">
                      Mulai catat entri pertama menggunakan Form Tunggal atau impor massal lewat Grid Batch / CSV.
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveMode('single')}
                      className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-[#0891B2] px-4 py-2 text-xs font-semibold text-white dark:bg-[#28C7D9] dark:text-[#0B0F14]"
                    >
                      <FilePlus2 className="h-3.5 w-3.5" /> Catat Entri Pertama
                    </button>
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-[#DCE3EC] dark:border-[#293544]">
                    <DomainRecordsTable domain={activeRecordDomain} rows={records} />
                  </div>
                )
              ) : (
                <div className="overflow-x-auto rounded-lg border border-[#DCE3EC] dark:border-[#293544]">
                  <table className="min-w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#DCE3EC] bg-[#F8FAFC] text-left text-[11px] font-semibold text-slate-600 dark:border-[#293544] dark:bg-[#111821] dark:text-[#A6B1BF]">
                        <th className="px-3 py-2.5 whitespace-nowrap">Waktu</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Aksi</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Ringkasan Data</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">Pengguna</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8EDF4] dark:divide-[#1E2A38]">
                      {(summary?.recentLogs ?? []).length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-3 py-8 text-center text-slate-500 dark:text-[#A6B1BF]">
                            Belum ada riwayat input data tercatat.
                          </td>
                        </tr>
                      ) : (
                        (summary?.recentLogs ?? []).map((log) => (
                          <tr key={log.id} className="hover:bg-[#F8FAFC] dark:hover:bg-[#1B2633]/60">
                            <td className="px-3 py-2 font-mono tabular-nums whitespace-nowrap text-slate-500 dark:text-[#A6B1BF]">
                              {log.createdAt.replace('T', ' ').slice(0, 19)}
                            </td>
                            <td className="px-3 py-2 font-medium whitespace-nowrap text-slate-900 dark:text-[#F4F7FB]">
                              {log.action.replace(/_/g, ' ')}
                            </td>
                            <td className="px-3 py-2 text-slate-700 dark:text-[#A6B1BF]">{log.summary}</td>
                            <td className="px-3 py-2 whitespace-nowrap text-slate-500 dark:text-[#8C9AB0]">
                              {log.actorEmail}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};

const DomainRecordsTable: React.FC<{ domain: RecordSubDomain; rows: Array<Record<string, unknown>> }> = ({
  domain,
  rows,
}) => {
  const s = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : String(v));

  if (domain === 'cash_transactions') {
    return (
      <table className="min-w-full border-collapse text-xs">
        <thead>
          <tr className="border-b border-[#DCE3EC] bg-[#F8FAFC] text-left text-[11px] font-semibold text-slate-600 dark:border-[#293544] dark:bg-[#111821] dark:text-[#A6B1BF]">
            <th className="px-3 py-2.5">Tanggal</th>
            <th className="px-3 py-2.5">No. Transaksi</th>
            <th className="px-3 py-2.5">Rekening</th>
            <th className="px-3 py-2.5">Deskripsi & Pihak Lawan</th>
            <th className="px-3 py-2.5 text-right">Nominal</th>
            <th className="px-3 py-2.5">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#E8EDF4] dark:divide-[#1E2A38]">
          {rows.map((r) => {
            const inflow = r.direction === 'INFLOW';
            return (
              <tr key={s(r.id)} className="hover:bg-[#F8FAFC] dark:hover:bg-[#1B2633]/60">
                <td className="px-3 py-2 font-mono tabular-nums whitespace-nowrap">{s(r.transactionDate)}</td>
                <td className="px-3 py-2 font-mono whitespace-nowrap text-slate-600 dark:text-[#A6B1BF]">{s(r.transactionNumber)}</td>
                <td className="px-3 py-2 whitespace-nowrap">{s(r.bankAccountName)}</td>
                <td className="px-3 py-2">
                  <div className="font-medium text-slate-900 dark:text-[#F4F7FB]">{s(r.description)}</div>
                  <div className="text-[11px] text-slate-500 dark:text-[#8C9AB0]">
                    {s(r.counterparty)} · {s(r.category)}{r.referenceNumber ? ` · Ref ${s(r.referenceNumber)}` : ''}
                  </div>
                </td>
                <td className={`px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap font-medium ${inflow ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  {inflow ? '+' : '−'} {formatMoneyPreview(s(r.amountDecimal), s(r.currencyCode))}
                </td>
                <td className="px-3 py-2 whitespace-nowrap text-[11px] font-medium text-slate-700 dark:text-[#A6B1BF]">
                  {s(r.status)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    );
  }

  if (domain === 'bank_accounts') {
    return (
      <table className="min-w-full border-collapse text-xs">
        <thead>
          <tr className="border-b border-[#DCE3EC] bg-[#F8FAFC] text-left text-[11px] font-semibold text-slate-600 dark:border-[#293544] dark:bg-[#111821] dark:text-[#A6B1BF]">
            <th className="px-3 py-2.5">Nama Rekening</th>
            <th className="px-3 py-2.5">Bank</th>
            <th className="px-3 py-2.5">No. Rekening</th>
            <th className="px-3 py-2.5">Tipe</th>
            <th className="px-3 py-2.5 text-right">Saldo</th>
            <th className="px-3 py-2.5">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#E8EDF4] dark:divide-[#1E2A38]">
          {rows.map((r) => (
            <tr key={s(r.id)} className="hover:bg-[#F8FAFC] dark:hover:bg-[#1B2633]/60">
              <td className="px-3 py-2 font-medium text-slate-900 dark:text-[#F4F7FB]">{s(r.accountName)}</td>
              <td className="px-3 py-2 whitespace-nowrap">{s(r.bankName)}</td>
              <td className="px-3 py-2 font-mono whitespace-nowrap text-slate-500">{s(r.accountNumberMasked)}</td>
              <td className="px-3 py-2 whitespace-nowrap text-slate-600 dark:text-[#A6B1BF]">{s(r.accountType)}</td>
              <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap font-medium">
                {formatMoneyPreview(s(r.balanceDecimal), s(r.currencyCode))}
              </td>
              <td className="px-3 py-2 whitespace-nowrap text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                {s(r.status)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  if (domain === 'ar_ap_items') {
    return (
      <table className="min-w-full border-collapse text-xs">
        <thead>
          <tr className="border-b border-[#DCE3EC] bg-[#F8FAFC] text-left text-[11px] font-semibold text-slate-600 dark:border-[#293544] dark:bg-[#111821] dark:text-[#A6B1BF]">
            <th className="px-3 py-2.5">Buku</th>
            <th className="px-3 py-2.5">No. Faktur</th>
            <th className="px-3 py-2.5">Pelanggan / Pemasok</th>
            <th className="px-3 py-2.5">Jatuh Tempo</th>
            <th className="px-3 py-2.5 text-right">Nominal</th>
            <th className="px-3 py-2.5 text-right">Terbayar</th>
            <th className="px-3 py-2.5">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#E8EDF4] dark:divide-[#1E2A38]">
          {rows.map((r) => (
            <tr key={s(r.id)} className="hover:bg-[#F8FAFC] dark:hover:bg-[#1B2633]/60">
              <td className="px-3 py-2 font-mono font-semibold">{s(r.ledgerType)}</td>
              <td className="px-3 py-2 font-mono whitespace-nowrap">{s(r.invoiceNumber)}</td>
              <td className="px-3 py-2">{s(r.counterpartyName)}</td>
              <td className="px-3 py-2 font-mono tabular-nums whitespace-nowrap">{s(r.dueDate)}</td>
              <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                {formatMoneyPreview(s(r.amountDecimal), s(r.currencyCode))}
              </td>
              <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap text-slate-500">
                {formatMoneyPreview(s(r.paidDecimal), s(r.currencyCode))}
              </td>
              <td className="px-3 py-2 whitespace-nowrap text-[11px] font-medium">{s(r.status)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  if (domain === 'treasury_instruments') {
    return (
      <table className="min-w-full border-collapse text-xs">
        <thead>
          <tr className="border-b border-[#DCE3EC] bg-[#F8FAFC] text-left text-[11px] font-semibold text-slate-600 dark:border-[#293544] dark:bg-[#111821] dark:text-[#A6B1BF]">
            <th className="px-3 py-2.5">Tipe</th>
            <th className="px-3 py-2.5">Nama Instrumen</th>
            <th className="px-3 py-2.5">Bank Mitra</th>
            <th className="px-3 py-2.5 text-right">Outstanding</th>
            <th className="px-3 py-2.5 text-right">Bunga</th>
            <th className="px-3 py-2.5">Jatuh Tempo</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#E8EDF4] dark:divide-[#1E2A38]">
          {rows.map((r) => (
            <tr key={s(r.id)} className="hover:bg-[#F8FAFC] dark:hover:bg-[#1B2633]/60">
              <td className="px-3 py-2 whitespace-nowrap font-medium">{s(r.instrumentType)}</td>
              <td className="px-3 py-2">{s(r.name)}</td>
              <td className="px-3 py-2 whitespace-nowrap">{s(r.counterpartyBank)}</td>
              <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                {formatMoneyPreview(s(r.outstandingDecimal), s(r.currencyCode))}
              </td>
              <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                {Number(r.annualInterestRatePct ?? 0).toFixed(2)}%
              </td>
              <td className="px-3 py-2 font-mono tabular-nums whitespace-nowrap">{s(r.maturityDate)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  if (domain === 'budgets') {
    return (
      <table className="min-w-full border-collapse text-xs">
        <thead>
          <tr className="border-b border-[#DCE3EC] bg-[#F8FAFC] text-left text-[11px] font-semibold text-slate-600 dark:border-[#293544] dark:bg-[#111821] dark:text-[#A6B1BF]">
            <th className="px-3 py-2.5">Periode</th>
            <th className="px-3 py-2.5">Kategori / Pos</th>
            <th className="px-3 py-2.5">Sifat</th>
            <th className="px-3 py-2.5 text-right">Anggaran</th>
            <th className="px-3 py-2.5 text-right">Aktual</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#E8EDF4] dark:divide-[#1E2A38]">
          {rows.map((r) => (
            <tr key={s(r.id)} className="hover:bg-[#F8FAFC] dark:hover:bg-[#1B2633]/60">
              <td className="px-3 py-2 font-mono tabular-nums whitespace-nowrap">{s(r.periodCode)}</td>
              <td className="px-3 py-2 font-medium text-slate-900 dark:text-[#F4F7FB]">{s(r.categoryName)}</td>
              <td className="px-3 py-2 whitespace-nowrap">{s(r.accountNature)}</td>
              <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                {formatMoneyPreview(s(r.budgetDecimal), s(r.currencyCode))}
              </td>
              <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                {formatMoneyPreview(s(r.actualDecimal), s(r.currencyCode))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  if (domain === 'statement_inputs') {
    return (
      <table className="min-w-full border-collapse text-xs">
        <thead>
          <tr className="border-b border-[#DCE3EC] bg-[#F8FAFC] text-left text-[11px] font-semibold text-slate-600 dark:border-[#293544] dark:bg-[#111821] dark:text-[#A6B1BF]">
            <th className="px-3 py-2.5">Entitas</th>
            <th className="px-3 py-2.5">Periode</th>
            <th className="px-3 py-2.5 text-right">Revenue</th>
            <th className="px-3 py-2.5 text-right">Net Income</th>
            <th className="px-3 py-2.5 text-right">Total Debt</th>
            <th className="px-3 py-2.5 text-right">Total Equity</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#E8EDF4] dark:divide-[#1E2A38]">
          {rows.map((r) => (
            <tr key={s(r.id)} className="hover:bg-[#F8FAFC] dark:hover:bg-[#1B2633]/60">
              <td className="px-3 py-2 font-mono whitespace-nowrap">{s(r.companyCode)}</td>
              <td className="px-3 py-2 font-mono tabular-nums whitespace-nowrap">{s(r.periodCode)}</td>
              <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                {formatMoneyPreview(s(r.revenue), s(r.currencyCode))}
              </td>
              <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                {formatMoneyPreview(s(r.netIncome), s(r.currencyCode))}
              </td>
              <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                {formatMoneyPreview(s(r.totalDebt), s(r.currencyCode))}
              </td>
              <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                {formatMoneyPreview(s(r.totalEquity), s(r.currencyCode))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  if (domain === 'exchange_rates') {
    return (
      <table className="min-w-full border-collapse text-xs">
        <thead>
          <tr className="border-b border-[#DCE3EC] bg-[#F8FAFC] text-left text-[11px] font-semibold text-slate-600 dark:border-[#293544] dark:bg-[#111821] dark:text-[#A6B1BF]">
            <th className="px-3 py-2.5">Tanggal Efektif</th>
            <th className="px-3 py-2.5">Pasangan</th>
            <th className="px-3 py-2.5 text-right">Nilai Kurs</th>
            <th className="px-3 py-2.5">Sumber</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#E8EDF4] dark:divide-[#1E2A38]">
          {rows.map((r) => (
            <tr key={s(r.id)} className="hover:bg-[#F8FAFC] dark:hover:bg-[#1B2633]/60">
              <td className="px-3 py-2 font-mono tabular-nums whitespace-nowrap">{s(r.effectiveDate)}</td>
              <td className="px-3 py-2 font-mono font-semibold whitespace-nowrap">
                {s(r.fromCurrency)}/{s(r.toCurrency)}
              </td>
              <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                {Number(r.rate ?? 0).toLocaleString('id-ID', { maximumFractionDigits: 6 })}
              </td>
              <td className="px-3 py-2 text-slate-600 dark:text-[#A6B1BF]">{s(r.source)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  // Organization tables: companies / branches / departments
  const keys = Object.keys(rows[0] ?? {}).filter((k) => k !== 'id' && k !== 'companyId');
  return (
    <table className="min-w-full border-collapse text-xs">
      <thead>
        <tr className="border-b border-[#DCE3EC] bg-[#F8FAFC] text-left text-[11px] font-semibold text-slate-600 dark:border-[#293544] dark:bg-[#111821] dark:text-[#A6B1BF]">
          {keys.map((k) => (
            <th key={k} className="px-3 py-2.5 whitespace-nowrap capitalize">
              {k.replace(/([A-Z])/g, ' $1')}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-[#E8EDF4] dark:divide-[#1E2A38]">
        {rows.map((r, i) => (
          <tr key={s(r.id) + i} className="hover:bg-[#F8FAFC] dark:hover:bg-[#1B2633]/60">
            {keys.map((k) => (
              <td key={k} className="px-3 py-2 whitespace-nowrap font-mono text-[11px] text-slate-700 dark:text-[#F4F7FB]">
                {k === 'createdAt' ? s(r[k]).slice(0, 19).replace('T', ' ') : s(r[k])}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
};

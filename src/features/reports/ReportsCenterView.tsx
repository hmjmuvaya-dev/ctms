import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  RefreshCw,
  Search,
  Upload,
} from 'lucide-react';
import { apiFetch, ApiError, downloadWithAuth } from '../../lib/apiClient';
import { formatCurrencyDisplay } from '../../lib/financial-engine/decimalUtils';
import { Company, CurrencyCode } from '../../types/ctms';
import { EmptyState, ErrorState, LoadingSkeleton, StatusBadge } from '../../components/UiPrimitives';

const NON_MONETARY_COL_RE =
  /(count|qty|quantity|days|hari|pct|percent|rate|ratio|score|step|year|month|period|(^|_)id$|number|code|version|hours|age|dso|dpo|dio|ccc|tenor|index|rank|rows)/i;
const MONETARY_COL_RE =
  /(amount|balance|cash|inflow|outflow|budget|actual|variance|limit|principal|interest|outstanding|debt|deposit|revenue|expense|cost|exposure|value|net|gross|opening|closing|ending|beginning|paid|receivable|payable|elimination|shortfall|gap|surplus|headroom|impact|mae|rmse|total_|nominal|saldo|nilai|pagu|biaya|pendapatan|utang|piutang|tagihan)/i;

function formatReportCell(
  colKey: string,
  colLabel: string,
  raw: unknown,
  row: Record<string, unknown>,
  fallbackCurrency: string
): { display: string; isNumeric: boolean } {
  if (raw === null || raw === undefined || raw === '') {
    return { display: '—', isNumeric: false };
  }
  const str = String(raw).trim();
  const isPureNum = typeof raw === 'number' || /^-?\d+(\.\d+)?$/.test(str);
  if (!isPureNum) {
    return { display: str, isNumeric: /^-?(Rp|\$|€|¥|S\$|A\$|£)?[\d.,]+%?$/.test(str) };
  }
  const num = Number(str);
  if (!Number.isFinite(num)) return { display: '—', isNumeric: false };
  const meta = `${colKey} ${colLabel}`;
  if (!NON_MONETARY_COL_RE.test(colKey) && MONETARY_COL_RE.test(meta)) {
    const rowCur = String(row.currency_code ?? row.currency ?? row.currencyCode ?? fallbackCurrency ?? 'IDR');
    return { display: formatCurrencyDisplay(str, rowCur), isNumeric: true };
  }
  if (/year|tahun|period|code|kode|number|nomor|(^|_)id$/i.test(colKey)) {
    return { display: str, isNumeric: true };
  }
  return { display: num.toLocaleString('id-ID', { maximumFractionDigits: 2 }), isNumeric: true };
}

interface ReportDefinitionRow {
  code: string;
  name: string;
  category: string;
  description: string;
  default_granularity: string;
  supports_consolidated: number;
}

interface GeneratedReportPayload {
  reportCode: string;
  reportName: string;
  metadata: {
    reportingPeriod: string;
    tenantName: string;
    companyName: string;
    currencyCode: CurrencyCode;
    generatedAt: string;
    dataAsOf: string;
    formulaVersion?: string;
    publicationStatus?: string;
    filterCriteria: Record<string, string>;
    sourceDataReference: string;
    rowCount: number;
  };
  columns: Array<{ key: string; label: string }>;
  rows: Array<Record<string, string | number | null>>;
}

const SAMPLE_CSV = `date,description,direction,amount,reference,counterparty
2026-11-28,Pelunasan Invoice Pelanggan Utama,INFLOW,45000000.00,INV-2026-881,PT Mitra Retail
2026-11-29,Pembayaran Bahan Baku Impor,OUTFLOW,18500000.00,PO-2026-412,CV Sumber Logam`;

export const ReportsCenterView: React.FC<{
  token: string;
  tenantId: string;
  companies: Company[];
  selectedCompanyId: string | null;
  reportingCurrency: CurrencyCode;
}> = ({ token, tenantId, companies, selectedCompanyId, reportingCurrency }) => {
  const [subTab, setSubTab] = useState<'REPORTS' | 'IMPORT'>('REPORTS');
  const [definitions, setDefinitions] = useState<ReportDefinitionRow[]>([]);
  const [selectedCode, setSelectedCode] = useState<string>('DAILY_CASH_POSITION');
  const [periodCode, setPeriodCode] = useState('2026-11');
  const [referenceDate, setReferenceDate] = useState('2026-11-29');
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<'csv' | 'xlsx' | 'pdf' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [payload, setPayload] = useState<GeneratedReportPayload | null>(null);
  const [savedFilters, setSavedFilters] = useState<Array<Record<string, unknown>>>([]);
  const [filterName, setFilterName] = useState('');

  // Import Wizard State
  const [importTarget, setImportTarget] = useState<'CASH_TRANSACTIONS' | 'BUDGET_LINES'>('CASH_TRANSACTIONS');
  const [importCompanyId, setImportCompanyId] = useState(selectedCompanyId || companies[0]?.id || '');
  const [fileName, setFileName] = useState('transaksi-impor.csv');
  const [fileFormat, setFileFormat] = useState<'CSV' | 'XLSX'>('CSV');
  const [rawContent, setRawContent] = useState(SAMPLE_CSV);
  const [importPreview, setImportPreview] = useState<{
    jobId: string;
    totalRows: number;
    validRows: number;
    duplicateRows: number;
    errorRows: number;
    importedRows: number;
    status: string;
    errors: Array<{ rowNumber: number; message: string }>;
    previewRows: Array<Record<string, unknown>>;
  } | null>(null);
  const [importJobs, setImportJobs] = useState<Array<Record<string, unknown>>>([]);
  const [runningImport, setRunningImport] = useState(false);

  useEffect(() => {
    if (!importCompanyId && companies[0]?.id) {
      setImportCompanyId(selectedCompanyId || companies[0].id);
    }
  }, [companies, selectedCompanyId]);

  useEffect(() => {
    if (!token) return;
    apiFetch<{ reports: ReportDefinitionRow[] }>('/api/phase2/reports/definitions', { token })
      .then((res) => {
        setDefinitions(res.reports);
        if (res.reports.length > 0 && !res.reports.some((r) => r.code === selectedCode)) {
          setSelectedCode(res.reports[0].code);
        }
      })
      .catch(() => undefined);
  }, [token]);

  const loadSavedFiltersAndJobs = async () => {
    if (!token || !tenantId) return;
    await Promise.all([
      apiFetch<{ filters: Array<Record<string, unknown>> }>(`/api/phase3/reports/filters?tenantId=${tenantId}`, { token })
        .then((r) => setSavedFilters(r.filters))
        .catch(() => undefined),
      apiFetch<{ jobs: Array<Record<string, unknown>> }>(`/api/phase3/import/jobs?tenantId=${tenantId}`, { token })
        .then((r) => setImportJobs(r.jobs))
        .catch(() => undefined),
    ]);
  };

  useEffect(() => {
    void loadSavedFiltersAndJobs();
  }, [token, tenantId]);

  const loadReport = async (codeToLoad = selectedCode) => {
    if (!token || !tenantId || !codeToLoad) return;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        tenantId,
        reportCode: codeToLoad,
        currency: reportingCurrency,
        periodCode,
        referenceDate,
      });
      if (selectedCompanyId) qs.set('companyId', selectedCompanyId);
      const data = await apiFetch<GeneratedReportPayload>(`/api/phase2/reports/generate?${qs.toString()}`, { token });
      setPayload(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menghasilkan laporan.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadReport(selectedCode);
  }, [token, tenantId, selectedCompanyId, reportingCurrency, selectedCode, periodCode, referenceDate]);

  const handleDownload = async (format: 'csv' | 'xlsx' | 'pdf') => {
    if (!token || !tenantId) return;
    setExportingFormat(format);
    setError(null);
    try {
      const qs = new URLSearchParams({
        tenantId,
        reportCode: selectedCode,
        format,
        currency: reportingCurrency,
        periodCode,
        referenceDate,
      });
      if (selectedCompanyId) qs.set('companyId', selectedCompanyId);

      await downloadWithAuth(
        `/api/phase2/reports/export?${qs.toString()}`,
        token,
        `${selectedCode.toLowerCase()}_${periodCode}.${format}`,
        'Gagal mengunduh berkas laporan.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengekspor laporan.');
    } finally {
      setExportingFormat(null);
    }
  };

  const handleSaveFilter = async () => {
    if (!filterName.trim()) return;
    setError(null);
    setSuccess(null);
    try {
      await apiFetch('/api/phase3/reports/filters', {
        method: 'POST',
        token,
        body: {
          tenantId,
          name: filterName.trim(),
          reportCode: selectedCode,
          filterJson: JSON.stringify({ periodCode, referenceDate, searchTerm }),
        },
      });
      setFilterName('');
      setSuccess('Filter laporan tersimpan ke profil Anda.');
      await loadSavedFiltersAndJobs();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyimpan filter laporan.');
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const isXlsx = file.name.toLowerCase().endsWith('.xlsx');
    setFileFormat(isXlsx ? 'XLSX' : 'CSV');
    const reader = new FileReader();
    if (isXlsx) {
      reader.onload = () => {
        const buf = new Uint8Array(reader.result as ArrayBuffer);
        let binary = '';
        for (let i = 0; i < buf.length; i += 1) binary += String.fromCharCode(buf[i]);
        setRawContent(btoa(binary));
      };
      reader.readAsArrayBuffer(file);
    } else {
      reader.onload = () => setRawContent(String(reader.result || ''));
      reader.readAsText(file);
    }
  };

  const handleImportExecute = async (commit: boolean) => {
    const targetComp = importCompanyId || selectedCompanyId || companies[0]?.id;
    if (!targetComp) {
      setError('Pilih perusahaan tujuan impor.');
      return;
    }
    setRunningImport(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiFetch<NonNullable<typeof importPreview>>('/api/phase3/import/execute', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: targetComp,
          targetType: importTarget,
          fileName,
          fileFormat,
          rawContent,
          columnMapping: {},
          commit,
        },
      });
      setImportPreview(res);
      if (commit) {
        setSuccess(`Impor selesai: ${res.importedRows} baris masuk (${res.duplicateRows} duplikat dilewati).`);
        await loadSavedFiltersAndJobs();
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memproses berkas impor.');
    } finally {
      setRunningImport(false);
    }
  };

  const filteredRows = useMemo(() => {
    if (!payload) return [];
    const q = searchTerm.trim().toLowerCase();
    if (!q) return payload.rows;
    return payload.rows.filter((row) =>
      Object.values(row).some((val) => val !== null && String(val).toLowerCase().includes(q))
    );
  }, [payload, searchTerm]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 w-fit print:hidden">
        <button
          type="button"
          onClick={() => setSubTab('REPORTS')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
            subTab === 'REPORTS' ? 'bg-white dark:bg-[#151D27] text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          <FileSpreadsheet className="w-3.5 h-3.5" /> Laporan Keuangan Resmi ({definitions.length || 30})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('IMPORT')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
            subTab === 'IMPORT' ? 'bg-white dark:bg-[#151D27] text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          <Upload className="w-3.5 h-3.5" /> Wizard Impor Data (CSV / XLSX)
        </button>
      </div>

      {error && <ErrorState message={error} onRetry={() => (subTab === 'REPORTS' ? void loadReport(selectedCode) : undefined)} />}
      {success && (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/50 p-3 text-xs text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{success}</span>
        </div>
      )}

      {subTab === 'REPORTS' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Catalog of 30 Canonical Reports */}
          <div className="lg:col-span-4 rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-4 space-y-3 print:hidden">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Katalog {definitions.length || 30} Laporan Keuangan Resmi
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pilih laporan untuk pratinjau, cetak PDF, ekspor CSV, atau Excel (.xlsx)
              </p>
            </div>

            <div className="space-y-1 max-h-[580px] overflow-y-auto pr-1">
              {definitions.map((def) => {
                const active = def.code === selectedCode;
                return (
                  <button
                    key={def.code}
                    type="button"
                    onClick={() => setSelectedCode(def.code)}
                    className={`w-full text-left px-3 py-2.5 rounded-lg text-xs transition-colors flex items-center justify-between gap-2 ${
                      active
                        ? 'bg-[#0F4C81] text-white font-medium'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="truncate">{def.name}</span>
                    <span className={`text-[11px] font-mono shrink-0 ${active ? 'text-sky-200' : 'text-slate-500'}`}>
                      {def.category}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Report Preview + Metadata + Export + Saved Filters */}
          <div className="lg:col-span-8 space-y-4">
            <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {payload?.reportCode || selectedCode} · {reportingCurrency}
                  </div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {payload?.reportName || 'Memuat Laporan...'}
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-2 print:hidden">
                  <button
                    type="button"
                    onClick={() => void loadReport(selectedCode)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Muat Ulang
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <Printer className="w-3.5 h-3.5" /> Cetak
                  </button>
                  <button
                    type="button"
                    disabled={exportingFormat !== null}
                    onClick={() => void handleDownload('pdf')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {exportingFormat === 'pdf' ? 'Menyusun PDF...' : 'PDF Resmi'}
                  </button>
                  <button
                    type="button"
                    disabled={exportingFormat !== null}
                    onClick={() => void handleDownload('csv')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    {exportingFormat === 'csv' ? 'Mengunduh...' : 'CSV'}
                  </button>
                  <button
                    type="button"
                    disabled={exportingFormat !== null}
                    onClick={() => void handleDownload('xlsx')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F4C81] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0c3c66] whitespace-nowrap shrink-0"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    {exportingFormat === 'xlsx' ? 'Menyusun...' : 'Excel (.xlsx)'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-2 border-t border-slate-100 dark:border-[#293544] print:hidden">
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">Periode Pelaporan</label>
                  <input
                    value={periodCode}
                    onChange={(e) => setPeriodCode(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">Tanggal As-Of</label>
                  <input
                    type="date"
                    value={referenceDate}
                    onChange={(e) => setReferenceDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">Filter Baris Laporan</label>
                  <div className="flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5">
                    <Search className="w-3.5 h-3.5 text-slate-500" />
                    <input
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Cari akun, pihak, kode..."
                      className="w-full bg-transparent text-xs focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Saved Report Filter Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-2 border-t border-slate-100 dark:border-[#293544] print:hidden">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-slate-500 inline-flex items-center gap-1">
                    <Bookmark className="w-3.5 h-3.5" /> Filter Tersimpan:
                  </span>
                  {savedFilters.map((f) => (
                    <button
                      key={String(f.id)}
                      type="button"
                      onClick={() => {
                        setSelectedCode(String(f.report_code));
                        try {
                          const parsed = JSON.parse(String(f.filter_json)) as { periodCode?: string; referenceDate?: string; searchTerm?: string };
                          if (parsed.periodCode) setPeriodCode(parsed.periodCode);
                          if (parsed.referenceDate) setReferenceDate(parsed.referenceDate);
                          if (parsed.searchTerm !== undefined) setSearchTerm(parsed.searchTerm);
                        } catch {
                          // ignore malformed
                        }
                      }}
                      className="rounded border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-[11px] hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      {String(f.name)}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    placeholder="Simpan preset filter..."
                    value={filterName}
                    onChange={(e) => setFilterName(e.target.value)}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1 text-xs w-40"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveFilter()}
                    className="rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Simpan
                  </button>
                </div>
              </div>

              {payload && (
                <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-4 gap-y-1 pt-2 border-t border-slate-100 dark:border-[#293544]">
                  <span>Tenant: <strong className="text-slate-800 dark:text-slate-200">{payload.metadata.tenantName}</strong></span>
                  <span>Entitas: <strong className="text-slate-800 dark:text-slate-200">{payload.metadata.companyName}</strong></span>
                  <span>Sumber: <strong className="font-mono text-slate-800 dark:text-slate-200">{payload.metadata.sourceDataReference}</strong></span>
                  <span>Formula: <strong className="font-mono text-slate-800 dark:text-slate-200">v{payload.metadata.formulaVersion || '3.0.0'}</strong></span>
                  <span>Status: <strong className="font-mono text-slate-800 dark:text-slate-200">{payload.metadata.publicationStatus || 'VERIFIED'}</strong></span>
                  <span>Baris: <strong className="font-mono tabular-nums text-slate-800 dark:text-slate-200">{filteredRows.length}</strong></span>
                </div>
              )}
            </div>

            {loading ? (
              <LoadingSkeleton rows={6} />
            ) : !payload || filteredRows.length === 0 ? (
              <EmptyState
                title="Tidak Ada Baris Laporan"
                description="Belum ada catatan untuk parameter entitas, periode, atau kata kunci filter saat ini."
                actionLabel="Reset Filter"
                onAction={() => setSearchTerm('')}
              />
            ) : (
              <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-4 overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500 dark:text-slate-400">
                      {payload.columns.map((col) => (
                        <th key={col.key} className="py-2.5 px-3 font-medium whitespace-nowrap">
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredRows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        {payload.columns.map((col) => {
                          const { display, isNumeric } = formatReportCell(
                            col.key,
                            col.label,
                            row[col.key],
                            row,
                            reportingCurrency
                          );
                          return (
                            <td
                              key={col.key}
                              className={`py-2 px-3 whitespace-nowrap ${isNumeric ? 'font-mono tabular-nums text-right' : 'text-slate-800 dark:text-slate-200'}`}
                            >
                              {display}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'IMPORT' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4 text-xs">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Wizard Impor Data Terstruktur (CSV / XLSX)</h3>
              <p className="mt-1 text-slate-500 dark:text-slate-400">
                Pratinjau &amp; validasi tipe nominal, tanggal, dan idempotency key duplikasi sebelum commit ke database perusahaan.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-500 mb-1">Entitas Tujuan</label>
                <select
                  value={importCompanyId}
                  onChange={(e) => setImportCompanyId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2"
                >
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Target Modul</label>
                <select
                  value={importTarget}
                  onChange={(e) => setImportTarget(e.target.value as typeof importTarget)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2"
                >
                  <option value="CASH_TRANSACTIONS">CASH_TRANSACTIONS</option>
                  <option value="BUDGET_LINES">BUDGET_LINES</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-slate-500 mb-1">Unggah File (.csv / .xlsx)</label>
              <input
                type="file"
                accept=".csv,.xlsx"
                onChange={handleFileUpload}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 text-xs"
              />
            </div>

            {fileFormat === 'CSV' && (
              <div>
                <label className="block text-slate-500 mb-1">Konten CSV (Pratinjau / Edit Langsung)</label>
                <textarea
                  rows={6}
                  value={rawContent}
                  onChange={(e) => setRawContent(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono text-[11px]"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={runningImport}
                onClick={() => void handleImportExecute(false)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                1. Pratinjau &amp; Validasi
              </button>
              <button
                type="button"
                disabled={runningImport}
                onClick={() => void handleImportExecute(true)}
                className="rounded-lg bg-[#0F4C81] px-4 py-2 font-medium text-white hover:bg-[#0c3c66]"
              >
                2. Konfirmasi &amp; Impor ke DB
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-4">
            {importPreview && (
              <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Hasil Validasi Impor</h4>
                  <StatusBadge status={importPreview.status} />
                </div>
                <div className="grid grid-cols-4 gap-3 font-mono tabular-nums">
                  <div className="rounded-lg bg-slate-50 dark:bg-[#0B0F14] p-2.5">
                    <div className="text-slate-500 text-[11px]">Total Baris</div>
                    <div className="font-bold text-sm">{importPreview.totalRows}</div>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-[#0B0F14] p-2.5">
                    <div className="text-slate-500 text-[11px]">Valid</div>
                    <div className="font-bold text-sm text-emerald-700 dark:text-emerald-400">{importPreview.validRows}</div>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-[#0B0F14] p-2.5">
                    <div className="text-slate-500 text-[11px]">Duplikat Skip</div>
                    <div className="font-bold text-sm text-amber-700 dark:text-amber-400">{importPreview.duplicateRows}</div>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-[#0B0F14] p-2.5">
                    <div className="text-slate-500 text-[11px]">Masuk DB</div>
                    <div className="font-bold text-sm text-[#0F4C81] dark:text-sky-400">{importPreview.importedRows}</div>
                  </div>
                </div>

                {importPreview.previewRows.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                          <th className="py-1.5 pr-2">Baris</th>
                          <th className="py-1.5 px-2">Tanggal / Periode</th>
                          <th className="py-1.5 px-2">Uraian / Kategori</th>
                          <th className="py-1.5 px-2 text-right">Nominal</th>
                          <th className="py-1.5 pl-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {importPreview.previewRows.map((r, i) => (
                          <tr key={i}>
                            <td className="py-1.5 pr-2 font-mono">{String(r.rowNumber)}</td>
                            <td className="py-1.5 px-2 font-mono">{String(r.txDate || r.periodCode || '—')}</td>
                            <td className="py-1.5 px-2">{String(r.desc || r.categoryName || '—')}</td>
                            <td className="py-1.5 px-2 font-mono tabular-nums text-right whitespace-nowrap">
                              {formatCurrencyDisplay(String(r.amount ?? r.budget ?? '0'), String(r.currencyCode ?? r.currency ?? reportingCurrency))}
                            </td>
                            <td className="py-1.5 pl-2"><StatusBadge status={String(r.status)} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3 text-xs">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Riwayat Job Impor Terakhir</h4>
              {importJobs.length === 0 ? (
                <p className="text-slate-500">Belum ada riwayat impor data.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                        <th className="py-1.5 pr-2">File</th>
                        <th className="py-1.5 px-2">Target</th>
                        <th className="py-1.5 px-2">Status</th>
                        <th className="py-1.5 pl-2 text-right">Masuk / Duplikat</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {importJobs.map((j) => (
                        <tr key={String(j.id)}>
                          <td className="py-1.5 pr-2 font-mono">{String(j.file_name)}</td>
                          <td className="py-1.5 px-2">{String(j.target_type)}</td>
                          <td className="py-1.5 px-2"><StatusBadge status={String(j.status)} /></td>
                          <td className="py-1.5 pl-2 font-mono text-right">{String(j.imported_rows)} / {String(j.duplicate_rows)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

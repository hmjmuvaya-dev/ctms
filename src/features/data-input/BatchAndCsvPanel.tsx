import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  Download,
  FileSpreadsheet,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiFetch, ApiError, downloadWithAuth } from '../../lib/apiClient';
import { BankAccount } from '../../types/ctms';
import { BatchImportDomain, BatchImportResponse, BatchRowError } from '../../types/dataInput';
import {
  autoMapCsvHeaders,
  BATCH_COLUMN_SPECS,
  createEmptyBatchRow,
  createSampleBatchRows,
  formatMoneyPreview,
  normalizeNumericInput,
  parseDelimitedText,
} from './dataInputSchemas';

interface BatchAndCsvPanelProps {
  mode: 'batch' | 'csv';
  token: string;
  tenantId: string;
  companyId: string | null;
  companyCurrency: string;
  domain: BatchImportDomain;
  companyBanks: BankAccount[];
  onSaved: (message: string) => void;
  onDomainSwitch?: (next: BatchImportDomain) => void;
  isOrganizationGroup?: boolean;
}

const DOMAIN_LABELS: Record<BatchImportDomain, string> = {
  cash_transactions: 'Transaksi Kas',
  bank_accounts: 'Rekening Bank',
  treasury_instruments: 'Instrumen Treasury',
  ar_ap_items: 'Faktur AR / AP',
  budgets: 'Anggaran (Budget)',
  exchange_rates: 'Kurs Valas (FX)',
  branches: 'Cabang Operasional',
  departments: 'Departemen / Cost Center',
};

export const BatchAndCsvPanel: React.FC<BatchAndCsvPanelProps> = ({
  mode,
  token,
  tenantId,
  companyId,
  companyCurrency,
  domain,
  companyBanks,
  onSaved,
  onDomainSwitch,
  isOrganizationGroup = false,
}) => {
  const today = new Date().toISOString().slice(0, 10);
  const period = today.slice(0, 7);
  const defaultBankName = companyBanks[0]?.accountName ?? '';

  const columns = BATCH_COLUMN_SPECS[domain];
  const makeEmpty = () =>
    createEmptyBatchRow(domain, {
      defaultBankName,
      defaultCurrency: companyCurrency,
      today,
      period,
    });

  // Batch Grid state
  const [rowsByDomain, setRowsByDomain] = useState<Partial<Record<BatchImportDomain, Array<Record<string, string>>>>>({});
  const rows = rowsByDomain[domain] ?? [makeEmpty(), makeEmpty(), makeEmpty()];

  const setRows = (updater: (prev: Array<Record<string, string>>) => Array<Record<string, string>>) => {
    setRowsByDomain((prev) => ({
      ...prev,
      [domain]: updater(prev[domain] ?? [makeEmpty(), makeEmpty(), makeEmpty()]),
    }));
  };

  // Shared execution options & validation state
  const [cashWorkflow, setCashWorkflow] = useState<'APPROVED' | 'PENDING_APPROVAL' | 'DRAFT'>('APPROVED');
  const [skipInvalid, setSkipInvalid] = useState(false);
  const [pasteBoxOpen, setPasteBoxOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [validating, setValidating] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [downloadingTpl, setDownloadingTpl] = useState(false);
  const [lastResult, setLastResult] = useState<BatchImportResponse | null>(null);
  const [panelError, setPanelError] = useState<string | null>(null);

  // CSV importer state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [csvFileName, setCsvFileName] = useState<string | null>(null);
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvRawRows, setCsvRawRows] = useState<string[][]>([]);
  const [columnMap, setColumnMap] = useState<Record<string, string>>({});
  const [isDragging, setIsDragging] = useState(false);

  const errorMap = useMemo(() => {
    const map = new Map<string, string>();
    if (!lastResult?.errors) return map;
    for (const err of lastResult.errors) {
      map.set(`${err.rowIndex}:${err.field}`, err.message);
    }
    return map;
  }, [lastResult]);

  const rowErrorSummary = useMemo(() => {
    const map = new Map<number, BatchRowError[]>();
    if (!lastResult?.errors) return map;
    for (const err of lastResult.errors) {
      const list = map.get(err.rowIndex) ?? [];
      list.push(err);
      map.set(err.rowIndex, list);
    }
    return map;
  }, [lastResult]);

  const numericTotalKey = useMemo(() => {
    if (domain === 'cash_transactions' || domain === 'ar_ap_items') return 'amountDecimal';
    if (domain === 'bank_accounts') return 'balanceDecimal';
    if (domain === 'treasury_instruments') return 'principalDecimal';
    if (domain === 'budgets') return 'budgetDecimal';
    return null;
  }, [domain]);

  const preparePayloadRows = (sourceRows: Array<Record<string, string>>): Array<Record<string, string>> => {
    return sourceRows.map((row) => {
      const clean: Record<string, string> = {};
      for (const col of columns) {
        const val = String(row[col.key] ?? '').trim();
        clean[col.key] = col.type === 'number' ? normalizeNumericInput(val) : val;
      }
      return clean;
    });
  };

  const mappedCsvRows = useMemo(() => {
    if (csvRawRows.length === 0 || csvHeaders.length === 0) return [];
    const headerIdx = new Map<string, number>();
    csvHeaders.forEach((h, idx) => headerIdx.set(h, idx));

    return csvRawRows.map((raw) => {
      const obj: Record<string, string> = {};
      for (const col of columns) {
        const mappedHeader = columnMap[col.key];
        const idx = mappedHeader ? headerIdx.get(mappedHeader) : undefined;
        let val = idx !== undefined ? (raw[idx] ?? '').trim() : '';
        if (!val && col.defaultValue) val = col.defaultValue;
        obj[col.key] = col.type === 'number' ? normalizeNumericInput(val) : val;
      }
      return obj;
    });
  }, [csvRawRows, csvHeaders, columnMap, columns]);

  const activeRowsForCount = mode === 'batch' ? rows : mappedCsvRows;
  const activeTotalAmount = useMemo(() => {
    if (!numericTotalKey) return null;
    let sum = 0;
    for (const r of activeRowsForCount) {
      const norm = normalizeNumericInput(String(r[numericTotalKey] ?? ''));
      const n = Number(norm);
      if (Number.isFinite(n)) sum += n;
    }
    return sum;
  }, [activeRowsForCount, numericTotalKey]);

  const handleDownloadTemplate = async () => {
    setDownloadingTpl(true);
    setPanelError(null);
    try {
      const qs = new URLSearchParams({ tenantId });
      if (companyId) qs.set('companyId', companyId);
      await downloadWithAuth(
        `/api/data-input/template/${domain}?${qs.toString()}`,
        token,
        `template_${domain}_ctms.csv`,
        'Gagal mengunduh template CSV.'
      );
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : 'Gagal mengunduh template CSV.');
    } finally {
      setDownloadingTpl(false);
    }
  };

  const handleApplyPastedText = () => {
    const parsed = parseDelimitedText(pasteText);
    if (parsed.length === 0) {
      setPanelError('Data tempelan kosong. Salin baris dari Excel atau Google Sheets terlebih dahulu.');
      return;
    }
    setPanelError(null);
    // Check if first row looks like headers
    const firstRowMap = autoMapCsvHeaders(parsed[0], domain);
    const matchedCount = Object.keys(firstRowMap).length;
    let imported: Array<Record<string, string>> = [];

    if (matchedCount >= 2 && parsed.length > 1) {
      const headers = parsed[0];
      const idxMap = new Map<string, number>();
      headers.forEach((h, i) => idxMap.set(h, i));
      imported = parsed.slice(1, 501).map((line) => {
        const obj = makeEmpty();
        for (const col of columns) {
          const mapped = firstRowMap[col.key];
          const idx = mapped ? idxMap.get(mapped) : undefined;
          if (idx !== undefined && line[idx] !== undefined && line[idx].trim() !== '') {
            obj[col.key] = col.type === 'number' ? normalizeNumericInput(line[idx]) : line[idx].trim();
          }
        }
        return obj;
      });
    } else {
      imported = parsed.slice(0, 500).map((line) => {
        const obj = makeEmpty();
        columns.forEach((col, i) => {
          if (line[i] !== undefined && line[i].trim() !== '') {
            obj[col.key] = col.type === 'number' ? normalizeNumericInput(line[i]) : line[i].trim();
          }
        });
        return obj;
      });
    }

    setRows(() => imported);
    setLastResult(null);
    setPasteText('');
    setPasteBoxOpen(false);
  };

  const handleCsvFile = async (file: File) => {
    setPanelError(null);
    setLastResult(null);
    if (file.size > 5 * 1024 * 1024) {
      setPanelError('Ukuran berkas melebihi batas maksimum 5 MB.');
      return;
    }
    const text = await file.text();
    const matrix = parseDelimitedText(text);
    if (matrix.length < 2) {
      setPanelError('Berkas CSV harus berisi minimal 1 baris header dan 1 baris data.');
      return;
    }
    const headers = matrix[0].map((h, i) => h.trim() || `Kolom_${i + 1}`);
    const dataRows = matrix.slice(1, 501);
    setCsvFileName(file.name);
    setCsvHeaders(headers);
    setCsvRawRows(dataRows);
    setColumnMap(autoMapCsvHeaders(headers, domain));
    if (matrix.length - 1 > 500) {
      setPanelError(`Berkas memiliki ${matrix.length - 1} baris; hanya 500 baris pertama yang dimuat per batch.`);
    }
  };

  const runBatchRequest = async (dryRun: boolean) => {
    if (domain !== 'exchange_rates' && !companyId) {
      setPanelError('Pilih satu perusahaan target terlebih dahulu di bagian atas.');
      return;
    }

    const payloadRows =
      mode === 'batch'
        ? preparePayloadRows(rows).filter((r) =>
            Object.values(r).some((v) => v.trim() !== '')
          )
        : mappedCsvRows;

    if (payloadRows.length === 0) {
      setPanelError('Belum ada baris data untuk diproses.');
      return;
    }

    setPanelError(null);
    if (dryRun) setValidating(true);
    else setCommitting(true);

    try {
      const res = await apiFetch<BatchImportResponse>('/api/data-input/batch', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: domain === 'exchange_rates' ? null : companyId,
          domain,
          dryRun,
          skipInvalid,
          autoApproveCash: cashWorkflow === 'APPROVED',
          saveCashAsDraft: cashWorkflow === 'DRAFT',
          rows: payloadRows,
        },
      });
      setLastResult(res);

      if (!dryRun && res.insertedCount > 0) {
        if (mode === 'batch') {
          setRows(() => [makeEmpty(), makeEmpty()]);
        } else {
          setCsvFileName(null);
          setCsvHeaders([]);
          setCsvRawRows([]);
        }
        onSaved(res.message);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setPanelError(err.message);
      } else {
        setPanelError('Gagal memproses batch data.');
      }
      // Run dry-run if server returned 400 validation without detailed rows
      if (!dryRun) {
        try {
          const checkRes = await apiFetch<BatchImportResponse>('/api/data-input/batch', {
            method: 'POST',
            token,
            body: {
              tenantId,
              companyId: domain === 'exchange_rates' ? null : companyId,
              domain,
              dryRun: true,
              rows: payloadRows,
            },
          });
          setLastResult(checkRes);
        } catch {
          // ignore secondary error
        }
      }
    } finally {
      setValidating(false);
      setCommitting(false);
    }
  };

  const needsCompanyWarning = domain !== 'exchange_rates' && !companyId;

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE3EC] pb-3 dark:border-[#293544]">
        <div className="flex flex-wrap items-center gap-3">
          {isOrganizationGroup && onDomainSwitch && (
            <div className="inline-flex items-center rounded-lg border border-[#DCE3EC] bg-[#F4F6F9] p-0.5 dark:border-[#293544] dark:bg-[#0B0F14]">
              <button
                type="button"
                onClick={() => {
                  onDomainSwitch('branches');
                  setLastResult(null);
                }}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  domain === 'branches'
                    ? 'bg-white text-slate-900 dark:bg-[#1B2633] dark:text-[#F4F7FB]'
                    : 'text-slate-600 hover:text-slate-900 dark:text-[#A6B1BF] dark:hover:text-[#F4F7FB]'
                }`}
              >
                Cabang
              </button>
              <button
                type="button"
                onClick={() => {
                  onDomainSwitch('departments');
                  setLastResult(null);
                }}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  domain === 'departments'
                    ? 'bg-white text-slate-900 dark:bg-[#1B2633] dark:text-[#F4F7FB]'
                    : 'text-slate-600 hover:text-slate-900 dark:text-[#A6B1BF] dark:hover:text-[#F4F7FB]'
                }`}
              >
                Departemen / Cost Center
              </button>
            </div>
          )}

          <div className="text-xs text-slate-600 dark:text-[#A6B1BF] flex flex-wrap items-center gap-2">
            <span className="font-medium text-slate-900 dark:text-[#F4F7FB]">{DOMAIN_LABELS[domain]}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{activeRowsForCount.length} baris</span>
            {activeTotalAmount !== null && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  Total {formatMoneyPreview(String(activeTotalAmount), companyCurrency)}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {domain === 'cash_transactions' && (
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-[#A6B1BF]">
              <span className="whitespace-nowrap">Status:</span>
              <select
                aria-label="Status posting transaksi kas"
                value={cashWorkflow}
                onChange={(e) => setCashWorkflow(e.target.value as 'APPROVED' | 'PENDING_APPROVAL' | 'DRAFT')}
                className="rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#293544] dark:bg-[#0B0F14] dark:text-[#F4F7FB]"
              >
                <option value="APPROVED">Langsung Approved (update saldo)</option>
                <option value="PENDING_APPROVAL">Ajukan Persetujuan</option>
                <option value="DRAFT">Simpan sebagai Draft</option>
              </select>
            </label>
          )}

          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 dark:text-[#A6B1BF] px-1">
            <input
              type="checkbox"
              checked={skipInvalid}
              onChange={(e) => setSkipInvalid(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-600 accent-[#0891B2] dark:accent-[#28C7D9]"
            />
            <span className="whitespace-nowrap">Lewati baris error</span>
          </label>

          <button
            type="button"
            disabled={downloadingTpl}
            onClick={() => void handleDownloadTemplate()}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#DCE3EC] bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-[#293544] dark:bg-[#111821] dark:text-[#F4F7FB] dark:hover:bg-[#1B2633]"
          >
            <Download className="h-3.5 w-3.5" />
            {downloadingTpl ? 'Mengunduh...' : 'Template CSV'}
          </button>
        </div>
      </div>

      {needsCompanyWarning && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-300/70 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>Pilih satu entitas perusahaan target di pemilih entitas atas sebelum memvalidasi atau menyimpan batch.</span>
        </div>
      )}

      {panelError && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-rose-300/80 bg-rose-50/80 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/30 dark:text-rose-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{panelError}</span>
          </div>
          <button
            type="button"
            onClick={() => setPanelError(null)}
            className="text-xs font-medium underline whitespace-nowrap shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {lastResult && (
        <div
          className={`rounded-lg border px-3.5 py-2.5 text-xs ${
            lastResult.errorCount === 0
              ? 'border-emerald-300/80 bg-emerald-50/70 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/30 dark:text-emerald-200'
              : 'border-amber-300/80 bg-amber-50/70 text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-200'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-medium">
              {lastResult.errorCount === 0 ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              )}
              <span>{lastResult.message}</span>
            </div>
            <div className="font-mono tabular-nums text-[11px] opacity-90">
              Valid: {lastResult.validCount} · Error: {lastResult.errorCount} · Duplikat dilewati: {lastResult.duplicateSkipped}
            </div>
          </div>
          {lastResult.errors.length > 0 && (
            <ul className="mt-2 max-h-32 space-y-1 overflow-y-auto border-t border-current/15 pt-2 text-[11px]">
              {lastResult.errors.slice(0, 20).map((e, idx) => (
                <li key={`${e.rowIndex}-${e.field}-${idx}`} className="font-mono tabular-nums">
                  Baris #{e.rowIndex} ({e.field}): <span className="font-sans">{e.message}</span>
                </li>
              ))}
              {lastResult.errors.length > 20 && (
                <li className="italic">...dan {lastResult.errors.length - 20} pesan error lainnya.</li>
              )}
            </ul>
          )}
        </div>
      )}

      {/* MODE 1: SPREADSHEET BATCH GRID */}
      {mode === 'batch' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setRows((prev) => [...prev, makeEmpty()])}
                className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-[#DCE3EC] bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#293544] dark:bg-[#111821] dark:text-[#F4F7FB] dark:hover:bg-[#1B2633]"
              >
                <Plus className="h-3.5 w-3.5" /> Tambah Baris
              </button>
              <button
                type="button"
                onClick={() =>
                  setRows((prev) => [
                    ...prev,
                    makeEmpty(),
                    makeEmpty(),
                    makeEmpty(),
                    makeEmpty(),
                    makeEmpty(),
                  ])
                }
                className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-[#DCE3EC] bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#293544] dark:bg-[#111821] dark:text-[#F4F7FB] dark:hover:bg-[#1B2633]"
              >
                +5 Baris
              </button>
              <button
                type="button"
                onClick={() => setPasteBoxOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#DCE3EC] bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#293544] dark:bg-[#111821] dark:text-[#F4F7FB] dark:hover:bg-[#1B2633]"
              >
                <ClipboardPaste className="h-3.5 w-3.5" /> Tempel dari Excel
              </button>
              <button
                type="button"
                onClick={() => {
                  setRows(() =>
                    createSampleBatchRows(domain, {
                      defaultBankName,
                      defaultCurrency: companyCurrency,
                      today,
                      period,
                    })
                  );
                  setLastResult(null);
                  setPanelError(null);
                }}
                className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-[#DCE3EC] bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#293544] dark:bg-[#111821] dark:text-[#F4F7FB] dark:hover:bg-[#1B2633]"
              >
                Isi Contoh
              </button>
              <button
                type="button"
                onClick={() => {
                  setRows(() => [makeEmpty(), makeEmpty()]);
                  setLastResult(null);
                  setPanelError(null);
                }}
                className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1.5 text-xs text-slate-500 hover:text-slate-900 dark:text-[#A6B1BF] dark:hover:text-[#F4F7FB]"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Bersihkan
              </button>
            </div>
          </div>

          {pasteBoxOpen && (
            <div className="space-y-2 rounded-lg border border-[#DCE3EC] bg-[#F8FAFC] p-3 dark:border-[#293544] dark:bg-[#0B0F14]">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-800 dark:text-[#F4F7FB]">
                  Tempel data dari Excel / Google Sheets (Tab, koma, atau titik koma — header opsional)
                </span>
                <button
                  type="button"
                  onClick={() => setPasteBoxOpen(false)}
                  className="text-slate-500 hover:text-slate-800 dark:text-[#A6B1BF]"
                >
                  Batal
                </button>
              </div>
              <textarea
                rows={4}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={`Urutan kolom: ${columns.map((c) => c.label).join(' | ')}`}
                className="w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-[#293544] dark:bg-[#111821] dark:text-[#F4F7FB]"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleApplyPastedText}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0891B2] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0e7490] dark:bg-[#28C7D9] dark:text-[#0B0F14] dark:hover:bg-[#3ad3e4]"
                >
                  Muat ke Grid
                </button>
              </div>
            </div>
          )}

          <div className="overflow-x-auto rounded-lg border border-[#DCE3EC] dark:border-[#293544]">
            <table className="min-w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#DCE3EC] bg-[#F8FAFC] text-left text-[11px] font-semibold text-slate-600 dark:border-[#293544] dark:bg-[#111821] dark:text-[#A6B1BF]">
                  <th className="w-10 px-2 py-2.5 text-center font-mono">#</th>
                  {columns.map((col) => (
                    <th key={col.key} className={`px-2 py-2.5 whitespace-nowrap ${col.widthClass ?? ''}`}>
                      {col.label}
                      {col.required && <span className="ml-0.5 text-rose-500">*</span>}
                    </th>
                  ))}
                  <th className="w-20 px-2 py-2.5 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8EDF4] dark:divide-[#1E2A38]">
                {rows.map((row, idx) => {
                  const rowNum = idx + 1;
                  const rowErrs = rowErrorSummary.get(rowNum);
                  return (
                    <tr
                      key={idx}
                      className={`${
                        rowErrs && rowErrs.length > 0
                          ? 'bg-rose-50/40 dark:bg-rose-950/15'
                          : 'bg-white hover:bg-[#F8FAFC] dark:bg-[#151D27] dark:hover:bg-[#1B2633]/60'
                      }`}
                    >
                      <td className="px-2 py-1.5 text-center font-mono tabular-nums text-[11px] text-slate-500 dark:text-[#8C9AB0]">
                        {rowNum}
                      </td>
                      {columns.map((col) => {
                        const cellErr = errorMap.get(`${rowNum}:${col.key}`);
                        const val = row[col.key] ?? '';
                        const baseCls = `w-full rounded border px-2 py-1.5 text-xs transition-colors bg-transparent focus:bg-white dark:focus:bg-[#0B0F14] ${
                          cellErr
                            ? 'border-rose-500 text-rose-700 dark:text-rose-300'
                            : 'border-[#DCE3EC] text-slate-900 dark:border-[#293544] dark:text-[#F4F7FB]'
                        }`;

                        return (
                          <td key={col.key} className="px-1.5 py-1.5 align-top" title={cellErr || undefined}>
                            {col.type === 'select' ? (
                              <select
                                aria-label={`${col.label} baris ${rowNum}`}
                                value={val}
                                onChange={(e) => {
                                  const nextVal = e.target.value;
                                  setRows((prev) =>
                                    prev.map((item, i) => (i === idx ? { ...item, [col.key]: nextVal } : item))
                                  );
                                }}
                                className={baseCls}
                              >
                                {(col.options ?? []).map((opt) => (
                                  <option key={opt} value={opt} className="dark:bg-[#111821]">
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            ) : col.type === 'bank' ? (
                              <select
                                aria-label={`${col.label} baris ${rowNum}`}
                                value={val}
                                onChange={(e) => {
                                  const nextVal = e.target.value;
                                  const matchedBank = companyBanks.find((b) => b.accountName === nextVal);
                                  setRows((prev) =>
                                    prev.map((item, i) =>
                                      i === idx
                                        ? {
                                            ...item,
                                            [col.key]: nextVal,
                                            ...(matchedBank ? { currencyCode: matchedBank.currencyCode } : {}),
                                          }
                                        : item
                                    )
                                  );
                                }}
                                className={baseCls}
                              >
                                <option value="" className="dark:bg-[#111821]">
                                  — Pilih Rekening —
                                </option>
                                {companyBanks.map((b) => (
                                  <option key={b.id} value={b.accountName} className="dark:bg-[#111821]">
                                    {b.accountName} ({b.currencyCode})
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type={col.type === 'date' ? 'date' : col.type === 'period' ? 'month' : 'text'}
                                aria-label={`${col.label} baris ${rowNum}`}
                                value={val}
                                placeholder={col.placeholder}
                                onChange={(e) => {
                                  const nextVal = e.target.value;
                                  setRows((prev) =>
                                    prev.map((item, i) => (i === idx ? { ...item, [col.key]: nextVal } : item))
                                  );
                                }}
                                className={`${baseCls} ${
                                  col.type === 'number' ? 'text-right font-mono tabular-nums' : ''
                                }`}
                              />
                            )}
                            {cellErr && (
                              <p className="mt-0.5 text-[10px] leading-tight text-rose-600 dark:text-rose-400">
                                {cellErr}
                              </p>
                            )}
                          </td>
                        );
                      })}
                      <td className="px-1.5 py-1.5 text-center">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            aria-label={`Duplikat baris ${rowNum}`}
                            onClick={() =>
                              setRows((prev) => {
                                const copy = [...prev];
                                copy.splice(idx + 1, 0, { ...row });
                                return copy;
                              })
                            }
                            className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#1B2633] dark:hover:text-[#F4F7FB]"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Hapus baris ${rowNum}`}
                            disabled={rows.length <= 1}
                            onClick={() =>
                              setRows((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="rounded p-1 text-slate-500 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30 dark:hover:bg-rose-950/30 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODE 2: CSV / TSV FILE IMPORTER */}
      {mode === 'csv' && (
        <div className="space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void handleCsvFile(f);
            }}
            className={`flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-6 py-8 text-center transition-colors ${
              isDragging
                ? 'border-[#0891B2] bg-cyan-50/50 dark:border-[#28C7D9] dark:bg-cyan-950/20'
                : 'border-[#CBD5E1] bg-[#F8FAFC] dark:border-[#344356] dark:bg-[#0B0F14]/60'
            }`}
          >
            <FileSpreadsheet className="h-7 w-7 text-slate-500 dark:text-[#8C9AB0]" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-slate-800 dark:text-[#F4F7FB]">
                {csvFileName
                  ? `${csvFileName} · ${csvRawRows.length} baris dimuat`
                  : `Unggah berkas CSV / TSV untuk ${DOMAIN_LABELS[domain]}`}
              </p>
              <p className="text-xs text-slate-500 dark:text-[#A6B1BF]">
                Tarik dan lepas berkas di sini, atau pilih dari komputer (maks. 500 baris · pemisah koma, titik koma, atau tab otomatis terdeteksi).
              </p>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleCsvFile(f);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0891B2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0e7490] dark:bg-[#28C7D9] dark:text-[#0B0F14] dark:hover:bg-[#3ad3e4]"
              >
                <Upload className="h-3.5 w-3.5" />
                {csvFileName ? 'Ganti Berkas' : 'Pilih Berkas CSV'}
              </button>
              {csvFileName && (
                <button
                  type="button"
                  onClick={() => {
                    setCsvFileName(null);
                    setCsvHeaders([]);
                    setCsvRawRows([]);
                    setLastResult(null);
                  }}
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-[#DCE3EC] px-3 py-2 text-xs text-slate-600 hover:bg-slate-100 dark:border-[#293544] dark:text-[#A6B1BF] dark:hover:bg-[#1B2633]"
                >
                  Hapus
                </button>
              )}
            </div>
          </div>

          {csvHeaders.length > 0 && (
            <>
              <div className="space-y-2 border-t border-[#DCE3EC] pt-3 dark:border-[#293544]">
                <h4 className="text-xs font-semibold text-slate-800 dark:text-[#F4F7FB]">
                  Pemetaan Kolom Otomatis
                </h4>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {columns.map((col) => (
                    <label key={col.key} className="space-y-1 text-[11px]">
                      <span className="block text-slate-600 dark:text-[#A6B1BF]">
                        {col.label}
                        {col.required && <span className="ml-0.5 text-rose-500">*</span>}
                      </span>
                      <select
                        value={columnMap[col.key] ?? ''}
                        onChange={(e) =>
                          setColumnMap((prev) => ({ ...prev, [col.key]: e.target.value }))
                        }
                        className="w-full rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-[#293544] dark:bg-[#0B0F14] dark:text-[#F4F7FB]"
                      >
                        <option value="">— {col.defaultValue ? `Default (${col.defaultValue})` : 'Tidak dipetakan'} —</option>
                        {csvHeaders.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-600 dark:text-[#A6B1BF]">
                  <span>Pratinjau {Math.min(10, mappedCsvRows.length)} dari {mappedCsvRows.length} baris pertama</span>
                  <span>Angka format Indonesia (1.500.000,50) dinormalisasi otomatis</span>
                </div>
                <div className="overflow-x-auto rounded-lg border border-[#DCE3EC] dark:border-[#293544]">
                  <table className="min-w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#DCE3EC] bg-[#F8FAFC] text-left text-[11px] font-semibold text-slate-600 dark:border-[#293544] dark:bg-[#111821] dark:text-[#A6B1BF]">
                        <th className="px-2.5 py-2 font-mono">#</th>
                        {columns.map((col) => (
                          <th key={col.key} className="px-2.5 py-2 whitespace-nowrap">
                            {col.label}
                          </th>
                        ))}
                        <th className="px-2.5 py-2 whitespace-nowrap">Status Validasi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8EDF4] dark:divide-[#1E2A38]">
                      {mappedCsvRows.slice(0, 10).map((r, i) => {
                        const rowNum = i + 1;
                        const errs = rowErrorSummary.get(rowNum);
                        return (
                          <tr key={i} className="bg-white dark:bg-[#151D27]">
                            <td className="px-2.5 py-2 font-mono tabular-nums text-slate-500">{rowNum}</td>
                            {columns.map((col) => (
                              <td
                                key={col.key}
                                className={`px-2.5 py-2 whitespace-nowrap ${
                                  col.type === 'number' ? 'text-right font-mono tabular-nums' : ''
                                } ${
                                  errorMap.has(`${rowNum}:${col.key}`)
                                    ? 'text-rose-600 dark:text-rose-400 font-medium'
                                    : 'text-slate-800 dark:text-[#F4F7FB]'
                                }`}
                              >
                                {r[col.key] || '—'}
                              </td>
                            ))}
                            <td className="px-2.5 py-2 whitespace-nowrap text-[11px]">
                              {!lastResult ? (
                                <span className="text-slate-500 dark:text-[#8C9AB0]">Belum dicek</span>
                              ) : errs && errs.length > 0 ? (
                                <span className="text-rose-600 dark:text-rose-400 font-medium">
                                  Error ({errs.length})
                                </span>
                              ) : (
                                <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                                  Valid
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Action Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#DCE3EC] pt-3 dark:border-[#293544]">
        <p className="text-xs text-slate-500 dark:text-[#A6B1BF]">
          Transaksi disimpan secara atomik ke SQLite (rollback otomatis jika gagal) dan langsung memperbarui seluruh dashboard.
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={validating || committing || needsCompanyWarning || activeRowsForCount.length === 0}
            onClick={() => void runBatchRequest(true)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-[#DCE3EC] bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-[#293544] dark:bg-[#111821] dark:text-[#F4F7FB] dark:hover:bg-[#1B2633]"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {validating ? 'Memvalidasi...' : 'Validasi (Dry-Run)'}
          </button>
          <button
            type="button"
            disabled={validating || committing || needsCompanyWarning || activeRowsForCount.length === 0}
            onClick={() => void runBatchRequest(false)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-[#0891B2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0e7490] disabled:opacity-50 dark:bg-[#28C7D9] dark:text-[#0B0F14] dark:hover:bg-[#3ad3e4]"
          >
            <Save className="h-3.5 w-3.5" />
            {committing ? 'Menyimpan...' : `Simpan ${activeRowsForCount.length} Baris`}
          </button>
        </div>
      </div>
    </div>
  );
};

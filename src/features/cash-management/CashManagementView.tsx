import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Download,
  Check,
  X as XIcon,
  AlertCircle,
  Send,
  RotateCcw,
  Ban,
  Power,
  Trash2,
  Camera,
  Eye,
  ChevronLeft,
  ChevronRight,
  Edit3,
  ArrowLeftRight,
  Paperclip,
  Upload,
  Printer,
} from 'lucide-react';
import { apiFetch, ApiError, downloadCsvWithAuth, downloadWithAuth } from '../../lib/apiClient';
import { CashCalendarView } from './CashCalendarView';
import {
  CalculationMetadata,
  CashFlowGrouping,
  DetailedCashPositionOutput,
  DirectCashFlowReportResult,
} from '../../lib/financial-engine/calculation-types';
import { formatCurrencyDisplay } from '../../lib/financial-engine/decimalUtils';
import {
  BankAccount,
  CashTransaction,
  ChartOfAccountItem,
  Company,
  CurrencyCode,
  TransactionAttachmentItem,
} from '../../types/ctms';
import { AnalyticsPayload } from '../dashboard/ExecutiveDashboardView';
import { ConfirmDialog, EmptyState, KpiCard, StatusBadge } from '../../components/UiPrimitives';

const ALL_CURRENCIES: CurrencyCode[] = ['IDR', 'USD', 'SGD', 'EUR', 'JPY', 'CNY', 'AUD', 'GBP'];

interface RawSnapshotRow {
  id: string;
  snapshot_date: string;
  currency_code: CurrencyCode;
  total_cash: string;
  available_cash: string;
  excess_cash: string;
  required_liquidity: string | null;
  cash_position_gap: string | null;
  calculation_version: string;
  calculated_at: string;
}

export const CashManagementView: React.FC<{
  token: string;
  tenantId: string;
  companies: Company[];
  selectedCompanyId: string | null;
  accounts: BankAccount[];
  transactions: CashTransaction[];
  analytics: AnalyticsPayload | null;
  onRefresh: () => void;
  onInspectFormula: (id: string) => void;
}> = ({
  token,
  tenantId,
  companies,
  selectedCompanyId,
  accounts,
  transactions,
  analytics,
  onRefresh,
  onInspectFormula,
}) => {
  const [subTab, setSubTab] = useState<'LEDGER' | 'POSITION' | 'CASHFLOW' | 'CALENDAR'>('LEDGER');

  // Ledger filters & pagination
  const [filterDir, setFilterDir] = useState<'ALL' | 'INFLOW' | 'OUTFLOW'>('ALL');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [filterCurrency, setFilterCurrency] = useState<string>('ALL');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [sortDesc, setSortDesc] = useState<boolean>(true);
  const [page, setPage] = useState<number>(1);
  const pageSize = 10;

  const [showAccountForm, setShowAccountForm] = useState(false);
  const [showTxForm, setShowTxForm] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // COA reference list
  const [coaItems, setCoaItems] = useState<ChartOfAccountItem[]>([]);

  // Modals
  const [detailTx, setDetailTx] = useState<CashTransaction | null>(null);
  const [detailAttachments, setDetailAttachments] = useState<TransactionAttachmentItem[]>([]);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [confirmReverseTx, setConfirmReverseTx] = useState<CashTransaction | null>(null);
  const [drillDownTitle, setDrillDownTitle] = useState<string | null>(null);
  const [drillDownTxIds, setDrillDownTxIds] = useState<string[]>([]);

  // Edit Bank Account Modal State
  const [editingAccount, setEditingAccount] = useState<BankAccount | null>(null);
  const [editAccName, setEditAccName] = useState('');
  const [editAccBankName, setEditAccBankName] = useState('');
  const [editAccHolder, setEditAccHolder] = useState('');
  const [editAccDesc, setEditAccDesc] = useState('');
  const [editAccType, setEditAccType] = useState<BankAccount['accountType']>('OPERATING');
  const [editAccRestricted, setEditAccRestricted] = useState('0.00');
  const [editAccMinOp, setEditAccMinOp] = useState('0.00');

  // Edit Draft Transaction Modal State
  const [editingDraftTx, setEditingDraftTx] = useState<CashTransaction | null>(null);
  const [editTxBankId, setEditTxBankId] = useState('');
  const [editTxCoaId, setEditTxCoaId] = useState('');
  const [editTxDirection, setEditTxDirection] = useState<'INFLOW' | 'OUTFLOW'>('INFLOW');
  const [editTxCategory, setEditTxCategory] = useState<'OPERATING' | 'INVESTING' | 'FINANCING'>('OPERATING');
  const [editTxLineType, setEditTxLineType] = useState('CUSTOMER_COLLECTION');
  const [editTxDescription, setEditTxDescription] = useState('');
  const [editTxCounterparty, setEditTxCounterparty] = useState('');
  const [editTxAmount, setEditTxAmount] = useState('');
  const [editTxDate, setEditTxDate] = useState('');

  // Internal Bank Transfer State
  const [trfCompanyId, setTrfCompanyId] = useState(selectedCompanyId || companies[0]?.id || '');
  const [trfFromId, setTrfFromId] = useState(accounts[0]?.id || '');
  const [trfToId, setTrfToId] = useState(accounts[1]?.id || accounts[0]?.id || '');
  const [trfAmount, setTrfAmount] = useState('');
  const [trfDate, setTrfDate] = useState('2026-11-29');
  const [trfDescription, setTrfDescription] = useState('');
  const [trfRef, setTrfRef] = useState('');
  const [trfSaveDraft, setTrfSaveDraft] = useState(false);
  const [trfAutoApprove, setTrfAutoApprove] = useState(true);

  const defaultCompanyId = selectedCompanyId || companies[0]?.id || '';
  const cur: CurrencyCode = analytics?.reportingCurrency ?? 'IDR';

  // Account Form
  const [accCompanyId, setAccCompanyId] = useState(defaultCompanyId);
  const [accountName, setAccountName] = useState('');
  const [bankName, setBankName] = useState('');
  const [accountHolder, setAccountHolder] = useState('');
  const [accountDescription, setAccountDescription] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountType, setAccountType] = useState<BankAccount['accountType']>('OPERATING');
  const [accCurrency, setAccCurrency] = useState<CurrencyCode>('IDR');
  const [balanceDecimal, setBalanceDecimal] = useState('0.00');
  const [restrictedDecimal, setRestrictedDecimal] = useState('0.00');
  const [minOpDecimal, setMinOpDecimal] = useState('0.00');

  // Transaction Form
  const [txCompanyId, setTxCompanyId] = useState(defaultCompanyId);
  const [txBankId, setTxBankId] = useState(accounts[0]?.id || '');
  const [txCoaId, setTxCoaId] = useState('');
  const [direction, setDirection] = useState<'INFLOW' | 'OUTFLOW'>('INFLOW');
  const [category, setCategory] = useState<'OPERATING' | 'INVESTING' | 'FINANCING'>('OPERATING');
  const [directLineType, setDirectLineType] = useState('CUSTOMER_COLLECTION');
  const [description, setDescription] = useState('');
  const [counterparty, setCounterparty] = useState('');
  const [txCurrency, setTxCurrency] = useState<CurrencyCode>('IDR');
  const [amountDecimal, setAmountDecimal] = useState('');
  const [transactionDate, setTransactionDate] = useState('2026-11-29');
  const [saveAsDraft, setSaveAsDraft] = useState(false);
  const [autoApprove, setAutoApprove] = useState(false);

  // Position & Snapshot State
  const [cutoffDate, setCutoffDate] = useState('2026-11-29');
  const [requiredLiquidityInput, setRequiredLiquidityInput] = useState('');
  const [positionResult, setPositionResult] = useState<CalculationMetadata<DetailedCashPositionOutput> | null>(null);
  const [snapshots, setSnapshots] = useState<RawSnapshotRow[]>([]);

  // Direct Cash Flow Report State
  const [cfGrouping, setCfGrouping] = useState<CashFlowGrouping>('MONTHLY');
  const [cfStartDate, setCfStartDate] = useState('2026-01-01');
  const [cfEndDate, setCfEndDate] = useState('2026-12-31');
  const [cfBranchId, setCfBranchId] = useState('');
  const [cfCategory, setCfCategory] = useState('');
  const [cfSearch, setCfSearch] = useState('');
  const [branchesList, setBranchesList] = useState<Array<{ id: string; companyId: string; code: string; name: string }>>([]);
  const [cfReport, setCfReport] = useState<CalculationMetadata<DirectCashFlowReportResult> | null>(null);

  const loadPositionAndSnapshots = async () => {
    if (!tenantId) return;
    try {
      const qs = new URLSearchParams({
        tenantId,
        currency: cur,
        cutoffDate,
      });
      if (selectedCompanyId) qs.set('companyId', selectedCompanyId);
      if (requiredLiquidityInput.trim()) qs.set('requiredLiquidity', requiredLiquidityInput.trim());

      const snapQs = new URLSearchParams({ tenantId });
      if (selectedCompanyId) snapQs.set('companyId', selectedCompanyId);

      const [posRes, snapRes] = await Promise.all([
        apiFetch<CalculationMetadata<DetailedCashPositionOutput>>(`/api/cash/position?${qs.toString()}`, { token }),
        apiFetch<{ snapshots: RawSnapshotRow[] }>(`/api/cash/position/snapshots?${snapQs.toString()}`, { token }),
      ]);
      setPositionResult(posRes);
      setSnapshots(snapRes.snapshots);
    } catch {
      // handled cleanly
    }
  };

  const loadCashFlowReport = async () => {
    if (!tenantId) return;
    try {
      const qs = new URLSearchParams({
        tenantId,
        currency: cur,
        grouping: cfGrouping,
        startDate: cfStartDate,
        endDate: cfEndDate,
        excludeIntercompany: 'true',
      });
      if (selectedCompanyId) qs.set('companyId', selectedCompanyId);
      if (cfBranchId) qs.set('branchId', cfBranchId);
      if (cfCategory) qs.set('category', cfCategory);
      if (cfSearch.trim()) qs.set('search', cfSearch.trim());
      const res = await apiFetch<CalculationMetadata<DirectCashFlowReportResult>>(
        `/api/cash/cash-flow-report?${qs.toString()}`,
        { token }
      );
      setCfReport(res);
    } catch {
      // handled cleanly
    }
  };

  const handleExportCashFlow = async (format: 'csv' | 'xlsx') => {
    try {
      const qs = new URLSearchParams({
        tenantId,
        reportCode: 'DIRECT_CASH_FLOW',
        format,
        currency: cur,
        periodCode: cfStartDate.slice(0, 7),
        referenceDate: cfEndDate,
      });
      if (selectedCompanyId) qs.set('companyId', selectedCompanyId);
      await downloadCsvWithAuth(
        `/api/phase2/reports/export?${qs.toString()}`,
        token,
        `ctms-direct-cash-flow-${cfGrouping.toLowerCase()}.${format}`
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : `Gagal mengekspor laporan ${format.toUpperCase()}.`);
    }
  };

  useEffect(() => {
    if (!tenantId) return;
    apiFetch<{ accounts: ChartOfAccountItem[] }>(`/api/master-data/coa?tenantId=${tenantId}`, { token })
      .then((res) => setCoaItems(res.accounts.filter((a) => a.isActive)))
      .catch(() => setCoaItems([]));
    apiFetch<{ branches?: Array<Record<string, unknown>> }>(`/api/org/overview?tenantId=${tenantId}`, { token })
      .then((res) =>
        setBranchesList(
          (res.branches ?? []).map((b) => ({
            id: String(b.id),
            companyId: String(b.company_id ?? b.companyId ?? ''),
            code: String(b.code ?? ''),
            name: String(b.name ?? ''),
          }))
        )
      )
      .catch(() => setBranchesList([]));
  }, [tenantId, token]);

  useEffect(() => {
    if (!detailTx) {
      setDetailAttachments([]);
      return;
    }
    apiFetch<{ attachments: TransactionAttachmentItem[] }>(`/api/cash/transactions/${detailTx.id}/attachments`, { token })
      .then((res) => setDetailAttachments(res.attachments))
      .catch(() => setDetailAttachments([]));
  }, [detailTx, token]);

  useEffect(() => {
    if (subTab === 'POSITION') void loadPositionAndSnapshots();
    if (subTab === 'CASHFLOW') void loadCashFlowReport();
  }, [subTab, tenantId, selectedCompanyId, cur, cutoffDate, cfGrouping, cfStartDate, cfEndDate, cfBranchId, cfCategory, cfSearch]);

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/cash/accounts', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: accCompanyId || defaultCompanyId,
          accountName,
          bankName,
          accountHolder: accountHolder.trim() || undefined,
          description: accountDescription.trim() || undefined,
          accountNumber,
          accountType,
          currencyCode: accCurrency,
          balanceDecimal,
          restrictedDecimal,
          minimumOperatingDecimal: minOpDecimal,
        },
      });
      setShowAccountForm(false);
      setAccountName('');
      setBankName('');
      setAccountHolder('');
      setAccountDescription('');
      setAccountNumber('');
      setSuccess('Rekening bank berhasil ditambahkan (nomor rekening terenkripsi & termasking).');
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menambah rekening bank.');
    } finally {
      setSubmitting(false);
    }
  };

  const openEditAccount = (acc: BankAccount) => {
    setEditingAccount(acc);
    setEditAccName(acc.accountName);
    setEditAccBankName(acc.bankName);
    setEditAccHolder(acc.accountHolder || '');
    setEditAccDesc(acc.description || '');
    setEditAccType(acc.accountType);
    setEditAccRestricted(acc.restrictedDecimal);
    setEditAccMinOp(acc.minimumOperatingDecimal);
  };

  const handleUpdateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAccount) return;
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      await apiFetch(`/api/cash/accounts/${editingAccount.id}`, {
        method: 'PATCH',
        token,
        body: {
          accountName: editAccName,
          bankName: editAccBankName,
          accountHolder: editAccHolder,
          description: editAccDesc,
          accountType: editAccType,
          restrictedDecimal: editAccRestricted,
          minimumOperatingDecimal: editAccMinOp,
        },
      });
      setEditingAccount(null);
      setSuccess('Detail rekening bank berhasil diperbarui.');
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memperbarui rekening bank.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleAccountStatus = async (accountId: string) => {
    setError(null);
    setSuccess(null);
    try {
      const res = await apiFetch<{ status: string }>(`/api/cash/accounts/${accountId}/status`, {
        method: 'PATCH',
        token,
      });
      setSuccess(`Status rekening diperbarui menjadi ${res.status}.`);
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengubah status rekening.');
    }
  };

  const handleDeleteAccount = async (accountId: string) => {
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/cash/accounts/${accountId}`, {
        method: 'DELETE',
        token,
      });
      setSuccess('Rekening bank kosong berhasil dihapus.');
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menghapus rekening.');
    }
  };

  const handleCreateTx = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      const targetCompany = txCompanyId || defaultCompanyId;
      const targetBank = txBankId || accounts.find((a) => a.companyId === targetCompany)?.id || accounts[0]?.id;
      const res = await apiFetch<{ id: string; transactionNumber: string; status: string }>('/api/cash/transactions', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: targetCompany,
          bankAccountId: targetBank,
          coaId: txCoaId || null,
          direction,
          category,
          directLineType,
          description,
          counterparty,
          currencyCode: txCurrency,
          amountDecimal,
          transactionDate,
          saveAsDraft,
          autoApprove: saveAsDraft ? false : autoApprove,
          idempotencyKey: `ui-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        },
      });
      setShowTxForm(false);
      setDescription('');
      setCounterparty('');
      setAmountDecimal('');
      setTxCoaId('');
      setSuccess(`Transaksi ${res.transactionNumber || ''} tercatat dengan status ${res.status}.`);
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mencatat transaksi kas.');
    } finally {
      setSubmitting(false);
    }
  };

  const openEditDraft = (tx: CashTransaction) => {
    setEditingDraftTx(tx);
    setEditTxBankId(tx.bankAccountId);
    setEditTxCoaId(tx.coaId || '');
    setEditTxDirection(tx.direction);
    setEditTxCategory(tx.category);
    setEditTxLineType(tx.directLineType);
    setEditTxDescription(tx.description);
    setEditTxCounterparty(tx.counterparty);
    setEditTxAmount(tx.amountDecimal);
    setEditTxDate(tx.transactionDate);
  };

  const handleUpdateDraftTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDraftTx) return;
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      await apiFetch(`/api/cash/transactions/${editingDraftTx.id}`, {
        method: 'PATCH',
        token,
        body: {
          bankAccountId: editTxBankId,
          coaId: editTxCoaId || null,
          direction: editTxDirection,
          category: editTxCategory,
          directLineType: editTxLineType,
          description: editTxDescription,
          counterparty: editTxCounterparty,
          amountDecimal: editTxAmount,
          transactionDate: editTxDate,
        },
      });
      setEditingDraftTx(null);
      setSuccess('Transaksi DRAFT berhasil diperbarui.');
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memperbarui transaksi DRAFT.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      const targetCompany = trfCompanyId || defaultCompanyId;
      const res = await apiFetch<{ transferLinkId: string; status: string }>('/api/cash/transfers', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: targetCompany,
          fromBankAccountId: trfFromId,
          toBankAccountId: trfToId,
          amountDecimal: trfAmount,
          transferDate: trfDate,
          description: trfDescription,
          referenceNumber: trfRef.trim() || undefined,
          saveAsDraft: trfSaveDraft,
          autoApprove: trfSaveDraft ? false : trfAutoApprove,
          idempotencyKey: `trf-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        },
      });
      setShowTransferModal(false);
      setTrfAmount('');
      setTrfDescription('');
      setTrfRef('');
      setSuccess(`Transfer antar rekening (${res.status}) berhasil dicatat secara atomik.`);
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mencatat transfer antar rekening.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUploadAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!detailTx || !e.target.files || e.target.files.length === 0) return;
    const file = e.target.files[0];
    e.target.value = '';
    setError(null);
    setSuccess(null);

    const allowedTypes = ['application/pdf', 'image/png', 'image/jpeg'];
    if (!allowedTypes.includes(file.type)) {
      setError('Tipe lampiran harus PDF, PNG, atau JPG/JPEG.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Ukuran file lampiran maksimal 5 MB.');
      return;
    }

    setUploadingAttachment(true);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal membaca file.'));
        reader.readAsDataURL(file);
      });
      await apiFetch(`/api/cash/transactions/${detailTx.id}/attachments`, {
        method: 'POST',
        token,
        body: {
          fileName: file.name,
          mimeType: file.type,
          dataBase64,
        },
      });
      const updated = await apiFetch<{ attachments: TransactionAttachmentItem[] }>(
        `/api/cash/transactions/${detailTx.id}/attachments`,
        { token }
      );
      setDetailAttachments(updated.attachments);
      setSuccess(`Lampiran "${file.name}" berhasil diunggah dan diverifikasi.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengunggah lampiran transaksi.');
    } finally {
      setUploadingAttachment(false);
    }
  };

  const handleDownloadAttachment = async (att: TransactionAttachmentItem) => {
    setError(null);
    try {
      await downloadWithAuth(
        `/api/cash/attachments/${encodeURIComponent(att.id)}/download`,
        token,
        att.fileName,
        'Gagal mengunduh lampiran.'
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengunduh lampiran.');
    }
  };

  const handleDecision = async (txId: string, decision: 'APPROVED' | 'REJECTED') => {
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/cash/transactions/${txId}/decision`, {
        method: 'POST',
        token,
        body: { decision },
      });
      setSuccess(`Transaksi berhasil diproses (${decision}).`);
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memproses persetujuan.');
    }
  };

  const handleSubmitDraft = async (txId: string) => {
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/cash/transactions/${txId}/submit`, { method: 'POST', token });
      setSuccess('Draft transaksi diajukan (SUBMITTED) untuk persetujuan Checker.');
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengajukan draft transaksi.');
    }
  };

  const handleCancelTx = async (txId: string) => {
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/cash/transactions/${txId}/cancel`, { method: 'POST', token });
      setSuccess('Transaksi berhasil dibatalkan (CANCELLED).');
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal membatalkan transaksi.');
    }
  };

  const handleConfirmReverse = async () => {
    if (!confirmReverseTx) return;
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/cash/transactions/${confirmReverseTx.id}/reverse`, { method: 'POST', token });
      setSuccess('Jurnal reversal berhasil diposting dan saldo rekening diperbarui.');
      setConfirmReverseTx(null);
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal membuat reversal transaksi.');
      setConfirmReverseTx(null);
    }
  };

  const handleSaveSnapshot = async () => {
    setError(null);
    setSuccess(null);
    try {
      await apiFetch('/api/cash/position/snapshots/refresh', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: selectedCompanyId,
          currency: cur,
          snapshotDate: cutoffDate,
          requiredLiquidity: requiredLiquidityInput.trim() || null,
        },
      });
      setSuccess(`Snapshot posisi kas per ${cutoffDate} (${cur}) berhasil disimpan.`);
      await loadPositionAndSnapshots();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyimpan snapshot posisi kas.');
    }
  };

  const handleExport = async () => {
    try {
      const qs = new URLSearchParams({ tenantId });
      if (selectedCompanyId) qs.set('companyId', selectedCompanyId);
      await downloadCsvWithAuth(`/api/reports/export-csv?${qs.toString()}`, token, 'ctms-cash-transactions.csv');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengekspor CSV.');
    }
  };

  const filteredTx = useMemo(() => {
    const base = transactions.filter((t) => {
      if (filterDir !== 'ALL' && t.direction !== filterDir) return false;
      if (filterStatus !== 'ALL') {
        if (filterStatus === 'QUEUE') {
          if (t.status !== 'PENDING_APPROVAL' && t.status !== 'SUBMITTED') return false;
        } else if (t.status !== filterStatus) {
          return false;
        }
      }
      if (filterCurrency !== 'ALL' && t.currencyCode !== filterCurrency) return false;
      if (dateFrom && t.transactionDate < dateFrom) return false;
      if (dateTo && t.transactionDate > dateTo) return false;
      return true;
    });
    return [...base].sort((a, b) =>
      sortDesc
        ? b.transactionDate.localeCompare(a.transactionDate)
        : a.transactionDate.localeCompare(b.transactionDate)
    );
  }, [transactions, filterDir, filterStatus, filterCurrency, dateFrom, dateTo, sortDesc]);

  const totalPages = Math.max(1, Math.ceil(filteredTx.length / pageSize));
  const pagedTx = filteredTx.slice((page - 1) * pageSize, page * pageSize);

  const drillDownTransactions = useMemo(
    () => transactions.filter((t) => drillDownTxIds.includes(t.id)),
    [transactions, drillDownTxIds]
  );

  return (
    <div className="space-y-6">
      {/* Sub-Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800">
          {[
            { id: 'LEDGER', label: 'Rekening & Buku Kas' },
            { id: 'POSITION', label: 'Cash Position & Snapshot' },
            { id: 'CASHFLOW', label: 'Laporan Arus Kas Direct' },
            { id: 'CALENDAR', label: 'Kalender Kas & Berulang' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id as typeof subTab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                subTab === tab.id
                  ? 'bg-white dark:bg-[#151D27] text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/60 p-3 text-xs text-red-700 dark:text-red-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/50 p-3 text-xs text-emerald-800 dark:text-emerald-300">
          {success}
        </div>
      )}

      {analytics && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            title="Total Cash (On Hand + Bank)"
            value={formatCurrencyDisplay(analytics.cashPosition.totalCash, cur)}
            subtitle={`Bank: ${formatCurrencyDisplay(analytics.cashPosition.bankBalance, cur)}`}
            formulaId="TOTAL_CASH"
            onInspectFormula={onInspectFormula}
          />
          <KpiCard
            title="Available Cash"
            value={formatCurrencyDisplay(analytics.cashPosition.availableCash, cur)}
            subtitle={`Blocked: ${formatCurrencyDisplay(analytics.cashPosition.blockedCash, cur)}`}
            formulaId="AVAILABLE_CASH"
            tone="positive"
            onInspectFormula={onInspectFormula}
          />
          <KpiCard
            title="Excess Cash"
            value={formatCurrencyDisplay(analytics.cashPosition.excessCash, cur)}
            subtitle={`Min Operating: ${formatCurrencyDisplay(analytics.cashPosition.minimumOperatingCash, cur)}`}
            formulaId="EXCESS_CASH"
            tone={Number(analytics.cashPosition.excessCash) < 0 ? 'warning' : 'positive'}
            onInspectFormula={onInspectFormula}
          />
          <KpiCard
            title="Saldo Kas Akhir (Ending Cash)"
            value={formatCurrencyDisplay(analytics.cashFlow.endingCash, cur)}
            subtitle={`Inflow: ${formatCurrencyDisplay(analytics.cashFlow.totalCashInflow, cur)}`}
            formulaId="NET_CASH_FLOW"
            onInspectFormula={onInspectFormula}
          />
        </div>
      )}

      {/* SUBTAB 1: LEDGER (BANK ACCOUNTS + TRANSACTIONS) */}
      {subTab === 'LEDGER' && (
        <>
          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Rekening Bank &amp; Kas</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Nomor rekening terenkripsi AES-256-GCM. Saldo asli dikonversi otomatis ke {cur}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAccountForm((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F4C81] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0c3c66] whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Rekening
              </button>
            </div>

            {showAccountForm && (
              <form
                onSubmit={handleCreateAccount}
                className="mb-5 p-4 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] grid grid-cols-1 sm:grid-cols-3 gap-3"
              >
                <select
                  value={accCompanyId}
                  onChange={(e) => setAccCompanyId(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 text-xs"
                >
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <input
                  required
                  placeholder="Nama Rekening (cth: Giro Ops BCA)"
                  value={accountName}
                  onChange={(e) => setAccountName(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 text-xs"
                />
                <input
                  required
                  placeholder="Nama Bank"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 text-xs"
                />
                <input
                  required
                  placeholder="Nomor Rekening"
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 text-xs"
                />
                <select
                  value={accountType}
                  onChange={(e) => setAccountType(e.target.value as BankAccount['accountType'])}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 text-xs"
                >
                  <option value="OPERATING">OPERATING</option>
                  <option value="TREASURY_POOL">TREASURY_POOL</option>
                  <option value="CASH_ON_HAND">CASH_ON_HAND</option>
                  <option value="ESCROW">ESCROW</option>
                </select>
                <select
                  value={accCurrency}
                  onChange={(e) => setAccCurrency(e.target.value as CurrencyCode)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 text-xs"
                >
                  {ALL_CURRENCIES.map((code) => (
                    <option key={code} value={code}>{code}</option>
                  ))}
                </select>
                <input
                  required
                  placeholder="Saldo Awal (cth: 500000000.00)"
                  value={balanceDecimal}
                  onChange={(e) => setBalanceDecimal(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 text-xs font-mono"
                />
                <input
                  placeholder="Kas Terbatas (Restricted)"
                  value={restrictedDecimal}
                  onChange={(e) => setRestrictedDecimal(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 text-xs font-mono"
                />
                <input
                  placeholder="Minimum Operating Cash"
                  value={minOpDecimal}
                  onChange={(e) => setMinOpDecimal(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 text-xs font-mono"
                />
                <input
                  placeholder="Pemilik Rekening (Account Holder)"
                  value={accountHolder}
                  onChange={(e) => setAccountHolder(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 text-xs"
                />
                <input
                  placeholder="Keterangan Rekening (opsional)"
                  value={accountDescription}
                  onChange={(e) => setAccountDescription(e.target.value)}
                  className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 text-xs"
                />
                <div className="sm:col-span-3 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAccountForm(false)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-lg bg-[#0F4C81] px-4 py-1.5 text-xs font-medium text-white"
                  >
                    {submitting ? 'Menyimpan...' : 'Simpan Rekening'}
                  </button>
                </div>
              </form>
            )}

            {accounts.length === 0 ? (
              <EmptyState
                title="Belum Ada Rekening Bank"
                description="Tambahkan rekening bank atau kas operasional untuk menghitung Posisi Kas."
                actionLabel="Tambah Rekening Pertama"
                onAction={() => setShowAccountForm(true)}
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 pr-3 font-medium">Rekening</th>
                      <th className="py-2.5 px-3 font-medium">Bank / Nomor</th>
                      <th className="py-2.5 px-3 font-medium">Status</th>
                      <th className="py-2.5 px-3 font-medium text-right">Saldo Asal</th>
                      <th className="py-2.5 px-3 font-medium text-right">Terbatas</th>
                      <th className="py-2.5 px-3 font-medium text-right">Min. Operasional</th>
                      <th className="py-2.5 pl-3 font-medium text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {accounts.map((acc) => (
                      <tr key={acc.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-slate-900 dark:text-white">{acc.accountName}</div>
                          <div className="text-[11px] text-slate-500">
                            {acc.accountType}{acc.accountHolder ? ` · ${acc.accountHolder}` : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 font-mono">
                          {acc.bankName} · {acc.accountNumberMasked || acc.accountNumber}
                        </td>
                        <td className="py-2.5 px-3">
                          <StatusBadge status={acc.status || 'ACTIVE'} />
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                          {formatCurrencyDisplay(acc.balanceDecimal, acc.currencyCode)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {formatCurrencyDisplay(acc.restrictedDecimal, acc.currencyCode)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {formatCurrencyDisplay(acc.minimumOperatingDecimal, acc.currencyCode)}
                        </td>
                        <td className="py-2.5 pl-3 text-right whitespace-nowrap space-x-1">
                          <button
                            type="button"
                            onClick={() => openEditAccount(acc)}
                            title="Edit detail rekening"
                            className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Edit3 className="w-3 h-3" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleAccountStatus(acc.id)}
                            title={acc.status === 'INACTIVE' ? 'Aktifkan rekening' : 'Nonaktifkan rekening'}
                            className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Power className="w-3 h-3" />
                            {acc.status === 'INACTIVE' ? 'Aktifkan' : 'Nonaktifkan'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteAccount(acc.id)}
                            title="Hapus rekening (hanya jika belum ada transaksi)"
                            className="inline-flex items-center rounded border border-red-200 dark:border-red-900 p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-950"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={filterDir}
                  onChange={(e) => {
                    setFilterDir(e.target.value as typeof filterDir);
                    setPage(1);
                  }}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 font-medium"
                >
                  <option value="ALL">Semua Arah</option>
                  <option value="INFLOW">INFLOW</option>
                  <option value="OUTFLOW">OUTFLOW</option>
                </select>
                <select
                  value={filterStatus}
                  onChange={(e) => {
                    setFilterStatus(e.target.value);
                    setPage(1);
                  }}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 font-medium"
                >
                  <option value="ALL">Semua Status</option>
                  <option value="DRAFT">DRAFT</option>
                  <option value="QUEUE">Antrean Checker (SUBMITTED / PENDING)</option>
                  <option value="APPROVED">APPROVED</option>
                  <option value="REJECTED">REJECTED</option>
                  <option value="CANCELLED">CANCELLED</option>
                </select>
                <select
                  value={filterCurrency}
                  onChange={(e) => {
                    setFilterCurrency(e.target.value);
                    setPage(1);
                  }}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1.5 font-mono"
                >
                  <option value="ALL">Semua Mata Uang</option>
                  {ALL_CURRENCIES.map((code) => (
                    <option key={code} value={code}>{code}</option>
                  ))}
                </select>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => {
                    setDateFrom(e.target.value);
                    setPage(1);
                  }}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5 font-mono"
                />
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => {
                    setDateTo(e.target.value);
                    setPage(1);
                  }}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1.5 font-mono"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExport}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Ekspor CSV
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const activeAccs = accounts.filter((a) => a.status !== 'INACTIVE');
                    if (activeAccs.length > 0 && !trfFromId) setTrfFromId(activeAccs[0].id);
                    if (activeAccs.length > 1 && (!trfToId || trfToId === trfFromId)) setTrfToId(activeAccs[1].id);
                    setShowTransferModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#0F4C81] text-[#0F4C81] dark:text-sky-400 dark:border-sky-500 px-3 py-1.5 text-xs font-medium hover:bg-sky-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  Transfer Antar Rekening
                </button>
                <button
                  type="button"
                  onClick={() => setShowTxForm((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F4C81] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0c3c66] whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Catat Transaksi Kas
                </button>
              </div>
            </div>

            {showTxForm && (
              <form
                onSubmit={handleCreateTx}
                className="mb-5 p-4 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] grid grid-cols-1 sm:grid-cols-3 gap-3"
              >
                <select
                  value={txCompanyId}
                  onChange={(e) => setTxCompanyId(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 text-xs"
                >
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <select
                  value={txBankId}
                  onChange={(e) => setTxBankId(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 text-xs"
                >
                  {accounts.filter((a) => a.status !== 'INACTIVE').map((a) => (
                    <option key={a.id} value={a.id}>{a.accountName} ({a.currencyCode})</option>
                  ))}
                </select>
                <select
                  value={direction}
                  onChange={(e) => setDirection(e.target.value as 'INFLOW' | 'OUTFLOW')}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 text-xs"
                >
                  <option value="INFLOW">INFLOW (Kas Masuk)</option>
                  <option value="OUTFLOW">OUTFLOW (Kas Keluar)</option>
                </select>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as 'OPERATING' | 'INVESTING' | 'FINANCING')}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 text-xs"
                >
                  <option value="OPERATING">OPERATING</option>
                  <option value="INVESTING">INVESTING</option>
                  <option value="FINANCING">FINANCING</option>
                </select>
                <select
                  value={directLineType}
                  onChange={(e) => setDirectLineType(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 text-xs"
                >
                  <option value="CUSTOMER_COLLECTION">CUSTOMER_COLLECTION</option>
                  <option value="SUPPLIER_PAYMENT">SUPPLIER_PAYMENT</option>
                  <option value="PAYROLL">PAYROLL</option>
                  <option value="TAX_PAYMENT">TAX_PAYMENT</option>
                  <option value="OPERATING_EXPENSE">OPERATING_EXPENSE</option>
                  <option value="CAPEX">CAPEX</option>
                  <option value="DEBT_SERVICE">DEBT_SERVICE</option>
                  <option value="INTEREST_INCOME">INTEREST_INCOME</option>
                  <option value="INTEREST_EXPENSE">INTEREST_EXPENSE</option>
                </select>
                <input
                  required
                  type="date"
                  value={transactionDate}
                  onChange={(e) => setTransactionDate(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 text-xs font-mono"
                />
                <input
                  required
                  placeholder="Pihak Lawan (Customer/Vendor)"
                  value={counterparty}
                  onChange={(e) => setCounterparty(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 text-xs"
                />
                <input
                  required
                  placeholder="Deskripsi Transaksi"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 text-xs"
                />
                <div className="flex gap-2">
                  <select
                    value={txCurrency}
                    onChange={(e) => setTxCurrency(e.target.value as CurrencyCode)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2 py-2 text-xs"
                  >
                    {ALL_CURRENCIES.map((code) => (
                      <option key={code} value={code}>{code}</option>
                    ))}
                  </select>
                  <input
                    required
                    placeholder="Nominal (cth: 25000000.00)"
                    value={amountDecimal}
                    onChange={(e) => setAmountDecimal(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 text-xs font-mono"
                  />
                </div>
                <select
                  value={txCoaId}
                  onChange={(e) => setTxCoaId(e.target.value)}
                  className="sm:col-span-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 text-xs"
                >
                  <option value="">Akun COA Akuntansi (Opsional)</option>
                  {coaItems.map((coa) => (
                    <option key={coa.id} value={coa.id}>
                      {coa.code} — {coa.name} ({coa.accountType})
                    </option>
                  ))}
                </select>

                <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={saveAsDraft}
                        onChange={(e) => {
                          setSaveAsDraft(e.target.checked);
                          if (e.target.checked) setAutoApprove(false);
                        }}
                      />
                      <span>Simpan sebagai DRAFT</span>
                    </label>
                    {!saveAsDraft && (
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={autoApprove}
                          onChange={(e) => setAutoApprove(e.target.checked)}
                        />
                        <span>Langsung Posting jika berwenang</span>
                      </label>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setShowTxForm(false)}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="rounded-lg bg-[#0F4C81] px-4 py-1.5 text-xs font-medium text-white"
                    >
                      {submitting ? 'Menyimpan...' : saveAsDraft ? 'Simpan Draft' : 'Kirim Transaksi'}
                    </button>
                  </div>
                </div>
              </form>
            )}

            {filteredTx.length === 0 ? (
              <EmptyState
                title="Tidak Ada Transaksi Kas"
                description="Catat penerimaan atau pengeluaran kas atau sesuaikan filter untuk melihat buku kas."
              />
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 pr-3 font-medium">
                          <button
                            type="button"
                            onClick={() => setSortDesc((s) => !s)}
                            className="hover:text-slate-900 dark:hover:text-white"
                          >
                            Tanggal {sortDesc ? '↓' : '↑'}
                          </button>
                        </th>
                        <th className="py-2.5 px-3 font-medium">Deskripsi &amp; Counterparty</th>
                        <th className="py-2.5 px-3 font-medium">Kategori / Pos</th>
                        <th className="py-2.5 px-3 font-medium text-right">Nominal</th>
                        <th className="py-2.5 px-3 font-medium">Status</th>
                        <th className="py-2.5 pl-3 font-medium text-right">Aksi Siklus Hidup</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {pagedTx.map((tx) => (
                        <tr key={tx.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            <div>{tx.transactionDate}</div>
                            {tx.transactionNumber && (
                              <div className="text-[10px] text-slate-500">{tx.transactionNumber}</div>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-medium text-slate-900 dark:text-white">{tx.description}</div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">{tx.counterparty}</div>
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                            {tx.category} · {tx.directLineType}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                              tx.direction === 'INFLOW'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-red-700 dark:text-red-400'
                            }`}
                          >
                            {tx.direction === 'INFLOW' ? '+' : '-'}
                            {formatCurrencyDisplay(tx.amountDecimal, tx.currencyCode)}
                          </td>
                          <td className="py-2.5 px-3">
                            <StatusBadge status={tx.status} />
                          </td>
                          <td className="py-2.5 pl-3 text-right whitespace-nowrap space-x-1">
                            <button
                              type="button"
                              onClick={() => setDetailTx(tx)}
                              title="Lihat Detail"
                              className="inline-flex items-center rounded border border-slate-200 dark:border-slate-700 p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                            >
                              <Eye className="w-3 h-3" />
                            </button>

                            {tx.status === 'DRAFT' && (
                              <>
                                {!tx.isInternalTransfer && (
                                  <button
                                    type="button"
                                    onClick={() => openEditDraft(tx)}
                                    title="Edit Draft"
                                    className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                                  >
                                    <Edit3 className="w-3 h-3" /> Edit
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleSubmitDraft(tx.id)}
                                  className="inline-flex items-center gap-1 rounded border border-sky-300 dark:border-sky-800 px-2 py-1 text-[11px] font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950"
                                >
                                  <Send className="w-3 h-3" /> Ajukan
                                </button>
                              </>
                            )}

                            {(tx.status === 'PENDING_APPROVAL' || tx.status === 'SUBMITTED') && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleDecision(tx.id, 'APPROVED')}
                                  className="inline-flex items-center gap-1 rounded border border-emerald-300 dark:border-emerald-800 px-2 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950"
                                >
                                  <Check className="w-3 h-3" /> Setujui
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDecision(tx.id, 'REJECTED')}
                                  className="inline-flex items-center gap-1 rounded border border-red-300 dark:border-red-800 px-2 py-1 text-[11px] font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950"
                                >
                                  <XIcon className="w-3 h-3" /> Tolak
                                </button>
                              </>
                            )}

                            {(tx.status === 'DRAFT' || tx.status === 'SUBMITTED' || tx.status === 'PENDING_APPROVAL') && (
                              <button
                                type="button"
                                onClick={() => handleCancelTx(tx.id)}
                                title="Batalkan Transaksi"
                                className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                <Ban className="w-3 h-3" /> Batal
                              </button>
                            )}

                            {tx.status === 'APPROVED' && !tx.reversalOfId && (
                              <button
                                type="button"
                                onClick={() => setConfirmReverseTx(tx)}
                                title="Buat Jurnal Reversal"
                                className="inline-flex items-center gap-1 rounded border border-amber-300 dark:border-amber-800 px-2 py-1 text-[11px] font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950"
                              >
                                <RotateCcw className="w-3 h-3" /> Reverse
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Pagination */}
                <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
                  <span>
                    Menampilkan {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, filteredTx.length)} dari {filteredTx.length} transaksi
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="rounded border border-slate-300 dark:border-slate-700 p-1 disabled:opacity-40"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <span className="font-mono px-2">
                      {page} / {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="rounded border border-slate-300 dark:border-slate-700 p-1 disabled:opacity-40"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </>
      )}

      {/* SUBTAB 2: CASH POSITION ENGINE & SNAPSHOTS */}
      {subTab === 'POSITION' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="flex flex-wrap items-end gap-3 text-xs">
                <div>
                  <label className="block text-slate-500 mb-1">Tanggal Cut-Off</label>
                  <input
                    type="date"
                    value={cutoffDate}
                    onChange={(e) => setCutoffDate(e.target.value)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Kebutuhan Likuiditas Target ({cur}, opsional)</label>
                  <input
                    placeholder="Kosongkan = Not Configured"
                    value={requiredLiquidityInput}
                    onChange={(e) => setRequiredLiquidityInput(e.target.value)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-1.5 font-mono w-56"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void loadPositionAndSnapshots()}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Hitung Ulang
                </button>
              </div>

              <button
                type="button"
                onClick={handleSaveSnapshot}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F4C81] px-4 py-2 text-xs font-medium text-white hover:bg-[#0c3c66]"
              >
                <Camera className="w-3.5 h-3.5" /> Simpan Snapshot Posisi Kas
              </button>
            </div>

            {positionResult && (
              <div className="space-y-4 pt-2">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3">
                    <div className="text-slate-500">Cash on Hand</div>
                    <div className="mt-1 text-base font-bold font-mono tabular-nums">
                      {formatCurrencyDisplay(positionResult.result.cashOnHand, cur)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3">
                    <div className="text-slate-500">Available Cash</div>
                    <div className="mt-1 text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatCurrencyDisplay(positionResult.result.availableCash, cur)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3">
                    <div className="text-slate-500">Minimum Operating Cash</div>
                    <div className="mt-1 text-base font-bold font-mono tabular-nums">
                      {formatCurrencyDisplay(positionResult.result.minimumOperatingCash, cur)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3">
                    <div className="text-slate-500">Cash Position Gap</div>
                    <div className="mt-1 text-base font-bold font-mono tabular-nums">
                      {positionResult.result.gapStatus === 'NOT_CONFIGURED' || !positionResult.result.cashPositionGap
                        ? 'Not Configured'
                        : formatCurrencyDisplay(positionResult.result.cashPositionGap, cur)}
                    </div>
                  </div>
                </div>

                {positionResult.result.unconvertedCurrencies.length > 0 && (
                  <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/50 p-3 text-xs text-amber-900 dark:text-amber-200">
                    <strong>Peringatan Mata Uang Belum Dikonversi:</strong>{' '}
                    {positionResult.result.unconvertedCurrencies
                      .map((u) => `${formatCurrencyDisplay(u.nativeTotalBalance, u.currencyCode)} (${u.reason})`)
                      .join(' · ')}
                  </div>
                )}

                {positionResult.result.accountBreakdown && positionResult.result.accountBreakdown.length > 0 && (
                  <div className="pt-2 overflow-x-auto">
                    <h4 className="text-xs font-semibold text-slate-900 dark:text-white mb-2">
                      Rincian Posisi Kas Per Rekening Bank (per {cutoffDate})
                    </h4>
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                          <th className="py-2 pr-3 font-medium">Rekening</th>
                          <th className="py-2 px-3 font-medium text-right">Saldo Awal</th>
                          <th className="py-2 px-3 font-medium text-right">Inflow</th>
                          <th className="py-2 px-3 font-medium text-right">Outflow</th>
                          <th className="py-2 px-3 font-medium text-right">Net Transfer</th>
                          <th className="py-2 pl-3 font-medium text-right">Saldo Akhir</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {positionResult.result.accountBreakdown.map((ab) => (
                          <tr key={ab.accountId}>
                            <td className="py-2 pr-3 font-medium text-slate-900 dark:text-white">
                              {ab.accountName} <span className="font-mono text-slate-500">({ab.currencyCode})</span>
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">
                              {formatCurrencyDisplay(ab.openingBalance, ab.currencyCode)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                              {formatCurrencyDisplay(ab.approvedInflows, ab.currencyCode)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-red-700 dark:text-red-400">
                              {formatCurrencyDisplay(ab.approvedOutflows, ab.currencyCode)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              {formatCurrencyDisplay(ab.netTransfer || '0.00', ab.currencyCode)}
                            </td>
                            <td className="py-2 pl-3 text-right font-mono tabular-nums font-semibold">
                              {formatCurrencyDisplay(ab.endingBalance, ab.currencyCode)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
              Riwayat Snapshot Posisi Kas Tersimpan ({snapshots.length})
            </h3>
            {snapshots.length === 0 ? (
              <EmptyState
                title="Belum Ada Snapshot Posisi Kas"
                description="Klik 'Simpan Snapshot Posisi Kas' di atas untuk membekukan posisi kas harian ke audit database."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                      <th className="py-2 pr-3 font-medium">Tanggal Snapshot</th>
                      <th className="py-2 px-3 font-medium">Mata Uang</th>
                      <th className="py-2 px-3 font-medium text-right">Total Cash</th>
                      <th className="py-2 px-3 font-medium text-right">Available Cash</th>
                      <th className="py-2 px-3 font-medium text-right">Excess Cash</th>
                      <th className="py-2 pl-3 font-medium text-right">Gap Likuiditas</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {snapshots.map((s) => (
                      <tr key={s.id}>
                        <td className="py-2 pr-3 font-mono">{s.snapshot_date}</td>
                        <td className="py-2 px-3 font-mono">{s.currency_code}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {formatCurrencyDisplay(s.total_cash, s.currency_code)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {formatCurrencyDisplay(s.available_cash, s.currency_code)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {formatCurrencyDisplay(s.excess_cash, s.currency_code)}
                        </td>
                        <td className="py-2 pl-3 text-right font-mono tabular-nums">
                          {s.cash_position_gap ? formatCurrencyDisplay(s.cash_position_gap, s.currency_code) : 'Not Configured'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 3: DIRECT CASH FLOW REPORT (DAILY / WEEKLY / MONTHLY + DRILL-DOWN) */}
      {subTab === 'CASHFLOW' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label className="block text-slate-500 mb-1">Tanggal Mulai</label>
                  <input
                    type="date"
                    value={cfStartDate}
                    onChange={(e) => setCfStartDate(e.target.value)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Tanggal Akhir</label>
                  <input
                    type="date"
                    value={cfEndDate}
                    onChange={(e) => setCfEndDate(e.target.value)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Pengelompokan Periode</label>
                  <select
                    value={cfGrouping}
                    onChange={(e) => setCfGrouping(e.target.value as CashFlowGrouping)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-1.5 font-medium"
                  >
                    <option value="DAILY">Harian (Daily)</option>
                    <option value="WEEKLY">Mingguan (Weekly)</option>
                    <option value="MONTHLY">Bulanan (Monthly)</option>
                    <option value="QUARTERLY">Kuartalan (Quarterly)</option>
                    <option value="ANNUAL">Tahunan (Annual)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Cabang</label>
                  <select
                    value={cfBranchId}
                    onChange={(e) => setCfBranchId(e.target.value)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-1.5"
                  >
                    <option value="">Semua Cabang</option>
                    {branchesList
                      .filter((b) => !selectedCompanyId || b.companyId === selectedCompanyId)
                      .map((b) => (
                        <option key={b.id} value={b.id}>{b.code} — {b.name}</option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Aktivitas</label>
                  <select
                    value={cfCategory}
                    onChange={(e) => setCfCategory(e.target.value)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-1.5"
                  >
                    <option value="">Semua Aktivitas</option>
                    <option value="OPERATING">OPERATING</option>
                    <option value="INVESTING">INVESTING</option>
                    <option value="FINANCING">FINANCING</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Cari Deskripsi / Counterparty</label>
                  <input
                    value={cfSearch}
                    onChange={(e) => setCfSearch(e.target.value)}
                    placeholder="Kata kunci..."
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-1.5"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-slate-500 mr-2">
                  Hanya <strong>APPROVED</strong> · Transfer internal netral
                </span>
                <button
                  type="button"
                  onClick={() => void handleExportCashFlow('csv')}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" /> CSV
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportCashFlow('xlsx')}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" /> XLSX
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" /> Cetak / PDF
                </button>
              </div>
            </div>

            {cfReport && (
              <div className="space-y-5">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                  <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3">
                    <div className="text-slate-500">Saldo Awal</div>
                    <div className="mt-1 font-bold font-mono tabular-nums">
                      {formatCurrencyDisplay(cfReport.result.beginningCash, cur)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3">
                    <div className="text-slate-500">Total Inflow</div>
                    <div className="mt-1 font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatCurrencyDisplay(cfReport.result.totalInflow, cur)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3">
                    <div className="text-slate-500">Total Outflow</div>
                    <div className="mt-1 font-bold font-mono tabular-nums text-red-700 dark:text-red-400">
                      {formatCurrencyDisplay(cfReport.result.totalOutflow, cur)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3">
                    <div className="text-slate-500">Net Cash Flow</div>
                    <div className="mt-1 font-bold font-mono tabular-nums">
                      {formatCurrencyDisplay(cfReport.result.netCashFlow, cur)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3">
                    <div className="text-slate-500">Saldo Akhir</div>
                    <div className="mt-1 font-bold font-mono tabular-nums text-[#0F4C81] dark:text-sky-400">
                      {formatCurrencyDisplay(cfReport.result.endingCash, cur)}
                    </div>
                  </div>
                </div>

                {/* Sections Breakdown */}
                <div className="overflow-x-auto">
                  <h4 className="text-xs font-semibold text-slate-900 dark:text-white mb-2">
                    Ringkasan Aktivitas (Operating / Investing / Financing)
                  </h4>
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                        <th className="py-2 pr-3 font-medium">Aktivitas / Pos</th>
                        <th className="py-2 px-3 font-medium text-right">Inflow</th>
                        <th className="py-2 px-3 font-medium text-right">Outflow</th>
                        <th className="py-2 px-3 font-medium text-right">Net Cash Flow</th>
                        <th className="py-2 pl-3 font-medium text-right">Sumber</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {cfReport.result.sections.map((sec) => (
                        <React.Fragment key={sec.section}>
                          <tr className="bg-slate-50 dark:bg-slate-800/40 font-semibold">
                            <td className="py-2 pr-3">{sec.section}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                              {formatCurrencyDisplay(sec.inflows, cur)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-red-700 dark:text-red-400">
                              {formatCurrencyDisplay(sec.outflows, cur)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">
                              {formatCurrencyDisplay(sec.netCashFlow, cur)}
                            </td>
                            <td className="py-2 pl-3 text-right text-slate-500">—</td>
                          </tr>
                          {sec.byLineType.map((line) => (
                            <tr key={`${sec.section}-${line.directLineType}`}>
                              <td className="py-2 pr-3 pl-5 text-slate-600 dark:text-slate-300">{line.directLineType}</td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums">
                                {formatCurrencyDisplay(line.inflows, cur)}
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums">
                                {formatCurrencyDisplay(line.outflows, cur)}
                              </td>
                              <td className="py-2 px-3 text-right font-mono tabular-nums">
                                {formatCurrencyDisplay(line.netAmount, cur)}
                              </td>
                              <td className="py-2 pl-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDrillDownTitle(`${sec.section} · ${line.directLineType}`);
                                    setDrillDownTxIds(line.transactionIds);
                                  }}
                                  className="text-[#0F4C81] dark:text-sky-400 hover:underline font-mono"
                                >
                                  {line.transactionIds.length} tx
                                </button>
                              </td>
                            </tr>
                          ))}
                        </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Period Series */}
                {cfReport.result.periods.length > 0 && (
                  <div className="overflow-x-auto">
                    <h4 className="text-xs font-semibold text-slate-900 dark:text-white mb-2">
                      Rincian Per Periode ({cfGrouping})
                    </h4>
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                          <th className="py-2 pr-3 font-medium">Periode</th>
                          <th className="py-2 px-3 font-medium text-right">Inflow</th>
                          <th className="py-2 px-3 font-medium text-right">Outflow</th>
                          <th className="py-2 px-3 font-medium text-right">Net Cash Flow</th>
                          <th className="py-2 pl-3 font-medium text-right">Drill-down</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {cfReport.result.periods.map((p) => (
                          <tr key={p.periodKey}>
                            <td className="py-2 pr-3 font-mono font-medium">{p.periodKey}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                              {formatCurrencyDisplay(p.inflows, cur)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-red-700 dark:text-red-400">
                              {formatCurrencyDisplay(p.outflows, cur)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                              {formatCurrencyDisplay(p.netCashFlow, cur)}
                            </td>
                            <td className="py-2 pl-3 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setDrillDownTitle(`Periode ${p.periodKey}`);
                                  setDrillDownTxIds(p.transactionIds);
                                }}
                                className="text-[#0F4C81] dark:text-sky-400 hover:underline font-mono"
                              >
                                {p.transactionIds.length} tx
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 4: CASH CALENDAR & RECURRING RULES */}
      {subTab === 'CALENDAR' && (
        <CashCalendarView
          token={token}
          tenantId={tenantId}
          companies={companies}
          selectedCompanyId={selectedCompanyId}
          accounts={accounts}
          reportingCurrency={cur}
          onRefreshGlobal={onRefresh}
        />
      )}

      {/* Transaction Detail & Attachments Modal */}
      {detailTx && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Detail transaksi ${detailTx.transactionNumber || detailTx.id}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setDetailTx(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setDetailTx(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
        >
          <div className="max-h-[90dvh] w-full max-w-lg space-y-4 overflow-y-auto rounded-xl border border-[#DCE3EC] bg-white p-6 shadow-2xl dark:border-[#293544] dark:bg-[#151D27]">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="font-mono text-xs text-slate-500 dark:text-[#8C9AB0]">{detailTx.transactionNumber || detailTx.id}</div>
                <h3 className="mt-0.5 font-display text-base font-semibold text-slate-900 dark:text-[#F4F7FB]">{detailTx.description}</h3>
              </div>
              <button
                type="button"
                autoFocus
                aria-label="Tutup detail transaksi"
                onClick={() => setDetailTx(null)}
                className="shrink-0 rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-[#A6B1BF] dark:hover:bg-[#1B2633] dark:hover:text-[#F4F7FB]"
              >
                <XIcon className="h-4 w-4" />
              </button>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-slate-500">Status</dt>
                <dd className="mt-1"><StatusBadge status={detailTx.status} /></dd>
              </div>
              <div>
                <dt className="text-slate-500">Nominal</dt>
                <dd className="mt-1 font-mono font-bold">
                  {formatCurrencyDisplay(detailTx.amountDecimal, detailTx.currencyCode)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Tanggal Transaksi / Value Date</dt>
                <dd className="mt-1 font-mono">{detailTx.transactionDate} / {detailTx.valueDate || detailTx.transactionDate}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Pihak Lawan</dt>
                <dd className="mt-1">{detailTx.counterparty}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Kategori &amp; Line Type</dt>
                <dd className="mt-1">{detailTx.category} · {detailTx.directLineType}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Intercompany / Transfer</dt>
                <dd className="mt-1">
                  {detailTx.isInternalTransfer ? 'Transfer Internal' : detailTx.isIntercompany ? 'Intercompany' : 'Reguler'}
                </dd>
              </div>
              {detailTx.coaId && (
                <div className="col-span-2">
                  <dt className="text-slate-500">Akun COA</dt>
                  <dd className="mt-1 font-mono">
                    {coaItems.find((c) => c.id === detailTx.coaId)
                      ? `${coaItems.find((c) => c.id === detailTx.coaId)!.code} — ${coaItems.find((c) => c.id === detailTx.coaId)!.name}`
                      : detailTx.coaId}
                  </dd>
                </div>
              )}
              {detailTx.reversalOfId && (
                <div className="col-span-2">
                  <dt className="text-slate-500">Reversal Dari Transaksi ID</dt>
                  <dd className="mt-1 font-mono">{detailTx.reversalOfId}</dd>
                </div>
              )}
            </dl>

            {/* Lampiran Bukti Transaksi */}
            <div className="pt-3 border-t border-[#DCE3EC] dark:border-[#293544] space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                  <Paperclip className="w-3.5 h-3.5" />
                  <span>Lampiran Bukti Transaksi ({detailAttachments.length})</span>
                </div>
                <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                  <Upload className="w-3 h-3" />
                  <span>{uploadingAttachment ? 'Mengunggah...' : 'Unggah PDF / PNG / JPG'}</span>
                  <input
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                    disabled={uploadingAttachment}
                    onChange={handleUploadAttachment}
                    className="hidden"
                  />
                </label>
              </div>
              {detailAttachments.length === 0 ? (
                <p className="text-[11px] text-slate-500">Belum ada dokumen bukti yang diunggah untuk transaksi ini (maks. 5 MB).</p>
              ) : (
                <div className="space-y-1.5">
                  {detailAttachments.map((att) => (
                    <div
                      key={att.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#DCE3EC] dark:border-[#293544] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="font-medium truncate">{att.fileName}</div>
                        <div className="text-[10px] font-mono text-slate-500">
                          {att.mimeType} · {(att.fileSizeBytes / 1024).toFixed(1)} KB
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDownloadAttachment(att)}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                      >
                        <Download className="w-3 h-3" /> Unduh
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit Bank Account Modal */}
      {editingAccount && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit Detail Rekening Bank"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingAccount(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setEditingAccount(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
        >
          <form
            onSubmit={handleUpdateAccount}
            className="max-h-[90dvh] w-full max-w-lg space-y-4 overflow-y-auto rounded-xl border border-[#DCE3EC] bg-white p-6 text-xs shadow-2xl dark:border-[#293544] dark:bg-[#151D27]"
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-[#F4F7FB]">Edit Detail Rekening Bank</h3>
              <button
                type="button"
                aria-label="Tutup edit rekening bank"
                onClick={() => setEditingAccount(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-[#A6B1BF] dark:hover:bg-[#1B2633]"
              >
                <XIcon className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-500 mb-1">Nama Rekening</label>
                <input required value={editAccName} onChange={(e) => setEditAccName(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2" />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Nama Bank</label>
                <input required value={editAccBankName} onChange={(e) => setEditAccBankName(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2" />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Pemilik Rekening</label>
                <input value={editAccHolder} onChange={(e) => setEditAccHolder(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2" />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Tipe Rekening</label>
                <select value={editAccType} onChange={(e) => setEditAccType(e.target.value as BankAccount['accountType'])} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2">
                  <option value="OPERATING">OPERATING</option>
                  <option value="TREASURY_POOL">TREASURY_POOL</option>
                  <option value="CASH_ON_HAND">CASH_ON_HAND</option>
                  <option value="ESCROW">ESCROW</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Kas Terbatas (Restricted)</label>
                <input value={editAccRestricted} onChange={(e) => setEditAccRestricted(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono" />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Min. Operating Cash</label>
                <input value={editAccMinOp} onChange={(e) => setEditAccMinOp(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-slate-500 mb-1">Keterangan</label>
                <input value={editAccDesc} onChange={(e) => setEditAccDesc(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingAccount(null)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5">Batal</button>
              <button type="submit" disabled={submitting} className="rounded-lg bg-[#0F4C81] px-4 py-1.5 font-medium text-white">
                {submitting ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Draft Transaction Modal */}
      {editingDraftTx && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit Transaksi Draft"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingDraftTx(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setEditingDraftTx(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
        >
          <form
            onSubmit={handleUpdateDraftTx}
            className="max-h-[90dvh] w-full max-w-lg space-y-4 overflow-y-auto rounded-xl border border-[#DCE3EC] bg-white p-6 text-xs shadow-2xl dark:border-[#293544] dark:bg-[#151D27]"
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-[#F4F7FB]">Edit Transaksi Draft</h3>
              <button
                type="button"
                aria-label="Tutup edit transaksi draft"
                onClick={() => setEditingDraftTx(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-[#A6B1BF] dark:hover:bg-[#1B2633]"
              >
                <XIcon className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select value={editTxBankId} onChange={(e) => setEditTxBankId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2">
                {accounts.filter((a) => a.status !== 'INACTIVE' && a.companyId === editingDraftTx.companyId).map((a) => (
                  <option key={a.id} value={a.id}>{a.accountName} ({a.currencyCode})</option>
                ))}
              </select>
              <input required type="date" value={editTxDate} onChange={(e) => setEditTxDate(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono" />
              <select value={editTxDirection} onChange={(e) => setEditTxDirection(e.target.value as 'INFLOW' | 'OUTFLOW')} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2">
                <option value="INFLOW">INFLOW</option>
                <option value="OUTFLOW">OUTFLOW</option>
              </select>
              <select value={editTxCategory} onChange={(e) => setEditTxCategory(e.target.value as 'OPERATING' | 'INVESTING' | 'FINANCING')} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2">
                <option value="OPERATING">OPERATING</option>
                <option value="INVESTING">INVESTING</option>
                <option value="FINANCING">FINANCING</option>
              </select>
              <select value={editTxLineType} onChange={(e) => setEditTxLineType(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2">
                <option value="CUSTOMER_COLLECTION">CUSTOMER_COLLECTION</option>
                <option value="SUPPLIER_PAYMENT">SUPPLIER_PAYMENT</option>
                <option value="PAYROLL">PAYROLL</option>
                <option value="TAX_PAYMENT">TAX_PAYMENT</option>
                <option value="OPERATING_EXPENSE">OPERATING_EXPENSE</option>
                <option value="CAPEX">CAPEX</option>
                <option value="DEBT_SERVICE">DEBT_SERVICE</option>
                <option value="INTEREST_INCOME">INTEREST_INCOME</option>
                <option value="INTEREST_EXPENSE">INTEREST_EXPENSE</option>
              </select>
              <input required placeholder="Nominal" value={editTxAmount} onChange={(e) => setEditTxAmount(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono" />
              <input required placeholder="Pihak Lawan" value={editTxCounterparty} onChange={(e) => setEditTxCounterparty(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2" />
              <input required placeholder="Deskripsi" value={editTxDescription} onChange={(e) => setEditTxDescription(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2" />
              <select value={editTxCoaId} onChange={(e) => setEditTxCoaId(e.target.value)} className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2">
                <option value="">Akun COA Akuntansi (Opsional)</option>
                {coaItems.map((coa) => (
                  <option key={coa.id} value={coa.id}>{coa.code} — {coa.name}</option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingDraftTx(null)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5">Batal</button>
              <button type="submit" disabled={submitting} className="rounded-lg bg-[#0F4C81] px-4 py-1.5 font-medium text-white">
                {submitting ? 'Menyimpan...' : 'Perbarui Draft'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Atomic Internal Transfer Modal */}
      {showTransferModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Transfer Antar Rekening Internal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowTransferModal(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setShowTransferModal(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
        >
          <form
            onSubmit={handleCreateTransfer}
            className="max-h-[90dvh] w-full max-w-lg space-y-4 overflow-y-auto rounded-xl border border-[#DCE3EC] bg-white p-6 text-xs shadow-2xl dark:border-[#293544] dark:bg-[#151D27]"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-[#F4F7FB]">Transfer Antar Rekening Internal</h3>
                <p className="mt-0.5 text-[11px] text-slate-600 dark:text-[#8C9AB0]">
                  Mencatat OUTFLOW &amp; INFLOW secara atomik tanpa menggandakan laporan arus kas konsolidasi.
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup form transfer internal"
                onClick={() => setShowTransferModal(false)}
                className="shrink-0 rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-[#A6B1BF] dark:hover:bg-[#1B2633]"
              >
                <XIcon className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-slate-500 mb-1">Perusahaan Pengirim</label>
                <select value={trfCompanyId || defaultCompanyId} onChange={(e) => setTrfCompanyId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2">
                  {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Dari Rekening (Sumber)</label>
                <select required value={trfFromId} onChange={(e) => setTrfFromId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2">
                  <option value="">Pilih rekening asal</option>
                  {accounts.filter((a) => a.status !== 'INACTIVE').map((a) => (
                    <option key={a.id} value={a.id}>{a.accountName} ({a.currencyCode})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Ke Rekening (Tujuan)</label>
                <select required value={trfToId} onChange={(e) => setTrfToId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2">
                  <option value="">Pilih rekening tujuan</option>
                  {accounts.filter((a) => a.status !== 'INACTIVE' && a.id !== trfFromId).map((a) => (
                    <option key={a.id} value={a.id}>{a.accountName} ({a.currencyCode})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Nominal Transfer</label>
                <input required placeholder="10000000.00" value={trfAmount} onChange={(e) => setTrfAmount(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono" />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Tanggal Transfer</label>
                <input required type="date" value={trfDate} onChange={(e) => setTrfDate(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono" />
              </div>
              <input required placeholder="Keterangan Transfer" value={trfDescription} onChange={(e) => setTrfDescription(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2" />
              <input placeholder="No. Referensi (opsional)" value={trfRef} onChange={(e) => setTrfRef(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono" />
            </div>
            <div className="flex flex-wrap items-center gap-4 text-slate-600 dark:text-slate-300">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={trfSaveDraft} onChange={(e) => { setTrfSaveDraft(e.target.checked); if (e.target.checked) setTrfAutoApprove(false); }} />
                <span>Simpan sebagai DRAFT</span>
              </label>
              {!trfSaveDraft && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={trfAutoApprove} onChange={(e) => setTrfAutoApprove(e.target.checked)} />
                  <span>Langsung Posting (Approve) jika berwenang</span>
                </label>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowTransferModal(false)} className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5">Batal</button>
              <button type="submit" disabled={submitting} className="rounded-lg bg-[#0F4C81] px-4 py-1.5 font-medium text-white">
                {submitting ? 'Memproses...' : 'Eksekusi Transfer'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Cash Flow Drill-down Modal */}
      {drillDownTitle && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Drill-Down Transaksi: ${drillDownTitle}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrillDownTitle(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setDrillDownTitle(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
        >
          <div className="max-h-[90dvh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-xl border border-[#DCE3EC] bg-white p-6 shadow-2xl dark:border-[#293544] dark:bg-[#151D27]">
            <div className="flex items-center justify-between gap-3">
              <h3 className="min-w-0 truncate font-display text-base font-semibold text-slate-900 dark:text-[#F4F7FB]">
                Drill-Down Transaksi: {drillDownTitle}
              </h3>
              <button
                type="button"
                autoFocus
                aria-label="Tutup drill-down transaksi"
                onClick={() => setDrillDownTitle(null)}
                className="shrink-0 rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-[#A6B1BF] dark:hover:bg-[#1B2633]"
              >
                <XIcon className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                    <th className="py-2 pr-2 font-medium">Tanggal</th>
                    <th className="py-2 px-2 font-medium">Deskripsi</th>
                    <th className="py-2 pl-2 font-medium text-right">Nominal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {drillDownTransactions.map((tx) => (
                    <tr key={tx.id}>
                      <td className="py-2 pr-2 font-mono">{tx.transactionDate}</td>
                      <td className="py-2 px-2">
                        <div className="font-medium">{tx.description}</div>
                        <div className="text-[11px] text-slate-500">{tx.counterparty}</div>
                      </td>
                      <td className="py-2 pl-2 text-right font-mono tabular-nums">
                        {tx.direction === 'INFLOW' ? '+' : '-'}
                        {formatCurrencyDisplay(tx.amountDecimal, tx.currencyCode)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Reversal Confirm Dialog */}
      <ConfirmDialog
        open={Boolean(confirmReverseTx)}
        title="Konfirmasi Jurnal Reversal"
        description={`Membuat jurnal reversal untuk "${confirmReverseTx?.description || ''}" akan memposting transaksi berlawanan berstatus APPROVED dan menyesuaikan saldo bank secara atomik.`}
        confirmLabel="Buat Reversal"
        danger
        onConfirm={() => void handleConfirmReverse()}
        onCancel={() => setConfirmReverseTx(null)}
      />
    </div>
  );
};

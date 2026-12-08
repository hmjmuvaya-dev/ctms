import React, { useEffect, useState } from 'react';
import {
  Plus,
  AlertCircle,
  Upload,
  CheckCircle2,
  FileSpreadsheet,
  Unlock,
  RotateCcw,
  RefreshCw,
  ArrowRightLeft,
  ShieldAlert,
} from 'lucide-react';
import { apiFetch, ApiError } from '../../lib/apiClient';
import { formatCurrencyDisplay } from '../../lib/financial-engine/decimalUtils';
import {
  BankAccount,
  CashTransaction,
  Company,
  CurrencyCode,
  TreasuryInstrument,
} from '../../types/ctms';
import { AnalyticsPayload } from '../dashboard/ExecutiveDashboardView';
import { ConfirmDialog, EmptyState, KpiCard, StatusBadge } from '../../components/UiPrimitives';

interface Phase2TreasuryOverview {
  bankBalances: Array<Record<string, unknown>>;
  bankTransactions: Array<Record<string, unknown>>;
  reconciliations: Array<Record<string, unknown>>;
  reconciliationExceptions: Array<Record<string, unknown>>;
  deposits: Array<Record<string, unknown>>;
  creditFacilities: Array<Record<string, unknown>>;
  loans: Array<Record<string, unknown>>;
  loanSchedules: Array<Record<string, unknown>>;
  loanDrawdowns: Array<Record<string, unknown>>;
  loanRepayments: Array<Record<string, unknown>>;
  interestRateHistories: Array<Record<string, unknown>>;
  cashPoolingRules: Array<Record<string, unknown>>;
  fxExposures: Array<Record<string, unknown>>;
  treasuryLimits: Array<Record<string, unknown>>;
}

interface LiquidityDashboardPayload {
  summary: {
    totalCashBalance: string;
    availableCash: string;
    restrictedCash: string;
    blockedCash: string;
    undrawnCreditFacilities: string;
    minimumCashRequired: string;
    projectedAvailableCash: string;
    liquidityGap: string;
    liquiditySurplus: string;
    avgDailyBurn: string;
    cashRunwayDays: number | null;
    runwayStatus: 'CASH_GENERATING' | 'SHORT_RUNWAY' | 'HEALTHY' | 'NO_BURN_DATA';
  };
  minimumCashRules: Array<Record<string, unknown>>;
  alerts: Array<Record<string, unknown>>;
  snapshots: Array<Record<string, unknown>>;
  poolingExecutions: Array<Record<string, unknown>>;
  creditFacilities: Array<Record<string, unknown>>;
}

type TreasurySubTab =
  | 'BALANCES'
  | 'LIQUIDITY'
  | 'RECONCILIATION'
  | 'DEPOSITS'
  | 'LOANS'
  | 'FX_POOLING';

export const TreasuryView: React.FC<{
  token: string;
  tenantId: string;
  companies: Company[];
  selectedCompanyId: string | null;
  accounts: BankAccount[];
  instruments: TreasuryInstrument[];
  analytics: AnalyticsPayload | null;
  onRefresh: () => void;
  onInspectFormula: (id: string) => void;
}> = ({
  token,
  tenantId,
  companies,
  selectedCompanyId,
  accounts,
  analytics,
  onRefresh,
  onInspectFormula,
}) => {
  const [subTab, setSubTab] = useState<TreasurySubTab>('BALANCES');
  const [overview, setOverview] = useState<Phase2TreasuryOverview | null>(null);
  const [liqOverview, setLiqOverview] = useState<LiquidityDashboardPayload | null>(null);
  const [openCashTx, setOpenCashTx] = useState<CashTransaction[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const activeCompanyId = selectedCompanyId || companies[0]?.id || '';
  const companyAccounts = accounts.filter((a) => !selectedCompanyId || a.companyId === selectedCompanyId);
  const cur = analytics?.reportingCurrency ?? 'IDR';

  const loadAllTreasury = async () => {
    if (!token || !tenantId) return;
    try {
      const qs = new URLSearchParams({ tenantId });
      if (selectedCompanyId) qs.set('companyId', selectedCompanyId);
      const liqQs = new URLSearchParams({ tenantId, currency: cur });
      if (selectedCompanyId) liqQs.set('companyId', selectedCompanyId);
      const txQs = new URLSearchParams({ tenantId, status: 'APPROVED' });
      if (selectedCompanyId) txQs.set('companyId', selectedCompanyId);

      const [trData, lqData, txData] = await Promise.all([
        apiFetch<Phase2TreasuryOverview>(`/api/phase2/treasury/overview?${qs.toString()}`, { token }),
        apiFetch<LiquidityDashboardPayload>(`/api/phase2/liquidity/overview?${liqQs.toString()}`, { token }),
        apiFetch<{ transactions: CashTransaction[] }>(`/api/cash/transactions?${txQs.toString()}`, { token }).catch(
          () => ({ transactions: [] })
        ),
      ]);
      setOverview(trData);
      setLiqOverview(lqData);
      setOpenCashTx(txData.transactions ?? []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memuat data treasury & likuiditas.');
    }
  };

  useEffect(() => {
    void loadAllTreasury();
  }, [token, tenantId, selectedCompanyId, cur]);

  // Liquidity Minimum Cash Rule form
  const [showMinRuleForm, setShowMinRuleForm] = useState(false);
  const [minRuleName, setMinRuleName] = useState('Cadangan Minimum Operasional');
  const [minRuleBankId, setMinRuleBankId] = useState('');
  const [minRuleCur, setMinRuleCur] = useState<CurrencyCode>('IDR');
  const [minRuleAmount, setMinRuleAmount] = useState('1500000000.00');
  const [minRuleBufferPct, setMinRuleBufferPct] = useState('15.00');

  // Cash Pooling Rule form
  const [showPoolForm, setShowPoolForm] = useState(false);
  const [poolName, setPoolName] = useState('Zero Balance Operating Sweep');
  const [poolHeaderId, setPoolHeaderId] = useState('');
  const [poolPartId, setPoolPartId] = useState('');
  const [poolType, setPoolType] = useState<'ZERO_BALANCE' | 'TARGET_BALANCE' | 'NOTIONAL_POOL'>('ZERO_BALANCE');
  const [poolTargetBal, setPoolTargetBal] = useState('0.00');
  const [poolFreq, setPoolFreq] = useState<'DAILY' | 'WEEKLY' | 'MONTHLY'>('DAILY');

  // Statement Import & Reconciliation state
  const [importAccountId, setImportAccountId] = useState('');
  const [csvText, setCsvText] = useState(
    'date,description,reference,debit,credit,counterparty\n2026-11-28,Pelunasan Pelanggan Q4,REF-261128-01,0,185000000.00,PT Sumber Makmur\n2026-11-28,Biaya Layanan Transfer,REF-261128-02,150000.00,0,Bank Mandiri'
  );
  const [xlsxBase64, setXlsxBase64] = useState<string>('');
  const [xlsxFileName, setXlsxFileName] = useState<string>('');
  const [detectedHeaders, setDetectedHeaders] = useState<string[]>([]);
  const [colDate, setColDate] = useState('');
  const [colDesc, setColDesc] = useState('');
  const [colRef, setColRef] = useState('');
  const [colDebit, setColDebit] = useState('');
  const [colCredit, setColCredit] = useState('');
  const [colCounterparty, setColCounterparty] = useState('');
  const [previewRows, setPreviewRows] = useState<Array<Record<string, unknown>> | null>(null);

  const [reconPeriod, setReconPeriod] = useState('2026-11');
  const [reconStmtBal, setReconStmtBal] = useState('');
  const [reconAdjTiming, setReconAdjTiming] = useState('0.00');
  const [reconNotes, setReconNotes] = useState('');
  const [approveTargetId, setApproveTargetId] = useState<string | null>(null);
  const [reopenReconId, setReopenReconId] = useState<string | null>(null);
  const [reopenReason, setReopenReason] = useState('');

  // Manual Match & Reverse Match & Exceptions
  const [matchTargetBtId, setMatchTargetBtId] = useState<string | null>(null);
  const [matchCashTxId, setMatchCashTxId] = useState('');
  const [matchStatus, setMatchStatus] = useState<'MANUAL_MATCHED' | 'PARTIAL_MATCHED' | 'EXCLUDED'>('MANUAL_MATCHED');
  const [matchReason, setMatchReason] = useState('');
  const [reverseBtId, setReverseBtId] = useState<string | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [showExceptionForm, setShowExceptionForm] = useState(false);
  const [exType, setExType] = useState<'TIMING_DIFFERENCE' | 'BANK_FEE' | 'UNIDENTIFIED_DEPOSIT' | 'FX_DIFF' | 'DUPLICATE_SUSPECT' | 'PARTIAL_ALLOCATION'>('BANK_FEE');
  const [exAmount, setExAmount] = useState('150000.00');
  const [exBtId, setExBtId] = useState('');
  const [exNotes, setExNotes] = useState('');

  // Deposit Form & Settle
  const [showDepositForm, setShowDepositForm] = useState(false);
  const [depBank, setDepBank] = useState('Bank Mandiri');
  const [depNum, setDepNum] = useState('');
  const [depCur, setDepCur] = useState<CurrencyCode>('IDR');
  const [depPrincipal, setDepPrincipal] = useState('1500000000.00');
  const [depRate, setDepRate] = useState('5.75');
  const [depComp, setDepComp] = useState<'SIMPLE' | 'MONTHLY' | 'QUARTERLY' | 'ANNUAL'>('MONTHLY');
  const [depStart, setDepStart] = useState('2026-11-01');
  const [depMat, setDepMat] = useState('2027-02-01');
  const [settleDepositId, setSettleDepositId] = useState<string | null>(null);
  const [settleType, setSettleType] = useState<'MATURED' | 'WITHDRAWN_EARLY'>('MATURED');
  const [settleDate, setSettleDate] = useState('2026-11-29');
  const [settleBankId, setSettleBankId] = useState('');

  // Credit Facility & Loan Forms
  const [showFacilityForm, setShowFacilityForm] = useState(false);
  const [facLender, setFacLender] = useState('Bank Mandiri');
  const [facCode, setFacCode] = useState('');
  const [facType, setFacType] = useState<'TERM_LOAN' | 'REVOLVING' | 'WORKING_CAPITAL' | 'OVERDRAFT' | 'SYNDICATION' | 'LC_LINE'>('REVOLVING');
  const [facCur, setFacCur] = useState<CurrencyCode>('IDR');
  const [facLimit, setFacLimit] = useState('25000000000.00');
  const [facMatDate, setFacMatDate] = useState('2028-12-31');

  const [showLoanForm, setShowLoanForm] = useState(false);
  const [loanFacilityId, setLoanFacilityId] = useState('');
  const [loanBankId, setLoanBankId] = useState('');
  const [loanLender, setLoanLender] = useState('Bank BCA');
  const [loanNum, setLoanNum] = useState('');
  const [loanCur, setLoanCur] = useState<CurrencyCode>('IDR');
  const [loanPrincipal, setLoanPrincipal] = useState('12000000000.00');
  const [loanRateType, setLoanRateType] = useState<'FIXED' | 'FLOATING'>('FIXED');
  const [loanRate, setLoanRate] = useState('8.50');
  const [loanSpread, setLoanSpread] = useState('0.00');
  const [loanDayConv, setLoanDayConv] = useState<'ACTUAL_365' | 'ACTUAL_360' | '30_360'>('ACTUAL_365');
  const [loanMethod, setLoanMethod] = useState<'EQUAL_PRINCIPAL' | 'ANNUITY' | 'BULLET' | 'INTEREST_ONLY' | 'CUSTOM'>('ANNUITY');
  const [loanFreq, setLoanFreq] = useState<'MONTHLY' | 'QUARTERLY' | 'SEMI_ANNUAL' | 'ANNUAL' | 'AT_MATURITY'>('MONTHLY');
  const [loanTerm, setLoanTerm] = useState(12);
  const [loanGrace, setLoanGrace] = useState(0);
  const [selectedLoanId, setSelectedLoanId] = useState<string | null>(null);

  const [repayPrincipal, setRepayPrincipal] = useState('500000000.00');
  const [repayInterest, setRepayInterest] = useState('85000000.00');
  const [repayBankId, setRepayBankId] = useState('');

  const [drawdownLoanId, setDrawdownLoanId] = useState<string | null>(null);
  const [drawdownAmt, setDrawdownAmt] = useState('1000000000.00');
  const [drawdownBankId, setDrawdownBankId] = useState('');

  const [rateResetLoanId, setRateResetLoanId] = useState<string | null>(null);
  const [resetBenchRate, setResetBenchRate] = useState('7.25');
  const [resetSpread, setResetSpread] = useState('1.50');
  const [resetEffDate, setResetEffDate] = useState('2026-12-01');

  // FX Exposure Form
  const [showFxForm, setShowFxForm] = useState(false);
  const [fxForeignCur, setFxForeignCur] = useState<CurrencyCode>('USD');
  const [fxAssets, setFxAssets] = useState('250000.00');
  const [fxLiab, setFxLiab] = useState('100000.00');
  const [fxSpot, setFxSpot] = useState('15750.00');
  const [fxHedge, setFxHedge] = useState('50.00');

  useEffect(() => {
    if (!importAccountId && companyAccounts[0]) setImportAccountId(companyAccounts[0].id);
    if (!poolHeaderId && accounts[0]) setPoolHeaderId(accounts[0].id);
    if (!poolPartId && accounts[1]) setPoolPartId(accounts[1].id);
  }, [companyAccounts.length, accounts.length]);

  const handleToggleAccountStatus = async (accId: string, curStatus: string) => {
    setError(null);
    try {
      await apiFetch(`/api/phase2/treasury/bank-accounts/${accId}`, {
        method: 'PATCH',
        token,
        body: { status: curStatus === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' },
      });
      setSuccessMsg('Status rekening bank diperbarui.');
      await loadAllTreasury();
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memperbarui status rekening.');
    }
  };

  const handleCreateMinRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompanyId) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/phase2/liquidity/min-rules', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: activeCompanyId,
          bankAccountId: minRuleBankId || null,
          ruleName: minRuleName,
          currencyCode: minRuleCur,
          minimumBalanceDecimal: minRuleAmount,
          warningBufferPct: minRuleBufferPct,
        },
      });
      setShowMinRuleForm(false);
      setSuccessMsg('Aturan batas kas minimum berhasil ditambahkan.');
      await loadAllTreasury();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal membuat aturan batas kas minimum.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleMinRule = async (ruleId: string, currentlyActive: boolean) => {
    setError(null);
    try {
      await apiFetch(`/api/phase2/liquidity/min-rules/${ruleId}`, {
        method: 'PATCH',
        token,
        body: { isActive: !currentlyActive },
      });
      await loadAllTreasury();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memperbarui aturan minimum kas.');
    }
  };

  const handleGenerateLiquiditySnapshot = async () => {
    if (!activeCompanyId) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/phase2/liquidity/snapshots', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: activeCompanyId,
          reportingCurrency: cur,
          asOfDate: '2026-11-29',
        },
      });
      setSuccessMsg('Snapshot likuiditas & evaluasi gap minimum berhasil direkam.');
      await loadAllTreasury();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal merekam snapshot likuiditas.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateAlertStatus = async (alertId: string, status: 'ACKNOWLEDGED' | 'RESOLVED') => {
    setError(null);
    try {
      await apiFetch(`/api/phase2/liquidity/alerts/${alertId}`, {
        method: 'PATCH',
        token,
        body: { status },
      });
      setSuccessMsg(`Alert likuiditas diperbarui menjadi ${status}.`);
      await loadAllTreasury();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memperbarui status alert.');
    }
  };

  const handleCreatePoolingRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompanyId || !poolHeaderId || !poolPartId) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/phase2/liquidity/pooling-rules', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: activeCompanyId,
          ruleName: poolName,
          headerAccountId: poolHeaderId,
          participantAccountId: poolPartId,
          poolingType: poolType,
          targetBalanceDecimal: poolTargetBal,
          sweepFrequency: poolFreq,
        },
      });
      setShowPoolForm(false);
      setSuccessMsg('Aturan Cash Pooling berhasil disimpan.');
      await loadAllTreasury();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal membuat aturan cash pooling.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExecuteSweep = async (ruleId: string) => {
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ sweepDirection: string; sweepAmount: string; isIntercompany: boolean }>(
        `/api/phase2/liquidity/pooling-rules/${ruleId}/execute`,
        {
          method: 'POST',
          token,
          body: { executionDate: '2026-11-29' },
        }
      );
      setSuccessMsg(
        `Sweep ${res.sweepDirection} sebesar ${res.sweepAmount} selesai${res.isIntercompany ? ' (Intercompany)' : ' (Transfer Internal Netral)'}.`
      );
      await loadAllTreasury();
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengeksekusi sweep cash pooling.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleXlsxUpload = (file: File | null) => {
    if (!file) return;
    setXlsxFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      setXlsxBase64(base64);
    };
    reader.readAsDataURL(file);
  };

  const handleStatementImport = async (previewOnly: boolean) => {
    const bankAccountId = importAccountId || companyAccounts[0]?.id;
    const compId = companyAccounts.find((a) => a.id === bankAccountId)?.companyId || activeCompanyId;
    if (!bankAccountId || !compId) return;
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const mapping =
        colDate || colDesc || colRef || colDebit || colCredit || colCounterparty
          ? {
              dateCol: colDate || undefined,
              descCol: colDesc || undefined,
              refCol: colRef || undefined,
              debitCol: colDebit || undefined,
              creditCol: colCredit || undefined,
              counterpartyCol: colCounterparty || undefined,
            }
          : undefined;

      const res = await apiFetch<{
        parsedCount: number;
        importedCount: number;
        duplicateCount: number;
        autoMatchedCount: number;
        ambiguousSuggestedCount?: number;
        headers?: string[];
        previewRows?: Array<Record<string, unknown>>;
      }>('/api/phase2/treasury/statements/import', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: compId,
          bankAccountId,
          csvText: xlsxBase64 ? undefined : csvText,
          xlsxBase64: xlsxBase64 || undefined,
          mapping,
          previewOnly,
        },
      });
      if (res.headers) setDetectedHeaders(res.headers);
      if (previewOnly) {
        setPreviewRows(res.previewRows ?? []);
      } else {
        setPreviewRows(null);
        setXlsxBase64('');
        setXlsxFileName('');
        setSuccessMsg(
          `Import selesai: ${res.importedCount} mutasi baru, ${res.autoMatchedCount} auto-matched, ${res.ambiguousSuggestedCount ?? 0} kandidat ambigu ditandai, ${res.duplicateCount} duplikat dilewati.`
        );
        await loadAllTreasury();
        onRefresh();
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memproses statement bank.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRunRecon = async (e: React.FormEvent) => {
    e.preventDefault();
    const bankAccountId = importAccountId || companyAccounts[0]?.id;
    const acc = companyAccounts.find((a) => a.id === bankAccountId);
    if (!bankAccountId || !acc) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/phase2/treasury/reconciliations', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: acc.companyId,
          bankAccountId,
          periodCode: reconPeriod,
          statementDate: '2026-11-29',
          statementOpeningBalance: acc.balanceDecimal,
          statementClosingBalance: reconStmtBal || acc.balanceDecimal,
          adjustedTimingDecimal: reconAdjTiming || '0.00',
          explainedVarianceNotes: reconNotes,
        },
      });
      setSuccessMsg('Ringkasan rekonsiliasi bank disimpan.');
      await loadAllTreasury();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menjalankan rekonsiliasi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmApproveRecon = async () => {
    if (!approveTargetId) return;
    const id = approveTargetId;
    setApproveTargetId(null);
    setError(null);
    try {
      await apiFetch(`/api/phase2/treasury/reconciliations/${id}/approve`, {
        method: 'POST',
        token,
        body: { lock: true },
      });
      setSuccessMsg('Rekonsiliasi bank disetujui, transaksi kas ditandai reconciled, dan periode dikunci (LOCKED).');
      await loadAllTreasury();
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyetujui rekonsiliasi.');
    }
  };

  const handleReopenRecon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reopenReconId) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch(`/api/phase2/treasury/reconciliations/${reopenReconId}/reopen`, {
        method: 'POST',
        token,
        body: { reason: reopenReason },
      });
      setReopenReconId(null);
      setReopenReason('');
      setSuccessMsg('Periode rekonsiliasi berhasil dibuka kembali (REOPENED).');
      await loadAllTreasury();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal membuka kembali rekonsiliasi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitManualMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matchTargetBtId) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch(`/api/phase2/treasury/reconciliations/${matchTargetBtId}/match`, {
        method: 'POST',
        token,
        body: {
          cashTransactionId: matchStatus === 'EXCLUDED' ? null : matchCashTxId || null,
          status: matchStatus,
          reason: matchReason || undefined,
        },
      });
      setMatchTargetBtId(null);
      setMatchCashTxId('');
      setMatchReason('');
      setSuccessMsg('Status pencocokan mutasi bank berhasil diperbarui.');
      await loadAllTreasury();
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal melakukan pencocokan manual.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReverseMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseBtId) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch(`/api/phase2/treasury/reconciliations/${reverseBtId}/reverse-match`, {
        method: 'POST',
        token,
        body: { reason: reverseReason },
      });
      setReverseBtId(null);
      setReverseReason('');
      setSuccessMsg('Pencocokan mutasi bank berhasil dibatalkan (Reversal).');
      await loadAllTreasury();
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal membatalkan match mutasi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateException = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompanyId) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/phase2/treasury/reconciliation-exceptions', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: activeCompanyId,
          bankTransactionId: exBtId || null,
          exceptionType: exType,
          amountDecimal: exAmount,
          notes: exNotes,
        },
      });
      setShowExceptionForm(false);
      setExNotes('');
      setSuccessMsg('Item pengecualian / selisih rekonsiliasi tercatat.');
      await loadAllTreasury();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mencatat exception rekonsiliasi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateExceptionStatus = async (exId: string, status: 'RESOLVED' | 'WRITTEN_OFF') => {
    setError(null);
    try {
      await apiFetch(`/api/phase2/treasury/reconciliation-exceptions/${exId}`, {
        method: 'PATCH',
        token,
        body: { status },
      });
      setSuccessMsg(`Status exception diperbarui ke ${status}.`);
      await loadAllTreasury();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memperbarui status exception.');
    }
  };

  const handleCreateDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompanyId) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/phase2/treasury/deposits', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: activeCompanyId,
          bankName: depBank,
          depositNumber: depNum || `DEP-${Date.now().toString().slice(-5)}`,
          currencyCode: depCur,
          principalDecimal: depPrincipal,
          interestRatePct: depRate,
          startDate: depStart,
          maturityDate: depMat,
          dayCountConvention: 365,
          compoundingConvention: depComp,
        },
      });
      setShowDepositForm(false);
      setDepNum('');
      setSuccessMsg('Deposito berjangka dan jadwal jatuh tempo berhasil disimpan.');
      await loadAllTreasury();
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyimpan deposito.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSettleDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleDepositId) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch(`/api/phase2/treasury/deposits/${settleDepositId}/settle`, {
        method: 'POST',
        token,
        body: {
          settlementType: settleType,
          settlementDate: settleDate,
          bankAccountId: settleBankId || null,
        },
      });
      setSettleDepositId(null);
      setSuccessMsg('Pencairan deposito berhasil dicatat.');
      await loadAllTreasury();
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mencairkan deposito.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateCreditFacility = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompanyId) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/phase2/treasury/credit-facilities', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: activeCompanyId,
          lenderName: facLender,
          facilityCode: facCode || `FAC-${Date.now().toString().slice(-5)}`,
          facilityType: facType,
          currencyCode: facCur,
          facilityLimitDecimal: facLimit,
          maturityDate: facMatDate,
        },
      });
      setShowFacilityForm(false);
      setFacCode('');
      setSuccessMsg('Fasilitas kredit baru berhasil ditambahkan.');
      await loadAllTreasury();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal membuat fasilitas kredit.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompanyId) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/phase2/treasury/loans', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: activeCompanyId,
          facilityId: loanFacilityId || null,
          bankAccountId: loanBankId || null,
          lenderName: loanLender,
          loanNumber: loanNum || `LN-${Date.now().toString().slice(-5)}`,
          facilityType: 'TERM_LOAN',
          currencyCode: loanCur,
          facilityLimitDecimal: loanPrincipal,
          principalDrawnDecimal: loanPrincipal,
          interestRateType: loanRateType,
          benchmarkRatePct: loanRate,
          spreadPct: loanSpread || '0.00',
          dayCountBasis: loanDayConv === 'ACTUAL_365' ? 365 : 360,
          dayCountConvention: loanDayConv,
          amortizationMethod: loanMethod,
          repaymentFrequency: loanFreq,
          termMonths: loanTerm,
          gracePeriodMonths: loanGrace,
          startDate: '2026-11-01',
          maturityDate: '2027-11-01',
          covenantMinDscr: '1.25',
        },
      });
      setShowLoanForm(false);
      setLoanNum('');
      setSuccessMsg(`Pinjaman (${loanMethod}, ${loanDayConv}) beserta jadwal amortisasi berhasil dibuat.`);
      await loadAllTreasury();
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal membuat pinjaman.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoanDrawdown = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!drawdownLoanId) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch(`/api/phase2/treasury/loans/${drawdownLoanId}/drawdown`, {
        method: 'POST',
        token,
        body: {
          drawdownDate: '2026-11-29',
          amountDecimal: drawdownAmt,
          bankAccountId: drawdownBankId || null,
          referenceNumber: `DRW-${Date.now().toString().slice(-6)}`,
        },
      });
      setDrawdownLoanId(null);
      setSuccessMsg('Penarikan tambahan (Drawdown) pinjaman berhasil dicatat.');
      await loadAllTreasury();
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mencatat drawdown pinjaman.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRateReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rateResetLoanId) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch(`/api/phase2/treasury/loans/${rateResetLoanId}/rate-reset`, {
        method: 'POST',
        token,
        body: {
          effectiveDate: resetEffDate,
          benchmarkRatePct: resetBenchRate,
          spreadPct: resetSpread,
          sourceReference: 'BI7DRR / JIBOR Reset',
        },
      });
      setRateResetLoanId(null);
      setSuccessMsg('Floating rate reset berhasil dan jadwal angsuran masa depan dihitung ulang.');
      await loadAllTreasury();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal melakukan floating rate reset.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecordRepayment = async (loanId: string) => {
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch(`/api/phase2/treasury/loans/${loanId}/repayment`, {
        method: 'POST',
        token,
        body: {
          paymentDate: '2026-11-29',
          principalPaidDecimal: repayPrincipal,
          interestPaidDecimal: repayInterest,
          feePaidDecimal: '0.00',
          bankAccountId: repayBankId || null,
          referenceNumber: `PAY-${Date.now().toString().slice(-6)}`,
        },
      });
      setSuccessMsg('Pembayaran angsuran pinjaman dan Debt Roll-Forward berhasil dicatat.');
      await loadAllTreasury();
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mencatat pelunasan.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveFx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompanyId) return;
    setError(null);
    try {
      await apiFetch('/api/phase2/treasury/fx-exposures', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: activeCompanyId,
          foreignCurrency: fxForeignCur,
          reportingCurrency: cur,
          foreignAssetsDecimal: fxAssets,
          foreignLiabilitiesDecimal: fxLiab,
          spotRateDecimal: fxSpot,
          hedgeCoveragePct: fxHedge,
          asOfDate: '2026-11-29',
        },
      });
      setShowFxForm(false);
      setSuccessMsg('Eksposur FX dan dampak stress +10% berhasil dihitung ulang.');
      await loadAllTreasury();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyimpan eksposur FX.');
    }
  };

  const displayedSchedules = overview
    ? selectedLoanId
      ? overview.loanSchedules.filter((s) => String(s.loan_id) === selectedLoanId)
      : overview.loanSchedules.slice(0, 12)
    : [];

  return (
    <div className="space-y-6">
      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/60 p-3 text-xs text-red-700 dark:text-red-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      {successMsg && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/50 p-3 text-xs text-emerald-800 dark:text-emerald-300">
          {successMsg}
        </div>
      )}

      {analytics && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            title="Deposito & Investasi"
            value={formatCurrencyDisplay(analytics.treasury.totalDepositsAndInvestments, cur)}
            subtitle={`Bunga Masuk/Thn: ${formatCurrencyDisplay(analytics.treasury.annualizedInterestIncome, cur)}`}
            formulaId="DEPOSIT_COMPOUND_MATURITY"
            tone="positive"
            onInspectFormula={onInspectFormula}
          />
          <KpiCard
            title="Total Pinjaman & Fasilitas"
            value={formatCurrencyDisplay(analytics.treasury.totalDebtOutstanding, cur)}
            subtitle={`WAvg Rate: ${analytics.treasury.weightedAverageInterestRatePct ?? 'N/A'}%`}
            formulaId="LOAN_AMORTIZATION"
            onInspectFormula={onInspectFormula}
          />
          <KpiCard
            title="Net Debt & Leverage"
            value={formatCurrencyDisplay(analytics.treasury.netDebt, cur)}
            subtitle={`Debt/Equity: ${analytics.treasury.debtToEquity ?? 'N/A'}x · Debt/EBITDA: ${analytics.treasury.debtToEbitda ?? 'N/A'}x`}
            formulaId="DEBT_METRICS"
            onInspectFormula={onInspectFormula}
          />
          <KpiCard
            title="DSCR & Beban Bunga/Thn"
            value={`${analytics.treasury.dscr ?? 'N/A'}x`}
            subtitle={`Beban Bunga: ${formatCurrencyDisplay(analytics.treasury.annualizedInterestExpense, cur)}`}
            formulaId="DEBT_METRICS"
            tone={analytics.treasury.dscr && Number(analytics.treasury.dscr) < 1.2 ? 'danger' : 'positive'}
            onInspectFormula={onInspectFormula}
          />
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 w-fit">
        {[
          { id: 'BALANCES', label: 'Rekening & Saldo' },
          { id: 'LIQUIDITY', label: 'Likuiditas & Gap Alert' },
          { id: 'RECONCILIATION', label: 'Import CSV/XLSX & Rekonsiliasi' },
          { id: 'DEPOSITS', label: 'Deposito & Pencairan' },
          { id: 'LOANS', label: 'Fasilitas, Pinjaman & Rate Reset' },
          { id: 'FX_POOLING', label: 'Cash Pooling Sweep & FX' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id as TreasurySubTab)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              subTab === t.id
                ? 'bg-white dark:bg-[#151D27] text-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 1. BANK BALANCES */}
      {subTab === 'BALANCES' && (
        <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Posisi Saldo Rekening Bank (Ledger vs Available vs Restricted)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Memantau saldo buku, dana tertahan/diblokir, cadangan minimum, dan status operasional rekening
            </p>
          </div>

          {!overview || overview.bankBalances.length === 0 ? (
            <EmptyState
              title="Belum Ada Data Saldo Rekening"
              description="Tambahkan rekening bank pada tab Manajemen Kas untuk mulai melacak posisi saldo."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-3 font-medium">Rekening / Bank</th>
                    <th className="py-2 px-3 font-medium">Kategori</th>
                    <th className="py-2 px-3 font-medium text-right">Ledger</th>
                    <th className="py-2 px-3 font-medium text-right">Available</th>
                    <th className="py-2 px-3 font-medium text-right">Restricted / Blocked</th>
                    <th className="py-2 px-3 font-medium">Status</th>
                    <th className="py-2 pl-3 font-medium text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {overview.bankBalances.map((b, i) => {
                    const accCur = String(b.currency_code || 'IDR') as CurrencyCode;
                    const accId = String(b.bank_account_id || b.id);
                    const statusStr = String(b.account_status || 'ACTIVE');
                    return (
                      <tr key={`${accId}-${i}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-slate-900 dark:text-white">{String(b.account_name)}</div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {String(b.bank_name)} · {String(b.account_number_masked || '-')}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                          {String(b.account_category || b.account_type)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {formatCurrencyDisplay(String(b.ledger_balance_decimal || '0'), accCur)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                          {formatCurrencyDisplay(String(b.available_balance_decimal || '0'), accCur)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">
                          {formatCurrencyDisplay(String(b.restricted_balance_decimal || '0'), accCur)} /{' '}
                          {formatCurrencyDisplay(String(b.blocked_balance_decimal || '0'), accCur)}
                        </td>
                        <td className="py-2.5 px-3">
                          <StatusBadge status={statusStr} />
                        </td>
                        <td className="py-2.5 pl-3 text-right">
                          <button
                            type="button"
                            onClick={() => void handleToggleAccountStatus(accId, statusStr)}
                            className="rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                          >
                            {statusStr === 'ACTIVE' ? 'Nonaktifkan' : 'Aktifkan'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 2. LIQUIDITY MANAGEMENT & ALERTS */}
      {subTab === 'LIQUIDITY' && (
        <div className="space-y-6">
          {liqOverview && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <KpiCard
                title="Available Cash (Bebas)"
                value={formatCurrencyDisplay(liqOverview.summary.availableCash, cur)}
                subtitle={`Total Ledger: ${formatCurrencyDisplay(liqOverview.summary.totalCashBalance, cur)}`}
                tone="positive"
              />
              <KpiCard
                title="Restricted & Blocked Cash"
                value={formatCurrencyDisplay(
                  String(Number(liqOverview.summary.restrictedCash) + Number(liqOverview.summary.blockedCash)),
                  cur
                )}
                subtitle="Dikecualikan dari Available Cash"
              />
              <KpiCard
                title="Undrawn Credit Facilities"
                value={formatCurrencyDisplay(liqOverview.summary.undrawnCreditFacilities, cur)}
                subtitle="Plafon kredit siaga (Bukan Kas)"
              />
              <KpiCard
                title="Liquidity Gap vs Minimum"
                value={formatCurrencyDisplay(liqOverview.summary.liquidityGap, cur)}
                subtitle={`Min Cash: ${formatCurrencyDisplay(liqOverview.summary.minimumCashRequired, cur)}`}
                tone={Number(liqOverview.summary.liquidityGap) < 0 ? 'danger' : 'positive'}
              />
              <KpiCard
                title="Cash Runway"
                value={
                  liqOverview.summary.runwayStatus === 'CASH_GENERATING'
                    ? 'Cash Generating'
                    : liqOverview.summary.cashRunwayDays !== null
                      ? `${liqOverview.summary.cashRunwayDays} hari`
                      : 'N/A'
                }
                subtitle={`Avg Burn/Hari: ${formatCurrencyDisplay(liqOverview.summary.avgDailyBurn, cur)}`}
                tone={liqOverview.summary.runwayStatus === 'SHORT_RUNWAY' ? 'danger' : 'positive'}
              />
            </div>
          )}

          {/* Minimum Cash Rules & Snapshot Generator */}
          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Kebijakan Batas Kas Minimum & Snapshot Likuiditas
                </h3>
                <p className="text-xs text-slate-500">
                  Menentukan batas cadangan kas per entitas atau rekening untuk memicu alert otomatis saat liquidity gap negatif
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleGenerateLiquiditySnapshot()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Rekam Snapshot Likuiditas
                </button>
                <button
                  type="button"
                  onClick={() => setShowMinRuleForm((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F4C81] px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" /> Aturan Minimum Kas
                </button>
              </div>
            </div>

            {showMinRuleForm && (
              <form
                onSubmit={handleCreateMinRule}
                className="p-4 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs"
              >
                <input
                  required
                  placeholder="Nama Aturan"
                  value={minRuleName}
                  onChange={(e) => setMinRuleName(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                />
                <select
                  value={minRuleBankId}
                  onChange={(e) => setMinRuleBankId(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  <option value="">Seluruh Rekening Perusahaan</option>
                  {companyAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.accountName} ({a.currencyCode})
                    </option>
                  ))}
                </select>
                <select
                  value={minRuleCur}
                  onChange={(e) => setMinRuleCur(e.target.value as CurrencyCode)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  <option value="IDR">IDR</option>
                  <option value="USD">USD</option>
                  <option value="SGD">SGD</option>
                </select>
                <input
                  required
                  placeholder="Nominal Minimum"
                  value={minRuleAmount}
                  onChange={(e) => setMinRuleAmount(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
                />
                <input
                  placeholder="Buffer Peringatan (%)"
                  value={minRuleBufferPct}
                  onChange={(e) => setMinRuleBufferPct(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
                />
                <div className="sm:col-span-5 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowMinRuleForm(false)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-lg bg-[#0F4C81] px-4 py-1.5 text-white font-medium"
                  >
                    Simpan Aturan
                  </button>
                </div>
              </form>
            )}

            {liqOverview && liqOverview.minimumCashRules.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                      <th className="py-2 pr-3">Nama Aturan</th>
                      <th className="py-2 px-3">Berlaku Mulai</th>
                      <th className="py-2 px-3 text-right">Batas Minimum</th>
                      <th className="py-2 px-3 text-right">Warning Buffer</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 pl-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {liqOverview.minimumCashRules.map((r) => {
                      const active = Number(r.is_active) === 1 || r.is_active === true;
                      return (
                        <tr key={String(r.id)}>
                          <td className="py-2 pr-3 font-medium">{String(r.rule_name)}</td>
                          <td className="py-2 px-3 font-mono">{String(r.effective_from)}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                            {formatCurrencyDisplay(String(r.minimum_balance_decimal), String(r.currency_code) as CurrencyCode)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono">{String(r.warning_buffer_pct)}%</td>
                          <td className="py-2 px-3">
                            <StatusBadge status={active ? 'ACTIVE' : 'INACTIVE'} />
                          </td>
                          <td className="py-2 pl-3 text-right">
                            <button
                              type="button"
                              onClick={() => void handleToggleMinRule(String(r.id), active)}
                              className="rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px]"
                            >
                              {active ? 'Nonaktifkan' : 'Aktifkan'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Liquidity Alerts */}
            <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-600" /> Peringatan Likuiditas (Liquidity Alerts)
              </h4>
              {!liqOverview || liqOverview.alerts.length === 0 ? (
                <p className="text-xs text-slate-500">Tidak ada alert kekurangan kas saat ini.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {liqOverview.alerts.map((al) => (
                    <div
                      key={String(al.id)}
                      className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 dark:text-white">
                          {String(al.alert_type)} · {String(al.alert_date)}
                        </div>
                        <div className="text-[11px] text-slate-500">{String(al.message)}</div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <StatusBadge status={String(al.status)} />
                        {String(al.status) === 'OPEN' && (
                          <button
                            type="button"
                            onClick={() => void handleUpdateAlertStatus(String(al.id), 'ACKNOWLEDGED')}
                            className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px]"
                          >
                            Ack
                          </button>
                        )}
                        {String(al.status) !== 'RESOLVED' && (
                          <button
                            type="button"
                            onClick={() => void handleUpdateAlertStatus(String(al.id), 'RESOLVED')}
                            className="rounded bg-emerald-700 px-2 py-1 text-[11px] text-white"
                          >
                            Resolve
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Liquidity Snapshots */}
            <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Riwayat Snapshot Likuiditas</h4>
              {!liqOverview || liqOverview.snapshots.length === 0 ? (
                <p className="text-xs text-slate-500">Klik "Rekam Snapshot Likuiditas" untuk menyimpan posisi likuiditas periode berjalan.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                        <th className="py-2 pr-2">Tanggal</th>
                        <th className="py-2 px-2 text-right">Available</th>
                        <th className="py-2 px-2 text-right">Gap</th>
                        <th className="py-2 pl-2 text-right">Runway</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                      {liqOverview.snapshots.slice(0, 8).map((s) => (
                        <tr key={String(s.id)}>
                          <td className="py-2 pr-2">{String(s.snapshot_date)}</td>
                          <td className="py-2 px-2 text-right">
                            {formatCurrencyDisplay(String(s.available_cash_decimal), String(s.currency_code) as CurrencyCode)}
                          </td>
                          <td className={`py-2 px-2 text-right ${Number(s.liquidity_gap_decimal) < 0 ? 'text-red-600' : 'text-emerald-700'}`}>
                            {formatCurrencyDisplay(String(s.liquidity_gap_decimal), String(s.currency_code) as CurrencyCode)}
                          </td>
                          <td className="py-2 pl-2 text-right">
                            {String(s.runway_status) === 'CASH_GENERATING' ? 'Generating' : `${String(s.cash_runway_days ?? 'N/A')} hr`}
                          </td>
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

      {/* 3. CSV/XLSX STATEMENT IMPORT, RECONCILIATION, EXCEPTIONS & REOPEN */}
      {subTab === 'RECONCILIATION' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Import Rekening Koran Bank (CSV RFC-4180 / Excel .xlsx)
                </h3>
                <FileSpreadsheet className="w-4 h-4 text-slate-500" />
              </div>
              <select
                value={importAccountId}
                onChange={(e) => setImportAccountId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 text-xs"
              >
                {companyAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.bankName} — {a.accountName} ({a.currencyCode})
                  </option>
                ))}
              </select>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{xlsxFileName ? `File: ${xlsxFileName}` : 'Pilih File Excel (.xlsx)'}</span>
                  <input
                    type="file"
                    accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    onChange={(e) => handleXlsxUpload(e.target.files?.[0] ?? null)}
                    className="hidden"
                  />
                </label>
                {xlsxBase64 && (
                  <button
                    type="button"
                    onClick={() => {
                      setXlsxBase64('');
                      setXlsxFileName('');
                    }}
                    className="text-red-600 hover:underline"
                  >
                    Hapus XLSX (Pakai CSV)
                  </button>
                )}
              </div>

              {!xlsxBase64 && (
                <textarea
                  rows={4}
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F14] p-3 text-xs font-mono"
                />
              )}

              {/* Column Mapping Overrides */}
              <div className="grid grid-cols-3 gap-2 text-[11px]">
                <input
                  placeholder="Kolom Tanggal (auto)"
                  value={colDate}
                  onChange={(e) => setColDate(e.target.value)}
                  list="recon-headers"
                  className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1"
                />
                <input
                  placeholder="Kolom Deskripsi (auto)"
                  value={colDesc}
                  onChange={(e) => setColDesc(e.target.value)}
                  list="recon-headers"
                  className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1"
                />
                <input
                  placeholder="Kolom Ref (auto)"
                  value={colRef}
                  onChange={(e) => setColRef(e.target.value)}
                  list="recon-headers"
                  className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1"
                />
                <input
                  placeholder="Kolom Debit (auto)"
                  value={colDebit}
                  onChange={(e) => setColDebit(e.target.value)}
                  list="recon-headers"
                  className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1"
                />
                <input
                  placeholder="Kolom Kredit (auto)"
                  value={colCredit}
                  onChange={(e) => setColCredit(e.target.value)}
                  list="recon-headers"
                  className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1"
                />
                <input
                  placeholder="Kolom Counterparty (auto)"
                  value={colCounterparty}
                  onChange={(e) => setColCounterparty(e.target.value)}
                  list="recon-headers"
                  className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1"
                />
                <datalist id="recon-headers">
                  {detectedHeaders.map((h) => (
                    <option key={h} value={h} />
                  ))}
                </datalist>
              </div>

              <div className="flex flex-wrap gap-2 justify-end">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleStatementImport(true)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0"
                >
                  Pratinjau & Deteksi Kolom
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleStatementImport(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F4C81] px-4 py-1.5 text-xs font-medium text-white whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" /> Impor & Auto-Match
                </button>
              </div>
              {previewRows && (
                <div className="text-xs border-t border-slate-100 dark:border-[#293544] pt-2">
                  Pratinjau siap diimpor: <strong className="font-mono">{previewRows.length}</strong> baris tervalidasi.
                </div>
              )}
            </div>

            <form
              onSubmit={handleRunRecon}
              className="lg:col-span-6 rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3"
            >
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Ringkasan Rekonsiliasi & Approval Sign-Off
              </h3>
              <div className="grid grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block text-slate-500 mb-1">Periode (YYYY-MM)</label>
                  <input
                    required
                    value={reconPeriod}
                    onChange={(e) => setReconPeriod(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Saldo Akhir Koran</label>
                  <input
                    value={reconStmtBal}
                    onChange={(e) => setReconStmtBal(e.target.value)}
                    placeholder="Auto dari saldo buku"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Adj. Timing (DIT/OSC)</label>
                  <input
                    value={reconAdjTiming}
                    onChange={(e) => setReconAdjTiming(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono"
                  />
                </div>
              </div>
              <div className="text-xs">
                <label className="block text-slate-500 mb-1">Catatan Penjelasan Selisih (Wajib jika selisih &gt; 0)</label>
                <input
                  value={reconNotes}
                  onChange={(e) => setReconNotes(e.target.value)}
                  placeholder="Biaya admin bank / deposit in transit..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2"
                />
              </div>
              <div className="flex justify-end">
                <button type="submit" disabled={submitting} className="rounded-lg bg-[#0F4C81] px-4 py-2 text-xs font-medium text-white">
                  Simpan Rekonsiliasi Periode
                </button>
              </div>

              {overview && overview.reconciliations.length > 0 && (
                <div className="pt-3 border-t border-slate-100 dark:border-[#293544] space-y-2">
                  {overview.reconciliations.map((r) => {
                    const rId = String(r.id);
                    const rStatus = String(r.status);
                    return (
                      <div key={rId} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div>
                          <span className="font-medium text-slate-900 dark:text-white">
                            {String(r.account_name)} ({String(r.period_code)})
                          </span>
                          <div className="text-[11px] font-mono text-slate-500">
                            Selisih: {String(r.reconciled_difference)} · Matched: {String(r.matched_count)} / Unmatched:{' '}
                            {String(r.unmatched_count)}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusBadge status={rStatus} />
                          {rStatus !== 'LOCKED' ? (
                            <button
                              type="button"
                              onClick={() => setApproveTargetId(rId)}
                              className="inline-flex items-center gap-1 rounded border border-emerald-600 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400"
                            >
                              <CheckCircle2 className="w-3 h-3" /> Setujui & Kunci
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setReopenReconId(rId)}
                              className="inline-flex items-center gap-1 rounded border border-amber-600 px-2.5 py-1 text-[11px] font-medium text-amber-700 dark:text-amber-400"
                            >
                              <Unlock className="w-3 h-3" /> Reopen
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {reopenReconId && (
                <div className="p-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 space-y-2 text-xs">
                  <div className="font-medium text-amber-900 dark:text-amber-200">
                    Buka Kembali Periode Terkunci (Audit Log Wajib)
                  </div>
                  <div className="flex gap-2">
                    <input
                      value={reopenReason}
                      onChange={(e) => setReopenReason(e.target.value)}
                      placeholder="Alasan resmi pembukaan kembali (min 5 karakter)..."
                      className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2.5 py-1"
                    />
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={(e) => void handleReopenRecon(e)}
                      className="rounded bg-amber-700 px-3 py-1 text-white font-medium"
                    >
                      Konfirmasi Reopen
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReopenReconId(null);
                        setReopenReason('');
                      }}
                      className="rounded border border-slate-300 px-2.5 py-1"
                    >
                      Batal
                    </button>
                  </div>
                </div>
              )}
            </form>
          </div>

          {/* Bank Statement Lines with Confidence, Ambiguity & Manual/Reverse Matching */}
          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
              Daftar Mutasi Statement Bank, Skor Confidence & Pencocokan Manual
            </h4>
            {!overview || overview.bankTransactions.length === 0 ? (
              <EmptyState
                title="Belum Ada Mutasi Statement"
                description="Impor CSV atau Excel (.xlsx) mutasi rekening koran di atas untuk memulai auto-matching."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                      <th className="py-2 pr-3">Tanggal / Ref</th>
                      <th className="py-2 px-3">Rekening</th>
                      <th className="py-2 px-3">Deskripsi & Lawan</th>
                      <th className="py-2 px-3 text-right">Debit / Kredit</th>
                      <th className="py-2 px-3">Confidence & Alasan Match</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 pl-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {overview.bankTransactions.slice(0, 30).map((bt) => {
                      const btId = String(bt.id);
                      const creditVal = Number(bt.credit_decimal || 0);
                      const debitVal = Number(bt.debit_decimal || 0);
                      const isCredit = creditVal > 0;
                      const amtStr = isCredit ? String(bt.credit_decimal) : String(bt.debit_decimal);
                      const rStatus = String(bt.reconciliation_status || 'UNMATCHED');
                      const sugStatus = String(bt.suggestion_status || 'NONE');
                      return (
                        <tr key={btId}>
                          <td className="py-2 pr-3 font-mono">
                            <div>{String(bt.transaction_date)}</div>
                            <div className="text-[11px] text-slate-500">{String(bt.reference_number || '-')}</div>
                          </td>
                          <td className="py-2 px-3">{String(bt.account_name)}</td>
                          <td className="py-2 px-3">
                            <div className="font-medium">{String(bt.description)}</div>
                            <div className="text-[11px] text-slate-500">{String(bt.counterparty || '-')}</div>
                          </td>
                          <td
                            className={`py-2 px-3 text-right font-mono tabular-nums font-semibold ${
                              isCredit ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
                            }`}
                          >
                            {isCredit ? '+' : '-'}
                            {formatCurrencyDisplay(amtStr, String(bt.currency_code) as CurrencyCode)}
                          </td>
                          <td className="py-2 px-3">
                            <div className="font-mono text-[11px]">
                              Score: {String(bt.match_confidence ?? 0)}%
                              {sugStatus === 'SUGGESTED_AMBIGUOUS' && (
                                <span className="ml-1.5 text-amber-700 dark:text-amber-400 font-semibold">
                                  [AMBIGUOUS TIE]
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 max-w-xs truncate" title={String(bt.match_reason || '')}>
                              {String(bt.match_reason || '-')}
                            </div>
                          </td>
                          <td className="py-2 px-3">
                            <StatusBadge status={rStatus} />
                          </td>
                          <td className="py-2 pl-3 text-right space-x-1 whitespace-nowrap">
                            {rStatus === 'UNMATCHED' || sugStatus === 'SUGGESTED_AMBIGUOUS' ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setMatchTargetBtId(btId);
                                  setMatchCashTxId(String(bt.suggested_cash_tx_id || ''));
                                }}
                                className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] hover:bg-slate-50 dark:hover:bg-slate-800"
                              >
                                Match Manual
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setReverseBtId(btId)}
                                className="inline-flex items-center gap-1 rounded border border-red-300 dark:border-red-800 px-2 py-1 text-[11px] text-red-700 dark:text-red-400"
                              >
                                <RotateCcw className="w-3 h-3" /> Reverse
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {matchTargetBtId && (
              <form
                onSubmit={handleSubmitManualMatch}
                className="p-4 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs"
              >
                <select
                  value={matchStatus}
                  onChange={(e) => setMatchStatus(e.target.value as typeof matchStatus)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  <option value="MANUAL_MATCHED">MANUAL_MATCHED</option>
                  <option value="PARTIAL_MATCHED">PARTIAL_MATCHED</option>
                  <option value="EXCLUDED">EXCLUDED (Abaikan)</option>
                </select>
                <select
                  value={matchCashTxId}
                  onChange={(e) => setMatchCashTxId(e.target.value)}
                  disabled={matchStatus === 'EXCLUDED'}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  <option value="">Pilih Transaksi Buku Kas (APPROVED)</option>
                  {openCashTx.map((tx) => (
                    <option key={tx.id} value={tx.id}>
                      {tx.transactionDate} · {tx.description} ({formatCurrencyDisplay(tx.amountDecimal, tx.currencyCode)})
                    </option>
                  ))}
                </select>
                <input
                  placeholder="Catatan / alasan pencocokan..."
                  value={matchReason}
                  onChange={(e) => setMatchReason(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                />
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setMatchTargetBtId(null)} className="rounded border px-3 py-1.5">
                    Batal
                  </button>
                  <button type="submit" disabled={submitting} className="rounded bg-[#0F4C81] px-4 py-1.5 text-white">
                    Simpan Match
                  </button>
                </div>
              </form>
            )}

            {reverseBtId && (
              <form
                onSubmit={handleReverseMatch}
                className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 flex flex-wrap items-center gap-2 text-xs"
              >
                <span className="font-medium text-red-700 dark:text-red-300">Batalkan Match Mutasi:</span>
                <input
                  required
                  value={reverseReason}
                  onChange={(e) => setReverseReason(e.target.value)}
                  placeholder="Alasan pembatalan match (min 3 karakter)..."
                  className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-1.5"
                />
                <button type="submit" disabled={submitting} className="rounded bg-red-700 px-3 py-1.5 text-white">
                  Reverse Match
                </button>
                <button type="button" onClick={() => setReverseBtId(null)} className="rounded border px-3 py-1.5">
                  Batal
                </button>
              </form>
            )}
          </div>

          {/* Reconciliation Exceptions */}
          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Item Pengecualian & Selisih Rekonsiliasi (Bank Fee, Timing Diff, FX Diff)
                </h4>
                <p className="text-xs text-slate-500">Pelacakan selisih terbuka hingga diselesaikan atau di-write-off</p>
              </div>
              <button
                type="button"
                onClick={() => setShowExceptionForm((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium"
              >
                <Plus className="w-3.5 h-3.5" /> Catat Exception Selisih
              </button>
            </div>

            {showExceptionForm && (
              <form
                onSubmit={handleCreateException}
                className="p-4 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs"
              >
                <select
                  value={exType}
                  onChange={(e) => setExType(e.target.value as typeof exType)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  <option value="BANK_FEE">BANK_FEE</option>
                  <option value="TIMING_DIFFERENCE">TIMING_DIFFERENCE</option>
                  <option value="UNIDENTIFIED_DEPOSIT">UNIDENTIFIED_DEPOSIT</option>
                  <option value="FX_DIFF">FX_DIFF</option>
                  <option value="DUPLICATE_SUSPECT">DUPLICATE_SUSPECT</option>
                  <option value="PARTIAL_ALLOCATION">PARTIAL_ALLOCATION</option>
                </select>
                <select
                  value={exBtId}
                  onChange={(e) => setExBtId(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  <option value="">Mutasi Bank Terkait (Opsional)</option>
                  {overview?.bankTransactions.slice(0, 50).map((bt) => (
                    <option key={String(bt.id)} value={String(bt.id)}>
                      {String(bt.transaction_date)} · {String(bt.description)}
                    </option>
                  ))}
                </select>
                <input
                  required
                  placeholder="Nominal Selisih"
                  value={exAmount}
                  onChange={(e) => setExAmount(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
                />
                <input
                  required
                  placeholder="Catatan penjelasan..."
                  value={exNotes}
                  onChange={(e) => setExNotes(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                />
                <div className="sm:col-span-4 flex justify-end gap-2">
                  <button type="button" onClick={() => setShowExceptionForm(false)} className="rounded border px-3 py-1.5">
                    Batal
                  </button>
                  <button type="submit" disabled={submitting} className="rounded bg-[#0F4C81] px-4 py-1.5 text-white">
                    Simpan Exception
                  </button>
                </div>
              </form>
            )}

            {overview && overview.reconciliationExceptions.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                      <th className="py-2 pr-3">Jenis Exception</th>
                      <th className="py-2 px-3">Catatan / Mutasi</th>
                      <th className="py-2 px-3 text-right">Nominal</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 pl-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {overview.reconciliationExceptions.map((ex) => {
                      const exId = String(ex.id);
                      const status = String(ex.resolution_status || 'OPEN');
                      return (
                        <tr key={exId}>
                          <td className="py-2 pr-3 font-mono font-medium">{String(ex.exception_type)}</td>
                          <td className="py-2 px-3">
                            <div>{String(ex.notes)}</div>
                            {Boolean(ex.bank_tx_description) && (
                              <div className="text-[11px] text-slate-500">
                                Mutasi: {String(ex.bank_tx_date)} · {String(ex.bank_tx_description)}
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {formatCurrencyDisplay(String(ex.amount_decimal), cur)}
                          </td>
                          <td className="py-2 px-3">
                            <StatusBadge status={status} />
                          </td>
                          <td className="py-2 pl-3 text-right space-x-1">
                            {status === 'OPEN' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleUpdateExceptionStatus(exId, 'RESOLVED')}
                                  className="rounded border border-emerald-600 px-2 py-1 text-[11px] text-emerald-700"
                                >
                                  Resolve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleUpdateExceptionStatus(exId, 'WRITTEN_OFF')}
                                  className="rounded border border-slate-300 px-2 py-1 text-[11px]"
                                >
                                  Write-off
                                </button>
                              </>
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
        </div>
      )}

      {/* 4. DEPOSITS & SETTLEMENT */}
      {subTab === 'DEPOSITS' && (
        <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Deposito Berjangka, Proyeksi Hasil Neto & Pencairan
              </h3>
              <p className="text-xs text-slate-500">
                Mendukung compounding Simple, Monthly, Quarterly, Annual, pajak 20%, dan pencairan jatuh tempo atau dini
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowDepositForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F4C81] px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> Tempatkan Deposito
            </button>
          </div>

          {showDepositForm && (
            <form
              onSubmit={handleCreateDeposit}
              className="p-4 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs"
            >
              <input
                required
                placeholder="Bank Penempatan"
                value={depBank}
                onChange={(e) => setDepBank(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
              />
              <input
                placeholder="No. Bilyet Deposito"
                value={depNum}
                onChange={(e) => setDepNum(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
              />
              <select
                value={depCur}
                onChange={(e) => setDepCur(e.target.value as CurrencyCode)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
              >
                <option value="IDR">IDR</option>
                <option value="USD">USD</option>
                <option value="SGD">SGD</option>
              </select>
              <input
                required
                placeholder="Pokok Deposito"
                value={depPrincipal}
                onChange={(e) => setDepPrincipal(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
              />
              <input
                required
                placeholder="Bunga Tahunan (%)"
                value={depRate}
                onChange={(e) => setDepRate(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
              />
              <select
                value={depComp}
                onChange={(e) => setDepComp(e.target.value as typeof depComp)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
              >
                <option value="SIMPLE">SIMPLE</option>
                <option value="MONTHLY">MONTHLY</option>
                <option value="QUARTERLY">QUARTERLY</option>
                <option value="ANNUAL">ANNUAL</option>
              </select>
              <input
                required
                type="date"
                value={depStart}
                onChange={(e) => setDepStart(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
              />
              <input
                required
                type="date"
                value={depMat}
                onChange={(e) => setDepMat(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
              />
              <div className="sm:col-span-4 flex justify-end gap-2">
                <button type="button" onClick={() => setShowDepositForm(false)} className="rounded-lg border border-slate-300 px-3 py-1.5">
                  Batal
                </button>
                <button type="submit" disabled={submitting} className="rounded-lg bg-[#0F4C81] px-4 py-1.5 text-white font-medium">
                  Simpan Deposito
                </button>
              </div>
            </form>
          )}

          {settleDepositId && (
            <form
              onSubmit={handleSettleDeposit}
              className="p-4 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs"
            >
              <select
                value={settleType}
                onChange={(e) => setSettleType(e.target.value as typeof settleType)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
              >
                <option value="MATURED">MATURED (Jatuh Tempo Normal)</option>
                <option value="WITHDRAWN_EARLY">WITHDRAWN_EARLY (Penalti Pencairan Dini)</option>
              </select>
              <input
                required
                type="date"
                value={settleDate}
                onChange={(e) => setSettleDate(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
              />
              <select
                value={settleBankId}
                onChange={(e) => setSettleBankId(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
              >
                <option value="">Kredit ke Rekening Bank (Opsional)</option>
                {companyAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.accountName} ({a.currencyCode})
                  </option>
                ))}
              </select>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setSettleDepositId(null)} className="rounded border px-3 py-1.5">
                  Batal
                </button>
                <button type="submit" disabled={submitting} className="rounded bg-[#0F4C81] px-4 py-1.5 text-white font-medium">
                  Cairkan Deposito
                </button>
              </div>
            </form>
          )}

          {!overview || overview.deposits.length === 0 ? (
            <EmptyState
              title="Belum Ada Deposito"
              description="Tambahkan deposito berjangka untuk menghitung jadwal jatuh tempo dan proyeksi bunga neto."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                    <th className="py-2 pr-3">No. Bilyet / Bank</th>
                    <th className="py-2 px-3 text-right">Pokok</th>
                    <th className="py-2 px-3 text-right">Bunga / Konvensi</th>
                    <th className="py-2 px-3">Jatuh Tempo</th>
                    <th className="py-2 px-3 text-right">Bunga Neto Proyeksi</th>
                    <th className="py-2 px-3">Status</th>
                    <th className="py-2 pl-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {overview.deposits.map((dp) => {
                    const dCur = String(dp.currency_code) as CurrencyCode;
                    const dpId = String(dp.id);
                    const dpStatus = String(dp.status);
                    return (
                      <tr key={dpId}>
                        <td className="py-2.5 pr-3">
                          <div className="font-mono font-medium text-slate-900 dark:text-white">{String(dp.deposit_number)}</div>
                          <div className="text-[11px] text-slate-500">{String(dp.bank_name)}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {formatCurrencyDisplay(String(dp.principal_decimal), dCur)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {String(dp.interest_rate_pct)}% · {String(dp.compounding_convention)}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums">
                          {String(dp.start_date)} → {String(dp.maturity_date)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                          {formatCurrencyDisplay(String(dp.projected_net_interest_decimal), dCur)}
                        </td>
                        <td className="py-2.5 px-3">
                          <StatusBadge status={dpStatus} />
                        </td>
                        <td className="py-2.5 pl-3 text-right">
                          {dpStatus === 'ACTIVE' && (
                            <button
                              type="button"
                              onClick={() => setSettleDepositId(dpId)}
                              className="rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium"
                            >
                              Cairkan / Settle
                            </button>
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
      )}

      {/* 5. CREDIT FACILITIES, LOANS, DRAWDOWNS & FLOATING RATE RESET */}
      {subTab === 'LOANS' && (
        <div className="space-y-6">
          {/* Credit Facilities Section */}
          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Fasilitas Kredit Korporasi (Plafon & Sisa Limit Siaga)
                </h3>
                <p className="text-xs text-slate-500">
                  Menjaga batas penarikan (limit enforcement) sebelum pencairan pinjaman dan menghitung undrawn credit facilities
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowFacilityForm((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" /> Tambah Fasilitas Kredit
              </button>
            </div>

            {showFacilityForm && (
              <form
                onSubmit={handleCreateCreditFacility}
                className="p-4 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] grid grid-cols-1 sm:grid-cols-6 gap-3 text-xs"
              >
                <input
                  required
                  placeholder="Kreditur / Bank"
                  value={facLender}
                  onChange={(e) => setFacLender(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                />
                <input
                  placeholder="Kode Fasilitas"
                  value={facCode}
                  onChange={(e) => setFacCode(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
                />
                <select
                  value={facType}
                  onChange={(e) => setFacType(e.target.value as typeof facType)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  <option value="REVOLVING">REVOLVING</option>
                  <option value="TERM_LOAN">TERM_LOAN</option>
                  <option value="WORKING_CAPITAL">WORKING_CAPITAL</option>
                  <option value="OVERDRAFT">OVERDRAFT</option>
                  <option value="SYNDICATION">SYNDICATION</option>
                </select>
                <select
                  value={facCur}
                  onChange={(e) => setFacCur(e.target.value as CurrencyCode)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  <option value="IDR">IDR</option>
                  <option value="USD">USD</option>
                  <option value="SGD">SGD</option>
                </select>
                <input
                  required
                  placeholder="Plafon Limit"
                  value={facLimit}
                  onChange={(e) => setFacLimit(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
                />
                <input
                  required
                  type="date"
                  value={facMatDate}
                  onChange={(e) => setFacMatDate(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
                />
                <div className="sm:col-span-6 flex justify-end gap-2">
                  <button type="button" onClick={() => setShowFacilityForm(false)} className="rounded border px-3 py-1.5">
                    Batal
                  </button>
                  <button type="submit" disabled={submitting} className="rounded bg-[#0F4C81] px-4 py-1.5 text-white font-medium">
                    Simpan Fasilitas
                  </button>
                </div>
              </form>
            )}

            {overview && overview.creditFacilities.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                      <th className="py-2 pr-3">Kode / Kreditur</th>
                      <th className="py-2 px-3">Jenis</th>
                      <th className="py-2 px-3 text-right">Limit Plafon</th>
                      <th className="py-2 px-3 text-right">Terpakai</th>
                      <th className="py-2 px-3 text-right">Sisa Undrawn</th>
                      <th className="py-2 pl-3 text-right">Jatuh Tempo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {overview.creditFacilities.map((f) => {
                      const fCur = String(f.currency_code) as CurrencyCode;
                      return (
                        <tr key={String(f.id)}>
                          <td className="py-2 pr-3">
                            <span className="font-mono font-medium">{String(f.facility_code)}</span> · {String(f.lender_name)}
                          </td>
                          <td className="py-2 px-3">{String(f.facility_type)}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {formatCurrencyDisplay(String(f.facility_limit_decimal), fCur)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {formatCurrencyDisplay(String(f.utilized_amount_decimal), fCur)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                            {formatCurrencyDisplay(String(f.available_amount_decimal), fCur)}
                          </td>
                          <td className="py-2 pl-3 text-right font-mono">{String(f.maturity_date)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Loans List & Operations */}
          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Pinjaman Korporasi, Amortisasi 5 Metode, Drawdown & Floating Rate Reset
                </h3>
                <p className="text-xs text-slate-500">
                  Mendukung ACTUAL_365, ACTUAL_360, 30_360, Equal Principal, Annuity, Bullet, Interest-Only, Custom, Grace Period, dan Roll-Forward
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowLoanForm((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F4C81] px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" /> Buat Pinjaman Baru
              </button>
            </div>

            {showLoanForm && (
              <form
                onSubmit={handleCreateLoan}
                className="p-4 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs"
              >
                <select
                  value={loanFacilityId}
                  onChange={(e) => setLoanFacilityId(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  <option value="">Fasilitas Kredit (Opsional)</option>
                  {overview?.creditFacilities.map((f) => (
                    <option key={String(f.id)} value={String(f.id)}>
                      {String(f.facility_code)} — {String(f.lender_name)}
                    </option>
                  ))}
                </select>
                <select
                  value={loanBankId}
                  onChange={(e) => setLoanBankId(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  <option value="">Rekening Pencairan (Opsional Posting Kas)</option>
                  {companyAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.accountName} ({a.currencyCode})
                    </option>
                  ))}
                </select>
                <input
                  required
                  placeholder="Nama Bank / Kreditur"
                  value={loanLender}
                  onChange={(e) => setLoanLender(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                />
                <input
                  placeholder="Nomor Pinjaman"
                  value={loanNum}
                  onChange={(e) => setLoanNum(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
                />
                <select
                  value={loanCur}
                  onChange={(e) => setLoanCur(e.target.value as CurrencyCode)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  <option value="IDR">IDR</option>
                  <option value="USD">USD</option>
                  <option value="SGD">SGD</option>
                </select>
                <input
                  required
                  placeholder="Pokok Ditarik"
                  value={loanPrincipal}
                  onChange={(e) => setLoanPrincipal(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
                />
                <select
                  value={loanRateType}
                  onChange={(e) => setLoanRateType(e.target.value as 'FIXED' | 'FLOATING')}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  <option value="FIXED">FIXED Rate</option>
                  <option value="FLOATING">FLOATING Rate</option>
                </select>
                <div className="flex gap-2">
                  <input
                    required
                    placeholder="Base %"
                    value={loanRate}
                    onChange={(e) => setLoanRate(e.target.value)}
                    className="w-1/2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2 py-2 font-mono"
                  />
                  <input
                    placeholder="Spread %"
                    value={loanSpread}
                    onChange={(e) => setLoanSpread(e.target.value)}
                    className="w-1/2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2 py-2 font-mono"
                  />
                </div>
                <select
                  value={loanDayConv}
                  onChange={(e) => setLoanDayConv(e.target.value as typeof loanDayConv)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  <option value="ACTUAL_365">ACTUAL_365</option>
                  <option value="ACTUAL_360">ACTUAL_360</option>
                  <option value="30_360">30_360</option>
                </select>
                <select
                  value={loanMethod}
                  onChange={(e) => setLoanMethod(e.target.value as typeof loanMethod)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  <option value="ANNUITY">ANNUITY</option>
                  <option value="EQUAL_PRINCIPAL">EQUAL_PRINCIPAL</option>
                  <option value="BULLET">BULLET</option>
                  <option value="INTEREST_ONLY">INTEREST_ONLY</option>
                  <option value="CUSTOM">CUSTOM</option>
                </select>
                <select
                  value={loanFreq}
                  onChange={(e) => setLoanFreq(e.target.value as typeof loanFreq)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  <option value="MONTHLY">MONTHLY</option>
                  <option value="QUARTERLY">QUARTERLY</option>
                  <option value="SEMI_ANNUAL">SEMI_ANNUAL</option>
                  <option value="ANNUAL">ANNUAL</option>
                  <option value="AT_MATURITY">AT_MATURITY</option>
                </select>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={1}
                    max={360}
                    value={loanTerm}
                    onChange={(e) => setLoanTerm(Number(e.target.value))}
                    placeholder="Tenor"
                    className="w-1/2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2 py-2 font-mono"
                  />
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={loanGrace}
                    onChange={(e) => setLoanGrace(Number(e.target.value))}
                    placeholder="Grace"
                    className="w-1/2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2 py-2 font-mono"
                  />
                </div>
                <div className="sm:col-span-4 flex justify-end gap-2">
                  <button type="button" onClick={() => setShowLoanForm(false)} className="rounded-lg border border-slate-300 px-3 py-1.5">
                    Batal
                  </button>
                  <button type="submit" disabled={submitting} className="rounded-lg bg-[#0F4C81] px-4 py-1.5 text-white font-medium">
                    Generate Jadwal & Simpan
                  </button>
                </div>
              </form>
            )}

            {overview && overview.loans.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                      <th className="py-2 pr-3">No. Pinjaman / Kreditur</th>
                      <th className="py-2 px-3">Metode / Konvensi</th>
                      <th className="py-2 px-3 text-right">Saldo Outstanding</th>
                      <th className="py-2 px-3 text-right">Bunga Efektif</th>
                      <th className="py-2 pl-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {overview.loans.map((l) => {
                      const lCur = String(l.currency_code) as CurrencyCode;
                      const lId = String(l.id);
                      return (
                        <tr key={lId}>
                          <td className="py-2.5 pr-3">
                            <div className="font-mono font-medium text-slate-900 dark:text-white">{String(l.loan_number)}</div>
                            <div className="text-[11px] text-slate-500">
                              {String(l.lender_name)} · {String(l.interest_rate_type || 'FIXED')}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            {String(l.amortization_method)} · {String(l.day_count_convention || 'ACTUAL_365')}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                            {formatCurrencyDisplay(String(l.outstanding_principal_decimal || '0.00'), lCur)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            {String(l.effective_interest_rate_pct || '0')}%
                          </td>
                          <td className="py-2.5 pl-3 text-right space-x-1 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setSelectedLoanId(selectedLoanId === lId ? null : lId)}
                              className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px]"
                            >
                              {selectedLoanId === lId ? 'Semua' : 'Jadwal'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDrawdownLoanId(lId)}
                              className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px]"
                            >
                              Drawdown
                            </button>
                            <button
                              type="button"
                              onClick={() => setRateResetLoanId(lId)}
                              className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px]"
                            >
                              Rate Reset
                            </button>
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => void handleRecordRepayment(lId)}
                              className="rounded bg-[#0F4C81] px-2.5 py-1 text-[11px] font-medium text-white"
                            >
                              Bayar
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {drawdownLoanId && (
              <form
                onSubmit={handleLoanDrawdown}
                className="p-3 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] flex flex-wrap items-center gap-2 text-xs"
              >
                <span className="font-medium">Penarikan Tambahan (Drawdown):</span>
                <input
                  required
                  value={drawdownAmt}
                  onChange={(e) => setDrawdownAmt(e.target.value)}
                  placeholder="Nominal Drawdown"
                  className="w-40 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2.5 py-1 font-mono"
                />
                <select
                  value={drawdownBankId}
                  onChange={(e) => setDrawdownBankId(e.target.value)}
                  className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2.5 py-1"
                >
                  <option value="">Rekening Tujuan (Opsional Posting Kas)</option>
                  {companyAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.accountName}
                    </option>
                  ))}
                </select>
                <button type="submit" disabled={submitting} className="rounded bg-[#0F4C81] px-3 py-1 text-white">
                  Simpan Drawdown
                </button>
                <button type="button" onClick={() => setDrawdownLoanId(null)} className="rounded border px-3 py-1">
                  Batal
                </button>
              </form>
            )}

            {rateResetLoanId && (
              <form
                onSubmit={handleRateReset}
                className="p-3 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] flex flex-wrap items-center gap-2 text-xs"
              >
                <span className="font-medium">Floating Rate Reset:</span>
                <input
                  required
                  type="date"
                  value={resetEffDate}
                  onChange={(e) => setResetEffDate(e.target.value)}
                  className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2.5 py-1 font-mono"
                />
                <input
                  required
                  value={resetBenchRate}
                  onChange={(e) => setResetBenchRate(e.target.value)}
                  placeholder="Benchmark %"
                  className="w-28 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2.5 py-1 font-mono"
                />
                <input
                  required
                  value={resetSpread}
                  onChange={(e) => setResetSpread(e.target.value)}
                  placeholder="Spread %"
                  className="w-28 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2.5 py-1 font-mono"
                />
                <button type="submit" disabled={submitting} className="rounded bg-[#0F4C81] px-3 py-1 text-white">
                  Hitung Ulang Jadwal
                </button>
                <button type="button" onClick={() => setRateResetLoanId(null)} className="rounded border px-3 py-1">
                  Batal
                </button>
              </form>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 dark:border-[#293544] text-xs">
              <span className="text-slate-500">Parameter Pelunasan Cepat:</span>
              <input
                value={repayPrincipal}
                onChange={(e) => setRepayPrincipal(e.target.value)}
                placeholder="Pokok Bayar"
                className="w-36 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1 font-mono"
              />
              <input
                value={repayInterest}
                onChange={(e) => setRepayInterest(e.target.value)}
                placeholder="Bunga Bayar"
                className="w-36 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1 font-mono"
              />
              <select
                value={repayBankId}
                onChange={(e) => setRepayBankId(e.target.value)}
                className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1"
              >
                <option value="">Rekening Pembayar (Opsional Posting Kas)</option>
                {companyAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.accountName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">Jadwal Angsuran Pinjaman</h4>
              {displayedSchedules.length === 0 ? (
                <p className="text-xs text-slate-500">Belum ada jadwal angsuran pinjaman.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                        <th className="py-2 pr-2"># / Jatuh Tempo</th>
                        <th className="py-2 px-2 text-right">Pokok + Bunga</th>
                        <th className="py-2 px-2 text-right">Sisa Pokok</th>
                        <th className="py-2 pl-2 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {displayedSchedules.map((s) => {
                        const sCur = String(s.currency_code) as CurrencyCode;
                        return (
                          <tr key={String(s.id)}>
                            <td className="py-2 pr-2 font-mono">
                              #{String(s.installment_no)} · {String(s.due_date)}
                            </td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums font-medium">
                              {formatCurrencyDisplay(String(s.principal_due_decimal), sCur)} +{' '}
                              {formatCurrencyDisplay(String(s.interest_due_decimal), sCur)}
                            </td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums">
                              {formatCurrencyDisplay(String(s.closing_principal_decimal), sCur)}
                            </td>
                            <td className="py-2 pl-2 text-right">
                              <StatusBadge status={String(s.status)} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                Riwayat Floating Rate Reset Pinjaman
              </h4>
              {!overview || overview.interestRateHistories.length === 0 ? (
                <p className="text-xs text-slate-500">Belum ada riwayat perubahan suku bunga mengambang (rate reset).</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                        <th className="py-2 pr-2">Pinjaman / Tanggal</th>
                        <th className="py-2 px-2 text-right">Benchmark</th>
                        <th className="py-2 px-2 text-right">Spread</th>
                        <th className="py-2 pl-2 text-right">Efektif (%)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                      {overview.interestRateHistories.map((h) => (
                        <tr key={String(h.id)}>
                          <td className="py-2 pr-2">
                            {String(h.loan_number)} · {String(h.effective_date)}
                          </td>
                          <td className="py-2 px-2 text-right">{String(h.benchmark_rate_pct)}%</td>
                          <td className="py-2 px-2 text-right">{String(h.spread_pct)}%</td>
                          <td className="py-2 pl-2 text-right font-semibold">{String(h.effective_rate_pct)}%</td>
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

      {/* 6. FX EXPOSURE, CASH POOLING SWEEP & LIMITS */}
      {subTab === 'FX_POOLING' && (
        <div className="space-y-6">
          {/* Cash Pooling Rules & Executions */}
          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Aturan Cash Pooling & Eksekusi Zero-Balance / Target Sweep
                </h3>
                <p className="text-xs text-slate-500">
                  Menyapu kelebihan saldo participant ke header account secara atomik (transfer internal netral tanpa menggandakan arus kas)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPoolForm((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F4C81] px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" /> Buat Aturan Pooling
              </button>
            </div>

            {showPoolForm && (
              <form
                onSubmit={handleCreatePoolingRule}
                className="p-4 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] grid grid-cols-1 sm:grid-cols-6 gap-3 text-xs"
              >
                <input
                  required
                  placeholder="Nama Aturan Pooling"
                  value={poolName}
                  onChange={(e) => setPoolName(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                />
                <select
                  required
                  value={poolHeaderId}
                  onChange={(e) => setPoolHeaderId(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  <option value="">Header Account (Induk)</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.accountName} ({a.currencyCode})
                    </option>
                  ))}
                </select>
                <select
                  required
                  value={poolPartId}
                  onChange={(e) => setPoolPartId(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  <option value="">Participant Account</option>
                  {accounts
                    .filter((a) => a.id !== poolHeaderId)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.accountName} ({a.currencyCode})
                      </option>
                    ))}
                </select>
                <select
                  value={poolType}
                  onChange={(e) => setPoolType(e.target.value as typeof poolType)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  <option value="ZERO_BALANCE">ZERO_BALANCE</option>
                  <option value="TARGET_BALANCE">TARGET_BALANCE</option>
                  <option value="NOTIONAL_POOL">NOTIONAL_POOL</option>
                </select>
                <input
                  required
                  placeholder="Target Balance"
                  value={poolTargetBal}
                  onChange={(e) => setPoolTargetBal(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
                />
                <select
                  value={poolFreq}
                  onChange={(e) => setPoolFreq(e.target.value as typeof poolFreq)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  <option value="DAILY">DAILY</option>
                  <option value="WEEKLY">WEEKLY</option>
                  <option value="MONTHLY">MONTHLY</option>
                </select>
                <div className="sm:col-span-6 flex justify-end gap-2">
                  <button type="button" onClick={() => setShowPoolForm(false)} className="rounded border px-3 py-1.5">
                    Batal
                  </button>
                  <button type="submit" disabled={submitting} className="rounded bg-[#0F4C81] px-4 py-1.5 text-white font-medium">
                    Simpan Aturan
                  </button>
                </div>
              </form>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-2 text-xs">
                <h4 className="font-semibold text-slate-800 dark:text-slate-200">Aturan Aktif</h4>
                {!overview || overview.cashPoolingRules.length === 0 ? (
                  <p className="text-slate-500">Belum ada aturan cash pooling aktif.</p>
                ) : (
                  overview.cashPoolingRules.map((r) => (
                    <div
                      key={String(r.id)}
                      className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <div className="font-medium text-slate-900 dark:text-white">{String(r.rule_name)}</div>
                        <div className="text-[11px] text-slate-500">
                          {String(r.participant_account_name)} → {String(r.header_account_name)} ({String(r.pooling_type)})
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge status={String(r.status)} />
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => void handleExecuteSweep(String(r.id))}
                          className="inline-flex items-center gap-1 rounded bg-[#0F4C81] px-2.5 py-1 text-[11px] font-medium text-white"
                        >
                          <ArrowRightLeft className="w-3 h-3" /> Eksekusi Sweep
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="space-y-2 text-xs">
                <h4 className="font-semibold text-slate-800 dark:text-slate-200">Riwayat Eksekusi Sweep</h4>
                {!liqOverview || liqOverview.poolingExecutions.length === 0 ? (
                  <p className="text-slate-500">Belum ada riwayat sweep tereksekusi.</p>
                ) : (
                  <div className="space-y-2">
                    {liqOverview.poolingExecutions.slice(0, 6).map((pe) => (
                      <div key={String(pe.id)} className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3 flex justify-between gap-2">
                        <div>
                          <div className="font-medium">
                            {String(pe.rule_name)} · {String(pe.sweep_direction)}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {String(pe.execution_date)} · {Number(pe.is_intercompany) === 1 ? 'Intercompany Sweep' : 'Internal Transfer Netral'}
                          </div>
                        </div>
                        <div className="font-mono font-semibold tabular-nums">
                          {formatCurrencyDisplay(String(pe.sweep_amount_decimal), String(pe.currency_code) as CurrencyCode)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* FX Exposure Section */}
          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Eksposur Valuta Asing & Sensitivitas +10%
                </h3>
                <p className="text-xs text-slate-500">
                  Menghitung posisi neto valas, cakupan lindung nilai (hedging), dan estimasi dampak depresiasi/apresiasi 10%
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowFxForm((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F4C81] px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" /> Catat Eksposur FX
              </button>
            </div>

            {showFxForm && (
              <form
                onSubmit={handleSaveFx}
                className="p-4 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs"
              >
                <select
                  value={fxForeignCur}
                  onChange={(e) => setFxForeignCur(e.target.value as CurrencyCode)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  <option value="USD">USD</option>
                  <option value="SGD">SGD</option>
                  <option value="EUR">EUR</option>
                  <option value="JPY">JPY</option>
                </select>
                <input
                  required
                  placeholder="Aset Valas"
                  value={fxAssets}
                  onChange={(e) => setFxAssets(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
                />
                <input
                  required
                  placeholder="Liabilitas Valas"
                  value={fxLiab}
                  onChange={(e) => setFxLiab(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
                />
                <input
                  required
                  placeholder="Kurs Spot"
                  value={fxSpot}
                  onChange={(e) => setFxSpot(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
                />
                <input
                  required
                  placeholder="Hedge (%)"
                  value={fxHedge}
                  onChange={(e) => setFxHedge(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
                />
                <div className="sm:col-span-5 flex justify-end gap-2">
                  <button type="button" onClick={() => setShowFxForm(false)} className="rounded-lg border border-slate-300 px-3 py-1.5">
                    Batal
                  </button>
                  <button type="submit" className="rounded-lg bg-[#0F4C81] px-4 py-1.5 text-white">
                    Simpan Eksposur
                  </button>
                </div>
              </form>
            )}

            {overview && overview.fxExposures.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                      <th className="py-2 pr-3">Pasangan</th>
                      <th className="py-2 px-3 text-right">Net Eksposur (Valas)</th>
                      <th className="py-2 px-3 text-right">Kurs Spot</th>
                      <th className="py-2 px-3 text-right">Net Eksposur (Pelaporan)</th>
                      <th className="py-2 px-3 text-right">Hedge (%)</th>
                      <th className="py-2 pl-3 text-right">Dampak Shock +10%</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {overview.fxExposures.map((fx) => (
                      <tr key={String(fx.id)}>
                        <td className="py-2.5 pr-3 font-mono font-medium">
                          {String(fx.foreign_currency)} / {String(fx.reporting_currency)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {String(fx.net_exposure_foreign_decimal)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{String(fx.spot_rate_decimal)}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                          {formatCurrencyDisplay(
                            String(fx.net_exposure_reporting_decimal),
                            String(fx.reporting_currency) as CurrencyCode
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {String(fx.hedge_coverage_pct)}%
                        </td>
                        <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                          {formatCurrencyDisplay(
                            String(fx.shock_10pct_impact_decimal),
                            String(fx.reporting_currency) as CurrencyCode
                          )}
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

      <ConfirmDialog
        open={approveTargetId !== null}
        title="Setujui & Kunci Rekonsiliasi Bank"
        description="Setelah dikunci (LOCKED), catatan rekonsiliasi tidak dapat diubah secara langsung kecuali di-Reopen dengan alasan resmi."
        confirmLabel="Setujui & Kunci"
        onConfirm={() => void handleConfirmApproveRecon()}
        onCancel={() => setApproveTargetId(null)}
      />
    </div>
  );
};

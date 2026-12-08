import React, { useEffect, useState } from 'react';
import { Plus, AlertCircle, Calendar, ArrowRightLeft, RotateCcw } from 'lucide-react';
import { apiFetch, ApiError } from '../../lib/apiClient';
import { formatCurrencyDisplay } from '../../lib/financial-engine/decimalUtils';
import { ArApItem, BankAccount, Company, CurrencyCode } from '../../types/ctms';
import { AnalyticsPayload } from '../dashboard/ExecutiveDashboardView';
import { EmptyState, KpiCard, StatusBadge } from '../../components/UiPrimitives';

interface AgingBuckets {
  referenceDate: string;
  current: string;
  bucket1to30: string;
  bucket31to60: string;
  bucket61to90: string;
  bucket91to120: string;
  bucketOver120: string;
  totalOutstanding: string;
}

interface Phase2WcOverview {
  customers: Array<Record<string, unknown>>;
  arInvoices: Array<Record<string, unknown>>;
  arAging: AgingBuckets;
  arCollectionForecast: Array<{
    invoiceId: string;
    invoiceNumber: string;
    customerName: string;
    dueDate: string;
    currencyCode: string;
    outstanding: string;
    optimisticCollection: string;
    baseCollection: string;
    conservativeCollection: string;
  }>;
  arReceipts: Array<Record<string, unknown>>;
  arCreditNotes: Array<Record<string, unknown>>;
  vendors: Array<Record<string, unknown>>;
  apInvoices: Array<Record<string, unknown>>;
  apAging: AgingBuckets;
  apPayments: Array<Record<string, unknown>>;
  apCreditNotes: Array<Record<string, unknown>>;
  paymentPlans: Array<Record<string, unknown>>;
  dsoDpoMetrics?: {
    dsoDays: string | null;
    dpoDays: string | null;
    creditSales: string;
    creditPurchases: string;
  };
  inventoryLocations: Array<Record<string, unknown>>;
  inventoryItems: Array<Record<string, unknown>>;
  inventoryMovements: Array<Record<string, unknown>>;
  inventoryBalances: Array<Record<string, unknown>>;
}

type WcSubTab = 'AR' | 'AP' | 'INVENTORY' | 'WC_SIMULATOR';

export const WorkingCapitalView: React.FC<{
  token: string;
  tenantId: string;
  companies: Company[];
  selectedCompanyId: string | null;
  items: ArApItem[];
  analytics: AnalyticsPayload | null;
  onRefresh: () => void;
  onInspectFormula: (id: string) => void;
}> = ({ token, tenantId, companies, selectedCompanyId, analytics, onRefresh, onInspectFormula }) => {
  const [subTab, setSubTab] = useState<WcSubTab>('AR');
  const [referenceDate, setReferenceDate] = useState('2026-11-29');
  const [overview, setOverview] = useState<Phase2WcOverview | null>(null);
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const activeCompanyId = selectedCompanyId || companies[0]?.id || '';
  const cur = analytics?.reportingCurrency ?? 'IDR';

  const loadWcOverview = async () => {
    if (!token || !tenantId) return;
    try {
      const qs = new URLSearchParams({ tenantId, referenceDate });
      if (selectedCompanyId) qs.set('companyId', selectedCompanyId);
      const accQs = new URLSearchParams({ tenantId });
      if (selectedCompanyId) accQs.set('companyId', selectedCompanyId);

      const [data, accData] = await Promise.all([
        apiFetch<Phase2WcOverview>(`/api/phase2/wc/overview?${qs.toString()}`, { token }),
        apiFetch<{ accounts: BankAccount[] }>(`/api/cash/accounts?${accQs.toString()}`, { token }).catch(() => ({
          accounts: [],
        })),
      ]);
      setOverview(data);
      setBankAccounts((accData.accounts ?? []).filter((a) => a.status === 'ACTIVE'));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memuat data modal kerja.');
    }
  };

  useEffect(() => {
    void loadWcOverview();
  }, [token, tenantId, selectedCompanyId, referenceDate]);

  // AR Customer / Invoice / Credit Note / Receipt / Advance / Reversal states
  const [showCustForm, setShowCustForm] = useState(false);
  const [custCode, setCustCode] = useState('');
  const [custName, setCustName] = useState('');
  const [custType, setCustType] = useState<'CORPORATE' | 'RETAIL' | 'GOVERNMENT' | 'INTERCOMPANY' | 'EXPORT'>('CORPORATE');
  const [custCur, setCustCur] = useState<CurrencyCode>('IDR');
  const [custLimit, setCustLimit] = useState('500000000.00');
  const [custTerms, setCustTerms] = useState(30);
  const [custRisk, setCustRisk] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'>('LOW');

  const [showArInvForm, setShowArInvForm] = useState(false);
  const [arInvCustomerId, setArInvCustomerId] = useState('');
  const [arInvNum, setArInvNum] = useState('');
  const [arInvDueDate, setArInvDueDate] = useState('2026-12-20');
  const [arInvAmount, setArInvAmount] = useState('120000000.00');

  const [showArCnForm, setShowArCnForm] = useState(false);
  const [arCnCustId, setArCnCustId] = useState('');
  const [arCnInvId, setArCnInvId] = useState('');
  const [arCnNum, setArCnNum] = useState('');
  const [arCnAmount, setArCnAmount] = useState('5000000.00');
  const [arCnReason, setArCnReason] = useState('Retur / Penyesuaian Penjualan');

  const [allocInvId, setAllocInvId] = useState<string | null>(null);
  const [showAdvanceReceiptForm, setShowAdvanceReceiptForm] = useState(false);
  const [advCustId, setAdvCustId] = useState('');
  const [allocAmount, setAllocAmount] = useState('');
  const [allocBankId, setAllocBankId] = useState('');
  const [allocAllowExcess, setAllocAllowExcess] = useState(false);

  const [allocUnallocReceiptId, setAllocUnallocReceiptId] = useState<string | null>(null);
  const [allocTargetInvId, setAllocTargetInvId] = useState('');
  const [allocTargetAmt, setAllocTargetAmt] = useState('');

  const [reverseReceiptId, setReverseReceiptId] = useState<string | null>(null);
  const [reverseReceiptReason, setReverseReceiptReason] = useState('');

  // AP Vendor / Invoice / Payment / Credit Note / Payment Plan / Reversal states
  const [showVendorForm, setShowVendorForm] = useState(false);
  const [venCode, setVenCode] = useState('');
  const [venName, setVenName] = useState('');
  const [venCat, setVenCat] = useState<'RAW_MATERIAL' | 'LOGISTICS' | 'UTILITY' | 'CONTRACTOR' | 'IT_SAAS' | 'PROFESSIONAL' | 'OTHER'>('RAW_MATERIAL');
  const [venCur, setVenCur] = useState<CurrencyCode>('IDR');
  const [venBankName, setVenBankName] = useState('Bank Mandiri');
  const [venBankNo, setVenBankNo] = useState('');

  const [showApForm, setShowApForm] = useState(false);
  const [apVendorId, setApVendorId] = useState('');
  const [apInvNum, setApInvNum] = useState('');
  const [apDueDate, setApDueDate] = useState('2026-12-10');
  const [apAmount, setApAmount] = useState('75000000.00');
  const [apPriority, setApPriority] = useState<'CRITICAL' | 'HIGH' | 'NORMAL' | 'DEFERRABLE'>('NORMAL');

  const [payApInvId, setPayApInvId] = useState<string | null>(null);
  const [payApAmt, setPayApAmt] = useState('');
  const [payApBankId, setPayApBankId] = useState('');
  const [payApMethod, setPayApMethod] = useState('BANK_TRANSFER');
  const [payApAllowExcess, setPayApAllowExcess] = useState(false);

  const [showApCnForm, setShowApCnForm] = useState(false);
  const [apCnVendorId, setApCnVendorId] = useState('');
  const [apCnInvId, setApCnInvId] = useState('');
  const [apCnNum, setApCnNum] = useState('');
  const [apCnAmount, setApCnAmount] = useState('3000000.00');
  const [apCnReason, setApCnReason] = useState('Potongan Kualitas Pemasok');

  const [reverseApPayId, setReverseApPayId] = useState<string | null>(null);
  const [reverseApPayReason, setReverseApPayReason] = useState('');

  const [showPlanForm, setShowPlanForm] = useState(false);
  const [planName, setPlanName] = useState('Penjadwalan Ulang Vendor Batch Q4');
  const [planInvId, setPlanInvId] = useState('');
  const [planDate, setPlanDate] = useState('2026-12-18');
  const [planAmt, setPlanAmt] = useState('');
  const [planPriority, setPlanPriority] = useState<'CRITICAL' | 'HIGH' | 'NORMAL' | 'DEFERRABLE'>('DEFERRABLE');

  const [shiftedDates, setShiftedDates] = useState<Record<string, string>>({});
  const [apSimResult, setApSimResult] = useState<{
    baselineOutflowByCutoff: string;
    simulatedOutflowByCutoff: string;
    cashSavedBeforeCutoff: string;
    projectedCashAfterPayments: string;
    liquidityStatus: string;
  } | null>(null);

  // Inventory Movement form
  const [showMovForm, setShowMovForm] = useState(false);
  const [movItemId, setMovItemId] = useState('');
  const [movLocId, setMovLocId] = useState('');
  const [movType, setMovType] = useState<'RECEIPT' | 'ISSUE' | 'ADJUSTMENT'>('RECEIPT');
  const [movQty, setMovQty] = useState('10');
  const [movUnitCost, setMovUnitCost] = useState('450000.00');

  // WC Requirement Simulator
  const [projSales, setProjSales] = useState('25000000000.00');
  const [projCogs, setProjCogs] = useState('16000000000.00');
  const [tgtDso, setTgtDso] = useState('38');
  const [tgtDio, setTgtDio] = useState('42');
  const [tgtDpo, setTgtDpo] = useState('45');
  const [wcSimOut, setWcSimOut] = useState<{
    projectedReceivables: string;
    projectedInventory: string;
    projectedPayables: string;
    targetWorkingCapital: string;
    changeInWorkingCapital: string;
    cashConversionCycleDays: string;
  } | null>(null);

  useEffect(() => {
    if (overview?.customers[0]) {
      if (!arInvCustomerId) setArInvCustomerId(String(overview.customers[0].id));
      if (!arCnCustId) setArCnCustId(String(overview.customers[0].id));
      if (!advCustId) setAdvCustId(String(overview.customers[0].id));
    }
    if (overview?.vendors[0]) {
      if (!apVendorId) setApVendorId(String(overview.vendors[0].id));
      if (!apCnVendorId) setApCnVendorId(String(overview.vendors[0].id));
    }
    if (overview?.apInvoices[0] && !planInvId) {
      setPlanInvId(String(overview.apInvoices[0].id));
      setPlanAmt(String(overview.apInvoices[0].outstanding_decimal));
    }
    if (overview?.inventoryItems[0] && !movItemId) setMovItemId(String(overview.inventoryItems[0].id));
    if (overview?.inventoryLocations[0] && !movLocId) setMovLocId(String(overview.inventoryLocations[0].id));
  }, [overview]);

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompanyId) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/phase2/wc/customers', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: activeCompanyId,
          customerCode: custCode,
          customerName: custName,
          customerType: custType,
          currencyCode: custCur,
          creditLimitDecimal: custLimit,
          paymentTermsDays: custTerms,
          creditRiskCategory: custRisk,
        },
      });
      setShowCustForm(false);
      setCustCode('');
      setCustName('');
      setSuccessMsg('Master pelanggan baru berhasil disimpan.');
      await loadWcOverview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal membuat pelanggan.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateArInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overview || !arInvCustomerId) return;
    const cust = overview.customers.find((c) => String(c.id) === arInvCustomerId);
    if (!cust) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/phase2/wc/ar-invoices', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: String(cust.company_id),
          customerId: arInvCustomerId,
          invoiceNumber: arInvNum,
          invoiceDate: '2026-11-25',
          dueDate: arInvDueDate,
          currencyCode: String(cust.currency_code),
          invoiceAmountDecimal: arInvAmount,
        },
      });
      setShowArInvForm(false);
      setArInvNum('');
      setSuccessMsg('Faktur pelanggan (AR) berhasil dicatat.');
      await loadWcOverview();
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal membuat faktur AR.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateArCreditNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overview || !arCnCustId) return;
    const cust = overview.customers.find((c) => String(c.id) === arCnCustId);
    if (!cust) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/phase2/wc/ar-credit-notes', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: String(cust.company_id),
          customerId: arCnCustId,
          invoiceId: arCnInvId || null,
          creditNoteNumber: arCnNum || `CN-AR-${Date.now().toString().slice(-5)}`,
          issueDate: referenceDate,
          currencyCode: String(cust.currency_code),
          amountDecimal: arCnAmount,
          reason: arCnReason,
        },
      });
      setShowArCnForm(false);
      setArCnNum('');
      setSuccessMsg('Nota Kredit AR berhasil diterbitkan dan mengurangi sisa piutang.');
      await loadWcOverview();
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal membuat Nota Kredit AR.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAllocateReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overview) return;
    let companyId = activeCompanyId;
    let customerId = advCustId;
    let currencyCode: string = cur;
    if (allocInvId) {
      const inv = overview.arInvoices.find((i) => String(i.id) === allocInvId);
      if (!inv) return;
      companyId = String(inv.company_id);
      customerId = String(inv.customer_id);
      currencyCode = String(inv.currency_code);
    } else {
      const cust = overview.customers.find((c) => String(c.id) === advCustId);
      if (!cust) return;
      companyId = String(cust.company_id);
      currencyCode = String(cust.currency_code);
    }
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/phase2/wc/ar-receipts', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId,
          customerId,
          invoiceId: allocInvId || null,
          bankAccountId: allocBankId || null,
          receiptNumber: `RCV-${Date.now().toString().slice(-6)}`,
          receiptDate: referenceDate,
          currencyCode,
          amountDecimal: allocAmount,
          paymentMethod: 'BANK_TRANSFER',
          allowAdvanceExcess: allocAllowExcess || !allocInvId,
        },
      });
      setAllocInvId(null);
      setShowAdvanceReceiptForm(false);
      setAllocAmount('');
      setAllocAllowExcess(false);
      setSuccessMsg('Penerimaan piutang (AR) berhasil dicatat.');
      await loadWcOverview();
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mencatat penerimaan AR.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAllocateUnallocatedReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocUnallocReceiptId || !allocTargetInvId) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch(`/api/phase2/wc/ar-receipts/${allocUnallocReceiptId}/allocate`, {
        method: 'POST',
        token,
        body: {
          invoiceId: allocTargetInvId,
          amountDecimal: allocTargetAmt,
        },
      });
      setAllocUnallocReceiptId(null);
      setAllocTargetInvId('');
      setAllocTargetAmt('');
      setSuccessMsg('Uang muka / kelebihan penerimaan berhasil dialokasikan ke faktur.');
      await loadWcOverview();
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengalokasikan receipt.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReverseArReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseReceiptId) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch(`/api/phase2/wc/ar-receipts/${reverseReceiptId}/reverse`, {
        method: 'POST',
        token,
        body: { reversalDate: referenceDate, reason: reverseReceiptReason },
      });
      setReverseReceiptId(null);
      setReverseReceiptReason('');
      setSuccessMsg('Penerimaan AR dibatalkan (Reversed) dan saldo faktur dipulihkan.');
      await loadWcOverview();
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal membatalkan receipt AR.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompanyId) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/phase2/wc/vendors', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: activeCompanyId,
          vendorCode: venCode,
          vendorName: venName,
          vendorCategory: venCat,
          currencyCode: venCur,
          paymentTermsDays: 30,
          bankName: venBankName,
          bankAccountNumber: venBankNo,
          riskClassification: 'LOW',
        },
      });
      setShowVendorForm(false);
      setVenCode('');
      setVenName('');
      setVenBankNo('');
      setSuccessMsg('Pemasok baru berhasil disimpan dengan masking rekening bank.');
      await loadWcOverview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menambah pemasok.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateApInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overview) return;
    const v = overview.vendors.find((vn) => String(vn.id) === apVendorId);
    if (!v) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/phase2/wc/ap-invoices', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: String(v.company_id),
          vendorId: apVendorId,
          invoiceNumber: apInvNum,
          invoiceDate: '2026-11-20',
          dueDate: apDueDate,
          currencyCode: String(v.currency_code),
          invoiceAmountDecimal: apAmount,
          paymentPriority: apPriority,
        },
      });
      setShowApForm(false);
      setApInvNum('');
      setSuccessMsg('Faktur pemasok (AP) berhasil dicatat.');
      await loadWcOverview();
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyimpan faktur AP.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecordApPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overview || !payApInvId) return;
    const inv = overview.apInvoices.find((i) => String(i.id) === payApInvId);
    if (!inv) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/phase2/wc/ap-payments', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: String(inv.company_id),
          vendorId: String(inv.vendor_id),
          invoiceId: payApInvId,
          bankAccountId: payApBankId || null,
          paymentNumber: `PAY-AP-${Date.now().toString().slice(-6)}`,
          paymentDate: referenceDate,
          currencyCode: String(inv.currency_code),
          amountDecimal: payApAmt,
          paymentMethod: payApMethod,
          allowAdvanceExcess: payApAllowExcess,
        },
      });
      setPayApInvId(null);
      setPayApAmt('');
      setPayApAllowExcess(false);
      setSuccessMsg('Pembayaran faktur AP berhasil dicatat.');
      await loadWcOverview();
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mencatat pembayaran AP.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateApCreditNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overview || !apCnVendorId) return;
    const ven = overview.vendors.find((v) => String(v.id) === apCnVendorId);
    if (!ven) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/phase2/wc/ap-credit-notes', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: String(ven.company_id),
          vendorId: apCnVendorId,
          invoiceId: apCnInvId || null,
          creditNoteNumber: apCnNum || `CN-AP-${Date.now().toString().slice(-5)}`,
          issueDate: referenceDate,
          currencyCode: String(ven.currency_code),
          amountDecimal: apCnAmount,
          reason: apCnReason,
        },
      });
      setShowApCnForm(false);
      setApCnNum('');
      setSuccessMsg('Nota Kredit AP berhasil dicatat.');
      await loadWcOverview();
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal membuat Nota Kredit AP.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReverseApPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseApPayId) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch(`/api/phase2/wc/ap-payments/${reverseApPayId}/reverse`, {
        method: 'POST',
        token,
        body: { reversalDate: referenceDate, reason: reverseApPayReason },
      });
      setReverseApPayId(null);
      setReverseApPayReason('');
      setSuccessMsg('Pembayaran AP dibatalkan (Reversed) dan utang faktur dipulihkan.');
      await loadWcOverview();
      onRefresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal membatalkan pembayaran AP.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreatePaymentPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overview || !planInvId) return;
    const inv = overview.apInvoices.find((i) => String(i.id) === planInvId);
    if (!inv) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/phase2/wc/payment-plans', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: String(inv.company_id),
          planName,
          vendorInvoiceId: planInvId,
          proposedPaymentDate: planDate,
          proposedAmountDecimal: planAmt || String(inv.outstanding_decimal),
          priority: planPriority,
        },
      });
      setShowPlanForm(false);
      setSuccessMsg('Rencana penjadwalan ulang pembayaran AP berhasil dibuat.');
      await loadWcOverview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal membuat rencana jadwal bayar AP.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransitionPlan = async (planId: string, action: 'APPROVE' | 'REJECT' | 'EXECUTED') => {
    setError(null);
    try {
      await apiFetch(`/api/phase2/wc/payment-plans/${planId}/transition`, {
        method: 'POST',
        token,
        body: { action },
      });
      setSuccessMsg(`Rencana pembayaran AP diperbarui ke ${action}.`);
      await loadWcOverview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memperbarui status payment plan.');
    }
  };

  const handleRunPaymentSim = async () => {
    if (!activeCompanyId) return;
    setError(null);
    try {
      const res = await apiFetch<typeof apSimResult>('/api/phase2/wc/payment-simulate', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: activeCompanyId,
          shiftedDates,
          horizonCutoffDate: '2026-12-15',
        },
      });
      setApSimResult(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menjalankan simulasi jadwal bayar AP.');
    }
  };

  const handleCreateMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overview) return;
    const item = overview.inventoryItems.find((i) => String(i.id) === movItemId);
    if (!item || !movLocId) return;
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/phase2/wc/inventory/movements', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: String(item.company_id),
          itemId: movItemId,
          locationId: movLocId,
          movementType: movType,
          movementDate: referenceDate,
          quantityDecimal: movQty,
          unitCostDecimal: movUnitCost,
          referenceNumber: `MOV-${Date.now().toString().slice(-5)}`,
        },
      });
      setShowMovForm(false);
      setSuccessMsg('Mutasi persediaan dan revaluasi FIFO/Weighted Average berhasil disimpan.');
      await loadWcOverview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mencatat mutasi persediaan.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRunWcSim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompanyId) return;
    setError(null);
    try {
      const res = await apiFetch<typeof wcSimOut>('/api/phase2/wc/requirement-simulate', {
        method: 'POST',
        token,
        body: {
          tenantId,
          companyId: activeCompanyId,
          projectedSales: projSales,
          projectedCogs: projCogs,
          targetDsoDays: tgtDso,
          targetDioDays: tgtDio,
          targetDpoDays: tgtDpo,
          priorWorkingCapital: analytics?.workingCapital.operatingNwc || '0.00',
          periodDays: 30,
        },
      });
      setWcSimOut(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mensimulasikan kebutuhan modal kerja.');
    }
  };

  const renderAgingGrid = (aging: AgingBuckets | undefined, title: string) => {
    if (!aging) return null;
    const cells = [
      { label: 'Current', val: aging.current },
      { label: '1 - 30 Hari', val: aging.bucket1to30 },
      { label: '31 - 60 Hari', val: aging.bucket31to60 },
      { label: '61 - 90 Hari', val: aging.bucket61to90 },
      { label: '91 - 120 Hari', val: aging.bucket91to120 },
      { label: '> 120 Hari', val: aging.bucketOver120 },
    ];
    return (
      <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-900 dark:text-white">{title}</span>
          <span className="font-mono text-slate-500">
            Per Tanggal: {aging.referenceDate} · Total: {formatCurrencyDisplay(aging.totalOutstanding, cur)}
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
          {cells.map((c) => (
            <div key={c.label} className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-2.5">
              <div className="text-[11px] text-slate-500">{c.label}</div>
              <div className="mt-1 font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                {formatCurrencyDisplay(c.val, cur)}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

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
            title="DSO & DPO Aktual (Subledger)"
            value={`${overview?.dsoDpoMetrics?.dsoDays ?? 'N/A'} / ${overview?.dsoDpoMetrics?.dpoDays ?? 'N/A'} hr`}
            subtitle={`CCC: ${analytics.workingCapital.cccDays ?? 'N/A'} hari · DIO: ${analytics.workingCapital.dioDays ?? '-'} hr`}
            formulaId="WORKING_CAPITAL_CYCLE"
            onInspectFormula={onInspectFormula}
          />
          <KpiCard
            title="Operating NWC"
            value={formatCurrencyDisplay(analytics.workingCapital.operatingWorkingCapital ?? analytics.workingCapital.operatingNwc, cur)}
            subtitle={`NWC Total: ${formatCurrencyDisplay(analytics.workingCapital.netWorkingCapital, cur)} · ${analytics.workingCapital.usedAverageBalance ? 'Rata-rata Saldo Awal & Akhir' : 'Saldo Akhir Periode'}`}
            formulaId="WORKING_CAPITAL_REQUIREMENT"
            onInspectFormula={onInspectFormula}
          />
          <KpiCard
            title="Piutang Usaha (AR Aktif)"
            value={formatCurrencyDisplay(analytics.workingCapital.totalArOutstanding, cur)}
            subtitle={`Jatuh Tempo: ${formatCurrencyDisplay(analytics.workingCapital.arOverdueTotal, cur)}`}
            formulaId="AR_AP_AGING"
            tone={Number(analytics.workingCapital.arOverdueTotal) > 0 ? 'warning' : 'positive'}
            onInspectFormula={onInspectFormula}
          />
          <KpiCard
            title="Utang Usaha (AP Aktif)"
            value={formatCurrencyDisplay(analytics.workingCapital.totalApOutstanding, cur)}
            subtitle={`Jatuh Tempo: ${formatCurrencyDisplay(analytics.workingCapital.apOverdueTotal, cur)}`}
            formulaId="AR_AP_AGING"
            tone={Number(analytics.workingCapital.apOverdueTotal) > 0 ? 'danger' : 'neutral'}
            onInspectFormula={onInspectFormula}
          />
        </div>
      )}

      {/* Sub-Tabs + Reference Date Picker */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800">
          {[
            { id: 'AR', label: 'AR, Penerimaan & Nota Kredit' },
            { id: 'AP', label: 'AP, Pembayaran & Jadwal Bayar' },
            { id: 'INVENTORY', label: 'Persediaan (FIFO & Weighted Avg)' },
            { id: 'WC_SIMULATOR', label: 'Simulator Kebutuhan Modal Kerja' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as WcSubTab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                subTab === t.id ? 'bg-white dark:bg-[#151D27] text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <Calendar className="w-3.5 h-3.5 text-slate-500" />
          <span className="text-slate-500">Tanggal Referensi Aging:</span>
          <input
            type="date"
            value={referenceDate}
            onChange={(e) => setReferenceDate(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2.5 py-1 font-mono"
          />
        </div>
      </div>

      {/* AR SUBTAB */}
      {subTab === 'AR' && (
        <div className="space-y-6">
          {renderAgingGrid(overview?.arAging, 'Aging Piutang Usaha (AR)')}

          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Daftar Faktur Pelanggan, Collection Forecast & Alokasi Penerimaan
              </h3>
              <div className="flex flex-wrap gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setShowCustForm((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 font-medium"
                >
                  <Plus className="w-3.5 h-3.5" /> Pelanggan Baru
                </button>
                <button
                  type="button"
                  onClick={() => setShowArCnForm((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 font-medium"
                >
                  <Plus className="w-3.5 h-3.5" /> Nota Kredit AR
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAllocInvId(null);
                    setShowAdvanceReceiptForm((v) => !v);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 font-medium"
                >
                  <Plus className="w-3.5 h-3.5" /> Uang Muka / Advance
                </button>
                <button
                  type="button"
                  onClick={() => setShowArInvForm((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0F4C81] px-3 py-1.5 font-medium text-white"
                >
                  <Plus className="w-3.5 h-3.5" /> Faktur AR Baru
                </button>
              </div>
            </div>

            {showCustForm && (
              <form
                onSubmit={handleCreateCustomer}
                className="p-4 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] grid grid-cols-1 sm:grid-cols-6 gap-3 text-xs"
              >
                <input
                  required
                  placeholder="Kode (cth: CUST-09)"
                  value={custCode}
                  onChange={(e) => setCustCode(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
                />
                <input
                  required
                  placeholder="Nama Pelanggan"
                  value={custName}
                  onChange={(e) => setCustName(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                />
                <select
                  value={custType}
                  onChange={(e) => setCustType(e.target.value as typeof custType)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  <option value="CORPORATE">CORPORATE</option>
                  <option value="GOVERNMENT">GOVERNMENT</option>
                  <option value="EXPORT">EXPORT</option>
                  <option value="RETAIL">RETAIL</option>
                </select>
                <select
                  value={custCur}
                  onChange={(e) => setCustCur(e.target.value as CurrencyCode)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  <option value="IDR">IDR</option>
                  <option value="USD">USD</option>
                  <option value="SGD">SGD</option>
                </select>
                <input
                  required
                  placeholder="Limit Kredit"
                  value={custLimit}
                  onChange={(e) => setCustLimit(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
                />
                <select
                  value={custRisk}
                  onChange={(e) => setCustRisk(e.target.value as typeof custRisk)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  <option value="LOW">Risiko LOW</option>
                  <option value="MEDIUM">Risiko MEDIUM</option>
                  <option value="HIGH">Risiko HIGH</option>
                </select>
                <div className="sm:col-span-6 flex justify-end gap-2">
                  <button type="button" onClick={() => setShowCustForm(false)} className="rounded border px-3 py-1.5">
                    Batal
                  </button>
                  <button type="submit" disabled={submitting} className="rounded bg-[#0F4C81] px-4 py-1.5 text-white">
                    Simpan Pelanggan
                  </button>
                </div>
              </form>
            )}

            {showArInvForm && (
              <form
                onSubmit={handleCreateArInvoice}
                className="p-4 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs"
              >
                <select
                  value={arInvCustomerId}
                  onChange={(e) => setArInvCustomerId(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  {overview?.customers.map((c) => (
                    <option key={String(c.id)} value={String(c.id)}>
                      {String(c.customer_name)} ({String(c.currency_code)})
                    </option>
                  ))}
                </select>
                <input
                  required
                  placeholder="No. Faktur AR"
                  value={arInvNum}
                  onChange={(e) => setArInvNum(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
                />
                <input
                  required
                  type="date"
                  value={arInvDueDate}
                  onChange={(e) => setArInvDueDate(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
                />
                <input
                  required
                  placeholder="Nominal Faktur"
                  value={arInvAmount}
                  onChange={(e) => setArInvAmount(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
                />
                <div className="sm:col-span-4 flex justify-end gap-2">
                  <button type="button" onClick={() => setShowArInvForm(false)} className="rounded border px-3 py-1.5">
                    Batal
                  </button>
                  <button type="submit" disabled={submitting} className="rounded bg-[#0F4C81] px-4 py-1.5 text-white">
                    Simpan Faktur AR
                  </button>
                </div>
              </form>
            )}

            {showArCnForm && (
              <form
                onSubmit={handleCreateArCreditNote}
                className="p-4 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs"
              >
                <select
                  value={arCnCustId}
                  onChange={(e) => setArCnCustId(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  {overview?.customers.map((c) => (
                    <option key={String(c.id)} value={String(c.id)}>
                      {String(c.customer_name)}
                    </option>
                  ))}
                </select>
                <select
                  value={arCnInvId}
                  onChange={(e) => setArCnInvId(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  <option value="">Faktur Terkait (Opsional)</option>
                  {overview?.arInvoices
                    .filter((i) => Number(i.outstanding_decimal) > 0)
                    .map((i) => (
                      <option key={String(i.id)} value={String(i.id)}>
                        {String(i.invoice_number)} ({String(i.outstanding_decimal)})
                      </option>
                    ))}
                </select>
                <input
                  placeholder="No. Nota Kredit"
                  value={arCnNum}
                  onChange={(e) => setArCnNum(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
                />
                <input
                  required
                  placeholder="Nominal Credit Note"
                  value={arCnAmount}
                  onChange={(e) => setArCnAmount(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
                />
                <input
                  required
                  placeholder="Alasan Nota Kredit"
                  value={arCnReason}
                  onChange={(e) => setArCnReason(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                />
                <div className="sm:col-span-5 flex justify-end gap-2">
                  <button type="button" onClick={() => setShowArCnForm(false)} className="rounded border px-3 py-1.5">
                    Batal
                  </button>
                  <button type="submit" disabled={submitting} className="rounded bg-[#0F4C81] px-4 py-1.5 text-white">
                    Terbitkan Nota Kredit AR
                  </button>
                </div>
              </form>
            )}

            {!overview || overview.arInvoices.length === 0 ? (
              <EmptyState
                title="Belum Ada Faktur Pelanggan (AR)"
                description="Faktur penjualan pelanggan akan tampil di sini bersama estimasi penagihan."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                      <th className="py-2 pr-3">Faktur / Pelanggan</th>
                      <th className="py-2 px-3">Jatuh Tempo</th>
                      <th className="py-2 px-3 text-right">Sisa Piutang</th>
                      <th className="py-2 px-3 text-right">Forecast (Base / Cons)</th>
                      <th className="py-2 px-3 text-right">Status</th>
                      <th className="py-2 pl-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {overview.arInvoices.map((inv) => {
                      const invId = String(inv.id);
                      const invCur = String(inv.currency_code) as CurrencyCode;
                      const fc = overview.arCollectionForecast.find((f) => f.invoiceId === invId);
                      return (
                        <tr key={invId}>
                          <td className="py-2.5 pr-3">
                            <div className="font-mono font-medium text-slate-900 dark:text-white">{String(inv.invoice_number)}</div>
                            <div className="text-[11px] text-slate-500">
                              {String(inv.customer_name)} · Risiko {String(inv.credit_risk_category)}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums">{String(inv.due_date)}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                            {formatCurrencyDisplay(String(inv.outstanding_decimal), invCur)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {fc ? `${formatCurrencyDisplay(fc.baseCollection, invCur)} / ${formatCurrencyDisplay(fc.conservativeCollection, invCur)}` : 'Lunas'}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <StatusBadge status={String(inv.status)} />
                          </td>
                          <td className="py-2.5 pl-3 text-right">
                            {Number(inv.outstanding_decimal) > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setShowAdvanceReceiptForm(false);
                                  setAllocInvId(invId);
                                  setAllocAmount(String(inv.outstanding_decimal));
                                }}
                                className="rounded bg-[#0F4C81] px-2.5 py-1 text-[11px] font-medium text-white whitespace-nowrap"
                              >
                                Terima Bayar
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

            {(allocInvId || showAdvanceReceiptForm) && (
              <form
                onSubmit={handleAllocateReceipt}
                className="p-3.5 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] flex flex-wrap items-center gap-3 text-xs"
              >
                <span className="font-medium">
                  {allocInvId ? 'Alokasi Penerimaan Faktur:' : 'Catat Uang Muka Pelanggan (Unallocated):'}
                </span>
                {!allocInvId && (
                  <select
                    value={advCustId}
                    onChange={(e) => setAdvCustId(e.target.value)}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2.5 py-1.5"
                  >
                    {overview?.customers.map((c) => (
                      <option key={String(c.id)} value={String(c.id)}>
                        {String(c.customer_name)}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  required
                  placeholder="Nominal Penerimaan"
                  value={allocAmount}
                  onChange={(e) => setAllocAmount(e.target.value)}
                  className="w-40 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-1.5 font-mono"
                />
                <select
                  value={allocBankId}
                  onChange={(e) => setAllocBankId(e.target.value)}
                  className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2.5 py-1.5"
                >
                  <option value="">Rekening Penerima (Opsional Posting Kas)</option>
                  {bankAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.accountName} ({a.currencyCode})
                    </option>
                  ))}
                </select>
                {allocInvId && (
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allocAllowExcess}
                      onChange={(e) => setAllocAllowExcess(e.target.checked)}
                    />
                    <span>Izinkan kelebihan sebagai Unallocated</span>
                  </label>
                )}
                <button type="submit" disabled={submitting} className="rounded bg-[#0F4C81] px-3 py-1.5 text-white font-medium">
                  Simpan Penerimaan
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAllocInvId(null);
                    setShowAdvanceReceiptForm(false);
                  }}
                  className="rounded border border-slate-300 px-3 py-1.5"
                >
                  Batal
                </button>
              </form>
            )}
          </div>

          {/* AR Receipts History, Unallocated Allocation & Reversal */}
          {overview && overview.arReceipts.length > 0 && (
            <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                Riwayat Penerimaan AR, Unallocated Advance & Pembatalan (Reversal)
              </h4>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                      <th className="py-2 pr-3">No. Receipt / Tanggal</th>
                      <th className="py-2 px-3">Pelanggan / Rekening</th>
                      <th className="py-2 px-3 text-right">Total Diterima</th>
                      <th className="py-2 px-3 text-right">Unallocated</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 pl-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {overview.arReceipts.map((r) => {
                      const rId = String(r.id);
                      const rCur = String(r.currency_code) as CurrencyCode;
                      const unalloc = Number(r.unallocated_decimal || 0);
                      const isRev = Number(r.is_reversed) === 1;
                      return (
                        <tr key={rId}>
                          <td className="py-2 pr-3 font-mono">
                            <div>{String(r.receipt_number)}</div>
                            <div className="text-[11px] text-slate-500">{String(r.receipt_date)}</div>
                          </td>
                          <td className="py-2 px-3">
                            <div>{String(r.customer_name)}</div>
                            <div className="text-[11px] text-slate-500">{String(r.bank_account_name || 'Subledger Only')}</div>
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                            {formatCurrencyDisplay(String(r.amount_decimal), rCur)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                            {formatCurrencyDisplay(String(r.unallocated_decimal || '0.00'), rCur)}
                          </td>
                          <td className="py-2 px-3">
                            <StatusBadge status={isRev ? 'REVERSED' : String(r.status || 'POSTED')} />
                          </td>
                          <td className="py-2 pl-3 text-right space-x-1 whitespace-nowrap">
                            {!isRev && unalloc > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setAllocUnallocReceiptId(rId);
                                  setAllocTargetAmt(String(r.unallocated_decimal));
                                }}
                                className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px]"
                              >
                                Alokasikan
                              </button>
                            )}
                            {!isRev && (
                              <button
                                type="button"
                                onClick={() => setReverseReceiptId(rId)}
                                className="inline-flex items-center gap-1 rounded border border-red-300 dark:border-red-800 px-2 py-1 text-[11px] text-red-700"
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

              {allocUnallocReceiptId && (
                <form
                  onSubmit={handleAllocateUnallocatedReceipt}
                  className="p-3 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] flex flex-wrap items-center gap-2 text-xs"
                >
                  <span className="font-medium">Alokasikan Sisa Unallocated ke Faktur:</span>
                  <select
                    required
                    value={allocTargetInvId}
                    onChange={(e) => setAllocTargetInvId(e.target.value)}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2.5 py-1"
                  >
                    <option value="">Pilih Faktur AR</option>
                    {overview.arInvoices
                      .filter((i) => Number(i.outstanding_decimal) > 0)
                      .map((i) => (
                        <option key={String(i.id)} value={String(i.id)}>
                          {String(i.invoice_number)} — {String(i.customer_name)} ({String(i.outstanding_decimal)})
                        </option>
                      ))}
                  </select>
                  <input
                    required
                    value={allocTargetAmt}
                    onChange={(e) => setAllocTargetAmt(e.target.value)}
                    className="w-36 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2.5 py-1 font-mono"
                  />
                  <button type="submit" disabled={submitting} className="rounded bg-[#0F4C81] px-3 py-1 text-white">
                    Alokasikan
                  </button>
                  <button type="button" onClick={() => setAllocUnallocReceiptId(null)} className="rounded border px-3 py-1">
                    Batal
                  </button>
                </form>
              )}

              {reverseReceiptId && (
                <form
                  onSubmit={handleReverseArReceipt}
                  className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 flex flex-wrap items-center gap-2 text-xs"
                >
                  <span className="font-medium text-red-700 dark:text-red-300">Alasan Reversal Penerimaan AR:</span>
                  <input
                    required
                    value={reverseReceiptReason}
                    onChange={(e) => setReverseReceiptReason(e.target.value)}
                    placeholder="Contoh: Cek ditolak bank / salah alokasi..."
                    className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-1"
                  />
                  <button type="submit" disabled={submitting} className="rounded bg-red-700 px-3 py-1 text-white">
                    Konfirmasi Reverse
                  </button>
                  <button type="button" onClick={() => setReverseReceiptId(null)} className="rounded border px-3 py-1">
                    Batal
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      )}

      {/* AP SUBTAB */}
      {subTab === 'AP' && (
        <div className="space-y-6">
          {renderAgingGrid(overview?.apAging, 'Aging Utang Usaha (AP)')}

          <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Daftar Faktur Pemasok (AP), Pembayaran & Simulator Pergeseran Tanggal Bayar
                </h3>
                <p className="text-xs text-slate-500">
                  Mencegah duplikasi faktur pemasok, mendukung pembayaran parsial/penuh, nota kredit AP, serta penjadwalan ulang
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => void handleRunPaymentSim()}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 font-medium whitespace-nowrap"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" /> Simulasi Geser Jadwal
                </button>
                <button
                  type="button"
                  onClick={() => setShowVendorForm((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 font-medium"
                >
                  <Plus className="w-3.5 h-3.5" /> Pemasok Baru
                </button>
                <button
                  type="button"
                  onClick={() => setShowApCnForm((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 font-medium"
                >
                  <Plus className="w-3.5 h-3.5" /> Nota Kredit AP
                </button>
                <button
                  type="button"
                  onClick={() => setShowApForm((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0F4C81] px-3 py-1.5 font-medium text-white whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" /> Tambah Faktur AP
                </button>
              </div>
            </div>

            {showVendorForm && (
              <form
                onSubmit={handleCreateVendor}
                className="p-4 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] grid grid-cols-1 sm:grid-cols-6 gap-3 text-xs"
              >
                <input
                  required
                  placeholder="Kode Vendor"
                  value={venCode}
                  onChange={(e) => setVenCode(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
                />
                <input
                  required
                  placeholder="Nama Pemasok"
                  value={venName}
                  onChange={(e) => setVenName(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                />
                <select
                  value={venCat}
                  onChange={(e) => setVenCat(e.target.value as typeof venCat)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  <option value="RAW_MATERIAL">RAW_MATERIAL</option>
                  <option value="LOGISTICS">LOGISTICS</option>
                  <option value="UTILITY">UTILITY</option>
                  <option value="CONTRACTOR">CONTRACTOR</option>
                  <option value="IT_SAAS">IT_SAAS</option>
                  <option value="PROFESSIONAL">PROFESSIONAL</option>
                </select>
                <select
                  value={venCur}
                  onChange={(e) => setVenCur(e.target.value as CurrencyCode)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  <option value="IDR">IDR</option>
                  <option value="USD">USD</option>
                  <option value="SGD">SGD</option>
                </select>
                <input
                  required
                  placeholder="Nama Bank Vendor"
                  value={venBankName}
                  onChange={(e) => setVenBankName(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                />
                <input
                  required
                  placeholder="No. Rekening (Akan dimasking)"
                  value={venBankNo}
                  onChange={(e) => setVenBankNo(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
                />
                <div className="sm:col-span-6 flex justify-end gap-2">
                  <button type="button" onClick={() => setShowVendorForm(false)} className="rounded border px-3 py-1.5">
                    Batal
                  </button>
                  <button type="submit" disabled={submitting} className="rounded bg-[#0F4C81] px-4 py-1.5 text-white">
                    Simpan Pemasok
                  </button>
                </div>
              </form>
            )}

            {showApForm && (
              <form
                onSubmit={handleCreateApInvoice}
                className="p-4 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs"
              >
                <select
                  value={apVendorId}
                  onChange={(e) => setApVendorId(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  {overview?.vendors.map((v) => (
                    <option key={String(v.id)} value={String(v.id)}>
                      {String(v.vendor_name)} ({String(v.bank_account_masked)})
                    </option>
                  ))}
                </select>
                <input
                  required
                  placeholder="No. Faktur Pemasok"
                  value={apInvNum}
                  onChange={(e) => setApInvNum(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
                />
                <input
                  required
                  type="date"
                  value={apDueDate}
                  onChange={(e) => setApDueDate(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
                />
                <input
                  required
                  placeholder="Nominal Faktur"
                  value={apAmount}
                  onChange={(e) => setApAmount(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
                />
                <select
                  value={apPriority}
                  onChange={(e) => setApPriority(e.target.value as typeof apPriority)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  <option value="CRITICAL">CRITICAL</option>
                  <option value="HIGH">HIGH</option>
                  <option value="NORMAL">NORMAL</option>
                  <option value="DEFERRABLE">DEFERRABLE</option>
                </select>
                <div className="sm:col-span-5 flex justify-end gap-2">
                  <button type="button" onClick={() => setShowApForm(false)} className="rounded-lg border border-slate-300 px-3 py-1.5">
                    Batal
                  </button>
                  <button type="submit" disabled={submitting} className="rounded-lg bg-[#0F4C81] px-4 py-1.5 text-white">
                    Simpan Faktur AP
                  </button>
                </div>
              </form>
            )}

            {showApCnForm && (
              <form
                onSubmit={handleCreateApCreditNote}
                className="p-4 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs"
              >
                <select
                  value={apCnVendorId}
                  onChange={(e) => setApCnVendorId(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  {overview?.vendors.map((v) => (
                    <option key={String(v.id)} value={String(v.id)}>
                      {String(v.vendor_name)}
                    </option>
                  ))}
                </select>
                <select
                  value={apCnInvId}
                  onChange={(e) => setApCnInvId(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                >
                  <option value="">Faktur AP Terkait (Opsional)</option>
                  {overview?.apInvoices
                    .filter((i) => Number(i.outstanding_decimal) > 0)
                    .map((i) => (
                      <option key={String(i.id)} value={String(i.id)}>
                        {String(i.invoice_number)} ({String(i.outstanding_decimal)})
                      </option>
                    ))}
                </select>
                <input
                  placeholder="No. Nota Kredit"
                  value={apCnNum}
                  onChange={(e) => setApCnNum(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
                />
                <input
                  required
                  placeholder="Nominal Nota Kredit"
                  value={apCnAmount}
                  onChange={(e) => setApCnAmount(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
                />
                <input
                  required
                  placeholder="Alasan Nota Kredit"
                  value={apCnReason}
                  onChange={(e) => setApCnReason(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
                />
                <div className="sm:col-span-5 flex justify-end gap-2">
                  <button type="button" onClick={() => setShowApCnForm(false)} className="rounded border px-3 py-1.5">
                    Batal
                  </button>
                  <button type="submit" disabled={submitting} className="rounded bg-[#0F4C81] px-4 py-1.5 text-white">
                    Simpan Nota Kredit AP
                  </button>
                </div>
              </form>
            )}

            {apSimResult && (
              <div className="p-3.5 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <div className="text-slate-500">Outflow Horizon Awal</div>
                  <div className="font-mono font-semibold">{formatCurrencyDisplay(apSimResult.baselineOutflowByCutoff, cur)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Outflow Setelah Geser</div>
                  <div className="font-mono font-semibold">{formatCurrencyDisplay(apSimResult.simulatedOutflowByCutoff, cur)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Penghematan Likuiditas</div>
                  <div className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                    {formatCurrencyDisplay(apSimResult.cashSavedBeforeCutoff, cur)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Status Kas Pasca-Bayar</div>
                  <StatusBadge status={apSimResult.liquidityStatus} />
                </div>
              </div>
            )}

            {overview && overview.apInvoices.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                      <th className="py-2 pr-3">Faktur / Pemasok</th>
                      <th className="py-2 px-3">Prioritas</th>
                      <th className="py-2 px-3">Jatuh Tempo</th>
                      <th className="py-2 px-3 text-right">Sisa Utang</th>
                      <th className="py-2 px-3">Simulasi Bayar</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 pl-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {overview.apInvoices.map((inv) => {
                      const invId = String(inv.id);
                      const invCur = String(inv.currency_code) as CurrencyCode;
                      return (
                        <tr key={invId}>
                          <td className="py-2.5 pr-3">
                            <div className="font-mono font-medium text-slate-900 dark:text-white">{String(inv.invoice_number)}</div>
                            <div className="text-[11px] text-slate-500">
                              {String(inv.vendor_name)} · {String(inv.bank_account_masked || '')}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">{String(inv.payment_priority)}</td>
                          <td className="py-2.5 px-3 font-mono tabular-nums">{String(inv.due_date)}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                            {formatCurrencyDisplay(String(inv.outstanding_decimal), invCur)}
                          </td>
                          <td className="py-2.5 px-3">
                            <input
                              type="date"
                              value={shiftedDates[invId] ?? String(inv.due_date)}
                              onChange={(e) => setShiftedDates((prev) => ({ ...prev, [invId]: e.target.value }))}
                              className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-2 py-1 font-mono"
                            />
                          </td>
                          <td className="py-2.5 px-3">
                            <StatusBadge status={String(inv.payment_status)} />
                          </td>
                          <td className="py-2.5 pl-3 text-right">
                            {Number(inv.outstanding_decimal) > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPayApInvId(invId);
                                  setPayApAmt(String(inv.outstanding_decimal));
                                }}
                                className="rounded bg-[#0F4C81] px-2.5 py-1 text-[11px] font-medium text-white whitespace-nowrap"
                              >
                                Bayar AP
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

            {payApInvId && (
              <form
                onSubmit={handleRecordApPayment}
                className="p-3.5 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] flex flex-wrap items-center gap-3 text-xs"
              >
                <span className="font-medium">Eksekusi Pembayaran Faktur AP:</span>
                <input
                  required
                  value={payApAmt}
                  onChange={(e) => setPayApAmt(e.target.value)}
                  className="w-40 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-1.5 font-mono"
                />
                <select
                  value={payApBankId}
                  onChange={(e) => setPayApBankId(e.target.value)}
                  className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2.5 py-1.5"
                >
                  <option value="">Rekening Pembayar (Opsional Posting Kas)</option>
                  {bankAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.accountName} ({a.currencyCode})
                    </option>
                  ))}
                </select>
                <select
                  value={payApMethod}
                  onChange={(e) => setPayApMethod(e.target.value)}
                  className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2.5 py-1.5"
                >
                  <option value="BANK_TRANSFER">BANK_TRANSFER</option>
                  <option value="RTGS">RTGS</option>
                  <option value="SKN">SKN</option>
                </select>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={payApAllowExcess}
                    onChange={(e) => setPayApAllowExcess(e.target.checked)}
                  />
                  <span>Izinkan Advance Kelebihan</span>
                </label>
                <button type="submit" disabled={submitting} className="rounded bg-[#0F4C81] px-3 py-1.5 text-white font-medium">
                  Catat Pembayaran
                </button>
                <button type="button" onClick={() => setPayApInvId(null)} className="rounded border px-3 py-1.5">
                  Batal
                </button>
              </form>
            )}
          </div>

          {/* AP Payment Plans & AP Payments Reversal */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Rencana & Persetujuan Penjadwalan Bayar AP (Payment Plans)
                </h4>
                <button
                  type="button"
                  onClick={() => setShowPlanForm((v) => !v)}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-medium"
                >
                  <Plus className="w-3 h-3" /> Buat Rencana
                </button>
              </div>

              {showPlanForm && (
                <form
                  onSubmit={handleCreatePaymentPlan}
                  className="p-3 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs"
                >
                  <input
                    required
                    placeholder="Nama Rencana Pembayaran"
                    value={planName}
                    onChange={(e) => setPlanName(e.target.value)}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2.5 py-1.5"
                  />
                  <select
                    value={planInvId}
                    onChange={(e) => setPlanInvId(e.target.value)}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2.5 py-1.5"
                  >
                    {overview?.apInvoices
                      .filter((i) => Number(i.outstanding_decimal) > 0)
                      .map((i) => (
                        <option key={String(i.id)} value={String(i.id)}>
                          {String(i.invoice_number)} — {String(i.vendor_name)}
                        </option>
                      ))}
                  </select>
                  <input
                    required
                    type="date"
                    value={planDate}
                    onChange={(e) => setPlanDate(e.target.value)}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2.5 py-1.5 font-mono"
                  />
                  <input
                    required
                    placeholder="Nominal Jadwal"
                    value={planAmt}
                    onChange={(e) => setPlanAmt(e.target.value)}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2.5 py-1.5 font-mono"
                  />
                  <select
                    value={planPriority}
                    onChange={(e) => setPlanPriority(e.target.value as typeof planPriority)}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-2.5 py-1.5"
                  >
                    <option value="CRITICAL">CRITICAL</option>
                    <option value="HIGH">HIGH</option>
                    <option value="NORMAL">NORMAL</option>
                    <option value="DEFERRABLE">DEFERRABLE</option>
                  </select>
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setShowPlanForm(false)} className="rounded border px-2.5 py-1">
                      Batal
                    </button>
                    <button type="submit" disabled={submitting} className="rounded bg-[#0F4C81] px-3 py-1 text-white">
                      Simpan
                    </button>
                  </div>
                </form>
              )}

              {!overview || overview.paymentPlans.length === 0 ? (
                <p className="text-xs text-slate-500">Belum ada rencana penjadwalan ulang pembayaran AP.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {overview.paymentPlans.map((p) => {
                    const pId = String(p.id);
                    const pStatus = String(p.approval_status || 'PROPOSED');
                    return (
                      <div key={pId} className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-medium text-slate-900 dark:text-white">
                            {String(p.plan_name)} · {String(p.invoice_number)}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">
                            Tgl Usulan: {String(p.proposed_payment_date)} · {formatCurrencyDisplay(String(p.proposed_amount_decimal), cur)}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <StatusBadge status={pStatus} />
                          {pStatus === 'PROPOSED' && (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleTransitionPlan(pId, 'APPROVE')}
                                className="rounded bg-emerald-700 px-2 py-1 text-[11px] text-white"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleTransitionPlan(pId, 'REJECT')}
                                className="rounded border border-red-300 px-2 py-1 text-[11px] text-red-700"
                              >
                                Reject
                              </button>
                            </>
                          )}
                          {pStatus === 'APPROVED' && (
                            <button
                              type="button"
                              onClick={() => void handleTransitionPlan(pId, 'EXECUTED')}
                              className="rounded bg-[#0F4C81] px-2 py-1 text-[11px] text-white"
                            >
                              Tandai Executed
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                Riwayat Pembayaran AP & Reversal
              </h4>
              {!overview || overview.apPayments.length === 0 ? (
                <p className="text-xs text-slate-500">Belum ada pembayaran pemasok tercatat.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                        <th className="py-2 pr-2">No. Bayar / Tgl</th>
                        <th className="py-2 px-2">Pemasok</th>
                        <th className="py-2 px-2 text-right">Nominal</th>
                        <th className="py-2 px-2">Status</th>
                        <th className="py-2 pl-2 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {overview.apPayments.map((pay) => {
                        const pId = String(pay.id);
                        const pCur = String(pay.currency_code) as CurrencyCode;
                        const isRev = Number(pay.is_reversed) === 1;
                        return (
                          <tr key={pId}>
                            <td className="py-2 pr-2 font-mono">
                              <div>{String(pay.payment_number)}</div>
                              <div className="text-[11px] text-slate-500">{String(pay.payment_date)}</div>
                            </td>
                            <td className="py-2 px-2">{String(pay.vendor_name)}</td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold">
                              {formatCurrencyDisplay(String(pay.amount_decimal), pCur)}
                            </td>
                            <td className="py-2 px-2">
                              <StatusBadge status={isRev ? 'REVERSED' : String(pay.status || 'POSTED')} />
                            </td>
                            <td className="py-2 pl-2 text-right">
                              {!isRev && (
                                <button
                                  type="button"
                                  onClick={() => setReverseApPayId(pId)}
                                  className="inline-flex items-center gap-1 rounded border border-red-300 px-2 py-1 text-[11px] text-red-700"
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

              {reverseApPayId && (
                <form
                  onSubmit={handleReverseApPayment}
                  className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 flex flex-wrap items-center gap-2 text-xs"
                >
                  <span className="font-medium text-red-700 dark:text-red-300">Alasan Reversal Pembayaran AP:</span>
                  <input
                    required
                    value={reverseApPayReason}
                    onChange={(e) => setReverseApPayReason(e.target.value)}
                    placeholder="Contoh: Salah nominal transfer / duplikat bayar..."
                    className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-1"
                  />
                  <button type="submit" disabled={submitting} className="rounded bg-red-700 px-3 py-1 text-white">
                    Konfirmasi Reverse
                  </button>
                  <button type="button" onClick={() => setReverseApPayId(null)} className="rounded border px-3 py-1">
                    Batal
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* INVENTORY SUBTAB */}
      {subTab === 'INVENTORY' && (
        <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Valuasi Persediaan (FIFO & Weighted Average)
              </h3>
              <p className="text-xs text-slate-500">
                Setiap mutasi stok menghitung ulang HPP (COGS) dan saldo nilai persediaan secara deterministik
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowMovForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F4C81] px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> Catat Mutasi Stok
            </button>
          </div>

          {showMovForm && overview && (
            <form
              onSubmit={handleCreateMovement}
              className="p-4 rounded-lg border border-[#DCE3EC] dark:border-[#293544] bg-slate-50 dark:bg-[#0B0F14] grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs"
            >
              <select
                value={movItemId}
                onChange={(e) => setMovItemId(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
              >
                {overview.inventoryItems.map((it) => (
                  <option key={String(it.id)} value={String(it.id)}>
                    {String(it.sku)} — {String(it.item_name)} ({String(it.valuation_method)})
                  </option>
                ))}
              </select>
              <select
                value={movLocId}
                onChange={(e) => setMovLocId(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
              >
                {overview.inventoryLocations.map((loc) => (
                  <option key={String(loc.id)} value={String(loc.id)}>
                    {String(loc.name || loc.location_name || loc.code)}
                  </option>
                ))}
              </select>
              <select
                value={movType}
                onChange={(e) => setMovType(e.target.value as typeof movType)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2"
              >
                <option value="RECEIPT">RECEIPT (Masuk)</option>
                <option value="ISSUE">ISSUE (Keluar / HPP)</option>
                <option value="ADJUSTMENT">ADJUSTMENT</option>
              </select>
              <input
                required
                placeholder="Kuantitas"
                value={movQty}
                onChange={(e) => setMovQty(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
              />
              <input
                required
                placeholder="Harga Satuan"
                value={movUnitCost}
                onChange={(e) => setMovUnitCost(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151D27] px-3 py-2 font-mono"
              />
              <div className="sm:col-span-5 flex justify-end gap-2">
                <button type="button" onClick={() => setShowMovForm(false)} className="rounded-lg border border-slate-300 px-3 py-1.5">
                  Batal
                </button>
                <button type="submit" disabled={submitting} className="rounded-lg bg-[#0F4C81] px-4 py-1.5 text-white">
                  Simpan Mutasi
                </button>
              </div>
            </form>
          )}

          {!overview || overview.inventoryBalances.length === 0 ? (
            <EmptyState
              title="Belum Ada Saldo Persediaan"
              description="Catat penerimaan stok pertama untuk menghitung nilai persediaan."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                    <th className="py-2 pr-3">SKU / Item</th>
                    <th className="py-2 px-3">Gudang</th>
                    <th className="py-2 px-3">Metode</th>
                    <th className="py-2 px-3 text-right">Qty On Hand</th>
                    <th className="py-2 px-3 text-right">Avg Unit Cost</th>
                    <th className="py-2 pl-3 text-right">Total Nilai Persediaan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {overview.inventoryBalances.map((ib) => (
                    <tr key={String(ib.id)}>
                      <td className="py-2.5 pr-3">
                        <div className="font-mono font-medium text-slate-900 dark:text-white">{String(ib.sku)}</div>
                        <div className="text-[11px] text-slate-500">{String(ib.item_name)}</div>
                      </td>
                      <td className="py-2.5 px-3">{String(ib.location_name)}</td>
                      <td className="py-2.5 px-3 font-mono">{String(ib.valuation_method)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{String(ib.quantity_on_hand)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatCurrencyDisplay(String(ib.weighted_avg_cost_decimal), cur)}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono tabular-nums font-semibold">
                        {formatCurrencyDisplay(String(ib.total_value_decimal), cur)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* WC REQUIREMENT SIMULATOR */}
      {subTab === 'WC_SIMULATOR' && (
        <div className="space-y-6">
          <form
            onSubmit={handleRunWcSim}
            className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-4"
          >
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Simulator Kebutuhan Modal Kerja (Working Capital Requirement)
              </h3>
              <p className="text-xs text-slate-500">
                Hitung proyeksi AR, Inventory, AP, dan tambahan pendanaan modal kerja berdasarkan target DSO/DIO/DPO
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">Proyeksi Penjualan</label>
                <input
                  value={projSales}
                  onChange={(e) => setProjSales(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Proyeksi COGS</label>
                <input
                  value={projCogs}
                  onChange={(e) => setProjCogs(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Target DSO (hr)</label>
                <input
                  value={tgtDso}
                  onChange={(e) => setTgtDso(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Target DIO (hr)</label>
                <input
                  value={tgtDio}
                  onChange={(e) => setTgtDio(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Target DPO (hr)</label>
                <input
                  value={tgtDpo}
                  onChange={(e) => setTgtDpo(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F14] px-3 py-2 font-mono"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button type="submit" className="rounded-lg bg-[#0F4C81] px-4 py-2 text-xs font-medium text-white">
                Hitung Kebutuhan Modal Kerja
              </button>
            </div>
            {wcSimOut && (
              <div className="pt-4 border-t border-slate-100 dark:border-[#293544] grid grid-cols-2 sm:grid-cols-6 gap-3 text-xs">
                <div>
                  <div className="text-slate-500">Proyeksi AR</div>
                  <div className="font-mono font-semibold">{formatCurrencyDisplay(wcSimOut.projectedReceivables, cur)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Proyeksi Inventory</div>
                  <div className="font-mono font-semibold">{formatCurrencyDisplay(wcSimOut.projectedInventory, cur)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Proyeksi AP</div>
                  <div className="font-mono font-semibold">{formatCurrencyDisplay(wcSimOut.projectedPayables, cur)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Target WC</div>
                  <div className="font-mono font-semibold">{formatCurrencyDisplay(wcSimOut.targetWorkingCapital, cur)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Perubahan WC</div>
                  <div className="font-mono font-semibold text-amber-700 dark:text-amber-400">
                    {formatCurrencyDisplay(wcSimOut.changeInWorkingCapital, cur)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Target CCC</div>
                  <div className="font-mono font-semibold">{wcSimOut.cashConversionCycleDays} hari</div>
                </div>
              </div>
            )}
          </form>

          {analytics && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Efisiensi Penagihan &amp; Pembayaran serta Tren Modal Kerja
                  </h4>
                  <StatusBadge status={analytics.workingCapital.dataCompletenessStatus || 'PARTIAL'} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3">
                    <div className="text-slate-500">Collection Efficiency</div>
                    <div className="mt-1 font-mono tabular-nums text-base font-semibold text-slate-900 dark:text-white">
                      {analytics.workingCapital.collectionEfficiencyPct ? `${analytics.workingCapital.collectionEfficiencyPct}%` : 'N/A'}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#DCE3EC] dark:border-[#293544] p-3">
                    <div className="text-slate-500">Payment Efficiency</div>
                    <div className="mt-1 font-mono tabular-nums text-base font-semibold text-slate-900 dark:text-white">
                      {analytics.workingCapital.paymentEfficiencyPct ? `${analytics.workingCapital.paymentEfficiencyPct}%` : 'N/A'}
                    </div>
                  </div>
                </div>
                {analytics.workingCapital.dataCompletenessNote && (
                  <p className="text-slate-600 dark:text-slate-300">{analytics.workingCapital.dataCompletenessNote}</p>
                )}
                {analytics.workingCapitalTrend && analytics.workingCapitalTrend.length > 0 && (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#DCE3EC] dark:border-[#293544] text-slate-500">
                        <th className="py-1.5 font-medium">Periode</th>
                        <th className="py-1.5 text-right font-medium">Operating WC</th>
                        <th className="py-1.5 text-right font-medium">Net WC</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                      {analytics.workingCapitalTrend.map((row) => (
                        <tr key={row.periodCode}>
                          <td className="py-1.5">{row.periodCode}</td>
                          <td className="py-1.5 text-right">{formatCurrencyDisplay(row.operatingWorkingCapital, cur)}</td>
                          <td className="py-1.5 text-right">{formatCurrencyDisplay(row.netWorkingCapital, cur)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              <div className="rounded-xl border border-[#DCE3EC] dark:border-[#293544] bg-white dark:bg-[#151D27] p-5 space-y-3 text-xs">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Peluang Optimalisasi Modal Kerja (Actionable Insights)
                </h4>
                {analytics.workingCapital.improvementOpportunities && analytics.workingCapital.improvementOpportunities.length > 0 ? (
                  <ul className="list-disc pl-4 space-y-2 text-slate-700 dark:text-slate-300">
                    {analytics.workingCapital.improvementOpportunities.map((op, i) => (
                      <li key={i}>{op}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-slate-500">Tidak ada deviasi DSO/DPO/DIO material terhadap kondisi sehat.</p>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

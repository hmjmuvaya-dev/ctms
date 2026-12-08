import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Calculator, CheckCircle2, Lock, RotateCcw, Save } from 'lucide-react';
import { INDUSTRY_TEMPLATES } from '../../config/industryTemplates';
import { apiFetch, ApiError } from '../../lib/apiClient';
import { BankAccount, Company, CorporateGroup } from '../../types/ctms';
import {
  DataInputBranchOption,
  DataInputCoaOption,
  DataInputDomain,
  StatementInputRecord,
} from '../../types/dataInput';
import {
  CORE_CURRENCIES,
  DIRECT_LINE_OPTIONS,
  EXTENDED_CURRENCIES,
  formatMoneyPreview,
  normalizeNumericInput,
} from './dataInputSchemas';

interface SingleEntryFormsProps {
  domain: DataInputDomain;
  token: string;
  tenantId: string;
  groups: CorporateGroup[];
  companies: Company[];
  targetCompany: Company | null;
  companyBanks: BankAccount[];
  branches: DataInputBranchOption[];
  coaAccounts: DataInputCoaOption[];
  lockedPeriods: Array<{ companyId: string; periodCode: string }>;
  statementInputs: StatementInputRecord[];
  onSaved: (message: string, createdCompanyId?: string) => void;
}

const inputCls =
  'w-full rounded-lg border border-[#DCE3EC] bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-500 focus:border-[#0891B2] focus:outline-none dark:border-[#293544] dark:bg-[#0B0F14] dark:text-[#F4F7FB] dark:placeholder:text-[#8C9AB0] dark:focus:border-[#28C7D9]';
const numInputCls = `${inputCls} font-mono tabular-nums text-right`;
const labelCls = 'block text-xs font-medium text-slate-700 dark:text-[#A6B1BF] mb-1';

function toNum(raw: string): number {
  const n = Number(normalizeNumericInput(raw));
  return Number.isFinite(n) ? n : 0;
}

export const SingleEntryForms: React.FC<SingleEntryFormsProps> = ({
  domain,
  token,
  tenantId,
  groups,
  companies,
  targetCompany,
  companyBanks,
  branches,
  coaAccounts,
  lockedPeriods,
  statementInputs,
  onSaved,
}) => {
  const today = new Date().toISOString().slice(0, 10);
  const currentPeriod = today.slice(0, 7);
  const companyId = targetCompany?.id ?? '';
  const defaultCcy: string = targetCompany?.baseCurrency ?? 'IDR';
  const safeCoreCcy: string = (CORE_CURRENCIES as readonly string[]).includes(defaultCcy) ? defaultCcy : 'IDR';

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [keepAdding, setKeepAdding] = useState(true);

  const companyBranches = useMemo(
    () => branches.filter((b) => b.companyId === companyId),
    [branches, companyId]
  );

  const lockedSet = useMemo(
    () => new Set(lockedPeriods.filter((p) => p.companyId === companyId).map((p) => p.periodCode)),
    [lockedPeriods, companyId]
  );

  // 1. CASH TRANSACTION STATE
  const [txBankId, setTxBankId] = useState('');
  const [txBranchId, setTxBranchId] = useState('');
  const [txCoaId, setTxCoaId] = useState('');
  const [txDate, setTxDate] = useState(today);
  const [txValueDate, setTxValueDate] = useState(today);
  const [txDirection, setTxDirection] = useState<'INFLOW' | 'OUTFLOW'>('INFLOW');
  const [txCategory, setTxCategory] = useState<'OPERATING' | 'INVESTING' | 'FINANCING'>('OPERATING');
  const [txLineType, setTxLineType] = useState('CUSTOMER_COLLECTION');
  const [txCounterparty, setTxCounterparty] = useState('');
  const [txDescription, setTxDescription] = useState('');
  const [txRef, setTxRef] = useState('');
  const [txCurrency, setTxCurrency] = useState(defaultCcy);
  const [txAmount, setTxAmount] = useState('');
  const [txIntercompany, setTxIntercompany] = useState(false);
  const [txWorkflow, setTxWorkflow] = useState<'APPROVED' | 'PENDING_APPROVAL' | 'DRAFT'>('APPROVED');

  useEffect(() => {
    if (companyBanks.length > 0 && !companyBanks.some((b) => b.id === txBankId)) {
      setTxBankId(companyBanks[0].id);
      setTxCurrency(companyBanks[0].currencyCode);
    } else if (companyBanks.length === 0) {
      setTxBankId('');
    }
  }, [companyBanks, txBankId]);

  // 2. BANK ACCOUNT STATE
  const [baName, setBaName] = useState('');
  const [baBank, setBaBank] = useState('Bank Mandiri');
  const [baHolder, setBaHolder] = useState('');
  const [baNumber, setBaNumber] = useState('');
  const [baType, setBaType] = useState<'OPERATING' | 'CASH_ON_HAND' | 'ESCROW' | 'TREASURY_POOL'>('OPERATING');
  const [baCurrency, setBaCurrency] = useState(safeCoreCcy);
  const [baBalance, setBaBalance] = useState('');
  const [baRestricted, setBaRestricted] = useState('0');
  const [baBlocked, setBaBlocked] = useState('0');
  const [baMinOp, setBaMinOp] = useState('0');
  const [baDate, setBaDate] = useState(today);
  const [baBranchId, setBaBranchId] = useState('');
  const [baDesc, setBaDesc] = useState('');

  // 3. AR / AP STATE
  const [apType, setApType] = useState<'AR' | 'AP'>('AR');
  const [apInvoice, setApInvoice] = useState('');
  const [apCounterparty, setApCounterparty] = useState('');
  const [apIssueDate, setApIssueDate] = useState(today);
  const [apDueDate, setApDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });
  const [apCurrency, setApCurrency] = useState(safeCoreCcy);
  const [apAmount, setApAmount] = useState('');
  const [apPaid, setApPaid] = useState('0');
  const [apRisk, setApRisk] = useState<'LOW' | 'MEDIUM' | 'HIGH'>('LOW');
  const [apStatus, setApStatus] = useState<'OPEN' | 'PARTIAL' | 'PAID' | 'OVERDUE' | 'DISPUTED'>('OPEN');

  // 4. TREASURY INSTRUMENT STATE
  const [trType, setTrType] = useState<'DEPOSIT' | 'INVESTMENT' | 'LOAN' | 'CREDIT_FACILITY'>('DEPOSIT');
  const [trName, setTrName] = useState('');
  const [trBank, setTrBank] = useState('Bank Mandiri');
  const [trCurrency, setTrCurrency] = useState(safeCoreCcy);
  const [trPrincipal, setTrPrincipal] = useState('');
  const [trOutstanding, setTrOutstanding] = useState('');
  const [trRate, setTrRate] = useState('5.75');
  const [trDayCount, setTrDayCount] = useState<360 | 365>(365);
  const [trStart, setTrStart] = useState(today);
  const [trMaturity, setTrMaturity] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 6);
    return d.toISOString().slice(0, 10);
  });
  const [trDscr, setTrDscr] = useState('');

  // 5. BUDGET STATE
  const [bgPeriod, setBgPeriod] = useState(currentPeriod);
  const [bgCategory, setBgCategory] = useState('');
  const [bgNature, setBgNature] = useState<'REVENUE' | 'EXPENSE' | 'CAPEX'>('EXPENSE');
  const [bgCurrency, setBgCurrency] = useState(defaultCcy);
  const [bgBudget, setBgBudget] = useState('');
  const [bgActual, setBgActual] = useState('0');

  // 6. FINANCIAL STATEMENT INPUTS STATE
  const [fsPeriod, setFsPeriod] = useState(currentPeriod);
  const [fsCurrency, setFsCurrency] = useState(defaultCcy);
  const [fsPeriodDays, setFsPeriodDays] = useState('30');
  const [fsRevenue, setFsRevenue] = useState('0');
  const [fsCogs, setFsCogs] = useState('0');
  const [fsOpex, setFsOpex] = useState('0');
  const [fsDep, setFsDep] = useState('0');
  const [fsAmort, setFsAmort] = useState('0');
  const [fsInterest, setFsInterest] = useState('0');
  const [fsTax, setFsTax] = useState('0');
  const [fsNetIncome, setFsNetIncome] = useState('0');
  const [fsNonCashExp, setFsNonCashExp] = useState('0');
  const [fsNonCashGain, setFsNonCashGain] = useState('0');
  const [fsDeltaWc, setFsDeltaWc] = useState('0');
  const [fsCurAssets, setFsCurAssets] = useState('0');
  const [fsInventory, setFsInventory] = useState('0');
  const [fsPrepaid, setFsPrepaid] = useState('0');
  const [fsReceivables, setFsReceivables] = useState('0');
  const [fsPayables, setFsPayables] = useState('0');
  const [fsCurLiab, setFsCurLiab] = useState('0');
  const [fsTotalDebt, setFsTotalDebt] = useState('0');
  const [fsTotalEquity, setFsTotalEquity] = useState('0');
  const [fsCapex, setFsCapex] = useState('0');

  // 7. EXCHANGE RATE STATE
  const [fxFrom, setFxFrom] = useState('USD');
  const [fxTo, setFxTo] = useState('IDR');
  const [fxRate, setFxRate] = useState('');
  const [fxDate, setFxDate] = useState(today);
  const [fxSource, setFxSource] = useState('Bank Indonesia JISDOR');

  // 8. ORGANIZATION SUB-FORMS
  const [orgSub, setOrgSub] = useState<'company' | 'branch' | 'department'>('company');
  const [coGroupId, setCoGroupId] = useState(groups[0]?.id ?? '');
  const [coCode, setCoCode] = useState('');
  const [coName, setCoName] = useState('');
  const [coLegal, setCoLegal] = useState('');
  const [coTaxId, setCoTaxId] = useState('');
  const [coIndustry, setCoIndustry] = useState(INDUSTRY_TEMPLATES[0]?.code ?? 'MANUFACTURING');
  const [coCurrency, setCoCurrency] = useState('IDR');

  const [brCode, setBrCode] = useState('');
  const [brName, setBrName] = useState('');
  const [brCity, setBrCity] = useState('');

  const [dpCode, setDpCode] = useState('');
  const [dpName, setDpName] = useState('');
  const [dpProfitCenter, setDpProfitCenter] = useState('');
  const [dpBranchId, setDpBranchId] = useState('');

  useEffect(() => {
    if (groups.length > 0 && !groups.some((g) => g.id === coGroupId)) {
      setCoGroupId(groups[0].id);
    }
  }, [groups, coGroupId]);

  useEffect(() => {
    setFormError(null);
  }, [domain, orgSub, companyId]);

  const companyStatements = useMemo(
    () => statementInputs.filter((s) => s.companyId === companyId),
    [statementInputs, companyId]
  );

  const loadStatementIntoForm = (rec: StatementInputRecord) => {
    setFsPeriod(rec.periodCode);
    setFsCurrency(rec.currencyCode);
    setFsPeriodDays(String(rec.periodDays || 30));
    setFsRevenue(rec.revenue);
    setFsCogs(rec.cogs);
    setFsOpex(rec.opex);
    setFsDep(rec.depreciation);
    setFsAmort(rec.amortization);
    setFsInterest(rec.interestExpense);
    setFsTax(rec.taxExpense);
    setFsNetIncome(rec.netIncome);
    setFsNonCashExp(rec.nonCashExpenses);
    setFsNonCashGain(rec.nonCashGains);
    setFsDeltaWc(rec.changeInOperatingWorkingCapital);
    setFsCurAssets(rec.currentAssets);
    setFsInventory(rec.inventory);
    setFsPrepaid(rec.prepaidExpenses);
    setFsReceivables(rec.tradeReceivables);
    setFsPayables(rec.tradePayables);
    setFsCurLiab(rec.currentLiabilities);
    setFsTotalDebt(rec.totalDebt);
    setFsTotalEquity(rec.totalEquity);
    setFsCapex(rec.capex);
  };

  const selectedBank = companyBanks.find((b) => b.id === txBankId) ?? null;
  const txPeriodCode = txDate.slice(0, 7);
  const txPeriodLocked = Boolean(companyId && lockedSet.has(txPeriodCode));

  const projectedBankBalance = useMemo(() => {
    if (!selectedBank) return null;
    const cur = toNum(selectedBank.balanceDecimal);
    const amt = toNum(txAmount);
    if (selectedBank.currencyCode !== txCurrency || txWorkflow !== 'APPROVED' || amt <= 0) {
      return { cur, next: cur, changed: false };
    }
    const next = txDirection === 'INFLOW' ? cur + amt : cur - amt;
    return { cur, next, changed: true };
  }, [selectedBank, txAmount, txCurrency, txDirection, txWorkflow]);

  const fsCalculated = useMemo(() => {
    const rev = toNum(fsRevenue);
    const cogs = toNum(fsCogs);
    const opex = toNum(fsOpex);
    const dep = toNum(fsDep);
    const amort = toNum(fsAmort);
    const interest = toNum(fsInterest);
    const tax = toNum(fsTax);
    const grossProfit = rev - cogs;
    const ebitda = grossProfit - opex + dep + amort;
    const ebit = grossProfit - opex;
    const suggestedNet = ebit - interest - tax;
    const netIncome = toNum(fsNetIncome);
    const curA = toNum(fsCurAssets);
    const curL = toNum(fsCurLiab);
    const inv = toNum(fsInventory);
    const debt = toNum(fsTotalDebt);
    const eq = toNum(fsTotalEquity);

    return {
      grossProfit,
      ebitda,
      suggestedNet,
      grossMarginPct: rev > 0 ? (grossProfit / rev) * 100 : null,
      netMarginPct: rev > 0 ? (netIncome / rev) * 100 : null,
      currentRatio: curL > 0 ? curA / curL : null,
      quickRatio: curL > 0 ? (curA - inv) / curL : null,
      debtToEquity: eq > 0 ? debt / eq : null,
      indirectOcf: netIncome + dep + amort + toNum(fsNonCashExp) - toNum(fsNonCashGain) + toNum(fsDeltaWc),
    };
  }, [
    fsRevenue, fsCogs, fsOpex, fsDep, fsAmort, fsInterest, fsTax,
    fsNetIncome, fsCurAssets, fsCurLiab, fsInventory, fsTotalDebt,
    fsTotalEquity, fsNonCashExp, fsNonCashGain, fsDeltaWc,
  ]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);

    try {
      if (domain === 'cash_transactions') {
        if (!companyId) throw new Error('Pilih perusahaan target terlebih dahulu.');
        if (!txBankId) throw new Error('Pilih rekening bank terlebih dahulu (atau buat rekening baru).');
        const amt = normalizeNumericInput(txAmount);
        if (!amt || Number(amt) <= 0) throw new Error('Nominal transaksi harus lebih dari 0.');
        const res = await apiFetch<{ transactionNumber: string; status: string }>('/api/cash/transactions', {
          method: 'POST',
          token,
          body: {
            tenantId,
            companyId,
            branchId: txBranchId || null,
            bankAccountId: txBankId,
            coaId: txCoaId || null,
            direction: txDirection,
            category: txCategory,
            directLineType: txLineType,
            description: txDescription.trim(),
            counterparty: txCounterparty.trim(),
            referenceNumber: txRef.trim() || undefined,
            currencyCode: txCurrency,
            amountDecimal: amt,
            transactionDate: txDate,
            valueDate: txValueDate || txDate,
            isIntercompany: txIntercompany,
            saveAsDraft: txWorkflow === 'DRAFT',
            autoApprove: txWorkflow === 'APPROVED',
          },
        });
        if (keepAdding) {
          setTxDescription('');
          setTxCounterparty('');
          setTxRef('');
          setTxAmount('');
        }
        onSaved(`Transaksi kas ${res.transactionNumber} berhasil disimpan (${res.status}).`);
      } else if (domain === 'bank_accounts') {
        if (!companyId) throw new Error('Pilih perusahaan target terlebih dahulu.');
        const bal = normalizeNumericInput(baBalance || '0');
        await apiFetch('/api/cash/accounts', {
          method: 'POST',
          token,
          body: {
            tenantId,
            companyId,
            branchId: baBranchId || null,
            accountName: baName.trim(),
            bankName: baBank.trim(),
            accountHolder: baHolder.trim() || targetCompany?.legalEntityName || '',
            description: baDesc.trim(),
            accountNumber: baNumber.trim(),
            accountType: baType,
            currencyCode: baCurrency,
            balanceDecimal: bal,
            openingBalanceDate: baDate,
            restrictedDecimal: normalizeNumericInput(baRestricted || '0'),
            blockedDecimal: normalizeNumericInput(baBlocked || '0'),
            minimumOperatingDecimal: normalizeNumericInput(baMinOp || '0'),
          },
        });
        const savedName = baName.trim();
        if (keepAdding) {
          setBaName('');
          setBaNumber('');
          setBaBalance('');
          setBaDesc('');
        }
        onSaved(`Rekening "${savedName}" berhasil didaftarkan (nomor rekening terenkripsi).`);
      } else if (domain === 'ar_ap_items') {
        if (!companyId) throw new Error('Pilih perusahaan target terlebih dahulu.');
        const amt = normalizeNumericInput(apAmount);
        const paid = normalizeNumericInput(apPaid || '0');
        if (!amt || Number(amt) <= 0) throw new Error('Nominal faktur harus lebih dari 0.');
        if (Number(paid) > Number(amt)) throw new Error('Nominal terbayar tidak boleh melebihi nominal faktur.');
        await apiFetch('/api/working-capital/items', {
          method: 'POST',
          token,
          body: {
            tenantId,
            companyId,
            ledgerType: apType,
            counterpartyName: apCounterparty.trim(),
            invoiceNumber: apInvoice.trim(),
            issueDate: apIssueDate,
            dueDate: apDueDate,
            currencyCode: apCurrency,
            amountDecimal: amt,
            paidDecimal: paid,
            creditRiskRating: apRisk,
            status: apStatus,
          },
        });
        const inv = apInvoice.trim();
        if (keepAdding) {
          setApInvoice('');
          setApCounterparty('');
          setApAmount('');
          setApPaid('0');
        }
        onSaved(`Faktur ${apType} ${inv} berhasil dicatat.`);
      } else if (domain === 'treasury_instruments') {
        if (!companyId) throw new Error('Pilih perusahaan target terlebih dahulu.');
        const principal = normalizeNumericInput(trPrincipal);
        const outstanding = normalizeNumericInput(trOutstanding || trPrincipal);
        if (!principal || Number(principal) <= 0) throw new Error('Nilai pokok harus lebih dari 0.');
        await apiFetch('/api/treasury/instruments', {
          method: 'POST',
          token,
          body: {
            tenantId,
            companyId,
            instrumentType: trType,
            name: trName.trim(),
            counterpartyBank: trBank.trim(),
            currencyCode: trCurrency,
            principalDecimal: principal,
            outstandingDecimal: outstanding,
            annualInterestRatePct: normalizeNumericInput(trRate || '0'),
            dayCountBasis: trDayCount,
            startDate: trStart,
            maturityDate: trMaturity,
            covenantMinDscr: trDscr.trim() ? normalizeNumericInput(trDscr) : null,
          },
        });
        const savedName = trName.trim();
        if (keepAdding) {
          setTrName('');
          setTrPrincipal('');
          setTrOutstanding('');
          setTrDscr('');
        }
        onSaved(`Instrumen treasury "${savedName}" berhasil disimpan.`);
      } else if (domain === 'budgets') {
        if (!companyId) throw new Error('Pilih perusahaan target terlebih dahulu.');
        await apiFetch('/api/planning/budgets', {
          method: 'POST',
          token,
          body: {
            tenantId,
            companyId,
            periodCode: bgPeriod,
            categoryName: bgCategory.trim(),
            accountNature: bgNature,
            currencyCode: bgCurrency,
            budgetDecimal: normalizeNumericInput(bgBudget || '0'),
            actualDecimal: normalizeNumericInput(bgActual || '0'),
          },
        });
        const savedCat = bgCategory.trim();
        if (keepAdding) {
          setBgCategory('');
          setBgBudget('');
          setBgActual('0');
        }
        onSaved(`Pos anggaran "${savedCat}" (${bgPeriod}) berhasil disimpan.`);
      } else if (domain === 'statement_inputs') {
        if (!companyId) throw new Error('Pilih perusahaan target terlebih dahulu.');
        await apiFetch('/api/planning/statement-inputs', {
          method: 'POST',
          token,
          body: {
            tenantId,
            companyId,
            periodCode: fsPeriod,
            currencyCode: fsCurrency,
            revenue: normalizeNumericInput(fsRevenue || '0'),
            cogs: normalizeNumericInput(fsCogs || '0'),
            opex: normalizeNumericInput(fsOpex || '0'),
            depreciation: normalizeNumericInput(fsDep || '0'),
            amortization: normalizeNumericInput(fsAmort || '0'),
            interestExpense: normalizeNumericInput(fsInterest || '0'),
            taxExpense: normalizeNumericInput(fsTax || '0'),
            netIncome: normalizeNumericInput(fsNetIncome || '0'),
            nonCashExpenses: normalizeNumericInput(fsNonCashExp || '0'),
            nonCashGains: normalizeNumericInput(fsNonCashGain || '0'),
            changeInOperatingWorkingCapital: normalizeNumericInput(fsDeltaWc || '0'),
            currentAssets: normalizeNumericInput(fsCurAssets || '0'),
            inventory: normalizeNumericInput(fsInventory || '0'),
            prepaidExpenses: normalizeNumericInput(fsPrepaid || '0'),
            tradeReceivables: normalizeNumericInput(fsReceivables || '0'),
            tradePayables: normalizeNumericInput(fsPayables || '0'),
            currentLiabilities: normalizeNumericInput(fsCurLiab || '0'),
            totalDebt: normalizeNumericInput(fsTotalDebt || '0'),
            totalEquity: normalizeNumericInput(fsTotalEquity || '0'),
            capex: normalizeNumericInput(fsCapex || '0'),
            periodDays: Math.max(1, Math.min(366, parseInt(fsPeriodDays, 10) || 30)),
          },
        });
        onSaved(`Data laporan keuangan periode ${fsPeriod} berhasil disimpan & rasio diperbarui.`);
      } else if (domain === 'exchange_rates') {
        if (fxFrom === fxTo) throw new Error('Mata uang asal dan tujuan tidak boleh sama.');
        const rate = normalizeNumericInput(fxRate);
        if (!rate || Number(rate) <= 0) throw new Error('Nilai kurs harus lebih dari 0.');
        await apiFetch('/api/org/exchange-rates', {
          method: 'POST',
          token,
          body: {
            tenantId,
            fromCurrency: fxFrom,
            toCurrency: fxTo,
            rate,
            effectiveDate: fxDate,
            source: fxSource.trim() || 'Manual Enterprise Entry',
          },
        });
        if (keepAdding) setFxRate('');
        onSaved(`Kurs ${fxFrom}/${fxTo} = ${rate} (${fxDate}) berhasil diperbarui.`);
      } else if (domain === 'organization') {
        if (orgSub === 'company') {
          if (!coGroupId) throw new Error('Grup korporasi tidak ditemukan.');
          const res = await apiFetch<{ id: string }>('/api/org/companies', {
            method: 'POST',
            token,
            body: {
              tenantId,
              groupId: coGroupId,
              code: coCode.trim().toUpperCase(),
              name: coName.trim(),
              legalEntityName: (coLegal.trim() || coName.trim()),
              taxId: coTaxId.trim(),
              industryCode: coIndustry,
              baseCurrency: coCurrency,
            },
          });
          const saved = coName.trim();
          if (keepAdding) {
            setCoCode('');
            setCoName('');
            setCoLegal('');
            setCoTaxId('');
          }
          onSaved(`Entitas perusahaan "${saved}" berhasil dibuat lengkap dengan periode fiskal & gudang utama.`, res.id);
        } else if (orgSub === 'branch') {
          if (!companyId) throw new Error('Pilih perusahaan induk untuk cabang baru.');
          const res = await apiFetch<{ code: string; name: string }>('/api/data-input/branches', {
            method: 'POST',
            token,
            body: {
              tenantId,
              companyId,
              code: brCode.trim().toUpperCase(),
              name: brName.trim(),
              city: brCity.trim(),
            },
          });
          if (keepAdding) {
            setBrCode('');
            setBrName('');
            setBrCity('');
          }
          onSaved(`Cabang ${res.code} — ${res.name} berhasil ditambahkan.`);
        } else {
          if (!companyId) throw new Error('Pilih perusahaan target untuk departemen baru.');
          const res = await apiFetch<{ costCenterCode: string; name: string }>('/api/data-input/departments', {
            method: 'POST',
            token,
            body: {
              tenantId,
              companyId,
              branchId: dpBranchId || null,
              costCenterCode: dpCode.trim().toUpperCase(),
              name: dpName.trim(),
              profitCenterCode: dpProfitCenter.trim() || null,
            },
          });
          if (keepAdding) {
            setDpCode('');
            setDpName('');
            setDpProfitCenter('');
          }
          onSaved(`Departemen ${res.costCenterCode} — ${res.name} berhasil ditambahkan.`);
        }
      }
    } catch (err) {
      setFormError(err instanceof ApiError || err instanceof Error ? err.message : 'Gagal menyimpan data.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLFormElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !submitting) {
      e.preventDefault();
      e.currentTarget.requestSubmit();
    }
  };

  const requiresCompanyHere =
    domain !== 'exchange_rates' && !(domain === 'organization' && orgSub === 'company');

  return (
    <form onSubmit={(e) => void handleSubmit(e)} onKeyDown={handleKeyDown} className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* LEFT 8 COLS: STRUCTURED FORM */}
      <div className="space-y-4 lg:col-span-8">
        {formError && (
          <div className="flex items-center gap-2 rounded-lg border border-rose-300/80 bg-rose-50/80 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/30 dark:text-rose-200">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        {requiresCompanyHere && !targetCompany && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-300/80 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>Pilih satu entitas perusahaan target di bagian atas untuk menginput data ini.</span>
          </div>
        )}

        {/* 1. CASH TRANSACTIONS */}
        {domain === 'cash_transactions' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setTxDirection('INFLOW');
                  if (txLineType === 'SUPPLIER_PAYMENT') setTxLineType('CUSTOMER_COLLECTION');
                }}
                className={`whitespace-nowrap shrink-0 rounded-lg border px-4 py-2 text-xs font-semibold transition-colors ${
                  txDirection === 'INFLOW'
                    ? 'border-emerald-500/70 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : 'border-[#DCE3EC] text-slate-600 hover:bg-slate-50 dark:border-[#293544] dark:text-[#A6B1BF] dark:hover:bg-[#1B2633]'
                }`}
              >
                Kas Masuk (Inflow)
              </button>
              <button
                type="button"
                onClick={() => {
                  setTxDirection('OUTFLOW');
                  if (txLineType === 'CUSTOMER_COLLECTION') setTxLineType('SUPPLIER_PAYMENT');
                }}
                className={`whitespace-nowrap shrink-0 rounded-lg border px-4 py-2 text-xs font-semibold transition-colors ${
                  txDirection === 'OUTFLOW'
                    ? 'border-rose-500/70 bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                    : 'border-[#DCE3EC] text-slate-600 hover:bg-slate-50 dark:border-[#293544] dark:text-[#A6B1BF] dark:hover:bg-[#1B2633]'
                }`}
              >
                Kas Keluar (Outflow)
              </button>
              {txPeriodLocked && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                  <Lock className="h-3.5 w-3.5" /> Periode {txPeriodCode} terkunci
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className={labelCls}>Rekening Bank *</label>
                <select
                  required
                  value={txBankId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setTxBankId(id);
                    const b = companyBanks.find((item) => item.id === id);
                    if (b) setTxCurrency(b.currencyCode);
                  }}
                  className={inputCls}
                >
                  <option value="">— Pilih rekening bank —</option>
                  {companyBanks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.accountName} · {b.bankName} ({b.currencyCode})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Pos Arus Kas Langsung *</label>
                <select
                  value={txLineType}
                  onChange={(e) => {
                    const val = e.target.value;
                    setTxLineType(val);
                    const found = DIRECT_LINE_OPTIONS.find((o) => o.value === val);
                    if (found) setTxCategory(found.defaultCategory);
                  }}
                  className={inputCls}
                >
                  {DIRECT_LINE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Aktivitas Arus Kas *</label>
                <select
                  value={txCategory}
                  onChange={(e) => setTxCategory(e.target.value as 'OPERATING' | 'INVESTING' | 'FINANCING')}
                  className={inputCls}
                >
                  <option value="OPERATING">Operasional (Operating)</option>
                  <option value="INVESTING">Investasi (Investing)</option>
                  <option value="FINANCING">Pendanaan (Financing)</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Status Alur Kerja *</label>
                <select
                  value={txWorkflow}
                  onChange={(e) => setTxWorkflow(e.target.value as 'APPROVED' | 'PENDING_APPROVAL' | 'DRAFT')}
                  className={inputCls}
                >
                  <option value="APPROVED">Langsung Approved (update saldo bank)</option>
                  <option value="PENDING_APPROVAL">Ajukan Persetujuan (Maker-Checker)</option>
                  <option value="DRAFT">Simpan sebagai Draft</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Tanggal Transaksi *</label>
                <input
                  required
                  type="date"
                  value={txDate}
                  onChange={(e) => {
                    setTxDate(e.target.value);
                    setTxValueDate(e.target.value);
                  }}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Tanggal Valuta (Value Date)</label>
                <input
                  type="date"
                  value={txValueDate}
                  onChange={(e) => setTxValueDate(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Mata Uang *</label>
                <select
                  value={txCurrency}
                  onChange={(e) => setTxCurrency(e.target.value)}
                  className={inputCls}
                >
                  {EXTENDED_CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div className="flex items-baseline justify-between mb-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-[#A6B1BF]">Nominal *</label>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-[#8C9AB0]">
                    {formatMoneyPreview(txAmount, txCurrency)}
                  </span>
                </div>
                <input
                  required
                  type="text"
                  inputMode="decimal"
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
                  placeholder="Contoh: 250000000 atau 250.000.000"
                  className={numInputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Pihak Lawan (Counterparty) *</label>
                <input
                  required
                  type="text"
                  value={txCounterparty}
                  onChange={(e) => setTxCounterparty(e.target.value)}
                  placeholder="PT Mitra Distribusi Nusantara"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Nomor Referensi / Invoice / PO</label>
                <input
                  type="text"
                  value={txRef}
                  onChange={(e) => setTxRef(e.target.value)}
                  placeholder="INV-2026-00412"
                  className={inputCls}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={labelCls}>Deskripsi Transaksi *</label>
                <input
                  required
                  minLength={3}
                  type="text"
                  value={txDescription}
                  onChange={(e) => setTxDescription(e.target.value)}
                  placeholder="Pelunasan invoice kontrak penjualan atau pembayaran pemasok"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Cabang (Opsional)</label>
                <select value={txBranchId} onChange={(e) => setTxBranchId(e.target.value)} className={inputCls}>
                  <option value="">— Tanpa cabang spesifik —</option>
                  {companyBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} — {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Akun COA (Opsional)</label>
                <select value={txCoaId} onChange={(e) => setTxCoaId(e.target.value)} className={inputCls}>
                  <option value="">— Pilih akun COA —</option>
                  {coaAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.code} — {a.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-[#A6B1BF]">
              <input
                type="checkbox"
                checked={txIntercompany}
                onChange={(e) => setTxIntercompany(e.target.checked)}
                className="rounded accent-[#0891B2] dark:accent-[#28C7D9]"
              />
              <span>Transaksi antar-perusahaan dalam grup (Intercompany — otomatis dieliminasi saat konsolidasi)</span>
            </label>
          </div>
        )}

        {/* 2. BANK ACCOUNTS */}
        {domain === 'bank_accounts' && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls}>Nama Rekening *</label>
              <input required value={baName} onChange={(e) => setBaName(e.target.value)} placeholder="Giro Operasional Utama IDR" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Nama Bank *</label>
              <input required value={baBank} onChange={(e) => setBaBank(e.target.value)} placeholder="Bank Mandiri / BCA / BNI / BRI" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Nomor Rekening (dienkripsi AES-256) *</label>
              <input required minLength={3} value={baNumber} onChange={(e) => setBaNumber(e.target.value)} placeholder="1240009812345" className={`${inputCls} font-mono`} />
            </div>
            <div>
              <label className={labelCls}>Nama Pemegang Rekening</label>
              <input value={baHolder} onChange={(e) => setBaHolder(e.target.value)} placeholder={targetCompany?.legalEntityName || 'PT ...'} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Tipe Rekening *</label>
              <select value={baType} onChange={(e) => setBaType(e.target.value as typeof baType)} className={inputCls}>
                <option value="OPERATING">Operasional (Operating)</option>
                <option value="TREASURY_POOL">Treasury Pool</option>
                <option value="ESCROW">Escrow / Penampungan</option>
                <option value="CASH_ON_HAND">Kas Tunai (Cash on Hand)</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Mata Uang *</label>
              <select value={baCurrency} onChange={(e) => setBaCurrency(e.target.value)} className={inputCls}>
                {CORE_CURRENCIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <div className="flex items-baseline justify-between mb-1">
                <label className="text-xs font-medium text-slate-700 dark:text-[#A6B1BF]">Saldo Awal *</label>
                <span className="font-mono tabular-nums text-[11px] text-slate-500">{formatMoneyPreview(baBalance, baCurrency)}</span>
              </div>
              <input required inputMode="decimal" value={baBalance} onChange={(e) => setBaBalance(e.target.value)} placeholder="0.00" className={numInputCls} />
            </div>
            <div>
              <label className={labelCls}>Tanggal Saldo Awal</label>
              <input type="date" value={baDate} onChange={(e) => setBaDate(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Dana Terbatas (Restricted)</label>
              <input inputMode="decimal" value={baRestricted} onChange={(e) => setBaRestricted(e.target.value)} className={numInputCls} />
            </div>
            <div>
              <label className={labelCls}>Dana Diblokir (Blocked)</label>
              <input inputMode="decimal" value={baBlocked} onChange={(e) => setBaBlocked(e.target.value)} className={numInputCls} />
            </div>
            <div>
              <label className={labelCls}>Minimum Saldo Operasional</label>
              <input inputMode="decimal" value={baMinOp} onChange={(e) => setBaMinOp(e.target.value)} className={numInputCls} />
            </div>
            <div>
              <label className={labelCls}>Cabang (Opsional)</label>
              <select value={baBranchId} onChange={(e) => setBaBranchId(e.target.value)} className={inputCls}>
                <option value="">— Kantor Pusat / Umum —</option>
                {companyBranches.map((b) => (
                  <option key={b.id} value={b.id}>{b.code} — {b.name}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className={labelCls}>Catatan / Keterangan</label>
              <input value={baDesc} onChange={(e) => setBaDesc(e.target.value)} placeholder="Peruntukan rekening atau nomor cabang bank" className={inputCls} />
            </div>
          </div>
        )}

        {/* 3. AR / AP */}
        {domain === 'ar_ap_items' && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setApType('AR')}
                className={`whitespace-nowrap rounded-lg border px-4 py-2 text-xs font-semibold transition-colors ${
                  apType === 'AR'
                    ? 'border-[#0891B2] bg-cyan-50 text-cyan-800 dark:border-[#28C7D9] dark:bg-cyan-950/40 dark:text-[#28C7D9]'
                    : 'border-[#DCE3EC] text-slate-600 dark:border-[#293544] dark:text-[#A6B1BF]'
                }`}
              >
                Piutang Pelanggan (AR)
              </button>
              <button
                type="button"
                onClick={() => setApType('AP')}
                className={`whitespace-nowrap rounded-lg border px-4 py-2 text-xs font-semibold transition-colors ${
                  apType === 'AP'
                    ? 'border-amber-500/70 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                    : 'border-[#DCE3EC] text-slate-600 dark:border-[#293544] dark:text-[#A6B1BF]'
                }`}
              >
                Utang Pemasok (AP)
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className={labelCls}>Nomor Faktur *</label>
                <input required value={apInvoice} onChange={(e) => setApInvoice(e.target.value)} placeholder={apType === 'AR' ? 'INV-AR-2026-001' : 'INV-AP-2026-001'} className={`${inputCls} font-mono`} />
              </div>
              <div>
                <label className={labelCls}>{apType === 'AR' ? 'Nama Pelanggan *' : 'Nama Pemasok *'}</label>
                <input required value={apCounterparty} onChange={(e) => setApCounterparty(e.target.value)} placeholder="PT Mitra Korporasi" className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Tanggal Faktur *</label>
                <input required type="date" value={apIssueDate} onChange={(e) => setApIssueDate(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Tanggal Jatuh Tempo *</label>
                <input required type="date" value={apDueDate} onChange={(e) => setApDueDate(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Mata Uang *</label>
                <select value={apCurrency} onChange={(e) => setApCurrency(e.target.value)} className={inputCls}>
                  {CORE_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <div className="flex items-baseline justify-between mb-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-[#A6B1BF]">Nominal Faktur *</label>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500">{formatMoneyPreview(apAmount, apCurrency)}</span>
                </div>
                <input required inputMode="decimal" value={apAmount} onChange={(e) => setApAmount(e.target.value)} placeholder="0.00" className={numInputCls} />
              </div>
              <div>
                <label className={labelCls}>Sudah Terbayar</label>
                <input
                  inputMode="decimal"
                  value={apPaid}
                  onChange={(e) => {
                    const v = e.target.value;
                    setApPaid(v);
                    const p = toNum(v);
                    const a = toNum(apAmount);
                    if (a > 0 && p >= a) setApStatus('PAID');
                    else if (p > 0) setApStatus('PARTIAL');
                  }}
                  className={numInputCls}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Risiko Kredit</label>
                  <select value={apRisk} onChange={(e) => setApRisk(e.target.value as typeof apRisk)} className={inputCls}>
                    <option value="LOW">LOW</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="HIGH">HIGH</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Status</label>
                  <select value={apStatus} onChange={(e) => setApStatus(e.target.value as typeof apStatus)} className={inputCls}>
                    <option value="OPEN">OPEN</option>
                    <option value="PARTIAL">PARTIAL</option>
                    <option value="PAID">PAID</option>
                    <option value="OVERDUE">OVERDUE</option>
                    <option value="DISPUTED">DISPUTED</option>
                  </select>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 4. TREASURY INSTRUMENTS */}
        {domain === 'treasury_instruments' && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls}>Jenis Instrumen *</label>
              <select value={trType} onChange={(e) => setTrType(e.target.value as typeof trType)} className={inputCls}>
                <option value="DEPOSIT">Deposito Berjangka (DEPOSIT)</option>
                <option value="INVESTMENT">Investasi / Pasar Uang (INVESTMENT)</option>
                <option value="LOAN">Pinjaman Bank (LOAN)</option>
                <option value="CREDIT_FACILITY">Fasilitas Kredit (CREDIT_FACILITY)</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Bank / Lembaga Mitra *</label>
              <input required value={trBank} onChange={(e) => setTrBank(e.target.value)} placeholder="Bank Mandiri / BCA / DBS" className={inputCls} />
            </div>
            <div className="sm:col-span-2">
              <label className={labelCls}>Nama Instrumen / Fasilitas *</label>
              <input required value={trName} onChange={(e) => setTrName(e.target.value)} placeholder="Deposito Berjangka 6 Bulan Mandiri #04" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Mata Uang *</label>
              <select value={trCurrency} onChange={(e) => setTrCurrency(e.target.value)} className={inputCls}>
                {CORE_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls}>Basis Hari (Day Count)</label>
              <select value={trDayCount} onChange={(e) => setTrDayCount(Number(e.target.value) as 360 | 365)} className={inputCls}>
                <option value={365}>Actual / 365</option>
                <option value={360}>Actual / 360</option>
              </select>
            </div>
            <div>
              <div className="flex items-baseline justify-between mb-1">
                <label className="text-xs font-medium text-slate-700 dark:text-[#A6B1BF]">Pokok / Plafon *</label>
                <span className="font-mono tabular-nums text-[11px] text-slate-500">{formatMoneyPreview(trPrincipal, trCurrency)}</span>
              </div>
              <input
                required
                inputMode="decimal"
                value={trPrincipal}
                onChange={(e) => {
                  setTrPrincipal(e.target.value);
                  if (!trOutstanding) setTrOutstanding(e.target.value);
                }}
                placeholder="0.00"
                className={numInputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Saldo Outstanding *</label>
              <input required inputMode="decimal" value={trOutstanding} onChange={(e) => setTrOutstanding(e.target.value)} placeholder="0.00" className={numInputCls} />
            </div>
            <div>
              <label className={labelCls}>Suku Bunga Tahunan (%) *</label>
              <input required inputMode="decimal" value={trRate} onChange={(e) => setTrRate(e.target.value)} placeholder="5.75" className={numInputCls} />
            </div>
            <div>
              <label className={labelCls}>Covenant Min DSCR (Opsional)</label>
              <input inputMode="decimal" value={trDscr} onChange={(e) => setTrDscr(e.target.value)} placeholder="Contoh: 1.25" className={numInputCls} />
            </div>
            <div>
              <label className={labelCls}>Tanggal Mulai *</label>
              <input required type="date" value={trStart} onChange={(e) => setTrStart(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Tanggal Jatuh Tempo *</label>
              <input required type="date" value={trMaturity} onChange={(e) => setTrMaturity(e.target.value)} className={inputCls} />
            </div>
          </div>
        )}

        {/* 5. BUDGETS */}
        {domain === 'budgets' && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls}>Periode Anggaran (YYYY-MM) *</label>
              <input required type="month" value={bgPeriod} onChange={(e) => setBgPeriod(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Sifat Akun *</label>
              <select value={bgNature} onChange={(e) => setBgNature(e.target.value as typeof bgNature)} className={inputCls}>
                <option value="REVENUE">Pendapatan (REVENUE)</option>
                <option value="EXPENSE">Beban Operasional (EXPENSE)</option>
                <option value="CAPEX">Belanja Modal (CAPEX)</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className={labelCls}>Nama Kategori / Pos Anggaran *</label>
              <input required value={bgCategory} onChange={(e) => setBgCategory(e.target.value)} placeholder="Contoh: Pendapatan Penjualan Domestik / Biaya Logistik" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Mata Uang *</label>
              <select value={bgCurrency} onChange={(e) => setBgCurrency(e.target.value)} className={inputCls}>
                {EXTENDED_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div />
            <div>
              <div className="flex items-baseline justify-between mb-1">
                <label className="text-xs font-medium text-slate-700 dark:text-[#A6B1BF]">Target Anggaran *</label>
                <span className="font-mono tabular-nums text-[11px] text-slate-500">{formatMoneyPreview(bgBudget, bgCurrency)}</span>
              </div>
              <input required inputMode="decimal" value={bgBudget} onChange={(e) => setBgBudget(e.target.value)} placeholder="0.00" className={numInputCls} />
            </div>
            <div>
              <div className="flex items-baseline justify-between mb-1">
                <label className="text-xs font-medium text-slate-700 dark:text-[#A6B1BF]">Realisasi Aktual *</label>
                <span className="font-mono tabular-nums text-[11px] text-slate-500">{formatMoneyPreview(bgActual, bgCurrency)}</span>
              </div>
              <input required inputMode="decimal" value={bgActual} onChange={(e) => setBgActual(e.target.value)} placeholder="0.00" className={numInputCls} />
            </div>
          </div>
        )}

        {/* 6. FINANCIAL STATEMENT INPUTS */}
        {domain === 'statement_inputs' && (
          <div className="space-y-5">
            {companyStatements.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE3EC] pb-3 dark:border-[#293544]">
                <span className="text-xs text-slate-600 dark:text-[#A6B1BF]">
                  Muat periode tersimpan untuk diperbarui (upsert otomatis):
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {companyStatements.slice(0, 6).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => loadStatementIntoForm(st)}
                      className={`whitespace-nowrap rounded-md border px-2.5 py-1 font-mono text-[11px] tabular-nums transition-colors ${
                        fsPeriod === st.periodCode
                          ? 'border-[#0891B2] bg-cyan-50 text-cyan-800 dark:border-[#28C7D9] dark:bg-cyan-950/40 dark:text-[#28C7D9]'
                          : 'border-[#DCE3EC] text-slate-700 hover:bg-slate-50 dark:border-[#293544] dark:text-[#A6B1BF] dark:hover:bg-[#1B2633]'
                      }`}
                    >
                      {st.periodCode}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className={labelCls}>Periode (YYYY-MM) *</label>
                <input required type="month" value={fsPeriod} onChange={(e) => setFsPeriod(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Mata Uang *</label>
                <select value={fsCurrency} onChange={(e) => setFsCurrency(e.target.value)} className={inputCls}>
                  {EXTENDED_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls}>Jumlah Hari Periode</label>
                <input required type="number" min={1} max={366} value={fsPeriodDays} onChange={(e) => setFsPeriodDays(e.target.value)} className={numInputCls} />
              </div>
            </div>

            <div className="space-y-2.5 border-t border-[#E8EDF4] pt-3 dark:border-[#1E2A38]">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-slate-900 dark:text-[#F4F7FB]">1. Laba Rugi (Income Statement)</h4>
                <button
                  type="button"
                  onClick={() => setFsNetIncome(fsCalculated.suggestedNet.toFixed(2))}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0891B2] hover:underline dark:text-[#28C7D9]"
                >
                  <Calculator className="h-3 w-3" /> Auto-hitung Laba Bersih
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div><label className={labelCls}>Pendapatan (Revenue)</label><input value={fsRevenue} onChange={(e) => setFsRevenue(e.target.value)} className={numInputCls} /></div>
                <div><label className={labelCls}>HPP (COGS)</label><input value={fsCogs} onChange={(e) => setFsCogs(e.target.value)} className={numInputCls} /></div>
                <div><label className={labelCls}>Beban Operasional (Opex)</label><input value={fsOpex} onChange={(e) => setFsOpex(e.target.value)} className={numInputCls} /></div>
                <div><label className={labelCls}>Depresiasi</label><input value={fsDep} onChange={(e) => setFsDep(e.target.value)} className={numInputCls} /></div>
                <div><label className={labelCls}>Amortisasi</label><input value={fsAmort} onChange={(e) => setFsAmort(e.target.value)} className={numInputCls} /></div>
                <div><label className={labelCls}>Beban Bunga</label><input value={fsInterest} onChange={(e) => setFsInterest(e.target.value)} className={numInputCls} /></div>
                <div><label className={labelCls}>Beban Pajak</label><input value={fsTax} onChange={(e) => setFsTax(e.target.value)} className={numInputCls} /></div>
                <div><label className={labelCls}>Laba Bersih (Net Income)</label><input value={fsNetIncome} onChange={(e) => setFsNetIncome(e.target.value)} className={numInputCls} /></div>
              </div>
            </div>

            <div className="space-y-2.5 border-t border-[#E8EDF4] pt-3 dark:border-[#1E2A38]">
              <h4 className="text-xs font-semibold text-slate-900 dark:text-[#F4F7FB]">2. Neraca & Modal Kerja (Balance Sheet)</h4>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div><label className={labelCls}>Aset Lancar</label><input value={fsCurAssets} onChange={(e) => setFsCurAssets(e.target.value)} className={numInputCls} /></div>
                <div><label className={labelCls}>Persediaan (Inventory)</label><input value={fsInventory} onChange={(e) => setFsInventory(e.target.value)} className={numInputCls} /></div>
                <div><label className={labelCls}>Biaya Dibayar Dimuka</label><input value={fsPrepaid} onChange={(e) => setFsPrepaid(e.target.value)} className={numInputCls} /></div>
                <div><label className={labelCls}>Piutang Usaha (AR)</label><input value={fsReceivables} onChange={(e) => setFsReceivables(e.target.value)} className={numInputCls} /></div>
                <div><label className={labelCls}>Utang Usaha (AP)</label><input value={fsPayables} onChange={(e) => setFsPayables(e.target.value)} className={numInputCls} /></div>
                <div><label className={labelCls}>Liabilitas Lancar</label><input value={fsCurLiab} onChange={(e) => setFsCurLiab(e.target.value)} className={numInputCls} /></div>
                <div><label className={labelCls}>Total Utang Berbunga</label><input value={fsTotalDebt} onChange={(e) => setFsTotalDebt(e.target.value)} className={numInputCls} /></div>
                <div><label className={labelCls}>Total Ekuitas</label><input value={fsTotalEquity} onChange={(e) => setFsTotalEquity(e.target.value)} className={numInputCls} /></div>
              </div>
            </div>

            <div className="space-y-2.5 border-t border-[#E8EDF4] pt-3 dark:border-[#1E2A38]">
              <h4 className="text-xs font-semibold text-slate-900 dark:text-[#F4F7FB]">3. Penyesuaian Arus Kas Tidak Langsung & Capex</h4>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div><label className={labelCls}>Beban Non-Kas</label><input value={fsNonCashExp} onChange={(e) => setFsNonCashExp(e.target.value)} className={numInputCls} /></div>
                <div><label className={labelCls}>Keuntungan Non-Kas</label><input value={fsNonCashGain} onChange={(e) => setFsNonCashGain(e.target.value)} className={numInputCls} /></div>
                <div><label className={labelCls}>Perubahan Modal Kerja (+/-)</label><input value={fsDeltaWc} onChange={(e) => setFsDeltaWc(e.target.value)} className={numInputCls} /></div>
                <div><label className={labelCls}>Belanja Modal (Capex)</label><input value={fsCapex} onChange={(e) => setFsCapex(e.target.value)} className={numInputCls} /></div>
              </div>
            </div>
          </div>
        )}

        {/* 7. EXCHANGE RATES */}
        {domain === 'exchange_rates' && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls}>Dari Mata Uang *</label>
              <select value={fxFrom} onChange={(e) => setFxFrom(e.target.value)} className={inputCls}>
                {CORE_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls}>Ke Mata Uang *</label>
              <select value={fxTo} onChange={(e) => setFxTo(e.target.value)} className={inputCls}>
                {CORE_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls}>Nilai Kurs (1 {fxFrom} = ? {fxTo}) *</label>
              <input required inputMode="decimal" value={fxRate} onChange={(e) => setFxRate(e.target.value)} placeholder="15925.00" className={numInputCls} />
            </div>
            <div>
              <label className={labelCls}>Tanggal Efektif *</label>
              <input required type="date" value={fxDate} onChange={(e) => setFxDate(e.target.value)} className={inputCls} />
            </div>
            <div className="sm:col-span-2">
              <label className={labelCls}>Sumber Referensi Kurs *</label>
              <input required value={fxSource} onChange={(e) => setFxSource(e.target.value)} placeholder="Bank Indonesia JISDOR / Bloomberg / Reuters" className={inputCls} />
            </div>
          </div>
        )}

        {/* 8. ORGANIZATION (Company / Branch / Department) */}
        {domain === 'organization' && (
          <div className="space-y-4">
            <div className="inline-flex items-center rounded-lg border border-[#DCE3EC] bg-[#F4F6F9] p-0.5 dark:border-[#293544] dark:bg-[#0B0F14]">
              {(
                [
                  ['company', 'Perusahaan Anak'],
                  ['branch', 'Cabang Operasional'],
                  ['department', 'Departemen / Cost Center'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setOrgSub(id)}
                  className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    orgSub === id
                      ? 'bg-white text-slate-900 dark:bg-[#1B2633] dark:text-[#F4F7FB]'
                      : 'text-slate-600 hover:text-slate-900 dark:text-[#A6B1BF] dark:hover:text-[#F4F7FB]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {orgSub === 'company' && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>Grup Korporasi *</label>
                  <select required value={coGroupId} onChange={(e) => setCoGroupId(e.target.value)} className={inputCls}>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>{g.name} ({g.code})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Kode Entitas (Singkat) *</label>
                  <input required minLength={2} maxLength={20} value={coCode} onChange={(e) => setCoCode(e.target.value.toUpperCase())} placeholder="PT-LOG01" className={`${inputCls} font-mono uppercase`} />
                </div>
                <div>
                  <label className={labelCls}>Nama Perusahaan *</label>
                  <input required minLength={2} value={coName} onChange={(e) => setCoName(e.target.value)} placeholder="Nusantara Logistik" className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Nama Badan Hukum Lengkap *</label>
                  <input required minLength={2} value={coLegal} onChange={(e) => setCoLegal(e.target.value)} placeholder="PT Nusantara Logistik Terpadu Tbk" className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Sektor Industri (19 Template) *</label>
                  <select value={coIndustry} onChange={(e) => setCoIndustry(e.target.value)} className={inputCls}>
                    {INDUSTRY_TEMPLATES.map((tpl) => (
                      <option key={tpl.code} value={tpl.code}>{tpl.name} — {tpl.sectorGroup}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Mata Uang Dasar *</label>
                  <select value={coCurrency} onChange={(e) => setCoCurrency(e.target.value)} className={inputCls}>
                    {CORE_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className={labelCls}>NPWP / Tax ID (Opsional)</label>
                  <input value={coTaxId} onChange={(e) => setCoTaxId(e.target.value)} placeholder="01.234.567.8-091.000" className={`${inputCls} font-mono`} />
                </div>
              </div>
            )}

            {orgSub === 'branch' && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>Kode Cabang *</label>
                  <input required minLength={2} maxLength={24} value={brCode} onChange={(e) => setBrCode(e.target.value.toUpperCase())} placeholder="SBY-OPS" className={`${inputCls} font-mono uppercase`} />
                </div>
                <div>
                  <label className={labelCls}>Kota / Wilayah</label>
                  <input value={brCity} onChange={(e) => setBrCity(e.target.value)} placeholder="Surabaya" className={inputCls} />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelCls}>Nama Cabang Operasional *</label>
                  <input required minLength={2} value={brName} onChange={(e) => setBrName(e.target.value)} placeholder="Cabang Operasional Jawa Timur" className={inputCls} />
                </div>
              </div>
            )}

            {orgSub === 'department' && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>Kode Cost Center *</label>
                  <input required minLength={2} maxLength={32} value={dpCode} onChange={(e) => setDpCode(e.target.value.toUpperCase())} placeholder="CC-TREAS" className={`${inputCls} font-mono uppercase`} />
                </div>
                <div>
                  <label className={labelCls}>Kode Profit Center (Opsional)</label>
                  <input value={dpProfitCenter} onChange={(e) => setDpProfitCenter(e.target.value.toUpperCase())} placeholder="PC-HQ" className={`${inputCls} font-mono uppercase`} />
                </div>
                <div>
                  <label className={labelCls}>Nama Departemen *</label>
                  <input required minLength={2} value={dpName} onChange={(e) => setDpName(e.target.value)} placeholder="Corporate Treasury & Cash" className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Cabang Terkait (Opsional)</label>
                  <select value={dpBranchId} onChange={(e) => setDpBranchId(e.target.value)} className={inputCls}>
                    <option value="">— Seluruh Perusahaan —</option>
                    {companyBranches.map((b) => (
                      <option key={b.id} value={b.id}>{b.code} — {b.name}</option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Submit Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#DCE3EC] pt-4 dark:border-[#293544]">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-[#A6B1BF]">
            <input
              type="checkbox"
              checked={keepAdding}
              onChange={(e) => setKeepAdding(e.target.checked)}
              className="rounded accent-[#0891B2] dark:accent-[#28C7D9]"
            />
            <span>Kosongkan form setelah simpan (input beruntun)</span>
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                if (domain === 'cash_transactions') {
                  setTxAmount(''); setTxDescription(''); setTxCounterparty(''); setTxRef('');
                } else if (domain === 'bank_accounts') {
                  setBaName(''); setBaNumber(''); setBaBalance(''); setBaDesc('');
                } else if (domain === 'ar_ap_items') {
                  setApInvoice(''); setApCounterparty(''); setApAmount(''); setApPaid('0');
                } else if (domain === 'treasury_instruments') {
                  setTrName(''); setTrPrincipal(''); setTrOutstanding(''); setTrDscr('');
                } else if (domain === 'budgets') {
                  setBgCategory(''); setBgBudget(''); setBgActual('0');
                } else if (domain === 'exchange_rates') {
                  setFxRate('');
                }
              }}
              className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-lg border border-[#DCE3EC] px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-[#293544] dark:text-[#A6B1BF] dark:hover:bg-[#1B2633]"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>
            <button
              type="submit"
              disabled={submitting || (requiresCompanyHere && !targetCompany) || (domain === 'cash_transactions' && txPeriodLocked)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-[#0891B2] px-5 py-2 text-xs font-semibold text-white hover:bg-[#0e7490] disabled:opacity-50 dark:bg-[#28C7D9] dark:text-[#0B0F14] dark:hover:bg-[#3ad3e4]"
            >
              <Save className="h-3.5 w-3.5" />
              {submitting ? 'Menyimpan...' : 'Simpan Data'}
            </button>
          </div>
        </div>
      </div>

      {/* RIGHT 4 COLS: LIVE IMPACT & PREVIEW PANEL (flat hairline border, zero card-in-card nesting) */}
      <aside className="space-y-4 border-t border-[#DCE3EC] pt-4 lg:col-span-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0 dark:border-[#293544]">
        <div>
          <h4 className="text-xs font-semibold text-slate-900 dark:text-[#F4F7FB]">
            Pratinjau & Dampak Real-Time
          </h4>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#8C9AB0]">
            Tekan Ctrl+Enter / Cmd+Enter untuk menyimpan cepat.
          </p>
        </div>

        <dl className="divide-y divide-[#E8EDF4] text-xs dark:divide-[#1E2A38]">
          <div className="flex items-center justify-between py-2">
            <dt className="text-slate-500 dark:text-[#A6B1BF]">Entitas Target</dt>
            <dd className="font-medium text-slate-900 dark:text-[#F4F7FB] truncate max-w-[180px]">
              {domain === 'exchange_rates'
                ? 'Seluruh Tenant (Grup)'
                : targetCompany
                  ? `${targetCompany.code} · ${targetCompany.name}`
                  : 'Belum dipilih'}
            </dd>
          </div>

          {domain === 'cash_transactions' && (
            <>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500 dark:text-[#A6B1BF]">Jenis & Aktivitas</dt>
                <dd className="font-medium text-slate-900 dark:text-[#F4F7FB]">
                  {txDirection === 'INFLOW' ? 'Kas Masuk' : 'Kas Keluar'} · {txCategory}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500 dark:text-[#A6B1BF]">Nominal</dt>
                <dd className={`font-mono tabular-nums font-semibold ${txDirection === 'INFLOW' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  {txDirection === 'INFLOW' ? '+' : '−'} {formatMoneyPreview(txAmount, txCurrency)}
                </dd>
              </div>
              {projectedBankBalance && selectedBank && (
                <>
                  <div className="flex items-center justify-between py-2">
                    <dt className="text-slate-500 dark:text-[#A6B1BF]">Saldo Bank Saat Ini</dt>
                    <dd className="font-mono tabular-nums text-slate-700 dark:text-[#F4F7FB]">
                      {formatMoneyPreview(String(projectedBankBalance.cur), selectedBank.currencyCode)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-2">
                    <dt className="text-slate-500 dark:text-[#A6B1BF]">Proyeksi Setelah Simpan</dt>
                    <dd className="font-mono tabular-nums font-semibold text-slate-900 dark:text-[#F4F7FB]">
                      {projectedBankBalance.changed
                        ? formatMoneyPreview(String(projectedBankBalance.next), selectedBank.currencyCode)
                        : 'Menunggu approval'}
                    </dd>
                  </div>
                </>
              )}
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500 dark:text-[#A6B1BF]">Status Periode {txPeriodCode}</dt>
                <dd className={`font-medium ${txPeriodLocked ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                  {txPeriodLocked ? 'Terkunci (LOCKED)' : 'Terbuka (OPEN)'}
                </dd>
              </div>
            </>
          )}

          {domain === 'bank_accounts' && (
            <>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500 dark:text-[#A6B1BF]">Saldo Awal</dt>
                <dd className="font-mono tabular-nums font-semibold text-slate-900 dark:text-[#F4F7FB]">
                  {formatMoneyPreview(baBalance || '0', baCurrency)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500 dark:text-[#A6B1BF]">Kas Tersedia (Unrestricted)</dt>
                <dd className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                  {formatMoneyPreview(
                    String(Math.max(0, toNum(baBalance) - toNum(baRestricted) - toNum(baBlocked))),
                    baCurrency
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500 dark:text-[#A6B1BF]">Keamanan Nomor</dt>
                <dd className="text-slate-700 dark:text-[#A6B1BF]">Terenkripsi & termasking</dd>
              </div>
            </>
          )}

          {domain === 'ar_ap_items' && (
            <>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500 dark:text-[#A6B1BF]">Sisa Tagihan</dt>
                <dd className="font-mono tabular-nums font-semibold text-slate-900 dark:text-[#F4F7FB]">
                  {formatMoneyPreview(String(Math.max(0, toNum(apAmount) - toNum(apPaid))), apCurrency)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500 dark:text-[#A6B1BF]">Termin Pembayaran</dt>
                <dd className="font-mono tabular-nums text-slate-700 dark:text-[#F4F7FB]">
                  {apIssueDate && apDueDate
                    ? `${Math.round((new Date(apDueDate).getTime() - new Date(apIssueDate).getTime()) / 86400000)} hari`
                    : '—'}
                </dd>
              </div>
            </>
          )}

          {domain === 'treasury_instruments' && (
            <>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500 dark:text-[#A6B1BF]">Estimasi Bunga / Tahun</dt>
                <dd className="font-mono tabular-nums font-semibold text-slate-900 dark:text-[#F4F7FB]">
                  {formatMoneyPreview(String((toNum(trOutstanding || trPrincipal) * toNum(trRate)) / 100), trCurrency)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500 dark:text-[#A6B1BF]">Estimasi Bunga / Bulan</dt>
                <dd className="font-mono tabular-nums text-slate-700 dark:text-[#F4F7FB]">
                  {formatMoneyPreview(String(((toNum(trOutstanding || trPrincipal) * toNum(trRate)) / 100) / 12), trCurrency)}
                </dd>
              </div>
            </>
          )}

          {domain === 'budgets' && (
            <>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500 dark:text-[#A6B1BF]">Varians (Aktual − Budget)</dt>
                <dd className="font-mono tabular-nums font-semibold text-slate-900 dark:text-[#F4F7FB]">
                  {formatMoneyPreview(String(toNum(bgActual) - toNum(bgBudget)), bgCurrency)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500 dark:text-[#A6B1BF]">Realisasi</dt>
                <dd className="font-mono tabular-nums text-slate-700 dark:text-[#F4F7FB]">
                  {toNum(bgBudget) > 0 ? `${((toNum(bgActual) / toNum(bgBudget)) * 100).toFixed(1)}%` : '—'}
                </dd>
              </div>
            </>
          )}

          {domain === 'statement_inputs' && (
            <>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500 dark:text-[#A6B1BF]">Laba Kotor</dt>
                <dd className="font-mono tabular-nums text-slate-900 dark:text-[#F4F7FB]">
                  {formatMoneyPreview(String(fsCalculated.grossProfit), fsCurrency)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500 dark:text-[#A6B1BF]">EBITDA</dt>
                <dd className="font-mono tabular-nums text-slate-900 dark:text-[#F4F7FB]">
                  {formatMoneyPreview(String(fsCalculated.ebitda), fsCurrency)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500 dark:text-[#A6B1BF]">Indirect OCF</dt>
                <dd className="font-mono tabular-nums text-slate-900 dark:text-[#F4F7FB]">
                  {formatMoneyPreview(String(fsCalculated.indirectOcf), fsCurrency)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500 dark:text-[#A6B1BF]">Gross / Net Margin</dt>
                <dd className="font-mono tabular-nums text-slate-700 dark:text-[#F4F7FB]">
                  {fsCalculated.grossMarginPct !== null ? `${fsCalculated.grossMarginPct.toFixed(1)}%` : '—'} /{' '}
                  {fsCalculated.netMarginPct !== null ? `${fsCalculated.netMarginPct.toFixed(1)}%` : '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500 dark:text-[#A6B1BF]">Current / Quick Ratio</dt>
                <dd className="font-mono tabular-nums text-slate-700 dark:text-[#F4F7FB]">
                  {fsCalculated.currentRatio !== null ? `${fsCalculated.currentRatio.toFixed(2)}x` : '—'} /{' '}
                  {fsCalculated.quickRatio !== null ? `${fsCalculated.quickRatio.toFixed(2)}x` : '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500 dark:text-[#A6B1BF]">Debt to Equity (DER)</dt>
                <dd className="font-mono tabular-nums text-slate-700 dark:text-[#F4F7FB]">
                  {fsCalculated.debtToEquity !== null ? `${fsCalculated.debtToEquity.toFixed(2)}x` : '—'}
                </dd>
              </div>
            </>
          )}

          {domain === 'exchange_rates' && (
            <>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500 dark:text-[#A6B1BF]">Konversi Contoh</dt>
                <dd className="font-mono tabular-nums text-slate-900 dark:text-[#F4F7FB]">
                  {toNum(fxRate) > 0
                    ? `1.000 ${fxFrom} = ${formatMoneyPreview(String(1000 * toNum(fxRate)), fxTo)}`
                    : '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500 dark:text-[#A6B1BF]">Kurs Balik ({fxTo}/{fxFrom})</dt>
                <dd className="font-mono tabular-nums text-slate-700 dark:text-[#F4F7FB]">
                  {toNum(fxRate) > 0 ? (1 / toNum(fxRate)).toFixed(6) : '—'}
                </dd>
              </div>
            </>
          )}

          {domain === 'organization' && (
            <>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500 dark:text-[#A6B1BF]">Total Perusahaan Aktif</dt>
                <dd className="font-mono tabular-nums text-slate-900 dark:text-[#F4F7FB]">{companies.length}</dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500 dark:text-[#A6B1BF]">Cabang pada Entitas</dt>
                <dd className="font-mono tabular-nums text-slate-900 dark:text-[#F4F7FB]">{companyBranches.length}</dd>
              </div>
            </>
          )}
        </dl>

        <div className="flex items-start gap-2 pt-2 text-[11px] leading-relaxed text-slate-500 dark:text-[#8C9AB0]">
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0891B2] dark:text-[#28C7D9]" />
          <span>
            Setiap penyimpanan tercatat di audit trail enterprise dan langsung menyinkronkan 14 dashboard analitik.
          </span>
        </div>
      </aside>
    </form>
  );
};

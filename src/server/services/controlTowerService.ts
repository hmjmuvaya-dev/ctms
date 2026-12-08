import crypto from 'crypto';
import Decimal from 'decimal.js';
import { DatabaseSync } from 'node:sqlite';
import { GoogleGenAI } from '@google/genai';
import { convertAmount } from '../../lib/financial-engine/calculations';
import { d, formatCurrencyDisplay, toMoneyString } from '../../lib/financial-engine/decimalUtils';
import { sanitizePromptInput } from '../../lib/financial-engine/phase3Engine';
import { CurrencyCode } from '../../types/ctms';
import { getAiServiceStatus, GEMINI_MODEL_ID } from './aiAnalystService';

export type ExceptionStatus =
  | 'DETECTED'
  | 'CLASSIFIED'
  | 'ASSIGNED'
  | 'UNDER_REVIEW'
  | 'RESOLVED'
  | 'VERIFIED'
  | 'CLOSED';

export type ExceptionCategory =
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

export type ExceptionSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export const EXCEPTION_STAGES: ExceptionStatus[] = [
  'DETECTED',
  'CLASSIFIED',
  'ASSIGNED',
  'UNDER_REVIEW',
  'RESOLVED',
  'VERIFIED',
  'CLOSED',
];

/**
 * Strict 7-stage unified exception lifecycle:
 * DETECTED -> CLASSIFIED -> ASSIGNED -> UNDER_REVIEW -> RESOLVED -> VERIFIED -> CLOSED
 * Allows returning to UNDER_REVIEW from RESOLVED/VERIFIED if verification finds incomplete evidence.
 */
export const EXCEPTION_ALLOWED_TRANSITIONS: Record<ExceptionStatus, ExceptionStatus[]> = {
  DETECTED: ['CLASSIFIED'],
  CLASSIFIED: ['ASSIGNED'],
  ASSIGNED: ['UNDER_REVIEW'],
  UNDER_REVIEW: ['RESOLVED', 'ASSIGNED'],
  RESOLVED: ['VERIFIED', 'UNDER_REVIEW'],
  VERIFIED: ['CLOSED', 'UNDER_REVIEW'],
  CLOSED: [],
};

export interface AnomalySignal {
  id: string;
  fingerprint: string;
  ruleCode:
    | 'DUPLICATE_TX_PATTERN'
    | 'AMOUNT_OUTLIER_ZSCORE'
    | 'WEEKEND_HIGH_VALUE'
    | 'RECON_UNMATCHED_VARIANCE'
    | 'DUPLICATE_VENDOR_INVOICE'
    | 'MISSING_TX_REFERENCE';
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

const ANOMALY_DISCLAIMER =
  'Sinyal anomali statistik untuk tinjauan manusia — bukan indikasi kecurangan otomatis.';

function buildInClause(ids: string[]): { sql: string; params: string[] } {
  if (ids.length === 0) return { sql: '(NULL)', params: [] };
  return { sql: `(${ids.map(() => '?').join(',')})`, params: ids };
}

function loadRates(db: DatabaseSync, tenantId: string) {
  return db
    .prepare(
      `SELECT id, tenant_id as tenantId, from_currency as fromCurrency, to_currency as toCurrency,
              rate, effective_date as effectiveDate, source, created_at as createdAt
       FROM exchange_rates
       WHERE tenant_id = ?
       ORDER BY effective_date DESC`
    )
    .all(tenantId) as Array<{
    id: string;
    tenantId: string;
    fromCurrency: CurrencyCode;
    toCurrency: CurrencyCode;
    rate: string;
    effectiveDate: string;
    source: string;
    createdAt: string;
  }>;
}

function makeConverter(db: DatabaseSync, tenantId: string, reportingCurrency: CurrencyCode) {
  const rates = loadRates(db, tenantId);
  return (amount: unknown, fromCur: unknown): Decimal => {
    const src = String(fromCur || 'IDR').toUpperCase() as CurrencyCode;
    const raw = d(amount === null || amount === undefined || amount === '' ? '0' : String(amount));
    if (src === reportingCurrency || raw.isZero()) return raw;
    try {
      return convertAmount(raw, src, reportingCurrency, rates);
    } catch {
      return raw;
    }
  };
}

function loadCompanyMap(db: DatabaseSync, tenantId: string): Map<string, string> {
  const rows = db
    .prepare(`SELECT id, name FROM companies WHERE tenant_id = ?`)
    .all(tenantId) as Array<{ id: string; name: string }>;
  return new Map(rows.map((r) => [r.id, r.name]));
}

export function getControlTowerOverview(
  db: DatabaseSync,
  tenantId: string,
  companyIds: string[],
  reportingCurrency: CurrencyCode
) {
  const toRep = makeConverter(db, tenantId, reportingCurrency);
  const { sql: inSql, params: inParams } = buildInClause(companyIds);
  const todayIso = new Date().toISOString().slice(0, 10);

  // 1. Cash Monitoring
  const bankRows = db
    .prepare(
      `SELECT id, company_id, account_name, bank_name, currency_code, balance_decimal,
              restricted_decimal, blocked_decimal, minimum_operating_decimal, status
       FROM bank_accounts
       WHERE tenant_id = ? AND company_id IN ${inSql}`
    )
    .all(tenantId, ...inParams) as Array<Record<string, unknown>>;

  let totalCash = new Decimal(0);
  let restrictedCash = new Decimal(0);
  let minRequired = new Decimal(0);
  let negativeAccounts = 0;
  let belowMinAccounts = 0;
  const entityCashMap = new Map<string, Decimal>();

  for (const b of bankRows) {
    const bal = toRep(b.balance_decimal, b.currency_code);
    const restr = toRep(b.restricted_decimal, b.currency_code).plus(toRep(b.blocked_decimal, b.currency_code));
    const minOp = toRep(b.minimum_operating_decimal, b.currency_code);
    totalCash = totalCash.plus(bal);
    restrictedCash = restrictedCash.plus(restr);
    minRequired = minRequired.plus(minOp);
    if (bal.isNegative()) negativeAccounts += 1;
    if (minOp.gt(0) && bal.minus(restr).lt(minOp)) belowMinAccounts += 1;
    const cid = String(b.company_id);
    entityCashMap.set(cid, (entityCashMap.get(cid) ?? new Decimal(0)).plus(bal));
  }
  const availableCash = totalCash.minus(restrictedCash);

  // 2. Payment Monitoring (AP + vendor_invoices + draft outflows)
  const apLegacy = db
    .prepare(
      `SELECT currency_code, amount_decimal, paid_decimal, due_date, status
       FROM ar_ap_items
       WHERE tenant_id = ? AND company_id IN ${inSql} AND ledger_type = 'AP' AND status != 'PAID'`
    )
    .all(tenantId, ...inParams) as Array<Record<string, unknown>>;

  const vendorInvs = db
    .prepare(
      `SELECT currency_code, outstanding_decimal, due_date, payment_status
       FROM vendor_invoices
       WHERE tenant_id = ? AND company_id IN ${inSql} AND COALESCE(payment_status, 'OPEN') != 'PAID'`
    )
    .all(tenantId, ...inParams) as Array<Record<string, unknown>>;

  let apTotal = new Decimal(0);
  let apOverdue = new Decimal(0);
  let apOverdueCount = 0;
  for (const r of vendorInvs.length > 0 ? vendorInvs : apLegacy) {
    const rem =
      vendorInvs.length > 0
        ? toRep(r.outstanding_decimal, r.currency_code)
        : toRep(d(String(r.amount_decimal ?? '0')).minus(d(String(r.paid_decimal ?? '0'))), r.currency_code);
    if (rem.lte(0)) continue;
    apTotal = apTotal.plus(rem);
    if (String(r.due_date || '') < todayIso) {
      apOverdue = apOverdue.plus(rem);
      apOverdueCount += 1;
    }
  }
  const pendingOutflowRow = db
    .prepare(
      `SELECT COUNT(*) as c FROM cash_transactions
       WHERE tenant_id = ? AND company_id IN ${inSql} AND direction = 'OUTFLOW' AND status IN ('DRAFT','SUBMITTED')`
    )
    .get(tenantId, ...inParams) as { c?: number };

  // 3. Collection Monitoring (AR + customer_invoices)
  const arLegacy = db
    .prepare(
      `SELECT currency_code, amount_decimal, paid_decimal, due_date, status
       FROM ar_ap_items
       WHERE tenant_id = ? AND company_id IN ${inSql} AND ledger_type = 'AR' AND status != 'PAID'`
    )
    .all(tenantId, ...inParams) as Array<Record<string, unknown>>;

  const custInvs = db
    .prepare(
      `SELECT currency_code, outstanding_decimal, due_date, status
       FROM customer_invoices
       WHERE tenant_id = ? AND company_id IN ${inSql} AND COALESCE(status, 'OPEN') != 'PAID'`
    )
    .all(tenantId, ...inParams) as Array<Record<string, unknown>>;

  let arTotal = new Decimal(0);
  let arOverdue = new Decimal(0);
  let arOverdueCount = 0;
  for (const r of custInvs.length > 0 ? custInvs : arLegacy) {
    const rem =
      custInvs.length > 0
        ? toRep(r.outstanding_decimal, r.currency_code)
        : toRep(d(String(r.amount_decimal ?? '0')).minus(d(String(r.paid_decimal ?? '0'))), r.currency_code);
    if (rem.lte(0)) continue;
    arTotal = arTotal.plus(rem);
    if (String(r.due_date || '') < todayIso) {
      arOverdue = arOverdue.plus(rem);
      arOverdueCount += 1;
    }
  }

  // 4. Reconciliation Monitoring
  const reconRows = db
    .prepare(
      `SELECT status, unmatched_count, matched_count, reconciled_difference, currency_code
       FROM bank_reconciliations
       WHERE tenant_id = ? AND company_id IN ${inSql}`
    )
    .all(tenantId, ...inParams) as Array<Record<string, unknown>>;

  let reconPending = 0;
  let reconUnmatched = 0;
  let reconMatched = 0;
  let reconAbsDiff = new Decimal(0);
  for (const r of reconRows) {
    if (!['APPROVED', 'LOCKED'].includes(String(r.status || ''))) reconPending += 1;
    reconUnmatched += Number(r.unmatched_count || 0);
    reconMatched += Number(r.matched_count || 0);
    reconAbsDiff = reconAbsDiff.plus(toRep(r.reconciled_difference, r.currency_code).abs());
  }

  // 5. Approval Monitoring
  const apprRows = db
    .prepare(
      `SELECT status, due_date, amount_decimal, currency_code
       FROM enterprise_approval_workflows
       WHERE tenant_id = ? AND (company_id IS NULL OR company_id IN ${inSql})`
    )
    .all(tenantId, ...inParams) as Array<Record<string, unknown>>;

  let apprPending = 0;
  let apprOverdue = 0;
  let apprPendingAmt = new Decimal(0);
  for (const a of apprRows) {
    if (['PENDING', 'IN_REVIEW', 'SUBMITTED'].includes(String(a.status || ''))) {
      apprPending += 1;
      apprPendingAmt = apprPendingAmt.plus(toRep(a.amount_decimal, a.currency_code));
      if (a.due_date && String(a.due_date) < todayIso) apprOverdue += 1;
    }
  }
  const activeDelegations = Number(
    (
      db
        .prepare(
          `SELECT COUNT(*) as c FROM approval_delegations
           WHERE tenant_id = ? AND is_active = 1 AND valid_from <= ? AND valid_to >= ?`
        )
        .get(tenantId, todayIso, todayIso) as { c?: number }
    )?.c ?? 0
  );

  // 6. Liquidity Monitoring
  const liqAlerts = db
    .prepare(
      `SELECT severity, status, shortfall_decimal
       FROM liquidity_alerts
       WHERE tenant_id = ? AND (company_id IS NULL OR company_id IN ${inSql}) AND status IN ('OPEN','ACKNOWLEDGED')`
    )
    .all(tenantId, ...inParams) as Array<Record<string, unknown>>;
  const liqCritical = liqAlerts.filter((a) => ['HIGH', 'CRITICAL'].includes(String(a.severity))).length;
  const liquidityBufferGap = availableCash.minus(minRequired);

  // 7. Financial Exception Center (7-stage counts)
  const excRows = db
    .prepare(
      `SELECT status, severity, due_date
       FROM financial_exceptions
       WHERE tenant_id = ? AND (company_id IS NULL OR company_id IN ${inSql})`
    )
    .all(tenantId, ...inParams) as Array<{ status: ExceptionStatus; severity: ExceptionSeverity; due_date: string | null }>;

  const stageCounts: Record<ExceptionStatus, number> = {
    DETECTED: 0,
    CLASSIFIED: 0,
    ASSIGNED: 0,
    UNDER_REVIEW: 0,
    RESOLVED: 0,
    VERIFIED: 0,
    CLOSED: 0,
  };
  let excOpen = 0;
  let excCriticalOpen = 0;
  let excOverdue = 0;
  for (const e of excRows) {
    if (e.status in stageCounts) stageCounts[e.status] += 1;
    if (e.status !== 'CLOSED') {
      excOpen += 1;
      if (['HIGH', 'CRITICAL'].includes(e.severity)) excCriticalOpen += 1;
      if (e.due_date && e.due_date < todayIso) excOverdue += 1;
    }
  }

  // 8. Compliance Monitoring (covenants & locked periods)
  const covRows = db
    .prepare(
      `SELECT status FROM debt_covenants WHERE tenant_id = ? AND company_id IN ${inSql}`
    )
    .all(tenantId, ...inParams) as Array<{ status: string }>;
  const covAtRisk = covRows.filter((c) => ['WARNING', 'BREACHED', 'AT_RISK'].includes(String(c.status || '').toUpperCase())).length;
  const lockedPeriods = Number(
    (
      db
        .prepare(`SELECT COUNT(*) as c FROM fiscal_periods WHERE tenant_id = ? AND status = 'LOCKED'`)
        .get(tenantId) as { c?: number }
    )?.c ?? 0
  );

  // 9. Audit Monitoring
  const totalAuditLogs = Number(
    (db.prepare(`SELECT COUNT(*) as c FROM audit_logs WHERE tenant_id = ?`).get(tenantId) as { c?: number })?.c ?? 0
  );
  const recentAudit24h = Number(
    (
      db
        .prepare(`SELECT COUNT(*) as c FROM audit_logs WHERE tenant_id = ? AND created_at >= datetime('now', '-1 day')`)
        .get(tenantId) as { c?: number }
    )?.c ?? 0
  );
  const appendOnlyTriggers = Number(
    (
      db
        .prepare(
          `SELECT COUNT(*) as c FROM sqlite_master WHERE type = 'trigger' AND (name LIKE '%audit%' OR name LIKE '%no_update%' OR name LIKE '%no_delete%')`
        )
        .get() as { c?: number }
    )?.c ?? 0
  );

  // 10. Data Quality Monitoring
  const txQuality = db
    .prepare(
      `SELECT
         COUNT(*) as total_tx,
         SUM(CASE WHEN TRIM(COALESCE(reference_number, '')) = '' THEN 1 ELSE 0 END) as missing_ref,
         SUM(CASE WHEN TRIM(COALESCE(counterparty, '')) = '' THEN 1 ELSE 0 END) as missing_cp
       FROM cash_transactions
       WHERE tenant_id = ? AND company_id IN ${inSql}`
    )
    .get(tenantId, ...inParams) as { total_tx?: number; missing_ref?: number; missing_cp?: number };

  const totalTx = Number(txQuality?.total_tx || 0);
  const missingRef = Number(txQuality?.missing_ref || 0);
  const missingCp = Number(txQuality?.missing_cp || 0);
  const latestRateRow = db
    .prepare(`SELECT MAX(effective_date) as latest FROM exchange_rates WHERE tenant_id = ?`)
    .get(tenantId) as { latest?: string | null };
  const completenessPct =
    totalTx === 0
      ? 100
      : Math.max(0, Math.round(((totalTx * 2 - missingRef - missingCp) / (totalTx * 2)) * 1000) / 10);

  const panels = [
    {
      id: 'cash',
      title: '1. Cash Monitoring',
      status: negativeAccounts > 0 ? 'CRITICAL' : belowMinAccounts > 0 ? 'WARNING' : 'HEALTHY',
      primaryLabel: 'Kas Tersedia',
      primaryValue: formatCurrencyDisplay(availableCash, reportingCurrency),
      secondaryText: `${bankRows.length} rekening · Total ${formatCurrencyDisplay(totalCash, reportingCurrency)} · ${belowMinAccounts} di bawah batas min`,
      targetTab: 'cash-position',
    },
    {
      id: 'payment',
      title: '2. Payment Monitoring',
      status: apOverdueCount > 0 ? 'WARNING' : 'HEALTHY',
      primaryLabel: 'AP Terbuka',
      primaryValue: formatCurrencyDisplay(apTotal, reportingCurrency),
      secondaryText: `${apOverdueCount} lewat jatuh tempo (${formatCurrencyDisplay(apOverdue, reportingCurrency)}) · ${Number(pendingOutflowRow?.c || 0)} outflow belum posting`,
      targetTab: 'wc-ops',
    },
    {
      id: 'collection',
      title: '3. Collection Monitoring',
      status: arOverdueCount > 0 ? 'WARNING' : 'HEALTHY',
      primaryLabel: 'AR Terbuka',
      primaryValue: formatCurrencyDisplay(arTotal, reportingCurrency),
      secondaryText: `${arOverdueCount} piutang overdue (${formatCurrencyDisplay(arOverdue, reportingCurrency)})`,
      targetTab: 'wc-ops',
    },
    {
      id: 'reconciliation',
      title: '4. Reconciliation Monitoring',
      status: reconUnmatched > 0 || reconAbsDiff.gt(0) ? 'WARNING' : 'HEALTHY',
      primaryLabel: 'Item Unmatched',
      primaryValue: `${reconUnmatched.toLocaleString('id-ID')} item`,
      secondaryText: `${reconPending} rekon terbuka · ${reconMatched.toLocaleString('id-ID')} cocok · Selisih ${formatCurrencyDisplay(reconAbsDiff, reportingCurrency)}`,
      targetTab: 'cash',
    },
    {
      id: 'approval',
      title: '5. Approval Monitoring',
      status: apprOverdue > 0 ? 'CRITICAL' : apprPending > 0 ? 'WARNING' : 'HEALTHY',
      primaryLabel: 'Antrean Pending',
      primaryValue: `${apprPending} pengajuan`,
      secondaryText: `Nilai ${formatCurrencyDisplay(apprPendingAmt, reportingCurrency)} · ${apprOverdue} lewat SLA · ${activeDelegations} delegasi aktif`,
      targetTab: 'approval',
    },
    {
      id: 'liquidity',
      title: '6. Liquidity Monitoring',
      status: liquidityBufferGap.isNegative() || liqCritical > 0 ? 'CRITICAL' : liqAlerts.length > 0 ? 'WARNING' : 'HEALTHY',
      primaryLabel: 'Selisih Buffer',
      primaryValue: formatCurrencyDisplay(liquidityBufferGap, reportingCurrency),
      secondaryText: `${liqAlerts.length} alert likuiditas aktif · Min buffer ${formatCurrencyDisplay(minRequired, reportingCurrency)}`,
      targetTab: 'treasury',
    },
    {
      id: 'exceptions',
      title: '7. Financial Exception Center',
      status: excCriticalOpen > 0 ? 'CRITICAL' : excOpen > 0 ? 'WARNING' : 'HEALTHY',
      primaryLabel: 'Exception Terbuka',
      primaryValue: `${excOpen} kasus`,
      secondaryText: `${excCriticalOpen} high/critical · ${excOverdue} lewat tenggat · ${stageCounts.CLOSED} ditutup`,
      targetTab: 'control-tower',
    },
    {
      id: 'compliance',
      title: '8. Compliance Monitoring',
      status: covAtRisk > 0 ? 'WARNING' : 'HEALTHY',
      primaryLabel: 'Covenant Dipantau',
      primaryValue: `${covRows.length} aturan`,
      secondaryText: `${covAtRisk} warning/breach · ${lockedPeriods} periode fiskal terkunci`,
      targetTab: 'risk',
    },
    {
      id: 'audit',
      title: '9. Audit Monitoring',
      status: appendOnlyTriggers >= 4 ? 'HEALTHY' : 'WARNING',
      primaryLabel: 'Total Jejak Audit',
      primaryValue: `${totalAuditLogs.toLocaleString('id-ID')} log`,
      secondaryText: `${recentAudit24h.toLocaleString('id-ID')} event 24 jam · ${appendOnlyTriggers} trigger append-only aktif`,
      targetTab: 'governance',
    },
    {
      id: 'data-quality',
      title: '10. Data Quality Monitoring',
      status: completenessPct < 85 ? 'WARNING' : 'HEALTHY',
      primaryLabel: 'Kelengkapan Data',
      primaryValue: `${completenessPct.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`,
      secondaryText: `${missingRef} tanpa ref · ${missingCp} tanpa counterparty · Kurs terbaru ${latestRateRow?.latest || 'N/A'}`,
      targetTab: 'data-input',
    },
  ];

  return {
    asOf: new Date().toISOString(),
    reportingCurrency,
    entityCount: companyIds.length,
    panels,
    stageCounts,
    totals: {
      totalCashDecimal: toMoneyString(totalCash),
      availableCashDecimal: toMoneyString(availableCash),
      restrictedCashDecimal: toMoneyString(restrictedCash),
      apOpenDecimal: toMoneyString(apTotal),
      apOverdueDecimal: toMoneyString(apOverdue),
      arOpenDecimal: toMoneyString(arTotal),
      arOverdueDecimal: toMoneyString(arOverdue),
      openExceptions: excOpen,
      pendingApprovals: apprPending,
      unmatchedReconItems: reconUnmatched,
    },
    aiStatus: getAiServiceStatus(),
  };
}

export function scanAndDetectAnomalies(
  db: DatabaseSync,
  tenantId: string,
  companyIds: string[]
): AnomalySignal[] {
  const { sql: inSql, params: inParams } = buildInClause(companyIds);
  const compMap = loadCompanyMap(db, tenantId);
  const existingFps = new Set(
    (
      db
        .prepare(`SELECT fingerprint FROM financial_exceptions WHERE tenant_id = ? AND fingerprint IS NOT NULL AND status != 'CLOSED'`)
        .all(tenantId) as Array<{ fingerprint: string }>
    ).map((r) => r.fingerprint)
  );

  const signals: AnomalySignal[] = [];

  const txs = db
    .prepare(
      `SELECT id, company_id, transaction_number, direction, description, counterparty,
              reference_number, currency_code, amount_decimal, transaction_date, status
       FROM cash_transactions
       WHERE tenant_id = ? AND company_id IN ${inSql} AND status != 'REVERSED' AND COALESCE(is_internal_transfer, 0) = 0
       ORDER BY transaction_date DESC
       LIMIT 1000`
    )
    .all(tenantId, ...inParams) as Array<Record<string, unknown>>;

  // 1. Potential duplicate transactions (same company, direction, amount, counterparty within 3 days)
  const seenBuckets = new Map<string, Array<Record<string, unknown>>>();
  for (const tx of txs) {
    const cp = String(tx.counterparty || '').trim().toLowerCase();
    const amt = d(String(tx.amount_decimal || '0')).abs().toFixed(2);
    if (!cp || amt === '0.00') continue;
    const key = `${String(tx.company_id)}|${String(tx.direction)}|${String(tx.currency_code)}|${amt}|${cp}`;
    const list = seenBuckets.get(key) ?? [];
    for (const prev of list) {
      const d1 = new Date(String(tx.transaction_date)).getTime();
      const d2 = new Date(String(prev.transaction_date)).getTime();
      const diffDays = Number.isFinite(d1) && Number.isFinite(d2) ? Math.abs(d1 - d2) / 86_400_000 : 99;
      if (diffDays <= 3) {
        const pairIds = [String(tx.id), String(prev.id)].sort();
        const fp = `DUP_TX:${pairIds[0]}:${pairIds[1]}`;
        if (!signals.some((s) => s.fingerprint === fp)) {
          const cur = String(tx.currency_code || 'IDR');
          signals.push({
            id: crypto.createHash('sha1').update(fp).digest('hex').slice(0, 16),
            fingerprint: fp,
            ruleCode: 'DUPLICATE_TX_PATTERN',
            title: `Pola Transaksi Serupa: ${String(tx.counterparty)}`,
            explanation: `Dua transaksi ${String(tx.direction)} dengan nominal identik ${formatCurrencyDisplay(amt, cur)} untuk ${String(tx.counterparty)} tercatat dalam rentang ${Math.round(diffDays)} hari (${String(prev.transaction_date)} & ${String(tx.transaction_date)}).`,
            signalMetric: `Selisih ${Math.round(diffDays)} hari · Nominal identik`,
            severity: 'HIGH',
            category: 'ANOMALY',
            companyId: String(tx.company_id),
            companyName: compMap.get(String(tx.company_id)) ?? 'Entitas',
            amountDecimal: amt,
            currencyCode: cur,
            sourceEntity: 'cash_transactions',
            sourceRecordId: String(tx.id),
            detectedDate: String(tx.transaction_date || ''),
            disclaimer: ANOMALY_DISCLAIMER,
            alreadyEscalated: existingFps.has(fp),
          });
        }
      }
    }
    list.push(tx);
    seenBuckets.set(key, list);
  }

  // 2. Statistical amount outliers (z-score >= 2.2 within same direction & currency, min 6 samples)
  const statGroups = new Map<string, Array<Record<string, unknown>>>();
  for (const tx of txs) {
    const gKey = `${String(tx.direction)}|${String(tx.currency_code)}`;
    const arr = statGroups.get(gKey) ?? [];
    arr.push(tx);
    statGroups.set(gKey, arr);
  }
  for (const [, list] of statGroups) {
    if (list.length < 6) continue;
    const vals = list.map((t) => Math.abs(Number(t.amount_decimal || 0)));
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    const variance = vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length;
    const std = Math.sqrt(variance);
    if (std <= 0) continue;

    for (let i = 0; i < list.length; i += 1) {
      const z = (vals[i] - mean) / std;
      if (z >= 2.2) {
        const tx = list[i];
        const cur = String(tx.currency_code || 'IDR');
        const fp = `OUTLIER_TX:${String(tx.id)}`;
        signals.push({
          id: crypto.createHash('sha1').update(fp).digest('hex').slice(0, 16),
          fingerprint: fp,
          ruleCode: 'AMOUNT_OUTLIER_ZSCORE',
          title: `Nominal Outlier (${z.toLocaleString('id-ID', { maximumFractionDigits: 1 })}σ): ${String(tx.transaction_number || tx.description)}`,
          explanation: `Nominal ${formatCurrencyDisplay(vals[i], cur)} berada ${z.toLocaleString('id-ID', { maximumFractionDigits: 2 })} standar deviasi di atas rata-rata grup ${String(tx.direction)} ${cur} (${formatCurrencyDisplay(mean, cur)}, n=${list.length}).`,
          signalMetric: `Z-score ${z.toLocaleString('id-ID', { maximumFractionDigits: 2 })}σ (n=${list.length})`,
          severity: z >= 3.2 ? 'HIGH' : 'MEDIUM',
          category: 'ANOMALY',
          companyId: String(tx.company_id),
          companyName: compMap.get(String(tx.company_id)) ?? 'Entitas',
          amountDecimal: d(String(tx.amount_decimal || '0')).abs().toFixed(2),
          currencyCode: cur,
          sourceEntity: 'cash_transactions',
          sourceRecordId: String(tx.id),
          detectedDate: String(tx.transaction_date || ''),
          disclaimer: ANOMALY_DISCLAIMER,
          alreadyEscalated: existingFps.has(fp),
        });
      }
    }
  }

  // 3. Weekend high-value transactions (>= 500jt IDR or >= 50k FX)
  for (const tx of txs) {
    const dt = new Date(`${String(tx.transaction_date)}T00:00:00Z`);
    if (Number.isNaN(dt.getTime())) continue;
    const day = dt.getUTCDay();
    if (day !== 0 && day !== 6) continue;
    const cur = String(tx.currency_code || 'IDR');
    const amt = Math.abs(Number(tx.amount_decimal || 0));
    const threshold = cur === 'IDR' ? 500_000_000 : cur === 'JPY' ? 5_000_000 : 50_000;
    if (amt < threshold) continue;
    const fp = `WEEKEND_TX:${String(tx.id)}`;
    signals.push({
      id: crypto.createHash('sha1').update(fp).digest('hex').slice(0, 16),
      fingerprint: fp,
      ruleCode: 'WEEKEND_HIGH_VALUE',
      title: `Transaksi Bernilai Besar di Akhir Pekan: ${String(tx.transaction_number || tx.description)}`,
      explanation: `Transaksi ${String(tx.direction)} sebesar ${formatCurrencyDisplay(amt, cur)} (${String(tx.counterparty || '-')}) bertanggal ${day === 0 ? 'Minggu' : 'Sabtu'} ${String(tx.transaction_date)}.`,
      signalMetric: `${day === 0 ? 'Minggu' : 'Sabtu'} · > batas tinjauan`,
      severity: 'MEDIUM',
      category: 'ANOMALY',
      companyId: String(tx.company_id),
      companyName: compMap.get(String(tx.company_id)) ?? 'Entitas',
      amountDecimal: d(String(tx.amount_decimal || '0')).abs().toFixed(2),
      currencyCode: cur,
      sourceEntity: 'cash_transactions',
      sourceRecordId: String(tx.id),
      detectedDate: String(tx.transaction_date || ''),
      disclaimer: ANOMALY_DISCLAIMER,
      alreadyEscalated: existingFps.has(fp),
    });
  }

  // 4. Bank reconciliation variances / unmatched items
  const recons = db
    .prepare(
      `SELECT id, company_id, period_code, statement_date, currency_code, reconciled_difference, unmatched_count, status
       FROM bank_reconciliations
       WHERE tenant_id = ? AND company_id IN ${inSql}
         AND (ABS(CAST(reconciled_difference AS REAL)) > 0.01 OR COALESCE(unmatched_count, 0) > 0)
         AND status NOT IN ('LOCKED')`
    )
    .all(tenantId, ...inParams) as Array<Record<string, unknown>>;
  for (const r of recons) {
    const cur = String(r.currency_code || 'IDR');
    const diff = d(String(r.reconciled_difference || '0')).abs();
    const fp = `RECON_VAR:${String(r.id)}`;
    signals.push({
      id: crypto.createHash('sha1').update(fp).digest('hex').slice(0, 16),
      fingerprint: fp,
      ruleCode: 'RECON_UNMATCHED_VARIANCE',
      title: `Selisih Rekonsiliasi Bank Periode ${String(r.period_code)}`,
      explanation: `Ditemukan ${Number(r.unmatched_count || 0)} item belum cocok dengan selisih ${formatCurrencyDisplay(diff, cur)} (status: ${String(r.status)}).`,
      signalMetric: `${Number(r.unmatched_count || 0)} unmatched`,
      severity: diff.gt(cur === 'IDR' ? 10_000_000 : 1_000) ? 'HIGH' : 'MEDIUM',
      category: 'RECONCILIATION',
      companyId: String(r.company_id),
      companyName: compMap.get(String(r.company_id)) ?? 'Entitas',
      amountDecimal: diff.toFixed(2),
      currencyCode: cur,
      sourceEntity: 'bank_reconciliations',
      sourceRecordId: String(r.id),
      detectedDate: String(r.statement_date || ''),
      disclaimer: ANOMALY_DISCLAIMER,
      alreadyEscalated: existingFps.has(fp),
    });
  }

  // 5. Missing transaction reference on high-value entries
  for (const tx of txs) {
    if (String(tx.reference_number || '').trim() !== '') continue;
    const cur = String(tx.currency_code || 'IDR');
    const amt = Math.abs(Number(tx.amount_decimal || 0));
    const threshold = cur === 'IDR' ? 100_000_000 : cur === 'JPY' ? 1_000_000 : 10_000;
    if (amt < threshold) continue;
    const fp = `MISSING_REF:${String(tx.id)}`;
    signals.push({
      id: crypto.createHash('sha1').update(fp).digest('hex').slice(0, 16),
      fingerprint: fp,
      ruleCode: 'MISSING_TX_REFERENCE',
      title: `Transaksi Tanpa Nomor Referensi: ${String(tx.transaction_number || tx.description)}`,
      explanation: `Transaksi bernilai ${formatCurrencyDisplay(amt, cur)} untuk ${String(tx.counterparty || '-')} belum mencantumkan nomor referensi pendukung.`,
      signalMetric: 'Data Quality · Ref kosong',
      severity: 'LOW',
      category: 'DATA_QUALITY',
      companyId: String(tx.company_id),
      companyName: compMap.get(String(tx.company_id)) ?? 'Entitas',
      amountDecimal: d(String(tx.amount_decimal || '0')).abs().toFixed(2),
      currencyCode: cur,
      sourceEntity: 'cash_transactions',
      sourceRecordId: String(tx.id),
      detectedDate: String(tx.transaction_date || ''),
      disclaimer: ANOMALY_DISCLAIMER,
      alreadyEscalated: existingFps.has(fp),
    });
  }

  // 6. Duplicate vendor invoice numbers within same company
  const dupVendorRows = db
    .prepare(
      `SELECT company_id, invoice_number, currency_code, COUNT(*) as cnt, MAX(invoice_amount_decimal) as amt, MAX(invoice_date) as dt
       FROM vendor_invoices
       WHERE tenant_id = ? AND company_id IN ${inSql}
       GROUP BY company_id, LOWER(TRIM(invoice_number))
       HAVING COUNT(*) > 1`
    )
    .all(tenantId, ...inParams) as Array<Record<string, unknown>>;
  for (const dv of dupVendorRows) {
    const cur = String(dv.currency_code || 'IDR');
    const fp = `DUP_VINV:${String(dv.company_id)}:${String(dv.invoice_number).trim().toLowerCase()}`;
    signals.push({
      id: crypto.createHash('sha1').update(fp).digest('hex').slice(0, 16),
      fingerprint: fp,
      ruleCode: 'DUPLICATE_VENDOR_INVOICE',
      title: `Potensi Duplikasi Invoice Pemasok: ${String(dv.invoice_number)}`,
      explanation: `Nomor invoice ${String(dv.invoice_number)} muncul ${Number(dv.cnt)} kali pada entitas yang sama dengan nominal hingga ${formatCurrencyDisplay(String(dv.amt || '0'), cur)}.`,
      signalMetric: `${Number(dv.cnt)}× kemunculan`,
      severity: 'CRITICAL',
      category: 'PAYMENT',
      companyId: String(dv.company_id),
      companyName: compMap.get(String(dv.company_id)) ?? 'Entitas',
      amountDecimal: d(String(dv.amt || '0')).toFixed(2),
      currencyCode: cur,
      sourceEntity: 'vendor_invoices',
      sourceRecordId: String(dv.invoice_number),
      detectedDate: String(dv.dt || ''),
      disclaimer: ANOMALY_DISCLAIMER,
      alreadyEscalated: existingFps.has(fp),
    });
  }

  const sevRank: Record<ExceptionSeverity, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
  return signals.sort((a, b) => sevRank[a.severity] - sevRank[b.severity]).slice(0, 50);
}

export function nextExceptionCode(db: DatabaseSync, tenantId: string): string {
  const row = db
    .prepare(`SELECT COUNT(*) as c FROM financial_exceptions WHERE tenant_id = ?`)
    .get(tenantId) as { c?: number };
  const seq = Number(row?.c || 0) + 1;
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `EXC-${new Date().getUTCFullYear()}-${String(seq).padStart(4, '0')}-${suffix}`;
}

export function createExceptionWithInitialEvent(
  db: DatabaseSync,
  params: {
    tenantId: string;
    companyId: string | null;
    fingerprint?: string | null;
    category: ExceptionCategory;
    severity: ExceptionSeverity;
    title: string;
    description: string;
    amountDecimal: string;
    currencyCode: string;
    sourceEntity?: string;
    sourceRecordId?: string;
    dueDate?: string | null;
    evidenceNotes?: string;
    actorId: string;
    actorEmail: string;
    detectedBy?: string;
  }
): { id: string; exceptionCode: string; created: boolean } {
  if (params.fingerprint) {
    const existing = db
      .prepare(
        `SELECT id, exception_code FROM financial_exceptions
         WHERE tenant_id = ? AND fingerprint = ? AND status != 'CLOSED' LIMIT 1`
      )
      .get(params.tenantId, params.fingerprint) as { id: string; exception_code: string } | undefined;
    if (existing) {
      return { id: existing.id, exceptionCode: existing.exception_code, created: false };
    }
  }

  const id = crypto.randomUUID();
  const code = nextExceptionCode(db, params.tenantId);
  const due = params.dueDate || new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);

  db.prepare(
    `INSERT INTO financial_exceptions (
      id, tenant_id, company_id, exception_code, fingerprint, category, severity, status,
      title, description, amount_decimal, currency_code, source_entity, source_record_id,
      due_date, evidence_notes, detected_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'DETECTED', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.tenantId,
    params.companyId,
    code,
    params.fingerprint ?? null,
    params.category,
    params.severity,
    params.title,
    params.description,
    d(params.amountDecimal || '0').toFixed(2),
    params.currencyCode || 'IDR',
    params.sourceEntity || '',
    params.sourceRecordId || '',
    due,
    params.evidenceNotes || '',
    params.detectedBy || params.actorEmail
  );

  db.prepare(
    `INSERT INTO financial_exception_events (
      id, exception_id, tenant_id, from_status, to_status, actor_id, actor_email, note, evidence_ref
    ) VALUES (?, ?, ?, NULL, 'DETECTED', ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    id,
    params.tenantId,
    params.actorId,
    params.actorEmail,
    'Exception terdeteksi dan didaftarkan ke Financial Control Tower.',
    params.sourceRecordId || ''
  );

  return { id, exceptionCode: code, created: true };
}

export function runAutoExceptionScan(
  db: DatabaseSync,
  tenantId: string,
  companyIds: string[],
  actor: { id: string; email: string }
): { createdCount: number; skippedDuplicates: number; totalSignalsEvaluated: number; createdIds: string[] } {
  const { sql: inSql, params: inParams } = buildInClause(companyIds);
  const todayIso = new Date().toISOString().slice(0, 10);
  let createdCount = 0;
  let skippedDuplicates = 0;
  let totalSignalsEvaluated = 0;
  const createdIds: string[] = [];

  const recordCandidate = (c: Parameters<typeof createExceptionWithInitialEvent>[1]) => {
    totalSignalsEvaluated += 1;
    const res = createExceptionWithInitialEvent(db, c);
    if (res.created) {
      createdCount += 1;
      createdIds.push(res.id);
    } else {
      skippedDuplicates += 1;
    }
  };

  // A. Open liquidity alerts
  const alerts = db
    .prepare(
      `SELECT id, company_id, alert_type, severity, shortfall_decimal, alert_date, message
       FROM liquidity_alerts
       WHERE tenant_id = ? AND (company_id IS NULL OR company_id IN ${inSql}) AND status = 'OPEN'`
    )
    .all(tenantId, ...inParams) as Array<Record<string, unknown>>;
  for (const a of alerts) {
    const rawSev = String(a.severity || 'MEDIUM').toUpperCase();
    const sev: ExceptionSeverity =
      rawSev === 'CRITICAL' || rawSev === 'HIGH' || rawSev === 'LOW' ? rawSev : 'MEDIUM';
    recordCandidate({
      tenantId,
      companyId: a.company_id ? String(a.company_id) : null,
      fingerprint: `LIQ_ALERT:${String(a.id)}`,
      category: 'LIQUIDITY',
      severity: sev,
      title: `Alert Likuiditas (${String(a.alert_type)})`,
      description: String(a.message || 'Proyeksi saldo kas mendekati atau di bawah batas minimum.'),
      amountDecimal: String(a.shortfall_decimal || '0'),
      currencyCode: 'IDR',
      sourceEntity: 'liquidity_alerts',
      sourceRecordId: String(a.id),
      dueDate: a.alert_date ? String(a.alert_date) : null,
      actorId: actor.id,
      actorEmail: actor.email,
      detectedBy: 'AUTO_SCAN',
    });
  }

  // B. Overdue AR customer invoices (> 0 outstanding & due_date < today)
  const overdueAr = db
    .prepare(
      `SELECT id, company_id, invoice_number, due_date, currency_code, outstanding_decimal
       FROM customer_invoices
       WHERE tenant_id = ? AND company_id IN ${inSql}
         AND COALESCE(status, 'OPEN') != 'PAID'
         AND due_date < ?
         AND CAST(outstanding_decimal AS REAL) > 0
       LIMIT 10`
    )
    .all(tenantId, ...inParams, todayIso) as Array<Record<string, unknown>>;
  for (const inv of overdueAr) {
    recordCandidate({
      tenantId,
      companyId: String(inv.company_id),
      fingerprint: `AR_OVERDUE:${String(inv.id)}`,
      category: 'COLLECTION',
      severity: 'MEDIUM',
      title: `Piutang Lewat Jatuh Tempo: ${String(inv.invoice_number)}`,
      description: `Tagihan pelanggan ${String(inv.invoice_number)} jatuh tempo ${String(inv.due_date)} masih memiliki saldo ${formatCurrencyDisplay(String(inv.outstanding_decimal), String(inv.currency_code || 'IDR'))}.`,
      amountDecimal: String(inv.outstanding_decimal || '0'),
      currencyCode: String(inv.currency_code || 'IDR'),
      sourceEntity: 'customer_invoices',
      sourceRecordId: String(inv.id),
      dueDate: todayIso,
      actorId: actor.id,
      actorEmail: actor.email,
      detectedBy: 'AUTO_SCAN',
    });
  }

  // C. Bank reconciliation variances & high/critical anomalies
  const anomalies = scanAndDetectAnomalies(db, tenantId, companyIds);
  for (const sig of anomalies.filter((s) => s.severity === 'CRITICAL' || s.severity === 'HIGH' || s.category === 'RECONCILIATION').slice(0, 12)) {
    recordCandidate({
      tenantId,
      companyId: sig.companyId,
      fingerprint: sig.fingerprint,
      category: sig.category,
      severity: sig.severity,
      title: sig.title,
      description: `${sig.explanation} (${sig.disclaimer})`,
      amountDecimal: sig.amountDecimal,
      currencyCode: sig.currencyCode,
      sourceEntity: sig.sourceEntity,
      sourceRecordId: sig.sourceRecordId,
      evidenceNotes: sig.signalMetric,
      actorId: actor.id,
      actorEmail: actor.email,
      detectedBy: 'AUTO_SCAN',
    });
  }

  return { createdCount, skippedDuplicates, totalSignalsEvaluated, createdIds };
}

type CopilotIntent =
  | 'CASH_POSITION'
  | 'LOWEST_LIQUIDITY_ENTITY'
  | 'UPCOMING_PAYMENTS'
  | 'FORECAST_TREND'
  | 'OVERDUE_RECEIVABLES'
  | 'UNMATCHED_RECON'
  | 'DEBT_MATURITY'
  | 'COVENANT_STATUS'
  | 'EXECUTIVE_SUMMARY';

function classifyCopilotIntent(question: string): CopilotIntent {
  const q = question.toLowerCase();
  if (/(entitas|company|anak usaha|terendah|lowest).*(likuiditas|kas|liquidity|cash)|(likuiditas|liquidity).*(terendah|lowest)/.test(q)) {
    return 'LOWEST_LIQUIDITY_ENTITY';
  }
  if (/(pembayaran|payment|utang usaha|ap |payable|tagihan pemasok|kewajiban)/.test(q)) {
    return 'UPCOMING_PAYMENTS';
  }
  if (/(piutang|receivable|ar |pelanggan|customer|overdue|menunggak|terlambat)/.test(q)) {
    return 'OVERDUE_RECEIVABLES';
  }
  if (/(rekon|reconcil|unmatched|belum cocok|mutasi bank|selisih bank)/.test(q)) {
    return 'UNMATCHED_RECON';
  }
  if (/(covenant|dscr|batas rasio|limit kredit|pelanggaran)/.test(q)) {
    return 'COVENANT_STATUS';
  }
  if (/(utang|pinjaman|debt|loan|maturity|jatuh tempo fasilitas|kredit)/.test(q)) {
    return 'DEBT_MATURITY';
  }
  if (/(forecast|proyeksi|memburuk|deteriorat|runway|burn)/.test(q)) {
    return 'FORECAST_TREND';
  }
  if (/(posisi kas|saldo kas|cash position|berapa kas|total kas|kas saat ini)/.test(q)) {
    return 'CASH_POSITION';
  }
  return 'EXECUTIVE_SUMMARY';
}

export async function answerTreasuryCopilotQuery(
  db: DatabaseSync,
  params: {
    tenantId: string;
    companyIds: string[];
    companyId: string | null;
    userId: string;
    userEmail: string;
    question: string;
    reportingCurrency: CurrencyCode;
    correlationId: string;
  }
) {
  const safeQuestion = sanitizePromptInput(params.question, 1000);
  const intent = classifyCopilotIntent(safeQuestion);
  const toRep = makeConverter(db, params.tenantId, params.reportingCurrency);
  const compMap = loadCompanyMap(db, params.tenantId);
  const { sql: inSql, params: inParams } = buildInClause(params.companyIds);
  const cur = params.reportingCurrency;
  const todayIso = new Date().toISOString().slice(0, 10);

  let answerSummary = '';
  const highlights: Array<{ label: string; value: string; note?: string }> = [];
  const rows: Array<Record<string, string>> = [];
  const sources: string[] = [];
  let confidence: 'HIGH' | 'MEDIUM' | 'LOW' | 'INSUFFICIENT_DATA' = 'HIGH';
  let limitations = 'Angka dihitung langsung dari database operasional CTMS pada cakupan tenant & entitas sesuai hak akses Anda.';

  if (intent === 'CASH_POSITION' || intent === 'LOWEST_LIQUIDITY_ENTITY' || intent === 'EXECUTIVE_SUMMARY') {
    const banks = db
      .prepare(
        `SELECT company_id, bank_name, account_name, currency_code, balance_decimal, restricted_decimal, blocked_decimal
         FROM bank_accounts WHERE tenant_id = ? AND company_id IN ${inSql}`
      )
      .all(params.tenantId, ...inParams) as Array<Record<string, unknown>>;
    sources.push('bank_accounts', 'exchange_rates');

    if (banks.length === 0) {
      confidence = 'INSUFFICIENT_DATA';
      answerSummary = 'Data rekening bank belum tersedia pada cakupan entitas yang dipilih. Silakan tambahkan rekening di Pusat Input Data atau Ledger Kas.';
    } else {
      let total = new Decimal(0);
      let restricted = new Decimal(0);
      const byEntity = new Map<string, { total: Decimal; avail: Decimal; count: number }>();
      for (const b of banks) {
        const bal = toRep(b.balance_decimal, b.currency_code);
        const res = toRep(b.restricted_decimal, b.currency_code).plus(toRep(b.blocked_decimal, b.currency_code));
        total = total.plus(bal);
        restricted = restricted.plus(res);
        const cid = String(b.company_id);
        const curEnt = byEntity.get(cid) ?? { total: new Decimal(0), avail: new Decimal(0), count: 0 };
        curEnt.total = curEnt.total.plus(bal);
        curEnt.avail = curEnt.avail.plus(bal.minus(res));
        curEnt.count += 1;
        byEntity.set(cid, curEnt);
      }
      const avail = total.minus(restricted);
      const sortedEntities = [...byEntity.entries()].sort((a, b) => a[1].avail.comparedTo(b[1].avail));
      const lowest = sortedEntities[0];

      highlights.push(
        { label: 'Total Saldo Kas', value: formatCurrencyDisplay(total, cur), note: `${banks.length} rekening` },
        { label: 'Kas Tersedia', value: formatCurrencyDisplay(avail, cur) },
        { label: 'Kas Terbatas/Blokir', value: formatCurrencyDisplay(restricted, cur) }
      );
      for (const [cid, info] of sortedEntities.slice(0, 6)) {
        rows.push({
          Entitas: compMap.get(cid) ?? cid,
          Rekening: String(info.count),
          'Total Kas': formatCurrencyDisplay(info.total, cur),
          'Kas Tersedia': formatCurrencyDisplay(info.avail, cur),
        });
      }

      if (intent === 'LOWEST_LIQUIDITY_ENTITY' && lowest) {
        answerSummary = `Entitas dengan likuiditas tersedia terendah saat ini adalah ${compMap.get(lowest[0]) ?? lowest[0]} sebesar ${formatCurrencyDisplay(lowest[1].avail, cur)} (${lowest[1].count} rekening). Total kas tersedia lintas cakupan adalah ${formatCurrencyDisplay(avail, cur)}.`;
      } else {
        const ov = getControlTowerOverview(db, params.tenantId, params.companyIds, cur);
        if (intent === 'EXECUTIVE_SUMMARY') {
          sources.push('ar_ap_items', 'bank_reconciliations', 'enterprise_approval_workflows', 'financial_exceptions');
          answerSummary = `Ringkasan eksekutif terverifikasi (${cur}): Total kas ${formatCurrencyDisplay(total, cur)} (tersedia ${formatCurrencyDisplay(avail, cur)}). Kewajiban AP terbuka ${formatCurrencyDisplay(ov.totals.apOpenDecimal, cur)}, piutang AR terbuka ${formatCurrencyDisplay(ov.totals.arOpenDecimal, cur)}, ${ov.totals.pendingApprovals} persetujuan menunggu, ${ov.totals.unmatchedReconItems} item rekonsiliasi belum cocok, dan ${ov.totals.openExceptions} exception terbuka.`;
        } else {
          answerSummary = `Total posisi kas saat ini sebesar ${formatCurrencyDisplay(total, cur)} yang tersebar di ${banks.length} rekening, terdiri dari kas tersedia ${formatCurrencyDisplay(avail, cur)} dan kas terbatas/diblokir ${formatCurrencyDisplay(restricted, cur)}.`;
        }
      }
    }
  } else if (intent === 'UPCOMING_PAYMENTS') {
    const invs = db
      .prepare(
        `SELECT company_id, invoice_number, due_date, currency_code, outstanding_decimal, payment_priority
         FROM vendor_invoices
         WHERE tenant_id = ? AND company_id IN ${inSql} AND COALESCE(payment_status,'OPEN') != 'PAID' AND CAST(outstanding_decimal AS REAL) > 0
         ORDER BY CAST(outstanding_decimal AS REAL) DESC
         LIMIT 8`
      )
      .all(params.tenantId, ...inParams) as Array<Record<string, unknown>>;
    sources.push('vendor_invoices', 'ar_ap_items');
    if (invs.length === 0) {
      const legacy = db
        .prepare(
          `SELECT company_id, counterparty_name, invoice_number, due_date, currency_code, amount_decimal, paid_decimal
           FROM ar_ap_items
           WHERE tenant_id = ? AND company_id IN ${inSql} AND ledger_type = 'AP' AND status != 'PAID'
           ORDER BY due_date ASC LIMIT 8`
        )
        .all(params.tenantId, ...inParams) as Array<Record<string, unknown>>;
      if (legacy.length === 0) {
        confidence = 'INSUFFICIENT_DATA';
        answerSummary = 'Tidak ditemukan kewajiban pembayaran (AP) terbuka pada cakupan entitas yang dipilih.';
      } else {
        let sum = new Decimal(0);
        for (const r of legacy) {
          const rem = toRep(d(String(r.amount_decimal || '0')).minus(d(String(r.paid_decimal || '0'))), r.currency_code);
          sum = sum.plus(rem);
          rows.push({
            Pemasok: String(r.counterparty_name || '-'),
            Invoice: String(r.invoice_number || '-'),
            'Jatuh Tempo': String(r.due_date || '-'),
            Sisa: formatCurrencyDisplay(rem, cur),
          });
        }
        highlights.push({ label: 'Total AP Terbesar (Top 8)', value: formatCurrencyDisplay(sum, cur) });
        answerSummary = `Terdapat ${legacy.length} kewajiban pembayaran AP terbuka dengan total ${formatCurrencyDisplay(sum, cur)} pada cakupan yang dipilih.`;
      }
    } else {
      let sum = new Decimal(0);
      for (const r of invs) {
        const rem = toRep(r.outstanding_decimal, r.currency_code);
        sum = sum.plus(rem);
        rows.push({
          Entitas: compMap.get(String(r.company_id)) ?? '-',
          Invoice: String(r.invoice_number || '-'),
          'Jatuh Tempo': String(r.due_date || '-'),
          Prioritas: String(r.payment_priority || 'NORMAL'),
          Sisa: formatCurrencyDisplay(rem, cur),
        });
      }
      highlights.push({ label: 'Total Top Kewajiban', value: formatCurrencyDisplay(sum, cur), note: `${invs.length} invoice` });
      answerSummary = `Kewajiban pembayaran terbesar mencakup ${invs.length} invoice pemasok terbuka dengan total ${formatCurrencyDisplay(sum, cur)} (terbesar: ${String(invs[0].invoice_number)} jatuh tempo ${String(invs[0].due_date)}).`;
    }
  } else if (intent === 'OVERDUE_RECEIVABLES') {
    const ar = db
      .prepare(
        `SELECT ci.company_id, COALESCE(c.customer_name, ci.invoice_number) as cust_name, ci.invoice_number, ci.due_date, ci.currency_code, ci.outstanding_decimal
         FROM customer_invoices ci
         LEFT JOIN customers c ON c.id = ci.customer_id
         WHERE ci.tenant_id = ? AND ci.company_id IN ${inSql} AND COALESCE(ci.status,'OPEN') != 'PAID' AND ci.due_date < ? AND CAST(ci.outstanding_decimal AS REAL) > 0
         ORDER BY CAST(ci.outstanding_decimal AS REAL) DESC LIMIT 8`
      )
      .all(params.tenantId, ...inParams, todayIso) as Array<Record<string, unknown>>;
    sources.push('customer_invoices', 'customers');
    if (ar.length === 0) {
      confidence = 'MEDIUM';
      answerSummary = `Tidak ada invoice piutang pelanggan yang melewati tanggal ${todayIso} pada tabel customer_invoices untuk cakupan saat ini.`;
    } else {
      let sum = new Decimal(0);
      for (const r of ar) {
        const rem = toRep(r.outstanding_decimal, r.currency_code);
        sum = sum.plus(rem);
        rows.push({
          Pelanggan: String(r.cust_name),
          Invoice: String(r.invoice_number),
          'Jatuh Tempo': String(r.due_date),
          'Saldo Overdue': formatCurrencyDisplay(rem, cur),
        });
      }
      highlights.push({ label: 'Total AR Overdue', value: formatCurrencyDisplay(sum, cur), note: `${ar.length} invoice` });
      answerSummary = `Ditemukan ${ar.length} piutang pelanggan lewat jatuh tempo dengan total ${formatCurrencyDisplay(sum, cur)}. Tagihan terbesar adalah ${String(ar[0].cust_name)} (${String(ar[0].invoice_number)}).`;
    }
  } else if (intent === 'UNMATCHED_RECON') {
    const recs = db
      .prepare(
        `SELECT company_id, period_code, statement_date, currency_code, matched_count, unmatched_count, reconciled_difference, status
         FROM bank_reconciliations
         WHERE tenant_id = ? AND company_id IN ${inSql}
         ORDER BY statement_date DESC LIMIT 10`
      )
      .all(params.tenantId, ...inParams) as Array<Record<string, unknown>>;
    sources.push('bank_reconciliations');
    if (recs.length === 0) {
      confidence = 'INSUFFICIENT_DATA';
      answerSummary = 'Belum ada sesi rekonsiliasi bank yang tercatat untuk cakupan entitas ini.';
    } else {
      const totalUnmatched = recs.reduce((a, r) => a + Number(r.unmatched_count || 0), 0);
      let totalDiff = new Decimal(0);
      for (const r of recs) {
        const diff = toRep(r.reconciled_difference, r.currency_code);
        totalDiff = totalDiff.plus(diff.abs());
        rows.push({
          Entitas: compMap.get(String(r.company_id)) ?? '-',
          Periode: String(r.period_code),
          Cocok: String(r.matched_count || 0),
          'Belum Cocok': String(r.unmatched_count || 0),
          Selisih: formatCurrencyDisplay(diff, cur),
          Status: String(r.status),
        });
      }
      highlights.push(
        { label: 'Total Item Unmatched', value: `${totalUnmatched} item` },
        { label: 'Akumulasi Selisih Absolut', value: formatCurrencyDisplay(totalDiff, cur) }
      );
      answerSummary = `Dari ${recs.length} catatan rekonsiliasi terbaru, terdapat ${totalUnmatched} transaksi bank belum cocok dengan akumulasi selisih absolut ${formatCurrencyDisplay(totalDiff, cur)}.`;
    }
  } else if (intent === 'DEBT_MATURITY') {
    const loans = db
      .prepare(
        `SELECT company_id, lender_name, loan_number, currency_code, outstanding_principal_decimal, effective_interest_rate_pct, maturity_date, status
         FROM loans
         WHERE tenant_id = ? AND company_id IN ${inSql} AND COALESCE(status,'ACTIVE') = 'ACTIVE'
         ORDER BY maturity_date ASC LIMIT 10`
      )
      .all(params.tenantId, ...inParams) as Array<Record<string, unknown>>;
    sources.push('loans');
    if (loans.length === 0) {
      confidence = 'INSUFFICIENT_DATA';
      answerSummary = 'Belum ada fasilitas pinjaman aktif yang tercatat pada cakupan entitas yang dipilih.';
    } else {
      let sum = new Decimal(0);
      for (const l of loans) {
        const out = toRep(l.outstanding_principal_decimal, l.currency_code);
        sum = sum.plus(out);
        rows.push({
          Kreditur: String(l.lender_name),
          'No. Pinjaman': String(l.loan_number || '-'),
          'Sisa Pokok': formatCurrencyDisplay(out, cur),
          Bunga: `${Number(l.effective_interest_rate_pct || 0).toLocaleString('id-ID', { maximumFractionDigits: 2 })}%`,
          'Jatuh Tempo': String(l.maturity_date || '-'),
        });
      }
      highlights.push({ label: 'Total Pokok Utang Aktif', value: formatCurrencyDisplay(sum, cur), note: `${loans.length} fasilitas` });
      answerSummary = `Terdapat ${loans.length} fasilitas pinjaman aktif dengan total sisa pokok ${formatCurrencyDisplay(sum, cur)}. Jatuh tempo terdekat adalah ${String(loans[0].lender_name)} (${String(loans[0].loan_number)}) pada ${String(loans[0].maturity_date)}.`;
    }
  } else if (intent === 'COVENANT_STATUS') {
    const covs = db
      .prepare(
        `SELECT company_id, covenant_name, metric_code, operator, threshold_decimal, warning_buffer_pct, status
         FROM debt_covenants
         WHERE tenant_id = ? AND company_id IN ${inSql}
         ORDER BY status DESC LIMIT 12`
      )
      .all(params.tenantId, ...inParams) as Array<Record<string, unknown>>;
    sources.push('debt_covenants');
    if (covs.length === 0) {
      confidence = 'INSUFFICIENT_DATA';
      answerSummary = 'Belum ada aturan debt covenant yang terdaftar pada cakupan entitas yang dipilih.';
    } else {
      const flagged = covs.filter((c) => ['WARNING', 'BREACHED', 'AT_RISK'].includes(String(c.status || '').toUpperCase()));
      for (const c of covs) {
        rows.push({
          Entitas: compMap.get(String(c.company_id)) ?? '-',
          Covenant: String(c.covenant_name),
          Aturan: `${String(c.metric_code)} ${String(c.operator)} ${String(c.threshold_decimal)}`,
          Status: String(c.status),
        });
      }
      highlights.push(
        { label: 'Total Covenant', value: `${covs.length} aturan` },
        { label: 'Mendekati / Melanggar', value: `${flagged.length} aturan` }
      );
      answerSummary = `Dari ${covs.length} covenant yang dipantau, terdapat ${flagged.length} aturan dengan status warning/breach yang memerlukan perhatian manajemen.`;
    }
  } else if (intent === 'FORECAST_TREND') {
    const fvs = db
      .prepare(
        `SELECT fv.version_label, fm.model_name, fm.granularity, fm.currency_code,
                fv.horizon_count, fv.beginning_cash_decimal, fv.ending_cash_decimal,
                fv.approval_status, fv.created_at
         FROM forecast_versions fv
         LEFT JOIN forecast_models fm ON fm.id = fv.forecast_model_id
         WHERE fv.tenant_id = ? AND fv.company_id IN ${inSql}
         ORDER BY fv.created_at DESC LIMIT 5`
      )
      .all(params.tenantId, ...inParams) as Array<Record<string, unknown>>;
    sources.push('forecast_versions', 'forecast_models');
    if (fvs.length === 0) {
      confidence = 'INSUFFICIENT_DATA';
      answerSummary = 'Belum ada versi proyeksi kas (forecast_versions) tersimpan. Buat versi forecast di modul Kelola Budget & Skenario terlebih dahulu.';
    } else {
      const latest = fvs[0];
      const latestCur = String(latest.currency_code || 'IDR');
      const beg = toRep(latest.beginning_cash_decimal, latestCur);
      const end = toRep(latest.ending_cash_decimal, latestCur);
      const delta = end.minus(beg);
      for (const f of fvs) {
        const fCur = String(f.currency_code || 'IDR');
        rows.push({
          Versi: String(f.version_label || f.model_name || '-'),
          Horizon: `${String(f.horizon_count || '-')} ${String(f.granularity || '')}`.trim(),
          'Kas Awal': formatCurrencyDisplay(toRep(f.beginning_cash_decimal, fCur), cur),
          'Kas Akhir': formatCurrencyDisplay(toRep(f.ending_cash_decimal, fCur), cur),
          Status: String(f.approval_status || 'DRAFT'),
        });
      }
      highlights.push(
        { label: 'Kas Awal Forecast', value: formatCurrencyDisplay(beg, cur) },
        { label: 'Kas Akhir Forecast', value: formatCurrencyDisplay(end, cur) },
        { label: 'Perubahan Bersih', value: formatCurrencyDisplay(delta, cur) }
      );
      answerSummary = `Versi forecast terbaru "${String(latest.version_label || latest.model_name)}" memproyeksikan kas bergerak dari ${formatCurrencyDisplay(beg, cur)} menjadi ${formatCurrencyDisplay(end, cur)} (selisih ${formatCurrencyDisplay(delta, cur)}, ${delta.isNegative() ? 'tren menurun — tinjau jadwal AP & cicilan utang' : 'tren meningkat'}).`;
    }
  }

  let answerMode: 'DETERMINISTIC_GROUNDED' | 'GEMINI_GROUNDED' | 'INSUFFICIENT_DATA' =
    confidence === 'INSUFFICIENT_DATA' ? 'INSUFFICIENT_DATA' : 'DETERMINISTIC_GROUNDED';
  let modelId = 'ctms-deterministic-engine-v1';
  let aiCommentary: string | null = null;

  // Optional live Gemini narrative strictly grounded in the retrieved facts (never alters verified figures)
  const aiStat = getAiServiceStatus();
  if (aiStat.configured && confidence !== 'INSUFFICIENT_DATA') {
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
      const groundedJson = JSON.stringify({ intent, answerSummary, highlights, rows: rows.slice(0, 5), sources });
      const resp = await ai.models.generateContent({
        model: GEMINI_MODEL_ID,
        contents: `DATA_TERVERIFIKASI:\n${groundedJson}\n\nPERTANYAAN_PENGGUNA:\n${safeQuestion}\n\nBerikan maksimal 3 kalimat komentar eksekutif Bahasa Indonesia yang ketat mengutip angka dari DATA_TERVERIFIKASI tanpa mengarang angka baru, dan gunakan penulisan Rupiah EYD V (Rp tanpa spasi).`,
      });
      const txt = resp.text?.trim();
      if (txt && txt.length > 10) {
        aiCommentary = txt;
        answerMode = 'GEMINI_GROUNDED';
        modelId = GEMINI_MODEL_ID;
      }
    } catch {
      // Safe deterministic fallback — never invent or fail user workflow when external AI is unavailable
      limitations += ' Narasi Gemini tidak tersedia sementara; menampilkan ringkasan deterministik terverifikasi.';
    }
  }

  const queryId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO ai_copilot_queries (
      id, tenant_id, company_id, user_id, user_email, intent_code, question,
      answer_mode, confidence, answer_summary, sources_json, model_id, prompt_version, correlation_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '3.1.0', ?)`
  ).run(
    queryId,
    params.tenantId,
    params.companyId,
    params.userId,
    params.userEmail,
    intent,
    safeQuestion,
    answerMode,
    confidence,
    answerSummary,
    JSON.stringify(sources),
    modelId,
    params.correlationId
  );

  return {
    id: queryId,
    intent,
    question: safeQuestion,
    answerMode,
    modelId,
    promptVersion: '3.1.0',
    confidence,
    aiGeneratedLabel:
      answerMode === 'GEMINI_GROUNDED'
        ? 'Narasi dibantu AI (terverifikasi data CTMS — bukan catatan akuntansi resmi)'
        : 'Ringkasan Deterministik Terverifikasi CTMS (tanpa estimasi AI fiktif)',
    answerSummary,
    aiCommentary,
    highlights,
    rows,
    sources,
    limitations,
    generatedAt: new Date().toISOString(),
  };
}

import crypto from 'crypto';
import Decimal from 'decimal.js';
import ExcelJS from 'exceljs';
import { DatabaseSync } from 'node:sqlite';
import {
  calculateDebtRollForward,
  calculateDepositSchedule,
  calculateFxExposureAndImpact,
  DepositCompoundingConvention,
  generateLoanAmortizationSchedule,
  LoanAmortizationMethod,
  LoanDayCountConvention,
  RepaymentFrequency,
} from '../../lib/financial-engine/treasuryEngine';
import {
  calculateReconciliationSummaryMath,
  evaluateStatementAutoMatch,
  MatchCandidateInput,
  parseRfc4180Csv,
} from '../../lib/financial-engine/reconciliationEngine';
import { d, toMoneyString } from '../../lib/financial-engine/decimalUtils';
import { postLinkedCashTransaction } from './ledgerPostingHelper';

function placeholders(ids: string[]): string {
  return ids.map(() => '?').join(',');
}

export function loadTreasuryOverview(db: DatabaseSync, tenantId: string, companyIds: string[]) {
  if (companyIds.length === 0) {
    return {
      bankBalances: [],
      bankTransactions: [],
      reconciliations: [],
      reconciliationExceptions: [],
      deposits: [],
      creditFacilities: [],
      loans: [],
      loanSchedules: [],
      loanDrawdowns: [],
      loanRepayments: [],
      interestRateHistories: [],
      cashPoolingRules: [],
      fxExposures: [],
      treasuryLimits: [],
    };
  }
  const ph = placeholders(companyIds);

  const bankBalances = db
    .prepare(
      `SELECT b.*, a.account_name, a.bank_name, a.account_number_masked, a.account_type, a.account_category, a.status as account_status, a.minimum_operating_decimal
       FROM bank_accounts a
       LEFT JOIN bank_account_balances b ON b.bank_account_id = a.id
       WHERE a.tenant_id = ? AND a.company_id IN (${ph})
       ORDER BY a.company_id, a.account_name`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const bankTransactions = db
    .prepare(
      `SELECT bt.*, a.account_name, a.bank_name
       FROM bank_transactions bt
       JOIN bank_accounts a ON a.id = bt.bank_account_id
       WHERE bt.tenant_id = ? AND bt.company_id IN (${ph})
       ORDER BY bt.transaction_date DESC, bt.created_at DESC
       LIMIT 300`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const reconciliations = db
    .prepare(
      `SELECT r.*, a.account_name, a.bank_name
       FROM bank_reconciliations r
       JOIN bank_accounts a ON a.id = r.bank_account_id
       WHERE r.tenant_id = ? AND r.company_id IN (${ph})
       ORDER BY r.period_code DESC, r.created_at DESC`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const reconciliationExceptions = db
    .prepare(
      `SELECT ex.*, bt.description as bank_tx_description, bt.transaction_date as bank_tx_date
       FROM bank_reconciliation_exceptions ex
       LEFT JOIN bank_transactions bt ON bt.id = ex.bank_transaction_id
       WHERE ex.tenant_id = ? AND ex.company_id IN (${ph})
       ORDER BY ex.created_at DESC`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const deposits = db
    .prepare(
      `SELECT * FROM deposits WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY maturity_date ASC`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const creditFacilities = db
    .prepare(
      `SELECT * FROM credit_facilities WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY maturity_date ASC`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const loans = db
    .prepare(
      `SELECT * FROM loans WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY maturity_date ASC`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const loanSchedules = db
    .prepare(
      `SELECT ls.*, l.loan_number, l.lender_name, l.currency_code
       FROM loan_schedules ls
       JOIN loans l ON l.id = ls.loan_id
       WHERE ls.tenant_id = ? AND ls.company_id IN (${ph})
       ORDER BY ls.due_date ASC, ls.installment_no ASC
       LIMIT 300`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const loanDrawdowns = db
    .prepare(
      `SELECT ld.*, l.loan_number, l.lender_name, l.currency_code
       FROM loan_drawdowns ld
       JOIN loans l ON l.id = ld.loan_id
       WHERE ld.tenant_id = ? AND ld.company_id IN (${ph})
       ORDER BY ld.drawdown_date DESC LIMIT 100`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const loanRepayments = db
    .prepare(
      `SELECT lr.*, l.loan_number, l.lender_name, l.currency_code
       FROM loan_repayments lr
       JOIN loans l ON l.id = lr.loan_id
       WHERE lr.tenant_id = ? AND lr.company_id IN (${ph})
       ORDER BY lr.payment_date DESC LIMIT 100`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const interestRateHistories = db
    .prepare(
      `SELECT * FROM interest_rate_histories WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY effective_date DESC, created_at DESC LIMIT 100`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const cashPoolingRules = db
    .prepare(
      `SELECT cpr.*, h.account_name as header_account_name, p.account_name as participant_account_name
       FROM cash_pooling_rules cpr
       JOIN bank_accounts h ON h.id = cpr.header_account_id
       JOIN bank_accounts p ON p.id = cpr.participant_account_id
       WHERE cpr.tenant_id = ? AND cpr.company_id IN (${ph})`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const fxExposures = db
    .prepare(
      `SELECT * FROM fx_exposures WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY as_of_date DESC`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const treasuryLimits = db
    .prepare(
      `SELECT * FROM treasury_limits WHERE tenant_id = ? AND company_id IN (${ph})`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  return {
    bankBalances,
    bankTransactions,
    reconciliations,
    reconciliationExceptions,
    deposits,
    creditFacilities,
    loans,
    loanSchedules,
    loanDrawdowns,
    loanRepayments,
    interestRateHistories,
    cashPoolingRules,
    fxExposures,
    treasuryLimits,
  };
}

export async function parseXlsxToCsvText(xlsxBase64: string): Promise<string> {
  const cleanB64 = xlsxBase64.includes(',') ? xlsxBase64.split(',').pop() || '' : xlsxBase64;
  const buf = Buffer.from(cleanB64, 'base64');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  const ws = wb.worksheets[0];
  if (!ws) throw new Error('File Excel tidak memiliki worksheet.');

  const lines: string[] = [];
  ws.eachRow((row) => {
    const vals: string[] = [];
    for (let c = 1; c <= row.cellCount; c += 1) {
      const cell = row.getCell(c).value;
      let text = '';
      if (cell instanceof Date) text = cell.toISOString().slice(0, 10);
      else if (cell && typeof cell === 'object' && 'text' in cell) text = String((cell as { text: unknown }).text ?? '');
      else if (cell && typeof cell === 'object' && 'result' in cell) text = String((cell as { result: unknown }).result ?? '');
      else if (cell !== null && cell !== undefined) text = String(cell);
      const escaped = text.includes(',') || text.includes('"') || text.includes('\n')
        ? `"${text.replace(/"/g, '""')}"`
        : text;
      vals.push(escaped);
    }
    if (vals.some((v) => v.trim().length > 0)) lines.push(vals.join(','));
  });
  return lines.join('\n');
}

export function parseAndImportBankStatementCsv(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  bankAccountId: string;
  csvText: string;
  sourceType?: 'CSV_IMPORT' | 'EXCEL_IMPORT';
  mapping?: {
    dateCol?: string;
    descCol?: string;
    refCol?: string;
    debitCol?: string;
    creditCol?: string;
    counterpartyCol?: string;
  };
  previewOnly?: boolean;
  actorId: string;
}): {
  importedCount: number;
  duplicateCount: number;
  autoMatchedCount: number;
  ambiguousSuggestedCount: number;
  headers: string[];
  previewRows: Array<Record<string, string>>;
} {
  const bank = params.db
    .prepare(`SELECT id, currency_code FROM bank_accounts WHERE id = ? AND tenant_id = ? AND company_id = ?`)
    .get(params.bankAccountId, params.tenantId, params.companyId) as { id: string; currency_code: string } | undefined;

  if (!bank) {
    throw new Error('Rekening bank target tidak ditemukan pada perusahaan ini.');
  }

  const grid = parseRfc4180Csv(params.csvText);
  if (grid.length < 2) {
    throw new Error('File statement harus memuat header dan minimal 1 baris transaksi.');
  }

  const headers = grid[0].map((h) => h.trim());
  const m = params.mapping ?? {};
  const findCol = (preferred: string | undefined, fallbacks: string[]): number => {
    if (preferred) {
      const idx = headers.findIndex((h) => h.toLowerCase() === preferred.toLowerCase());
      if (idx >= 0) return idx;
    }
    return headers.findIndex((h) => fallbacks.some((f) => h.toLowerCase().includes(f)));
  };

  const idxDate = findCol(m.dateCol, ['date', 'tanggal', 'tgl']);
  const idxDesc = findCol(m.descCol, ['desc', 'uraian', 'keterangan']);
  const idxRef = findCol(m.refCol, ['ref', 'referensi']);
  const idxDebit = findCol(m.debitCol, ['debit', 'keluar', 'outflow']);
  const idxCredit = findCol(m.creditCol, ['credit', 'kredit', 'masuk', 'inflow']);
  const idxCp = findCol(m.counterpartyCol, ['counterparty', 'pihak', 'mitra']);

  if (idxDate < 0 || idxDesc < 0) {
    throw new Error('Kolom wajib statement (Date & Description) tidak ditemukan dalam mapping.');
  }

  const parsedRows: Array<{
    date: string;
    description: string;
    reference: string;
    debit: string;
    credit: string;
    counterparty: string;
    fingerprint: string;
  }> = [];

  for (let i = 1; i < grid.length; i += 1) {
    const cols = grid[i];
    const txDate = (cols[idxDate] || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const desc = cols[idxDesc] || 'Mutasi Bank';
    const ref = idxRef >= 0 ? cols[idxRef] || '' : '';
    const debit = idxDebit >= 0 && cols[idxDebit] ? toMoneyString(d(cols[idxDebit].replace(/[^\d.-]/g, '') || '0')) : '0.00';
    const credit = idxCredit >= 0 && cols[idxCredit] ? toMoneyString(d(cols[idxCredit].replace(/[^\d.-]/g, '') || '0')) : '0.00';
    const cp = idxCp >= 0 ? cols[idxCp] || '' : '';
    const fp = crypto
      .createHash('sha256')
      .update(`${params.bankAccountId}|${txDate}|${desc}|${ref}|${debit}|${credit}`)
      .digest('hex')
      .slice(0, 32);
    parsedRows.push({ date: txDate, description: desc, reference: ref, debit, credit, counterparty: cp, fingerprint: fp });
  }

  if (params.previewOnly) {
    return {
      importedCount: 0,
      duplicateCount: 0,
      autoMatchedCount: 0,
      ambiguousSuggestedCount: 0,
      headers,
      previewRows: parsedRows.slice(0, 25),
    };
  }

  const cashCandidatesRaw = params.db
    .prepare(
      `SELECT id, direction, amount_decimal, transaction_date, reference_number, description, counterparty
       FROM cash_transactions
       WHERE tenant_id = ? AND company_id = ? AND bank_account_id = ? AND status = 'APPROVED' AND is_reconciled = 0`
    )
    .all(params.tenantId, params.companyId, params.bankAccountId) as Array<Record<string, unknown>>;

  const cashCandidates: MatchCandidateInput[] = cashCandidatesRaw.map((c) => ({
    id: String(c.id),
    direction: String(c.direction) as 'INFLOW' | 'OUTFLOW',
    amountDecimal: String(c.amount_decimal),
    transactionDate: String(c.transaction_date),
    referenceNumber: c.reference_number ? String(c.reference_number) : '',
    description: String(c.description ?? ''),
    counterparty: String(c.counterparty ?? ''),
  }));

  const usedCashIds = new Set<string>();
  let imported = 0;
  let duplicate = 0;
  let autoMatched = 0;
  let ambiguousSuggested = 0;

  for (const row of parsedRows) {
    const exists = params.db
      .prepare(`SELECT id FROM bank_transactions WHERE bank_account_id = ? AND fingerprint = ?`)
      .get(params.bankAccountId, row.fingerprint) as { id: string } | undefined;

    if (exists) {
      duplicate += 1;
      continue;
    }

    const isCredit = d(row.credit).greaterThan(0);
    const amt = isCredit ? row.credit : row.debit;
    const dir = isCredit ? 'INFLOW' : 'OUTFLOW';

    const availableCandidates = cashCandidates.filter((c) => !usedCashIds.has(c.id));
    const matchEval = evaluateStatementAutoMatch({
      statementDate: row.date,
      direction: dir,
      amountDecimal: amt,
      referenceNumber: row.reference,
      description: row.description,
      counterparty: row.counterparty,
      candidates: availableCandidates,
    });

    const isAuto = matchEval.suggestionStatus === 'AUTO_MATCHED' && matchEval.bestCandidateId !== null;
    const reconStatus = isAuto ? 'AUTO_MATCHED' : 'UNMATCHED';
    if (isAuto && matchEval.bestCandidateId) {
      usedCashIds.add(matchEval.bestCandidateId);
      autoMatched += 1;
    } else if (matchEval.suggestionStatus === 'SUGGESTED_AMBIGUOUS') {
      ambiguousSuggested += 1;
    }

    params.db
      .prepare(
        `INSERT INTO bank_transactions (
           id, tenant_id, company_id, bank_account_id, transaction_date, value_date,
           description, reference_number, debit_decimal, credit_decimal, currency_code,
           counterparty, reconciliation_status, matched_cash_tx_id,
           match_confidence, match_reason, suggested_cash_tx_id, suggestion_status,
           fingerprint, source, created_by
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        crypto.randomUUID(),
        params.tenantId,
        params.companyId,
        params.bankAccountId,
        row.date,
        row.date,
        row.description,
        row.reference,
        row.debit,
        row.credit,
        bank.currency_code,
        row.counterparty,
        reconStatus,
        isAuto ? matchEval.bestCandidateId : null,
        matchEval.confidence,
        matchEval.reason,
        matchEval.bestCandidateId,
        matchEval.suggestionStatus,
        row.fingerprint,
        params.sourceType ?? 'CSV_IMPORT',
        params.actorId
      );
    imported += 1;
  }

  return {
    importedCount: imported,
    duplicateCount: duplicate,
    autoMatchedCount: autoMatched,
    ambiguousSuggestedCount: ambiguousSuggested,
    headers,
    previewRows: parsedRows.slice(0, 25),
  };
}

export function createOrUpdateBankReconciliation(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  bankAccountId: string;
  periodCode: string;
  statementDate: string;
  statementOpeningBalance: string;
  statementClosingBalance: string;
  adjustedTimingDecimal?: string;
  explainedVarianceNotes?: string;
  actorId: string;
}) {
  const bank = params.db
    .prepare(`SELECT id, currency_code, balance_decimal FROM bank_accounts WHERE id = ? AND tenant_id = ? AND company_id = ?`)
    .get(params.bankAccountId, params.tenantId, params.companyId) as
    | { id: string; currency_code: string; balance_decimal: string }
    | undefined;
  if (!bank) {
    throw new Error('Rekening bank tidak ditemukan.');
  }

  const matchedRow = params.db
    .prepare(
      `SELECT COUNT(*) as cnt FROM bank_transactions
       WHERE bank_account_id = ? AND substr(transaction_date, 1, 7) = ? AND reconciliation_status IN ('AUTO_MATCHED','MANUAL_MATCHED','PARTIAL_MATCHED','RECONCILED')`
    )
    .get(params.bankAccountId, params.periodCode) as { cnt: number };

  const unmatchedRow = params.db
    .prepare(
      `SELECT COUNT(*) as cnt FROM bank_transactions
       WHERE bank_account_id = ? AND substr(transaction_date, 1, 7) = ? AND reconciliation_status = 'UNMATCHED'`
    )
    .get(params.bankAccountId, params.periodCode) as { cnt: number };

  const summaryMath = calculateReconciliationSummaryMath({
    statementClosingBalance: params.statementClosingBalance,
    bookClosingBalance: bank.balance_decimal,
    approvedTimingAdjustmentsDecimal: params.adjustedTimingDecimal ?? '0',
  });
  const diff = d(summaryMath.unreconciledDifference);
  const id = crypto.randomUUID();
  const status = diff.abs().greaterThan('0.01') && !params.explainedVarianceNotes?.trim() ? 'VARIANCE_OPEN' : 'IN_REVIEW';

  params.db
    .prepare(
      `INSERT INTO bank_reconciliations (
         id, tenant_id, company_id, bank_account_id, period_code, statement_date, currency_code,
         statement_opening_balance, statement_closing_balance, book_closing_balance, adjusted_ledger_balance,
         reconciled_difference, explained_variance_notes, matched_count, unmatched_count, status, created_by
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(bank_account_id, period_code) DO UPDATE SET
         statement_date = excluded.statement_date,
         statement_opening_balance = excluded.statement_opening_balance,
         statement_closing_balance = excluded.statement_closing_balance,
         book_closing_balance = excluded.book_closing_balance,
         adjusted_ledger_balance = excluded.adjusted_ledger_balance,
         reconciled_difference = excluded.reconciled_difference,
         explained_variance_notes = excluded.explained_variance_notes,
         matched_count = excluded.matched_count,
         unmatched_count = excluded.unmatched_count,
         status = CASE WHEN bank_reconciliations.status = 'LOCKED' THEN 'LOCKED' ELSE excluded.status END,
         updated_at = datetime('now')`
    )
    .run(
      id,
      params.tenantId,
      params.companyId,
      params.bankAccountId,
      params.periodCode,
      params.statementDate,
      bank.currency_code,
      toMoneyString(params.statementOpeningBalance),
      summaryMath.statementClosingBalance,
      summaryMath.bookClosingBalance,
      summaryMath.adjustedLedgerBalance,
      summaryMath.unreconciledDifference,
      params.explainedVarianceNotes ?? '',
      matchedRow.cnt,
      unmatchedRow.cnt,
      status,
      params.actorId
    );

  const saved = params.db
    .prepare(`SELECT id FROM bank_reconciliations WHERE bank_account_id = ? AND period_code = ?`)
    .get(params.bankAccountId, params.periodCode) as { id: string };

  return {
    id: saved.id,
    periodCode: params.periodCode,
    bookClosingBalance: summaryMath.bookClosingBalance,
    adjustedLedgerBalance: summaryMath.adjustedLedgerBalance,
    statementClosingBalance: summaryMath.statementClosingBalance,
    reconciledDifference: summaryMath.unreconciledDifference,
    matchedCount: matchedRow.cnt,
    unmatchedCount: unmatchedRow.cnt,
    status,
  };
}

export function reverseBankTransactionMatch(params: {
  db: DatabaseSync;
  bankTransactionId: string;
  reason: string;
  actorId: string;
}) {
  const bt = params.db.prepare(`SELECT * FROM bank_transactions WHERE id = ?`).get(params.bankTransactionId) as
    | Record<string, unknown>
    | undefined;
  if (!bt) throw new Error('Mutasi bank tidak ditemukan.');

  const periodLocked = params.db
    .prepare(
      `SELECT id, status FROM bank_reconciliations
       WHERE bank_account_id = ? AND period_code = ? AND status = 'LOCKED'`
    )
    .get(String(bt.bank_account_id), String(bt.transaction_date).slice(0, 7)) as { id: string; status: string } | undefined;
  if (periodLocked) {
    throw new Error('Periode rekonsiliasi sudah LOCKED. Lakukan kontrol pembukaan (Reopen) terlebih dahulu.');
  }

  const prevCashId = bt.matched_cash_tx_id ? String(bt.matched_cash_tx_id) : null;
  params.db.exec('BEGIN IMMEDIATE');
  try {
    params.db
      .prepare(
        `UPDATE bank_transactions
         SET matched_cash_tx_id = NULL, reconciliation_status = 'UNMATCHED',
             suggestion_status = 'REVERSED', match_reason = ?, matched_by = NULL, matched_at = NULL, updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(`Match dibatalkan: ${params.reason}`, params.bankTransactionId);

    if (prevCashId) {
      params.db
        .prepare(`UPDATE cash_transactions SET is_reconciled = 0, reconciled_at = NULL WHERE id = ?`)
        .run(prevCashId);
    }
    params.db.exec('COMMIT');
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }
  return { bankTransactionId: params.bankTransactionId, status: 'UNMATCHED', previousCashTxId: prevCashId };
}

export function reopenBankReconciliation(params: {
  db: DatabaseSync;
  reconciliationId: string;
  reason: string;
  actorId: string;
}) {
  const recon = params.db.prepare(`SELECT * FROM bank_reconciliations WHERE id = ?`).get(params.reconciliationId) as
    | Record<string, unknown>
    | undefined;
  if (!recon) throw new Error('Dokumen rekonsiliasi tidak ditemukan.');
  if (!params.reason.trim()) throw new Error('Alasan pembukaan kembali rekonsiliasi wajib diisi.');

  params.db
    .prepare(
      `UPDATE bank_reconciliations
       SET status = 'IN_REVIEW', reopen_reason = ?, reopened_by = ?, reopened_at = datetime('now'), updated_at = datetime('now')
       WHERE id = ?`
    )
    .run(params.reason, params.actorId, params.reconciliationId);

  return { id: params.reconciliationId, previousStatus: String(recon.status), status: 'IN_REVIEW' };
}

export function createDepositWithSchedule(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  bankName: string;
  depositNumber: string;
  currencyCode: string;
  principalDecimal: string;
  interestRatePct: string;
  startDate: string;
  maturityDate: string;
  dayCountConvention: 360 | 365;
  compoundingConvention: DepositCompoundingConvention;
  taxRatePct: string;
  earlyWithdrawalPenaltyPct: string;
  actorId: string;
}) {
  const calc = calculateDepositSchedule({
    principal: params.principalDecimal,
    annualInterestRatePct: params.interestRatePct,
    startDate: params.startDate,
    maturityDate: params.maturityDate,
    dayCountConvention: params.dayCountConvention,
    compoundingConvention: params.compoundingConvention,
    taxRatePct: params.taxRatePct,
    earlyWithdrawalPenaltyPct: params.earlyWithdrawalPenaltyPct,
    asOfDate: new Date().toISOString().slice(0, 10),
  });

  const depositId = crypto.randomUUID();
  params.db.exec('BEGIN IMMEDIATE');
  try {
    params.db
      .prepare(
        `INSERT INTO deposits (id, tenant_id, company_id, bank_name, deposit_number, currency_code, principal_decimal, interest_rate_pct, start_date, maturity_date, day_count_convention, compounding_convention, tax_rate_pct, early_withdrawal_penalty_pct, accrued_gross_interest_decimal, projected_net_interest_decimal, status, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`
      )
      .run(
        depositId,
        params.tenantId,
        params.companyId,
        params.bankName,
        params.depositNumber,
        params.currencyCode,
        toMoneyString(params.principalDecimal),
        params.interestRatePct,
        params.startDate,
        params.maturityDate,
        params.dayCountConvention,
        params.compoundingConvention,
        params.taxRatePct,
        params.earlyWithdrawalPenaltyPct,
        calc.accruedToDateGross,
        calc.netInterest,
        params.actorId
      );

    for (const row of calc.schedules) {
      params.db
        .prepare(
          `INSERT INTO deposit_schedules (id, tenant_id, company_id, deposit_id, period_no, accrual_date, days_count, opening_principal_decimal, gross_interest_decimal, tax_withheld_decimal, net_interest_decimal, closing_balance_decimal, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PROJECTED')`
        )
        .run(
          crypto.randomUUID(),
          params.tenantId,
          params.companyId,
          depositId,
          row.periodNo,
          row.accrualDate,
          row.daysCount,
          row.openingPrincipal,
          row.grossInterest,
          row.taxWithheld,
          row.netInterest,
          row.closingBalance
        );
    }
    params.db.exec('COMMIT');
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }

  return { id: depositId, calculation: calc };
}

export function createCreditFacility(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  lenderName: string;
  facilityCode: string;
  facilityType: 'TERM_LOAN' | 'REVOLVING' | 'WORKING_CAPITAL' | 'OVERDRAFT' | 'SYNDICATION' | 'LC_LINE';
  currencyCode: string;
  facilityLimitDecimal: string;
  commitmentFeePct: string;
  maturityDate: string;
  covenantMinDscr?: string | null;
  collateralReference?: string;
  actorId: string;
}) {
  const id = crypto.randomUUID();
  const limit = toMoneyString(params.facilityLimitDecimal);
  params.db
    .prepare(
      `INSERT INTO credit_facilities (
         id, tenant_id, company_id, lender_name, facility_code, facility_type, currency_code,
         facility_limit_decimal, drawn_amount_decimal, available_limit_decimal, commitment_fee_pct,
         maturity_date, covenant_min_dscr, collateral_reference, status, created_by
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '0.00', ?, ?, ?, ?, ?, 'ACTIVE', ?)`
    )
    .run(
      id,
      params.tenantId,
      params.companyId,
      params.lenderName,
      params.facilityCode.toUpperCase(),
      params.facilityType,
      params.currencyCode,
      limit,
      limit,
      params.commitmentFeePct,
      params.maturityDate,
      params.covenantMinDscr ?? null,
      params.collateralReference ?? '',
      params.actorId
    );
  return { id, facilityLimit: limit, availableLimit: limit };
}

export function createLoanWithSchedule(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  facilityId?: string | null;
  bankAccountId?: string | null;
  lenderName: string;
  loanNumber: string;
  facilityType: string;
  currencyCode: string;
  facilityLimitDecimal: string;
  principalDrawnDecimal: string;
  interestRateType: 'FIXED' | 'FLOATING';
  benchmarkRatePct: string;
  spreadPct: string;
  dayCountBasis: 360 | 365;
  dayCountConvention?: LoanDayCountConvention;
  amortizationMethod: LoanAmortizationMethod;
  repaymentFrequency: RepaymentFrequency;
  termMonths: number;
  gracePeriodMonths: number;
  startDate: string;
  maturityDate: string;
  covenantMinDscr?: string | null;
  actorId: string;
}) {
  const conv: LoanDayCountConvention =
    params.dayCountConvention ?? (params.dayCountBasis === 365 ? 'ACTUAL_365' : 'ACTUAL_360');
  const numericBasis: 360 | 365 = conv === 'ACTUAL_365' ? 365 : 360;
  const effectiveRate = d(params.benchmarkRatePct).plus(d(params.spreadPct));
  const drawn = d(params.principalDrawnDecimal);

  if (params.facilityId) {
    const fac = params.db
      .prepare(`SELECT id, available_limit_decimal, drawn_amount_decimal, facility_limit_decimal, status FROM credit_facilities WHERE id = ? AND tenant_id = ? AND company_id = ?`)
      .get(params.facilityId, params.tenantId, params.companyId) as Record<string, unknown> | undefined;
    if (!fac) throw new Error('Fasilitas kredit tidak ditemukan.');
    if (String(fac.status) !== 'ACTIVE') throw new Error('Fasilitas kredit tidak aktif.');
    if (drawn.greaterThan(d(String(fac.available_limit_decimal)))) {
      throw new Error(`Penarikan (${toMoneyString(drawn)}) melebihi sisa limit fasilitas kredit (${String(fac.available_limit_decimal)}).`);
    }
  }

  const sched = generateLoanAmortizationSchedule({
    principal: params.principalDrawnDecimal,
    annualInterestRatePct: effectiveRate.toFixed(4),
    termMonths: params.termMonths,
    gracePeriodMonths: params.gracePeriodMonths,
    amortizationMethod: params.amortizationMethod,
    repaymentFrequency: params.repaymentFrequency,
    dayCountBasis: numericBasis,
    dayCountConvention: conv,
    startDate: params.startDate,
  });

  const loanId = crypto.randomUUID();
  params.db.exec('BEGIN IMMEDIATE');
  try {
    params.db
      .prepare(
        `INSERT INTO loans (
           id, tenant_id, company_id, facility_id, bank_account_id, lender_name, loan_number, facility_type,
           currency_code, facility_limit_decimal, principal_drawn_decimal, outstanding_principal_decimal,
           interest_rate_type, benchmark_rate_pct, spread_pct, effective_interest_rate_pct,
           day_count_basis, day_count_convention, amortization_method, repayment_frequency,
           term_months, grace_period_months, covenant_min_dscr, start_date, maturity_date, status, created_by
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`
      )
      .run(
        loanId,
        params.tenantId,
        params.companyId,
        params.facilityId ?? null,
        params.bankAccountId ?? null,
        params.lenderName,
        params.loanNumber,
        params.facilityType,
        params.currencyCode,
        toMoneyString(params.facilityLimitDecimal),
        toMoneyString(params.principalDrawnDecimal),
        toMoneyString(params.principalDrawnDecimal),
        params.interestRateType,
        params.benchmarkRatePct,
        params.spreadPct,
        effectiveRate.toFixed(4),
        numericBasis,
        conv,
        params.amortizationMethod,
        params.repaymentFrequency,
        params.termMonths,
        params.gracePeriodMonths,
        params.covenantMinDscr ?? null,
        params.startDate,
        params.maturityDate,
        params.actorId
      );

    // Record initial drawdown & rate history
    const drawId = crypto.randomUUID();
    params.db
      .prepare(
        `INSERT INTO loan_drawdowns (id, tenant_id, company_id, loan_id, drawdown_date, amount_decimal, reference_number, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(drawId, params.tenantId, params.companyId, loanId, params.startDate, toMoneyString(drawn), `INIT-${params.loanNumber}`, params.actorId);

    params.db
      .prepare(
        `INSERT INTO interest_rate_histories (id, tenant_id, company_id, entity_type, entity_id, effective_date, benchmark_rate_pct, spread_pct, total_rate_pct, source_reference, created_by)
         VALUES (?, ?, ?, 'LOAN', ?, ?, ?, ?, ?, 'INITIAL_ORIGINATION', ?)`
      )
      .run(crypto.randomUUID(), params.tenantId, params.companyId, loanId, params.startDate, params.benchmarkRatePct, params.spreadPct, effectiveRate.toFixed(4), params.actorId);

    if (params.facilityId) {
      params.db
        .prepare(
          `UPDATE credit_facilities
           SET drawn_amount_decimal = printf('%.2f', CAST(drawn_amount_decimal AS REAL) + ?),
               available_limit_decimal = printf('%.2f', CAST(available_limit_decimal AS REAL) - ?),
               updated_at = datetime('now')
           WHERE id = ?`
        )
        .run(Number(drawn.toFixed(2)), Number(drawn.toFixed(2)), params.facilityId);
    }

    if (params.bankAccountId) {
      postLinkedCashTransaction({
        db: params.db,
        tenantId: params.tenantId,
        companyId: params.companyId,
        bankAccountId: params.bankAccountId,
        direction: 'INFLOW',
        category: 'FINANCING',
        directLineType: 'DEBT_DRAWDOWN',
        description: `Pencairan Pinjaman ${params.loanNumber} (${params.lenderName})`,
        counterparty: params.lenderName,
        currencyCode: params.currencyCode,
        amountDecimal: toMoneyString(drawn),
        transactionDate: params.startDate,
        referenceNumber: params.loanNumber,
        sourceModule: 'LOAN_DRAWDOWN',
        sourceRecordId: drawId,
        actorId: params.actorId,
      });
    }

    for (const inst of sched.installments) {
      params.db
        .prepare(
          `INSERT INTO loan_schedules (id, tenant_id, company_id, loan_id, installment_no, due_date, opening_principal_decimal, principal_due_decimal, interest_due_decimal, total_installment_decimal, closing_principal_decimal, is_grace_period, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SCHEDULED')`
        )
        .run(
          crypto.randomUUID(),
          params.tenantId,
          params.companyId,
          loanId,
          inst.installmentNo,
          inst.dueDate,
          inst.openingPrincipal,
          inst.principalDue,
          inst.interestDue,
          inst.totalInstallment,
          inst.closingPrincipal,
          inst.isGracePeriod ? 1 : 0
        );
    }

    params.db.exec('COMMIT');
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }

  return { id: loanId, schedule: sched };
}

export function recordLoanDrawdown(params: {
  db: DatabaseSync;
  loanId: string;
  drawdownDate: string;
  amountDecimal: string;
  bankAccountId?: string | null;
  referenceNumber?: string;
  actorId: string;
}) {
  const loan = params.db.prepare(`SELECT * FROM loans WHERE id = ?`).get(params.loanId) as Record<string, unknown> | undefined;
  if (!loan) throw new Error('Pinjaman tidak ditemukan.');

  const amt = d(params.amountDecimal);
  if (amt.lessThanOrEqualTo(0)) throw new Error('Nominal penarikan harus > 0.');

  const limit = d(String(loan.facility_limit_decimal));
  const drawnSoFar = d(String(loan.principal_drawn_decimal));
  const remainingLimit = limit.minus(drawnSoFar);
  if (amt.greaterThan(remainingLimit)) {
    throw new Error(`Penarikan (${toMoneyString(amt)}) melebihi sisa limit plafon pinjaman (${toMoneyString(remainingLimit)}).`);
  }

  if (loan.facility_id) {
    const fac = params.db
      .prepare(`SELECT available_limit_decimal FROM credit_facilities WHERE id = ?`)
      .get(String(loan.facility_id)) as { available_limit_decimal: string } | undefined;
    if (fac && amt.greaterThan(d(fac.available_limit_decimal))) {
      throw new Error(`Penarikan melebihi sisa limit fasilitas kredit induk (${fac.available_limit_decimal}).`);
    }
  }

  const drawId = crypto.randomUUID();
  const newDrawn = drawnSoFar.plus(amt);
  const newOut = d(String(loan.outstanding_principal_decimal)).plus(amt);

  params.db.exec('BEGIN IMMEDIATE');
  try {
    params.db
      .prepare(
        `INSERT INTO loan_drawdowns (id, tenant_id, company_id, loan_id, drawdown_date, amount_decimal, reference_number, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        drawId,
        String(loan.tenant_id),
        String(loan.company_id),
        params.loanId,
        params.drawdownDate,
        toMoneyString(amt),
        params.referenceNumber ?? '',
        params.actorId
      );

    params.db
      .prepare(
        `UPDATE loans SET principal_drawn_decimal = ?, outstanding_principal_decimal = ?, status = 'ACTIVE', updated_at = datetime('now') WHERE id = ?`
      )
      .run(toMoneyString(newDrawn), toMoneyString(newOut), params.loanId);

    if (loan.facility_id) {
      params.db
        .prepare(
          `UPDATE credit_facilities
           SET drawn_amount_decimal = printf('%.2f', CAST(drawn_amount_decimal AS REAL) + ?),
               available_limit_decimal = printf('%.2f', CAST(available_limit_decimal AS REAL) - ?),
               updated_at = datetime('now')
           WHERE id = ?`
        )
        .run(Number(amt.toFixed(2)), Number(amt.toFixed(2)), String(loan.facility_id));
    }

    const targetBank = params.bankAccountId ?? (loan.bank_account_id ? String(loan.bank_account_id) : null);
    let postedCashTxId: string | null = null;
    if (targetBank) {
      const posted = postLinkedCashTransaction({
        db: params.db,
        tenantId: String(loan.tenant_id),
        companyId: String(loan.company_id),
        bankAccountId: targetBank,
        direction: 'INFLOW',
        category: 'FINANCING',
        directLineType: 'DEBT_DRAWDOWN',
        description: `Drawdown Tambahan Pinjaman ${String(loan.loan_number)}`,
        counterparty: String(loan.lender_name),
        currencyCode: String(loan.currency_code),
        amountDecimal: toMoneyString(amt),
        transactionDate: params.drawdownDate,
        referenceNumber: params.referenceNumber ?? String(loan.loan_number),
        sourceModule: 'LOAN_DRAWDOWN',
        sourceRecordId: drawId,
        actorId: params.actorId,
      });
      postedCashTxId = posted.cashTransactionId;
    }

    params.db.exec('COMMIT');
    return {
      drawdownId: drawId,
      newPrincipalDrawn: toMoneyString(newDrawn),
      newOutstandingPrincipal: toMoneyString(newOut),
      cashTransactionId: postedCashTxId,
    };
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }
}

export function resetLoanFloatingInterestRate(params: {
  db: DatabaseSync;
  loanId: string;
  effectiveDate: string;
  benchmarkRatePct: string;
  spreadPct: string;
  sourceReference?: string;
  actorId: string;
}) {
  const loan = params.db.prepare(`SELECT * FROM loans WHERE id = ?`).get(params.loanId) as Record<string, unknown> | undefined;
  if (!loan) throw new Error('Pinjaman tidak ditemukan.');

  const newTotalRate = d(params.benchmarkRatePct).plus(d(params.spreadPct));
  const conv = (String(loan.day_count_convention || '') || (Number(loan.day_count_basis) === 365 ? 'ACTUAL_365' : 'ACTUAL_360')) as LoanDayCountConvention;
  const numericBasis: 360 | 365 = conv === 'ACTUAL_365' ? 365 : 360;

  const remainingSched = params.db
    .prepare(`SELECT * FROM loan_schedules WHERE loan_id = ? AND status = 'SCHEDULED' ORDER BY installment_no ASC`)
    .all(params.loanId) as Array<Record<string, unknown>>;

  const historyId = crypto.randomUUID();
  params.db.exec('BEGIN IMMEDIATE');
  try {
    params.db
      .prepare(
        `INSERT INTO interest_rate_histories (id, tenant_id, company_id, entity_type, entity_id, effective_date, benchmark_rate_pct, spread_pct, total_rate_pct, source_reference, created_by)
         VALUES (?, ?, ?, 'LOAN', ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        historyId,
        String(loan.tenant_id),
        String(loan.company_id),
        params.loanId,
        params.effectiveDate,
        params.benchmarkRatePct,
        params.spreadPct,
        newTotalRate.toFixed(4),
        params.sourceReference ?? 'RATE_RESET',
        params.actorId
      );

    params.db
      .prepare(
        `UPDATE loans SET benchmark_rate_pct = ?, spread_pct = ?, effective_interest_rate_pct = ?, updated_at = datetime('now') WHERE id = ?`
      )
      .run(params.benchmarkRatePct, params.spreadPct, newTotalRate.toFixed(4), params.loanId);

    if (remainingSched.length > 0 && d(String(loan.outstanding_principal_decimal)).greaterThan(0)) {
      const freqMonths =
        String(loan.repayment_frequency) === 'QUARTERLY'
          ? 3
          : String(loan.repayment_frequency) === 'SEMI_ANNUAL'
            ? 6
            : String(loan.repayment_frequency) === 'ANNUAL'
              ? 12
              : 1;
      const newSched = generateLoanAmortizationSchedule({
        principal: String(loan.outstanding_principal_decimal),
        annualInterestRatePct: newTotalRate.toFixed(4),
        termMonths: remainingSched.length * freqMonths,
        gracePeriodMonths: 0,
        amortizationMethod: String(loan.amortization_method) as LoanAmortizationMethod,
        repaymentFrequency: String(loan.repayment_frequency) as RepaymentFrequency,
        dayCountBasis: numericBasis,
        dayCountConvention: conv,
        startDate: params.effectiveDate,
      });

      for (let i = 0; i < remainingSched.length && i < newSched.installments.length; i += 1) {
        const oldRow = remainingSched[i];
        const recalc = newSched.installments[i];
        params.db
          .prepare(
            `UPDATE loan_schedules
             SET opening_principal_decimal = ?, principal_due_decimal = ?, interest_due_decimal = ?, total_installment_decimal = ?, closing_principal_decimal = ?
             WHERE id = ?`
          )
          .run(
            recalc.openingPrincipal,
            recalc.principalDue,
            recalc.interestDue,
            recalc.totalInstallment,
            recalc.closingPrincipal,
            String(oldRow.id)
          );
      }
    }

    params.db.exec('COMMIT');
    return { historyId, effectiveInterestRatePct: newTotalRate.toFixed(4), recalculatedInstallments: remainingSched.length };
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }
}

export function recordLoanRepayment(params: {
  db: DatabaseSync;
  loanId: string;
  paymentDate: string;
  principalPaidDecimal: string;
  interestPaidDecimal: string;
  feePaidDecimal?: string;
  bankAccountId?: string | null;
  referenceNumber?: string;
  actorId: string;
}) {
  const loan = params.db.prepare(`SELECT * FROM loans WHERE id = ?`).get(params.loanId) as
    | Record<string, unknown>
    | undefined;
  if (!loan) {
    throw new Error('Pinjaman tidak ditemukan.');
  }

  const pPaid = d(params.principalPaidDecimal);
  const iPaid = d(params.interestPaidDecimal);
  const fPaid = d(params.feePaidDecimal ?? '0');
  const currentOut = d(String(loan.outstanding_principal_decimal));

  if (pPaid.greaterThan(currentOut)) {
    throw new Error('Pembayaran pokok melebihi sisa saldo pokok pinjaman.');
  }

  const totalPaid = pPaid.plus(iPaid).plus(fPaid);
  const roll = calculateDebtRollForward({
    openingDebt: String(loan.outstanding_principal_decimal),
    drawdowns: [],
    principalRepayments: [pPaid.toFixed(2)],
  });
  const nextStatus = new Decimal(roll.closingDebt).lessThanOrEqualTo('0.01') ? 'SETTLED' : 'ACTIVE';
  const repaymentId = crypto.randomUUID();

  params.db.exec('BEGIN IMMEDIATE');
  try {
    params.db
      .prepare(
        `INSERT INTO loan_repayments (id, tenant_id, company_id, loan_id, payment_date, principal_paid_decimal, interest_paid_decimal, fee_paid_decimal, total_paid_decimal, reference_number, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        repaymentId,
        String(loan.tenant_id),
        String(loan.company_id),
        params.loanId,
        params.paymentDate,
        toMoneyString(pPaid),
        toMoneyString(iPaid),
        toMoneyString(fPaid),
        toMoneyString(totalPaid),
        params.referenceNumber ?? '',
        params.actorId
      );

    params.db
      .prepare(
        `UPDATE loans SET outstanding_principal_decimal = ?, status = ?, updated_at = datetime('now') WHERE id = ?`
      )
      .run(roll.closingDebt, nextStatus, params.loanId);

    // Update credit facility available limit if REVOLVING
    if (loan.facility_id && pPaid.greaterThan(0)) {
      const fac = params.db
        .prepare(`SELECT facility_type FROM credit_facilities WHERE id = ?`)
        .get(String(loan.facility_id)) as { facility_type: string } | undefined;
      if (fac && ['REVOLVING', 'WORKING_CAPITAL', 'OVERDRAFT'].includes(fac.facility_type)) {
        params.db
          .prepare(
            `UPDATE credit_facilities
             SET drawn_amount_decimal = printf('%.2f', MAX(0, CAST(drawn_amount_decimal AS REAL) - ?)),
                 available_limit_decimal = printf('%.2f', MIN(CAST(facility_limit_decimal AS REAL), CAST(available_limit_decimal AS REAL) + ?)),
                 updated_at = datetime('now')
             WHERE id = ?`
          )
          .run(Number(pPaid.toFixed(2)), Number(pPaid.toFixed(2)), String(loan.facility_id));
      }
    }

    // Progress next SCHEDULED / PARTIAL installment rows sequentially
    let remainingPrincipalToApply = pPaid;
    const schedRows = params.db
      .prepare(`SELECT id, principal_due_decimal FROM loan_schedules WHERE loan_id = ? AND status IN ('SCHEDULED','PARTIAL','OVERDUE') ORDER BY installment_no ASC`)
      .all(params.loanId) as Array<{ id: string; principal_due_decimal: string }>;

    for (const row of schedRows) {
      if (remainingPrincipalToApply.lessThanOrEqualTo(0) && iPaid.lessThanOrEqualTo(0)) break;
      const pDue = d(row.principal_due_decimal);
      if (pDue.lessThanOrEqualTo(0) && iPaid.greaterThan(0)) {
        params.db.prepare(`UPDATE loan_schedules SET status = 'PAID' WHERE id = ?`).run(row.id);
        break;
      }
      if (remainingPrincipalToApply.greaterThanOrEqualTo(pDue)) {
        params.db.prepare(`UPDATE loan_schedules SET status = 'PAID' WHERE id = ?`).run(row.id);
        remainingPrincipalToApply = remainingPrincipalToApply.minus(pDue);
      } else if (remainingPrincipalToApply.greaterThan(0)) {
        params.db.prepare(`UPDATE loan_schedules SET status = 'PARTIAL' WHERE id = ?`).run(row.id);
        remainingPrincipalToApply = new Decimal(0);
      }
    }

    let postedCashTxId: string | null = null;
    if (params.bankAccountId && totalPaid.greaterThan(0)) {
      const posted = postLinkedCashTransaction({
        db: params.db,
        tenantId: String(loan.tenant_id),
        companyId: String(loan.company_id),
        bankAccountId: params.bankAccountId,
        direction: 'OUTFLOW',
        category: 'FINANCING',
        directLineType: 'DEBT_SERVICE',
        description: `Pembayaran Angsuran Pinjaman ${String(loan.loan_number)} (Pokok ${toMoneyString(pPaid)}, Bunga ${toMoneyString(iPaid)})`,
        counterparty: String(loan.lender_name),
        currencyCode: String(loan.currency_code),
        amountDecimal: toMoneyString(totalPaid),
        transactionDate: params.paymentDate,
        referenceNumber: params.referenceNumber ?? String(loan.loan_number),
        sourceModule: 'LOAN_REPAYMENT',
        sourceRecordId: repaymentId,
        actorId: params.actorId,
      });
      postedCashTxId = posted.cashTransactionId;
    }

    params.db.exec('COMMIT');
    return { loanId: params.loanId, repaymentId, rollForward: roll, status: nextStatus, cashTransactionId: postedCashTxId };
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }
}

export function settleDeposit(params: {
  db: DatabaseSync;
  depositId: string;
  settlementType: 'MATURED' | 'WITHDRAWN_EARLY';
  settlementDate: string;
  bankAccountId?: string | null;
  actorId: string;
}) {
  const dep = params.db.prepare(`SELECT * FROM deposits WHERE id = ?`).get(params.depositId) as Record<string, unknown> | undefined;
  if (!dep) throw new Error('Deposito tidak ditemukan.');
  if (String(dep.status) !== 'ACTIVE') throw new Error(`Deposito berstatus ${String(dep.status)}, tidak dapat dicairkan lagi.`);

  const calc = calculateDepositSchedule({
    principal: String(dep.principal_decimal),
    annualInterestRatePct: String(dep.interest_rate_pct),
    startDate: String(dep.start_date),
    maturityDate: String(dep.maturity_date),
    dayCountConvention: Number(dep.day_count_convention) === 360 ? 360 : 365,
    compoundingConvention: String(dep.compounding_convention) as DepositCompoundingConvention,
    taxRatePct: String(dep.tax_rate_pct),
    earlyWithdrawalPenaltyPct: String(dep.early_withdrawal_penalty_pct),
    asOfDate: params.settlementDate,
  });

  const proceeds = params.settlementType === 'MATURED' ? calc.maturityProceeds : calc.earlyWithdrawalNetProceeds;
  params.db.exec('BEGIN IMMEDIATE');
  try {
    params.db
      .prepare(`UPDATE deposits SET status = ?, updated_at = datetime('now') WHERE id = ?`)
      .run(params.settlementType, params.depositId);

    params.db
      .prepare(`UPDATE deposit_schedules SET status = 'PAID' WHERE deposit_id = ? AND status = 'PROJECTED'`)
      .run(params.depositId);

    let cashTransactionId: string | null = null;
    if (params.bankAccountId) {
      const posted = postLinkedCashTransaction({
        db: params.db,
        tenantId: String(dep.tenant_id),
        companyId: String(dep.company_id),
        bankAccountId: params.bankAccountId,
        direction: 'INFLOW',
        category: 'INVESTING',
        directLineType: 'INVESTMENT_INCOME',
        description: `Pencairan Deposito ${String(dep.deposit_number)} (${params.settlementType})`,
        counterparty: String(dep.bank_name),
        currencyCode: String(dep.currency_code),
        amountDecimal: proceeds,
        transactionDate: params.settlementDate,
        referenceNumber: String(dep.deposit_number),
        sourceModule: 'DEPOSIT_MATURITY',
        sourceRecordId: params.depositId,
        actorId: params.actorId,
      });
      cashTransactionId = posted.cashTransactionId;
    }

    params.db.exec('COMMIT');
    return { depositId: params.depositId, status: params.settlementType, proceeds, cashTransactionId };
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }
}

export function upsertFxExposure(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  foreignCurrency: string;
  reportingCurrency: string;
  foreignAssetsDecimal: string;
  foreignLiabilitiesDecimal: string;
  spotRateDecimal: string;
  hedgeCoveragePct: string;
  asOfDate: string;
}) {
  const calc = calculateFxExposureAndImpact({
    foreignAssets: params.foreignAssetsDecimal,
    foreignLiabilities: params.foreignLiabilitiesDecimal,
    spotRate: params.spotRateDecimal,
    shockPct: '10',
  });
  const id = crypto.randomUUID();
  params.db
    .prepare(
      `INSERT INTO fx_exposures (id, tenant_id, company_id, as_of_date, foreign_currency, reporting_currency, foreign_assets_decimal, foreign_liabilities_decimal, net_exposure_foreign_decimal, spot_rate_decimal, net_exposure_reporting_decimal, hedge_coverage_pct, shock_10pct_impact_decimal)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      params.tenantId,
      params.companyId,
      params.asOfDate,
      params.foreignCurrency,
      params.reportingCurrency,
      toMoneyString(params.foreignAssetsDecimal),
      toMoneyString(params.foreignLiabilitiesDecimal),
      calc.netExposureForeign,
      params.spotRateDecimal,
      calc.netExposureReporting,
      params.hedgeCoveragePct,
      calc.fxImpactReporting
    );
  return { id, ...calc };
}

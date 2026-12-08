import Decimal from 'decimal.js';
import { d, toMoneyString } from './decimalUtils';

export interface ParsedStatementRow {
  date: string;
  valueDate: string;
  description: string;
  reference: string;
  debit: string;
  credit: string;
  counterparty: string;
  rawLineNo: number;
}

/**
 * RFC-4180 compliant CSV parser handling quoted fields containing commas,
 * escaped quotes (""), and CRLF/LF line endings.
 */
export function parseRfc4180Csv(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i += 1) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }
  return rows;
}

export interface MatchCandidateInput {
  id: string;
  direction: 'INFLOW' | 'OUTFLOW';
  amountDecimal: string;
  transactionDate: string;
  referenceNumber?: string | null;
  description?: string;
  counterparty?: string;
}

export interface MatchScoringResult {
  bestCandidateId: string | null;
  confidence: number;
  reason: string;
  suggestionStatus: 'NONE' | 'SUGGESTED_SINGLE' | 'SUGGESTED_AMBIGUOUS' | 'AUTO_MATCHED';
  candidateIds: string[];
}

function diffDaysAbs(isoA: string, isoB: string): number {
  const a = new Date(`${isoA.slice(0, 10)}T00:00:00Z`).getTime();
  const b = new Date(`${isoB.slice(0, 10)}T00:00:00Z`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 999;
  return Math.abs(Math.round((a - b) / 86_400_000));
}

export function evaluateStatementAutoMatch(params: {
  statementDate: string;
  direction: 'INFLOW' | 'OUTFLOW';
  amountDecimal: string;
  referenceNumber: string;
  description: string;
  counterparty: string;
  candidates: MatchCandidateInput[];
}): MatchScoringResult {
  const stmtAmt = d(params.amountDecimal);
  if (stmtAmt.lessThanOrEqualTo(0)) {
    return { bestCandidateId: null, confidence: 0, reason: 'Nominal statement 0', suggestionStatus: 'NONE', candidateIds: [] };
  }

  const scored: Array<{ id: string; score: number; reason: string }> = [];
  const normRef = params.referenceNumber.trim().toLowerCase();
  const normDesc = params.description.trim().toLowerCase();
  const normCp = params.counterparty.trim().toLowerCase();

  for (const c of params.candidates) {
    if (c.direction !== params.direction) continue;
    const candAmt = d(c.amountDecimal);
    const amtDiff = stmtAmt.minus(candAmt).abs();
    if (amtDiff.greaterThan('0.01')) continue; // exact amount tolerance <= 0.01

    const dayDiff = diffDaysAbs(params.statementDate, c.transactionDate);
    if (dayDiff > 7) continue;

    let score = 70;
    const reasons: string[] = ['Nominal cocok eksak'];

    if (dayDiff === 0) {
      score += 12;
      reasons.push('tanggal sama');
    } else if (dayDiff <= 3) {
      score += 8;
      reasons.push(`selisih ${dayDiff} hari`);
    } else {
      score += 2;
      reasons.push(`selisih ${dayDiff} hari`);
    }

    const candRef = (c.referenceNumber ?? '').trim().toLowerCase();
    if (normRef && candRef && (normRef === candRef || normRef.includes(candRef) || candRef.includes(normRef))) {
      score += 16;
      reasons.push('referensi cocok');
    }

    const candCp = (c.counterparty ?? '').trim().toLowerCase();
    const candDesc = (c.description ?? '').trim().toLowerCase();
    if (normCp && candCp && (normCp.includes(candCp) || candCp.includes(normCp))) {
      score += 7;
      reasons.push('counterparty cocok');
    } else if (normDesc && candDesc && (normDesc.includes(candDesc.slice(0, 12)) || candDesc.includes(normDesc.slice(0, 12)))) {
      score += 5;
      reasons.push('deskripsi mirip');
    }

    scored.push({ id: c.id, score: Math.min(100, score), reason: reasons.join(' + ') });
  }

  if (scored.length === 0) {
    return {
      bestCandidateId: null,
      confidence: 0,
      reason: 'Tidak ditemukan transaksi kas internal yang cocok dalam toleransi nominal & ±7 hari.',
      suggestionStatus: 'NONE',
      candidateIds: [],
    };
  }

  scored.sort((a, b) => b.score - a.score);
  const top = scored[0];
  const nearTies = scored.filter((s) => Math.abs(s.score - top.score) <= 5 && s.score >= 70);

  if (nearTies.length > 1) {
    return {
      bestCandidateId: top.id,
      confidence: top.score,
      reason: `Ambigu (${nearTies.length} kandidat serupa): ${top.reason}`,
      suggestionStatus: 'SUGGESTED_AMBIGUOUS',
      candidateIds: nearTies.map((t) => t.id),
    };
  }

  if (top.score >= 85) {
    return {
      bestCandidateId: top.id,
      confidence: top.score,
      reason: top.reason,
      suggestionStatus: 'AUTO_MATCHED',
      candidateIds: [top.id],
    };
  }

  return {
    bestCandidateId: top.id,
    confidence: top.score,
    reason: top.reason,
    suggestionStatus: 'SUGGESTED_SINGLE',
    candidateIds: [top.id],
  };
}

export function calculateReconciliationSummaryMath(params: {
  statementClosingBalance: string;
  bookClosingBalance: string;
  approvedTimingAdjustmentsDecimal?: string;
}): {
  statementClosingBalance: string;
  bookClosingBalance: string;
  adjustedLedgerBalance: string;
  unreconciledDifference: string;
  isBalanced: boolean;
} {
  const stmtClose = d(params.statementClosingBalance);
  const bookClose = d(params.bookClosingBalance);
  const adj = d(params.approvedTimingAdjustmentsDecimal ?? '0');
  const adjustedLedger = bookClose.plus(adj);
  const diff = stmtClose.minus(adjustedLedger);
  return {
    statementClosingBalance: toMoneyString(stmtClose),
    bookClosingBalance: toMoneyString(bookClose),
    adjustedLedgerBalance: toMoneyString(adjustedLedger),
    unreconciledDifference: toMoneyString(diff),
    isBalanced: diff.abs().lessThanOrEqualTo('0.01'),
  };
}

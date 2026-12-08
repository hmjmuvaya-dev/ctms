import Decimal from 'decimal.js';
import { CashTransaction, CurrencyCode, ExchangeRate } from '../../types/ctms';
import {
  CalculationMetadata,
  CashFlowGrouping,
  DirectCashFlowPeriodRow,
  DirectCashFlowReportResult,
  DirectCashFlowSectionSummary,
} from './calculation-types';
import { convertCurrencySafe } from './currency-conversion';
import { d, roundMoney } from './rounding';

function getWeekKey(dateStr: string): string {
  const dt = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return dateStr.slice(0, 7);
  const jan1 = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const days = Math.floor((dt.getTime() - jan1.getTime()) / 86400000);
  const week = Math.ceil((days + jan1.getUTCDay() + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

function getPeriodKey(dateStr: string, grouping: CashFlowGrouping): string {
  if (grouping === 'DAILY') return dateStr.slice(0, 10);
  if (grouping === 'WEEKLY') return getWeekKey(dateStr);
  if (grouping === 'QUARTERLY') {
    const year = dateStr.slice(0, 4);
    const month = Number(dateStr.slice(5, 7)) || 1;
    const q = Math.ceil(month / 3);
    return `${year}-Q${q}`;
  }
  if (grouping === 'ANNUAL') return dateStr.slice(0, 4);
  return dateStr.slice(0, 7);
}

export function calculateDirectCashFlowReport(params: {
  transactions: CashTransaction[];
  beginningCash: string;
  reportingCurrency: CurrencyCode;
  rates: ExchangeRate[];
  grouping?: CashFlowGrouping;
  startDate?: string;
  endDate?: string;
  excludeIntercompany?: boolean;
}): CalculationMetadata<DirectCashFlowReportResult> {
  const {
    transactions,
    beginningCash,
    reportingCurrency,
    rates,
    grouping = 'MONTHLY',
    startDate = '1900-01-01',
    endDate = '2999-12-31',
    excludeIntercompany = false,
  } = params;

  const approved = transactions.filter((t) => {
    if (t.status !== 'APPROVED') return false;
    if (t.isInternalTransfer || t.sourceType === 'INTERNAL_TRANSFER') return false;
    if (excludeIntercompany && t.isIntercompany) return false;
    const effDate = t.valueDate || t.transactionDate;
    return effDate >= startDate && effDate <= endDate;
  });

  let totalInflow = new Decimal(0);
  let totalOutflow = new Decimal(0);

  const sectionAccum: Record<
    'OPERATING' | 'INVESTING' | 'FINANCING',
    {
      inflows: Decimal;
      outflows: Decimal;
      lines: Map<string, { inflows: Decimal; outflows: Decimal; ids: string[] }>;
    }
  > = {
    OPERATING: { inflows: new Decimal(0), outflows: new Decimal(0), lines: new Map() },
    INVESTING: { inflows: new Decimal(0), outflows: new Decimal(0), lines: new Map() },
    FINANCING: { inflows: new Decimal(0), outflows: new Decimal(0), lines: new Map() },
  };

  const periodAccum = new Map<string, { inflows: Decimal; outflows: Decimal; ids: string[] }>();
  const unconvertedIds: string[] = [];
  const includedIds: string[] = [];

  for (const tx of approved) {
    const conv = convertCurrencySafe(tx.amountDecimal, tx.currencyCode, reportingCurrency, rates, tx.transactionDate);
    if (conv.conversionMethod === 'UNAVAILABLE' || conv.convertedAmount === null) {
      unconvertedIds.push(tx.id);
      continue;
    }

    includedIds.push(tx.id);
    const amt = d(conv.convertedAmount);
    if (tx.direction === 'INFLOW') totalInflow = totalInflow.plus(amt);
    else totalOutflow = totalOutflow.plus(amt);

    const sec = sectionAccum[tx.category];
    if (tx.direction === 'INFLOW') sec.inflows = sec.inflows.plus(amt);
    else sec.outflows = sec.outflows.plus(amt);

    const lineEntry = sec.lines.get(tx.directLineType) ?? {
      inflows: new Decimal(0),
      outflows: new Decimal(0),
      ids: [],
    };
    if (tx.direction === 'INFLOW') lineEntry.inflows = lineEntry.inflows.plus(amt);
    else lineEntry.outflows = lineEntry.outflows.plus(amt);
    lineEntry.ids.push(tx.id);
    sec.lines.set(tx.directLineType, lineEntry);

    const effDate = tx.valueDate || tx.transactionDate;
    const pKey = getPeriodKey(effDate, grouping);
    const pEntry = periodAccum.get(pKey) ?? {
      inflows: new Decimal(0),
      outflows: new Decimal(0),
      ids: [],
    };
    if (tx.direction === 'INFLOW') pEntry.inflows = pEntry.inflows.plus(amt);
    else pEntry.outflows = pEntry.outflows.plus(amt);
    pEntry.ids.push(tx.id);
    periodAccum.set(pKey, pEntry);
  }

  const netOperating = sectionAccum.OPERATING.inflows.minus(sectionAccum.OPERATING.outflows);
  const netInvesting = sectionAccum.INVESTING.inflows.minus(sectionAccum.INVESTING.outflows);
  const netFinancing = sectionAccum.FINANCING.inflows.minus(sectionAccum.FINANCING.outflows);
  const netCashFlow = netOperating.plus(netInvesting).plus(netFinancing);
  const begCash = d(beginningCash);
  const endingCash = begCash.plus(netCashFlow);

  const sections: DirectCashFlowSectionSummary[] = (['OPERATING', 'INVESTING', 'FINANCING'] as const).map((section) => {
    const entry = sectionAccum[section];
    return {
      section,
      inflows: roundMoney(entry.inflows),
      outflows: roundMoney(entry.outflows),
      netCashFlow: roundMoney(entry.inflows.minus(entry.outflows)),
      byLineType: Array.from(entry.lines.entries()).map(([directLineType, l]) => ({
        directLineType,
        inflows: roundMoney(l.inflows),
        outflows: roundMoney(l.outflows),
        netAmount: roundMoney(l.inflows.minus(l.outflows)),
        transactionIds: l.ids,
      })),
    };
  });

  const periods: DirectCashFlowPeriodRow[] = Array.from(periodAccum.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([periodKey, p]) => ({
      periodKey,
      inflows: roundMoney(p.inflows),
      outflows: roundMoney(p.outflows),
      netCashFlow: roundMoney(p.inflows.minus(p.outflows)),
      transactionIds: p.ids,
    }));

  return {
    formula_code: 'CTMS_CASH_FLOW_DIRECT',
    formula_version: '1.1.0',
    calculation_date: new Date().toISOString().slice(0, 10),
    source_record_ids: includedIds,
    currency: reportingCurrency,
    precision: 2,
    result: {
      reportingCurrency,
      grouping,
      startDate,
      endDate,
      beginningCash: roundMoney(begCash),
      totalInflow: roundMoney(totalInflow),
      totalOutflow: roundMoney(totalOutflow),
      netOperatingCashFlow: roundMoney(netOperating),
      netInvestingCashFlow: roundMoney(netInvesting),
      netFinancingCashFlow: roundMoney(netFinancing),
      netCashFlow: roundMoney(netCashFlow),
      endingCash: roundMoney(endingCash),
      sections,
      periods,
      unconvertedTransactionIds: unconvertedIds,
      includedTransactionIds: includedIds,
    },
  };
}

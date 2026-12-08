import Decimal from 'decimal.js';
import { d, safeDiv, toMoneyString } from './decimalUtils';

export interface AgingInvoiceInput {
  id: string;
  counterpartyName: string;
  invoiceNumber: string;
  dueDate: string;
  currencyCode: string;
  outstandingAmount: string;
  status?: string;
}

export interface AgingBucketsSummary {
  referenceDate: string;
  current: string;
  bucket1to30: string;
  bucket31to60: string;
  bucket61to90: string;
  bucket91to120: string;
  bucketOver120: string;
  totalOutstanding: string;
  invoiceCount: number;
  overdueRatioPct: string | null;
}

export interface CollectionForecastInput {
  invoiceId: string;
  outstandingAmount: string;
  probability: string; // 0..1
  manualAdjustment?: string;
  scenarioCase: 'OPTIMISTIC' | 'BASE' | 'CONSERVATIVE';
}

export interface InventoryMovementInput {
  id: string;
  movementDate: string;
  movementType: 'OPENING' | 'RECEIPT' | 'ISSUE' | 'TRANSFER_IN' | 'TRANSFER_OUT' | 'ADJUSTMENT';
  quantity: string;
  unitCost: string;
}

export interface InventoryValuationResult {
  valuationMethod: 'FIFO' | 'WEIGHTED_AVERAGE';
  quantityOnHand: string;
  averageUnitCost: string;
  totalInventoryValue: string;
  cogsRecognized: string;
  unfulfilledIssueQty: string;
  remainingLayers: Array<{ quantity: string; unitCost: string; layerValue: string }>;
}

function diffDays(laterIso: string, earlierIso: string): number {
  const later = new Date(`${laterIso.slice(0, 10)}T00:00:00Z`).getTime();
  const earlier = new Date(`${earlierIso.slice(0, 10)}T00:00:00Z`).getTime();
  if (!Number.isFinite(later) || !Number.isFinite(earlier)) return 0;
  return Math.round((later - earlier) / 86_400_000);
}

export function calculateReferenceDateAging(
  invoices: AgingInvoiceInput[],
  referenceDate: string
): AgingBucketsSummary {
  let current = new Decimal(0);
  let b1_30 = new Decimal(0);
  let b31_60 = new Decimal(0);
  let b61_90 = new Decimal(0);
  let b91_120 = new Decimal(0);
  let bOver120 = new Decimal(0);
  let count = 0;

  for (const inv of invoices) {
    if (inv.status === 'CANCELLED' || inv.status === 'VOID') continue;
    const out = d(inv.outstandingAmount);
    if (out.lessThanOrEqualTo(0)) continue;

    count += 1;
    const daysPastDue = diffDays(referenceDate, inv.dueDate);
    if (daysPastDue <= 0) {
      current = current.plus(out);
    } else if (daysPastDue <= 30) {
      b1_30 = b1_30.plus(out);
    } else if (daysPastDue <= 60) {
      b31_60 = b31_60.plus(out);
    } else if (daysPastDue <= 90) {
      b61_90 = b61_90.plus(out);
    } else if (daysPastDue <= 120) {
      b91_120 = b91_120.plus(out);
    } else {
      bOver120 = bOver120.plus(out);
    }
  }

  const total = current.plus(b1_30).plus(b31_60).plus(b61_90).plus(b91_120).plus(bOver120);
  const overdue = total.minus(current);
  const overdueRatio = safeDiv(overdue, total);

  return {
    referenceDate,
    current: toMoneyString(current),
    bucket1to30: toMoneyString(b1_30),
    bucket31to60: toMoneyString(b31_60),
    bucket61to90: toMoneyString(b61_90),
    bucket91to120: toMoneyString(b91_120),
    bucketOver120: toMoneyString(bOver120),
    totalOutstanding: toMoneyString(total),
    invoiceCount: count,
    overdueRatioPct: overdueRatio ? overdueRatio.times(100).toFixed(2) : null,
  };
}

export function calculateCollectionForecast(input: CollectionForecastInput): {
  invoiceId: string;
  appliedProbability: string;
  expectedCollection: string;
} {
  const outstanding = Decimal.max(0, d(input.outstandingAmount));
  const baseProb = Decimal.min(1, Decimal.max(0, d(input.probability)));
  const multiplier =
    input.scenarioCase === 'OPTIMISTIC'
      ? new Decimal('1.08')
      : input.scenarioCase === 'CONSERVATIVE'
        ? new Decimal('0.82')
        : new Decimal('1.00');
  const appliedProb = Decimal.min(1, Decimal.max(0, baseProb.times(multiplier)));
  const manualAdj = d(input.manualAdjustment ?? '0');
  const rawExpected = outstanding.times(appliedProb).plus(manualAdj);
  const clamped = Decimal.min(outstanding, Decimal.max(0, rawExpected));

  return {
    invoiceId: input.invoiceId,
    appliedProbability: appliedProb.toFixed(4),
    expectedCollection: toMoneyString(clamped),
  };
}

export function simulatePaymentDateShift(params: {
  availableCash: string;
  items: Array<{ id: string; dueDate: string; amount: string; priority: string }>;
  shiftedDates: Record<string, string>; // itemId -> newDate
  horizonCutoffDate: string;
}): {
  baselineOutflowByCutoff: string;
  simulatedOutflowByCutoff: string;
  cashSavedBeforeCutoff: string;
  projectedCashAfterPayments: string;
  liquidityStatus: 'SUFFICIENT' | 'TIGHT' | 'DEFICIT';
} {
  const avail = d(params.availableCash);
  let baseline = new Decimal(0);
  let simulated = new Decimal(0);

  for (const item of params.items) {
    const amt = Decimal.max(0, d(item.amount));
    if (item.dueDate <= params.horizonCutoffDate) {
      baseline = baseline.plus(amt);
    }
    const targetDate = params.shiftedDates[item.id] ?? item.dueDate;
    if (targetDate <= params.horizonCutoffDate) {
      simulated = simulated.plus(amt);
    }
  }

  const after = avail.minus(simulated);
  const status: 'SUFFICIENT' | 'TIGHT' | 'DEFICIT' = after.isNegative()
    ? 'DEFICIT'
    : after.lessThan(avail.times('0.15'))
      ? 'TIGHT'
      : 'SUFFICIENT';

  return {
    baselineOutflowByCutoff: toMoneyString(baseline),
    simulatedOutflowByCutoff: toMoneyString(simulated),
    cashSavedBeforeCutoff: toMoneyString(baseline.minus(simulated)),
    projectedCashAfterPayments: toMoneyString(after),
    liquidityStatus: status,
  };
}

export function calculateInventoryValuation(
  movements: InventoryMovementInput[],
  valuationMethod: 'FIFO' | 'WEIGHTED_AVERAGE'
): InventoryValuationResult {
  const sorted = [...movements].sort((a, b) => a.movementDate.localeCompare(b.movementDate));

  if (valuationMethod === 'FIFO') {
    const layers: Array<{ qty: Decimal; unitCost: Decimal }> = [];
    let cogs = new Decimal(0);
    let unfulfilled = new Decimal(0);

    for (const m of sorted) {
      const qty = d(m.quantity);
      const cost = Decimal.max(0, d(m.unitCost));
      const isInflow =
        m.movementType === 'OPENING' ||
        m.movementType === 'RECEIPT' ||
        m.movementType === 'TRANSFER_IN' ||
        (m.movementType === 'ADJUSTMENT' && qty.greaterThan(0));

      if (isInflow) {
        const absQty = qty.abs();
        if (absQty.greaterThan(0)) {
          layers.push({ qty: absQty, unitCost: cost });
        }
      } else {
        let toIssue = qty.abs();
        while (toIssue.greaterThan(0) && layers.length > 0) {
          const head = layers[0];
          if (head.qty.lessThanOrEqualTo(toIssue)) {
            cogs = cogs.plus(head.qty.times(head.unitCost));
            toIssue = toIssue.minus(head.qty);
            layers.shift();
          } else {
            cogs = cogs.plus(toIssue.times(head.unitCost));
            head.qty = head.qty.minus(toIssue);
            toIssue = new Decimal(0);
          }
        }
        if (toIssue.greaterThan(0)) {
          unfulfilled = unfulfilled.plus(toIssue);
        }
      }
    }

    const qtyOnHand = layers.reduce((acc, l) => acc.plus(l.qty), new Decimal(0));
    const totalVal = layers.reduce((acc, l) => acc.plus(l.qty.times(l.unitCost)), new Decimal(0));
    const avgCost = safeDiv(totalVal, qtyOnHand) ?? new Decimal(0);

    return {
      valuationMethod,
      quantityOnHand: qtyOnHand.toFixed(4),
      averageUnitCost: avgCost.toFixed(2),
      totalInventoryValue: toMoneyString(totalVal),
      cogsRecognized: toMoneyString(cogs),
      unfulfilledIssueQty: unfulfilled.toFixed(4),
      remainingLayers: layers.map((l) => ({
        quantity: l.qty.toFixed(4),
        unitCost: l.unitCost.toFixed(2),
        layerValue: toMoneyString(l.qty.times(l.unitCost)),
      })),
    };
  }

  // WEIGHTED_AVERAGE
  let poolQty = new Decimal(0);
  let poolValue = new Decimal(0);
  let cogs = new Decimal(0);
  let unfulfilled = new Decimal(0);

  for (const m of sorted) {
    const qty = d(m.quantity);
    const cost = Decimal.max(0, d(m.unitCost));
    const isInflow =
      m.movementType === 'OPENING' ||
      m.movementType === 'RECEIPT' ||
      m.movementType === 'TRANSFER_IN' ||
      (m.movementType === 'ADJUSTMENT' && qty.greaterThan(0));

    if (isInflow) {
      const absQty = qty.abs();
      poolQty = poolQty.plus(absQty);
      poolValue = poolValue.plus(absQty.times(cost));
    } else {
      const issueQty = qty.abs();
      const avgUnit = safeDiv(poolValue, poolQty) ?? cost;
      const fulfilled = Decimal.min(poolQty, issueQty);
      const shortfall = issueQty.minus(fulfilled);
      const issueValue = fulfilled.times(avgUnit);
      poolQty = poolQty.minus(fulfilled);
      poolValue = Decimal.max(0, poolValue.minus(issueValue));
      cogs = cogs.plus(issueValue);
      unfulfilled = unfulfilled.plus(shortfall);
    }
  }

  const finalAvg = safeDiv(poolValue, poolQty) ?? new Decimal(0);
  return {
    valuationMethod,
    quantityOnHand: poolQty.toFixed(4),
    averageUnitCost: finalAvg.toFixed(2),
    totalInventoryValue: toMoneyString(poolValue),
    cogsRecognized: toMoneyString(cogs),
    unfulfilledIssueQty: unfulfilled.toFixed(4),
    remainingLayers: poolQty.greaterThan(0)
      ? [
          {
            quantity: poolQty.toFixed(4),
            unitCost: finalAvg.toFixed(2),
            layerValue: toMoneyString(poolValue),
          },
        ]
      : [],
  };
}

export function calculateWorkingCapitalRequirement(params: {
  projectedSales: string;
  projectedCogs: string;
  targetDsoDays: string;
  targetDioDays: string;
  targetDpoDays: string;
  priorWorkingCapital: string;
  periodDays: number;
}): {
  projectedReceivables: string;
  projectedInventory: string;
  projectedPayables: string;
  targetWorkingCapital: string;
  changeInWorkingCapital: string;
  cashConversionCycleDays: string;
} {
  const days = new Decimal(Math.max(1, params.periodDays || 365));
  const sales = d(params.projectedSales);
  const cogs = d(params.projectedCogs);
  const dso = d(params.targetDsoDays);
  const dio = d(params.targetDioDays);
  const dpo = d(params.targetDpoDays);

  const projAr = sales.dividedBy(days).times(dso);
  const projInv = cogs.dividedBy(days).times(dio);
  const projAp = cogs.dividedBy(days).times(dpo);
  const targetWc = projAr.plus(projInv).minus(projAp);
  const changeWc = targetWc.minus(d(params.priorWorkingCapital));
  const ccc = dio.plus(dso).minus(dpo);

  return {
    projectedReceivables: toMoneyString(projAr),
    projectedInventory: toMoneyString(projInv),
    projectedPayables: toMoneyString(projAp),
    targetWorkingCapital: toMoneyString(targetWc),
    changeInWorkingCapital: toMoneyString(changeWc),
    cashConversionCycleDays: ccc.toFixed(2),
  };
}

export function calculateDsoAndDpo(params: {
  tradeReceivables: string;
  tradePayables: string;
  creditSales: string;
  creditPurchases: string;
  periodDays: number;
}): {
  dsoDays: string | null;
  dsoDisplay: string;
  dpoDays: string | null;
  dpoDisplay: string;
} {
  const days = new Decimal(Math.max(1, params.periodDays || 30));
  const ar = d(params.tradeReceivables);
  const ap = d(params.tradePayables);
  const sales = d(params.creditSales);
  const purchases = d(params.creditPurchases);

  const dso = sales.greaterThan(0) ? ar.dividedBy(sales).times(days).toFixed(1) : null;
  const dpo = purchases.greaterThan(0) ? ap.dividedBy(purchases).times(days).toFixed(1) : null;

  return {
    dsoDays: dso,
    dsoDisplay: dso !== null ? `${dso} hari` : 'N/A (Penjualan kredit tidak tersedia)',
    dpoDays: dpo,
    dpoDisplay: dpo !== null ? `${dpo} hari` : 'N/A (Pembelian kredit tidak tersedia)',
  };
}

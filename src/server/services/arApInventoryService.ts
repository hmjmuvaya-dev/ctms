import crypto from 'crypto';
import Decimal from 'decimal.js';
import { DatabaseSync } from 'node:sqlite';
import {
  AgingInvoiceInput,
  calculateCollectionForecast,
  calculateDsoAndDpo,
  calculateInventoryValuation,
  calculateReferenceDateAging,
  calculateWorkingCapitalRequirement,
  simulatePaymentDateShift,
} from '../../lib/financial-engine/arApInventoryEngine';
import { d, toMoneyString } from '../../lib/financial-engine/decimalUtils';
import { encryptAccountNumber, maskAccountNumber } from '../config/env';
import { postLinkedCashTransaction, reverseLinkedCashTransaction } from './ledgerPostingHelper';

function placeholders(ids: string[]): string {
  return ids.map(() => '?').join(',');
}

export function loadArApInventoryOverview(
  db: DatabaseSync,
  tenantId: string,
  companyIds: string[],
  referenceDate = new Date().toISOString().slice(0, 10)
) {
  if (companyIds.length === 0) {
    return {
      customers: [],
      arInvoices: [],
      arAging: calculateReferenceDateAging([], referenceDate),
      arCollectionForecast: [],
      arReceipts: [],
      arCreditNotes: [],
      vendors: [],
      apInvoices: [],
      apAging: calculateReferenceDateAging([], referenceDate),
      apPayments: [],
      apCreditNotes: [],
      paymentPlans: [],
      dsoDpoMetrics: calculateDsoAndDpo({
        tradeReceivables: '0',
        tradePayables: '0',
        creditSales: '0',
        creditPurchases: '0',
        periodDays: 30,
      }),
      inventoryLocations: [],
      inventoryItems: [],
      inventoryMovements: [],
      inventoryBalances: [],
      wcAssumptions: [],
      wcSnapshots: [],
    };
  }

  const ph = placeholders(companyIds);
  const customers = db
    .prepare(`SELECT * FROM customers WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY customer_name`)
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const arInvoices = db
    .prepare(
      `SELECT ci.*, c.customer_name, c.customer_code, c.credit_risk_category
       FROM customer_invoices ci
       JOIN customers c ON c.id = ci.customer_id
       WHERE ci.tenant_id = ? AND ci.company_id IN (${ph})
       ORDER BY ci.due_date ASC`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const arAgingInput: AgingInvoiceInput[] = arInvoices.map((inv) => ({
    id: String(inv.id),
    counterpartyName: String(inv.customer_name),
    invoiceNumber: String(inv.invoice_number),
    dueDate: String(inv.due_date),
    currencyCode: String(inv.currency_code),
    outstandingAmount: String(inv.outstanding_decimal),
    status: String(inv.status),
  }));
  const arAging = calculateReferenceDateAging(arAgingInput, referenceDate);

  const arCollectionForecast = arInvoices
    .filter((i) => d(String(i.outstanding_decimal)).greaterThan(0) && String(i.status) !== 'CANCELLED')
    .map((inv) => {
      const base = calculateCollectionForecast({
        invoiceId: String(inv.id),
        outstandingAmount: String(inv.outstanding_decimal),
        probability: String(inv.collection_probability ?? '0.90'),
        scenarioCase: 'BASE',
      });
      const opt = calculateCollectionForecast({
        invoiceId: String(inv.id),
        outstandingAmount: String(inv.outstanding_decimal),
        probability: String(inv.collection_probability ?? '0.90'),
        scenarioCase: 'OPTIMISTIC',
      });
      const cons = calculateCollectionForecast({
        invoiceId: String(inv.id),
        outstandingAmount: String(inv.outstanding_decimal),
        probability: String(inv.collection_probability ?? '0.90'),
        scenarioCase: 'CONSERVATIVE',
      });
      return {
        invoiceId: String(inv.id),
        invoiceNumber: String(inv.invoice_number),
        customerName: String(inv.customer_name),
        dueDate: String(inv.due_date),
        currencyCode: String(inv.currency_code),
        outstanding: String(inv.outstanding_decimal),
        optimisticCollection: opt.expectedCollection,
        baseCollection: base.expectedCollection,
        conservativeCollection: cons.expectedCollection,
      };
    });

  const arReceipts = db
    .prepare(
      `SELECT cr.*, c.customer_name, ba.account_name as bank_account_name
       FROM customer_receipts cr
       JOIN customers c ON c.id = cr.customer_id
       LEFT JOIN bank_accounts ba ON ba.id = cr.bank_account_id
       WHERE cr.tenant_id = ? AND cr.company_id IN (${ph})
       ORDER BY cr.receipt_date DESC, cr.created_at DESC`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const arCreditNotes = db
    .prepare(
      `SELECT cn.*, c.customer_name, ci.invoice_number
       FROM customer_credit_notes cn
       JOIN customers c ON c.id = cn.customer_id
       LEFT JOIN customer_invoices ci ON ci.id = cn.invoice_id
       WHERE cn.tenant_id = ? AND cn.company_id IN (${ph})
       ORDER BY cn.issue_date DESC`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  // Mask vendor bank details cleanly — never leak encrypted strings to API consumers
  const rawVendors = db
    .prepare(
      `SELECT id, tenant_id, company_id, vendor_code, vendor_name, vendor_category, currency_code, payment_terms_days, bank_name, bank_account_masked, tax_id, risk_classification, status, created_at
       FROM vendors
       WHERE tenant_id = ? AND company_id IN (${ph})
       ORDER BY vendor_name`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const apInvoices = db
    .prepare(
      `SELECT vi.*, v.vendor_name, v.vendor_code, v.risk_classification
       FROM vendor_invoices vi
       JOIN vendors v ON v.id = vi.vendor_id
       WHERE vi.tenant_id = ? AND vi.company_id IN (${ph})
       ORDER BY vi.due_date ASC`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const apAgingInput: AgingInvoiceInput[] = apInvoices.map((inv) => ({
    id: String(inv.id),
    counterpartyName: String(inv.vendor_name),
    invoiceNumber: String(inv.invoice_number),
    dueDate: String(inv.due_date),
    currencyCode: String(inv.currency_code),
    outstandingAmount: String(inv.outstanding_decimal),
    status: String(inv.approval_status),
  }));
  const apAging = calculateReferenceDateAging(apAgingInput, referenceDate);

  const apPayments = db
    .prepare(
      `SELECT vp.*, v.vendor_name, ba.account_name as bank_account_name
       FROM vendor_payments vp
       JOIN vendors v ON v.id = vp.vendor_id
       LEFT JOIN bank_accounts ba ON ba.id = vp.bank_account_id
       WHERE vp.tenant_id = ? AND vp.company_id IN (${ph})
       ORDER BY vp.payment_date DESC, vp.created_at DESC`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const apCreditNotes = db
    .prepare(
      `SELECT cn.*, v.vendor_name, vi.invoice_number
       FROM vendor_credit_notes cn
       JOIN vendors v ON v.id = cn.vendor_id
       LEFT JOIN vendor_invoices vi ON vi.id = cn.invoice_id
       WHERE cn.tenant_id = ? AND cn.company_id IN (${ph})
       ORDER BY cn.issue_date DESC`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const paymentPlans = db
    .prepare(
      `SELECT pp.*, vi.invoice_number, vi.due_date, vi.outstanding_decimal, v.vendor_name
       FROM payment_plans pp
       JOIN vendor_invoices vi ON vi.id = pp.vendor_invoice_id
       JOIN vendors v ON v.id = vi.vendor_id
       WHERE pp.tenant_id = ? AND pp.company_id IN (${ph})
       ORDER BY pp.proposed_payment_date ASC`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const stmtAgg = db
    .prepare(
      `SELECT COALESCE(SUM(CAST(credit_sales AS REAL)), 0) as credit_sales,
              COALESCE(SUM(CAST(credit_purchases AS REAL)), 0) as credit_purchases,
              COALESCE(SUM(CAST(trade_receivables AS REAL)), 0) as trade_receivables,
              COALESCE(SUM(CAST(trade_payables AS REAL)), 0) as trade_payables,
              COALESCE(MAX(period_days), 30) as period_days
       FROM financial_statement_inputs
       WHERE tenant_id = ? AND company_id IN (${ph})`
    )
    .get(tenantId, ...companyIds) as {
    credit_sales: number;
    credit_purchases: number;
    trade_receivables: number;
    trade_payables: number;
    period_days: number;
  };

  const tradeAr = d(arAging.totalOutstanding).greaterThan(0)
    ? arAging.totalOutstanding
    : String(stmtAgg?.trade_receivables ?? 0);
  const tradeAp = d(apAging.totalOutstanding).greaterThan(0)
    ? apAging.totalOutstanding
    : String(stmtAgg?.trade_payables ?? 0);

  const dsoDpoMetrics = calculateDsoAndDpo({
    tradeReceivables: tradeAr,
    tradePayables: tradeAp,
    creditSales: String(stmtAgg?.credit_sales ?? 0),
    creditPurchases: String(stmtAgg?.credit_purchases ?? 0),
    periodDays: Number(stmtAgg?.period_days ?? 30),
  });

  const inventoryLocations = db
    .prepare(`SELECT * FROM inventory_locations WHERE tenant_id = ? AND company_id IN (${ph})`)
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const inventoryItems = db
    .prepare(`SELECT * FROM inventory_items WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY sku`)
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const inventoryMovements = db
    .prepare(
      `SELECT im.*, ii.sku, ii.item_name, il.name as location_name
       FROM inventory_movements im
       JOIN inventory_items ii ON ii.id = im.item_id
       JOIN inventory_locations il ON il.id = im.location_id
       WHERE im.tenant_id = ? AND im.company_id IN (${ph})
       ORDER BY im.movement_date DESC, im.created_at DESC
       LIMIT 200`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const inventoryBalances = db
    .prepare(
      `SELECT ib.*, ii.sku, ii.item_name, ii.valuation_method, ii.currency_code, ii.reorder_level_qty, il.name as location_name
       FROM inventory_balances ib
       JOIN inventory_items ii ON ii.id = ib.item_id
       JOIN inventory_locations il ON il.id = ib.location_id
       WHERE ib.tenant_id = ? AND ib.company_id IN (${ph})`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const wcAssumptions = db
    .prepare(`SELECT * FROM working_capital_assumptions WHERE tenant_id = ? AND company_id IN (${ph})`)
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  const wcSnapshots = db
    .prepare(`SELECT * FROM working_capital_snapshots WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY period_code DESC`)
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  return {
    customers,
    arInvoices,
    arAging,
    arCollectionForecast,
    arReceipts,
    arCreditNotes,
    vendors: rawVendors,
    apInvoices,
    apAging,
    apPayments,
    apCreditNotes,
    paymentPlans,
    dsoDpoMetrics,
    inventoryLocations,
    inventoryItems,
    inventoryMovements,
    inventoryBalances,
    wcAssumptions,
    wcSnapshots,
  };
}

export function allocateCustomerReceipt(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  customerId: string;
  invoiceId?: string | null;
  bankAccountId?: string | null;
  receiptNumber: string;
  receiptDate: string;
  currencyCode: string;
  amountDecimal: string;
  paymentMethod: string;
  allowAdvanceExcess?: boolean;
  actorId: string;
}) {
  const payAmt = d(params.amountDecimal);
  if (payAmt.lessThanOrEqualTo(0)) {
    throw new Error('Nominal penerimaan harus > 0.');
  }

  let inv: Record<string, unknown> | undefined;
  let allocatedAmt = new Decimal(0);
  let unallocatedAmt = payAmt;
  let newPaid = new Decimal(0);
  let newOutstanding = new Decimal(0);
  let nextStatus = 'ADVANCE';

  if (params.invoiceId) {
    inv = params.db
      .prepare(`SELECT * FROM customer_invoices WHERE id = ? AND tenant_id = ? AND company_id = ? AND customer_id = ?`)
      .get(params.invoiceId, params.tenantId, params.companyId, params.customerId) as Record<string, unknown> | undefined;
    if (!inv) {
      throw new Error('Faktur pelanggan tidak ditemukan pada entitas perusahaan ini.');
    }

    const outstanding = d(String(inv.outstanding_decimal));
    if (payAmt.greaterThan(outstanding) && !params.allowAdvanceExcess) {
      throw new Error(
        `Nominal alokasi (${toMoneyString(payAmt)}) melebihi sisa piutang faktur (${toMoneyString(outstanding)}). Aktifkan opsi Advance/Overpayment jika ingin menyimpan kelebihannya.`
      );
    }

    allocatedAmt = Decimal.min(payAmt, outstanding);
    unallocatedAmt = payAmt.minus(allocatedAmt);
    newPaid = d(String(inv.paid_amount_decimal)).plus(allocatedAmt);
    newOutstanding = outstanding.minus(allocatedAmt);
    nextStatus = newOutstanding.lessThanOrEqualTo('0.01') ? 'PAID' : 'PARTIALLY_PAID';
  }

  const cust = params.db.prepare(`SELECT customer_name FROM customers WHERE id = ?`).get(params.customerId) as
    | { customer_name: string }
    | undefined;
  const receiptId = crypto.randomUUID();

  params.db.exec('BEGIN IMMEDIATE');
  try {
    let cashTransactionId: string | null = null;
    if (params.bankAccountId) {
      const posted = postLinkedCashTransaction({
        db: params.db,
        tenantId: params.tenantId,
        companyId: params.companyId,
        bankAccountId: params.bankAccountId,
        direction: 'INFLOW',
        category: 'OPERATING',
        directLineType: 'CUSTOMER_COLLECTION',
        description: `Penerimaan Piutang ${params.receiptNumber}${inv ? ` (Faktur ${String(inv.invoice_number)})` : ' (Uang Muka)'}`,
        counterparty: cust?.customer_name ?? 'Pelanggan',
        currencyCode: params.currencyCode,
        amountDecimal: toMoneyString(payAmt),
        transactionDate: params.receiptDate,
        referenceNumber: params.receiptNumber,
        sourceModule: 'AR_RECEIPT',
        sourceRecordId: receiptId,
        actorId: params.actorId,
      });
      cashTransactionId = posted.cashTransactionId;
    }

    params.db
      .prepare(
        `INSERT INTO customer_receipts (
           id, tenant_id, company_id, customer_id, bank_account_id, receipt_number, receipt_date,
           currency_code, amount_decimal, allocated_decimal, unallocated_decimal, payment_method,
           reference_number, cash_transaction_id, status, created_by
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'POSTED', ?)`
      )
      .run(
        receiptId,
        params.tenantId,
        params.companyId,
        params.customerId,
        params.bankAccountId ?? null,
        params.receiptNumber,
        params.receiptDate,
        params.currencyCode,
        toMoneyString(payAmt),
        toMoneyString(allocatedAmt),
        toMoneyString(unallocatedAmt),
        params.paymentMethod,
        params.receiptNumber,
        cashTransactionId,
        params.actorId
      );

    if (params.invoiceId && allocatedAmt.greaterThan(0)) {
      params.db
        .prepare(
          `INSERT INTO customer_receipt_allocations (id, tenant_id, company_id, receipt_id, invoice_id, allocated_amount_decimal, allocation_date, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          crypto.randomUUID(),
          params.tenantId,
          params.companyId,
          receiptId,
          params.invoiceId,
          toMoneyString(allocatedAmt),
          params.receiptDate,
          params.actorId
        );

      params.db
        .prepare(
          `UPDATE customer_invoices SET paid_amount_decimal = ?, outstanding_decimal = ?, status = ?, updated_at = datetime('now') WHERE id = ?`
        )
        .run(toMoneyString(newPaid), toMoneyString(newOutstanding), nextStatus, params.invoiceId);
    }

    params.db.exec('COMMIT');
    return {
      receiptId,
      allocatedDecimal: toMoneyString(allocatedAmt),
      unallocatedDecimal: toMoneyString(unallocatedAmt),
      newPaid: toMoneyString(newPaid),
      newOutstanding: toMoneyString(newOutstanding),
      status: nextStatus,
      cashTransactionId,
    };
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }
}

export function allocateUnallocatedReceiptToInvoice(params: {
  db: DatabaseSync;
  receiptId: string;
  invoiceId: string;
  amountDecimal: string;
  allocationDate: string;
  actorId: string;
}) {
  const receipt = params.db.prepare(`SELECT * FROM customer_receipts WHERE id = ?`).get(params.receiptId) as
    | Record<string, unknown>
    | undefined;
  if (!receipt || Number(receipt.is_reversed) === 1 || String(receipt.status) === 'REVERSED') {
    throw new Error('Penerimaan pelanggan tidak ditemukan atau sudah dibatalkan.');
  }

  const unalloc = d(String(receipt.unallocated_decimal));
  const amt = d(params.amountDecimal);
  if (amt.lessThanOrEqualTo(0) || amt.greaterThan(unalloc)) {
    throw new Error(`Nominal alokasi harus > 0 dan <= saldo belum teralokasi (${toMoneyString(unalloc)}).`);
  }

  const inv = params.db
    .prepare(`SELECT * FROM customer_invoices WHERE id = ? AND customer_id = ?`)
    .get(params.invoiceId, String(receipt.customer_id)) as Record<string, unknown> | undefined;
  if (!inv) throw new Error('Faktur tidak cocok dengan pelanggan pada receipt ini.');

  const out = d(String(inv.outstanding_decimal));
  if (amt.greaterThan(out)) throw new Error('Nominal melebihi sisa piutang faktur.');

  const nextPaid = d(String(inv.paid_amount_decimal)).plus(amt);
  const nextOut = out.minus(amt);
  const invStatus = nextOut.lessThanOrEqualTo('0.01') ? 'PAID' : 'PARTIALLY_PAID';

  params.db.exec('BEGIN IMMEDIATE');
  try {
    params.db
      .prepare(
        `INSERT INTO customer_receipt_allocations (id, tenant_id, company_id, receipt_id, invoice_id, allocated_amount_decimal, allocation_date, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        crypto.randomUUID(),
        String(receipt.tenant_id),
        String(receipt.company_id),
        params.receiptId,
        params.invoiceId,
        toMoneyString(amt),
        params.allocationDate,
        params.actorId
      );

    params.db
      .prepare(
        `UPDATE customer_receipts
         SET allocated_decimal = ?, unallocated_decimal = ?
         WHERE id = ?`
      )
      .run(
        toMoneyString(d(String(receipt.allocated_decimal)).plus(amt)),
        toMoneyString(unalloc.minus(amt)),
        params.receiptId
      );

    params.db
      .prepare(
        `UPDATE customer_invoices SET paid_amount_decimal = ?, outstanding_decimal = ?, status = ?, updated_at = datetime('now') WHERE id = ?`
      )
      .run(toMoneyString(nextPaid), toMoneyString(nextOut), invStatus, params.invoiceId);

    params.db.exec('COMMIT');
    return { receiptId: params.receiptId, invoiceId: params.invoiceId, newOutstanding: toMoneyString(nextOut), status: invStatus };
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }
}

export function createCustomerCreditNote(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  customerId: string;
  invoiceId?: string | null;
  creditNoteNumber: string;
  issueDate: string;
  currencyCode: string;
  amountDecimal: string;
  reason: string;
  actorId: string;
}) {
  const amt = d(params.amountDecimal);
  if (amt.lessThanOrEqualTo(0)) throw new Error('Nominal credit note harus > 0.');

  const cnId = crypto.randomUUID();
  params.db.exec('BEGIN IMMEDIATE');
  try {
    if (params.invoiceId) {
      const inv = params.db
        .prepare(`SELECT * FROM customer_invoices WHERE id = ? AND tenant_id = ? AND company_id = ? AND customer_id = ?`)
        .get(params.invoiceId, params.tenantId, params.companyId, params.customerId) as Record<string, unknown> | undefined;
      if (!inv) throw new Error('Faktur AR tidak ditemukan.');

      const out = d(String(inv.outstanding_decimal));
      if (amt.greaterThan(out)) throw new Error('Nominal credit note melebihi sisa piutang faktur.');

      const newCredited = d(String(inv.credited_amount_decimal ?? '0')).plus(amt);
      const newOut = out.minus(amt);
      const status = newOut.lessThanOrEqualTo('0.01') ? 'PAID' : String(inv.status);

      params.db
        .prepare(
          `UPDATE customer_invoices SET credited_amount_decimal = ?, outstanding_decimal = ?, status = ?, updated_at = datetime('now') WHERE id = ?`
        )
        .run(toMoneyString(newCredited), toMoneyString(newOut), status, params.invoiceId);
    }

    params.db
      .prepare(
        `INSERT INTO customer_credit_notes (id, tenant_id, company_id, customer_id, invoice_id, credit_note_number, issue_date, currency_code, amount_decimal, reason, status, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'POSTED', ?)`
      )
      .run(
        cnId,
        params.tenantId,
        params.companyId,
        params.customerId,
        params.invoiceId ?? null,
        params.creditNoteNumber.toUpperCase(),
        params.issueDate,
        params.currencyCode,
        toMoneyString(amt),
        params.reason,
        params.actorId
      );

    params.db.exec('COMMIT');
    return { id: cnId };
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }
}

export function reverseCustomerReceipt(params: {
  db: DatabaseSync;
  receiptId: string;
  reversalDate: string;
  reason: string;
  actorId: string;
}) {
  const receipt = params.db.prepare(`SELECT * FROM customer_receipts WHERE id = ?`).get(params.receiptId) as
    | Record<string, unknown>
    | undefined;
  if (!receipt) throw new Error('Bukti penerimaan AR tidak ditemukan.');
  if (Number(receipt.is_reversed) === 1 || String(receipt.status) === 'REVERSED') {
    throw new Error('Penerimaan AR ini sudah pernah di-reverse sebelumnya.');
  }
  if (!params.reason.trim()) throw new Error('Alasan reversal penerimaan wajib diisi.');

  const allocs = params.db
    .prepare(`SELECT * FROM customer_receipt_allocations WHERE receipt_id = ?`)
    .all(params.receiptId) as Array<Record<string, unknown>>;

  params.db.exec('BEGIN IMMEDIATE');
  try {
    params.db
      .prepare(
        `UPDATE customer_receipts
         SET status = 'REVERSED', is_reversed = 1, reversed_at = datetime('now'), reversed_by = ?, reversal_reason = ?
         WHERE id = ?`
      )
      .run(params.actorId, params.reason, params.receiptId);

    for (const a of allocs) {
      const inv = params.db.prepare(`SELECT * FROM customer_invoices WHERE id = ?`).get(String(a.invoice_id)) as
        | Record<string, unknown>
        | undefined;
      if (!inv) continue;
      const amt = d(String(a.allocated_amount_decimal));
      const nextPaid = Decimal.max(0, d(String(inv.paid_amount_decimal)).minus(amt));
      const nextOut = d(String(inv.outstanding_decimal)).plus(amt);
      const nextStatus = nextPaid.isZero() ? 'POSTED' : 'PARTIALLY_PAID';
      params.db
        .prepare(
          `UPDATE customer_invoices SET paid_amount_decimal = ?, outstanding_decimal = ?, status = ?, updated_at = datetime('now') WHERE id = ?`
        )
        .run(toMoneyString(nextPaid), toMoneyString(nextOut), nextStatus, String(inv.id));
    }

    let reversalCashTxId: string | null = null;
    if (receipt.cash_transaction_id) {
      const rev = reverseLinkedCashTransaction({
        db: params.db,
        cashTransactionId: String(receipt.cash_transaction_id),
        reversalDate: params.reversalDate,
        reason: params.reason,
        sourceModule: 'AR_RECEIPT_REVERSAL',
        sourceRecordId: params.receiptId,
        actorId: params.actorId,
      });
      reversalCashTxId = rev.reversalCashTxId;
    }

    params.db.exec('COMMIT');
    return { receiptId: params.receiptId, status: 'REVERSED', reversalCashTxId, restoredInvoicesCount: allocs.length };
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }
}

export function createVendorWithMaskedBank(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  vendorCode: string;
  vendorName: string;
  vendorCategory: string;
  currencyCode: string;
  paymentTermsDays: number;
  bankName: string;
  bankAccountNumber: string;
  riskClassification: string;
  actorId: string;
}) {
  const id = crypto.randomUUID();
  const masked = maskAccountNumber(params.bankAccountNumber || '0000');
  const encrypted = encryptAccountNumber(params.bankAccountNumber || '0000');
  params.db
    .prepare(
      `INSERT INTO vendors (id, tenant_id, company_id, vendor_code, vendor_name, vendor_category, currency_code, payment_terms_days, bank_name, bank_account_encrypted, bank_account_masked, risk_classification, status, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`
    )
    .run(
      id,
      params.tenantId,
      params.companyId,
      params.vendorCode.toUpperCase(),
      params.vendorName,
      params.vendorCategory,
      params.currencyCode,
      params.paymentTermsDays,
      params.bankName,
      encrypted,
      masked,
      params.riskClassification,
      params.actorId
    );
  return { id, bankAccountMasked: masked };
}

export function allocateVendorPayment(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  vendorId: string;
  invoiceId?: string | null;
  bankAccountId?: string | null;
  paymentNumber: string;
  paymentDate: string;
  currencyCode: string;
  amountDecimal: string;
  paymentMethod?: string;
  allowAdvanceExcess?: boolean;
  actorId: string;
}) {
  const amt = d(params.amountDecimal);
  if (amt.lessThanOrEqualTo(0)) {
    throw new Error('Nominal pembayaran harus > 0.');
  }

  let inv: Record<string, unknown> | undefined;
  let allocatedAmt = new Decimal(0);
  let unallocatedAmt = amt;
  let newPaid = new Decimal(0);
  let newOut = new Decimal(0);
  let payStatus = 'ADVANCE';

  if (params.invoiceId) {
    inv = params.db
      .prepare(`SELECT * FROM vendor_invoices WHERE id = ? AND tenant_id = ? AND company_id = ? AND vendor_id = ?`)
      .get(params.invoiceId, params.tenantId, params.companyId, params.vendorId) as Record<string, unknown> | undefined;
    if (!inv) {
      throw new Error('Faktur pemasok tidak ditemukan.');
    }
    const outstanding = d(String(inv.outstanding_decimal));
    if (amt.greaterThan(outstanding) && !params.allowAdvanceExcess) {
      throw new Error(`Nominal pembayaran harus > 0 dan <= sisa utang (${toMoneyString(outstanding)}).`);
    }
    allocatedAmt = Decimal.min(amt, outstanding);
    unallocatedAmt = amt.minus(allocatedAmt);
    newPaid = d(String(inv.paid_amount_decimal)).plus(allocatedAmt);
    newOut = outstanding.minus(allocatedAmt);
    payStatus = newOut.lessThanOrEqualTo('0.01') ? 'PAID' : 'PARTIAL';
  }

  const vend = params.db.prepare(`SELECT vendor_name FROM vendors WHERE id = ?`).get(params.vendorId) as
    | { vendor_name: string }
    | undefined;
  const paymentId = crypto.randomUUID();

  params.db.exec('BEGIN IMMEDIATE');
  try {
    let cashTransactionId: string | null = null;
    if (params.bankAccountId) {
      const posted = postLinkedCashTransaction({
        db: params.db,
        tenantId: params.tenantId,
        companyId: params.companyId,
        bankAccountId: params.bankAccountId,
        direction: 'OUTFLOW',
        category: 'OPERATING',
        directLineType: 'SUPPLIER_PAYMENT',
        description: `Pembayaran Pemasok ${params.paymentNumber}${inv ? ` (Faktur ${String(inv.invoice_number)})` : ' (Uang Muka)'}`,
        counterparty: vend?.vendor_name ?? 'Pemasok',
        currencyCode: params.currencyCode,
        amountDecimal: toMoneyString(amt),
        transactionDate: params.paymentDate,
        referenceNumber: params.paymentNumber,
        sourceModule: 'AP_PAYMENT',
        sourceRecordId: paymentId,
        actorId: params.actorId,
      });
      cashTransactionId = posted.cashTransactionId;
    }

    params.db
      .prepare(
        `INSERT INTO vendor_payments (
           id, tenant_id, company_id, vendor_id, bank_account_id, payment_number, payment_date,
           currency_code, amount_decimal, allocated_decimal, unallocated_decimal, payment_method,
           reference_number, cash_transaction_id, status, created_by
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'RECORDED', ?)`
      )
      .run(
        paymentId,
        params.tenantId,
        params.companyId,
        params.vendorId,
        params.bankAccountId ?? null,
        params.paymentNumber,
        params.paymentDate,
        params.currencyCode,
        toMoneyString(amt),
        toMoneyString(allocatedAmt),
        toMoneyString(unallocatedAmt),
        params.paymentMethod ?? 'BANK_TRANSFER',
        params.paymentNumber,
        cashTransactionId,
        params.actorId
      );

    if (params.invoiceId && allocatedAmt.greaterThan(0)) {
      params.db
        .prepare(
          `INSERT INTO vendor_payment_allocations (id, tenant_id, company_id, payment_id, invoice_id, allocated_amount_decimal, allocation_date, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          crypto.randomUUID(),
          params.tenantId,
          params.companyId,
          paymentId,
          params.invoiceId,
          toMoneyString(allocatedAmt),
          params.paymentDate,
          params.actorId
        );
      params.db
        .prepare(
          `UPDATE vendor_invoices SET paid_amount_decimal = ?, outstanding_decimal = ?, payment_status = ?, updated_at = datetime('now') WHERE id = ?`
        )
        .run(toMoneyString(newPaid), toMoneyString(newOut), payStatus, params.invoiceId);
    }

    params.db.exec('COMMIT');
    return {
      paymentId,
      allocatedDecimal: toMoneyString(allocatedAmt),
      unallocatedDecimal: toMoneyString(unallocatedAmt),
      newPaid: toMoneyString(newPaid),
      newOutstanding: toMoneyString(newOut),
      paymentStatus: payStatus,
      cashTransactionId,
    };
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }
}

export function createVendorCreditNote(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  vendorId: string;
  invoiceId?: string | null;
  creditNoteNumber: string;
  issueDate: string;
  currencyCode: string;
  amountDecimal: string;
  reason: string;
  actorId: string;
}) {
  const amt = d(params.amountDecimal);
  if (amt.lessThanOrEqualTo(0)) throw new Error('Nominal nota kredit pemasok harus > 0.');

  const cnId = crypto.randomUUID();
  params.db.exec('BEGIN IMMEDIATE');
  try {
    if (params.invoiceId) {
      const inv = params.db
        .prepare(`SELECT * FROM vendor_invoices WHERE id = ? AND tenant_id = ? AND company_id = ? AND vendor_id = ?`)
        .get(params.invoiceId, params.tenantId, params.companyId, params.vendorId) as Record<string, unknown> | undefined;
      if (!inv) throw new Error('Faktur AP tidak ditemukan.');

      const out = d(String(inv.outstanding_decimal));
      if (amt.greaterThan(out)) throw new Error('Nominal credit note melebihi sisa utang faktur.');

      const newCredited = d(String(inv.credited_amount_decimal ?? '0')).plus(amt);
      const newOut = out.minus(amt);
      const payStatus = newOut.lessThanOrEqualTo('0.01') ? 'PAID' : String(inv.payment_status);

      params.db
        .prepare(
          `UPDATE vendor_invoices SET credited_amount_decimal = ?, outstanding_decimal = ?, payment_status = ?, updated_at = datetime('now') WHERE id = ?`
        )
        .run(toMoneyString(newCredited), toMoneyString(newOut), payStatus, params.invoiceId);
    }

    params.db
      .prepare(
        `INSERT INTO vendor_credit_notes (id, tenant_id, company_id, vendor_id, invoice_id, credit_note_number, issue_date, currency_code, amount_decimal, reason, status, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'POSTED', ?)`
      )
      .run(
        cnId,
        params.tenantId,
        params.companyId,
        params.vendorId,
        params.invoiceId ?? null,
        params.creditNoteNumber.toUpperCase(),
        params.issueDate,
        params.currencyCode,
        toMoneyString(amt),
        params.reason,
        params.actorId
      );

    params.db.exec('COMMIT');
    return { id: cnId };
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }
}

export function reverseVendorPayment(params: {
  db: DatabaseSync;
  paymentId: string;
  reversalDate: string;
  reason: string;
  actorId: string;
}) {
  const payment = params.db.prepare(`SELECT * FROM vendor_payments WHERE id = ?`).get(params.paymentId) as
    | Record<string, unknown>
    | undefined;
  if (!payment) throw new Error('Pembayaran AP tidak ditemukan.');
  if (Number(payment.is_reversed) === 1 || String(payment.status) === 'CANCELLED') {
    throw new Error('Pembayaran AP ini sudah dibatalkan/di-reverse.');
  }
  if (!params.reason.trim()) throw new Error('Alasan reversal pembayaran AP wajib diisi.');

  const allocs = params.db
    .prepare(`SELECT * FROM vendor_payment_allocations WHERE payment_id = ?`)
    .all(params.paymentId) as Array<Record<string, unknown>>;

  params.db.exec('BEGIN IMMEDIATE');
  try {
    params.db
      .prepare(
        `UPDATE vendor_payments
         SET status = 'CANCELLED', is_reversed = 1, reversed_at = datetime('now'), reversed_by = ?, reversal_reason = ?
         WHERE id = ?`
      )
      .run(params.actorId, params.reason, params.paymentId);

    for (const a of allocs) {
      const inv = params.db.prepare(`SELECT * FROM vendor_invoices WHERE id = ?`).get(String(a.invoice_id)) as
        | Record<string, unknown>
        | undefined;
      if (!inv) continue;
      const amt = d(String(a.allocated_amount_decimal));
      const nextPaid = Decimal.max(0, d(String(inv.paid_amount_decimal)).minus(amt));
      const nextOut = d(String(inv.outstanding_decimal)).plus(amt);
      const nextStatus = nextPaid.isZero() ? 'UNPAID' : 'PARTIAL';
      params.db
        .prepare(
          `UPDATE vendor_invoices SET paid_amount_decimal = ?, outstanding_decimal = ?, payment_status = ?, updated_at = datetime('now') WHERE id = ?`
        )
        .run(toMoneyString(nextPaid), toMoneyString(nextOut), nextStatus, String(inv.id));
    }

    let reversalCashTxId: string | null = null;
    if (payment.cash_transaction_id) {
      const rev = reverseLinkedCashTransaction({
        db: params.db,
        cashTransactionId: String(payment.cash_transaction_id),
        reversalDate: params.reversalDate,
        reason: params.reason,
        sourceModule: 'AP_PAYMENT_REVERSAL',
        sourceRecordId: params.paymentId,
        actorId: params.actorId,
      });
      reversalCashTxId = rev.reversalCashTxId;
    }

    params.db.exec('COMMIT');
    return { paymentId: params.paymentId, status: 'CANCELLED', reversalCashTxId, restoredInvoicesCount: allocs.length };
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }
}

export function createOrUpdateApPaymentPlan(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  planName: string;
  vendorInvoiceId: string;
  proposedPaymentDate: string;
  proposedAmountDecimal: string;
  priority: 'CRITICAL' | 'HIGH' | 'NORMAL' | 'DEFERRABLE';
  notes?: string;
  actorId: string;
}) {
  const inv = params.db
    .prepare(`SELECT * FROM vendor_invoices WHERE id = ? AND tenant_id = ? AND company_id = ?`)
    .get(params.vendorInvoiceId, params.tenantId, params.companyId) as Record<string, unknown> | undefined;
  if (!inv) throw new Error('Faktur pemasok tidak ditemukan.');

  const availRow = params.db
    .prepare(
      `SELECT COALESCE(SUM(CAST(balance_decimal AS REAL) - CAST(restricted_decimal AS REAL) - CAST(blocked_decimal AS REAL)), 0) as avail
       FROM bank_accounts WHERE tenant_id = ? AND company_id = ? AND currency_code = ? AND status = 'ACTIVE'`
    )
    .get(params.tenantId, params.companyId, String(inv.currency_code)) as { avail: number };

  const avail = d(availRow?.avail ?? 0);
  const propAmt = d(params.proposedAmountDecimal);
  const cashCheckStatus = avail.lessThan(propAmt)
    ? 'DEFICIT'
    : avail.minus(propAmt).lessThan(avail.times('0.15'))
      ? 'TIGHT'
      : 'SUFFICIENT';

  const id = crypto.randomUUID();
  params.db
    .prepare(
      `INSERT INTO payment_plans (
         id, tenant_id, company_id, plan_name, vendor_invoice_id, proposed_payment_date,
         proposed_amount_decimal, priority, cash_check_status, approval_status, notes, created_by
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'SUBMITTED', ?, ?)`
    )
    .run(
      id,
      params.tenantId,
      params.companyId,
      params.planName,
      params.vendorInvoiceId,
      params.proposedPaymentDate,
      toMoneyString(propAmt),
      params.priority,
      cashCheckStatus,
      params.notes ?? '',
      params.actorId
    );

  return { id, cashCheckStatus, approvalStatus: 'SUBMITTED' };
}

export function recordInventoryMovementAndRevalue(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  itemId: string;
  locationId: string;
  movementType: 'OPENING' | 'RECEIPT' | 'ISSUE' | 'TRANSFER_IN' | 'TRANSFER_OUT' | 'ADJUSTMENT';
  movementDate: string;
  quantityDecimal: string;
  unitCostDecimal: string;
  referenceNumber?: string;
  notes?: string;
  actorId: string;
}) {
  const item = params.db
    .prepare(`SELECT * FROM inventory_items WHERE id = ? AND tenant_id = ? AND company_id = ?`)
    .get(params.itemId, params.tenantId, params.companyId) as Record<string, unknown> | undefined;
  if (!item) {
    throw new Error('Item persediaan tidak ditemukan.');
  }

  const mvtId = crypto.randomUUID();
  const totalCost = toMoneyString(d(params.quantityDecimal).abs().times(d(params.unitCostDecimal)));
  params.db.exec('BEGIN IMMEDIATE');
  try {
    params.db
      .prepare(
        `INSERT INTO inventory_movements (id, tenant_id, company_id, item_id, location_id, movement_type, movement_date, quantity_decimal, unit_cost_decimal, total_cost_decimal, reference_number, notes, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        mvtId,
        params.tenantId,
        params.companyId,
        params.itemId,
        params.locationId,
        params.movementType,
        params.movementDate,
        params.quantityDecimal,
        params.unitCostDecimal,
        totalCost,
        params.referenceNumber ?? '',
        params.notes ?? '',
        params.actorId
      );

    const allMovements = params.db
      .prepare(
        `SELECT id, movement_date, movement_type, quantity_decimal, unit_cost_decimal
         FROM inventory_movements
         WHERE item_id = ? AND location_id = ?
         ORDER BY movement_date ASC, created_at ASC`
      )
      .all(params.itemId, params.locationId) as Array<Record<string, unknown>>;

    const val = calculateInventoryValuation(
      allMovements.map((m) => ({
        id: String(m.id),
        movementDate: String(m.movement_date),
        movementType: String(m.movement_type) as 'OPENING' | 'RECEIPT' | 'ISSUE' | 'TRANSFER_IN' | 'TRANSFER_OUT' | 'ADJUSTMENT',
        quantity: String(m.quantity_decimal),
        unitCost: String(m.unit_cost_decimal),
      })),
      String(item.valuation_method) as 'FIFO' | 'WEIGHTED_AVERAGE'
    );

    if (d(val.unfulfilledIssueQty).greaterThan(0)) {
      throw new Error(`Stok tidak mencukupi untuk pengeluaran sebesar ${params.quantityDecimal}.`);
    }

    params.db
      .prepare(
        `INSERT INTO inventory_balances (id, tenant_id, company_id, item_id, location_id, quantity_on_hand, weighted_avg_cost_decimal, total_value_decimal, last_movement_date, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(item_id, location_id) DO UPDATE SET
           quantity_on_hand = excluded.quantity_on_hand,
           weighted_avg_cost_decimal = excluded.weighted_avg_cost_decimal,
           total_value_decimal = excluded.total_value_decimal,
           last_movement_date = excluded.last_movement_date,
           updated_at = datetime('now')`
      )
      .run(
        crypto.randomUUID(),
        params.tenantId,
        params.companyId,
        params.itemId,
        params.locationId,
        val.quantityOnHand,
        val.averageUnitCost,
        val.totalInventoryValue,
        params.movementDate
      );

    params.db.exec('COMMIT');
    return { movementId: mvtId, valuation: val };
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }
}

export function runWorkingCapitalRequirementSimulation(params: {
  projectedSales: string;
  projectedCogs: string;
  targetDsoDays: string;
  targetDioDays: string;
  targetDpoDays: string;
  priorWorkingCapital: string;
  periodDays: number;
}) {
  return calculateWorkingCapitalRequirement(params);
}

export function runPaymentTimingSimulation(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  shiftedDates: Record<string, string>;
  horizonCutoffDate: string;
}) {
  const bankRow = params.db
    .prepare(
      `SELECT COALESCE(SUM(CAST(balance_decimal AS REAL) - CAST(restricted_decimal AS REAL) - CAST(blocked_decimal AS REAL)), 0) as avail
       FROM bank_accounts WHERE tenant_id = ? AND company_id = ? AND status = 'ACTIVE'`
    )
    .get(params.tenantId, params.companyId) as { avail: number };

  const apRows = params.db
    .prepare(
      `SELECT id, due_date, outstanding_decimal, payment_priority
       FROM vendor_invoices
       WHERE tenant_id = ? AND company_id = ? AND CAST(outstanding_decimal AS REAL) > 0 AND payment_status <> 'PAID'`
    )
    .all(params.tenantId, params.companyId) as Array<Record<string, unknown>>;

  return simulatePaymentDateShift({
    availableCash: String(bankRow.avail ?? 0),
    items: apRows.map((r) => ({
      id: String(r.id),
      dueDate: String(r.due_date),
      amount: String(r.outstanding_decimal),
      priority: String(r.payment_priority),
    })),
    shiftedDates: params.shiftedDates,
    horizonCutoffDate: params.horizonCutoffDate,
  });
}

import crypto from 'crypto';
import { DatabaseSync } from 'node:sqlite';
import { d, toMoneyString } from '../../lib/financial-engine/decimalUtils';

export function postLinkedCashTransaction(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  bankAccountId: string;
  direction: 'INFLOW' | 'OUTFLOW';
  category: 'OPERATING' | 'INVESTING' | 'FINANCING';
  directLineType: string;
  description: string;
  counterparty: string;
  currencyCode: string;
  amountDecimal: string;
  transactionDate: string;
  referenceNumber?: string;
  sourceModule: string;
  sourceRecordId: string;
  isInternalTransfer?: boolean;
  transferLinkId?: string | null;
  reversalOfId?: string | null;
  actorId: string;
}): { cashTransactionId: string; newBankBalance: string } {
  const bank = params.db
    .prepare(
      `SELECT id, balance_decimal, restricted_decimal, blocked_decimal, currency_code, status
       FROM bank_accounts
       WHERE id = ? AND tenant_id = ? AND company_id = ?`
    )
    .get(params.bankAccountId, params.tenantId, params.companyId) as
    | {
        id: string;
        balance_decimal: string;
        restricted_decimal: string;
        blocked_decimal: string;
        currency_code: string;
        status: string;
      }
    | undefined;

  if (!bank) {
    throw new Error('Rekening bank target tidak ditemukan pada perusahaan ini.');
  }
  if (bank.status !== 'ACTIVE') {
    throw new Error('Rekening bank berstatus INACTIVE dan tidak dapat diposting.');
  }
  if (bank.currency_code !== params.currencyCode) {
    throw new Error(
      `Mata uang transaksi (${params.currencyCode}) harus sesuai dengan mata uang rekening bank (${bank.currency_code}).`
    );
  }

  const idemKey = `${params.sourceModule}:${params.sourceRecordId}`;
  const existing = params.db
    .prepare(`SELECT id FROM cash_transactions WHERE company_id = ? AND idempotency_key = ?`)
    .get(params.companyId, idemKey) as { id: string } | undefined;
  if (existing) {
    return { cashTransactionId: existing.id, newBankBalance: String(bank.balance_decimal) };
  }

  const amt = d(params.amountDecimal);
  if (amt.lessThanOrEqualTo(0)) {
    throw new Error('Nominal transaksi kas harus lebih besar dari 0.');
  }

  const currentBal = d(bank.balance_decimal);
  const nextBal = params.direction === 'INFLOW' ? currentBal.plus(amt) : currentBal.minus(amt);
  const nextBalStr = toMoneyString(nextBal);

  const txId = crypto.randomUUID();
  const txNumber = `SYS-${params.sourceModule.slice(0, 4).toUpperCase()}-${txId.slice(0, 8).toUpperCase()}`;

  params.db
    .prepare(
      `INSERT INTO cash_transactions (
        id, tenant_id, company_id, bank_account_id, transaction_number,
        direction, category, direct_line_type, description, counterparty, reference_number,
        currency_code, amount_decimal, transaction_date, value_date,
        is_internal_transfer, transfer_link_id, status, source_type,
        source_module, source_record_id, reversal_of_id,
        maker_id, checker_id, approved_at, idempotency_key
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'APPROVED', ?, ?, ?, ?, ?, ?, datetime('now'), ?)`
    )
    .run(
      txId,
      params.tenantId,
      params.companyId,
      params.bankAccountId,
      txNumber,
      params.direction,
      params.category,
      params.directLineType,
      params.description,
      params.counterparty,
      params.referenceNumber ?? '',
      params.currencyCode,
      toMoneyString(amt),
      params.transactionDate,
      params.transactionDate,
      params.isInternalTransfer ? 1 : 0,
      params.transferLinkId ?? null,
      params.isInternalTransfer ? 'INTERNAL_TRANSFER' : 'SYSTEM',
      params.sourceModule,
      params.sourceRecordId,
      params.reversalOfId ?? null,
      params.actorId,
      params.actorId,
      idemKey
    );

  params.db
    .prepare(`UPDATE bank_accounts SET balance_decimal = ?, last_synced_at = datetime('now') WHERE id = ?`)
    .run(nextBalStr, params.bankAccountId);

  const available = nextBal.minus(d(bank.restricted_decimal)).minus(d(bank.blocked_decimal));
  params.db
    .prepare(
      `INSERT INTO bank_account_balances (
         id, tenant_id, company_id, bank_account_id, as_of_date, currency_code,
         ledger_balance_decimal, available_balance_decimal, restricted_balance_decimal, blocked_balance_decimal, pending_balance_decimal, source_reference, created_by
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '0.00', ?, ?)
       ON CONFLICT(bank_account_id, as_of_date) DO UPDATE SET
         ledger_balance_decimal = excluded.ledger_balance_decimal,
         available_balance_decimal = excluded.available_balance_decimal`
    )
    .run(
      crypto.randomUUID(),
      params.tenantId,
      params.companyId,
      params.bankAccountId,
      params.transactionDate,
      bank.currency_code,
      nextBalStr,
      toMoneyString(available),
      bank.restricted_decimal,
      bank.blocked_decimal,
      params.sourceModule,
      params.actorId
    );

  return { cashTransactionId: txId, newBankBalance: nextBalStr };
}

export function reverseLinkedCashTransaction(params: {
  db: DatabaseSync;
  cashTransactionId: string;
  reversalDate: string;
  reason: string;
  sourceModule: string;
  sourceRecordId: string;
  actorId: string;
}): { reversalCashTxId: string; newBankBalance: string } {
  const orig = params.db
    .prepare(`SELECT * FROM cash_transactions WHERE id = ?`)
    .get(params.cashTransactionId) as Record<string, unknown> | undefined;

  if (!orig) {
    throw new Error('Transaksi kas asal tidak ditemukan untuk dibalik.');
  }

  const reverseDirection = String(orig.direction) === 'INFLOW' ? 'OUTFLOW' : 'INFLOW';
  return postLinkedCashTransaction({
    db: params.db,
    tenantId: String(orig.tenant_id),
    companyId: String(orig.company_id),
    bankAccountId: String(orig.bank_account_id),
    direction: reverseDirection,
    category: String(orig.category) as 'OPERATING' | 'INVESTING' | 'FINANCING',
    directLineType: String(orig.direct_line_type),
    description: `REVERSAL (${params.reason}): ${String(orig.description)}`,
    counterparty: String(orig.counterparty),
    currencyCode: String(orig.currency_code),
    amountDecimal: String(orig.amount_decimal),
    transactionDate: params.reversalDate,
    referenceNumber: orig.reference_number ? `REV-${String(orig.reference_number)}` : '',
    sourceModule: params.sourceModule,
    sourceRecordId: params.sourceRecordId,
    reversalOfId: params.cashTransactionId,
    actorId: params.actorId,
  }).cashTransactionId
    ? {
        reversalCashTxId: (
          params.db
            .prepare(`SELECT id, (SELECT balance_decimal FROM bank_accounts WHERE id = ?) as bal FROM cash_transactions WHERE company_id = ? AND idempotency_key = ?`)
            .get(String(orig.bank_account_id), String(orig.company_id), `${params.sourceModule}:${params.sourceRecordId}`) as {
            id: string;
            bal: string;
          }
        ).id,
        newBankBalance: (
          params.db
            .prepare(`SELECT balance_decimal FROM bank_accounts WHERE id = ?`)
            .get(String(orig.bank_account_id)) as { balance_decimal: string }
        ).balance_decimal,
      }
    : { reversalCashTxId: '', newBankBalance: '0.00' };
}

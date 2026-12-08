import crypto from 'crypto';
import Decimal from 'decimal.js';
import { DatabaseSync } from 'node:sqlite';
import { d, toMoneyString } from '../../lib/financial-engine/decimalUtils';
import { calculateLiquidityPositionAndRunway } from '../../lib/financial-engine/treasuryEngine';
import { convertCurrencySafe } from '../../lib/financial-engine/currency-conversion';
import { loadBankAccounts, loadExchangeRates } from './companyContextService';
import { CurrencyCode } from '../../types/ctms';
import { postLinkedCashTransaction } from './ledgerPostingHelper';

function placeholders(ids: string[]): string {
  return ids.map(() => '?').join(',');
}

function advanceDateByFrequency(
  dateIso: string,
  frequency: 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'ANNUAL'
): string {
  const dt = new Date(`${dateIso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return dateIso;
  if (frequency === 'WEEKLY') dt.setUTCDate(dt.getUTCDate() + 7);
  else if (frequency === 'BIWEEKLY') dt.setUTCDate(dt.getUTCDate() + 14);
  else if (frequency === 'MONTHLY') dt.setUTCMonth(dt.getUTCMonth() + 1);
  else if (frequency === 'QUARTERLY') dt.setUTCMonth(dt.getUTCMonth() + 3);
  else if (frequency === 'ANNUAL') dt.setUTCFullYear(dt.getUTCFullYear() + 1);
  return dt.toISOString().slice(0, 10);
}

export interface UnifiedCalendarEvent {
  id: string;
  companyId: string;
  title: string;
  eventType: string;
  sourceModule: string;
  sourceRecordId: string | null;
  counterparty: string;
  direction: 'INFLOW' | 'OUTFLOW' | 'TRANSFER';
  category: 'OPERATING' | 'INVESTING' | 'FINANCING';
  currencyCode: CurrencyCode;
  amountDecimal: string;
  amountReportingDecimal: string;
  scheduledDate: string;
  originalDate: string;
  status: string;
  isRecurring: boolean;
  isOverdue: boolean;
  notes: string;
  canTransition: boolean;
}

export function loadCashCalendarOverview(params: {
  db: DatabaseSync;
  tenantId: string;
  companyIds: string[];
  startDate: string;
  endDate: string;
  reportingCurrency: CurrencyCode;
  todayDate?: string;
}) {
  const todayIso = params.todayDate ?? new Date().toISOString().slice(0, 10);
  if (params.companyIds.length === 0) {
    return {
      events: [],
      dailyProjection: [],
      recurringRules: [],
      reminders: [],
      shortageDates: [],
      minimumCashThreshold: '0.00',
      currentAvailableCash: '0.00',
    };
  }

  const ph = placeholders(params.companyIds);
  const rates = loadExchangeRates(params.db, params.tenantId);
  const accounts = loadBankAccounts(params.db, params.tenantId, params.companyIds, false).filter(
    (a) => a.status !== 'INACTIVE'
  );

  let currentAvailReporting = new Decimal(0);
  let accountMinOpReporting = new Decimal(0);
  for (const acc of accounts) {
    const avail = Decimal.max(
      0,
      d(acc.balanceDecimal).minus(d(acc.restrictedDecimal)).minus(d(acc.blockedDecimal))
    );
    const convAvail = convertCurrencySafe(
      toMoneyString(avail),
      acc.currencyCode,
      params.reportingCurrency,
      rates,
      todayIso
    );
    if (convAvail.convertedAmount) {
      currentAvailReporting = currentAvailReporting.plus(d(convAvail.convertedAmount));
    }
    const convMin = convertCurrencySafe(
      acc.minimumOperatingDecimal,
      acc.currencyCode,
      params.reportingCurrency,
      rates,
      todayIso
    );
    if (convMin.convertedAmount) {
      accountMinOpReporting = accountMinOpReporting.plus(d(convMin.convertedAmount));
    }
  }

  const minRules = params.db
    .prepare(
      `SELECT * FROM minimum_cash_rules WHERE tenant_id = ? AND company_id IN (${ph}) AND is_active = 1`
    )
    .all(params.tenantId, ...params.companyIds) as Array<Record<string, unknown>>;

  let ruleMinReporting = new Decimal(0);
  for (const r of minRules) {
    const conv = convertCurrencySafe(
      String(r.minimum_balance_decimal),
      String(r.currency_code) as CurrencyCode,
      params.reportingCurrency,
      rates,
      todayIso
    );
    if (conv.convertedAmount) ruleMinReporting = ruleMinReporting.plus(d(conv.convertedAmount));
  }
  const effectiveMinThreshold = Decimal.max(accountMinOpReporting, ruleMinReporting);

  const toReporting = (amt: string, cur: CurrencyCode): string => {
    const conv = convertCurrencySafe(amt, cur, params.reportingCurrency, rates, todayIso);
    return conv.convertedAmount ?? amt;
  };

  const events: UnifiedCalendarEvent[] = [];

  // 1. Persisted manual / recurring / capex calendar events
  const savedEvents = params.db
    .prepare(
      `SELECT * FROM cash_calendar_events
       WHERE tenant_id = ? AND company_id IN (${ph})
         AND scheduled_date >= ? AND scheduled_date <= ?
       ORDER BY scheduled_date ASC`
    )
    .all(params.tenantId, ...params.companyIds, params.startDate, params.endDate) as Array<Record<string, unknown>>;

  for (const ev of savedEvents) {
    const cur = String(ev.currency_code) as CurrencyCode;
    const rawStatus = String(ev.status);
    const schedDate = String(ev.scheduled_date);
    const isOverdue =
      schedDate < todayIso && !['COMPLETED', 'CANCELLED'].includes(rawStatus);
    const effectiveStatus = isOverdue ? 'OVERDUE' : schedDate === todayIso && rawStatus === 'PLANNED' ? 'DUE_TODAY' : rawStatus;

    events.push({
      id: String(ev.id),
      companyId: String(ev.company_id),
      title: String(ev.title),
      eventType: String(ev.event_type),
      sourceModule: String(ev.source_module),
      sourceRecordId: ev.source_record_id ? String(ev.source_record_id) : null,
      counterparty: String(ev.counterparty ?? ''),
      direction: String(ev.direction) as 'INFLOW' | 'OUTFLOW' | 'TRANSFER',
      category: String(ev.category) as 'OPERATING' | 'INVESTING' | 'FINANCING',
      currencyCode: cur,
      amountDecimal: String(ev.amount_decimal),
      amountReportingDecimal: toReporting(String(ev.amount_decimal), cur),
      scheduledDate: schedDate,
      originalDate: String(ev.original_date),
      status: effectiveStatus,
      isRecurring: Number(ev.is_recurring) === 1,
      isOverdue,
      notes: String(ev.notes ?? ''),
      canTransition: true,
    });
  }

  // 2. AR Invoices open due dates
  const arRows = params.db
    .prepare(
      `SELECT ci.id, ci.company_id, ci.invoice_number, ci.due_date, ci.currency_code, ci.outstanding_decimal, ci.status, c.customer_name
       FROM customer_invoices ci
       JOIN customers c ON c.id = ci.customer_id
       WHERE ci.tenant_id = ? AND ci.company_id IN (${ph})
         AND CAST(ci.outstanding_decimal AS REAL) > 0
         AND ci.status NOT IN ('PAID','CANCELLED')
         AND ci.due_date >= ? AND ci.due_date <= ?`
    )
    .all(params.tenantId, ...params.companyIds, params.startDate, params.endDate) as Array<Record<string, unknown>>;

  for (const r of arRows) {
    const cur = String(r.currency_code) as CurrencyCode;
    const due = String(r.due_date);
    const isOverdue = due < todayIso;
    events.push({
      id: `ar-${String(r.id)}`,
      companyId: String(r.company_id),
      title: `Tagihan Pelanggan ${String(r.invoice_number)}`,
      eventType: 'AR_RECEIPT',
      sourceModule: 'AR',
      sourceRecordId: String(r.id),
      counterparty: String(r.customer_name),
      direction: 'INFLOW',
      category: 'OPERATING',
      currencyCode: cur,
      amountDecimal: String(r.outstanding_decimal),
      amountReportingDecimal: toReporting(String(r.outstanding_decimal), cur),
      scheduledDate: due,
      originalDate: due,
      status: isOverdue ? 'OVERDUE' : due === todayIso ? 'DUE_TODAY' : 'UPCOMING',
      isRecurring: false,
      isOverdue,
      notes: 'Jatuh tempo faktur AR',
      canTransition: false,
    });
  }

  // 3. AP Invoices & Approved Payment Plans
  const apRows = params.db
    .prepare(
      `SELECT vi.id, vi.company_id, vi.invoice_number, vi.due_date, vi.currency_code, vi.outstanding_decimal, vi.payment_status, v.vendor_name,
              (SELECT pp.proposed_payment_date FROM payment_plans pp WHERE pp.vendor_invoice_id = vi.id AND pp.approval_status IN ('APPROVED','SUBMITTED') ORDER BY pp.created_at DESC LIMIT 1) as planned_date
       FROM vendor_invoices vi
       JOIN vendors v ON v.id = vi.vendor_id
       WHERE vi.tenant_id = ? AND vi.company_id IN (${ph})
         AND CAST(vi.outstanding_decimal AS REAL) > 0
         AND vi.payment_status <> 'PAID'`
    )
    .all(params.tenantId, ...params.companyIds) as Array<Record<string, unknown>>;

  for (const r of apRows) {
    const sched = r.planned_date ? String(r.planned_date) : String(r.due_date);
    if (sched < params.startDate || sched > params.endDate) continue;
    const cur = String(r.currency_code) as CurrencyCode;
    const isOverdue = sched < todayIso;
    events.push({
      id: `ap-${String(r.id)}`,
      companyId: String(r.company_id),
      title: `Pembayaran Pemasok ${String(r.invoice_number)}`,
      eventType: 'AP_PAYMENT',
      sourceModule: 'AP',
      sourceRecordId: String(r.id),
      counterparty: String(r.vendor_name),
      direction: 'OUTFLOW',
      category: 'OPERATING',
      currencyCode: cur,
      amountDecimal: String(r.outstanding_decimal),
      amountReportingDecimal: toReporting(String(r.outstanding_decimal), cur),
      scheduledDate: sched,
      originalDate: String(r.due_date),
      status: isOverdue ? 'OVERDUE' : sched === todayIso ? 'DUE_TODAY' : r.planned_date ? 'RESCHEDULED' : 'UPCOMING',
      isRecurring: false,
      isOverdue,
      notes: r.planned_date ? `Dijadwalkan ulang dari ${String(r.due_date)}` : 'Jatuh tempo faktur AP',
      canTransition: false,
    });
  }

  // 4. Loan Installments
  const loanInsts = params.db
    .prepare(
      `SELECT ls.id, ls.company_id, ls.due_date, ls.total_installment_decimal, ls.status, l.loan_number, l.lender_name, l.currency_code
       FROM loan_schedules ls
       JOIN loans l ON l.id = ls.loan_id
       WHERE ls.tenant_id = ? AND ls.company_id IN (${ph})
         AND ls.status IN ('SCHEDULED','PARTIAL','OVERDUE')
         AND ls.due_date >= ? AND ls.due_date <= ?`
    )
    .all(params.tenantId, ...params.companyIds, params.startDate, params.endDate) as Array<Record<string, unknown>>;

  for (const r of loanInsts) {
    const cur = String(r.currency_code) as CurrencyCode;
    const due = String(r.due_date);
    const isOverdue = due < todayIso;
    events.push({
      id: `loan-${String(r.id)}`,
      companyId: String(r.company_id),
      title: `Angsuran Pinjaman ${String(r.loan_number)}`,
      eventType: 'LOAN_INSTALLMENT',
      sourceModule: 'DEBT',
      sourceRecordId: String(r.id),
      counterparty: String(r.lender_name),
      direction: 'OUTFLOW',
      category: 'FINANCING',
      currencyCode: cur,
      amountDecimal: String(r.total_installment_decimal),
      amountReportingDecimal: toReporting(String(r.total_installment_decimal), cur),
      scheduledDate: due,
      originalDate: due,
      status: isOverdue ? 'OVERDUE' : due === todayIso ? 'DUE_TODAY' : 'UPCOMING',
      isRecurring: false,
      isOverdue,
      notes: 'Jadwal pokok + bunga pinjaman',
      canTransition: false,
    });
  }

  // 5. Deposit Maturities
  const deps = params.db
    .prepare(
      `SELECT id, company_id, deposit_number, bank_name, currency_code, principal_decimal, projected_net_interest_decimal, maturity_date
       FROM deposits
       WHERE tenant_id = ? AND company_id IN (${ph})
         AND status = 'ACTIVE'
         AND maturity_date >= ? AND maturity_date <= ?`
    )
    .all(params.tenantId, ...params.companyIds, params.startDate, params.endDate) as Array<Record<string, unknown>>;

  for (const r of deps) {
    const cur = String(r.currency_code) as CurrencyCode;
    const matDate = String(r.maturity_date);
    const totalMat = toMoneyString(d(String(r.principal_decimal)).plus(d(String(r.projected_net_interest_decimal))));
    events.push({
      id: `dep-${String(r.id)}`,
      companyId: String(r.company_id),
      title: `Jatuh Tempo Deposito ${String(r.deposit_number)}`,
      eventType: 'DEPOSIT_MATURITY',
      sourceModule: 'TREASURY_DEPOSIT',
      sourceRecordId: String(r.id),
      counterparty: String(r.bank_name),
      direction: 'INFLOW',
      category: 'INVESTING',
      currencyCode: cur,
      amountDecimal: totalMat,
      amountReportingDecimal: toReporting(totalMat, cur),
      scheduledDate: matDate,
      originalDate: matDate,
      status: matDate === todayIso ? 'DUE_TODAY' : matDate < todayIso ? 'OVERDUE' : 'UPCOMING',
      isRecurring: false,
      isOverdue: matDate < todayIso,
      notes: 'Pokok + bunga neto jatuh tempo',
      canTransition: false,
    });
  }

  events.sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));

  // Build daily projected cash flow curve over active event dates
  const byDate = new Map<string, { inflow: Decimal; outflow: Decimal; count: number }>();
  for (const ev of events) {
    if (ev.status === 'CANCELLED' || ev.status === 'COMPLETED' || ev.direction === 'TRANSFER') continue;
    const slot = byDate.get(ev.scheduledDate) ?? { inflow: new Decimal(0), outflow: new Decimal(0), count: 0 };
    const amt = d(ev.amountReportingDecimal);
    if (ev.direction === 'INFLOW') slot.inflow = slot.inflow.plus(amt);
    else slot.outflow = slot.outflow.plus(amt);
    slot.count += 1;
    byDate.set(ev.scheduledDate, slot);
  }

  let running = currentAvailReporting;
  const shortageDates: Array<{ date: string; projectedBalance: string; threshold: string; shortfall: string }> = [];
  const dailyProjection = Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, slot]) => {
      const opening = running;
      const net = slot.inflow.minus(slot.outflow);
      const closing = opening.plus(net);
      running = closing;
      const belowMin = closing.lessThan(effectiveMinThreshold);
      if (belowMin) {
        shortageDates.push({
          date,
          projectedBalance: toMoneyString(closing),
          threshold: toMoneyString(effectiveMinThreshold),
          shortfall: toMoneyString(effectiveMinThreshold.minus(closing)),
        });
      }
      return {
        date,
        openingBalance: toMoneyString(opening),
        inflow: toMoneyString(slot.inflow),
        outflow: toMoneyString(slot.outflow),
        netCashFlow: toMoneyString(net),
        closingBalance: toMoneyString(closing),
        belowMinimum: belowMin,
        eventCount: slot.count,
      };
    });

  const recurringRules = params.db
    .prepare(`SELECT * FROM recurring_cash_events WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY next_run_date ASC`)
    .all(params.tenantId, ...params.companyIds) as Array<Record<string, unknown>>;

  const reminders = params.db
    .prepare(
      `SELECT r.*, e.title as event_title, e.scheduled_date
       FROM cash_event_reminders r
       LEFT JOIN cash_calendar_events e ON e.id = r.calendar_event_id
       WHERE r.tenant_id = ? AND r.company_id IN (${ph})
       ORDER BY r.remind_at ASC`
    )
    .all(params.tenantId, ...params.companyIds) as Array<Record<string, unknown>>;

  return {
    events,
    dailyProjection,
    recurringRules,
    reminders,
    shortageDates,
    minimumCashThreshold: toMoneyString(effectiveMinThreshold),
    currentAvailableCash: toMoneyString(currentAvailReporting),
  };
}

export function createManualCalendarEvent(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  bankAccountId?: string | null;
  title: string;
  eventType: string;
  counterparty: string;
  direction: 'INFLOW' | 'OUTFLOW' | 'TRANSFER';
  category: 'OPERATING' | 'INVESTING' | 'FINANCING';
  currencyCode: string;
  amountDecimal: string;
  scheduledDate: string;
  reminderDaysBefore?: number;
  notes?: string;
  actorId: string;
}) {
  const id = crypto.randomUUID();
  const daysBefore = params.reminderDaysBefore ?? 3;
  params.db.exec('BEGIN IMMEDIATE');
  try {
    params.db
      .prepare(
        `INSERT INTO cash_calendar_events (
          id, tenant_id, company_id, bank_account_id, title, event_type, source_module,
          counterparty, direction, category, currency_code, amount_decimal,
          scheduled_date, original_date, status, is_recurring, reminder_days_before, notes, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, 'MANUAL', ?, ?, ?, ?, ?, ?, ?, 'PLANNED', 0, ?, ?, ?)`
      )
      .run(
        id,
        params.tenantId,
        params.companyId,
        params.bankAccountId ?? null,
        params.title,
        params.eventType,
        params.counterparty,
        params.direction,
        params.category,
        params.currencyCode,
        toMoneyString(params.amountDecimal),
        params.scheduledDate,
        params.scheduledDate,
        daysBefore,
        params.notes ?? '',
        params.actorId
      );

    if (daysBefore > 0) {
      const remDt = new Date(`${params.scheduledDate.slice(0, 10)}T00:00:00Z`);
      remDt.setUTCDate(remDt.getUTCDate() - daysBefore);
      params.db
        .prepare(
          `INSERT INTO cash_event_reminders (id, tenant_id, company_id, calendar_event_id, remind_at, channel, status, message)
           VALUES (?, ?, ?, ?, ?, 'IN_APP', 'PENDING', ?)`
        )
        .run(
          crypto.randomUUID(),
          params.tenantId,
          params.companyId,
          id,
          remDt.toISOString().slice(0, 10),
          `Pengingat H-${daysBefore}: ${params.title} (${params.currencyCode} ${toMoneyString(params.amountDecimal)}) jatuh tempo ${params.scheduledDate}`
        );
    }
    params.db.exec('COMMIT');
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }
  return { id };
}

export function transitionCalendarEvent(params: {
  db: DatabaseSync;
  eventId: string;
  action: 'COMPLETE' | 'CANCEL' | 'RESCHEDULE';
  newDate?: string;
  notes?: string;
  actorId: string;
}) {
  const existing = params.db
    .prepare(`SELECT * FROM cash_calendar_events WHERE id = ?`)
    .get(params.eventId) as Record<string, unknown> | undefined;
  if (!existing) throw new Error('Agenda kas tidak ditemukan.');

  if (params.action === 'RESCHEDULE') {
    if (!params.newDate) throw new Error('Tanggal baru wajib diisi untuk penjadwalan ulang.');
    params.db
      .prepare(
        `UPDATE cash_calendar_events SET scheduled_date = ?, status = 'RESCHEDULED', notes = COALESCE(?, notes), updated_by = ?, updated_at = datetime('now') WHERE id = ?`
      )
      .run(params.newDate, params.notes ?? null, params.actorId, params.eventId);
    return { id: params.eventId, status: 'RESCHEDULED', scheduledDate: params.newDate };
  }

  const nextStatus = params.action === 'COMPLETE' ? 'COMPLETED' : 'CANCELLED';
  params.db
    .prepare(
      `UPDATE cash_calendar_events SET status = ?, notes = COALESCE(?, notes), updated_by = ?, updated_at = datetime('now') WHERE id = ?`
    )
    .run(nextStatus, params.notes ?? null, params.actorId, params.eventId);
  return { id: params.eventId, status: nextStatus };
}

export function createRecurringCashEventAndGenerate(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  bankAccountId?: string | null;
  eventName: string;
  eventType: 'PAYROLL' | 'TAX' | 'RENT' | 'UTILITY' | 'LOAN_INSTALLMENT' | 'DEPOSIT_INTEREST' | 'SUBSCRIPTION' | 'OTHER';
  direction: 'INFLOW' | 'OUTFLOW';
  category: 'OPERATING' | 'INVESTING' | 'FINANCING';
  directLineType: string;
  counterparty: string;
  currencyCode: string;
  amountDecimal: string;
  frequency: 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'ANNUAL';
  startDate: string;
  endDate?: string | null;
  occurrencesCount?: number;
  reminderDaysBefore?: number;
  actorId: string;
}) {
  const ruleId = crypto.randomUUID();
  const count = Math.min(24, Math.max(1, params.occurrencesCount ?? 3));
  const remDays = params.reminderDaysBefore ?? 3;

  params.db.exec('BEGIN IMMEDIATE');
  try {
    let runDate = params.startDate;
    const generatedIds: string[] = [];

    params.db
      .prepare(
        `INSERT INTO recurring_cash_events (
          id, tenant_id, company_id, bank_account_id, event_name, event_type,
          direction, category, direct_line_type, counterparty, currency_code, amount_decimal,
          frequency, start_date, end_date, next_run_date, reminder_days_before, status, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`
      )
      .run(
        ruleId,
        params.tenantId,
        params.companyId,
        params.bankAccountId ?? null,
        params.eventName,
        params.eventType,
        params.direction,
        params.category,
        params.directLineType,
        params.counterparty,
        params.currencyCode,
        toMoneyString(params.amountDecimal),
        params.frequency,
        params.startDate,
        params.endDate ?? null,
        runDate,
        remDays,
        params.actorId
      );

    for (let i = 0; i < count; i += 1) {
      if (params.endDate && runDate > params.endDate) break;
      const evId = crypto.randomUUID();
      params.db
        .prepare(
          `INSERT INTO cash_calendar_events (
            id, tenant_id, company_id, bank_account_id, title, event_type, source_module,
            counterparty, direction, category, currency_code, amount_decimal,
            scheduled_date, original_date, status, is_recurring, recurring_rule_id, reminder_days_before, notes, created_by
          ) VALUES (?, ?, ?, ?, ?, 'RECURRING', 'RECURRING_RULE', ?, ?, ?, ?, ?, ?, ?, 'PLANNED', 1, ?, ?, 'Dibuat otomatis dari aturan kas berulang', ?)`
        )
        .run(
          evId,
          params.tenantId,
          params.companyId,
          params.bankAccountId ?? null,
          `${params.eventName} (${runDate.slice(0, 7)})`,
          params.counterparty,
          params.direction,
          params.category,
          params.currencyCode,
          toMoneyString(params.amountDecimal),
          runDate,
          runDate,
          ruleId,
          remDays,
          params.actorId
        );
      generatedIds.push(evId);
      runDate = advanceDateByFrequency(runDate, params.frequency);
    }

    params.db
      .prepare(`UPDATE recurring_cash_events SET next_run_date = ? WHERE id = ?`)
      .run(runDate, ruleId);

    params.db.exec('COMMIT');
    return { ruleId, generatedEventIds: generatedIds };
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }
}

export function loadLiquidityDashboardAndAlerts(params: {
  db: DatabaseSync;
  tenantId: string;
  companyIds: string[];
  reportingCurrency: CurrencyCode;
  asOfDate?: string;
}) {
  const todayIso = params.asOfDate ?? new Date().toISOString().slice(0, 10);
  if (params.companyIds.length === 0) {
    return {
      summary: calculateLiquidityPositionAndRunway({
        totalCashBalance: '0.00',
        restrictedCash: '0.00',
        blockedCash: '0.00',
        undrawnCreditFacilities: '0.00',
        minimumCashRequired: '0.00',
        projectedNetCashBurnDaily: '0.00',
      }),
      minimumCashRules: [],
      alerts: [],
      snapshots: [],
      poolingExecutions: [],
      creditFacilities: [],
    };
  }

  const ph = placeholders(params.companyIds);
  const rates = loadExchangeRates(params.db, params.tenantId);
  const accounts = loadBankAccounts(params.db, params.tenantId, params.companyIds, false).filter(
    (a) => a.status !== 'INACTIVE'
  );

  let totalCash = new Decimal(0);
  let restrictedCash = new Decimal(0);
  let blockedCash = new Decimal(0);
  let accountMinOp = new Decimal(0);

  for (const acc of accounts) {
    const convBal = convertCurrencySafe(acc.balanceDecimal, acc.currencyCode, params.reportingCurrency, rates, todayIso);
    if (convBal.convertedAmount) totalCash = totalCash.plus(d(convBal.convertedAmount));
    const convRes = convertCurrencySafe(acc.restrictedDecimal, acc.currencyCode, params.reportingCurrency, rates, todayIso);
    if (convRes.convertedAmount) restrictedCash = restrictedCash.plus(d(convRes.convertedAmount));
    const convBlk = convertCurrencySafe(acc.blockedDecimal, acc.currencyCode, params.reportingCurrency, rates, todayIso);
    if (convBlk.convertedAmount) blockedCash = blockedCash.plus(d(convBlk.convertedAmount));
    const convMin = convertCurrencySafe(acc.minimumOperatingDecimal, acc.currencyCode, params.reportingCurrency, rates, todayIso);
    if (convMin.convertedAmount) accountMinOp = accountMinOp.plus(d(convMin.convertedAmount));
  }

  const facilities = params.db
    .prepare(
      `SELECT * FROM credit_facilities WHERE tenant_id = ? AND company_id IN (${ph}) AND status = 'ACTIVE'`
    )
    .all(params.tenantId, ...params.companyIds) as Array<Record<string, unknown>>;

  let undrawnFacilities = new Decimal(0);
  for (const f of facilities) {
    const conv = convertCurrencySafe(
      String(f.available_limit_decimal),
      String(f.currency_code) as CurrencyCode,
      params.reportingCurrency,
      rates,
      todayIso
    );
    if (conv.convertedAmount) undrawnFacilities = undrawnFacilities.plus(d(conv.convertedAmount));
  }

  const minimumCashRules = params.db
    .prepare(
      `SELECT r.*, a.account_name
       FROM minimum_cash_rules r
       LEFT JOIN bank_accounts a ON a.id = r.bank_account_id
       WHERE r.tenant_id = ? AND r.company_id IN (${ph})
       ORDER BY r.created_at DESC`
    )
    .all(params.tenantId, ...params.companyIds) as Array<Record<string, unknown>>;

  let rulesMinSum = new Decimal(0);
  for (const r of minimumCashRules.filter((x) => Number(x.is_active) === 1)) {
    const conv = convertCurrencySafe(
      String(r.minimum_balance_decimal),
      String(r.currency_code) as CurrencyCode,
      params.reportingCurrency,
      rates,
      todayIso
    );
    if (conv.convertedAmount) rulesMinSum = rulesMinSum.plus(d(conv.convertedAmount));
  }

  const effectiveMinReq = Decimal.max(accountMinOp, rulesMinSum);

  // Compute net 30-day cash flows for burn/runway estimation from approved cash transactions
  const d30 = new Date(`${todayIso}T00:00:00Z`);
  d30.setUTCDate(d30.getUTCDate() - 30);
  const start30 = d30.toISOString().slice(0, 10);
  const recentTx = params.db
    .prepare(
      `SELECT direction, currency_code, amount_decimal
       FROM cash_transactions
       WHERE tenant_id = ? AND company_id IN (${ph})
         AND status = 'APPROVED' AND is_internal_transfer = 0
         AND transaction_date >= ?`
    )
    .all(params.tenantId, ...params.companyIds, start30) as Array<Record<string, unknown>>;

  let recentIn = new Decimal(0);
  let recentOut = new Decimal(0);
  for (const tx of recentTx) {
    const conv = convertCurrencySafe(
      String(tx.amount_decimal),
      String(tx.currency_code) as CurrencyCode,
      params.reportingCurrency,
      rates,
      todayIso
    );
    if (!conv.convertedAmount) continue;
    if (String(tx.direction) === 'INFLOW') recentIn = recentIn.plus(d(conv.convertedAmount));
    else recentOut = recentOut.plus(d(conv.convertedAmount));
  }
  const netDailyBurn = recentOut.minus(recentIn).dividedBy(30);

  // Upcoming 30-day horizon scheduled cash inflows & outflows
  const d30Fwd = new Date(`${todayIso}T00:00:00Z`);
  d30Fwd.setUTCDate(d30Fwd.getUTCDate() + 30);
  const cal30 = loadCashCalendarOverview({
    db: params.db,
    tenantId: params.tenantId,
    companyIds: params.companyIds,
    startDate: todayIso,
    endDate: d30Fwd.toISOString().slice(0, 10),
    reportingCurrency: params.reportingCurrency,
    todayDate: todayIso,
  });

  let horizonIn = new Decimal(0);
  let horizonOut = new Decimal(0);
  for (const ev of cal30.events) {
    if (ev.status === 'CANCELLED' || ev.status === 'COMPLETED' || ev.direction === 'TRANSFER') continue;
    if (ev.direction === 'INFLOW') horizonIn = horizonIn.plus(d(ev.amountReportingDecimal));
    else horizonOut = horizonOut.plus(d(ev.amountReportingDecimal));
  }

  const summary = calculateLiquidityPositionAndRunway({
    totalCashBalance: toMoneyString(totalCash),
    restrictedCash: toMoneyString(restrictedCash),
    blockedCash: toMoneyString(blockedCash),
    undrawnCreditFacilities: toMoneyString(undrawnFacilities),
    minimumCashRequired: toMoneyString(effectiveMinReq),
    projectedNetCashBurnDaily: toMoneyString(netDailyBurn),
    projectedInflowsHorizon: toMoneyString(horizonIn),
    projectedOutflowsHorizon: toMoneyString(horizonOut),
  });

  const alerts = params.db
    .prepare(
      `SELECT la.*, a.account_name
       FROM liquidity_alerts la
       LEFT JOIN bank_accounts a ON a.id = la.bank_account_id
       WHERE la.tenant_id = ? AND la.company_id IN (${ph})
       ORDER BY la.created_at DESC LIMIT 50`
    )
    .all(params.tenantId, ...params.companyIds) as Array<Record<string, unknown>>;

  const snapshots = params.db
    .prepare(
      `SELECT * FROM liquidity_snapshots WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY snapshot_date DESC, created_at DESC LIMIT 20`
    )
    .all(params.tenantId, ...params.companyIds) as Array<Record<string, unknown>>;

  const poolingExecutions = params.db
    .prepare(
      `SELECT pe.*, cpr.rule_name, h.account_name as header_account_name, p.account_name as participant_account_name
       FROM cash_pooling_executions pe
       JOIN cash_pooling_rules cpr ON cpr.id = pe.rule_id
       JOIN bank_accounts h ON h.id = pe.header_account_id
       JOIN bank_accounts p ON p.id = pe.participant_account_id
       WHERE pe.tenant_id = ? AND pe.company_id IN (${ph})
       ORDER BY pe.created_at DESC LIMIT 50`
    )
    .all(params.tenantId, ...params.companyIds) as Array<Record<string, unknown>>;

  return {
    summary,
    minimumCashRules,
    alerts,
    snapshots,
    poolingExecutions,
    creditFacilities: facilities,
  };
}

export function generateAndSaveLiquiditySnapshot(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  reportingCurrency: CurrencyCode;
  asOfDate: string;
  actorId: string;
}) {
  const data = loadLiquidityDashboardAndAlerts({
    db: params.db,
    tenantId: params.tenantId,
    companyIds: [params.companyId],
    reportingCurrency: params.reportingCurrency,
    asOfDate: params.asOfDate,
  });

  const s = data.summary;
  const snapId = crypto.randomUUID();

  params.db.exec('BEGIN IMMEDIATE');
  try {
    params.db
      .prepare(
        `INSERT INTO liquidity_snapshots (
          id, tenant_id, company_id, snapshot_date, currency_code,
          available_cash_decimal, restricted_cash_decimal, blocked_cash_decimal,
          undrawn_facility_decimal, minimum_cash_required_decimal, liquidity_gap_decimal,
          surplus_cash_decimal, avg_daily_burn_decimal, cash_runway_days, runway_status, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        snapId,
        params.tenantId,
        params.companyId,
        params.asOfDate,
        params.reportingCurrency,
        s.availableCash,
        s.restrictedCash,
        s.blockedCash,
        s.undrawnCreditFacilities,
        s.minimumCashRequired,
        s.liquidityGap,
        s.liquiditySurplus,
        s.avgDailyBurn,
        s.cashRunwayDays,
        s.runwayStatus,
        params.actorId
      );

    if (d(s.liquidityGap).isNegative()) {
      params.db
        .prepare(
          `INSERT INTO liquidity_alerts (
            id, tenant_id, company_id, alert_type, severity, threshold_decimal, projected_decimal, shortfall_decimal, alert_date, message, status
          ) VALUES (?, ?, ?, 'NEGATIVE_GAP', 'HIGH', ?, ?, ?, ?, ?, 'OPEN')`
        )
        .run(
          crypto.randomUUID(),
          params.tenantId,
          params.companyId,
          s.minimumCashRequired,
          s.projectedAvailableCash,
          toMoneyString(d(s.liquidityGap).abs()),
          params.asOfDate,
          `Proyeksi liquidity gap negatif sebesar ${params.reportingCurrency} ${toMoneyString(d(s.liquidityGap).abs())} di bawah ketentuan minimum kas.`
        );
    }

    params.db.exec('COMMIT');
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }

  return { snapshotId: snapId, summary: s };
}

export function executeCashPoolingSweep(params: {
  db: DatabaseSync;
  ruleId: string;
  executionDate: string;
  actorId: string;
}) {
  const rule = params.db
    .prepare(`SELECT * FROM cash_pooling_rules WHERE id = ?`)
    .get(params.ruleId) as Record<string, unknown> | undefined;
  if (!rule) throw new Error('Aturan cash pooling tidak ditemukan.');
  if (String(rule.status) !== 'ACTIVE') throw new Error('Aturan cash pooling tidak aktif.');

  const headerAcc = params.db
    .prepare(`SELECT * FROM bank_accounts WHERE id = ?`)
    .get(String(rule.header_account_id)) as Record<string, unknown> | undefined;
  const partAcc = params.db
    .prepare(`SELECT * FROM bank_accounts WHERE id = ?`)
    .get(String(rule.participant_account_id)) as Record<string, unknown> | undefined;

  if (!headerAcc || !partAcc) throw new Error('Rekening header atau participant tidak ditemukan.');
  if (String(headerAcc.currency_code) !== String(partAcc.currency_code)) {
    throw new Error('Cash pooling lintas mata uang tidak diizinkan secara otomatis tanpa konversi FX.');
  }

  const isIntercompany = String(headerAcc.company_id) !== String(partAcc.company_id);
  const partAvail = Decimal.max(
    0,
    d(String(partAcc.balance_decimal)).minus(d(String(partAcc.restricted_decimal))).minus(d(String(partAcc.blocked_decimal)))
  );
  const targetBal = String(rule.pooling_type) === 'ZERO_BALANCE' ? new Decimal(0) : d(String(rule.target_balance_decimal));
  const delta = partAvail.minus(targetBal);

  if (delta.abs().lessThanOrEqualTo('0.01')) {
    throw new Error('Saldo rekening participant sudah sesuai target saldo pooling (tidak ada selisih untuk disweep).');
  }

  const direction: 'UPSTREAM_TO_HEADER' | 'DOWNSTREAM_FROM_HEADER' = delta.greaterThan(0)
    ? 'UPSTREAM_TO_HEADER'
    : 'DOWNSTREAM_FROM_HEADER';
  const sweepAmt = delta.abs();
  const sweepAmtStr = toMoneyString(sweepAmt);

  const fromAcc = direction === 'UPSTREAM_TO_HEADER' ? partAcc : headerAcc;
  const toAcc = direction === 'UPSTREAM_TO_HEADER' ? headerAcc : partAcc;

  const fromAvail = d(String(fromAcc.balance_decimal))
    .minus(d(String(fromAcc.restricted_decimal)))
    .minus(d(String(fromAcc.blocked_decimal)));
  if (fromAvail.lessThan(sweepAmt)) {
    throw new Error(
      `Saldo tersedia pada rekening sumber (${toMoneyString(fromAvail)}) tidak mencukupi untuk sweep ${sweepAmtStr}.`
    );
  }

  const execId = crypto.randomUUID();
  const linkId = crypto.randomUUID();
  const cur = String(headerAcc.currency_code);
  const headerBefore = String(headerAcc.balance_decimal);
  const partBefore = String(partAcc.balance_decimal);

  params.db.exec('BEGIN IMMEDIATE');
  try {
    const outRes = postLinkedCashTransaction({
      db: params.db,
      tenantId: String(rule.tenant_id),
      companyId: String(fromAcc.company_id),
      bankAccountId: String(fromAcc.id),
      direction: 'OUTFLOW',
      category: 'OPERATING',
      directLineType: 'INTERNAL_TRANSFER',
      description: `Cash Pooling Sweep (${String(rule.rule_name)}) ke ${String(toAcc.account_name)}`,
      counterparty: String(toAcc.account_name),
      currencyCode: cur,
      amountDecimal: sweepAmtStr,
      transactionDate: params.executionDate,
      referenceNumber: `POOL-${execId.slice(0, 8).toUpperCase()}`,
      sourceModule: 'CASH_POOLING',
      sourceRecordId: `${execId}-OUT`,
      isInternalTransfer: !isIntercompany,
      transferLinkId: linkId,
      actorId: params.actorId,
    });

    const inRes = postLinkedCashTransaction({
      db: params.db,
      tenantId: String(rule.tenant_id),
      companyId: String(toAcc.company_id),
      bankAccountId: String(toAcc.id),
      direction: 'INFLOW',
      category: 'OPERATING',
      directLineType: 'INTERNAL_TRANSFER',
      description: `Cash Pooling Sweep (${String(rule.rule_name)}) dari ${String(fromAcc.account_name)}`,
      counterparty: String(fromAcc.account_name),
      currencyCode: cur,
      amountDecimal: sweepAmtStr,
      transactionDate: params.executionDate,
      referenceNumber: `POOL-${execId.slice(0, 8).toUpperCase()}`,
      sourceModule: 'CASH_POOLING',
      sourceRecordId: `${execId}-IN`,
      isInternalTransfer: !isIntercompany,
      transferLinkId: linkId,
      actorId: params.actorId,
    });

    if (!isIntercompany) {
      params.db
        .prepare(
          `INSERT INTO transaction_transfer_links (
            id, tenant_id, company_id, from_bank_account_id, to_bank_account_id,
            outflow_transaction_id, inflow_transaction_id, currency_code, amount_decimal,
            transfer_date, reference_number, status, created_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'APPROVED', ?)`
        )
        .run(
          linkId,
          String(rule.tenant_id),
          String(rule.company_id),
          String(fromAcc.id),
          String(toAcc.id),
          outRes.cashTransactionId,
          inRes.cashTransactionId,
          cur,
          sweepAmtStr,
          params.executionDate,
          `POOL-${execId.slice(0, 8).toUpperCase()}`,
          params.actorId
        );
    }

    const headerAfter = direction === 'UPSTREAM_TO_HEADER' ? inRes.newBankBalance : outRes.newBankBalance;
    const partAfter = direction === 'UPSTREAM_TO_HEADER' ? outRes.newBankBalance : inRes.newBankBalance;

    params.db
      .prepare(
        `INSERT INTO cash_pooling_executions (
          id, tenant_id, company_id, rule_id, execution_date, header_account_id, participant_account_id,
          sweep_direction, currency_code, sweep_amount_decimal, header_balance_before, header_balance_after,
          participant_balance_before, participant_balance_after, is_intercompany, transfer_link_id, approval_status, executed_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'EXECUTED', ?)`
      )
      .run(
        execId,
        String(rule.tenant_id),
        String(rule.company_id),
        params.ruleId,
        params.executionDate,
        String(headerAcc.id),
        String(partAcc.id),
        direction,
        cur,
        sweepAmtStr,
        headerBefore,
        headerAfter,
        partBefore,
        partAfter,
        isIntercompany ? 1 : 0,
        !isIntercompany ? linkId : null,
        params.actorId
      );

    params.db.exec('COMMIT');

    return {
      executionId: execId,
      sweepDirection: direction,
      sweepAmount: sweepAmtStr,
      headerBalanceAfter: headerAfter,
      participantBalanceAfter: partAfter,
      isIntercompany,
      transferLinkId: !isIntercompany ? linkId : null,
    };
  } catch (err) {
    params.db.exec('ROLLBACK');
    throw err;
  }
}

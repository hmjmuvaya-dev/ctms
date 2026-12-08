import crypto from 'crypto';
import Decimal from 'decimal.js';
import { Router } from 'express';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { CurrencyCode } from '../../types/ctms';
import { recordAuditLog } from '../db/database';
import { AuthedRequest, checkTenantCompanyPermission, requireAuth } from '../security/auth';
import { resolveScopeCompanyIds } from './coreRoutes';
import { reportToPdfBuffer } from '../services/pdfReportGenerator';
import {
  createCreditFacility,
  createDepositWithSchedule,
  createLoanWithSchedule,
  createOrUpdateBankReconciliation,
  loadTreasuryOverview,
  parseAndImportBankStatementCsv,
  parseXlsxToCsvText,
  recordLoanDrawdown,
  recordLoanRepayment,
  reopenBankReconciliation,
  resetLoanFloatingInterestRate,
  reverseBankTransactionMatch,
  settleDeposit,
  upsertFxExposure,
} from '../services/treasuryPhase2Service';
import {
  allocateCustomerReceipt,
  allocateUnallocatedReceiptToInvoice,
  allocateVendorPayment,
  createCustomerCreditNote,
  createOrUpdateApPaymentPlan,
  createVendorCreditNote,
  createVendorWithMaskedBank,
  loadArApInventoryOverview,
  recordInventoryMovementAndRevalue,
  reverseCustomerReceipt,
  reverseVendorPayment,
  runPaymentTimingSimulation,
  runWorkingCapitalRequirementSimulation,
} from '../services/arApInventoryService';
import {
  computeAndSaveForecastActualComparison,
  createBudgetAllocation,
  createBudgetVersion,
  createCapexPlan,
  createOpexPlan,
  createRevenuePlan,
  generateAndSaveHybridForecast,
  loadBudgetingAndForecastOverview,
  syncBudgetActualsFromTransactions,
  transitionBudgetVersion,
  transitionForecastVersion,
  updateBudgetDraftVersion,
} from '../services/budgetForecastService';
import {
  createManualCalendarEvent,
  createRecurringCashEventAndGenerate,
  executeCashPoolingSweep,
  generateAndSaveLiquiditySnapshot,
  loadCashCalendarOverview,
  loadLiquidityDashboardAndAlerts,
  transitionCalendarEvent,
} from '../services/cashCalendarLiquidityService';
import {
  executeAndPersistScenarioRun,
  executeAndPersistSensitivityRun,
  loadIndustryIntelligenceForCompany,
} from '../services/scenarioIndustryService';
import {
  CanonicalReportCode,
  generateCanonicalReport,
  listReportDefinitions,
  reportToCsv,
  reportToXlsxBuffer,
} from '../services/reportingExportService';

const CURRENCIES = ['IDR', 'USD', 'SGD', 'EUR', 'JPY', 'CNY', 'AUD', 'GBP'] as const;

const positiveDecimalStr = z.string().refine((val) => {
  try {
    const n = new Decimal(val);
    return n.isFinite() && n.greaterThanOrEqualTo(0);
  } catch {
    return false;
  }
}, 'Nilai desimal tidak valid atau negatif');

const decimalStr = z.string().refine((val) => {
  try {
    return new Decimal(val).isFinite();
  } catch {
    return false;
  }
}, 'Format angka desimal tidak valid');

const REPORT_CODES = [
  'DAILY_CASH_POSITION',
  'GROUP_CASH_POSITION',
  'WEEKLY_CASH_FORECAST',
  'THIRTEEN_WEEK_CASH_FLOW',
  'MONTHLY_CASH_FLOW',
  'ANNUAL_CASH_FLOW',
  'DIRECT_CASH_FLOW',
  'INDIRECT_CASH_FLOW',
  'TREASURY_POSITION',
  'BANK_BALANCE_REPORT',
  'LOAN_SCHEDULE',
  'DEPOSIT_MATURITY_REPORT',
  'INTEREST_EXPENSE_REPORT',
  'AR_AGING',
  'AP_AGING',
  'WORKING_CAPITAL_REPORT',
  'BUDGET_VS_ACTUAL',
  'FORECAST_VS_ACTUAL',
  'FINANCIAL_RATIOS',
  'SCENARIO_COMPARISON',
  'FX_EXPOSURE',
  'LIQUIDITY_RISK_REPORT',
  'INTEREST_RATE_RISK_REPORT',
  'LIQUIDITY_STRESS_REPORT',
  'INDUSTRY_KPI_REPORT',
  'MACRO_INTELLIGENCE_REPORT',
  'GROUP_CONSOLIDATION_REPORT',
  'FINANCIAL_HEALTH_REPORT',
  'AUDIT_TRAIL_REPORT',
  'APPROVAL_HISTORY_REPORT',
] as const;

export function createPhase2Routes(db: DatabaseSync): Router {
  const router = Router();

  // ======================== 1. TREASURY MODULE ========================
  router.get('/phase2/treasury/overview', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'treasury', 'view');
    if (!scope) return;
    res.json(loadTreasuryOverview(db, scope.tenantId, scope.companyIds));
  });

  router.patch('/phase2/treasury/bank-accounts/:id', requireAuth(db), (req: AuthedRequest, res) => {
    const accId = String(req.params.id);
    const existing = db.prepare(`SELECT * FROM bank_accounts WHERE id = ?`).get(accId) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Rekening bank tidak ditemukan.' });
      return;
    }
    const tenantId = String(existing.tenant_id);
    const companyId = String(existing.company_id);
    if (!checkTenantCompanyPermission(req.user!, tenantId, companyId, 'cash', 'update')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk mengubah rekening bank.' });
      return;
    }

    const schema = z.object({
      accountName: z.string().min(2).optional(),
      status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
      restrictedDecimal: positiveDecimalStr.optional(),
      blockedDecimal: positiveDecimalStr.optional(),
      minimumOperatingDecimal: positiveDecimalStr.optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input pembaruan rekening tidak valid.' });
      return;
    }
    const d = parsed.data;
    db.prepare(
      `UPDATE bank_accounts SET
         account_name = COALESCE(?, account_name),
         status = COALESCE(?, status),
         restricted_decimal = COALESCE(?, restricted_decimal),
         blocked_decimal = COALESCE(?, blocked_decimal),
         minimum_operating_decimal = COALESCE(?, minimum_operating_decimal),
         last_synced_at = datetime('now')
       WHERE id = ?`
    ).run(d.accountName ?? null, d.status ?? null, d.restrictedDecimal ?? null, d.blockedDecimal ?? null, d.minimumOperatingDecimal ?? null, accId);

    recordAuditLog(db, {
      tenantId,
      companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'UPDATE_BANK_ACCOUNT',
      entity: 'bank_account',
      entityId: accId,
      before: { status: existing.status, accountName: existing.account_name },
      after: d,
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.json({ id: accId, updated: true });
  });

  router.post('/phase2/treasury/statements/import', requireAuth(db), async (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      bankAccountId: z.string().min(1),
      csvText: z.string().optional(),
      xlsxBase64: z.string().optional(),
      previewOnly: z.boolean().optional(),
      mapping: z
        .object({
          dateCol: z.string().optional(),
          descCol: z.string().optional(),
          refCol: z.string().optional(),
          debitCol: z.string().optional(),
          creditCol: z.string().optional(),
          counterpartyCol: z.string().optional(),
        })
        .optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || (!parsed.data.csvText && !parsed.data.xlsxBase64)) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Data statement CSV atau Excel (.xlsx) wajib diisi.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'treasury', d.previewOnly ? 'view' : 'reconcile')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk mengimpor statement bank.' });
      return;
    }
    try {
      const effectiveCsv = d.xlsxBase64 ? await parseXlsxToCsvText(d.xlsxBase64) : String(d.csvText || '');
      const result = parseAndImportBankStatementCsv({
        db,
        tenantId: d.tenantId,
        companyId: d.companyId,
        bankAccountId: d.bankAccountId,
        csvText: effectiveCsv,
        sourceType: d.xlsxBase64 ? 'EXCEL_IMPORT' : 'CSV_IMPORT',
        mapping: d.mapping,
        previewOnly: d.previewOnly,
        actorId: req.user!.id,
      });
      if (!d.previewOnly) {
        recordAuditLog(db, {
          tenantId: d.tenantId,
          companyId: d.companyId,
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          action: 'IMPORT_BANK_STATEMENT',
          entity: 'bank_transaction',
          entityId: d.bankAccountId,
          after: {
            sourceType: d.xlsxBase64 ? 'EXCEL_IMPORT' : 'CSV_IMPORT',
            importedCount: result.importedCount,
            duplicateCount: result.duplicateCount,
            autoMatchedCount: result.autoMatchedCount,
            ambiguousSuggestedCount: result.ambiguousSuggestedCount,
          },
          ipAddress: req.ip,
          correlationId: req.correlationId || '',
        });
      }
      res.status(d.previewOnly ? 200 : 201).json(result);
    } catch (err) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: err instanceof Error ? err.message : 'Gagal memproses file statement.' });
    }
  });

  router.post('/phase2/treasury/reconciliations', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      bankAccountId: z.string().min(1),
      periodCode: z.string().min(7),
      statementDate: z.string().min(8),
      statementOpeningBalance: decimalStr,
      statementClosingBalance: decimalStr,
      adjustedTimingDecimal: decimalStr.optional(),
      explainedVarianceNotes: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input rekonsiliasi bank tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'treasury', 'reconcile')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk menjalankan rekonsiliasi.' });
      return;
    }
    try {
      const result = createOrUpdateBankReconciliation({ db, ...d, actorId: req.user!.id });
      recordAuditLog(db, {
        tenantId: d.tenantId,
        companyId: d.companyId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'RUN_BANK_RECONCILIATION',
        entity: 'bank_reconciliation',
        entityId: `${d.bankAccountId}:${d.periodCode}`,
        after: result,
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: err instanceof Error ? err.message : 'Gagal menyimpan rekonsiliasi.' });
    }
  });

  router.post('/phase2/treasury/reconciliations/:id/match', requireAuth(db), (req: AuthedRequest, res) => {
    const btId = String(req.params.id);
    const bt = db.prepare(`SELECT * FROM bank_transactions WHERE id = ?`).get(btId) as Record<string, unknown> | undefined;
    if (!bt) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Mutasi bank tidak ditemukan.' });
      return;
    }
    const tenantId = String(bt.tenant_id);
    const companyId = String(bt.company_id);
    if (!checkTenantCompanyPermission(req.user!, tenantId, companyId, 'treasury', 'reconcile')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk matching mutasi.' });
      return;
    }

    const locked = db
      .prepare(`SELECT id FROM bank_reconciliations WHERE bank_account_id = ? AND period_code = ? AND status = 'LOCKED'`)
      .get(String(bt.bank_account_id), String(bt.transaction_date).slice(0, 7)) as { id: string } | undefined;
    if (locked) {
      res.status(409).json({ code: 'TRANSACTION_INVALID_STATE', error: 'Periode rekonsiliasi berstatus LOCKED. Buka kembali (Reopen) dengan alasan resmi terlebih dahulu.' });
      return;
    }

    const schema = z.object({
      cashTransactionId: z.string().nullable().optional(),
      status: z.enum(['MANUAL_MATCHED', 'PARTIAL_MATCHED', 'RECONCILED', 'EXCLUDED']),
      reason: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Status match tidak valid.' });
      return;
    }

    db.prepare(
      `UPDATE bank_transactions
       SET matched_cash_tx_id = ?, reconciliation_status = ?, suggestion_status = ?, match_reason = COALESCE(?, match_reason),
           matched_by = ?, matched_at = datetime('now'), updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      parsed.data.cashTransactionId ?? null,
      parsed.data.status,
      parsed.data.status === 'EXCLUDED' ? 'NONE' : 'MANUAL_MATCHED',
      parsed.data.reason ?? null,
      req.user!.id,
      btId
    );

    if (parsed.data.cashTransactionId && ['MANUAL_MATCHED', 'RECONCILED'].includes(parsed.data.status)) {
      db.prepare(`UPDATE cash_transactions SET is_reconciled = 1, reconciled_at = datetime('now') WHERE id = ? AND tenant_id = ?`).run(
        parsed.data.cashTransactionId,
        tenantId
      );
    }

    recordAuditLog(db, {
      tenantId,
      companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'MATCH_BANK_TRANSACTION',
      entity: 'bank_transaction',
      entityId: btId,
      after: parsed.data,
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.json({ id: btId, status: parsed.data.status });
  });

  router.post('/phase2/treasury/reconciliations/:id/reverse-match', requireAuth(db), (req: AuthedRequest, res) => {
    const btId = String(req.params.id);
    const bt = db.prepare(`SELECT tenant_id, company_id FROM bank_transactions WHERE id = ?`).get(btId) as
      | { tenant_id: string; company_id: string }
      | undefined;
    if (!bt) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Mutasi bank tidak ditemukan.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, bt.tenant_id, bt.company_id, 'treasury', 'reconcile')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk membatalkan match.' });
      return;
    }
    const schema = z.object({ reason: z.string().min(3) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Alasan pembatalan match wajib diisi (minimal 3 karakter).' });
      return;
    }
    try {
      const result = reverseBankTransactionMatch({ db, bankTransactionId: btId, reason: parsed.data.reason, actorId: req.user!.id });
      recordAuditLog(db, {
        tenantId: bt.tenant_id,
        companyId: bt.company_id,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'REVERSE_BANK_MATCH',
        entity: 'bank_transaction',
        entityId: btId,
        after: { reason: parsed.data.reason, ...result },
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.json(result);
    } catch (err) {
      res.status(409).json({ code: 'TRANSACTION_INVALID_STATE', error: err instanceof Error ? err.message : 'Gagal membatalkan match.' });
    }
  });

  router.post('/phase2/treasury/reconciliations/:id/approve', requireAuth(db), (req: AuthedRequest, res) => {
    const reconId = String(req.params.id);
    const recon = db.prepare(`SELECT * FROM bank_reconciliations WHERE id = ?`).get(reconId) as Record<string, unknown> | undefined;
    if (!recon) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Rekonsiliasi tidak ditemukan.' });
      return;
    }
    const tenantId = String(recon.tenant_id);
    const companyId = String(recon.company_id);
    if (!checkTenantCompanyPermission(req.user!, tenantId, companyId, 'treasury', 'approve')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk menyetujui rekonsiliasi.' });
      return;
    }

    const diff = new Decimal(String(recon.reconciled_difference)).abs();
    const hasNotes = String(recon.explained_variance_notes || '').trim().length > 0;
    if (diff.greaterThan('0.01') && !hasNotes) {
      res.status(400).json({
        code: 'TRANSACTION_INVALID_STATE',
        error: 'Rekonsiliasi tidak dapat disetujui selama terdapat selisih tanpa catatan penjelasan resmi.',
      });
      return;
    }

    const lock = req.body?.lock === true;
    const nextStatus = lock ? 'LOCKED' : 'APPROVED';
    db.prepare(
      `UPDATE bank_reconciliations SET status = ?, approved_by = ?, approved_at = datetime('now'), locked_by = CASE WHEN ? = 'LOCKED' THEN ? ELSE locked_by END, locked_at = CASE WHEN ? = 'LOCKED' THEN datetime('now') ELSE locked_at END WHERE id = ?`
    ).run(nextStatus, req.user!.id, nextStatus, req.user!.id, nextStatus, reconId);

    // Mark matched cash transactions in this bank account & period as reconciled
    db.prepare(
      `UPDATE cash_transactions
       SET is_reconciled = 1, reconciled_at = COALESCE(reconciled_at, datetime('now'))
       WHERE id IN (
         SELECT matched_cash_tx_id FROM bank_transactions
         WHERE bank_account_id = ? AND substr(transaction_date, 1, 7) = ?
           AND matched_cash_tx_id IS NOT NULL
           AND reconciliation_status IN ('AUTO_MATCHED','MANUAL_MATCHED','PARTIAL_MATCHED','RECONCILED')
       )`
    ).run(String(recon.bank_account_id), String(recon.period_code));

    db.prepare(
      `UPDATE bank_transactions
       SET reconciliation_status = 'RECONCILED', updated_at = datetime('now')
       WHERE bank_account_id = ? AND substr(transaction_date, 1, 7) = ?
         AND reconciliation_status IN ('AUTO_MATCHED','MANUAL_MATCHED')`
    ).run(String(recon.bank_account_id), String(recon.period_code));

    recordAuditLog(db, {
      tenantId,
      companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: `${nextStatus}_RECONCILIATION`,
      entity: 'bank_reconciliation',
      entityId: reconId,
      after: { status: nextStatus },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.json({ id: reconId, status: nextStatus });
  });

  router.post('/phase2/treasury/reconciliations/:id/reopen', requireAuth(db), (req: AuthedRequest, res) => {
    const reconId = String(req.params.id);
    const recon = db.prepare(`SELECT tenant_id, company_id FROM bank_reconciliations WHERE id = ?`).get(reconId) as
      | { tenant_id: string; company_id: string }
      | undefined;
    if (!recon) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Dokumen rekonsiliasi tidak ditemukan.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, recon.tenant_id, recon.company_id, 'treasury', 'approve')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Hanya otoritas approver/CFO yang dapat membuka kembali rekonsiliasi terkunci.' });
      return;
    }
    const schema = z.object({ reason: z.string().min(5) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Alasan pembukaan kembali rekonsiliasi wajib diisi (min 5 karakter).' });
      return;
    }
    const result = reopenBankReconciliation({ db, reconciliationId: reconId, reason: parsed.data.reason, actorId: req.user!.id });
    recordAuditLog(db, {
      tenantId: recon.tenant_id,
      companyId: recon.company_id,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'REOPEN_RECONCILIATION',
      entity: 'bank_reconciliation',
      entityId: reconId,
      after: { reason: parsed.data.reason, ...result },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.json(result);
  });

  router.post('/phase2/treasury/reconciliation-exceptions', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      reconciliationId: z.string().nullable().optional(),
      bankTransactionId: z.string().nullable().optional(),
      cashTransactionId: z.string().nullable().optional(),
      exceptionType: z.enum(['TIMING_DIFFERENCE', 'BANK_FEE', 'UNIDENTIFIED_DEPOSIT', 'FX_DIFF', 'DUPLICATE_SUSPECT', 'PARTIAL_ALLOCATION']),
      amountDecimal: positiveDecimalStr,
      notes: z.string().min(3),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Data pengecualian rekonsiliasi tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'treasury', 'reconcile')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk mencatat selisih/exception.' });
      return;
    }
    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO bank_reconciliation_exceptions (id, tenant_id, company_id, reconciliation_id, bank_transaction_id, cash_transaction_id, exception_type, amount_decimal, notes, resolution_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN')`
    ).run(id, d.tenantId, d.companyId, d.reconciliationId ?? null, d.bankTransactionId ?? null, d.cashTransactionId ?? null, d.exceptionType, d.amountDecimal, d.notes);
    res.status(201).json({ id, resolutionStatus: 'OPEN' });
  });

  router.patch('/phase2/treasury/reconciliation-exceptions/:id', requireAuth(db), (req: AuthedRequest, res) => {
    const exId = String(req.params.id);
    const existing = db.prepare(`SELECT tenant_id, company_id FROM bank_reconciliation_exceptions WHERE id = ?`).get(exId) as
      | { tenant_id: string; company_id: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Exception rekonsiliasi tidak ditemukan.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, existing.tenant_id, existing.company_id, 'treasury', 'reconcile')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak.' });
      return;
    }
    const schema = z.object({ status: z.enum(['OPEN', 'RESOLVED', 'WRITTEN_OFF']), notes: z.string().optional() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Status exception tidak valid.' });
      return;
    }
    db.prepare(
      `UPDATE bank_reconciliation_exceptions SET resolution_status = ?, notes = COALESCE(?, notes), resolved_by = ?, resolved_at = datetime('now') WHERE id = ?`
    ).run(parsed.data.status, parsed.data.notes ?? null, req.user!.id, exId);
    res.json({ id: exId, resolutionStatus: parsed.data.status });
  });

  router.post('/phase2/treasury/deposits', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      bankName: z.string().min(2),
      depositNumber: z.string().min(2),
      currencyCode: z.enum(CURRENCIES),
      principalDecimal: positiveDecimalStr,
      interestRatePct: positiveDecimalStr,
      startDate: z.string().min(8),
      maturityDate: z.string().min(8),
      dayCountConvention: z.union([z.literal(360), z.literal(365)]),
      compoundingConvention: z.enum(['SIMPLE', 'MONTHLY', 'QUARTERLY', 'ANNUAL']),
      taxRatePct: positiveDecimalStr.optional(),
      earlyWithdrawalPenaltyPct: positiveDecimalStr.optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || new Decimal(parsed.data.principalDecimal).lessThanOrEqualTo(0)) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input deposito tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'treasury', 'create')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk menambah deposito.' });
      return;
    }
    try {
      const result = createDepositWithSchedule({
        db,
        ...d,
        taxRatePct: d.taxRatePct ?? '20.00',
        earlyWithdrawalPenaltyPct: d.earlyWithdrawalPenaltyPct ?? '0.50',
        actorId: req.user!.id,
      });
      recordAuditLog(db, {
        tenantId: d.tenantId,
        companyId: d.companyId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'CREATE_DEPOSIT',
        entity: 'deposit',
        entityId: result.id,
        after: { depositNumber: d.depositNumber, principal: d.principalDecimal, netInterest: result.calculation.netInterest },
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ code: 'DUPLICATE_RECORD', error: err instanceof Error ? err.message : 'Gagal membuat deposito.' });
    }
  });

  router.post('/phase2/treasury/deposits/:id/settle', requireAuth(db), (req: AuthedRequest, res) => {
    const depId = String(req.params.id);
    const dep = db.prepare(`SELECT tenant_id, company_id FROM deposits WHERE id = ?`).get(depId) as
      | { tenant_id: string; company_id: string }
      | undefined;
    if (!dep) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Deposito tidak ditemukan.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, dep.tenant_id, dep.company_id, 'treasury', 'update')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk pencairan deposito.' });
      return;
    }
    const schema = z.object({
      settlementType: z.enum(['MATURED', 'WITHDRAWN_EARLY']),
      settlementDate: z.string().min(8),
      bankAccountId: z.string().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input pencairan deposito tidak valid.' });
      return;
    }
    try {
      const result = settleDeposit({ db, depositId: depId, ...parsed.data, actorId: req.user!.id });
      recordAuditLog(db, {
        tenantId: dep.tenant_id,
        companyId: dep.company_id,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'SETTLE_DEPOSIT',
        entity: 'deposit',
        entityId: depId,
        after: result,
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ code: 'TRANSACTION_INVALID_STATE', error: err instanceof Error ? err.message : 'Gagal mencairkan deposito.' });
    }
  });

  router.post('/phase2/treasury/credit-facilities', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      lenderName: z.string().min(2),
      facilityCode: z.string().min(2),
      facilityType: z.enum(['TERM_LOAN', 'REVOLVING', 'WORKING_CAPITAL', 'OVERDRAFT', 'SYNDICATION', 'LC_LINE']),
      currencyCode: z.enum(CURRENCIES),
      facilityLimitDecimal: positiveDecimalStr,
      commitmentFeePct: positiveDecimalStr.optional(),
      maturityDate: z.string().min(8),
      covenantMinDscr: decimalStr.nullable().optional(),
      collateralReference: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || new Decimal(parsed.data.facilityLimitDecimal).lessThanOrEqualTo(0)) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input fasilitas kredit tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'treasury', 'create')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk menambah fasilitas kredit.' });
      return;
    }
    try {
      const result = createCreditFacility({
        db,
        ...d,
        commitmentFeePct: d.commitmentFeePct ?? '0.25',
        actorId: req.user!.id,
      });
      recordAuditLog(db, {
        tenantId: d.tenantId,
        companyId: d.companyId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'CREATE_CREDIT_FACILITY',
        entity: 'credit_facility',
        entityId: result.id,
        after: { facilityCode: d.facilityCode, facilityLimit: result.facilityLimit },
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.status(201).json(result);
    } catch {
      res.status(409).json({ code: 'DUPLICATE_RECORD', error: 'Kode fasilitas kredit sudah terdaftar pada perusahaan ini.' });
    }
  });

  router.post('/phase2/treasury/loans', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      facilityId: z.string().nullable().optional(),
      bankAccountId: z.string().nullable().optional(),
      lenderName: z.string().min(2),
      loanNumber: z.string().min(2),
      facilityType: z.string().min(2),
      currencyCode: z.enum(CURRENCIES),
      facilityLimitDecimal: positiveDecimalStr,
      principalDrawnDecimal: positiveDecimalStr,
      interestRateType: z.enum(['FIXED', 'FLOATING']),
      benchmarkRatePct: positiveDecimalStr,
      spreadPct: decimalStr,
      dayCountBasis: z.union([z.literal(360), z.literal(365)]),
      dayCountConvention: z.enum(['ACTUAL_365', 'ACTUAL_360', '30_360']).optional(),
      amortizationMethod: z.enum(['EQUAL_PRINCIPAL', 'ANNUITY', 'BULLET', 'INTEREST_ONLY', 'CUSTOM']),
      repaymentFrequency: z.enum(['MONTHLY', 'QUARTERLY', 'SEMI_ANNUAL', 'ANNUAL', 'AT_MATURITY']),
      termMonths: z.number().int().min(1).max(360),
      gracePeriodMonths: z.number().int().min(0).max(60),
      startDate: z.string().min(8),
      maturityDate: z.string().min(8),
      covenantMinDscr: decimalStr.nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || new Decimal(parsed.data.principalDrawnDecimal).lessThanOrEqualTo(0)) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input fasilitas pinjaman tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'treasury', 'create')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk menambah pinjaman.' });
      return;
    }
    try {
      const result = createLoanWithSchedule({ db, ...d, actorId: req.user!.id });
      recordAuditLog(db, {
        tenantId: d.tenantId,
        companyId: d.companyId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'CREATE_LOAN',
        entity: 'loan',
        entityId: result.id,
        after: { loanNumber: d.loanNumber, principal: d.principalDrawnDecimal, amortizationMethod: d.amortizationMethod },
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: err instanceof Error ? err.message : 'Gagal menyimpan pinjaman.' });
    }
  });

  router.post('/phase2/treasury/loans/:id/drawdown', requireAuth(db), (req: AuthedRequest, res) => {
    const loanId = String(req.params.id);
    const loan = db.prepare(`SELECT tenant_id, company_id FROM loans WHERE id = ?`).get(loanId) as
      | { tenant_id: string; company_id: string }
      | undefined;
    if (!loan) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Pinjaman tidak ditemukan.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, loan.tenant_id, loan.company_id, 'treasury', 'update')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk mencatat penarikan pinjaman.' });
      return;
    }
    const schema = z.object({
      drawdownDate: z.string().min(8),
      amountDecimal: positiveDecimalStr,
      bankAccountId: z.string().nullable().optional(),
      referenceNumber: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input penarikan pinjaman tidak valid.' });
      return;
    }
    try {
      const result = recordLoanDrawdown({ db, loanId, ...parsed.data, actorId: req.user!.id });
      recordAuditLog(db, {
        tenantId: loan.tenant_id,
        companyId: loan.company_id,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'RECORD_LOAN_DRAWDOWN',
        entity: 'loan',
        entityId: loanId,
        after: result,
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: err instanceof Error ? err.message : 'Gagal mencatat drawdown.' });
    }
  });

  router.post('/phase2/treasury/loans/:id/rate-reset', requireAuth(db), (req: AuthedRequest, res) => {
    const loanId = String(req.params.id);
    const loan = db.prepare(`SELECT tenant_id, company_id FROM loans WHERE id = ?`).get(loanId) as
      | { tenant_id: string; company_id: string }
      | undefined;
    if (!loan) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Pinjaman tidak ditemukan.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, loan.tenant_id, loan.company_id, 'treasury', 'update')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk rate reset pinjaman.' });
      return;
    }
    const schema = z.object({
      effectiveDate: z.string().min(8),
      benchmarkRatePct: positiveDecimalStr,
      spreadPct: decimalStr,
      sourceReference: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input floating rate reset tidak valid.' });
      return;
    }
    try {
      const result = resetLoanFloatingInterestRate({ db, loanId, ...parsed.data, actorId: req.user!.id });
      recordAuditLog(db, {
        tenantId: loan.tenant_id,
        companyId: loan.company_id,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'RESET_LOAN_INTEREST_RATE',
        entity: 'loan',
        entityId: loanId,
        after: result,
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: err instanceof Error ? err.message : 'Gagal reset suku bunga.' });
    }
  });

  router.post('/phase2/treasury/loans/:id/repayment', requireAuth(db), (req: AuthedRequest, res) => {
    const loanId = String(req.params.id);
    const loan = db.prepare(`SELECT tenant_id, company_id FROM loans WHERE id = ?`).get(loanId) as
      | { tenant_id: string; company_id: string }
      | undefined;
    if (!loan) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Pinjaman tidak ditemukan.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, loan.tenant_id, loan.company_id, 'treasury', 'update')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk mencatat pembayaran utang.' });
      return;
    }
    const schema = z.object({
      paymentDate: z.string().min(8),
      principalPaidDecimal: positiveDecimalStr,
      interestPaidDecimal: positiveDecimalStr,
      feePaidDecimal: positiveDecimalStr.optional(),
      bankAccountId: z.string().nullable().optional(),
      referenceNumber: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input pelunasan utang tidak valid.' });
      return;
    }
    try {
      const result = recordLoanRepayment({ db, loanId, ...parsed.data, actorId: req.user!.id });
      recordAuditLog(db, {
        tenantId: loan.tenant_id,
        companyId: loan.company_id,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'RECORD_LOAN_REPAYMENT',
        entity: 'loan',
        entityId: loanId,
        after: result,
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: err instanceof Error ? err.message : 'Gagal mencatat pembayaran.' });
    }
  });

  router.post('/phase2/treasury/fx-exposures', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      foreignCurrency: z.enum(CURRENCIES),
      reportingCurrency: z.enum(CURRENCIES),
      foreignAssetsDecimal: positiveDecimalStr,
      foreignLiabilitiesDecimal: positiveDecimalStr,
      spotRateDecimal: positiveDecimalStr,
      hedgeCoveragePct: positiveDecimalStr,
      asOfDate: z.string().min(8),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input eksposur valas tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'treasury', 'create')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak.' });
      return;
    }
    const result = upsertFxExposure({ db, ...d });
    res.status(201).json(result);
  });

  // ======================== 2. AR / AP / INVENTORY / WC ========================
  router.get('/phase2/wc/overview', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'working_capital', 'view');
    if (!scope) return;
    const referenceDate = req.query.referenceDate ? String(req.query.referenceDate) : new Date().toISOString().slice(0, 10);
    res.json(loadArApInventoryOverview(db, scope.tenantId, scope.companyIds, referenceDate));
  });

  router.post('/phase2/wc/customers', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      customerCode: z.string().min(2),
      customerName: z.string().min(2),
      customerType: z.enum(['CORPORATE', 'RETAIL', 'GOVERNMENT', 'INTERCOMPANY', 'EXPORT']),
      currencyCode: z.enum(CURRENCIES),
      creditLimitDecimal: positiveDecimalStr,
      paymentTermsDays: z.number().int().min(0).max(365),
      creditRiskCategory: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input pelanggan tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'ar', 'create')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk menambah pelanggan.' });
      return;
    }
    const id = crypto.randomUUID();
    try {
      db.prepare(
        `INSERT INTO customers (id, tenant_id, company_id, customer_code, customer_name, customer_type, currency_code, credit_limit_decimal, payment_terms_days, credit_risk_category, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(id, d.tenantId, d.companyId, d.customerCode.toUpperCase(), d.customerName, d.customerType, d.currencyCode, d.creditLimitDecimal, d.paymentTermsDays, d.creditRiskCategory, req.user!.id);
      res.status(201).json({ id });
    } catch {
      res.status(400).json({ code: 'DUPLICATE_RECORD', error: 'Kode pelanggan sudah terdaftar pada perusahaan ini.' });
    }
  });

  router.post('/phase2/wc/ar-invoices', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      customerId: z.string().min(1),
      invoiceNumber: z.string().min(2),
      invoiceDate: z.string().min(8),
      dueDate: z.string().min(8),
      currencyCode: z.enum(CURRENCIES),
      invoiceAmountDecimal: positiveDecimalStr,
      collectionProbability: decimalStr.optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || new Decimal(parsed.data.invoiceAmountDecimal).lessThanOrEqualTo(0)) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input faktur AR tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'ar', 'create')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk menambah faktur AR.' });
      return;
    }
    const id = crypto.randomUUID();
    try {
      db.prepare(
        `INSERT INTO customer_invoices (id, tenant_id, company_id, customer_id, invoice_number, invoice_date, due_date, currency_code, subtotal_decimal, tax_decimal, invoice_amount_decimal, paid_amount_decimal, outstanding_decimal, collection_probability, status, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '0.00', ?, '0.00', ?, ?, 'POSTED', ?)`
      ).run(id, d.tenantId, d.companyId, d.customerId, d.invoiceNumber, d.invoiceDate, d.dueDate, d.currencyCode, d.invoiceAmountDecimal, d.invoiceAmountDecimal, d.invoiceAmountDecimal, d.collectionProbability ?? '0.90', req.user!.id);
      res.status(201).json({ id });
    } catch {
      res.status(400).json({ code: 'DUPLICATE_RECORD', error: 'Nomor faktur AR sudah ada.' });
    }
  });

  router.post('/phase2/wc/ar-receipts', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      customerId: z.string().min(1),
      invoiceId: z.string().nullable().optional(),
      bankAccountId: z.string().nullable().optional(),
      receiptNumber: z.string().min(2),
      receiptDate: z.string().min(8),
      currencyCode: z.enum(CURRENCIES),
      amountDecimal: positiveDecimalStr,
      paymentMethod: z.string().min(2),
      allowAdvanceExcess: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input alokasi penerimaan AR tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'ar', 'update')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk mencatat penerimaan piutang.' });
      return;
    }
    try {
      const result = allocateCustomerReceipt({ db, ...d, actorId: req.user!.id });
      recordAuditLog(db, {
        tenantId: d.tenantId,
        companyId: d.companyId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'ALLOCATE_AR_RECEIPT',
        entity: 'customer_receipt',
        entityId: result.receiptId,
        after: result,
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: err instanceof Error ? err.message : 'Gagal alokasi receipt.' });
    }
  });

  router.post('/phase2/wc/ar-receipts/:id/allocate', requireAuth(db), (req: AuthedRequest, res) => {
    const receiptId = String(req.params.id);
    const rec = db.prepare(`SELECT tenant_id, company_id FROM customer_receipts WHERE id = ?`).get(receiptId) as
      | { tenant_id: string; company_id: string }
      | undefined;
    if (!rec) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Receipt AR tidak ditemukan.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, rec.tenant_id, rec.company_id, 'ar', 'update')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak.' });
      return;
    }
    const schema = z.object({
      invoiceId: z.string().min(1),
      amountDecimal: positiveDecimalStr,
      allocationDate: z.string().min(8),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input alokasi advance AR tidak valid.' });
      return;
    }
    try {
      const result = allocateUnallocatedReceiptToInvoice({ db, receiptId, ...parsed.data, actorId: req.user!.id });
      res.json(result);
    } catch (err) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: err instanceof Error ? err.message : 'Gagal mengalokasikan advance.' });
    }
  });

  router.post('/phase2/wc/ar-receipts/:id/reverse', requireAuth(db), (req: AuthedRequest, res) => {
    const receiptId = String(req.params.id);
    const rec = db.prepare(`SELECT tenant_id, company_id FROM customer_receipts WHERE id = ?`).get(receiptId) as
      | { tenant_id: string; company_id: string }
      | undefined;
    if (!rec) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Receipt AR tidak ditemukan.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, rec.tenant_id, rec.company_id, 'ar', 'approve')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak: dibutuhkan otoritas ar.approve untuk membatalkan penerimaan.' });
      return;
    }
    const schema = z.object({ reversalDate: z.string().min(8), reason: z.string().min(3) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Tanggal dan alasan reversal AR wajib diisi.' });
      return;
    }
    try {
      const result = reverseCustomerReceipt({ db, receiptId, ...parsed.data, actorId: req.user!.id });
      recordAuditLog(db, {
        tenantId: rec.tenant_id,
        companyId: rec.company_id,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'REVERSE_AR_RECEIPT',
        entity: 'customer_receipt',
        entityId: receiptId,
        after: { reason: parsed.data.reason, ...result },
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ code: 'TRANSACTION_INVALID_STATE', error: err instanceof Error ? err.message : 'Gagal membatalkan receipt.' });
    }
  });

  router.post('/phase2/wc/ar-credit-notes', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      customerId: z.string().min(1),
      invoiceId: z.string().nullable().optional(),
      creditNoteNumber: z.string().min(2),
      issueDate: z.string().min(8),
      currencyCode: z.enum(CURRENCIES),
      amountDecimal: positiveDecimalStr,
      reason: z.string().min(3),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input credit note AR tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'ar', 'create')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak.' });
      return;
    }
    try {
      const result = createCustomerCreditNote({ db, ...d, actorId: req.user!.id });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: err instanceof Error ? err.message : 'Gagal membuat credit note AR.' });
    }
  });

  router.post('/phase2/wc/vendors', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      vendorCode: z.string().min(2),
      vendorName: z.string().min(2),
      vendorCategory: z.enum(['RAW_MATERIAL', 'LOGISTICS', 'UTILITY', 'CONTRACTOR', 'IT_SAAS', 'PROFESSIONAL', 'OTHER']),
      currencyCode: z.enum(CURRENCIES),
      paymentTermsDays: z.number().int().min(0).max(365),
      bankName: z.string().min(2),
      bankAccountNumber: z.string().min(4),
      riskClassification: z.enum(['LOW', 'MEDIUM', 'HIGH']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input pemasok tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'ap', 'create')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk menambah pemasok.' });
      return;
    }
    try {
      const result = createVendorWithMaskedBank({ db, ...d, actorId: req.user!.id });
      res.status(201).json(result);
    } catch {
      res.status(400).json({ code: 'DUPLICATE_RECORD', error: 'Kode pemasok sudah ada.' });
    }
  });

  router.post('/phase2/wc/ap-invoices', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      vendorId: z.string().min(1),
      invoiceNumber: z.string().min(2),
      invoiceDate: z.string().min(8),
      dueDate: z.string().min(8),
      currencyCode: z.enum(CURRENCIES),
      invoiceAmountDecimal: positiveDecimalStr,
      earlyDiscountPct: positiveDecimalStr.optional(),
      paymentPriority: z.enum(['CRITICAL', 'HIGH', 'NORMAL', 'DEFERRABLE']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || new Decimal(parsed.data.invoiceAmountDecimal).lessThanOrEqualTo(0)) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input faktur AP tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'ap', 'create')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk menambah faktur AP.' });
      return;
    }
    const dup = db
      .prepare(`SELECT id FROM vendor_invoices WHERE company_id = ? AND vendor_id = ? AND invoice_number = ?`)
      .get(d.companyId, d.vendorId, d.invoiceNumber) as { id: string } | undefined;
    if (dup) {
      res.status(409).json({ code: 'DUPLICATE_RECORD', error: `Deteksi Duplikat Faktur Pemasok: Nomor ${d.invoiceNumber} sudah tercatat.` });
      return;
    }
    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO vendor_invoices (id, tenant_id, company_id, vendor_id, invoice_number, invoice_date, due_date, currency_code, subtotal_decimal, tax_decimal, invoice_amount_decimal, paid_amount_decimal, outstanding_decimal, early_discount_pct, payment_priority, payment_status, approval_status, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '0.00', ?, '0.00', ?, ?, ?, 'UNPAID', 'SUBMITTED', ?)`
    ).run(id, d.tenantId, d.companyId, d.vendorId, d.invoiceNumber, d.invoiceDate, d.dueDate, d.currencyCode, d.invoiceAmountDecimal, d.invoiceAmountDecimal, d.invoiceAmountDecimal, d.earlyDiscountPct ?? '0.00', d.paymentPriority, req.user!.id);

    res.status(201).json({ id });
  });

  router.post('/phase2/wc/ap-payments', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      vendorId: z.string().min(1),
      invoiceId: z.string().nullable().optional(),
      bankAccountId: z.string().nullable().optional(),
      paymentNumber: z.string().min(2),
      paymentDate: z.string().min(8),
      currencyCode: z.enum(CURRENCIES),
      amountDecimal: positiveDecimalStr,
      paymentMethod: z.string().optional(),
      allowAdvanceExcess: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input pembayaran pemasok tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'ap', 'update')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk alokasi pembayaran AP.' });
      return;
    }
    try {
      const result = allocateVendorPayment({ db, ...d, actorId: req.user!.id });
      recordAuditLog(db, {
        tenantId: d.tenantId,
        companyId: d.companyId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'ALLOCATE_AP_PAYMENT',
        entity: 'vendor_payment',
        entityId: result.paymentId,
        after: result,
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: err instanceof Error ? err.message : 'Gagal mencatat pembayaran.' });
    }
  });

  router.post('/phase2/wc/ap-payments/:id/reverse', requireAuth(db), (req: AuthedRequest, res) => {
    const paymentId = String(req.params.id);
    const pay = db.prepare(`SELECT tenant_id, company_id FROM vendor_payments WHERE id = ?`).get(paymentId) as
      | { tenant_id: string; company_id: string }
      | undefined;
    if (!pay) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Pembayaran AP tidak ditemukan.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, pay.tenant_id, pay.company_id, 'ap', 'approve')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak: dibutuhkan otoritas ap.approve untuk membatalkan pembayaran.' });
      return;
    }
    const schema = z.object({ reversalDate: z.string().min(8), reason: z.string().min(3) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Tanggal dan alasan reversal pembayaran AP wajib diisi.' });
      return;
    }
    try {
      const result = reverseVendorPayment({ db, paymentId, ...parsed.data, actorId: req.user!.id });
      recordAuditLog(db, {
        tenantId: pay.tenant_id,
        companyId: pay.company_id,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'REVERSE_AP_PAYMENT',
        entity: 'vendor_payment',
        entityId: paymentId,
        after: { reason: parsed.data.reason, ...result },
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ code: 'TRANSACTION_INVALID_STATE', error: err instanceof Error ? err.message : 'Gagal membatalkan pembayaran AP.' });
    }
  });

  router.post('/phase2/wc/ap-credit-notes', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      vendorId: z.string().min(1),
      invoiceId: z.string().nullable().optional(),
      creditNoteNumber: z.string().min(2),
      issueDate: z.string().min(8),
      currencyCode: z.enum(CURRENCIES),
      amountDecimal: positiveDecimalStr,
      reason: z.string().min(3),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input nota kredit AP tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'ap', 'create')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak.' });
      return;
    }
    try {
      const result = createVendorCreditNote({ db, ...d, actorId: req.user!.id });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: err instanceof Error ? err.message : 'Gagal membuat credit note AP.' });
    }
  });

  router.post('/phase2/wc/payment-plans', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      planName: z.string().min(2),
      vendorInvoiceId: z.string().min(1),
      proposedPaymentDate: z.string().min(8),
      proposedAmountDecimal: positiveDecimalStr,
      priority: z.enum(['CRITICAL', 'HIGH', 'NORMAL', 'DEFERRABLE']),
      notes: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input rencana penjadwalan bayar AP tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'ap', 'create')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk menyusun jadwal bayar AP.' });
      return;
    }
    try {
      const result = createOrUpdateApPaymentPlan({ db, ...d, actorId: req.user!.id });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: err instanceof Error ? err.message : 'Gagal membuat jadwal bayar.' });
    }
  });

  router.post('/phase2/wc/payment-plans/:id/transition', requireAuth(db), (req: AuthedRequest, res) => {
    const planId = String(req.params.id);
    const plan = db.prepare(`SELECT tenant_id, company_id FROM payment_plans WHERE id = ?`).get(planId) as
      | { tenant_id: string; company_id: string }
      | undefined;
    if (!plan) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Rencana pembayaran tidak ditemukan.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, plan.tenant_id, plan.company_id, 'ap', 'approve')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk menyetujui jadwal bayar AP.' });
      return;
    }
    const schema = z.object({ action: z.enum(['APPROVE', 'REJECT', 'EXECUTED']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Aksi jadwal bayar tidak valid.' });
      return;
    }
    const nextStatus = parsed.data.action === 'APPROVE' ? 'APPROVED' : parsed.data.action === 'REJECT' ? 'REJECTED' : 'EXECUTED';
    db.prepare(`UPDATE payment_plans SET approval_status = ?, approved_by = ? WHERE id = ?`).run(nextStatus, req.user!.id, planId);
    res.json({ id: planId, approvalStatus: nextStatus });
  });

  router.post('/phase2/wc/payment-simulate', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      shiftedDates: z.record(z.string(), z.string()),
      horizonCutoffDate: z.string().min(8),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input simulasi jadwal bayar tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'ap', 'view')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak.' });
      return;
    }
    res.json(runPaymentTimingSimulation({ db, ...d }));
  });

  router.post('/phase2/wc/inventory/items', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      sku: z.string().min(2),
      itemName: z.string().min(2),
      category: z.string().min(2),
      unitOfMeasure: z.string().min(1),
      currencyCode: z.enum(CURRENCIES),
      valuationMethod: z.enum(['FIFO', 'WEIGHTED_AVERAGE']),
      standardUnitCostDecimal: positiveDecimalStr,
      reorderLevelQty: positiveDecimalStr,
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input SKU persediaan tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'working_capital', 'create')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk menambah item persediaan.' });
      return;
    }
    const id = crypto.randomUUID();
    try {
      db.prepare(
        `INSERT INTO inventory_items (id, tenant_id, company_id, sku, item_name, category, unit_of_measure, currency_code, valuation_method, standard_unit_cost_decimal, reorder_level_qty, status, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`
      ).run(id, d.tenantId, d.companyId, d.sku.toUpperCase(), d.itemName, d.category, d.unitOfMeasure, d.currencyCode, d.valuationMethod, d.standardUnitCostDecimal, d.reorderLevelQty, req.user!.id);
      res.status(201).json({ id });
    } catch {
      res.status(400).json({ code: 'DUPLICATE_RECORD', error: 'Kode SKU sudah terdaftar pada perusahaan ini.' });
    }
  });

  router.post('/phase2/wc/inventory/movements', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      itemId: z.string().min(1),
      locationId: z.string().min(1),
      movementType: z.enum(['OPENING', 'RECEIPT', 'ISSUE', 'TRANSFER_IN', 'TRANSFER_OUT', 'ADJUSTMENT']),
      movementDate: z.string().min(8),
      quantityDecimal: decimalStr,
      unitCostDecimal: positiveDecimalStr,
      referenceNumber: z.string().optional(),
      notes: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input mutasi stok tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'working_capital', 'update')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk mencatat mutasi persediaan.' });
      return;
    }
    try {
      const result = recordInventoryMovementAndRevalue({ db, ...d, actorId: req.user!.id });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: err instanceof Error ? err.message : 'Gagal mencatat mutasi stok.' });
    }
  });

  router.post('/phase2/wc/requirement-simulate', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      projectedSales: positiveDecimalStr,
      projectedCogs: positiveDecimalStr,
      targetDsoDays: positiveDecimalStr,
      targetDioDays: positiveDecimalStr,
      targetDpoDays: positiveDecimalStr,
      priorWorkingCapital: decimalStr,
      periodDays: z.number().int().min(1).max(366),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input simulasi kebutuhan modal kerja tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'working_capital', 'view')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak.' });
      return;
    }
    res.json(runWorkingCapitalRequirementSimulation(d));
  });

  // ======================== 3. BUDGETING & FORECASTING ========================
  router.get('/phase2/budgeting/overview', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'budget', 'view');
    if (!scope) return;
    res.json(loadBudgetingAndForecastOverview(db, scope.tenantId, scope.companyIds));
  });

  router.post('/phase2/budgeting/versions', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      budgetCode: z.string().min(2),
      budgetName: z.string().min(2),
      budgetType: z.enum(['ANNUAL', 'QUARTERLY', 'MONTHLY', 'DEPARTMENT', 'COST_CENTER', 'CAPEX', 'OPEX', 'REVENUE', 'CASH_FLOW']),
      fiscalYear: z.string().min(4),
      periodCode: z.string().min(4),
      currencyCode: z.enum(CURRENCIES),
      lines: z
        .array(
          z.object({
            costCenterCode: z.string().optional(),
            categoryName: z.string().min(2),
            accountNature: z.enum(['REVENUE', 'EXPENSE', 'CAPEX', 'CASH_FLOW']),
            budgetDecimal: positiveDecimalStr,
            actualDecimal: positiveDecimalStr.optional(),
            notes: z.string().optional(),
          })
        )
        .min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input versi anggaran tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'budget', 'create')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk membuat versi anggaran.' });
      return;
    }
    const result = createBudgetVersion({ db, ...d, actorId: req.user!.id });
    recordAuditLog(db, {
      tenantId: d.tenantId,
      companyId: d.companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'CREATE_BUDGET_VERSION',
      entity: 'budget_version',
      entityId: result.id,
      after: { budgetCode: d.budgetCode, versionNumber: result.versionNumber },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.status(201).json(result);
  });

  router.post('/phase2/budgeting/versions/:id/transition', requireAuth(db), (req: AuthedRequest, res) => {
    const bvId = String(req.params.id);
    const bv = db.prepare(`SELECT * FROM budget_versions WHERE id = ?`).get(bvId) as Record<string, unknown> | undefined;
    if (!bv) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Versi anggaran tidak ditemukan.' });
      return;
    }
    const schema = z.object({
      action: z.enum(['SUBMIT', 'REVIEW', 'APPROVE', 'REJECT', 'PUBLISH', 'LOCK', 'REOPEN', 'COPY']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Aksi lifecycle anggaran tidak valid.' });
      return;
    }
    const tenantId = String(bv.tenant_id);
    const companyId = String(bv.company_id);
    const actMap = {
      SUBMIT: 'submit',
      REVIEW: 'update',
      APPROVE: 'approve',
      REJECT: 'reject',
      PUBLISH: 'publish',
      LOCK: 'lock',
      REOPEN: 'lock',
      COPY: 'create',
    } as const;
    if (!checkTenantCompanyPermission(req.user!, tenantId, companyId, 'budget', actMap[parsed.data.action])) {
      res.status(403).json({ code: 'FORBIDDEN', error: `Anda tidak memiliki otoritas budget.${actMap[parsed.data.action]}.` });
      return;
    }
    try {
      const result = transitionBudgetVersion({ db, budgetVersionId: bvId, action: parsed.data.action, actorId: req.user!.id });
      recordAuditLog(db, {
        tenantId,
        companyId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: `BUDGET_${parsed.data.action}`,
        entity: 'budget_version',
        entityId: bvId,
        after: result,
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ code: 'TRANSACTION_INVALID_STATE', error: err instanceof Error ? err.message : 'Transisi status gagal.' });
    }
  });

  router.put('/phase2/budgeting/versions/:id', requireAuth(db), (req: AuthedRequest, res) => {
    const bvId = String(req.params.id);
    const bv = db.prepare(`SELECT tenant_id, company_id FROM budget_versions WHERE id = ?`).get(bvId) as
      | { tenant_id: string; company_id: string }
      | undefined;
    if (!bv) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Versi anggaran tidak ditemukan.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, bv.tenant_id, bv.company_id, 'budget', 'update')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk mengubah draft anggaran.' });
      return;
    }
    const schema = z.object({
      budgetName: z.string().min(2),
      budgetScope: z.enum(['ANNUAL', 'QUARTERLY', 'MONTHLY', 'DEPARTMENT', 'BUSINESS_UNIT', 'COMPANY', 'CONSOLIDATED', 'PROJECT', 'COST_CENTER']).optional(),
      projectCode: z.string().optional(),
      businessUnit: z.string().optional(),
      overspendingAlertPct: positiveDecimalStr.optional(),
      reason: z.string().min(2).default('Pembaruan draft anggaran'),
      lines: z
        .array(
          z.object({
            costCenterCode: z.string().optional(),
            coaId: z.string().nullable().optional(),
            projectCode: z.string().optional(),
            projectName: z.string().optional(),
            businessUnit: z.string().optional(),
            utilizationAlertPct: positiveDecimalStr.optional(),
            categoryName: z.string().min(2),
            accountNature: z.enum(['REVENUE', 'EXPENSE', 'CAPEX', 'CASH_FLOW']),
            budgetDecimal: positiveDecimalStr,
            actualDecimal: positiveDecimalStr.optional(),
            notes: z.string().optional(),
          })
        )
        .min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Data pembaruan draft anggaran tidak valid.' });
      return;
    }
    try {
      const result = updateBudgetDraftVersion({ db, budgetVersionId: bvId, ...parsed.data, actorId: req.user!.id });
      recordAuditLog(db, {
        tenantId: bv.tenant_id,
        companyId: bv.company_id,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'UPDATE_BUDGET_DRAFT',
        entity: 'budget_version',
        entityId: bvId,
        after: result,
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.json(result);
    } catch (err) {
      res.status(409).json({ code: 'TRANSACTION_INVALID_STATE', error: err instanceof Error ? err.message : 'Gagal memperbarui draft.' });
    }
  });

  router.post('/phase2/budgeting/allocations', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      budgetVersionId: z.string().min(1),
      budgetLineId: z.string().nullable().optional(),
      periodCode: z.string().min(4),
      departmentId: z.string().nullable().optional(),
      costCenterCode: z.string().optional(),
      coaId: z.string().nullable().optional(),
      projectCode: z.string().optional(),
      allocationPct: positiveDecimalStr,
      allocatedDecimal: positiveDecimalStr,
      currencyCode: z.enum(CURRENCIES),
      notes: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input alokasi anggaran tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'budget', 'update')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk menambah alokasi anggaran.' });
      return;
    }
    const result = createBudgetAllocation({ db, ...d, actorId: req.user!.id });
    res.status(201).json(result);
  });

  router.post('/phase2/budgeting/versions/:id/sync-actuals', requireAuth(db), (req: AuthedRequest, res) => {
    const bvId = String(req.params.id);
    const bv = db.prepare(`SELECT tenant_id, company_id FROM budget_versions WHERE id = ?`).get(bvId) as
      | { tenant_id: string; company_id: string }
      | undefined;
    if (!bv) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Versi anggaran tidak ditemukan.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, bv.tenant_id, bv.company_id, 'budget', 'update')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk sinkronisasi realisasi anggaran.' });
      return;
    }
    const result = syncBudgetActualsFromTransactions({ db, budgetVersionId: bvId, actorId: req.user!.id });
    recordAuditLog(db, {
      tenantId: bv.tenant_id,
      companyId: bv.company_id,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'SYNC_BUDGET_ACTUALS',
      entity: 'budget_version',
      entityId: bvId,
      after: { totalActual: result.totalActual, txEvaluated: result.transactionsEvaluated },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.json(result);
  });

  router.post('/phase2/budgeting/capex', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      budgetVersionId: z.string().nullable().optional(),
      projectName: z.string().min(2),
      assetCategory: z.string().min(2).default('MACHINERY'),
      currencyCode: z.enum(CURRENCIES),
      plannedAmountDecimal: positiveDecimalStr,
      investmentDate: z.string().min(8),
      paymentSchedule: z.string().optional(),
      usefulLifeYears: z.number().int().min(1).max(50).optional(),
      approvalStatus: z.enum(['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input rencana CAPEX tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'budget', 'create')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak.' });
      return;
    }
    const result = createCapexPlan({ db, ...d });
    res.status(201).json(result);
  });

  router.post('/phase2/budgeting/opex', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      budgetVersionId: z.string().nullable().optional(),
      costCenterCode: z.string().optional(),
      expenseCategory: z.string().min(2),
      periodCode: z.string().min(4),
      currencyCode: z.enum(CURRENCIES),
      plannedAmountDecimal: positiveDecimalStr,
      driverNotes: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input rencana OPEX tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'budget', 'create')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak.' });
      return;
    }
    const result = createOpexPlan({ db, ...d });
    res.status(201).json(result);
  });

  router.post('/phase2/budgeting/revenue', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      budgetVersionId: z.string().nullable().optional(),
      streamName: z.string().min(2),
      periodCode: z.string().min(4),
      currencyCode: z.enum(CURRENCIES),
      volumeDecimal: positiveDecimalStr,
      unitPriceDecimal: positiveDecimalStr,
      plannedRevenueDecimal: positiveDecimalStr.optional(),
      seasonalityFactor: positiveDecimalStr.optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input rencana pendapatan tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'budget', 'create')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak.' });
      return;
    }
    const result = createRevenuePlan({ db, ...d });
    res.status(201).json(result);
  });

  router.post('/phase2/forecasting/generate', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      modelName: z.string().min(2),
      granularity: z.enum(['DAILY', 'WEEKLY', 'THIRTEEN_WEEK', 'MONTHLY', 'QUARTERLY', 'ANNUAL']),
      cashFlowMethod: z.enum(['DIRECT', 'INDIRECT', 'HYBRID']),
      forecastMethod: z
        .enum([
          'HISTORICAL_TREND',
          'MOVING_AVERAGE',
          'GROWTH_RATE',
          'SEASONAL_PATTERN',
          'DRIVER_BASED',
          'CONTRACT_BASED',
          'RECEIVABLE_MATURITY',
          'PAYABLE_MATURITY',
          'MANUAL_ASSUMPTION',
        ])
        .optional(),
      forecastCategory: z
        .enum([
          'DIRECT_CASH_FLOW',
          'INDIRECT_CASH_FLOW',
          'HYBRID_CASH_FLOW',
          'REVENUE',
          'EXPENSE',
          'AR_COLLECTION',
          'AP_PAYMENT',
          'DEBT_REPAYMENT',
          'INTEREST_EXPENSE',
          'WORKING_CAPITAL',
          'LIQUIDITY',
        ])
        .optional(),
      currencyCode: z.enum(CURRENCIES),
      startDate: z.string().min(8),
      horizonCount: z.number().int().min(1).max(90),
      beginningCashDecimal: decimalStr.optional(),
      scenarioType: z.enum(['BASE', 'OPTIMISTIC', 'PESSIMISTIC', 'MANUAL', 'MANAGEMENT_ADJUSTED']).optional(),
      ownerName: z.string().optional(),
      notes: z.string().optional(),
      inflowFactorOverride: positiveDecimalStr.optional(),
      outflowFactorOverride: positiveDecimalStr.optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input model proyeksi kas tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'forecast', 'create')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk membuat proyeksi arus kas.' });
      return;
    }
    const result = generateAndSaveHybridForecast({ db, ...d, actorId: req.user!.id });
    recordAuditLog(db, {
      tenantId: d.tenantId,
      companyId: d.companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'GENERATE_HYBRID_FORECAST',
      entity: 'forecast_version',
      entityId: result.versionId,
      after: {
        granularity: d.granularity,
        forecastMethod: result.forecastMethod,
        forecastCategory: result.forecastCategory,
        scenarioType: d.scenarioType ?? 'BASE',
        reconciliationStatus: result.forecast.reconciliationStatus,
      },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.status(201).json(result);
  });

  router.post('/phase2/forecasting/versions/:id/transition', requireAuth(db), (req: AuthedRequest, res) => {
    const versionId = String(req.params.id);
    const fv = db.prepare(`SELECT tenant_id, company_id FROM forecast_versions WHERE id = ?`).get(versionId) as
      | { tenant_id: string; company_id: string }
      | undefined;
    if (!fv) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Versi proyeksi kas tidak ditemukan.' });
      return;
    }
    const schema = z.object({ action: z.enum(['APPROVE', 'PUBLISH', 'LOCK', 'UNLOCK']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Aksi lifecycle proyeksi tidak valid.' });
      return;
    }
    const permAct =
      parsed.data.action === 'APPROVE'
        ? 'approve'
        : parsed.data.action === 'PUBLISH'
          ? 'publish'
          : 'lock';
    if (!checkTenantCompanyPermission(req.user!, fv.tenant_id, fv.company_id, 'forecast', permAct)) {
      res.status(403).json({ code: 'FORBIDDEN', error: `Otoritas forecast.${permAct} diperlukan.` });
      return;
    }
    try {
      const result = transitionForecastVersion({ db, forecastVersionId: versionId, action: parsed.data.action, actorId: req.user!.id });
      recordAuditLog(db, {
        tenantId: fv.tenant_id,
        companyId: fv.company_id,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: `FORECAST_${parsed.data.action}`,
        entity: 'forecast_version',
        entityId: versionId,
        after: result,
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.json(result);
    } catch (err) {
      res.status(409).json({ code: 'TRANSACTION_INVALID_STATE', error: err instanceof Error ? err.message : 'Transisi gagal.' });
    }
  });

  router.post('/phase2/forecasting/versions/:id/compare-actual', requireAuth(db), (req: AuthedRequest, res) => {
    const versionId = String(req.params.id);
    const fv = db.prepare(`SELECT tenant_id, company_id FROM forecast_versions WHERE id = ?`).get(versionId) as
      | { tenant_id: string; company_id: string }
      | undefined;
    if (!fv) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Versi proyeksi kas tidak ditemukan.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, fv.tenant_id, fv.company_id, 'forecast', 'update')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk menghitung akurasi proyeksi.' });
      return;
    }
    const metrics = computeAndSaveForecastActualComparison({ db, forecastVersionId: versionId });
    res.json(metrics);
  });

  // ======================== 3B. CASH CALENDAR & RECURRING EVENTS ========================
  router.get('/phase2/cash-calendar/overview', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'cash', 'view');
    if (!scope) return;
    const startDate = req.query.startDate ? String(req.query.startDate) : '2026-01-01';
    const endDate = req.query.endDate ? String(req.query.endDate) : '2027-12-31';
    const reportingCurrency = (req.query.currency ? String(req.query.currency) : 'IDR') as CurrencyCode;
    const todayDate = req.query.todayDate ? String(req.query.todayDate) : undefined;
    res.json(
      loadCashCalendarOverview({
        db,
        tenantId: scope.tenantId,
        companyIds: scope.companyIds,
        startDate,
        endDate,
        reportingCurrency,
        todayDate,
      })
    );
  });

  router.post('/phase2/cash-calendar/events', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      bankAccountId: z.string().nullable().optional(),
      title: z.string().min(2),
      eventType: z.enum([
        'AR_RECEIPT',
        'AP_PAYMENT',
        'LOAN_INSTALLMENT',
        'LOAN_MATURITY',
        'DEPOSIT_MATURITY',
        'DEPOSIT_INTEREST',
        'RECURRING',
        'SCHEDULED_TRANSFER',
        'CAPEX',
        'MANUAL',
      ]),
      counterparty: z.string().min(1),
      direction: z.enum(['INFLOW', 'OUTFLOW', 'TRANSFER']),
      category: z.enum(['OPERATING', 'INVESTING', 'FINANCING']),
      currencyCode: z.enum(CURRENCIES),
      amountDecimal: positiveDecimalStr,
      scheduledDate: z.string().min(8),
      reminderDaysBefore: z.number().int().min(0).max(90).optional(),
      notes: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || new Decimal(parsed.data.amountDecimal).lessThanOrEqualTo(0)) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input agenda kalender kas tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'cash', 'create')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk menambah agenda kalender kas.' });
      return;
    }
    const result = createManualCalendarEvent({ db, ...d, actorId: req.user!.id });
    recordAuditLog(db, {
      tenantId: d.tenantId,
      companyId: d.companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'CREATE_CALENDAR_EVENT',
      entity: 'cash_calendar_event',
      entityId: result.id,
      after: { title: d.title, scheduledDate: d.scheduledDate, amountDecimal: d.amountDecimal },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.status(201).json(result);
  });

  router.post('/phase2/cash-calendar/events/:id/transition', requireAuth(db), (req: AuthedRequest, res) => {
    const eventId = String(req.params.id);
    const ev = db.prepare(`SELECT tenant_id, company_id FROM cash_calendar_events WHERE id = ?`).get(eventId) as
      | { tenant_id: string; company_id: string }
      | undefined;
    if (!ev) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Agenda kas tidak ditemukan.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, ev.tenant_id, ev.company_id, 'cash', 'update')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk mengubah status agenda kas.' });
      return;
    }
    const schema = z.object({
      action: z.enum(['COMPLETE', 'CANCEL', 'RESCHEDULE']),
      newDate: z.string().optional(),
      notes: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Aksi agenda kas tidak valid.' });
      return;
    }
    try {
      const result = transitionCalendarEvent({ db, eventId, ...parsed.data, actorId: req.user!.id });
      res.json(result);
    } catch (err) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: err instanceof Error ? err.message : 'Gagal memperbarui agenda.' });
    }
  });

  router.post('/phase2/cash-calendar/recurring', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      bankAccountId: z.string().nullable().optional(),
      eventName: z.string().min(2),
      eventType: z.enum(['PAYROLL', 'TAX', 'RENT', 'UTILITY', 'LOAN_INSTALLMENT', 'DEPOSIT_INTEREST', 'SUBSCRIPTION', 'OTHER']),
      direction: z.enum(['INFLOW', 'OUTFLOW']),
      category: z.enum(['OPERATING', 'INVESTING', 'FINANCING']),
      directLineType: z.string().min(2),
      counterparty: z.string().min(1),
      currencyCode: z.enum(CURRENCIES),
      amountDecimal: positiveDecimalStr,
      frequency: z.enum(['WEEKLY', 'BIWEEKLY', 'MONTHLY', 'QUARTERLY', 'ANNUAL']),
      startDate: z.string().min(8),
      endDate: z.string().nullable().optional(),
      occurrencesCount: z.number().int().min(1).max(24).optional(),
      reminderDaysBefore: z.number().int().min(0).max(90).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || new Decimal(parsed.data.amountDecimal).lessThanOrEqualTo(0)) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input aturan transaksi berulang tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'cash', 'create')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk membuat aturan kas berulang.' });
      return;
    }
    const result = createRecurringCashEventAndGenerate({ db, ...d, actorId: req.user!.id });
    recordAuditLog(db, {
      tenantId: d.tenantId,
      companyId: d.companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'CREATE_RECURRING_CASH_EVENT',
      entity: 'recurring_cash_event',
      entityId: result.ruleId,
      after: { eventName: d.eventName, frequency: d.frequency, generatedCount: result.generatedEventIds.length },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.status(201).json(result);
  });

  router.patch('/phase2/cash-calendar/reminders/:id', requireAuth(db), (req: AuthedRequest, res) => {
    const remId = String(req.params.id);
    const rem = db.prepare(`SELECT tenant_id, company_id FROM cash_event_reminders WHERE id = ?`).get(remId) as
      | { tenant_id: string; company_id: string }
      | undefined;
    if (!rem) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Pengingat kas tidak ditemukan.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, rem.tenant_id, rem.company_id, 'cash', 'update')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak.' });
      return;
    }
    const schema = z.object({ status: z.enum(['PENDING', 'SENT', 'ACKNOWLEDGED', 'DISMISSED']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Status pengingat tidak valid.' });
      return;
    }
    db.prepare(`UPDATE cash_event_reminders SET status = ?, acknowledged_at = datetime('now') WHERE id = ?`).run(
      parsed.data.status,
      remId
    );
    res.json({ id: remId, status: parsed.data.status });
  });

  // ======================== 3C. LIQUIDITY & CASH POOLING ========================
  router.get('/phase2/liquidity/overview', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'treasury', 'view');
    if (!scope) return;
    const reportingCurrency = (req.query.currency ? String(req.query.currency) : 'IDR') as CurrencyCode;
    const asOfDate = req.query.asOfDate ? String(req.query.asOfDate) : undefined;
    res.json(
      loadLiquidityDashboardAndAlerts({
        db,
        tenantId: scope.tenantId,
        companyIds: scope.companyIds,
        reportingCurrency,
        asOfDate,
      })
    );
  });

  router.post('/phase2/liquidity/min-rules', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      bankAccountId: z.string().nullable().optional(),
      ruleName: z.string().min(2),
      currencyCode: z.enum(CURRENCIES),
      minimumBalanceDecimal: positiveDecimalStr,
      warningBufferPct: positiveDecimalStr.optional(),
      effectiveFrom: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input aturan batas kas minimum tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'treasury', 'create')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk membuat aturan minimum kas.' });
      return;
    }
    const id = crypto.randomUUID();
    const effDate = d.effectiveFrom || new Date().toISOString().slice(0, 10);
    db.prepare(
      `INSERT INTO minimum_cash_rules (id, tenant_id, company_id, bank_account_id, rule_name, currency_code, minimum_balance_decimal, warning_buffer_pct, effective_from, is_active, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    ).run(id, d.tenantId, d.companyId, d.bankAccountId ?? null, d.ruleName, d.currencyCode, d.minimumBalanceDecimal, d.warningBufferPct ?? '15.00', effDate, req.user!.id);
    res.status(201).json({ id });
  });

  router.patch('/phase2/liquidity/min-rules/:id', requireAuth(db), (req: AuthedRequest, res) => {
    const ruleId = String(req.params.id);
    const rule = db.prepare(`SELECT tenant_id, company_id FROM minimum_cash_rules WHERE id = ?`).get(ruleId) as
      | { tenant_id: string; company_id: string }
      | undefined;
    if (!rule) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Aturan batas minimum kas tidak ditemukan.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, rule.tenant_id, rule.company_id, 'treasury', 'update')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak.' });
      return;
    }
    const schema = z.object({
      minimumBalanceDecimal: positiveDecimalStr.optional(),
      isActive: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Parameter pembaruan tidak valid.' });
      return;
    }
    db.prepare(
      `UPDATE minimum_cash_rules
       SET minimum_balance_decimal = COALESCE(?, minimum_balance_decimal),
           is_active = COALESCE(?, is_active)
       WHERE id = ?`
    ).run(parsed.data.minimumBalanceDecimal ?? null, parsed.data.isActive !== undefined ? (parsed.data.isActive ? 1 : 0) : null, ruleId);
    res.json({ id: ruleId, updated: true });
  });

  router.post('/phase2/liquidity/snapshots', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      reportingCurrency: z.enum(CURRENCIES),
      asOfDate: z.string().min(8),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Parameter snapshot likuiditas tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'treasury', 'create')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak.' });
      return;
    }
    const result = generateAndSaveLiquiditySnapshot({ db, ...d, actorId: req.user!.id });
    recordAuditLog(db, {
      tenantId: d.tenantId,
      companyId: d.companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'CREATE_LIQUIDITY_SNAPSHOT',
      entity: 'liquidity_snapshot',
      entityId: result.snapshotId,
      after: { liquidityGap: result.summary.liquidityGap, runwayDays: result.summary.cashRunwayDays },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.status(201).json(result);
  });

  router.patch('/phase2/liquidity/alerts/:id', requireAuth(db), (req: AuthedRequest, res) => {
    const alertId = String(req.params.id);
    const al = db.prepare(`SELECT tenant_id, company_id FROM liquidity_alerts WHERE id = ?`).get(alertId) as
      | { tenant_id: string; company_id: string }
      | undefined;
    if (!al) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Alert likuiditas tidak ditemukan.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, al.tenant_id, al.company_id, 'treasury', 'update')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak.' });
      return;
    }
    const schema = z.object({ status: z.enum(['OPEN', 'ACKNOWLEDGED', 'RESOLVED']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Status alert tidak valid.' });
      return;
    }
    db.prepare(`UPDATE liquidity_alerts SET status = ?, acknowledged_by = ?, acknowledged_at = datetime('now') WHERE id = ?`).run(
      parsed.data.status,
      req.user!.id,
      alertId
    );
    res.json({ id: alertId, status: parsed.data.status });
  });

  router.post('/phase2/liquidity/pooling-rules', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      ruleName: z.string().min(2),
      headerAccountId: z.string().min(1),
      participantAccountId: z.string().min(1),
      poolingType: z.enum(['ZERO_BALANCE', 'TARGET_BALANCE', 'NOTIONAL', 'NOTIONAL_POOL']),
      targetBalanceDecimal: positiveDecimalStr,
      sweepFrequency: z.enum(['DAILY', 'WEEKLY', 'MONTHLY']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input aturan cash pooling tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (d.headerAccountId === d.participantAccountId) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Rekening header dan participant harus berbeda.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'treasury', 'create')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk membuat aturan cash pooling.' });
      return;
    }
    const dbPoolingType = d.poolingType === 'NOTIONAL_POOL' ? 'NOTIONAL' : d.poolingType;
    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO cash_pooling_rules (id, tenant_id, company_id, rule_name, header_account_id, participant_account_id, pooling_type, target_balance_decimal, frequency, status, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`
    ).run(id, d.tenantId, d.companyId, d.ruleName, d.headerAccountId, d.participantAccountId, dbPoolingType, d.targetBalanceDecimal, d.sweepFrequency, req.user!.id);
    res.status(201).json({ id });
  });

  router.post('/phase2/liquidity/pooling-rules/:id/execute', requireAuth(db), (req: AuthedRequest, res) => {
    const ruleId = String(req.params.id);
    const rule = db.prepare(`SELECT tenant_id, company_id FROM cash_pooling_rules WHERE id = ?`).get(ruleId) as
      | { tenant_id: string; company_id: string }
      | undefined;
    if (!rule) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Aturan cash pooling tidak ditemukan.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, rule.tenant_id, rule.company_id, 'treasury', 'update')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk mengeksekusi sweep cash pooling.' });
      return;
    }
    const executionDate = req.body?.executionDate ? String(req.body.executionDate) : new Date().toISOString().slice(0, 10);
    try {
      const result = executeCashPoolingSweep({ db, ruleId, executionDate, actorId: req.user!.id });
      recordAuditLog(db, {
        tenantId: rule.tenant_id,
        companyId: rule.company_id,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'EXECUTE_CASH_POOLING_SWEEP',
        entity: 'cash_pooling_execution',
        entityId: result.executionId,
        after: result,
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: err instanceof Error ? err.message : 'Gagal eksekusi sweep.' });
    }
  });

  // ======================== 4. SCENARIOS, SENSITIVITY & INDUSTRIES ========================
  router.post('/phase2/scenarios/execute', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      scenarioId: z.string().min(1),
      currencyCode: z.enum(CURRENCIES),
      assumptionsOverride: z
        .object({
          revenueGrowthPct: decimalStr.optional(),
          cogsPct: positiveDecimalStr.optional(),
          dsoDays: positiveDecimalStr.optional(),
          dpoDays: positiveDecimalStr.optional(),
          dioDays: positiveDecimalStr.optional(),
          interestRateShockBps: decimalStr.optional(),
          fxShockPct: decimalStr.optional(),
        })
        .optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input eksekusi skenario tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'scenarios', 'run')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk menjalankan simulasi skenario.' });
      return;
    }
    try {
      const result = executeAndPersistScenarioRun({ db, ...d, actorId: req.user!.id });
      recordAuditLog(db, {
        tenantId: d.tenantId,
        companyId: d.companyId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'RUN_SCENARIO_SIMULATION',
        entity: 'scenario_calculation_run',
        entityId: result.runId,
        after: { endingCash: result.output.endingCash, minimumCash: result.output.minimumCash },
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: err instanceof Error ? err.message : 'Gagal menjalankan simulasi.' });
    }
  });

  router.post('/phase2/scenarios/sensitivity', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      baseScenarioId: z.string().min(1),
      currencyCode: z.enum(CURRENCIES),
      analysisMode: z.enum(['ONE_VARIABLE', 'TWO_VARIABLE', 'STRESS_TEST']),
      variableX: z.enum(['revenueGrowthPct', 'cogsPct', 'dsoDays', 'dpoDays', 'dioDays', 'interestRateShockBps', 'fxShockPct']),
      xValues: z.array(decimalStr).min(1).max(7),
      variableY: z
        .enum(['revenueGrowthPct', 'cogsPct', 'dsoDays', 'dpoDays', 'dioDays', 'interestRateShockBps', 'fxShockPct'])
        .nullable()
        .optional(),
      yValues: z.array(decimalStr).max(7).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input matriks sensitivitas tidak valid (maks 7x7 titik).' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'scenarios', 'run')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak.' });
      return;
    }
    try {
      const result = executeAndPersistSensitivityRun({ db, ...d, actorId: req.user!.id });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: err instanceof Error ? err.message : 'Gagal menghitung sensitivitas.' });
    }
  });

  router.get('/phase2/industries/company', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'analysis', 'view');
    if (!scope) return;
    const companyId = scope.selectedCompanyId ?? scope.companyIds[0];
    const currency = (req.query.currency ? String(req.query.currency) : 'IDR') as CurrencyCode;
    res.json(loadIndustryIntelligenceForCompany(db, scope.tenantId, companyId, currency));
  });

  router.post('/phase2/industries/company/drivers', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      industryCode: z.string().min(2),
      customDrivers: z.record(z.string(), decimalStr),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input driver industri tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'organization', 'update')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk mengubah profil & driver industri.' });
      return;
    }
    db.prepare(`UPDATE companies SET industry_code = ? WHERE id = ? AND tenant_id = ?`).run(d.industryCode, d.companyId, d.tenantId);
    db.prepare(
      `INSERT INTO company_industry_assignments (id, tenant_id, company_id, industry_code, custom_drivers_json, assigned_by)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(company_id) DO UPDATE SET
         industry_code = excluded.industry_code,
         custom_drivers_json = excluded.custom_drivers_json,
         assigned_by = excluded.assigned_by,
         assigned_at = datetime('now')`
    ).run(crypto.randomUUID(), d.tenantId, d.companyId, d.industryCode, JSON.stringify(d.customDrivers), req.user!.id);

    res.json(loadIndustryIntelligenceForCompany(db, d.tenantId, d.companyId, 'IDR'));
  });

  router.put('/phase2/industries/company/profile', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      industryCode: z.string().min(2),
      savedProfileName: z.string().min(2),
      enabledIndicators: z.array(z.string()).default([]),
      exposureParams: z.record(z.string(), z.string()).default({}),
      customDrivers: z.record(z.string(), decimalStr).default({}),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Profil & parameter industri tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'organization', 'update')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk menyimpan profil industri.' });
      return;
    }
    db.prepare(`UPDATE companies SET industry_code = ? WHERE id = ? AND tenant_id = ?`).run(d.industryCode, d.companyId, d.tenantId);
    db.prepare(
      `INSERT INTO company_industry_assignments (id, tenant_id, company_id, industry_code, custom_drivers_json, enabled_indicators_json, exposure_params_json, saved_profile_name, assigned_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(company_id) DO UPDATE SET
         industry_code = excluded.industry_code,
         custom_drivers_json = excluded.custom_drivers_json,
         enabled_indicators_json = excluded.enabled_indicators_json,
         exposure_params_json = excluded.exposure_params_json,
         saved_profile_name = excluded.saved_profile_name,
         assigned_by = excluded.assigned_by,
         updated_at = datetime('now')`
    ).run(
      crypto.randomUUID(),
      d.tenantId,
      d.companyId,
      d.industryCode,
      JSON.stringify(d.customDrivers),
      JSON.stringify(d.enabledIndicators),
      JSON.stringify(d.exposureParams),
      d.savedProfileName,
      req.user!.id
    );
    recordAuditLog(db, {
      tenantId: d.tenantId,
      companyId: d.companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'SAVE_INDUSTRY_PROFILE',
      entity: 'company_industry_assignments',
      entityId: d.companyId,
      after: { industryCode: d.industryCode, savedProfileName: d.savedProfileName, indicatorCount: d.enabledIndicators.length },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.json(loadIndustryIntelligenceForCompany(db, d.tenantId, d.companyId, 'IDR'));
  });

  // ======================== 5. 18 CANONICAL REPORTS & CSV/XLSX EXPORTS ========================
  router.get('/phase2/reports/definitions', requireAuth(db), (_req, res) => {
    res.json({ reports: listReportDefinitions(db) });
  });

  router.get('/phase2/reports/generate', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'reporting', 'view');
    if (!scope) return;
    const reportCodeParsed = z.enum(REPORT_CODES).safeParse(String(req.query.reportCode || 'DAILY_CASH_POSITION'));
    if (!reportCodeParsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Kode laporan tidak dikenali.' });
      return;
    }
    const currencyCode = (req.query.currency ? String(req.query.currency) : 'IDR') as CurrencyCode;
    const periodCode = req.query.periodCode ? String(req.query.periodCode) : '2026-11';
    const referenceDate = req.query.referenceDate ? String(req.query.referenceDate) : new Date().toISOString().slice(0, 10);

    const payload = generateCanonicalReport({
      db,
      tenantId: scope.tenantId,
      companyIds: scope.companyIds,
      selectedCompanyId: scope.selectedCompanyId,
      reportCode: reportCodeParsed.data as CanonicalReportCode,
      currencyCode,
      periodCode,
      referenceDate,
      actorId: req.user!.id,
    });
    res.json(payload);
  });

  router.get('/phase2/reports/export', requireAuth(db), async (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'reporting', 'export');
    if (!scope) return;
    const reportCodeParsed = z.enum(REPORT_CODES).safeParse(String(req.query.reportCode || 'DAILY_CASH_POSITION'));
    if (!reportCodeParsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Kode laporan export tidak valid.' });
      return;
    }
    const format = String(req.query.format || 'csv').toLowerCase();
    if (format !== 'csv' && format !== 'xlsx' && format !== 'pdf') {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Format export harus csv, xlsx, atau pdf.' });
      return;
    }

    const currencyCode = (req.query.currency ? String(req.query.currency) : 'IDR') as CurrencyCode;
    const periodCode = req.query.periodCode ? String(req.query.periodCode) : '2026-11';
    const referenceDate = req.query.referenceDate ? String(req.query.referenceDate) : new Date().toISOString().slice(0, 10);

    const payload = generateCanonicalReport({
      db,
      tenantId: scope.tenantId,
      companyIds: scope.companyIds,
      selectedCompanyId: scope.selectedCompanyId,
      reportCode: reportCodeParsed.data as CanonicalReportCode,
      currencyCode,
      periodCode,
      referenceDate,
      actorId: req.user!.id,
    });

    recordAuditLog(db, {
      tenantId: scope.tenantId,
      companyId: scope.selectedCompanyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: `EXPORT_REPORT_${format.toUpperCase()}`,
      entity: 'report',
      entityId: payload.reportCode,
      after: { format, rowCount: payload.rows.length, currencyCode, periodCode },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    const safeFileName = `${payload.reportCode.toLowerCase()}_${periodCode}.${format}`;
    if (format === 'csv') {
      const csv = reportToCsv(payload);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}"`);
      res.send(csv);
      return;
    }
    if (format === 'pdf') {
      const pdfBuf = reportToPdfBuffer(payload);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}"`);
      res.send(pdfBuf);
      return;
    }

    const buffer = await reportToXlsxBuffer(payload);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}"`);
    res.send(buffer);
  });

  return router;
}

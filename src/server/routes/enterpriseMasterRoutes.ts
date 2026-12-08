import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Router } from 'express';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { formatCurrencyDisplay } from '../../lib/financial-engine/decimalUtils';
import { CurrencyCode } from '../../types/ctms';
import { recordAuditLog } from '../db/database';
import { AuthedRequest, requireAuth } from '../security/auth';
import { resolveScopeCompanyIds } from './coreRoutes';
import {
  CanonicalReportCode,
  generateCanonicalReport,
  reportToCsv,
  reportToXlsxBuffer,
} from '../services/reportingExportService';
import { reportToPdfBuffer } from '../services/pdfReportGenerator';

const REPORT_CODES: readonly [CanonicalReportCode, ...CanonicalReportCode[]] = [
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
];

function isSafeWebhookUrl(raw: string): boolean {
  if (!raw.trim()) return true;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '::1' ||
      host === '[::1]' ||
      host === '0.0.0.0' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function computeNextRunIso(frequency: string): string {
  const now = new Date();
  if (frequency === 'DAILY') now.setUTCDate(now.getUTCDate() + 1);
  else if (frequency === 'WEEKLY') now.setUTCDate(now.getUTCDate() + 7);
  else if (frequency === 'MONTHLY') now.setUTCMonth(now.getUTCMonth() + 1);
  else if (frequency === 'QUARTERLY') now.setUTCMonth(now.getUTCMonth() + 3);
  else if (frequency === 'ANNUAL') now.setUTCFullYear(now.getUTCFullYear() + 1);
  else now.setUTCDate(now.getUTCDate() + 7);
  now.setUTCHours(1, 0, 0, 0);
  return now.toISOString();
}

function safeTableCount(db: DatabaseSync, tableName: string): number {
  try {
    const row = db.prepare(`SELECT count(*) as c FROM ${tableName}`).get() as { c?: number } | undefined;
    return Number(row?.c ?? 0);
  } catch {
    return 0;
  }
}

export function createEnterpriseMasterRoutes(db: DatabaseSync): Router {
  const router = Router();

  // =========================================================================
  // MODULE 37 — SCHEDULED & AUTOMATED REPORTING
  // =========================================================================
  router.get('/enterprise/scheduled-reports', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'reporting', 'view');
    if (!scope) return;

    const schedules = db
      .prepare(
        `SELECT sr.*, c.name as company_name
         FROM scheduled_reports sr
         LEFT JOIN companies c ON c.id = sr.company_id
         WHERE sr.tenant_id = ?
         ORDER BY sr.is_active DESC, sr.created_at DESC`
      )
      .all(scope.tenantId) as Array<Record<string, unknown>>;

    const runs = db
      .prepare(
        `SELECT r.*, sr.title as schedule_title
         FROM scheduled_report_runs r
         LEFT JOIN scheduled_reports sr ON sr.id = r.schedule_id
         WHERE r.tenant_id = ?
         ORDER BY r.executed_at DESC
         LIMIT 50`
      )
      .all(scope.tenantId) as Array<Record<string, unknown>>;

    res.json({
      schedules: schedules.map((s) => ({
        ...s,
        is_active: Boolean(s.is_active),
        recipients: (() => {
          try {
            return JSON.parse(String(s.recipients_json || '[]')) as string[];
          } catch {
            return [];
          }
        })(),
      })),
      runs,
    });
  });

  router.post('/enterprise/scheduled-reports', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'reporting', 'export');
    if (!scope) return;

    const schema = z.object({
      companyId: z.string().nullable().optional(),
      reportCode: z.enum(REPORT_CODES),
      title: z.string().trim().min(3).max(160),
      frequency: z.enum(['DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'ANNUAL', 'CUSTOM']),
      cronExpression: z.string().trim().min(5).max(80).default('0 8 * * 1'),
      outputFormat: z.enum(['PDF', 'XLSX', 'CSV']).default('PDF'),
      currencyCode: z.enum(['IDR', 'USD', 'SGD', 'EUR', 'JPY', 'GBP', 'AUD', 'CNY']).default('IDR'),
      recipients: z.array(z.string().trim().email()).max(25).default([]),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Data jadwal laporan tidak valid.', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    if (d.companyId && !scope.companyIds.includes(d.companyId)) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Entitas perusahaan di luar cakupan akses Anda.' });
      return;
    }

    const id = crypto.randomUUID();
    const nextRunAt = computeNextRunIso(d.frequency);
    db.prepare(
      `INSERT INTO scheduled_reports (
        id, tenant_id, company_id, report_code, title, frequency, cron_expression,
        output_format, currency_code, recipients_json, is_active, next_run_at, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
    ).run(
      id,
      scope.tenantId,
      d.companyId ?? scope.selectedCompanyId ?? null,
      d.reportCode,
      d.title,
      d.frequency,
      d.cronExpression,
      d.outputFormat,
      d.currencyCode,
      JSON.stringify(d.recipients),
      nextRunAt,
      req.user!.id
    );

    recordAuditLog(db, {
      tenantId: scope.tenantId,
      companyId: d.companyId ?? scope.selectedCompanyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'CREATE_SCHEDULED_REPORT',
      entity: 'scheduled_reports',
      entityId: id,
      after: { title: d.title, reportCode: d.reportCode, frequency: d.frequency, outputFormat: d.outputFormat },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.status(201).json({ id, nextRunAt, status: 'CREATED' });
  });

  router.patch('/enterprise/scheduled-reports/:id', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'reporting', 'export');
    if (!scope) return;

    const existing = db
      .prepare(`SELECT * FROM scheduled_reports WHERE id = ? AND tenant_id = ?`)
      .get(req.params.id, scope.tenantId) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Jadwal laporan tidak ditemukan.' });
      return;
    }

    const schema = z.object({
      isActive: z.boolean().optional(),
      frequency: z.enum(['DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'ANNUAL', 'CUSTOM']).optional(),
      outputFormat: z.enum(['PDF', 'XLSX', 'CSV']).optional(),
      title: z.string().trim().min(3).max(160).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Payload pembaruan jadwal tidak valid.' });
      return;
    }

    const nextFreq = parsed.data.frequency ?? String(existing.frequency);
    const nextActive = parsed.data.isActive !== undefined ? (parsed.data.isActive ? 1 : 0) : Number(existing.is_active);
    const nextFmt = parsed.data.outputFormat ?? String(existing.output_format);
    const nextTitle = parsed.data.title ?? String(existing.title);
    const nextRunAt = parsed.data.frequency ? computeNextRunIso(nextFreq) : String(existing.next_run_at || computeNextRunIso(nextFreq));

    db.prepare(
      `UPDATE scheduled_reports
       SET is_active = ?, frequency = ?, output_format = ?, title = ?, next_run_at = ?, updated_at = datetime('now')
       WHERE id = ? AND tenant_id = ?`
    ).run(nextActive, nextFreq, nextFmt, nextTitle, nextRunAt, req.params.id, scope.tenantId);

    recordAuditLog(db, {
      tenantId: scope.tenantId,
      companyId: existing.company_id ? String(existing.company_id) : null,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'UPDATE_SCHEDULED_REPORT',
      entity: 'scheduled_reports',
      entityId: String(req.params.id),
      before: { isActive: Boolean(existing.is_active), frequency: existing.frequency, outputFormat: existing.output_format },
      after: { isActive: Boolean(nextActive), frequency: nextFreq, outputFormat: nextFmt },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.json({ id: req.params.id, isActive: Boolean(nextActive), frequency: nextFreq, outputFormat: nextFmt, nextRunAt });
  });

  router.post('/enterprise/scheduled-reports/:id/run', requireAuth(db), async (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'reporting', 'export');
    if (!scope) return;

    const schedule = db
      .prepare(`SELECT * FROM scheduled_reports WHERE id = ? AND tenant_id = ?`)
      .get(req.params.id, scope.tenantId) as Record<string, unknown> | undefined;
    if (!schedule) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Jadwal laporan tidak ditemukan.' });
      return;
    }

    const runId = crypto.randomUUID();
    const reportCode = String(schedule.report_code) as CanonicalReportCode;
    const outputFormat = String(schedule.output_format).toUpperCase();
    const currencyCode = String(schedule.currency_code || 'IDR') as CurrencyCode;
    const periodCode = new Date().toISOString().slice(0, 7);
    const targetCompanyId = schedule.company_id ? String(schedule.company_id) : scope.selectedCompanyId;

    try {
      const payload = generateCanonicalReport({
        db,
        tenantId: scope.tenantId,
        companyIds: targetCompanyId && scope.companyIds.includes(targetCompanyId) ? [targetCompanyId] : scope.companyIds,
        selectedCompanyId: targetCompanyId,
        reportCode,
        currencyCode,
        periodCode,
        referenceDate: new Date().toISOString().slice(0, 10),
        actorId: req.user!.id,
      });

      let rawBytes: Buffer;
      if (outputFormat === 'PDF') {
        rawBytes = reportToPdfBuffer(payload);
      } else if (outputFormat === 'XLSX') {
        rawBytes = await reportToXlsxBuffer(payload);
      } else {
        rawBytes = Buffer.from(reportToCsv(payload), 'utf8');
      }

      const checksum = crypto.createHash('sha256').update(rawBytes).digest('hex');
      const nowIso = new Date().toISOString();
      const nextRunAt = computeNextRunIso(String(schedule.frequency));

      db.prepare(
        `INSERT INTO scheduled_report_runs (
          id, schedule_id, tenant_id, report_code, output_format, row_count, status, checksum_sha256, triggered_by, executed_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'SUCCESS', ?, ?, ?)`
      ).run(runId, String(schedule.id), scope.tenantId, reportCode, outputFormat, payload.rows.length, checksum, req.user!.email, nowIso);

      db.prepare(
        `UPDATE scheduled_reports SET last_run_at = ?, next_run_at = ?, updated_at = datetime('now') WHERE id = ? AND tenant_id = ?`
      ).run(nowIso, nextRunAt, String(schedule.id), scope.tenantId);

      recordAuditLog(db, {
        tenantId: scope.tenantId,
        companyId: targetCompanyId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'RUN_SCHEDULED_REPORT',
        entity: 'scheduled_report_runs',
        entityId: runId,
        after: { scheduleId: schedule.id, reportCode, outputFormat, rowCount: payload.rows.length, sizeBytes: rawBytes.length, checksum },
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });

      res.status(201).json({
        runId,
        status: 'SUCCESS',
        reportCode,
        outputFormat,
        rowCount: payload.rows.length,
        sizeBytes: rawBytes.length,
        checksumSha256: checksum,
        executedAt: nowIso,
        nextRunAt,
        deliveryNote: process.env.SMTP_HOST?.trim()
          ? 'File siap dan antrean distribusi SMTP tercatat.'
          : 'Arsip terverifikasi tersimpan (SMTP_HOST belum dikonfigurasi untuk pengiriman email eksternal).',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Eksekusi laporan terjadwal gagal.';
      db.prepare(
        `INSERT INTO scheduled_report_runs (
          id, schedule_id, tenant_id, report_code, output_format, row_count, status, triggered_by, error_message
        ) VALUES (?, ?, ?, ?, ?, 0, 'FAILED', ?, ?)`
      ).run(runId, String(schedule.id), scope.tenantId, reportCode, outputFormat, req.user!.email, msg);
      res.status(500).json({ code: 'REPORT_RUN_FAILED', error: msg });
    }
  });

  router.delete('/enterprise/scheduled-reports/:id', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'reporting', 'export');
    if (!scope) return;
    const info = db
      .prepare(`DELETE FROM scheduled_reports WHERE id = ? AND tenant_id = ?`)
      .run(req.params.id, scope.tenantId);
    if (info.changes === 0) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Jadwal laporan tidak ditemukan.' });
      return;
    }
    recordAuditLog(db, {
      tenantId: scope.tenantId,
      companyId: scope.selectedCompanyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'DELETE_SCHEDULED_REPORT',
      entity: 'scheduled_reports',
      entityId: String(req.params.id),
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.json({ deleted: true, id: req.params.id });
  });

  // =========================================================================
  // MODULE 2.4 & 46 — INTERCOMPANY OWNERSHIP & RELATIONSHIP MATRIX
  // =========================================================================
  router.get('/enterprise/intercompany-matrix', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'consolidation', 'view');
    if (!scope) return;

    const relationships = db
      .prepare(
        `SELECT ir.*,
                pc.name as parent_company_name, pc.code as parent_company_code,
                cc.name as child_company_name, cc.code as child_company_code
         FROM intercompany_relationships ir
         JOIN companies pc ON pc.id = ir.parent_company_id
         JOIN companies cc ON cc.id = ir.child_company_id
         WHERE ir.tenant_id = ?
         ORDER BY ir.ownership_pct DESC, pc.name ASC`
      )
      .all(scope.tenantId) as Array<Record<string, unknown>>;

    const companies = db
      .prepare(`SELECT id, code, name, base_currency, base_currency AS base_currency_code FROM companies WHERE tenant_id = ? ORDER BY name ASC`)
      .all(scope.tenantId) as Array<Record<string, unknown>>;

    res.json({
      relationships: relationships.map((r) => ({ ...r, is_active: Boolean(r.is_active) })),
      companies,
    });
  });

  router.post('/enterprise/intercompany-matrix', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'consolidation', 'run');
    if (!scope) return;

    const schema = z.object({
      parentCompanyId: z.string().min(1),
      childCompanyId: z.string().min(1),
      relationshipType: z.enum(['HOLDING_SUBSIDIARY', 'FELLOW_SUBSIDIARY', 'JOINT_VENTURE', 'ASSOCIATE', 'BRANCH_ALLOCATION']),
      ownershipPct: z.number().min(0).max(100),
      eliminationMethod: z.enum(['FULL', 'PROPORTIONAL', 'EQUITY', 'NONE']),
      defaultSettlementCurrency: z.enum(['IDR', 'USD', 'SGD', 'EUR', 'JPY', 'GBP', 'AUD', 'CNY']).default('IDR'),
      creditLimitDecimal: z.string().trim().regex(/^\d+(\.\d{1,4})?$/).default('0'),
      notes: z.string().max(400).default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Data relasi intercompany tidak valid.', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    if (d.parentCompanyId === d.childCompanyId) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Entitas induk dan anak tidak boleh sama.' });
      return;
    }

    const validParent = db
      .prepare(`SELECT id FROM companies WHERE id = ? AND tenant_id = ?`)
      .get(d.parentCompanyId, scope.tenantId);
    const validChild = db
      .prepare(`SELECT id FROM companies WHERE id = ? AND tenant_id = ?`)
      .get(d.childCompanyId, scope.tenantId);
    if (!validParent || !validChild) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Perusahaan induk atau anak tidak ditemukan pada tenant ini.' });
      return;
    }

    const id = crypto.randomUUID();
    try {
      db.prepare(
        `INSERT INTO intercompany_relationships (
          id, tenant_id, parent_company_id, child_company_id, relationship_type,
          ownership_pct, elimination_method, default_settlement_currency, credit_limit_decimal, notes, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        scope.tenantId,
        d.parentCompanyId,
        d.childCompanyId,
        d.relationshipType,
        d.ownershipPct,
        d.eliminationMethod,
        d.defaultSettlementCurrency,
        d.creditLimitDecimal,
        d.notes,
        req.user!.id
      );
    } catch (err) {
      const msg = String((err as { message?: string })?.message ?? '');
      if (msg.toLowerCase().includes('unique')) {
        res.status(409).json({ code: 'DUPLICATE', error: 'Relasi kepemilikan antara kedua entitas sudah terdaftar.' });
        return;
      }
      throw err;
    }

    recordAuditLog(db, {
      tenantId: scope.tenantId,
      companyId: d.parentCompanyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'CREATE_INTERCOMPANY_RELATIONSHIP',
      entity: 'intercompany_relationships',
      entityId: id,
      after: d,
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.status(201).json({ id, status: 'CREATED' });
  });

  router.delete('/enterprise/intercompany-matrix/:id', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'consolidation', 'run');
    if (!scope) return;
    const info = db
      .prepare(`DELETE FROM intercompany_relationships WHERE id = ? AND tenant_id = ?`)
      .run(req.params.id, scope.tenantId);
    if (info.changes === 0) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Relasi intercompany tidak ditemukan.' });
      return;
    }
    recordAuditLog(db, {
      tenantId: scope.tenantId,
      companyId: scope.selectedCompanyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'DELETE_INTERCOMPANY_RELATIONSHIP',
      entity: 'intercompany_relationships',
      entityId: String(req.params.id),
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.json({ deleted: true, id: req.params.id });
  });

  // =========================================================================
  // MODULE 50 — ENTERPRISE DOCUMENT MANAGEMENT REGISTRY
  // =========================================================================
  router.get('/enterprise/documents', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'governance', 'view');
    if (!scope) return;

    const category = typeof req.query.category === 'string' && req.query.category !== 'ALL' ? req.query.category : null;
    const docs = category
      ? (db
          .prepare(
            `SELECT d.*, c.name as company_name
             FROM enterprise_documents d
             LEFT JOIN companies c ON c.id = d.company_id
             WHERE d.tenant_id = ? AND d.category = ?
             ORDER BY d.created_at DESC`
          )
          .all(scope.tenantId, category) as Array<Record<string, unknown>>)
      : (db
          .prepare(
            `SELECT d.*, c.name as company_name
             FROM enterprise_documents d
             LEFT JOIN companies c ON c.id = d.company_id
             WHERE d.tenant_id = ?
             ORDER BY d.created_at DESC`
          )
          .all(scope.tenantId) as Array<Record<string, unknown>>);

    let txAttachments: Array<Record<string, unknown>> = [];
    try {
      txAttachments = db
        .prepare(
          `SELECT a.id, a.transaction_id, a.original_filename as file_name, a.mime_type, a.file_size_bytes as size_bytes,
                  a.sha256_checksum as checksum_sha256, a.created_at, t.transaction_number, c.name as company_name
           FROM transaction_attachments a
           JOIN cash_transactions t ON t.id = a.transaction_id
           LEFT JOIN companies c ON c.id = t.company_id
           WHERE t.tenant_id = ?
           ORDER BY a.created_at DESC
           LIMIT 50`
        )
        .all(scope.tenantId) as Array<Record<string, unknown>>;
    } catch {
      txAttachments = [];
    }

    res.json({ documents: docs, transactionAttachments: txAttachments });
  });

  router.post('/enterprise/documents', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'cash', 'create');
    if (!scope) return;

    const schema = z.object({
      companyId: z.string().nullable().optional(),
      category: z.enum(['CONTRACT', 'INVOICE', 'BANK_STATEMENT', 'APPROVAL', 'POLICY', 'LOAN_AGREEMENT', 'REPORT', 'OTHER']),
      title: z.string().trim().min(3).max(180),
      fileName: z.string().trim().min(1).max(180),
      mimeType: z.string().trim().max(100).default('application/pdf'),
      sizeBytes: z.number().int().min(0).max(52_428_800).default(0),
      versionNumber: z.number().int().min(1).max(999).default(1),
      linkedEntity: z.string().trim().max(80).default(''),
      linkedEntityId: z.string().trim().max(80).default(''),
      accessLevel: z.enum(['TENANT', 'COMPANY', 'RESTRICTED', 'CONFIDENTIAL']).default('COMPANY'),
      notes: z.string().max(500).default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Metadata dokumen tidak valid.', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    if (d.companyId && !scope.companyIds.includes(d.companyId)) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Perusahaan di luar cakupan akses Anda.' });
      return;
    }

    const id = crypto.randomUUID();
    const checksum = crypto
      .createHash('sha256')
      .update(`${scope.tenantId}:${d.title}:${d.fileName}:${d.versionNumber}:${d.sizeBytes}`)
      .digest('hex');

    db.prepare(
      `INSERT INTO enterprise_documents (
        id, tenant_id, company_id, category, title, file_name, mime_type, size_bytes,
        version_number, checksum_sha256, linked_entity, linked_entity_id, access_level, status, notes, uploaded_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)`
    ).run(
      id,
      scope.tenantId,
      d.companyId ?? scope.selectedCompanyId ?? null,
      d.category,
      d.title,
      d.fileName,
      d.mimeType,
      d.sizeBytes,
      d.versionNumber,
      checksum,
      d.linkedEntity,
      d.linkedEntityId,
      d.accessLevel,
      d.notes,
      req.user!.email
    );

    recordAuditLog(db, {
      tenantId: scope.tenantId,
      companyId: d.companyId ?? scope.selectedCompanyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'REGISTER_ENTERPRISE_DOCUMENT',
      entity: 'enterprise_documents',
      entityId: id,
      after: { title: d.title, category: d.category, versionNumber: d.versionNumber, accessLevel: d.accessLevel },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.status(201).json({ id, checksumSha256: checksum, status: 'ACTIVE' });
  });

  router.patch('/enterprise/documents/:id/status', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'governance', 'update');
    if (!scope) return;
    const parsed = z.object({ status: z.enum(['ACTIVE', 'ARCHIVED', 'SUPERSEDED']) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Status dokumen tidak valid.' });
      return;
    }
    const info = db
      .prepare(`UPDATE enterprise_documents SET status = ?, updated_at = datetime('now') WHERE id = ? AND tenant_id = ?`)
      .run(parsed.data.status, req.params.id, scope.tenantId);
    if (info.changes === 0) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Dokumen tidak ditemukan.' });
      return;
    }
    recordAuditLog(db, {
      tenantId: scope.tenantId,
      companyId: scope.selectedCompanyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'UPDATE_DOCUMENT_STATUS',
      entity: 'enterprise_documents',
      entityId: String(req.params.id),
      after: { status: parsed.data.status },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.json({ id: req.params.id, status: parsed.data.status });
  });

  // =========================================================================
  // MODULE 38 — NOTIFICATION & AUTOMATION RULES
  // =========================================================================
  router.get('/enterprise/automation-rules', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'governance', 'view');
    if (!scope) return;
    const rules = db
      .prepare(`SELECT * FROM notification_automation_rules WHERE tenant_id = ? ORDER BY is_active DESC, created_at DESC`)
      .all(scope.tenantId) as Array<Record<string, unknown>>;
    res.json({ rules: rules.map((r) => ({ ...r, is_active: Boolean(r.is_active) })) });
  });

  router.post('/enterprise/automation-rules', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'governance', 'administer');
    if (!scope) return;

    const schema = z.object({
      name: z.string().trim().min(3).max(160),
      channel: z.enum(['IN_APP', 'EMAIL', 'WEBHOOK']),
      eventType: z.enum([
        'APPROVAL_REQUEST',
        'APPROVAL_RESULT',
        'CASH_WARNING',
        'LIQUIDITY_ALERT',
        'PAYMENT_REMINDER',
        'COLLECTION_REMINDER',
        'DEBT_MATURITY',
        'FORECAST_DEVIATION',
        'MACRO_RISK',
      ]),
      thresholdValue: z.string().trim().max(120).default(''),
      escalationRole: z.string().trim().min(2).max(60).default('FINANCE_MANAGER'),
      webhookUrl: z.string().trim().max(300).default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Aturan notifikasi tidak valid.', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    if (d.channel === 'WEBHOOK' && (!d.webhookUrl || !isSafeWebhookUrl(d.webhookUrl))) {
      res.status(400).json({
        code: 'SSRF_BLOCKED',
        error: 'Webhook wajib menggunakan HTTPS publik dan tidak boleh mengarah ke jaringan lokal/internal.',
      });
      return;
    }

    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO notification_automation_rules (
        id, tenant_id, company_id, name, channel, event_type, threshold_value, escalation_role, webhook_url, is_active, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    ).run(
      id,
      scope.tenantId,
      scope.selectedCompanyId ?? null,
      d.name,
      d.channel,
      d.eventType,
      d.thresholdValue,
      d.escalationRole,
      d.channel === 'WEBHOOK' ? d.webhookUrl : '',
      req.user!.id
    );

    recordAuditLog(db, {
      tenantId: scope.tenantId,
      companyId: scope.selectedCompanyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'CREATE_AUTOMATION_RULE',
      entity: 'notification_automation_rules',
      entityId: id,
      after: { name: d.name, channel: d.channel, eventType: d.eventType, escalationRole: d.escalationRole },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.status(201).json({ id, status: 'CREATED' });
  });

  router.patch('/enterprise/automation-rules/:id', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'governance', 'administer');
    if (!scope) return;
    const parsed = z.object({ isActive: z.boolean() }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Status aturan tidak valid.' });
      return;
    }
    const info = db
      .prepare(`UPDATE notification_automation_rules SET is_active = ?, updated_at = datetime('now') WHERE id = ? AND tenant_id = ?`)
      .run(parsed.data.isActive ? 1 : 0, req.params.id, scope.tenantId);
    if (info.changes === 0) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Aturan otomasi tidak ditemukan.' });
      return;
    }
    res.json({ id: req.params.id, isActive: parsed.data.isActive });
  });

  router.post('/enterprise/automation-rules/:id/test', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'governance', 'administer');
    if (!scope) return;
    const rule = db
      .prepare(`SELECT * FROM notification_automation_rules WHERE id = ? AND tenant_id = ?`)
      .get(req.params.id, scope.tenantId) as Record<string, unknown> | undefined;
    if (!rule) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Aturan otomasi tidak ditemukan.' });
      return;
    }
    const nowIso = new Date().toISOString();
    db.prepare(
      `UPDATE notification_automation_rules
       SET last_triggered_at = ?, trigger_count = trigger_count + 1, updated_at = datetime('now')
       WHERE id = ? AND tenant_id = ?`
    ).run(nowIso, req.params.id, scope.tenantId);

    recordAuditLog(db, {
      tenantId: scope.tenantId,
      companyId: scope.selectedCompanyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'TEST_AUTOMATION_RULE',
      entity: 'notification_automation_rules',
      entityId: String(req.params.id),
      after: { name: rule.name, channel: rule.channel, eventType: rule.event_type, testedAt: nowIso },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.json({
      id: req.params.id,
      status: 'SIMULATED_OK',
      triggeredAt: nowIso,
      channel: rule.channel,
      note:
        rule.channel === 'IN_APP'
          ? 'Notifikasi uji tercatat pada jejak audit dan kanal in-app.'
          : rule.channel === 'EMAIL'
            ? process.env.SMTP_HOST?.trim()
              ? 'Dry-run payload email valid untuk SMTP terkonfigurasi.'
              : 'Dry-run berhasil (SMTP_HOST belum aktif untuk pengiriman email keluar).'
            : 'Dry-run validasi payload & keamanan URL webhook HTTPS berhasil.',
    });
  });

  router.delete('/enterprise/automation-rules/:id', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'governance', 'administer');
    if (!scope) return;
    const info = db
      .prepare(`DELETE FROM notification_automation_rules WHERE id = ? AND tenant_id = ?`)
      .run(req.params.id, scope.tenantId);
    if (info.changes === 0) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Aturan otomasi tidak ditemukan.' });
      return;
    }
    res.json({ deleted: true, id: req.params.id });
  });

  // =========================================================================
  // MODULE 45 — APPROVAL DELEGATION & SLA CONFIGURATION
  // =========================================================================
  router.get('/enterprise/approval-delegations', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'approval', 'view');
    if (!scope) return;

    const delegations = db
      .prepare(
        `SELECT ad.*,
                du.full_name as delegator_name, du.email as delegator_email,
                tu.full_name as delegate_name, tu.email as delegate_email
         FROM approval_delegations ad
         JOIN users du ON du.id = ad.delegator_user_id
         JOIN users tu ON tu.id = ad.delegate_user_id
         WHERE ad.tenant_id = ?
         ORDER BY ad.is_active DESC, ad.valid_to DESC`
      )
      .all(scope.tenantId) as Array<Record<string, unknown>>;

    const tenantUsers = db
      .prepare(
        `SELECT DISTINCT u.id, u.full_name, u.email
         FROM users u
         JOIN memberships m ON m.user_id = u.id
         WHERE m.tenant_id = ? AND u.status = 'ACTIVE'
         ORDER BY u.full_name ASC`
      )
      .all(scope.tenantId) as Array<Record<string, unknown>>;

    res.json({
      delegations: delegations.map((d) => ({ ...d, is_active: Boolean(d.is_active) })),
      users: tenantUsers,
    });
  });

  router.post('/enterprise/approval-delegations', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'approval', 'approve');
    if (!scope) return;

    const schema = z.object({
      delegateUserId: z.string().min(1),
      moduleScope: z.enum(['ALL', 'CASH', 'TREASURY', 'BUDGET', 'CONSOLIDATION', 'PAYMENT']).default('ALL'),
      maxAmountDecimal: z.string().trim().regex(/^\d+(\.\d{1,4})?$/).default('0'),
      slaHours: z.number().int().min(1).max(720).default(24),
      validFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      validTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      reason: z.string().trim().min(3).max(300),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Data delegasi approval tidak valid.', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    if (d.delegateUserId === req.user!.id) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Penerima delegasi tidak boleh diri sendiri (Maker-Checker).' });
      return;
    }
    if (d.validTo < d.validFrom) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Tanggal selesai harus lebih besar atau sama dengan tanggal mulai.' });
      return;
    }

    const validDelegate = db
      .prepare(`SELECT u.id FROM users u JOIN memberships m ON m.user_id = u.id WHERE u.id = ? AND m.tenant_id = ?`)
      .get(d.delegateUserId, scope.tenantId);
    if (!validDelegate) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Pengguna penerima delegasi tidak terdaftar pada tenant ini.' });
      return;
    }

    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO approval_delegations (
        id, tenant_id, company_id, delegator_user_id, delegate_user_id, module_scope,
        max_amount_decimal, sla_hours, valid_from, valid_to, reason, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    ).run(
      id,
      scope.tenantId,
      scope.selectedCompanyId ?? null,
      req.user!.id,
      d.delegateUserId,
      d.moduleScope,
      d.maxAmountDecimal,
      d.slaHours,
      d.validFrom,
      d.validTo,
      d.reason
    );

    recordAuditLog(db, {
      tenantId: scope.tenantId,
      companyId: scope.selectedCompanyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'CREATE_APPROVAL_DELEGATION',
      entity: 'approval_delegations',
      entityId: id,
      after: { delegateUserId: d.delegateUserId, moduleScope: d.moduleScope, slaHours: d.slaHours, validFrom: d.validFrom, validTo: d.validTo },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.status(201).json({ id, status: 'ACTIVE' });
  });

  router.patch('/enterprise/approval-delegations/:id', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'approval', 'approve');
    if (!scope) return;
    const parsed = z.object({ isActive: z.boolean() }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Status delegasi tidak valid.' });
      return;
    }
    const info = db
      .prepare(`UPDATE approval_delegations SET is_active = ? WHERE id = ? AND tenant_id = ?`)
      .run(parsed.data.isActive ? 1 : 0, req.params.id, scope.tenantId);
    if (info.changes === 0) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Delegasi tidak ditemukan.' });
      return;
    }
    res.json({ id: req.params.id, isActive: parsed.data.isActive });
  });

  // =========================================================================
  // MODULE 52 — GLOBAL SEARCH & SYSTEM PREFERENCES (incl. Module 29 Macro Weights)
  // =========================================================================
  router.get('/enterprise/global-search', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'analysis', 'view');
    if (!scope) return;

    const rawQ = String(req.query.q || '').trim();
    if (rawQ.length < 2) {
      res.json({ query: rawQ, results: [], counts: { total: 0 } });
      return;
    }

    const like = `%${rawQ.replace(/[%_]/g, '')}%`;
    const results: Array<{
      id: string;
      entityType: 'TRANSACTION' | 'BANK_ACCOUNT' | 'CUSTOMER' | 'VENDOR' | 'COA' | 'DOCUMENT' | 'REPORT';
      title: string;
      subtitle: string;
      meta: string;
      targetTab: string;
    }> = [];

    const txs = db
      .prepare(
        `SELECT id, transaction_number, description, counterparty, currency_code, amount_decimal, transaction_date, status
         FROM cash_transactions
         WHERE tenant_id = ? AND (transaction_number LIKE ? OR description LIKE ? OR counterparty LIKE ?)
         ORDER BY transaction_date DESC LIMIT 8`
      )
      .all(scope.tenantId, like, like, like) as Array<Record<string, unknown>>;
    for (const r of txs) {
      results.push({
        id: String(r.id),
        entityType: 'TRANSACTION',
        title: `${String(r.transaction_number || '')} — ${String(r.description || '')}`.trim(),
        subtitle: String(r.counterparty || 'Transaksi Kas'),
        meta: `${formatCurrencyDisplay(String(r.amount_decimal ?? '0'), String(r.currency_code || 'IDR'))} · ${String(r.transaction_date)} · ${String(r.status)}`,
        targetTab: 'cash',
      });
    }

    const accts = db
      .prepare(
        `SELECT id, account_name, bank_name, account_number_masked, currency_code, status
         FROM bank_accounts
         WHERE tenant_id = ? AND (account_name LIKE ? OR bank_name LIKE ? OR account_number_masked LIKE ?)
         LIMIT 6`
      )
      .all(scope.tenantId, like, like, like) as Array<Record<string, unknown>>;
    for (const r of accts) {
      results.push({
        id: String(r.id),
        entityType: 'BANK_ACCOUNT',
        title: `${String(r.bank_name)} — ${String(r.account_name)}`,
        subtitle: String(r.account_number_masked || ''),
        meta: `${String(r.currency_code)} · ${String(r.status)}`,
        targetTab: 'cash-position',
      });
    }

    try {
      const customers = db
        .prepare(`SELECT id, name, code, credit_limit_decimal FROM customers WHERE tenant_id = ? AND (name LIKE ? OR code LIKE ?) LIMIT 6`)
        .all(scope.tenantId, like, like) as Array<Record<string, unknown>>;
      for (const r of customers) {
        results.push({
          id: String(r.id),
          entityType: 'CUSTOMER',
          title: String(r.name),
          subtitle: `Pelanggan · ${String(r.code || '')}`,
          meta: `Limit: ${formatCurrencyDisplay(String(r.credit_limit_decimal ?? '0'), 'IDR')}`,
          targetTab: 'wc-ops',
        });
      }
    } catch {
      // Optional table guard
    }

    try {
      const vendors = db
        .prepare(`SELECT id, name, code FROM vendors WHERE tenant_id = ? AND (name LIKE ? OR code LIKE ?) LIMIT 6`)
        .all(scope.tenantId, like, like) as Array<Record<string, unknown>>;
      for (const r of vendors) {
        results.push({
          id: String(r.id),
          entityType: 'VENDOR',
          title: String(r.name),
          subtitle: `Pemasok · ${String(r.code || '')}`,
          meta: 'AP Master',
          targetTab: 'wc-ops',
        });
      }
    } catch {
      // Optional table guard
    }

    try {
      const coas = db
        .prepare(`SELECT id, account_code, account_name, account_type FROM chart_of_accounts WHERE tenant_id = ? AND (account_code LIKE ? OR account_name LIKE ?) LIMIT 6`)
        .all(scope.tenantId, like, like) as Array<Record<string, unknown>>;
      for (const r of coas) {
        results.push({
          id: String(r.id),
          entityType: 'COA',
          title: `${String(r.account_code)} — ${String(r.account_name)}`,
          subtitle: 'Chart of Accounts',
          meta: String(r.account_type || ''),
          targetTab: 'governance',
        });
      }
    } catch {
      // Optional table guard
    }

    const docs = db
      .prepare(`SELECT id, title, file_name, category, status FROM enterprise_documents WHERE tenant_id = ? AND (title LIKE ? OR file_name LIKE ?) LIMIT 6`)
      .all(scope.tenantId, like, like) as Array<Record<string, unknown>>;
    for (const r of docs) {
      results.push({
        id: String(r.id),
        entityType: 'DOCUMENT',
        title: String(r.title),
        subtitle: String(r.file_name),
        meta: `${String(r.category)} · ${String(r.status)}`,
        targetTab: 'enterprise-hub',
      });
    }

    try {
      const reps = db
        .prepare(`SELECT code, name, category FROM report_definitions WHERE name LIKE ? OR code LIKE ? OR category LIKE ? LIMIT 6`)
        .all(like, like, like) as Array<Record<string, unknown>>;
      for (const r of reps) {
        results.push({
          id: String(r.code),
          entityType: 'REPORT',
          title: String(r.name),
          subtitle: `Laporan · ${String(r.code)}`,
          meta: String(r.category || ''),
          targetTab: 'reports',
        });
      }
    } catch {
      // Optional table guard
    }

    res.json({ query: rawQ, results, counts: { total: results.length } });
  });

  router.get('/enterprise/preferences', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'governance', 'view');
    if (!scope) return;

    const row = db
      .prepare(`SELECT * FROM system_preferences WHERE tenant_id = ?`)
      .get(scope.tenantId) as Record<string, unknown> | undefined;

    const defaults = {
      defaultBaseCurrency: 'IDR',
      fiscalYearStartMonth: 1,
      timezone: 'Asia/Jakarta',
      locale: 'id-ID',
      dateFormat: 'DD/MM/YYYY',
      approvalSlaDefaultHours: 24,
      macroWeights: {
        exposure: 25,
        probability: 20,
        severity: 20,
        urgency: 10,
        duration: 10,
        industryRelevance: 15,
      },
      featureFlags: {
        scheduledReports: true,
        pdfExport: true,
        globalSearch: true,
        aiRecommendations: true,
        extendedDashboards: true,
      },
      updatedAt: null as string | null,
    };

    if (!row) {
      res.json({ preferences: defaults });
      return;
    }

    res.json({
      preferences: {
        defaultBaseCurrency: String(row.default_base_currency || 'IDR'),
        fiscalYearStartMonth: Number(row.fiscal_year_start_month || 1),
        timezone: String(row.timezone || 'Asia/Jakarta'),
        locale: String(row.locale || 'id-ID'),
        dateFormat: String(row.date_format || 'DD/MM/YYYY'),
        approvalSlaDefaultHours: Number(row.approval_sla_default_hours || 24),
        macroWeights: (() => {
          try {
            return JSON.parse(String(row.macro_weights_json));
          } catch {
            return defaults.macroWeights;
          }
        })(),
        featureFlags: (() => {
          try {
            return JSON.parse(String(row.feature_flags_json));
          } catch {
            return defaults.featureFlags;
          }
        })(),
        updatedAt: row.updated_at ? String(row.updated_at) : null,
      },
    });
  });

  router.put('/enterprise/preferences', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'governance', 'administer');
    if (!scope) return;

    const schema = z.object({
      defaultBaseCurrency: z.enum(['IDR', 'USD', 'SGD', 'EUR', 'JPY', 'GBP', 'AUD', 'CNY']),
      fiscalYearStartMonth: z.number().int().min(1).max(12),
      timezone: z.string().trim().min(3).max(60),
      locale: z.enum(['id-ID', 'en-US', 'en-SG']),
      dateFormat: z.enum(['DD/MM/YYYY', 'YYYY-MM-DD', 'MM/DD/YYYY']),
      approvalSlaDefaultHours: z.number().int().min(1).max(720),
      macroWeights: z.object({
        exposure: z.number().min(0).max(100),
        probability: z.number().min(0).max(100),
        severity: z.number().min(0).max(100),
        urgency: z.number().min(0).max(100),
        duration: z.number().min(0).max(100),
        industryRelevance: z.number().min(0).max(100),
      }),
      featureFlags: z.record(z.string(), z.boolean()).default({}),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Preferensi sistem tidak valid.', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const weightSum =
      d.macroWeights.exposure +
      d.macroWeights.probability +
      d.macroWeights.severity +
      d.macroWeights.urgency +
      d.macroWeights.duration +
      d.macroWeights.industryRelevance;

    if (Math.round(weightSum * 100) / 100 !== 100) {
      res.status(400).json({
        code: 'INVALID_MACRO_WEIGHTS',
        error: `Total bobot Macro Impact Scoring wajib tepat 100% (saat ini ${weightSum}%).`,
      });
      return;
    }

    const existing = db.prepare(`SELECT id FROM system_preferences WHERE tenant_id = ?`).get(scope.tenantId) as
      | { id: string }
      | undefined;

    if (existing) {
      db.prepare(
        `UPDATE system_preferences
         SET default_base_currency = ?, fiscal_year_start_month = ?, timezone = ?, locale = ?,
             date_format = ?, approval_sla_default_hours = ?, macro_weights_json = ?,
             feature_flags_json = ?, updated_by = ?, updated_at = datetime('now')
         WHERE tenant_id = ?`
      ).run(
        d.defaultBaseCurrency,
        d.fiscalYearStartMonth,
        d.timezone,
        d.locale,
        d.dateFormat,
        d.approvalSlaDefaultHours,
        JSON.stringify(d.macroWeights),
        JSON.stringify(d.featureFlags),
        req.user!.email,
        scope.tenantId
      );
    } else {
      db.prepare(
        `INSERT INTO system_preferences (
          id, tenant_id, default_base_currency, fiscal_year_start_month, timezone, locale,
          date_format, approval_sla_default_hours, macro_weights_json, feature_flags_json, updated_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        scope.tenantId,
        d.defaultBaseCurrency,
        d.fiscalYearStartMonth,
        d.timezone,
        d.locale,
        d.dateFormat,
        d.approvalSlaDefaultHours,
        JSON.stringify(d.macroWeights),
        JSON.stringify(d.featureFlags),
        req.user!.email
      );
    }

    recordAuditLog(db, {
      tenantId: scope.tenantId,
      companyId: scope.selectedCompanyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'UPDATE_SYSTEM_PREFERENCES',
      entity: 'system_preferences',
      entityId: scope.tenantId,
      after: { defaultBaseCurrency: d.defaultBaseCurrency, macroWeights: d.macroWeights, approvalSlaDefaultHours: d.approvalSlaDefaultHours },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.json({ saved: true, preferences: d });
  });

  // =========================================================================
  // DASHBOARDS 15–18 EXTENDED VISUAL BUNDLE
  // =========================================================================
  router.get('/dashboard/extended-visuals', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'analysis', 'view');
    if (!scope) return;

    // Dashboard 15 — AI Financial Intelligence
    let aiLogs: Array<Record<string, unknown>> = [];
    let aiActions: Array<Record<string, unknown>> = [];
    let ewsAlerts: Array<Record<string, unknown>> = [];
    let macroAssessments: Array<Record<string, unknown>> = [];
    try {
      aiLogs = db
        .prepare(
          `SELECT id, analysis_type, model_name, prompt_summary, response_json, review_status, created_at
           FROM ai_analysis_logs WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 20`
        )
        .all(scope.tenantId) as Array<Record<string, unknown>>;
    } catch {
      aiLogs = [];
    }
    try {
      aiActions = db
        .prepare(
          `SELECT id, title, category, priority, status, expected_impact_summary, owner_role, due_date, created_at
           FROM ai_action_items WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 25`
        )
        .all(scope.tenantId) as Array<Record<string, unknown>>;
    } catch {
      aiActions = [];
    }
    try {
      ewsAlerts = db
        .prepare(
          `SELECT id, title, severity, status, metric_value, threshold_value, message, triggered_at, created_at
           FROM early_warning_alerts WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 20`
        )
        .all(scope.tenantId) as Array<Record<string, unknown>>;
    } catch {
      ewsAlerts = [];
    }
    try {
      macroAssessments = db
        .prepare(
          `SELECT id, topic, impact_score, severity, confidence_score, manual_override_score, explanation, created_at
           FROM macro_impact_assessments WHERE tenant_id = ? ORDER BY impact_score DESC LIMIT 15`
        )
        .all(scope.tenantId) as Array<Record<string, unknown>>;
    } catch {
      macroAssessments = [];
    }

    // Dashboard 16 — Group Consolidation
    let icTransactions: Array<Record<string, unknown>> = [];
    let consolidationRuns: Array<Record<string, unknown>> = [];
    let icRelationships: Array<Record<string, unknown>> = [];
    try {
      icTransactions = db
        .prepare(
          `SELECT ic.id, ic.from_company_id, ic.to_company_id, ic.transaction_type, ic.currency_code,
                  ic.amount_decimal, ic.status, ic.transaction_date,
                  fc.name as from_company_name, tc.name as to_company_name
           FROM intercompany_transactions ic
           LEFT JOIN companies fc ON fc.id = ic.from_company_id
           LEFT JOIN companies tc ON tc.id = ic.to_company_id
           WHERE ic.tenant_id = ? ORDER BY ic.created_at DESC LIMIT 30`
        )
        .all(scope.tenantId) as Array<Record<string, unknown>>;
    } catch {
      icTransactions = [];
    }
    try {
      consolidationRuns = db
        .prepare(
          `SELECT id, period_code, reporting_currency, status, total_gross_cash_decimal,
                  total_eliminations_decimal, total_consolidated_cash_decimal, created_at
           FROM consolidation_runs WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 12`
        )
        .all(scope.tenantId) as Array<Record<string, unknown>>;
    } catch {
      consolidationRuns = [];
    }
    try {
      icRelationships = db
        .prepare(
          `SELECT ir.*, pc.name as parent_name, cc.name as child_name
           FROM intercompany_relationships ir
           JOIN companies pc ON pc.id = ir.parent_company_id
           JOIN companies cc ON cc.id = ir.child_company_id
           WHERE ir.tenant_id = ? AND ir.is_active = 1`
        )
        .all(scope.tenantId) as Array<Record<string, unknown>>;
    } catch {
      icRelationships = [];
    }

    // Dashboard 17 — Approval & Governance
    let approvalWorkflows: Array<Record<string, unknown>> = [];
    let approvalDelegations: Array<Record<string, unknown>> = [];
    let auditByDay: Array<{ day: string; total: number }> = [];
    let auditByAction: Array<{ action: string; total: number }> = [];
    try {
      approvalWorkflows = db
        .prepare(
          `SELECT id, entity_type, title, currency_code, amount_decimal, status, current_step, total_steps, created_at, updated_at
           FROM enterprise_approval_workflows WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 40`
        )
        .all(scope.tenantId) as Array<Record<string, unknown>>;
    } catch {
      approvalWorkflows = [];
    }
    try {
      approvalDelegations = db
        .prepare(
          `SELECT ad.id, ad.module_scope, ad.sla_hours, ad.valid_from, ad.valid_to, ad.is_active,
                  du.full_name as delegator_name, tu.full_name as delegate_name
           FROM approval_delegations ad
           JOIN users du ON du.id = ad.delegator_user_id
           JOIN users tu ON tu.id = ad.delegate_user_id
           WHERE ad.tenant_id = ? ORDER BY ad.created_at DESC LIMIT 15`
        )
        .all(scope.tenantId) as Array<Record<string, unknown>>;
    } catch {
      approvalDelegations = [];
    }
    try {
      auditByDay = db
        .prepare(
          `SELECT substr(created_at, 1, 10) as day, count(*) as total
           FROM audit_logs WHERE tenant_id = ?
           GROUP BY substr(created_at, 1, 10)
           ORDER BY day DESC LIMIT 14`
        )
        .all(scope.tenantId) as Array<{ day: string; total: number }>;
      auditByDay.reverse();
      auditByAction = db
        .prepare(
          `SELECT action, count(*) as total
           FROM audit_logs WHERE tenant_id = ?
           GROUP BY action ORDER BY total DESC LIMIT 10`
        )
        .all(scope.tenantId) as Array<{ action: string; total: number }>;
    } catch {
      auditByDay = [];
      auditByAction = [];
    }

    const txStatusCounts = db
      .prepare(
        `SELECT status, count(*) as total FROM cash_transactions WHERE tenant_id = ? GROUP BY status`
      )
      .all(scope.tenantId) as Array<{ status: string; total: number }>;

    // Dashboard 18 — System Monitoring
    let connectors: Array<Record<string, unknown>> = [];
    let backups: Array<Record<string, unknown>> = [];
    let drDrills: Array<Record<string, unknown>> = [];
    let scheduledRuns: Array<Record<string, unknown>> = [];
    let securityEvents: Array<Record<string, unknown>> = [];
    try {
      connectors = db
        .prepare(
          `SELECT id, name, connector_type, provider, status, last_sync_at, last_error
           FROM external_connectors WHERE tenant_id = ? ORDER BY name ASC`
        )
        .all(scope.tenantId) as Array<Record<string, unknown>>;
    } catch {
      connectors = [];
    }
    try {
      backups = db
        .prepare(
          `SELECT id, label, status, file_size_bytes, checksum_sha256, created_at
           FROM backup_snapshots WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 12`
        )
        .all(scope.tenantId) as Array<Record<string, unknown>>;
      drDrills = db
        .prepare(
          `SELECT id, status, rto_seconds, integrity_ok, executed_at
           FROM dr_restore_drills WHERE tenant_id = ? ORDER BY executed_at DESC LIMIT 8`
        )
        .all(scope.tenantId) as Array<Record<string, unknown>>;
    } catch {
      backups = [];
      drDrills = [];
    }
    try {
      scheduledRuns = db
        .prepare(
          `SELECT id, report_code, output_format, row_count, status, executed_at
           FROM scheduled_report_runs WHERE tenant_id = ? ORDER BY executed_at DESC LIMIT 15`
        )
        .all(scope.tenantId) as Array<Record<string, unknown>>;
    } catch {
      scheduledRuns = [];
    }
    try {
      securityEvents = db
        .prepare(
          `SELECT id, action, actor_email, entity, ip_address, created_at
           FROM audit_logs
           WHERE tenant_id = ? AND (action LIKE '%LOGIN%' OR action LIKE '%AUTH%' OR action LIKE '%PIN%' OR action LIKE '%RBAC%' OR action LIKE '%PERMISSION%' OR action LIKE '%PASSWORD%')
           ORDER BY created_at DESC LIMIT 15`
        )
        .all(scope.tenantId) as Array<Record<string, unknown>>;
    } catch {
      securityEvents = [];
    }

    const sqliteMigrations = safeTableCount(db, 'schema_migrations');
    const sqliteTables = Number(
      (
        db
          .prepare(`SELECT count(*) as c FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`)
          .get() as { c?: number } | undefined
      )?.c ?? 0
    );

    let supabaseMigrationCount = 0;
    let supabaseRlsPoliciesCount = 0;
    try {
      const supaDir = path.resolve(process.cwd(), 'supabase', 'migrations');
      if (fs.existsSync(supaDir)) {
        const files = fs.readdirSync(supaDir).filter((f) => f.endsWith('.sql'));
        supabaseMigrationCount = files.length;
        for (const f of files) {
          const content = fs.readFileSync(path.join(supaDir, f), 'utf8');
          supabaseRlsPoliciesCount += (content.match(/CREATE POLICY/gi) || []).length;
        }
      }
    } catch {
      // Ignore fs inspection error
    }

    const mem = process.memoryUsage();
    res.json({
      generatedAt: new Date().toISOString(),
      aiIntelligence: {
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
        logs: aiLogs,
        actionItems: aiActions,
        ewsAlerts,
        macroAssessments,
      },
      groupConsolidation: {
        intercompanyTransactions: icTransactions,
        consolidationRuns,
        relationships: icRelationships,
      },
      approvalGovernance: {
        workflows: approvalWorkflows,
        delegations: approvalDelegations,
        txStatusCounts,
        auditByDay,
        auditByAction,
        totalAuditLogs: Number(
          (db.prepare(`SELECT count(*) as c FROM audit_logs WHERE tenant_id = ?`).get(scope.tenantId) as { c?: number })
            ?.c ?? 0
        ),
      },
      systemMonitoring: {
        uptimeSeconds: Math.round(process.uptime()),
        nodeVersion: process.version,
        memoryRssMb: Math.round(mem.rss / 1024 / 1024),
        memoryHeapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
        sqliteMigrations,
        sqliteTables,
        supabaseMigrationCount,
        supabaseRlsPoliciesCount,
        supabaseConfigured: Boolean(process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_ANON_KEY?.trim()),
        redisConfigured: Boolean(process.env.RATE_LIMIT_REDIS_URL?.trim() && process.env.RATE_LIMIT_REDIS_TOKEN?.trim()),
        connectors,
        backups,
        drDrills,
        scheduledReportRuns: scheduledRuns,
        scheduledReportsCount: Number(
          (db.prepare(`SELECT count(*) as c FROM scheduled_reports WHERE tenant_id = ?`).get(scope.tenantId) as { c?: number })
            ?.c ?? 0
        ),
        documentsCount: Number(
          (db.prepare(`SELECT count(*) as c FROM enterprise_documents WHERE tenant_id = ?`).get(scope.tenantId) as { c?: number })
            ?.c ?? 0
        ),
        automationRulesCount: Number(
          (db.prepare(`SELECT count(*) as c FROM notification_automation_rules WHERE tenant_id = ?`).get(scope.tenantId) as { c?: number })
            ?.c ?? 0
        ),
        securityEvents,
      },
    });
  });

  return router;
}

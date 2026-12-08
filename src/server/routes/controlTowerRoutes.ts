import crypto from 'crypto';
import { Router } from 'express';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { CurrencyCode } from '../../types/ctms';
import { recordAuditLog } from '../db/database';
import { AuthedRequest, requireAuth } from '../security/auth';
import { resolveScopeCompanyIds } from './coreRoutes';
import {
  answerTreasuryCopilotQuery,
  createExceptionWithInitialEvent,
  EXCEPTION_ALLOWED_TRANSITIONS,
  ExceptionCategory,
  ExceptionSeverity,
  ExceptionStatus,
  getControlTowerOverview,
  runAutoExceptionScan,
  scanAndDetectAnomalies,
} from '../services/controlTowerService';

const CURRENCY_CODES = ['IDR', 'USD', 'SGD', 'EUR', 'JPY', 'GBP', 'AUD', 'CNY'] as const;
const EXCEPTION_CATEGORIES = [
  'CASH',
  'PAYMENT',
  'COLLECTION',
  'RECONCILIATION',
  'APPROVAL',
  'LIQUIDITY',
  'COMPLIANCE',
  'AUDIT',
  'DATA_QUALITY',
  'ANOMALY',
] as const;
const EXCEPTION_SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
const EXCEPTION_STATUSES = [
  'DETECTED',
  'CLASSIFIED',
  'ASSIGNED',
  'UNDER_REVIEW',
  'RESOLVED',
  'VERIFIED',
  'CLOSED',
] as const;

export function createControlTowerRoutes(db: DatabaseSync): Router {
  const router = Router();

  // 1. 10-Panel Live Financial Control Tower Overview
  router.get('/control-tower/overview', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'analysis', 'view');
    if (!scope) return;
    const rawCur = String(req.query.currency || 'IDR').toUpperCase();
    const reportingCurrency = (CURRENCY_CODES.includes(rawCur as (typeof CURRENCY_CODES)[number])
      ? rawCur
      : 'IDR') as CurrencyCode;

    const overview = getControlTowerOverview(db, scope.tenantId, scope.companyIds, reportingCurrency);
    res.json(overview);
  });

  // 2. List Financial Exceptions (filterable by status, category, severity)
  router.get('/control-tower/exceptions', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'analysis', 'view');
    if (!scope) return;

    const statusFilter = String(req.query.status || '').toUpperCase();
    const categoryFilter = String(req.query.category || '').toUpperCase();
    const severityFilter = String(req.query.severity || '').toUpperCase();

    const clauses = ['fe.tenant_id = ?'];
    const params: Array<string | number> = [scope.tenantId];

    if (scope.companyIds.length > 0) {
      clauses.push(`(fe.company_id IS NULL OR fe.company_id IN (${scope.companyIds.map(() => '?').join(',')}))`);
      params.push(...scope.companyIds);
    }
    if (statusFilter && EXCEPTION_STATUSES.includes(statusFilter as ExceptionStatus)) {
      clauses.push('fe.status = ?');
      params.push(statusFilter);
    }
    if (categoryFilter && EXCEPTION_CATEGORIES.includes(categoryFilter as ExceptionCategory)) {
      clauses.push('fe.category = ?');
      params.push(categoryFilter);
    }
    if (severityFilter && EXCEPTION_SEVERITIES.includes(severityFilter as ExceptionSeverity)) {
      clauses.push('fe.severity = ?');
      params.push(severityFilter);
    }

    const rows = db
      .prepare(
        `SELECT fe.*, COALESCE(c.name, 'Grup / Lintas Entitas') as company_name
         FROM financial_exceptions fe
         LEFT JOIN companies c ON c.id = fe.company_id
         WHERE ${clauses.join(' AND ')}
         ORDER BY
           CASE fe.status WHEN 'CLOSED' THEN 1 ELSE 0 END ASC,
           CASE fe.severity WHEN 'CRITICAL' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3 END ASC,
           fe.created_at DESC
         LIMIT 200`
      )
      .all(...params) as Array<Record<string, unknown>>;

    const tenantUsers = db
      .prepare(
        `SELECT DISTINCT u.id, u.full_name, u.email, m.role_code
         FROM users u
         JOIN memberships m ON m.user_id = u.id
         WHERE m.tenant_id = ? AND u.is_active = 1
         ORDER BY u.full_name ASC`
      )
      .all(scope.tenantId) as Array<Record<string, unknown>>;

    res.json({ exceptions: rows, users: tenantUsers, allowedTransitions: EXCEPTION_ALLOWED_TRANSITIONS });
  });

  // 3. Create Manual Financial Exception
  router.post('/control-tower/exceptions', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'risk', 'create');
    if (!scope) return;

    const schema = z.object({
      companyId: z.string().nullable().optional(),
      category: z.enum(EXCEPTION_CATEGORIES),
      severity: z.enum(EXCEPTION_SEVERITIES),
      title: z.string().trim().min(3).max(180),
      description: z.string().trim().max(1500).default(''),
      amountDecimal: z.string().trim().regex(/^-?\d+(\.\d{1,4})?$/).default('0.00'),
      currencyCode: z.enum(CURRENCY_CODES).default('IDR'),
      sourceEntity: z.string().trim().max(80).default(''),
      sourceRecordId: z.string().trim().max(120).default(''),
      dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      evidenceNotes: z.string().trim().max(1000).default(''),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Data exception tidak valid.', details: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    if (d.companyId && !scope.companyIds.includes(d.companyId)) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Entitas perusahaan di luar cakupan akses Anda.' });
      return;
    }

    const result = createExceptionWithInitialEvent(db, {
      tenantId: scope.tenantId,
      companyId: d.companyId ?? null,
      category: d.category,
      severity: d.severity,
      title: d.title,
      description: d.description,
      amountDecimal: d.amountDecimal,
      currencyCode: d.currencyCode,
      sourceEntity: d.sourceEntity,
      sourceRecordId: d.sourceRecordId,
      dueDate: d.dueDate ?? null,
      evidenceNotes: d.evidenceNotes,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
    });

    recordAuditLog(db, {
      tenantId: scope.tenantId,
      companyId: d.companyId ?? null,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'CREATE_FINANCIAL_EXCEPTION',
      entity: 'financial_exceptions',
      entityId: result.id,
      after: { exceptionCode: result.exceptionCode, category: d.category, severity: d.severity, title: d.title },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.status(201).json(result);
  });

  // 4. Exception Immutable Audit History
  router.get('/control-tower/exceptions/:id/events', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'analysis', 'view');
    if (!scope) return;

    const exc = db
      .prepare(`SELECT id, company_id, exception_code, status FROM financial_exceptions WHERE id = ? AND tenant_id = ?`)
      .get(String(req.params.id), scope.tenantId) as { id: string; company_id: string | null; exception_code: string; status: string } | undefined;

    if (!exc) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Exception tidak ditemukan pada tenant ini.' });
      return;
    }
    if (exc.company_id && !scope.companyIds.includes(exc.company_id)) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ke entitas exception ditolak.' });
      return;
    }

    const events = db
      .prepare(
        `SELECT * FROM financial_exception_events WHERE exception_id = ? AND tenant_id = ? ORDER BY created_at ASC`
      )
      .all(exc.id, scope.tenantId);

    res.json({ exception: exc, events });
  });

  // 5. Transition Exception through strict 7-stage lifecycle + SoD on VERIFIED
  router.post('/control-tower/exceptions/:id/transition', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'risk', 'update');
    if (!scope) return;

    const schema = z.object({
      toStatus: z.enum(EXCEPTION_STATUSES),
      severity: z.enum(EXCEPTION_SEVERITIES).optional(),
      category: z.enum(EXCEPTION_CATEGORIES).optional(),
      ownerUserId: z.string().nullable().optional(),
      ownerName: z.string().trim().max(120).optional(),
      dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      note: z.string().trim().min(2).max(1000),
      evidenceRef: z.string().trim().max(300).default(''),
      resolutionSummary: z.string().trim().max(1500).optional(),
      sodOverrideReason: z.string().trim().max(400).default(''),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Data transisi exception tidak valid.', details: parsed.error.flatten() });
      return;
    }
    const body = parsed.data;

    const exc = db
      .prepare(`SELECT * FROM financial_exceptions WHERE id = ? AND tenant_id = ?`)
      .get(String(req.params.id), scope.tenantId) as Record<string, unknown> | undefined;

    if (!exc) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Exception tidak ditemukan pada tenant ini.' });
      return;
    }
    if (exc.company_id && !scope.companyIds.includes(String(exc.company_id))) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Exception berada di luar cakupan entitas Anda.' });
      return;
    }

    const fromStatus = String(exc.status) as ExceptionStatus;
    const allowed = EXCEPTION_ALLOWED_TRANSITIONS[fromStatus] || [];
    if (!allowed.includes(body.toStatus)) {
      res.status(400).json({
        code: 'INVALID_TRANSITION',
        error: `Transisi status tidak diizinkan: ${fromStatus} -> ${body.toStatus}. Tahap valid berikutnya: ${allowed.join(', ') || 'FINAL (CLOSED)'}.`,
      });
      return;
    }

    // Segregation of Duties (Part 6.2): verifier must be different from resolver
    if (body.toStatus === 'VERIFIED' && exc.resolved_by && String(exc.resolved_by) === req.user!.id) {
      if (!req.user!.isSuperAdmin || body.sodOverrideReason.trim().length < 10) {
        res.status(403).json({
          code: 'SOD_VIOLATION',
          error:
            'Segregation of Duties: penyelesai exception (resolved_by) tidak boleh memverifikasi pekerjaannya sendiri. Gunakan pengguna pemeriksa independen.',
        });
        return;
      }
    }

    let resolvedOwnerName = body.ownerName ?? String(exc.owner_name || '');
    let resolvedOwnerId = body.ownerUserId !== undefined ? body.ownerUserId : (exc.owner_user_id ? String(exc.owner_user_id) : null);

    if (body.ownerUserId) {
      const targetUser = db
        .prepare(
          `SELECT u.id, u.full_name FROM users u
           JOIN memberships m ON m.user_id = u.id
           WHERE u.id = ? AND m.tenant_id = ? AND u.is_active = 1 LIMIT 1`
        )
        .get(body.ownerUserId, scope.tenantId) as { id: string; full_name: string } | undefined;
      if (!targetUser) {
        res.status(400).json({ code: 'INVALID_OWNER', error: 'Penanggung jawab tidak ditemukan pada tenant ini.' });
        return;
      }
      resolvedOwnerId = targetUser.id;
      resolvedOwnerName = targetUser.full_name;
    }

    if (body.toStatus === 'ASSIGNED' && !resolvedOwnerName.trim()) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Tahap ASSIGNED mewajibkan penanggung jawab (owner).' });
      return;
    }
    if (body.toStatus === 'RESOLVED' && !(body.resolutionSummary || body.note).trim()) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Tahap RESOLVED mewajibkan ringkasan penyelesaian.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const nextSeverity = body.severity ?? String(exc.severity);
    const nextCategory = body.category ?? String(exc.category);
    const nextDue = body.dueDate !== undefined ? body.dueDate : (exc.due_date ? String(exc.due_date) : null);
    const nextResolution = body.resolutionSummary ?? (body.toStatus === 'RESOLVED' ? body.note : String(exc.resolution_summary || ''));
    const nextEvidence = body.evidenceRef
      ? [String(exc.evidence_notes || ''), body.evidenceRef].filter(Boolean).join(' | ')
      : String(exc.evidence_notes || '');

    db.prepare(
      `UPDATE financial_exceptions
       SET status = ?,
           severity = ?,
           category = ?,
           owner_user_id = ?,
           owner_name = ?,
           due_date = ?,
           resolution_summary = ?,
           evidence_notes = ?,
           resolved_by = CASE WHEN ? = 'RESOLVED' THEN ? ELSE resolved_by END,
           resolved_at = CASE WHEN ? = 'RESOLVED' THEN ? ELSE resolved_at END,
           verified_by = CASE WHEN ? = 'VERIFIED' THEN ? ELSE verified_by END,
           verified_at = CASE WHEN ? = 'VERIFIED' THEN ? ELSE verified_at END,
           closed_by = CASE WHEN ? = 'CLOSED' THEN ? ELSE closed_by END,
           closed_at = CASE WHEN ? = 'CLOSED' THEN ? ELSE closed_at END,
           updated_at = datetime('now')
       WHERE id = ? AND tenant_id = ?`
    ).run(
      body.toStatus,
      nextSeverity,
      nextCategory,
      resolvedOwnerId,
      resolvedOwnerName,
      nextDue,
      nextResolution,
      nextEvidence,
      body.toStatus,
      req.user!.id,
      body.toStatus,
      nowIso,
      body.toStatus,
      req.user!.id,
      body.toStatus,
      nowIso,
      body.toStatus,
      req.user!.id,
      body.toStatus,
      nowIso,
      String(exc.id),
      scope.tenantId
    );

    db.prepare(
      `INSERT INTO financial_exception_events (
        id, exception_id, tenant_id, from_status, to_status, actor_id, actor_email, note, evidence_ref, sod_override_reason
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      String(exc.id),
      scope.tenantId,
      fromStatus,
      body.toStatus,
      req.user!.id,
      req.user!.email,
      body.note,
      body.evidenceRef,
      body.sodOverrideReason
    );

    recordAuditLog(db, {
      tenantId: scope.tenantId,
      companyId: exc.company_id ? String(exc.company_id) : null,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: `EXCEPTION_TRANSITION_${body.toStatus}`,
      entity: 'financial_exceptions',
      entityId: String(exc.id),
      before: { status: fromStatus, severity: exc.severity, owner: exc.owner_name },
      after: {
        status: body.toStatus,
        severity: nextSeverity,
        owner: resolvedOwnerName,
        note: body.note,
        sodOverrideReason: body.sodOverrideReason || undefined,
      },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.json({ id: String(exc.id), fromStatus, toStatus: body.toStatus, updatedAt: nowIso });
  });

  // 6. Auto-Scan Operational Exceptions (Idempotent)
  router.post('/control-tower/scan', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'risk', 'create');
    if (!scope) return;

    const summary = runAutoExceptionScan(db, scope.tenantId, scope.companyIds, {
      id: req.user!.id,
      email: req.user!.email,
    });

    recordAuditLog(db, {
      tenantId: scope.tenantId,
      companyId: scope.selectedCompanyId ?? null,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'RUN_CONTROL_TOWER_SCAN',
      entity: 'financial_exceptions',
      entityId: scope.tenantId,
      after: summary,
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.json(summary);
  });

  // 7. Explainable Statistical Anomaly Detection (Non-Accusatory)
  router.get('/control-tower/anomalies', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'analysis', 'view');
    if (!scope) return;

    const signals = scanAndDetectAnomalies(db, scope.tenantId, scope.companyIds);
    res.json({
      asOf: new Date().toISOString(),
      disclaimer: 'Sinyal anomali statistik untuk tinjauan manusia — bukan indikasi kecurangan otomatis.',
      totalSignals: signals.length,
      signals,
    });
  });

  // 8. 1-Click Escalate Anomaly Signal into 7-Stage Exception Center
  router.post('/control-tower/anomalies/escalate', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'risk', 'create');
    if (!scope) return;

    const schema = z.object({
      fingerprint: z.string().trim().min(3).max(200),
      companyId: z.string().nullable().optional(),
      category: z.enum(EXCEPTION_CATEGORIES),
      severity: z.enum(EXCEPTION_SEVERITIES),
      title: z.string().trim().min(3).max(180),
      explanation: z.string().trim().min(3).max(1500),
      signalMetric: z.string().trim().max(200).default(''),
      amountDecimal: z.string().trim().regex(/^-?\d+(\.\d{1,4})?$/).default('0.00'),
      currencyCode: z.enum(CURRENCY_CODES).default('IDR'),
      sourceEntity: z.string().trim().max(80).default('cash_transactions'),
      sourceRecordId: z.string().trim().max(120).default(''),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Payload eskalasi anomali tidak valid.', details: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    if (d.companyId && !scope.companyIds.includes(d.companyId)) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Entitas di luar cakupan akses Anda.' });
      return;
    }

    const result = createExceptionWithInitialEvent(db, {
      tenantId: scope.tenantId,
      companyId: d.companyId ?? null,
      fingerprint: d.fingerprint,
      category: d.category,
      severity: d.severity,
      title: d.title,
      description: d.explanation,
      amountDecimal: d.amountDecimal,
      currencyCode: d.currencyCode,
      sourceEntity: d.sourceEntity,
      sourceRecordId: d.sourceRecordId,
      evidenceNotes: d.signalMetric,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      detectedBy: 'ANOMALY_ESCALATION',
    });

    res.status(result.created ? 201 : 200).json(result);
  });

  // 9. Governed AI Treasury Copilot Query (Grounded in Verified DB Data)
  router.post('/control-tower/copilot/query', requireAuth(db), async (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'analysis', 'view');
    if (!scope) return;

    const schema = z.object({
      question: z.string().trim().min(3).max(1000),
      currency: z.enum(CURRENCY_CODES).default('IDR'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Pertanyaan harus diisi (3–1.000 karakter).' });
      return;
    }

    try {
      const reply = await answerTreasuryCopilotQuery(db, {
        tenantId: scope.tenantId,
        companyIds: scope.companyIds,
        companyId: scope.selectedCompanyId ?? null,
        userId: req.user!.id,
        userEmail: req.user!.email,
        question: parsed.data.question,
        reportingCurrency: parsed.data.currency,
        correlationId: req.correlationId || '',
      });

      recordAuditLog(db, {
        tenantId: scope.tenantId,
        companyId: scope.selectedCompanyId ?? null,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'AI_COPILOT_QUERY',
        entity: 'ai_copilot_queries',
        entityId: reply.id,
        after: { intent: reply.intent, answerMode: reply.answerMode, confidence: reply.confidence, sources: reply.sources },
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });

      res.json(reply);
    } catch {
      res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Gagal memproses pertanyaan AI Treasury Copilot.' });
    }
  });

  // 10. AI Treasury Copilot Query History (Tenant-Isolated)
  router.get('/control-tower/copilot/history', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'analysis', 'view');
    if (!scope) return;

    const rows = db
      .prepare(
        `SELECT id, user_email, intent_code, question, answer_mode, confidence,
                answer_summary, sources_json, model_id, prompt_version, created_at
         FROM ai_copilot_queries
         WHERE tenant_id = ?
         ORDER BY created_at DESC
         LIMIT 25`
      )
      .all(scope.tenantId) as Array<Record<string, unknown>>;

    res.json({
      history: rows.map((r) => ({
        ...r,
        sources: (() => {
          try {
            return JSON.parse(String(r.sources_json || '[]'));
          } catch {
            return [];
          }
        })(),
      })),
    });
  });

  return router;
}

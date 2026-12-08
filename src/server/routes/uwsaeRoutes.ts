import path from 'path';
import { Request, Router } from 'express';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { recordAuditLog } from '../db/database';
import { AuthedRequest, checkTenantCompanyPermission, extractBearerToken, requireAuth } from '../security/auth';
import {
  compareAuditRuns,
  controlAuditRun,
  getAuditRunDetail,
  listAuditRuns,
  startAuditRun,
  updateFindingRemediation,
} from '../uwsae/auditOrchestrator';
import { buildCsvReport, buildHtmlReport, buildJsonReport } from '../uwsae/reportExporter';
import { scanRepository } from '../uwsae/repoScanner';
import { detectStackAdapters, probeToolAvailability } from '../uwsae/stackAdapters';
import { ALL_DIMENSIONS, AuditDimensionId } from '../uwsae/types';

const dimensionEnum = z.enum([
  'functional',
  'security',
  'performance',
  'code_quality',
  'reliability',
  'accessibility',
  'compatibility',
  'deployment',
]);

const startRunSchema = z.object({
  tenantId: z.string().min(1).max(120).optional(),
  environment: z.enum(['LOCAL', 'STAGING', 'PRODUCTION']).default('LOCAL'),
  mode: z.enum(['FULL', 'MODULE', 'RETEST', 'SELF_AUDIT']).default('FULL'),
  modules: z.array(dimensionEnum).min(1).max(8).optional(),
  runVitest: z.boolean().default(false),
  includeLoadTest: z.boolean().default(true),
  confirmProductionLoad: z.boolean().default(false),
  sync: z.boolean().default(false),
});

const controlSchema = z.object({
  tenantId: z.string().min(1).max(120).optional(),
  action: z.enum(['PAUSE', 'RESUME', 'STOP']),
});

const updateFindingSchema = z.object({
  tenantId: z.string().min(1).max(120).optional(),
  remediationStatus: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'ACCEPTED_RISK']),
  notes: z.string().max(1000).optional(),
});

function resolveTenantId(req: AuthedRequest, explicitTenantId?: string): string | null {
  const user = req.user;
  if (!user) return null;
  if (explicitTenantId) {
    if (user.isSuperAdmin) return explicitTenantId;
    const isMember = user.memberships.some((m) => m.tenantId === explicitTenantId);
    return isMember ? explicitTenantId : null;
  }
  return user.memberships[0]?.tenantId ?? null;
}

function canAccessAuditEngine(req: AuthedRequest, tenantId: string, action: 'read' | 'write'): boolean {
  const user = req.user;
  if (!user) return false;
  if (user.isSuperAdmin) return true;
  const act = action === 'read' ? 'view' : 'create';
  return (
    checkTenantCompanyPermission(user, tenantId, null, 'governance', act) ||
    checkTenantCompanyPermission(user, tenantId, null, 'analysis', act) ||
    user.memberships.some(
      (m) => m.tenantId === tenantId && ['SUPER_ADMIN', 'TENANT_ADMIN', 'GROUP_CFO', 'AUDITOR', 'TREASURY_DIRECTOR'].includes(m.roleCode)
    )
  );
}

/**
 * Strictly derives loopback URL from server socket localPort — NEVER from user input (SSRF-safe).
 */
function deriveLoopbackBaseUrl(req: Request): string | null {
  const socketPort = req.socket?.localPort;
  if (socketPort && Number.isInteger(socketPort) && socketPort > 0 && socketPort <= 65535) {
    return `http://127.0.0.1:${socketPort}`;
  }
  const envPort = Number(process.env.PORT ?? 3000);
  if (Number.isInteger(envPort) && envPort > 0 && envPort <= 65535) {
    return `http://127.0.0.1:${envPort}`;
  }
  return null;
}

export function createUwsaeRoutes(db: DatabaseSync): Router {
  const router = Router();
  router.use('/audit-engine', requireAuth(db));

  // Quick read-only discovery scan preview (stack adapters + tool availability + basic repo summary)
  router.get('/audit-engine/stack-preview', (req: AuthedRequest, res) => {
    const qTenant = typeof req.query.tenantId === 'string' ? req.query.tenantId : undefined;
    const tenantId = resolveTenantId(req, qTenant);
    if (!tenantId || !canAccessAuditEngine(req, tenantId, 'read')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ke Audit Engine ditolak untuk tenant ini.' });
      return;
    }
    const rootDir = path.resolve(process.cwd());
    const stack = detectStackAdapters(rootDir);
    const tools = probeToolAvailability(rootDir);
    const repo = scanRepository(rootDir).summary;
    res.json({
      stack,
      tools,
      repoOverview: {
        rootName: repo.rootName,
        totalFiles: repo.totalFiles,
        totalLines: repo.totalLines,
        apiRoutesCount: repo.apiRoutes.length,
        dbTablesCount: repo.dbTables.length,
        migrationFiles: repo.migrationFiles,
        testFiles: repo.testFiles,
        circularDependenciesCount: repo.circularDependencies.length,
        brokenImportsCount: repo.brokenImports.length,
      },
    });
  });

  // List audit runs history
  router.get('/audit-engine/runs', (req: AuthedRequest, res) => {
    const qTenant = typeof req.query.tenantId === 'string' ? req.query.tenantId : undefined;
    const tenantId = resolveTenantId(req, qTenant);
    if (!tenantId || !canAccessAuditEngine(req, tenantId, 'read')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses riwayat audit ditolak untuk tenant ini.' });
      return;
    }
    const limitRaw = Number(req.query.limit ?? 30);
    const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(100, limitRaw)) : 30;
    const runs = listAuditRuns(db, tenantId, limit);
    res.json({ runs, total: runs.length });
  });

  // Start FULL / MODULE / SELF_AUDIT run
  router.post('/audit-engine/runs', async (req: AuthedRequest, res) => {
    const parsed = startRunSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        error: 'Parameter audit tidak valid.',
        details: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
      });
      return;
    }
    const data = parsed.data;
    const tenantId = resolveTenantId(req, data.tenantId);
    if (!tenantId || !canAccessAuditEngine(req, tenantId, 'write')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Izin menjalankan audit ditolak untuk tenant ini.' });
      return;
    }

    // Safety guard: require explicit confirmation before running load benchmark on PRODUCTION
    if (data.environment === 'PRODUCTION' && data.includeLoadTest && !data.confirmProductionLoad) {
      res.status(400).json({
        code: 'SAFETY_GUARD',
        error: 'Pengujian beban konkuren pada lingkungan PRODUCTION memerlukan confirmProductionLoad: true atau matikan includeLoadTest.',
      });
      return;
    }

    const scopeSubdirs =
      data.mode === 'SELF_AUDIT'
        ? ['src/server/uwsae', 'src/server/routes/uwsaeRoutes.ts', 'src/features/audit-engine', 'src/types/uwsae.ts']
        : undefined;

    const run = await startAuditRun(db, {
      tenantId,
      userId: req.user?.id ?? null,
      environment: data.environment,
      mode: data.mode,
      modules: data.modules as AuditDimensionId[] | undefined,
      runVitest: data.runVitest,
      includeLoadTest: data.includeLoadTest,
      confirmProductionLoad: data.confirmProductionLoad,
      baseUrl: deriveLoopbackBaseUrl(req),
      authToken: extractBearerToken(req),
      targetScope: data.mode === 'SELF_AUDIT' ? 'UWSAE_SELF_AUDIT' : 'FULL_REPOSITORY',
      scopeSubdirs,
      awaitCompletion: data.sync,
    });

    recordAuditLog(db, {
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'UWSAE_AUDIT_STARTED',
      entity: 'uwsae_audit_runs',
      entityId: run.id,
      after: { environment: data.environment, mode: data.mode, modules: run.selectedModules },
      ipAddress: req.ip ?? '',
      correlationId: req.correlationId ?? '',
    });

    res.status(data.sync ? 200 : 202).json({ run });
  });

  // Dedicated Self-Audit endpoint (validates UWSAE engine files itself)
  router.post('/audit-engine/self-audit', async (req: AuthedRequest, res) => {
    const bodyTenant = typeof req.body?.tenantId === 'string' ? req.body.tenantId : undefined;
    const sync = Boolean(req.body?.sync);
    const tenantId = resolveTenantId(req, bodyTenant);
    if (!tenantId || !canAccessAuditEngine(req, tenantId, 'write')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Izin self-audit ditolak.' });
      return;
    }

    const run = await startAuditRun(db, {
      tenantId,
      userId: req.user?.id ?? null,
      environment: 'LOCAL',
      mode: 'SELF_AUDIT',
      modules: [...ALL_DIMENSIONS],
      runVitest: false,
      includeLoadTest: true,
      confirmProductionLoad: false,
      baseUrl: deriveLoopbackBaseUrl(req),
      authToken: extractBearerToken(req),
      targetScope: 'UWSAE_SELF_AUDIT (src/server/uwsae & src/features/audit-engine)',
      scopeSubdirs: ['src/server/uwsae', 'src/server/routes/uwsaeRoutes.ts', 'src/features/audit-engine', 'src/types/uwsae.ts'],
      awaitCompletion: sync,
    });

    recordAuditLog(db, {
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'UWSAE_SELF_AUDIT_STARTED',
      entity: 'uwsae_audit_runs',
      entityId: run.id,
      after: { mode: 'SELF_AUDIT', targetScope: run.targetScope },
      ipAddress: req.ip ?? '',
      correlationId: req.correlationId ?? '',
    });

    res.status(sync ? 200 : 202).json({ run });
  });

  // Get single run detail
  router.get('/audit-engine/runs/:runId', (req: AuthedRequest, res) => {
    const qTenant = typeof req.query.tenantId === 'string' ? req.query.tenantId : undefined;
    const tenantId = resolveTenantId(req, qTenant);
    if (!tenantId || !canAccessAuditEngine(req, tenantId, 'read')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak.' });
      return;
    }
    const detail = getAuditRunDetail(db, tenantId, req.params.runId);
    if (!detail) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Data sesi audit tidak ditemukan.' });
      return;
    }
    res.json({ run: detail });
  });

  // Control active run: PAUSE | RESUME | STOP
  router.post('/audit-engine/runs/:runId/control', (req: AuthedRequest, res) => {
    const parsed = controlSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Aksi kontrol tidak valid.' });
      return;
    }
    const tenantId = resolveTenantId(req, parsed.data.tenantId);
    if (!tenantId || !canAccessAuditEngine(req, tenantId, 'write')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Izin kontrol audit ditolak.' });
      return;
    }
    const result = controlAuditRun(db, tenantId, req.params.runId, parsed.data.action);
    res.status(result.ok ? 200 : 409).json(result);
  });

  // Rerun only failed/warning modules from an existing run
  router.post('/audit-engine/runs/:runId/rerun-failed', async (req: AuthedRequest, res) => {
    const bodyTenant = typeof req.body?.tenantId === 'string' ? req.body.tenantId : undefined;
    const sync = Boolean(req.body?.sync);
    const tenantId = resolveTenantId(req, bodyTenant);
    if (!tenantId || !canAccessAuditEngine(req, tenantId, 'write')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Izin rerun ditolak.' });
      return;
    }
    const prev = getAuditRunDetail(db, tenantId, req.params.runId);
    if (!prev) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Sesi audit asal tidak ditemukan.' });
      return;
    }

    const failedDims = Array.from(
      new Set(
        prev.tests
          .filter((t) => t.status === 'FAIL' || t.status === 'WARNING')
          .map((t) => t.dimension)
      )
    );
    const targetModules = failedDims.length > 0 ? failedDims : prev.selectedModules;

    const run = await startAuditRun(db, {
      tenantId,
      userId: req.user?.id ?? null,
      environment: prev.environment,
      mode: 'RETEST',
      modules: targetModules,
      runVitest: prev.options.runVitest,
      includeLoadTest: prev.options.includeLoadTest,
      confirmProductionLoad: prev.options.confirmProductionLoad,
      parentRunId: prev.id,
      baseUrl: deriveLoopbackBaseUrl(req),
      authToken: extractBearerToken(req),
      targetScope: `RETEST_OF_${prev.id.slice(0, 8)}`,
      awaitCompletion: sync,
    });

    res.status(sync ? 200 : 202).json({ run, retestedModules: targetModules });
  });

  // Update finding remediation status & notes
  router.patch('/audit-engine/findings/:findingId', (req: AuthedRequest, res) => {
    const parsed = updateFindingSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Status remediasi tidak valid.' });
      return;
    }
    const tenantId = resolveTenantId(req, parsed.data.tenantId);
    if (!tenantId || !canAccessAuditEngine(req, tenantId, 'write')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Izin pembaruan temuan ditolak.' });
      return;
    }
    const updated = updateFindingRemediation(
      db,
      tenantId,
      req.params.findingId,
      parsed.data.remediationStatus,
      parsed.data.notes
    );
    if (!updated) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Temuan audit tidak ditemukan.' });
      return;
    }

    recordAuditLog(db, {
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'UWSAE_FINDING_UPDATED',
      entity: 'uwsae_audit_findings',
      entityId: req.params.findingId,
      after: { remediationStatus: parsed.data.remediationStatus },
      ipAddress: req.ip ?? '',
      correlationId: req.correlationId ?? '',
    });

    res.json(updated);
  });

  // Compare two audit runs (before vs after)
  router.get('/audit-engine/compare', (req: AuthedRequest, res) => {
    const qTenant = typeof req.query.tenantId === 'string' ? req.query.tenantId : undefined;
    const baseRunId = typeof req.query.baseRunId === 'string' ? req.query.baseRunId : '';
    const targetRunId = typeof req.query.targetRunId === 'string' ? req.query.targetRunId : '';
    const tenantId = resolveTenantId(req, qTenant);
    if (!tenantId || !canAccessAuditEngine(req, tenantId, 'read')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak.' });
      return;
    }
    if (!baseRunId || !targetRunId) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Parameter baseRunId dan targetRunId wajib diisi.' });
      return;
    }
    const base = getAuditRunDetail(db, tenantId, baseRunId);
    const target = getAuditRunDetail(db, tenantId, targetRunId);
    if (!base || !target) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Salah satu atau kedua sesi audit tidak ditemukan.' });
      return;
    }
    res.json({ comparison: compareAuditRuns(base, target) });
  });

  // Export 18-section report: json | csv | html
  router.get('/audit-engine/runs/:runId/export', (req: AuthedRequest, res) => {
    const qTenant = typeof req.query.tenantId === 'string' ? req.query.tenantId : undefined;
    const format = String(req.query.format ?? 'json').toLowerCase();
    const tenantId = resolveTenantId(req, qTenant);
    if (!tenantId || !canAccessAuditEngine(req, tenantId, 'read')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ekspor ditolak.' });
      return;
    }
    const detail = getAuditRunDetail(db, tenantId, req.params.runId);
    if (!detail) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Sesi audit tidak ditemukan.' });
      return;
    }
    const shortId = detail.id.slice(0, 8);
    if (format === 'csv') {
      const csv = buildCsvReport(detail);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="uwsae-audit-${shortId}.csv"`);
      res.send(csv);
      return;
    }
    if (format === 'html') {
      const html = buildHtmlReport(detail);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="uwsae-audit-${shortId}.html"`);
      res.send(html);
      return;
    }
    if (format === 'json') {
      const report = buildJsonReport(detail);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="uwsae-audit-${shortId}.json"`);
      res.send(JSON.stringify(report, null, 2));
      return;
    }
    res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Format ekspor harus json, csv, atau html.' });
  });

  return router;
}

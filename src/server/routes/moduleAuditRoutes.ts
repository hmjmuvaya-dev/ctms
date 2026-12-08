// Backend REST API routes for CTMS Module Inventory & System Audit
// Protected with requireAuth(db), strict tenant isolation, RBAC role guards,
// Zod input validation, parameterized SQL, secret redaction, and append-only audit_history.

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Router, type Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { requireAuth, type AuthedRequest } from '../security/auth';
import type {
  AuditModuleRecord,
  AuditReportType,
  AuditSubmoduleRecord,
} from '../../types/moduleAudit';
import { AUDIT_REPORT_CATALOG } from '../../types/moduleAudit';
import type { MasterPhaseSpec } from '../../config/masterAuditCatalog';
import { ensureAuditCatalogSeeded } from '../module-audit/catalogSeeder';
import { executeFinancialCalculationAudit } from '../module-audit/financialCalcAuditor';
import {
  appendAuditHistory,
  getDatabaseAuditSnapshot,
  getOverviewSnapshot,
  getSecurityAuditSnapshot,
  mapRunRow,
  resolveAuditPermissions,
  runFullOrModuleSystemAudit,
} from '../module-audit/autoDetectionEngine';
import { generateAuditReportExport } from '../module-audit/reportBuilder';
import { redactSecrets } from '../module-audit/secretRedactor';

const availabilityEnum = z.enum(['NOT_AVAILABLE', 'AVAILABLE', 'PARTIAL', 'UNVERIFIED']);
const activationEnum = z.enum(['ACTIVE', 'INACTIVE', 'UNCONFIGURED', 'UNKNOWN']);
const functionalityEnum = z.enum(['NORMAL', 'PARTIAL', 'NOT_WORKING', 'ERROR', 'NOT_TESTED']);
const integrationEnum = z.enum([
  'FRONTEND_ONLY',
  'BACKEND_ONLY',
  'DATABASE_CONNECTED',
  'API_CONNECTED',
  'FULL',
  'BROKEN',
  'UNVERIFIED',
]);
const testingEnum = z.enum([
  'UNIT_PASSED',
  'INTEGRATION_PASSED',
  'E2E_PASSED',
  'SECURITY_PASSED',
  'UAT_PASSED',
  'NOT_TESTED',
  'FAILED',
]);
const priorityEnum = z.enum(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']);

const patchItemSchema = z.object({
  tenantId: z.string().min(1).max(120).optional(),
  isChecked: z.boolean().optional(),
  priority: priorityEnum.optional(),
  availabilityStatus: availabilityEnum.optional(),
  activationStatus: activationEnum.optional(),
  functionalityStatus: functionalityEnum.optional(),
  integrationStatus: integrationEnum.optional(),
  testingStatus: testingEnum.optional(),
  frontendConnected: z.boolean().optional(),
  backendConnected: z.boolean().optional(),
  databaseConnected: z.boolean().optional(),
  apiConnected: z.boolean().optional(),
  progressPct: z.number().min(0).max(100).optional(),
  checkResultSummary: z.string().max(1500).optional(),
  errorFound: z.string().max(1500).optional(),
  evidenceSummary: z.string().max(2000).optional(),
  remediationNotes: z.string().max(3000).optional(),
  targetDate: z.string().max(30).nullable().optional(),
  ownerName: z.string().max(150).optional(),
  note: z.string().max(500).optional(),
});

const bulkUpdateSchema = z.object({
  tenantId: z.string().min(1).max(120).optional(),
  targetType: z.enum(['MODULE', 'SUBMODULE']),
  ids: z.array(z.string().min(1).max(120)).min(1).max(200),
  isChecked: z.boolean().optional(),
  priority: priorityEnum.optional(),
  availabilityStatus: availabilityEnum.optional(),
  activationStatus: activationEnum.optional(),
  functionalityStatus: functionalityEnum.optional(),
  integrationStatus: integrationEnum.optional(),
  testingStatus: testingEnum.optional(),
  remediationNotes: z.string().max(1000).optional(),
  targetDate: z.string().max(30).nullable().optional(),
  note: z.string().max(500).optional(),
});

const evidenceUploadSchema = z.object({
  tenantId: z.string().min(1).max(120).optional(),
  evidenceType: z.enum(['STATIC_SCAN', 'HTTP_PROBE', 'DB_INSPECT', 'CALC_TEST', 'UPLOAD', 'NOTE', 'SCREENSHOT']).default('NOTE'),
  title: z.string().min(2).max(200),
  contentText: z.string().max(10000).default(''),
  fileName: z.string().max(200).optional(),
  mimeType: z.string().max(100).optional(),
  attachmentBase64: z.string().max(2_800_000).optional(), // ~2MB binary cap
  sourceRef: z.string().max(400).optional(),
});

const runAuditSchema = z.object({
  tenantId: z.string().min(1).max(120).optional(),
  moduleId: z.string().min(1).max(120).optional(),
  enableLiveProbe: z.boolean().optional(),
});

const createFindingSchema = z.object({
  tenantId: z.string().min(1).max(120).optional(),
  title: z.string().min(3).max(240),
  moduleId: z.string().max(120).nullable().optional(),
  moduleName: z.string().max(160).default(''),
  submoduleId: z.string().max(120).nullable().optional(),
  submoduleName: z.string().max(160).default(''),
  riskLevel: priorityEnum,
  category: z.string().min(2).max(60).default('MANUAL_AUDIT'),
  description: z.string().min(3).max(3000),
  evidenceText: z.string().max(3000).default(''),
  impact: z.string().max(1500).default(''),
  recommendation: z.string().max(1500).default(''),
  picUser: z.string().max(140).default(''),
  targetDate: z.string().max(30).nullable().optional(),
});

const patchFindingSchema = z.object({
  tenantId: z.string().min(1).max(120).optional(),
  title: z.string().min(3).max(240).optional(),
  riskLevel: priorityEnum.optional(),
  description: z.string().max(3000).optional(),
  evidenceText: z.string().max(3000).optional(),
  impact: z.string().max(1500).optional(),
  recommendation: z.string().max(1500).optional(),
  picUser: z.string().max(140).optional(),
  targetDate: z.string().max(30).nullable().optional(),
  remediationStatus: z.enum(['OPEN', 'MARKED_FOR_CORRECTION', 'IN_PROGRESS', 'VERIFIED', 'CLOSED']).optional(),
  reauditResult: z.string().max(1500).optional(),
});

const findingActionSchema = z.object({
  tenantId: z.string().min(1).max(120).optional(),
  action: z.enum(['audit_again', 'mark_correction', 'assign', 'verify_fix', 'close']),
  picUser: z.string().max(140).optional(),
  picEmail: z.string().max(180).optional(),
  targetDate: z.string().max(30).nullable().optional(),
  note: z.string().max(1500).optional(),
});

const configSchema = z.object({
  tenantId: z.string().min(1).max(120).optional(),
  numericTolerance: z.number().min(0.000001).max(1000).optional(),
  enableLiveHttpProbe: z.boolean().optional(),
  probeTimeoutMs: z.number().int().min(300).max(5000).optional(),
  minAvailabilityForReady: z.number().min(0).max(100).optional(),
  minFunctionalityForReady: z.number().min(0).max(100).optional(),
  minIntegrationForReady: z.number().min(0).max(100).optional(),
  minTestingForReady: z.number().min(0).max(100).optional(),
  minSecurityForReady: z.number().min(0).max(100).optional(),
  minFinancialForReady: z.number().min(0).max(100).optional(),
  requireZeroCriticalFindings: z.boolean().optional(),
  requireZeroHighFindings: z.boolean().optional(),
  appVersion: z.string().min(1).max(60).optional(),
  organizationLabel: z.string().min(1).max(160).optional(),
});

const catalogImportSchema = z.object({
  tenantId: z.string().min(1).max(120).optional(),
  catalogVersion: z.string().min(1).max(80).default('custom-imported'),
  phases: z
    .array(
      z.object({
        phaseNumber: z.number().int().min(1).max(50),
        code: z.string().min(1).max(20).optional(),
        name: z.string().min(2).max(200),
        description: z.string().max(1000).optional(),
        modules: z.array(
          z.object({
            moduleNumber: z.number().int().min(1).max(500),
            code: z.string().min(1).max(20).optional(),
            name: z.string().min(2).max(200),
            description: z.string().max(2000).optional(),
            submodules: z.array(
              z.object({
                order: z.number().int().min(1).max(500),
                code: z.string().min(1).max(30).optional(),
                groupName: z.string().max(120).optional(),
                name: z.string().min(1).max(240),
              })
            ),
          })
        ),
      })
    )
    .min(1)
    .max(50),
});

const ROLE_RANK: Record<string, number> = {
  SUPER_ADMIN: 100,
  GROUP_ADMIN: 90,
  GROUP_CFO: 85,
  FINANCIAL_CONTROLLER: 80,
  AUDITOR: 78,
  RISK_MANAGER: 75,
  COMPANY_CFO: 70,
  FINANCE_DIRECTOR: 65,
  TREASURY_MANAGER: 60,
  FINANCE_MANAGER: 55,
  BUDGET_ANALYST: 45,
  ACCOUNTANT: 40,
  AP_OFFICER: 35,
  AR_OFFICER: 35,
  EXECUTIVE_VIEWER: 10,
};

function resolveContext(req: AuthedRequest, explicitTenantId?: string) {
  const user = req.user;
  if (!user) return null;
  let tenantId: string | null = null;
  if (explicitTenantId) {
    if (user.isSuperAdmin || user.memberships.some((m) => m.tenantId === explicitTenantId)) {
      tenantId = explicitTenantId;
    } else {
      return null;
    }
  } else {
    tenantId = user.memberships[0]?.tenantId ?? null;
  }
  if (!tenantId) return null;

  let role = 'EXECUTIVE_VIEWER';
  if (user.isSuperAdmin) {
    role = 'SUPER_ADMIN';
  } else {
    const matching = user.memberships.filter((m) => m.tenantId === tenantId);
    matching.sort((a, b) => (ROLE_RANK[b.roleCode] ?? 0) - (ROLE_RANK[a.roleCode] ?? 0));
    role = matching[0]?.roleCode ?? 'EXECUTIVE_VIEWER';
  }

  return {
    tenantId,
    actorId: user.id,
    actorName: user.fullName || user.email || 'Auditor',
    role,
    perms: resolveAuditPermissions(role),
    correlationId: req.correlationId ?? null,
  };
}

function safeParseJsonArray(raw: unknown): string[] {
  try {
    const parsed = JSON.parse(String(raw ?? '[]'));
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function mapModuleRow(r: Record<string, unknown>, phaseMap: Map<number, string>): AuditModuleRecord {
  return {
    id: String(r.id),
    tenantId: String(r.tenant_id),
    phaseId: String(r.phase_id),
    phaseNumber: Number(r.phase_number),
    phaseName: phaseMap.get(Number(r.phase_number)) ?? `Phase ${r.phase_number}`,
    moduleNumber: Number(r.module_number),
    code: String(r.code),
    name: String(r.name),
    description: String(r.description ?? ''),
    priority: String(r.priority) as AuditModuleRecord['priority'],
    isChecked: Number(r.is_checked) === 1,
    availabilityStatus: String(r.availability_status) as AuditModuleRecord['availabilityStatus'],
    activationStatus: String(r.activation_status) as AuditModuleRecord['activationStatus'],
    functionalityStatus: String(r.functionality_status) as AuditModuleRecord['functionalityStatus'],
    integrationStatus: String(r.integration_status) as AuditModuleRecord['integrationStatus'],
    testingStatus: String(r.testing_status) as AuditModuleRecord['testingStatus'],
    frontendConnected: Number(r.frontend_connected) === 1,
    backendConnected: Number(r.backend_connected) === 1,
    databaseConnected: Number(r.database_connected) === 1,
    apiConnected: Number(r.api_connected) === 1,
    progressPct: Number(r.progress_pct ?? 0),
    frontendLocation: String(r.frontend_location ?? ''),
    routePath: String(r.route_path ?? ''),
    components: safeParseJsonArray(r.components_json),
    apiEndpoints: safeParseJsonArray(r.api_endpoints_json),
    dbTables: safeParseJsonArray(r.db_tables_json),
    migrations: safeParseJsonArray(r.migrations_json),
    dependencies: safeParseJsonArray(r.dependencies_json),
    requiredPermissions: safeParseJsonArray(r.required_permissions_json),
    checkResultSummary: String(r.check_result_summary ?? ''),
    errorFound: String(r.error_found ?? ''),
    evidenceSummary: String(r.evidence_summary ?? ''),
    remediationNotes: String(r.remediation_notes ?? ''),
    targetDate: r.target_date ? String(r.target_date) : null,
    finalStatus: String(r.final_status ?? 'UNVERIFIED'),
    ownerName: String(r.owner_name ?? ''),
    lastAuditedAt: r.last_audited_at ? String(r.last_audited_at) : null,
    lastAuditor: r.last_auditor ? String(r.last_auditor) : null,
  };
}

function mapSubmoduleRow(
  r: Record<string, unknown>,
  phaseMap: Map<number, string>,
  modNameMap: Map<string, string>
): AuditSubmoduleRecord {
  return {
    id: String(r.id),
    tenantId: String(r.tenant_id),
    phaseId: String(r.phase_id),
    moduleId: String(r.module_id),
    phaseNumber: Number(r.phase_number),
    phaseName: phaseMap.get(Number(r.phase_number)) ?? `Phase ${r.phase_number}`,
    moduleNumber: Number(r.module_number),
    moduleName: r.module_name ? String(r.module_name) : modNameMap.get(String(r.module_id)) ?? '',
    submoduleOrder: Number(r.submodule_order),
    code: String(r.code),
    groupName: String(r.group_name ?? ''),
    name: String(r.name),
    description: String(r.description ?? ''),
    priority: String(r.priority) as AuditSubmoduleRecord['priority'],
    isChecked: Number(r.is_checked) === 1,
    availabilityStatus: String(r.availability_status) as AuditSubmoduleRecord['availabilityStatus'],
    activationStatus: String(r.activation_status) as AuditSubmoduleRecord['activationStatus'],
    functionalityStatus: String(r.functionality_status) as AuditSubmoduleRecord['functionalityStatus'],
    integrationStatus: String(r.integration_status) as AuditSubmoduleRecord['integrationStatus'],
    testingStatus: String(r.testing_status) as AuditSubmoduleRecord['testingStatus'],
    frontendConnected: Number(r.frontend_connected) === 1,
    backendConnected: Number(r.backend_connected) === 1,
    databaseConnected: Number(r.database_connected) === 1,
    apiConnected: Number(r.api_connected) === 1,
    progressPct: Number(r.progress_pct ?? 0),
    frontendLocation: String(r.frontend_location ?? ''),
    routePath: String(r.route_path ?? ''),
    components: safeParseJsonArray(r.components_json),
    apiEndpoints: safeParseJsonArray(r.api_endpoints_json),
    dbTables: safeParseJsonArray(r.db_tables_json),
    migrations: safeParseJsonArray(r.migrations_json),
    dependencies: safeParseJsonArray(r.dependencies_json),
    requiredPermissions: safeParseJsonArray(r.required_permissions_json),
    checkResultSummary: String(r.check_result_summary ?? ''),
    errorFound: String(r.error_found ?? ''),
    evidenceSummary: String(r.evidence_summary ?? ''),
    remediationNotes: String(r.remediation_notes ?? ''),
    targetDate: r.target_date ? String(r.target_date) : null,
    finalStatus: String(r.final_status ?? 'UNVERIFIED'),
    lastAuditedAt: r.last_audited_at ? String(r.last_audited_at) : null,
    lastAuditor: r.last_auditor ? String(r.last_auditor) : null,
  };
}

function deriveLocalBaseUrl(req: AuthedRequest): string {
  const host = String(req.headers.host ?? '');
  if (/^(127\.0\.0\.1|localhost)(:\d+)?$/i.test(host)) {
    return `http://${host}`;
  }
  // When accessed through Cloud Run proxy, loopback server listens on PORT (default 3000)
  const port = Number(process.env.PORT || 3000);
  return `http://127.0.0.1:${port}`;
}

function sendForbidden(res: Response, message: string) {
  res.status(403).json({ code: 'FORBIDDEN', error: message });
}

export function createModuleAuditRoutes(db: DatabaseSync): Router {
  const router = Router();
  router.use('/module-audit', requireAuth(db));

  // 1. Audit Overview (12 KPIs, 8 progress bars, 7 scores, dual rates, phase completion, matrix)
  router.get('/module-audit/overview', (req: AuthedRequest, res) => {
    const ctx = resolveContext(req, typeof req.query.tenantId === 'string' ? req.query.tenantId : undefined);
    if (!ctx) return sendForbidden(res, 'Akses tenant tidak valid.');
    const payload = getOverviewSnapshot(db, ctx.tenantId, ctx.role);
    res.json(payload);
  });

  // 2. Master Checklist (supports view=hierarchy for Phase->Module(+lazy/filtered submodules) & view=submodules flat paginated)
  router.get('/module-audit/checklist', (req: AuthedRequest, res) => {
    const ctx = resolveContext(req, typeof req.query.tenantId === 'string' ? req.query.tenantId : undefined);
    if (!ctx) return sendForbidden(res, 'Akses tenant tidak valid.');
    ensureAuditCatalogSeeded(db, ctx.tenantId, ctx.actorId);

    const view = String(req.query.view ?? 'modules');
    const q = String(req.query.q ?? '').trim().toLowerCase();
    const phaseNumber = req.query.phase ? Number(req.query.phase) : null;
    const moduleIdFilter = typeof req.query.moduleId === 'string' && req.query.moduleId ? req.query.moduleId : null;
    const availability = typeof req.query.availability === 'string' && req.query.availability ? req.query.availability : null;
    const activation = typeof req.query.activation === 'string' && req.query.activation ? req.query.activation : null;
    const functionality = typeof req.query.functionality === 'string' && req.query.functionality ? req.query.functionality : null;
    const integration = typeof req.query.integration === 'string' && req.query.integration ? req.query.integration : null;
    const testing = typeof req.query.testing === 'string' && req.query.testing ? req.query.testing : null;
    const priority = typeof req.query.priority === 'string' && req.query.priority ? req.query.priority : null;
    const sortBy = String(req.query.sortBy ?? 'number');
    const sortDir = String(req.query.sortDir ?? 'asc').toLowerCase() === 'desc' ? 'DESC' : 'ASC';
    const page = Math.max(1, Number(req.query.page ?? 1));
    const pageSize = Math.min(200, Math.max(5, Number(req.query.pageSize ?? 50)));
    const offset = (page - 1) * pageSize;

    const phaseRows = db
      .prepare('SELECT id, phase_number, code, name, description FROM audit_phases WHERE tenant_id = ? ORDER BY sort_order ASC')
      .all(ctx.tenantId) as Array<Record<string, unknown>>;
    const phaseMap = new Map<number, string>(phaseRows.map((p) => [Number(p.phase_number), String(p.name)]));

    if (view === 'submodules') {
      const clauses: string[] = ['s.tenant_id = ?'];
      const args: Array<string | number> = [ctx.tenantId];

      if (phaseNumber && Number.isFinite(phaseNumber)) {
        clauses.push('s.phase_number = ?');
        args.push(phaseNumber);
      }
      if (moduleIdFilter) {
        clauses.push('s.module_id = ?');
        args.push(moduleIdFilter);
      }
      if (availability) {
        clauses.push('s.availability_status = ?');
        args.push(availability);
      }
      if (activation) {
        clauses.push('s.activation_status = ?');
        args.push(activation);
      }
      if (functionality) {
        clauses.push('s.functionality_status = ?');
        args.push(functionality);
      }
      if (integration) {
        clauses.push('s.integration_status = ?');
        args.push(integration);
      }
      if (testing) {
        clauses.push('s.testing_status = ?');
        args.push(testing);
      }
      if (priority) {
        clauses.push('s.priority = ?');
        args.push(priority);
      }
      if (q) {
        clauses.push('(LOWER(s.name) LIKE ? OR LOWER(s.code) LIKE ? OR LOWER(m.name) LIKE ? OR LOWER(s.group_name) LIKE ?)');
        const pat = `%${q}%`;
        args.push(pat, pat, pat, pat);
      }

      const whereSql = clauses.join(' AND ');
      const orderSql =
        sortBy === 'name'
          ? `s.name ${sortDir}, s.module_number ASC, s.submodule_order ASC`
          : sortBy === 'progress'
            ? `s.progress_pct ${sortDir}, s.module_number ASC, s.submodule_order ASC`
            : `s.module_number ${sortDir}, s.submodule_order ${sortDir}`;

      const total = (
        db
          .prepare(`SELECT COUNT(*) as c FROM audit_submodules s JOIN audit_modules m ON m.id = s.module_id WHERE ${whereSql}`)
          .get(...args) as { c: number }
      ).c;

      const rows = db
        .prepare(`
          SELECT s.*, m.name as module_name
          FROM audit_submodules s
          JOIN audit_modules m ON m.id = s.module_id
          WHERE ${whereSql}
          ORDER BY ${orderSql}
          LIMIT ? OFFSET ?
        `)
        .all(...args, pageSize, offset) as Array<Record<string, unknown>>;

      const modNameMap = new Map<string, string>();
      return res.json({
        view: 'submodules',
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
        phases: phaseRows.map((p) => ({
          id: String(p.id),
          phaseNumber: Number(p.phase_number),
          code: String(p.code),
          name: String(p.name),
          description: String(p.description ?? ''),
        })),
        items: rows.map((r) => mapSubmoduleRow(r, phaseMap, modNameMap)),
      });
    }

    // Default: modules view with aggregate submodule counts (and optional includeSubmodules for single module/small batch)
    const clauses: string[] = ['m.tenant_id = ?'];
    const args: Array<string | number> = [ctx.tenantId];
    if (phaseNumber && Number.isFinite(phaseNumber)) {
      clauses.push('m.phase_number = ?');
      args.push(phaseNumber);
    }
    if (availability) {
      clauses.push('m.availability_status = ?');
      args.push(availability);
    }
    if (activation) {
      clauses.push('m.activation_status = ?');
      args.push(activation);
    }
    if (functionality) {
      clauses.push('m.functionality_status = ?');
      args.push(functionality);
    }
    if (integration) {
      clauses.push('m.integration_status = ?');
      args.push(integration);
    }
    if (testing) {
      clauses.push('m.testing_status = ?');
      args.push(testing);
    }
    if (priority) {
      clauses.push('m.priority = ?');
      args.push(priority);
    }
    if (q) {
      clauses.push(
        `(LOWER(m.name) LIKE ? OR LOWER(m.code) LIKE ? OR LOWER(m.description) LIKE ? OR EXISTS (SELECT 1 FROM audit_submodules s WHERE s.module_id = m.id AND LOWER(s.name) LIKE ?))`
      );
      const pat = `%${q}%`;
      args.push(pat, pat, pat, pat);
    }

    const whereSql = clauses.join(' AND ');
    const orderSql =
      sortBy === 'name'
        ? `m.name ${sortDir}`
        : sortBy === 'progress'
          ? `m.progress_pct ${sortDir}, m.module_number ASC`
          : `m.module_number ${sortDir}`;

    const total = (
      db.prepare(`SELECT COUNT(*) as c FROM audit_modules m WHERE ${whereSql}`).get(...args) as { c: number }
    ).c;

    const modRows = db
      .prepare(`SELECT m.* FROM audit_modules m WHERE ${whereSql} ORDER BY ${orderSql} LIMIT ? OFFSET ?`)
      .all(...args, pageSize, offset) as Array<Record<string, unknown>>;

    const aggRows = db
      .prepare(`
        SELECT module_id,
          COUNT(*) as total_subs,
          SUM(CASE WHEN availability_status = 'AVAILABLE' THEN 1 ELSE 0 END) as avail_subs,
          SUM(CASE WHEN availability_status = 'PARTIAL' THEN 1 ELSE 0 END) as partial_subs,
          SUM(CASE WHEN functionality_status = 'NORMAL' THEN 1 ELSE 0 END) as normal_subs,
          SUM(CASE WHEN testing_status NOT IN ('NOT_TESTED', 'FAILED') THEN 1 ELSE 0 END) as tested_subs
        FROM audit_submodules WHERE tenant_id = ? GROUP BY module_id
      `)
      .all(ctx.tenantId) as Array<Record<string, unknown>>;

    const aggMap = new Map<string, Record<string, number>>();
    for (const a of aggRows) {
      aggMap.set(String(a.module_id), {
        total: Number(a.total_subs ?? 0),
        avail: Number(a.avail_subs ?? 0),
        partial: Number(a.partial_subs ?? 0),
        normal: Number(a.normal_subs ?? 0),
        tested: Number(a.tested_subs ?? 0),
      });
    }

    const items = modRows.map((mr) => {
      const mapped = mapModuleRow(mr, phaseMap);
      const agg = aggMap.get(mapped.id);
      mapped.submoduleCount = agg?.total ?? 0;
      mapped.submoduleAvailableCount = agg?.avail ?? 0;
      mapped.submodulePartialCount = agg?.partial ?? 0;
      mapped.submoduleNormalCount = agg?.normal ?? 0;
      mapped.submoduleTestedCount = agg?.tested ?? 0;
      return mapped;
    });

    res.json({
      view: 'modules',
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      phases: phaseRows.map((p) => ({
        id: String(p.id),
        phaseNumber: Number(p.phase_number),
        code: String(p.code),
        name: String(p.name),
        description: String(p.description ?? ''),
      })),
      items,
    });
  });

  // 3. Get submodules for a single expanded module
  router.get('/module-audit/modules/:moduleId/submodules', (req: AuthedRequest, res) => {
    const ctx = resolveContext(req, typeof req.query.tenantId === 'string' ? req.query.tenantId : undefined);
    if (!ctx) return sendForbidden(res, 'Akses tenant tidak valid.');
    const moduleId = String(req.params.moduleId);
    const mod = db
      .prepare('SELECT id, name, phase_number FROM audit_modules WHERE tenant_id = ? AND id = ?')
      .get(ctx.tenantId, moduleId) as { id: string; name: string; phase_number: number } | undefined;
    if (!mod) return res.status(404).json({ code: 'NOT_FOUND', error: 'Modul tidak ditemukan.' });

    const phaseRows = db
      .prepare('SELECT phase_number, name FROM audit_phases WHERE tenant_id = ?')
      .all(ctx.tenantId) as Array<{ phase_number: number; name: string }>;
    const phaseMap = new Map(phaseRows.map((p) => [p.phase_number, p.name]));
    const modMap = new Map([[mod.id, mod.name]]);

    const subs = db
      .prepare('SELECT * FROM audit_submodules WHERE tenant_id = ? AND module_id = ? ORDER BY submodule_order ASC')
      .all(ctx.tenantId, moduleId) as Array<Record<string, unknown>>;

    res.json({
      moduleId: mod.id,
      moduleName: mod.name,
      total: subs.length,
      items: subs.map((s) => mapSubmoduleRow(s, phaseMap, modMap)),
    });
  });

  // 4. Full 20-field Audit Detail (Module or Submodule) + evidence + findings + history
  router.get('/module-audit/items/:type/:id', (req: AuthedRequest, res) => {
    const ctx = resolveContext(req, typeof req.query.tenantId === 'string' ? req.query.tenantId : undefined);
    if (!ctx) return sendForbidden(res, 'Akses tenant tidak valid.');
    const rawType = String(req.params.type).toUpperCase();
    if (rawType !== 'MODULE' && rawType !== 'SUBMODULE') {
      return res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Tipe item harus MODULE atau SUBMODULE.' });
    }
    const id = String(req.params.id);

    const phaseRows = db
      .prepare('SELECT phase_number, name FROM audit_phases WHERE tenant_id = ?')
      .all(ctx.tenantId) as Array<{ phase_number: number; name: string }>;
    const phaseMap = new Map(phaseRows.map((p) => [p.phase_number, p.name]));

    let item: AuditModuleRecord | AuditSubmoduleRecord | null = null;
    if (rawType === 'MODULE') {
      const r = db
        .prepare('SELECT * FROM audit_modules WHERE tenant_id = ? AND id = ?')
        .get(ctx.tenantId, id) as Record<string, unknown> | undefined;
      if (!r) return res.status(404).json({ code: 'NOT_FOUND', error: 'Modul tidak ditemukan.' });
      item = mapModuleRow(r, phaseMap);
    } else {
      const r = db
        .prepare(`
          SELECT s.*, m.name as module_name FROM audit_submodules s
          JOIN audit_modules m ON m.id = s.module_id
          WHERE s.tenant_id = ? AND s.id = ?
        `)
        .get(ctx.tenantId, id) as Record<string, unknown> | undefined;
      if (!r) return res.status(404).json({ code: 'NOT_FOUND', error: 'Submodul tidak ditemukan.' });
      item = mapSubmoduleRow(r, phaseMap, new Map());
    }

    const evidenceRows = db
      .prepare(`
        SELECT id, tenant_id, target_type, target_id, run_id, evidence_type, title, content_text,
               file_name, mime_type, file_size_bytes,
               CASE WHEN attachment_base64 IS NOT NULL AND LENGTH(attachment_base64) > 0 THEN 1 ELSE 0 END as has_att,
               source_ref, redacted, created_at, created_by
        FROM audit_evidence
        WHERE tenant_id = ? AND target_type = ? AND target_id = ?
        ORDER BY created_at DESC LIMIT 30
      `)
      .all(ctx.tenantId, rawType, id) as Array<Record<string, unknown>>;

    const findings = db
      .prepare(
        rawType === 'MODULE'
          ? 'SELECT * FROM audit_findings WHERE tenant_id = ? AND module_id = ? ORDER BY created_at DESC LIMIT 25'
          : 'SELECT * FROM audit_findings WHERE tenant_id = ? AND submodule_id = ? ORDER BY created_at DESC LIMIT 25'
      )
      .all(ctx.tenantId, id) as Array<Record<string, unknown>>;

    const history = db
      .prepare(
        'SELECT * FROM audit_history WHERE tenant_id = ? AND entity_type = ? AND entity_id = ? ORDER BY created_at DESC LIMIT 30'
      )
      .all(ctx.tenantId, rawType, id) as Array<Record<string, unknown>>;

    res.json({
      targetType: rawType,
      item,
      evidence: evidenceRows.map((e) => ({
        id: String(e.id),
        tenantId: String(e.tenant_id),
        targetType: String(e.target_type),
        targetId: String(e.target_id),
        runId: e.run_id ? String(e.run_id) : null,
        evidenceType: String(e.evidence_type),
        title: String(e.title),
        contentText: String(e.content_text ?? ''),
        fileName: e.file_name ? String(e.file_name) : null,
        mimeType: e.mime_type ? String(e.mime_type) : null,
        fileSizeBytes: Number(e.file_size_bytes ?? 0),
        hasAttachment: Number(e.has_att) === 1,
        sourceRef: String(e.source_ref ?? ''),
        redacted: Number(e.redacted) === 1,
        createdAt: String(e.created_at),
        createdBy: e.created_by ? String(e.created_by) : null,
      })),
      findings: findings.map(mapFindingRow),
      history: history.map(mapHistoryRow),
    });
  });

  // 5. Update single Module or Submodule (writes immutable audit_history + redacts secrets)
  router.patch('/module-audit/items/:type/:id', (req: AuthedRequest, res) => {
    const parsed = patchItemSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ code: 'VALIDATION_ERROR', error: parsed.error.issues[0]?.message ?? 'Payload tidak valid.' });
    }
    const ctx = resolveContext(req, parsed.data.tenantId);
    if (!ctx) return sendForbidden(res, 'Akses tenant tidak valid.');
    if (!ctx.perms.canEditNotes) {
      return sendForbidden(res, 'Peran Viewer/Executive tidak memiliki izin mengubah status atau catatan audit.');
    }

    const rawType = String(req.params.type).toUpperCase();
    if (rawType !== 'MODULE' && rawType !== 'SUBMODULE') {
      return res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Tipe item harus MODULE atau SUBMODULE.' });
    }

    const statusChangeRequested =
      parsed.data.availabilityStatus !== undefined ||
      parsed.data.activationStatus !== undefined ||
      parsed.data.functionalityStatus !== undefined ||
      parsed.data.integrationStatus !== undefined ||
      parsed.data.testingStatus !== undefined ||
      parsed.data.isChecked !== undefined;
    if (statusChangeRequested && !ctx.perms.canRunAudit) {
      return sendForbidden(res, 'Hanya Auditor / Controller / Admin yang dapat mengubah status kelulusan audit.');
    }

    const table = rawType === 'MODULE' ? 'audit_modules' : 'audit_submodules';
    const id = String(req.params.id);
    const existing = db.prepare(`SELECT * FROM ${table} WHERE tenant_id = ? AND id = ?`).get(ctx.tenantId, id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) return res.status(404).json({ code: 'NOT_FOUND', error: 'Item tidak ditemukan.' });

    const d = parsed.data;
    const now = new Date().toISOString();
    const sets: string[] = ['updated_at = ?', 'updated_by = ?'];
    const vals: Array<string | number | null> = [now, ctx.actorId];

    const addField = (col: string, val: string | number | null) => {
      sets.push(`${col} = ?`);
      vals.push(val);
    };

    if (d.isChecked !== undefined) addField('is_checked', d.isChecked ? 1 : 0);
    if (d.priority !== undefined) addField('priority', d.priority);
    if (d.availabilityStatus !== undefined) addField('availability_status', d.availabilityStatus);
    if (d.activationStatus !== undefined) addField('activation_status', d.activationStatus);
    if (d.functionalityStatus !== undefined) addField('functionality_status', d.functionalityStatus);
    if (d.integrationStatus !== undefined) addField('integration_status', d.integrationStatus);
    if (d.testingStatus !== undefined) addField('testing_status', d.testingStatus);
    if (d.frontendConnected !== undefined) addField('frontend_connected', d.frontendConnected ? 1 : 0);
    if (d.backendConnected !== undefined) addField('backend_connected', d.backendConnected ? 1 : 0);
    if (d.databaseConnected !== undefined) addField('database_connected', d.databaseConnected ? 1 : 0);
    if (d.apiConnected !== undefined) addField('api_connected', d.apiConnected ? 1 : 0);
    if (d.progressPct !== undefined) addField('progress_pct', d.progressPct);
    if (d.checkResultSummary !== undefined) addField('check_result_summary', redactSecrets(d.checkResultSummary).text);
    if (d.errorFound !== undefined) addField('error_found', redactSecrets(d.errorFound).text);
    if (d.evidenceSummary !== undefined) addField('evidence_summary', redactSecrets(d.evidenceSummary).text);
    if (d.remediationNotes !== undefined) addField('remediation_notes', redactSecrets(d.remediationNotes).text);
    if (d.targetDate !== undefined) addField('target_date', d.targetDate);
    if (d.ownerName !== undefined && rawType === 'MODULE') addField('owner_name', d.ownerName);
    if (statusChangeRequested) {
      addField('last_audited_at', now);
      addField('last_auditor', ctx.actorName);
    }

    vals.push(ctx.tenantId, id);
    db.prepare(`UPDATE ${table} SET ${sets.join(', ')} WHERE tenant_id = ? AND id = ?`).run(...vals);

    const updated = db.prepare(`SELECT * FROM ${table} WHERE tenant_id = ? AND id = ?`).get(ctx.tenantId, id) as Record<
      string,
      unknown
    >;

    appendAuditHistory(db, {
      tenantId: ctx.tenantId,
      entityType: rawType,
      entityId: id,
      action: 'UPDATE_CHECKLIST_ITEM',
      actorId: ctx.actorId,
      actorName: ctx.actorName,
      actorRole: ctx.role,
      beforeObj: {
        isChecked: Number(existing.is_checked) === 1,
        availabilityStatus: existing.availability_status,
        activationStatus: existing.activation_status,
        functionalityStatus: existing.functionality_status,
        integrationStatus: existing.integration_status,
        testingStatus: existing.testing_status,
        priority: existing.priority,
      },
      afterObj: {
        isChecked: Number(updated.is_checked) === 1,
        availabilityStatus: updated.availability_status,
        activationStatus: updated.activation_status,
        functionalityStatus: updated.functionality_status,
        integrationStatus: updated.integration_status,
        testingStatus: updated.testing_status,
        priority: updated.priority,
      },
      note: d.note || `Pembaruan manual ${String(updated.code)} (${String(updated.name)})`,
      correlationId: ctx.correlationId,
    });

    res.json({ ok: true, id, targetType: rawType, updatedAt: now });
  });

  // 6. Bulk administrative checklist update
  router.post('/module-audit/checklist/bulk-update', (req: AuthedRequest, res) => {
    const parsed = bulkUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ code: 'VALIDATION_ERROR', error: parsed.error.issues[0]?.message ?? 'Payload bulk update tidak valid.' });
    }
    const ctx = resolveContext(req, parsed.data.tenantId);
    if (!ctx) return sendForbidden(res, 'Akses tenant tidak valid.');
    if (!ctx.perms.canRunAudit) {
      return sendForbidden(res, 'Peran Anda tidak diizinkan melakukan bulk update status audit.');
    }

    const d = parsed.data;
    const table = d.targetType === 'MODULE' ? 'audit_modules' : 'audit_submodules';
    const now = new Date().toISOString();
    const sets: string[] = ['updated_at = ?', 'updated_by = ?', 'last_audited_at = ?', 'last_auditor = ?'];
    const baseVals: Array<string | number | null> = [now, ctx.actorId, now, ctx.actorName];

    if (d.isChecked !== undefined) { sets.push('is_checked = ?'); baseVals.push(d.isChecked ? 1 : 0); }
    if (d.priority !== undefined) { sets.push('priority = ?'); baseVals.push(d.priority); }
    if (d.availabilityStatus !== undefined) { sets.push('availability_status = ?'); baseVals.push(d.availabilityStatus); }
    if (d.activationStatus !== undefined) { sets.push('activation_status = ?'); baseVals.push(d.activationStatus); }
    if (d.functionalityStatus !== undefined) { sets.push('functionality_status = ?'); baseVals.push(d.functionalityStatus); }
    if (d.integrationStatus !== undefined) { sets.push('integration_status = ?'); baseVals.push(d.integrationStatus); }
    if (d.testingStatus !== undefined) { sets.push('testing_status = ?'); baseVals.push(d.testingStatus); }
    if (d.remediationNotes !== undefined) { sets.push('remediation_notes = ?'); baseVals.push(redactSecrets(d.remediationNotes).text); }
    if (d.targetDate !== undefined) { sets.push('target_date = ?'); baseVals.push(d.targetDate); }

    const stmt = db.prepare(`UPDATE ${table} SET ${sets.join(', ')} WHERE tenant_id = ? AND id = ?`);
    let updatedCount = 0;
    db.exec('BEGIN');
    try {
      for (const id of d.ids) {
        const r = stmt.run(...baseVals, ctx.tenantId, id);
        updatedCount += Number(r.changes);
      }
      appendAuditHistory(db, {
        tenantId: ctx.tenantId,
        entityType: `BULK_${d.targetType}`,
        entityId: `${updatedCount}_items`,
        action: 'BULK_UPDATE_CHECKLIST',
        actorId: ctx.actorId,
        actorName: ctx.actorName,
        actorRole: ctx.role,
        afterObj: {
          idsCount: d.ids.length,
          updatedCount,
          priority: d.priority,
          isChecked: d.isChecked,
          availabilityStatus: d.availabilityStatus,
          activationStatus: d.activationStatus,
          functionalityStatus: d.functionalityStatus,
          integrationStatus: d.integrationStatus,
          testingStatus: d.testingStatus,
        },
        note: d.note || `Bulk update pada ${updatedCount} ${d.targetType.toLowerCase()}.`,
        correlationId: ctx.correlationId,
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.json({ ok: true, updatedCount });
  });

  // 7. Upload evidence or note (strict secret redaction + <= 2MB attachment)
  router.post('/module-audit/items/:type/:id/evidence', (req: AuthedRequest, res) => {
    const parsed = evidenceUploadSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ code: 'VALIDATION_ERROR', error: parsed.error.issues[0]?.message ?? 'Bukti tidak valid.' });
    }
    const ctx = resolveContext(req, parsed.data.tenantId);
    if (!ctx) return sendForbidden(res, 'Akses tenant tidak valid.');
    if (!ctx.perms.canEditNotes) {
      return sendForbidden(res, 'Viewer tidak dapat mengunggah bukti audit.');
    }

    const rawType = String(req.params.type).toUpperCase();
    if (!['MODULE', 'SUBMODULE', 'FINDING', 'RUN'].includes(rawType)) {
      return res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Tipe target bukti tidak valid.' });
    }
    const id = String(req.params.id);
    const d = parsed.data;
    const redTitle = redactSecrets(d.title);
    const redContent = redactSecrets(d.contentText);
    const redSource = redactSecrets(d.sourceRef ?? '');
    const wasRedacted = redTitle.redacted || redContent.redacted || redSource.redacted;

    const sizeBytes = d.attachmentBase64 ? Math.floor((d.attachmentBase64.length * 3) / 4) : 0;
    const evId = crypto.randomUUID();
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO audit_evidence (
        id, tenant_id, target_type, target_id, evidence_type, title, content_text,
        file_name, mime_type, file_size_bytes, attachment_base64, source_ref, redacted,
        created_at, updated_at, created_by, updated_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      evId,
      ctx.tenantId,
      rawType,
      id,
      d.evidenceType,
      redTitle.text,
      redContent.text,
      d.fileName ?? null,
      d.mimeType ?? null,
      sizeBytes,
      d.attachmentBase64 ?? null,
      redSource.text,
      wasRedacted ? 1 : 0,
      now,
      now,
      ctx.actorId,
      ctx.actorId
    );

    appendAuditHistory(db, {
      tenantId: ctx.tenantId,
      entityType: rawType,
      entityId: id,
      action: 'ADD_EVIDENCE',
      actorId: ctx.actorId,
      actorName: ctx.actorName,
      actorRole: ctx.role,
      afterObj: { evidenceId: evId, title: redTitle.text, evidenceType: d.evidenceType, redacted: wasRedacted },
      note: wasRedacted ? 'Bukti ditambahkan (kredensial/secret otomatis disensor).' : `Bukti "${redTitle.text}" ditambahkan.`,
      correlationId: ctx.correlationId,
    });

    res.status(201).json({
      id: evId,
      title: redTitle.text,
      contentText: redContent.text,
      redacted: wasRedacted,
      createdAt: now,
    });
  });

  // 8. Run Full System Audit (or single-module re-audit)
  router.post('/module-audit/run-full-audit', async (req: AuthedRequest, res) => {
    const parsed = runAuditSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Parameter run audit tidak valid.' });
    }
    const ctx = resolveContext(req, parsed.data.tenantId);
    if (!ctx) return sendForbidden(res, 'Akses tenant tidak valid.');
    if (!ctx.perms.canRunAudit) {
      return sendForbidden(res, 'Hanya Auditor / Controller / Admin yang dapat menjalankan system audit.');
    }

    try {
      const shouldProbe = parsed.data.enableLiveProbe !== false;
      const run = await runFullOrModuleSystemAudit(db, {
        tenantId: ctx.tenantId,
        actorId: ctx.actorId,
        actorName: ctx.actorName,
        actorRole: ctx.role,
        scopeModuleId: parsed.data.moduleId ?? null,
        baseUrl: shouldProbe ? deriveLocalBaseUrl(req) : '',
        authHeader: typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined,
        correlationId: ctx.correlationId,
      });
      res.status(201).json({ run });
    } catch (err) {
      res.status(500).json({
        code: 'AUDIT_RUN_ERROR',
        error: err instanceof Error ? err.message : 'Gagal menjalankan system audit.',
      });
    }
  });

  // 9. Poll Audit Run Status
  router.get('/module-audit/runs/:runId/status', (req: AuthedRequest, res) => {
    const ctx = resolveContext(req, typeof req.query.tenantId === 'string' ? req.query.tenantId : undefined);
    if (!ctx) return sendForbidden(res, 'Akses tenant tidak valid.');
    const row = db
      .prepare('SELECT * FROM audit_test_runs WHERE tenant_id = ? AND id = ?')
      .get(ctx.tenantId, String(req.params.runId)) as Record<string, unknown> | undefined;
    if (!row) return res.status(404).json({ code: 'NOT_FOUND', error: 'Run audit tidak ditemukan.' });
    res.json({ run: mapRunRow(row) });
  });

  // 10. Financial Calculation Audit (34 formulas)
  router.get('/module-audit/financial-audit', (req: AuthedRequest, res) => {
    const ctx = resolveContext(req, typeof req.query.tenantId === 'string' ? req.query.tenantId : undefined);
    if (!ctx) return sendForbidden(res, 'Akses tenant tidak valid.');
    ensureAuditCatalogSeeded(db, ctx.tenantId, ctx.actorId);
    const rows = db
      .prepare(`SELECT * FROM audit_test_cases WHERE tenant_id = ? AND category = 'FINANCIAL_CALC' ORDER BY code ASC`)
      .all(ctx.tenantId) as Array<Record<string, unknown>>;
    const items = rows.map((r) => ({
      id: String(r.id),
      tenantId: String(r.tenant_id),
      code: String(r.code),
      category: String(r.category),
      formulaName: String(r.formula_name),
      moduleNumber: Number(r.module_number),
      engineFunction: String(r.engine_function ?? ''),
      description: String(r.description ?? ''),
      inputJson: safeJsonObj(r.input_json),
      expectedOutputJson: safeJsonObj(r.expected_output_json),
      tolerance: Number(r.tolerance ?? 0.01),
      actualOutputJson: safeJsonObj(r.actual_output_json),
      diffDetail: String(r.diff_detail ?? ''),
      status: String(r.status),
      lastRunId: r.last_run_id ? String(r.last_run_id) : null,
      lastRunAt: r.last_run_at ? String(r.last_run_at) : null,
      durationMs: Number(r.duration_ms ?? 0),
    }));
    const passed = items.filter((i) => i.status === 'PASSED').length;
    const failed = items.filter((i) => i.status === 'FAILED').length;
    const notAvailable = items.filter((i) => i.status === 'NOT_AVAILABLE').length;
    const notTested = items.filter((i) => i.status === 'NOT_TESTED').length;
    const error = items.filter((i) => i.status === 'ERROR').length;
    res.json({
      summary: {
        total: items.length,
        passed,
        failed,
        notAvailable,
        notTested,
        error,
        scorePct: items.length > 0 ? Number(((passed / items.length) * 100).toFixed(2)) : 0,
      },
      items,
    });
  });

  router.post('/module-audit/financial-audit/run', (req: AuthedRequest, res) => {
    const ctx = resolveContext(req, typeof req.body?.tenantId === 'string' ? req.body.tenantId : undefined);
    if (!ctx) return sendForbidden(res, 'Akses tenant tidak valid.');
    if (!ctx.perms.canRunAudit) {
      return sendForbidden(res, 'Hanya Auditor / Controller / Admin yang dapat menjalankan pengujian formula.');
    }
    ensureAuditCatalogSeeded(db, ctx.tenantId, ctx.actorId);
    const cfg = db
      .prepare(`SELECT numeric_tolerance FROM audit_configurations WHERE tenant_id = ? AND config_key = 'DEFAULT'`)
      .get(ctx.tenantId) as { numeric_tolerance?: number } | undefined;
    const batch = executeFinancialCalculationAudit(db, ctx.tenantId, null, ctx.actorId, cfg?.numeric_tolerance);
    appendAuditHistory(db, {
      tenantId: ctx.tenantId,
      entityType: 'FINANCIAL_AUDIT',
      entityId: '34_formulas',
      action: 'RUN_FINANCIAL_CALC_AUDIT',
      actorId: ctx.actorId,
      actorName: ctx.actorName,
      actorRole: ctx.role,
      afterObj: { total: batch.total, passed: batch.passed, failed: batch.failed, scorePct: batch.scorePct },
      note: `Pengujian 34 formula keuangan selesai: ${batch.passed}/${batch.total} lulus (${batch.scorePct}%).`,
      correlationId: ctx.correlationId,
    });
    res.json(batch);
  });

  // 11. Integration Audit & Dependency Graph
  router.get('/module-audit/integration-audit', (req: AuthedRequest, res) => {
    const ctx = resolveContext(req, typeof req.query.tenantId === 'string' ? req.query.tenantId : undefined);
    if (!ctx) return sendForbidden(res, 'Akses tenant tidak valid.');
    ensureAuditCatalogSeeded(db, ctx.tenantId, ctx.actorId);
    const rows = db
      .prepare('SELECT * FROM audit_dependencies WHERE tenant_id = ? ORDER BY code ASC')
      .all(ctx.tenantId) as Array<Record<string, unknown>>;
    const items = rows.map((r) => ({
      id: String(r.id),
      tenantId: String(r.tenant_id),
      code: String(r.code),
      sourceModuleNumber: Number(r.source_module_number),
      sourceModuleName: String(r.source_module_name),
      targetModuleNumber: Number(r.target_module_number),
      targetModuleName: String(r.target_module_name),
      dataFlowLabel: String(r.data_flow_label),
      flowType: String(r.flow_type),
      status: String(r.status),
      evidenceText: String(r.evidence_text ?? ''),
      apiVerified: Number(r.api_verified) === 1,
      dbVerified: Number(r.db_verified) === 1,
      logicVerified: Number(r.logic_verified) === 1,
      lastCheckedAt: r.last_checked_at ? String(r.last_checked_at) : null,
    }));
    res.json({
      summary: {
        total: items.length,
        connected: items.filter((i) => i.status === 'CONNECTED').length,
        partiallyConnected: items.filter((i) => i.status === 'PARTIALLY_CONNECTED').length,
        disconnected: items.filter((i) => i.status === 'DISCONNECTED').length,
        notVerified: items.filter((i) => i.status === 'NOT_VERIFIED').length,
      },
      items,
    });
  });

  // 12. Database Audit (SQLite + Supabase RLS parity)
  router.get('/module-audit/database-audit', (req: AuthedRequest, res) => {
    const ctx = resolveContext(req, typeof req.query.tenantId === 'string' ? req.query.tenantId : undefined);
    if (!ctx) return sendForbidden(res, 'Akses tenant tidak valid.');
    ensureAuditCatalogSeeded(db, ctx.tenantId, ctx.actorId);
    res.json(getDatabaseAuditSnapshot(db));
  });

  // 13. Security & Permission Audit
  router.get('/module-audit/security-audit', (req: AuthedRequest, res) => {
    const ctx = resolveContext(req, typeof req.query.tenantId === 'string' ? req.query.tenantId : undefined);
    if (!ctx) return sendForbidden(res, 'Akses tenant tidak valid.');
    ensureAuditCatalogSeeded(db, ctx.tenantId, ctx.actorId);
    res.json(getSecurityAuditSnapshot(db));
  });

  // 14. Testing & Validation summary (runs + repository Vitest suites)
  router.get('/module-audit/testing', (req: AuthedRequest, res) => {
    const ctx = resolveContext(req, typeof req.query.tenantId === 'string' ? req.query.tenantId : undefined);
    if (!ctx) return sendForbidden(res, 'Akses tenant tidak valid.');
    ensureAuditCatalogSeeded(db, ctx.tenantId, ctx.actorId);

    const runRows = db
      .prepare('SELECT * FROM audit_test_runs WHERE tenant_id = ? ORDER BY started_at DESC LIMIT 25')
      .all(ctx.tenantId) as Array<Record<string, unknown>>;

    const testsDir = path.resolve(process.cwd(), 'src/tests');
    const testSuites = fs.existsSync(testsDir)
      ? fs
          .readdirSync(testsDir)
          .filter((f) => f.endsWith('.test.ts') || f.endsWith('.test.tsx'))
          .sort()
          .map((file) => {
            const content = fs.readFileSync(path.join(testsDir, file), 'utf8');
            const caseCount = (content.match(/\b(it|test)\s*\(/g) || []).length;
            const kind = /security|pin|session/i.test(file)
              ? 'Security'
              : /e2e/i.test(file)
                ? 'E2E'
                : /integration|comprehensive|complete|dataInput/i.test(file)
                  ? 'Integration'
                  : /visual/i.test(file)
                    ? 'Dashboard'
                    : 'Unit';
            return { file, caseCount, kind, sizeBytes: content.length };
          })
      : [];

    const modTestCounts = db
      .prepare(`SELECT testing_status, COUNT(*) as c FROM audit_modules WHERE tenant_id = ? GROUP BY testing_status`)
      .all(ctx.tenantId) as Array<{ testing_status: string; c: number }>;

    res.json({
      runs: runRows.map(mapRunRow),
      testSuites,
      totalSuiteFiles: testSuites.length,
      totalStaticTestCases: testSuites.reduce((s, t) => s + t.caseCount, 0),
      moduleTestingBreakdown: modTestCounts,
    });
  });

  // 15. Immutable Audit History
  router.get('/module-audit/history', (req: AuthedRequest, res) => {
    const ctx = resolveContext(req, typeof req.query.tenantId === 'string' ? req.query.tenantId : undefined);
    if (!ctx) return sendForbidden(res, 'Akses tenant tidak valid.');
    const limit = Math.min(200, Math.max(10, Number(req.query.limit ?? 80)));
    const entityType = typeof req.query.entityType === 'string' && req.query.entityType ? req.query.entityType : null;
    const rows = entityType
      ? (db
          .prepare('SELECT * FROM audit_history WHERE tenant_id = ? AND entity_type = ? ORDER BY created_at DESC LIMIT ?')
          .all(ctx.tenantId, entityType, limit) as Array<Record<string, unknown>>)
      : (db
          .prepare('SELECT * FROM audit_history WHERE tenant_id = ? ORDER BY created_at DESC LIMIT ?')
          .all(ctx.tenantId, limit) as Array<Record<string, unknown>>);
    res.json({ items: rows.map(mapHistoryRow) });
  });

  // 16. Audit Findings & Remediation CRUD + Workflow Actions
  router.get('/module-audit/findings', (req: AuthedRequest, res) => {
    const ctx = resolveContext(req, typeof req.query.tenantId === 'string' ? req.query.tenantId : undefined);
    if (!ctx) return sendForbidden(res, 'Akses tenant tidak valid.');
    ensureAuditCatalogSeeded(db, ctx.tenantId, ctx.actorId);

    const clauses: string[] = ['tenant_id = ?'];
    const args: Array<string> = [ctx.tenantId];
    if (typeof req.query.riskLevel === 'string' && req.query.riskLevel) {
      clauses.push('risk_level = ?');
      args.push(req.query.riskLevel);
    }
    if (typeof req.query.status === 'string' && req.query.status) {
      clauses.push('remediation_status = ?');
      args.push(req.query.status);
    }
    if (typeof req.query.q === 'string' && req.query.q.trim()) {
      const pat = `%${req.query.q.trim().toLowerCase()}%`;
      clauses.push('(LOWER(title) LIKE ? OR LOWER(finding_code) LIKE ? OR LOWER(module_name) LIKE ? OR LOWER(description) LIKE ?)');
      args.push(pat, pat, pat, pat);
    }
    const rows = db
      .prepare(
        `SELECT * FROM audit_findings WHERE ${clauses.join(' AND ')}
         ORDER BY CASE risk_level WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END, created_at DESC`
      )
      .all(...args) as Array<Record<string, unknown>>;

    res.json({ items: rows.map(mapFindingRow), total: rows.length });
  });

  router.post('/module-audit/findings', (req: AuthedRequest, res) => {
    const parsed = createFindingSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ code: 'VALIDATION_ERROR', error: parsed.error.issues[0]?.message ?? 'Data temuan tidak valid.' });
    }
    const ctx = resolveContext(req, parsed.data.tenantId);
    if (!ctx) return sendForbidden(res, 'Akses tenant tidak valid.');
    if (!ctx.perms.canRunAudit) {
      return sendForbidden(res, 'Hanya Auditor / Controller / Admin yang dapat membuat temuan baru.');
    }

    const d = parsed.data;
    const id = crypto.randomUUID();
    const code = `FND-MAN-${Date.now().toString(36).toUpperCase()}`;
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO audit_findings (
        id, tenant_id, finding_code, title, module_id, module_name, submodule_id, submodule_name,
        risk_level, category, description, evidence_text, impact, recommendation,
        pic_user, target_date, remediation_status, is_auto_generated,
        created_at, updated_at, created_by, updated_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', 0, ?, ?, ?, ?)
    `).run(
      id,
      ctx.tenantId,
      code,
      redactSecrets(d.title).text,
      d.moduleId ?? null,
      d.moduleName,
      d.submoduleId ?? null,
      d.submoduleName,
      d.riskLevel,
      d.category,
      redactSecrets(d.description).text,
      redactSecrets(d.evidenceText).text,
      redactSecrets(d.impact).text,
      redactSecrets(d.recommendation).text,
      d.picUser,
      d.targetDate ?? null,
      now,
      now,
      ctx.actorId,
      ctx.actorId
    );

    appendAuditHistory(db, {
      tenantId: ctx.tenantId,
      entityType: 'FINDING',
      entityId: id,
      action: 'CREATE_FINDING',
      actorId: ctx.actorId,
      actorName: ctx.actorName,
      actorRole: ctx.role,
      afterObj: { findingCode: code, riskLevel: d.riskLevel, title: d.title },
      note: `Temuan manual ${code} dibuat.`,
      correlationId: ctx.correlationId,
    });

    const row = db.prepare('SELECT * FROM audit_findings WHERE id = ?').get(id) as Record<string, unknown>;
    res.status(201).json({ item: mapFindingRow(row) });
  });

  router.patch('/module-audit/findings/:id', (req: AuthedRequest, res) => {
    const parsed = patchFindingSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ code: 'VALIDATION_ERROR', error: parsed.error.issues[0]?.message ?? 'Payload tidak valid.' });
    }
    const ctx = resolveContext(req, parsed.data.tenantId);
    if (!ctx) return sendForbidden(res, 'Akses tenant tidak valid.');
    if (!ctx.perms.canEditNotes) {
      return sendForbidden(res, 'Viewer tidak dapat memperbarui temuan.');
    }

    const id = String(req.params.id);
    const existing = db
      .prepare('SELECT * FROM audit_findings WHERE tenant_id = ? AND id = ?')
      .get(ctx.tenantId, id) as Record<string, unknown> | undefined;
    if (!existing) return res.status(404).json({ code: 'NOT_FOUND', error: 'Temuan tidak ditemukan.' });

    const d = parsed.data;
    // Enforce rule: CANNOT close finding without prior verification!
    if (d.remediationStatus === 'CLOSED' && !existing.verified_at && existing.remediation_status !== 'VERIFIED') {
      return res.status(409).json({
        code: 'VERIFICATION_REQUIRED',
        error: 'Penutupan temuan ditolak: temuan wajib melalui Verify Fix / verifikasi ulang terlebih dahulu sebelum ditutup.',
      });
    }
    if ((d.remediationStatus === 'VERIFIED' || d.remediationStatus === 'CLOSED') && !ctx.perms.canVerifyCloseFindings) {
      return sendForbidden(res, 'Hanya Auditor / Controller / Admin yang dapat memverifikasi atau menutup temuan.');
    }

    const now = new Date().toISOString();
    const sets: string[] = ['updated_at = ?', 'updated_by = ?'];
    const vals: Array<string | null> = [now, ctx.actorId];
    const add = (col: string, val: string | null) => { sets.push(`${col} = ?`); vals.push(val); };

    if (d.title !== undefined) add('title', redactSecrets(d.title).text);
    if (d.riskLevel !== undefined) add('risk_level', d.riskLevel);
    if (d.description !== undefined) add('description', redactSecrets(d.description).text);
    if (d.evidenceText !== undefined) add('evidence_text', redactSecrets(d.evidenceText).text);
    if (d.impact !== undefined) add('impact', redactSecrets(d.impact).text);
    if (d.recommendation !== undefined) add('recommendation', redactSecrets(d.recommendation).text);
    if (d.picUser !== undefined) add('pic_user', d.picUser);
    if (d.targetDate !== undefined) add('target_date', d.targetDate);
    if (d.reauditResult !== undefined) add('reaudit_result', redactSecrets(d.reauditResult).text);
    if (d.remediationStatus !== undefined) {
      add('remediation_status', d.remediationStatus);
      if (d.remediationStatus === 'VERIFIED') {
        add('verified_at', now);
        add('verified_by', ctx.actorName);
      }
      if (d.remediationStatus === 'CLOSED') {
        add('closed_at', now);
        add('closed_by', ctx.actorName);
      }
    }

    vals.push(ctx.tenantId, id);
    db.prepare(`UPDATE audit_findings SET ${sets.join(', ')} WHERE tenant_id = ? AND id = ?`).run(...vals);

    const updated = db.prepare('SELECT * FROM audit_findings WHERE id = ?').get(id) as Record<string, unknown>;
    appendAuditHistory(db, {
      tenantId: ctx.tenantId,
      entityType: 'FINDING',
      entityId: id,
      action: 'UPDATE_FINDING',
      actorId: ctx.actorId,
      actorName: ctx.actorName,
      actorRole: ctx.role,
      beforeObj: { status: existing.remediation_status, pic: existing.pic_user },
      afterObj: { status: updated.remediation_status, pic: updated.pic_user },
      note: `Temuan ${String(existing.finding_code)} diperbarui.`,
      correlationId: ctx.correlationId,
    });

    res.json({ item: mapFindingRow(updated) });
  });

  // Action buttons: Audit Again, Mark for Correction, Assign Responsible User, Verify Fix, Close Finding
  router.post('/module-audit/findings/:id/action', async (req: AuthedRequest, res) => {
    const parsed = findingActionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Aksi temuan tidak valid.' });
    }
    const ctx = resolveContext(req, parsed.data.tenantId);
    if (!ctx) return sendForbidden(res, 'Akses tenant tidak valid.');

    const id = String(req.params.id);
    const existing = db
      .prepare('SELECT * FROM audit_findings WHERE tenant_id = ? AND id = ?')
      .get(ctx.tenantId, id) as Record<string, unknown> | undefined;
    if (!existing) return res.status(404).json({ code: 'NOT_FOUND', error: 'Temuan tidak ditemukan.' });

    const { action, picUser, picEmail, targetDate, note } = parsed.data;
    const cleanNote = redactSecrets(note ?? '').text;
    const now = new Date().toISOString();

    if (action === 'mark_correction') {
      if (!ctx.perms.canEditNotes) return sendForbidden(res, 'Viewer tidak dapat menandai perbaikan.');
      db.prepare(
        `UPDATE audit_findings SET remediation_status = 'MARKED_FOR_CORRECTION', reaudit_result = ?, updated_at = ?, updated_by = ? WHERE tenant_id = ? AND id = ?`
      ).run(cleanNote || 'Ditandai untuk perbaikan.', now, ctx.actorId, ctx.tenantId, id);
    } else if (action === 'assign') {
      if (!ctx.perms.canEditNotes) return sendForbidden(res, 'Viewer tidak dapat menetapkan PIC.');
      const assignee = (picUser ?? '').trim();
      if (!assignee) return res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Nama PIC wajib diisi.' });
      db.prepare(
        `UPDATE audit_findings SET pic_user = ?, target_date = COALESCE(?, target_date), remediation_status = CASE WHEN remediation_status = 'OPEN' THEN 'IN_PROGRESS' ELSE remediation_status END, updated_at = ?, updated_by = ? WHERE tenant_id = ? AND id = ?`
      ).run(assignee, targetDate ?? null, now, ctx.actorId, ctx.tenantId, id);
      db.prepare(`
        INSERT INTO audit_assignments (id, tenant_id, target_type, target_id, assignee_name, assignee_email, assigned_by, due_date, notes, status, created_at, updated_at, created_by, updated_by)
        VALUES (?, ?, 'FINDING', ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?)
      `).run(crypto.randomUUID(), ctx.tenantId, id, assignee, picEmail ?? '', ctx.actorName, targetDate ?? null, cleanNote, now, now, ctx.actorId, ctx.actorId);
    } else if (action === 'verify_fix') {
      if (!ctx.perms.canVerifyCloseFindings) {
        return sendForbidden(res, 'Hanya Auditor / Controller / Admin yang dapat memverifikasi perbaikan.');
      }
      db.prepare(
        `UPDATE audit_findings SET remediation_status = 'VERIFIED', verified_at = ?, verified_by = ?, reaudit_result = ?, updated_at = ?, updated_by = ? WHERE tenant_id = ? AND id = ?`
      ).run(now, ctx.actorName, cleanNote || `Perbaikan diverifikasi oleh ${ctx.actorName} pada ${now}.`, now, ctx.actorId, ctx.tenantId, id);
    } else if (action === 'close') {
      if (!ctx.perms.canVerifyCloseFindings) {
        return sendForbidden(res, 'Hanya Auditor / Controller / Admin yang dapat menutup temuan.');
      }
      if (!existing.verified_at && existing.remediation_status !== 'VERIFIED') {
        return res.status(409).json({
          code: 'VERIFICATION_REQUIRED',
          error: 'Penutupan temuan ditolak: jalankan Verify Fix terlebih dahulu sebelum Close Finding.',
        });
      }
      db.prepare(
        `UPDATE audit_findings SET remediation_status = 'CLOSED', closed_at = ?, closed_by = ?, reaudit_result = CASE WHEN ? <> '' THEN ? ELSE reaudit_result END, updated_at = ?, updated_by = ? WHERE tenant_id = ? AND id = ?`
      ).run(now, ctx.actorName, cleanNote, cleanNote, now, ctx.actorId, ctx.tenantId, id);
    } else if (action === 'audit_again') {
      if (!ctx.perms.canRunAudit) {
        return sendForbidden(res, 'Hanya Auditor / Controller / Admin yang dapat menjalankan audit ulang.');
      }
      const modId = existing.module_id ? String(existing.module_id) : null;
      const run = await runFullOrModuleSystemAudit(db, {
        tenantId: ctx.tenantId,
        actorId: ctx.actorId,
        actorName: ctx.actorName,
        actorRole: ctx.role,
        scopeModuleId: modId,
        baseUrl: deriveLocalBaseUrl(req),
        authHeader: typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined,
        correlationId: ctx.correlationId,
      });
      const msg = `Audit ulang dijalankan (run ${run.id.slice(0, 8)}, ${run.durationMs}ms) — status sistem: ${run.finalSystemStatus}.`;
      db.prepare(
        `UPDATE audit_findings SET reaudit_result = ?, updated_at = ?, updated_by = ? WHERE tenant_id = ? AND id = ?`
      ).run(msg, new Date().toISOString(), ctx.actorId, ctx.tenantId, id);
    }

    const updated = db.prepare('SELECT * FROM audit_findings WHERE id = ?').get(id) as Record<string, unknown>;
    appendAuditHistory(db, {
      tenantId: ctx.tenantId,
      entityType: 'FINDING',
      entityId: id,
      action: `FINDING_${action.toUpperCase()}`,
      actorId: ctx.actorId,
      actorName: ctx.actorName,
      actorRole: ctx.role,
      beforeObj: { status: existing.remediation_status, verifiedAt: existing.verified_at },
      afterObj: { status: updated.remediation_status, verifiedAt: updated.verified_at, closedAt: updated.closed_at },
      note: cleanNote || `Aksi ${action} pada ${String(existing.finding_code)}.`,
      correlationId: ctx.correlationId,
    });

    res.json({ item: mapFindingRow(updated) });
  });

  // 17. Audit Reports Export (ALL 13 report types in xlsx, csv, html/pdf)
  router.get('/module-audit/reports/export', async (req: AuthedRequest, res) => {
    const ctx = resolveContext(req, typeof req.query.tenantId === 'string' ? req.query.tenantId : undefined);
    if (!ctx) return sendForbidden(res, 'Akses tenant tidak valid.');
    ensureAuditCatalogSeeded(db, ctx.tenantId, ctx.actorId);

    const rawType = String(req.query.reportType ?? 'overall_completeness');
    const validTypes = new Set<string>(AUDIT_REPORT_CATALOG.map((c) => c.type));
    if (!validTypes.has(rawType)) {
      return res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Jenis laporan audit tidak dikenal.' });
    }
    const rawFormat = String(req.query.format ?? 'xlsx').toLowerCase();
    const format = rawFormat === 'csv' ? 'csv' : rawFormat === 'html' || rawFormat === 'pdf' ? 'html' : 'xlsx';

    const out = await generateAuditReportExport(db, {
      tenantId: ctx.tenantId,
      reportType: rawType as AuditReportType,
      format,
      auditorName: ctx.actorName,
    });

    res.setHeader('Content-Type', out.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${out.fileName}"`);
    res.send(out.buffer);
  });

  // 18. Configuration & Master Catalog Import
  router.get('/module-audit/config', (req: AuthedRequest, res) => {
    const ctx = resolveContext(req, typeof req.query.tenantId === 'string' ? req.query.tenantId : undefined);
    if (!ctx) return sendForbidden(res, 'Akses tenant tidak valid.');
    ensureAuditCatalogSeeded(db, ctx.tenantId, ctx.actorId);
    const row = db
      .prepare(`SELECT * FROM audit_configurations WHERE tenant_id = ? AND config_key = 'DEFAULT'`)
      .get(ctx.tenantId) as Record<string, unknown>;
    res.json({
      config: {
        id: String(row.id),
        tenantId: String(row.tenant_id),
        configKey: String(row.config_key),
        numericTolerance: Number(row.numeric_tolerance),
        enableLiveHttpProbe: Number(row.enable_live_http_probe) === 1,
        probeTimeoutMs: Number(row.probe_timeout_ms),
        minAvailabilityForReady: Number(row.min_availability_for_ready),
        minFunctionalityForReady: Number(row.min_functionality_for_ready),
        minIntegrationForReady: Number(row.min_integration_for_ready),
        minTestingForReady: Number(row.min_testing_for_ready),
        minSecurityForReady: Number(row.min_security_for_ready),
        minFinancialForReady: Number(row.min_financial_for_ready),
        requireZeroCriticalFindings: Number(row.require_zero_critical_findings) === 1,
        requireZeroHighFindings: Number(row.require_zero_high_findings) === 1,
        appVersion: String(row.app_version),
        organizationLabel: String(row.organization_label),
        catalogVersion: String(row.catalog_version),
        updatedAt: String(row.updated_at),
      },
    });
  });

  router.put('/module-audit/config', (req: AuthedRequest, res) => {
    const parsed = configSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ code: 'VALIDATION_ERROR', error: parsed.error.issues[0]?.message ?? 'Konfigurasi tidak valid.' });
    }
    const ctx = resolveContext(req, parsed.data.tenantId);
    if (!ctx) return sendForbidden(res, 'Akses tenant tidak valid.');
    if (!ctx.perms.canManageConfig) {
      return sendForbidden(res, 'Hanya Super Admin / Group Admin yang dapat mengubah konfigurasi audit.');
    }
    ensureAuditCatalogSeeded(db, ctx.tenantId, ctx.actorId);

    const d = parsed.data;
    const now = new Date().toISOString();
    const sets: string[] = ['updated_at = ?', 'updated_by = ?'];
    const vals: Array<string | number> = [now, ctx.actorId];
    const add = (col: string, val: string | number) => { sets.push(`${col} = ?`); vals.push(val); };

    if (d.numericTolerance !== undefined) add('numeric_tolerance', d.numericTolerance);
    if (d.enableLiveHttpProbe !== undefined) add('enable_live_http_probe', d.enableLiveHttpProbe ? 1 : 0);
    if (d.probeTimeoutMs !== undefined) add('probe_timeout_ms', d.probeTimeoutMs);
    if (d.minAvailabilityForReady !== undefined) add('min_availability_for_ready', d.minAvailabilityForReady);
    if (d.minFunctionalityForReady !== undefined) add('min_functionality_for_ready', d.minFunctionalityForReady);
    if (d.minIntegrationForReady !== undefined) add('min_integration_for_ready', d.minIntegrationForReady);
    if (d.minTestingForReady !== undefined) add('min_testing_for_ready', d.minTestingForReady);
    if (d.minSecurityForReady !== undefined) add('min_security_for_ready', d.minSecurityForReady);
    if (d.minFinancialForReady !== undefined) add('min_financial_for_ready', d.minFinancialForReady);
    if (d.requireZeroCriticalFindings !== undefined) add('require_zero_critical_findings', d.requireZeroCriticalFindings ? 1 : 0);
    if (d.requireZeroHighFindings !== undefined) add('require_zero_high_findings', d.requireZeroHighFindings ? 1 : 0);
    if (d.appVersion !== undefined) add('app_version', d.appVersion);
    if (d.organizationLabel !== undefined) add('organization_label', d.organizationLabel);

    vals.push(ctx.tenantId);
    db.prepare(`UPDATE audit_configurations SET ${sets.join(', ')} WHERE tenant_id = ? AND config_key = 'DEFAULT'`).run(...vals);

    appendAuditHistory(db, {
      tenantId: ctx.tenantId,
      entityType: 'CONFIGURATION',
      entityId: 'DEFAULT',
      action: 'UPDATE_CONFIG',
      actorId: ctx.actorId,
      actorName: ctx.actorName,
      actorRole: ctx.role,
      afterObj: d,
      note: 'Konfigurasi threshold & toleransi audit diperbarui.',
      correlationId: ctx.correlationId,
    });

    res.json({ ok: true, updatedAt: now });
  });

  router.post('/module-audit/catalog/import', (req: AuthedRequest, res) => {
    const parsed = catalogImportSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ code: 'VALIDATION_ERROR', error: parsed.error.issues[0]?.message ?? 'Format master catalog JSON tidak valid.' });
    }
    const ctx = resolveContext(req, parsed.data.tenantId);
    if (!ctx) return sendForbidden(res, 'Akses tenant tidak valid.');
    if (!ctx.perms.canManageConfig) {
      return sendForbidden(res, 'Hanya Super Admin / Group Admin yang dapat mengimpor master catalog.');
    }

    const normalized: MasterPhaseSpec[] = parsed.data.phases.map((p) => ({
      phaseNumber: p.phaseNumber,
      code: p.code || `P${p.phaseNumber}`,
      name: p.name,
      description: p.description || '',
      modules: p.modules.map((m) => ({
        moduleNumber: m.moduleNumber,
        code: m.code || `M${String(m.moduleNumber).padStart(2, '0')}`,
        name: m.name,
        description: m.description || '',
        submodules: m.submodules.map((s) => ({
          order: s.order,
          code: s.code || `M${String(m.moduleNumber).padStart(2, '0')}.${String(s.order).padStart(2, '0')}`,
          groupName: s.groupName || '',
          name: s.name,
        })),
      })),
    }));

    const result = ensureAuditCatalogSeeded(db, ctx.tenantId, ctx.actorId, normalized, parsed.data.catalogVersion);
    appendAuditHistory(db, {
      tenantId: ctx.tenantId,
      entityType: 'CATALOG',
      entityId: parsed.data.catalogVersion,
      action: 'IMPORT_MASTER_CATALOG',
      actorId: ctx.actorId,
      actorName: ctx.actorName,
      actorRole: ctx.role,
      afterObj: result,
      note: `Impor master catalog (${parsed.data.catalogVersion}): +${result.seededPhases} phase, +${result.seededModules} modul, +${result.seededSubmodules} submodul.`,
      correlationId: ctx.correlationId,
    });

    res.json({ ok: true, result });
  });

  return router;
}

function safeJsonObj(raw: unknown): Record<string, unknown> {
  try {
    const p = JSON.parse(String(raw ?? '{}'));
    return p && typeof p === 'object' ? (p as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function mapFindingRow(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    tenantId: String(r.tenant_id),
    runId: r.run_id ? String(r.run_id) : null,
    findingCode: String(r.finding_code),
    title: String(r.title),
    moduleId: r.module_id ? String(r.module_id) : null,
    moduleName: String(r.module_name ?? ''),
    submoduleId: r.submodule_id ? String(r.submodule_id) : null,
    submoduleName: String(r.submodule_name ?? ''),
    riskLevel: String(r.risk_level),
    category: String(r.category ?? 'GENERAL'),
    description: String(r.description ?? ''),
    evidenceText: String(r.evidence_text ?? ''),
    impact: String(r.impact ?? ''),
    recommendation: String(r.recommendation ?? ''),
    picUser: String(r.pic_user ?? ''),
    targetDate: r.target_date ? String(r.target_date) : null,
    remediationStatus: String(r.remediation_status),
    verifiedAt: r.verified_at ? String(r.verified_at) : null,
    verifiedBy: r.verified_by ? String(r.verified_by) : null,
    reauditResult: String(r.reaudit_result ?? ''),
    closedAt: r.closed_at ? String(r.closed_at) : null,
    closedBy: r.closed_by ? String(r.closed_by) : null,
    isAutoGenerated: Number(r.is_auto_generated) === 1,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapHistoryRow(r: Record<string, unknown>) {
  const parseMaybe = (v: unknown) => {
    if (!v) return null;
    try {
      return JSON.parse(String(v));
    } catch {
      return String(v);
    }
  };
  return {
    id: String(r.id),
    tenantId: String(r.tenant_id),
    entityType: String(r.entity_type),
    entityId: String(r.entity_id),
    action: String(r.action),
    actorId: r.actor_id ? String(r.actor_id) : null,
    actorName: String(r.actor_name ?? 'System'),
    actorRole: String(r.actor_role ?? 'SYSTEM'),
    beforeJson: parseMaybe(r.before_json),
    afterJson: parseMaybe(r.after_json),
    note: String(r.note ?? ''),
    correlationId: r.correlation_id ? String(r.correlation_id) : null,
    createdAt: String(r.created_at),
  };
}

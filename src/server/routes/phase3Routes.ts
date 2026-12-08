import crypto from 'crypto';
import { Router } from 'express';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { CurrencyCode } from '../../types/ctms';
import { recordAuditLog } from '../db/database';
import { AuthedRequest, checkTenantCompanyPermission, requireAuth } from '../security/auth';
import { syncOfficialWorldBankMacro } from '../services/macroFeedService';
import {
  configureExternalConnector,
  listConnectorSyncLogs,
  syncExternalConnector,
  testExternalConnector,
} from '../services/connectorAdapterService';
import {
  createDebtCovenant,
  createEnterpriseApprovalWorkflow,
  createIntercompanyTransaction,
  createRiskRegisterEntry,
  ensureDefaultConnectors,
  ensureDefaultEwsRules,
  ensureDefaultTranslationPolicies,
  loadRiskDashboard,
  previewOrCommitGenericImport,
  runEarlyWarningScan,
  runGroupConsolidation,
  transitionConsolidationRun,
  transitionEnterpriseApprovalWorkflow,
  transitionEwsAlert,
  updateRiskRegisterStatus,
} from '../services/phase3EnterpriseService';
import Decimal from 'decimal.js';
import { getGovernedFormulaRegistry } from '../../lib/financial-engine/registry';
import { listCoaMappingsWithAggregates, upsertCoaStatementMapping } from '../services/budgetForecastService';
import {
  createCommodityExposure,
  createCustomCommodity,
  listSensitivityAnalyses,
  loadCommodityOverview,
  recordCommodityPrice,
  runAndSaveFourDomainSensitivity,
} from '../services/commoditySensitivityService';
import {
  buildIntegratedExecutiveSummary,
  deriveIntegratedPhase4DriversForCompany,
  executeAndSaveStressTest,
  syncCalculationRegistryToDb,
} from '../services/phase3Phase4IntegrationService';
import { resolveScopeCompanyIds } from './coreRoutes';

const CURRENCIES = ['IDR', 'USD', 'SGD', 'EUR', 'JPY', 'CNY', 'AUD', 'GBP'] as const;
const decStr = z.string().refine((v) => {
  try {
    return new Decimal(v).isFinite();
  } catch {
    return false;
  }
}, 'Format angka desimal tidak valid');
const posDecStr = z.string().refine((v) => {
  try {
    const n = new Decimal(v);
    return n.isFinite() && n.greaterThanOrEqualTo(0);
  } catch {
    return false;
  }
}, 'Nilai desimal tidak boleh negatif');

export function createPhase3Routes(db: DatabaseSync): Router {
  const router = Router();

  // ======================== 1. RISK MANAGEMENT & COVENANTS ========================
  router.get('/phase3/risk/overview', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'risk', 'view');
    if (!scope) return;
    const currency = (req.query.currency ? String(req.query.currency) : 'IDR') as CurrencyCode;
    res.json(loadRiskDashboard(db, scope.tenantId, scope.companyIds, currency));
  });

  router.post('/phase3/risk/covenants', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      loanId: z.string().nullable().optional(),
      covenantName: z.string().min(3),
      metricCode: z.enum(['NET_DEBT_TO_EBITDA', 'DEBT_TO_EQUITY', 'DSCR', 'INTEREST_COVERAGE', 'CURRENT_RATIO']),
      operator: z.enum(['GTE', 'LTE']),
      thresholdDecimal: z.string().min(1),
      warningBufferPct: z.string().default('10.00'),
      definitionNotes: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Input debt covenant tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'risk', 'create')) {
      res.status(403).json({ error: 'Akses ditolak untuk menambah debt covenant.' });
      return;
    }
    const created = createDebtCovenant({ db, ...d });
    recordAuditLog(db, {
      tenantId: d.tenantId,
      companyId: d.companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'CREATE_DEBT_COVENANT',
      entity: 'debt_covenants',
      entityId: created.id,
      after: { covenantName: d.covenantName, metricCode: d.metricCode, threshold: d.thresholdDecimal },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.status(201).json(created);
  });

  router.post('/phase3/risk/register', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      riskCode: z.string().min(2),
      category: z.enum(['LIQUIDITY', 'FX', 'INTEREST_RATE', 'COUNTERPARTY', 'DEBT_COVENANT', 'MACRO', 'OPERATIONAL']),
      title: z.string().min(3),
      description: z.string().min(3),
      probabilityScore: z.number().int().min(1).max(5),
      impactScore: z.number().int().min(1).max(5),
      mitigationPlan: z.string().default(''),
      residualProbability: z.number().int().min(1).max(5),
      residualImpact: z.number().int().min(1).max(5),
      dueDate: z.string().nullable().optional(),
      evidenceReference: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Input Risk Register tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'risk', 'create')) {
      res.status(403).json({ error: 'Akses ditolak untuk menambah risiko.' });
      return;
    }
    try {
      const created = createRiskRegisterEntry({ db, ...d, ownerUserId: req.user!.id });
      recordAuditLog(db, {
        tenantId: d.tenantId,
        companyId: d.companyId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'CREATE_RISK_REGISTER',
        entity: 'financial_risk_register',
        entityId: created.id,
        after: { riskCode: d.riskCode, score: created.inherentRiskScore },
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.status(201).json(created);
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : 'Kode risiko sudah terdaftar.' });
    }
  });

  router.patch('/phase3/risk/register/:id/status', requireAuth(db), (req: AuthedRequest, res) => {
    const riskId = String(req.params.id);
    const row = db.prepare(`SELECT tenant_id, company_id FROM financial_risk_register WHERE id = ?`).get(riskId) as
      | { tenant_id: string; company_id: string }
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Item Risk Register tidak ditemukan.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, row.tenant_id, row.company_id, 'risk', 'update')) {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }
    const schema = z.object({
      newStatus: z.enum(['OPEN', 'MITIGATING', 'MONITORED', 'CLOSED']),
      mitigationPlan: z.string().optional(),
      notes: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Status review risiko tidak valid.' });
      return;
    }
    const updated = updateRiskRegisterStatus({
      db,
      riskId,
      tenantId: row.tenant_id,
      reviewerId: req.user!.id,
      newStatus: parsed.data.newStatus,
      mitigationPlan: parsed.data.mitigationPlan,
      notes: parsed.data.notes,
    });
    res.json(updated);
  });

  // ======================== 2. EARLY WARNING SYSTEM (EWS) ========================
  router.get('/phase3/ews/overview', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'risk', 'view');
    if (!scope) return;
    const rules = ensureDefaultEwsRules(db, scope.tenantId);
    const alerts = db
      .prepare(
        `SELECT * FROM early_warning_alerts WHERE tenant_id = ?
         ORDER BY CASE severity WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END, generated_at DESC`
      )
      .all(scope.tenantId) as Array<Record<string, unknown>>;
    res.json({ rules, alerts });
  });

  router.post('/phase3/ews/scan', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'risk', 'create');
    if (!scope) return;
    const currency = (req.body?.currencyCode ? String(req.body.currencyCode) : 'IDR') as CurrencyCode;
    const result = runEarlyWarningScan({
      db,
      tenantId: scope.tenantId,
      companyIds: scope.companyIds,
      reportingCurrency: currency,
    });
    recordAuditLog(db, {
      tenantId: scope.tenantId,
      companyId: scope.selectedCompanyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'RUN_EWS_SCAN',
      entity: 'early_warning_alerts',
      entityId: scope.tenantId,
      after: { created: result.createdCount, deduplicated: result.deduplicatedCount },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.json(result);
  });

  router.patch('/phase3/ews/rules/:id', requireAuth(db), (req: AuthedRequest, res) => {
    const ruleId = String(req.params.id);
    const rule = db.prepare(`SELECT tenant_id FROM early_warning_rules WHERE id = ?`).get(ruleId) as
      | { tenant_id: string }
      | undefined;
    if (!rule) {
      res.status(404).json({ error: 'Aturan EWS tidak ditemukan.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, rule.tenant_id, null, 'risk', 'update')) {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }
    const schema = z.object({
      thresholdDecimal: z.string().min(1),
      severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
      isEnabled: z.boolean(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Konfigurasi aturan EWS tidak valid.' });
      return;
    }
    db.prepare(
      `UPDATE early_warning_rules SET threshold_decimal = ?, severity = ?, is_enabled = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(parsed.data.thresholdDecimal, parsed.data.severity, parsed.data.isEnabled ? 1 : 0, ruleId);
    res.json({ id: ruleId, updated: true });
  });

  router.patch('/phase3/ews/alerts/:id', requireAuth(db), (req: AuthedRequest, res) => {
    const alertId = String(req.params.id);
    const alert = db.prepare(`SELECT tenant_id, company_id FROM early_warning_alerts WHERE id = ?`).get(alertId) as
      | { tenant_id: string; company_id: string | null }
      | undefined;
    if (!alert) {
      res.status(404).json({ error: 'Alert EWS tidak ditemukan.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, alert.tenant_id, alert.company_id, 'risk', 'update')) {
      res.status(403).json({ error: 'Akses ditolak untuk mengubah status alert EWS.' });
      return;
    }
    const schema = z.object({
      status: z.enum(['OPEN', 'ACKNOWLEDGED', 'IN_PROGRESS', 'RESOLVED', 'DISMISSED']),
      resolutionNote: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Status alert tidak valid.' });
      return;
    }
    const out = transitionEwsAlert({
      db,
      alertId,
      tenantId: alert.tenant_id,
      status: parsed.data.status,
      resolutionNote: parsed.data.resolutionNote,
      assignedTo: req.user!.id,
    });
    recordAuditLog(db, {
      tenantId: alert.tenant_id,
      companyId: alert.company_id,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'TRANSITION_EWS_ALERT',
      entity: 'early_warning_alerts',
      entityId: alertId,
      after: { status: parsed.data.status, note: parsed.data.resolutionNote },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.json(out);
  });

  // ======================== 3. ENTERPRISE APPROVAL WORKFLOW CENTER ========================
  router.get('/phase3/approvals', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'approval', 'view');
    if (!scope) return;
    const ph = scope.companyIds.map(() => '?').join(',');
    const workflows = db
      .prepare(
        `SELECT w.*, u.full_name as initiator_name
         FROM enterprise_approval_workflows w
         JOIN users u ON u.id = w.initiator_id
         WHERE w.tenant_id = ? AND w.company_id IN (${ph})
         ORDER BY w.updated_at DESC LIMIT 100`
      )
      .all(scope.tenantId, ...scope.companyIds) as Array<Record<string, unknown>>;

    const history = db
      .prepare(
        `SELECT h.*, u.full_name as actor_name
         FROM enterprise_approval_history h
         JOIN users u ON u.id = h.actor_id
         WHERE h.tenant_id = ?
         ORDER BY h.created_at DESC LIMIT 200`
      )
      .all(scope.tenantId) as Array<Record<string, unknown>>;

    res.json({ workflows, history });
  });

  router.post('/phase3/approvals', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      workflowType: z.enum([
        'BUDGET_APPROVAL',
        'FORECAST_APPROVAL',
        'SCENARIO_PUBLICATION',
        'PAYMENT_PROPOSAL',
        'TREASURY_PLACEMENT',
        'LOAN_APPROVAL',
        'JOURNAL_ADJUSTMENT',
        'MASTER_DATA',
        'PERIOD_LOCK',
        'REPORT_PUBLICATION',
        'RISK_MITIGATION',
      ]),
      title: z.string().min(3),
      relatedEntity: z.string().min(2),
      relatedRecordId: z.string().min(1),
      amountDecimal: z.string().default('0.00'),
      currencyCode: z.enum(['IDR', 'USD', 'SGD', 'EUR', 'JPY', 'CNY', 'AUD', 'GBP']).default('IDR'),
      requiredLevel: z.number().int().min(1).max(3).optional(),
      dueDate: z.string().nullable().optional(),
      evidenceRef: z.string().optional(),
      submitImmediately: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Input pengajuan workflow approval tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'approval', 'create')) {
      res.status(403).json({ error: 'Akses ditolak untuk mengajukan workflow persetujuan.' });
      return;
    }
    const created = createEnterpriseApprovalWorkflow({
      db,
      ...d,
      initiatorId: req.user!.id,
    });
    recordAuditLog(db, {
      tenantId: d.tenantId,
      companyId: d.companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'CREATE_APPROVAL_WORKFLOW',
      entity: 'enterprise_approval_workflows',
      entityId: created.id,
      after: { workflowType: d.workflowType, amount: d.amountDecimal, status: created.status },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.status(201).json(created);
  });

  router.post('/phase3/approvals/:id/transition', requireAuth(db), (req: AuthedRequest, res) => {
    const workflowId = String(req.params.id);
    const wf = db.prepare(`SELECT tenant_id, company_id FROM enterprise_approval_workflows WHERE id = ?`).get(workflowId) as
      | { tenant_id: string; company_id: string }
      | undefined;
    if (!wf) {
      res.status(404).json({ error: 'Workflow approval tidak ditemukan.' });
      return;
    }

    const schema = z.object({
      action: z.enum(['SUBMIT', 'START_REVIEW', 'APPROVE', 'REJECT', 'RETURN_FOR_REVISION', 'CANCEL', 'EXECUTE']),
      comment: z.string().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Aksi workflow approval tidak valid.' });
      return;
    }

    const reqAction = ['START_REVIEW', 'APPROVE', 'REJECT', 'RETURN_FOR_REVISION'].includes(parsed.data.action)
      ? 'approve'
      : 'create';
    if (!checkTenantCompanyPermission(req.user!, wf.tenant_id, wf.company_id, 'approval', reqAction)) {
      res.status(403).json({ error: 'Anda tidak memiliki wewenang untuk mengeksekusi langkah workflow ini.' });
      return;
    }

    const membership = req.user!.memberships.find(
      (m) => m.tenantId === wf.tenant_id && (m.companyId === wf.company_id || m.scope === 'GROUP' || req.user!.isSuperAdmin)
    );
    const limitDecimal = membership?.approvalLimitDecimal ?? '0.00';
    const roleCode = membership?.roleCode ?? 'EXECUTIVE_VIEWER';

    try {
      const result = transitionEnterpriseApprovalWorkflow({
        db,
        workflowId,
        tenantId: wf.tenant_id,
        action: parsed.data.action,
        actorId: req.user!.id,
        actorApprovalLimitDecimal: limitDecimal,
        actorRoleCode: roleCode,
        comment: parsed.data.comment,
      });
      recordAuditLog(db, {
        tenantId: wf.tenant_id,
        companyId: wf.company_id,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: `APPROVAL_${parsed.data.action}`,
        entity: 'enterprise_approval_workflows',
        entityId: workflowId,
        after: result,
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.json(result);
    } catch (err) {
      const code = (err as { statusCode?: number }).statusCode || 400;
      res.status(code).json({ error: err instanceof Error ? err.message : 'Gagal memproses approval.' });
    }
  });

  // ======================== 4. GROUP FINANCIAL CONSOLIDATION ========================
  router.get('/phase3/consolidation/overview', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'consolidation', 'view');
    if (!scope) return;
    const policies = ensureDefaultTranslationPolicies(db, scope.tenantId);
    const icTransactions = db
      .prepare(
        `SELECT ic.*, cf.name as from_company_name, ct.name as to_company_name
         FROM intercompany_transactions ic
         JOIN companies cf ON cf.id = ic.from_company_id
         JOIN companies ct ON ct.id = ic.to_company_id
         WHERE ic.tenant_id = ?
         ORDER BY ic.created_at DESC`
      )
      .all(scope.tenantId) as Array<Record<string, unknown>>;
    const runs = db
      .prepare(`SELECT * FROM consolidation_runs WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 20`)
      .all(scope.tenantId) as Array<Record<string, unknown>>;
    const eliminations = db
      .prepare(`SELECT * FROM elimination_entries WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 60`)
      .all(scope.tenantId) as Array<Record<string, unknown>>;
    res.json({ policies, icTransactions, runs, eliminations });
  });

  router.put('/phase3/consolidation/policies', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      accountClass: z.enum(['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE', 'CASH_FLOW']),
      rateType: z.enum(['CLOSING', 'AVERAGE', 'HISTORICAL']),
      notes: z.string().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Kebijakan translasi mata uang tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, null, 'consolidation', 'create')) {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }
    ensureDefaultTranslationPolicies(db, d.tenantId);
    db.prepare(
      `UPDATE currency_translation_policies SET rate_type = ?, notes = ? WHERE tenant_id = ? AND account_class = ?`
    ).run(d.rateType, d.notes, d.tenantId, d.accountClass);
    res.json({ updated: true });
  });

  router.post('/phase3/consolidation/intercompany', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      fromCompanyId: z.string().min(1),
      toCompanyId: z.string().min(1),
      periodCode: z.string().min(4),
      icType: z.enum(['RECEIVABLE', 'PAYABLE', 'LOAN', 'INTEREST', 'CASH_TRANSFER']),
      referenceNo: z.string().min(2),
      currencyCode: z.enum(['IDR', 'USD', 'SGD', 'EUR', 'JPY', 'CNY', 'AUD', 'GBP']),
      amountDecimal: z.string().min(1),
      counterpartyReportedDecimal: z.string().min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data transaksi intercompany tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, null, 'consolidation', 'create')) {
      res.status(403).json({ error: 'Akses ditolak untuk mencatat transaksi intercompany.' });
      return;
    }
    try {
      const created = createIntercompanyTransaction({ db, ...d, createdBy: req.user!.id });
      recordAuditLog(db, {
        tenantId: d.tenantId,
        companyId: d.fromCompanyId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'CREATE_INTERCOMPANY_TX',
        entity: 'intercompany_transactions',
        entityId: created.id,
        after: created,
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.status(201).json(created);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan transaksi intercompany.' });
    }
  });

  router.post('/phase3/consolidation/runs', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      groupId: z.string().min(1),
      periodCode: z.string().min(4),
      reportingCurrency: z.enum(['IDR', 'USD', 'SGD', 'EUR', 'JPY', 'CNY', 'AUD', 'GBP']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Parameter konsolidasi grup tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, null, 'consolidation', 'run')) {
      res.status(403).json({ error: 'Akses ditolak untuk menjalankan konsolidasi grup.' });
      return;
    }
    const result = runGroupConsolidation({ db, ...d, actorId: req.user!.id });
    recordAuditLog(db, {
      tenantId: d.tenantId,
      companyId: null,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'RUN_GROUP_CONSOLIDATION',
      entity: 'consolidation_runs',
      entityId: result.runId,
      after: { consolidatedCash: result.consolidatedCash, status: result.status },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.status(201).json(result);
  });

  router.post('/phase3/consolidation/runs/:id/transition', requireAuth(db), (req: AuthedRequest, res) => {
    const runId = String(req.params.id);
    const run = db.prepare(`SELECT tenant_id FROM consolidation_runs WHERE id = ?`).get(runId) as
      | { tenant_id: string }
      | undefined;
    if (!run) {
      res.status(404).json({ error: 'Run konsolidasi tidak ditemukan.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, run.tenant_id, null, 'consolidation', 'approve')) {
      res.status(403).json({ error: 'Hanya Group CFO / Controller yang dapat menyetujui atau mempublikasikan konsolidasi.' });
      return;
    }
    const schema = z.object({ action: z.enum(['APPROVE', 'PUBLISH']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Aksi transisi konsolidasi tidak valid.' });
      return;
    }
    try {
      const out = transitionConsolidationRun({
        db,
        runId,
        tenantId: run.tenant_id,
        action: parsed.data.action,
        actorId: req.user!.id,
      });
      res.json(out);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal memproses status konsolidasi.' });
    }
  });

  // ======================== 5. SAVED REPORT FILTERS, DATA IMPORT & CONNECTORS ========================
  router.get('/phase3/reports/filters', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'reporting', 'view');
    if (!scope) return;
    const filters = db
      .prepare(`SELECT * FROM saved_report_filters WHERE tenant_id = ? AND user_id = ? ORDER BY created_at DESC`)
      .all(scope.tenantId, req.user!.id) as Array<Record<string, unknown>>;
    res.json({ filters });
  });

  router.post('/phase3/reports/filters', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      name: z.string().min(2),
      reportCode: z.string().min(2),
      filterJson: z.string().min(2),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Filter laporan tidak valid.' });
      return;
    }
    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO saved_report_filters (id, tenant_id, user_id, name, report_code, filter_json) VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, parsed.data.tenantId, req.user!.id, parsed.data.name, parsed.data.reportCode, parsed.data.filterJson);
    res.status(201).json({ id });
  });

  router.get('/phase3/import/jobs', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'cash', 'view');
    if (!scope) return;
    const jobs = db
      .prepare(`SELECT * FROM data_import_jobs WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 30`)
      .all(scope.tenantId) as Array<Record<string, unknown>>;
    res.json({ jobs });
  });

  router.post('/phase3/import/execute', requireAuth(db), async (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      targetType: z.enum(['CASH_TRANSACTIONS', 'BUDGET_LINES']),
      fileName: z.string().min(1),
      fileFormat: z.enum(['CSV', 'XLSX']),
      rawContent: z.string().min(4),
      columnMapping: z.record(z.string(), z.string()).default({}),
      bankAccountId: z.string().optional(),
      commit: z.boolean().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Payload impor data tidak valid.' });
      return;
    }
    const d = parsed.data;
    const mod = d.targetType === 'BUDGET_LINES' ? 'budget' : 'cash';
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, mod, 'create')) {
      res.status(403).json({ error: 'Akses ditolak untuk mengimpor data keuangan.' });
      return;
    }
    try {
      const out = await previewOrCommitGenericImport({
        db,
        ...d,
        actorId: req.user!.id,
      });
      if (d.commit) {
        recordAuditLog(db, {
          tenantId: d.tenantId,
          companyId: d.companyId,
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          action: 'IMPORT_DATA_WIZARD',
          entity: d.targetType,
          entityId: out.jobId,
          after: { fileName: d.fileName, importedRows: out.importedRows, duplicateRows: out.duplicateRows },
          ipAddress: req.ip,
          correlationId: req.correlationId || '',
        });
      }
      res.status(d.commit ? 201 : 200).json(out);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal memproses file impor.' });
    }
  });

  router.get('/phase3/connectors', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'governance', 'view');
    if (!scope) return;
    const connectors = ensureDefaultConnectors(db, scope.tenantId);
    const logs = listConnectorSyncLogs(db, scope.tenantId, 40);
    res.json({ connectors, logs });
  });

  router.get('/phase3/connectors/logs', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'governance', 'view');
    if (!scope) return;
    res.json({ logs: listConnectorSyncLogs(db, scope.tenantId, 60) });
  });

  router.post('/phase3/connectors/:id/configure', requireAuth(db), (req: AuthedRequest, res) => {
    const connId = String(req.params.id);
    const existing = db.prepare(`SELECT * FROM external_connectors WHERE id = ?`).get(connId) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Connector tidak ditemukan.' });
      return;
    }
    const tenantId = String(existing.tenant_id);
    if (!checkTenantCompanyPermission(req.user!, tenantId, null, 'governance', 'administer')) {
      res.status(403).json({ error: 'Hanya administrator yang dapat mengkonfigurasi connector.' });
      return;
    }
    const schema = z.object({
      endpointUrl: z.string().max(400).default(''),
      transportMode: z.enum(['HTTPS_REST', 'WEBHOOK_HMAC', 'STRUCTURED_FEED', 'SMTP_ENV']).default('HTTPS_REST'),
      authEnvVarName: z.string().max(64).optional(),
      companyId: z.string().optional(),
      bankAccountId: z.string().optional(),
      notes: z.string().max(240).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Konfigurasi connector tidak valid.' });
      return;
    }
    try {
      const out = configureExternalConnector({
        db,
        connectorId: connId,
        tenantId,
        actorId: req.user!.id,
        ...parsed.data,
      });
      recordAuditLog(db, {
        tenantId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'CONFIGURE_EXTERNAL_CONNECTOR',
        entity: 'external_connectors',
        entityId: connId,
        after: { endpointUrl: out.endpointUrl, transportMode: parsed.data.transportMode },
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.json(out);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal mengkonfigurasi connector.' });
    }
  });

  router.post('/phase3/connectors/:id/test', requireAuth(db), async (req: AuthedRequest, res) => {
    const connId = String(req.params.id);
    const existing = db.prepare(`SELECT * FROM external_connectors WHERE id = ?`).get(connId) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Connector tidak ditemukan.' });
      return;
    }
    const tenantId = String(existing.tenant_id);
    if (!checkTenantCompanyPermission(req.user!, tenantId, null, 'governance', 'administer')) {
      res.status(403).json({ error: 'Hanya administrator yang dapat menguji koneksi connector.' });
      return;
    }
    try {
      const out = await testExternalConnector({
        db,
        connectorId: connId,
        tenantId,
        actorId: req.user!.id,
      });
      recordAuditLog(db, {
        tenantId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'TEST_EXTERNAL_CONNECTOR',
        entity: 'external_connectors',
        entityId: connId,
        after: { status: out.status, latencyMs: out.latencyMs },
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.json(out);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Pengujian connector gagal.' });
    }
  });

  router.post('/phase3/connectors/:id/sync', requireAuth(db), async (req: AuthedRequest, res) => {
    const connId = String(req.params.id);
    const existing = db.prepare(`SELECT * FROM external_connectors WHERE id = ?`).get(connId) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Connector tidak ditemukan.' });
      return;
    }
    const tenantId = String(existing.tenant_id);
    if (!checkTenantCompanyPermission(req.user!, tenantId, null, 'governance', 'administer')) {
      res.status(403).json({ error: 'Hanya administrator yang dapat mengeksekusi sinkronisasi connector.' });
      return;
    }
    const schema = z.object({
      companyId: z.string().optional(),
      bankAccountId: z.string().optional(),
      records: z
        .array(
          z.object({
            txDate: z.string().optional(),
            description: z.string().optional(),
            direction: z.enum(['INFLOW', 'OUTFLOW', 'CREDIT', 'DEBIT']).optional(),
            amountDecimal: z.string().optional(),
            reference: z.string().optional(),
            counterparty: z.string().optional(),
          })
        )
        .max(200)
        .optional(),
      webhookPayload: z
        .object({
          rawBody: z.string().min(2),
          signatureHex: z.string().optional(),
        })
        .optional(),
      notificationPayload: z
        .object({
          subject: z.string().min(1),
          message: z.string().min(1),
        })
        .optional(),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Payload sinkronisasi connector tidak valid.' });
      return;
    }
    try {
      const out = await syncExternalConnector({
        db,
        connectorId: connId,
        tenantId,
        actorId: req.user!.id,
        ...parsed.data,
      });
      recordAuditLog(db, {
        tenantId,
        companyId: parsed.data.companyId ?? null,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'SYNC_EXTERNAL_CONNECTOR',
        entity: 'external_connectors',
        entityId: connId,
        after: { status: out.status, recordsProcessed: out.recordsProcessed, detail: out.detail },
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.json(out);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Sinkronisasi connector gagal.' });
    }
  });

  router.patch('/phase3/connectors/:id', requireAuth(db), (req: AuthedRequest, res) => {
    const connId = String(req.params.id);
    const existing = db.prepare(`SELECT * FROM external_connectors WHERE id = ?`).get(connId) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Connector tidak ditemukan.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, String(existing.tenant_id), null, 'governance', 'administer')) {
      res.status(403).json({ error: 'Hanya administrator yang dapat mengubah konfigurasi connector.' });
      return;
    }
    const schema = z.object({
      status: z.enum(['NOT_CONNECTED', 'DISABLED']),
      endpointUrl: z.string().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Status connector tidak valid (status CONNECTED hanya aktif lewat adapter terverifikasi).' });
      return;
    }
    db.prepare(
      `UPDATE external_connectors SET status = ?, endpoint_url = COALESCE(?, endpoint_url), last_checked_at = datetime('now'), updated_by = ?, updated_at = datetime('now') WHERE id = ?`
    ).run(parsed.data.status, parsed.data.endpointUrl ?? null, req.user!.id, connId);
    db.prepare(
      `INSERT INTO connector_sync_logs (id, tenant_id, connector_id, action, status, records_processed, latency_ms, detail, executed_by)
       VALUES (?, ?, ?, ?, 'SUCCESS', 0, 0, ?, ?)`
    ).run(
      crypto.randomUUID(),
      String(existing.tenant_id),
      connId,
      parsed.data.status === 'DISABLED' ? 'DISABLE' : 'RESET',
      `Status diubah menjadi ${parsed.data.status}`,
      req.user!.id
    );
    res.json({ id: connId, status: parsed.data.status });
  });

  router.get('/phase3/telemetry', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'governance', 'view');
    if (!scope) return;
    const events = db
      .prepare(`SELECT * FROM operational_telemetry ORDER BY created_at DESC LIMIT 80`)
      .all() as Array<Record<string, unknown>>;
    const summary = db
      .prepare(
        `SELECT event_type, COUNT(*) as count, ROUND(AVG(latency_ms), 1) as avg_latency_ms
         FROM operational_telemetry GROUP BY event_type`
      )
      .all() as Array<Record<string, unknown>>;
    res.json({ events, summary });
  });

  // Vercel Cron / Scheduled Macro Sync endpoint (strictly guarded by CRON_SECRET or authenticated admin)
  router.get('/phase3/macro/sync-cron', async (req, res) => {
    const cronSecret = process.env.CRON_SECRET;
    const authHeader = req.headers.authorization || '';
    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
      res.status(401).json({ error: 'Unauthorized cron execution.' });
      return;
    }
    const tenants = db.prepare(`SELECT id, default_currency FROM tenants LIMIT 5`).all() as Array<{
      id: string;
      default_currency: CurrencyCode;
    }>;
    let totalSynced = 0;
    for (const t of tenants) {
      try {
        const items = await syncOfficialWorldBankMacro({
          db,
          tenantId: t.id,
          companyId: null,
          industryCode: 'MANUFACTURING',
          exposureBaseDecimal: '1000000000.00',
          currencyCode: t.default_currency || 'IDR',
          syncMode: 'SCHEDULED',
        });
        totalSynced += items.length;
      } catch {
        // Logged in macro_data_sync_logs
      }
    }
    res.json({ ok: true, totalSynced });
  });

  // ======================== 6. COA MAPPINGS, 16 RATIOS, STRESS TESTING & GOVERNANCE ========================
  router.get('/phase3/coa-mappings', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'analysis', 'view');
    if (!scope) return;
    const companyId = scope.selectedCompanyId ?? scope.companyIds[0];
    res.json(listCoaMappingsWithAggregates(db, scope.tenantId, companyId));
  });

  router.put('/phase3/coa-mappings', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      coaId: z.string().min(1),
      statementBucket: z.enum([
        'REVENUE', 'CREDIT_SALES', 'COGS', 'CREDIT_PURCHASES', 'OPEX', 'LABOR_EXPENSE', 'DEPRECIATION', 'AMORTIZATION',
        'INTEREST_EXPENSE', 'INTEREST_INCOME', 'TAX_EXPENSE', 'NET_INCOME', 'CURRENT_ASSETS', 'NON_OPERATING_CURRENT_ASSETS',
        'CASH_AND_EQUIVALENTS', 'TRADE_RECEIVABLES', 'INVENTORY', 'PREPAID_EXPENSES', 'TOTAL_ASSETS',
        'CURRENT_LIABILITIES', 'TRADE_PAYABLES', 'SHORT_TERM_DEBT', 'LONG_TERM_DEBT', 'TOTAL_EQUITY', 'CAPEX',
      ]),
      signMultiplier: z.union([z.literal(1), z.literal(-1)]).default(1),
      isOperatingWc: z.boolean().default(false),
      notes: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Input pemetaan COA ke laporan keuangan tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'organization', 'update')) {
      res.status(403).json({ error: 'Akses ditolak untuk mengubah mapping COA.' });
      return;
    }
    const out = upsertCoaStatementMapping({ db, ...d, actorId: req.user!.id });
    recordAuditLog(db, {
      tenantId: d.tenantId,
      companyId: d.companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'UPSERT_COA_STATEMENT_MAPPING',
      entity: 'coa_statement_mappings',
      entityId: d.coaId,
      after: out,
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.json(out);
  });

  router.get('/phase3/ratios/comprehensive', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'analysis', 'view');
    if (!scope) return;
    const currency = (req.query.currency ? String(req.query.currency) : 'IDR') as CurrencyCode;
    const summary = buildIntegratedExecutiveSummary({
      db,
      tenantId: scope.tenantId,
      companyIds: scope.companyIds,
      reportingCurrency: currency,
    });
    res.json({
      comprehensiveRatios: summary.comprehensiveRatios,
      dataFreshness: summary.dataFreshness,
    });
  });

  router.get('/phase3/stress-tests', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'risk', 'view');
    if (!scope) return;
    const ph = scope.companyIds.map(() => '?').join(',');
    const runs = db
      .prepare(`SELECT * FROM stress_test_runs WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY tested_at DESC LIMIT 30`)
      .all(scope.tenantId, ...scope.companyIds) as Array<Record<string, unknown>>;
    res.json({ runs });
  });

  router.post('/phase3/stress-tests/run', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      currencyCode: z.enum(CURRENCIES).default('IDR'),
      stressType: z.enum([
        'REVENUE_DECLINE',
        'COLLECTION_DELAY',
        'CUSTOMER_DEFAULT',
        'OP_COST_INCREASE',
        'SUPPLIER_PRICE_INCREASE',
        'INTEREST_RATE_HIKE',
        'FX_DEPRECIATION',
        'FX_APPRECIATION',
        'COMMODITY_PRICE_SHOCK',
        'DEBT_REFINANCING_FAILURE',
        'LIQUIDITY_SHORTAGE',
        'COMBINED_STRESS',
      ]),
      scenarioName: z.string().optional(),
      revenueDeclinePct: decStr.optional(),
      collectionDelayDays: z.number().int().min(0).max(365).optional(),
      customerDefaultRatePct: posDecStr.optional(),
      opCostIncreasePct: decStr.optional(),
      supplierPriceIncreasePct: decStr.optional(),
      interestRateHikeBps: decStr.optional(),
      fxDepreciationPct: decStr.optional(),
      fxAppreciationPct: decStr.optional(),
      commodityShockPct: decStr.optional(),
      refinancingFailurePct: posDecStr.optional(),
      minimumCashShortageAdd: posDecStr.optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Parameter stress test tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'risk', 'create')) {
      res.status(403).json({ error: 'Akses ditolak untuk menjalankan stress testing.' });
      return;
    }
    const { tenantId, companyId, currencyCode } = d;
    const fxAppNeg =
      d.fxAppreciationPct !== undefined
        ? String(-Math.abs(Number(d.fxAppreciationPct)))
        : undefined;
    const stressParams = {
      stressType: d.stressType,
      scenarioName: d.scenarioName?.trim() || `Stress Test ${d.stressType}`,
      revenueDeclinePct: d.revenueDeclinePct,
      collectionDelayDays: d.collectionDelayDays,
      customerDefaultPct: d.customerDefaultRatePct,
      opCostIncreasePct: d.opCostIncreasePct,
      supplierPriceIncreasePct: d.supplierPriceIncreasePct,
      interestRateHikeBps: d.interestRateHikeBps,
      fxShockPct: d.fxDepreciationPct ?? fxAppNeg,
      commodityShockPct: d.commodityShockPct,
      refinancingShortfallPct: d.refinancingFailurePct,
      emergencyCashFreezeDecimal: d.minimumCashShortageAdd,
    };
    const out = executeAndSaveStressTest({
      db,
      tenantId,
      companyId,
      currencyCode,
      stressParams,
      actorId: req.user!.id,
    });
    recordAuditLog(db, {
      tenantId,
      companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'RUN_STRESS_TEST',
      entity: 'stress_test_runs',
      entityId: out.id,
      after: { stressType: out.stressType, severity: out.riskSeverity, liquidityImpact: out.liquidityImpact },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.status(201).json(out);
  });

  router.get('/phase3/governance/formulas', requireAuth(db), (_req, res) => {
    const syncedCount = syncCalculationRegistryToDb(db);
    const definitions = db.prepare(`SELECT * FROM calculation_definitions ORDER BY category, formula_id`).all() as Array<Record<string, unknown>>;
    const versions = db.prepare(`SELECT * FROM calculation_versions ORDER BY created_at DESC`).all() as Array<Record<string, unknown>>;
    res.json({
      syncedCount,
      registry: getGovernedFormulaRegistry(),
      definitions,
      versions,
    });
  });

  router.get('/phase3/executive/integrated-overview', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'analysis', 'view');
    if (!scope) return;
    const currency = (req.query.currency ? String(req.query.currency) : 'IDR') as CurrencyCode;
    const departmentId = req.query.departmentId ? String(req.query.departmentId) : null;
    const dateFrom = req.query.dateFrom ? String(req.query.dateFrom) : null;
    const dateTo = req.query.dateTo ? String(req.query.dateTo) : null;
    res.json(
      buildIntegratedExecutiveSummary({
        db,
        tenantId: scope.tenantId,
        companyIds: scope.companyIds,
        reportingCurrency: currency,
        departmentId,
        dateFrom,
        dateTo,
      })
    );
  });

  router.get('/phase3/integration/phase4-drivers', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'scenarios', 'view');
    if (!scope) return;
    const companyId = scope.selectedCompanyId ?? scope.companyIds[0];
    const currency = (req.query.currency ? String(req.query.currency) : 'IDR') as CurrencyCode;
    res.json(deriveIntegratedPhase4DriversForCompany(db, scope.tenantId, companyId, currency));
  });

  router.post('/phase3/integration/apply-macro-drivers', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      scenarioId: z.string().min(1).optional(),
      currencyCode: z.enum(CURRENCIES).default('IDR'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Parameter integrasi Phase 4 -> Phase 3 tidak valid.' });
      return;
    }
    const d = parsed.data;
    const permAction = d.scenarioId ? 'update' : 'view';
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'scenarios', permAction)) {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }
    const drivers = deriveIntegratedPhase4DriversForCompany(db, d.tenantId, d.companyId, d.currencyCode);
    if (d.scenarioId) {
      const scen = db
        .prepare(`SELECT id, version FROM scenarios WHERE id = ? AND tenant_id = ? AND company_id = ?`)
        .get(d.scenarioId, d.tenantId, d.companyId) as { id: string; version: number } | undefined;
      if (!scen) {
        res.status(404).json({ error: 'Skenario target tidak ditemukan.' });
        return;
      }
      const rec = drivers.recommendedAssumptions;
      const entries: Array<[string, string, string, string]> = [
        ['fxShockPct', 'Driver Makro FX Shock', rec.fxShockPct, '%'],
        ['interestRateShockBps', 'Driver Makro Suku Bunga', rec.interestRateShockBps, 'bps'],
        ['inflationPct', 'Driver Makro Inflasi IHK', rec.inflationPct, '%'],
        ['commodityPriceShockPct', 'Driver Eksposur Komoditas', rec.commodityPriceShockPct, '%'],
        ['opexInflationPct', 'Driver Inflasi OPEX', rec.opexInflationPct, '%'],
      ];
      for (const [k, n, v, u] of entries) {
        db.prepare(`DELETE FROM assumptions WHERE scenario_id = ? AND key = ?`).run(d.scenarioId, k);
        db.prepare(
          `INSERT INTO assumptions (id, tenant_id, company_id, scenario_id, key, name, value_decimal, unit, effective_period, source, owner, confidence, approval_status, version)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, '12M Rolling', 'Phase 4 Macro & Industry Integration', ?, 'HIGH', 'APPROVED', ?)`
        ).run(crypto.randomUUID(), d.tenantId, d.companyId, d.scenarioId, k, n, v, u, req.user!.email, scen.version || 1);
      }
      db.prepare(`UPDATE scenarios SET description = ? WHERE id = ?`).run(
        `Terintegrasi Phase 4 (${drivers.industryCode}): CPI=${rec.inflationPct}%, FX=${rec.fxShockPct}%, Cmd=${rec.commodityPriceShockPct}%`,
        d.scenarioId
      );
    }
    recordAuditLog(db, {
      tenantId: d.tenantId,
      companyId: d.companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'PULL_PHASE4_MACRO_DRIVERS',
      entity: 'scenarios',
      entityId: d.scenarioId ?? d.companyId,
      after: drivers.recommendedAssumptions,
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.status(d.scenarioId ? 201 : 200).json({
      ...drivers,
      scenarioId: d.scenarioId ?? null,
      drivers,
    });
  });

  // ======================== 7. COMMODITY EXPOSURE & 4-DOMAIN SENSITIVITY ENGINE ========================
  router.get('/phase3/commodities/overview', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'risk', 'view');
    if (!scope) return;
    const currency = (req.query.currency ? String(req.query.currency) : 'IDR') as CurrencyCode;
    const shockPct = req.query.shockPct ? String(req.query.shockPct) : '10';
    res.json(loadCommodityOverview(db, scope.tenantId, scope.companyIds, currency, shockPct));
  });

  router.post('/phase3/commodities/master', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      code: z.string().min(2),
      name: z.string().min(2),
      category: z.enum(['ENERGY', 'METALS', 'AGRICULTURE', 'SOFT_COMMODITY', 'INDUSTRIAL_MATERIAL']),
      standardUnit: z.string().min(1),
      defaultCurrency: z.enum(CURRENCIES).default('USD'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Input master komoditas tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, null, 'risk', 'create')) {
      res.status(403).json({ error: 'Akses ditolak untuk menambah master komoditas.' });
      return;
    }
    try {
      const created = createCustomCommodity({ db, ...d });
      res.status(201).json(created);
    } catch {
      res.status(409).json({ error: 'Kode komoditas sudah terdaftar.' });
    }
  });

  router.post('/phase3/commodities/prices', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      commodityId: z.string().min(1),
      priceDate: z.string().min(8),
      priceDecimal: posDecStr,
      unit: z.string().min(1),
      currencyCode: z.enum(CURRENCIES),
      sourceName: z.string().min(2).default('Market Reference Verified'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Input harga komoditas tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, null, 'risk', 'create')) {
      res.status(403).json({ error: 'Akses ditolak untuk mencatat harga komoditas.' });
      return;
    }
    const out = recordCommodityPrice({ db, ...d });
    res.status(201).json(out);
  });

  router.post('/phase3/commodities/exposures', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      commodityId: z.string().min(1),
      exposureLayer: z.enum(['PHYSICAL', 'CONTRACTED', 'FORECAST', 'HEDGED']),
      direction: z.enum(['PURCHASE', 'SALES', 'INVENTORY']),
      volumeDecimal: posDecStr,
      unit: z.string().min(1),
      priceAssumptionDecimal: posDecStr,
      currencyCode: z.enum(CURRENCIES),
      exposurePeriod: z.string().min(4),
      hedgedRatioPct: posDecStr.default('0.00'),
      notes: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Input eksposur komoditas tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'risk', 'create')) {
      res.status(403).json({ error: 'Akses ditolak untuk menambah eksposur komoditas.' });
      return;
    }
    try {
      const out = createCommodityExposure({ db, ...d, actorId: req.user!.id });
      recordAuditLog(db, {
        tenantId: d.tenantId,
        companyId: d.companyId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'CREATE_COMMODITY_EXPOSURE',
        entity: 'commodity_exposures',
        entityId: out.id,
        after: { commodityId: d.commodityId, layer: d.exposureLayer, direction: d.direction, volume: d.volumeDecimal },
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.status(201).json(out);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan eksposur komoditas.' });
    }
  });

  router.delete('/phase3/commodities/exposures/:id', requireAuth(db), (req: AuthedRequest, res) => {
    const expId = String(req.params.id);
    const row = db.prepare(`SELECT tenant_id, company_id FROM commodity_exposures WHERE id = ?`).get(expId) as
      | { tenant_id: string; company_id: string }
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Eksposur komoditas tidak ditemukan.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, row.tenant_id, row.company_id, 'risk', 'delete')) {
      res.status(403).json({ error: 'Akses ditolak untuk menghapus eksposur komoditas.' });
      return;
    }
    db.prepare(`DELETE FROM commodity_exposures WHERE id = ?`).run(expId);
    res.json({ deleted: true, id: expId });
  });

  router.get('/phase3/sensitivity/analyses', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'risk', 'view');
    if (!scope) return;
    res.json({ analyses: listSensitivityAnalyses(db, scope.tenantId, scope.companyIds) });
  });

  router.post('/phase3/sensitivity/analyses', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      domain: z.enum(['FX', 'INTEREST_RATE', 'COMMODITY', 'INFLATION']),
      analysisName: z.string().min(2),
      currencyCode: z.enum(CURRENCIES).default('IDR'),
      shockOverrides: z
        .object({
          fxMovementPct: decStr.optional(),
          rateShockBps: decStr.optional(),
          commodityPriceChangePct: decStr.optional(),
          inflationShockPct: decStr.optional(),
          sellingPricePassThroughPct: posDecStr.optional(),
        })
        .optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Input analisis sensitivitas 4-domain tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'risk', 'create')) {
      res.status(403).json({ error: 'Akses ditolak untuk menjalankan analisis sensitivitas.' });
      return;
    }
    const out = runAndSaveFourDomainSensitivity({
      db,
      tenantId: d.tenantId,
      companyId: d.companyId,
      domain: d.domain,
      analysisName: d.analysisName,
      currencyCode: d.currencyCode,
      shockOverrides: d.shockOverrides,
      actorId: req.user!.id,
    });
    recordAuditLog(db, {
      tenantId: d.tenantId,
      companyId: d.companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'RUN_FOUR_DOMAIN_SENSITIVITY',
      entity: 'sensitivity_analyses',
      entityId: out.id,
      after: { domain: out.domain, estimatedImpact: out.estimatedFinancialImpactDecimal },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.status(201).json(out);
  });

  return router;
}

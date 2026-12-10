import crypto from 'crypto';
import { Router } from 'express';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { CurrencyCode } from '../../types/ctms';
import { recordAuditLog } from '../db/database';
import { AuthedRequest, requireAuth } from '../security/auth';
import { resolveScopeCompanyIds } from './coreRoutes';
import {
  analyzeCashPooling,
  computeWeightedPriorityScore,
  DECISION_ALLOWED_TRANSITIONS,
  DecisionStatus,
  evaluateGovernedFormula,
  generateShortCode,
  getFormulaLabCatalog,
  getIntegrationOperationsStatus,
  runFinancialDigitalTwin,
} from '../services/financialIntelligenceService';
import {
  collectAuthoritativeSystemMetadata,
  runSchemaParityCheck,
} from '../services/schemaParityService';

const CURRENCY_CODES = ['IDR', 'USD', 'SGD', 'EUR', 'JPY', 'GBP', 'AUD', 'CNY'] as const;
const DECIMAL_STR = z.string().trim().regex(/^-?\d+(\.\d{1,8})?$/, 'Format angka desimal tidak valid');
const DECISION_CATEGORIES = [
  'LIQUIDITY',
  'CAPITAL_ALLOCATION',
  'DEBT_COVENANT',
  'WORKING_CAPITAL',
  'FX_RISK',
  'CASH_POOLING',
  'COST_OPTIMIZATION',
  'GOVERNANCE',
] as const;
const DECISION_PRIORITIES = ['P0', 'P1', 'P2', 'P3', 'P4'] as const;
const DECISION_STATUSES = [
  'DRAFT',
  'PROPOSED',
  'UNDER_REVIEW',
  'APPROVED',
  'DEFERRED',
  'REJECTED',
  'IMPLEMENTED',
] as const;

export function createFinancialIntelligenceRoutes(db: DatabaseSync): Router {
  const router = Router();

  // 1. Automated SQLite <-> Supabase PostgreSQL Schema Parity Checker (Part 4.3)
  router.get('/intelligence/schema-parity', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'analysis', 'view');
    if (!scope) return;
    const report = runSchemaParityCheck();
    res.json(report);
  });

  // 2. Single Authoritative System Metadata Source (Part 19)
  router.get('/intelligence/system-metadata', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'analysis', 'view');
    if (!scope) return;
    res.json(collectAuthoritativeSystemMetadata());
  });

  // 3. Formula Laboratory Catalog & Recent Verified Runs (Part 5.2)
  router.get('/intelligence/formula-lab', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'analysis', 'view');
    if (!scope) return;

    const runs = db
      .prepare(
        `SELECT id, formula_id, formula_version, inputs_json, output_decimal, output_unit,
                secondary_outputs_json, expected_decimal, variance_decimal, validation_status,
                rounding_policy, notes, actor_email, created_at
         FROM formula_lab_runs
         WHERE tenant_id = ?
         ORDER BY created_at DESC
         LIMIT 30`
      )
      .all(scope.tenantId) as Array<Record<string, unknown>>;

    res.json({
      formulas: getFormulaLabCatalog(),
      recentRuns: runs.map((r) => ({
        ...r,
        inputs: JSON.parse(String(r.inputs_json || '{}')),
        secondaryOutputs: JSON.parse(String(r.secondary_outputs_json || '{}')),
      })),
    });
  });

  // 4. Execute Governed Decimal.js Formula & Persist Evidence Run (Part 5.2)
  router.post('/intelligence/formula-lab/evaluate', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'analysis', 'view');
    if (!scope) return;

    const schema = z.object({
      formulaId: z.string().trim().min(2).max(80),
      inputs: z.record(z.string().max(64), z.union([DECIMAL_STR, z.literal('')])),
      expectedDecimal: z.union([DECIMAL_STR, z.literal(''), z.null()]).optional(),
      notes: z.string().trim().max(500).default(''),
      persistEvidence: z.boolean().default(true),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        error: 'Input formula harus berupa angka desimal valid.',
        details: parsed.error.flatten(),
      });
      return;
    }

    const body = parsed.data;
    try {
      const result = evaluateGovernedFormula(body.formulaId, body.inputs, body.expectedDecimal ?? null);
      let runId: string | null = null;

      if (body.persistEvidence) {
        runId = crypto.randomUUID();
        db.prepare(
          `INSERT INTO formula_lab_runs (
            id, tenant_id, company_id, formula_id, formula_version, inputs_json,
            output_decimal, output_unit, secondary_outputs_json, expected_decimal,
            variance_decimal, validation_status, rounding_policy, notes, actor_id, actor_email
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          runId,
          scope.tenantId,
          scope.selectedCompanyId ?? null,
          result.formulaId,
          result.formulaVersion,
          JSON.stringify(body.inputs),
          result.outputDecimal,
          result.outputUnit,
          JSON.stringify(result.secondaryOutputs),
          result.expectedDecimal,
          result.varianceDecimal,
          result.validationStatus,
          result.roundingPolicy,
          body.notes,
          req.user!.id,
          req.user!.email
        );

        recordAuditLog(db, {
          tenantId: scope.tenantId,
          companyId: scope.selectedCompanyId ?? null,
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          action: 'FORMULA_LAB_EVALUATE',
          entity: 'formula_lab_runs',
          entityId: runId,
          after: {
            formulaId: result.formulaId,
            outputDecimal: result.outputDecimal,
            validationStatus: result.validationStatus,
          },
          ipAddress: req.ip,
          correlationId: req.correlationId || '',
        });
      }

      res.json({ runId, ...result });
    } catch (err) {
      res.status(400).json({
        code: 'FORMULA_ERROR',
        error: err instanceof Error ? err.message : 'Gagal menghitung formula.',
      });
    }
  });

  // 5. Cash Pooling Optimization Analysis (Part 6.2 — Advisory Simulation)
  router.get('/intelligence/cash-pooling/analyze', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'analysis', 'view');
    if (!scope) return;

    const rawCur = String(req.query.currency || 'IDR').toUpperCase();
    const reportingCurrency = (CURRENCY_CODES.includes(rawCur as (typeof CURRENCY_CODES)[number])
      ? rawCur
      : 'IDR') as CurrencyCode;
    const rawBuf = Number(req.query.safetyBufferPct ?? 0);
    const safetyBufferPct = Number.isFinite(rawBuf) ? Math.max(0, Math.min(100, rawBuf)) : 0;

    const analysis = analyzeCashPooling(db, scope.tenantId, scope.companyIds, reportingCurrency, safetyBufferPct);
    const savedSimulations = db
      .prepare(
        `SELECT id, simulation_code, reporting_currency, safety_buffer_pct, total_surplus_decimal,
                total_deficit_decimal, proposed_transfer_total_decimal, unfunded_gap_decimal,
                transfer_count, status, created_by_email, created_at
         FROM cash_pooling_simulations
         WHERE tenant_id = ?
         ORDER BY created_at DESC
         LIMIT 15`
      )
      .all(scope.tenantId);

    res.json({ ...analysis, savedSimulations });
  });

  // 6. Save Cash Pooling Simulation Proposal (Never auto-executes bank transfers)
  router.post('/intelligence/cash-pooling/simulate', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'treasury', 'create');
    if (!scope) return;

    const schema = z.object({
      currency: z.enum(CURRENCY_CODES).default('IDR'),
      safetyBufferPct: z.number().min(0).max(100).default(10),
      constraintsNote: z.string().trim().max(1000).default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Parameter simulasi cash pooling tidak valid.' });
      return;
    }

    const analysis = analyzeCashPooling(
      db,
      scope.tenantId,
      scope.companyIds,
      parsed.data.currency,
      parsed.data.safetyBufferPct
    );
    const id = crypto.randomUUID();
    const code = generateShortCode('POOL');

    db.prepare(
      `INSERT INTO cash_pooling_simulations (
        id, tenant_id, simulation_code, reporting_currency, safety_buffer_pct,
        total_surplus_decimal, total_deficit_decimal, proposed_transfer_total_decimal,
        unfunded_gap_decimal, transfer_count, constraints_note, transfers_json,
        status, created_by, created_by_email
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SIMULATED', ?, ?)`
    ).run(
      id,
      scope.tenantId,
      code,
      parsed.data.currency,
      analysis.safetyBufferPct,
      analysis.summary.totalSurplusDecimal,
      analysis.summary.totalDeficitDecimal,
      analysis.summary.proposedTransferTotalDecimal,
      analysis.summary.unfundedGapDecimal,
      analysis.summary.transferCount,
      parsed.data.constraintsNote,
      JSON.stringify(analysis.proposedTransfers),
      req.user!.id,
      req.user!.email
    );

    recordAuditLog(db, {
      tenantId: scope.tenantId,
      companyId: null,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'CREATE_CASH_POOLING_SIMULATION',
      entity: 'cash_pooling_simulations',
      entityId: id,
      after: { simulationCode: code, transferCount: analysis.summary.transferCount, proposedTotal: analysis.summary.proposedTransferTotalDecimal },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.status(201).json({ id, simulationCode: code, status: 'SIMULATED', analysis });
  });

  // 7. Financial Digital Twin What-If Simulation (Part 7.4 — Strictly Separate from Posted Records)
  router.post('/intelligence/digital-twin/simulate', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'analysis', 'view');
    if (!scope) return;

    const schema = z.object({
      currency: z.enum(CURRENCY_CODES).default('IDR'),
      revenueShockPct: z.number().min(-80).max(200).default(0),
      cogsShockPct: z.number().min(-80).max(200).default(0),
      opexShockPct: z.number().min(-80).max(200).default(0),
      dsoDeltaDays: z.number().min(-60).max(120).default(0),
      dioDeltaDays: z.number().min(-60).max(120).default(0),
      dpoDeltaDays: z.number().min(-60).max(120).default(0),
      interestRateShockBps: z.number().min(-500).max(1000).default(0),
      fxShockPct: z.number().min(-50).max(100).default(0),
      capexDeltaPct: z.number().min(-90).max(300).default(0),
      baselineOverride: z
        .object({
          revenueDecimal: DECIMAL_STR.optional(),
          cogsDecimal: DECIMAL_STR.optional(),
          opexDecimal: DECIMAL_STR.optional(),
          depreciationDecimal: DECIMAL_STR.optional(),
          capexDecimal: DECIMAL_STR.optional(),
          beginningCashDecimal: DECIMAL_STR.optional(),
          totalDebtDecimal: DECIMAL_STR.optional(),
          avgInterestRatePct: DECIMAL_STR.optional(),
          fxNetExposureDecimal: DECIMAL_STR.optional(),
          baseDsoDays: z.number().min(0).max(365).optional(),
          baseDioDays: z.number().min(0).max(365).optional(),
          baseDpoDays: z.number().min(0).max(365).optional(),
        })
        .optional(),
    });

    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Asumsi Digital Twin tidak valid.', details: parsed.error.flatten() });
      return;
    }

    const { currency, ...twinInput } = parsed.data;
    const output = runFinancialDigitalTwin(db, scope.tenantId, scope.companyIds, currency, twinInput);
    res.json(output);
  });

  // 8. Integration Operations Center (Part 13.3 — Honest Live Status)
  router.get('/intelligence/connectors', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'analysis', 'view');
    if (!scope) return;
    res.json(getIntegrationOperationsStatus(db, scope.tenantId));
  });

  // 9. List Executive Decisions (Part 14.3)
  router.get('/intelligence/decisions', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'analysis', 'view');
    if (!scope) return;

    const statusFilter = String(req.query.status || '').toUpperCase();
    const clauses = ['ed.tenant_id = ?'];
    const params: string[] = [scope.tenantId];

    if (scope.companyIds.length > 0) {
      clauses.push(`(ed.company_id IS NULL OR ed.company_id IN (${scope.companyIds.map(() => '?').join(',')}))`);
      params.push(...scope.companyIds);
    }
    if (statusFilter && DECISION_STATUSES.includes(statusFilter as DecisionStatus)) {
      clauses.push('ed.status = ?');
      params.push(statusFilter);
    }

    const rows = db
      .prepare(
        `SELECT ed.*, COALESCE(c.name, 'Grup / Lintas Entitas') as company_name
         FROM executive_decisions ed
         LEFT JOIN companies c ON c.id = ed.company_id
         WHERE ${clauses.join(' AND ')}
         ORDER BY CAST(ed.weighted_score AS REAL) DESC, ed.created_at DESC
         LIMIT 100`
      )
      .all(...params);

    res.json({ decisions: rows, allowedTransitions: DECISION_ALLOWED_TRANSITIONS });
  });

  // 10. Create Executive Decision Memo with Part 20 Weighted Score
  router.post('/intelligence/decisions', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'planning', 'create');
    if (!scope) return;

    const schema = z.object({
      companyId: z.string().nullable().optional(),
      category: z.enum(DECISION_CATEGORIES),
      priority: z.enum(DECISION_PRIORITIES).optional(),
      title: z.string().trim().min(3).max(180),
      problemStatement: z.string().trim().min(5).max(1500),
      supportingEvidence: z.string().trim().max(1000).default(''),
      financialExposureDecimal: DECIMAL_STR.default('0.00'),
      currencyCode: z.enum(CURRENCY_CODES).default('IDR'),
      rootCauseAnalysis: z.string().trim().max(1000).default(''),
      alternativesSummary: z.string().trim().max(1200).default(''),
      scenarioOutcomes: z.string().trim().max(1000).default(''),
      recommendation: z.string().trim().max(1200).default(''),
      approvalRequirement: z.string().trim().max(120).default('GROUP_CFO'),
      ownerName: z.string().trim().max(120).default(''),
      expectedOutcome: z.string().trim().max(800).default(''),
      followupMonitoring: z.string().trim().max(800).default(''),
      targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      weights: z
        .object({
          businessImpact: z.number().min(0).max(100).default(70),
          riskReduction: z.number().min(0).max(100).default(70),
          userValue: z.number().min(0).max(100).default(65),
          securityGovernance: z.number().min(0).max(100).default(75),
          technicalFeasibility: z.number().min(0).max(100).default(75),
          costEfficiency: z.number().min(0).max(100).default(70),
        })
        .optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Data keputusan eksekutif tidak valid.', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    if (d.companyId && !scope.companyIds.includes(d.companyId)) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Entitas perusahaan di luar cakupan akses Anda.' });
      return;
    }

    const scored = computeWeightedPriorityScore(
      d.weights ?? {
        businessImpact: 70,
        riskReduction: 70,
        userValue: 65,
        securityGovernance: 75,
        technicalFeasibility: 75,
        costEfficiency: 70,
      }
    );
    const priority = d.priority ?? scored.suggestedPriority;
    const id = crypto.randomUUID();
    const code = generateShortCode('DEC');

    db.prepare(
      `INSERT INTO executive_decisions (
        id, tenant_id, company_id, decision_code, category, priority, weighted_score,
        title, problem_statement, supporting_evidence, financial_exposure_decimal, currency_code,
        root_cause_analysis, alternatives_summary, scenario_outcomes, recommendation,
        approval_requirement, owner_name, expected_outcome, followup_monitoring, target_date,
        status, created_by, created_by_email
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?)`
    ).run(
      id,
      scope.tenantId,
      d.companyId ?? null,
      code,
      d.category,
      priority,
      scored.weightedScore,
      d.title,
      d.problemStatement,
      d.supportingEvidence,
      d.financialExposureDecimal,
      d.currencyCode,
      d.rootCauseAnalysis,
      d.alternativesSummary,
      d.scenarioOutcomes,
      d.recommendation,
      d.approvalRequirement,
      d.ownerName || req.user!.fullName,
      d.expectedOutcome,
      d.followupMonitoring,
      d.targetDate ?? null,
      req.user!.id,
      req.user!.email
    );

    db.prepare(
      `INSERT INTO executive_decision_events (
        id, decision_id, tenant_id, from_status, to_status, actor_id, actor_email, note
      ) VALUES (?, ?, ?, NULL, 'DRAFT', ?, ?, ?)`
    ).run(crypto.randomUUID(), id, scope.tenantId, req.user!.id, req.user!.email, `Memo keputusan dibuat (skor ${scored.weightedScore}, prioritas ${priority}).`);

    recordAuditLog(db, {
      tenantId: scope.tenantId,
      companyId: d.companyId ?? null,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'CREATE_EXECUTIVE_DECISION',
      entity: 'executive_decisions',
      entityId: id,
      after: { decisionCode: code, priority, weightedScore: scored.weightedScore, title: d.title },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.status(201).json({ id, decisionCode: code, priority, weightedScore: scored.weightedScore, status: 'DRAFT' });
  });

  // 11. Decision Immutable History & SoD-Guarded Status Transition
  router.get('/intelligence/decisions/:id/events', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'analysis', 'view');
    if (!scope) return;

    const dec = db
      .prepare(`SELECT id, company_id, decision_code, status FROM executive_decisions WHERE id = ? AND tenant_id = ?`)
      .get(String(req.params.id), scope.tenantId) as { id: string; company_id: string | null; decision_code: string; status: string } | undefined;
    if (!dec) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Memo keputusan tidak ditemukan pada tenant ini.' });
      return;
    }
    if (dec.company_id && !scope.companyIds.includes(dec.company_id)) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ke entitas keputusan ditolak.' });
      return;
    }

    const events = db
      .prepare(`SELECT * FROM executive_decision_events WHERE decision_id = ? AND tenant_id = ? ORDER BY created_at ASC`)
      .all(dec.id, scope.tenantId);

    res.json({ decision: dec, events });
  });

  router.post('/intelligence/decisions/:id/transition', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'planning', 'update');
    if (!scope) return;

    const schema = z.object({
      toStatus: z.enum(DECISION_STATUSES),
      note: z.string().trim().min(2).max(1000),
      sodOverrideReason: z.string().trim().max(400).default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Payload transisi keputusan tidak valid.' });
      return;
    }
    const body = parsed.data;

    const dec = db
      .prepare(`SELECT * FROM executive_decisions WHERE id = ? AND tenant_id = ?`)
      .get(String(req.params.id), scope.tenantId) as Record<string, unknown> | undefined;
    if (!dec) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Memo keputusan tidak ditemukan pada tenant ini.' });
      return;
    }
    if (dec.company_id && !scope.companyIds.includes(String(dec.company_id))) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Memo keputusan di luar cakupan entitas Anda.' });
      return;
    }

    const fromStatus = String(dec.status) as DecisionStatus;
    const allowed = DECISION_ALLOWED_TRANSITIONS[fromStatus] || [];
    if (!allowed.includes(body.toStatus)) {
      res.status(400).json({
        code: 'INVALID_TRANSITION',
        error: `Transisi tidak diizinkan: ${fromStatus} -> ${body.toStatus}. Pilihan valid: ${allowed.join(', ') || 'FINAL'}.`,
      });
      return;
    }

    // Segregation of Duties: creator cannot self-approve executive decision without independent approver
    if (body.toStatus === 'APPROVED' && String(dec.created_by) === req.user!.id) {
      if (!req.user!.isSuperAdmin || body.sodOverrideReason.trim().length < 10) {
        res.status(403).json({
          code: 'SOD_VIOLATION',
          error:
            'Segregation of Duties: pembuat memo keputusan tidak dapat menyetujui keputusannya sendiri. Gunakan approver independen.',
        });
        return;
      }
    }

    const nowIso = new Date().toISOString();
    db.prepare(
      `UPDATE executive_decisions
       SET status = ?,
           approved_by = CASE WHEN ? = 'APPROVED' THEN ? ELSE approved_by END,
           approved_at = CASE WHEN ? = 'APPROVED' THEN ? ELSE approved_at END,
           updated_at = datetime('now')
       WHERE id = ? AND tenant_id = ?`
    ).run(body.toStatus, body.toStatus, req.user!.id, body.toStatus, nowIso, String(dec.id), scope.tenantId);

    db.prepare(
      `INSERT INTO executive_decision_events (
        id, decision_id, tenant_id, from_status, to_status, actor_id, actor_email, note, sod_override_reason
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      String(dec.id),
      scope.tenantId,
      fromStatus,
      body.toStatus,
      req.user!.id,
      req.user!.email,
      body.note,
      body.sodOverrideReason
    );

    recordAuditLog(db, {
      tenantId: scope.tenantId,
      companyId: dec.company_id ? String(dec.company_id) : null,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: `EXECUTIVE_DECISION_${body.toStatus}`,
      entity: 'executive_decisions',
      entityId: String(dec.id),
      before: { status: fromStatus },
      after: { status: body.toStatus, note: body.note, sodOverrideReason: body.sodOverrideReason || undefined },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.json({ id: String(dec.id), fromStatus, toStatus: body.toStatus, updatedAt: nowIso });
  });

  return router;
}

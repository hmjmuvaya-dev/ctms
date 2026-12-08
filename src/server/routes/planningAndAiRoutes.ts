import crypto from 'crypto';
import Decimal from 'decimal.js';
import { Router } from 'express';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import {
  calculateMacroImpactScore,
  runScenarioSimulation,
} from '../../lib/financial-engine/calculations';
import { CurrencyCode } from '../../types/ctms';
import { recordAuditLog } from '../db/database';
import { AuthedRequest, checkTenantCompanyPermission, requireAuth } from '../security/auth';
import { createRateLimiter } from '../security/rateLimiter';
import {
  createAiActionItem,
  getAiServiceStatus,
  listAiActionItems,
  reviewAiAnalysis,
  runGeminiFinancialAnalysis,
  submitAiFeedback,
} from '../services/aiAnalystService';
import { buildCompanyFinancialAnalytics, loadCashTransactions, loadExchangeRates } from '../services/companyContextService';
import {
  compareAndPersistScenarios,
  updateScenarioAssumptionsWithHistory,
} from '../services/budgetForecastService';
import {
  getOrInitMacroScoringConfig,
  loadMacroDashboard,
  overrideMacroAssessment,
  syncFrankfurterFxRates,
  syncOfficialWorldBankMacro,
  updateMacroScoringConfig,
  upsertCompanyMacroExposure,
  validateExternalMacroUrl,
} from '../services/macroFeedService';
import { resolveScopeCompanyIds } from './coreRoutes';

export function createPlanningAndAiRoutes(db: DatabaseSync): Router {
  const router = Router();
  const aiLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 15, keyPrefix: 'gemini' });

  // Scenarios & Forecast Snapshots
  router.get('/scenarios', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'scenarios', 'view');
    if (!scope) return;

    const ph = scope.companyIds.map(() => '?').join(',');
    const scenarios = db
      .prepare(`SELECT * FROM scenarios WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY created_at DESC`)
      .all(scope.tenantId, ...scope.companyIds) as Array<Record<string, unknown>>;

    const assumptions = db
      .prepare(`SELECT * FROM assumptions WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY version DESC, created_at ASC`)
      .all(scope.tenantId, ...scope.companyIds) as Array<Record<string, unknown>>;

    const snapshots = db
      .prepare(`SELECT * FROM forecast_snapshots WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY created_at DESC LIMIT 30`)
      .all(scope.tenantId, ...scope.companyIds) as Array<Record<string, unknown>>;

    res.json({ scenarios, assumptions, snapshots });
  });

  router.post('/scenarios/simulate', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      scenarioId: z.string().optional(),
      name: z.string().min(2),
      scenarioType: z.enum(['BASE', 'OPTIMISTIC', 'PESSIMISTIC', 'STRESS', 'CUSTOM', 'MANAGEMENT']),
      description: z.string().optional(),
      horizonMonths: z.number().int().min(1).max(36),
      publishSnapshot: z.boolean().optional(),
      assumptions: z.object({
        revenueGrowthPct: z.string(),
        salesVolumePct: z.string().optional(),
        sellingPricePct: z.string().optional(),
        cogsPct: z.string(),
        opexInflationPct: z.string().optional(),
        fxShockPct: z.string(),
        interestRateShockBps: z.string(),
        commodityPriceShockPct: z.string().optional(),
        inflationPct: z.string().optional(),
        dsoDays: z.string(),
        dpoDays: z.string(),
        dioDays: z.string(),
        collectionDelayDays: z.string().optional(),
        paymentDelayDays: z.string().optional(),
      }),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Input simulasi skenario tidak valid.', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'scenarios', 'create')) {
      res.status(403).json({ error: 'Akses ditolak untuk menjalankan simulasi skenario.' });
      return;
    }

    const companyRow = db.prepare(`SELECT base_currency FROM companies WHERE id = ? AND tenant_id = ?`).get(d.companyId, d.tenantId) as
      | { base_currency: CurrencyCode }
      | undefined;
    if (!companyRow) {
      res.status(404).json({ error: 'Perusahaan tidak ditemukan.' });
      return;
    }

    const baseCur = companyRow.base_currency;
    const analytics = buildCompanyFinancialAnalytics({
      db,
      tenantId: d.tenantId,
      companyIds: [d.companyId],
      reportingCurrency: baseCur,
    });

    const stmt = db
      .prepare(`SELECT * FROM financial_statement_inputs WHERE company_id = ? ORDER BY updated_at DESC LIMIT 1`)
      .get(d.companyId) as Record<string, unknown> | undefined;

    const baseRev = stmt ? String(stmt.revenue) : '1000000000.00';
    const opex = stmt ? String(stmt.opex) : '150000000.00';
    const labor = stmt && stmt.labor_expense && Number(stmt.labor_expense) > 0 ? String(stmt.labor_expense) : new Decimal(opex).times('0.45').toFixed(2);
    const nonLaborOpex = Decimal.max(0, new Decimal(opex).minus(labor)).toFixed(2);
    const dep = stmt ? String(stmt.depreciation) : '50000000.00';
    const capex = stmt ? String(stmt.capex) : '80000000.00';
    const monthlyDebtService = new Decimal(analytics.treasury.annualizedInterestExpense || '0')
      .dividedBy(12)
      .plus(new Decimal(analytics.treasury.totalDebtOutstanding || '0').times('0.008'))
      .toFixed(2);

    const simResult = runScenarioSimulation({
      scenarioType: d.scenarioType,
      horizonMonths: d.horizonMonths,
      beginningCash: analytics.cashPosition.availableCash,
      minimumOperatingCash: analytics.cashPosition.minimumOperatingCash,
      baseMonthlyRevenue: baseRev,
      revenueGrowthPct: d.assumptions.revenueGrowthPct,
      salesVolumePct: d.assumptions.salesVolumePct,
      sellingPricePct: d.assumptions.sellingPricePct,
      cogsPct: d.assumptions.cogsPct,
      opexMonthly: nonLaborOpex,
      payrollMonthly: labor,
      opexInflationPct: d.assumptions.opexInflationPct,
      monthlyCapex: capex,
      monthlyDebtService,
      interestRateShockBps: d.assumptions.interestRateShockBps,
      fxShockPct: d.assumptions.fxShockPct,
      commodityPriceShockPct: d.assumptions.commodityPriceShockPct,
      inflationPct: d.assumptions.inflationPct,
      dsoDays: d.assumptions.dsoDays,
      dpoDays: d.assumptions.dpoDays,
      dioDays: d.assumptions.dioDays,
      collectionDelayDays: d.assumptions.collectionDelayDays,
      paymentDelayDays: d.assumptions.paymentDelayDays,
      taxRatePct: '22.0',
      depreciationMonthly: dep,
    });

    const scenarioId = d.scenarioId || crypto.randomUUID();
    const existingScen = db.prepare(`SELECT id, version, is_published FROM scenarios WHERE id = ?`).get(scenarioId) as
      | { id: string; version: number; is_published: number }
      | undefined;

    const nextVersion = existingScen ? existingScen.version + 1 : 1;
    const scenarioProfile = d.scenarioType === 'MANAGEMENT' ? 'MANAGEMENT' : d.scenarioType === 'STRESS' ? 'STRESS_TEST' : 'STANDARD';
    const dbScenarioType = d.scenarioType === 'MANAGEMENT' ? 'CUSTOM' : d.scenarioType;

    db.exec('BEGIN IMMEDIATE');
    try {
      if (!existingScen) {
        db.prepare(
          `INSERT INTO scenarios (id, tenant_id, company_id, name, scenario_type, scenario_profile, description, horizon_months, is_published, version, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
        ).run(
          scenarioId,
          d.tenantId,
          d.companyId,
          d.name,
          dbScenarioType,
          scenarioProfile,
          d.description ?? '',
          d.horizonMonths,
          d.publishSnapshot ? 1 : 0,
          req.user!.id
        );
      } else {
        db.prepare(`UPDATE scenarios SET version = ? WHERE id = ?`).run(nextVersion, scenarioId);
      }

      const assumptionEntries: Array<[string, string, string, string]> = [
        ['revenueGrowthPct', 'Pertumbuhan Pendapatan', d.assumptions.revenueGrowthPct, '%'],
        ['salesVolumePct', 'Perubahan Volume Penjualan', d.assumptions.salesVolumePct ?? '0', '%'],
        ['sellingPricePct', 'Perubahan Harga Jual', d.assumptions.sellingPricePct ?? '0', '%'],
        ['cogsPct', 'Rasio COGS', d.assumptions.cogsPct, '%'],
        ['opexInflationPct', 'Inflasi OPEX', d.assumptions.opexInflationPct ?? '0', '%'],
        ['fxShockPct', 'Perubahan Kurs Valas', d.assumptions.fxShockPct, '%'],
        ['interestRateShockBps', 'Perubahan Suku Bunga', d.assumptions.interestRateShockBps, 'bps'],
        ['commodityPriceShockPct', 'Kejutan Harga Komoditas', d.assumptions.commodityPriceShockPct ?? '0', '%'],
        ['inflationPct', 'Asumsi Inflasi Umum', d.assumptions.inflationPct ?? '0', '%'],
        ['dsoDays', 'Target DSO', d.assumptions.dsoDays, 'hari'],
        ['dpoDays', 'Target DPO', d.assumptions.dpoDays, 'hari'],
        ['dioDays', 'Target DIO', d.assumptions.dioDays, 'hari'],
        ['collectionDelayDays', 'Penundaan Penagihan AR', d.assumptions.collectionDelayDays ?? '0', 'hari'],
        ['paymentDelayDays', 'Penundaan Pembayaran AP', d.assumptions.paymentDelayDays ?? '0', 'hari'],
      ];
      for (const [k, n, v, u] of assumptionEntries) {
        db.prepare(
          `INSERT INTO assumptions (id, tenant_id, company_id, scenario_id, key, name, value_decimal, unit, effective_period, source, owner, confidence, approval_status, version)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, '12M Rolling', 'Simulasi Skenario', ?, 'HIGH', 'APPROVED', ?)`
        ).run(crypto.randomUUID(), d.tenantId, d.companyId, scenarioId, k, n, v, u, req.user!.email, nextVersion);
      }

      const snapshotId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO forecast_snapshots (
          id, tenant_id, company_id, scenario_id, scenario_name, version, currency_code,
          reconciliation_status, direct_ocf_total, indirect_ocf_total, variance_decimal,
          ending_cash_decimal, minimum_cash_decimal, liquidity_gap_decimal,
          cash_runway_months, cash_runway_status, monthly_projection_json, is_published, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        snapshotId,
        d.tenantId,
        d.companyId,
        scenarioId,
        d.name,
        nextVersion,
        baseCur,
        simResult.reconciliationStatus,
        simResult.totalOcfDirect,
        simResult.totalOcfIndirect,
        simResult.reconciliationVariance,
        simResult.endingCash,
        simResult.minimumCash,
        simResult.liquidityGap,
        simResult.cashRunwayMonths,
        simResult.cashRunwayStatus,
        JSON.stringify(simResult.monthlySeries),
        d.publishSnapshot ? 1 : 0,
        req.user!.id
      );

      recordAuditLog(db, {
        tenantId: d.tenantId,
        companyId: d.companyId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'RUN_SCENARIO_SIMULATION',
        entity: 'forecast_snapshot',
        entityId: snapshotId,
        after: { scenarioName: d.name, scenarioType: d.scenarioType, version: nextVersion, endingCash: simResult.endingCash },
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });

      db.exec('COMMIT');
      res.status(201).json({ scenarioId, snapshotId, version: nextVersion, currencyCode: baseCur, result: simResult });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: 'Gagal menyimpan snapshot simulasi.', detail: String(err) });
    }
  });

  router.put('/scenarios/:id/assumptions', requireAuth(db), (req: AuthedRequest, res) => {
    const scenarioId = String(req.params.id);
    const scen = db.prepare(`SELECT tenant_id, company_id FROM scenarios WHERE id = ?`).get(scenarioId) as
      | { tenant_id: string; company_id: string }
      | undefined;
    if (!scen) {
      res.status(404).json({ error: 'Skenario tidak ditemukan.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, scen.tenant_id, scen.company_id, 'scenarios', 'update')) {
      res.status(403).json({ error: 'Akses ditolak untuk merevisi asumsi skenario.' });
      return;
    }
    const schema = z.object({
      assumptions: z.record(z.string(), z.string()),
      reason: z.string().min(2).default('Pembaruan asumsi skenario'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Input revisi asumsi tidak valid.' });
      return;
    }
    const updated = updateScenarioAssumptionsWithHistory({
      db,
      tenantId: scen.tenant_id,
      companyId: scen.company_id,
      scenarioId,
      assumptions: parsed.data.assumptions,
      reason: parsed.data.reason,
      actorEmail: req.user!.email,
    });
    recordAuditLog(db, {
      tenantId: scen.tenant_id,
      companyId: scen.company_id,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'UPDATE_SCENARIO_ASSUMPTIONS',
      entity: 'scenarios',
      entityId: scenarioId,
      after: updated,
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.json(updated);
  });

  router.post('/scenarios/compare', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      comparisonName: z.string().min(2),
      baseScenarioId: z.string().min(1),
      targetScenarioIds: z.array(z.string().min(1)).min(1),
      summaryNotes: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Parameter perbandingan skenario tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'scenarios', 'view')) {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }
    try {
      const comp = compareAndPersistScenarios({ db, ...d, actorId: req.user!.id });
      res.status(201).json(comp);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal membandingkan skenario.' });
    }
  });

  // External Macro Intelligence & Scoring Governance
  router.get('/macro/dashboard', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'macro', 'view');
    if (!scope) return;
    res.json(loadMacroDashboard(db, scope.tenantId, scope.companyIds));
  });

  router.get('/macro/items', requireAuth(db), (req: AuthedRequest, res) => {
    const tenantId = String(req.query.tenantId || '');
    if (!tenantId) {
      res.status(400).json({ error: 'tenantId wajib diisi' });
      return;
    }
    const hasAccess = req.user!.isSuperAdmin || req.user!.memberships.some((m) => m.tenantId === tenantId);
    if (!hasAccess) {
      res.status(403).json({ error: 'Akses tenant ditolak.' });
      return;
    }
    const items = db
      .prepare(`SELECT * FROM macro_intelligence_items WHERE tenant_id = ? ORDER BY created_at DESC`)
      .all(tenantId) as Array<Record<string, unknown>>;
    res.json({ items });
  });

  router.put('/macro/config', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      weights: z.object({
        exposure: z.number().int().min(0).max(100),
        probability: z.number().int().min(0).max(100),
        severity: z.number().int().min(0).max(100),
        urgency: z.number().int().min(0).max(100),
        duration: z.number().int().min(0).max(100),
        industryRelevance: z.number().int().min(0).max(100),
      }),
      thresholds: z.object({
        veryLow: z.number().int().min(5).max(50),
        low: z.number().int().min(10).max(70),
        moderate: z.number().int().min(20).max(85),
        high: z.number().int().min(30).max(95),
      }),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Konfigurasi bobot makro tidak valid.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, parsed.data.tenantId, null, 'macro', 'update')) {
      res.status(403).json({ error: 'Akses ditolak untuk mengubah konfigurasi bobot makro.' });
      return;
    }
    try {
      const updated = updateMacroScoringConfig({
        db,
        tenantId: parsed.data.tenantId,
        userId: req.user!.id,
        weights: parsed.data.weights,
        thresholds: parsed.data.thresholds,
      });
      res.json(updated);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal memperbarui bobot makro.' });
    }
  });

  router.put('/macro/exposure', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      topic: z.enum(['INFLATION', 'INTEREST_RATE', 'FX', 'COMMODITY', 'REGULATION', 'MACRO_OUTLOOK']),
      currencyCode: z.string().min(3),
      grossExposureDecimal: z.string().min(1),
      hedgedPct: z.string().min(1),
      sensitivityPct: z.string().min(1),
      paymentTimingDays: z.number().int().min(0).max(365).default(30),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Input eksposur makro perusahaan tidak valid.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, parsed.data.tenantId, parsed.data.companyId, 'macro', 'update')) {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }
    upsertCompanyMacroExposure({ db, ...parsed.data });
    res.json({ updated: true, config: getOrInitMacroScoringConfig(db, parsed.data.tenantId) });
  });

  router.post('/macro/sync-official', requireAuth(db), async (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().nullable().optional(),
      industryCode: z.string().min(2),
      exposureBaseDecimal: z.string().min(1),
      currencyCode: z.enum(['IDR', 'USD', 'SGD', 'EUR', 'JPY', 'AUD']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Parameter sinkronisasi makro tidak valid.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, parsed.data.tenantId, parsed.data.companyId ?? null, 'macro', 'create')) {
      res.status(403).json({ error: 'Akses ditolak untuk menyinkronkan data makro.' });
      return;
    }

    try {
      const items = await syncOfficialWorldBankMacro({
        db,
        tenantId: parsed.data.tenantId,
        companyId: parsed.data.companyId ?? null,
        industryCode: parsed.data.industryCode,
        exposureBaseDecimal: parsed.data.exposureBaseDecimal,
        currencyCode: parsed.data.currencyCode,
      });

      recordAuditLog(db, {
        tenantId: parsed.data.tenantId,
        companyId: parsed.data.companyId ?? null,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'SYNC_OFFICIAL_MACRO_FEED',
        entity: 'macro_intelligence',
        entityId: String(items.length),
        after: { count: items.length, source: 'World Bank Open Data API' },
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });

      res.status(201).json({ syncedCount: items.length, items });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gagal mengambil data ekonomi resmi dari sumber eksternal.',
      });
    }
  });

  router.post('/macro/sync-fx-frankfurter', requireAuth(db), async (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Parameter sinkronisasi kurs ECB/Frankfurter tidak valid.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, parsed.data.tenantId, parsed.data.companyId ?? null, 'macro', 'create')) {
      res.status(403).json({ error: 'Akses ditolak untuk menyinkronkan kurs valas live.' });
      return;
    }
    try {
      const result = await syncFrankfurterFxRates({
        db,
        tenantId: parsed.data.tenantId,
        companyId: parsed.data.companyId ?? null,
      });
      recordAuditLog(db, {
        tenantId: parsed.data.tenantId,
        companyId: parsed.data.companyId ?? null,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'SYNC_FRANKFURTER_FX',
        entity: 'exchange_rates',
        entityId: result.date,
        after: result,
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gagal menghubungi Frankfurter / ECB API.',
      });
    }
  });

  router.patch('/macro/assessments/:id/override', requireAuth(db), (req: AuthedRequest, res) => {
    const assessmentId = String(req.params.id);
    const existing = db.prepare(`SELECT tenant_id, company_id FROM macro_impact_assessments WHERE id = ?`).get(assessmentId) as
      | { tenant_id: string; company_id: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Assessment dampak makro tidak ditemukan.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, existing.tenant_id, existing.company_id, 'macro', 'update')) {
      res.status(403).json({ error: 'Akses ditolak untuk melakukan override skor dampak makro.' });
      return;
    }
    const schema = z.object({
      newImpactScore: z.string().min(1),
      newImpactLevel: z.enum(['VERY_LOW', 'LOW', 'MODERATE', 'HIGH', 'CRITICAL']),
      overrideReason: z.string().min(5),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Skor dampak baru dan alasan override (min 5 karakter) wajib diisi.' });
      return;
    }
    try {
      const out = overrideMacroAssessment({
        db,
        assessmentId,
        tenantId: existing.tenant_id,
        ...parsed.data,
        actorId: req.user!.id,
      });
      recordAuditLog(db, {
        tenantId: existing.tenant_id,
        companyId: existing.company_id,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'OVERRIDE_MACRO_ASSESSMENT',
        entity: 'macro_impact_assessments',
        entityId: assessmentId,
        after: out,
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.json(out);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal melakukan override assessment.' });
    }
  });

  router.post('/macro/items', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().nullable().optional(),
      source: z.string().min(2),
      originalUrl: z.string().url(),
      publicationDate: z.string().min(8),
      headline: z.string().min(4),
      summary: z.string().min(4),
      topic: z.enum([
        'INFLATION',
        'INTEREST_RATE',
        'INTEREST_RATES',
        'FX',
        'COMMODITY',
        'ENERGY',
        'TRADE',
        'SUPPLY_CHAIN',
        'REGULATION',
        'GEOPOLITICAL',
        'MONETARY',
        'FISCAL',
        'INDUSTRY',
        'MACRO_OUTLOOK',
        'INDUSTRY_NEWS',
      ]),
      industryRelevanceCode: z.string().min(2),
      reliability: z.enum(['OFFICIAL', 'VERIFIED_MEDIA', 'ANALYST']),
      exposureScore: z.number().int().min(0).max(100),
      probabilityScore: z.number().int().min(0).max(100),
      severityScore: z.number().int().min(0).max(100),
      urgencyScore: z.number().int().min(0).max(100),
      durationScore: z.number().int().min(0).max(100),
      industryRelevanceScore: z.number().int().min(0).max(100),
      impactDirection: z.enum(['POSITIVE', 'NEGATIVE', 'NEUTRAL', 'UNCERTAIN']),
      affectedFinancialDriver: z.string().min(2),
      exposureBaseDecimal: z.string().min(1),
      currencyCode: z.enum(['IDR', 'USD', 'SGD', 'EUR', 'JPY', 'AUD']),
      confidence: z.enum(['HIGH', 'MEDIUM', 'LOW']),
      recommendedAction: z.string().min(2),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Input informasi makro tidak valid.', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId ?? null, 'macro', 'create')) {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }

    try {
      const parsedUrl = new URL(d.originalUrl);
      if (parsedUrl.protocol !== 'https:') throw new Error('URL sumber wajib HTTPS.');
    } catch {
      res.status(400).json({ error: 'URL sumber asli harus menggunakan HTTPS yang sah.' });
      return;
    }

    const topicToDbMap: Record<string, string> = {
      MONETARY: 'INTEREST_RATE',
      INTEREST_RATES: 'INTEREST_RATE',
      ENERGY: 'COMMODITY',
      TRADE: 'MACRO_OUTLOOK',
      SUPPLY_CHAIN: 'MACRO_OUTLOOK',
      GEOPOLITICAL: 'MACRO_OUTLOOK',
      FISCAL: 'MACRO_OUTLOOK',
      INDUSTRY: 'INDUSTRY_NEWS',
    };
    const dbTopic = topicToDbMap[d.topic] ?? d.topic;

    const scored = calculateMacroImpactScore({
      exposureScore: d.exposureScore,
      probabilityScore: d.probabilityScore,
      severityScore: d.severityScore,
      urgencyScore: d.urgencyScore,
      durationScore: d.durationScore,
      industryRelevanceScore: d.industryRelevanceScore,
      exposureBaseDecimal: d.exposureBaseDecimal,
      direction: d.impactDirection,
    });

    const id = crypto.randomUUID();
    const retrievalDate = new Date().toISOString();
    db.prepare(
      `INSERT INTO macro_intelligence_items (
        id, tenant_id, company_id, source, original_url, publication_date, retrieval_date,
        headline, summary, topic, industry_relevance_code, reliability, verification_status,
        exposure_score, probability_score, severity_score, urgency_score, duration_score, industry_relevance_score,
        impact_score, impact_direction, affected_financial_driver, exposure_base_decimal, estimated_financial_impact_decimal,
        currency_code, confidence, evidence, recommended_action
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'VERIFIED', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      d.tenantId,
      d.companyId ?? null,
      d.source,
      d.originalUrl,
      d.publicationDate,
      retrievalDate,
      d.headline,
      d.summary,
      dbTopic,
      d.industryRelevanceCode,
      d.reliability,
      d.exposureScore,
      d.probabilityScore,
      d.severityScore,
      d.urgencyScore,
      d.durationScore,
      d.industryRelevanceScore,
      scored.impactScore,
      d.impactDirection,
      d.affectedFinancialDriver,
      d.exposureBaseDecimal,
      scored.estimatedFinancialImpactDecimal,
      d.currencyCode,
      d.confidence,
      `Input terverifikasi oleh ${req.user!.email}`,
      d.recommendedAction
    );

    if (d.companyId) {
      const numScore = Number(scored.impactScore);
      const impactLevel =
        numScore >= 80 ? 'CRITICAL' : numScore >= 60 ? 'HIGH' : numScore >= 40 ? 'MODERATE' : numScore >= 20 ? 'LOW' : 'VERY_LOW';
      db.prepare(
        `INSERT INTO macro_impact_assessments (
           id, tenant_id, company_id, macro_item_id, impact_score, impact_level, impact_direction,
           affected_driver, gross_exposure_decimal, net_exposure_decimal, estimated_financial_impact_decimal,
           currency_code, confidence_score, data_completeness_status, original_impact_score
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        d.tenantId,
        d.companyId,
        id,
        scored.impactScore,
        impactLevel,
        d.impactDirection,
        d.affectedFinancialDriver,
        d.exposureBaseDecimal,
        d.exposureBaseDecimal,
        scored.estimatedFinancialImpactDecimal,
        d.currencyCode,
        d.confidence === 'HIGH' ? 85 : d.confidence === 'MEDIUM' ? 65 : 40,
        Number(d.exposureBaseDecimal) > 0 ? 'COMPLETE' : 'PARTIAL',
        scored.impactScore
      );
    }

    res.status(201).json({ id, impactScore: scored.impactScore, estimatedFinancialImpactDecimal: scored.estimatedFinancialImpactDecimal });
  });

  // Google Gemini AI Financial Analyst + Governance
  router.get('/ai/status', requireAuth(db), (_req, res) => {
    res.json(getAiServiceStatus());
  });

  router.get('/ai/history', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'ai_analyst', 'view');
    if (!scope) return;
    const ph = scope.companyIds.map(() => '?').join(',');
    const logs = db
      .prepare(`SELECT * FROM ai_analysis_logs WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY waktu_analisis DESC LIMIT 25`)
      .all(scope.tenantId, ...scope.companyIds) as Array<Record<string, unknown>>;
    const actionItems = listAiActionItems(db, scope.tenantId, scope.companyIds);

    res.json({
      status: getAiServiceStatus(),
      actionItems,
      history: logs.map((l) => {
        let structured: Record<string, unknown> = {};
        try {
          if (l.structured_output_json && String(l.structured_output_json) !== '{}') {
            structured = JSON.parse(String(l.structured_output_json)) as Record<string, unknown>;
          }
        } catch {
          structured = {};
        }
        return {
          id: String(l.id),
          tenantId: String(l.tenant_id),
          companyId: String(l.company_id),
          userId: String(l.user_id),
          analysisType: String(l.analysis_type),
          promptQuestion: String(l.prompt_question),
          ringkasan: String(l.ringkasan),
          buktiData: JSON.parse(String(l.bukti_data_json)),
          asumsi: JSON.parse(String(l.asumsi_json)),
          tingkatKeyakinan: String(l.tingkat_keyakinan),
          keterbatasan: JSON.parse(String(l.keterbatasan_json)),
          rekomendasi: JSON.parse(String(l.rekomendasi_json)),
          findings: Array.isArray(structured.findings) ? structured.findings : [],
          risks: Array.isArray(structured.risks) ? structured.risks : [],
          promptVersion: String(l.prompt_version ?? '3.0.0'),
          modelIdentifier: String(l.model_identifier ?? 'gemini-4-hydrogen'),
          entityScope: String(l.entity_scope ?? ''),
          periodLabel: String(l.period_label ?? ''),
          reviewStatus: String(l.review_status ?? 'GENERATED'),
          userFeedback: l.user_feedback ? String(l.user_feedback) : null,
          feedbackNote: String(l.feedback_note ?? ''),
          waktuAnalisis: String(l.waktu_analisis),
          correlationId: String(l.correlation_id),
        };
      }),
    });
  });

  router.patch('/ai/:id/review', requireAuth(db), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const log = db.prepare(`SELECT tenant_id, company_id FROM ai_analysis_logs WHERE id = ?`).get(id) as
      | { tenant_id: string; company_id: string }
      | undefined;
    if (!log) {
      res.status(404).json({ error: 'Riwayat analisis AI tidak ditemukan.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, log.tenant_id, log.company_id, 'ai_analyst', 'update')) {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }
    const schema = z.object({ reviewStatus: z.enum(['REVIEWED', 'FLAGGED']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Status review tidak valid.' });
      return;
    }
    const out = reviewAiAnalysis({
      db,
      analysisId: id,
      tenantId: log.tenant_id,
      reviewerId: req.user!.id,
      reviewStatus: parsed.data.reviewStatus,
    });
    res.json(out);
  });

  router.post('/ai/:id/feedback', requireAuth(db), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const log = db.prepare(`SELECT tenant_id, company_id FROM ai_analysis_logs WHERE id = ?`).get(id) as
      | { tenant_id: string; company_id: string }
      | undefined;
    if (!log) {
      res.status(404).json({ error: 'Riwayat analisis AI tidak ditemukan.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, log.tenant_id, log.company_id, 'ai_analyst', 'view')) {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }
    const schema = z.object({
      feedback: z.enum(['HELPFUL', 'NEEDS_REVISION']),
      feedbackNote: z.string().max(400).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Feedback tidak valid.' });
      return;
    }
    const out = submitAiFeedback({
      db,
      analysisId: id,
      tenantId: log.tenant_id,
      feedback: parsed.data.feedback,
      feedbackNote: parsed.data.feedbackNote,
    });
    res.json(out);
  });

  router.post('/ai/:id/action-items', requireAuth(db), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const log = db.prepare(`SELECT tenant_id, company_id FROM ai_analysis_logs WHERE id = ?`).get(id) as
      | { tenant_id: string; company_id: string }
      | undefined;
    if (!log) {
      res.status(404).json({ error: 'Riwayat analisis AI tidak ditemukan.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, log.tenant_id, log.company_id, 'ai_analyst', 'update')) {
      res.status(403).json({ error: 'Akses ditolak untuk membuat action item.' });
      return;
    }
    const schema = z.object({
      title: z.string().min(3),
      description: z.string().min(3),
      priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).default('HIGH'),
      dueDate: z.string().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data action item tidak valid.' });
      return;
    }
    const created = createAiActionItem({
      db,
      tenantId: log.tenant_id,
      companyId: log.company_id,
      analysisId: id,
      ...parsed.data,
      createdBy: req.user!.id,
    });
    res.status(201).json(created);
  });

  router.post('/ai/analyze', requireAuth(db), aiLimiter, async (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      analysisType: z.enum([
        'EXECUTIVE_SUMMARY',
        'CASH_FLOW_ANALYSIS',
        'LIQUIDITY_RISK',
        'SCENARIO_COMPARISON',
        'MACRO_IMPACT',
        'FINANCIAL_QA',
      ]),
      question: z.string().min(3).max(1000),
      reportingCurrency: z.enum(['IDR', 'USD', 'SGD', 'EUR', 'JPY', 'AUD']).optional(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Pertanyaan analisis AI tidak valid.' });
      return;
    }

    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'ai_analyst', 'create')) {
      res.status(403).json({ error: 'Akses ditolak: Anda tidak berwenang menjalankan AI Financial Analyst pada perusahaan ini.' });
      return;
    }

    const companyRow = db.prepare(`SELECT name, industry_code, base_currency FROM companies WHERE id = ? AND tenant_id = ?`).get(d.companyId, d.tenantId) as
      | { name: string; industry_code: string; base_currency: CurrencyCode }
      | undefined;
    if (!companyRow) {
      res.status(404).json({ error: 'Perusahaan tidak ditemukan.' });
      return;
    }

    const repCur = d.reportingCurrency ?? companyRow.base_currency;
    const analytics = buildCompanyFinancialAnalytics({
      db,
      tenantId: d.tenantId,
      companyIds: [d.companyId],
      reportingCurrency: repCur,
    });

    const macroRows = db
      .prepare(`SELECT headline, impact_score, impact_direction, estimated_financial_impact_decimal FROM macro_intelligence_items WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 5`)
      .all(d.tenantId) as Array<Record<string, unknown>>;

    const snapshotRows = db
      .prepare(`SELECT scenario_name, ending_cash_decimal, minimum_cash_decimal, liquidity_gap_decimal, cash_runway_status, cash_runway_months FROM forecast_snapshots WHERE company_id = ? ORDER BY created_at DESC LIMIT 4`)
      .all(d.companyId) as Array<Record<string, unknown>>;

    try {
      const analysis = await runGeminiFinancialAnalysis({
        db,
        tenantId: d.tenantId,
        companyId: d.companyId,
        userId: req.user!.id,
        analysisType: d.analysisType,
        question: d.question,
        verifiedContext: {
          company: companyRow,
          analytics,
          latestMacroIndicators: macroRows,
          latestScenarioSnapshots: snapshotRows,
        },
        correlationId: req.correlationId || '',
      });

      recordAuditLog(db, {
        tenantId: d.tenantId,
        companyId: d.companyId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'RUN_GEMINI_ANALYSIS',
        entity: 'ai_analysis',
        entityId: analysis.id,
        after: { analysisType: d.analysisType, confidence: analysis.tingkatKeyakinan },
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });

      res.status(201).json({ analysis });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gagal menjalankan analisis Google Gemini.',
      });
    }
  });

  // CSV Export with Drill-down Traceability
  router.get('/reports/export-csv', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'reporting', 'export');
    if (!scope) return;
    const txs = loadCashTransactions(db, scope.tenantId, scope.companyIds);
    const rates = loadExchangeRates(db, scope.tenantId);
    const header = 'ID,CompanyID,Date,Direction,Category,LineType,Counterparty,Description,Currency,Amount,Status,ExchangeRateCount\n';
    const lines = txs.map((t) =>
      [
        t.id,
        t.companyId,
        t.transactionDate,
        t.direction,
        t.category,
        t.directLineType,
        `"${t.counterparty.replace(/"/g, '""')}"`,
        `"${t.description.replace(/"/g, '""')}"`,
        t.currencyCode,
        t.amountDecimal,
        t.status,
        rates.length,
      ].join(',')
    );

    recordAuditLog(db, {
      tenantId: scope.tenantId,
      companyId: scope.selectedCompanyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'EXPORT_TRANSACTIONS_CSV',
      entity: 'reporting',
      entityId: scope.selectedCompanyId ?? 'GROUP',
      after: { rowCount: txs.length },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="ctms-cash-transactions.csv"');
    res.send(header + lines.join('\n'));
  });

  return router;
}

export { validateExternalMacroUrl };

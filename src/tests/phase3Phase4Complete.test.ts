import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import crypto from 'crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { createExpressApp } from '../server/appFactory';
import { initDatabase } from '../server/db/database';
import {
  calculateComprehensiveRatios,
  runStressTestEngine,
  type ExtendedFinancialStatementInput,
  type StressScenarioType,
} from '../lib/financial-engine/ratiosAndStressEngine';
import {
  calculateCommodityNetExposures,
  calculateFourDomainSensitivity,
  evaluateMacroConfidenceAndCompleteness,
} from '../lib/financial-engine/commoditySensitivityEngine';
import { calculateConfigurableMacroScore } from '../lib/financial-engine/phase3Engine';
import { safeDiv } from '../lib/financial-engine/decimalUtils';
import { getGovernedFormulaRegistry } from '../lib/financial-engine/registry';
import { INDUSTRY_TEMPLATES } from '../config/industryTemplates';

let db: DatabaseSync;
let server: http.Server;
let baseUrl: string;
let tempDbPath: string;

async function reqJson(
  method: string,
  route: string,
  body?: unknown,
  token?: string,
  extraHeaders?: Record<string, string>
): Promise<{ status: number; data: Record<string, unknown>; text: string }> {
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(extraHeaders ?? {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(text) as Record<string, unknown>;
  } catch {
    data = {};
  }
  return { status: res.status, data, text };
}

beforeAll(async () => {
  tempDbPath = path.join(os.tmpdir(), `ctms-p3p4-complete-${Date.now()}.db`);
  db = initDatabase(tempDbPath);
  const app = createExpressApp(db);
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  db.close();
  if (fs.existsSync(tempDbPath)) fs.unlinkSync(tempDbPath);
});

describe('Phase 3 & Phase 4 Unit Tests (Formulas, Zero-Division, 16 Ratios, 12 Stress, 19 Templates, Non-Overlapping Commodities)', () => {
  const currStmt: ExtendedFinancialStatementInput = {
    id: 'stmt-curr',
    tenantId: 't-unit',
    companyId: 'c-unit',
    periodCode: '2026-11',
    currencyCode: 'IDR',
    revenue: '1200000000.00',
    creditSales: '900000000.00',
    cogs: '720000000.00',
    creditPurchases: '600000000.00',
    opex: '240000000.00',
    depreciation: '30000000.00',
    amortization: '10000000.00',
    interestIncome: '5000000.00',
    interestExpense: '40000000.00',
    taxExpense: '44000000.00',
    netIncome: '156000000.00',
    nonCashExpenses: '40000000.00',
    nonCashGains: '0.00',
    changeInOperatingWorkingCapital: '15000000.00',
    currentAssets: '800000000.00',
    inventory: '200000000.00',
    prepaidExpenses: '50000000.00',
    tradeReceivables: '150000000.00',
    currentLiabilities: '400000000.00',
    tradePayables: '120000000.00',
    longTermDebt: '400000000.00',
    totalAssets: '2000000000.00',
    totalDebt: '600000000.00',
    totalEquity: '1000000000.00',
    averageInvestedCapital: '1500000000.00',
    nopat: '187200000.00',
    capex: '80000000.00',
    periodDays: 365,
    fixedCost: '240000000.00',
    variableCostRatio: '0.60',
    openingInventory: '160000000.00',
    openingTradeReceivables: '150000000.00',
    openingTradePayables: '100000000.00',
    openingTotalAssets: '1600000000.00',
    openingTotalEquity: '900000000.00',
    updatedAt: '2026-11-30T00:00:00Z',
  };

  const prevStmt: ExtendedFinancialStatementInput = {
    ...currStmt,
    id: 'stmt-prev',
    periodCode: '2026-10',
    revenue: '1000000000.00',
    totalAssets: '1600000000.00',
    totalEquity: '900000000.00',
    inventory: '160000000.00',
    tradeReceivables: '150000000.00',
    tradePayables: '100000000.00',
  };

  it('computes all 16 Financial Ratios accurately using average balances when opening balance exists', () => {
    const report = calculateComprehensiveRatios({
      statement: currStmt,
      previousStatement: prevStmt,
      availableCash: '250000000.00',
      totalDebtOutstanding: '600000000.00',
      annualizedInterestExpense: '40000000.00',
      ocfDirect: '240000000.00',
      entityName: 'PT Unit Test Tbk',
      reportingCurrency: 'IDR',
      rates: [],
    });

    expect(report.ratios).toHaveLength(16);
    expect(report.usedOpeningBalanceAverage).toBe(true);
    expect(report.summaryCounts.available).toBe(16);

    const byCode = new Map(report.ratios.map((r) => [r.code, r]));
    expect(byCode.get('CURRENT_RATIO')?.result).toBe('2.00');
    expect(byCode.get('QUICK_RATIO')?.result).toBe('1.38');
    expect(byCode.get('CASH_RATIO')?.result).toBe('0.63');
    expect(byCode.get('DEBT_TO_EQUITY')?.result).toBe('0.60');
    expect(byCode.get('DEBT_RATIO')?.result).toBe('0.30');
    expect(byCode.get('INTEREST_COVERAGE')?.result).toBe('6.00');
    expect(byCode.get('DSCR')?.result).toBe('2.40');
    expect(byCode.get('GROSS_PROFIT_MARGIN')?.result).toBe('40.00');
    expect(byCode.get('OPERATING_PROFIT_MARGIN')?.result).toBe('20.00');
    expect(byCode.get('NET_PROFIT_MARGIN')?.result).toBe('13.00');
    expect(byCode.get('RETURN_ON_ASSETS')?.result).toBe('8.67');
    expect(byCode.get('RETURN_ON_EQUITY')?.result).toBe('16.42');
    expect(byCode.get('ASSET_TURNOVER')?.result).toBe('0.67');
    expect(byCode.get('INVENTORY_TURNOVER')?.result).toBe('4.00');
    expect(byCode.get('RECEIVABLE_TURNOVER')?.result).toBe('6.00');
    expect(byCode.get('PAYABLE_TURNOVER')?.result).toBe('5.45');
  });

  it('guards zero denominators explicitly with null & N/A reasons instead of Infinity or NaN', () => {
    expect(safeDiv('1000', '0')).toBeNull();

    const zeroStmt: ExtendedFinancialStatementInput = {
      ...currStmt,
      revenue: '0.00',
      currentLiabilities: '0.00',
      totalEquity: '0.00',
      interestExpense: '0.00',
      inventory: '0.00',
      creditPurchases: '0.00',
      openingInventory: null,
      openingTotalEquity: null,
    };

    const report = calculateComprehensiveRatios({
      statement: zeroStmt,
      previousStatement: null,
      availableCash: '0.00',
      totalDebtOutstanding: '100000000.00',
      annualizedInterestExpense: '0.00',
      ocfDirect: '0.00',
      entityName: 'PT Zero Guard',
      reportingCurrency: 'IDR',
      rates: [],
    });

    for (const r of report.ratios) {
      if (r.result !== null) {
        expect(Number.isFinite(Number(r.result))).toBe(true);
      } else {
        expect(r.naReason).toBeTruthy();
        expect(r.dataQualityStatus).toBe('INSUFFICIENT_DATA');
      }
    }
    const currentRatio = report.ratios.find((r) => r.code === 'CURRENT_RATIO');
    expect(currentRatio?.result).toBeNull();
    expect(currentRatio?.naReason).toContain('N/A');
  });

  it('executes all 12 Stress Test scenarios cleanly with severity, covenant breaches, and mitigations', () => {
    const types: StressScenarioType[] = [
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
    ];

    for (const stressType of types) {
      const out = runStressTestEngine(
        {
          currencyCode: 'IDR',
          availableCash: '500000000.00',
          minimumOperatingCash: '300000000.00',
          annualRevenue: '3600000000.00',
          annualCogs: '2160000000.00',
          annualOpex: '720000000.00',
          totalDebt: '1200000000.00',
          annualInterestExpense: '108000000.00',
          tradeReceivables: '450000000.00',
          netFxExposure: '-200000000.00',
          netCommodityExposure: '-180000000.00',
          currentRatio: '1.35',
          dscr: '1.40',
          debtToEquity: '1.20',
          totalEquity: '1000000000.00',
          currentLiabilities: '600000000.00',
          currentAssets: '810000000.00',
          maturingDebt12M: '300000000.00',
        },
        { stressType, scenarioName: `Unit ${stressType}` }
      );
      expect(out.stressType).toBe(stressType);
      expect(['LOW', 'MODERATE', 'HIGH', 'CRITICAL']).toContain(out.riskSeverity);
      expect(out.mitigationOptions.length).toBeGreaterThan(0);
      expect(out.affectedVariables.length).toBeGreaterThan(0);
    }
  });

  it('prevents double-counting across commodity layers (Committed = MAX(Physical, Contracted) + incremental Forecast - Hedged) and ignores mismatched units', () => {
    const summaries = calculateCommodityNetExposures({
      reportingCurrency: 'USD',
      rates: [],
      shockPct: '10.00',
      referencePricesByCommodityId: {
        cpo: { price: '1000.00', currency: 'USD', unit: 'MT' },
      },
      entries: [
        {
          id: 'e1',
          commodityId: 'cpo',
          commodityCode: 'CRUDE_PALM_OIL',
          commodityName: 'Crude Palm Oil',
          standardUnit: 'MT',
          exposureLayer: 'PHYSICAL',
          direction: 'PURCHASE',
          volumeDecimal: '100.00',
          unit: 'MT',
          priceAssumptionDecimal: '1000.00',
          currencyCode: 'USD',
          exposurePeriod: '2026-Q4',
        },
        {
          id: 'e2',
          commodityId: 'cpo',
          commodityCode: 'CRUDE_PALM_OIL',
          commodityName: 'Crude Palm Oil',
          standardUnit: 'MT',
          exposureLayer: 'CONTRACTED',
          direction: 'PURCHASE',
          volumeDecimal: '120.00',
          unit: 'MT',
          priceAssumptionDecimal: '1000.00',
          currencyCode: 'USD',
          exposurePeriod: '2026-Q4',
        },
        {
          id: 'e3',
          commodityId: 'cpo',
          commodityCode: 'CRUDE_PALM_OIL',
          commodityName: 'Crude Palm Oil',
          standardUnit: 'MT',
          exposureLayer: 'FORECAST',
          direction: 'PURCHASE',
          volumeDecimal: '150.00',
          unit: 'MT',
          priceAssumptionDecimal: '1000.00',
          currencyCode: 'USD',
          exposurePeriod: '2026-Q4',
        },
        {
          id: 'e4',
          commodityId: 'cpo',
          commodityCode: 'CRUDE_PALM_OIL',
          commodityName: 'Crude Palm Oil',
          standardUnit: 'MT',
          exposureLayer: 'HEDGED',
          direction: 'PURCHASE',
          volumeDecimal: '50.00',
          unit: 'MT',
          priceAssumptionDecimal: '1000.00',
          currencyCode: 'USD',
          exposurePeriod: '2026-Q4',
        },
        // Mismatched unit BBL must NOT blindly sum into MT
        {
          id: 'e5',
          commodityId: 'cpo',
          commodityCode: 'CRUDE_PALM_OIL',
          commodityName: 'Crude Palm Oil',
          standardUnit: 'MT',
          exposureLayer: 'PHYSICAL',
          direction: 'PURCHASE',
          volumeDecimal: '999.00',
          unit: 'BBL',
          priceAssumptionDecimal: '1000.00',
          currencyCode: 'USD',
          exposurePeriod: '2026-Q4',
        },
      ],
    });

    expect(summaries).toHaveLength(1);
    const s = summaries[0];
    // Non-overlapping: Committed = max(100, 120) = 120; incremental forecast = max(0, 150 - 120) = 30 -> total gross buyer = -150MT
    expect(s.grossCommercialNetVol).toBe('-150.00');
    // After 50MT hedge -> net -100MT, hedge coverage 50/150 = 33.33%
    expect(s.netExposureVol).toBe('-100.00');
    expect(s.hedgeCoveragePct).toBe('33.33');
    expect(s.netExposureValueReporting).toBe('-100000.00');
    expect(s.customSensitivityImpact).toBe('-10000.00');
  });

  it('computes Unified 4-Domain Sensitivity labeled strictly as ESTIMATE_ONLY', () => {
    for (const domain of ['FX', 'INTEREST_RATE', 'COMMODITY', 'INFLATION'] as const) {
      const res = calculateFourDomainSensitivity({
        domain,
        analysisName: `Unit ${domain}`,
        currencyCode: 'IDR',
        netFxExposureDecimal: '-400000000.00',
        fxMovementPct: '5.00',
        floatingDebtDecimal: '1000000000.00',
        fixedDebtDecimal: '500000000.00',
        rateShockBps: '100',
        currentAnnualDebtServiceDecimal: '220000000.00',
        commodityPurchaseValueDecimal: '300000000.00',
        commoditySalesValueDecimal: '0.00',
        commodityPriceChangePct: '10.00',
        annualRevenueDecimal: '2400000000.00',
        operatingExpenseDecimal: '360000000.00',
        laborCostDecimal: '240000000.00',
        procurementCostDecimal: '400000000.00',
        inflationShockPct: '5.00',
        sellingPricePassThroughPct: '25.00',
      });
      expect(res.classification).toBe('ESTIMATE_ONLY');
      expect(res.scenarioComparison.length).toBe(5);
      expect(res.limitationsText.length).toBeGreaterThan(10);
    }
  });

  it('validates 19 industry templates, macro 100% weight normalization, and governed formula registry', () => {
    expect(INDUSTRY_TEMPLATES.length).toBe(19);
    expect(INDUSTRY_TEMPLATES.some((t) => t.code === 'PROFESSIONAL_SERVICES')).toBe(true);

    const macro = calculateConfigurableMacroScore({
      exposureScore: 80,
      probabilityScore: 70,
      severityScore: 60,
      urgencyScore: 50,
      durationScore: 50,
      industryRelevanceScore: 80,
      grossExposureDecimal: '1000000000.00',
      hedgedPct: '25.00',
      sensitivityPct: '12.00',
      direction: 'NEGATIVE',
    });
    const sumWeights =
      macro.normalizedWeightsUsed.exposure +
      macro.normalizedWeightsUsed.probability +
      macro.normalizedWeightsUsed.severity +
      macro.normalizedWeightsUsed.urgency +
      macro.normalizedWeightsUsed.duration +
      macro.normalizedWeightsUsed.industryRelevance;
    expect(Math.round(sumWeights)).toBe(100);

    const conf = evaluateMacroConfidenceAndCompleteness({
      hasOfficialSource: false,
      hasExposureData: false,
      isStaleData: true,
      hasHistoricalSeries: false,
    });
    expect(conf.dataCompletenessStatus).toBe('INSUFFICIENT');
    expect(conf.confidenceLabel).toBe('LOW');

    const registry = getGovernedFormulaRegistry();
    expect(registry.length).toBeGreaterThanOrEqual(18);
    expect(registry.every((f) => f.id && f.version && f.testCases.length >= 1)).toBe(true);
  });
});

describe('Phase 3 & Phase 4 Integration, Security, Integrity, 13-Step E2E & Performance Benchmark', () => {
  let tenantAToken = '';
  let viewerToken = '';
  let tenantBToken = '';
  let tenantAId = '';
  let groupAId = '';
  let compAId = '';
  let bankAId = '';
  let actorAId = '';
  let tenantBId = '';
  let compBId = '';

  let budgetVersionId = '';
  let scenarioMgmtId = '';
  let scenarioBaseId = '';
  let forecastVersionId = '';
  let macroAssessmentId = '';
  let commodityId = '';
  let commodityExpId = '';

  it('1-2. Bootstraps Tenant A + Tenant B, signs in via PIN auth, and switches organization/entity context', async () => {
    const bootA = await reqJson('POST', '/api/auth/bootstrap-admin', {
      fullName: 'CFO Alpha Enterprise',
      username: 'cfoalpha',
      pin: '123456',
      tenantName: 'PT Alpha Nusantara Holding',
      groupName: 'Alpha Group',
      companyName: 'PT Alpha Manufaktur',
      industryCode: 'MANUFACTURING',
      baseCurrency: 'IDR',
      seedDemo: true,
    });
    expect(bootA.status).toBe(201);

    const pinLogin = await reqJson('POST', '/api/auth/pin-login', {
      identifier: 'cfoalpha',
      pin: '123456',
    });
    expect(pinLogin.status).toBe(200);
    tenantAToken = String(pinLogin.data.token);
    const meRes = await reqJson('GET', '/api/auth/me', undefined, tenantAToken);
    expect(meRes.status).toBe(200);
    actorAId = String((meRes.data.user as { id: string }).id);

    const orgA = await reqJson('GET', '/api/org/context', undefined, tenantAToken);
    const tenantsA = orgA.data.tenants as Array<{ id: string }>;
    const groupsA = orgA.data.groups as Array<{ id: string }>;
    const companiesA = orgA.data.companies as Array<{ id: string; tenantId: string }>;
    tenantAId = tenantsA[0].id;
    groupAId = groupsA[0].id;
    compAId = companiesA.find((c) => c.tenantId === tenantAId)!.id;

    // Seed/ensure bank account & viewer user
    const accRes = await reqJson('GET', `/api/cash/accounts?tenantId=${tenantAId}&companyId=${compAId}`, undefined, tenantAToken);
    const accs = (accRes.data.accounts as Array<{ id: string }>) || [];
    if (accs.length > 0) {
      bankAId = accs[0].id;
    } else {
      const bankCreate = await reqJson(
        'POST',
        '/api/cash/accounts',
        {
          tenantId: tenantAId,
          companyId: compAId,
          bankName: 'Bank Mandiri',
          accountAlias: 'Operasional Alpha',
          accountNumber: '111222333444',
          currencyCode: 'IDR',
          accountType: 'OPERATING',
          openingBalanceDecimal: '2500000000.00',
        },
        tenantAToken
      );
      expect(bankCreate.status).toBe(201);
      bankAId = String((bankCreate.data.account as { id: string }).id);
    }

    const viewerCreate = await reqJson(
      'POST',
      '/api/governance/users',
      {
        tenantId: tenantAId,
        groupId: groupAId,
        fullName: 'Audit Viewer A',
        username: 'vieweralpha',
        pin: '654321',
        roleCode: 'EXECUTIVE_VIEWER',
        scope: 'GROUP',
      },
      tenantAToken
    );
    expect(viewerCreate.status).toBe(201);

    const viewerLogin = await reqJson('POST', '/api/auth/pin-login', { identifier: 'vieweralpha', pin: '654321' });
    expect(viewerLogin.status).toBe(200);
    viewerToken = String(viewerLogin.data.token);

    // Provision completely isolated Tenant B + Owner B and authenticate via PIN login
    tenantBId = crypto.randomUUID();
    const groupBId = crypto.randomUUID();
    compBId = crypto.randomUUID();
    const userBId = crypto.randomUUID();
    const { hashPassword } = await import('../server/security/auth');
    const pinHashB = hashPassword('998877');
    db.prepare(`INSERT INTO tenants (id, name, code, default_currency, is_demo) VALUES (?, 'PT Beta Rival Holding', 'BETA-01', 'IDR', 0)`).run(tenantBId);
    db.prepare(`INSERT INTO corporate_groups (id, tenant_id, name, code, reporting_currency) VALUES (?, ?, 'Beta Group', 'BETA-GRP', 'IDR')`).run(groupBId, tenantBId);
    db.prepare(
      `INSERT INTO companies (id, tenant_id, group_id, name, legal_entity_name, code, industry_code, base_currency)
       VALUES (?, ?, ?, 'PT Beta Trading', 'PT Beta Trading Tbk', 'BETA', 'TRADING', 'IDR')`
    ).run(compBId, tenantBId, groupBId);
    db.prepare(
      `INSERT INTO users (id, email, username, full_name, password_hash, pin_hash, is_active, status)
       VALUES (?, 'cfobeta@beta.local', 'cfobeta', 'CFO Beta Isolated', 'disabled', ?, 1, 'ACTIVE')`
    ).run(userBId, pinHashB);
    db.prepare(
      `INSERT INTO memberships (id, tenant_id, user_id, group_id, company_id, role_code, scope, approval_limit_decimal)
       VALUES (?, ?, ?, ?, NULL, 'GROUP_CFO', 'GROUP', '999999999999.00')`
    ).run(crypto.randomUUID(), tenantBId, userBId, groupBId);

    const loginB = await reqJson('POST', '/api/auth/pin-login', { identifier: 'cfobeta', pin: '998877' });
    expect(loginB.status).toBe(200);
    tenantBToken = String(loginB.data.token);
  });

  it('3-5. Creates Budget Draft, edits draft, creates CAPEX/OPEX/Revenue plans, approves Cash Transaction, and syncs Actuals', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const periodCode = today.slice(0, 7);

    const createBudget = await reqJson(
      'POST',
      '/api/phase2/budgeting/versions',
      {
        tenantId: tenantAId,
        companyId: compAId,
        budgetCode: 'BUD-2026-Q4',
        budgetName: 'Anggaran Operasional Q4 2026',
        budgetType: 'MONTHLY',
        fiscalYear: today.slice(0, 4),
        periodCode,
        currencyCode: 'IDR',
        lines: [
          {
            costCenterCode: 'CC-OPS',
            categoryName: 'Bahan Baku & Operasional',
            accountNature: 'EXPENSE',
            budgetDecimal: '500000000.00',
          },
          {
            costCenterCode: 'CC-SLS',
            categoryName: 'Penjualan Utama',
            accountNature: 'REVENUE',
            budgetDecimal: '1200000000.00',
          },
        ],
      },
      tenantAToken
    );
    expect(createBudget.status).toBe(201);
    budgetVersionId = String(createBudget.data.id);

    // Edit draft budget & record revision history
    const editBudget = await reqJson(
      'PUT',
      `/api/phase2/budgeting/versions/${budgetVersionId}`,
      {
        budgetName: 'Anggaran Operasional Q4 2026 (Revisi Draft)',
        budgetScope: 'COMPANY',
        reason: 'Penyesuaian target kapasitas produksi Q4',
        lines: [
          {
            costCenterCode: 'CC-OPS',
            categoryName: 'Bahan Baku & Operasional',
            accountNature: 'EXPENSE',
            budgetDecimal: '450000000.00',
            utilizationAlertPct: '85.00',
          },
          {
            costCenterCode: 'CC-SLS',
            categoryName: 'Penjualan Utama',
            accountNature: 'REVENUE',
            budgetDecimal: '1300000000.00',
          },
        ],
      },
      tenantAToken
    );
    expect(editBudget.status).toBe(200);

    // Sub-plans (CAPEX / OPEX / REVENUE)
    const capexRes = await reqJson(
      'POST',
      '/api/phase2/budgeting/capex',
      {
        tenantId: tenantAId,
        companyId: compAId,
        budgetVersionId,
        projectName: 'Mesin Pengemasan Otomatis',
        assetCategory: 'MACHINERY',
        currencyCode: 'IDR',
        plannedAmountDecimal: '350000000.00',
        investmentDate: today,
        usefulLifeYears: 8,
      },
      tenantAToken
    );
    expect(capexRes.status).toBe(201);

    const opexRes = await reqJson(
      'POST',
      '/api/phase2/budgeting/opex',
      {
        tenantId: tenantAId,
        companyId: compAId,
        budgetVersionId,
        costCenterCode: 'CC-OPS',
        expenseCategory: 'Listrik & Utilitas Pabrik',
        periodCode,
        currencyCode: 'IDR',
        plannedAmountDecimal: '45000000.00',
      },
      tenantAToken
    );
    expect(opexRes.status).toBe(201);

    const revRes = await reqJson(
      'POST',
      '/api/phase2/budgeting/revenue',
      {
        tenantId: tenantAId,
        companyId: compAId,
        budgetVersionId,
        streamName: 'Kontrak Manufaktur B2B',
        periodCode,
        currencyCode: 'IDR',
        volumeDecimal: '1000.00',
        unitPriceDecimal: '1300000.00',
      },
      tenantAToken
    );
    expect(revRes.status).toBe(201);

    // Record and auto-approve an actual expense cash_transaction matching periodCode
    const txOut = await reqJson(
      'POST',
      '/api/cash/transactions',
      {
        tenantId: tenantAId,
        companyId: compAId,
        bankAccountId: bankAId,
        direction: 'OUTFLOW',
        category: 'OPERATING',
        directLineType: 'SUPPLIER_PAYMENT',
        description: 'Pembayaran bahan baku batch Q4',
        counterparty: 'PT Pemasok Bahan Baku',
        currencyCode: 'IDR',
        amountDecimal: '400000000.00',
        transactionDate: today,
        autoApprove: true,
      },
      tenantAToken
    );
    expect(txOut.status).toBe(201);
    expect(txOut.data.status).toBe('APPROVED');

    const syncAct = await reqJson(
      'POST',
      `/api/phase2/budgeting/versions/${budgetVersionId}/sync-actuals`,
      {},
      tenantAToken
    );
    expect(syncAct.status).toBe(200);
    expect(Number(syncAct.data.totalActual)).toBeGreaterThanOrEqual(400000000);

    const budOv = await reqJson(
      'GET',
      `/api/phase2/budgeting/overview?tenantId=${tenantAId}&companyId=${compAId}`,
      undefined,
      tenantAToken
    );
    expect(budOv.status).toBe(200);
    expect((budOv.data.utilizationSummary as { overspendingAlerts: unknown[] }).overspendingAlerts.length).toBeGreaterThanOrEqual(1);
    expect((budOv.data.budgetRevisions as unknown[]).length).toBeGreaterThanOrEqual(1);
  });

  it('6-7. Generates Hybrid Cash Forecast (with anti-double-counting cutoff) and compares BASE vs MANAGEMENT scenarios', async () => {
    const startDate = new Date().toISOString().slice(0, 10);
    const fc = await reqJson(
      'POST',
      '/api/phase2/forecasting/generate',
      {
        tenantId: tenantAId,
        companyId: compAId,
        modelName: 'Proyeksi Kas Hybrid Q4 E2E',
        granularity: 'WEEKLY',
        cashFlowMethod: 'HYBRID',
        forecastMethod: 'DRIVER_BASED',
        forecastCategory: 'HYBRID_CASH_FLOW',
        currencyCode: 'IDR',
        startDate,
        horizonCount: 13,
        scenarioType: 'BASE',
        ownerName: 'CFO Alpha',
      },
      tenantAToken
    );
    expect(fc.status).toBe(201);
    forecastVersionId = String(fc.data.versionId);
    expect(fc.data.forecastMethod).toBe('DRIVER_BASED');
    expect(fc.data.forecastCategory).toBe('HYBRID_CASH_FLOW');
    expect(fc.data.confidenceBreakdown).toBeTruthy();

    const compareFc = await reqJson(
      'POST',
      `/api/phase2/forecasting/versions/${forecastVersionId}/compare-actual`,
      {},
      tenantAToken
    );
    expect(compareFc.status).toBe(200);

    // Simulate BASE & MANAGEMENT scenarios
    const baseSim = await reqJson(
      'POST',
      '/api/scenarios/simulate',
      {
        tenantId: tenantAId,
        companyId: compAId,
        name: 'Base Case Q4',
        scenarioType: 'BASE',
        horizonMonths: 12,
        assumptions: {
          revenueGrowthPct: '6.0',
          cogsPct: '58.0',
          fxShockPct: '0.0',
          interestRateShockBps: '0',
          dsoDays: '42',
          dpoDays: '48',
          dioDays: '35',
        },
        publishSnapshot: true,
      },
      tenantAToken
    );
    expect(baseSim.status).toBe(201);
    scenarioBaseId = String(baseSim.data.scenarioId);

    const mgmtSim = await reqJson(
      'POST',
      '/api/scenarios/simulate',
      {
        tenantId: tenantAId,
        companyId: compAId,
        name: 'Management Case Q4 Extended',
        scenarioType: 'MANAGEMENT',
        horizonMonths: 12,
        assumptions: {
          revenueGrowthPct: '11.5',
          salesVolumePct: '8.0',
          sellingPricePct: '3.5',
          cogsPct: '56.0',
          opexInflationPct: '4.5',
          fxShockPct: '3.0',
          interestRateShockBps: '50',
          commodityPriceShockPct: '6.0',
          inflationPct: '3.8',
          dsoDays: '38',
          dpoDays: '50',
          dioDays: '32',
          collectionDelayDays: '0',
          paymentDelayDays: '5',
        },
        publishSnapshot: true,
      },
      tenantAToken
    );
    expect(mgmtSim.status).toBe(201);
    scenarioMgmtId = String(mgmtSim.data.scenarioId);

    const compScen = await reqJson(
      'POST',
      '/api/scenarios/compare',
      {
        tenantId: tenantAId,
        companyId: compAId,
        baseScenarioId: scenarioBaseId,
        targetScenarioIds: [scenarioMgmtId],
        comparisonName: 'Perbandingan Base vs Management Q4',
      },
      tenantAToken
    );
    expect(compScen.status, JSON.stringify(compScen.data)).toBe(201);
    expect((compScen.data.matrix as unknown[]).length).toBe(2);
  });

  it('8-9. Syncs Frankfurter FX (mocked fetch), creates/overrides Macro Assessment w/ audit, pulls Phase 4 drivers, configures Industry & Commodity/4D Sensitivity', async () => {
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('api.frankfurter.app')) {
        return new Response(
          JSON.stringify({
            amount: 1,
            base: 'USD',
            date: new Date().toISOString().slice(0, 10),
            rates: { IDR: 15925.5, EUR: 0.921, SGD: 1.342 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return origFetch(input, init);
    }) as typeof fetch;

    try {
      const fxSync = await reqJson(
        'POST',
        '/api/macro/sync-fx-frankfurter',
        { tenantId: tenantAId, companyId: compAId },
        tenantAToken
      );
      expect(fxSync.status).toBe(201);
      expect(Array.isArray(fxSync.data.ratesUpdated)).toBe(true);
      expect((fxSync.data.ratesUpdated as unknown[]).length).toBeGreaterThanOrEqual(3);
    } finally {
      globalThis.fetch = origFetch;
    }

    // Create macro intelligence item -> triggers assessment record
    const macroAdd = await reqJson(
      'POST',
      '/api/macro/items',
      {
        tenantId: tenantAId,
        companyId: compAId,
        source: 'Bank Indonesia Press Release',
        originalUrl: 'https://www.bi.go.id/id/publikasi/ruang-media/news-release/',
        publicationDate: new Date().toISOString().slice(0, 10),
        headline: 'Rapat Dewan Gubernur BI mempertahankan suku bunga acuan dan memantau nilai tukar',
        summary: 'Stabilitas nilai tukar USD/IDR dan suku bunga korporasi berdampak pada pembiayaan modal kerja.',
        topic: 'MONETARY',
        industryRelevanceCode: 'MANUFACTURING',
        reliability: 'OFFICIAL',
        exposureScore: 78,
        probabilityScore: 80,
        severityScore: 70,
        urgencyScore: 65,
        durationScore: 60,
        industryRelevanceScore: 85,
        impactDirection: 'NEGATIVE',
        affectedFinancialDriver: 'INTEREST_EXPENSE',
        exposureBaseDecimal: '1000000000.00',
        currencyCode: 'IDR',
        confidence: 'HIGH',
        recommendedAction: 'Tinjau fasilitas kredit modal kerja floating dan lindung nilai valas.',
      },
      tenantAToken
    );
    expect(macroAdd.status, JSON.stringify(macroAdd.data)).toBe(201);

    const macroDash = await reqJson(
      'GET',
      `/api/macro/dashboard?tenantId=${tenantAId}&companyId=${compAId}`,
      undefined,
      tenantAToken
    );
    expect(macroDash.status).toBe(200);
    const assessments = macroDash.data.assessments as Array<{ id: string }>;
    expect(assessments.length).toBeGreaterThan(0);
    macroAssessmentId = assessments[0].id;

    // Manual override with mandatory audit reason
    const overrideRes = await reqJson(
      'PATCH',
      `/api/macro/assessments/${macroAssessmentId}/override`,
      {
        newImpactScore: '82.50',
        newImpactLevel: 'CRITICAL',
        overrideReason: 'Eksposur kredit modal kerja floating perusahaan meningkat pada Q4',
      },
      tenantAToken
    );
    expect(overrideRes.status).toBe(200);
    expect(overrideRes.data.impactScore).toBe('82.50');
    expect(overrideRes.data.impactLevel).toBe('CRITICAL');

    // Configure company industry profile (PROFESSIONAL_SERVICES -> test configurable 19 templates)
    const indProfile = await reqJson(
      'PUT',
      '/api/phase2/industries/company/profile',
      {
        tenantId: tenantAId,
        companyId: compAId,
        industryCode: 'MANUFACTURING',
        savedProfileName: 'Manufaktur Ekspor-Impor Q4',
        enabledIndicators: ['USD_IDR', 'BI_RATE', 'ID_INFLATION', 'COAL_NEWCASTLE'],
        exposureParams: { fxSensitivityPct: '18.00', commoditySensitivityPct: '14.00' },
        customDrivers: { capacityUtilizationPct: '84.50' },
      },
      tenantAToken
    );
    expect(indProfile.status).toBe(200);

    // Commodity master / price / non-overlapping exposures
    const cmdOv = await reqJson(
      'GET',
      `/api/phase3/commodities/overview?tenantId=${tenantAId}&companyId=${compAId}&currency=USD`,
      undefined,
      tenantAToken
    );
    expect(cmdOv.status).toBe(200);
    const commodities = cmdOv.data.commodities as Array<{ id: string; code: string; standard_unit: string; default_currency: string }>;
    expect(commodities.length).toBeGreaterThan(0);
    commodityId = commodities[0].id;

    const expCreate = await reqJson(
      'POST',
      '/api/phase3/commodities/exposures',
      {
        tenantId: tenantAId,
        companyId: compAId,
        commodityId,
        exposureLayer: 'PHYSICAL',
        direction: 'PURCHASE',
        volumeDecimal: '120.00',
        unit: commodities[0].standard_unit,
        priceAssumptionDecimal: '850.00',
        currencyCode: commodities[0].default_currency,
        exposurePeriod: '2026-Q4',
        hedgedRatioPct: '25.00',
      },
      tenantAToken
    );
    expect(expCreate.status).toBe(201);
    commodityExpId = String(expCreate.data.id);

    // Run 4-domain sensitivity analyses
    for (const domain of ['FX', 'INTEREST_RATE', 'COMMODITY', 'INFLATION'] as const) {
      const sens = await reqJson(
        'POST',
        '/api/phase3/sensitivity/analyses',
        {
          tenantId: tenantAId,
          companyId: compAId,
          domain,
          analysisName: `Sensitivitas ${domain} Q4`,
          currencyCode: 'IDR',
        },
        tenantAToken
      );
      expect(sens.status).toBe(201);
      expect(sens.data.classification).toBe('ESTIMATE_ONLY');
    }

    // Apply Phase 4 integrated macro + commodity + industry drivers into Scenario Engine
    const applyDrivers = await reqJson(
      'POST',
      '/api/phase3/integration/apply-macro-drivers',
      {
        tenantId: tenantAId,
        companyId: compAId,
        scenarioId: scenarioMgmtId,
      },
      tenantAToken
    );
    expect(applyDrivers.status).toBe(201);
    expect(applyDrivers.data.scenarioId).toBe(scenarioMgmtId);
    expect((applyDrivers.data.drivers as Record<string, unknown>).industryCode).toBe('MANUFACTURING');
  });

  it('10-13. Runs COMBINED_STRESS, COA Mapping, Governance Formulas, Integrated Executive Dashboard, Ratios Drill-Down & CSV Export', async () => {
    const stressRun = await reqJson(
      'POST',
      '/api/phase3/stress-tests/run',
      {
        tenantId: tenantAId,
        companyId: compAId,
        currencyCode: 'IDR',
        stressType: 'COMBINED_STRESS',
        scenarioName: 'E2E Combined Stress Q4',
        revenueDeclinePct: '18.0',
        collectionDelayDays: 25,
        interestRateHikeBps: '200',
        fxDepreciationPct: '10.0',
        commodityShockPct: '15.0',
      },
      tenantAToken
    );
    expect(stressRun.status).toBe(201);
    expect(stressRun.data.stressType).toBe('COMBINED_STRESS');

    const coaListRes = await reqJson(
      'GET',
      `/api/phase3/coa-mappings?tenantId=${tenantAId}&companyId=${compAId}`,
      undefined,
      tenantAToken
    );
    expect(coaListRes.status).toBe(200);
    const coas = coaListRes.data.coaList as Array<{ id: string }>;
    if (coas.length > 0) {
      const mapPut = await reqJson(
        'PUT',
        '/api/phase3/coa-mappings',
        {
          tenantId: tenantAId,
          companyId: compAId,
          coaId: coas[0].id,
          statementBucket: 'REVENUE',
          signMultiplier: 1,
          isOperatingWc: false,
        },
        tenantAToken
      );
      expect(mapPut.status).toBe(200);
    }

    const govRes = await reqJson('GET', '/api/phase3/governance/formulas', undefined, tenantAToken);
    expect(govRes.status).toBe(200);
    expect((govRes.data.definitions as unknown[]).length).toBeGreaterThanOrEqual(18);

    const execDash = await reqJson(
      'GET',
      `/api/phase3/executive/integrated-overview?tenantId=${tenantAId}&companyId=${compAId}&currency=IDR`,
      undefined,
      tenantAToken
    );
    expect(execDash.status).toBe(200);
    expect((execDash.data.comprehensiveRatios as { ratios: unknown[] }).ratios).toHaveLength(16);
    expect((execDash.data.stressSummary as unknown[]).length).toBeGreaterThanOrEqual(1);
    expect(execDash.data.dataFreshness).toBeTruthy();

    // Drill-down endpoints
    const ratiosDrill = await reqJson(
      'GET',
      `/api/phase3/ratios/comprehensive?tenantId=${tenantAId}&companyId=${compAId}&currency=IDR`,
      undefined,
      tenantAToken
    );
    expect(ratiosDrill.status).toBe(200);
    expect((ratiosDrill.data.comprehensiveRatios as { ratios: unknown[] }).ratios).toHaveLength(16);

    const wcDrill = await reqJson(
      'GET',
      `/api/phase2/wc/overview?tenantId=${tenantAId}&companyId=${compAId}`,
      undefined,
      tenantAToken
    );
    expect(wcDrill.status).toBe(200);

    // Export CSV
    const csvExport = await reqJson(
      'GET',
      `/api/phase2/reports/export?tenantId=${tenantAId}&companyId=${compAId}&reportCode=BUDGET_VS_ACTUAL&format=csv&currency=IDR`,
      undefined,
      tenantAToken
    );
    expect(csvExport.status).toBe(200);
    expect(csvExport.text).toContain('BUD-2026-Q4');
  });

  it('Security & Data Integrity: enforces cross-tenant isolation (403) and RBAC role boundaries (EXECUTIVE_VIEWER 403)', async () => {
    // Non-super-admin Tenant B cannot read Tenant A data, and Tenant A member cannot read Tenant B data
    const crossReadExecBToA = await reqJson(
      'GET',
      `/api/phase3/executive/integrated-overview?tenantId=${tenantAId}&companyId=${compAId}`,
      undefined,
      tenantBToken
    );
    expect(crossReadExecBToA.status).toBe(403);

    const crossReadExecAToB = await reqJson(
      'GET',
      `/api/phase3/executive/integrated-overview?tenantId=${tenantBId}&companyId=${compBId}`,
      undefined,
      viewerToken
    );
    expect(crossReadExecAToB.status).toBe(403);

    const crossEditBudget = await reqJson(
      'PUT',
      `/api/phase2/budgeting/versions/${budgetVersionId}`,
      {
        budgetName: 'Tampered by Tenant B',
        lines: [{ categoryName: 'X', accountNature: 'EXPENSE', budgetDecimal: '1.00' }],
      },
      tenantBToken
    );
    expect(crossEditBudget.status).toBe(403);

    const crossOverrideMacro = await reqJson(
      'PATCH',
      `/api/macro/assessments/${macroAssessmentId}/override`,
      { newImpactScore: '10.00', newImpactLevel: 'LOW', overrideReason: 'Cross-tenant hack attempt' },
      tenantBToken
    );
    expect(crossOverrideMacro.status).toBe(403);

    const crossDeleteExp = await reqJson(
      'DELETE',
      `/api/phase3/commodities/exposures/${commodityExpId}`,
      undefined,
      tenantBToken
    );
    expect(crossDeleteExp.status).toBe(403);

    // EXECUTIVE_VIEWER cannot mutate Phase 3/4 records
    const viewerStress = await reqJson(
      'POST',
      '/api/phase3/stress-tests/run',
      { tenantId: tenantAId, companyId: compAId, currencyCode: 'IDR', stressType: 'REVENUE_DECLINE' },
      viewerToken
    );
    expect(viewerStress.status).toBe(403);

    const viewerMacroOverride = await reqJson(
      'PATCH',
      `/api/macro/assessments/${macroAssessmentId}/override`,
      { newImpactScore: '55.00', newImpactLevel: 'MODERATE', overrideReason: 'Viewer should be blocked' },
      viewerToken
    );
    expect(viewerMacroOverride.status).toBe(403);

    const viewerSens = await reqJson(
      'POST',
      '/api/phase3/sensitivity/analyses',
      { tenantId: tenantAId, companyId: compAId, domain: 'FX', analysisName: 'Unauthorized' },
      viewerToken
    );
    expect(viewerSens.status).toBe(403);
  });

  it('Performance Benchmark: processes 1,000 multi-currency transactions across Executive Dashboard, Hybrid Forecast, and Scenario Comparison under 2000ms', async () => {
    const curPool = ['IDR', 'USD', 'SGD'] as const;
    const today = new Date().toISOString().slice(0, 10);
    const stmtInsert = db.prepare(
      `INSERT INTO cash_transactions (
         id, tenant_id, company_id, bank_account_id, transaction_number, direction, category, direct_line_type,
         description, counterparty, currency_code, amount_decimal, exchange_rate_decimal, base_currency_amount_decimal,
         transaction_date, status, maker_id, is_internal_transfer
       ) VALUES (?, ?, ?, ?, ?, ?, 'OPERATING', ?, ?, ?, ?, ?, ?, ?, ?, 'APPROVED', ?, 0)`
    );

    db.exec('BEGIN IMMEDIATE');
    try {
      for (let i = 0; i < 1000; i++) {
        const cur = curPool[i % 3];
        const isIn = i % 2 === 0;
        const amt = cur === 'IDR' ? '1500000.00' : '100.00';
        const rate = cur === 'IDR' ? '1.000000' : cur === 'USD' ? '15900.000000' : '11800.000000';
        const baseAmt = cur === 'IDR' ? '1500000.00' : cur === 'USD' ? '1590000.00' : '1180000.00';
        stmtInsert.run(
          crypto.randomUUID(),
          tenantAId,
          compAId,
          bankAId,
          `PERF-${i}`,
          isIn ? 'INFLOW' : 'OUTFLOW',
          isIn ? 'CUSTOMER_COLLECTION' : 'SUPPLIER_PAYMENT',
          `Perf Multi-Currency Tx #${i}`,
          `Counterparty ${i % 20}`,
          cur,
          amt,
          rate,
          baseAmt,
          today,
          actorAId
        );
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const t0 = performance.now();
    const dashRes = await reqJson(
      'GET',
      `/api/phase3/executive/integrated-overview?tenantId=${tenantAId}&companyId=${compAId}&currency=IDR`,
      undefined,
      tenantAToken
    );
    const dashMs = performance.now() - t0;
    expect(dashRes.status).toBe(200);
    expect(dashMs).toBeLessThan(2000);

    const t1 = performance.now();
    const fcRes = await reqJson(
      'POST',
      '/api/phase2/forecasting/generate',
      {
        tenantId: tenantAId,
        companyId: compAId,
        modelName: 'Perf 1000-Tx Hybrid Forecast',
        granularity: 'WEEKLY',
        cashFlowMethod: 'HYBRID',
        forecastMethod: 'HISTORICAL_TREND',
        forecastCategory: 'HYBRID_CASH_FLOW',
        currencyCode: 'IDR',
        startDate: today,
        horizonCount: 13,
      },
      tenantAToken
    );
    const fcMs = performance.now() - t1;
    expect(fcRes.status).toBe(201);
    expect(fcMs).toBeLessThan(2000);

    const t2 = performance.now();
    const compRes = await reqJson(
      'POST',
      '/api/scenarios/compare',
      {
        tenantId: tenantAId,
        companyId: compAId,
        baseScenarioId: scenarioBaseId,
        targetScenarioIds: [scenarioMgmtId],
        comparisonName: 'Perf Benchmark Comparison',
      },
      tenantAToken
    );
    const compMs = performance.now() - t2;
    expect(compRes.status).toBe(201);
    expect(compMs).toBeLessThan(2000);

    console.info(
      `[PERF_BENCHMARK_1000_TX] ExecutiveOverview=${dashMs.toFixed(1)}ms | HybridForecast=${fcMs.toFixed(1)}ms | ScenarioCompare=${compMs.toFixed(1)}ms`
    );
  });
});

import fs from 'fs';
import http from 'http';
import path from 'path';
import Decimal from 'decimal.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { formatCurrencyDisplay } from '../lib/financial-engine/decimalUtils';
import { createExpressApp } from '../server/appFactory';
import { closeDbForTesting, initDatabase } from '../server/db/database';
import { hashPassword, issueSessionToken } from '../server/security/auth';
import { computeWeightedPriorityScore } from '../server/services/financialIntelligenceService';

describe('Financial Intelligence 2.0 Suite, Schema Parity & Golden Test Cases', () => {
  let server: http.Server;
  let baseUrl = '';
  let dbRef: ReturnType<typeof initDatabase>;

  let adminToken = '';
  let approverToken = '';
  let otherTenantToken = '';
  let tenantId = '';
  let otherTenantId = 'tenant-fi-isolated-888';
  let companyIds: string[] = [];

  const reqJson = async (
    urlPath: string,
    opts: { method?: string; token?: string; body?: unknown } = {}
  ) => {
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method: opts.method ?? 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const text = await res.text();
    let json: Record<string, unknown> = {};
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      // non-JSON
    }
    return { status: res.status, json, text };
  };

  beforeAll(async () => {
    dbRef = initDatabase(':memory:');
    const app = createExpressApp(dbRef);
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });

    const enter = await reqJson('/api/auth/auto-enter', { method: 'POST' });
    expect([200, 201]).toContain(enter.status);
    adminToken = String(enter.json.token);

    const org = await reqJson('/api/org/context', { token: adminToken });
    expect(org.status).toBe(200);
    const tenants = org.json.tenants as Array<{ id: string }>;
    const companies = org.json.companies as Array<{ id: string; tenantId: string }>;
    tenantId = tenants[0].id;
    companyIds = companies.filter((c) => c.tenantId === tenantId).map((c) => c.id);

    // Independent approver (GROUP_CFO) inside the same tenant
    const approverUserId = 'u-fi-approver-001';
    dbRef
      .prepare(
        `INSERT INTO users (id, email, full_name, password_hash, is_super_admin, is_active, status)
         VALUES (?, 'cfo.approver@test.local', 'Independent Group CFO', ?, 0, 1, 'ACTIVE')`
      )
      .run(approverUserId, hashPassword('CfoApprove!123'));
    dbRef
      .prepare(
        `INSERT INTO memberships (id, tenant_id, user_id, role_code, scope, approval_limit_decimal)
         VALUES ('m-fi-approver-001', ?, ?, 'GROUP_CFO', 'GROUP', '99999999999.00')`
      )
      .run(tenantId, approverUserId);
    approverToken = issueSessionToken(dbRef, approverUserId).token;

    // Isolated rival tenant + user for cross-tenant security verification
    const otherUserId = 'u-fi-other-888';
    dbRef
      .prepare(
        `INSERT INTO tenants (id, name, code, default_currency, is_demo)
         VALUES (?, 'Isolated Rival Corp', 'RIVALFI', 'IDR', 0)`
      )
      .run(otherTenantId);
    dbRef
      .prepare(
        `INSERT INTO corporate_groups (id, tenant_id, name, code, reporting_currency)
         VALUES ('grp-fi-other-888', ?, 'Rival Group', 'RGRP888', 'IDR')`
      )
      .run(otherTenantId);
    dbRef
      .prepare(
        `INSERT INTO companies (id, tenant_id, group_id, name, legal_entity_name, code, industry_code, base_currency)
         VALUES ('comp-fi-other-888', ?, 'grp-fi-other-888', 'PT Rival Uji', 'PT Rival Uji Tbk', 'RCOMP888', 'MANUFACTURING', 'IDR')`
      )
      .run(otherTenantId);
    dbRef
      .prepare(
        `INSERT INTO users (id, email, full_name, password_hash, is_super_admin, is_active, status)
         VALUES (?, 'rival.fi@test.local', 'Rival Analyst', ?, 0, 1, 'ACTIVE')`
      )
      .run(otherUserId, hashPassword('RivalFiPass!123'));
    dbRef
      .prepare(
        `INSERT INTO memberships (id, tenant_id, user_id, role_code, scope, approval_limit_decimal)
         VALUES ('m-fi-other-888', ?, ?, 'GROUP_CFO', 'GROUP', '1000000000.00')`
      )
      .run(otherTenantId, otherUserId);
    otherTenantToken = issueSessionToken(dbRef, otherUserId).token;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    closeDbForTesting();
  });

  it('applies SQLite migration 0020 and maintains full Supabase 0043 RLS & append-only parity', () => {
    const tables = dbRef
      .prepare(
        `SELECT name FROM sqlite_master WHERE type='table' AND name IN (
          'formula_lab_runs',
          'cash_pooling_simulations',
          'executive_decisions',
          'executive_decision_events'
        ) ORDER BY name ASC`
      )
      .all() as Array<{ name: string }>;
    expect(tables.map((t) => t.name)).toEqual([
      'cash_pooling_simulations',
      'executive_decision_events',
      'executive_decisions',
      'formula_lab_runs',
    ]);

    const triggers = dbRef
      .prepare(
        `SELECT name FROM sqlite_master WHERE type='trigger' AND name IN (
          'trg_exec_dec_events_no_update',
          'trg_exec_dec_events_no_delete'
        ) ORDER BY name ASC`
      )
      .all() as Array<{ name: string }>;
    expect(triggers.map((t) => t.name)).toEqual([
      'trg_exec_dec_events_no_delete',
      'trg_exec_dec_events_no_update',
    ]);

    const supa0043 = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/0043_financial_intelligence_platform.sql'),
      'utf8'
    );
    expect((supa0043.match(/ENABLE ROW LEVEL SECURITY/gi) || []).length).toBe(4);
    expect((supa0043.match(/CREATE POLICY/gi) || []).length).toBe(8);
    expect(supa0043).toContain('prevent_exec_dec_events_mutation');
  });

  it('GET /api/intelligence/schema-parity reports 100% core parity, 100% RLS coverage & zero sequence gaps', async () => {
    const res = await reqJson(`/api/intelligence/schema-parity?tenantId=${tenantId}`, { token: adminToken });
    expect(res.status).toBe(200);
    const sqlite = res.json.sqlite as Record<string, unknown>;
    const pg = res.json.postgres as Record<string, unknown>;
    const parity = res.json.parity as Record<string, unknown>;

    expect(sqlite.migrationCount).toBe(20);
    expect(sqlite.sequenceGaps).toEqual([]);
    expect(pg.migrationCount).toBe(43);
    expect(pg.sequenceGaps).toEqual([]);
    expect(pg.rlsCoveragePct).toBe(100);
    expect(pg.missingRlsTables).toEqual([]);
    expect(parity.unexplainedGapCount).toBe(0);
    expect(parity.coreParityPct).toBe(100);
    expect(parity.status).toBe('ALIGNED_WITH_INTENTIONAL_DIFFS');
  });

  it('GET /api/intelligence/system-metadata returns authoritative verified counts including 8/66/998 audit catalog', async () => {
    const res = await reqJson(`/api/intelligence/system-metadata?tenantId=${tenantId}`, { token: adminToken });
    expect(res.status).toBe(200);
    expect(res.json.formulaCount).toBe(31);
    expect(res.json.rbacRoleCount).toBe(15);
    expect(res.json.sqliteMigrationCount).toBe(20);
    expect(res.json.supabaseMigrationCount).toBe(43);
    expect(Number(res.json.routeFileCount)).toBeGreaterThanOrEqual(12);
    expect(Number(res.json.endpointCount)).toBeGreaterThanOrEqual(316);
    expect(res.json.masterAuditCatalog).toEqual({
      phases: 8,
      modules: 66,
      submodules: 998,
    });
  });

  describe('Financial Golden Test Cases (Decimal.js, Edge Guards & EYD V Rupiah)', () => {
    it('preserves exact precision on very large IDR values beyond IEEE-754 float accuracy', async () => {
      const res = await reqJson(`/api/intelligence/formula-lab/evaluate?tenantId=${tenantId}`, {
        method: 'POST',
        token: adminToken,
        body: {
          formulaId: 'TOTAL_CASH',
          inputs: {
            cashOnHand: '0.75',
            bankBalance: '999999999999999.25',
          },
          expectedDecimal: '1000000000000000.00',
          notes: 'Golden test: very large IDR precision',
          persistEvidence: true,
        },
      });
      expect(res.status).toBe(200);
      expect(res.json.outputDecimal).toBe('1000000000000000.00');
      expect(res.json.varianceDecimal).toBe('0.00');
      expect(res.json.validationStatus).toBe('PASSED');
      expect(typeof res.json.runId).toBe('string');

      // Confirm evidence persisted in formula_lab_runs & audit_logs
      const run = dbRef
        .prepare(`SELECT formula_id, output_decimal, validation_status FROM formula_lab_runs WHERE id = ? AND tenant_id = ?`)
        .get(String(res.json.runId), tenantId) as
        | { formula_id: string; output_decimal: string; validation_status: string }
        | undefined;
      expect(run).toEqual({
        formula_id: 'TOTAL_CASH',
        output_decimal: '1000000000000000.00',
        validation_status: 'PASSED',
      });
      const audit = dbRef
        .prepare(`SELECT action FROM audit_logs WHERE entity = 'formula_lab_runs' AND entity_id = ? AND tenant_id = ?`)
        .get(String(res.json.runId), tenantId) as { action: string } | undefined;
      expect(audit?.action).toBe('FORMULA_LAB_EVALUATE');
    });

    it('detects expected vs actual variance deterministically', async () => {
      const res = await reqJson(`/api/intelligence/formula-lab/evaluate?tenantId=${tenantId}`, {
        method: 'POST',
        token: adminToken,
        body: {
          formulaId: 'AVAILABLE_CASH',
          inputs: {
            totalCash: '19000000000.00',
            restrictedCash: '1500000000.00',
            blockedCash: '500000000.00',
          },
          expectedDecimal: '16500000000.00',
          persistEvidence: false,
        },
      });
      expect(res.status).toBe(200);
      expect(res.json.outputDecimal).toBe('17000000000.00');
      expect(res.json.varianceDecimal).toBe('500000000.00');
      expect(res.json.validationStatus).toBe('VARIANCE');
    });

    it('handles zero denominator guards cleanly with EDGE_GUARD status (no NaN/Infinity)', async () => {
      const wc = await reqJson(`/api/intelligence/formula-lab/evaluate?tenantId=${tenantId}`, {
        method: 'POST',
        token: adminToken,
        body: {
          formulaId: 'WORKING_CAPITAL_CYCLE',
          inputs: {
            avgReceivables: '500000000',
            creditSales: '0',
            avgInventory: '300000000',
            cogs: '1000000000',
            avgPayables: '200000000',
            creditPurchases: '1000000000',
            days: '365',
          },
          persistEvidence: false,
        },
      });
      expect(wc.status).toBe(200);
      expect(wc.json.validationStatus).toBe('EDGE_GUARD');
      expect(Number.isFinite(Number(wc.json.outputDecimal))).toBe(true);

      const bep = await reqJson(`/api/intelligence/formula-lab/evaluate?tenantId=${tenantId}`, {
        method: 'POST',
        token: adminToken,
        body: {
          formulaId: 'BREAK_EVEN',
          inputs: {
            fixedCost: '1000000000',
            sellingPricePerUnit: '100000',
            variableCostPerUnit: '120000',
          },
          persistEvidence: false,
        },
      });
      expect(bep.status).toBe(200);
      expect(bep.json.validationStatus).toBe('EDGE_GUARD');
      expect(bep.json.outputDecimal).toBe('0.00');

      const intr = await reqJson(`/api/intelligence/formula-lab/evaluate?tenantId=${tenantId}`, {
        method: 'POST',
        token: adminToken,
        body: {
          formulaId: 'TREASURY_INTEREST',
          inputs: {
            principal: '10000000000',
            annualInterestRatePct: '8.25',
            days: '90',
            dayCountBasis: '0',
          },
          persistEvidence: false,
        },
      });
      expect(intr.status).toBe(200);
      expect(intr.json.validationStatus).toBe('EDGE_GUARD');
      expect(intr.json.outputDecimal).toBe('0.00');
    });

    it('handles negative balances, leap-year 366/360/365 day-count bases, and 20% deposit withholding tax', async () => {
      const deficit = await reqJson(`/api/intelligence/formula-lab/evaluate?tenantId=${tenantId}`, {
        method: 'POST',
        token: adminToken,
        body: {
          formulaId: 'EXCESS_CASH',
          inputs: { availableCash: '3500000000', minimumOperatingCash: '5000000000' },
          expectedDecimal: '-1500000000.00',
          persistEvidence: false,
        },
      });
      expect(deficit.status).toBe(200);
      expect(deficit.json.outputDecimal).toBe('-1500000000.00');
      expect((deficit.json.secondaryOutputs as Record<string, string>).status).toBe('DEFISIT_BUFFER');

      const gap = await reqJson(`/api/intelligence/formula-lab/evaluate?tenantId=${tenantId}`, {
        method: 'POST',
        token: adminToken,
        body: {
          formulaId: 'CASH_POSITION_GAP',
          inputs: { availableCash: '12000000000', requiredLiquidity: '14500000000' },
          persistEvidence: false,
        },
      });
      expect(gap.status).toBe(200);
      expect(gap.json.outputDecimal).toBe('-2500000000.00');
      expect((gap.json.secondaryOutputs as Record<string, string>).status).toBe('SHORTFALL');

      // Leap year 366-day basis: 10B * 9% * 366 / 366 = 900,000,000.00
      const leap = await reqJson(`/api/intelligence/formula-lab/evaluate?tenantId=${tenantId}`, {
        method: 'POST',
        token: adminToken,
        body: {
          formulaId: 'TREASURY_INTEREST',
          inputs: { principal: '10000000000', annualInterestRatePct: '9', days: '366', dayCountBasis: '366' },
          expectedDecimal: '900000000.00',
          persistEvidence: false,
        },
      });
      expect(leap.status).toBe(200);
      expect(leap.json.validationStatus).toBe('PASSED');

      // 360-day money market basis: 10B * 6% * 90 / 360 = 150,000,000.00
      const mm360 = await reqJson(`/api/intelligence/formula-lab/evaluate?tenantId=${tenantId}`, {
        method: 'POST',
        token: adminToken,
        body: {
          formulaId: 'TREASURY_INTEREST',
          inputs: { principal: '10000000000', annualInterestRatePct: '6', days: '90', dayCountBasis: '360' },
          expectedDecimal: '150000000.00',
          persistEvidence: false,
        },
      });
      expect(mm360.status).toBe(200);
      expect(mm360.json.validationStatus).toBe('PASSED');

      // Deposit maturity with 20% PPh final: 5B * 6% * 180 / 360 = 150M gross -> 30M tax -> 120M net -> 5,120M
      const dep = await reqJson(`/api/intelligence/formula-lab/evaluate?tenantId=${tenantId}`, {
        method: 'POST',
        token: adminToken,
        body: {
          formulaId: 'DEPOSIT_COMPOUND_MATURITY',
          inputs: {
            principal: '5000000000',
            annualRatePct: '6',
            days: '180',
            dayCountBasis: '360',
            taxRatePct: '20',
          },
          expectedDecimal: '5120000000.00',
          persistEvidence: false,
        },
      });
      expect(dep.status).toBe(200);
      expect(dep.json.validationStatus).toBe('PASSED');
      const sec = dep.json.secondaryOutputs as Record<string, string>;
      expect(sec.grossInterest).toBe('150000000.00');
      expect(sec.withholdingTax).toBe('30000000.00');
      expect(sec.netInterest).toBe('120000000.00');
    });

    it('formats Indonesian Rupiah strictly per EYD V (no space/period after Rp, clean minus sign)', () => {
      expect(formatCurrencyDisplay(new Decimal('1500000'), 'IDR')).toBe('Rp1.500.000');
      expect(formatCurrencyDisplay(new Decimal('-1250000'), 'IDR')).toBe('-Rp1.250.000');
      expect(formatCurrencyDisplay(new Decimal('0'), 'IDR')).toBe('Rp0');
      expect(formatCurrencyDisplay(new Decimal('999999999999999'), 'IDR')).toBe('Rp999.999.999.999.999');
    });
  });

  it('Cash Pooling Optimizer matches surplus to deficit with PMK 172/2023 & PPh 23 checklists and never auto-executes transfers', async () => {
    const compSurplus = 'comp-pool-surplus-001';
    const compDeficit = 'comp-pool-deficit-001';
    const groupRow = dbRef
      .prepare(`SELECT id FROM corporate_groups WHERE tenant_id = ? LIMIT 1`)
      .get(tenantId) as { id: string };

    dbRef
      .prepare(
        `INSERT INTO companies (id, tenant_id, group_id, name, legal_entity_name, code, industry_code, base_currency)
         VALUES (?, ?, ?, 'PT Surplus Uji', 'PT Surplus Uji Tbk', 'SURP1', 'MANUFACTURING', 'IDR')`
      )
      .run(compSurplus, tenantId, groupRow.id);
    dbRef
      .prepare(
        `INSERT INTO companies (id, tenant_id, group_id, name, legal_entity_name, code, industry_code, base_currency)
         VALUES (?, ?, ?, 'PT Defisit Uji', 'PT Defisit Uji Tbk', 'DEFI1', 'MANUFACTURING', 'IDR')`
      )
      .run(compDeficit, tenantId, groupRow.id);

    dbRef
      .prepare(
        `INSERT INTO bank_accounts (
          id, tenant_id, company_id, account_name, bank_name, account_number,
          account_type, currency_code, balance_decimal, restricted_decimal, blocked_decimal, minimum_operating_decimal
        ) VALUES (?, ?, ?, 'Giro Surplus', 'Bank Mandiri', '999000111', 'OPERATING', 'IDR', '25000000000.00', '0.00', '0.00', '5000000000.00')`
      )
      .run('ba-pool-surp-001', tenantId, compSurplus);
    dbRef
      .prepare(
        `INSERT INTO bank_accounts (
          id, tenant_id, company_id, account_name, bank_name, account_number,
          account_type, currency_code, balance_decimal, restricted_decimal, blocked_decimal, minimum_operating_decimal
        ) VALUES (?, ?, ?, 'Giro Defisit', 'Bank BCA', '999000222', 'OPERATING', 'IDR', '1000000000.00', '0.00', '0.00', '4000000000.00')`
      )
      .run('ba-pool-defi-001', tenantId, compDeficit);

    const beforeBalSurp = (
      dbRef.prepare(`SELECT balance_decimal FROM bank_accounts WHERE id = 'ba-pool-surp-001'`).get() as {
        balance_decimal: string;
      }
    ).balance_decimal;

    const analyze = await reqJson(
      `/api/intelligence/cash-pooling/analyze?tenantId=${tenantId}&currency=IDR&safetyBufferPct=0`,
      { token: adminToken }
    );
    expect(analyze.status).toBe(200);
    expect(analyze.json.dataTag).toBe('SIMULATION_ADVISORY');

    const transfers = analyze.json.proposedTransfers as Array<{
      toCompanyId: string;
      amountDecimal: string;
      constraintsChecklist: string[];
    }>;
    const toDeficit = transfers.filter((t) => t.toCompanyId === compDeficit);
    expect(toDeficit.length).toBeGreaterThanOrEqual(1);
    const totalToDeficit = toDeficit.reduce((acc, t) => acc.plus(t.amountDecimal), new Decimal(0));
    expect(totalToDeficit.toFixed(2)).toBe('3000000000.00');
    const checklistJoined = toDeficit[0].constraintsChecklist.join(' ');
    expect(checklistJoined).toContain('PMK 172/2023');
    expect(checklistJoined).toContain('PPh Pasal 23');

    // Save simulation proposal
    const sim = await reqJson(`/api/intelligence/cash-pooling/simulate?tenantId=${tenantId}`, {
      method: 'POST',
      token: adminToken,
      body: { currency: 'IDR', safetyBufferPct: 0, constraintsNote: 'Simulasi rapat ALCO' },
    });
    expect(sim.status).toBe(201);
    expect(sim.json.status).toBe('SIMULATED');

    // Verify bank account balance was NOT mutated
    const afterBalSurp = (
      dbRef.prepare(`SELECT balance_decimal FROM bank_accounts WHERE id = 'ba-pool-surp-001'`).get() as {
        balance_decimal: string;
      }
    ).balance_decimal;
    expect(afterBalSurp).toBe(beforeBalSurp);
  });

  it('Financial Digital Twin runs deterministic what-if simulation without mutating posted records', async () => {
    const beforeTotal = dbRef
      .prepare(`SELECT COUNT(*) as c FROM cash_transactions WHERE tenant_id = ?`)
      .get(tenantId) as { c: number };

    const res = await reqJson(`/api/intelligence/digital-twin/simulate?tenantId=${tenantId}`, {
      method: 'POST',
      token: adminToken,
      body: {
        currency: 'IDR',
        revenueShockPct: -20,
        cogsShockPct: 5,
        opexShockPct: 0,
        dsoDeltaDays: 15,
        dioDeltaDays: 0,
        dpoDeltaDays: -5,
        interestRateShockBps: 250,
        fxShockPct: -8,
        capexDeltaPct: 10,
      },
    });
    expect(res.status).toBe(200);
    expect(res.json.dataTag).toBe('SIMULATION');
    expect((res.json.chainNodes as unknown[]).length).toBe(7);
    expect((res.json.covenantChecks as unknown[]).length).toBe(3);

    const baseCash = new Decimal((res.json.baseline as { endingCashDecimal: string }).endingCashDecimal);
    const simCash = new Decimal((res.json.simulated as { endingCashDecimal: string }).endingCashDecimal);
    expect(simCash.lt(baseCash)).toBe(true);

    const afterTotal = dbRef
      .prepare(`SELECT COUNT(*) as c FROM cash_transactions WHERE tenant_id = ?`)
      .get(tenantId) as { c: number };
    expect(afterTotal.c).toBe(beforeTotal.c);
  });

  it('Executive Decision Center enforces Part 20 weighted score, state machine, SoD, and append-only history', async () => {
    // Part 20 weighted formula check: 25% + 20% + 20% + 15% + 10% + 10%
    const maxScore = computeWeightedPriorityScore({
      businessImpact: 100,
      riskReduction: 100,
      userValue: 100,
      securityGovernance: 100,
      technicalFeasibility: 100,
      costEfficiency: 100,
    });
    expect(maxScore).toEqual({ weightedScore: '100.00', suggestedPriority: 'P0' });

    const mixed = computeWeightedPriorityScore({
      businessImpact: 80, // 20.00
      riskReduction: 90, // 18.00
      userValue: 70, // 14.00
      securityGovernance: 80, // 12.00
      technicalFeasibility: 60, // 6.00
      costEfficiency: 50, // 5.00 -> sum = 75.00 (P1)
    });
    expect(mixed).toEqual({ weightedScore: '75.00', suggestedPriority: 'P1' });

    // Create decision memo as admin
    const created = await reqJson(`/api/intelligence/decisions?tenantId=${tenantId}`, {
      method: 'POST',
      token: adminToken,
      body: {
        companyId: companyIds[0] ?? null,
        category: 'CASH_POOLING',
        title: 'Optimasi Sweep Kas Kuartal IV',
        problemStatement: 'Terdapat surplus idle cash di anak usaha A dan defisit jangka pendek di anak usaha B.',
        financialExposureDecimal: '3000000000.00',
        currencyCode: 'IDR',
        recommendation: 'Lakukan pinjaman intercompany jangka pendek berbasis arm’s-length.',
        weights: {
          businessImpact: 80,
          riskReduction: 90,
          userValue: 70,
          securityGovernance: 80,
          technicalFeasibility: 60,
          costEfficiency: 50,
        },
      },
    });
    expect(created.status).toBe(201);
    expect(created.json.weightedScore).toBe('75.00');
    expect(created.json.priority).toBe('P1');
    expect(created.json.status).toBe('DRAFT');
    const decId = String(created.json.id);

    // Reject invalid jump DRAFT -> APPROVED
    const badJump = await reqJson(`/api/intelligence/decisions/${decId}/transition?tenantId=${tenantId}`, {
      method: 'POST',
      token: adminToken,
      body: { toStatus: 'APPROVED', note: 'Mencoba lompat langsung' },
    });
    expect(badJump.status).toBe(400);
    expect(badJump.json.code).toBe('INVALID_TRANSITION');

    // Valid progression DRAFT -> PROPOSED -> UNDER_REVIEW
    const p1 = await reqJson(`/api/intelligence/decisions/${decId}/transition?tenantId=${tenantId}`, {
      method: 'POST',
      token: adminToken,
      body: { toStatus: 'PROPOSED', note: 'Diajukan ke komite ALCO' },
    });
    expect(p1.status).toBe(200);

    const p2 = await reqJson(`/api/intelligence/decisions/${decId}/transition?tenantId=${tenantId}`, {
      method: 'POST',
      token: approverToken,
      body: { toStatus: 'UNDER_REVIEW', note: 'Sedang ditinjau Group CFO' },
    });
    expect(p2.status).toBe(200);

    // Segregation of Duties: creator cannot self-approve without override justification
    const selfApprove = await reqJson(`/api/intelligence/decisions/${decId}/transition?tenantId=${tenantId}`, {
      method: 'POST',
      token: adminToken,
      body: { toStatus: 'APPROVED', note: 'Setujui sendiri' },
    });
    expect(selfApprove.status).toBe(403);
    expect(selfApprove.json.code).toBe('SOD_VIOLATION');

    // Independent GROUP_CFO approves cleanly
    const indApprove = await reqJson(`/api/intelligence/decisions/${decId}/transition?tenantId=${tenantId}`, {
      method: 'POST',
      token: approverToken,
      body: { toStatus: 'APPROVED', note: 'Disetujui oleh Group CFO independen' },
    });
    expect(indApprove.status).toBe(200);

    // Advance APPROVED -> IMPLEMENTED
    const impl = await reqJson(`/api/intelligence/decisions/${decId}/transition?tenantId=${tenantId}`, {
      method: 'POST',
      token: adminToken,
      body: { toStatus: 'IMPLEMENTED', note: 'Perjanjian intercompany dieksekusi' },
    });
    expect(impl.status).toBe(200);

    // Verify immutable events history & SQLite append-only trigger rejection
    const evRes = await reqJson(`/api/intelligence/decisions/${decId}/events?tenantId=${tenantId}`, {
      token: adminToken,
    });
    expect(evRes.status).toBe(200);
    expect((evRes.json.events as unknown[]).length).toBe(5);

    expect(() => {
      dbRef.prepare(`UPDATE executive_decision_events SET note = 'tampered' WHERE decision_id = ?`).run(decId);
    }).toThrow();
    expect(() => {
      dbRef.prepare(`DELETE FROM executive_decision_events WHERE decision_id = ?`).run(decId);
    }).toThrow();
  });

  it('Integration Ops Center returns 10 honest connectors with BANK_H2H_OPEN_BANKING as CREDENTIAL_GATED', async () => {
    const res = await reqJson(`/api/intelligence/connectors?tenantId=${tenantId}`, { token: adminToken });
    expect(res.status).toBe(200);
    const connectors = res.json.connectors as Array<{ code: string; status: string }>;
    expect(connectors.length).toBe(10);
    const bankH2h = connectors.find((c) => c.code === 'BANK_H2H_OPEN_BANKING');
    expect(bankH2h?.status).toBe('CREDENTIAL_GATED');
  });

  it('enforces strict cross-tenant isolation across /api/intelligence/* endpoints', async () => {
    const listAdmin = await reqJson(`/api/intelligence/decisions?tenantId=${tenantId}`, { token: adminToken });
    expect(listAdmin.status).toBe(200);
    const adminDecId = String((listAdmin.json.decisions as Array<{ id: string }>)[0].id);

    // Rival tenant targeting primary tenantId directly -> 403
    const spoofTenant = await reqJson(`/api/intelligence/schema-parity?tenantId=${tenantId}`, {
      token: otherTenantToken,
    });
    expect(spoofTenant.status).toBe(403);

    // Rival tenant requesting primary tenant's decision events using own tenantId -> 404
    const rivalEvents = await reqJson(
      `/api/intelligence/decisions/${adminDecId}/events?tenantId=${otherTenantId}`,
      { token: otherTenantToken }
    );
    expect(rivalEvents.status).toBe(404);

    // Rival tenant attempting state transition on primary tenant's decision -> 404
    const rivalTransition = await reqJson(
      `/api/intelligence/decisions/${adminDecId}/transition?tenantId=${otherTenantId}`,
      {
        method: 'POST',
        token: otherTenantToken,
        body: { toStatus: 'REJECTED', note: 'Cross-tenant hijack attempt' },
      }
    );
    expect(rivalTransition.status).toBe(404);

    // Rival tenant targeting primary tenant's companyId -> 403
    const rivalCreate = await reqJson(`/api/intelligence/decisions?tenantId=${otherTenantId}`, {
      method: 'POST',
      token: otherTenantToken,
      body: {
        companyId: companyIds[0],
        category: 'GOVERNANCE',
        title: 'Unauthorized entity write',
        problemStatement: 'Attempt to target primary tenant company.',
      },
    });
    expect(rivalCreate.status).toBe(403);

    // Rival tenant list must NOT leak primary tenant decision
    const rivalList = await reqJson(`/api/intelligence/decisions?tenantId=${otherTenantId}`, {
      token: otherTenantToken,
    });
    expect(rivalList.status).toBe(200);
    const rivalIds = (rivalList.json.decisions as Array<{ id: string }>).map((d) => d.id);
    expect(rivalIds).not.toContain(adminDecId);
  });

  it('rejects unauthenticated access to all /api/intelligence/* routes', async () => {
    const r1 = await reqJson(`/api/intelligence/schema-parity?tenantId=${tenantId}`);
    const r2 = await reqJson(`/api/intelligence/formula-lab?tenantId=${tenantId}`);
    const r3 = await reqJson(`/api/intelligence/connectors?tenantId=${tenantId}`);
    const r4 = await reqJson(`/api/intelligence/decisions?tenantId=${tenantId}`);
    expect(r1.status).toBe(401);
    expect(r2.status).toBe(401);
    expect(r3.status).toBe(401);
    expect(r4.status).toBe(401);
  });
});

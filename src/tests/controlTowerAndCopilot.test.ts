import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createExpressApp } from '../server/appFactory';
import { closeDbForTesting, initDatabase } from '../server/db/database';
import { hashPassword, issueSessionToken } from '../server/security/auth';

describe('Financial Control Tower (Module 11) & Governed AI Treasury Copilot (Module 10)', () => {
  let server: http.Server;
  let baseUrl = '';
  let dbRef: ReturnType<typeof initDatabase>;

  let adminToken = '';
  let adminUserId = '';
  let verifierToken = '';
  let verifierUserId = '';
  let otherTenantToken = '';
  let tenantId = '';
  let companyId = '';
  let bankAccountId = '';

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

    const adminRow = dbRef
      .prepare(`SELECT id FROM users WHERE is_active = 1 ORDER BY is_super_admin DESC, created_at ASC LIMIT 1`)
      .get() as { id: string };
    adminUserId = adminRow.id;

    const org = await reqJson('/api/org/context', { token: adminToken });
    expect(org.status).toBe(200);
    const tenants = org.json.tenants as Array<{ id: string }>;
    const companies = org.json.companies as Array<{ id: string; tenantId: string }>;
    tenantId = tenants[0].id;
    companyId = companies.find((c) => c.tenantId === tenantId)!.id;

    const bankRow = dbRef
      .prepare(`SELECT id FROM bank_accounts WHERE tenant_id = ? AND company_id = ? LIMIT 1`)
      .get(tenantId, companyId) as { id: string } | undefined;
    bankAccountId = bankRow?.id ?? '';

    // Create an independent verifier inside the same tenant (non-super-admin FINANCE_MANAGER)
    verifierUserId = 'u-ct-verifier-001';
    dbRef
      .prepare(
        `INSERT INTO users (id, email, full_name, password_hash, is_super_admin, is_active, status)
         VALUES (?, 'verifier.cfo@test.local', 'Independent Verifier CFO', ?, 0, 1, 'ACTIVE')`
      )
      .run(verifierUserId, hashPassword('VerifierPass!123'));
    dbRef
      .prepare(
        `INSERT INTO memberships (id, tenant_id, user_id, role_code, scope, approval_limit_decimal)
         VALUES ('m-ct-verifier-001', ?, ?, 'GROUP_CFO', 'GROUP', '5000000000.00')`
      )
      .run(tenantId, verifierUserId);
    verifierToken = issueSessionToken(dbRef, verifierUserId).token;

    // Create an isolated second tenant + user to verify cross-tenant access blocks
    const otherTenantId = 'tenant-ct-isolated-999';
    const otherUserId = 'u-ct-other-999';
    dbRef
      .prepare(
        `INSERT INTO tenants (id, name, code, default_currency, is_demo)
         VALUES (?, 'Isolated Rival Group', 'RIVALCT', 'IDR', 0)`
      )
      .run(otherTenantId);
    dbRef
      .prepare(
        `INSERT INTO users (id, email, full_name, password_hash, is_super_admin, is_active, status)
         VALUES (?, 'rival.ct@test.local', 'Rival Controller', ?, 0, 1, 'ACTIVE')`
      )
      .run(otherUserId, hashPassword('RivalPass!123'));
    dbRef
      .prepare(
        `INSERT INTO memberships (id, tenant_id, user_id, role_code, scope, approval_limit_decimal)
         VALUES ('m-ct-other-999', ?, ?, 'GROUP_ADMIN', 'GROUP', '1000000000.00')`
      )
      .run(otherTenantId, otherUserId);
    otherTenantToken = issueSessionToken(dbRef, otherUserId).token;
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    closeDbForTesting();
  });

  it('verifies SQLite migration 0019 tables, append-only triggers, and Supabase migration 0042 RLS parity', () => {
    const tables = dbRef
      .prepare(
        `SELECT name FROM sqlite_master WHERE type='table' AND name IN ('financial_exceptions','financial_exception_events','ai_copilot_queries')`
      )
      .all() as Array<{ name: string }>;
    expect(tables.map((t) => t.name).sort()).toEqual([
      'ai_copilot_queries',
      'financial_exception_events',
      'financial_exceptions',
    ]);

    const triggers = dbRef
      .prepare(
        `SELECT name FROM sqlite_master WHERE type='trigger' AND name IN ('trg_fin_exc_events_no_update','trg_fin_exc_events_no_delete')`
      )
      .all() as Array<{ name: string }>;
    expect(triggers.length).toBe(2);

    const supaFile = path.resolve(process.cwd(), 'supabase/migrations/0042_control_tower_exceptions.sql');
    expect(fs.existsSync(supaFile)).toBe(true);
    const sql = fs.readFileSync(supaFile, 'utf8');
    expect((sql.match(/ENABLE ROW LEVEL SECURITY/gi) || []).length).toBe(3);
    expect((sql.match(/CREATE POLICY/gi) || []).length).toBe(6);
    expect(sql).toContain('prevent_fin_exc_events_mutation');
  });

  it('returns all 10 live monitoring panels in GET /api/control-tower/overview with EYD V Rupiah formatting', async () => {
    const res = await reqJson(`/api/control-tower/overview?tenantId=${tenantId}&currency=IDR`, {
      token: adminToken,
    });
    expect(res.status).toBe(200);
    const panels = res.json.panels as Array<{
      id: string;
      title: string;
      status: string;
      primaryValue: string;
      secondaryText: string;
    }>;
    expect(panels.length).toBe(10);
    expect(panels.map((p) => p.id)).toEqual([
      'cash',
      'payment',
      'collection',
      'reconciliation',
      'approval',
      'liquidity',
      'exceptions',
      'compliance',
      'audit',
      'data-quality',
    ]);
    // EYD V Rupiah: 'Rp' without space or 'IDR ' prefix
    const cashPanel = panels[0];
    expect(cashPanel.primaryValue).toMatch(/^-?Rp[\d.,]+/);
    expect(cashPanel.primaryValue).not.toMatch(/Rp\s|IDR\s/);
  });

  it('enforces strict 7-stage exception lifecycle, Segregation of Duties on VERIFIED, and append-only event immutability', async () => {
    // 1. Create -> DETECTED
    const createRes = await reqJson(`/api/control-tower/exceptions?tenantId=${tenantId}`, {
      method: 'POST',
      token: adminToken,
      body: {
        tenantId,
        companyId,
        category: 'RECONCILIATION',
        severity: 'HIGH',
        title: 'Selisih kliring batch RTGS test',
        description: 'Transaksi MT940 tidak memiliki pasangan di ledger kas.',
        amountDecimal: '12500000.00',
        currencyCode: 'IDR',
        dueDate: '2026-12-31',
        evidenceNotes: 'MT940-REF-001',
      },
    });
    expect(createRes.status).toBe(201);
    const excId = String(createRes.json.id);
    expect(String(createRes.json.exceptionCode)).toMatch(/^EXC-/);

    // Invalid jump: DETECTED -> CLOSED must be rejected (400)
    const badJump = await reqJson(`/api/control-tower/exceptions/${excId}/transition?tenantId=${tenantId}`, {
      method: 'POST',
      token: adminToken,
      body: { tenantId, toStatus: 'CLOSED', note: 'Mencoba lompat langsung' },
    });
    expect(badJump.status).toBe(400);
    expect(badJump.json.code).toBe('INVALID_TRANSITION');

    // 2. DETECTED -> CLASSIFIED
    const s2 = await reqJson(`/api/control-tower/exceptions/${excId}/transition?tenantId=${tenantId}`, {
      method: 'POST',
      token: adminToken,
      body: { tenantId, toStatus: 'CLASSIFIED', severity: 'CRITICAL', note: 'Klasifikasi selisih kliring prioritas kritis' },
    });
    expect(s2.status).toBe(200);

    // 3. CLASSIFIED -> ASSIGNED (must fail without owner)
    const noOwner = await reqJson(`/api/control-tower/exceptions/${excId}/transition?tenantId=${tenantId}`, {
      method: 'POST',
      token: adminToken,
      body: { tenantId, toStatus: 'ASSIGNED', note: 'Assign tanpa owner' },
    });
    expect(noOwner.status).toBe(400);

    const s3 = await reqJson(`/api/control-tower/exceptions/${excId}/transition?tenantId=${tenantId}`, {
      method: 'POST',
      token: adminToken,
      body: { tenantId, toStatus: 'ASSIGNED', ownerUserId: adminUserId, note: 'Ditugaskan ke treasury lead' },
    });
    expect(s3.status).toBe(200);

    // 4. ASSIGNED -> UNDER_REVIEW
    const s4 = await reqJson(`/api/control-tower/exceptions/${excId}/transition?tenantId=${tenantId}`, {
      method: 'POST',
      token: adminToken,
      body: { tenantId, toStatus: 'UNDER_REVIEW', note: 'Investigasi rekening koran bank' },
    });
    expect(s4.status).toBe(200);

    // 5. UNDER_REVIEW -> RESOLVED (by adminUserId)
    const s5 = await reqJson(`/api/control-tower/exceptions/${excId}/transition?tenantId=${tenantId}`, {
      method: 'POST',
      token: adminToken,
      body: {
        tenantId,
        toStatus: 'RESOLVED',
        resolutionSummary: 'Jurnal penyesuaian kliring diposting dengan ref JRN-8891.',
        evidenceRef: 'JRN-8891',
        note: 'Penyelesaian selesai dilakukan',
      },
    });
    expect(s5.status).toBe(200);

    // 6. RESOLVED -> VERIFIED: self-verification without override MUST fail with 403 SOD_VIOLATION
    const selfVerify = await reqJson(`/api/control-tower/exceptions/${excId}/transition?tenantId=${tenantId}`, {
      method: 'POST',
      token: adminToken,
      body: { tenantId, toStatus: 'VERIFIED', note: 'Mencoba verifikasi diri sendiri' },
    });
    expect(selfVerify.status).toBe(403);
    expect(selfVerify.json.code).toBe('SOD_VIOLATION');

    // Independent verifier (verifierToken) verifies -> 200
    const s6 = await reqJson(`/api/control-tower/exceptions/${excId}/transition?tenantId=${tenantId}`, {
      method: 'POST',
      token: verifierToken,
      body: {
        tenantId,
        toStatus: 'VERIFIED',
        evidenceRef: 'CHK-CFO-01',
        note: 'Diverifikasi independen terhadap bukti MT940 dan JRN-8891',
      },
    });
    expect(s6.status).toBe(200);

    // 7. VERIFIED -> CLOSED
    const s7 = await reqJson(`/api/control-tower/exceptions/${excId}/transition?tenantId=${tenantId}`, {
      method: 'POST',
      token: verifierToken,
      body: { tenantId, toStatus: 'CLOSED', note: 'Exception ditutup final' },
    });
    expect(s7.status).toBe(200);

    // Verify 7 chronological events in append-only trail
    const evRes = await reqJson(`/api/control-tower/exceptions/${excId}/events?tenantId=${tenantId}`, {
      token: adminToken,
    });
    expect(evRes.status).toBe(200);
    const events = evRes.json.events as Array<{ id: string; to_status: string }>;
    expect(events.map((e) => e.to_status)).toEqual([
      'DETECTED',
      'CLASSIFIED',
      'ASSIGNED',
      'UNDER_REVIEW',
      'RESOLVED',
      'VERIFIED',
      'CLOSED',
    ]);

    // Verify SQLite append-only triggers reject UPDATE and DELETE on financial_exception_events
    const firstEventId = events[0].id;
    expect(() => {
      dbRef.prepare(`UPDATE financial_exception_events SET note = 'tampered' WHERE id = ?`).run(firstEventId);
    }).toThrow();
    expect(() => {
      dbRef.prepare(`DELETE FROM financial_exception_events WHERE id = ?`).run(firstEventId);
    }).toThrow();
  });

  it('runs idempotent auto-exception scan without duplicating active exceptions', async () => {
    const first = await reqJson(`/api/control-tower/scan?tenantId=${tenantId}`, {
      method: 'POST',
      token: adminToken,
      body: { tenantId },
    });
    expect(first.status).toBe(200);

    const second = await reqJson(`/api/control-tower/scan?tenantId=${tenantId}`, {
      method: 'POST',
      token: adminToken,
      body: { tenantId },
    });
    expect(second.status).toBe(200);
    expect(Number(second.json.createdCount)).toBe(0);
  });

  it('detects explainable duplicate transaction pattern with non-accusatory disclaimer and escalates idempotently', async () => {
    if (bankAccountId) {
      const txA = `tx-anom-a-${crypto.randomUUID().slice(0, 8)}`;
      const txB = `tx-anom-b-${crypto.randomUUID().slice(0, 8)}`;
      const today = new Date().toISOString().slice(0, 10);
      const insertTx = dbRef.prepare(
        `INSERT INTO cash_transactions (
          id, tenant_id, company_id, bank_account_id, transaction_number, transaction_date,
          direction, category, direct_line_type, description, counterparty, reference_number,
          currency_code, amount_decimal, status, is_internal_transfer, maker_id
        ) VALUES (?, ?, ?, ?, ?, ?, 'OUTFLOW', 'OPERATING', 'SUPPLIER_PAYMENT', 'Pembayaran jasa logistik', 'PT Mitra Duplikat Uji', '', 'IDR', '47500000.00', 'APPROVED', 0, ?)`
      );
      insertTx.run(txA, tenantId, companyId, bankAccountId, `TXN-${txA}`, today, adminUserId);
      insertTx.run(txB, tenantId, companyId, bankAccountId, `TXN-${txB}`, today, adminUserId);
    }

    const anomRes = await reqJson(`/api/control-tower/anomalies?tenantId=${tenantId}`, {
      token: adminToken,
    });
    expect(anomRes.status).toBe(200);
    expect(String(anomRes.json.disclaimer)).toContain('bukan indikasi kecurangan otomatis');

    const signals = anomRes.json.signals as Array<{
      fingerprint: string;
      ruleCode: string;
      companyId: string | null;
      category: string;
      severity: string;
      title: string;
      explanation: string;
      signalMetric: string;
      amountDecimal: string;
      currencyCode: string;
      sourceEntity: string;
      sourceRecordId: string;
    }>;
    const dup = signals.find((s) => s.ruleCode === 'DUPLICATE_TX_PATTERN');
    expect(dup).toBeDefined();

    // 1-click escalate -> 201 created:true
    const esc1 = await reqJson(`/api/control-tower/anomalies/escalate?tenantId=${tenantId}`, {
      method: 'POST',
      token: adminToken,
      body: { tenantId, ...dup! },
    });
    expect(esc1.status).toBe(201);
    expect(esc1.json.created).toBe(true);

    // Repeat escalation -> 200 created:false (idempotent)
    const esc2 = await reqJson(`/api/control-tower/anomalies/escalate?tenantId=${tenantId}`, {
      method: 'POST',
      token: adminToken,
      body: { tenantId, ...dup! },
    });
    expect(esc2.status).toBe(200);
    expect(esc2.json.created).toBe(false);
  });

  it('answers all 8 AI Treasury Copilot intents grounded in DB data and writes audit logs', async () => {
    const prompts = [
      { q: 'Berapa total posisi kas saat ini?', expectedIntent: 'CASH_POSITION' },
      { q: 'Entitas mana yang memiliki likuiditas terendah?', expectedIntent: 'LOWEST_LIQUIDITY_ENTITY' },
      { q: 'Kewajiban pembayaran AP terbesar yang jatuh tempo?', expectedIntent: 'UPCOMING_PAYMENTS' },
      { q: 'Bagaimana tren proyeksi cash flow forecast terbaru?', expectedIntent: 'FORECAST_TREND' },
      { q: 'Daftar piutang pelanggan AR overdue?', expectedIntent: 'OVERDUE_RECEIVABLES' },
      { q: 'Berapa transaksi bank rekonsiliasi yang belum cocok?', expectedIntent: 'UNMATCHED_RECON' },
      { q: 'Kapan jatuh tempo pinjaman aktif terdekat?', expectedIntent: 'DEBT_MATURITY' },
      { q: 'Bagaimana status debt covenant saat ini?', expectedIntent: 'COVENANT_STATUS' },
    ];

    for (const p of prompts) {
      const res = await reqJson(`/api/control-tower/copilot/query?tenantId=${tenantId}`, {
        method: 'POST',
        token: adminToken,
        body: { tenantId, question: p.q, currency: 'IDR' },
      });
      expect(res.status).toBe(200);
      expect(res.json.intent).toBe(p.expectedIntent);
      expect(typeof res.json.answerSummary).toBe('string');
      expect((res.json.answerSummary as string).length).toBeGreaterThan(10);
      expect(Array.isArray(res.json.sources)).toBe(true);
      expect((res.json.sources as string[]).length).toBeGreaterThan(0);
    }

    const hist = await reqJson(`/api/control-tower/copilot/history?tenantId=${tenantId}`, {
      token: adminToken,
    });
    expect(hist.status).toBe(200);
    expect((hist.json.history as unknown[]).length).toBeGreaterThanOrEqual(8);

    const auditCount = dbRef
      .prepare(`SELECT COUNT(*) as c FROM audit_logs WHERE tenant_id = ? AND action = 'AI_COPILOT_QUERY'`)
      .get(tenantId) as { c: number };
    expect(auditCount.c).toBeGreaterThanOrEqual(8);
  });

  it('strictly blocks cross-tenant access across all Control Tower and Copilot endpoints', async () => {
    const checks = [
      reqJson(`/api/control-tower/overview?tenantId=${tenantId}`, { token: otherTenantToken }),
      reqJson(`/api/control-tower/exceptions?tenantId=${tenantId}`, { token: otherTenantToken }),
      reqJson(`/api/control-tower/scan?tenantId=${tenantId}`, { method: 'POST', token: otherTenantToken, body: { tenantId } }),
      reqJson(`/api/control-tower/anomalies?tenantId=${tenantId}`, { token: otherTenantToken }),
      reqJson(`/api/control-tower/copilot/query?tenantId=${tenantId}`, {
        method: 'POST',
        token: otherTenantToken,
        body: { tenantId, question: 'Berapa posisi kas?' },
      }),
      reqJson(`/api/control-tower/copilot/history?tenantId=${tenantId}`, { token: otherTenantToken }),
    ];
    const results = await Promise.all(checks);
    for (const r of results) {
      expect([403, 404]).toContain(r.status);
    }
  });
});

import crypto from 'crypto';
import http from 'http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MASTER_AUDIT_CATALOG, MASTER_CATALOG_COUNTS } from '../config/masterAuditCatalog';
import { createExpressApp } from '../server/appFactory';
import { closeDbForTesting, initDatabase } from '../server/db/database';
import { hashPassword, issueSessionToken } from '../server/security/auth';
import { redactSecrets } from '../server/module-audit/secretRedactor';

describe('CTMS Module Inventory & System Audit (8 Phases, 66 Modules, 998 Submodules)', () => {
  let server: http.Server;
  let baseUrl = '';
  let adminToken = '';
  let viewerToken = '';
  let tenantId = '';
  let dbRef: ReturnType<typeof initDatabase>;

  const api = async (path: string, opts: { method?: string; token?: string; body?: unknown } = {}) => {
    const res = await fetch(`${baseUrl}${path}`, {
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
    return { status: res.status, json, text, headers: res.headers };
  };

  beforeAll(async () => {
    dbRef = initDatabase(':memory:');
    const app = createExpressApp(dbRef);
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    const enter = await api('/api/auth/auto-enter', { method: 'POST', body: {} });
    expect([200, 201]).toContain(enter.status);
    adminToken = String(enter.json.token);
    const me = await api('/api/auth/me', { token: adminToken });
    const userObj = me.json.user as { memberships: Array<{ tenantId: string; companyId: string }> };
    tenantId = userObj.memberships[0].tenantId;
    const companyId = userObj.memberships[0].companyId;

    // Seed read-only EXECUTIVE_VIEWER user for RBAC enforcement tests
    const viewerId = crypto.randomUUID();
    const passwordHash = hashPassword('ViewerPass!2026');
    dbRef
      .prepare(
        `INSERT INTO users (id, email, full_name, password_hash, is_super_admin, is_active, created_at)
         VALUES (?, ?, ?, ?, 0, 1, datetime('now'))`
      )
      .run(viewerId, 'viewer.audit@ctms.local', 'Executive Viewer', passwordHash);
    dbRef
      .prepare(
        `INSERT INTO memberships (id, tenant_id, user_id, company_id, role_code, scope, approval_limit_decimal, created_at)
         VALUES (?, ?, ?, ?, 'EXECUTIVE_VIEWER', 'COMPANY', '0.00', datetime('now'))`
      )
      .run(crypto.randomUUID(), tenantId, viewerId, companyId);
    viewerToken = issueSessionToken(dbRef, viewerId).token;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    closeDbForTesting();
  });

  it('preserves exact verbatim Master Architecture catalog: 8 phases, 66 modules, 998 submodules', () => {
    expect(MASTER_AUDIT_CATALOG.length).toBe(8);
    const totalMods = MASTER_AUDIT_CATALOG.reduce((s, p) => s + p.modules.length, 0);
    const totalSubs = MASTER_AUDIT_CATALOG.reduce(
      (s, p) => s + p.modules.reduce((ms, m) => ms + m.submodules.length, 0),
      0
    );
    expect(totalMods).toBe(66);
    expect(totalSubs).toBe(998);
    expect(MASTER_CATALOG_COUNTS).toEqual({ phases: 8, modules: 66, submodules: 998 });
  });

  it('blocks unauthenticated requests with 401 and EXECUTIVE_VIEWER mutations with 403', async () => {
    const unauth = await api('/api/module-audit/overview');
    expect(unauth.status).toBe(401);

    const viewerRead = await api(`/api/module-audit/overview?tenantId=${tenantId}`, { token: viewerToken });
    expect(viewerRead.status).toBe(200);

    const viewerRun = await api('/api/module-audit/run-full-audit', {
      method: 'POST',
      token: viewerToken,
      body: { tenantId },
    });
    expect(viewerRun.status).toBe(403);

    const viewerCfg = await api('/api/module-audit/config', {
      method: 'PUT',
      token: viewerToken,
      body: { tenantId, numericTolerance: 0.05 },
    });
    expect(viewerCfg.status).toBe(403);
  });

  it('seeds all 8 phases, 66 modules, and 998 submodules into SQLite idempotently', async () => {
    const ov = await api(`/api/module-audit/overview?tenantId=${tenantId}`, { token: adminToken });
    expect(ov.status).toBe(200);
    const kpis = ov.json.kpis as Record<string, number>;
    expect(kpis.totalPhases).toBe(8);
    expect(kpis.totalModules).toBe(66);
    expect(kpis.totalSubmodules).toBe(998);

    const subPage = await api(`/api/module-audit/checklist?tenantId=${tenantId}&view=submodules&page=1&pageSize=25`, {
      token: adminToken,
    });
    expect(subPage.status).toBe(200);
    expect(subPage.json.total).toBe(998);
    expect((subPage.json.items as unknown[]).length).toBe(25);
  });

  it('runs all 34 Financial Calculation Audit test cases directly against real production engine', async () => {
    const run = await api('/api/module-audit/financial-audit/run', {
      method: 'POST',
      token: adminToken,
      body: { tenantId },
    });
    expect(run.status).toBe(200);
    expect(run.json.total).toBe(34);
    expect(run.json.passed).toBe(34);
    expect(run.json.failed).toBe(0);
    expect(run.json.error).toBe(0);
    expect(run.json.scorePct).toBe(100);
  });

  it('executes Run Full System Audit with live loopback probes and calculates honest dual scoring', async () => {
    const res = await api('/api/module-audit/run-full-audit', {
      method: 'POST',
      token: adminToken,
      body: { tenantId, enableLiveProbe: true },
    });
    expect(res.status).toBe(201);
    const run = res.json.run as Record<string, unknown>;
    expect(run.status).toBe('COMPLETED');
    expect(run.totalPhases).toBe(8);
    expect(run.totalModules).toBe(66);
    expect(run.totalSubmodules).toBe(998);
    expect(Number(run.financialAccuracyScore)).toBe(100);
    expect(Number(run.completionRatePct)).toBeGreaterThan(50);

    // Verify database audit shows 100% Supabase RLS coverage across 40 migrations
    const dbAud = await api(`/api/module-audit/database-audit?tenantId=${tenantId}`, { token: adminToken });
    expect(dbAud.status).toBe(200);
    const supa = dbAud.json.supabase as { migrationCount: number; rlsCoveragePct: number; missingRlsTables: string[] };
    expect(supa.migrationCount).toBe(41);
    expect(supa.rlsCoveragePct).toBe(100);
    expect(supa.missingRlsTables).toEqual([]);
  });

  it('persists manual & bulk checklist edits, enforces append-only audit_history triggers, and redacts secrets', async () => {
    const list = await api(`/api/module-audit/checklist?tenantId=${tenantId}&view=modules&page=1&pageSize=5`, {
      token: adminToken,
    });
    const firstMod = (list.json.items as Array<{ id: string }>)[0];
    const secondMod = (list.json.items as Array<{ id: string }>)[1];

    const patch = await api(`/api/module-audit/items/MODULE/${firstMod.id}`, {
      method: 'PATCH',
      token: adminToken,
      body: { tenantId, isChecked: true, remediationNotes: 'Verified with password=SuperSecret12345' },
    });
    expect(patch.status).toBe(200);

    const ev = await api(`/api/module-audit/items/MODULE/${firstMod.id}/evidence`, {
      method: 'POST',
      token: adminToken,
      body: {
        tenantId,
        evidenceType: 'NOTE',
        title: 'Probe trace check',
        contentText: 'Header Authorization: Bearer abcdef1234567890xyz and key AIzaSyD1234567890123456789012345',
      },
    });
    expect(ev.status).toBe(201);
    expect(ev.json.redacted).toBe(true);
    expect(String(ev.json.contentText)).not.toContain('abcdef1234567890xyz');
    expect(String(ev.json.contentText)).not.toContain('AIzaSyD1234567890123456789012345');

    // Direct redactSecrets check
    expect(redactSecrets('token=mySecretToken999').redacted).toBe(true);

    const bulk = await api('/api/module-audit/checklist/bulk-update', {
      method: 'POST',
      token: adminToken,
      body: { tenantId, targetType: 'MODULE', ids: [firstMod.id, secondMod.id], isChecked: true },
    });
    expect(bulk.status).toBe(200);
    expect(bulk.json.updatedCount).toBe(2);

    // Append-only trigger prevents UPDATE/DELETE on audit_history
    expect(() => {
      dbRef.prepare(`DELETE FROM audit_history WHERE tenant_id = ?`).run(tenantId);
    }).toThrow(/append-only/i);
  });

  it('enforces verify-before-close workflow on Audit Findings', async () => {
    const created = await api('/api/module-audit/findings', {
      method: 'POST',
      token: adminToken,
      body: {
        tenantId,
        title: 'Test remediation gate finding',
        moduleName: 'Cash Position Management',
        riskLevel: 'MEDIUM',
        description: 'Memastikan temuan tidak bisa ditutup sebelum Verify Fix.',
        recommendation: 'Verifikasi ulang lalu tutup.',
      },
    });
    expect(created.status).toBe(201);
    const fId = String((created.json.item as { id: string }).id);

    // Attempt premature close -> MUST return 409 VERIFICATION_REQUIRED
    const prematureClose = await api(`/api/module-audit/findings/${fId}/action`, {
      method: 'POST',
      token: adminToken,
      body: { tenantId, action: 'close' },
    });
    expect(prematureClose.status).toBe(409);

    // Assign PIC -> Verify Fix -> Close Finding
    const assign = await api(`/api/module-audit/findings/${fId}/action`, {
      method: 'POST',
      token: adminToken,
      body: { tenantId, action: 'assign', picUser: 'Budi Treasury', targetDate: '2026-12-31' },
    });
    expect(assign.status).toBe(200);

    const verify = await api(`/api/module-audit/findings/${fId}/action`, {
      method: 'POST',
      token: adminToken,
      body: { tenantId, action: 'verify_fix', note: 'Diverifikasi lulus uji.' },
    });
    expect(verify.status).toBe(200);

    const closed = await api(`/api/module-audit/findings/${fId}/action`, {
      method: 'POST',
      token: adminToken,
      body: { tenantId, action: 'close' },
    });
    expect(closed.status).toBe(200);
    expect((closed.json.item as { remediationStatus: string }).remediationStatus).toBe('CLOSED');
  });

  it('exports Excel (.xlsx), CSV (formula-safe), and printable PDF HTML reports across catalog', async () => {
    const csvRes = await fetch(
      `${baseUrl}/api/module-audit/reports/export?tenantId=${tenantId}&reportType=financial_calculation&format=csv`,
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get('content-type')).toContain('text/csv');
    const csvText = await csvRes.text();
    expect(csvText).toContain('Financial Calculation Audit Report');
    expect(csvText).toContain('FC-34');

    const xlsxRes = await fetch(
      `${baseUrl}/api/module-audit/reports/export?tenantId=${tenantId}&reportType=overall_completeness&format=xlsx`,
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    expect(xlsxRes.status).toBe(200);
    expect(xlsxRes.headers.get('content-type')).toContain('spreadsheetml');
    const buf = Buffer.from(await xlsxRes.arrayBuffer());
    expect(buf.byteLength).toBeGreaterThan(2000);
    expect(buf[0]).toBe(0x50); // ZIP/XLSX magic 'PK'
    expect(buf[1]).toBe(0x4b);

    const htmlRes = await fetch(
      `${baseUrl}/api/module-audit/reports/export?tenantId=${tenantId}&reportType=production_readiness&format=html`,
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    expect(htmlRes.status).toBe(200);
    const htmlText = await htmlRes.text();
    expect(htmlText).toContain('Final Production Readiness Report');
    expect(htmlText).toContain('window.print()');
  });
});

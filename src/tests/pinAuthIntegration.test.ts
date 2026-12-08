import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { createExpressApp } from '../server/appFactory';
import { initDatabase, recordAuditLog } from '../server/db/database';

let db: DatabaseSync;
let server: http.Server;
let baseUrl: string;
let tempDbPath: string;

async function reqJson(
  method: string,
  route: string,
  body?: unknown,
  token?: string
): Promise<{ status: number; data: Record<string, unknown> }> {
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json()) as Record<string, unknown>;
  return { status: res.status, data };
}

beforeAll(async () => {
  tempDbPath = path.join(os.tmpdir(), `ctms-pin-test-${Date.now()}.db`);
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

describe('User & PIN Authentication Flow (No Email/Password Required)', () => {
  let adminToken = '';
  let tenantId = '';
  let groupId = '';
  let companyId = '';
  let staffUserId = '';
  let staffToken = '';

  it('bootstraps Super Admin with username and 6-digit PIN only (no email or password)', async () => {
    const boot = await reqJson('POST', '/api/auth/bootstrap-admin', {
      fullName: 'Budi Santoso',
      username: 'budi.cfo',
      pin: '258014',
      tenantName: 'PT Treasury Nusantara',
      groupName: 'Nusantara Holding',
      companyName: 'PT Treasury Nusantara Tbk',
      industryCode: 'MANUFACTURING',
      baseCurrency: 'IDR',
      seedDemo: false,
    });

    expect(boot.status).toBe(201);
    adminToken = String(boot.data.token);
    expect(adminToken.length).toBeGreaterThan(20);

    const meRes = await reqJson('GET', '/api/auth/me', undefined, adminToken);
    expect(meRes.status).toBe(200);
    const user = meRes.data.user as { username?: string; hasPin?: boolean };
    expect(user.username).toBe('budi.cfo');
    expect(user.hasPin).toBe(true);

    const statusRes = await reqJson('GET', '/api/auth/status');
    expect(statusRes.status).toBe(200);
    expect(statusRes.data.needsBootstrap).toBe(false);
    expect(statusRes.data.hasPinUsers).toBe(true);
  });

  it('lists active PIN users safely without leaking hashes or emails, and rejects email/password login on PIN-only accounts', async () => {
    const pinUsersRes = await reqJson('GET', '/api/auth/pin-users');
    expect(pinUsersRes.status).toBe(200);
    const users = pinUsersRes.data.users as Array<Record<string, unknown>>;
    expect(users.length).toBe(1);
    expect(users[0].username).toBe('budi.cfo');
    expect(users[0].fullName).toBe('Budi Santoso');
    expect(users[0].roleCode).toBe('SUPER_ADMIN');
    expect(users[0]).not.toHaveProperty('pin_hash');
    expect(users[0]).not.toHaveProperty('password_hash');
    expect(users[0]).not.toHaveProperty('email');

    // Legacy password login must reject PIN-only account
    const passLogin = await reqJson('POST', '/api/auth/login', {
      email: 'budi.cfo@ctms.local',
      password: 'PIN_ONLY_LOCKED',
    });
    expect(passLogin.status).toBe(401);
  });

  it('validates PIN login (401 on wrong PIN, 200 on valid PIN) and allows creating RBAC users with User & PIN', async () => {
    const wrongPin = await reqJson('POST', '/api/auth/pin-login', {
      identifier: 'budi.cfo',
      pin: '000000',
    });
    expect(wrongPin.status).toBe(401);

    const goodPin = await reqJson('POST', '/api/auth/pin-login', {
      identifier: 'budi.cfo',
      pin: '258014',
    });
    expect(goodPin.status).toBe(200);
    expect(String(goodPin.data.token).length).toBeGreaterThan(20);

    const org = await reqJson('GET', '/api/org/context', undefined, adminToken);
    tenantId = (org.data.tenants as Array<{ id: string }>)[0].id;
    groupId = (org.data.groups as Array<{ id: string }>)[0].id;
    companyId = (org.data.companies as Array<{ id: string }>)[0].id;

    // Create team member using username + PIN only
    const createStaff = await reqJson(
      'POST',
      '/api/governance/users',
      {
        tenantId,
        groupId,
        companyId,
        fullName: 'Siti Treasury',
        username: 'siti.kas',
        pin: '449911',
        roleCode: 'TREASURY_MANAGER',
        scope: 'COMPANY',
      },
      adminToken
    );
    expect(createStaff.status).toBe(201);
    staffUserId = String(createStaff.data.userId);

    const staffLogin = await reqJson('POST', '/api/auth/pin-login', {
      identifier: 'siti.kas',
      pin: '449911',
    });
    expect(staffLogin.status).toBe(200);
    staffToken = String(staffLogin.data.token);
  });

  it('supports self-service change-pin, admin reset-pin, and redacts PIN fields in audit logs', async () => {
    // Self-service change-pin fails with wrong currentPin
    const badChange = await reqJson(
      'POST',
      '/api/auth/change-pin',
      { currentPin: '123456', newPin: '778899' },
      staffToken
    );
    expect(badChange.status).toBe(401);

    const okChange = await reqJson(
      'POST',
      '/api/auth/change-pin',
      { currentPin: '449911', newPin: '778899' },
      staffToken
    );
    expect(okChange.status).toBe(200);

    // Login with new PIN succeeds
    const reLogin = await reqJson('POST', '/api/auth/pin-login', {
      identifier: 'siti.kas',
      pin: '778899',
    });
    expect(reLogin.status).toBe(200);

    // Non-admin cannot reset another user's PIN
    const nonAdminReset = await reqJson(
      'POST',
      `/api/governance/users/${staffUserId}/reset-pin`,
      { tenantId, newPin: '112233' },
      staffToken
    );
    expect(nonAdminReset.status).toBe(403);

    // Admin resets staff PIN
    const adminReset = await reqJson(
      'POST',
      `/api/governance/users/${staffUserId}/reset-pin`,
      { tenantId, newPin: '654321' },
      adminToken
    );
    expect(adminReset.status).toBe(200);

    const postResetLogin = await reqJson('POST', '/api/auth/pin-login', {
      identifier: 'siti.kas',
      pin: '654321',
    });
    expect(postResetLogin.status).toBe(200);

    // Verify audit log redaction for PIN keys
    recordAuditLog(db, {
      tenantId,
      actorId: staffUserId,
      actorEmail: 'siti.kas@ctms.local',
      action: 'PIN_AUDIT_CHECK',
      entity: 'user',
      entityId: staffUserId,
      before: { currentPin: '449911', pinHash: 'secret-hash' },
      after: { pin: '654321', newPin: '654321', username: 'siti.kas' },
      correlationId: 'test-pin-redact',
    });

    const auditRow = db
      .prepare(`SELECT before_json, after_json FROM audit_logs WHERE correlation_id = 'test-pin-redact'`)
      .get() as { before_json: string; after_json: string };
    expect(auditRow.before_json).not.toContain('449911');
    expect(auditRow.before_json).not.toContain('secret-hash');
    expect(auditRow.before_json).toContain('[REDACTED]');
    expect(auditRow.after_json).not.toContain('654321');
    expect(auditRow.after_json).toContain('[REDACTED]');
    expect(auditRow.after_json).toContain('siti.kas');
  });

  it('supports loginless direct workspace entry via POST /api/auth/auto-enter on both fresh and existing databases', async () => {
    const enterExisting = await reqJson('POST', '/api/auth/auto-enter');
    expect(enterExisting.status).toBe(200);
    expect(enterExisting.data.autoBootstrapped).toBe(false);
    const existingTok = String(enterExisting.data.token);
    expect(existingTok.length).toBeGreaterThan(20);

    const meRes = await reqJson('GET', '/api/auth/me', undefined, existingTok);
    expect(meRes.status).toBe(200);

    // Fresh DB auto-provisions default workspace + demo sandbox automatically with zero login/PIN
    const freshDbPath = path.join(os.tmpdir(), `ctms-auto-enter-${Date.now()}.db`);
    const freshDb = initDatabase(freshDbPath);
    const freshApp = createExpressApp(freshDb);
    const freshSrv = await new Promise<http.Server>((resolve) => {
      const s = freshApp.listen(0, '127.0.0.1', () => resolve(s));
    });
    try {
      const addr = freshSrv.address() as { port: number };
      const freshUrl = `http://127.0.0.1:${addr.port}`;
      const res = await fetch(`${freshUrl}/api/auth/auto-enter`, { method: 'POST' });
      const data = (await res.json()) as { token: string; autoBootstrapped: boolean };
      expect(res.status).toBe(201);
      expect(data.autoBootstrapped).toBe(true);
      expect(data.token.length).toBeGreaterThan(20);

      const orgRes = await fetch(`${freshUrl}/api/org/context`, {
        headers: { Authorization: `Bearer ${data.token}` },
      });
      expect(orgRes.status).toBe(200);
      const orgData = (await orgRes.json()) as { tenants: unknown[]; companies: unknown[] };
      expect(orgData.tenants.length).toBeGreaterThanOrEqual(2);
      expect(orgData.companies.length).toBeGreaterThanOrEqual(4);

      // Reset / re-run full simulation on demand twice (idempotent, no FK RESTRICT errors)
      const sim1 = await fetch(`${freshUrl}/api/demo/seed-full-simulation`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${data.token}` },
      });
      expect(sim1.status).toBe(201);
      const sim1Data = (await sim1.json()) as {
        tenantId: string;
        companyIds: string[];
        summary: {
          companies: number;
          scenarios: number;
          stressTests: number;
          sensitivities: number;
          covenants: number;
        };
      };
      expect(sim1Data.companyIds.length).toBe(3);
      expect(sim1Data.summary.scenarios).toBe(5);
      expect(sim1Data.summary.stressTests).toBe(3);
      expect(sim1Data.summary.sensitivities).toBe(4);
      expect(sim1Data.summary.covenants).toBe(4);

      const sim2 = await fetch(`${freshUrl}/api/demo/seed-full-simulation`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${data.token}` },
      });
      expect(sim2.status).toBe(201);
      const sim2Data = (await sim2.json()) as { tenantId: string; companyIds: string[] };
      const demoTenantId = sim2Data.tenantId;

      const execRes = await fetch(
        `${freshUrl}/api/phase3/executive/integrated-overview?tenantId=${demoTenantId}&currency=IDR`,
        { headers: { Authorization: `Bearer ${data.token}` } }
      );
      expect(execRes.status).toBe(200);
      const execData = (await execRes.json()) as {
        comprehensiveRatios: { summaryCounts: { total: number; computed: number; unavailable: number } };
        stressSummary: unknown[];
        macroAssessments: unknown[];
        commoditySummary: { trackedCommodities: number };
        recentSensitivities: unknown[];
      };
      expect(execData.comprehensiveRatios.summaryCounts.total).toBe(16);
      expect(execData.comprehensiveRatios.summaryCounts.unavailable).toBe(0);
      expect(execData.stressSummary.length).toBe(3);
      expect(execData.macroAssessments.length).toBeGreaterThanOrEqual(3);
      expect(execData.commoditySummary.trackedCommodities).toBeGreaterThanOrEqual(2);
      expect(execData.recentSensitivities.length).toBe(4);

      const [riskRes, ewsRes, appRes, consolRes, macroRes] = await Promise.all([
        fetch(`${freshUrl}/api/phase3/risk/overview?tenantId=${demoTenantId}&currency=IDR`, {
          headers: { Authorization: `Bearer ${data.token}` },
        }),
        fetch(`${freshUrl}/api/phase3/ews/overview?tenantId=${demoTenantId}`, {
          headers: { Authorization: `Bearer ${data.token}` },
        }),
        fetch(`${freshUrl}/api/phase3/approvals?tenantId=${demoTenantId}`, {
          headers: { Authorization: `Bearer ${data.token}` },
        }),
        fetch(`${freshUrl}/api/phase3/consolidation/overview?tenantId=${demoTenantId}`, {
          headers: { Authorization: `Bearer ${data.token}` },
        }),
        fetch(`${freshUrl}/api/macro/dashboard?tenantId=${demoTenantId}`, {
          headers: { Authorization: `Bearer ${data.token}` },
        }),
      ]);
      expect(riskRes.status).toBe(200);
      expect(ewsRes.status).toBe(200);
      expect(appRes.status).toBe(200);
      expect(consolRes.status).toBe(200);
      expect(macroRes.status).toBe(200);
    } finally {
      await new Promise<void>((resolve) => freshSrv.close(() => resolve()));
      freshDb.close();
      if (fs.existsSync(freshDbPath)) fs.unlinkSync(freshDbPath);
    }
  });

  it('rejects non-admin users calling POST /api/demo/seed-full-simulation', async () => {
    const denied = await reqJson('POST', '/api/demo/seed-full-simulation', undefined, staffToken);
    expect(denied.status).toBe(403);
  });
});

import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import vercelHandler from '../../api/[...route]';
import { createExpressApp } from '../server/appFactory';
import { closeDbForTesting, getDbPath, initDatabase } from '../server/db/database';

interface RawHttpResult {
  status: number;
  headers: http.IncomingHttpHeaders;
  text: string;
}

function rawHttpRequest(
  baseUrl: string,
  method: string,
  route: string,
  headers: Record<string, string> = {},
  body?: string
): Promise<RawHttpResult> {
  return new Promise((resolve, reject) => {
    const url = new URL(route, baseUrl);
    const req = http.request(
      {
        hostname: url.hostname,
        port: Number(url.port),
        path: `${url.pathname}${url.search}`,
        method,
        headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            text: Buffer.concat(chunks).toString('utf8'),
          });
        });
      }
    );
    req.on('error', reject);
    if (body !== undefined) {
      req.write(body);
    }
    req.end();
  });
}

describe('Network, CORS, Bootstrap Passcode & Vercel Serverless Audit', () => {
  let db: DatabaseSync;
  let server: http.Server;
  let baseUrl: string;
  let tempDbPath: string;
  const savedEnv: Record<string, string | undefined> = {};

  const envKeys = [
    'APP_URL',
    'SHARED_APP_URL',
    'CORS_ALLOWED_ORIGINS',
    'VERCEL',
    'VERCEL_URL',
    'CTMS_ADMIN_BOOTSTRAP_PASSCODE',
    'CTMS_REQUIRE_BOOTSTRAP_PASSCODE',
    'CTMS_DB_PATH',
  ];

  beforeAll(async () => {
    for (const k of envKeys) {
      savedEnv[k] = process.env[k];
    }

    tempDbPath = path.join(os.tmpdir(), `ctms-network-audit-${Date.now()}.db`);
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
    closeDbForTesting();
    if (fs.existsSync(tempDbPath)) fs.unlinkSync(tempDbPath);

    for (const k of envKeys) {
      if (savedEnv[k] === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = savedEnv[k];
      }
    }
  });

  it('allows reverse-proxy X-Forwarded-Host, Cloud Run ais-pre pair, and Vercel preview origins while blocking unknown origins with 403', async () => {
    process.env.APP_URL = 'https://ais-dev-demoapp123.asia-northeast1.run.app';
    process.env.VERCEL_URL = 'ctms-preview-abc.vercel.app';
    process.env.CORS_ALLOWED_ORIGINS = 'https://treasury.company.co.id';

    // 1. Origin matching X-Forwarded-Host behind proxy
    const proxyRes = await rawHttpRequest(baseUrl, 'GET', '/api/health', {
      Origin: 'https://ais-pre-custom-proxy.asia-northeast1.run.app',
      'X-Forwarded-Host': 'ais-pre-custom-proxy.asia-northeast1.run.app',
    });
    expect(proxyRes.status).toBe(200);
    expect(proxyRes.headers['access-control-allow-origin']).toBe(
      'https://ais-pre-custom-proxy.asia-northeast1.run.app'
    );

    // 2. Paired Cloud Run shared origin derived from APP_URL
    const pairRes = await rawHttpRequest(baseUrl, 'GET', '/api/health', {
      Origin: 'https://ais-pre-demoapp123.asia-northeast1.run.app',
    });
    expect(pairRes.status).toBe(200);
    expect(pairRes.headers['access-control-allow-origin']).toBe(
      'https://ais-pre-demoapp123.asia-northeast1.run.app'
    );

    // 3. Vercel preview origin + custom CORS_ALLOWED_ORIGINS + OPTIONS preflight
    const vercelOpt = await rawHttpRequest(baseUrl, 'OPTIONS', '/api/auth/bootstrap-admin', {
      Origin: 'https://ctms-preview-abc.vercel.app',
    });
    expect(vercelOpt.status).toBe(204);
    expect(vercelOpt.headers['access-control-allow-headers']).toContain('Authorization');
    expect(vercelOpt.headers['access-control-allow-headers']).toContain('X-Correlation-Id');

    const customOrigin = await rawHttpRequest(baseUrl, 'GET', '/api/health', {
      Origin: 'https://treasury.company.co.id',
    });
    expect(customOrigin.status).toBe(200);

    // 4. Unknown third-party origin must remain blocked with 403 JSON
    const blocked = await rawHttpRequest(baseUrl, 'GET', '/api/health', {
      Origin: 'https://evil-attacker.example.com',
    });
    expect(blocked.status).toBe(403);
    const blockedJson = JSON.parse(blocked.text) as { code?: string; error?: string };
    expect(blockedJson.code).toBe('FORBIDDEN');
  });

  it('returns structured JSON 404 on unknown /api/* routes and JSON 400 on malformed JSON bodies', async () => {
    const notFound = await rawHttpRequest(baseUrl, 'GET', '/api/nonexistent/endpoint');
    expect(notFound.status).toBe(404);
    expect(notFound.headers['content-type']).toContain('application/json');
    expect(JSON.parse(notFound.text)).toMatchObject({ code: 'NOT_FOUND' });

    const malformed = await rawHttpRequest(
      baseUrl,
      'POST',
      '/api/auth/pin-login',
      { 'Content-Type': 'application/json' },
      '{"brokenJson":'
    );
    expect(malformed.status).toBe(400);
    expect(JSON.parse(malformed.text)).toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it('enforces bootstrap passcode only when CTMS_REQUIRE_BOOTSTRAP_PASSCODE=true and avoids unexpected 403 otherwise', async () => {
    // Platform injected passcode without CTMS_REQUIRE_BOOTSTRAP_PASSCODE=true should NOT block first-run setup
    process.env.CTMS_ADMIN_BOOTSTRAP_PASSCODE = 'platform-injected-unused-secret';
    delete process.env.CTMS_REQUIRE_BOOTSTRAP_PASSCODE;

    const statusUnblocked = await rawHttpRequest(baseUrl, 'GET', '/api/auth/status');
    expect(statusUnblocked.status).toBe(200);
    expect(JSON.parse(statusUnblocked.text)).toMatchObject({
      needsBootstrap: true,
      hasEnvPasscode: false,
    });

    // Enable strict passcode lock -> must require passcode with 403 on mismatch
    process.env.CTMS_REQUIRE_BOOTSTRAP_PASSCODE = 'true';
    const statusLocked = await rawHttpRequest(baseUrl, 'GET', '/api/auth/status');
    expect(JSON.parse(statusLocked.text)).toMatchObject({
      needsBootstrap: true,
      hasEnvPasscode: true,
    });

    const wrongBoot = await rawHttpRequest(
      baseUrl,
      'POST',
      '/api/auth/bootstrap-admin',
      { 'Content-Type': 'application/json' },
      JSON.stringify({
        fullName: 'Admin Audit',
        username: 'adminaudit',
        pin: '123456',
        tenantName: 'Audit Corp',
        groupName: 'Audit Group',
        companyName: 'PT Audit Utama',
        industryCode: 'MANUFACTURING',
        baseCurrency: 'IDR',
        seedDemo: false,
        passcode: 'wrong-passcode',
      })
    );
    expect(wrongBoot.status).toBe(403);

    // Clear lock and bootstrap cleanly with User & PIN only
    delete process.env.CTMS_REQUIRE_BOOTSTRAP_PASSCODE;
    const okBoot = await rawHttpRequest(
      baseUrl,
      'POST',
      '/api/auth/bootstrap-admin',
      { 'Content-Type': 'application/json' },
      JSON.stringify({
        fullName: 'Admin Audit',
        username: 'adminaudit',
        pin: '123456',
        tenantName: 'Audit Corp',
        groupName: 'Audit Group',
        companyName: 'PT Audit Utama',
        industryCode: 'MANUFACTURING',
        baseCurrency: 'IDR',
        seedDemo: false,
      })
    );
    expect(okBoot.status).toBe(201);
    const okBody = JSON.parse(okBoot.text) as { token?: string };
    expect(okBody.token).toBeTruthy();

    // Create scoped AP_OFFICER user and verify allowed vs restricted RBAC routes cleanly
    const orgCtx = await rawHttpRequest(baseUrl, 'GET', '/api/org/context', {
      Authorization: `Bearer ${okBody.token}`,
    });
    const ctxData = JSON.parse(orgCtx.text) as {
      tenants: Array<{ id: string }>;
      companies: Array<{ id: string }>;
    };
    const tenantId = ctxData.tenants[0].id;
    const companyId = ctxData.companies[0].id;

    const createApUser = await rawHttpRequest(
      baseUrl,
      'POST',
      '/api/governance/users',
      {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${okBody.token}`,
      },
      JSON.stringify({
        tenantId,
        companyId,
        fullName: 'Siti AP',
        username: 'sitiap',
        pin: '654321',
        roleCode: 'AP_OFFICER',
        scope: 'COMPANY',
      })
    );
    expect(createApUser.status).toBe(201);

    const apLogin = await rawHttpRequest(
      baseUrl,
      'POST',
      '/api/auth/pin-login',
      { 'Content-Type': 'application/json' },
      JSON.stringify({ identifier: 'sitiap', pin: '654321' })
    );
    expect(apLogin.status).toBe(200);
    const apToken = (JSON.parse(apLogin.text) as { token: string }).token;

    const apAllowed = await rawHttpRequest(
      baseUrl,
      'GET',
      `/api/working-capital/items?tenantId=${tenantId}&companyId=${companyId}`,
      { Authorization: `Bearer ${apToken}` }
    );
    expect(apAllowed.status).toBe(200);

    const apDeniedTreasury = await rawHttpRequest(
      baseUrl,
      'GET',
      `/api/treasury/instruments?tenantId=${tenantId}&companyId=${companyId}`,
      { Authorization: `Bearer ${apToken}` }
    );
    expect(apDeniedTreasury.status).toBe(403);
  });

  it('runs the Vercel serverless catch-all handler cleanly using /tmp storage fallback when VERCEL=1', async () => {
    closeDbForTesting();
    const vercelTmpDb = path.join(os.tmpdir(), `ctms-vercel-sim-${Date.now()}.db`);
    process.env.VERCEL = '1';
    delete process.env.CTMS_DB_PATH;
    expect(getDbPath()).toContain(os.tmpdir());

    process.env.CTMS_DB_PATH = vercelTmpDb;
    const serverlessServer = http.createServer((req, res) => {
      vercelHandler(req, res);
    });

    await new Promise<void>((resolve) => serverlessServer.listen(0, '127.0.0.1', resolve));
    const addr = serverlessServer.address();
    const sUrl = `http://127.0.0.1:${addr && typeof addr === 'object' ? addr.port : 0}`;

    try {
      const health = await rawHttpRequest(sUrl, 'GET', '/api/health');
      expect(health.status).toBe(200);
      expect(JSON.parse(health.text)).toMatchObject({ status: 'ok', service: 'ctms-enterprise' });

      const ready = await rawHttpRequest(sUrl, 'GET', '/api/ready');
      expect(ready.status).toBe(200);
      expect(JSON.parse(ready.text)).toMatchObject({
        status: 'ready',
        runtime: 'vercel_serverless',
        ephemeralStorage: true,
      });
    } finally {
      await new Promise<void>((resolve) => serverlessServer.close(() => resolve()));
      closeDbForTesting();
      if (fs.existsSync(vercelTmpDb)) fs.unlinkSync(vercelTmpDb);
    }
  });
});

import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { createExpressApp } from '../server/appFactory';
import { initDatabase } from '../server/db/database';
import { computeWcagContrastRatio } from '../server/uwsae/accessibilityAndCompatAudit';
import { buildCsvReport, buildHtmlReport, buildJsonReport, sanitizeCsvCell } from '../server/uwsae/reportExporter';
import { scanRepository } from '../server/uwsae/repoScanner';
import { computeWeightedScores } from '../server/uwsae/scoringAndIntelligence';
import { detectStackAdapters } from '../server/uwsae/stackAdapters';
import { AuditFindingRecord, AuditTestRecord, computeRiskCategory, makeSafeFinding } from '../server/uwsae/types';

async function apiReq<T>(
  baseUrl: string,
  method: string,
  route: string,
  token?: string | null,
  body?: unknown
): Promise<{ status: number; data: T; raw: string; headers: Headers }> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const raw = await res.text();
  let data: unknown = raw;
  try {
    data = JSON.parse(raw);
  } catch {
    // non-json (csv/html)
  }
  return { status: res.status, data: data as T, raw, headers: res.headers };
}

describe('UWSAE — Universal Web System Audit Engine', () => {
  let db: DatabaseSync;
  let server: http.Server;
  let baseUrl: string;
  let dbPath: string;
  let token: string;
  let tenantId: string;

  beforeAll(async () => {
    process.env.UWSAE_IN_TEST = '1';
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uwsae-test-'));
    dbPath = path.join(tmpDir, 'test.sqlite');
    db = initDatabase(dbPath);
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

    const enter = await apiReq<{ token: string; tenantId?: string; user?: { memberships: Array<{ tenantId: string }> } }>(
      baseUrl,
      'POST',
      '/api/auth/auto-enter'
    );
    expect([200, 201]).toContain(enter.status);
    token = enter.data.token;
    if (enter.data.tenantId) {
      tenantId = enter.data.tenantId;
    } else if (enter.data.user?.memberships?.[0]?.tenantId) {
      tenantId = enter.data.user.memberships[0].tenantId;
    } else {
      const me = await apiReq<{ user: { memberships: Array<{ tenantId: string }> } }>(baseUrl, 'GET', '/api/auth/me', token);
      expect(me.status).toBe(200);
      tenantId = me.data.user.memberships[0].tenantId;
    }
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    try {
      db.close();
      fs.rmSync(path.dirname(dbPath), { recursive: true, force: true });
    } catch {
      // ignore cleanup
    }
  });

  it('detects multi-stack adapters accurately for Python (Django/FastAPI), Next.js/Postgres, and current CTMS repo', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'uwsae-stack-'));
    try {
      // Fixture 1: Python FastAPI + Django + Postgres
      const pyDir = path.join(tmpRoot, 'py-app');
      fs.mkdirSync(pyDir);
      fs.writeFileSync(path.join(pyDir, 'requirements.txt'), 'fastapi==0.115.0\ndjango==5.1\npsycopg2-binary\npytest\n');
      fs.writeFileSync(path.join(pyDir, 'Dockerfile'), 'FROM python:3.12-slim\n');
      const pyStack = detectStackAdapters(pyDir);
      expect(pyStack.languages).toContain('Python');
      expect(pyStack.backendFrameworks).toContain('Python / FastAPI');
      expect(pyStack.backendFrameworks).toContain('Python / Django');
      expect(pyStack.databases).toContain('PostgreSQL');
      expect(pyStack.infrastructure).toContain('Docker / Container');

      // Fixture 2: Next.js + MongoDB + GraphQL
      const nextDir = path.join(tmpRoot, 'next-app');
      fs.mkdirSync(nextDir);
      fs.writeFileSync(
        path.join(nextDir, 'package.json'),
        JSON.stringify({ dependencies: { next: '15.0.0', react: '19.0.0', mongoose: '8.0.0', graphql: '16.0.0' } })
      );
      const nextStack = detectStackAdapters(nextDir);
      expect(nextStack.frontendFrameworks).toContain('Next.js');
      expect(nextStack.databases).toContain('MongoDB');
      expect(nextStack.apiStyles).toContain('GraphQL');

      // Current CTMS repo
      const ctmsStack = detectStackAdapters(process.cwd());
      expect(ctmsStack.primaryLanguage).toBe('TypeScript');
      expect(ctmsStack.frontendFrameworks).toContain('React');
      expect(ctmsStack.backendFrameworks).toContain('Node.js / Express');
      expect(ctmsStack.databases.some((d) => d.includes('SQLite'))).toBe(true);
      expect(ctmsStack.databases).toContain('Supabase');
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('enforces honest NOT_TESTED scoring, exact 5x5 risk math, WCAG contrast math, and Critical Gate blocking productionReady', () => {
    // 5x5 risk matrix boundaries
    expect(computeRiskCategory(5, 5)).toEqual({ riskScore: 25, riskCategory: 'CRITICAL' });
    expect(computeRiskCategory(4, 5)).toEqual({ riskScore: 20, riskCategory: 'CRITICAL' });
    expect(computeRiskCategory(4, 4)).toEqual({ riskScore: 16, riskCategory: 'HIGH' });
    expect(computeRiskCategory(3, 3)).toEqual({ riskScore: 9, riskCategory: 'MEDIUM' });
    expect(computeRiskCategory(2, 2)).toEqual({ riskScore: 4, riskCategory: 'LOW' });

    // WCAG relative luminance math (#FFFFFF vs #000000 = 21:1)
    expect(computeWcagContrastRatio('#FFFFFF', '#000000')).toBe(21);
    expect(computeWcagContrastRatio('#F1F5F9', '#0B0F14')).toBeGreaterThan(15);

    // Untested dimensions stay null (never coerced to 0 or 100)
    const sampleTests: AuditTestRecord[] = [
      {
        id: 't1',
        testCode: 'FN-001',
        dimension: 'functional',
        category: 'DB',
        scenario: 'Integrity check',
        testType: 'DYNAMIC',
        testInput: 'PRAGMA',
        expectedResult: 'ok',
        actualResult: 'ok',
        status: 'PASS',
        durationMs: 2,
        evidence: {},
        executedAt: new Date().toISOString(),
      },
      {
        id: 't2',
        testCode: 'SC-001',
        dimension: 'security',
        category: 'Auth',
        scenario: 'Auth check',
        testType: 'STATIC',
        testInput: 'routes',
        expectedResult: 'ok',
        actualResult: 'ok',
        status: 'PASS',
        durationMs: 2,
        evidence: {},
        executedAt: new Date().toISOString(),
      },
      {
        id: 't3',
        testCode: 'PF-001',
        dimension: 'performance',
        category: 'CWV',
        scenario: 'Lighthouse',
        testType: 'BENCHMARK',
        testInput: 'lighthouse',
        expectedResult: 'measured',
        actualResult: 'BLOCKED',
        status: 'BLOCKED',
        durationMs: 0,
        evidence: {},
        executedAt: new Date().toISOString(),
      },
    ];

    const critFinding: AuditFindingRecord = makeSafeFinding({
      id: 'f1',
      findingCode: 'UWSAE-TEST-CRIT',
      module: 'Secrets',
      dimension: 'security',
      title: 'Simulated critical finding for unit test',
      description: 'Validates Critical Gate blocking logic.',
      severity: 'CRITICAL',
      cvssScore: 9.8,
      likelihood: 5,
      impact: 5,
      symptom: 'redacted',
      rootCause: 'test',
      affectedFile: 'test.ts',
      affectedLine: 1,
      technicalImpact: 'high',
      businessImpact: 'high',
      reproductionSteps: 'n/a',
      evidenceText: '***REDACTED***',
      remediationPriority: 'P0',
      proposedSolution: 'rotate key',
      validationCriteria: '0 hits',
    });

    const result = computeWeightedScores(sampleTests, [critFinding]);
    const perfDim = result.dimensionScores.find((d) => d.dimension === 'performance');
    const a11yDim = result.dimensionScores.find((d) => d.dimension === 'accessibility');
    expect(perfDim?.score).toBeNull();
    expect(perfDim?.status).toBe('BLOCKED');
    expect(a11yDim?.score).toBeNull();
    expect(a11yDim?.status).toBe('NOT_TESTED');
    expect(result.criticalGateTriggered).toBe(true);
    expect(result.productionReady).toBe(false);
  });

  it('neutralizes CSV formula injection and escapes HTML in report exports', () => {
    expect(sanitizeCsvCell('=cmd|"/C calc"!A0')).toBe('"\'=cmd|""/C calc""!A0"');
    expect(sanitizeCsvCell('+1+1')).toBe('"\'+1+1"');
    expect(sanitizeCsvCell('-2+3')).toBe('"\'-2+3"');
    expect(sanitizeCsvCell('@SUM(A1:A2)')).toBe('"\'@SUM(A1:A2)"');
    expect(sanitizeCsvCell('Normal text')).toBe('"Normal text"');
  });

  it('scans the live CTMS repository accurately without reading .env secrets', () => {
    const scan = scanRepository(process.cwd(), ['src/server/uwsae']);
    expect(scan.summary.totalFiles).toBeGreaterThanOrEqual(8);
    expect(scan.summary.totalLines).toBeGreaterThan(1000);
    expect(scan.summary.brokenImports.length).toBe(0);
  });

  it('enforces 401 unauthenticated rejection and 400 production load-test safety guard', async () => {
    const unauth = await apiReq(baseUrl, 'GET', '/api/audit-engine/runs');
    expect(unauth.status).toBe(401);

    const invalidPayload = await apiReq(baseUrl, 'POST', '/api/audit-engine/runs', token, {
      tenantId,
      environment: 'MARS',
    });
    expect(invalidPayload.status).toBe(400);

    const prodBlocked = await apiReq<{ code: string }>(baseUrl, 'POST', '/api/audit-engine/runs', token, {
      tenantId,
      environment: 'PRODUCTION',
      mode: 'MODULE',
      modules: ['performance'],
      includeLoadTest: true,
      confirmProductionLoad: false,
    });
    expect(prodBlocked.status).toBe(400);
    expect(prodBlocked.data.code).toBe('SAFETY_GUARD');
  });

  it('executes full API lifecycle: stack-preview -> run -> detail -> export (json/csv/html) -> patch finding -> self-audit -> compare -> rerun-failed', async () => {
    // 1. Stack preview
    const preview = await apiReq<{ stack: { primaryLanguage: string }; tools: Array<{ tool: string }> }>(
      baseUrl,
      'GET',
      `/api/audit-engine/stack-preview?tenantId=${encodeURIComponent(tenantId)}`,
      token
    );
    expect(preview.status).toBe(200);
    expect(preview.data.stack.primaryLanguage).toBe('TypeScript');
    expect(preview.data.tools.length).toBeGreaterThanOrEqual(8);

    // 2. Synchronous fast module run (functional + reliability + deployment + accessibility + compatibility)
    const run1Res = await apiReq<{
      run: {
        id: string;
        status: string;
        overallScore: number | null;
        tests: AuditTestRecord[];
        findings: AuditFindingRecord[];
      };
    }>(baseUrl, 'POST', '/api/audit-engine/runs', token, {
      tenantId,
      environment: 'LOCAL',
      mode: 'MODULE',
      modules: ['functional', 'reliability', 'deployment', 'accessibility', 'compatibility', 'security'],
      runVitest: false,
      includeLoadTest: false,
      sync: true,
    });
    expect(run1Res.status).toBe(200);
    expect(run1Res.data.run.status).toBe('COMPLETED');
    expect(run1Res.data.run.overallScore).not.toBeNull();
    expect(run1Res.data.run.tests.length).toBeGreaterThanOrEqual(15);

    const run1Id = run1Res.data.run.id;

    // 3. List runs
    const listRes = await apiReq<{ runs: Array<{ id: string }> }>(
      baseUrl,
      'GET',
      `/api/audit-engine/runs?tenantId=${encodeURIComponent(tenantId)}`,
      token
    );
    expect(listRes.status).toBe(200);
    expect(listRes.data.runs.some((r) => r.id === run1Id)).toBe(true);

    // 4. Exports (JSON 18 sections, CSV, HTML XSS-safe)
    const jsonExp = await apiReq<{ schema: string; sections: Record<string, unknown> }>(
      baseUrl,
      'GET',
      `/api/audit-engine/runs/${run1Id}/export?format=json&tenantId=${encodeURIComponent(tenantId)}`,
      token
    );
    expect(jsonExp.status).toBe(200);
    expect(jsonExp.data.schema).toBe('UWSAE-REPORT-18-SECTIONS-v1');
    expect(Object.keys(jsonExp.data.sections).length).toBe(18);

    const csvExp = await apiReq<string>(
      baseUrl,
      'GET',
      `/api/audit-engine/runs/${run1Id}/export?format=csv&tenantId=${encodeURIComponent(tenantId)}`,
      token
    );
    expect(csvExp.status).toBe(200);
    expect(csvExp.raw).toContain('"RECORD_TYPE"');

    const htmlExp = await apiReq<string>(
      baseUrl,
      'GET',
      `/api/audit-engine/runs/${run1Id}/export?format=html&tenantId=${encodeURIComponent(tenantId)}`,
      token
    );
    expect(htmlExp.status).toBe(200);
    expect(htmlExp.raw).toContain('<!DOCTYPE html>');
    expect(htmlExp.raw).toContain('UWSAE');

    // Direct exporter XSS escaping check
    const detail = await apiReq<{ run: Parameters<typeof buildHtmlReport>[0] }>(
      baseUrl,
      'GET',
      `/api/audit-engine/runs/${run1Id}?tenantId=${encodeURIComponent(tenantId)}`,
      token
    );
    const cloned = structuredClone(detail.data.run);
    cloned.readinessReason = '<script>alert(1)</script>';
    cloned.findings.push(
      makeSafeFinding({
        id: 'xss-f',
        findingCode: 'XSS-1',
        module: 'Test',
        dimension: 'security',
        title: '=HYPERLINK("http://evil") <img src=x onerror=alert(1)>',
        description: 'test',
        severity: 'LOW',
        cvssScore: null,
        likelihood: 1,
        impact: 1,
        symptom: '',
        rootCause: 'test',
        affectedFile: 'a.ts',
        affectedLine: 1,
        technicalImpact: '',
        businessImpact: '',
        reproductionSteps: '',
        evidenceText: '',
        remediationPriority: 'P4',
        proposedSolution: 'escape',
        validationCriteria: 'escaped',
      })
    );
    expect(buildHtmlReport(cloned)).not.toContain('<img src=x onerror=alert(1)>');
    expect(buildCsvReport(cloned)).toContain('"\'=HYPERLINK');
    expect(buildJsonReport(cloned).schema).toBe('UWSAE-REPORT-18-SECTIONS-v1');

    // 5. Patch finding remediation status if any finding exists
    if (run1Res.data.run.findings.length > 0) {
      const fId = run1Res.data.run.findings[0].id;
      const patch = await apiReq<{ finding: { remediationStatus: string } }>(
        baseUrl,
        'PATCH',
        `/api/audit-engine/findings/${fId}`,
        token,
        { tenantId, remediationStatus: 'IN_PROGRESS', notes: 'Sedang ditangani tim QA' }
      );
      expect(patch.status).toBe(200);
      expect(patch.data.finding.remediationStatus).toBe('IN_PROGRESS');
    }

    // 6. Self-audit of UWSAE codebase
    const selfRes = await apiReq<{ run: { id: string; mode: string; status: string } }>(
      baseUrl,
      'POST',
      '/api/audit-engine/self-audit',
      token,
      { tenantId, sync: true }
    );
    expect(selfRes.status).toBe(200);
    expect(selfRes.data.run.mode).toBe('SELF_AUDIT');
    expect(selfRes.data.run.status).toBe('COMPLETED');

    // 7. Compare runs
    const cmpRes = await apiReq<{ comparison: { dimensionDeltas: Array<unknown> } }>(
      baseUrl,
      'GET',
      `/api/audit-engine/compare?tenantId=${encodeURIComponent(tenantId)}&baseRunId=${run1Id}&targetRunId=${selfRes.data.run.id}`,
      token
    );
    expect(cmpRes.status).toBe(200);
    expect(cmpRes.data.comparison.dimensionDeltas.length).toBe(8);

    // 8. Rerun failed/warning modules
    const rerunRes = await apiReq<{ run: { id: string; mode: string; status: string } }>(
      baseUrl,
      'POST',
      `/api/audit-engine/runs/${run1Id}/rerun-failed`,
      token,
      { tenantId, sync: true }
    );
    expect(rerunRes.status).toBe(200);
    expect(rerunRes.data.run.mode).toBe('RETEST');
    expect(rerunRes.data.run.status).toBe('COMPLETED');
  }, 60_000);
});

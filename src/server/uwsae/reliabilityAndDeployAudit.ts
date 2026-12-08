import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { ScannedFileCache } from './repoScanner';
import {
  AuditEnvironment,
  AuditFindingRecord,
  AuditTestRecord,
  makeSafeFinding,
  ModuleAuditResult,
  RepoSummary,
} from './types';

/**
 * I. Reliability & Resilience + J. Deployment Readiness Audit
 * Tests malformed JSON handling (400), unknown API 404 JSON response, invalid token 401,
 * error stack trace non-leakage, PWA/offline handling, package scripts, .env.example,
 * Vercel/Docker/serverless config, and backup/DR readiness.
 */
export async function runReliabilityAndDeployAudit(
  rootDir: string,
  repoSummary: RepoSummary,
  files: ScannedFileCache[],
  opts: { baseUrl: string | null; environment: AuditEnvironment }
): Promise<ModuleAuditResult> {
  const tests: AuditTestRecord[] = [];
  const findings: AuditFindingRecord[] = [];
  const now = () => new Date().toISOString();
  const canProbeHttp = Boolean(opts.baseUrl && /^http:\/\/(127\.0\.0\.1|localhost):\d+/.test(opts.baseUrl));

  // --- I. Reliability & Resilience ---
  if (canProbeHttp) {
    const baseUrl = opts.baseUrl!;

    // 1. Malformed JSON returns 400 structured JSON (never 500 or stack trace)
    {
      const t0 = Date.now();
      try {
        const res = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{broken-json: true',
        });
        const txt = await res.text();
        const leaksStack = /at\s+[A-Za-z0-9_$.]+\s+\([^)]+:\d+:\d+\)/.test(txt);
        const ok = res.status === 400 && !leaksStack;
        tests.push({
          id: crypto.randomUUID(),
          testCode: 'RL-001',
          dimension: 'reliability',
          category: 'Fault Recovery',
          scenario: 'Pemulihan dari request body JSON rusak (HTTP 400 tanpa stack trace)',
          testType: 'DYNAMIC',
          testInput: 'POST /api/auth/login body="{broken-json: true"',
          expectedResult: 'HTTP 400 JSON rapi tanpa stack trace',
          actualResult: `HTTP ${res.status}, leaksStack=${leaksStack}`,
          status: ok ? 'PASS' : 'FAIL',
          durationMs: Date.now() - t0,
          evidence: { status: res.status, leaksStack, bodyPreview: txt.slice(0, 160) },
          executedAt: now(),
        });
      } catch (err: unknown) {
        tests.push({
          id: crypto.randomUUID(),
          testCode: 'RL-001',
          dimension: 'reliability',
          category: 'Fault Recovery',
          scenario: 'Pemulihan dari request body JSON rusak',
          testType: 'DYNAMIC',
          testInput: 'POST /api/auth/login',
          expectedResult: 'HTTP 400',
          actualResult: `BLOCKED — ${err instanceof Error ? err.message : 'fetch error'}`,
          status: 'BLOCKED',
          durationMs: Date.now() - t0,
          evidence: {},
          executedAt: now(),
        });
      }
    }

    // 2. Unknown /api/* route returns structured JSON 404 (not HTML)
    {
      const t0 = Date.now();
      try {
        const res = await fetch(`${baseUrl}/api/__uwsae_nonexistent_probe__`);
        const ct = res.headers.get('content-type') ?? '';
        const txt = await res.text();
        const isJson = ct.includes('application/json');
        tests.push({
          id: crypto.randomUUID(),
          testCode: 'RL-002',
          dimension: 'reliability',
          category: 'Error Handling',
          scenario: 'Route /api/* tidak dikenal mengembalikan JSON 404 terstruktur',
          testType: 'DYNAMIC',
          testInput: 'GET /api/__uwsae_nonexistent_probe__',
          expectedResult: 'HTTP 404 application/json',
          actualResult: `HTTP ${res.status}, content-type=${ct}`,
          status: res.status === 404 && isJson ? 'PASS' : 'FAIL',
          durationMs: Date.now() - t0,
          evidence: { status: res.status, contentType: ct, bodyPreview: txt.slice(0, 140) },
          executedAt: now(),
        });
      } catch (err: unknown) {
        tests.push({
          id: crypto.randomUUID(),
          testCode: 'RL-002',
          dimension: 'reliability',
          category: 'Error Handling',
          scenario: 'Route /api/* tidak dikenal mengembalikan JSON 404',
          testType: 'DYNAMIC',
          testInput: 'GET /api/__uwsae_nonexistent_probe__',
          expectedResult: 'HTTP 404',
          actualResult: `BLOCKED — ${err instanceof Error ? err.message : 'error'}`,
          status: 'BLOCKED',
          durationMs: Date.now() - t0,
          evidence: {},
          executedAt: now(),
        });
      }
    }

    // 3. Invalid / expired Bearer token returns 401 cleanly
    {
      const t0 = Date.now();
      try {
        const res = await fetch(`${baseUrl}/api/auth/me`, {
          headers: { Authorization: 'Bearer invalid.expired.token.probe' },
        });
        tests.push({
          id: crypto.randomUUID(),
          testCode: 'RL-003',
          dimension: 'reliability',
          category: 'Session Handling',
          scenario: 'Token Bearer tidak valid/kedaluwarsa ditangani aman dengan HTTP 401',
          testType: 'DYNAMIC',
          testInput: 'GET /api/auth/me dengan token palsu',
          expectedResult: 'HTTP 401 Unauthorized',
          actualResult: `HTTP ${res.status}`,
          status: res.status === 401 ? 'PASS' : 'FAIL',
          durationMs: Date.now() - t0,
          evidence: { status: res.status },
          executedAt: now(),
        });
      } catch (err: unknown) {
        tests.push({
          id: crypto.randomUUID(),
          testCode: 'RL-003',
          dimension: 'reliability',
          category: 'Session Handling',
          scenario: 'Token Bearer tidak valid ditangani aman',
          testType: 'DYNAMIC',
          testInput: 'GET /api/auth/me',
          expectedResult: 'HTTP 401',
          actualResult: `BLOCKED — ${err instanceof Error ? err.message : 'error'}`,
          status: 'BLOCKED',
          durationMs: Date.now() - t0,
          evidence: {},
          executedAt: now(),
        });
      }
    }

    // 4. Correlation ID tracing header returned on responses
    {
      const t0 = Date.now();
      const probeCid = `uwsae-${crypto.randomUUID().slice(0, 8)}`;
      try {
        const res = await fetch(`${baseUrl}/api/ready`, {
          headers: { 'X-Correlation-Id': probeCid },
        });
        const echoed = res.headers.get('x-correlation-id');
        tests.push({
          id: crypto.randomUUID(),
          testCode: 'RL-004',
          dimension: 'reliability',
          category: 'Observability & Tracing',
          scenario: 'Propagasi header X-Correlation-Id untuk pelacakan insiden',
          testType: 'DYNAMIC',
          testInput: `X-Correlation-Id: ${probeCid}`,
          expectedResult: 'Header X-Correlation-Id dikembalikan pada respon API',
          actualResult: echoed ? `Dikembalikan: ${echoed}` : 'Header tidak ditemukan',
          status: echoed === probeCid ? 'PASS' : echoed ? 'WARNING' : 'FAIL',
          durationMs: Date.now() - t0,
          evidence: { sent: probeCid, received: echoed },
          executedAt: now(),
        });
      } catch {
        tests.push({
          id: crypto.randomUUID(),
          testCode: 'RL-004',
          dimension: 'reliability',
          category: 'Observability & Tracing',
          scenario: 'Propagasi header X-Correlation-Id',
          testType: 'DYNAMIC',
          testInput: 'GET /api/ready',
          expectedResult: 'Header X-Correlation-Id ada',
          actualResult: 'BLOCKED — koneksi loopback gagal',
          status: 'BLOCKED',
          durationMs: Date.now() - t0,
          evidence: {},
          executedAt: now(),
        });
      }
    }
  } else {
    tests.push({
      id: crypto.randomUUID(),
      testCode: 'RL-001',
      dimension: 'reliability',
      category: 'Fault Recovery',
      scenario: 'Uji ketahanan HTTP dinamis (400 JSON rusak, 404 API, 401 token, correlation ID)',
      testType: 'DYNAMIC',
      testInput: 'Loopback server',
      expectedResult: 'Server aktif',
      actualResult: 'BLOCKED — alamat loopback tidak tersedia',
      status: 'BLOCKED',
      durationMs: 0,
      evidence: {},
      executedAt: now(),
    });
  }

  // 5. React Error Boundary & Global API error handler check
  const hasErrorBoundary = files.some((f) => /componentDidCatch|getDerivedStateFromError|ErrorBoundary/.test(f.content));
  const hasExpressErrorBoundary = files.some((f) => /SyntaxError/.test(f.content) && /INTERNAL_ERROR/.test(f.content));
  tests.push({
    id: crypto.randomUUID(),
    testCode: 'RL-005',
    dimension: 'reliability',
    category: 'Error Boundaries',
    scenario: 'Keberadaan React ErrorBoundary (frontend) & JSON error boundary (backend)',
    testType: 'STATIC',
    testInput: 'src/ frontend & src/server/appFactory.ts',
    expectedResult: 'Error boundary frontend & backend tersedia',
    actualResult: `frontendErrorBoundary=${hasErrorBoundary}, expressErrorBoundary=${hasExpressErrorBoundary}`,
    status: hasErrorBoundary && hasExpressErrorBoundary ? 'PASS' : hasExpressErrorBoundary ? 'WARNING' : 'FAIL',
    durationMs: 2,
    evidence: { hasErrorBoundary, hasExpressErrorBoundary },
    executedAt: now(),
  });
  if (!hasErrorBoundary) {
    findings.push(
      makeSafeFinding({
        id: crypto.randomUUID(),
        findingCode: 'UWSAE-RL-005',
        module: 'Frontend Resilience',
        dimension: 'reliability',
        title: 'React ErrorBoundary belum terdeteksi pada frontend',
        description: 'Error runtime pada salah satu sub-komponen dapat menyebabkan seluruh layar menjadi kosong (white screen).',
        severity: 'MEDIUM',
        cvssScore: null,
        likelihood: 2,
        impact: 3,
        symptom: 'Tidak ada `componentDidCatch` atau `ErrorBoundary` ditemukan.',
        rootCause: 'Render root belum dibungkus class ErrorBoundary.',
        affectedFile: 'src/App.tsx',
        affectedLine: null,
        technicalImpact: 'Kegagalan parsial UI tidak terisolasi.',
        businessImpact: 'Pengguna kehilangan konteks kerja saat terjadi error render.',
        reproductionSteps: 'Cari simbol `ErrorBoundary` di folder `src/`.',
        evidenceText: 'hasErrorBoundary=false',
        remediationPriority: 'P2',
        proposedSolution: 'Tambahkan komponen `ErrorBoundary` dengan tombol muat ulang aman di sekitar view utama.',
        validationCriteria: 'Error di dalam tab tidak menjatuhkan sidebar atau navigasi global.',
      })
    );
  }

  // 6. Backup / DR & Offline PWA capability
  const hasBackupFeature = files.some((f) => /backup|restore|rto|rpo|VACUUM INTO/i.test(f.content));
  const hasOfflineHandling =
    fs.existsSync(path.join(rootDir, 'public/sw.js')) ||
    fs.existsSync(path.join(rootDir, 'public/manifest.json')) ||
    files.some((f) => /navigator\.onLine|addEventListener\s*\(\s*['"]offline['"]/.test(f.content));
  tests.push({
    id: crypto.randomUUID(),
    testCode: 'RL-006',
    dimension: 'reliability',
    category: 'Resilience & Offline',
    scenario: 'Kesiapan mekanisme Backup/DR & deteksi offline/PWA',
    testType: 'STATIC',
    testInput: 'Source tree & public/ PWA manifest/SW',
    expectedResult: 'Dukungan backup/DR dan awareness koneksi offline tersedia',
    actualResult: `backup/DR=${hasBackupFeature}, offline/PWA=${hasOfflineHandling}`,
    status: hasBackupFeature && hasOfflineHandling ? 'PASS' : hasBackupFeature || hasOfflineHandling ? 'WARNING' : 'FAIL',
    durationMs: 2,
    evidence: { hasBackupFeature, hasOfflineHandling },
    executedAt: now(),
  });

  // --- J. Deployment Readiness ---
  let pkg: { scripts?: Record<string, string>; name?: string; version?: string } | null = null;
  try {
    pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  } catch {
    pkg = null;
  }
  const hasBuildScript = Boolean(pkg?.scripts?.build);
  const hasStartScript = Boolean(pkg?.scripts?.start);
  const hasLintScript = Boolean(pkg?.scripts?.lint);
  tests.push({
    id: crypto.randomUUID(),
    testCode: 'DP-001',
    dimension: 'deployment',
    category: 'Build & Runtime Scripts',
    scenario: 'Kelengkapan skrip produksi package.json (build, start, lint)',
    testType: 'STATIC',
    testInput: 'package.json -> scripts',
    expectedResult: 'build, start, dan lint tersedia',
    actualResult: `build=${hasBuildScript}, start=${hasStartScript}, lint=${hasLintScript}`,
    status: hasBuildScript && hasStartScript && hasLintScript ? 'PASS' : hasBuildScript ? 'WARNING' : 'FAIL',
    durationMs: 1,
    evidence: { scripts: Object.keys(pkg?.scripts ?? {}) },
    executedAt: now(),
  });

  // .env.example completeness
  const hasEnvExample = fs.existsSync(path.join(rootDir, '.env.example'));
  const undocCount = repoSummary.undocumentedEnvKeys.length;
  tests.push({
    id: crypto.randomUUID(),
    testCode: 'DP-002',
    dimension: 'deployment',
    category: 'Environment Configuration',
    scenario: 'Keberadaan .env.example & dokumentasi seluruh environment variable',
    testType: 'STATIC',
    testInput: `.env.example (${repoSummary.envExampleKeys.length} key) vs ${repoSummary.referencedEnvKeys.length} referensi kode`,
    expectedResult: '.env.example ada & 0 env var bisnis belum terdokumentasi',
    actualResult: !hasEnvExample
      ? '.env.example tidak ditemukan'
      : `${repoSummary.envExampleKeys.length} terdokumentasi, ${undocCount} belum tercatat di .env.example`,
    status: hasEnvExample && undocCount === 0 ? 'PASS' : hasEnvExample ? 'WARNING' : 'FAIL',
    durationMs: 1,
    evidence: { hasEnvExample, envExampleKeys: repoSummary.envExampleKeys, undocumentedEnvKeys: repoSummary.undocumentedEnvKeys },
    executedAt: now(),
  });
  if (hasEnvExample && undocCount > 0) {
    findings.push(
      makeSafeFinding({
        id: crypto.randomUUID(),
        findingCode: 'UWSAE-DP-002',
        module: 'Environment Configuration',
        dimension: 'deployment',
        title: `${undocCount} environment variable direferensikan kode namun belum ada di .env.example`,
        description: 'Konfigurasi yang tidak terdokumentasi rawan terlewat saat deployment ke staging/produksi.',
        severity: 'LOW',
        cvssScore: null,
        likelihood: 3,
        impact: 2,
        symptom: repoSummary.undocumentedEnvKeys.slice(0, 8).join(', '),
        rootCause: 'Variabel `process.env.*` ditambahkan saat pengembangan tanpa memperbarui `.env.example`.',
        affectedFile: '.env.example',
        affectedLine: null,
        technicalImpact: 'Risiko fallback default atau kegagalan fitur di lingkungan baru.',
        businessImpact: 'Proses onboarding & deployment lebih lambat.',
        reproductionSteps: 'Bandingkan `process.env.*` di `src/` dengan daftar key di `.env.example`.',
        evidenceText: repoSummary.undocumentedEnvKeys.join('\n'),
        remediationPriority: 'P3',
        proposedSolution: 'Tambahkan placeholder kosong (tanpa secret!) untuk key tersebut di `.env.example`.',
        validationCriteria: '0 environment variable bisnis belum terdokumentasi.',
      })
    );
  }

  // Build artifact dist/ & index.html presence
  const hasDistIndex = fs.existsSync(path.join(rootDir, 'dist', 'index.html'));
  tests.push({
    id: crypto.randomUUID(),
    testCode: 'DP-003',
    dimension: 'deployment',
    category: 'Release Artifact',
    scenario: 'Artefak hasil build frontend (dist/index.html) tersedia',
    testType: 'STATIC',
    testInput: 'dist/index.html',
    expectedResult: 'dist/index.html siap disajikan server produksi',
    actualResult: hasDistIndex ? 'dist/index.html ditemukan' : 'dist/index.html belum ada (jalankan npm run build)',
    status: hasDistIndex ? 'PASS' : 'WARNING',
    durationMs: 1,
    evidence: { hasDistIndex },
    executedAt: now(),
  });

  // Deployment topology metadata (Vercel / Docker / Cloud Run / server.ts)
  const hasServerTs = fs.existsSync(path.join(rootDir, 'server.ts'));
  const hasVercelJson = fs.existsSync(path.join(rootDir, 'vercel.json'));
  const hasDockerfile = fs.existsSync(path.join(rootDir, 'Dockerfile'));
  const hasMetadataJson = fs.existsSync(path.join(rootDir, 'metadata.json'));
  tests.push({
    id: crypto.randomUUID(),
    testCode: 'DP-004',
    dimension: 'deployment',
    category: 'Infrastructure Config',
    scenario: `Kesiapan konfigurasi target runtime (lingkungan audit: ${opts.environment})`,
    testType: 'STATIC',
    testInput: 'server.ts, vercel.json, Dockerfile, metadata.json',
    expectedResult: 'Entrypoint runtime produksi terdefinisi jelas',
    actualResult: `server.ts=${hasServerTs}, vercel.json=${hasVercelJson}, Dockerfile=${hasDockerfile}, metadata.json=${hasMetadataJson}`,
    status: hasServerTs && hasMetadataJson ? 'PASS' : 'WARNING',
    durationMs: 1,
    evidence: { environment: opts.environment, hasServerTs, hasVercelJson, hasDockerfile, hasMetadataJson },
    executedAt: now(),
  });

  // Lockfile determinism check
  const hasLockfile =
    fs.existsSync(path.join(rootDir, 'bun.lock')) ||
    fs.existsSync(path.join(rootDir, 'package-lock.json')) ||
    fs.existsSync(path.join(rootDir, 'pnpm-lock.yaml')) ||
    fs.existsSync(path.join(rootDir, 'yarn.lock'));
  tests.push({
    id: crypto.randomUUID(),
    testCode: 'DP-005',
    dimension: 'deployment',
    category: 'Reproducible Builds',
    scenario: 'Lockfile dependensi tersedia untuk build deterministik',
    testType: 'STATIC',
    testInput: 'bun.lock / package-lock.json / pnpm-lock.yaml / yarn.lock',
    expectedResult: 'Minimal 1 lockfile aktif',
    actualResult: hasLockfile ? 'Lockfile terdeteksi (build deterministik)' : 'Tidak ada lockfile',
    status: hasLockfile ? 'PASS' : 'WARNING',
    durationMs: 1,
    evidence: { hasLockfile },
    executedAt: now(),
  });

  return { tests, findings };
}

import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import {
  AuditEnvironment,
  AuditFindingRecord,
  AuditTestRecord,
  EndpointLatencySample,
  makeSafeFinding,
  ModuleAuditResult,
  PerformanceSummary,
  ToolAvailabilityEntry,
} from './types';

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(2));
}

function collectDistFiles(dir: string, root: string, out: Array<{ file: string; bytes: number; ext: string }>): void {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectDistFiles(abs, root, out);
    } else if (entry.isFile()) {
      const st = fs.statSync(abs);
      out.push({
        file: path.relative(root, abs).split(path.sep).join('/'),
        bytes: st.size,
        ext: path.extname(entry.name).toLowerCase(),
      });
    }
  }
}

async function benchmarkEndpoint(
  baseUrl: string,
  endpoint: string,
  totalRequests: number,
  concurrency: number,
  headers: Record<string, string> = {}
): Promise<EndpointLatencySample> {
  const durations: number[] = [];
  let successCount = 0;
  let errorCount = 0;
  const wallStart = performance.now();

  let issued = 0;
  const worker = async () => {
    while (true) {
      const idx = issued++;
      if (idx >= totalRequests) break;
      const t0 = performance.now();
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      try {
        const res = await fetch(`${baseUrl}${endpoint}`, { headers, signal: ctrl.signal });
        await res.arrayBuffer();
        const elapsed = performance.now() - t0;
        durations.push(elapsed);
        if (res.status >= 200 && res.status < 400) successCount += 1;
        else errorCount += 1;
      } catch {
        durations.push(performance.now() - t0);
        errorCount += 1;
      } finally {
        clearTimeout(timer);
      }
    }
  };

  const workers = Array.from({ length: Math.min(concurrency, totalRequests) }, () => worker());
  await Promise.all(workers);
  const wallSec = Math.max(0.001, (performance.now() - wallStart) / 1000);

  durations.sort((a, b) => a - b);
  const sum = durations.reduce((acc, v) => acc + v, 0);
  const avg = durations.length > 0 ? sum / durations.length : 0;

  return {
    endpoint,
    method: 'GET',
    concurrency,
    requests: totalRequests,
    successCount,
    errorCount,
    errorRatePct: totalRequests > 0 ? Number(((errorCount / totalRequests) * 100).toFixed(2)) : 0,
    avgMs: Number(avg.toFixed(2)),
    minMs: durations.length > 0 ? Number(durations[0].toFixed(2)) : 0,
    p50Ms: percentile(durations, 50),
    p90Ms: percentile(durations, 90),
    p95Ms: percentile(durations, 95),
    p99Ms: percentile(durations, 99),
    maxMs: durations.length > 0 ? Number(durations[durations.length - 1].toFixed(2)) : 0,
    rps: Number((totalRequests / wallSec).toFixed(1)),
  };
}

/**
 * D. Performance Testing Engine
 * Measures real dist/ bundle size, SQLite query duration, controlled loopback API latency,
 * and runtime memory/CPU. Honestly labels Lighthouse & k6 as BLOCKED if binaries are absent.
 */
export async function runPerformanceAudit(
  rootDir: string,
  db: DatabaseSync,
  tools: ToolAvailabilityEntry[],
  opts: {
    baseUrl: string | null;
    authToken?: string | null;
    tenantId: string;
    environment: AuditEnvironment;
    includeLoadTest: boolean;
    confirmProductionLoad: boolean;
  }
): Promise<ModuleAuditResult & { summary: PerformanceSummary }> {
  const tests: AuditTestRecord[] = [];
  const findings: AuditFindingRecord[] = [];
  const now = () => new Date().toISOString();

  // 1. Real dist/ bundle analysis
  const distDir = path.join(rootDir, 'dist');
  const distExists = fs.existsSync(distDir) && fs.statSync(distDir).isDirectory();
  const distFiles: Array<{ file: string; bytes: number; ext: string }> = [];
  if (distExists) collectDistFiles(distDir, distDir, distFiles);

  const totalDistBytes = distFiles.reduce((a, b) => a + b.bytes, 0);
  const jsFiles = distFiles.filter((f) => f.ext === '.js');
  const cssFiles = distFiles.filter((f) => f.ext === '.css');
  const jsBundleBytes = jsFiles.reduce((a, b) => a + b.bytes, 0);
  const cssBundleBytes = cssFiles.reduce((a, b) => a + b.bytes, 0);
  const largestChunks = [...jsFiles, ...cssFiles]
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, 10)
    .map((f) => ({ file: f.file, bytes: f.bytes, kb: Number((f.bytes / 1024).toFixed(1)) }));

  if (!distExists || jsFiles.length === 0) {
    tests.push({
      id: crypto.randomUUID(),
      testCode: 'PF-001',
      dimension: 'performance',
      category: 'Frontend Bundle',
      scenario: 'Analisis ukuran bundle produksi dist/ & code-splitting chunk',
      testType: 'STATIC',
      testInput: 'dist/assets/*.{js,css}',
      expectedResult: 'Artefak build dist/ tersedia dengan code splitting',
      actualResult: 'NOT_TESTED — folder dist/ belum dibentuk (jalankan `npm run build` terlebih dahulu)',
      status: 'NOT_TESTED',
      durationMs: 1,
      evidence: { distExists },
      executedAt: now(),
    });
  } else {
    const largestKb = largestChunks[0]?.kb ?? 0;
    const isSplit = jsFiles.length >= 4;
    const status = largestKb > 1500 ? 'WARNING' : isSplit ? 'PASS' : 'WARNING';
    tests.push({
      id: crypto.randomUUID(),
      testCode: 'PF-001',
      dimension: 'performance',
      category: 'Frontend Bundle',
      scenario: 'Analisis ukuran bundle produksi dist/ & lazy-loading code splitting',
      testType: 'STATIC',
      testInput: `${jsFiles.length} JS chunk, ${cssFiles.length} CSS file`,
      expectedResult: 'Code splitting aktif (>= 4 JS chunk) & chunk terbesar terkendali (<= 1500 KB raw)',
      actualResult: `Total JS: ${(jsBundleBytes / 1024).toFixed(1)} KB (${jsFiles.length} chunk), CSS: ${(cssBundleBytes / 1024).toFixed(1)} KB, terbesar: ${largestChunks[0]?.file ?? '-'} (${largestKb} KB)`,
      status,
      durationMs: 3,
      evidence: { jsCount: jsFiles.length, cssCount: cssFiles.length, jsKb: Number((jsBundleBytes / 1024).toFixed(1)), largestChunks: largestChunks.slice(0, 5) },
      executedAt: now(),
    });
    if (largestKb > 1500) {
      findings.push(
        makeSafeFinding({
          id: crypto.randomUUID(),
          findingCode: 'UWSAE-PF-001',
          module: 'Vite Bundle',
          dimension: 'performance',
          title: `Chunk JS terbesar mencapai ${largestKb} KB raw (${largestChunks[0]?.file})`,
          description: 'Chunk berukuran besar memperlambat parsing JavaScript awal pada perangkat mobile kelas menengah.',
          severity: 'MEDIUM',
          cvssScore: null,
          likelihood: 3,
          impact: 3,
          symptom: `${largestChunks[0]?.file}: ${largestKb} KB (belum termasuk kompresi gzip/brotli)`,
          rootCause: 'Library visualisasi/dokumen besar dibundel dalam satu chunk tunggal.',
          affectedFile: 'vite.config.ts',
          affectedLine: null,
          technicalImpact: 'Peningkatan waktu unduh, parse, dan compile JS saat halaman terkait dibuka.',
          businessImpact: 'Waktu muat terasa lebih lambat pada jaringan seluler lambat.',
          reproductionSteps: 'Jalankan `npm run build` dan periksa ukuran berkas di `dist/assets/`.',
          evidenceText: largestChunks.slice(0, 5).map((c) => `${c.file}: ${c.kb} KB`).join('\n'),
          remediationPriority: 'P3',
          proposedSolution: 'Gunakan `manualChunks` atau import granular (tree-shaking modul ECharts/ExcelJS) dengan React.lazy.',
          validationCriteria: 'Chunk utama aplikasi < 500 KB raw dan lazy vendor chunk terpisah rapi.',
        })
      );
    }
  }

  // 2. Real SQLite query duration benchmarks
  const sqliteBenchmarks: PerformanceSummary['sqliteBenchmarks'] = [];
  const querySpecs = [
    { name: 'COUNT tenants', sql: 'SELECT COUNT(*) as c FROM tenants' },
    { name: 'COUNT schema_migrations', sql: 'SELECT COUNT(*) as c FROM schema_migrations' },
    { name: 'LIST companies by tenant', sql: 'SELECT id, name, code FROM companies WHERE tenant_id = ? LIMIT 50', args: [opts.tenantId] },
    { name: 'LIST recent audit_logs', sql: 'SELECT id, action, created_at FROM audit_logs WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 50', args: [opts.tenantId] },
  ];
  for (const q of querySpecs) {
    try {
      const stmt = db.prepare(q.sql);
      const samples: number[] = [];
      let rowCount = 0;
      const iterations = 15;
      for (let i = 0; i < iterations; i++) {
        const t0 = performance.now();
        const rows = q.args ? stmt.all(...q.args) : stmt.all();
        samples.push(performance.now() - t0);
        rowCount = rows.length;
      }
      samples.sort((a, b) => a - b);
      const avgMs = Number((samples.reduce((a, b) => a + b, 0) / samples.length).toFixed(3));
      sqliteBenchmarks.push({
        queryName: q.name,
        iterations,
        avgMs,
        p95Ms: percentile(samples, 95),
        rowCount,
      });
    } catch {
      // Table might not exist in minimal unit test DB
    }
  }

  const maxDbP95 = sqliteBenchmarks.reduce((m, s) => Math.max(m, s.p95Ms), 0);
  tests.push({
    id: crypto.randomUUID(),
    testCode: 'PF-002',
    dimension: 'performance',
    category: 'Database Query Latency',
    scenario: 'Benchmark latensi query inti SQLite (15 iterasi per query)',
    testType: 'BENCHMARK',
    testInput: `${sqliteBenchmarks.length} query representatif`,
    expectedResult: 'P95 query inti <= 50ms',
    actualResult: `Max P95: ${maxDbP95.toFixed(2)}ms (${sqliteBenchmarks.map((q) => `${q.queryName}: ${q.avgMs}ms`).join(' · ')})`,
    status: sqliteBenchmarks.length === 0 ? 'NOT_TESTED' : maxDbP95 <= 50 ? 'PASS' : 'WARNING',
    durationMs: Math.round(sqliteBenchmarks.reduce((a, b) => a + b.avgMs * b.iterations, 0)),
    evidence: { sqliteBenchmarks },
    executedAt: now(),
  });

  // 3. Controlled loopback API latency benchmarks (SAFE load guard for PRODUCTION!)
  const apiBenchmarks: EndpointLatencySample[] = [];
  const loadProfiles: PerformanceSummary['loadProfiles'] = [];
  const canProbeHttp = Boolean(opts.baseUrl && /^http:\/\/(127\.0\.0\.1|localhost):\d+/.test(opts.baseUrl));
  const productionBlocked = opts.environment === 'PRODUCTION' && opts.includeLoadTest && !opts.confirmProductionLoad;

  if (!canProbeHttp) {
    tests.push({
      id: crypto.randomUUID(),
      testCode: 'PF-003',
      dimension: 'performance',
      category: 'API Latency',
      scenario: 'Benchmark latensi API loopback (Avg/P50/P90/P95/P99 & throughput)',
      testType: 'BENCHMARK',
      testInput: 'GET /api/ready',
      expectedResult: 'P95 < 250ms, error rate 0%',
      actualResult: 'BLOCKED — alamat loopback HTTP tidak tersedia',
      status: 'BLOCKED',
      durationMs: 0,
      evidence: {},
      executedAt: now(),
    });
    loadProfiles.push(
      { profile: 'Baseline (1 pengguna)', targetUsers: 1, status: 'BLOCKED', note: 'Server loopback tidak tersedia.' },
      { profile: 'Beban Ringan (10 pengguna)', targetUsers: 10, status: 'BLOCKED', note: 'Server loopback tidak tersedia.' },
      { profile: 'Beban Menengah (25 pengguna)', targetUsers: 25, status: 'BLOCKED', note: 'Server loopback tidak tersedia.' }
    );
  } else {
    const baseUrl = opts.baseUrl!;
    // Baseline concurrency 1 (always safe)
    const readySingle = await benchmarkEndpoint(baseUrl, '/api/ready', 8, 1);
    apiBenchmarks.push(readySingle);
    loadProfiles.push({
      profile: 'Baseline (1 pengguna · 8 req)',
      targetUsers: 1,
      status: readySingle.errorRatePct === 0 && readySingle.p95Ms <= 250 ? 'PASS' : 'WARNING',
      note: 'Diukur nyata terhadap GET /api/ready loopback.',
      p95Ms: readySingle.p95Ms,
      rps: readySingle.rps,
      errorRatePct: readySingle.errorRatePct,
    });

    if (opts.authToken) {
      const authHeaders = { Authorization: `Bearer ${opts.authToken}` };
      const dashSingle = await benchmarkEndpoint(
        baseUrl,
        `/api/dashboard/visual-bundle?tenantId=${encodeURIComponent(opts.tenantId)}`,
        6,
        1,
        authHeaders
      );
      apiBenchmarks.push(dashSingle);
    }

    if (productionBlocked) {
      loadProfiles.push({
        profile: 'Beban Konkuren (10–25 pengguna)',
        targetUsers: 25,
        status: 'BLOCKED',
        note: 'Diblokir otomatis oleh pagar pengaman lingkungan PRODUCTION (memerlukan konfirmasi eksplisit).',
      });
    } else if (opts.includeLoadTest) {
      const c10 = await benchmarkEndpoint(baseUrl, '/api/ready', 30, 10);
      apiBenchmarks.push(c10);
      loadProfiles.push({
        profile: 'Beban Normal (10 konkuren · 30 req)',
        targetUsers: 10,
        status: c10.errorRatePct === 0 && c10.p95Ms <= 400 ? 'PASS' : c10.errorRatePct > 5 ? 'FAIL' : 'WARNING',
        note: 'Uji beban lokal terkendali terhadap GET /api/ready.',
        p95Ms: c10.p95Ms,
        rps: c10.rps,
        errorRatePct: c10.errorRatePct,
      });

      const c25 = await benchmarkEndpoint(baseUrl, '/api/ready', 50, 25);
      apiBenchmarks.push(c25);
      loadProfiles.push({
        profile: 'Beban Menengah (25 konkuren · 50 req)',
        targetUsers: 25,
        status: c25.errorRatePct === 0 && c25.p95Ms <= 800 ? 'PASS' : c25.errorRatePct > 5 ? 'FAIL' : 'WARNING',
        note: 'Uji beban lokal terkendali terhadap GET /api/ready.',
        p95Ms: c25.p95Ms,
        rps: c25.rps,
        errorRatePct: c25.errorRatePct,
      });
    } else {
      loadProfiles.push(
        { profile: 'Beban Normal (10 konkuren)', targetUsers: 10, status: 'NOT_TESTED', note: 'Aktifkan opsi Load Benchmark untuk menjalankan.' },
        { profile: 'Beban Menengah (25 konkuren)', targetUsers: 25, status: 'NOT_TESTED', note: 'Aktifkan opsi Load Benchmark untuk menjalankan.' }
      );
    }

    const worstP95 = apiBenchmarks.reduce((m, s) => Math.max(m, s.p95Ms), 0);
    const worstErr = apiBenchmarks.reduce((m, s) => Math.max(m, s.errorRatePct), 0);
    tests.push({
      id: crypto.randomUUID(),
      testCode: 'PF-003',
      dimension: 'performance',
      category: 'API Latency & Throughput',
      scenario: 'Pengukuran latensi API nyata (Avg/P50/P90/P95/P99 & RPS)',
      testType: 'BENCHMARK',
      testInput: apiBenchmarks.map((b) => `${b.endpoint} (c=${b.concurrency}, n=${b.requests})`).join(', '),
      expectedResult: 'P95 <= 800ms dan error rate <= 1%',
      actualResult: `Max P95: ${worstP95}ms · Max Error Rate: ${worstErr}% · Ready RPS: ${readySingle.rps}/s`,
      status: worstErr > 5 ? 'FAIL' : worstP95 <= 800 && worstErr <= 1 ? 'PASS' : 'WARNING',
      durationMs: Math.round(apiBenchmarks.reduce((a, b) => a + b.avgMs * Math.ceil(b.requests / b.concurrency), 0)),
      evidence: { samples: apiBenchmarks },
      executedAt: now(),
    });
  }

  // 4. High-concurrency k6 stress test (100–500 users) — honestly BLOCKED when k6 unavailable
  const hasK6 = Boolean(tools.find((t) => t.tool.startsWith('k6') && t.available));
  loadProfiles.push(
    {
      profile: 'Peak Load (100 pengguna · k6)',
      targetUsers: 100,
      status: hasK6 ? 'NOT_TESTED' : 'BLOCKED',
      note: hasK6 ? 'Jalankan skrip k6 terpisah di staging.' : 'Binary `k6` tidak terpasang di container ini.',
    },
    {
      profile: 'Spike / Stress Test (500 pengguna · k6)',
      targetUsers: 500,
      status: hasK6 ? 'NOT_TESTED' : 'BLOCKED',
      note: hasK6 ? 'Jalankan skrip k6 terpisah di staging terisolasi.' : 'Binary `k6` tidak terpasang di container ini — tidak difabrikasi.',
    }
  );
  tests.push({
    id: crypto.randomUUID(),
    testCode: 'PF-004',
    dimension: 'performance',
    category: 'High-Concurrency Stress Test',
    scenario: 'Simulasi beban puncak 100–500 pengguna (k6)',
    testType: 'BENCHMARK',
    testInput: 'k6 binary check',
    expectedResult: 'Pengukuran nyata beban puncak di lingkungan staging',
    actualResult: hasK6 ? 'NOT_TESTED — jalankan skrip k6 pada lingkungan staging khusus' : 'BLOCKED — binary k6 tidak tersedia di runtime container',
    status: hasK6 ? 'NOT_TESTED' : 'BLOCKED',
    durationMs: 0,
    evidence: { hasK6 },
    executedAt: now(),
  });

  // 5. Core Web Vitals (Lighthouse CLI) — honestly BLOCKED if unavailable
  const hasLighthouse = Boolean(tools.find((t) => t.tool.startsWith('Lighthouse') && t.available));
  const coreWebVitals: PerformanceSummary['coreWebVitals'] = {
    status: hasLighthouse ? 'NOT_TESTED' : 'BLOCKED',
    reason: hasLighthouse
      ? 'Belum dijalankan dalam mode otomatis ini.'
      : 'Lighthouse CLI / headless Chromium tidak terpasang di container; metrik LCP/INP/CLS/FCP tidak dipalsukan.',
    lcpMs: null,
    inpMs: null,
    cls: null,
    fcpMs: null,
    ttfbMs: apiBenchmarks[0]?.avgMs ?? null,
  };
  tests.push({
    id: crypto.randomUUID(),
    testCode: 'PF-005',
    dimension: 'performance',
    category: 'Core Web Vitals',
    scenario: 'Pengukuran lab Core Web Vitals (LCP, INP, CLS, FCP) via Lighthouse',
    testType: 'BENCHMARK',
    testInput: 'lighthouse CLI + headless browser',
    expectedResult: 'LCP <= 2500ms, INP <= 200ms, CLS <= 0.1',
    actualResult: coreWebVitals.reason,
    status: coreWebVitals.status === 'BLOCKED' ? 'BLOCKED' : 'NOT_TESTED',
    durationMs: 0,
    evidence: { hasLighthouse, measuredApiTtfbMs: coreWebVitals.ttfbMs },
    executedAt: now(),
  });

  // 6. Node.js Runtime Resource footprint (Memory & CPU)
  const mem = process.memoryUsage();
  const load = os.loadavg();
  const runtimeResources: PerformanceSummary['runtimeResources'] = {
    rssMb: Number((mem.rss / (1024 * 1024)).toFixed(1)),
    heapUsedMb: Number((mem.heapUsed / (1024 * 1024)).toFixed(1)),
    heapTotalMb: Number((mem.heapTotal / (1024 * 1024)).toFixed(1)),
    externalMb: Number((mem.external / (1024 * 1024)).toFixed(1)),
    cpuLoad1m: Number((load[0] ?? 0).toFixed(2)),
    cpuCount: os.cpus().length || 1,
    nodeVersion: process.version,
    uptimeSec: Math.round(process.uptime()),
  };
  const heapRatio = runtimeResources.heapTotalMb > 0 ? runtimeResources.heapUsedMb / runtimeResources.heapTotalMb : 0;
  const memOk = runtimeResources.rssMb < 1024 && heapRatio < 0.92;
  tests.push({
    id: crypto.randomUUID(),
    testCode: 'PF-006',
    dimension: 'performance',
    category: 'Runtime Resources',
    scenario: 'Konsumsi memori proses Node.js & beban CPU host',
    testType: 'DYNAMIC',
    testInput: 'process.memoryUsage() & os.loadavg()',
    expectedResult: 'RSS < 1024 MB dan rasio heapUsed/heapTotal < 92%',
    actualResult: `RSS: ${runtimeResources.rssMb} MB · Heap: ${runtimeResources.heapUsedMb}/${runtimeResources.heapTotalMb} MB · CPU load(1m): ${runtimeResources.cpuLoad1m} (${runtimeResources.cpuCount} core)`,
    status: memOk ? 'PASS' : 'WARNING',
    durationMs: 1,
    evidence: runtimeResources,
    executedAt: now(),
  });

  return {
    tests,
    findings,
    summary: {
      measuredAt: now(),
      distExists,
      totalDistBytes,
      jsBundleBytes,
      cssBundleBytes,
      chunkCount: jsFiles.length + cssFiles.length,
      largestChunks,
      apiBenchmarks,
      sqliteBenchmarks,
      runtimeResources,
      coreWebVitals,
      loadProfiles,
    },
  };
}

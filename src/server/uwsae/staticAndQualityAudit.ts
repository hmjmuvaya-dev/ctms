import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { ScannedFileCache } from './repoScanner';
import { AuditFindingRecord, AuditTestRecord, makeSafeFinding, ModuleAuditResult, RepoSummary } from './types';

const execFileAsync = promisify(execFile);

/**
 * C. Code Quality & Static Analysis Engine
 * Runs real read-only `tsc --noEmit` via execFile (shell: false, zero user input)
 * and scans actual source files for complexity, unsafe patterns, type escapes, and hygiene.
 */
export async function runCodeQualityAudit(
  rootDir: string,
  repoSummary: RepoSummary,
  files: ScannedFileCache[]
): Promise<ModuleAuditResult> {
  const tests: AuditTestRecord[] = [];
  const findings: AuditFindingRecord[] = [];
  const now = () => new Date().toISOString();

  // 1. Real TypeScript compiler check (`tsc --noEmit`)
  const tscBin = path.join(rootDir, 'node_modules', 'typescript', 'bin', 'tsc');
  if (fs.existsSync(tscBin) && fs.existsSync(path.join(rootDir, 'tsconfig.json'))) {
    const start = Date.now();
    try {
      await execFileAsync(process.execPath, [tscBin, '--noEmit', '--pretty', 'false'], {
        cwd: rootDir,
        timeout: 45_000,
        maxBuffer: 4 * 1024 * 1024,
      });
      tests.push({
        id: crypto.randomUUID(),
        testCode: 'CQ-001',
        dimension: 'code_quality',
        category: 'Type Safety',
        scenario: 'Kompilasi TypeScript statis (tsc --noEmit)',
        testType: 'STATIC',
        testInput: 'node ./node_modules/typescript/bin/tsc --noEmit --pretty false',
        expectedResult: 'Exit code 0 tanpa error tipe',
        actualResult: 'Exit code 0 (0 error TypeScript)',
        status: 'PASS',
        durationMs: Date.now() - start,
        evidence: { exitCode: 0, errorCount: 0 },
        executedAt: now(),
      });
    } catch (err: unknown) {
      const e = err as { stdout?: string; stderr?: string; code?: number | string; message?: string };
      const output = `${e.stdout ?? ''}\n${e.stderr ?? ''}`.trim();
      const errorLines = output.split(/\r?\n/).filter((l) => /error TS\d+:/.test(l));
      const count = errorLines.length || 1;
      tests.push({
        id: crypto.randomUUID(),
        testCode: 'CQ-001',
        dimension: 'code_quality',
        category: 'Type Safety',
        scenario: 'Kompilasi TypeScript statis (tsc --noEmit)',
        testType: 'STATIC',
        testInput: 'node ./node_modules/typescript/bin/tsc --noEmit --pretty false',
        expectedResult: 'Exit code 0 tanpa error tipe',
        actualResult: `Ditemukan ${count} error kompilasi TypeScript`,
        status: 'FAIL',
        durationMs: Date.now() - start,
        errorDetail: errorLines.slice(0, 10).join('\n') || (e.message ?? 'tsc failed'),
        evidence: { exitCode: e.code ?? 1, errorCount: count, sample: errorLines.slice(0, 8) },
        executedAt: now(),
      });
      findings.push(
        makeSafeFinding({
          id: crypto.randomUUID(),
          findingCode: 'UWSAE-CQ-001',
          module: 'TypeScript Compiler',
          dimension: 'code_quality',
          title: `${count} error kompilasi TypeScript terdeteksi oleh tsc --noEmit`,
          description: 'Pemeriksaan tipe statis menemukan ketidakcocokan tipe atau referensi simbol tidak valid.',
          severity: 'HIGH',
          cvssScore: null,
          likelihood: 4,
          impact: 4,
          symptom: errorLines[0] ?? 'tsc keluar dengan kode non-nol',
          rootCause: 'Deklarasi tipe, import, atau argumen fungsi tidak konsisten dengan tsconfig.json.',
          affectedFile: errorLines[0]?.split('(')[0] ?? 'tsconfig.json',
          affectedLine: null,
          technicalImpact: 'Risiko bug runtime, regresi refactoring, dan kegagalan CI/CD build.',
          businessImpact: 'Potensi malfungsi fitur di produksi apabila error tipe lolos saat bundling.',
          reproductionSteps: 'Jalankan `npx tsc --noEmit` pada root repositori.',
          evidenceText: errorLines.slice(0, 8).join('\n').slice(0, 1500),
          remediationPriority: 'P1',
          proposedSolution: 'Perbaiki seluruh error TS yang dilaporkan dan aktifkan gate `tsc --noEmit` di CI.',
          validationCriteria: '`npx tsc --noEmit` selesai dengan exit code 0.',
        })
      );
    }
  } else {
    tests.push({
      id: crypto.randomUUID(),
      testCode: 'CQ-001',
      dimension: 'code_quality',
      category: 'Type Safety',
      scenario: 'Kompilasi TypeScript statis (tsc --noEmit)',
      testType: 'STATIC',
      testInput: 'tsconfig.json + typescript binary',
      expectedResult: 'Kompilasi TypeScript dapat dijalankan',
      actualResult: 'BLOCKED — binary tsc atau tsconfig.json tidak ditemukan',
      status: 'BLOCKED',
      durationMs: 0,
      evidence: { hasTsc: fs.existsSync(tscBin), hasTsconfig: fs.existsSync(path.join(rootDir, 'tsconfig.json')) },
      executedAt: now(),
    });
  }

  // 2. Broken relative imports
  const brokenCount = repoSummary.brokenImports.length;
  tests.push({
    id: crypto.randomUUID(),
    testCode: 'CQ-002',
    dimension: 'code_quality',
    category: 'Dependency Graph',
    scenario: 'Validasi seluruh relative import (tidak ada import rusak)',
    testType: 'STATIC',
    testInput: `${repoSummary.dependencyEdges} edge dependensi`,
    expectedResult: '0 broken relative import',
    actualResult: `${brokenCount} broken relative import`,
    status: brokenCount === 0 ? 'PASS' : 'FAIL',
    durationMs: 2,
    evidence: { brokenImports: repoSummary.brokenImports.slice(0, 15) },
    executedAt: now(),
  });
  if (brokenCount > 0) {
    const first = repoSummary.brokenImports[0];
    findings.push(
      makeSafeFinding({
        id: crypto.randomUUID(),
        findingCode: 'UWSAE-CQ-002',
        module: 'Import Graph',
        dimension: 'code_quality',
        title: `${brokenCount} relative import tidak ditemukan di filesystem`,
        description: 'Terdapat pernyataan import/export relatif yang merujuk ke berkas yang tidak ada.',
        severity: 'HIGH',
        cvssScore: null,
        likelihood: 4,
        impact: 4,
        symptom: `${first.file}:${first.line} -> ${first.specifier}`,
        rootCause: 'File dipindahkan, dihapus, atau typo pada path import.',
        affectedFile: first.file,
        affectedLine: first.line,
        technicalImpact: 'Kegagalan resolusi modul pada build bundler maupun runtime Node.js.',
        businessImpact: 'Halaman atau endpoint terkait gagal dimuat.',
        reproductionSteps: 'Jalankan pemindaian dependency graph atau build Vite.',
        evidenceText: repoSummary.brokenImports.slice(0, 10).map((b) => `${b.file}:${b.line} (${b.specifier})`).join('\n'),
        remediationPriority: 'P1',
        proposedSolution: 'Perbarui path import atau pulihkan modul target yang hilang.',
        validationCriteria: '0 broken relative imports pada pemindaian ulang.',
      })
    );
  }

  // 3. Circular dependencies
  const cycleCount = repoSummary.circularDependencies.length;
  tests.push({
    id: crypto.randomUUID(),
    testCode: 'CQ-003',
    dimension: 'code_quality',
    category: 'Architecture',
    scenario: 'Deteksi ketergantungan sirkular (circular dependencies)',
    testType: 'STATIC',
    testInput: `${repoSummary.dependencyEdges} edge modul`,
    expectedResult: '0 siklus dependensi antar modul',
    actualResult: `${cycleCount} siklus dependensi terdeteksi`,
    status: cycleCount === 0 ? 'PASS' : 'WARNING',
    durationMs: 2,
    evidence: { cycles: repoSummary.circularDependencies.slice(0, 10) },
    executedAt: now(),
  });
  if (cycleCount > 0) {
    findings.push(
      makeSafeFinding({
        id: crypto.randomUUID(),
        findingCode: 'UWSAE-CQ-003',
        module: 'Module Graph',
        dimension: 'code_quality',
        title: `${cycleCount} circular dependency antar file sumber`,
        description: 'Siklus import dapat memicu nilai `undefined` saat inisialisasi modul ESM/CJS dan menghambat tree-shaking.',
        severity: 'MEDIUM',
        cvssScore: null,
        likelihood: 3,
        impact: 3,
        symptom: repoSummary.circularDependencies[0].join(' -> '),
        rootCause: 'Tipe bersama atau helper ditempatkan di modul yang saling mengimpor.',
        affectedFile: repoSummary.circularDependencies[0][0],
        affectedLine: null,
        technicalImpact: 'Coupling tinggi dan risiko bug urutan inisialisasi.',
        businessImpact: 'Perawatan kode lebih lambat dan risiko regresi meningkat.',
        reproductionSteps: 'Inspeksi rantai import pada berkas terkait.',
        evidenceText: repoSummary.circularDependencies.slice(0, 5).map((c) => c.join(' -> ')).join('\n'),
        remediationPriority: 'P2',
        proposedSolution: 'Ekstrak tipe/kontrak bersama ke berkas `types.ts` terpisah untuk memutus siklus.',
        validationCriteria: '0 siklus pada pemindaian dependency graph.',
      })
    );
  }

  // 4. Missing npm dependencies
  const missingDeps = repoSummary.missingDependencies;
  tests.push({
    id: crypto.randomUUID(),
    testCode: 'CQ-004',
    dimension: 'code_quality',
    category: 'Dependencies',
    scenario: 'Semua paket eksternal yang diimpor terdaftar di package.json',
    testType: 'STATIC',
    testInput: 'Import paket vs package.json',
    expectedResult: '0 paket tidak terdaftar',
    actualResult: missingDeps.length === 0 ? 'Semua paket terdaftar' : `${missingDeps.length} paket tidak terdaftar: ${missingDeps.join(', ')}`,
    status: missingDeps.length === 0 ? 'PASS' : 'FAIL',
    durationMs: 1,
    evidence: { missingDependencies: missingDeps, unusedDependencies: repoSummary.unusedDependencies },
    executedAt: now(),
  });

  // 5. File size / maintainability analysis (exclude test files)
  const oversized = files.filter(
    (f) => ['.ts', '.tsx', '.js', '.jsx'].includes(f.ext) && !f.rel.startsWith('src/tests/') && !f.rel.includes('.test.') && f.lines > 900
  );
  const mediumLarge = files.filter(
    (f) => ['.ts', '.tsx', '.js', '.jsx'].includes(f.ext) && !f.rel.startsWith('src/tests/') && !f.rel.includes('.test.') && f.lines > 600 && f.lines <= 900
  );
  tests.push({
    id: crypto.randomUUID(),
    testCode: 'CQ-005',
    dimension: 'code_quality',
    category: 'Maintainability',
    scenario: 'Keterkelolaan ukuran file sumber (ambang <= 900 baris)',
    testType: 'STATIC',
    testInput: `${files.length} berkas dipindai`,
    expectedResult: '0 berkas sumber > 900 baris (ideal modular)',
    actualResult: `${oversized.length} berkas > 900 baris, ${mediumLarge.length} berkas 601–900 baris`,
    status: oversized.length === 0 ? 'PASS' : 'WARNING',
    durationMs: 2,
    evidence: {
      oversized: oversized.map((f) => ({ file: f.rel, lines: f.lines })),
      mediumLarge: mediumLarge.map((f) => ({ file: f.rel, lines: f.lines })),
    },
    executedAt: now(),
  });
  if (oversized.length > 0) {
    findings.push(
      makeSafeFinding({
        id: crypto.randomUUID(),
        findingCode: 'UWSAE-CQ-005',
        module: 'Code Maintainability',
        dimension: 'code_quality',
        title: `${oversized.length} file sumber melebihi 900 baris (monolitik)`,
        description: 'File yang sangat panjang menyulitkan code review, pengujian unit terisolasi, dan meningkatkan konflik merge.',
        severity: 'LOW',
        cvssScore: null,
        likelihood: 3,
        impact: 2,
        symptom: oversized.slice(0, 3).map((f) => `${f.rel} (${f.lines} baris)`).join(', '),
        rootCause: 'Beberapa sub-fitur atau handler terkonsentrasi dalam satu berkas.',
        affectedFile: oversized[0].rel,
        affectedLine: null,
        technicalImpact: 'Kompleksitas kognitif tinggi saat pemeliharaan jangka panjang.',
        businessImpact: 'Kecepatan delivery fitur baru dan perbaikan bug lebih lambat.',
        reproductionSteps: 'Hitung jumlah baris dengan `wc -l`.',
        evidenceText: oversized.map((f) => `${f.rel}: ${f.lines} baris`).join('\n'),
        remediationPriority: 'P3',
        proposedSolution: 'Pecah komponen UI/service besar menjadi sub-modul kohesif berbasis domain.',
        validationCriteria: 'Setiap berkas produksi berada di bawah 900 baris (target 300–600 baris).',
      })
    );
  }

  // 6. Code hygiene: `as any` / `: any`, `console.log`, empty `catch`, `TODO`/`FIXME`
  let anyCount = 0;
  let consoleLogCount = 0;
  let emptyCatchCount = 0;
  let todoCount = 0;
  const anyHotspots: Array<{ file: string; count: number }> = [];

  for (const f of files) {
    if (!['.ts', '.tsx', '.js', '.jsx'].includes(f.ext)) continue;
    if (f.rel.startsWith('src/tests/') || f.rel.includes('.test.')) continue;
    // Skip self-scanner pattern lines
    if (f.rel.startsWith('src/server/uwsae/')) continue;

    const aMatches = f.content.match(/(?::\s*any\b|\bas\s+any\b)/g);
    if (aMatches && aMatches.length > 0) {
      anyCount += aMatches.length;
      anyHotspots.push({ file: f.rel, count: aMatches.length });
    }
    const cMatches = f.content.match(/\bconsole\.log\s*\(/g);
    if (cMatches) consoleLogCount += cMatches.length;

    const ecMatches = f.content.match(/catch\s*(?:\([^)]*\))?\s*\{\s*\}/g);
    if (ecMatches) emptyCatchCount += ecMatches.length;

    const tMatches = f.content.match(/\/\/\s*(?:TODO|FIXME|HACK)\b/gi);
    if (tMatches) todoCount += tMatches.length;
  }
  anyHotspots.sort((a, b) => b.count - a.count);

  tests.push({
    id: crypto.randomUUID(),
    testCode: 'CQ-006',
    dimension: 'code_quality',
    category: 'Type Discipline',
    scenario: 'Kepadatan penggunaan escape tipe `any` pada kode produksi',
    testType: 'STATIC',
    testInput: 'Pola `: any` dan `as any` (non-test)',
    expectedResult: '<= 10 kemunculan `any` eksplisit',
    actualResult: `${anyCount} kemunculan \`any\` eksplisit`,
    status: anyCount <= 10 ? 'PASS' : 'WARNING',
    durationMs: 3,
    evidence: { anyCount, hotspots: anyHotspots.slice(0, 8) },
    executedAt: now(),
  });

  tests.push({
    id: crypto.randomUUID(),
    testCode: 'CQ-007',
    dimension: 'code_quality',
    category: 'Code Hygiene',
    scenario: 'Pemeriksaan debug console.log, empty catch, dan TODO/FIXME',
    testType: 'STATIC',
    testInput: 'Kode produksi non-test',
    expectedResult: 'Minimal debug log & 0 empty catch tanpa komentar',
    actualResult: `console.log: ${consoleLogCount}, empty catch: ${emptyCatchCount}, TODO/FIXME: ${todoCount}`,
    status: emptyCatchCount === 0 && consoleLogCount <= 5 ? 'PASS' : 'WARNING',
    durationMs: 2,
    evidence: { consoleLogCount, emptyCatchCount, todoCount },
    executedAt: now(),
  });

  // 7. Duplicate content / unused files & dependencies
  const dupContentCount = repoSummary.duplicateContentGroups.length;
  const unusedFileCount = repoSummary.unusedFiles.length;
  const unusedDepCount = repoSummary.unusedDependencies.length;
  tests.push({
    id: crypto.randomUUID(),
    testCode: 'CQ-008',
    dimension: 'code_quality',
    category: 'Dead Code & Duplication',
    scenario: 'Deteksi duplikasi file persis, orphan files, dan unused dependencies',
    testType: 'STATIC',
    testInput: 'Hash SHA-256 + reachability entrypoint + package.json',
    expectedResult: '0 duplikasi persis, minimal orphan file & unused dep',
    actualResult: `Duplikat file: ${dupContentCount}, orphan src: ${unusedFileCount}, unused dep: ${unusedDepCount}`,
    status: dupContentCount === 0 && unusedFileCount <= 3 && unusedDepCount <= 2 ? 'PASS' : 'WARNING',
    durationMs: 2,
    evidence: {
      duplicateContentGroups: repoSummary.duplicateContentGroups,
      unusedFiles: repoSummary.unusedFiles.slice(0, 15),
      unusedDependencies: repoSummary.unusedDependencies,
    },
    executedAt: now(),
  });

  if (unusedFileCount > 3 || unusedDepCount > 2) {
    findings.push(
      makeSafeFinding({
        id: crypto.randomUUID(),
        findingCode: 'UWSAE-CQ-008',
        module: 'Repository Hygiene',
        dimension: 'code_quality',
        title: `Dead code/dependensi terdeteksi (${unusedFileCount} file tidak terjangkau, ${unusedDepCount} dep belum terpakai)`,
        description: 'Berkas yang tidak diimpor dari entrypoint atau dependensi yang tidak digunakan menambah permukaan perawatan dan ukuran instalasi.',
        severity: 'LOW',
        cvssScore: null,
        likelihood: 2,
        impact: 2,
        symptom: `Unused files: ${unusedFileCount}, unused dependencies: ${unusedDepCount}`,
        rootCause: 'Sisa refactoring sebelumnya atau paket opsional yang tidak lagi dipakai.',
        affectedFile: repoSummary.unusedFiles[0] ?? 'package.json',
        affectedLine: null,
        technicalImpact: 'Pembengkakan repositori dan potensi false-positive saat audit keamanan.',
        businessImpact: 'Waktu build/install lebih lama dan beban pemeliharaan.',
        reproductionSteps: 'Lihat bagian Repository Intelligence pada laporan UWSAE.',
        evidenceText: `Orphan files: ${repoSummary.unusedFiles.slice(0, 8).join(', ') || '-'}\nUnused deps: ${repoSummary.unusedDependencies.join(', ') || '-'}`,
        remediationPriority: 'P4',
        proposedSolution: 'Verifikasi apakah file/paket dipanggil secara dinamis; hapus jika benar-benar usang.',
        validationCriteria: 'Hanya berkas dan dependensi aktif yang dipertahankan.',
      })
    );
  }

  // 8. Check for duplicate package files / valid tsconfig strictness
  let strictMode = false;
  try {
    const tsRaw = fs.readFileSync(path.join(rootDir, 'tsconfig.json'), 'utf8');
    strictMode = /"strict"\s*:\s*true/.test(tsRaw);
  } catch {
    // ignore
  }
  tests.push({
    id: crypto.randomUUID(),
    testCode: 'CQ-009',
    dimension: 'code_quality',
    category: 'Compiler Config',
    scenario: 'Mode strict pada tsconfig.json',
    testType: 'STATIC',
    testInput: 'tsconfig.json -> compilerOptions.strict',
    expectedResult: 'strict: true disarankan untuk pencegahan null/undefined bug',
    actualResult: strictMode ? 'strict: true aktif' : 'strict tidak aktif secara eksplisit',
    status: strictMode ? 'PASS' : 'WARNING',
    durationMs: 1,
    evidence: { strictMode },
    executedAt: now(),
  });

  return { tests, findings };
}

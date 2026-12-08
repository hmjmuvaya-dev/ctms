import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { StackAdapterInfo, StackSummary, ToolAvailabilityEntry } from './types';

function readTextIfExists(filePath: string): string | null {
  try {
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return null;
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return null;
  }
}

function readJsonIfExists(filePath: string): Record<string, unknown> | null {
  const txt = readTextIfExists(filePath);
  if (!txt) return null;
  try {
    return JSON.parse(txt) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function fileExists(rootDir: string, rel: string): boolean {
  try {
    return fs.existsSync(path.join(rootDir, rel));
  } catch {
    return false;
  }
}

function collectPythonDeps(rootDir: string): { deps: Set<string>; evidence: string[] } {
  const deps = new Set<string>();
  const evidence: string[] = [];

  for (const fname of ['requirements.txt', 'requirements-dev.txt', 'pyproject.toml', 'Pipfile', 'setup.py']) {
    const content = readTextIfExists(path.join(rootDir, fname));
    if (!content) continue;
    evidence.push(fname);
    const lower = content.toLowerCase();
    for (const pkg of [
      'django',
      'flask',
      'fastapi',
      'streamlit',
      'sqlalchemy',
      'psycopg2',
      'asyncpg',
      'pymongo',
      'pytest',
      'ruff',
      'mypy',
      'bandit',
      'uvicorn',
      'celery',
      'pydantic',
      'graphene',
      'strawberry-graphql',
    ]) {
      if (lower.includes(pkg)) deps.add(pkg);
    }
  }
  return { deps, evidence };
}

/**
 * Multi-stack technology discovery & adapter matching.
 * Supports JavaScript/TypeScript, Python, SQL/NoSQL databases, Cloud/Container infrastructure, and API styles.
 */
export function detectStackAdapters(rootDir: string): StackSummary {
  const pkg = readJsonIfExists(path.join(rootDir, 'package.json'));
  const allJsDeps: Record<string, string> = {
    ...((pkg?.dependencies as Record<string, string> | undefined) ?? {}),
    ...((pkg?.devDependencies as Record<string, string> | undefined) ?? {}),
  };
  const hasJsDep = (name: string) => Object.prototype.hasOwnProperty.call(allJsDeps, name);

  const py = collectPythonDeps(rootDir);
  const hasPyFiles =
    py.evidence.length > 0 || fileExists(rootDir, 'manage.py') || fileExists(rootDir, 'app.py') || fileExists(rootDir, 'main.py');

  const adapters: StackAdapterInfo[] = [];
  const pushAdapter = (info: StackAdapterInfo) => adapters.push(info);

  // --- JavaScript / TypeScript Adapters ---
  pushAdapter({
    id: 'ts',
    ecosystem: 'javascript_typescript',
    name: 'TypeScript',
    detected: fileExists(rootDir, 'tsconfig.json') || hasJsDep('typescript'),
    versionHint: allJsDeps.typescript,
    evidenceFiles: ['tsconfig.json', 'package.json'].filter((f) => fileExists(rootDir, f)),
    recommendedTools: ['tsc --noEmit', 'eslint', 'vitest'],
  });
  pushAdapter({
    id: 'react',
    ecosystem: 'javascript_typescript',
    name: 'React',
    detected: hasJsDep('react'),
    versionHint: allJsDeps.react,
    evidenceFiles: hasJsDep('react') ? ['package.json'] : [],
    recommendedTools: ['vitest', 'playwright', 'axe-core', 'lighthouse'],
  });
  pushAdapter({
    id: 'nextjs',
    ecosystem: 'javascript_typescript',
    name: 'Next.js',
    detected: hasJsDep('next') || fileExists(rootDir, 'next.config.js') || fileExists(rootDir, 'next.config.mjs') || fileExists(rootDir, 'next.config.ts'),
    versionHint: allJsDeps.next,
    evidenceFiles: ['next.config.js', 'next.config.mjs', 'next.config.ts'].filter((f) => fileExists(rootDir, f)),
    recommendedTools: ['next lint', 'playwright', 'lighthouse'],
  });
  pushAdapter({
    id: 'vue',
    ecosystem: 'javascript_typescript',
    name: 'Vue.js',
    detected: hasJsDep('vue') || hasJsDep('nuxt'),
    versionHint: allJsDeps.vue ?? allJsDeps.nuxt,
    evidenceFiles: hasJsDep('vue') || hasJsDep('nuxt') ? ['package.json'] : [],
    recommendedTools: ['vue-tsc', 'vitest', 'playwright'],
  });
  pushAdapter({
    id: 'angular',
    ecosystem: 'javascript_typescript',
    name: 'Angular',
    detected: hasJsDep('@angular/core') || fileExists(rootDir, 'angular.json'),
    versionHint: allJsDeps['@angular/core'],
    evidenceFiles: fileExists(rootDir, 'angular.json') ? ['angular.json'] : [],
    recommendedTools: ['ng lint', 'ng test', 'playwright'],
  });
  pushAdapter({
    id: 'express',
    ecosystem: 'javascript_typescript',
    name: 'Node.js / Express',
    detected: hasJsDep('express'),
    versionHint: allJsDeps.express,
    evidenceFiles: hasJsDep('express') ? ['package.json'] : [],
    recommendedTools: ['vitest', 'k6', 'owasp-zap', 'semgrep'],
  });
  pushAdapter({
    id: 'nestjs',
    ecosystem: 'javascript_typescript',
    name: 'NestJS',
    detected: hasJsDep('@nestjs/core'),
    versionHint: allJsDeps['@nestjs/core'],
    evidenceFiles: hasJsDep('@nestjs/core') ? ['package.json'] : [],
    recommendedTools: ['jest', 'supertest', 'semgrep'],
  });
  pushAdapter({
    id: 'vite',
    ecosystem: 'javascript_typescript',
    name: 'Vite',
    detected: hasJsDep('vite') || fileExists(rootDir, 'vite.config.ts') || fileExists(rootDir, 'vite.config.js'),
    versionHint: allJsDeps.vite,
    evidenceFiles: ['vite.config.ts', 'vite.config.js'].filter((f) => fileExists(rootDir, f)),
    recommendedTools: ['vite build', 'vitest', 'bundle-size-check'],
  });

  // --- Python Adapters ---
  pushAdapter({
    id: 'django',
    ecosystem: 'python',
    name: 'Python / Django',
    detected: py.deps.has('django') || fileExists(rootDir, 'manage.py'),
    evidenceFiles: [...py.evidence, ...(fileExists(rootDir, 'manage.py') ? ['manage.py'] : [])],
    recommendedTools: ['pytest-django', 'ruff', 'mypy', 'bandit', 'pip-audit'],
  });
  pushAdapter({
    id: 'flask',
    ecosystem: 'python',
    name: 'Python / Flask',
    detected: py.deps.has('flask'),
    evidenceFiles: py.deps.has('flask') ? py.evidence : [],
    recommendedTools: ['pytest', 'ruff', 'bandit', 'pip-audit'],
  });
  pushAdapter({
    id: 'fastapi',
    ecosystem: 'python',
    name: 'Python / FastAPI',
    detected: py.deps.has('fastapi'),
    evidenceFiles: py.deps.has('fastapi') ? py.evidence : [],
    recommendedTools: ['pytest', 'httpx', 'ruff', 'mypy', 'bandit', 'schemathesis'],
  });
  pushAdapter({
    id: 'streamlit',
    ecosystem: 'python',
    name: 'Python / Streamlit',
    detected: py.deps.has('streamlit'),
    evidenceFiles: py.deps.has('streamlit') ? py.evidence : [],
    recommendedTools: ['streamlit.testing.v1', 'pytest', 'playwright', 'ruff'],
  });

  // --- Database Adapters ---
  const hasSupabaseDir = fileExists(rootDir, 'supabase/migrations');
  const hasSqliteDir = fileExists(rootDir, 'src/server/db/migrations') || hasJsDep('better-sqlite3') || hasJsDep('sqlite3') || hasJsDep('sql.js');
  let usesNodeSqlite = false;
  if (fileExists(rootDir, 'src/server/db/database.ts')) {
    const dbSrc = readTextIfExists(path.join(rootDir, 'src/server/db/database.ts')) ?? '';
    usesNodeSqlite = dbSrc.includes('node:sqlite');
  }

  pushAdapter({
    id: 'sqlite',
    ecosystem: 'database',
    name: usesNodeSqlite ? 'SQLite (node:sqlite)' : 'SQLite',
    detected: hasSqliteDir || usesNodeSqlite,
    evidenceFiles: [
      ...(usesNodeSqlite ? ['src/server/db/database.ts'] : []),
      ...(fileExists(rootDir, 'src/server/db/migrations') ? ['src/server/db/migrations'] : []),
    ],
    recommendedTools: ['PRAGMA integrity_check', 'PRAGMA foreign_key_check', 'EXPLAIN QUERY PLAN'],
  });
  pushAdapter({
    id: 'postgres',
    ecosystem: 'database',
    name: 'PostgreSQL',
    detected:
      hasSupabaseDir ||
      hasJsDep('pg') ||
      hasJsDep('postgres') ||
      hasJsDep('@neondatabase/serverless') ||
      py.deps.has('psycopg2') ||
      py.deps.has('asyncpg'),
    evidenceFiles: hasSupabaseDir ? ['supabase/migrations'] : [],
    recommendedTools: ['rls-policy-audit', 'EXPLAIN ANALYZE', 'migration-parity-check'],
  });
  pushAdapter({
    id: 'supabase',
    ecosystem: 'database',
    name: 'Supabase',
    detected: hasSupabaseDir || hasJsDep('@supabase/supabase-js'),
    evidenceFiles: hasSupabaseDir ? ['supabase/migrations'] : [],
    recommendedTools: ['supabase-rls-audit', 'supabase-db-lint'],
  });
  pushAdapter({
    id: 'mysql',
    ecosystem: 'database',
    name: 'MySQL / MariaDB',
    detected: hasJsDep('mysql2') || hasJsDep('mysql'),
    evidenceFiles: hasJsDep('mysql2') || hasJsDep('mysql') ? ['package.json'] : [],
    recommendedTools: ['schema-drift-check', 'parameterized-query-audit'],
  });
  pushAdapter({
    id: 'mongodb',
    ecosystem: 'database',
    name: 'MongoDB',
    detected: hasJsDep('mongodb') || hasJsDep('mongoose') || py.deps.has('pymongo'),
    evidenceFiles: hasJsDep('mongodb') || hasJsDep('mongoose') ? ['package.json'] : [],
    recommendedTools: ['nosql-injection-audit', 'index-coverage-check'],
  });

  // --- Infrastructure Adapters ---
  pushAdapter({
    id: 'vercel',
    ecosystem: 'infrastructure',
    name: 'Vercel / Serverless',
    detected: fileExists(rootDir, 'vercel.json') || fileExists(rootDir, 'api'),
    evidenceFiles: ['vercel.json', 'api'].filter((f) => fileExists(rootDir, f)),
    recommendedTools: ['vercel-config-audit', 'cold-start-check'],
  });
  pushAdapter({
    id: 'docker',
    ecosystem: 'infrastructure',
    name: 'Docker / Container',
    detected: fileExists(rootDir, 'Dockerfile') || fileExists(rootDir, 'docker-compose.yml') || fileExists(rootDir, 'docker-compose.yaml'),
    evidenceFiles: ['Dockerfile', 'docker-compose.yml', 'docker-compose.yaml'].filter((f) => fileExists(rootDir, f)),
    recommendedTools: ['hadolint', 'trivy'],
  });
  pushAdapter({
    id: 'pwa',
    ecosystem: 'infrastructure',
    name: 'PWA / Offline Web',
    detected: fileExists(rootDir, 'public/manifest.json') || fileExists(rootDir, 'public/manifest.webmanifest') || fileExists(rootDir, 'public/sw.js'),
    evidenceFiles: ['public/manifest.json', 'public/manifest.webmanifest', 'public/sw.js'].filter((f) => fileExists(rootDir, f)),
    recommendedTools: ['manifest-validator', 'lighthouse-pwa'],
  });

  // --- API Style Adapters ---
  pushAdapter({
    id: 'rest',
    ecosystem: 'api',
    name: 'REST / JSON API',
    detected: hasJsDep('express') || hasJsDep('@nestjs/core') || py.deps.has('fastapi') || py.deps.has('flask') || py.deps.has('django'),
    evidenceFiles: pkg ? ['package.json'] : py.evidence,
    recommendedTools: ['contract-probe', 'status-code-audit', 'zod-validation-check'],
  });
  pushAdapter({
    id: 'graphql',
    ecosystem: 'api',
    name: 'GraphQL',
    detected: hasJsDep('graphql') || hasJsDep('@apollo/server') || py.deps.has('graphene') || py.deps.has('strawberry-graphql'),
    evidenceFiles: hasJsDep('graphql') ? ['package.json'] : [],
    recommendedTools: ['introspection-check', 'depth-limit-audit'],
  });
  pushAdapter({
    id: 'websocket',
    ecosystem: 'api',
    name: 'WebSocket / Realtime',
    detected: hasJsDep('ws') || hasJsDep('socket.io'),
    evidenceFiles: hasJsDep('ws') || hasJsDep('socket.io') ? ['package.json'] : [],
    recommendedTools: ['ws-auth-check', 'message-rate-limit'],
  });

  const languages: string[] = [];
  if (adapters.find((a) => a.id === 'ts' && a.detected)) languages.push('TypeScript');
  if (pkg) languages.push('JavaScript');
  if (hasPyFiles) languages.push('Python');
  if (hasSupabaseDir || hasSqliteDir) languages.push('SQL');

  const packageManagers: string[] = [];
  if (fileExists(rootDir, 'bun.lock') || fileExists(rootDir, 'bun.lockb')) packageManagers.push('bun');
  if (fileExists(rootDir, 'package-lock.json')) packageManagers.push('npm');
  if (fileExists(rootDir, 'yarn.lock')) packageManagers.push('yarn');
  if (fileExists(rootDir, 'pnpm-lock.yaml')) packageManagers.push('pnpm');
  if (py.evidence.length > 0) packageManagers.push('pip/poetry');
  if (packageManagers.length === 0 && pkg) packageManagers.push('npm (tanpa lockfile)');

  const active = adapters.filter((a) => a.detected);
  const recommendedSet = new Set<string>();
  for (const a of active) {
    for (const t of a.recommendedTools) recommendedSet.add(t);
  }

  return {
    primaryLanguage: languages[0] ?? 'Unknown',
    languages,
    frontendFrameworks: active.filter((a) => ['react', 'nextjs', 'vue', 'angular', 'vite', 'streamlit'].includes(a.id)).map((a) => a.name),
    backendFrameworks: active.filter((a) => ['express', 'nestjs', 'django', 'flask', 'fastapi', 'nextjs'].includes(a.id)).map((a) => a.name),
    databases: active.filter((a) => a.ecosystem === 'database').map((a) => a.name),
    infrastructure: active.filter((a) => a.ecosystem === 'infrastructure').map((a) => a.name),
    apiStyles: active.filter((a) => a.ecosystem === 'api').map((a) => a.name),
    packageManagers,
    adapters,
    recommendedToolchain: Array.from(recommendedSet),
  };
}

function checkBinaryPath(binaryName: string): string | null {
  try {
    const out = execFileSync('/usr/bin/which', [binaryName], {
      encoding: 'utf8',
      timeout: 2000,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return out || null;
  } catch {
    return null;
  }
}

export function probeToolAvailability(rootDir: string): ToolAvailabilityEntry[] {
  const tscLocal = path.join(rootDir, 'node_modules', 'typescript', 'bin', 'tsc');
  const vitestLocal = path.join(rootDir, 'node_modules', 'vitest', 'vitest.mjs');
  const bunPath = checkBinaryPath('bun');
  const npmPath = checkBinaryPath('npm');
  const playwrightPath = checkBinaryPath('playwright');
  const lighthousePath = checkBinaryPath('lighthouse');
  const k6Path = checkBinaryPath('k6');
  const semgrepPath = checkBinaryPath('semgrep');
  const gitleaksPath = checkBinaryPath('gitleaks');
  const zapPath = checkBinaryPath('zap.sh');

  return [
    {
      tool: 'Node.js Runtime',
      category: 'runtime',
      available: true,
      path: process.execPath,
      impactWhenMissing: 'Runtime utama tidak tersedia.',
      installHint: 'Sudah terpasang.',
    },
    {
      tool: 'TypeScript Compiler (tsc)',
      category: 'static',
      available: fs.existsSync(tscLocal),
      path: fs.existsSync(tscLocal) ? 'node_modules/typescript/bin/tsc' : undefined,
      impactWhenMissing: 'Pemeriksaan tipe statis tidak dapat dijalankan.',
      installHint: 'npm install -D typescript',
    },
    {
      tool: 'Vitest Runner',
      category: 'runtime',
      available: fs.existsSync(vitestLocal),
      path: fs.existsSync(vitestLocal) ? 'node_modules/vitest/vitest.mjs' : undefined,
      impactWhenMissing: 'Suite unit & integrasi otomatis tidak dapat dijalankan.',
      installHint: 'npm install -D vitest',
    },
    {
      tool: 'Bun CLI (audit/lock)',
      category: 'dependency',
      available: Boolean(bunPath),
      path: bunPath ?? undefined,
      impactWhenMissing: 'Audit CVE berbasis bun.lock dilewati.',
      installHint: 'https://bun.sh',
    },
    {
      tool: 'npm CLI',
      category: 'dependency',
      available: Boolean(npmPath),
      path: npmPath ?? undefined,
      impactWhenMissing: 'npm audit tidak tersedia.',
      installHint: 'Sudah termasuk bersama Node.js.',
    },
    {
      tool: 'Playwright (Cross-Browser E2E)',
      category: 'e2e',
      available: Boolean(playwrightPath),
      path: playwrightPath ?? undefined,
      impactWhenMissing: 'Uji render nyata lintas browser & screenshot regresi visual berstatus BLOCKED (hanya analisis statis CSS/JSX dijalankan).',
      installHint: 'npx playwright install chromium firefox webkit',
    },
    {
      tool: 'Lighthouse CLI (Core Web Vitals)',
      category: 'performance',
      available: Boolean(lighthousePath),
      path: lighthousePath ?? undefined,
      impactWhenMissing: 'Pengukuran lab nyata LCP/INP/CLS/FCP berstatus BLOCKED (ukuran bundle & latensi API tetap diukur nyata).',
      installHint: 'npm install -g lighthouse',
    },
    {
      tool: 'k6 (High-Concurrency Load Test)',
      category: 'performance',
      available: Boolean(k6Path),
      path: k6Path ?? undefined,
      impactWhenMissing: 'Simulasi beban 100–500 pengguna berstatus BLOCKED (benchmark loopback aman 1/10/25 tetap dijalankan).',
      installHint: 'https://grafana.com/docs/k6/latest/set-up/install-k6/',
    },
    {
      tool: 'Semgrep (AST SAST)',
      category: 'security',
      available: Boolean(semgrepPath),
      path: semgrepPath ?? undefined,
      impactWhenMissing: 'SAST lintas aturan Semgrep berstatus BLOCKED (scanner pola keamanan bawaan UWSAE tetap aktif).',
      installHint: 'pip install semgrep',
    },
    {
      tool: 'Gitleaks (Git History Secrets)',
      category: 'security',
      available: Boolean(gitleaksPath),
      path: gitleaksPath ?? undefined,
      impactWhenMissing: 'Pemindaian riwayat commit Git berstatus BLOCKED (scanner secret working-tree UWSAE tetap aktif).',
      installHint: 'brew install gitleaks / binary release',
    },
    {
      tool: 'OWASP ZAP (DAST)',
      category: 'security',
      available: Boolean(zapPath),
      path: zapPath ?? undefined,
      impactWhenMissing: 'Pemindaian penetrasi DAST penuh berstatus BLOCKED (probe HTTP keamanan loopback tetap dijalankan).',
      installHint: 'docker run ghcr.io/zaproxy/zaproxy:stable',
    },
  ];
}

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { RepoRouteInfo, RepoSummary, RepoTableInfo } from './types';

const IGNORED_DIRS = new Set([
  'node_modules',
  'dist',
  'dev-dist',
  '.git',
  '.aistudio',
  '.next',
  '.vercel',
  '__pycache__',
  '.venv',
  'venv',
  'coverage',
  'data',
  '.cache',
]);

const CODE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py', '.sql', '.css', '.scss', '.html', '.json', '.md', '.yml', '.yaml']);
const JS_TS_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']);

function mapExtToLanguage(ext: string): string {
  switch (ext) {
    case '.ts':
    case '.tsx':
      return 'TypeScript';
    case '.js':
    case '.jsx':
    case '.mjs':
    case '.cjs':
      return 'JavaScript';
    case '.py':
      return 'Python';
    case '.sql':
      return 'SQL';
    case '.css':
    case '.scss':
      return 'CSS';
    case '.html':
      return 'HTML';
    case '.json':
      return 'JSON';
    case '.md':
      return 'Markdown';
    case '.yml':
    case '.yaml':
      return 'YAML';
    default:
      return 'Other';
  }
}

function isBinaryOrLargeAsset(relPath: string, sizeBytes: number): boolean {
  if (sizeBytes > 1_500_000) return true;
  if (relPath.startsWith('public/assets/aistudio/')) return true;
  if (relPath === 'bun.lock' || relPath === 'package-lock.json' || relPath === 'yarn.lock' || relPath === 'pnpm-lock.yaml') {
    return true;
  }
  return false;
}

function walkFiles(baseDir: string, currentDir: string, results: Array<{ abs: string; rel: string; size: number }>): void {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(currentDir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    if (entry.name.startsWith('.env') && entry.name !== '.env.example') continue; // NEVER read live secret .env files!
    const abs = path.join(currentDir, entry.name);
    const rel = path.relative(baseDir, abs).split(path.sep).join('/');
    if (entry.isDirectory()) {
      walkFiles(baseDir, abs, results);
    } else if (entry.isFile()) {
      try {
        const st = fs.statSync(abs);
        results.push({ abs, rel, size: st.size });
      } catch {
        // skip unreadable
      }
    }
  }
}

function resolveRelativeImport(rootDir: string, fromFileRel: string, specifier: string): string | null {
  const fromDir = path.dirname(path.join(rootDir, fromFileRel));
  const rawTarget = path.resolve(fromDir, specifier);
  // Confine strictly to rootDir
  if (!rawTarget.startsWith(rootDir)) return null;

  const candidates = [
    rawTarget,
    `${rawTarget}.ts`,
    `${rawTarget}.tsx`,
    `${rawTarget}.js`,
    `${rawTarget}.jsx`,
    `${rawTarget}.mjs`,
    `${rawTarget}.css`,
    `${rawTarget}.json`,
    path.join(rawTarget, 'index.ts'),
    path.join(rawTarget, 'index.tsx'),
    path.join(rawTarget, 'index.js'),
  ];
  for (const cand of candidates) {
    try {
      if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
        return path.relative(rootDir, cand).split(path.sep).join('/');
      }
    } catch {
      // ignore
    }
  }
  return null;
}

function extractBarePackageName(specifier: string): string | null {
  if (!specifier || specifier.startsWith('.') || specifier.startsWith('/') || specifier.startsWith('node:') || specifier.startsWith('http:') || specifier.startsWith('https:') || specifier.startsWith('@/')) {
    return null;
  }
  if (specifier.startsWith('@')) {
    const parts = specifier.split('/');
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : null;
  }
  return specifier.split('/')[0] ?? null;
}

const NODE_BUILTINS = new Set([
  'assert', 'buffer', 'child_process', 'cluster', 'console', 'constants', 'crypto', 'dgram', 'dns', 'domain',
  'events', 'fs', 'http', 'http2', 'https', 'inspector', 'module', 'net', 'os', 'path', 'perf_hooks', 'process',
  'punycode', 'querystring', 'readline', 'repl', 'sqlite', 'stream', 'string_decoder', 'timers', 'tls', 'tty',
  'url', 'util', 'v8', 'vm', 'worker_threads', 'zlib',
]);

function detectCircularDependencies(graph: Map<string, string[]>, maxCycles = 15): string[][] {
  const visited = new Set<string>();
  const inStack = new Set<string>();
  const stack: string[] = [];
  const cycles: string[][] = [];
  const seenKeys = new Set<string>();

  const dfs = (node: string) => {
    if (cycles.length >= maxCycles) return;
    visited.add(node);
    inStack.add(node);
    stack.push(node);

    const neighbors = graph.get(node) ?? [];
    for (const next of neighbors) {
      if (cycles.length >= maxCycles) break;
      if (!visited.has(next)) {
        dfs(next);
      } else if (inStack.has(next)) {
        const idx = stack.indexOf(next);
        if (idx >= 0) {
          const cycle = [...stack.slice(idx), next];
          const canonical = [...cycle.slice(0, -1)].sort().join('|');
          if (!seenKeys.has(canonical)) {
            seenKeys.add(canonical);
            cycles.push(cycle);
          }
        }
      }
    }

    stack.pop();
    inStack.delete(node);
  };

  for (const node of graph.keys()) {
    if (!visited.has(node)) dfs(node);
  }
  return cycles;
}

export interface ScannedFileCache {
  rel: string;
  abs: string;
  ext: string;
  size: number;
  lines: number;
  content: string;
}

export interface RepoScanOutput {
  summary: RepoSummary;
  files: ScannedFileCache[];
}

/**
 * Real filesystem repository intelligence scanner.
 * Confined strictly within `resolvedRoot`. Never reads live `.env` secrets.
 */
export function scanRepository(rootDir: string, scopeSubdirs?: string[]): RepoScanOutput {
  const resolvedRoot = path.resolve(rootDir);
  const rawFiles: Array<{ abs: string; rel: string; size: number }> = [];
  walkFiles(resolvedRoot, resolvedRoot, rawFiles);

  const normalizedScopes = (scopeSubdirs ?? [])
    .map((s) => s.replace(/^\/+|\/+$/g, ''))
    .filter(Boolean);

  const inScope = (rel: string) => {
    if (normalizedScopes.length === 0) return true;
    return normalizedScopes.some((sc) => rel === sc || rel.startsWith(`${sc}/`));
  };

  const langStats = new Map<string, { files: number; lines: number; bytes: number }>();
  const scannedFiles: ScannedFileCache[] = [];
  const byFilename = new Map<string, string[]>();
  const byHash = new Map<string, { bytes: number; paths: string[] }>();

  let totalLines = 0;
  let totalBytes = 0;
  let frontendFiles = 0;
  let backendFiles = 0;
  let testFiles = 0;
  let configFiles = 0;
  let sqliteMigrations = 0;
  let supabaseMigrations = 0;

  for (const rf of rawFiles) {
    if (!inScope(rf.rel)) continue;
    const ext = path.extname(rf.rel).toLowerCase();
    if (!CODE_EXTENSIONS.has(ext)) continue;
    if (isBinaryOrLargeAsset(rf.rel, rf.size)) continue;

    let content = '';
    try {
      content = fs.readFileSync(rf.abs, 'utf8');
    } catch {
      continue;
    }
    const lineCount = content.length === 0 ? 0 : content.split(/\r?\n/).length;
    totalLines += lineCount;
    totalBytes += rf.size;

    const lang = mapExtToLanguage(ext);
    const prev = langStats.get(lang) ?? { files: 0, lines: 0, bytes: 0 };
    prev.files += 1;
    prev.lines += lineCount;
    prev.bytes += rf.size;
    langStats.set(lang, prev);

    if (rf.rel.includes('.test.') || rf.rel.includes('.spec.') || rf.rel.startsWith('src/tests/')) {
      testFiles += 1;
    } else if (rf.rel.startsWith('src/server/') || rf.rel === 'server.ts' || rf.rel.startsWith('api/')) {
      backendFiles += 1;
    } else if (rf.rel.startsWith('src/') || rf.rel === 'index.html') {
      frontendFiles += 1;
    } else if (
      rf.rel.endsWith('.json') ||
      rf.rel.endsWith('.config.ts') ||
      rf.rel.endsWith('.config.js') ||
      rf.rel.endsWith('.yml') ||
      rf.rel.endsWith('.yaml')
    ) {
      configFiles += 1;
    }

    if (rf.rel.startsWith('src/server/db/migrations/') && ext === '.sql') sqliteMigrations += 1;
    if (rf.rel.startsWith('supabase/migrations/') && ext === '.sql') supabaseMigrations += 1;

    scannedFiles.push({
      rel: rf.rel,
      abs: rf.abs,
      ext,
      size: rf.size,
      lines: lineCount,
      content,
    });

    // Duplicate filenames (only source files, skip index.ts / generic config)
    const base = path.basename(rf.rel);
    if (JS_TS_EXTENSIONS.has(ext) && !['index.ts', 'index.tsx', 'types.ts'].includes(base)) {
      const list = byFilename.get(base) ?? [];
      list.push(rf.rel);
      byFilename.set(base, list);
    }

    // Exact duplicate content hash (ignore tiny files < 200 bytes)
    if (rf.size >= 200 && JS_TS_EXTENSIONS.has(ext)) {
      const hash = crypto.createHash('sha256').update(content).digest('hex').slice(0, 12);
      const entry = byHash.get(hash) ?? { bytes: rf.size, paths: [] };
      entry.paths.push(rf.rel);
      byHash.set(hash, entry);
    }
  }

  // Extract API routes, DB tables, import graph, broken imports, used npm packages, env keys
  const apiRoutes: RepoRouteInfo[] = [];
  const dbTables: RepoTableInfo[] = [];
  const rlsEnabledTables = new Set<string>();
  const depGraph = new Map<string, string[]>();
  const brokenImports: Array<{ file: string; specifier: string; line: number }> = [];
  const usedPackages = new Set<string>();
  const referencedEnvKeys = new Set<string>();

  const importRegex = /(?:import\s+(?:[^'"]+?\s+from\s+)?|export\s+(?:[^'"]+?\s+from\s+)?|import\s*\(\s*)['"]([^'"]+)['"]/g;
  const routeRegex = /\b(?:router|app)\.(get|post|put|patch|delete)\s*\(\s*['"]([^'"]+)['"]([^)\n]*)/gi;
  const envRegex = /\b(?:process\.env|import\.meta\.env)\.([A-Z][A-Z0-9_]{1,})\b/g;

  for (const f of scannedFiles) {
    // SQL tables & RLS
    if (f.ext === '.sql') {
      const source: 'sqlite' | 'postgres' = f.rel.startsWith('supabase/') ? 'postgres' : 'sqlite';
      const createTableRe = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?["`]?([a-zA-Z_][a-zA-Z0-9_]*)["`]?/gi;
      let m: RegExpExecArray | null;
      while ((m = createTableRe.exec(f.content)) !== null) {
        dbTables.push({ tableName: m[1], source, file: f.rel });
      }
      const rlsRe = /ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:public\.)?["`]?([a-zA-Z_][a-zA-Z0-9_]*)["`]?\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/gi;
      while ((m = rlsRe.exec(f.content)) !== null) {
        rlsEnabledTables.add(m[1].toLowerCase());
      }
      // Also detect PL/pgSQL FOREACH tbl IN ARRAY ARRAY['t1', 't2', ...] LOOP ... ENABLE ROW LEVEL SECURITY
      const foreachRe = /FOREACH\s+[a-zA-Z_][a-zA-Z0-9_]*\s+IN\s+ARRAY\s+ARRAY\s*\[([\s\S]*?)\]\s*LOOP([\s\S]*?)END\s+LOOP/gi;
      while ((m = foreachRe.exec(f.content)) !== null) {
        if (/ENABLE\s+ROW\s+LEVEL\s+SECURITY/i.test(m[2])) {
          const itemRe = /'([a-zA-Z_][a-zA-Z0-9_]*)'/g;
          let im: RegExpExecArray | null;
          while ((im = itemRe.exec(m[1])) !== null) {
            rlsEnabledTables.add(im[1].toLowerCase());
          }
        }
      }
      // Also detect DO $$ ... FOR tbl IN SELECT ... / unnest(ARRAY[...]) ... ENABLE ROW LEVEL SECURITY
      const unnestRe = /ARRAY\s*\[([\s\S]*?)\][\s\S]{0,400}?ENABLE\s+ROW\s+LEVEL\s+SECURITY/gi;
      while ((m = unnestRe.exec(f.content)) !== null) {
        const itemRe = /'([a-zA-Z_][a-zA-Z0-9_]*)'/g;
        let im: RegExpExecArray | null;
        while ((im = itemRe.exec(m[1])) !== null) {
          rlsEnabledTables.add(im[1].toLowerCase());
        }
      }
      continue;
    }

    if (!JS_TS_EXTENSIONS.has(f.ext)) continue;

    // Extract referenced env keys
    let em: RegExpExecArray | null;
    envRegex.lastIndex = 0;
    while ((em = envRegex.exec(f.content)) !== null) {
      referencedEnvKeys.add(em[1]);
    }

    // Extract Express route definitions in server route files
    if (f.rel.startsWith('src/server/routes/') || f.rel === 'server.ts') {
      const hasRouterLevelAuth = /router\.use\s*\(\s*requireAuth\b/.test(f.content);
      const guardedPrefixes: string[] = [];
      const prefixAuthRe = /router\.use\s*\(\s*['"]([^'"]+)['"]\s*,\s*requireAuth\b/g;
      let pm: RegExpExecArray | null;
      while ((pm = prefixAuthRe.exec(f.content)) !== null) {
        guardedPrefixes.push(pm[1]);
      }
      const lines = f.content.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        routeRegex.lastIndex = 0;
        const rm = routeRegex.exec(lines[i]);
        if (rm) {
          const method = rm[1].toUpperCase();
          const routePath = rm[2];
          const tail = `${rm[3] ?? ''} ${lines[i + 1] ?? ''}`;
          const blockPreview = lines.slice(i, i + 8).join(' ');
          const hasPrefixAuth = guardedPrefixes.some((p) => routePath === p || routePath.startsWith(`${p}/`));
          const hasCronSecretGuard = /CRON_SECRET/.test(blockPreview) && /authorization/i.test(blockPreview);
          const hasAuthGuard = hasRouterLevelAuth || hasPrefixAuth || /\brequireAuth\b/.test(tail) || hasCronSecretGuard;
          apiRoutes.push({
            method,
            path: routePath,
            file: f.rel,
            line: i + 1,
            hasAuthGuard,
          });
        }
      }
    }

    // Extract single-line and multi-line ES imports/exports & dynamic import()
    const edges: string[] = [];
    const strippedComments = f.content
      .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
      .replace(/\/\/[^\n]*/g, '');
    const fullImportRe =
      /(?:(?:^|[;\n])\s*(?:import|export)\s+(?:type\s+)?(?:(?:\*(?:\s+as\s+[A-Za-z_$][\w$]*)?|\{[^}]*\}|[A-Za-z_$][\w$]*(?:\s*,\s*(?:\{[^}]*\}|\*\s+as\s+[A-Za-z_$][\w$]*))?)\s+from\s+)?|import\s*\(\s*)['"]([^'"\n]+)['"]/g;
    let im: RegExpExecArray | null;
    while ((im = fullImportRe.exec(strippedComments)) !== null) {
      const spec = im[1];
      const lineNum = strippedComments.slice(0, im.index).split('\n').length;
      if (spec.startsWith('.')) {
        const resolved = resolveRelativeImport(resolvedRoot, f.rel, spec);
        if (resolved) {
          edges.push(resolved);
        } else if (!spec.endsWith('.png') && !spec.endsWith('.svg') && !spec.endsWith('.jpg') && !spec.endsWith('.webp')) {
          brokenImports.push({ file: f.rel, specifier: spec, line: lineNum });
        }
      } else {
        const bare = extractBarePackageName(spec);
        if (bare && !NODE_BUILTINS.has(bare)) {
          usedPackages.add(bare);
        }
      }
    }
    depGraph.set(f.rel, Array.from(new Set(edges)));
  }

  for (const t of dbTables) {
    if (t.source === 'postgres') {
      t.hasRls = rlsEnabledTables.has(t.tableName.toLowerCase());
    }
  }

  const circularDependencies = detectCircularDependencies(depGraph);

  // Reachability / unused source files (only meaningful on full repo scan)
  const unusedFiles: string[] = [];
  if (normalizedScopes.length === 0) {
    const entryCandidates = [
      'src/main.tsx',
      'src/main.ts',
      'src/App.tsx',
      'server.ts',
      'vite.config.ts',
      'vitest.config.ts',
      'api/index.ts',
    ];
    const reachable = new Set<string>();
    const queue: string[] = [];
    for (const e of entryCandidates) {
      if (depGraph.has(e)) {
        reachable.add(e);
        queue.push(e);
      }
    }
    // Also include test files and their imports so test helpers aren't falsely flagged
    for (const f of scannedFiles) {
      if (f.rel.startsWith('src/tests/') || f.rel.includes('.test.') || f.rel.includes('.spec.') || f.rel.endsWith('.d.ts')) {
        reachable.add(f.rel);
        queue.push(f.rel);
      }
    }
    while (queue.length > 0) {
      const curr = queue.shift()!;
      for (const next of depGraph.get(curr) ?? []) {
        if (!reachable.has(next)) {
          reachable.add(next);
          queue.push(next);
        }
      }
    }
    for (const f of scannedFiles) {
      if (!f.rel.startsWith('src/')) continue;
      if (!JS_TS_EXTENSIONS.has(f.ext)) continue;
      if (f.rel.endsWith('.d.ts')) continue;
      if (!reachable.has(f.rel)) unusedFiles.push(f.rel);
    }
  }

  // Package.json dependency check (only on full repo scan)
  const unusedDependencies: string[] = [];
  const missingDependencies: string[] = [];
  if (normalizedScopes.length === 0) {
    try {
      const pkgRaw = fs.readFileSync(path.join(resolvedRoot, 'package.json'), 'utf8');
      const pkg = JSON.parse(pkgRaw) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
        scripts?: Record<string, string>;
      };
      const deps = Object.keys(pkg.dependencies ?? {});
      const allDeclared = new Set([...deps, ...Object.keys(pkg.devDependencies ?? {})]);
      const scriptsBlob = Object.values(pkg.scripts ?? {}).join(' ');

      const implicitDeps = new Set([
        'react-dom',
        'tailwindcss',
        '@tailwindcss/vite',
        'autoprefixer',
        'postcss',
        'tsx',
        'typescript',
        'vite',
        'vitest',
        '@vitejs/plugin-react',
        'dotenv',
      ]);

      for (const dep of deps) {
        if (implicitDeps.has(dep) || dep.startsWith('@types/')) continue;
        if (!usedPackages.has(dep) && !scriptsBlob.includes(dep)) {
          unusedDependencies.push(dep);
        }
      }
      for (const used of usedPackages) {
        if (!allDeclared.has(used) && !used.startsWith('vite') && used !== 'virtual:pwa-register') {
          missingDependencies.push(used);
        }
      }
    } catch {
      // No package.json
    }
  }

  // Parse .env.example keys (key names ONLY, never values)
  const envExampleKeys: string[] = [];
  try {
    const envExPath = path.join(resolvedRoot, '.env.example');
    if (fs.existsSync(envExPath)) {
      const txt = fs.readFileSync(envExPath, 'utf8');
      for (const line of txt.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eq = trimmed.indexOf('=');
        if (eq > 0) {
          envExampleKeys.push(trimmed.slice(0, eq).trim());
        }
      }
    }
  } catch {
    // ignore
  }
  const envExSet = new Set(envExampleKeys);
  const standardRuntimeEnvs = new Set([
    'NODE_ENV', 'PORT', 'HOST', 'TZ', 'CI', 'DEV', 'PROD', 'MODE', 'BASE_URL', 'SSR',
    'VERCEL', 'VERCEL_URL', 'VERCEL_BRANCH_URL', 'VERCEL_PROJECT_PRODUCTION_URL',
    'UWSAE_IN_TEST', 'APP_URL', 'SHARED_APP_URL',
  ]);
  const undocumentedEnvKeys = Array.from(referencedEnvKeys)
    .filter((k) => !envExSet.has(k) && !standardRuntimeEnvs.has(k))
    .sort();

  const languageBreakdown = Array.from(langStats.entries())
    .map(([language, s]) => ({
      language,
      files: s.files,
      lines: s.lines,
      bytes: s.bytes,
      sharePct: totalLines > 0 ? Number(((s.lines / totalLines) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.lines - a.lines);

  const duplicateFilenames = Array.from(byFilename.entries())
    .filter(([, paths]) => paths.length > 1)
    .map(([name, paths]) => ({ name, paths }));

  const duplicateContentGroups = Array.from(byHash.entries())
    .filter(([, v]) => v.paths.length > 1)
    .map(([hash, v]) => ({ hash, bytes: v.bytes, paths: v.paths }));

  const largestFiles = [...scannedFiles]
    .filter((f) => JS_TS_EXTENSIONS.has(f.ext))
    .sort((a, b) => b.lines - a.lines)
    .slice(0, 12)
    .map((f) => ({ file: f.rel, lines: f.lines, bytes: f.size }));

  let dependencyEdges = 0;
  for (const edges of depGraph.values()) dependencyEdges += edges.length;

  return {
    summary: {
      rootName: path.basename(resolvedRoot),
      scannedAt: new Date().toISOString(),
      scopeSubdir: normalizedScopes.length > 0 ? normalizedScopes.join(', ') : undefined,
      totalFiles: scannedFiles.length,
      totalLines,
      totalBytes,
      languageBreakdown,
      frontendFiles,
      backendFiles,
      testFiles,
      configFiles,
      migrationFiles: { sqlite: sqliteMigrations, supabase: supabaseMigrations },
      apiRoutes,
      dbTables,
      dependencyEdges,
      circularDependencies,
      brokenImports,
      duplicateFilenames,
      duplicateContentGroups,
      unusedFiles: unusedFiles.slice(0, 40),
      unusedDependencies,
      missingDependencies,
      envExampleKeys,
      referencedEnvKeys: Array.from(referencedEnvKeys).sort(),
      undocumentedEnvKeys,
      largestFiles,
    },
    files: scannedFiles,
  };
}

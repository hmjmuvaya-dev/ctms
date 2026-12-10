import fs from 'fs';
import path from 'path';
import { MASTER_AUDIT_CATALOG } from '../../config/masterAuditCatalog';
import { MASTER_PROMPT_52_COUNTS } from '../../config/masterPrompt52Catalog';
import { RBAC_MATRIX } from '../../config/rbac';
import { FORMULA_REGISTRY } from '../../lib/financial-engine/registry';

export interface TableDiffClassification {
  tableName: string;
  presentIn: 'SQLITE_ONLY' | 'POSTGRES_ONLY';
  sourceFile: string;
  classification: 'INTENTIONAL_PLATFORM_DIFF' | 'LEGACY_COMPAT_TABLE' | 'PARITY_GAP';
  rationale: string;
}

export interface SchemaParityReport {
  checkedAt: string;
  sqlite: {
    migrationCount: number;
    latestMigration: string;
    sequenceGaps: string[];
    uniqueTableCount: number;
    indexCount: number;
    triggerCount: number;
    triggers: string[];
  };
  postgres: {
    migrationCount: number;
    latestMigration: string;
    sequenceGaps: string[];
    uniqueTableCount: number;
    indexCount: number;
    triggerCount: number;
    triggers: string[];
    rlsEnabledTableCount: number;
    rlsPolicyCount: number;
    rlsCoveragePct: number;
    missingRlsTables: string[];
  };
  parity: {
    sharedTableCount: number;
    coreParityPct: number;
    sqliteOnlyCount: number;
    postgresOnlyCount: number;
    unexplainedGapCount: number;
    status: 'ALIGNED_WITH_INTENTIONAL_DIFFS' | 'GAPS_DETECTED';
    differences: TableDiffClassification[];
  };
}

export interface AuthoritativeSystemMetadata {
  generatedAt: string;
  packageName: string;
  packageVersion: string;
  tsFileCount: number;
  totalLoc: number;
  routeFileCount: number;
  endpointCount: number;
  serviceFileCount: number;
  featureDirectoryCount: number;
  formulaCount: number;
  rbacRoleCount: number;
  testSuiteCount: number;
  sqliteMigrationCount: number;
  supabaseMigrationCount: number;
  masterAuditCatalog: {
    phases: number;
    modules: number;
    submodules: number;
  };
  masterPrompt52Catalog: typeof MASTER_PROMPT_52_COUNTS;
}

const SQLITE_INTENTIONAL_DIFFS: Record<string, { classification: TableDiffClassification['classification']; rationale: string }> = {
  schema_migrations: {
    classification: 'INTENTIONAL_PLATFORM_DIFF',
    rationale: 'Local SQLite migration tracker; Supabase uses managed supabase_migrations.schema_migrations.',
  },
  users: {
    classification: 'INTENTIONAL_PLATFORM_DIFF',
    rationale: 'Local SQLite credential store; Supabase Cloud delegates identity to auth.users + public.profiles.',
  },
  user_sessions: {
    classification: 'INTENTIONAL_PLATFORM_DIFF',
    rationale: 'Local SQLite opaque session store; Supabase Cloud manages JWT sessions via GoTrue Auth.',
  },
  password_reset_tokens: {
    classification: 'INTENTIONAL_PLATFORM_DIFF',
    rationale: 'Local SQLite reset flow; Supabase Cloud manages password recovery tokens inside auth schema.',
  },
  ai_analysis_logs: {
    classification: 'LEGACY_COMPAT_TABLE',
    rationale: 'Phase 1 SQLite analyst log kept for backward compatibility; superseded by ai_recommendations & ai_copilot_queries.',
  },
  ar_ap_items: {
    classification: 'LEGACY_COMPAT_TABLE',
    rationale: 'Phase 1 unified AR/AP summary ledger preserved for compatibility alongside normalized customer_invoices & vendor_invoices.',
  },
  assumptions: {
    classification: 'LEGACY_COMPAT_TABLE',
    rationale: 'Phase 1 scenario assumption table kept alongside normalized forecast_assumptions & scenario_assumptions.',
  },
  budgets: {
    classification: 'LEGACY_COMPAT_TABLE',
    rationale: 'Phase 1 flat budget ledger preserved alongside budget_models, budget_versions & budget_lines.',
  },
  cash_transactions_v2: {
    classification: 'LEGACY_COMPAT_TABLE',
    rationale: 'Transitional SQLite schema upgrade table retained safely without destructive drop.',
  },
  financial_statement_inputs: {
    classification: 'LEGACY_COMPAT_TABLE',
    rationale: 'Compact statement input store for instant 16-ratio calculations in local runtime.',
  },
  forecast_snapshots: {
    classification: 'LEGACY_COMPAT_TABLE',
    rationale: 'Phase 1 snapshot cache retained alongside forecast_versions & forecast_periods.',
  },
  macro_intelligence_items: {
    classification: 'LEGACY_COMPAT_TABLE',
    rationale: 'Phase 1 macro feed summary table alongside macro_indicators & macro_observations.',
  },
  scenarios: {
    classification: 'LEGACY_COMPAT_TABLE',
    rationale: 'Phase 1 scenario header preserved alongside scenario_definitions & scenario_runs.',
  },
  system_settings: {
    classification: 'LEGACY_COMPAT_TABLE',
    rationale: 'Local runtime key-value flags; cloud parity uses tenant_settings & security_policies.',
  },
};

const POSTGRES_INTENTIONAL_DIFFS: Record<string, { classification: TableDiffClassification['classification']; rationale: string }> = {
  profiles: {
    classification: 'INTENTIONAL_PLATFORM_DIFF',
    rationale: 'Supabase auth.users companion profile table; mapped to local SQLite users table.',
  },
  tenant_memberships: {
    classification: 'INTENTIONAL_PLATFORM_DIFF',
    rationale: 'Supabase RLS tenant membership relation; mapped to SQLite memberships table.',
  },
  user_company_assignments: {
    classification: 'INTENTIONAL_PLATFORM_DIFF',
    rationale: 'Supabase RLS company assignment mapping; mapped to SQLite memberships scope.',
  },
  chart_of_accounts_placeholder: {
    classification: 'LEGACY_COMPAT_TABLE',
    rationale: 'Early Phase 1 Supabase bootstrap stub superseded by full chart_of_accounts table.',
  },
};

function findSequenceGaps(files: string[]): string[] {
  const nums = files
    .map((f) => {
      const m = f.match(/^(\d{4})_/);
      return m ? Number(m[1]) : null;
    })
    .filter((n): n is number => n !== null)
    .sort((a, b) => a - b);

  const gaps: string[] = [];
  for (let i = 1; i < nums.length; i++) {
    if (nums[i] !== nums[i - 1] + 1) {
      for (let missing = nums[i - 1] + 1; missing < nums[i]; missing++) {
        gaps.push(String(missing).padStart(4, '0'));
      }
    }
  }
  return gaps;
}

export function runSchemaParityCheck(rootDir: string = process.cwd()): SchemaParityReport {
  const sqliteDir = path.resolve(rootDir, 'src', 'server', 'db', 'migrations');
  const pgDir = path.resolve(rootDir, 'supabase', 'migrations');

  const sqliteFiles = fs.existsSync(sqliteDir)
    ? fs.readdirSync(sqliteDir).filter((f) => f.endsWith('.sql')).sort()
    : [];
  const pgFiles = fs.existsSync(pgDir)
    ? fs.readdirSync(pgDir).filter((f) => f.endsWith('.sql')).sort()
    : [];

  const sqliteTableSource = new Map<string, string>();
  let sqliteIndexCount = 0;
  const sqliteTriggers: string[] = [];

  for (const file of sqliteFiles) {
    const sql = fs.readFileSync(path.join(sqliteDir, file), 'utf8');
    for (const m of sql.matchAll(/CREATE TABLE(?:\s+IF NOT EXISTS)?\s+([a-zA-Z0-9_]+)/gi)) {
      const name = m[1].toLowerCase();
      if (!sqliteTableSource.has(name)) sqliteTableSource.set(name, file);
    }
    sqliteIndexCount += (sql.match(/CREATE(?:\s+UNIQUE)?\s+INDEX/gi) || []).length;
    for (const m of sql.matchAll(/CREATE TRIGGER(?:\s+IF NOT EXISTS)?\s+([a-zA-Z0-9_]+)/gi)) {
      sqliteTriggers.push(m[1]);
    }
  }

  const pgTableSource = new Map<string, string>();
  const pgRlsEnabled = new Set<string>();
  let pgIndexCount = 0;
  let pgPolicyCount = 0;
  const pgTriggers: string[] = [];

  for (const file of pgFiles) {
    const sql = fs.readFileSync(path.join(pgDir, file), 'utf8');
    for (const m of sql.matchAll(/CREATE TABLE(?:\s+IF NOT EXISTS)?\s+(?:public\.)?([a-zA-Z0-9_]+)/gi)) {
      const name = m[1].toLowerCase();
      if (!pgTableSource.has(name)) pgTableSource.set(name, file);
    }
    for (const m of sql.matchAll(/ALTER TABLE(?:\s+IF EXISTS)?\s+(?:public\.)?([a-zA-Z0-9_]+)\s+ENABLE ROW LEVEL SECURITY/gi)) {
      pgRlsEnabled.add(m[1].toLowerCase());
    }
    // Also detect PL/pgSQL DO $$ ... FOREACH ... EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', ...)
    for (const blockMatch of sql.matchAll(/DO\s+\$\$([\s\S]*?)END\s+\$\$;/gi)) {
      const block = blockMatch[1];
      if (!/ENABLE\s+ROW\s+LEVEL\s+SECURITY/i.test(block)) continue;
      // Declared array variables: var_name TEXT[] := ARRAY['a','b',...];
      const arrayVars = new Map<string, string[]>();
      for (const av of block.matchAll(/([a-zA-Z0-9_]+)\s+TEXT\[\]\s*:=\s*ARRAY\s*\[([\s\S]*?)\]/gi)) {
        const items = [...av[2].matchAll(/'([a-zA-Z0-9_]+)'/g)].map((x) => x[1].toLowerCase());
        arrayVars.set(av[1].toLowerCase(), items);
      }
      // Inline FOREACH x IN ARRAY ARRAY['a','b',...]
      for (const feInline of block.matchAll(/FOREACH\s+[a-zA-Z0-9_]+\s+IN\s+ARRAY\s+ARRAY\s*\[([\s\S]*?)\]\s+LOOP/gi)) {
        for (const q of feInline[1].matchAll(/'([a-zA-Z0-9_]+)'/g)) {
          pgRlsEnabled.add(q[1].toLowerCase());
        }
      }
      // Variable FOREACH x IN ARRAY var_name
      for (const feVar of block.matchAll(/FOREACH\s+[a-zA-Z0-9_]+\s+IN\s+ARRAY\s+([a-zA-Z0-9_]+)\s+LOOP/gi)) {
        const vName = feVar[1].toLowerCase();
        if (vName === 'array') continue;
        const items = arrayVars.get(vName) ?? [];
        for (const t of items) pgRlsEnabled.add(t);
      }
    }
    pgIndexCount += (sql.match(/CREATE(?:\s+UNIQUE)?\s+INDEX/gi) || []).length;
    pgPolicyCount += (sql.match(/CREATE POLICY/gi) || []).length;
    for (const m of sql.matchAll(/CREATE(?:\s+OR REPLACE)?\s+TRIGGER\s+([a-zA-Z0-9_]+)/gi)) {
      pgTriggers.push(m[1]);
    }
  }

  const allPgTables = [...pgTableSource.keys()].sort();
  const missingRlsTables = allPgTables.filter((t) => !pgRlsEnabled.has(t));
  const rlsCoveragePct =
    allPgTables.length === 0
      ? 100
      : Number((((allPgTables.length - missingRlsTables.length) / allPgTables.length) * 100).toFixed(2));

  const sharedTables = [...sqliteTableSource.keys()].filter((t) => pgTableSource.has(t));
  const differences: TableDiffClassification[] = [];

  for (const [tableName, sourceFile] of [...sqliteTableSource.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (!pgTableSource.has(tableName)) {
      const known = SQLITE_INTENTIONAL_DIFFS[tableName];
      differences.push({
        tableName,
        presentIn: 'SQLITE_ONLY',
        sourceFile,
        classification: known ? known.classification : 'PARITY_GAP',
        rationale: known
          ? known.rationale
          : 'Table exists in SQLite migration but has no matching Supabase PostgreSQL migration.',
      });
    }
  }

  for (const [tableName, sourceFile] of [...pgTableSource.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (!sqliteTableSource.has(tableName)) {
      const known = POSTGRES_INTENTIONAL_DIFFS[tableName];
      differences.push({
        tableName,
        presentIn: 'POSTGRES_ONLY',
        sourceFile,
        classification: known ? known.classification : 'PARITY_GAP',
        rationale: known
          ? known.rationale
          : 'Table exists in Supabase PostgreSQL migration but has no matching SQLite migration.',
      });
    }
  }

  const unexplainedGapCount = differences.filter((d) => d.classification === 'PARITY_GAP').length;
  const totalNonIntentional = sharedTables.length + unexplainedGapCount;
  const coreParityPct =
    totalNonIntentional === 0 ? 100 : Number(((sharedTables.length / totalNonIntentional) * 100).toFixed(2));

  return {
    checkedAt: new Date().toISOString(),
    sqlite: {
      migrationCount: sqliteFiles.length,
      latestMigration: sqliteFiles[sqliteFiles.length - 1] ?? 'none',
      sequenceGaps: findSequenceGaps(sqliteFiles),
      uniqueTableCount: sqliteTableSource.size,
      indexCount: sqliteIndexCount,
      triggerCount: sqliteTriggers.length,
      triggers: sqliteTriggers,
    },
    postgres: {
      migrationCount: pgFiles.length,
      latestMigration: pgFiles[pgFiles.length - 1] ?? 'none',
      sequenceGaps: findSequenceGaps(pgFiles),
      uniqueTableCount: pgTableSource.size,
      indexCount: pgIndexCount,
      triggerCount: pgTriggers.length,
      triggers: pgTriggers,
      rlsEnabledTableCount: allPgTables.length - missingRlsTables.length,
      rlsPolicyCount: pgPolicyCount,
      rlsCoveragePct,
      missingRlsTables,
    },
    parity: {
      sharedTableCount: sharedTables.length,
      coreParityPct,
      sqliteOnlyCount: differences.filter((d) => d.presentIn === 'SQLITE_ONLY').length,
      postgresOnlyCount: differences.filter((d) => d.presentIn === 'POSTGRES_ONLY').length,
      unexplainedGapCount,
      status: unexplainedGapCount === 0 && missingRlsTables.length === 0 ? 'ALIGNED_WITH_INTENTIONAL_DIFFS' : 'GAPS_DETECTED',
      differences,
    },
  };
}

function walkTypeScriptFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const res: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      res.push(...walkTypeScriptFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      res.push(full);
    }
  }
  return res;
}

export function collectAuthoritativeSystemMetadata(rootDir: string = process.cwd()): AuthoritativeSystemMetadata {
  const pkgPath = path.resolve(rootDir, 'package.json');
  const pkg = fs.existsSync(pkgPath)
    ? (JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { name?: string; version?: string })
    : { name: 'ctms-enterprise', version: '0.0.0' };

  const tsFiles = walkTypeScriptFiles(path.resolve(rootDir, 'src'));
  const totalLoc = tsFiles.reduce((acc, f) => acc + fs.readFileSync(f, 'utf8').split('\n').length, 0);

  const routesDir = path.resolve(rootDir, 'src', 'server', 'routes');
  const routeFiles = fs.existsSync(routesDir)
    ? fs.readdirSync(routesDir).filter((f) => f.endsWith('.ts')).sort()
    : [];
  let endpointCount = 0;
  for (const rf of routeFiles) {
    const content = fs.readFileSync(path.join(routesDir, rf), 'utf8');
    const matches = content.match(/router\.(get|post|put|patch|delete)\(\s*['"`][^'"`]+['"`]/g);
    endpointCount += matches ? matches.length : 0;
  }

  const servicesDir = path.resolve(rootDir, 'src', 'server', 'services');
  const serviceFileCount = fs.existsSync(servicesDir)
    ? fs.readdirSync(servicesDir).filter((f) => f.endsWith('.ts')).length
    : 0;

  const featuresDir = path.resolve(rootDir, 'src', 'features');
  const featureDirectoryCount = fs.existsSync(featuresDir)
    ? fs.readdirSync(featuresDir, { withFileTypes: true }).filter((d) => d.isDirectory()).length
    : 0;

  const testsDir = path.resolve(rootDir, 'src', 'tests');
  const testSuiteCount = fs.existsSync(testsDir)
    ? fs.readdirSync(testsDir).filter((f) => f.endsWith('.test.ts')).length
    : 0;

  const sqliteDir = path.resolve(rootDir, 'src', 'server', 'db', 'migrations');
  const sqliteMigrationCount = fs.existsSync(sqliteDir)
    ? fs.readdirSync(sqliteDir).filter((f) => f.endsWith('.sql')).length
    : 0;

  const supaDir = path.resolve(rootDir, 'supabase', 'migrations');
  const supabaseMigrationCount = fs.existsSync(supaDir)
    ? fs.readdirSync(supaDir).filter((f) => f.endsWith('.sql')).length
    : 0;

  const auditPhases = MASTER_AUDIT_CATALOG.length;
  const auditModules = MASTER_AUDIT_CATALOG.reduce((a, p) => a + p.modules.length, 0);
  const auditSubmodules = MASTER_AUDIT_CATALOG.reduce(
    (a, p) => a + p.modules.reduce((b, m) => b + m.submodules.length, 0),
    0
  );

  return {
    generatedAt: new Date().toISOString(),
    packageName: pkg.name ?? 'ctms-enterprise',
    packageVersion: pkg.version ?? '0.0.0',
    tsFileCount: tsFiles.length,
    totalLoc,
    routeFileCount: routeFiles.length,
    endpointCount,
    serviceFileCount,
    featureDirectoryCount,
    formulaCount: FORMULA_REGISTRY.length,
    rbacRoleCount: Object.keys(RBAC_MATRIX).length,
    testSuiteCount,
    sqliteMigrationCount,
    supabaseMigrationCount,
    masterAuditCatalog: {
      phases: auditPhases,
      modules: auditModules,
      submodules: auditSubmodules,
    },
    masterPrompt52Catalog: MASTER_PROMPT_52_COUNTS,
  };
}

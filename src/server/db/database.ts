import { DatabaseSync } from 'node:sqlite';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

let dbInstance: DatabaseSync | null = null;

function isDirectoryWritable(dirPath: string): boolean {
  try {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
    fs.accessSync(dirPath, fs.constants.W_OK | fs.constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

function isFileWritable(filePath: string): boolean {
  try {
    const parent = path.dirname(path.resolve(filePath));
    if (!isDirectoryWritable(parent)) return false;
    if (fs.existsSync(filePath)) {
      fs.accessSync(filePath, fs.constants.W_OK | fs.constants.R_OK);
      // Also verify WAL/SHM sidecars if present
      for (const suffix of ['-wal', '-shm']) {
        const sidecar = `${filePath}${suffix}`;
        if (fs.existsSync(sidecar)) {
          fs.accessSync(sidecar, fs.constants.W_OK | fs.constants.R_OK);
        }
      }
    }
    return true;
  } catch {
    return false;
  }
}

function isReadOnlyError(err: unknown): boolean {
  const code = (err as { code?: string; errcode?: number })?.code;
  const errcode = (err as { errcode?: number })?.errcode;
  const msg = String((err as { message?: string })?.message ?? '').toLowerCase();
  return (
    code === 'EACCES' ||
    code === 'EROFS' ||
    errcode === 8 || // SQLITE_READONLY
    errcode === 1544 || // SQLITE_READONLY_CANTINIT / WAL readonly
    msg.includes('readonly') ||
    msg.includes('permission denied')
  );
}

function isCorruptionError(err: unknown): boolean {
  const errcode = (err as { errcode?: number })?.errcode;
  const msg = String((err as { message?: string })?.message ?? '').toLowerCase();
  return (
    errcode === 11 || // SQLITE_CORRUPT
    errcode === 26 || // SQLITE_NOTADB
    msg.includes('malformed') ||
    msg.includes('not a database') ||
    msg.includes('file is encrypted') ||
    msg.includes('corrupt')
  );
}

function removeWalSidecars(dbPath: string): boolean {
  let removed = false;
  for (const suffix of ['-wal', '-shm']) {
    const sidecar = `${dbPath}${suffix}`;
    if (fs.existsSync(sidecar)) {
      try {
        fs.unlinkSync(sidecar);
        removed = true;
      } catch {
        // Ignore if sidecar cannot be deleted
      }
    }
  }
  return removed;
}

function quarantineCorruptDatabase(dbPath: string): boolean {
  const stamp = Date.now();
  removeWalSidecars(dbPath);
  if (!fs.existsSync(dbPath)) return true;
  try {
    fs.renameSync(dbPath, `${dbPath}.corrupt-${stamp}`);
    return true;
  } catch {
    try {
      fs.unlinkSync(dbPath);
      return true;
    } catch {
      return false;
    }
  }
}

function resolveFallbackDbPath(
  sourcePath?: string,
  options: { includeWal?: boolean; forceFresh?: boolean } = {}
): string {
  const uid = typeof process.getuid === 'function' ? String(process.getuid()) : 'user';
  const fallbackDir = path.join(os.tmpdir(), `ctms-data-${uid}`);
  if (!fs.existsSync(fallbackDir)) {
    fs.mkdirSync(fallbackDir, { recursive: true });
  }
  const fallbackFile = path.join(fallbackDir, 'ctms.db');
  if (options.forceFresh) {
    removeWalSidecars(fallbackFile);
    if (fs.existsSync(fallbackFile)) {
      try {
        fs.unlinkSync(fallbackFile);
      } catch {
        // Ignore if cannot unlink
      }
    }
  }
  if (!fs.existsSync(fallbackFile) && sourcePath && sourcePath !== ':memory:' && fs.existsSync(sourcePath)) {
    try {
      fs.copyFileSync(sourcePath, fallbackFile);
      if (options.includeWal !== false) {
        const wal = `${sourcePath}-wal`;
        if (fs.existsSync(wal)) {
          fs.copyFileSync(wal, `${fallbackFile}-wal`);
        }
      }
    } catch {
      // If copy fails, initDatabase will bootstrap a clean database via migrations
    }
  }
  return fallbackFile;
}

export function getDbPath(): string {
  const envDbPath = process.env.CTMS_DB_PATH?.trim();
  if (envDbPath) {
    if (envDbPath !== ':memory:') {
      if (!isFileWritable(envDbPath)) {
        return resolveFallbackDbPath(envDbPath);
      }
    }
    return envDbPath;
  }
  if (process.env.VERCEL === '1') {
    return resolveFallbackDbPath();
  }
  const defaultPath = path.resolve(process.cwd(), 'data', 'ctms.db');
  if (!isFileWritable(defaultPath)) {
    return resolveFallbackDbPath(defaultPath);
  }
  return defaultPath;
}

function resolveMigrationsDir(): string {
  const candidates = [
    path.resolve(process.cwd(), 'src/server/db/migrations'),
    path.resolve(import.meta.dirname, 'migrations'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  throw new Error(`Direktori migrasi database tidak ditemukan: ${candidates.join(', ')}`);
}

function openAndMigrate(targetPath: string, verifyIntegrity = false): DatabaseSync {
  const db = new DatabaseSync(targetPath);
  try {
    if (verifyIntegrity && targetPath !== ':memory:') {
      const check = db.prepare('PRAGMA quick_check;').get() as { quick_check?: string } | undefined;
      if (!check || check.quick_check !== 'ok') {
        const err = new Error(`database disk image is malformed (${check?.quick_check ?? 'unknown'})`) as Error & {
          errcode?: number;
        };
        err.errcode = 11;
        throw err;
      }
    }

    db.exec('PRAGMA foreign_keys = ON;');
    try {
      db.exec('PRAGMA journal_mode = WAL;');
    } catch {
      // Fallback cleanly if filesystem or :memory: does not support WAL
    }

    const migrationsDir = resolveMigrationsDir();
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    // Ensure schema_migrations table exists before checking
    db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);

    for (const file of files) {
      const existing = db
        .prepare('SELECT version FROM schema_migrations WHERE version = ?')
        .get(file) as { version: string } | undefined;

      if (!existing) {
        const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');
        db.exec(sql);
        db.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run(file);
      }
    }

    return db;
  } catch (err) {
    try {
      db.close();
    } catch {
      // Ignore close error during failure cleanup
    }
    throw err;
  }
}

function recoverCorruptDatabase(targetPath: string): DatabaseSync {
  // Step 1: Drop corrupt/mismatched WAL sidecars first to preserve all committed data in the main DB
  if (removeWalSidecars(targetPath)) {
    try {
      const recovered = openAndMigrate(targetPath, true);
      console.warn(`CTMS SQLite recovered "${targetPath}" by discarding corrupt WAL sidecar files.`);
      return recovered;
    } catch (sidecarRetryErr) {
      if (!isCorruptionError(sidecarRetryErr) && !isReadOnlyError(sidecarRetryErr)) {
        throw sidecarRetryErr;
      }
    }
  }

  // Step 2: Quarantine the corrupted DB file and re-initialize cleanly (seeding from default DB if valid)
  if (quarantineCorruptDatabase(targetPath)) {
    const defaultPath = path.resolve(process.cwd(), 'data', 'ctms.db');
    if (path.resolve(targetPath) !== defaultPath && fs.existsSync(defaultPath)) {
      try {
        fs.copyFileSync(defaultPath, targetPath);
      } catch {
        // Proceed with clean migration bootstrap
      }
    }
    try {
      const rebuilt = openAndMigrate(targetPath, true);
      console.warn(`CTMS SQLite quarantined corrupt database and re-initialized "${targetPath}".`);
      return rebuilt;
    } catch {
      quarantineCorruptDatabase(targetPath);
      try {
        return openAndMigrate(targetPath);
      } catch {
        // Fall through to tmpdir fallback
      }
    }
  }

  // Step 3: Last-resort writable fallback in os.tmpdir()
  const defaultPath = path.resolve(process.cwd(), 'data', 'ctms.db');
  const fallbackWithSeed = resolveFallbackDbPath(
    fs.existsSync(defaultPath) ? defaultPath : undefined,
    { includeWal: false, forceFresh: true }
  );
  try {
    console.warn(`CTMS SQLite using fallback database "${fallbackWithSeed}" after corruption recovery.`);
    return openAndMigrate(fallbackWithSeed, true);
  } catch {
    const freshFallback = resolveFallbackDbPath(undefined, { forceFresh: true });
    return openAndMigrate(freshFallback);
  }
}

export function initDatabase(customPath?: string): DatabaseSync {
  if (dbInstance && !customPath) return dbInstance;

  const targetPath = customPath ?? getDbPath();
  let db: DatabaseSync;
  try {
    db = openAndMigrate(targetPath);
  } catch (err) {
    if (!customPath && targetPath !== ':memory:') {
      if (isCorruptionError(err)) {
        db = recoverCorruptDatabase(targetPath);
      } else if (isReadOnlyError(err)) {
        const fallbackPath = resolveFallbackDbPath(targetPath);
        console.warn(`CTMS SQLite path "${targetPath}" is not writable; using fallback "${fallbackPath}".`);
        try {
          db = openAndMigrate(fallbackPath);
        } catch (fallbackErr) {
          if (isCorruptionError(fallbackErr)) {
            db = recoverCorruptDatabase(fallbackPath);
          } else {
            throw fallbackErr;
          }
        }
      } else {
        throw err;
      }
    } else {
      throw err;
    }
  }

  if (!customPath) {
    dbInstance = db;
  }
  return db;
}

export function getDb(): DatabaseSync {
  if (!dbInstance) {
    return initDatabase();
  }
  return dbInstance;
}

export function closeDbForTesting(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

export interface AuditInput {
  tenantId: string;
  companyId?: string | null;
  actorId: string;
  actorEmail: string;
  action: string;
  entity: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  ipAddress?: string;
  correlationId: string;
}

const SENSITIVE_AUDIT_KEYS = new Set([
  'password',
  'passwordHash',
  'password_hash',
  'pin',
  'pinHash',
  'pin_hash',
  'currentPin',
  'newPin',
  'token',
  'tokenHash',
  'secret',
  'apiKey',
  'serviceRoleKey',
  'accountNumberEncrypted',
  'bankAccountEncrypted',
  'bank_account_encrypted',
  'passcode',
]);

function sanitizeAuditValue(val: unknown, depth = 0): unknown {
  if (depth > 4 || val === null || val === undefined) return val;
  if (Array.isArray(val)) return val.slice(0, 50).map((item) => sanitizeAuditValue(item, depth + 1));
  if (typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      out[k] = SENSITIVE_AUDIT_KEYS.has(k) ? '[REDACTED]' : sanitizeAuditValue(v, depth + 1);
    }
    return out;
  }
  if (typeof val === 'string' && val.length > 2000) {
    return `${val.slice(0, 2000)}…`;
  }
  return val;
}

export function recordAuditLog(db: DatabaseSync, input: AuditInput): void {
  const safeBefore = input.before !== undefined ? JSON.stringify(sanitizeAuditValue(input.before)) : null;
  const safeAfter = input.after !== undefined ? JSON.stringify(sanitizeAuditValue(input.after)) : null;

  db.prepare(
    `INSERT INTO audit_logs (id, tenant_id, company_id, actor_id, actor_email, action, entity, entity_id, before_json, after_json, ip_address, correlation_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    input.tenantId,
    input.companyId ?? null,
    input.actorId,
    input.actorEmail,
    input.action,
    input.entity,
    input.entityId,
    safeBefore,
    safeAfter,
    input.ipAddress ?? '',
    input.correlationId ?? ''
  );
}

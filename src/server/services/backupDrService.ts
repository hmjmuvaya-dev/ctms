import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';

export interface DrPolicyRecord {
  tenantId: string;
  targetRpoMinutes: number;
  targetRtoMs: number;
  retentionCount: number;
  autoVerifyEnabled: boolean;
  updatedAt: string;
}

export function getBackupBaseDir(): string {
  if (process.env.CTMS_BACKUP_DIR && process.env.CTMS_BACKUP_DIR.trim().length > 0) {
    return path.resolve(process.env.CTMS_BACKUP_DIR);
  }
  if (process.env.VERCEL === '1') {
    return path.join(os.tmpdir(), 'ctms-backups');
  }
  return path.resolve(process.cwd(), 'data', 'backups');
}

function resolveConfinedBackupPath(fileName: string): { baseDir: string; resolvedPath: string } {
  const baseDir = getBackupBaseDir();
  if (!fs.existsSync(baseDir)) {
    fs.mkdirSync(baseDir, { recursive: true });
  }
  const safeBaseName = path.basename(fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
  const resolvedPath = path.resolve(baseDir, safeBaseName);
  if (!resolvedPath.startsWith(baseDir + path.sep)) {
    throw new Error('Akses jalur file backup ditolak (path traversal guard).');
  }
  return { baseDir, resolvedPath };
}

export function getOrInitDrPolicy(db: DatabaseSync, tenantId: string): DrPolicyRecord {
  let row = db.prepare(`SELECT * FROM dr_policies WHERE tenant_id = ?`).get(tenantId) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    db.prepare(
      `INSERT OR IGNORE INTO dr_policies (tenant_id, target_rpo_minutes, target_rto_ms, retention_count, auto_verify_enabled)
       VALUES (?, 60, 30000, 10, 1)`
    ).run(tenantId);
    row = db.prepare(`SELECT * FROM dr_policies WHERE tenant_id = ?`).get(tenantId) as Record<string, unknown>;
  }
  return {
    tenantId: String(row.tenant_id),
    targetRpoMinutes: Number(row.target_rpo_minutes ?? 60),
    targetRtoMs: Number(row.target_rto_ms ?? 30000),
    retentionCount: Number(row.retention_count ?? 10),
    autoVerifyEnabled: Number(row.auto_verify_enabled ?? 1) === 1,
    updatedAt: String(row.updated_at || ''),
  };
}

export function updateDrPolicy(params: {
  db: DatabaseSync;
  tenantId: string;
  actorId: string;
  targetRpoMinutes: number;
  targetRtoMs: number;
  retentionCount: number;
  autoVerifyEnabled: boolean;
}): DrPolicyRecord {
  getOrInitDrPolicy(params.db, params.tenantId);
  params.db
    .prepare(
      `UPDATE dr_policies
       SET target_rpo_minutes = ?, target_rto_ms = ?, retention_count = ?, auto_verify_enabled = ?, updated_by = ?, updated_at = datetime('now')
       WHERE tenant_id = ?`
    )
    .run(
      params.targetRpoMinutes,
      params.targetRtoMs,
      params.retentionCount,
      params.autoVerifyEnabled ? 1 : 0,
      params.actorId,
      params.tenantId
    );
  return getOrInitDrPolicy(params.db, params.tenantId);
}

function collectCoreTableCounts(db: DatabaseSync): Record<string, number> {
  const tables = [
    'tenants',
    'companies',
    'bank_accounts',
    'cash_transactions',
    'treasury_instruments',
    'customer_invoices',
    'vendor_invoices',
    'bank_transactions',
    'audit_logs',
    'external_connectors',
  ];
  const counts: Record<string, number> = {};
  for (const t of tables) {
    const exists = db
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`)
      .get(t) as { name?: string } | undefined;
    if (!exists?.name) continue;
    const r = db.prepare(`SELECT COUNT(*) as cnt FROM ${t}`).get() as { cnt: number };
    counts[t] = Number(r.cnt ?? 0);
  }
  return counts;
}

export function createDatabaseBackup(params: {
  db: DatabaseSync;
  tenantId: string;
  actorId: string;
  verifyNow?: boolean;
}) {
  const policy = getOrInitDrPolicy(params.db, params.tenantId);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `ctms-snapshot-${params.tenantId.slice(0, 8)}-${stamp}-${crypto.randomBytes(3).toString('hex')}.db`;
  const { baseDir, resolvedPath } = resolveConfinedBackupPath(fileName);

  // Use SQLite VACUUM INTO for atomic consistent online snapshot without blocking active reads/writes
  const escapedSqlPath = resolvedPath.replace(/'/g, "''");
  params.db.exec(`VACUUM INTO '${escapedSqlPath}';`);

  const buf = fs.readFileSync(resolvedPath);
  const sizeBytes = buf.byteLength;
  const sha256Hash = crypto.createHash('sha256').update(buf).digest('hex');
  const tableCounts = collectCoreTableCounts(params.db);
  const runtimeMode = process.env.VERCEL === '1' ? 'vercel_ephemeral_sqlite' : 'node_sqlite_wal';
  const id = crypto.randomUUID();

  params.db
    .prepare(
      `INSERT INTO backup_snapshots (id, tenant_id, file_name, storage_path, size_bytes, sha256_hash, table_counts_json, runtime_mode, status, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'CREATED', ?)`
    )
    .run(
      id,
      params.tenantId,
      fileName,
      resolvedPath,
      sizeBytes,
      sha256Hash,
      JSON.stringify(tableCounts),
      runtimeMode,
      params.actorId
    );

  // Enforce retention count inside confined backup directory
  const snapshots = params.db
    .prepare(`SELECT id, file_name, storage_path FROM backup_snapshots WHERE tenant_id = ? AND status != 'ARCHIVED' ORDER BY created_at DESC`)
    .all(params.tenantId) as Array<{ id: string; file_name: string; storage_path: string }>;

  if (snapshots.length > policy.retentionCount) {
    const excess = snapshots.slice(policy.retentionCount);
    for (const old of excess) {
      try {
        const candidate = path.resolve(baseDir, path.basename(old.file_name));
        if (candidate.startsWith(baseDir + path.sep) && fs.existsSync(candidate)) {
          fs.unlinkSync(candidate);
        }
      } catch {
        // Best-effort file cleanup
      }
      params.db.prepare(`UPDATE backup_snapshots SET status = 'ARCHIVED' WHERE id = ?`).run(old.id);
    }
  }

  let drill: ReturnType<typeof verifyBackupRestoreDrill> | null = null;
  if (params.verifyNow ?? policy.autoVerifyEnabled) {
    drill = verifyBackupRestoreDrill({
      db: params.db,
      tenantId: params.tenantId,
      backupId: id,
      actorId: params.actorId,
    });
  }

  const latestSnap = params.db.prepare(`SELECT * FROM backup_snapshots WHERE id = ?`).get(id) as Record<string, unknown>;
  return { snapshot: latestSnap, drill };
}

export function verifyBackupRestoreDrill(params: {
  db: DatabaseSync;
  tenantId: string;
  backupId: string;
  actorId: string;
}) {
  const snap = params.db
    .prepare(`SELECT * FROM backup_snapshots WHERE id = ? AND tenant_id = ?`)
    .get(params.backupId, params.tenantId) as Record<string, unknown> | undefined;
  if (!snap) throw new Error('Snapshot backup tidak ditemukan.');

  const policy = getOrInitDrPolicy(params.db, params.tenantId);
  const { resolvedPath } = resolveConfinedBackupPath(String(snap.file_name));
  if (!fs.existsSync(resolvedPath)) {
    throw new Error('File snapshot backup tidak lagi tersedia pada direktori penyimpanan.');
  }

  const tmpRestorePath = path.join(os.tmpdir(), `ctms-restore-drill-${crypto.randomUUID()}.db`);
  const startNs = process.hrtime.bigint();
  let integrityStatus: 'PASSED' | 'FAILED' = 'FAILED';
  let verifiedTables = 0;
  let verifiedRows = 0;
  let notes = '';

  let restoreDb: DatabaseSync | null = null;
  try {
    const fileBuf = fs.readFileSync(resolvedPath);
    const actualSha = crypto.createHash('sha256').update(fileBuf).digest('hex');
    if (actualSha !== String(snap.sha256_hash)) {
      throw new Error(`Checksum SHA-256 tidak cocok (diharapkan ${String(snap.sha256_hash).slice(0, 12)}, aktual ${actualSha.slice(0, 12)}).`);
    }

    fs.copyFileSync(resolvedPath, tmpRestorePath);
    restoreDb = new DatabaseSync(tmpRestorePath);
    const integrityRow = restoreDb.prepare(`PRAGMA integrity_check;`).get() as { integrity_check: string };
    if (String(integrityRow?.integrity_check).toLowerCase() !== 'ok') {
      throw new Error(`PRAGMA integrity_check gagal: ${integrityRow?.integrity_check}`);
    }

    const expectedCounts = JSON.parse(String(snap.table_counts_json || '{}')) as Record<string, number>;
    for (const [tbl, expectedCnt] of Object.entries(expectedCounts)) {
      if (!/^[a-z_]+$/.test(tbl)) continue;
      const restoredRow = restoreDb.prepare(`SELECT COUNT(*) as cnt FROM ${tbl}`).get() as { cnt: number };
      verifiedTables += 1;
      verifiedRows += Number(restoredRow.cnt ?? 0);
      if (Number(restoredRow.cnt ?? 0) < Number(expectedCnt)) {
        throw new Error(`Jumlah baris tabel ${tbl} pada restore (${restoredRow.cnt}) kurang dari snapshot (${expectedCnt}).`);
      }
    }

    integrityStatus = 'PASSED';
    notes = `Checksum SHA-256 & PRAGMA integrity_check=ok pada ${verifiedTables} tabel inti (${verifiedRows} total baris).`;
  } catch (err) {
    integrityStatus = 'FAILED';
    notes = err instanceof Error ? err.message : 'Restore drill gagal.';
  } finally {
    try {
      restoreDb?.close();
    } catch {
      // ignore close error
    }
    try {
      if (fs.existsSync(tmpRestorePath)) fs.unlinkSync(tmpRestorePath);
    } catch {
      // ignore temp cleanup error
    }
  }

  const rtoMs = Math.max(1, Math.round(Number(process.hrtime.bigint() - startNs) / 1_000_000));
  const createdMs = new Date(String(snap.created_at).replace(' ', 'T') + (String(snap.created_at).includes('Z') ? '' : 'Z')).getTime();
  const rpoMinutes = Number.isFinite(createdMs) ? Math.max(0, Math.round((Date.now() - createdMs) / 60000)) : 0;
  const slaPassed = integrityStatus === 'PASSED' && rtoMs <= policy.targetRtoMs && rpoMinutes <= policy.targetRpoMinutes;

  const drillId = crypto.randomUUID();
  params.db
    .prepare(
      `INSERT INTO dr_restore_drills (
         id, backup_id, tenant_id, integrity_status, rto_ms, rpo_minutes,
         target_rto_ms, target_rpo_minutes, verified_tables, verified_rows, sla_passed, notes, executed_by
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      drillId,
      params.backupId,
      params.tenantId,
      integrityStatus,
      rtoMs,
      rpoMinutes,
      policy.targetRtoMs,
      policy.targetRpoMinutes,
      verifiedTables,
      verifiedRows,
      slaPassed ? 1 : 0,
      notes,
      params.actorId
    );

  params.db
    .prepare(`UPDATE backup_snapshots SET status = ? WHERE id = ?`)
    .run(integrityStatus === 'PASSED' ? 'VERIFIED' : 'FAILED', params.backupId);

  return {
    id: drillId,
    backupId: params.backupId,
    integrityStatus,
    rtoMs,
    rpoMinutes,
    targetRtoMs: policy.targetRtoMs,
    targetRpoMinutes: policy.targetRpoMinutes,
    verifiedTables,
    verifiedRows,
    slaPassed,
    notes,
  };
}

export function getAuthorizedBackupFile(db: DatabaseSync, tenantId: string, backupId: string) {
  const snap = db
    .prepare(`SELECT * FROM backup_snapshots WHERE id = ? AND tenant_id = ?`)
    .get(backupId, tenantId) as Record<string, unknown> | undefined;
  if (!snap) throw new Error('Snapshot backup tidak ditemukan.');
  const { resolvedPath } = resolveConfinedBackupPath(String(snap.file_name));
  if (!fs.existsSync(resolvedPath)) {
    throw new Error('File backup tidak ditemukan pada storage.');
  }
  return {
    fileName: path.basename(resolvedPath),
    resolvedPath,
    sha256Hash: String(snap.sha256_hash),
    sizeBytes: Number(snap.size_bytes),
  };
}

export function getBackupDrOverview(db: DatabaseSync, tenantId: string) {
  const policy = getOrInitDrPolicy(db, tenantId);
  const snapshots = db
    .prepare(`SELECT id, tenant_id, file_name, size_bytes, sha256_hash, table_counts_json, runtime_mode, status, created_by, created_at FROM backup_snapshots WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 30`)
    .all(tenantId) as Array<Record<string, unknown>>;
  const drills = db
    .prepare(`SELECT * FROM dr_restore_drills WHERE tenant_id = ? ORDER BY executed_at DESC LIMIT 30`)
    .all(tenantId) as Array<Record<string, unknown>>;

  const verifiedSnapshots = snapshots.filter((s) => s.status === 'VERIFIED').length;
  const passedDrills = drills.filter((d) => Number(d.sla_passed) === 1).length;
  const lastDrill = drills[0] ?? null;

  return {
    policy,
    storageMode: process.env.VERCEL === '1' ? 'vercel_ephemeral_tmp' : 'persistent_disk_backups',
    backupDirLabel: process.env.VERCEL === '1' ? '/tmp/ctms-backups' : 'data/backups',
    snapshots,
    drills,
    summary: {
      totalSnapshots: snapshots.length,
      verifiedSnapshots,
      totalDrills: drills.length,
      passedDrills,
      slaCompliancePct: drills.length > 0 ? Math.round((passedDrills / drills.length) * 100) : 100,
      lastRtoMs: lastDrill ? Number(lastDrill.rto_ms) : null,
      lastRpoMinutes: lastDrill ? Number(lastDrill.rpo_minutes) : null,
    },
  };
}

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import Decimal from 'decimal.js';
import { Router, Response } from 'express';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { INDUSTRY_TEMPLATES } from '../../config/industryTemplates';
import { RBAC_MATRIX } from '../../config/rbac';
import { FORMULA_REGISTRY } from '../../lib/financial-engine/registry';
import { ActionCode, CurrencyCode, ModuleCode, RoleCode } from '../../types/ctms';
import { recordAuditLog } from '../db/database';
import { seedDemoSandbox } from '../db/demoSeeder';
import {
  AuthedRequest,
  checkTenantCompanyPermission,
  getAccessibleCompanyIds,
  hashPassword,
  issueSessionToken,
  requireAuth,
  revokeSessionToken,
  verifyPassword,
  extractBearerToken,
} from '../security/auth';
import {
  encryptAccountNumber,
  isBootstrapPasscodeRequired,
  maskAccountNumber,
  validateServerEnvironment,
} from '../config/env';
import { createRateLimiter, getRateLimiterMode } from '../security/rateLimiter';
import {
  createDatabaseBackup,
  getAuthorizedBackupFile,
  getBackupDrOverview,
  updateDrPolicy,
  verifyBackupRestoreDrill,
} from '../services/backupDrService';
import {
  buildCompanyFinancialAnalytics,
  loadArApItems,
  loadBankAccounts,
  loadBudgets,
  loadCashTransactions,
  loadExchangeRates,
  loadTreasuryInstruments,
  mapCompanyRow,
} from '../services/companyContextService';

const CURRENCIES = ['IDR', 'USD', 'SGD', 'EUR', 'JPY', 'CNY', 'AUD', 'GBP'] as const;

const decimalStr = z.string().refine((val) => {
  try {
    const num = new Decimal(val);
    return num.isFinite();
  } catch {
    return false;
  }
}, 'Format angka desimal tidak valid');

const positiveDecimalStr = z.string().refine((val) => {
  try {
    const num = new Decimal(val);
    return num.isFinite() && num.greaterThanOrEqualTo(0);
  } catch {
    return false;
  }
}, 'Angka tidak boleh negatif atau tidak valid');

export function resolveScopeCompanyIds(
  db: DatabaseSync,
  req: AuthedRequest,
  res: Response,
  module: ModuleCode,
  action: ActionCode
): { tenantId: string; companyIds: string[]; selectedCompanyId: string | null } | null {
  const user = req.user!;
  const tenantId = String(req.query.tenantId || req.body?.tenantId || '');
  const companyId = req.query.companyId ? String(req.query.companyId) : req.body?.companyId ? String(req.body.companyId) : null;

  if (!tenantId) {
    res.status(400).json({ error: 'Parameter tenantId wajib disertakan.' });
    return null;
  }

  if (companyId) {
    const ownedCompany = db
      .prepare(`SELECT id FROM companies WHERE id = ? AND tenant_id = ?`)
      .get(companyId, tenantId) as { id: string } | undefined;
    const ok = Boolean(ownedCompany) && checkTenantCompanyPermission(user, tenantId, companyId, module, action);
    if (!ok) {
      recordAuditLog(db, {
        tenantId,
        companyId: ownedCompany ? companyId : null,
        actorId: user.id,
        actorEmail: user.email,
        action: 'ACCESS_DENIED',
        entity: module,
        entityId: companyId,
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.status(403).json({ error: 'Akses ditolak: Anda tidak memiliki kewenangan pada entitas perusahaan ini.' });
      return null;
    }
    return { tenantId, companyIds: [companyId], selectedCompanyId: companyId };
  }

  const accessible = getAccessibleCompanyIds(db, user, tenantId, module, action);
  if (accessible.length === 0) {
    res.status(403).json({ error: 'Akses ditolak: Tidak ada entitas perusahaan yang diizinkan pada tenant ini.' });
    return null;
  }
  return { tenantId, companyIds: accessible, selectedCompanyId: null };
}

export function createCoreRoutes(db: DatabaseSync): Router {
  const router = Router();
  const authLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 20, keyPrefix: 'auth' });
  const pinLimiter = createRateLimiter({ windowMs: 300_000, maxRequests: 12, keyPrefix: 'auth-pin' });

  // Health & Readiness
  router.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'ctms-enterprise', timestamp: new Date().toISOString() });
  });

  router.get('/ready', (_req, res) => {
    try {
      const envStatus = validateServerEnvironment();
      const row = db.prepare('SELECT COUNT(*) as cnt FROM schema_migrations').get() as { cnt: number };

      if (envStatus.requireSupabaseReady && envStatus.missingRequired.length > 0) {
        res.status(503).json({
          status: 'not_ready',
          code: 'DATABASE_ERROR',
          error: `REQUIRE_SUPABASE_READY=true namun konfigurasi belum lengkap: ${envStatus.missingRequired.join(', ')}`,
          environment: envStatus,
        });
        return;
      }

      let supabaseMigrationsCount = 0;
      let supabaseRlsPoliciesCount = 0;
      try {
        const supaDir = path.resolve(process.cwd(), 'supabase', 'migrations');
        if (fs.existsSync(supaDir)) {
          const sqlFiles = fs.readdirSync(supaDir).filter((f) => f.endsWith('.sql'));
          supabaseMigrationsCount = sqlFiles.length;
          for (const f of sqlFiles) {
            const content = fs.readFileSync(path.join(supaDir, f), 'utf8');
            const matches = content.match(/CREATE\s+POLICY/gi);
            if (matches) supabaseRlsPoliciesCount += matches.length;
          }
        }
      } catch {
        // Non-fatal in minimal serverless bundles
      }

      res.json({
        status: 'ready',
        runtime: envStatus.runtime,
        ephemeralStorage: envStatus.ephemeralStorage,
        database: 'sqlite_connected',
        migrationsApplied: row.cnt,
        rateLimiterMode: getRateLimiterMode(),
        backupDrReady: true,
        supabaseMigrationsCount,
        supabaseRlsPoliciesCount,
        geminiConfigured: envStatus.geminiConfigured,
        supabaseConfigured: envStatus.supabaseConfigured,
        environment: envStatus,
      });
    } catch (err) {
      res.status(500).json({ status: 'not_ready', error: String(err) });
    }
  });

  // Auth status & bootstrap check
  router.get('/auth/status', (_req: AuthedRequest, res) => {
    const userCountRow = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
    const pinUserCountRow = db
      .prepare('SELECT COUNT(*) as cnt FROM users WHERE is_active = 1 AND pin_hash IS NOT NULL')
      .get() as { cnt: number };
    res.json({
      needsBootstrap: userCountRow.cnt === 0,
      hasEnvPasscode: isBootstrapPasscodeRequired(),
      hasPinUsers: pinUserCountRow.cnt > 0,
    });
  });

  // Direct loginless workspace entry (auto-provisions initial workspace if DB is empty and issues a server-verified session token)
  router.post('/auth/auto-enter', authLimiter, (req: AuthedRequest, res) => {
    if (process.env.CTMS_REQUIRE_LOGIN === 'true') {
      res.status(403).json({ error: 'Akses otomatis dinonaktifkan oleh kebijakan server (CTMS_REQUIRE_LOGIN=true).' });
      return;
    }

    const existingUser = db
      .prepare(
        `SELECT id, email, username, full_name
         FROM users
         WHERE is_active = 1 AND COALESCE(status, 'ACTIVE') = 'ACTIVE'
         ORDER BY is_super_admin DESC, created_at ASC
         LIMIT 1`
      )
      .get() as { id: string; email: string; username: string | null; full_name: string } | undefined;

    if (existingUser) {
      const memRow = db
        .prepare(`SELECT tenant_id FROM memberships WHERE user_id = ? ORDER BY created_at ASC LIMIT 1`)
        .get(existingUser.id) as { tenant_id: string } | undefined;
      const fallbackTenant =
        memRow ??
        (db.prepare(`SELECT id as tenant_id FROM tenants ORDER BY created_at ASC LIMIT 1`).get() as
          | { tenant_id: string }
          | undefined);
      const session = issueSessionToken(db, existingUser.id);
      if (fallbackTenant) {
        recordAuditLog(db, {
          tenantId: fallbackTenant.tenant_id,
          actorId: existingUser.id,
          actorEmail: existingUser.email,
          action: 'AUTO_WORKSPACE_ENTER',
          entity: 'session',
          entityId: existingUser.id,
          after: { mode: 'NO_LOGIN_DIRECT', username: existingUser.username ?? existingUser.email },
          ipAddress: req.ip,
          correlationId: req.correlationId || '',
        });
      }
      res.status(200).json({ token: session.token, expiresAt: session.expiresAt, autoBootstrapped: false });
      return;
    }

    if (isBootstrapPasscodeRequired()) {
      res.status(403).json({ error: 'Passcode bootstrap server diperlukan untuk inisialisasi awal.' });
      return;
    }

    const userCountRow = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
    if (userCountRow.cnt > 0) {
      res.status(403).json({ error: 'Tidak ada akun workspace aktif yang tersedia.' });
      return;
    }

    const userId = crypto.randomUUID();
    const tenantId = crypto.randomUUID();
    const groupId = crypto.randomUUID();
    const companyId = crypto.randomUUID();
    const bankId = crypto.randomUUID();
    const periodId = crypto.randomUUID();
    const resolvedEmail = 'workspace@ctms.local';
    const cleanUsername = 'workspace';

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `INSERT INTO users (id, email, username, full_name, password_hash, pin_hash, is_super_admin, is_active)
         VALUES (?, ?, ?, 'Direktur Keuangan (Workspace)', 'DIRECT_WORKSPACE', NULL, 1, 1)`
      ).run(userId, resolvedEmail, cleanUsername);

      db.prepare(
        `INSERT INTO tenants (id, name, code, default_currency, is_demo) VALUES (?, 'PT Nusantara Holding Tbk', ?, 'IDR', 0)`
      ).run(tenantId, `TEN-${tenantId.slice(0, 6).toUpperCase()}`);

      db.prepare(
        `INSERT INTO corporate_groups (id, tenant_id, name, code, reporting_currency, is_demo) VALUES (?, ?, 'Grup Nusantara Holding', ?, 'IDR', 0)`
      ).run(groupId, tenantId, `GRP-${groupId.slice(0, 5).toUpperCase()}`);

      db.prepare(
        `INSERT INTO companies (id, tenant_id, group_id, name, legal_entity_name, code, industry_code, base_currency, is_demo)
         VALUES (?, ?, ?, 'PT Operasional Utama', 'PT Operasional Utama', ?, 'MANUFACTURING', 'IDR', 0)`
      ).run(companyId, tenantId, groupId, `CMP-${companyId.slice(0, 5).toUpperCase()}`);

      db.prepare(
        `INSERT INTO fiscal_periods (id, tenant_id, company_id, period_code, start_date, end_date, status)
         VALUES (?, ?, ?, '2026-11', '2026-11-01', '2026-11-30', 'OPEN')`
      ).run(periodId, tenantId, companyId);

      for (const [f, t, r] of [
        ['USD', 'IDR', '15850.00'],
        ['SGD', 'IDR', '11820.00'],
        ['EUR', 'IDR', '16950.00'],
      ]) {
        db.prepare(
          `INSERT INTO exchange_rates (id, tenant_id, from_currency, to_currency, rate, effective_date, source)
           VALUES (?, ?, ?, ?, ?, '2026-11-29', 'Kurs Referensi Awal')`
        ).run(crypto.randomUUID(), tenantId, f, t, r);
      }

      db.prepare(
        `INSERT INTO memberships (id, tenant_id, user_id, group_id, company_id, role_code, scope, approval_limit_decimal)
         VALUES (?, ?, ?, ?, NULL, 'SUPER_ADMIN', 'GROUP', '999999999999.00')`
      ).run(crypto.randomUUID(), tenantId, userId, groupId);

      db.prepare(
        `INSERT INTO bank_accounts (id, tenant_id, company_id, account_name, bank_name, account_number, account_type, currency_code, balance_decimal, restricted_decimal, blocked_decimal, minimum_operating_decimal)
         VALUES (?, ?, ?, 'Rekening Kas Utama', 'Bank Utama', '000-000-000', 'OPERATING', 'IDR', '0.00', '0.00', '0.00', '0.00')`
      ).run(bankId, tenantId, companyId);

      db.prepare(
        `INSERT INTO inventory_locations (id, tenant_id, company_id, code, name, location_type, status)
         VALUES (?, ?, ?, 'WH-MAIN', 'Gudang Utama', 'WAREHOUSE', 'ACTIVE')`
      ).run(crypto.randomUUID(), tenantId, companyId);

      recordAuditLog(db, {
        tenantId,
        companyId,
        actorId: userId,
        actorEmail: resolvedEmail,
        action: 'AUTO_BOOTSTRAP_WORKSPACE',
        entity: 'user',
        entityId: userId,
        after: { mode: 'NO_LOGIN_DIRECT', company: 'PT Operasional Utama' },
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });

      seedDemoSandbox(db, userId, resolvedEmail, req.correlationId || '');

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: 'Gagal menyiapkan ruang kerja otomatis.', detail: String(err) });
      return;
    }

    const session = issueSessionToken(db, userId);
    res.status(201).json({ token: session.token, expiresAt: session.expiresAt, autoBootstrapped: true });
  });

  // Public display list of active PIN users (names, usernames & roles only — never exposes emails, hashes or secrets)
  router.get('/auth/pin-users', (_req: AuthedRequest, res) => {
    const rows = db
      .prepare(
        `SELECT u.id, COALESCE(u.username, u.full_name) as username, u.full_name, u.is_super_admin,
                (SELECT m.role_code FROM memberships m WHERE m.user_id = u.id LIMIT 1) as primary_role
         FROM users u
         WHERE u.is_active = 1 AND COALESCE(u.status, 'ACTIVE') = 'ACTIVE' AND u.pin_hash IS NOT NULL
         ORDER BY u.is_super_admin DESC, u.created_at ASC`
      )
      .all() as Array<{
      id: string;
      username: string;
      full_name: string;
      is_super_admin: number;
      primary_role: string | null;
    }>;

    res.json({
      users: rows.map((r) => ({
        id: r.id,
        username: r.username,
        fullName: r.full_name,
        roleCode: r.is_super_admin === 1 ? 'SUPER_ADMIN' : r.primary_role ?? 'USER',
      })),
    });
  });

  router.post('/auth/bootstrap-admin', authLimiter, (req: AuthedRequest, res) => {
    const userCountRow = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
    if (userCountRow.cnt > 0) {
      res.status(409).json({ error: 'Setup awal admin sudah diklaim dan terkunci.' });
      return;
    }

    const schema = z
      .object({
        fullName: z.string().min(2).max(120),
        username: z.string().min(2).max(60).optional(),
        email: z.string().email().optional(),
        password: z.string().min(8).max(128).optional(),
        pin: z
          .string()
          .regex(/^\d{4,8}$/, 'PIN harus 4 sampai 8 digit angka.')
          .optional(),
        tenantName: z.string().min(2).max(120),
        groupName: z.string().min(2).max(120),
        companyName: z.string().min(2).max(120),
        industryCode: z.string().min(2),
        baseCurrency: z.enum(CURRENCIES),
        seedDemo: z.boolean().optional(),
        passcode: z.string().optional(),
      })
      .refine((d) => Boolean(d.password || d.pin), {
        message: 'PIN (4–8 digit) atau kata sandi wajib diisi.',
      });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Input tidak valid. Pastikan Nama User dan PIN (4–8 digit angka) terisi.', details: parsed.error.flatten() });
      return;
    }

    if (isBootstrapPasscodeRequired()) {
      const envPasscode = process.env.CTMS_ADMIN_BOOTSTRAP_PASSCODE?.trim();
      if (!envPasscode || parsed.data.passcode !== envPasscode) {
        res.status(403).json({ error: 'Passcode bootstrap server tidak sesuai.' });
        return;
      }
    }

    const userId = crypto.randomUUID();
    const tenantId = crypto.randomUUID();
    const groupId = crypto.randomUUID();
    const companyId = crypto.randomUUID();
    const bankId = crypto.randomUUID();
    const periodId = crypto.randomUUID();

    const cleanUsername = (
      parsed.data.username?.trim() ||
      parsed.data.fullName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '.')
        .replace(/^\.+|\.+$/g, '') ||
      `user-${userId.slice(0, 6)}`
    ).toLowerCase();

    const resolvedEmail = (parsed.data.email?.trim() || `${cleanUsername}@ctms.local`).toLowerCase();
    const passwordHash = parsed.data.password ? hashPassword(parsed.data.password) : 'PIN_ONLY_LOCKED';
    const pinHash = parsed.data.pin ? hashPassword(parsed.data.pin) : null;

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `INSERT INTO users (id, email, username, full_name, password_hash, pin_hash, is_super_admin, is_active)
         VALUES (?, ?, ?, ?, ?, ?, 1, 1)`
      ).run(userId, resolvedEmail, cleanUsername, parsed.data.fullName.trim(), passwordHash, pinHash);

      db.prepare(
        `INSERT INTO tenants (id, name, code, default_currency, is_demo) VALUES (?, ?, ?, ?, 0)`
      ).run(tenantId, parsed.data.tenantName, `TEN-${tenantId.slice(0, 6).toUpperCase()}`, parsed.data.baseCurrency);

      db.prepare(
        `INSERT INTO corporate_groups (id, tenant_id, name, code, reporting_currency, is_demo) VALUES (?, ?, ?, ?, ?, 0)`
      ).run(groupId, tenantId, parsed.data.groupName, `GRP-${groupId.slice(0, 5).toUpperCase()}`, parsed.data.baseCurrency);

      db.prepare(
        `INSERT INTO companies (id, tenant_id, group_id, name, legal_entity_name, code, industry_code, base_currency, is_demo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`
      ).run(
        companyId,
        tenantId,
        groupId,
        parsed.data.companyName,
        parsed.data.companyName,
        `CMP-${companyId.slice(0, 5).toUpperCase()}`,
        parsed.data.industryCode,
        parsed.data.baseCurrency
      );

      db.prepare(
        `INSERT INTO fiscal_periods (id, tenant_id, company_id, period_code, start_date, end_date, status)
         VALUES (?, ?, ?, '2026-11', '2026-11-01', '2026-11-30', 'OPEN')`
      ).run(periodId, tenantId, companyId);

      // Default FX reference rates on production tenant so multi-currency conversion works cleanly
      for (const [f, t, r] of [
        ['USD', 'IDR', '15850.00'],
        ['SGD', 'IDR', '11820.00'],
        ['EUR', 'IDR', '16950.00'],
      ]) {
        db.prepare(
          `INSERT INTO exchange_rates (id, tenant_id, from_currency, to_currency, rate, effective_date, source)
           VALUES (?, ?, ?, ?, ?, '2026-11-29', 'Kurs Referensi Awal')`
        ).run(crypto.randomUUID(), tenantId, f, t, r);
      }

      db.prepare(
        `INSERT INTO memberships (id, tenant_id, user_id, group_id, company_id, role_code, scope, approval_limit_decimal)
         VALUES (?, ?, ?, ?, NULL, 'SUPER_ADMIN', 'GROUP', '999999999999.00')`
      ).run(crypto.randomUUID(), tenantId, userId, groupId);

      db.prepare(
        `INSERT INTO bank_accounts (id, tenant_id, company_id, account_name, bank_name, account_number, account_type, currency_code, balance_decimal, restricted_decimal, blocked_decimal, minimum_operating_decimal)
         VALUES (?, ?, ?, 'Rekening Kas Utama', 'Bank Utama', '000-000-000', 'OPERATING', ?, '0.00', '0.00', '0.00', '0.00')`
      ).run(bankId, tenantId, companyId, parsed.data.baseCurrency);

      db.prepare(
        `INSERT INTO inventory_locations (id, tenant_id, company_id, code, name, location_type, status)
         VALUES (?, ?, ?, 'WH-MAIN', 'Gudang Utama', 'WAREHOUSE', 'ACTIVE')`
      ).run(crypto.randomUUID(), tenantId, companyId);

      recordAuditLog(db, {
        tenantId,
        companyId,
        actorId: userId,
        actorEmail: resolvedEmail,
        action: 'BOOTSTRAP_ADMIN',
        entity: 'user',
        entityId: userId,
        after: { username: cleanUsername, company: parsed.data.companyName },
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });

      if (parsed.data.seedDemo) {
        seedDemoSandbox(db, userId, resolvedEmail, req.correlationId || '');
      }

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: 'Gagal menyelesaikan setup admin awal.', detail: String(err) });
      return;
    }

    const session = issueSessionToken(db, userId);
    res.status(201).json({ token: session.token, expiresAt: session.expiresAt });
  });

  // Fast User & PIN authentication (rate limited against brute force)
  router.post('/auth/pin-login', pinLimiter, (req: AuthedRequest, res) => {
    const schema = z.object({
      identifier: z.string().min(1).max(120),
      pin: z.string().regex(/^\d{4,8}$/, 'PIN harus 4 sampai 8 digit angka.'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Nama User dan PIN (4–8 digit angka) wajib diisi.' });
      return;
    }

    const rawId = parsed.data.identifier.trim();
    const norm = rawId.toLowerCase();

    const userRow = db
      .prepare(
        `SELECT id, email, username, full_name, pin_hash, is_active, COALESCE(status, CASE WHEN is_active = 1 THEN 'ACTIVE' ELSE 'INACTIVE' END) as status
         FROM users
         WHERE id = ? OR lower(username) = ? OR lower(email) = ? OR lower(full_name) = ?
         LIMIT 1`
      )
      .get(rawId, norm, norm, norm) as
      | { id: string; email: string; username: string | null; full_name: string; pin_hash: string | null; is_active: number; status: string }
      | undefined;

    if (!userRow || !userRow.is_active || userRow.status !== 'ACTIVE' || !userRow.pin_hash || !verifyPassword(parsed.data.pin, userRow.pin_hash)) {
      const msg =
        userRow && userRow.status === 'SUSPENDED'
          ? 'Akun pengguna berstatus SUSPENDED. Hubungi Administrator.'
          : 'User atau PIN tidak sesuai.';
      res.status(401).json({ error: msg });
      return;
    }

    const session = issueSessionToken(db, userRow.id);
    const primaryMembership = db
      .prepare(`SELECT tenant_id FROM memberships WHERE user_id = ? LIMIT 1`)
      .get(userRow.id) as { tenant_id: string } | undefined;

    if (primaryMembership) {
      recordAuditLog(db, {
        tenantId: primaryMembership.tenant_id,
        actorId: userRow.id,
        actorEmail: userRow.email,
        action: 'PIN_LOGIN_SUCCESS',
        entity: 'user',
        entityId: userRow.id,
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
    }

    res.json({ token: session.token, expiresAt: session.expiresAt });
  });

  router.post('/auth/login', authLimiter, (req: AuthedRequest, res) => {
    const schema = z.object({
      email: z.string().email(),
      password: z.string().min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Email dan kata sandi wajib diisi.' });
      return;
    }

    const userRow = db
      .prepare(
        `SELECT id, email, full_name, password_hash, is_active, COALESCE(status, CASE WHEN is_active = 1 THEN 'ACTIVE' ELSE 'INACTIVE' END) as status
         FROM users WHERE lower(email) = ?`
      )
      .get(parsed.data.email.toLowerCase()) as
      | { id: string; email: string; full_name: string; password_hash: string; is_active: number; status: string }
      | undefined;

    if (!userRow || !userRow.is_active || userRow.status !== 'ACTIVE' || !verifyPassword(parsed.data.password, userRow.password_hash)) {
      const msg =
        userRow && userRow.status === 'SUSPENDED'
          ? 'Akun pengguna berstatus SUSPENDED. Hubungi Administrator.'
          : 'Kredensial tidak valid atau akun dinonaktifkan.';
      res.status(401).json({ error: msg });
      return;
    }

    const session = issueSessionToken(db, userRow.id);
    res.json({ token: session.token, expiresAt: session.expiresAt });
  });

  router.post('/auth/logout', requireAuth(db), (req: AuthedRequest, res) => {
    const token = extractBearerToken(req);
    if (token) revokeSessionToken(db, token);
    res.json({ ok: true });
  });

  router.get('/auth/me', requireAuth(db), (req: AuthedRequest, res) => {
    res.json({ user: req.user });
  });

  // Organization hierarchy visible to authenticated user
  router.get('/org/context', requireAuth(db), (req: AuthedRequest, res) => {
    const user = req.user!;
    let tenants: Array<Record<string, unknown>> = [];
    if (user.isSuperAdmin) {
      tenants = db.prepare(`SELECT * FROM tenants ORDER BY is_demo ASC, created_at ASC`).all() as Array<Record<string, unknown>>;
    } else {
      const tenantIds = Array.from(new Set(user.memberships.map((m) => m.tenantId)));
      if (tenantIds.length > 0) {
        const ph = tenantIds.map(() => '?').join(',');
        tenants = db.prepare(`SELECT * FROM tenants WHERE id IN (${ph}) ORDER BY is_demo ASC, created_at ASC`).all(...tenantIds) as Array<Record<string, unknown>>;
      }
    }

    const groups = db.prepare(`SELECT * FROM corporate_groups ORDER BY created_at ASC`).all() as Array<Record<string, unknown>>;
    const allCompanies = db.prepare(`SELECT * FROM companies ORDER BY created_at ASC`).all() as Array<Record<string, unknown>>;

    const visibleTenantIds = new Set(tenants.map((t) => String(t.id)));
    const visibleGroups = groups.filter((g) => visibleTenantIds.has(String(g.tenant_id)));

    const visibleCompanies = allCompanies
      .map(mapCompanyRow)
      .filter((c) => checkTenantCompanyPermission(user, c.tenantId, c.id, 'organization', 'view'));

    const branches = db.prepare(`SELECT * FROM branches`).all() as Array<Record<string, unknown>>;
    const visibleCompanyIds = new Set(visibleCompanies.map((c) => c.id));
    const visibleBranches = branches.filter((b) => visibleCompanyIds.has(String(b.company_id)));

    const periods = db
      .prepare(`SELECT * FROM fiscal_periods ORDER BY period_code DESC`)
      .all() as Array<Record<string, unknown>>;
    const visiblePeriods = periods.filter((p) => visibleCompanyIds.has(String(p.company_id)));

    res.json({
      tenants: tenants.map((t) => ({
        id: String(t.id),
        name: String(t.name),
        code: String(t.code),
        defaultCurrency: String(t.default_currency),
        timezone: t.timezone ? String(t.timezone) : 'Asia/Jakarta',
        fiscalYearStartMonth: t.fiscal_year_start_month ? Number(t.fiscal_year_start_month) : 1,
        status: t.status ? String(t.status) : 'ACTIVE',
        isDemo: Number(t.is_demo) === 1,
        createdAt: String(t.created_at),
      })),
      groups: visibleGroups.map((g) => ({
        id: String(g.id),
        tenantId: String(g.tenant_id),
        name: String(g.name),
        code: String(g.code),
        reportingCurrency: String(g.reporting_currency),
        isDemo: Number(g.is_demo) === 1,
        createdAt: String(g.created_at),
      })),
      companies: visibleCompanies,
      branches: visibleBranches.map((b) => ({
        id: String(b.id),
        tenantId: String(b.tenant_id),
        companyId: String(b.company_id),
        name: String(b.name),
        code: String(b.code),
        city: String(b.city),
      })),
      fiscalPeriods: visiblePeriods.map((p) => ({
        id: String(p.id),
        tenantId: String(p.tenant_id),
        companyId: String(p.company_id),
        periodCode: String(p.period_code),
        startDate: String(p.start_date),
        endDate: String(p.end_date),
        status: String(p.status),
      })),
      industries: INDUSTRY_TEMPLATES,
      formulaRegistry: FORMULA_REGISTRY,
      rbacMatrix: RBAC_MATRIX,
      tenantRolePermissions: user.customPermissions ?? {},
    });
  });

  // Create Company inside existing Group
  router.post('/org/companies', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      groupId: z.string().min(1),
      name: z.string().min(2).max(120),
      legalEntityName: z.string().min(2).max(160),
      taxId: z.string().max(40).optional(),
      code: z.string().min(2).max(20),
      industryCode: z.string().min(2),
      baseCurrency: z.enum(CURRENCIES),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Input perusahaan tidak valid', details: parsed.error.flatten() });
      return;
    }

    const user = req.user!;
    const allowed = checkTenantCompanyPermission(user, parsed.data.tenantId, null, 'organization', 'create');
    if (!allowed) {
      res.status(403).json({ error: 'Akses ditolak untuk membuat entitas perusahaan pada grup ini.' });
      return;
    }

    const companyId = crypto.randomUUID();
    try {
      db.prepare(
        `INSERT INTO companies (id, tenant_id, group_id, name, legal_entity_name, tax_id, code, industry_code, base_currency, is_demo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, (SELECT is_demo FROM tenants WHERE id = ?))`
      ).run(
        companyId,
        parsed.data.tenantId,
        parsed.data.groupId,
        parsed.data.name,
        parsed.data.legalEntityName,
        parsed.data.taxId ?? '',
        parsed.data.code.toUpperCase(),
        parsed.data.industryCode,
        parsed.data.baseCurrency,
        parsed.data.tenantId
      );

      db.prepare(
        `INSERT INTO fiscal_periods (id, tenant_id, company_id, period_code, start_date, end_date, status)
         VALUES (?, ?, ?, '2026-11', '2026-11-01', '2026-11-30', 'OPEN')`
      ).run(crypto.randomUUID(), parsed.data.tenantId, companyId);

      db.prepare(
        `INSERT INTO inventory_locations (id, tenant_id, company_id, code, name, location_type, status)
         VALUES (?, ?, ?, 'WH-MAIN', 'Gudang Utama', 'WAREHOUSE', 'ACTIVE')`
      ).run(crypto.randomUUID(), parsed.data.tenantId, companyId);

      recordAuditLog(db, {
        tenantId: parsed.data.tenantId,
        companyId,
        actorId: user.id,
        actorEmail: user.email,
        action: 'CREATE_COMPANY',
        entity: 'company',
        entityId: companyId,
        after: parsed.data,
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
    } catch (err) {
      res.status(400).json({ error: 'Kode perusahaan sudah digunakan atau data induk tidak valid.', detail: String(err) });
      return;
    }

    const created = db.prepare('SELECT * FROM companies WHERE id = ?').get(companyId) as Record<string, unknown>;
    res.status(201).json({ company: mapCompanyRow(created) });
  });

  // Exchange rates
  router.get('/org/exchange-rates', requireAuth(db), (req: AuthedRequest, res) => {
    const tenantId = String(req.query.tenantId || '');
    if (!tenantId) {
      res.status(400).json({ error: 'tenantId wajib diisi' });
      return;
    }
    const accessible = getAccessibleCompanyIds(db, req.user!, tenantId, 'organization', 'view');
    if (accessible.length === 0 && !req.user!.isSuperAdmin) {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }
    res.json({ rates: loadExchangeRates(db, tenantId) });
  });

  router.post('/org/exchange-rates', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      fromCurrency: z.enum(CURRENCIES),
      toCurrency: z.enum(CURRENCIES),
      rate: positiveDecimalStr,
      effectiveDate: z.string().min(8),
      source: z.string().min(2),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || new Decimal(parsed.data.rate).lessThanOrEqualTo(0)) {
      res.status(400).json({ error: 'Input kurs tidak valid atau rate <= 0.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, parsed.data.tenantId, null, 'organization', 'update')) {
      res.status(403).json({ error: 'Akses ditolak untuk mengubah kurs.' });
      return;
    }
    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO exchange_rates (id, tenant_id, from_currency, to_currency, rate, effective_date, source)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(id, parsed.data.tenantId, parsed.data.fromCurrency, parsed.data.toCurrency, parsed.data.rate, parsed.data.effectiveDate, parsed.data.source);

    recordAuditLog(db, {
      tenantId: parsed.data.tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'UPSERT_EXCHANGE_RATE',
      entity: 'exchange_rate',
      entityId: id,
      after: parsed.data,
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.status(201).json({ id });
  });

  // Fiscal Period Lock/Unlock
  router.post('/org/fiscal-periods/:id/toggle-lock', requireAuth(db), (req: AuthedRequest, res) => {
    const periodId = String(req.params.id);
    const period = db.prepare(`SELECT * FROM fiscal_periods WHERE id = ?`).get(periodId) as Record<string, unknown> | undefined;
    if (!period) {
      res.status(404).json({ error: 'Periode fiskal tidak ditemukan.' });
      return;
    }
    const tenantId = String(period.tenant_id);
    const companyId = String(period.company_id);
    const nextStatus = String(period.status) === 'OPEN' ? 'LOCKED' : 'OPEN';
    const requiredAction = nextStatus === 'LOCKED' ? 'lock' : 'unlock';

    if (!checkTenantCompanyPermission(req.user!, tenantId, companyId, 'governance', requiredAction)) {
      res.status(403).json({ error: `Akses ditolak: Anda tidak memiliki izin ${requiredAction} periode.` });
      return;
    }

    db.prepare(
      `UPDATE fiscal_periods SET status = ?, locked_by = ?, locked_at = ? WHERE id = ?`
    ).run(nextStatus, nextStatus === 'LOCKED' ? req.user!.id : null, nextStatus === 'LOCKED' ? new Date().toISOString() : null, periodId);

    recordAuditLog(db, {
      tenantId,
      companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: nextStatus === 'LOCKED' ? 'LOCK_PERIOD' : 'UNLOCK_PERIOD',
      entity: 'fiscal_period',
      entityId: periodId,
      before: { status: period.status },
      after: { status: nextStatus },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.json({ id: periodId, status: nextStatus });
  });

  // Consolidated Financial Overview & Analytics
  router.get('/analytics/overview', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'cash', 'view');
    if (!scope) return;

    const reportingCurrency = (String(req.query.currency || 'IDR') as CurrencyCode);
    const excludeIntercompany = req.query.excludeIntercompany === 'true';
    try {
      const analytics = buildCompanyFinancialAnalytics({
        db,
        tenantId: scope.tenantId,
        companyIds: scope.companyIds,
        reportingCurrency,
        excludeIntercompany,
      });
      res.json(analytics);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menghitung analitik keuangan.' });
    }
  });

  // Bank Accounts CRUD
  router.get('/cash/accounts', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'cash', 'view');
    if (!scope) return;
    const canViewFull =
      req.user!.isSuperAdmin ||
      checkTenantCompanyPermission(req.user!, scope.tenantId, scope.selectedCompanyId, 'cash', 'create') ||
      checkTenantCompanyPermission(req.user!, scope.tenantId, scope.selectedCompanyId, 'cash', 'approve');
    res.json({ accounts: loadBankAccounts(db, scope.tenantId, scope.companyIds, canViewFull) });
  });

  router.post('/cash/accounts', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      branchId: z.string().nullable().optional(),
      bankMasterId: z.string().nullable().optional(),
      accountName: z.string().min(2),
      bankName: z.string().min(2),
      accountHolder: z.string().max(120).optional(),
      description: z.string().max(240).optional(),
      accountNumber: z.string().min(3),
      accountType: z.enum(['OPERATING', 'CASH_ON_HAND', 'ESCROW', 'TREASURY_POOL']),
      currencyCode: z.enum(CURRENCIES),
      balanceDecimal: positiveDecimalStr,
      openingBalanceDate: z.string().optional(),
      restrictedDecimal: positiveDecimalStr.optional(),
      blockedDecimal: positiveDecimalStr.optional(),
      minimumOperatingDecimal: positiveDecimalStr.optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input rekening bank tidak valid.', details: parsed.error.flatten() });
      return;
    }

    if (!checkTenantCompanyPermission(req.user!, parsed.data.tenantId, parsed.data.companyId, 'cash', 'create')) {
      res.status(403).json({ code: 'COMPANY_ACCESS_DENIED', error: 'Akses ditolak untuk menambah rekening pada perusahaan ini.' });
      return;
    }

    const id = crypto.randomUUID();
    const masked = maskAccountNumber(parsed.data.accountNumber);
    const encrypted = encryptAccountNumber(parsed.data.accountNumber);

    db.prepare(
      `INSERT INTO bank_accounts (id, tenant_id, company_id, branch_id, bank_master_id, account_name, bank_name, account_holder, description, account_number, account_number_encrypted, account_number_masked, account_type, currency_code, opening_balance_decimal, opening_balance_date, balance_decimal, restricted_decimal, blocked_decimal, minimum_operating_decimal, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')`
    ).run(
      id,
      parsed.data.tenantId,
      parsed.data.companyId,
      parsed.data.branchId ?? null,
      parsed.data.bankMasterId ?? null,
      parsed.data.accountName,
      parsed.data.bankName,
      parsed.data.accountHolder?.trim() ?? '',
      parsed.data.description?.trim() ?? '',
      masked,
      encrypted,
      masked,
      parsed.data.accountType,
      parsed.data.currencyCode,
      parsed.data.balanceDecimal,
      parsed.data.openingBalanceDate ?? new Date().toISOString().slice(0, 10),
      parsed.data.balanceDecimal,
      parsed.data.restrictedDecimal ?? '0.00',
      parsed.data.blockedDecimal ?? '0.00',
      parsed.data.minimumOperatingDecimal ?? '0.00'
    );

    recordAuditLog(db, {
      tenantId: parsed.data.tenantId,
      companyId: parsed.data.companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'CREATE_BANK_ACCOUNT',
      entity: 'bank_account',
      entityId: id,
      after: { ...parsed.data, accountNumber: masked },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.status(201).json({ id, accountNumberMasked: masked });
  });

  // Cash Transactions (with Period Lock, Idempotency & Maker-Checker Workflow)
  router.get('/cash/transactions', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'cash', 'view');
    if (!scope) return;
    res.json({ transactions: loadCashTransactions(db, scope.tenantId, scope.companyIds) });
  });

  router.post('/cash/transactions', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      branchId: z.string().nullable().optional(),
      bankAccountId: z.string().min(1),
      coaId: z.string().nullable().optional(),
      direction: z.enum(['INFLOW', 'OUTFLOW']),
      category: z.enum(['OPERATING', 'INVESTING', 'FINANCING']),
      directLineType: z.string().min(2),
      description: z.string().min(3),
      counterparty: z.string().min(1),
      referenceNumber: z.string().optional(),
      currencyCode: z.enum(CURRENCIES),
      amountDecimal: positiveDecimalStr,
      transactionDate: z.string().min(8),
      valueDate: z.string().optional(),
      isIntercompany: z.boolean().optional(),
      saveAsDraft: z.boolean().optional(),
      autoApprove: z.boolean().optional(),
      idempotencyKey: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || new Decimal(parsed.data.amountDecimal).lessThanOrEqualTo(0)) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Data transaksi tidak valid atau nominal <= 0.' });
      return;
    }

    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'cash', 'create')) {
      res.status(403).json({ code: 'COMPANY_ACCESS_DENIED', error: 'Akses ditolak untuk mencatat transaksi pada perusahaan ini.' });
      return;
    }

    // Check bank account belongs to same tenant & company & is ACTIVE
    const bank = db
      .prepare(`SELECT id, currency_code, balance_decimal, status FROM bank_accounts WHERE id = ? AND tenant_id = ? AND company_id = ?`)
      .get(d.bankAccountId, d.tenantId, d.companyId) as
      | { id: string; currency_code: string; balance_decimal: string; status?: string }
      | undefined;
    if (!bank) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Rekening bank tidak ditemukan pada perusahaan target.' });
      return;
    }
    if (bank.status === 'INACTIVE') {
      res.status(400).json({ code: 'TRANSACTION_INVALID_STATE', error: 'Rekening bank berstatus INACTIVE dan tidak dapat menerima transaksi.' });
      return;
    }

    if (d.coaId) {
      const coa = db
        .prepare(`SELECT id, is_active FROM chart_of_accounts WHERE id = ? AND tenant_id = ?`)
        .get(d.coaId, d.tenantId) as { id: string; is_active: number } | undefined;
      if (!coa || coa.is_active !== 1) {
        res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Akun COA tidak ditemukan atau berstatus nonaktif.' });
        return;
      }
    }

    // Period lock check
    const periodCode = d.transactionDate.slice(0, 7);
    const period = db
      .prepare(`SELECT id, status FROM fiscal_periods WHERE company_id = ? AND period_code = ?`)
      .get(d.companyId, periodCode) as { id: string; status: string } | undefined;
    if (period && period.status === 'LOCKED') {
      res.status(423).json({ code: 'PERIOD_LOCKED', error: `Periode ${periodCode} berstatus LOCKED. Transaksi tidak dapat ditambahkan.` });
      return;
    }

    // Idempotency check
    if (d.idempotencyKey) {
      const existing = db
        .prepare(`SELECT id FROM cash_transactions WHERE company_id = ? AND idempotency_key = ?`)
        .get(d.companyId, d.idempotencyKey) as { id: string } | undefined;
      if (existing) {
        res.status(200).json({ id: existing.id, deduplicated: true });
        return;
      }
    }

    const canDirectApprove =
      !d.saveAsDraft &&
      Boolean(d.autoApprove) &&
      checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'cash', 'approve');
    const status = d.saveAsDraft ? 'DRAFT' : canDirectApprove ? 'APPROVED' : 'PENDING_APPROVAL';
    const txId = crypto.randomUUID();
    const txNumber = `TX-${d.transactionDate.replace(/-/g, '')}-${txId.slice(0, 6).toUpperCase()}`;

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `INSERT INTO cash_transactions (id, tenant_id, company_id, branch_id, bank_account_id, fiscal_period_id, coa_id, transaction_number, direction, category, direct_line_type, description, counterparty, reference_number, currency_code, amount_decimal, transaction_date, value_date, is_intercompany, status, maker_id, submitted_by, submitted_at, checker_id, approved_at, idempotency_key)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        txId,
        d.tenantId,
        d.companyId,
        d.branchId ?? null,
        d.bankAccountId,
        period?.id ?? null,
        d.coaId ?? null,
        txNumber,
        d.direction,
        d.category,
        d.directLineType,
        d.description,
        d.counterparty,
        d.referenceNumber ?? null,
        d.currencyCode,
        d.amountDecimal,
        d.transactionDate,
        d.valueDate ?? d.transactionDate,
        d.isIntercompany ? 1 : 0,
        status,
        req.user!.id,
        status === 'DRAFT' ? null : req.user!.id,
        status === 'DRAFT' ? null : new Date().toISOString(),
        canDirectApprove ? req.user!.id : null,
        canDirectApprove ? new Date().toISOString() : null,
        d.idempotencyKey ?? null
      );

      if (status === 'APPROVED' && bank.currency_code === d.currencyCode) {
        const curBal = new Decimal(bank.balance_decimal);
        const amt = new Decimal(d.amountDecimal);
        const nextBal = d.direction === 'INFLOW' ? curBal.plus(amt) : curBal.minus(amt);
        db.prepare(`UPDATE bank_accounts SET balance_decimal = ?, last_synced_at = datetime('now') WHERE id = ?`).run(
          nextBal.toFixed(2),
          bank.id
        );
      }

      recordAuditLog(db, {
        tenantId: d.tenantId,
        companyId: d.companyId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'CREATE_CASH_TRANSACTION',
        entity: 'cash_transaction',
        entityId: txId,
        after: { ...d, transactionNumber: txNumber, status },
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ code: 'DATABASE_ERROR', error: 'Gagal menyimpan transaksi kas.', detail: String(err) });
      return;
    }

    res.status(201).json({ id: txId, transactionNumber: txNumber, status });
  });

  // Maker-Checker Approve / Reject Transaction (also handles paired internal transfer legs atomically)
  router.post('/cash/transactions/:id/decision', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({ decision: z.enum(['APPROVED', 'REJECTED']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Keputusan harus APPROVED atau REJECTED.' });
      return;
    }

    const txId = String(req.params.id);
    const tx = db.prepare(`SELECT * FROM cash_transactions WHERE id = ?`).get(txId) as Record<string, unknown> | undefined;
    if (!tx) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Transaksi tidak ditemukan.' });
      return;
    }

    const tenantId = String(tx.tenant_id);
    const companyId = String(tx.company_id);
    const requiredAction = parsed.data.decision === 'APPROVED' ? 'approve' : 'reject';

    if (!checkTenantCompanyPermission(req.user!, tenantId, companyId, 'cash', requiredAction)) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak: Anda tidak berwenang menyetujui/menolak transaksi ini.' });
      return;
    }

    const curStatus = String(tx.status);
    if (curStatus !== 'PENDING_APPROVAL' && curStatus !== 'SUBMITTED') {
      res.status(400).json({ code: 'TRANSACTION_INVALID_STATE', error: 'Transaksi harus berstatus SUBMITTED atau PENDING_APPROVAL.' });
      return;
    }

    // Maker-Checker enforcement for non-Super-Admin
    if (!req.user!.isSuperAdmin && String(tx.maker_id) === req.user!.id) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Kontrol Maker-Checker: Pembuat transaksi tidak dapat menyetujui transaksinya sendiri.' });
      return;
    }

    const transferLinkId = tx.transfer_link_id ? String(tx.transfer_link_id) : null;

    db.exec('BEGIN IMMEDIATE');
    try {
      if (transferLinkId) {
        const legs = db
          .prepare(`SELECT * FROM cash_transactions WHERE transfer_link_id = ?`)
          .all(transferLinkId) as Array<Record<string, unknown>>;
        for (const leg of legs) {
          db.prepare(
            `UPDATE cash_transactions SET status = ?, checker_id = ?, approved_at = CASE WHEN ? = 'APPROVED' THEN datetime('now') ELSE NULL END WHERE id = ?`
          ).run(parsed.data.decision, req.user!.id, parsed.data.decision, String(leg.id));

          if (parsed.data.decision === 'APPROVED') {
            const bank = db
              .prepare(`SELECT id, currency_code, balance_decimal FROM bank_accounts WHERE id = ?`)
              .get(String(leg.bank_account_id)) as { id: string; currency_code: string; balance_decimal: string } | undefined;
            if (bank && bank.currency_code === String(leg.currency_code)) {
              const curBal = new Decimal(bank.balance_decimal);
              const amt = new Decimal(String(leg.amount_decimal));
              const nextBal = String(leg.direction) === 'INFLOW' ? curBal.plus(amt) : curBal.minus(amt);
              db.prepare(`UPDATE bank_accounts SET balance_decimal = ?, last_synced_at = datetime('now') WHERE id = ?`).run(
                nextBal.toFixed(2),
                bank.id
              );
            }
          }
        }
        db.prepare(`UPDATE transaction_transfer_links SET status = ? WHERE id = ?`).run(parsed.data.decision, transferLinkId);
      } else {
        db.prepare(
          `UPDATE cash_transactions SET status = ?, checker_id = ?, approved_at = CASE WHEN ? = 'APPROVED' THEN datetime('now') ELSE NULL END WHERE id = ?`
        ).run(parsed.data.decision, req.user!.id, parsed.data.decision, txId);

        if (parsed.data.decision === 'APPROVED') {
          const bank = db
            .prepare(`SELECT id, currency_code, balance_decimal FROM bank_accounts WHERE id = ?`)
            .get(String(tx.bank_account_id)) as { id: string; currency_code: string; balance_decimal: string } | undefined;

          if (bank && bank.currency_code === String(tx.currency_code)) {
            const curBal = new Decimal(bank.balance_decimal);
            const amt = new Decimal(String(tx.amount_decimal));
            const nextBal = String(tx.direction) === 'INFLOW' ? curBal.plus(amt) : curBal.minus(amt);
            db.prepare(`UPDATE bank_accounts SET balance_decimal = ?, last_synced_at = datetime('now') WHERE id = ?`).run(
              nextBal.toFixed(2),
              bank.id
            );
          }
        }
      }

      recordAuditLog(db, {
        tenantId,
        companyId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: `DECISION_${parsed.data.decision}`,
        entity: transferLinkId ? 'transaction_transfer_link' : 'cash_transaction',
        entityId: transferLinkId ?? txId,
        before: { status: tx.status },
        after: { status: parsed.data.decision, selfOverride: String(tx.maker_id) === req.user!.id },
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: 'Gagal memproses persetujuan.', detail: String(err) });
      return;
    }

    res.json({ id: txId, status: parsed.data.decision, transferLinkId });
  });

  // Treasury Instruments
  router.get('/treasury/instruments', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'treasury', 'view');
    if (!scope) return;
    res.json({ instruments: loadTreasuryInstruments(db, scope.tenantId, scope.companyIds) });
  });

  router.post('/treasury/instruments', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      instrumentType: z.enum(['DEPOSIT', 'INVESTMENT', 'LOAN', 'CREDIT_FACILITY']),
      name: z.string().min(2),
      counterpartyBank: z.string().min(2),
      currencyCode: z.enum(CURRENCIES),
      principalDecimal: positiveDecimalStr,
      outstandingDecimal: positiveDecimalStr,
      annualInterestRatePct: decimalStr,
      dayCountBasis: z.union([z.literal(360), z.literal(365)]),
      startDate: z.string().min(8),
      maturityDate: z.string().min(8),
      covenantMinDscr: decimalStr.nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Input instrumen treasury tidak valid.', details: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'treasury', 'create')) {
      res.status(403).json({ error: 'Akses ditolak untuk menambah instrumen treasury.' });
      return;
    }

    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO treasury_instruments (id, tenant_id, company_id, instrument_type, name, counterparty_bank, currency_code, principal_decimal, outstanding_decimal, annual_interest_rate_pct, day_count_basis, start_date, maturity_date, covenant_min_dscr, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')`
    ).run(
      id,
      d.tenantId,
      d.companyId,
      d.instrumentType,
      d.name,
      d.counterpartyBank,
      d.currencyCode,
      d.principalDecimal,
      d.outstandingDecimal,
      d.annualInterestRatePct,
      d.dayCountBasis,
      d.startDate,
      d.maturityDate,
      d.covenantMinDscr ?? null
    );

    recordAuditLog(db, {
      tenantId: d.tenantId,
      companyId: d.companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'CREATE_TREASURY_INSTRUMENT',
      entity: 'treasury_instrument',
      entityId: id,
      after: d,
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.status(201).json({ id });
  });

  // AR / AP & Working Capital
  router.get('/working-capital/items', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'working_capital', 'view');
    if (!scope) return;
    res.json({ items: loadArApItems(db, scope.tenantId, scope.companyIds) });
  });

  router.post('/working-capital/items', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      ledgerType: z.enum(['AR', 'AP']),
      counterpartyName: z.string().min(2),
      invoiceNumber: z.string().min(2),
      issueDate: z.string().min(8),
      dueDate: z.string().min(8),
      currencyCode: z.enum(CURRENCIES),
      amountDecimal: positiveDecimalStr,
      paidDecimal: positiveDecimalStr.optional(),
      creditRiskRating: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
      status: z.enum(['OPEN', 'PARTIAL', 'PAID', 'OVERDUE', 'DISPUTED']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Input faktur AR/AP tidak valid.', details: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const mod: ModuleCode = d.ledgerType === 'AR' ? 'ar' : 'ap';
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, mod, 'create')) {
      res.status(403).json({ error: `Akses ditolak untuk menambah faktur ${d.ledgerType}.` });
      return;
    }

    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO ar_ap_items (id, tenant_id, company_id, ledger_type, counterparty_name, invoice_number, issue_date, due_date, currency_code, amount_decimal, paid_decimal, credit_risk_rating, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      d.tenantId,
      d.companyId,
      d.ledgerType,
      d.counterpartyName,
      d.invoiceNumber,
      d.issueDate,
      d.dueDate,
      d.currencyCode,
      d.amountDecimal,
      d.paidDecimal ?? '0.00',
      d.creditRiskRating ?? 'LOW',
      d.status ?? 'OPEN'
    );

    recordAuditLog(db, {
      tenantId: d.tenantId,
      companyId: d.companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: `CREATE_${d.ledgerType}_ITEM`,
      entity: 'ar_ap_item',
      entityId: id,
      after: d,
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.status(201).json({ id });
  });

  // Budgets
  router.get('/planning/budgets', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'planning', 'view');
    if (!scope) return;
    res.json({ budgets: loadBudgets(db, scope.tenantId, scope.companyIds) });
  });

  router.post('/planning/budgets', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      periodCode: z.string().min(4),
      categoryName: z.string().min(2),
      accountNature: z.enum(['REVENUE', 'EXPENSE', 'CAPEX']),
      currencyCode: z.enum(CURRENCIES),
      budgetDecimal: positiveDecimalStr,
      actualDecimal: positiveDecimalStr,
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Input anggaran tidak valid.' });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'planning', 'create')) {
      res.status(403).json({ error: 'Akses ditolak untuk menambah anggaran.' });
      return;
    }
    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO budgets (id, tenant_id, company_id, period_code, category_name, account_nature, currency_code, budget_decimal, actual_decimal)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, d.tenantId, d.companyId, d.periodCode, d.categoryName, d.accountNature, d.currencyCode, d.budgetDecimal, d.actualDecimal);

    recordAuditLog(db, {
      tenantId: d.tenantId,
      companyId: d.companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'CREATE_BUDGET_LINE',
      entity: 'budget',
      entityId: id,
      after: d,
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.status(201).json({ id });
  });

  // Financial Statement Input upsert (needed for Indirect Cash Flow & Ratios)
  router.post('/planning/statement-inputs', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      periodCode: z.string().min(4),
      currencyCode: z.enum(CURRENCIES),
      revenue: decimalStr,
      cogs: decimalStr,
      opex: decimalStr,
      depreciation: decimalStr,
      amortization: decimalStr,
      interestExpense: decimalStr,
      taxExpense: decimalStr,
      netIncome: decimalStr,
      nonCashExpenses: decimalStr,
      nonCashGains: decimalStr,
      changeInOperatingWorkingCapital: decimalStr,
      currentAssets: decimalStr,
      inventory: decimalStr,
      prepaidExpenses: decimalStr,
      tradeReceivables: decimalStr,
      tradePayables: decimalStr,
      currentLiabilities: decimalStr,
      totalDebt: decimalStr,
      totalEquity: decimalStr,
      capex: decimalStr,
      periodDays: z.number().int().min(1).max(366),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Input laporan keuangan tidak valid.', details: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'planning', 'update')) {
      res.status(403).json({ error: 'Akses ditolak untuk memperbarui input laporan keuangan.' });
      return;
    }

    const id = crypto.randomUUID();
    const nopat = new Decimal(d.netIncome).plus(new Decimal(d.interestExpense)).toFixed(2);
    const invCap = new Decimal(d.totalDebt).plus(new Decimal(d.totalEquity)).toFixed(2);

    db.prepare(
      `INSERT INTO financial_statement_inputs (
        id, tenant_id, company_id, period_code, currency_code,
        revenue, cogs, opex, depreciation, amortization,
        interest_expense, tax_expense, net_income, non_cash_expenses, non_cash_gains,
        change_in_operating_working_capital, current_assets, inventory, prepaid_expenses,
        trade_receivables, trade_payables, current_liabilities, total_debt, total_equity,
        average_invested_capital, nopat, capex, credit_sales, credit_purchases, period_days, fixed_cost
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(company_id, period_code) DO UPDATE SET
        currency_code = excluded.currency_code,
        revenue = excluded.revenue, cogs = excluded.cogs, opex = excluded.opex,
        depreciation = excluded.depreciation, amortization = excluded.amortization,
        interest_expense = excluded.interest_expense, tax_expense = excluded.tax_expense,
        net_income = excluded.net_income, non_cash_expenses = excluded.non_cash_expenses,
        non_cash_gains = excluded.non_cash_gains,
        change_in_operating_working_capital = excluded.change_in_operating_working_capital,
        current_assets = excluded.current_assets, inventory = excluded.inventory,
        prepaid_expenses = excluded.prepaid_expenses, trade_receivables = excluded.trade_receivables,
        trade_payables = excluded.trade_payables, current_liabilities = excluded.current_liabilities,
        total_debt = excluded.total_debt, total_equity = excluded.total_equity,
        average_invested_capital = excluded.average_invested_capital, nopat = excluded.nopat,
        capex = excluded.capex, credit_sales = excluded.credit_sales,
        credit_purchases = excluded.credit_purchases, period_days = excluded.period_days,
        fixed_cost = excluded.fixed_cost, updated_at = datetime('now')`
    ).run(
      id,
      d.tenantId,
      d.companyId,
      d.periodCode,
      d.currencyCode,
      d.revenue,
      d.cogs,
      d.opex,
      d.depreciation,
      d.amortization,
      d.interestExpense,
      d.taxExpense,
      d.netIncome,
      d.nonCashExpenses,
      d.nonCashGains,
      d.changeInOperatingWorkingCapital,
      d.currentAssets,
      d.inventory,
      d.prepaidExpenses,
      d.tradeReceivables,
      d.tradePayables,
      d.currentLiabilities,
      d.totalDebt,
      d.totalEquity,
      invCap,
      nopat,
      d.capex,
      d.revenue,
      d.cogs,
      d.periodDays,
      d.opex
    );

    recordAuditLog(db, {
      tenantId: d.tenantId,
      companyId: d.companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'UPSERT_STATEMENT_INPUT',
      entity: 'financial_statement_input',
      entityId: `${d.companyId}:${d.periodCode}`,
      after: d,
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.status(200).json({ ok: true });
  });

  // Governance: Users, Roles, Audit Trail, Demo Sandbox
  router.get('/governance/users', requireAuth(db), (req: AuthedRequest, res) => {
    const tenantId = String(req.query.tenantId || '');
    if (!tenantId) {
      res.status(400).json({ error: 'tenantId wajib diisi' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, tenantId, null, 'governance', 'view') && !req.user!.isSuperAdmin) {
      res.status(403).json({ error: 'Akses ditolak untuk melihat daftar pengguna grup.' });
      return;
    }

    const rows = db
      .prepare(
        `SELECT u.id, u.id as user_id, u.email, COALESCE(u.username, '') as username, (u.pin_hash IS NOT NULL) as has_pin,
                u.full_name, u.is_super_admin, u.is_active,
                COALESCE(u.status, CASE WHEN u.is_active = 1 THEN 'ACTIVE' ELSE 'INACTIVE' END) as status,
                m.id as membership_id, m.role_code, m.scope, m.company_id, m.approval_limit_decimal
         FROM memberships m
         JOIN users u ON u.id = m.user_id
         WHERE m.tenant_id = ?`
      )
      .all(tenantId) as Array<Record<string, unknown>>;

    res.json({ users: rows });
  });

  router.post('/governance/users', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z
      .object({
        tenantId: z.string().min(1),
        groupId: z.string().nullable().optional(),
        companyId: z.string().nullable().optional(),
        fullName: z.string().min(2),
        username: z.string().min(2).max(60).optional(),
        email: z.string().email().optional(),
        password: z.string().min(8).optional(),
        pin: z
          .string()
          .regex(/^\d{4,8}$/, 'PIN harus 4 sampai 8 digit angka.')
          .optional(),
        roleCode: z.enum(Object.keys(RBAC_MATRIX) as [RoleCode, ...RoleCode[]]),
        scope: z.enum(['GROUP', 'COMPANY', 'BRANCH', 'DEPARTMENT', 'OWN']),
        approvalLimitDecimal: positiveDecimalStr.optional(),
      })
      .refine((d) => Boolean(d.password || d.pin), {
        message: 'PIN (4–8 digit) atau kata sandi wajib diisi.',
      });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Input pengguna & role tidak valid.', details: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, null, 'governance', 'administer') && !req.user!.isSuperAdmin) {
      res.status(403).json({ error: 'Akses ditolak: Hanya Admin yang dapat menambah pengguna dan mengatur role.' });
      return;
    }

    const baseSlug = (
      d.username?.trim() ||
      d.fullName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '.')
        .replace(/^\.+|\.+$/g, '') ||
      `user.${crypto.randomUUID().slice(0, 6)}`
    ).toLowerCase();

    const resolvedEmail = (d.email?.trim() || `${baseSlug}.${crypto.randomUUID().slice(0, 4)}@ctms.local`).toLowerCase();

    const existingUser = db
      .prepare(`SELECT id FROM users WHERE lower(email) = ? OR (username IS NOT NULL AND lower(username) = ?)`)
      .get(resolvedEmail, baseSlug) as { id: string } | undefined;
    const userId = existingUser?.id ?? crypto.randomUUID();
    const membershipId = crypto.randomUUID();

    db.exec('BEGIN IMMEDIATE');
    try {
      if (!existingUser) {
        const pwdHash = d.password ? hashPassword(d.password) : 'PIN_ONLY_LOCKED';
        const pinHash = d.pin ? hashPassword(d.pin) : null;
        db.prepare(
          `INSERT INTO users (id, email, username, full_name, password_hash, pin_hash, is_super_admin, is_active)
           VALUES (?, ?, ?, ?, ?, ?, 0, 1)`
        ).run(userId, resolvedEmail, d.username?.trim().toLowerCase() || baseSlug, d.fullName.trim(), pwdHash, pinHash);
      }

      db.prepare(
        `INSERT INTO memberships (id, tenant_id, user_id, group_id, company_id, role_code, scope, approval_limit_decimal)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        membershipId,
        d.tenantId,
        userId,
        d.groupId ?? null,
        d.scope === 'GROUP' ? null : d.companyId ?? null,
        d.roleCode,
        d.scope,
        d.approvalLimitDecimal ?? '0.00'
      );

      recordAuditLog(db, {
        tenantId: d.tenantId,
        companyId: d.companyId ?? null,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'ASSIGN_USER_ROLE',
        entity: 'membership',
        entityId: membershipId,
        after: { username: baseSlug, email: resolvedEmail, roleCode: d.roleCode, scope: d.scope, companyId: d.companyId },
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(400).json({ error: 'Gagal menambahkan pengguna/role. Pastikan username unik.', detail: String(err) });
      return;
    }

    res.status(201).json({ userId, membershipId });
  });

  router.get('/governance/audit-logs', requireAuth(db), (req: AuthedRequest, res) => {
    const tenantId = String(req.query.tenantId || '');
    if (!tenantId) {
      res.status(400).json({ error: 'tenantId wajib diisi' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, tenantId, null, 'governance', 'view') && !req.user!.isSuperAdmin) {
      res.status(403).json({ error: 'Akses ditolak untuk melihat audit trail.' });
      return;
    }
    const logs = db
      .prepare(`SELECT * FROM audit_logs WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 120`)
      .all(tenantId) as Array<Record<string, unknown>>;
    res.json({ logs });
  });

  router.post('/governance/seed-demo', requireAuth(db), (req: AuthedRequest, res) => {
    if (!req.user!.isSuperAdmin) {
      res.status(403).json({ error: 'Hanya Super Admin yang dapat membuat/mereset sandbox [DEMO].' });
      return;
    }
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = seedDemoSandbox(db, req.user!.id, req.user!.email, req.correlationId || '');
      db.exec('COMMIT');
      res.status(201).json(result);
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: 'Gagal menyemai sandbox [DEMO].', detail: String(err) });
    }
  });

  router.post('/demo/seed-full-simulation', requireAuth(db), (req: AuthedRequest, res) => {
    if (!req.user!.isSuperAdmin) {
      res.status(403).json({ error: 'Akses ditolak: Hanya admin workspace yang dapat memuat ulang simulasi penuh [DEMO].' });
      return;
    }
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = seedDemoSandbox(db, req.user!.id, req.user!.email, req.correlationId || '');
      db.exec('COMMIT');
      res.status(201).json(result);
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: 'Gagal memuat data simulasi penuh [DEMO].', detail: String(err) });
    }
  });

  router.get('/governance/backups/overview', requireAuth(db), (req: AuthedRequest, res) => {
    const tenantId = String(req.query.tenantId || '');
    if (!tenantId) {
      res.status(400).json({ error: 'Parameter tenantId wajib diisi.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, tenantId, null, 'governance', 'view') && !req.user!.isSuperAdmin) {
      res.status(403).json({ error: 'Akses ditolak untuk melihat status Backup & DR.' });
      return;
    }
    res.json(getBackupDrOverview(db, tenantId));
  });

  router.post('/governance/backups', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      verifyNow: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Payload snapshot backup tidak valid.' });
      return;
    }
    const { tenantId, verifyNow } = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, tenantId, null, 'governance', 'administer')) {
      res.status(403).json({ error: 'Hanya administrator yang dapat membuat snapshot backup database.' });
      return;
    }
    try {
      const out = createDatabaseBackup({
        db,
        tenantId,
        actorId: req.user!.id,
        verifyNow,
      });
      recordAuditLog(db, {
        tenantId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'CREATE_DATABASE_BACKUP',
        entity: 'backup_snapshots',
        entityId: String(out.snapshot.id),
        after: {
          fileName: out.snapshot.file_name,
          sizeBytes: out.snapshot.size_bytes,
          sha256: out.snapshot.sha256_hash,
          verified: Boolean(out.drill),
        },
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.status(201).json(out);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat snapshot backup.' });
    }
  });

  router.post('/governance/backups/:id/verify-restore', requireAuth(db), (req: AuthedRequest, res) => {
    const backupId = String(req.params.id);
    const tenantId = String(req.body?.tenantId || req.query.tenantId || '');
    if (!tenantId) {
      res.status(400).json({ error: 'Parameter tenantId wajib diisi.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, tenantId, null, 'governance', 'administer')) {
      res.status(403).json({ error: 'Hanya administrator yang dapat menjalankan uji restore DR.' });
      return;
    }
    try {
      const drill = verifyBackupRestoreDrill({
        db,
        tenantId,
        backupId,
        actorId: req.user!.id,
      });
      recordAuditLog(db, {
        tenantId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'EXECUTE_DR_RESTORE_DRILL',
        entity: 'dr_restore_drills',
        entityId: drill.id,
        after: {
          backupId,
          integrityStatus: drill.integrityStatus,
          rtoMs: drill.rtoMs,
          rpoMinutes: drill.rpoMinutes,
          slaPassed: drill.slaPassed,
        },
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.json(drill);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Uji restore DR gagal.' });
    }
  });

  router.get('/governance/backups/:id/download', requireAuth(db), (req: AuthedRequest, res) => {
    const backupId = String(req.params.id);
    const tenantId = String(req.query.tenantId || '');
    if (!tenantId) {
      res.status(400).json({ error: 'Parameter tenantId wajib diisi.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, tenantId, null, 'governance', 'administer')) {
      res.status(403).json({ error: 'Hanya administrator yang dapat mengunduh snapshot database.' });
      return;
    }
    try {
      const file = getAuthorizedBackupFile(db, tenantId, backupId);
      recordAuditLog(db, {
        tenantId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'DOWNLOAD_DATABASE_BACKUP',
        entity: 'backup_snapshots',
        entityId: backupId,
        after: { fileName: file.fileName, sizeBytes: file.sizeBytes },
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.setHeader('Content-Type', 'application/x-sqlite3');
      res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
      res.setHeader('X-Backup-SHA256', file.sha256Hash);
      res.sendFile(file.resolvedPath);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'File backup tidak tersedia.' });
    }
  });

  router.put('/governance/backups/policy', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      targetRpoMinutes: z.number().int().min(1).max(1440),
      targetRtoMs: z.number().int().min(500).max(600_000),
      retentionCount: z.number().int().min(1).max(50),
      autoVerifyEnabled: z.boolean(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Parameter kebijakan RPO/RTO tidak valid.' });
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, parsed.data.tenantId, null, 'governance', 'administer')) {
      res.status(403).json({ error: 'Hanya administrator yang dapat mengubah kebijakan DR.' });
      return;
    }
    const policy = updateDrPolicy({
      db,
      ...parsed.data,
      actorId: req.user!.id,
    });
    recordAuditLog(db, {
      tenantId: parsed.data.tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'UPDATE_DR_POLICY',
      entity: 'dr_policies',
      entityId: parsed.data.tenantId,
      after: policy,
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.json({ policy });
  });

  return router;
}

import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import Decimal from 'decimal.js';
import { Router } from 'express';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { CashFlowGrouping } from '../../lib/financial-engine/calculation-types';
import { RBAC_MATRIX } from '../../config/rbac';
import { ActionCode, CurrencyCode, ModuleCode, RoleCode, StandardApiErrorCode } from '../../types/ctms';
import { recordAuditLog } from '../db/database';
import {
  AuthedRequest,
  checkTenantCompanyPermission,
  getAccessibleCompanyIds,
  hashPassword,
  hashToken,
  requireAuth,
  verifyPassword,
} from '../security/auth';
import { createRateLimiter } from '../security/rateLimiter';
import { resolveScopeCompanyIds } from './coreRoutes';
import {
  getDetailedCashPositionForScope,
  getDirectCashFlowReportForScope,
  listBankMaster,
  listCashFlowCategories,
  listCurrencies,
  refreshCashPositionSnapshot,
} from '../services/phase1EnterpriseService';

const CURRENCIES = ['IDR', 'USD', 'SGD', 'EUR', 'JPY', 'CNY', 'AUD', 'GBP'] as const;
const ALL_MODULE_CODES: [ModuleCode, ...ModuleCode[]] = [
  'organization',
  'cash',
  'treasury',
  'planning',
  'budget',
  'forecast',
  'ar',
  'ap',
  'working_capital',
  'analysis',
  'scenarios',
  'macro',
  'ai_analyst',
  'risk',
  'approval',
  'consolidation',
  'reporting',
  'governance',
];
const ALL_ACTION_CODES: [ActionCode, ...ActionCode[]] = [
  'view',
  'create',
  'update',
  'delete',
  'submit',
  'approve',
  'reject',
  'publish',
  'run',
  'export',
  'reconcile',
  'lock',
  'unlock',
  'administer',
];

function getAttachmentBaseDir(): string {
  if (process.env.CTMS_ATTACHMENT_DIR) {
    return path.resolve(process.env.CTMS_ATTACHMENT_DIR);
  }
  if (process.env.VERCEL === '1') {
    return path.join(os.tmpdir(), 'ctms-attachments');
  }
  return path.resolve(process.cwd(), 'data', 'attachments');
}

function validateAttachmentMagicBytes(mimeType: string, buf: Buffer): boolean {
  if (mimeType === 'application/pdf') {
    return buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (mimeType === 'image/png') {
    return (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (mimeType === 'image/jpeg') {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  return false;
}

const positiveDecimalStr = z.string().refine((val) => {
  try {
    const num = new Decimal(val);
    return num.isFinite() && num.greaterThanOrEqualTo(0);
  } catch {
    return false;
  }
}, 'Angka desimal tidak boleh negatif.');

function sendApiError(
  res: { status: (code: number) => { json: (body: unknown) => void } },
  httpStatus: number,
  code: StandardApiErrorCode,
  message: string,
  details?: unknown
) {
  res.status(httpStatus).json({ code, error: message, ...(details ? { details } : {}) });
}

export function createPhase1Routes(db: DatabaseSync): Router {
  const router = Router();
  const writeLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 60, keyPrefix: 'phase1-write' });

  // 1. Authenticated User Profile & Password Management
  router.get('/auth/profile', requireAuth(db), (req: AuthedRequest, res) => {
    res.json({ profile: req.user });
  });

  router.patch('/auth/profile', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({ fullName: z.string().min(2).max(120) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Nama lengkap minimal 2 karakter.');
      return;
    }
    db.prepare(`UPDATE users SET full_name = ? WHERE id = ?`).run(parsed.data.fullName.trim(), req.user!.id);
    const primaryTenantId = req.user!.memberships[0]?.tenantId ?? 'SYSTEM';
    recordAuditLog(db, {
      tenantId: primaryTenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'UPDATE_PROFILE',
      entity: 'user',
      entityId: req.user!.id,
      after: { fullName: parsed.data.fullName.trim() },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.json({ ok: true, fullName: parsed.data.fullName.trim() });
  });

  router.post('/auth/change-password', requireAuth(db), writeLimiter, (req: AuthedRequest, res) => {
    const schema = z.object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(8).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Kata sandi baru minimal 8 karakter.');
      return;
    }

    const row = db.prepare(`SELECT password_hash FROM users WHERE id = ?`).get(req.user!.id) as
      | { password_hash: string }
      | undefined;
    if (!row || !verifyPassword(parsed.data.currentPassword, row.password_hash)) {
      sendApiError(res, 401, 'UNAUTHENTICATED', 'Kata sandi saat ini tidak sesuai.');
      return;
    }

    db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(
      hashPassword(parsed.data.newPassword),
      req.user!.id
    );
    const primaryTenantId = req.user!.memberships[0]?.tenantId ?? 'SYSTEM';
    recordAuditLog(db, {
      tenantId: primaryTenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'CHANGE_PASSWORD',
      entity: 'user',
      entityId: req.user!.id,
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.json({ ok: true });
  });

  // Self-service PIN setup / update (4-8 digit numeric PIN)
  router.post('/auth/change-pin', requireAuth(db), writeLimiter, (req: AuthedRequest, res) => {
    const schema = z.object({
      currentPin: z.string().regex(/^\d{4,8}$/).optional(),
      newPin: z.string().regex(/^\d{4,8}$/, 'PIN baru harus 4 sampai 8 digit angka.'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'PIN baru harus terdiri dari 4 sampai 8 digit angka.');
      return;
    }

    const row = db.prepare(`SELECT pin_hash FROM users WHERE id = ?`).get(req.user!.id) as
      | { pin_hash: string | null }
      | undefined;
    if (!row) {
      sendApiError(res, 404, 'NOT_FOUND', 'Pengguna tidak ditemukan.');
      return;
    }
    if (row.pin_hash && (!parsed.data.currentPin || !verifyPassword(parsed.data.currentPin, row.pin_hash))) {
      sendApiError(res, 401, 'UNAUTHENTICATED', 'PIN saat ini tidak sesuai.');
      return;
    }

    db.prepare(`UPDATE users SET pin_hash = ? WHERE id = ?`).run(hashPassword(parsed.data.newPin), req.user!.id);
    const primaryTenantId = req.user!.memberships[0]?.tenantId ?? 'SYSTEM';
    recordAuditLog(db, {
      tenantId: primaryTenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'CHANGE_PIN',
      entity: 'user',
      entityId: req.user!.id,
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.json({ ok: true, hasPin: true });
  });

  // Admin PIN reset for a team member
  router.post('/governance/users/:id/reset-pin', requireAuth(db), writeLimiter, (req: AuthedRequest, res) => {
    const targetUserId = String(req.params.id);
    const schema = z.object({
      tenantId: z.string().min(1),
      newPin: z.string().regex(/^\d{4,8}$/, 'PIN harus 4 sampai 8 digit angka.'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'PIN harus 4 sampai 8 digit angka.');
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, parsed.data.tenantId, null, 'governance', 'administer') && !req.user!.isSuperAdmin) {
      sendApiError(res, 403, 'FORBIDDEN', 'Hanya Admin yang dapat mengatur atau mereset PIN pengguna.');
      return;
    }
    const target = db.prepare(`SELECT id, email FROM users WHERE id = ?`).get(targetUserId) as
      | { id: string; email: string }
      | undefined;
    if (!target) {
      sendApiError(res, 404, 'NOT_FOUND', 'Pengguna tidak ditemukan.');
      return;
    }

    db.prepare(`UPDATE users SET pin_hash = ? WHERE id = ?`).run(hashPassword(parsed.data.newPin), targetUserId);
    recordAuditLog(db, {
      tenantId: parsed.data.tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'RESET_USER_PIN',
      entity: 'user',
      entityId: targetUserId,
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.json({ ok: true, userId: targetUserId });
  });

  // Forgot / Reset Password (Single-Use Token in password_reset_tokens)
  router.post('/auth/forgot-password', writeLimiter, (req: AuthedRequest, res) => {
    const schema = z.object({
      identifier: z.string().min(1).max(160).optional(),
      email: z.string().min(1).max(160).optional(),
    });
    const parsed = schema.safeParse(req.body);
    const rawId = (parsed.data?.identifier || parsed.data?.email || '').trim().toLowerCase();
    if (!parsed.success || !rawId) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Email atau username wajib diisi.');
      return;
    }

    const userRow = db
      .prepare(
        `SELECT id, email, is_active, COALESCE(status, CASE WHEN is_active = 1 THEN 'ACTIVE' ELSE 'INACTIVE' END) as status
         FROM users WHERE lower(email) = ? OR lower(username) = ? LIMIT 1`
      )
      .get(rawId, rawId) as { id: string; email: string; is_active: number; status: string } | undefined;

    let devResetToken: string | undefined;
    if (userRow && userRow.is_active === 1 && userRow.status === 'ACTIVE') {
      const rawToken = crypto.randomBytes(24).toString('hex');
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
      db.prepare(
        `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)`
      ).run(crypto.randomUUID(), userRow.id, tokenHash, expiresAt);

      const m = db.prepare(`SELECT tenant_id FROM memberships WHERE user_id = ? LIMIT 1`).get(userRow.id) as
        | { tenant_id: string }
        | undefined;
      if (m) {
        recordAuditLog(db, {
          tenantId: m.tenant_id,
          actorId: userRow.id,
          actorEmail: userRow.email,
          action: 'REQUEST_PASSWORD_RESET',
          entity: 'user',
          entityId: userRow.id,
          ipAddress: req.ip,
          correlationId: req.correlationId || '',
        });
      }
      if (process.env.NODE_ENV !== 'production') {
        devResetToken = rawToken;
      }
    }

    res.json({
      ok: true,
      message: 'Jika akun terdaftar dan aktif, token reset kata sandi telah dibuat.',
      ...(devResetToken ? { devResetToken } : {}),
    });
  });

  router.post('/auth/reset-password', writeLimiter, (req: AuthedRequest, res) => {
    const schema = z.object({
      token: z.string().min(12),
      newPassword: z.string().min(8).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Token dan kata sandi baru minimal 8 karakter wajib diisi.');
      return;
    }

    const tokenHash = hashToken(parsed.data.token.trim());
    const tokenRow = db
      .prepare(`SELECT id, user_id, expires_at, used_at FROM password_reset_tokens WHERE token_hash = ? LIMIT 1`)
      .get(tokenHash) as { id: string; user_id: string; expires_at: string; used_at: string | null } | undefined;

    if (!tokenRow || tokenRow.used_at || new Date(tokenRow.expires_at).getTime() <= Date.now()) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Token reset kata sandi tidak valid, sudah digunakan, atau kedaluwarsa.');
      return;
    }

    const userRow = db
      .prepare(
        `SELECT id, email, is_active, COALESCE(status, CASE WHEN is_active = 1 THEN 'ACTIVE' ELSE 'INACTIVE' END) as status
         FROM users WHERE id = ?`
      )
      .get(tokenRow.user_id) as { id: string; email: string; is_active: number; status: string } | undefined;
    if (!userRow || !userRow.is_active || userRow.status !== 'ACTIVE') {
      sendApiError(res, 403, 'FORBIDDEN', 'Akun pengguna tidak aktif.');
      return;
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(hashPassword(parsed.data.newPassword), userRow.id);
      db.prepare(`UPDATE password_reset_tokens SET used_at = datetime('now') WHERE id = ?`).run(tokenRow.id);
      db.prepare(`UPDATE user_sessions SET revoked_at = datetime('now') WHERE user_id = ?`).run(userRow.id);

      const m = db.prepare(`SELECT tenant_id FROM memberships WHERE user_id = ? LIMIT 1`).get(userRow.id) as
        | { tenant_id: string }
        | undefined;
      if (m) {
        recordAuditLog(db, {
          tenantId: m.tenant_id,
          actorId: userRow.id,
          actorEmail: userRow.email,
          action: 'RESET_PASSWORD_SUCCESS',
          entity: 'user',
          entityId: userRow.id,
          ipAddress: req.ip,
          correlationId: req.correlationId || '',
        });
      }
      db.exec('COMMIT');
    } catch {
      db.exec('ROLLBACK');
      sendApiError(res, 500, 'DATABASE_ERROR', 'Gagal mereset kata sandi.');
      return;
    }

    res.json({ ok: true });
  });

  // 2. User Lifecycle Administration (Activate/Deactivate/Suspend & Dynamic RBAC Matrix)
  router.patch('/governance/users/:id/status', requireAuth(db), (req: AuthedRequest, res) => {
    const targetUserId = String(req.params.id);
    const schema = z.object({
      tenantId: z.string().min(1),
      status: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Status pengguna harus ACTIVE, INACTIVE, atau SUSPENDED.');
      return;
    }
    const { tenantId, status } = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, tenantId, null, 'governance', 'administer') && !req.user!.isSuperAdmin) {
      sendApiError(res, 403, 'FORBIDDEN', 'Hanya Admin yang dapat mengubah status pengguna.');
      return;
    }
    if (targetUserId === req.user!.id && status !== 'ACTIVE') {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Tidak dapat menonaktifkan atau menangguhkan akun sendiri.');
      return;
    }

    const target = db
      .prepare(
        `SELECT id, email, is_active, COALESCE(status, CASE WHEN is_active = 1 THEN 'ACTIVE' ELSE 'INACTIVE' END) as status
         FROM users WHERE id = ?`
      )
      .get(targetUserId) as { id: string; email: string; is_active: number; status: string } | undefined;
    if (!target) {
      sendApiError(res, 404, 'NOT_FOUND', 'Pengguna tidak ditemukan.');
      return;
    }

    const nextActive = status === 'ACTIVE' ? 1 : 0;
    db.prepare(`UPDATE users SET status = ?, is_active = ? WHERE id = ?`).run(status, nextActive, targetUserId);
    if (nextActive === 0) {
      db.prepare(`UPDATE user_sessions SET revoked_at = datetime('now') WHERE user_id = ?`).run(targetUserId);
    }

    recordAuditLog(db, {
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'UPDATE_USER_STATUS',
      entity: 'user',
      entityId: targetUserId,
      before: { status: target.status, isActive: target.is_active === 1 },
      after: { status, isActive: nextActive === 1 },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.json({ id: targetUserId, status, isActive: nextActive === 1 });
  });

  router.post('/governance/users/:id/toggle-active', requireAuth(db), (req: AuthedRequest, res) => {
    const targetUserId = String(req.params.id);
    const tenantId = String(req.body?.tenantId || '');
    if (!tenantId) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'tenantId wajib diisi.');
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, tenantId, null, 'governance', 'administer') && !req.user!.isSuperAdmin) {
      sendApiError(res, 403, 'FORBIDDEN', 'Hanya Admin yang dapat mengaktifkan atau menonaktifkan pengguna.');
      return;
    }
    if (targetUserId === req.user!.id) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Tidak dapat menonaktifkan akun sendiri.');
      return;
    }

    const target = db.prepare(`SELECT id, email, is_active FROM users WHERE id = ?`).get(targetUserId) as
      | { id: string; email: string; is_active: number }
      | undefined;
    if (!target) {
      sendApiError(res, 404, 'NOT_FOUND', 'Pengguna tidak ditemukan.');
      return;
    }

    const nextActive = target.is_active === 1 ? 0 : 1;
    const nextStatus = nextActive === 1 ? 'ACTIVE' : 'INACTIVE';
    db.prepare(`UPDATE users SET is_active = ?, status = ? WHERE id = ?`).run(nextActive, nextStatus, targetUserId);
    if (nextActive === 0) {
      db.prepare(`UPDATE user_sessions SET revoked_at = datetime('now') WHERE user_id = ?`).run(targetUserId);
    }

    recordAuditLog(db, {
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: nextActive === 1 ? 'ACTIVATE_USER' : 'DEACTIVATE_USER',
      entity: 'user',
      entityId: targetUserId,
      before: { isActive: target.is_active === 1 },
      after: { isActive: nextActive === 1, status: nextStatus },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.json({ id: targetUserId, isActive: nextActive === 1, status: nextStatus });
  });

  router.get('/governance/rbac', requireAuth(db), (req: AuthedRequest, res) => {
    const tenantId = String(req.query.tenantId || '');
    if (!tenantId) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'tenantId wajib diisi.');
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, tenantId, null, 'governance', 'view') && !req.user!.isSuperAdmin) {
      sendApiError(res, 403, 'FORBIDDEN', 'Akses ditolak untuk melihat matriks RBAC.');
      return;
    }

    const rows = db
      .prepare(`SELECT role_code, module_code, action_code, allowed FROM tenant_role_permissions WHERE tenant_id = ?`)
      .all(tenantId) as Array<{ role_code: string; module_code: string; action_code: string; allowed: number }>;

    res.json({
      matrix: RBAC_MATRIX,
      overrides: rows.map((r) => ({
        roleCode: r.role_code,
        moduleCode: r.module_code,
        actionCode: r.action_code,
        allowed: r.allowed === 1,
      })),
    });
  });

  router.put('/governance/rbac/permission', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      roleCode: z.enum(Object.keys(RBAC_MATRIX) as [RoleCode, ...RoleCode[]]),
      moduleCode: z.enum(ALL_MODULE_CODES),
      actionCode: z.enum(ALL_ACTION_CODES),
      allowed: z.boolean().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Input konfigurasi izin RBAC tidak valid.');
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, null, 'governance', 'administer') && !req.user!.isSuperAdmin) {
      sendApiError(res, 403, 'FORBIDDEN', 'Hanya Admin yang dapat mengubah izin role dinamis.');
      return;
    }
    if (d.roleCode === 'SUPER_ADMIN' && d.moduleCode === 'governance' && d.actionCode === 'administer' && d.allowed === false) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Izin administrator SUPER_ADMIN tidak dapat dicabut.');
      return;
    }

    const prev = db
      .prepare(
        `SELECT allowed FROM tenant_role_permissions WHERE tenant_id = ? AND role_code = ? AND module_code = ? AND action_code = ?`
      )
      .get(d.tenantId, d.roleCode, d.moduleCode, d.actionCode) as { allowed: number } | undefined;

    if (d.allowed === null) {
      db.prepare(
        `DELETE FROM tenant_role_permissions WHERE tenant_id = ? AND role_code = ? AND module_code = ? AND action_code = ?`
      ).run(d.tenantId, d.roleCode, d.moduleCode, d.actionCode);
    } else {
      db.prepare(
        `INSERT INTO tenant_role_permissions (id, tenant_id, role_code, module_code, action_code, allowed, updated_by, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(tenant_id, role_code, module_code, action_code)
         DO UPDATE SET allowed = excluded.allowed, updated_by = excluded.updated_by, updated_at = datetime('now')`
      ).run(crypto.randomUUID(), d.tenantId, d.roleCode, d.moduleCode, d.actionCode, d.allowed ? 1 : 0, req.user!.id);
    }

    recordAuditLog(db, {
      tenantId: d.tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'UPDATE_ROLE_PERMISSION',
      entity: 'tenant_role_permission',
      entityId: `${d.roleCode}:${d.moduleCode}:${d.actionCode}`,
      before: prev ? { allowed: prev.allowed === 1 } : null,
      after: { roleCode: d.roleCode, moduleCode: d.moduleCode, actionCode: d.actionCode, allowed: d.allowed },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.json({ ok: true, roleCode: d.roleCode, moduleCode: d.moduleCode, actionCode: d.actionCode, allowed: d.allowed });
  });

  router.patch('/governance/memberships/:id', requireAuth(db), (req: AuthedRequest, res) => {
    const membershipId = String(req.params.id);
    const schema = z.object({
      tenantId: z.string().min(1),
      roleCode: z.enum(Object.keys(RBAC_MATRIX) as [RoleCode, ...RoleCode[]]),
      scope: z.enum(['GROUP', 'COMPANY', 'BRANCH', 'DEPARTMENT', 'OWN']),
      companyId: z.string().nullable().optional(),
      branchId: z.string().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Input pembaruan membership tidak valid.');
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, null, 'governance', 'administer') && !req.user!.isSuperAdmin) {
      sendApiError(res, 403, 'FORBIDDEN', 'Akses ditolak untuk mengubah role pengguna.');
      return;
    }

    const existing = db.prepare(`SELECT * FROM memberships WHERE id = ? AND tenant_id = ?`).get(membershipId, d.tenantId) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      sendApiError(res, 404, 'NOT_FOUND', 'Membership tidak ditemukan pada tenant ini.');
      return;
    }
    if (String(existing.user_id) === req.user!.id && !req.user!.isSuperAdmin) {
      sendApiError(res, 403, 'FORBIDDEN', 'Pengguna tidak dapat mengubah role/izin dirinya sendiri.');
      return;
    }

    db.prepare(
      `UPDATE memberships SET role_code = ?, scope = ?, company_id = ?, branch_id = ? WHERE id = ?`
    ).run(
      d.roleCode,
      d.scope,
      d.scope === 'GROUP' ? null : d.companyId ?? null,
      d.branchId ?? null,
      membershipId
    );

    recordAuditLog(db, {
      tenantId: d.tenantId,
      companyId: d.companyId ?? null,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'UPDATE_MEMBERSHIP_ROLE',
      entity: 'membership',
      entityId: membershipId,
      before: { roleCode: existing.role_code, scope: existing.scope, companyId: existing.company_id },
      after: { roleCode: d.roleCode, scope: d.scope, companyId: d.companyId ?? null },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.json({ id: membershipId, roleCode: d.roleCode, scope: d.scope });
  });

  // 3. Extended Organization Structure (Branches, Departments, Business Units, Cost/Profit Centers, Fiscal Periods)
  router.get('/org/structure', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'organization', 'view');
    if (!scope) return;
    const ph = scope.companyIds.map(() => '?').join(',');

    const branches = db
      .prepare(`SELECT * FROM branches WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY name ASC`)
      .all(scope.tenantId, ...scope.companyIds);
    const departments = db
      .prepare(`SELECT * FROM departments WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY name ASC`)
      .all(scope.tenantId, ...scope.companyIds);
    const businessUnits = db
      .prepare(`SELECT * FROM business_units WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY name ASC`)
      .all(scope.tenantId, ...scope.companyIds);
    const costCenters = db
      .prepare(`SELECT * FROM cost_centers WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY code ASC`)
      .all(scope.tenantId, ...scope.companyIds);
    const profitCenters = db
      .prepare(`SELECT * FROM profit_centers WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY code ASC`)
      .all(scope.tenantId, ...scope.companyIds);
    const legalEntities = db
      .prepare(`SELECT * FROM legal_entities WHERE tenant_id = ? AND company_id IN (${ph}) ORDER BY name ASC`)
      .all(scope.tenantId, ...scope.companyIds);

    res.json({ branches, departments, businessUnits, costCenters, profitCenters, legalEntities });
  });

  router.post('/org/branches', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      name: z.string().min(2).max(120),
      code: z.string().min(2).max(24),
      city: z.string().max(80).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Input cabang tidak valid.', parsed.error.flatten());
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'organization', 'create')) {
      sendApiError(res, 403, 'COMPANY_ACCESS_DENIED', 'Akses ditolak untuk menambah cabang.');
      return;
    }

    const id = crypto.randomUUID();
    try {
      db.prepare(
        `INSERT INTO branches (id, tenant_id, company_id, name, code, city) VALUES (?, ?, ?, ?, ?, ?)`
      ).run(id, d.tenantId, d.companyId, d.name.trim(), d.code.trim().toUpperCase(), d.city?.trim() ?? '');

      recordAuditLog(db, {
        tenantId: d.tenantId,
        companyId: d.companyId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'CREATE_BRANCH',
        entity: 'branch',
        entityId: id,
        after: d,
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.status(201).json({ id, name: d.name.trim(), code: d.code.trim().toUpperCase() });
    } catch {
      sendApiError(res, 409, 'DUPLICATE_RECORD', 'Kode cabang sudah digunakan pada perusahaan ini.');
    }
  });

  router.post('/org/departments', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      branchId: z.string().nullable().optional(),
      name: z.string().min(2).max(120),
      costCenterCode: z.string().min(2).max(24),
      profitCenterCode: z.string().max(24).nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Input departemen / cost center tidak valid.');
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'organization', 'create')) {
      sendApiError(res, 403, 'COMPANY_ACCESS_DENIED', 'Akses ditolak untuk menambah departemen.');
      return;
    }
    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO departments (id, tenant_id, company_id, branch_id, name, cost_center_code, profit_center_code)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(id, d.tenantId, d.companyId, d.branchId ?? null, d.name.trim(), d.costCenterCode.trim().toUpperCase(), d.profitCenterCode ?? null);

    recordAuditLog(db, {
      tenantId: d.tenantId,
      companyId: d.companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'CREATE_DEPARTMENT',
      entity: 'department',
      entityId: id,
      after: d,
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.status(201).json({ id });
  });

  router.post('/org/fiscal-periods', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      periodCode: z.string().regex(/^\d{4}-\d{2}$/),
      startDate: z.string().min(10),
      endDate: z.string().min(10),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Format periode fiskal harus YYYY-MM dengan tanggal mulai dan akhir valid.');
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'organization', 'create')) {
      sendApiError(res, 403, 'COMPANY_ACCESS_DENIED', 'Akses ditolak untuk membuat periode fiskal.');
      return;
    }
    const id = crypto.randomUUID();
    try {
      db.prepare(
        `INSERT INTO fiscal_periods (id, tenant_id, company_id, period_code, start_date, end_date, status)
         VALUES (?, ?, ?, ?, ?, ?, 'OPEN')`
      ).run(id, d.tenantId, d.companyId, d.periodCode, d.startDate, d.endDate);
      recordAuditLog(db, {
        tenantId: d.tenantId,
        companyId: d.companyId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'CREATE_FISCAL_PERIOD',
        entity: 'fiscal_period',
        entityId: id,
        after: d,
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.status(201).json({ id });
    } catch {
      sendApiError(res, 409, 'DUPLICATE_RECORD', 'Periode fiskal sudah ada untuk perusahaan ini.');
    }
  });

  // Extended Organization Hierarchy CRUD (Tenant, Corporate Groups, Companies, Branches, Business Units, Cost/Profit Centers)
  router.patch('/org/tenant', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      name: z.string().min(2).max(120).optional(),
      defaultCurrency: z.enum(CURRENCIES).optional(),
      timezone: z.string().min(3).max(60).optional(),
      fiscalYearStartMonth: z.number().int().min(1).max(12).optional(),
      status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Input pengaturan tenant tidak valid.');
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, null, 'organization', 'update') && !req.user!.isSuperAdmin) {
      sendApiError(res, 403, 'FORBIDDEN', 'Akses ditolak untuk mengubah profil tenant.');
      return;
    }
    const existing = db.prepare(`SELECT * FROM tenants WHERE id = ?`).get(d.tenantId) as Record<string, unknown> | undefined;
    if (!existing) {
      sendApiError(res, 404, 'NOT_FOUND', 'Tenant tidak ditemukan.');
      return;
    }

    db.prepare(
      `UPDATE tenants SET name = ?, default_currency = ?, timezone = ?, fiscal_year_start_month = ?, status = ? WHERE id = ?`
    ).run(
      d.name?.trim() ?? String(existing.name),
      d.defaultCurrency ?? String(existing.default_currency),
      d.timezone?.trim() ?? String(existing.timezone || 'Asia/Jakarta'),
      d.fiscalYearStartMonth ?? Number(existing.fiscal_year_start_month || 1),
      d.status ?? String(existing.status || 'ACTIVE'),
      d.tenantId
    );

    recordAuditLog(db, {
      tenantId: d.tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'UPDATE_TENANT',
      entity: 'tenant',
      entityId: d.tenantId,
      before: { name: existing.name, timezone: existing.timezone, defaultCurrency: existing.default_currency },
      after: d,
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.json({ ok: true });
  });

  router.post('/org/corporate-groups', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      name: z.string().min(2).max(120),
      code: z.string().min(2).max(24),
      reportingCurrency: z.enum(CURRENCIES),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Input corporate group tidak valid.');
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, null, 'organization', 'create') && !req.user!.isSuperAdmin) {
      sendApiError(res, 403, 'FORBIDDEN', 'Akses ditolak untuk membuat corporate group.');
      return;
    }
    const id = crypto.randomUUID();
    try {
      db.prepare(
        `INSERT INTO corporate_groups (id, tenant_id, name, code, reporting_currency, is_demo)
         VALUES (?, ?, ?, ?, ?, (SELECT is_demo FROM tenants WHERE id = ?))`
      ).run(id, d.tenantId, d.name.trim(), d.code.trim().toUpperCase(), d.reportingCurrency, d.tenantId);

      recordAuditLog(db, {
        tenantId: d.tenantId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'CREATE_CORPORATE_GROUP',
        entity: 'corporate_group',
        entityId: id,
        after: d,
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.status(201).json({ id });
    } catch {
      sendApiError(res, 409, 'DUPLICATE_RECORD', 'Kode corporate group sudah digunakan.');
    }
  });

  router.patch('/org/corporate-groups/:id', requireAuth(db), (req: AuthedRequest, res) => {
    const groupId = String(req.params.id);
    const schema = z.object({
      name: z.string().min(2).max(120).optional(),
      reportingCurrency: z.enum(CURRENCIES).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Input pembaruan corporate group tidak valid.');
      return;
    }
    const existing = db.prepare(`SELECT * FROM corporate_groups WHERE id = ?`).get(groupId) as Record<string, unknown> | undefined;
    if (!existing) {
      sendApiError(res, 404, 'NOT_FOUND', 'Corporate group tidak ditemukan.');
      return;
    }
    const tenantId = String(existing.tenant_id);
    if (!checkTenantCompanyPermission(req.user!, tenantId, null, 'organization', 'update') && !req.user!.isSuperAdmin) {
      sendApiError(res, 403, 'FORBIDDEN', 'Akses ditolak.');
      return;
    }
    db.prepare(`UPDATE corporate_groups SET name = ?, reporting_currency = ? WHERE id = ?`).run(
      parsed.data.name?.trim() ?? String(existing.name),
      parsed.data.reportingCurrency ?? String(existing.reporting_currency),
      groupId
    );
    recordAuditLog(db, {
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'UPDATE_CORPORATE_GROUP',
      entity: 'corporate_group',
      entityId: groupId,
      before: { name: existing.name, reportingCurrency: existing.reporting_currency },
      after: parsed.data,
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.json({ id: groupId, ok: true });
  });

  router.patch('/org/companies/:id', requireAuth(db), (req: AuthedRequest, res) => {
    const companyId = String(req.params.id);
    const schema = z.object({
      name: z.string().min(2).max(120).optional(),
      legalEntityName: z.string().min(2).max(160).optional(),
      taxId: z.string().max(40).optional(),
      industryCode: z.string().min(2).optional(),
      baseCurrency: z.enum(CURRENCIES).optional(),
      fiscalYearStartMonth: z.number().int().min(1).max(12).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Input pembaruan perusahaan tidak valid.');
      return;
    }
    const existing = db.prepare(`SELECT * FROM companies WHERE id = ?`).get(companyId) as Record<string, unknown> | undefined;
    if (!existing) {
      sendApiError(res, 404, 'NOT_FOUND', 'Perusahaan tidak ditemukan.');
      return;
    }
    const tenantId = String(existing.tenant_id);
    if (!checkTenantCompanyPermission(req.user!, tenantId, companyId, 'organization', 'update')) {
      sendApiError(res, 403, 'COMPANY_ACCESS_DENIED', 'Akses ditolak untuk memperbarui perusahaan ini.');
      return;
    }
    const d = parsed.data;
    db.prepare(
      `UPDATE companies SET name = ?, legal_entity_name = ?, tax_id = ?, industry_code = ?, base_currency = ?, fiscal_year_start_month = ? WHERE id = ?`
    ).run(
      d.name?.trim() ?? String(existing.name),
      d.legalEntityName?.trim() ?? String(existing.legal_entity_name),
      d.taxId !== undefined ? d.taxId.trim() : String(existing.tax_id ?? ''),
      d.industryCode ?? String(existing.industry_code),
      d.baseCurrency ?? String(existing.base_currency),
      d.fiscalYearStartMonth ?? Number(existing.fiscal_year_start_month),
      companyId
    );
    recordAuditLog(db, {
      tenantId,
      companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'UPDATE_COMPANY',
      entity: 'company',
      entityId: companyId,
      before: { name: existing.name, legalEntityName: existing.legal_entity_name, taxId: existing.tax_id },
      after: d,
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.json({ id: companyId, ok: true });
  });

  router.patch('/org/branches/:id', requireAuth(db), (req: AuthedRequest, res) => {
    const branchId = String(req.params.id);
    const schema = z.object({
      name: z.string().min(2).max(120).optional(),
      city: z.string().max(80).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Input pembaruan cabang tidak valid.');
      return;
    }
    const existing = db.prepare(`SELECT * FROM branches WHERE id = ?`).get(branchId) as Record<string, unknown> | undefined;
    if (!existing) {
      sendApiError(res, 404, 'NOT_FOUND', 'Cabang tidak ditemukan.');
      return;
    }
    const tenantId = String(existing.tenant_id);
    const companyId = String(existing.company_id);
    if (!checkTenantCompanyPermission(req.user!, tenantId, companyId, 'organization', 'update')) {
      sendApiError(res, 403, 'COMPANY_ACCESS_DENIED', 'Akses ditolak untuk mengubah cabang ini.');
      return;
    }
    db.prepare(`UPDATE branches SET name = ?, city = ? WHERE id = ?`).run(
      parsed.data.name?.trim() ?? String(existing.name),
      parsed.data.city !== undefined ? parsed.data.city.trim() : String(existing.city ?? ''),
      branchId
    );
    res.json({ id: branchId, ok: true });
  });

  router.post('/org/business-units', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      code: z.string().min(2).max(24),
      name: z.string().min(2).max(120),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Input Business Unit tidak valid.');
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'organization', 'create')) {
      sendApiError(res, 403, 'COMPANY_ACCESS_DENIED', 'Akses ditolak.');
      return;
    }
    const id = crypto.randomUUID();
    try {
      db.prepare(`INSERT INTO business_units (id, tenant_id, company_id, code, name, status) VALUES (?, ?, ?, ?, ?, 'ACTIVE')`).run(
        id,
        d.tenantId,
        d.companyId,
        d.code.trim().toUpperCase(),
        d.name.trim()
      );
      res.status(201).json({ id });
    } catch {
      sendApiError(res, 409, 'DUPLICATE_RECORD', 'Kode Business Unit sudah digunakan.');
    }
  });

  router.patch('/org/business-units/:id', requireAuth(db), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const schema = z.object({
      name: z.string().min(2).max(120).optional(),
      status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Input tidak valid.');
      return;
    }
    const existing = db.prepare(`SELECT * FROM business_units WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      sendApiError(res, 404, 'NOT_FOUND', 'Business Unit tidak ditemukan.');
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, String(existing.tenant_id), String(existing.company_id), 'organization', 'update')) {
      sendApiError(res, 403, 'COMPANY_ACCESS_DENIED', 'Akses ditolak.');
      return;
    }
    db.prepare(`UPDATE business_units SET name = ?, status = ? WHERE id = ?`).run(
      parsed.data.name?.trim() ?? String(existing.name),
      parsed.data.status ?? String(existing.status),
      id
    );
    res.json({ id, ok: true });
  });

  router.post('/org/cost-centers', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      departmentId: z.string().nullable().optional(),
      code: z.string().min(2).max(24),
      name: z.string().min(2).max(120),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Input Cost Center tidak valid.');
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'organization', 'create')) {
      sendApiError(res, 403, 'COMPANY_ACCESS_DENIED', 'Akses ditolak.');
      return;
    }
    const id = crypto.randomUUID();
    try {
      db.prepare(
        `INSERT INTO cost_centers (id, tenant_id, company_id, department_id, code, name, status) VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE')`
      ).run(id, d.tenantId, d.companyId, d.departmentId ?? null, d.code.trim().toUpperCase(), d.name.trim());
      res.status(201).json({ id });
    } catch {
      sendApiError(res, 409, 'DUPLICATE_RECORD', 'Kode Cost Center sudah digunakan.');
    }
  });

  router.patch('/org/cost-centers/:id', requireAuth(db), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const schema = z.object({
      name: z.string().min(2).max(120).optional(),
      status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Input tidak valid.');
      return;
    }
    const existing = db.prepare(`SELECT * FROM cost_centers WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      sendApiError(res, 404, 'NOT_FOUND', 'Cost Center tidak ditemukan.');
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, String(existing.tenant_id), String(existing.company_id), 'organization', 'update')) {
      sendApiError(res, 403, 'COMPANY_ACCESS_DENIED', 'Akses ditolak.');
      return;
    }
    db.prepare(`UPDATE cost_centers SET name = ?, status = ? WHERE id = ?`).run(
      parsed.data.name?.trim() ?? String(existing.name),
      parsed.data.status ?? String(existing.status),
      id
    );
    res.json({ id, ok: true });
  });

  router.post('/org/profit-centers', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      businessUnitId: z.string().nullable().optional(),
      code: z.string().min(2).max(24),
      name: z.string().min(2).max(120),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Input Profit Center tidak valid.');
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'organization', 'create')) {
      sendApiError(res, 403, 'COMPANY_ACCESS_DENIED', 'Akses ditolak.');
      return;
    }
    const id = crypto.randomUUID();
    try {
      db.prepare(
        `INSERT INTO profit_centers (id, tenant_id, company_id, business_unit_id, code, name, status) VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE')`
      ).run(id, d.tenantId, d.companyId, d.businessUnitId ?? null, d.code.trim().toUpperCase(), d.name.trim());
      res.status(201).json({ id });
    } catch {
      sendApiError(res, 409, 'DUPLICATE_RECORD', 'Kode Profit Center sudah digunakan.');
    }
  });

  // 4. Master Data Endpoints (Currencies, Banks, Payment Methods, Categories, Counterparties, Chart of Accounts)
  router.get('/master-data/reference', requireAuth(db), (_req, res) => {
    const paymentMethods = db.prepare(`SELECT * FROM payment_methods ORDER BY name ASC`).all();
    res.json({
      currencies: listCurrencies(db),
      banks: listBankMaster(db),
      cashFlowCategories: listCashFlowCategories(db),
      paymentMethods,
    });
  });

  router.post('/master-data/banks', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      code: z.string().min(2).max(20),
      name: z.string().min(2).max(120),
      swiftCode: z.string().max(20).optional(),
      countryCode: z.string().min(2).max(4).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Input Bank Master tidak valid.');
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, null, 'organization', 'create') && !req.user!.isSuperAdmin) {
      sendApiError(res, 403, 'FORBIDDEN', 'Akses ditolak untuk menambah Bank Master.');
      return;
    }
    const id = crypto.randomUUID();
    try {
      db.prepare(`INSERT INTO bank_master (id, code, name, swift_code, country_code, is_active) VALUES (?, ?, ?, ?, ?, 1)`).run(
        id,
        d.code.trim().toUpperCase(),
        d.name.trim(),
        d.swiftCode?.trim().toUpperCase() ?? '',
        d.countryCode?.trim().toUpperCase() ?? 'ID'
      );
      res.status(201).json({ id });
    } catch {
      sendApiError(res, 409, 'DUPLICATE_RECORD', 'Kode bank sudah terdaftar.');
    }
  });

  router.patch('/master-data/banks/:id/status', requireAuth(db), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const tenantId = String(req.body?.tenantId || '');
    if (!tenantId || (!checkTenantCompanyPermission(req.user!, tenantId, null, 'organization', 'update') && !req.user!.isSuperAdmin)) {
      sendApiError(res, 403, 'FORBIDDEN', 'Akses ditolak.');
      return;
    }
    const bank = db.prepare(`SELECT id, is_active FROM bank_master WHERE id = ?`).get(id) as
      | { id: string; is_active: number }
      | undefined;
    if (!bank) {
      sendApiError(res, 404, 'NOT_FOUND', 'Bank master tidak ditemukan.');
      return;
    }
    const next = bank.is_active === 1 ? 0 : 1;
    db.prepare(`UPDATE bank_master SET is_active = ? WHERE id = ?`).run(next, id);
    res.json({ id, isActive: next === 1 });
  });

  router.patch('/master-data/currencies/:code/status', requireAuth(db), (req: AuthedRequest, res) => {
    const code = String(req.params.code).toUpperCase();
    const tenantId = String(req.body?.tenantId || '');
    if (!tenantId || (!checkTenantCompanyPermission(req.user!, tenantId, null, 'organization', 'update') && !req.user!.isSuperAdmin)) {
      sendApiError(res, 403, 'FORBIDDEN', 'Akses ditolak.');
      return;
    }
    const cur = db.prepare(`SELECT code, is_active FROM currencies WHERE code = ?`).get(code) as
      | { code: string; is_active: number }
      | undefined;
    if (!cur) {
      sendApiError(res, 404, 'NOT_FOUND', 'Mata uang tidak ditemukan.');
      return;
    }
    const next = cur.is_active === 1 ? 0 : 1;
    db.prepare(`UPDATE currencies SET is_active = ? WHERE code = ?`).run(next, code);
    res.json({ code, isActive: next === 1 });
  });

  router.get('/master-data/payment-methods', requireAuth(db), (_req, res) => {
    res.json({ paymentMethods: db.prepare(`SELECT * FROM payment_methods ORDER BY name ASC`).all() });
  });

  router.patch('/master-data/payment-methods/:id/status', requireAuth(db), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const tenantId = String(req.body?.tenantId || '');
    if (!tenantId || (!checkTenantCompanyPermission(req.user!, tenantId, null, 'organization', 'update') && !req.user!.isSuperAdmin)) {
      sendApiError(res, 403, 'FORBIDDEN', 'Akses ditolak.');
      return;
    }
    const pm = db.prepare(`SELECT id, is_active FROM payment_methods WHERE id = ?`).get(id) as
      | { id: string; is_active: number }
      | undefined;
    if (!pm) {
      sendApiError(res, 404, 'NOT_FOUND', 'Metode pembayaran tidak ditemukan.');
      return;
    }
    const next = pm.is_active === 1 ? 0 : 1;
    db.prepare(`UPDATE payment_methods SET is_active = ? WHERE id = ?`).run(next, id);
    res.json({ id, isActive: next === 1 });
  });

  router.post('/master-data/transaction-categories', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      categoryCode: z.string().min(2).max(40),
      categoryName: z.string().min(2).max(120),
      cashFlowSection: z.enum(['OPERATING', 'INVESTING', 'FINANCING']),
      directionRule: z.enum(['INFLOW', 'OUTFLOW', 'BOTH']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Input kategori arus kas tidak valid.');
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, null, 'organization', 'create') && !req.user!.isSuperAdmin) {
      sendApiError(res, 403, 'FORBIDDEN', 'Akses ditolak.');
      return;
    }
    const id = crypto.randomUUID();
    try {
      db.prepare(
        `INSERT INTO cash_flow_categories (id, category_code, category_name, cash_flow_section, direction_rule, is_active)
         VALUES (?, ?, ?, ?, ?, 1)`
      ).run(id, d.categoryCode.trim().toUpperCase(), d.categoryName.trim(), d.cashFlowSection, d.directionRule);
      res.status(201).json({ id });
    } catch {
      sendApiError(res, 409, 'DUPLICATE_RECORD', 'Kode kategori sudah ada.');
    }
  });

  router.patch('/master-data/transaction-categories/:id/status', requireAuth(db), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const tenantId = String(req.body?.tenantId || '');
    if (!tenantId || (!checkTenantCompanyPermission(req.user!, tenantId, null, 'organization', 'update') && !req.user!.isSuperAdmin)) {
      sendApiError(res, 403, 'FORBIDDEN', 'Akses ditolak.');
      return;
    }
    const cat = db.prepare(`SELECT id, is_active FROM cash_flow_categories WHERE id = ?`).get(id) as
      | { id: string; is_active: number }
      | undefined;
    if (!cat) {
      sendApiError(res, 404, 'NOT_FOUND', 'Kategori tidak ditemukan.');
      return;
    }
    const next = cat.is_active === 1 ? 0 : 1;
    db.prepare(`UPDATE cash_flow_categories SET is_active = ? WHERE id = ?`).run(next, id);
    res.json({ id, isActive: next === 1 });
  });

  // Chart of Accounts (COA) CRUD
  router.get('/master-data/coa', requireAuth(db), (req: AuthedRequest, res) => {
    const tenantId = String(req.query.tenantId || '');
    if (!tenantId) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'tenantId wajib diisi.');
      return;
    }
    const hasAccess =
      req.user!.isSuperAdmin ||
      getAccessibleCompanyIds(db, req.user!, tenantId, 'cash', 'view').length > 0 ||
      getAccessibleCompanyIds(db, req.user!, tenantId, 'organization', 'view').length > 0;
    if (!hasAccess) {
      sendApiError(res, 403, 'TENANT_ACCESS_DENIED', 'Akses ditolak untuk melihat Chart of Accounts tenant ini.');
      return;
    }

    const rows = db
      .prepare(`SELECT * FROM chart_of_accounts WHERE tenant_id = ? ORDER BY code ASC`)
      .all(tenantId) as Array<Record<string, unknown>>;

    res.json({
      accounts: rows.map((r) => ({
        id: String(r.id),
        tenantId: String(r.tenant_id),
        parentId: r.parent_id ? String(r.parent_id) : null,
        code: String(r.code),
        name: String(r.name),
        accountType: String(r.account_type),
        cashFlowSection: r.cash_flow_section ? String(r.cash_flow_section) : null,
        normalBalance: String(r.normal_balance),
        isHeader: Number(r.is_header) === 1,
        isActive: Number(r.is_active) === 1,
        description: String(r.description ?? ''),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      })),
    });
  });

  router.post('/master-data/coa', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      parentId: z.string().nullable().optional(),
      code: z.string().min(2).max(32),
      name: z.string().min(2).max(160),
      accountType: z.enum(['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE']),
      cashFlowSection: z.enum(['OPERATING', 'INVESTING', 'FINANCING']).nullable().optional(),
      normalBalance: z.enum(['DEBIT', 'CREDIT']).optional(),
      isHeader: z.boolean().optional(),
      description: z.string().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Input Chart of Accounts tidak valid.');
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, null, 'organization', 'create') && !req.user!.isSuperAdmin) {
      sendApiError(res, 403, 'FORBIDDEN', 'Akses ditolak untuk membuat akun COA.');
      return;
    }
    const defaultNormal = d.accountType === 'ASSET' || d.accountType === 'EXPENSE' ? 'DEBIT' : 'CREDIT';
    const id = crypto.randomUUID();
    try {
      db.prepare(
        `INSERT INTO chart_of_accounts (id, tenant_id, parent_id, code, name, account_type, cash_flow_section, normal_balance, is_header, is_active, description)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
      ).run(
        id,
        d.tenantId,
        d.parentId ?? null,
        d.code.trim().toUpperCase(),
        d.name.trim(),
        d.accountType,
        d.cashFlowSection ?? null,
        d.normalBalance ?? defaultNormal,
        d.isHeader ? 1 : 0,
        d.description?.trim() ?? ''
      );

      recordAuditLog(db, {
        tenantId: d.tenantId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'CREATE_COA',
        entity: 'chart_of_account',
        entityId: id,
        after: { code: d.code.trim().toUpperCase(), name: d.name.trim(), accountType: d.accountType },
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      res.status(201).json({ id, code: d.code.trim().toUpperCase() });
    } catch {
      sendApiError(res, 409, 'DUPLICATE_RECORD', 'Kode akun COA sudah terdaftar pada tenant ini.');
    }
  });

  router.patch('/master-data/coa/:id', requireAuth(db), (req: AuthedRequest, res) => {
    const coaId = String(req.params.id);
    const schema = z.object({
      name: z.string().min(2).max(160).optional(),
      accountType: z.enum(['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE']).optional(),
      cashFlowSection: z.enum(['OPERATING', 'INVESTING', 'FINANCING']).nullable().optional(),
      normalBalance: z.enum(['DEBIT', 'CREDIT']).optional(),
      isHeader: z.boolean().optional(),
      parentId: z.string().nullable().optional(),
      description: z.string().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Input pembaruan COA tidak valid.');
      return;
    }
    const existing = db.prepare(`SELECT * FROM chart_of_accounts WHERE id = ?`).get(coaId) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      sendApiError(res, 404, 'NOT_FOUND', 'Akun COA tidak ditemukan.');
      return;
    }
    const tenantId = String(existing.tenant_id);
    if (!checkTenantCompanyPermission(req.user!, tenantId, null, 'organization', 'update') && !req.user!.isSuperAdmin) {
      sendApiError(res, 403, 'FORBIDDEN', 'Akses ditolak untuk mengubah akun COA.');
      return;
    }
    const d = parsed.data;
    db.prepare(
      `UPDATE chart_of_accounts
       SET name = ?, account_type = ?, cash_flow_section = ?, normal_balance = ?, is_header = ?, parent_id = ?, description = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      d.name?.trim() ?? String(existing.name),
      d.accountType ?? String(existing.account_type),
      d.cashFlowSection !== undefined ? d.cashFlowSection : (existing.cash_flow_section ? String(existing.cash_flow_section) : null),
      d.normalBalance ?? String(existing.normal_balance),
      d.isHeader !== undefined ? (d.isHeader ? 1 : 0) : Number(existing.is_header),
      d.parentId !== undefined ? d.parentId : (existing.parent_id ? String(existing.parent_id) : null),
      d.description !== undefined ? d.description.trim() : String(existing.description ?? ''),
      coaId
    );
    recordAuditLog(db, {
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'UPDATE_COA',
      entity: 'chart_of_account',
      entityId: coaId,
      before: { name: existing.name, accountType: existing.account_type },
      after: d,
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.json({ id: coaId, ok: true });
  });

  router.patch('/master-data/coa/:id/status', requireAuth(db), (req: AuthedRequest, res) => {
    const coaId = String(req.params.id);
    const existing = db.prepare(`SELECT * FROM chart_of_accounts WHERE id = ?`).get(coaId) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      sendApiError(res, 404, 'NOT_FOUND', 'Akun COA tidak ditemukan.');
      return;
    }
    const tenantId = String(existing.tenant_id);
    if (!checkTenantCompanyPermission(req.user!, tenantId, null, 'organization', 'update') && !req.user!.isSuperAdmin) {
      sendApiError(res, 403, 'FORBIDDEN', 'Akses ditolak.');
      return;
    }
    const nextActive = Number(existing.is_active) === 1 ? 0 : 1;
    if (nextActive === 0) {
      const refCnt = db
        .prepare(`SELECT COUNT(*) as cnt FROM cash_transactions WHERE coa_id = ?`)
        .get(coaId) as { cnt: number };
      if (refCnt.cnt > 0) {
        sendApiError(
          res,
          409,
          'TRANSACTION_INVALID_STATE',
          'Akun COA sudah digunakan pada transaksi kas sehingga tidak dapat dinonaktifkan.'
        );
        return;
      }
    }
    db.prepare(`UPDATE chart_of_accounts SET is_active = ?, updated_at = datetime('now') WHERE id = ?`).run(nextActive, coaId);
    recordAuditLog(db, {
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: nextActive === 1 ? 'ACTIVATE_COA' : 'DEACTIVATE_COA',
      entity: 'chart_of_account',
      entityId: coaId,
      before: { isActive: Number(existing.is_active) === 1 },
      after: { isActive: nextActive === 1 },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.json({ id: coaId, isActive: nextActive === 1 });
  });

  router.get('/master-data/counterparties', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'organization', 'view');
    if (!scope) return;
    const rows = db
      .prepare(`SELECT * FROM counterparty_master WHERE tenant_id = ? ORDER BY name ASC`)
      .all(scope.tenantId);
    res.json({ counterparties: rows });
  });

  router.post('/master-data/counterparties', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().nullable().optional(),
      code: z.string().min(2).max(24),
      name: z.string().min(2).max(120),
      counterpartyType: z.enum(['CUSTOMER', 'SUPPLIER', 'BANK', 'TAX_AUTHORITY', 'INTERCOMPANY', 'OTHER']),
      taxId: z.string().max(40).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Input counterparty tidak valid.');
      return;
    }
    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId ?? null, 'organization', 'create')) {
      sendApiError(res, 403, 'FORBIDDEN', 'Akses ditolak untuk membuat counterparty.');
      return;
    }
    const id = crypto.randomUUID();
    try {
      db.prepare(
        `INSERT INTO counterparty_master (id, tenant_id, company_id, code, name, counterparty_type, tax_id)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(id, d.tenantId, d.companyId ?? null, d.code.trim().toUpperCase(), d.name.trim(), d.counterpartyType, d.taxId ?? '');
      res.status(201).json({ id });
    } catch {
      sendApiError(res, 409, 'DUPLICATE_RECORD', 'Kode counterparty sudah terdaftar pada tenant ini.');
    }
  });

  router.patch('/master-data/counterparties/:id/status', requireAuth(db), (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const existing = db.prepare(`SELECT * FROM counterparty_master WHERE id = ?`).get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      sendApiError(res, 404, 'NOT_FOUND', 'Counterparty tidak ditemukan.');
      return;
    }
    const tenantId = String(existing.tenant_id);
    const companyId = existing.company_id ? String(existing.company_id) : null;
    if (!checkTenantCompanyPermission(req.user!, tenantId, companyId, 'organization', 'update') && !req.user!.isSuperAdmin) {
      sendApiError(res, 403, 'FORBIDDEN', 'Akses ditolak.');
      return;
    }
    const nextStatus = String(existing.status || 'ACTIVE') === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    db.prepare(`UPDATE counterparty_master SET status = ? WHERE id = ?`).run(nextStatus, id);
    res.json({ id, status: nextStatus });
  });

  // 5. Bank Account Update, Status Toggle & Protected Delete
  router.patch('/cash/accounts/:id', requireAuth(db), (req: AuthedRequest, res) => {
    const accountId = String(req.params.id);
    const acc = db.prepare(`SELECT * FROM bank_accounts WHERE id = ?`).get(accountId) as Record<string, unknown> | undefined;
    if (!acc) {
      sendApiError(res, 404, 'NOT_FOUND', 'Rekening bank tidak ditemukan.');
      return;
    }
    const tenantId = String(acc.tenant_id);
    const companyId = String(acc.company_id);
    if (!checkTenantCompanyPermission(req.user!, tenantId, companyId, 'cash', 'update')) {
      sendApiError(res, 403, 'COMPANY_ACCESS_DENIED', 'Akses ditolak untuk mengubah rekening bank.');
      return;
    }
    const schema = z.object({
      accountName: z.string().min(2).optional(),
      bankName: z.string().min(2).optional(),
      accountHolder: z.string().max(120).optional(),
      description: z.string().max(240).optional(),
      branchId: z.string().nullable().optional(),
      accountType: z.enum(['OPERATING', 'CASH_ON_HAND', 'ESCROW', 'TREASURY_POOL']).optional(),
      restrictedDecimal: positiveDecimalStr.optional(),
      blockedDecimal: positiveDecimalStr.optional(),
      minimumOperatingDecimal: positiveDecimalStr.optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Input pembaruan rekening bank tidak valid.');
      return;
    }
    const d = parsed.data;
    db.prepare(
      `UPDATE bank_accounts
       SET account_name = ?, bank_name = ?, account_holder = ?, description = ?, branch_id = ?, account_type = ?,
           restricted_decimal = ?, blocked_decimal = ?, minimum_operating_decimal = ?
       WHERE id = ?`
    ).run(
      d.accountName?.trim() ?? String(acc.account_name),
      d.bankName?.trim() ?? String(acc.bank_name),
      d.accountHolder !== undefined ? d.accountHolder.trim() : String(acc.account_holder ?? ''),
      d.description !== undefined ? d.description.trim() : String(acc.description ?? ''),
      d.branchId !== undefined ? d.branchId : (acc.branch_id ? String(acc.branch_id) : null),
      d.accountType ?? String(acc.account_type),
      d.restrictedDecimal ?? String(acc.restricted_decimal),
      d.blockedDecimal ?? String(acc.blocked_decimal),
      d.minimumOperatingDecimal ?? String(acc.minimum_operating_decimal),
      accountId
    );
    recordAuditLog(db, {
      tenantId,
      companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'UPDATE_BANK_ACCOUNT',
      entity: 'bank_account',
      entityId: accountId,
      before: { accountName: acc.account_name, bankName: acc.bank_name, restrictedDecimal: acc.restricted_decimal },
      after: d,
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.json({ id: accountId, ok: true });
  });

  router.patch('/cash/accounts/:id/status', requireAuth(db), (req: AuthedRequest, res) => {
    const accountId = String(req.params.id);
    const acc = db.prepare(`SELECT * FROM bank_accounts WHERE id = ?`).get(accountId) as Record<string, unknown> | undefined;
    if (!acc) {
      sendApiError(res, 404, 'NOT_FOUND', 'Rekening bank tidak ditemukan.');
      return;
    }
    const tenantId = String(acc.tenant_id);
    const companyId = String(acc.company_id);
    if (!checkTenantCompanyPermission(req.user!, tenantId, companyId, 'cash', 'update')) {
      sendApiError(res, 403, 'COMPANY_ACCESS_DENIED', 'Akses ditolak untuk mengubah status rekening bank.');
      return;
    }
    const nextStatus = String(acc.status || 'ACTIVE') === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    db.prepare(`UPDATE bank_accounts SET status = ? WHERE id = ?`).run(nextStatus, accountId);

    recordAuditLog(db, {
      tenantId,
      companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: nextStatus === 'ACTIVE' ? 'ACTIVATE_BANK_ACCOUNT' : 'DEACTIVATE_BANK_ACCOUNT',
      entity: 'bank_account',
      entityId: accountId,
      before: { status: acc.status || 'ACTIVE' },
      after: { status: nextStatus },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.json({ id: accountId, status: nextStatus });
  });

  router.delete('/cash/accounts/:id', requireAuth(db), (req: AuthedRequest, res) => {
    const accountId = String(req.params.id);
    const acc = db.prepare(`SELECT * FROM bank_accounts WHERE id = ?`).get(accountId) as Record<string, unknown> | undefined;
    if (!acc) {
      sendApiError(res, 404, 'NOT_FOUND', 'Rekening bank tidak ditemukan.');
      return;
    }
    const tenantId = String(acc.tenant_id);
    const companyId = String(acc.company_id);
    if (!checkTenantCompanyPermission(req.user!, tenantId, companyId, 'cash', 'delete')) {
      sendApiError(res, 403, 'COMPANY_ACCESS_DENIED', 'Akses ditolak untuk menghapus rekening bank.');
      return;
    }
    const txCount = db.prepare(`SELECT COUNT(*) as cnt FROM cash_transactions WHERE bank_account_id = ?`).get(accountId) as {
      cnt: number;
    };
    if (txCount.cnt > 0) {
      sendApiError(
        res,
        409,
        'TRANSACTION_INVALID_STATE',
        'Rekening yang sudah memiliki transaksi tidak dapat dihapus. Gunakan fitur Nonaktifkan rekening.'
      );
      return;
    }
    db.prepare(`DELETE FROM bank_accounts WHERE id = ?`).run(accountId);
    res.json({ ok: true });
  });

  // 6. Cash Transaction Draft Edit, Internal Transfer, Attachments, Submit, Cancel, Reverse
  router.patch('/cash/transactions/:id', requireAuth(db), (req: AuthedRequest, res) => {
    const txId = String(req.params.id);
    const tx = db.prepare(`SELECT * FROM cash_transactions WHERE id = ?`).get(txId) as Record<string, unknown> | undefined;
    if (!tx) {
      sendApiError(res, 404, 'NOT_FOUND', 'Transaksi tidak ditemukan.');
      return;
    }
    const tenantId = String(tx.tenant_id);
    const companyId = String(tx.company_id);
    if (!checkTenantCompanyPermission(req.user!, tenantId, companyId, 'cash', 'update')) {
      sendApiError(res, 403, 'COMPANY_ACCESS_DENIED', 'Akses ditolak untuk mengubah transaksi ini.');
      return;
    }
    if (String(tx.status) !== 'DRAFT') {
      sendApiError(res, 409, 'TRANSACTION_INVALID_STATE', 'Hanya transaksi berstatus DRAFT yang dapat diedit.');
      return;
    }
    if (Number(tx.is_internal_transfer) === 1) {
      sendApiError(res, 409, 'TRANSACTION_INVALID_STATE', 'Transfer antar rekening harus dibatalkan lalu dibuat ulang.');
      return;
    }

    const schema = z.object({
      bankAccountId: z.string().min(1).optional(),
      coaId: z.string().nullable().optional(),
      direction: z.enum(['INFLOW', 'OUTFLOW']).optional(),
      category: z.enum(['OPERATING', 'INVESTING', 'FINANCING']).optional(),
      directLineType: z.string().min(2).optional(),
      description: z.string().min(3).optional(),
      counterparty: z.string().min(1).optional(),
      referenceNumber: z.string().nullable().optional(),
      amountDecimal: positiveDecimalStr.optional(),
      transactionDate: z.string().min(8).optional(),
      valueDate: z.string().min(8).optional(),
      isIntercompany: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || (parsed.data.amountDecimal && new Decimal(parsed.data.amountDecimal).lessThanOrEqualTo(0))) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Input pembaruan transaksi tidak valid atau nominal <= 0.');
      return;
    }
    const d = parsed.data;
    const nextBankId = d.bankAccountId ?? String(tx.bank_account_id);
    const bank = db
      .prepare(`SELECT id, currency_code, status FROM bank_accounts WHERE id = ? AND tenant_id = ? AND company_id = ?`)
      .get(nextBankId, tenantId, companyId) as { id: string; currency_code: string; status: string } | undefined;
    if (!bank || bank.status === 'INACTIVE') {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Rekening bank tujuan tidak ditemukan atau tidak aktif.');
      return;
    }

    if (d.coaId) {
      const coa = db
        .prepare(`SELECT id, is_active FROM chart_of_accounts WHERE id = ? AND tenant_id = ?`)
        .get(d.coaId, tenantId) as { id: string; is_active: number } | undefined;
      if (!coa || coa.is_active !== 1) {
        sendApiError(res, 400, 'VALIDATION_ERROR', 'Akun COA tidak valid atau tidak aktif.');
        return;
      }
    }

    const nextDate = d.transactionDate ?? String(tx.transaction_date);
    const periodCode = nextDate.slice(0, 7);
    const period = db
      .prepare(`SELECT id, status FROM fiscal_periods WHERE company_id = ? AND period_code = ?`)
      .get(companyId, periodCode) as { id: string; status: string } | undefined;
    if (period && period.status === 'LOCKED') {
      sendApiError(res, 423, 'PERIOD_LOCKED', `Periode ${periodCode} berstatus LOCKED.`);
      return;
    }

    db.prepare(
      `UPDATE cash_transactions
       SET bank_account_id = ?, fiscal_period_id = ?, coa_id = ?, direction = ?, category = ?, direct_line_type = ?,
           description = ?, counterparty = ?, reference_number = ?, amount_decimal = ?, transaction_date = ?, value_date = ?,
           is_intercompany = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      nextBankId,
      period?.id ?? (tx.fiscal_period_id ? String(tx.fiscal_period_id) : null),
      d.coaId !== undefined ? d.coaId : (tx.coa_id ? String(tx.coa_id) : null),
      d.direction ?? String(tx.direction),
      d.category ?? String(tx.category),
      d.directLineType ?? String(tx.direct_line_type),
      d.description?.trim() ?? String(tx.description),
      d.counterparty?.trim() ?? String(tx.counterparty),
      d.referenceNumber !== undefined ? d.referenceNumber : (tx.reference_number ? String(tx.reference_number) : null),
      d.amountDecimal ?? String(tx.amount_decimal),
      nextDate,
      d.valueDate ?? nextDate,
      d.isIntercompany !== undefined ? (d.isIntercompany ? 1 : 0) : Number(tx.is_intercompany),
      txId
    );

    recordAuditLog(db, {
      tenantId,
      companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'UPDATE_CASH_TRANSACTION',
      entity: 'cash_transaction',
      entityId: txId,
      before: {
        description: tx.description,
        amountDecimal: tx.amount_decimal,
        transactionDate: tx.transaction_date,
        bankAccountId: tx.bank_account_id,
      },
      after: d,
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.json({ id: txId, ok: true });
  });

  router.get('/cash/transfers', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'cash', 'view');
    if (!scope) return;
    const ph = scope.companyIds.map(() => '?').join(',');
    const rows = db
      .prepare(
        `SELECT * FROM transaction_transfer_links
         WHERE tenant_id = ? AND company_id IN (${ph})
         ORDER BY transfer_date DESC, created_at DESC`
      )
      .all(scope.tenantId, ...scope.companyIds) as Array<Record<string, unknown>>;

    res.json({
      transfers: rows.map((r) => ({
        id: String(r.id),
        tenantId: String(r.tenant_id),
        companyId: String(r.company_id),
        fromBankAccountId: String(r.from_bank_account_id),
        toBankAccountId: String(r.to_bank_account_id),
        outflowTransactionId: String(r.outflow_transaction_id),
        inflowTransactionId: String(r.inflow_transaction_id),
        currencyCode: String(r.currency_code),
        amountDecimal: String(r.amount_decimal),
        transferDate: String(r.transfer_date),
        referenceNumber: r.reference_number ? String(r.reference_number) : null,
        status: String(r.status),
        createdBy: String(r.created_by),
        createdAt: String(r.created_at),
      })),
    });
  });

  router.post('/cash/transfers', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      fromBankAccountId: z.string().min(1),
      toBankAccountId: z.string().min(1),
      amountDecimal: positiveDecimalStr,
      transferDate: z.string().min(8),
      valueDate: z.string().optional(),
      description: z.string().min(3),
      referenceNumber: z.string().optional(),
      saveAsDraft: z.boolean().optional(),
      autoApprove: z.boolean().optional(),
      idempotencyKey: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || new Decimal(parsed.data.amountDecimal).lessThanOrEqualTo(0)) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Input transfer internal tidak valid atau nominal <= 0.');
      return;
    }
    const d = parsed.data;
    if (d.fromBankAccountId === d.toBankAccountId) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Rekening asal dan rekening tujuan transfer harus berbeda.');
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'cash', 'create')) {
      sendApiError(res, 403, 'COMPANY_ACCESS_DENIED', 'Akses ditolak untuk membuat transfer pada perusahaan ini.');
      return;
    }

    const fromBank = db
      .prepare(`SELECT * FROM bank_accounts WHERE id = ? AND tenant_id = ? AND company_id = ?`)
      .get(d.fromBankAccountId, d.tenantId, d.companyId) as Record<string, unknown> | undefined;
    const toBank = db
      .prepare(`SELECT * FROM bank_accounts WHERE id = ? AND tenant_id = ?`)
      .get(d.toBankAccountId, d.tenantId) as Record<string, unknown> | undefined;

    if (!fromBank || !toBank) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Rekening asal atau tujuan tidak ditemukan pada tenant ini.');
      return;
    }
    const toCompanyId = String(toBank.company_id);
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, toCompanyId, 'cash', 'create')) {
      sendApiError(res, 403, 'COMPANY_ACCESS_DENIED', 'Akses ditolak terhadap rekening tujuan transfer.');
      return;
    }
    if (String(fromBank.status) === 'INACTIVE' || String(toBank.status) === 'INACTIVE') {
      sendApiError(res, 400, 'TRANSACTION_INVALID_STATE', 'Kedua rekening transfer harus berstatus ACTIVE.');
      return;
    }
    if (String(fromBank.currency_code) !== String(toBank.currency_code)) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Transfer antar rekening wajib memiliki mata uang yang sama.');
      return;
    }

    const periodCode = d.transferDate.slice(0, 7);
    const period = db
      .prepare(`SELECT id, status FROM fiscal_periods WHERE company_id = ? AND period_code = ?`)
      .get(d.companyId, periodCode) as { id: string; status: string } | undefined;
    if (period && period.status === 'LOCKED') {
      sendApiError(res, 423, 'PERIOD_LOCKED', `Periode ${periodCode} berstatus LOCKED.`);
      return;
    }

    if (d.idempotencyKey) {
      const existing = db
        .prepare(`SELECT transfer_link_id FROM cash_transactions WHERE company_id = ? AND idempotency_key = ?`)
        .get(d.companyId, `${d.idempotencyKey}:OUT`) as { transfer_link_id: string | null } | undefined;
      if (existing?.transfer_link_id) {
        res.status(200).json({ transferLinkId: existing.transfer_link_id, deduplicated: true });
        return;
      }
    }

    const canDirectApprove =
      !d.saveAsDraft &&
      Boolean(d.autoApprove) &&
      checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'cash', 'approve');
    const status = d.saveAsDraft ? 'DRAFT' : canDirectApprove ? 'APPROVED' : 'PENDING_APPROVAL';

    const linkId = crypto.randomUUID();
    const outflowTxId = crypto.randomUUID();
    const inflowTxId = crypto.randomUUID();
    const currencyCode = String(fromBank.currency_code);
    const dateSlug = d.transferDate.replace(/-/g, '');
    const outNum = `TRF-OUT-${dateSlug}-${outflowTxId.slice(0, 5).toUpperCase()}`;
    const inNum = `TRF-IN-${dateSlug}-${inflowTxId.slice(0, 5).toUpperCase()}`;
    const valueDate = d.valueDate ?? d.transferDate;

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `INSERT INTO cash_transactions (
          id, tenant_id, company_id, bank_account_id, fiscal_period_id, transaction_number,
          direction, category, direct_line_type, description, counterparty, reference_number,
          currency_code, amount_decimal, transaction_date, value_date, is_intercompany,
          is_internal_transfer, transfer_link_id, status, source_type, maker_id, submitted_by, submitted_at, checker_id, approved_at, idempotency_key
        ) VALUES (?, ?, ?, ?, ?, ?, 'OUTFLOW', 'OPERATING', 'OTHER_CASH', ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 'INTERNAL_TRANSFER', ?, ?, ?, ?, ?, ?)`
      ).run(
        outflowTxId,
        d.tenantId,
        d.companyId,
        d.fromBankAccountId,
        period?.id ?? null,
        outNum,
        `[Transfer Keluar] ${d.description.trim()} -> ${String(toBank.account_name)}`,
        String(toBank.account_name),
        d.referenceNumber ?? null,
        currencyCode,
        d.amountDecimal,
        d.transferDate,
        valueDate,
        d.companyId !== toCompanyId ? 1 : 0,
        linkId,
        status,
        req.user!.id,
        status === 'DRAFT' ? null : req.user!.id,
        status === 'DRAFT' ? null : new Date().toISOString(),
        canDirectApprove ? req.user!.id : null,
        canDirectApprove ? new Date().toISOString() : null,
        d.idempotencyKey ? `${d.idempotencyKey}:OUT` : null
      );

      db.prepare(
        `INSERT INTO cash_transactions (
          id, tenant_id, company_id, bank_account_id, fiscal_period_id, transaction_number,
          direction, category, direct_line_type, description, counterparty, reference_number,
          currency_code, amount_decimal, transaction_date, value_date, is_intercompany,
          is_internal_transfer, transfer_link_id, status, source_type, maker_id, submitted_by, submitted_at, checker_id, approved_at, idempotency_key
        ) VALUES (?, ?, ?, ?, ?, ?, 'INFLOW', 'OPERATING', 'OTHER_CASH', ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 'INTERNAL_TRANSFER', ?, ?, ?, ?, ?, ?)`
      ).run(
        inflowTxId,
        d.tenantId,
        toCompanyId,
        d.toBankAccountId,
        period?.id ?? null,
        inNum,
        `[Transfer Masuk] ${d.description.trim()} <- ${String(fromBank.account_name)}`,
        String(fromBank.account_name),
        d.referenceNumber ?? null,
        currencyCode,
        d.amountDecimal,
        d.transferDate,
        valueDate,
        d.companyId !== toCompanyId ? 1 : 0,
        linkId,
        status,
        req.user!.id,
        status === 'DRAFT' ? null : req.user!.id,
        status === 'DRAFT' ? null : new Date().toISOString(),
        canDirectApprove ? req.user!.id : null,
        canDirectApprove ? new Date().toISOString() : null,
        d.idempotencyKey ? `${d.idempotencyKey}:IN` : null
      );

      db.prepare(
        `INSERT INTO transaction_transfer_links (
          id, tenant_id, company_id, from_bank_account_id, to_bank_account_id,
          outflow_transaction_id, inflow_transaction_id, currency_code, amount_decimal,
          transfer_date, reference_number, status, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        linkId,
        d.tenantId,
        d.companyId,
        d.fromBankAccountId,
        d.toBankAccountId,
        outflowTxId,
        inflowTxId,
        currencyCode,
        d.amountDecimal,
        d.transferDate,
        d.referenceNumber ?? null,
        status,
        req.user!.id
      );

      if (status === 'APPROVED') {
        const amt = new Decimal(d.amountDecimal);
        const nextFrom = new Decimal(String(fromBank.balance_decimal)).minus(amt);
        const nextTo = new Decimal(String(toBank.balance_decimal)).plus(amt);
        db.prepare(`UPDATE bank_accounts SET balance_decimal = ?, last_synced_at = datetime('now') WHERE id = ?`).run(
          nextFrom.toFixed(2),
          d.fromBankAccountId
        );
        db.prepare(`UPDATE bank_accounts SET balance_decimal = ?, last_synced_at = datetime('now') WHERE id = ?`).run(
          nextTo.toFixed(2),
          d.toBankAccountId
        );
      }

      recordAuditLog(db, {
        tenantId: d.tenantId,
        companyId: d.companyId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'CREATE_INTERNAL_TRANSFER',
        entity: 'transaction_transfer_link',
        entityId: linkId,
        after: {
          fromBankAccountId: d.fromBankAccountId,
          toBankAccountId: d.toBankAccountId,
          amountDecimal: d.amountDecimal,
          currencyCode,
          status,
        },
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      sendApiError(res, 500, 'DATABASE_ERROR', 'Gagal mencatat transfer antar rekening.', String(err));
      return;
    }

    res.status(201).json({ transferLinkId: linkId, outflowTransactionId: outflowTxId, inflowTransactionId: inflowTxId, status });
  });

  // Transaction Attachments Upload / List / Protected Download
  router.get('/cash/transactions/:id/attachments', requireAuth(db), (req: AuthedRequest, res) => {
    const txId = String(req.params.id);
    const tx = db.prepare(`SELECT id, tenant_id, company_id FROM cash_transactions WHERE id = ?`).get(txId) as
      | { id: string; tenant_id: string; company_id: string }
      | undefined;
    if (!tx) {
      sendApiError(res, 404, 'NOT_FOUND', 'Transaksi tidak ditemukan.');
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, tx.tenant_id, tx.company_id, 'cash', 'view')) {
      sendApiError(res, 403, 'COMPANY_ACCESS_DENIED', 'Akses ditolak.');
      return;
    }
    const rows = db
      .prepare(`SELECT * FROM transaction_attachments WHERE transaction_id = ? ORDER BY created_at DESC`)
      .all(txId) as Array<Record<string, unknown>>;

    res.json({
      attachments: rows.map((r) => ({
        id: String(r.id),
        tenantId: String(r.tenant_id),
        companyId: String(r.company_id),
        transactionId: String(r.transaction_id),
        fileName: String(r.file_name),
        mimeType: String(r.mime_type),
        fileSizeBytes: Number(r.file_size_bytes),
        sha256Checksum: String(r.sha256_checksum),
        uploadedBy: String(r.uploaded_by),
        createdAt: String(r.created_at),
      })),
    });
  });

  router.post('/cash/transactions/:id/attachments', requireAuth(db), writeLimiter, (req: AuthedRequest, res) => {
    const txId = String(req.params.id);
    const tx = db.prepare(`SELECT id, tenant_id, company_id FROM cash_transactions WHERE id = ?`).get(txId) as
      | { id: string; tenant_id: string; company_id: string }
      | undefined;
    if (!tx) {
      sendApiError(res, 404, 'NOT_FOUND', 'Transaksi tidak ditemukan.');
      return;
    }
    const canAttach =
      checkTenantCompanyPermission(req.user!, tx.tenant_id, tx.company_id, 'cash', 'create') ||
      checkTenantCompanyPermission(req.user!, tx.tenant_id, tx.company_id, 'cash', 'update');
    if (!canAttach) {
      sendApiError(res, 403, 'COMPANY_ACCESS_DENIED', 'Akses ditolak untuk mengunggah lampiran transaksi.');
      return;
    }

    const schema = z.object({
      fileName: z.string().min(1).max(180),
      mimeType: z.enum(['application/pdf', 'image/png', 'image/jpeg']),
      dataBase64: z.string().min(4),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Format lampiran tidak valid. Gunakan PDF, PNG, atau JPG/JPEG.');
      return;
    }
    const d = parsed.data;
    const rawB64 = d.dataBase64.includes(',') ? d.dataBase64.split(',').pop() || '' : d.dataBase64;
    const buf = Buffer.from(rawB64, 'base64');
    if (buf.length === 0 || buf.length > 5 * 1024 * 1024) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Ukuran file harus antara 1 byte dan maksimal 5 MB.');
      return;
    }
    if (!validateAttachmentMagicBytes(d.mimeType, buf)) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Isi file tidak cocok dengan tipe MIME yang diizinkan (PDF/PNG/JPEG).');
      return;
    }

    const ext = d.mimeType === 'application/pdf' ? 'pdf' : d.mimeType === 'image/png' ? 'png' : 'jpg';
    const attId = crypto.randomUUID();
    const baseDir = getAttachmentBaseDir();
    const targetDir = path.resolve(baseDir, tx.tenant_id, tx.id);
    const targetFile = path.resolve(targetDir, `${attId}.${ext}`);
    if (!targetFile.startsWith(baseDir + path.sep)) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Jalur penyimpanan lampiran tidak valid.');
      return;
    }

    fs.mkdirSync(targetDir, { recursive: true });
    fs.writeFileSync(targetFile, buf);

    const safeDisplayName = path.basename(d.fileName).replace(/[^\w.\-() ]+/g, '_') || `lampiran.${ext}`;
    const sha256 = crypto.createHash('sha256').update(buf).digest('hex');

    db.prepare(
      `INSERT INTO transaction_attachments (id, tenant_id, company_id, transaction_id, file_name, mime_type, file_size_bytes, storage_path, sha256_checksum, uploaded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(attId, tx.tenant_id, tx.company_id, tx.id, safeDisplayName, d.mimeType, buf.length, targetFile, sha256, req.user!.id);

    recordAuditLog(db, {
      tenantId: tx.tenant_id,
      companyId: tx.company_id,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'UPLOAD_TX_ATTACHMENT',
      entity: 'transaction_attachment',
      entityId: attId,
      after: { transactionId: tx.id, fileName: safeDisplayName, mimeType: d.mimeType, fileSizeBytes: buf.length },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.status(201).json({
      attachment: {
        id: attId,
        tenantId: tx.tenant_id,
        companyId: tx.company_id,
        transactionId: tx.id,
        fileName: safeDisplayName,
        mimeType: d.mimeType,
        fileSizeBytes: buf.length,
        sha256Checksum: sha256,
        uploadedBy: req.user!.id,
      },
    });
  });

  router.get('/cash/attachments/:attId/download', requireAuth(db), (req: AuthedRequest, res) => {
    const attId = String(req.params.attId);
    const att = db.prepare(`SELECT * FROM transaction_attachments WHERE id = ?`).get(attId) as
      | Record<string, unknown>
      | undefined;
    if (!att) {
      sendApiError(res, 404, 'NOT_FOUND', 'Lampiran tidak ditemukan.');
      return;
    }
    const tenantId = String(att.tenant_id);
    const companyId = String(att.company_id);
    if (!checkTenantCompanyPermission(req.user!, tenantId, companyId, 'cash', 'view')) {
      sendApiError(res, 403, 'COMPANY_ACCESS_DENIED', 'Akses ditolak untuk mengunduh lampiran ini.');
      return;
    }

    const baseDir = getAttachmentBaseDir();
    const resolvedPath = path.resolve(String(att.storage_path));
    if (!resolvedPath.startsWith(baseDir + path.sep) || !fs.existsSync(resolvedPath)) {
      sendApiError(res, 404, 'NOT_FOUND', 'File lampiran tidak tersedia di penyimpanan.');
      return;
    }

    const data = fs.readFileSync(resolvedPath);
    res.setHeader('Content-Type', String(att.mime_type));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${String(att.file_name).replace(/"/g, '')}"`);
    res.send(data);
  });

  // 7. Cash Transaction Lifecycle: Submit Draft, Cancel, Reverse Approved
  router.post('/cash/transactions/:id/submit', requireAuth(db), (req: AuthedRequest, res) => {
    const txId = String(req.params.id);
    const tx = db.prepare(`SELECT * FROM cash_transactions WHERE id = ?`).get(txId) as Record<string, unknown> | undefined;
    if (!tx) {
      sendApiError(res, 404, 'NOT_FOUND', 'Transaksi tidak ditemukan.');
      return;
    }
    const tenantId = String(tx.tenant_id);
    const companyId = String(tx.company_id);
    if (!checkTenantCompanyPermission(req.user!, tenantId, companyId, 'cash', 'submit')) {
      sendApiError(res, 403, 'FORBIDDEN', 'Anda tidak memiliki izin submit transaksi.');
      return;
    }
    if (String(tx.status) !== 'DRAFT') {
      sendApiError(res, 400, 'TRANSACTION_INVALID_STATE', 'Hanya transaksi berstatus DRAFT yang dapat diajukan.');
      return;
    }

    const linkId = tx.transfer_link_id ? String(tx.transfer_link_id) : null;
    if (linkId) {
      db.prepare(
        `UPDATE cash_transactions SET status = 'SUBMITTED', submitted_by = ?, submitted_at = datetime('now'), updated_at = datetime('now') WHERE transfer_link_id = ?`
      ).run(req.user!.id, linkId);
      db.prepare(`UPDATE transaction_transfer_links SET status = 'SUBMITTED' WHERE id = ?`).run(linkId);
    } else {
      db.prepare(
        `UPDATE cash_transactions SET status = 'SUBMITTED', submitted_by = ?, submitted_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`
      ).run(req.user!.id, txId);
    }

    recordAuditLog(db, {
      tenantId,
      companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'SUBMIT_CASH_TRANSACTION',
      entity: linkId ? 'transaction_transfer_link' : 'cash_transaction',
      entityId: linkId ?? txId,
      before: { status: 'DRAFT' },
      after: { status: 'SUBMITTED' },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.json({ id: txId, status: 'SUBMITTED', transferLinkId: linkId });
  });

  router.post('/cash/transactions/:id/cancel', requireAuth(db), (req: AuthedRequest, res) => {
    const txId = String(req.params.id);
    const tx = db.prepare(`SELECT * FROM cash_transactions WHERE id = ?`).get(txId) as Record<string, unknown> | undefined;
    if (!tx) {
      sendApiError(res, 404, 'NOT_FOUND', 'Transaksi tidak ditemukan.');
      return;
    }
    const tenantId = String(tx.tenant_id);
    const companyId = String(tx.company_id);
    if (!checkTenantCompanyPermission(req.user!, tenantId, companyId, 'cash', 'update')) {
      sendApiError(res, 403, 'FORBIDDEN', 'Akses ditolak untuk membatalkan transaksi.');
      return;
    }
    const st = String(tx.status);
    if (st !== 'DRAFT' && st !== 'SUBMITTED' && st !== 'PENDING_APPROVAL') {
      sendApiError(res, 400, 'TRANSACTION_INVALID_STATE', 'Transaksi yang sudah APPROVED/REJECTED tidak dapat dibatalkan langsung.');
      return;
    }

    const linkId = tx.transfer_link_id ? String(tx.transfer_link_id) : null;
    if (linkId) {
      db.prepare(`UPDATE cash_transactions SET status = 'CANCELLED', updated_at = datetime('now') WHERE transfer_link_id = ?`).run(linkId);
      db.prepare(`UPDATE transaction_transfer_links SET status = 'CANCELLED' WHERE id = ?`).run(linkId);
    } else {
      db.prepare(`UPDATE cash_transactions SET status = 'CANCELLED', updated_at = datetime('now') WHERE id = ?`).run(txId);
    }
    recordAuditLog(db, {
      tenantId,
      companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'CANCEL_CASH_TRANSACTION',
      entity: linkId ? 'transaction_transfer_link' : 'cash_transaction',
      entityId: linkId ?? txId,
      before: { status: st },
      after: { status: 'CANCELLED' },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });
    res.json({ id: txId, status: 'CANCELLED', transferLinkId: linkId });
  });

  router.post('/cash/transactions/:id/reverse', requireAuth(db), (req: AuthedRequest, res) => {
    const txId = String(req.params.id);
    const tx = db.prepare(`SELECT * FROM cash_transactions WHERE id = ?`).get(txId) as Record<string, unknown> | undefined;
    if (!tx) {
      sendApiError(res, 404, 'NOT_FOUND', 'Transaksi tidak ditemukan.');
      return;
    }
    const tenantId = String(tx.tenant_id);
    const companyId = String(tx.company_id);
    if (!checkTenantCompanyPermission(req.user!, tenantId, companyId, 'cash', 'approve')) {
      sendApiError(res, 403, 'FORBIDDEN', 'Hanya Approver berwenang yang dapat melakukan reversal transaksi.');
      return;
    }
    if (String(tx.status) !== 'APPROVED') {
      sendApiError(res, 400, 'TRANSACTION_INVALID_STATE', 'Hanya transaksi APPROVED yang dapat dibuatkan jurnal reversal.');
      return;
    }

    const reversalDir = String(tx.direction) === 'INFLOW' ? 'OUTFLOW' : 'INFLOW';
    const reversalId = crypto.randomUUID();
    const today = new Date().toISOString().slice(0, 10);

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `INSERT INTO cash_transactions (
          id, tenant_id, company_id, branch_id, department_id, bank_account_id, fiscal_period_id,
          transaction_number, direction, category, direct_line_type, description, counterparty,
          currency_code, amount_decimal, transaction_date, value_date, is_intercompany,
          status, source_type, maker_id, checker_id, approved_at, reversal_of_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'APPROVED', 'REVERSAL', ?, ?, datetime('now'), ?)`
      ).run(
        reversalId,
        tenantId,
        companyId,
        tx.branch_id ? String(tx.branch_id) : null,
        tx.department_id ? String(tx.department_id) : null,
        String(tx.bank_account_id),
        tx.fiscal_period_id ? String(tx.fiscal_period_id) : null,
        `REV-${reversalId.slice(0, 8).toUpperCase()}`,
        reversalDir,
        String(tx.category),
        String(tx.direct_line_type),
        `[REVERSAL] ${String(tx.description)}`,
        String(tx.counterparty),
        String(tx.currency_code),
        String(tx.amount_decimal),
        today,
        today,
        Number(tx.is_intercompany || 0),
        req.user!.id,
        req.user!.id,
        txId
      );

      const bank = db
        .prepare(`SELECT id, currency_code, balance_decimal FROM bank_accounts WHERE id = ?`)
        .get(String(tx.bank_account_id)) as { id: string; currency_code: string; balance_decimal: string } | undefined;

      if (bank && bank.currency_code === String(tx.currency_code)) {
        const curBal = new Decimal(bank.balance_decimal);
        const amt = new Decimal(String(tx.amount_decimal));
        const nextBal = reversalDir === 'INFLOW' ? curBal.plus(amt) : curBal.minus(amt);
        db.prepare(`UPDATE bank_accounts SET balance_decimal = ?, last_synced_at = datetime('now') WHERE id = ?`).run(
          nextBal.toFixed(2),
          bank.id
        );
      }

      recordAuditLog(db, {
        tenantId,
        companyId,
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'REVERSE_CASH_TRANSACTION',
        entity: 'cash_transaction',
        entityId: reversalId,
        before: { reversedTxId: txId, amount: tx.amount_decimal },
        after: { reversalId, direction: reversalDir },
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });

      db.exec('COMMIT');
    } catch {
      db.exec('ROLLBACK');
      sendApiError(res, 500, 'DATABASE_ERROR', 'Gagal memproses reversal transaksi.');
      return;
    }

    res.status(201).json({ id: reversalId, reversalOfId: txId, status: 'APPROVED' });
  });

  // 7. Cash Position Engine & Snapshots + Direct Cash Flow Report
  router.get('/cash/position', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'cash', 'view');
    if (!scope) return;
    const reportingCurrency = (String(req.query.currency || 'IDR') as CurrencyCode);
    const cutoffDate = String(req.query.cutoffDate || new Date().toISOString().slice(0, 10));
    const requiredLiquidity = req.query.requiredLiquidity ? String(req.query.requiredLiquidity) : null;

    const result = getDetailedCashPositionForScope({
      db,
      tenantId: scope.tenantId,
      companyIds: scope.companyIds,
      reportingCurrency,
      cutoffDate,
      requiredLiquidity,
    });
    res.json(result);
  });

  router.get('/cash/position/snapshots', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'cash', 'view');
    if (!scope) return;

    const rows = scope.selectedCompanyId
      ? db
          .prepare(
            `SELECT * FROM cash_position_snapshots WHERE tenant_id = ? AND company_id = ? ORDER BY snapshot_date DESC, calculated_at DESC LIMIT 30`
          )
          .all(scope.tenantId, scope.selectedCompanyId)
      : db
          .prepare(
            `SELECT * FROM cash_position_snapshots WHERE tenant_id = ? ORDER BY snapshot_date DESC, calculated_at DESC LIMIT 30`
          )
          .all(scope.tenantId);

    res.json({ snapshots: rows });
  });

  router.post('/cash/position/snapshots/refresh', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'cash', 'view');
    if (!scope) return;

    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().nullable().optional(),
      currency: z.enum(CURRENCIES).optional(),
      snapshotDate: z.string().optional(),
      requiredLiquidity: z.string().nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'Parameter snapshot tidak valid.');
      return;
    }

    const snapshot = refreshCashPositionSnapshot({
      db,
      tenantId: scope.tenantId,
      companyId: scope.selectedCompanyId,
      companyIds: scope.companyIds,
      reportingCurrency: parsed.data.currency ?? 'IDR',
      snapshotDate: parsed.data.snapshotDate ?? new Date().toISOString().slice(0, 10),
      requiredLiquidity: parsed.data.requiredLiquidity ?? null,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      correlationId: req.correlationId || '',
    });

    res.status(201).json({ snapshot });
  });

  router.get('/cash/cash-flow-report', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'cash', 'view');
    if (!scope) return;

    const reportingCurrency = (String(req.query.currency || 'IDR') as CurrencyCode);
    const groupingRaw = String(req.query.grouping || 'MONTHLY').toUpperCase();
    const grouping: CashFlowGrouping =
      groupingRaw === 'DAILY' ||
      groupingRaw === 'WEEKLY' ||
      groupingRaw === 'QUARTERLY' ||
      groupingRaw === 'ANNUAL'
        ? groupingRaw
        : 'MONTHLY';
    const startDate = String(req.query.startDate || '2026-01-01');
    const endDate = String(req.query.endDate || '2026-12-31');
    const excludeIntercompany = req.query.excludeIntercompany === 'true';
    const branchId = req.query.branchId ? String(req.query.branchId) : null;
    const category = req.query.category ? String(req.query.category).toUpperCase() : null;
    const search = req.query.search ? String(req.query.search) : null;

    const report = getDirectCashFlowReportForScope({
      db,
      tenantId: scope.tenantId,
      companyIds: scope.companyIds,
      reportingCurrency,
      grouping,
      startDate,
      endDate,
      excludeIntercompany,
      branchId,
      category,
      search,
    });
    res.json(report);
  });

  // 8. Filterable Audit Trail Search Endpoint
  router.get('/governance/audit-logs/search', requireAuth(db), (req: AuthedRequest, res) => {
    const tenantId = String(req.query.tenantId || '');
    if (!tenantId) {
      sendApiError(res, 400, 'VALIDATION_ERROR', 'tenantId wajib diisi.');
      return;
    }
    if (!checkTenantCompanyPermission(req.user!, tenantId, null, 'governance', 'view') && !req.user!.isSuperAdmin) {
      sendApiError(res, 403, 'FORBIDDEN', 'Akses ditolak untuk melihat audit trail.');
      return;
    }

    const conditions = ['tenant_id = ?'];
    const args: Array<string> = [tenantId];

    if (req.query.companyId) {
      conditions.push('company_id = ?');
      args.push(String(req.query.companyId));
    }
    if (req.query.action) {
      conditions.push('action = ?');
      args.push(String(req.query.action));
    }
    if (req.query.entity) {
      conditions.push('entity = ?');
      args.push(String(req.query.entity));
    }
    if (req.query.actorEmail) {
      conditions.push('LOWER(actor_email) LIKE ?');
      args.push(`%${String(req.query.actorEmail).toLowerCase()}%`);
    }
    if (req.query.startDate) {
      conditions.push('substr(created_at, 1, 10) >= ?');
      args.push(String(req.query.startDate));
    }
    if (req.query.endDate) {
      conditions.push('substr(created_at, 1, 10) <= ?');
      args.push(String(req.query.endDate));
    }

    const logs = db
      .prepare(`SELECT * FROM audit_logs WHERE ${conditions.join(' AND ')} ORDER BY created_at DESC LIMIT 200`)
      .all(...args);
    res.json({ logs });
  });

  return router;
}

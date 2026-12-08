import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { DatabaseSync } from 'node:sqlite';
import { hasRolePermission } from '../../config/rbac';
import { ActionCode, AuthenticatedUser, ModuleCode, RoleCode, UserMembership } from '../../types/ctms';

function getConfiguredSessionSecret(): string | null {
  const secret = process.env.SESSION_SECRET?.trim();
  return secret && secret.length >= 16 ? secret : null;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function hashToken(token: string): string {
  const configuredSecret = getConfiguredSessionSecret();
  if (configuredSecret) {
    return crypto.createHmac('sha256', configuredSecret).update(token).digest('hex');
  }
  // Opaque session tokens carry 288 bits of CSPRNG entropy (crypto.randomBytes(36));
  // a domain-separated SHA-256 digest provides full preimage resistance while keeping
  // unexpired sessions valid across server restarts when SESSION_SECRET is unset.
  return crypto.createHash('sha256').update('ctms-opaque-session-v1:').update(token).digest('hex');
}

export function issueSessionToken(db: DatabaseSync, userId: string): { token: string; expiresAt: string } {
  const rawToken = crypto.randomBytes(36).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  db.prepare(
    `INSERT INTO user_sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)`
  ).run(crypto.randomUUID(), userId, tokenHash, expiresAt);
  return { token: rawToken, expiresAt };
}

export function revokeSessionToken(db: DatabaseSync, rawToken: string): void {
  const tokenHash = hashToken(rawToken);
  db.prepare(`UPDATE user_sessions SET revoked_at = datetime('now') WHERE token_hash = ?`).run(tokenHash);
}

export function loadUserFromToken(db: DatabaseSync, rawToken: string): AuthenticatedUser | null {
  const tokenHash = hashToken(rawToken);
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.username, u.full_name, (u.pin_hash IS NOT NULL) as has_pin,
              u.is_super_admin, u.is_active, COALESCE(u.status, CASE WHEN u.is_active = 1 THEN 'ACTIVE' ELSE 'INACTIVE' END) as status,
              s.expires_at, s.revoked_at
       FROM user_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as
    | {
        id: string;
        email: string;
        username: string | null;
        full_name: string;
        has_pin: number;
        is_super_admin: number;
        is_active: number;
        status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
        expires_at: string;
        revoked_at: string | null;
      }
    | undefined;

  if (!row || row.revoked_at || !row.is_active || row.status !== 'ACTIVE') return null;
  if (new Date(row.expires_at).getTime() < Date.now()) return null;

  const memberships = db
    .prepare(
      `SELECT id, tenant_id, user_id, group_id, company_id, branch_id, department_id, role_code, scope, approval_limit_decimal
       FROM memberships WHERE user_id = ?`
    )
    .all(row.id) as Array<{
    id: string;
    tenant_id: string;
    user_id: string;
    group_id: string | null;
    company_id: string | null;
    branch_id: string | null;
    department_id: string | null;
    role_code: RoleCode;
    scope: UserMembership['scope'];
    approval_limit_decimal: string;
  }>;

  const customPermissions: AuthenticatedUser['customPermissions'] = {};
  const tenantIds = Array.from(new Set(memberships.map((m) => m.tenant_id)));
  if (tenantIds.length > 0) {
    const ph = tenantIds.map(() => '?').join(',');
    try {
      const overrideRows = db
        .prepare(
          `SELECT tenant_id, role_code, module_code, action_code, allowed
           FROM tenant_role_permissions WHERE tenant_id IN (${ph})`
        )
        .all(...tenantIds) as Array<{
        tenant_id: string;
        role_code: string;
        module_code: ModuleCode;
        action_code: ActionCode;
        allowed: number;
      }>;
      for (const ov of overrideRows) {
        const key = `${ov.tenant_id}:${ov.role_code}`;
        if (!customPermissions[key]) customPermissions[key] = {};
        if (!customPermissions[key][ov.module_code]) customPermissions[key][ov.module_code] = {};
        customPermissions[key][ov.module_code]![ov.action_code] = ov.allowed === 1;
      }
    } catch {
      // Table may not exist in legacy unit tests before migration 0011
    }
  }

  return {
    id: row.id,
    email: row.email,
    username: row.username ?? undefined,
    fullName: row.full_name,
    hasPin: row.has_pin === 1,
    isSuperAdmin: row.is_super_admin === 1,
    isActive: row.is_active === 1,
    status: row.status,
    customPermissions,
    memberships: memberships.map((m) => ({
      id: m.id,
      tenantId: m.tenant_id,
      userId: m.user_id,
      groupId: m.group_id,
      companyId: m.company_id,
      branchId: m.branch_id,
      departmentId: m.department_id,
      roleCode: m.role_code,
      scope: m.scope,
      approvalLimitDecimal: m.approval_limit_decimal,
    })),
  };
}

export interface AuthedRequest extends Request {
  user?: AuthenticatedUser;
  correlationId?: string;
}

export function extractBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  return token.length > 0 ? token : null;
}

export function attachCorrelationId(req: AuthedRequest, res: Response, next: NextFunction): void {
  const incoming = req.headers['x-correlation-id'];
  const cid = typeof incoming === 'string' && incoming.trim() ? incoming.trim() : crypto.randomUUID();
  req.correlationId = cid;
  res.setHeader('X-Correlation-Id', cid);
  next();
}

export function requireAuth(db: DatabaseSync) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Autentikasi diperlukan. Token sesi tidak ditemukan.' });
      return;
    }
    const user = loadUserFromToken(db, token);
    if (!user) {
      res.status(401).json({ error: 'Sesi tidak valid atau telah kedaluwarsa.' });
      return;
    }
    req.user = user;
    next();
  };
}

export function checkTenantCompanyPermission(
  user: AuthenticatedUser,
  tenantId: string,
  companyId: string | null,
  module: ModuleCode,
  action: ActionCode
): boolean {
  if (user.isSuperAdmin) return true;

  for (const m of user.memberships) {
    if (m.tenantId !== tenantId) continue;
    const overrides = user.customPermissions?.[`${tenantId}:${m.roleCode}`];
    if (!hasRolePermission(m.roleCode, module, action, overrides)) continue;

    if (m.scope === 'GROUP') return true;
    if (companyId === null) {
      // Group-level listing only if GROUP scope, or company-scoped caller filtering by own company
      return false;
    }
    if (m.companyId === companyId) return true;
  }
  return false;
}

export function getAccessibleCompanyIds(
  db: DatabaseSync,
  user: AuthenticatedUser,
  tenantId: string,
  module: ModuleCode,
  action: ActionCode
): string[] {
  if (user.isSuperAdmin) {
    const rows = db
      .prepare('SELECT id FROM companies WHERE tenant_id = ?')
      .all(tenantId) as Array<{ id: string }>;
    return rows.map((r) => r.id);
  }

  const allowed = new Set<string>();
  for (const m of user.memberships) {
    if (m.tenantId !== tenantId) continue;
    const overrides = user.customPermissions?.[`${tenantId}:${m.roleCode}`];
    if (!hasRolePermission(m.roleCode, module, action, overrides)) continue;

    if (m.scope === 'GROUP') {
      const rows = m.groupId
        ? (db
            .prepare('SELECT id FROM companies WHERE tenant_id = ? AND group_id = ?')
            .all(tenantId, m.groupId) as Array<{ id: string }>)
        : (db
            .prepare('SELECT id FROM companies WHERE tenant_id = ?')
            .all(tenantId) as Array<{ id: string }>);
      for (const r of rows) allowed.add(r.id);
    } else if (m.companyId) {
      allowed.add(m.companyId);
    }
  }
  return Array.from(allowed);
}

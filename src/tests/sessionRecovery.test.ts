import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDbForTesting, initDatabase } from '../server/db/database';
import {
  hashPassword,
  hashToken,
  issueSessionToken,
  loadUserFromToken,
  revokeSessionToken,
} from '../server/security/auth';
import {
  apiFetch,
  ApiError,
  registerSessionRefresher,
  setActiveSessionToken,
} from '../lib/apiClient';

describe('Session Token Stability & Client 401 Recovery', () => {
  const originalSessionSecret = process.env.SESSION_SECRET;

  afterEach(() => {
    if (originalSessionSecret === undefined) {
      delete process.env.SESSION_SECRET;
    } else {
      process.env.SESSION_SECRET = originalSessionSecret;
    }
    registerSessionRefresher(null);
    setActiveSessionToken(null);
    vi.restoreAllMocks();
  });

  it('produces deterministic SHA-256 hash when SESSION_SECRET is unset and HMAC-SHA256 when configured', () => {
    delete process.env.SESSION_SECRET;
    const sampleToken = 'sample-opaque-session-token-with-high-entropy-123456';
    const h1 = hashToken(sampleToken);
    const h2 = hashToken(sampleToken);
    expect(h1).toBe(h2);
    expect(h1).toHaveLength(64);
    expect(h1).not.toBe(sampleToken);

    process.env.SESSION_SECRET = 'configured-server-pepper-secret-32chars';
    const hHmac = hashToken(sampleToken);
    expect(hHmac).toHaveLength(64);
    expect(hHmac).not.toBe(h1);
  });

  it('enforces valid, revoked, expired, and unknown session tokens strictly', () => {
    delete process.env.SESSION_SECRET;
    const db = initDatabase(':memory:');
    const userId = 'u-session-test';
    db.prepare(
      `INSERT INTO users (id, email, full_name, password_hash, is_super_admin, is_active, status)
       VALUES (?, ?, ?, ?, 1, 1, 'ACTIVE')`
    ).run(userId, 'session@test.local', 'Session Tester', hashPassword('StrongPass!123'));

    const { token } = issueSessionToken(db, userId);
    expect(loadUserFromToken(db, token)?.id).toBe(userId);
    expect(loadUserFromToken(db, 'forged-invalid-token')).toBeNull();

    // Expired token must be rejected
    const expired = issueSessionToken(db, userId);
    db.prepare(`UPDATE user_sessions SET expires_at = ? WHERE token_hash = ?`).run(
      new Date(Date.now() - 60_000).toISOString(),
      hashToken(expired.token)
    );
    expect(loadUserFromToken(db, expired.token)).toBeNull();

    // Revoked token must be rejected
    revokeSessionToken(db, token);
    expect(loadUserFromToken(db, token)).toBeNull();

    closeDbForTesting();
  });

  describe('apiFetch single-flight 401 auto-refresh', () => {
    beforeEach(() => {
      registerSessionRefresher(null);
      setActiveSessionToken(null);
    });

    it('coalesces concurrent 401 responses into a single session refresh and retries once', async () => {
      const staleToken = 'stale-token-before-restart';
      const freshToken = 'fresh-token-after-restart';
      setActiveSessionToken(staleToken);

      const refresher = vi.fn(async () => {
        await new Promise((r) => setTimeout(r, 15));
        return freshToken;
      });
      registerSessionRefresher(refresher);

      const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        const headers = new Headers(init?.headers);
        const auth = headers.get('Authorization');
        if (auth === `Bearer ${freshToken}`) {
          return new Response(JSON.stringify({ ok: true }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ error: 'Sesi tidak valid atau telah kedaluwarsa.' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      });
      vi.stubGlobal('fetch', fetchMock);

      const results = await Promise.all([
        apiFetch<{ ok: boolean }>('/api/audit-engine/runs', { token: staleToken }),
        apiFetch<{ ok: boolean }>('/api/analytics/overview', { token: staleToken }),
        apiFetch<{ ok: boolean }>('/api/cash/accounts', { token: staleToken }),
        apiFetch<{ ok: boolean }>('/api/auth/me', { token: staleToken }),
      ]);

      expect(results.every((r) => r.ok)).toBe(true);
      expect(refresher).toHaveBeenCalledTimes(1);

      // A subsequent stale React closure call uses the upgraded token directly without another 401
      const callsBefore = fetchMock.mock.calls.length;
      const followUp = await apiFetch<{ ok: boolean }>('/api/planning/budgets', { token: staleToken });
      expect(followUp.ok).toBe(true);
      expect(fetchMock.mock.calls.length).toBe(callsBefore + 1);
      expect(refresher).toHaveBeenCalledTimes(1);
    });

    it('does not auto-refresh when skipAuthRetry is set or on auth mutation routes', async () => {
      const refresher = vi.fn(async () => 'should-not-be-used');
      registerSessionRefresher(refresher);

      vi.stubGlobal(
        'fetch',
        vi.fn(async () =>
          new Response(JSON.stringify({ error: 'Sesi tidak valid atau telah kedaluwarsa.' }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          })
        )
      );

      await expect(
        apiFetch('/api/cash/accounts', { token: 'bad-token', skipAuthRetry: true })
      ).rejects.toMatchObject({ status: 401 } satisfies Partial<ApiError>);
      await expect(
        apiFetch('/api/auth/login', { method: 'POST', token: 'bad-token', body: {} })
      ).rejects.toMatchObject({ status: 401 } satisfies Partial<ApiError>);
      expect(refresher).not.toHaveBeenCalled();
    });
  });
});

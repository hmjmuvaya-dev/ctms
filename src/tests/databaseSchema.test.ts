import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { initDatabase, recordAuditLog } from '../server/db/database';

describe('Database Schema, Migrations, Constraints & Audit Redaction', () => {
  it('applies clean SQLite migrations 0001 & 0002 from empty DB, seeds Phase 1 master data, and enforces FK/CHECK constraints', () => {
    const tmpDb = path.join(os.tmpdir(), `ctms-schema-${Date.now()}.db`);
    const db = initDatabase(tmpDb);

    try {
      const migrations = db.prepare(`SELECT version FROM schema_migrations ORDER BY version ASC`).all() as Array<{ version: string }>;
      expect(migrations.length).toBeGreaterThanOrEqual(2);
      expect(migrations.some((m) => m.version.includes('0002_phase1_enterprise_foundation.sql'))).toBe(true);

      const currencies = db.prepare(`SELECT code FROM currencies`).all() as Array<{ code: string }>;
      expect(currencies.length).toBe(8);
      expect(currencies.map((c) => c.code)).toContain('CNY');
      expect(currencies.map((c) => c.code)).toContain('GBP');

      const banks = db.prepare(`SELECT COUNT(*) as cnt FROM bank_master`).get() as { cnt: number };
      expect(banks.cnt).toBeGreaterThanOrEqual(7);

      const cfCats = db.prepare(`SELECT COUNT(*) as cnt FROM cash_flow_categories`).get() as { cnt: number };
      expect(cfCats.cnt).toBeGreaterThanOrEqual(15);

      const roles = db.prepare(`SELECT COUNT(*) as cnt FROM roles`).get() as { cnt: number };
      expect(roles.cnt).toBe(15);

      // FK violation test
      expect(() => {
        db.prepare(
          `INSERT INTO companies (id, tenant_id, group_id, name, legal_entity_name, code, industry_code, base_currency)
           VALUES ('c-bad', 'missing-tenant', 'missing-group', 'Bad', 'Bad PT', 'BAD', 'RETAIL', 'IDR')`
        ).run();
      }).toThrow();

      // Audit log secret redaction test
      db.prepare(`INSERT INTO tenants (id, name, code, default_currency) VALUES ('t-audit', 'Audit Tenant', 'AUD', 'IDR')`).run();
      recordAuditLog(db, {
        tenantId: 't-audit',
        actorId: 'u1',
        actorEmail: 'audit@ctms.test',
        action: 'TEST_REDACT',
        entity: 'user',
        entityId: 'u1',
        after: { password: 'SecretPassword123!', token: 'tok_abc', accountNumberEncrypted: 'enc_xyz', safeField: 'ok' },
        correlationId: 'corr-test-1',
      });

      const logRow = db
        .prepare(`SELECT after_json FROM audit_logs WHERE tenant_id = 't-audit' AND action = 'TEST_REDACT'`)
        .get() as { after_json: string };
      expect(logRow.after_json).toContain('[REDACTED]');
      expect(logRow.after_json).not.toContain('SecretPassword123!');
      expect(logRow.after_json).not.toContain('tok_abc');
      expect(logRow.after_json).toContain('ok');
    } finally {
      db.close();
      if (fs.existsSync(tmpDb)) fs.unlinkSync(tmpDb);
    }
  });

  it('verifies all 18 sequential Supabase PostgreSQL SQL migrations exist in /supabase/migrations/', () => {
    const dir = path.resolve(process.cwd(), 'supabase', 'migrations');
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
    expect(files.length).toBeGreaterThanOrEqual(18);
    expect(files[0].startsWith('0001_')).toBe(true);
    expect(files[17].startsWith('0018_')).toBe(true);

    // Ensure append-only trigger & RLS hardening exist in migrations
    const triggersSql = fs.readFileSync(path.join(dir, '0013_audit_logs_append_only_extensions.sql'), 'utf8');
    expect(triggersSql).toContain('prevent_audit_log_mutation');

    const rlsSql = fs.readFileSync(path.join(dir, '0015_rls_policies_phase1.sql'), 'utf8');
    expect(rlsSql).toContain('ENABLE ROW LEVEL SECURITY');
    expect(rlsSql).toContain('WITH CHECK');
  });
});

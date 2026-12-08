import fs from 'fs';
import http from 'http';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createExpressApp } from '../server/appFactory';
import { closeDbForTesting, initDatabase } from '../server/db/database';
import { hashPassword, issueSessionToken } from '../server/security/auth';
import {
  CROSS_MODULE_FLOWS_19,
  DASHBOARD_18_CATALOG,
  GLOBAL_BUSINESS_RULES_20,
  GLOBAL_FILTERS_15,
  MASTER_PROMPT_52_COUNTS,
  MASTER_PROMPT_52_MODULES,
} from '../config/masterPrompt52Catalog';
import { MASTER_AUDIT_CATALOG } from '../config/masterAuditCatalog';
import { CHART_COMPONENT_REGISTRY } from '../components/charts/AdvancedFinancialCharts';

describe('Master Prompt Induk — 52 Modules, Enterprise APIs, PDF 1.4 & Extended Dashboards', () => {
  let server: http.Server;
  let baseUrl = '';
  let adminToken = '';
  let adminUserId = '';
  let delegateUserId = '';
  let otherTenantToken = '';
  let tenantId = '';
  let companyIds: string[] = [];
  let dbRef: ReturnType<typeof initDatabase>;

  const reqJson = async (
    urlPath: string,
    opts: { method?: string; token?: string; body?: unknown } = {}
  ) => {
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method: opts.method ?? 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const text = await res.text();
    let json: Record<string, unknown> = {};
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      // non-json payload
    }
    return { status: res.status, json, text, headers: res.headers };
  };

  beforeAll(async () => {
    dbRef = initDatabase(':memory:');
    const app = createExpressApp(dbRef);
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });

    const enter = await reqJson('/api/auth/auto-enter', { method: 'POST' });
    expect([200, 201]).toContain(enter.status);
    adminToken = String(enter.json.token);
    const adminRow = dbRef
      .prepare(`SELECT id FROM users WHERE is_active = 1 ORDER BY is_super_admin DESC, created_at ASC LIMIT 1`)
      .get() as { id: string };
    adminUserId = adminRow.id;

    const org = await reqJson('/api/org/context', { token: adminToken });
    expect(org.status).toBe(200);
    const tenants = org.json.tenants as Array<{ id: string }>;
    const companies = org.json.companies as Array<{ id: string; tenantId: string }>;
    tenantId = tenants[0].id;
    companyIds = companies.filter((c) => c.tenantId === tenantId).map((c) => c.id);

    // Ensure at least 2 companies in tenant for intercompany matrix tests
    if (companyIds.length < 2) {
      const grpRow = dbRef
        .prepare('SELECT id FROM corporate_groups WHERE tenant_id = ? LIMIT 1')
        .get(tenantId) as { id: string };
      const cid2 = 'comp-ic-sub-test';
      dbRef
        .prepare(
          `INSERT INTO companies (id, tenant_id, group_id, name, legal_entity_name, code, industry_code, base_currency)
           VALUES (?, ?, ?, 'PT Anak Usaha Test', 'PT Anak Usaha Test Tbk', 'ICSUB', 'MANUFACTURING', 'IDR')`
        )
        .run(cid2, tenantId, grpRow.id);
      companyIds.push(cid2);
    }

    // Create delegate user inside same tenant
    delegateUserId = 'u-delegate-mgr-test';
    dbRef
      .prepare(
        `INSERT INTO users (id, email, full_name, password_hash, is_super_admin, is_active, status)
         VALUES (?, 'delegate.mgr@test.local', 'Finance Manager Delegate', ?, 0, 1, 'ACTIVE')`
      )
      .run(delegateUserId, hashPassword('DelegatePass!123'));
    dbRef
      .prepare(
        `INSERT INTO memberships (id, tenant_id, user_id, role_code, scope, approval_limit_decimal)
         VALUES ('m-delegate-mgr', ?, ?, 'FINANCE_MANAGER', 'GROUP', '500000000.00')`
      )
      .run(tenantId, delegateUserId);

    // Create an isolated second tenant + user to verify cross-tenant isolation
    const otherTenantId = 'tenant-isolated-002';
    const otherUserId = 'u-other-tenant-002';
    dbRef
      .prepare(
        `INSERT INTO tenants (id, name, code, default_currency, is_demo)
         VALUES (?, 'PT Tenant Terisolasi', 'ISOLATED02', 'IDR', 0)`
      )
      .run(otherTenantId);
    dbRef
      .prepare(
        `INSERT INTO users (id, email, full_name, password_hash, is_super_admin, is_active, status)
         VALUES (?, 'other@isolated.local', 'Other Tenant Admin', ?, 0, 1, 'ACTIVE')`
      )
      .run(otherUserId, hashPassword('OtherPass!123'));
    dbRef
      .prepare(
        `INSERT INTO memberships (id, tenant_id, user_id, role_code, scope, approval_limit_decimal)
         VALUES ('m-other-002', ?, ?, 'TENANT_ADMIN', 'GROUP', '999999999.00')`
      )
      .run(otherTenantId, otherUserId);
    otherTenantToken = issueSessionToken(dbRef, otherUserId).token;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      server?.close(() => resolve());
    });
    closeDbForTesting();
  });

  it('verifies catalog integrity without conflicting with existing 66/998 MASTER_AUDIT_CATALOG', () => {
    // Master Prompt 52 catalog
    expect(MASTER_PROMPT_52_MODULES.length).toBe(52);
    expect(MASTER_PROMPT_52_COUNTS.modules).toBe(52);
    const totalGroups = MASTER_PROMPT_52_MODULES.reduce((acc, m) => acc + m.groups.length, 0);
    const totalSubmodules = MASTER_PROMPT_52_MODULES.reduce(
      (acc, m) => acc + m.groups.reduce((gAcc, g) => gAcc + g.items.length, 0),
      0
    );
    expect(totalGroups).toBe(193);
    expect(totalSubmodules).toBe(1353);
    expect(DASHBOARD_18_CATALOG.length).toBe(18);
    expect(CHART_COMPONENT_REGISTRY.length).toBe(40);
    expect(GLOBAL_FILTERS_15.length).toBe(15);
    expect(CROSS_MODULE_FLOWS_19.length).toBe(19);
    expect(GLOBAL_BUSINESS_RULES_20.length).toBe(20);

    // Honest status distribution: zero BROKEN / NOT_AVAILABLE / UI_ONLY
    const completeCount = MASTER_PROMPT_52_MODULES.filter((m) => m.status === 'COMPLETE').length;
    const partialCount = MASTER_PROMPT_52_MODULES.filter((m) => m.status === 'PARTIAL').length;
    expect(completeCount).toBe(46);
    expect(partialCount).toBe(6);

    // Existing MASTER_AUDIT_CATALOG preserved strictly at 8 phases, 66 modules, 998 submodules
    expect(MASTER_AUDIT_CATALOG.length).toBe(8);
    const auditModules = MASTER_AUDIT_CATALOG.flatMap((p) => p.modules);
    expect(auditModules.length).toBe(66);
    const auditSubmodules = auditModules.reduce((acc, m) => acc + m.submodules.length, 0);
    expect(auditSubmodules).toBe(998);
  });

  it('verifies SQLite migration 0018 and Supabase migration 0041 RLS policies for all 7 new tables', () => {
    const newTables = [
      'scheduled_reports',
      'scheduled_report_runs',
      'intercompany_relationships',
      'enterprise_documents',
      'notification_automation_rules',
      'approval_delegations',
      'system_preferences',
    ];
    for (const tbl of newTables) {
      const row = dbRef
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name = ?")
        .get(tbl) as { name?: string } | undefined;
      expect(row?.name).toBe(tbl);
    }

    const supaPath = path.resolve(process.cwd(), 'supabase/migrations/0041_enterprise_master_modules.sql');
    expect(fs.existsSync(supaPath)).toBe(true);
    const supaSql = fs.readFileSync(supaPath, 'utf8');
    for (const tbl of newTables) {
      expect(supaSql).toContain(`CREATE TABLE IF NOT EXISTS public.${tbl}`);
      expect(supaSql).toContain(`ALTER TABLE public.${tbl} ENABLE ROW LEVEL SECURITY`);
      expect(supaSql).toContain(`ON public.${tbl}`);
    }
    const policyMatches = supaSql.match(/CREATE POLICY\s+/gi) ?? [];
    expect(policyMatches.length).toBeGreaterThanOrEqual(14);
  });

  it('exports standards-compliant binary PDF 1.4 from /api/phase2/reports/export?format=pdf', async () => {
    const qs = new URLSearchParams({
      tenantId,
      reportCode: 'DAILY_CASH_POSITION',
      format: 'pdf',
      currency: 'IDR',
      periodCode: '2026-11',
      referenceDate: '2026-11-29',
    });
    const res = await fetch(`${baseUrl}/api/phase2/reports/export?${qs.toString()}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/pdf');
    const buf = Buffer.from(await res.arrayBuffer());
    const ascii = buf.toString('latin1');
    expect(ascii.startsWith('%PDF-1.4')).toBe(true);
    expect(ascii.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(buf.length).toBeGreaterThan(400);
  });

  it('supports Scheduled Reports CRUD and manual PDF execution with SHA-256 checksum', async () => {
    const createRes = await reqJson('/api/enterprise/scheduled-reports', {
      method: 'POST',
      token: adminToken,
      body: {
        tenantId,
        reportCode: 'DAILY_CASH_POSITION',
        title: 'Laporan Kas Mingguan Komite Direksi',
        frequency: 'WEEKLY',
        cronExpression: '0 8 * * 1',
        outputFormat: 'PDF',
        currencyCode: 'IDR',
        recipients: ['cfo@ctms.local', 'treasury@ctms.local'],
      },
    });
    expect(createRes.status).toBe(201);
    const id = String(createRes.json.id);
    expect(id.length).toBeGreaterThan(5);

    const listRes = await reqJson(`/api/enterprise/scheduled-reports?tenantId=${tenantId}`, {
      token: adminToken,
    });
    expect(listRes.status).toBe(200);
    const schedules = listRes.json.schedules as Array<{ id: string }>;
    expect(schedules.some((s) => s.id === id)).toBe(true);

    const patchRes = await reqJson(`/api/enterprise/scheduled-reports/${id}`, {
      method: 'PATCH',
      token: adminToken,
      body: { tenantId, isActive: false },
    });
    expect(patchRes.status).toBe(200);

    const runRes = await reqJson(`/api/enterprise/scheduled-reports/${id}/run?tenantId=${tenantId}`, {
      method: 'POST',
      token: adminToken,
      body: { tenantId },
    });
    expect([200, 201]).toContain(runRes.status);
    expect(String(runRes.json.checksumSha256 ?? '')).toMatch(/^[a-f0-9]{64}$/);
    expect(Number(runRes.json.sizeBytes ?? 0)).toBeGreaterThan(300);

    const delRes = await reqJson(`/api/enterprise/scheduled-reports/${id}?tenantId=${tenantId}`, {
      method: 'DELETE',
      token: adminToken,
    });
    expect(delRes.status).toBe(200);
  });

  it('enforces Intercompany Ownership Matrix validation, duplicate guard & CRUD', async () => {
    const [parentCompanyId, childCompanyId] = companyIds;

    // Self-parent rejected
    const selfRes = await reqJson('/api/enterprise/intercompany-matrix', {
      method: 'POST',
      token: adminToken,
      body: {
        tenantId,
        parentCompanyId,
        childCompanyId: parentCompanyId,
        relationshipType: 'HOLDING_SUBSIDIARY',
        ownershipPct: 100,
        eliminationMethod: 'FULL',
      },
    });
    expect(selfRes.status).toBe(400);

    const createRes = await reqJson('/api/enterprise/intercompany-matrix', {
      method: 'POST',
      token: adminToken,
      body: {
        tenantId,
        parentCompanyId,
        childCompanyId,
        relationshipType: 'HOLDING_SUBSIDIARY',
        ownershipPct: 80,
        eliminationMethod: 'FULL',
        defaultSettlementCurrency: 'IDR',
        creditLimitDecimal: '25000000000.00',
        notes: 'Entitas anak utama untuk konsolidasi penuh',
      },
    });
    expect(createRes.status).toBe(201);
    const relId = String(createRes.json.id);

    // Duplicate pair rejected with 409
    const dupRes = await reqJson('/api/enterprise/intercompany-matrix', {
      method: 'POST',
      token: adminToken,
      body: {
        tenantId,
        parentCompanyId,
        childCompanyId,
        relationshipType: 'HOLDING_SUBSIDIARY',
        ownershipPct: 80,
        eliminationMethod: 'FULL',
      },
    });
    expect(dupRes.status).toBe(409);

    const listRes = await reqJson(`/api/enterprise/intercompany-matrix?tenantId=${tenantId}`, {
      token: adminToken,
    });
    expect(listRes.status).toBe(200);
    const rels = listRes.json.relationships as Array<{ id: string }>;
    expect(rels.some((r) => r.id === relId)).toBe(true);

    const delRes = await reqJson(`/api/enterprise/intercompany-matrix/${relId}?tenantId=${tenantId}`, {
      method: 'DELETE',
      token: adminToken,
    });
    expect(delRes.status).toBe(200);
  });

  it('supports Enterprise Documents CRUD and enforces cross-tenant isolation', async () => {
    const createRes = await reqJson('/api/enterprise/documents', {
      method: 'POST',
      token: adminToken,
      body: {
        tenantId,
        companyId: companyIds[0],
        category: 'LOAN_AGREEMENT',
        title: 'Perjanjian Kredit Sindikasi Mandiri 2026',
        fileName: 'pk-sindikasi-2026.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 1048576,
        versionNumber: 1,
        accessLevel: 'CONFIDENTIAL',
        notes: 'Dokumen covenant resmi',
      },
    });
    expect(createRes.status).toBe(201);
    const docId = String(createRes.json.id);

    const listRes = await reqJson(`/api/enterprise/documents?tenantId=${tenantId}`, {
      token: adminToken,
    });
    expect(listRes.status).toBe(200);
    expect((listRes.json.documents as Array<{ id: string }>).some((d) => d.id === docId)).toBe(true);

    // Cross-tenant read blocked
    const crossList = await reqJson(`/api/enterprise/documents?tenantId=${tenantId}`, {
      token: otherTenantToken,
    });
    expect([403, 404]).toContain(crossList.status);

    // Cross-tenant status mutation blocked
    const crossPatch = await reqJson(`/api/enterprise/documents/${docId}/status?tenantId=${tenantId}`, {
      method: 'PATCH',
      token: otherTenantToken,
      body: { tenantId, status: 'ARCHIVED' },
    });
    expect([403, 404]).toContain(crossPatch.status);

    const statusRes = await reqJson(`/api/enterprise/documents/${docId}/status?tenantId=${tenantId}`, {
      method: 'PATCH',
      token: adminToken,
      body: { tenantId, status: 'ARCHIVED' },
    });
    expect(statusRes.status).toBe(200);
  });

  it('blocks SSRF webhook URLs and supports Notification Automation Rules CRUD + dry-run test', async () => {
    const badUrls = [
      'http://localhost:8080/hook',
      'https://127.0.0.1/internal',
      'http://169.254.169.254/latest/meta-data',
      'http://10.0.0.5/webhook',
    ];
    for (const url of badUrls) {
      const bad = await reqJson('/api/enterprise/automation-rules', {
        method: 'POST',
        token: adminToken,
        body: {
          tenantId,
          name: 'SSRF Test Hook',
          channel: 'WEBHOOK',
          eventType: 'LIQUIDITY_ALERT',
          webhookUrl: url,
        },
      });
      expect(bad.status).toBe(400);
    }

    const okRes = await reqJson('/api/enterprise/automation-rules', {
      method: 'POST',
      token: adminToken,
      body: {
        tenantId,
        name: 'Peringatan Buffer Kas Minimum',
        channel: 'WEBHOOK',
        eventType: 'LIQUIDITY_ALERT',
        thresholdValue: 'min_cash < 5000000000',
        escalationRole: 'CFO',
        webhookUrl: 'https://hooks.example.com/ctms-alerts',
      },
    });
    expect(okRes.status).toBe(201);
    const ruleId = String(okRes.json.id);

    const testRes = await reqJson(`/api/enterprise/automation-rules/${ruleId}/test?tenantId=${tenantId}`, {
      method: 'POST',
      token: adminToken,
      body: { tenantId },
    });
    expect(testRes.status).toBe(200);

    const patchRes = await reqJson(`/api/enterprise/automation-rules/${ruleId}?tenantId=${tenantId}`, {
      method: 'PATCH',
      token: adminToken,
      body: { tenantId, isActive: false },
    });
    expect(patchRes.status).toBe(200);

    const delRes = await reqJson(`/api/enterprise/automation-rules/${ruleId}?tenantId=${tenantId}`, {
      method: 'DELETE',
      token: adminToken,
    });
    expect(delRes.status).toBe(200);
  });

  it('enforces anti-self-delegation (Maker-Checker) on Approval Delegations', async () => {
    const selfRes = await reqJson('/api/enterprise/approval-delegations', {
      method: 'POST',
      token: adminToken,
      body: {
        tenantId,
        delegateUserId: adminUserId,
        moduleScope: 'CASH',
        maxAmountDecimal: '100000000',
        slaHours: 24,
        validFrom: '2026-12-01',
        validTo: '2026-12-15',
        reason: 'Tidak boleh delegasi ke diri sendiri',
      },
    });
    expect(selfRes.status).toBe(400);

    const okRes = await reqJson('/api/enterprise/approval-delegations', {
      method: 'POST',
      token: adminToken,
      body: {
        tenantId,
        delegateUserId,
        moduleScope: 'TREASURY',
        maxAmountDecimal: '250000000.00',
        slaHours: 12,
        validFrom: '2026-12-01',
        validTo: '2026-12-15',
        reason: 'Cuti dinas luar negeri CFO',
      },
    });
    expect(okRes.status).toBe(201);
    const delId = String(okRes.json.id);

    const toggleRes = await reqJson(`/api/enterprise/approval-delegations/${delId}?tenantId=${tenantId}`, {
      method: 'PATCH',
      token: adminToken,
      body: { tenantId, isActive: false },
    });
    expect(toggleRes.status).toBe(200);
  });

  it('validates 6-factor Macro Impact Scoring weights sum to exact 100% in System Preferences', async () => {
    const badRes = await reqJson('/api/enterprise/preferences', {
      method: 'PUT',
      token: adminToken,
      body: {
        tenantId,
        defaultBaseCurrency: 'IDR',
        fiscalYearStartMonth: 1,
        timezone: 'Asia/Jakarta',
        locale: 'id-ID',
        dateFormat: 'DD/MM/YYYY',
        approvalSlaDefaultHours: 24,
        macroWeights: {
          exposure: 30,
          probability: 20,
          severity: 20,
          urgency: 10,
          duration: 10,
          industryRelevance: 5, // sums to 95 != 100
        },
      },
    });
    expect(badRes.status).toBe(400);

    const okRes = await reqJson('/api/enterprise/preferences', {
      method: 'PUT',
      token: adminToken,
      body: {
        tenantId,
        defaultBaseCurrency: 'IDR',
        fiscalYearStartMonth: 1,
        timezone: 'Asia/Jakarta',
        locale: 'id-ID',
        dateFormat: 'DD/MM/YYYY',
        approvalSlaDefaultHours: 18,
        macroWeights: {
          exposure: 25,
          probability: 20,
          severity: 20,
          urgency: 15,
          duration: 10,
          industryRelevance: 10,
        },
        featureFlags: { enablePdfBinaryExport: true },
      },
    });
    expect(okRes.status).toBe(200);

    const getRes = await reqJson(`/api/enterprise/preferences?tenantId=${tenantId}`, {
      token: adminToken,
    });
    expect(getRes.status).toBe(200);
    const prefs = getRes.json.preferences as { approvalSlaDefaultHours: number };
    expect(prefs.approvalSlaDefaultHours).toBe(18);
  });

  it('serves tenant-isolated Global Search and Dashboards 15–18 Extended Visuals', async () => {
    const searchRes = await reqJson(
      `/api/enterprise/global-search?tenantId=${tenantId}&q=${encodeURIComponent('Sindikasi')}`,
      { token: adminToken }
    );
    expect(searchRes.status).toBe(200);
    const results = searchRes.json.results as Array<{ title: string }>;
    expect(results.some((r) => r.title.includes('Sindikasi'))).toBe(true);

    // Other tenant cannot query first tenant's search scope
    const crossSearch = await reqJson(
      `/api/enterprise/global-search?tenantId=${tenantId}&q=${encodeURIComponent('Sindikasi')}`,
      { token: otherTenantToken }
    );
    expect([403, 404]).toContain(crossSearch.status);

    const visualsRes = await reqJson(
      `/api/dashboard/extended-visuals?tenantId=${tenantId}&currency=IDR`,
      { token: adminToken }
    );
    expect(visualsRes.status).toBe(200);
    expect(visualsRes.json.aiIntelligence).toBeDefined();
    expect(visualsRes.json.groupConsolidation).toBeDefined();
    expect(visualsRes.json.approvalGovernance).toBeDefined();
    expect(visualsRes.json.systemMonitoring).toBeDefined();
    const sysMon = visualsRes.json.systemMonitoring as {
      sqliteMigrations: number;
      supabaseMigrationCount: number;
    };
    expect(sysMon.sqliteMigrations).toBeGreaterThanOrEqual(18);
    expect(sysMon.supabaseMigrationCount).toBe(42);
  });
});

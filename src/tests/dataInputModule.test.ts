import http from 'http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createExpressApp } from '../server/appFactory';
import { closeDbForTesting, initDatabase } from '../server/db/database';
import { hashPassword, issueSessionToken } from '../server/security/auth';
import {
  autoMapCsvHeaders,
  normalizeNumericInput,
  parseDelimitedText,
} from '../features/data-input/dataInputSchemas';

describe('Enterprise Data Input Hub (API, RBAC, Validation & CSV Parser)', () => {
  let server: http.Server;
  let baseUrl = '';
  let adminToken = '';
  let auditorToken = '';
  let tenantId = '';
  let companyId = '';
  let bankName = '';
  let bankId = '';

  const reqJson = async (
    path: string,
    opts: { method?: string; token?: string; body?: unknown } = {}
  ) => {
    const res = await fetch(`${baseUrl}${path}`, {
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
      // non-json
    }
    return { status: res.status, json, text, headers: res.headers };
  };

  beforeAll(async () => {
    const db = initDatabase(':memory:');
    const app = createExpressApp(db);
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });

    // Bootstrap workspace via auto-enter
    const enter = await reqJson('/api/auth/auto-enter', { method: 'POST' });
    expect([200, 201]).toContain(enter.status);
    adminToken = String(enter.json.token);

    const org = await reqJson('/api/org/context', { token: adminToken });
    expect(org.status).toBe(200);
    const tenants = org.json.tenants as Array<{ id: string }>;
    const companies = org.json.companies as Array<{ id: string }>;
    tenantId = tenants[0].id;
    companyId = companies[0].id;

    // Ensure at least one bank account exists
    bankName = 'Giro Enterprise Test IDR';
    const baRes = await reqJson('/api/cash/accounts', {
      method: 'POST',
      token: adminToken,
      body: {
        tenantId,
        companyId,
        accountName: bankName,
        bankName: 'Bank Mandiri',
        accountNumber: '1240009998881',
        accountType: 'OPERATING',
        currencyCode: 'IDR',
        balanceDecimal: '1000000000.00',
      },
    });
    expect(baRes.status).toBe(201);
    bankId = String(baRes.json.id);

    // Insert a locked fiscal period 2025-01 for period lock validation test
    db.prepare(
      `INSERT INTO fiscal_periods (id, tenant_id, company_id, period_code, start_date, end_date, status)
       VALUES ('fp-locked-2025-01', ?, ?, '2025-01', '2025-01-01', '2025-01-31', 'LOCKED')`
    ).run(tenantId, companyId);

    // Create read-only AUDITOR user for RBAC negative test
    const auditorId = 'u-auditor-data-input';
    db.prepare(
      `INSERT INTO users (id, email, full_name, password_hash, is_super_admin, is_active, status)
       VALUES (?, 'auditor@test.local', 'Read Only Auditor', ?, 0, 1, 'ACTIVE')`
    ).run(auditorId, hashPassword('AuditorPass!123'));
    db.prepare(
      `INSERT INTO memberships (id, tenant_id, user_id, role_code, scope, approval_limit_decimal)
       VALUES ('m-auditor-di', ?, ?, 'AUDITOR', 'GROUP', '0.00')`
    ).run(tenantId, auditorId);
    auditorToken = issueSessionToken(db, auditorId).token;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    closeDbForTesting();
  });

  it('rejects unauthenticated requests with HTTP 401', async () => {
    const res = await reqJson(`/api/data-input/summary?tenantId=${tenantId}`);
    expect(res.status).toBe(401);

    const batchRes = await reqJson('/api/data-input/batch', {
      method: 'POST',
      body: { tenantId, companyId, domain: 'budgets', rows: [] },
    });
    expect(batchRes.status).toBe(401);
  });

  it('blocks read-only AUDITOR from creating branches or running batch imports (HTTP 403)', async () => {
    const brRes = await reqJson('/api/data-input/branches', {
      method: 'POST',
      token: auditorToken,
      body: { tenantId, companyId, code: 'BDG-01', name: 'Bandung' },
    });
    expect(brRes.status).toBe(403);

    const batchRes = await reqJson('/api/data-input/batch', {
      method: 'POST',
      token: auditorToken,
      body: {
        tenantId,
        companyId,
        domain: 'budgets',
        rows: [
          {
            periodCode: '2026-12',
            categoryName: 'Unauthorized Budget',
            accountNature: 'EXPENSE',
            currencyCode: 'IDR',
            budgetDecimal: '50000000',
            actualDecimal: '0',
          },
        ],
      },
    });
    expect(batchRes.status).toBe(403);
  });

  it('creates branches & departments and prevents duplicate codes', async () => {
    const br1 = await reqJson('/api/data-input/branches', {
      method: 'POST',
      token: adminToken,
      body: { tenantId, companyId, code: 'sby-ops', name: 'Cabang Surabaya', city: 'Surabaya' },
    });
    expect(br1.status).toBe(201);
    expect(br1.json.code).toBe('SBY-OPS');

    const brDup = await reqJson('/api/data-input/branches', {
      method: 'POST',
      token: adminToken,
      body: { tenantId, companyId, code: 'SBY-OPS', name: 'Duplikat' },
    });
    expect(brDup.status).toBe(409);

    const dp1 = await reqJson('/api/data-input/departments', {
      method: 'POST',
      token: adminToken,
      body: {
        tenantId,
        companyId,
        branchId: String(br1.json.id),
        costCenterCode: 'cc-treas',
        name: 'Treasury Center',
        profitCenterCode: 'PC-HQ',
      },
    });
    expect(dp1.status).toBe(201);
    expect(dp1.json.costCenterCode).toBe('CC-TREAS');
  });

  it('validates dry-run batch rows strictly including locked fiscal period without persisting', async () => {
    const dry = await reqJson('/api/data-input/batch', {
      method: 'POST',
      token: adminToken,
      body: {
        tenantId,
        companyId,
        domain: 'cash_transactions',
        dryRun: true,
        rows: [
          {
            transactionDate: '2025-01-15', // LOCKED period
            bankAccountName: bankName,
            direction: 'INFLOW',
            category: 'OPERATING',
            directLineType: 'CUSTOMER_COLLECTION',
            description: 'Transaksi pada periode terkunci',
            counterparty: 'PT Test',
            currencyCode: 'IDR',
            amountDecimal: '1000000',
          },
          {
            transactionDate: '2026-12-05',
            bankAccountName: 'Rekening Tidak Ada',
            direction: 'OUTFLOW',
            category: 'OPERATING',
            directLineType: 'SUPPLIER_PAYMENT',
            description: 'Rekening invalid & nominal minus',
            counterparty: 'PT Vendor',
            currencyCode: 'IDR',
            amountDecimal: '-5000',
          },
        ],
      },
    });
    expect(dry.status).toBe(200);
    expect(dry.json.dryRun).toBe(true);
    expect(dry.json.validCount).toBe(0);
    expect(dry.json.errorCount).toBe(2);
    expect(dry.json.insertedCount).toBe(0);
  });

  it('commits cash transactions atomically, updates bank balance on autoApprove, and deduplicates references', async () => {
    const batchPayload = {
      tenantId,
      companyId,
      domain: 'cash_transactions',
      autoApproveCash: true,
      rows: [
        {
          transactionDate: '2026-12-05',
          bankAccountName: bankName,
          direction: 'INFLOW',
          category: 'OPERATING',
          directLineType: 'CUSTOMER_COLLECTION',
          description: 'Pelunasan invoice batch #1',
          counterparty: 'PT Pelanggan A',
          currencyCode: 'IDR',
          amountDecimal: '250000000.00',
          referenceNumber: 'REF-DEDUP-001',
        },
        {
          transactionDate: '2026-12-05',
          bankAccountName: bankName,
          direction: 'OUTFLOW',
          category: 'OPERATING',
          directLineType: 'SUPPLIER_PAYMENT',
          description: 'Pembayaran vendor batch #2',
          counterparty: 'PT Pemasok B',
          currencyCode: 'IDR',
          amountDecimal: '50000000.00',
          referenceNumber: 'REF-DEDUP-002',
        },
      ],
    };

    const res1 = await reqJson('/api/data-input/batch', {
      method: 'POST',
      token: adminToken,
      body: batchPayload,
    });
    expect(res1.status).toBe(201);
    expect(res1.json.insertedCount).toBe(2);

    // Check bank balance updated: 1,000,000,000 + 250,000,000 - 50,000,000 = 1,200,000,000.00
    const acctRecs = await reqJson(
      `/api/data-input/records/bank_accounts?tenantId=${tenantId}&companyId=${companyId}`,
      { token: adminToken }
    );
    const updatedBank = (acctRecs.json.rows as Array<Record<string, unknown>>).find(
      (b) => b.id === bankId
    );
    expect(updatedBank?.balanceDecimal).toBe('1200000000.00');
    expect(String(updatedBank?.accountNumberMasked)).toContain('****');

    // Re-submitting identical batch skips both as duplicates
    const res2 = await reqJson('/api/data-input/batch', {
      method: 'POST',
      token: adminToken,
      body: batchPayload,
    });
    expect(res2.status).toBe(200);
    expect(res2.json.insertedCount).toBe(0);
    expect(res2.json.duplicateSkipped).toBe(2);
  });

  it('supports batch import for AR/AP, budgets, treasury, and FX plus summary & CSV templates', async () => {
    const arRes = await reqJson('/api/data-input/batch', {
      method: 'POST',
      token: adminToken,
      body: {
        tenantId,
        companyId,
        domain: 'ar_ap_items',
        rows: [
          {
            ledgerType: 'AR',
            invoiceNumber: 'INV-BATCH-901',
            counterpartyName: 'PT Retail Sentosa',
            issueDate: '2026-12-01',
            dueDate: '2026-12-31',
            currencyCode: 'IDR',
            amountDecimal: '120000000',
            paidDecimal: '20000000',
            creditRiskRating: 'LOW',
            status: 'PARTIAL',
          },
        ],
      },
    });
    expect(arRes.status).toBe(201);
    expect(arRes.json.insertedCount).toBe(1);

    const fxRes = await reqJson('/api/data-input/batch', {
      method: 'POST',
      token: adminToken,
      body: {
        tenantId,
        domain: 'exchange_rates',
        rows: [
          {
            fromCurrency: 'USD',
            toCurrency: 'IDR',
            rate: '15950.25',
            effectiveDate: '2026-12-05',
            source: 'JISDOR',
          },
        ],
      },
    });
    expect(fxRes.status).toBe(201);

    const summary = await reqJson(
      `/api/data-input/summary?tenantId=${tenantId}&companyId=${companyId}`,
      { token: adminToken }
    );
    expect(summary.status).toBe(200);
    const counts = summary.json.counts as Record<string, number>;
    expect(counts.branches).toBeGreaterThanOrEqual(1);
    expect(counts.departments).toBeGreaterThanOrEqual(1);
    expect(counts.cash_transactions).toBeGreaterThanOrEqual(2);
    expect(counts.ar_ap_items).toBeGreaterThanOrEqual(1);
    expect(counts.exchange_rates).toBeGreaterThanOrEqual(1);
    expect((summary.json.recentLogs as unknown[]).length).toBeGreaterThan(0);

    const tpl = await reqJson(
      `/api/data-input/template/cash_transactions?tenantId=${tenantId}&companyId=${companyId}`,
      { token: adminToken }
    );
    expect(tpl.status).toBe(200);
    expect(tpl.headers.get('content-type')).toContain('text/csv');
    expect(tpl.text).toContain('transactionDate,bankAccountName,direction');
  });

  it('normalizes Indonesian and international numeric formats and parses quoted CSV/TSV', () => {
    expect(normalizeNumericInput('Rp 1.500.000,50')).toBe('1500000.50');
    expect(normalizeNumericInput('USD 2,340,100.75')).toBe('2340100.75');
    expect(normalizeNumericInput('250.000.000')).toBe('250000000');
    expect(normalizeNumericInput('15925,5')).toBe('15925.5');

    const matrix = parseDelimitedText(
      '\uFEFFTanggal;Nama Rekening;Nominal;Deskripsi\r\n2026-12-05;"Giro Utama; IDR";1.250.000,00;"Bayar ""Invoice"" #1"'
    );
    expect(matrix).toHaveLength(2);
    expect(matrix[1][1]).toBe('Giro Utama; IDR');
    expect(matrix[1][3]).toBe('Bayar "Invoice" #1');

    const map = autoMapCsvHeaders(['Tanggal', 'Nama Rekening', 'Nominal', 'Pihak Lawan'], 'cash_transactions');
    expect(map.transactionDate).toBe('Tanggal');
    expect(map.bankAccountName).toBe('Nama Rekening');
    expect(map.amountDecimal).toBe('Nominal');
    expect(map.counterparty).toBe('Pihak Lawan');
  });
});

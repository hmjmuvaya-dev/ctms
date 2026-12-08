import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { createExpressApp } from '../server/appFactory';
import { initDatabase } from '../server/db/database';

let db: DatabaseSync;
let server: http.Server;
let baseUrl: string;
let tempDbPath: string;
let tempAttachDir: string;
let prevAttachDir: string | undefined;

async function reqJson(
  method: string,
  route: string,
  body?: unknown,
  token?: string
): Promise<{ status: number; data: Record<string, unknown> }> {
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json()) as Record<string, unknown>;
  return { status: res.status, data };
}

async function reqRaw(
  method: string,
  route: string,
  token?: string
): Promise<{ status: number; headers: Headers; bytes: Buffer }> {
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  const arrBuf = await res.arrayBuffer();
  return { status: res.status, headers: res.headers, bytes: Buffer.from(arrBuf) };
}

beforeAll(async () => {
  tempDbPath = path.join(os.tmpdir(), `ctms-p1-complete-${Date.now()}.db`);
  tempAttachDir = path.join(os.tmpdir(), `ctms-p1-attach-${Date.now()}`);
  prevAttachDir = process.env.CTMS_ATTACHMENT_DIR;
  process.env.CTMS_ATTACHMENT_DIR = tempAttachDir;

  db = initDatabase(tempDbPath);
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
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  db.close();
  if (fs.existsSync(tempDbPath)) fs.unlinkSync(tempDbPath);
  if (fs.existsSync(tempAttachDir)) fs.rmSync(tempAttachDir, { recursive: true, force: true });
  if (prevAttachDir === undefined) {
    delete process.env.CTMS_ATTACHMENT_DIR;
  } else {
    process.env.CTMS_ATTACHMENT_DIR = prevAttachDir;
  }
});

describe('Phase 1 Core Platform — Comprehensive End-to-End Integration', () => {
  let adminToken = '';
  let tenantId = '';
  let groupId = '';
  let companyId = '';
  let staffUserId = '';
  let staffToken = '';
  let financeUserId = '';
  let financeToken = '';
  let bankAId = '';
  let bankBId = '';
  let draftTxId = '';
  let approvedTxId = '';
  let coaId = '';
  let otherTenantId = '';
  let otherCompanyId = '';
  let otherToken = '';

  it('0. Bootstraps primary tenant, checks readiness & creates staff accounts + cross-tenant isolation actor', async () => {
    const boot = await reqJson('POST', '/api/auth/bootstrap-admin', {
      fullName: 'Rendra Utama',
      username: 'rendra.admin',
      pin: '112233',
      tenantName: 'PT Sentosa Mandiri',
      groupName: 'Sentosa Group',
      companyName: 'PT Sentosa Tbk',
      industryCode: 'MANUFACTURING',
      baseCurrency: 'IDR',
      seedDemo: false,
    });
    expect(boot.status).toBe(201);
    adminToken = String(boot.data.token);

    const ready = await reqJson('GET', '/api/ready');
    expect(ready.status).toBe(200);
    expect(ready.data.migrationsApplied).toBeGreaterThanOrEqual(11);

    const org = await reqJson('GET', '/api/org/context', undefined, adminToken);
    expect(org.status).toBe(200);
    tenantId = (org.data.tenants as Array<{ id: string }>)[0].id;
    groupId = (org.data.groups as Array<{ id: string }>)[0].id;
    companyId = (org.data.companies as Array<{ id: string }>)[0].id;

    // Create Finance Staff with email+password AND PIN for password-reset + RBAC override tests
    const createFinance = await reqJson(
      'POST',
      '/api/governance/users',
      {
        tenantId,
        groupId,
        companyId,
        fullName: 'Dewi Akunting',
        username: 'dewi.fin',
        email: 'dewi.fin@sentosa.co.id',
        password: 'OldPassword#2026',
        pin: '334455',
        roleCode: 'ACCOUNTANT',
        scope: 'COMPANY',
      },
      adminToken
    );
    expect(createFinance.status).toBe(201);
    financeUserId = String(createFinance.data.userId);

    const finLogin = await reqJson('POST', '/api/auth/login', {
      email: 'dewi.fin@sentosa.co.id',
      password: 'OldPassword#2026',
    });
    expect(finLogin.status).toBe(200);
    financeToken = String(finLogin.data.token);

    // Create Treasury Manager (PIN only) for SUSPENDED lifecycle test
    const createStaff = await reqJson(
      'POST',
      '/api/governance/users',
      {
        tenantId,
        groupId,
        companyId,
        fullName: 'Bagas Treasury',
        username: 'bagas.trs',
        pin: '556677',
        roleCode: 'TREASURY_MANAGER',
        scope: 'COMPANY',
      },
      adminToken
    );
    expect(createStaff.status).toBe(201);
    staffUserId = String(createStaff.data.userId);

    const staffLogin = await reqJson('POST', '/api/auth/pin-login', {
      identifier: 'bagas.trs',
      pin: '556677',
    });
    expect(staffLogin.status).toBe(200);
    staffToken = String(staffLogin.data.token);

    // Seed an isolated second tenant + company + user directly for strict cross-tenant tests
    otherTenantId = 'tenant-isolated-002';
    otherCompanyId = 'company-isolated-002';
    db.prepare(`INSERT INTO tenants (id, name, code, default_currency, is_demo) VALUES (?, 'Tenant Luar', 'EXT-02', 'IDR', 0)`).run(otherTenantId);
    db.prepare(`INSERT INTO corporate_groups (id, tenant_id, name, code, reporting_currency, is_demo) VALUES ('grp-ext-02', ?, 'External Group', 'GEXT', 'IDR', 0)`).run(otherTenantId);
    db.prepare(`INSERT INTO companies (id, tenant_id, group_id, name, legal_entity_name, code, industry_code, base_currency, is_demo) VALUES (?, ?, 'grp-ext-02', 'PT Luar', 'PT Luar Tbk', 'LUAR02', 'RETAIL', 'IDR', 0)`).run(otherCompanyId, otherTenantId);

    // Non-super-admin user scoped ONLY to otherTenantId
    const extUserRes = await reqJson(
      'POST',
      '/api/governance/users',
      {
        tenantId: otherTenantId,
        groupId: 'grp-ext-02',
        companyId: otherCompanyId,
        fullName: 'User Luar',
        username: 'user.luar',
        pin: '998877',
        roleCode: 'GROUP_ADMIN',
        scope: 'COMPANY',
      },
      adminToken
    );
    expect(extUserRes.status).toBe(201);
    const extLogin = await reqJson('POST', '/api/auth/pin-login', {
      identifier: 'user.luar',
      pin: '998877',
    });
    expect(extLogin.status).toBe(200);
    otherToken = String(extLogin.data.token);
  });

  it('1. Computes exact Cash Position math (Opening 100M + Inflow 25M - Outflow 15M = 110M)', async () => {
    const accRes = await reqJson(
      'POST',
      '/api/cash/accounts',
      {
        tenantId,
        companyId,
        accountName: 'BCA Operasional Utama',
        bankName: 'Bank Central Asia',
        accountHolder: 'PT Sentosa Tbk',
        description: 'Rekening uji posisi kas tepat',
        accountNumber: '8800112233',
        accountType: 'OPERATING',
        currencyCode: 'IDR',
        balanceDecimal: '100000000.00',
        openingBalanceDate: '2026-11-01',
      },
      adminToken
    );
    expect(accRes.status).toBe(201);
    bankAId = String(accRes.data.id);

    const inflowRes = await reqJson(
      'POST',
      '/api/cash/transactions',
      {
        tenantId,
        companyId,
        bankAccountId: bankAId,
        direction: 'INFLOW',
        category: 'OPERATING',
        directLineType: 'CUSTOMER_COLLECTION',
        description: 'Pelunasan Piutang Pelanggan A',
        counterparty: 'PT Pelanggan A',
        currencyCode: 'IDR',
        amountDecimal: '25000000.00',
        transactionDate: '2026-11-10',
        valueDate: '2026-11-10',
        autoApprove: true,
      },
      adminToken
    );
    expect(inflowRes.status).toBe(201);
    approvedTxId = String(inflowRes.data.id);

    const outflowRes = await reqJson(
      'POST',
      '/api/cash/transactions',
      {
        tenantId,
        companyId,
        bankAccountId: bankAId,
        direction: 'OUTFLOW',
        category: 'OPERATING',
        directLineType: 'SUPPLIER_PAYMENT',
        description: 'Pembayaran Pemasok Bahan Baku',
        counterparty: 'CV Pemasok B',
        currencyCode: 'IDR',
        amountDecimal: '15000000.00',
        transactionDate: '2026-11-15',
        valueDate: '2026-11-15',
        autoApprove: true,
      },
      adminToken
    );
    expect(outflowRes.status).toBe(201);

    const posRes = await reqJson(
      'GET',
      `/api/cash/position?tenantId=${tenantId}&companyId=${companyId}&currency=IDR&cutoffDate=2026-11-29`,
      undefined,
      adminToken
    );
    expect(posRes.status).toBe(200);
    const posResult = posRes.data.result as Record<string, unknown>;
    expect(posResult.totalCash).toBe('110000000.00');
    const breakdown = posResult.accountBreakdown as Array<Record<string, unknown>>;
    const bankRow = breakdown.find((r) => r.accountId === bankAId);
    expect(bankRow).toBeDefined();
    expect(bankRow?.openingBalance).toBe('100000000.00');
    expect(bankRow?.approvedInflows).toBe('25000000.00');
    expect(bankRow?.approvedOutflows).toBe('15000000.00');
    expect(bankRow?.endingBalance).toBe('110000000.00');
  });

  it('2. Executes atomic Internal Bank Transfer (A: 50M -> B: 20M, amount 10M => 40M/30M/70M) & excludes from Direct Cash Flow', async () => {
    // Adjust Bank A balance to exact 50M via approved outflow of 60M OR create two dedicated banks A_TRF and B_TRF
    const accFromRes = await reqJson(
      'POST',
      '/api/cash/accounts',
      {
        tenantId,
        companyId,
        accountName: 'Mandiri Pool A',
        bankName: 'Bank Mandiri',
        accountHolder: 'PT Sentosa Tbk',
        accountNumber: '1230004455',
        accountType: 'OPERATING',
        currencyCode: 'IDR',
        balanceDecimal: '50000000.00',
        openingBalanceDate: '2026-11-01',
      },
      adminToken
    );
    expect(accFromRes.status).toBe(201);
    const fromId = String(accFromRes.data.id);

    const accToRes = await reqJson(
      'POST',
      '/api/cash/accounts',
      {
        tenantId,
        companyId,
        accountName: 'BNI Operasional B',
        bankName: 'Bank Negara Indonesia',
        accountHolder: 'PT Sentosa Tbk',
        accountNumber: '4560007788',
        accountType: 'OPERATING',
        currencyCode: 'IDR',
        balanceDecimal: '20000000.00',
        openingBalanceDate: '2026-11-01',
      },
      adminToken
    );
    expect(accToRes.status).toBe(201);
    bankBId = String(accToRes.data.id);

    const trfRes = await reqJson(
      'POST',
      '/api/cash/transfers',
      {
        tenantId,
        companyId,
        fromBankAccountId: fromId,
        toBankAccountId: bankBId,
        amountDecimal: '10000000.00',
        transferDate: '2026-11-20',
        valueDate: '2026-11-20',
        description: 'Sweeping Likuiditas Pool A ke B',
        referenceNumber: 'TRF-20261120-01',
        autoApprove: true,
        idempotencyKey: 'idem-trf-001',
      },
      adminToken
    );
    expect(trfRes.status).toBe(201);
    expect(trfRes.data.status).toBe('APPROVED');

    // Verify idempotency deduplication on transfer
    const dupTrf = await reqJson(
      'POST',
      '/api/cash/transfers',
      {
        tenantId,
        companyId,
        fromBankAccountId: fromId,
        toBankAccountId: bankBId,
        amountDecimal: '10000000.00',
        transferDate: '2026-11-20',
        description: 'Sweeping Likuiditas Pool A ke B',
        autoApprove: true,
        idempotencyKey: 'idem-trf-001',
      },
      adminToken
    );
    expect(dupTrf.status).toBe(200);
    expect(dupTrf.data.deduplicated).toBe(true);

    // Check positions at cutoffDate 2026-11-29: Bank A_TRF = 40M, Bank B = 30M, Consolidated including bankA (110M) = 180M
    const posRes = await reqJson(
      'GET',
      `/api/cash/position?tenantId=${tenantId}&companyId=${companyId}&currency=IDR&cutoffDate=2026-11-29`,
      undefined,
      adminToken
    );
    expect(posRes.status).toBe(200);
    const posResult = posRes.data.result as Record<string, unknown>;
    const breakdown = posResult.accountBreakdown as Array<Record<string, unknown>>;
    const rowFrom = breakdown.find((r) => r.accountId === fromId);
    const rowTo = breakdown.find((r) => r.accountId === bankBId);
    expect(rowFrom?.endingBalance).toBe('40000000.00');
    expect(rowFrom?.transfersOut).toBe('10000000.00');
    expect(rowTo?.endingBalance).toBe('30000000.00');
    expect(rowTo?.transfersIn).toBe('10000000.00');
    expect(posResult.totalCash).toBe('180000000.00');

    // Direct Cash Flow must NOT include the 10M internal transfer legs (only 25M inflow and 15M outflow remain)
    const cfRes = await reqJson(
      'GET',
      `/api/cash/cash-flow-report?tenantId=${tenantId}&companyId=${companyId}&currency=IDR&grouping=MONTHLY&startDate=2026-11-01&endDate=2026-11-30`,
      undefined,
      adminToken
    );
    expect(cfRes.status).toBe(200);
    const cfResult = cfRes.data.result as Record<string, unknown>;
    expect(cfResult.totalInflow).toBe('25000000.00');
    expect(cfResult.totalOutflow).toBe('15000000.00');
  });

  it('3. Enforces validation, idempotency, DRAFT-only edit, inactive bank rejection & cross-tenant isolation', async () => {
    // Negative or zero amount rejected
    const zeroTx = await reqJson(
      'POST',
      '/api/cash/transactions',
      {
        tenantId,
        companyId,
        bankAccountId: bankAId,
        direction: 'OUTFLOW',
        category: 'OPERATING',
        directLineType: 'OPERATING_EXPENSE',
        description: 'Nominal Nol Tidak Valid',
        counterparty: 'Vendor',
        currencyCode: 'IDR',
        amountDecimal: '0.00',
        transactionDate: '2026-11-22',
      },
      adminToken
    );
    expect(zeroTx.status).toBe(400);

    // Create DRAFT tx with idempotencyKey
    const draftRes = await reqJson(
      'POST',
      '/api/cash/transactions',
      {
        tenantId,
        companyId,
        bankAccountId: bankAId,
        direction: 'OUTFLOW',
        category: 'OPERATING',
        directLineType: 'OPERATING_EXPENSE',
        description: 'Biaya Operasional Awal',
        counterparty: 'PT Listrik',
        currencyCode: 'IDR',
        amountDecimal: '1000000.00',
        transactionDate: '2026-11-22',
        saveAsDraft: true,
        idempotencyKey: 'idem-draft-1',
      },
      adminToken
    );
    expect(draftRes.status).toBe(201);
    draftTxId = String(draftRes.data.id);

    const dupDraft = await reqJson(
      'POST',
      '/api/cash/transactions',
      {
        tenantId,
        companyId,
        bankAccountId: bankAId,
        direction: 'OUTFLOW',
        category: 'OPERATING',
        directLineType: 'OPERATING_EXPENSE',
        description: 'Biaya Operasional Awal',
        counterparty: 'PT Listrik',
        currencyCode: 'IDR',
        amountDecimal: '1000000.00',
        transactionDate: '2026-11-22',
        saveAsDraft: true,
        idempotencyKey: 'idem-draft-1',
      },
      adminToken
    );
    expect(dupDraft.status).toBe(200);
    expect(dupDraft.data.deduplicated).toBe(true);

    // DRAFT edit succeeds (200)
    const editDraft = await reqJson(
      'PATCH',
      `/api/cash/transactions/${draftTxId}`,
      {
        description: 'Biaya Listrik Kantor Direvisi',
        amountDecimal: '1250000.00',
      },
      adminToken
    );
    expect(editDraft.status).toBe(200);

    // APPROVED edit fails with 409
    const editApproved = await reqJson(
      'PATCH',
      `/api/cash/transactions/${approvedTxId}`,
      { description: 'Coba Ubah Transaksi Disetujui' },
      adminToken
    );
    expect(editApproved.status).toBe(409);

    // Deactivate Bank B -> transaction against inactive bank fails (400)
    const toggleBank = await reqJson('PATCH', `/api/cash/accounts/${bankBId}/status`, undefined, adminToken);
    expect(toggleBank.status).toBe(200);
    expect(toggleBank.data.status).toBe('INACTIVE');

    const inactiveBankTx = await reqJson(
      'POST',
      '/api/cash/transactions',
      {
        tenantId,
        companyId,
        bankAccountId: bankBId,
        direction: 'INFLOW',
        category: 'OPERATING',
        directLineType: 'OTHER_CASH',
        description: 'Transaksi ke Rekening Nonaktif',
        counterparty: 'Tester',
        currencyCode: 'IDR',
        amountDecimal: '500000.00',
        transactionDate: '2026-11-23',
      },
      adminToken
    );
    expect(inactiveBankTx.status).toBe(400);

    // Cross-tenant isolation: external user cannot read tenantId's cash transactions or position
    const crossRead = await reqJson(
      'GET',
      `/api/cash/transactions?tenantId=${tenantId}&companyId=${companyId}`,
      undefined,
      otherToken
    );
    expect(crossRead.status).toBe(403);
  });

  it('4. Suspends user status (SUSPENDED), revokes active sessions & blocks PIN/password login', async () => {
    const suspendRes = await reqJson(
      'PATCH',
      `/api/governance/users/${staffUserId}/status`,
      { tenantId, status: 'SUSPENDED' },
      adminToken
    );
    expect(suspendRes.status).toBe(200);
    expect(suspendRes.data.status).toBe('SUSPENDED');

    // Previously active session token must now be rejected
    const meAfterSuspend = await reqJson('GET', '/api/auth/me', undefined, staffToken);
    expect(meAfterSuspend.status).toBe(401);

    // New PIN login must be rejected
    const pinAfterSuspend = await reqJson('POST', '/api/auth/pin-login', {
      identifier: 'bagas.trs',
      pin: '556677',
    });
    expect(pinAfterSuspend.status).toBe(401);
  });

  it('5. Executes single-use Forgot Password & Reset Password flow and revokes old sessions', async () => {
    const forgotRes = await reqJson('POST', '/api/auth/forgot-password', {
      identifier: 'dewi.fin@sentosa.co.id',
    });
    expect(forgotRes.status).toBe(200);
    const resetToken = String(forgotRes.data.devResetToken || '');
    expect(resetToken.length).toBeGreaterThanOrEqual(24);

    const resetRes = await reqJson('POST', '/api/auth/reset-password', {
      token: resetToken,
      newPassword: 'NewStrongPassword#2026',
    });
    expect(resetRes.status).toBe(200);

    // Old session revoked upon password reset
    const oldSessionCheck = await reqJson('GET', '/api/auth/me', undefined, financeToken);
    expect(oldSessionCheck.status).toBe(401);

    // Token cannot be reused
    const reuseRes = await reqJson('POST', '/api/auth/reset-password', {
      token: resetToken,
      newPassword: 'AnotherPassword#2026',
    });
    expect(reuseRes.status).toBe(400);

    // Login with new password succeeds
    const newLogin = await reqJson('POST', '/api/auth/login', {
      email: 'dewi.fin@sentosa.co.id',
      password: 'NewStrongPassword#2026',
    });
    expect(newLogin.status).toBe(200);
    financeToken = String(newLogin.data.token);
  });

  it('6. Applies dynamic per-tenant RBAC permission override immediately to API authorization', async () => {
    // Baseline: ACCOUNTANT does NOT have 'cash:approve'
    const preOverride = await reqJson(
      'POST',
      '/api/cash/transactions',
      {
        tenantId,
        companyId,
        bankAccountId: bankAId,
        direction: 'INFLOW',
        category: 'OPERATING',
        directLineType: 'CUSTOMER_COLLECTION',
        description: 'Uji Sebelum Override RBAC',
        counterparty: 'PT Uji',
        currencyCode: 'IDR',
        amountDecimal: '500000.00',
        transactionDate: '2026-11-24',
        autoApprove: true,
      },
      financeToken
    );
    expect(preOverride.status).toBe(201);
    expect(preOverride.data.status).toBe('PENDING_APPROVAL');

    // Grant ACCOUNTANT 'cash:approve' dynamically
    const grantRes = await reqJson(
      'PUT',
      '/api/governance/rbac/permission',
      {
        tenantId,
        roleCode: 'ACCOUNTANT',
        moduleCode: 'cash',
        actionCode: 'approve',
        allowed: true,
      },
      adminToken
    );
    expect(grantRes.status).toBe(200);

    // Immediately re-test: ACCOUNTANT can now auto-approve cash transaction
    const postOverride = await reqJson(
      'POST',
      '/api/cash/transactions',
      {
        tenantId,
        companyId,
        bankAccountId: bankAId,
        direction: 'INFLOW',
        category: 'OPERATING',
        directLineType: 'CUSTOMER_COLLECTION',
        description: 'Uji Sesudah Override RBAC',
        counterparty: 'PT Uji',
        currencyCode: 'IDR',
        amountDecimal: '500000.00',
        transactionDate: '2026-11-24',
        autoApprove: true,
      },
      financeToken
    );
    expect(postOverride.status).toBe(201);
    expect(postOverride.data.status).toBe('APPROVED');

    // Verify override is visible via /api/governance/rbac
    const rbacState = await reqJson('GET', `/api/governance/rbac?tenantId=${tenantId}`, undefined, adminToken);
    expect(rbacState.status).toBe(200);
    const overrides = rbacState.data.overrides as Array<Record<string, unknown>>;
    expect(overrides.some((o) => o.roleCode === 'ACCOUNTANT' && o.moduleCode === 'cash' && o.actionCode === 'approve' && o.allowed === true)).toBe(true);
  });

  it('7. Enforces COA CRUD, duplicate code 409 guard & deactivation block 409 when referenced by cash tx', async () => {
    const createCoa = await reqJson(
      'POST',
      '/api/master-data/coa',
      {
        tenantId,
        code: '1101-KAS',
        name: 'Kas & Setara Kas Bank Operasional',
        accountType: 'ASSET',
        cashFlowSection: 'OPERATING',
        normalBalance: 'DEBIT',
        isHeader: false,
      },
      adminToken
    );
    expect(createCoa.status).toBe(201);
    coaId = String(createCoa.data.id);

    // Duplicate code in same tenant -> 409
    const dupCoa = await reqJson(
      'POST',
      '/api/master-data/coa',
      {
        tenantId,
        code: '1101-KAS',
        name: 'Duplikat COA',
        accountType: 'ASSET',
      },
      adminToken
    );
    expect(dupCoa.status).toBe(409);

    // Reference COA in cash transaction
    const txWithCoa = await reqJson(
      'POST',
      '/api/cash/transactions',
      {
        tenantId,
        companyId,
        bankAccountId: bankAId,
        coaId,
        direction: 'OUTFLOW',
        category: 'OPERATING',
        directLineType: 'OPERATING_EXPENSE',
        description: 'Transaksi Dengan COA 1101-KAS',
        counterparty: 'PT ATK',
        currencyCode: 'IDR',
        amountDecimal: '250000.00',
        transactionDate: '2026-11-25',
        saveAsDraft: true,
      },
      adminToken
    );
    expect(txWithCoa.status).toBe(201);

    // Deactivating referenced COA must be blocked (409)
    const deactivateCoa = await reqJson('PATCH', `/api/master-data/coa/${coaId}/status`, undefined, adminToken);
    expect(deactivateCoa.status).toBe(409);
  });

  it('8. Uploads valid PDF/PNG attachments, rejects spoofed magic bytes, and enforces tenant isolation on download', async () => {
    // Valid PDF magic bytes (%PDF-1.4...)
    const validPdfBytes = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n', 'ascii');
    const upPdf = await reqJson(
      'POST',
      `/api/cash/transactions/${draftTxId}/attachments`,
      {
        fileName: 'bukti-listrik.pdf',
        mimeType: 'application/pdf',
        dataBase64: validPdfBytes.toString('base64'),
      },
      adminToken
    );
    expect(upPdf.status).toBe(201);
    const pdfAttId = String((upPdf.data.attachment as Record<string, unknown>).id);

    // Valid PNG magic bytes
    const validPngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    const upPng = await reqJson(
      'POST',
      `/api/cash/transactions/${draftTxId}/attachments`,
      {
        fileName: 'struk.png',
        mimeType: 'image/png',
        dataBase64: validPngBytes.toString('base64'),
      },
      adminToken
    );
    expect(upPng.status).toBe(201);

    // Spoofed PDF (plain text disguised as application/pdf) must fail with 400
    const spoofedPdf = await reqJson(
      'POST',
      `/api/cash/transactions/${draftTxId}/attachments`,
      {
        fileName: 'palsu.pdf',
        mimeType: 'application/pdf',
        dataBase64: Buffer.from('not-really-a-pdf-script', 'utf8').toString('base64'),
      },
      adminToken
    );
    expect(spoofedPdf.status).toBe(400);

    // Authenticated same-tenant download returns exact binary bytes
    const dlOk = await reqRaw('GET', `/api/cash/attachments/${pdfAttId}/download`, adminToken);
    expect(dlOk.status).toBe(200);
    expect(dlOk.bytes.equals(validPdfBytes)).toBe(true);

    // Cross-tenant download must fail with 403
    const dlCross = await reqRaw('GET', `/api/cash/attachments/${pdfAttId}/download`, otherToken);
    expect(dlCross.status).toBe(403);
  });

  it('9. Enforces append-only audit_logs immutability at the database trigger layer', () => {
    const sampleLog = db.prepare(`SELECT id FROM audit_logs LIMIT 1`).get() as { id: string } | undefined;
    expect(sampleLog).toBeDefined();

    expect(() => {
      db.prepare(`UPDATE audit_logs SET action = 'TAMPERED' WHERE id = ?`).run(sampleLog!.id);
    }).toThrow(/append-only/i);

    expect(() => {
      db.prepare(`DELETE FROM audit_logs WHERE id = ?`).run(sampleLog!.id);
    }).toThrow(/append-only/i);
  });
});

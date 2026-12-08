import crypto from 'crypto';
import { DatabaseSync } from 'node:sqlite';
import { INDUSTRY_TEMPLATES } from '../../config/industryTemplates';
import { calculateDepositSchedule, generateLoanAmortizationSchedule } from '../../lib/financial-engine/treasuryEngine';
import { buildThirteenWeekForecast, runDeterministicScenarioSimulation } from '../../lib/financial-engine/forecastScenarioEngine';
import { calculateInventoryValuation } from '../../lib/financial-engine/arApInventoryEngine';
import { computeConsolidationSummary } from '../../lib/financial-engine/phase3Engine';
import { CurrencyCode } from '../../types/ctms';
import { encryptAccountNumber, maskAccountNumber } from '../config/env';
import { recordAuditLog } from './database';
import { hashPassword } from '../security/auth';
import { upsertCoaStatementMapping } from '../services/budgetForecastService';
import {
  createCommodityExposure,
  recordCommodityPrice,
  runAndSaveFourDomainSensitivity,
} from '../services/commoditySensitivityService';
import {
  createDebtCovenant,
  createIntercompanyTransaction,
  createRiskRegisterEntry,
  ensureDefaultConnectors,
  ensureDefaultEwsRules,
  ensureDefaultTranslationPolicies,
  runEarlyWarningScan,
} from '../services/phase3EnterpriseService';
import {
  executeAndSaveStressTest,
  syncCalculationRegistryToDb,
} from '../services/phase3Phase4IntegrationService';

export interface DemoSeedResult {
  tenantId: string;
  groupId: string;
  companyIds: string[];
  summary: {
    companies: number;
    bankAccounts: number;
    transactions: number;
    budgets: number;
    financialStatements: number;
    scenarios: number;
    stressTests: number;
    macroItems: number;
    commodityExposures: number;
    sensitivities: number;
    covenants: number;
    risks: number;
    ewsAlerts: number;
    approvals: number;
    consolidationRuns: number;
    formulaCount: number;
  };
}

export function seedDemoSandbox(
  db: DatabaseSync,
  actorId: string,
  actorEmail: string,
  correlationId: string
): DemoSeedResult {
  const existingDemo = db.prepare(`SELECT id FROM tenants WHERE code = 'DEMO-NUSANTARA'`).get() as
    | { id: string }
    | undefined;

  if (existingDemo) {
    // Delete child rows in RESTRICT foreign-key order before cascading tenant deletion
    db.prepare(`DELETE FROM cash_pooling_rules WHERE tenant_id = ?`).run(existingDemo.id);
    db.prepare(`DELETE FROM transaction_transfer_links WHERE tenant_id = ?`).run(existingDemo.id);
    db.prepare(`DELETE FROM customer_receipt_allocations WHERE tenant_id = ?`).run(existingDemo.id);
    db.prepare(`DELETE FROM customer_receipts WHERE tenant_id = ?`).run(existingDemo.id);
    db.prepare(`DELETE FROM customer_invoices WHERE tenant_id = ?`).run(existingDemo.id);
    db.prepare(`DELETE FROM customers WHERE tenant_id = ?`).run(existingDemo.id);
    db.prepare(`DELETE FROM payment_plans WHERE tenant_id = ?`).run(existingDemo.id);
    db.prepare(`DELETE FROM vendor_invoices WHERE tenant_id = ?`).run(existingDemo.id);
    db.prepare(`DELETE FROM vendors WHERE tenant_id = ?`).run(existingDemo.id);
    db.prepare(`DELETE FROM macro_news WHERE tenant_id = ?`).run(existingDemo.id);
    db.prepare(`DELETE FROM tenants WHERE id = ?`).run(existingDemo.id);
  }

  const todayDate = new Date().toISOString().slice(0, 10);
  const nowIso = new Date().toISOString();

  const tenantId = crypto.randomUUID();
  const groupId = crypto.randomUUID();
  const compMfgId = crypto.randomUUID();
  const compSaasId = crypto.randomUUID();
  const compTrdId = crypto.randomUUID();

  const branchJktId = crypto.randomUUID();
  const branchSbyId = crypto.randomUUID();
  const branchSgpId = crypto.randomUUID();

  const deptFinId = crypto.randomUUID();
  const deptOpsId = crypto.randomUUID();

  const periodOctMfgId = crypto.randomUUID();
  const periodNovMfgId = crypto.randomUUID();
  const periodNovSaasId = crypto.randomUUID();
  const periodNovTrdId = crypto.randomUUID();

  db.prepare(
    `INSERT INTO tenants (id, name, code, default_currency, timezone, fiscal_year_start_month, status, is_demo)
     VALUES (?, ?, ?, ?, 'Asia/Jakarta', 1, 'ACTIVE', 1)`
  ).run(tenantId, 'Grup Nusantara Mandiri [DEMO]', 'DEMO-NUSANTARA', 'IDR');

  db.prepare(
    `INSERT INTO corporate_groups (id, tenant_id, name, code, reporting_currency, is_demo) VALUES (?, ?, ?, ?, ?, 1)`
  ).run(groupId, tenantId, 'PT Nusantara Holding Tbk [DEMO]', 'NH-GRP', 'IDR');

  db.prepare(
    `INSERT INTO companies (id, tenant_id, group_id, name, legal_entity_name, tax_id, code, industry_code, base_currency, fiscal_year_start_month, is_demo)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)`
  ).run(
    compMfgId,
    tenantId,
    groupId,
    'PT Nusantara Manufaktur Tbk [DEMO]',
    'PT Nusantara Manufaktur Industri Tbk',
    '01.234.567.8-091.000',
    'NMF-ID',
    'MANUFACTURING',
    'IDR'
  );

  db.prepare(
    `INSERT INTO companies (id, tenant_id, group_id, name, legal_entity_name, tax_id, code, industry_code, base_currency, fiscal_year_start_month, is_demo)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)`
  ).run(
    compSaasId,
    tenantId,
    groupId,
    'PT Nusantara Digital SaaS [DEMO]',
    'PT Nusantara Teknologi Awan Indonesia',
    '02.987.654.3-012.000',
    'NDS-ID',
    'SAAS',
    'USD'
  );

  db.prepare(
    `INSERT INTO companies (id, tenant_id, group_id, name, legal_entity_name, tax_id, code, industry_code, base_currency, fiscal_year_start_month, is_demo)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)`
  ).run(
    compTrdId,
    tenantId,
    groupId,
    'Nusantara Global Trading Pte Ltd [DEMO]',
    'Nusantara Global Commodity & Trading Pte Ltd',
    '202199881K',
    'NGT-SG',
    'DISTRIBUTION',
    'SGD'
  );

  db.prepare(
    `INSERT INTO branches (id, tenant_id, company_id, name, code, city) VALUES (?, ?, ?, ?, ?, ?)`
  ).run(branchJktId, tenantId, compMfgId, 'Kantor Pusat Jakarta', 'JKT-HQ', 'Jakarta');
  db.prepare(
    `INSERT INTO branches (id, tenant_id, company_id, name, code, city) VALUES (?, ?, ?, ?, ?, ?)`
  ).run(branchSbyId, tenantId, compMfgId, 'Pabrik Gresik & Surabaya', 'SBY-PLT', 'Surabaya');
  db.prepare(
    `INSERT INTO branches (id, tenant_id, company_id, name, code, city) VALUES (?, ?, ?, ?, ?, ?)`
  ).run(branchSgpId, tenantId, compTrdId, 'Marina Bay Regional Desk', 'SGP-HUB', 'Singapore');

  db.prepare(
    `INSERT INTO departments (id, tenant_id, company_id, branch_id, name, cost_center_code, profit_center_code) VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(deptFinId, tenantId, compMfgId, branchJktId, 'Corporate Treasury & Finance', 'CC-FIN-01', 'PC-CORP');
  db.prepare(
    `INSERT INTO departments (id, tenant_id, company_id, branch_id, name, cost_center_code, profit_center_code) VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(deptOpsId, tenantId, compMfgId, branchSbyId, 'Operasional & Produksi Gresik', 'CC-OPS-02', 'PC-MFG');

  db.prepare(
    `INSERT INTO fiscal_periods (id, tenant_id, company_id, period_code, start_date, end_date, status) VALUES (?, ?, ?, ?, ?, ?, 'LOCKED')`
  ).run(periodOctMfgId, tenantId, compMfgId, '2026-10', '2026-10-01', '2026-10-31');
  db.prepare(
    `INSERT INTO fiscal_periods (id, tenant_id, company_id, period_code, start_date, end_date, status) VALUES (?, ?, ?, ?, ?, ?, 'OPEN')`
  ).run(periodNovMfgId, tenantId, compMfgId, '2026-11', '2026-11-01', '2026-11-30');
  db.prepare(
    `INSERT INTO fiscal_periods (id, tenant_id, company_id, period_code, start_date, end_date, status) VALUES (?, ?, ?, ?, ?, ?, 'OPEN')`
  ).run(periodNovSaasId, tenantId, compSaasId, '2026-11', '2026-11-01', '2026-11-30');
  db.prepare(
    `INSERT INTO fiscal_periods (id, tenant_id, company_id, period_code, start_date, end_date, status) VALUES (?, ?, ?, ?, ?, ?, 'OPEN')`
  ).run(periodNovTrdId, tenantId, compTrdId, '2026-11', '2026-11-01', '2026-11-30');

  // Explicit FX Rates across 0001-schema supported currencies
  const rates: Array<[string, string, string]> = [
    ['USD', 'IDR', '15850.0000'],
    ['SGD', 'IDR', '11820.0000'],
    ['EUR', 'IDR', '16950.0000'],
    ['JPY', 'IDR', '104.5000'],
    ['AUD', 'IDR', '10320.0000'],
  ];
  for (const [fromC, toC, rate] of rates) {
    db.prepare(
      `INSERT INTO exchange_rates (id, tenant_id, from_currency, to_currency, rate, effective_date, source)
       VALUES (?, ?, ?, ?, ?, '2026-11-29', 'Bank Indonesia JISDOR [DEMO]')`
    ).run(crypto.randomUUID(), tenantId, fromC, toC, rate);
  }

  // Assign actor Group CFO membership on Demo Tenant
  db.prepare(
    `INSERT INTO memberships (id, tenant_id, user_id, group_id, company_id, role_code, scope, approval_limit_decimal)
     VALUES (?, ?, ?, ?, NULL, 'GROUP_CFO', 'GROUP', '999999999999.00')`
  ).run(crypto.randomUUID(), tenantId, actorId, groupId);

  // Secondary Maker / Company CFO user (distinct from actorId so Maker-Checker demo approvals show dual control)
  const existingStaff = db.prepare(`SELECT id FROM users WHERE email = 'cfo.saas.demo@ctms.local'`).get() as
    | { id: string }
    | undefined;
  const staffId = existingStaff?.id ?? crypto.randomUUID();
  if (!existingStaff) {
    const demoPassHash = hashPassword(crypto.randomBytes(24).toString('hex'));
    db.prepare(
      `INSERT INTO users (id, email, username, full_name, password_hash, is_super_admin, is_active)
       VALUES (?, ?, 'cfo.saas.demo', 'Company CFO SaaS [DEMO]', ?, 0, 1)`
    ).run(staffId, 'cfo.saas.demo@ctms.local', demoPassHash);
  }
  db.prepare(
    `INSERT INTO memberships (id, tenant_id, user_id, group_id, company_id, role_code, scope, approval_limit_decimal)
     VALUES (?, ?, ?, ?, ?, 'COMPANY_CFO', 'COMPANY', '5000000000.00')`
  ).run(crypto.randomUUID(), tenantId, staffId, groupId, compSaasId);

  // Chart of Accounts + Statement Mappings
  const coaEntries: Array<{
    id: string;
    code: string;
    name: string;
    type: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
    cf: 'OPERATING' | 'INVESTING' | 'FINANCING';
    bal: 'DEBIT' | 'CREDIT';
    bucket: string;
    sign: 1 | -1;
    wc: boolean;
  }> = [
    { id: crypto.randomUUID(), code: '1101', name: 'Kas dan Setara Kas Bank', type: 'ASSET', cf: 'OPERATING', bal: 'DEBIT', bucket: 'CASH_AND_EQUIVALENTS', sign: 1, wc: false },
    { id: crypto.randomUUID(), code: '1102', name: 'Piutang Usaha Pelanggan', type: 'ASSET', cf: 'OPERATING', bal: 'DEBIT', bucket: 'TRADE_RECEIVABLES', sign: 1, wc: true },
    { id: crypto.randomUUID(), code: '1103', name: 'Persediaan Bahan Baku & Barang Jadi', type: 'ASSET', cf: 'OPERATING', bal: 'DEBIT', bucket: 'INVENTORY', sign: 1, wc: true },
    { id: crypto.randomUUID(), code: '1201', name: 'Aset Tetap Mesin & Pabrik', type: 'ASSET', cf: 'INVESTING', bal: 'DEBIT', bucket: 'CAPEX', sign: 1, wc: false },
    { id: crypto.randomUUID(), code: '2101', name: 'Utang Usaha Pemasok', type: 'LIABILITY', cf: 'OPERATING', bal: 'CREDIT', bucket: 'TRADE_PAYABLES', sign: 1, wc: true },
    { id: crypto.randomUUID(), code: '2201', name: 'Pinjaman Investasi & Modal Kerja', type: 'LIABILITY', cf: 'FINANCING', bal: 'CREDIT', bucket: 'LONG_TERM_DEBT', sign: 1, wc: false },
    { id: crypto.randomUUID(), code: '3101', name: 'Ekuitas Pemegang Saham & Laba Ditahan', type: 'EQUITY', cf: 'FINANCING', bal: 'CREDIT', bucket: 'TOTAL_EQUITY', sign: 1, wc: false },
    { id: crypto.randomUUID(), code: '4101', name: 'Pendapatan Penjualan & Ekspor', type: 'REVENUE', cf: 'OPERATING', bal: 'CREDIT', bucket: 'REVENUE', sign: 1, wc: false },
    { id: crypto.randomUUID(), code: '5101', name: 'Harga Pokok Penjualan (COGS)', type: 'EXPENSE', cf: 'OPERATING', bal: 'DEBIT', bucket: 'COGS', sign: 1, wc: false },
    { id: crypto.randomUUID(), code: '6101', name: 'Beban Gaji, Upah & Tunjangan', type: 'EXPENSE', cf: 'OPERATING', bal: 'DEBIT', bucket: 'LABOR_EXPENSE', sign: 1, wc: false },
    { id: crypto.randomUUID(), code: '6201', name: 'Beban Operasional & Umum (OPEX)', type: 'EXPENSE', cf: 'OPERATING', bal: 'DEBIT', bucket: 'OPEX', sign: 1, wc: false },
    { id: crypto.randomUUID(), code: '7101', name: 'Beban Bunga Fasilitas Pinjaman', type: 'EXPENSE', cf: 'FINANCING', bal: 'DEBIT', bucket: 'INTEREST_EXPENSE', sign: 1, wc: false },
  ];

  const coaByCode = new Map<string, string>();
  for (const c of coaEntries) {
    coaByCode.set(c.code, c.id);
    db.prepare(
      `INSERT INTO chart_of_accounts (id, tenant_id, parent_id, code, name, account_type, cash_flow_section, normal_balance, is_header, is_active, description)
       VALUES (?, ?, NULL, ?, ?, ?, ?, ?, 0, 1, ?)`
    ).run(c.id, tenantId, c.code, c.name, c.type, c.cf, c.bal, `Akun COA simulasi ${c.name}`);

    upsertCoaStatementMapping({
      db,
      tenantId,
      companyId: compMfgId,
      coaId: c.id,
      statementBucket: c.bucket,
      signMultiplier: c.sign,
      isOperatingWc: c.wc,
      notes: 'Pemetaan standar otomatis [DEMO]',
      actorId,
    });
  }

  // Bank Accounts (6 accounts across 3 entities)
  const bankMfgIdr = crypto.randomUUID();
  const bankMfgUsd = crypto.randomUUID();
  const cashMfgHand = crypto.randomUUID();
  const bankSaasUsd = crypto.randomUUID();
  const bankTrdSgd = crypto.randomUUID();
  const bankTrdUsd = crypto.randomUUID();

  db.prepare(
    `INSERT INTO bank_accounts (id, tenant_id, company_id, branch_id, account_name, bank_name, account_number, account_number_masked, account_type, currency_code, opening_balance_decimal, opening_balance_date, balance_decimal, restricted_decimal, blocked_decimal, minimum_operating_decimal, account_holder, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '2026-11-01', ?, ?, ?, ?, 'PT Nusantara Manufaktur Tbk', 'ACTIVE')`
  ).run(bankMfgIdr, tenantId, compMfgId, branchJktId, 'Giro Operasional Utama IDR', 'Bank Mandiri', '****123-1', '****123-1', 'OPERATING', 'IDR', '38820000000.00', '42850000000.00', '3500000000.00', '500000000.00', '15000000000.00');

  db.prepare(
    `INSERT INTO bank_accounts (id, tenant_id, company_id, branch_id, account_name, bank_name, account_number, account_number_masked, account_type, currency_code, opening_balance_decimal, opening_balance_date, balance_decimal, restricted_decimal, blocked_decimal, minimum_operating_decimal, account_holder, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '2026-11-01', ?, ?, ?, ?, 'PT Nusantara Manufaktur Tbk', 'ACTIVE')`
  ).run(bankMfgUsd, tenantId, compMfgId, branchJktId, 'Rekening Ekspor-Impor USD', 'BCA', '****901-8', '****901-8', 'TREASURY_POOL', 'USD', '1030000.00', '1450000.00', '150000.00', '0.00', '350000.00');

  db.prepare(
    `INSERT INTO bank_accounts (id, tenant_id, company_id, branch_id, account_name, bank_name, account_number, account_number_masked, account_type, currency_code, opening_balance_decimal, opening_balance_date, balance_decimal, restricted_decimal, blocked_decimal, minimum_operating_decimal, account_holder, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '2026-11-01', ?, ?, ?, ?, 'Pabrik Gresik Operational', 'ACTIVE')`
  ).run(cashMfgHand, tenantId, compMfgId, branchSbyId, 'Kas Kecil Pabrik Gresik', 'Kas Tunai', '****Y-01', '****Y-01', 'CASH_ON_HAND', 'IDR', '385000000.00', '385000000.00', '0.00', '0.00', '100000000.00');

  db.prepare(
    `INSERT INTO bank_accounts (id, tenant_id, company_id, branch_id, account_name, bank_name, account_number, account_number_masked, account_type, currency_code, opening_balance_decimal, opening_balance_date, balance_decimal, restricted_decimal, blocked_decimal, minimum_operating_decimal, account_holder, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '2026-11-01', ?, ?, ?, ?, 'PT Nusantara Digital SaaS', 'ACTIVE')`
  ).run(bankSaasUsd, tenantId, compSaasId, null, 'Operating Treasury USD', 'DBS Singapore', '****19-4', '****19-4', 'OPERATING', 'USD', '950000.00', '920000.00', '50000.00', '0.00', '250000.00');

  db.prepare(
    `INSERT INTO bank_accounts (id, tenant_id, company_id, branch_id, account_name, bank_name, account_number, account_number_masked, account_type, currency_code, opening_balance_decimal, opening_balance_date, balance_decimal, restricted_decimal, blocked_decimal, minimum_operating_decimal, account_holder, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '2026-11-01', ?, ?, ?, ?, 'Nusantara Global Trading Pte Ltd', 'ACTIVE')`
  ).run(bankTrdSgd, tenantId, compTrdId, branchSgpId, 'Trading Settlement SGD', 'OCBC Bank', '****842-2', '****842-2', 'OPERATING', 'SGD', '1180000.00', '1340000.00', '80000.00', '0.00', '300000.00');

  db.prepare(
    `INSERT INTO bank_accounts (id, tenant_id, company_id, branch_id, account_name, bank_name, account_number, account_number_masked, account_type, currency_code, opening_balance_decimal, opening_balance_date, balance_decimal, restricted_decimal, blocked_decimal, minimum_operating_decimal, account_holder, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '2026-11-01', ?, ?, ?, ?, 'Nusantara Global Trading Pte Ltd', 'ACTIVE')`
  ).run(bankTrdUsd, tenantId, compTrdId, branchSgpId, 'Commodity Trade Escrow USD', 'Citibank Singapore', '****512-9', '****512-9', 'ESCROW', 'USD', '410000.00', '510000.00', '120000.00', '0.00', '100000.00');

  // Cash Transactions (with COA links + multi-entity)
  const txRows: Array<{
    companyId: string;
    bankId: string;
    periodId: string;
    deptId: string | null;
    coaCode: string;
    direction: string;
    category: string;
    lineType: string;
    desc: string;
    counterparty: string;
    currency: string;
    amount: string;
    date: string;
    status: string;
  }> = [
    { companyId: compMfgId, bankId: bankMfgIdr, periodId: periodNovMfgId, deptId: deptFinId, coaCode: '4101', direction: 'INFLOW', category: 'OPERATING', lineType: 'CUSTOMER_COLLECTION', desc: 'Pelunasan distributor Jawa Barat (Batch Nov)', counterparty: 'PT Distribusi Sentosa', currency: 'IDR', amount: '18400000000.00', date: '2026-11-05', status: 'APPROVED' },
    { companyId: compMfgId, bankId: bankMfgIdr, periodId: periodNovMfgId, deptId: deptOpsId, coaCode: '5101', direction: 'OUTFLOW', category: 'OPERATING', lineType: 'SUPPLIER_PAYMENT', desc: 'Pembelian bijih plastik & bahan baku lokal', counterparty: 'PT Petrokimia Nusantara', currency: 'IDR', amount: '9200000000.00', date: '2026-11-08', status: 'APPROVED' },
    { companyId: compMfgId, bankId: bankMfgIdr, periodId: periodNovMfgId, deptId: deptFinId, coaCode: '6101', direction: 'OUTFLOW', category: 'OPERATING', lineType: 'PAYROLL', desc: 'Penggajian karyawan pusat & pabrik Gresik', counterparty: 'Payroll Internal', currency: 'IDR', amount: '3150000000.00', date: '2026-11-25', status: 'APPROVED' },
    { companyId: compMfgId, bankId: bankMfgIdr, periodId: periodNovMfgId, deptId: deptFinId, coaCode: '6201', direction: 'OUTFLOW', category: 'OPERATING', lineType: 'TAX_PAYMENT', desc: 'Setoran PPh Badan & PPN Masa Oktober', counterparty: 'DJP Kemenkeu', currency: 'IDR', amount: '1420000000.00', date: '2026-11-15', status: 'APPROVED' },
    { companyId: compMfgId, bankId: bankMfgIdr, periodId: periodNovMfgId, deptId: deptOpsId, coaCode: '1201', direction: 'OUTFLOW', category: 'INVESTING', lineType: 'CAPEX', desc: 'Uang muka mesin injeksi lini produksi 4', counterparty: 'PT Teknik Presisi', currency: 'IDR', amount: '2800000000.00', date: '2026-11-18', status: 'APPROVED' },
    { companyId: compMfgId, bankId: bankMfgUsd, periodId: periodNovMfgId, deptId: deptFinId, coaCode: '4101', direction: 'INFLOW', category: 'OPERATING', lineType: 'CUSTOMER_COLLECTION', desc: 'Ekspor komponen kemasan ASEAN', counterparty: 'Apex Packaging Pte Ltd', currency: 'USD', amount: '420000.00', date: '2026-11-12', status: 'APPROVED' },
    { companyId: compMfgId, bankId: bankMfgIdr, periodId: periodNovMfgId, deptId: deptFinId, coaCode: '7101', direction: 'OUTFLOW', category: 'FINANCING', lineType: 'DEBT_SERVICE', desc: 'Cicilan pokok & bunga kredit investasi Q4', counterparty: 'Bank Mandiri Korporasi', currency: 'IDR', amount: '1850000000.00', date: '2026-11-28', status: 'PENDING_APPROVAL' },
    { companyId: compSaasId, bankId: bankSaasUsd, periodId: periodNovSaasId, deptId: null, coaCode: '4101', direction: 'INFLOW', category: 'OPERATING', lineType: 'CUSTOMER_COLLECTION', desc: 'Enterprise annual ARR renewals', counterparty: 'Regional Enterprise Clients', currency: 'USD', amount: '310000.00', date: '2026-11-10', status: 'APPROVED' },
    { companyId: compSaasId, bankId: bankSaasUsd, periodId: periodNovSaasId, deptId: null, coaCode: '6201', direction: 'OUTFLOW', category: 'OPERATING', lineType: 'OPERATING_EXPENSE', desc: 'Cloud infrastructure & compute cluster', counterparty: 'Cloud Hyperscaler', currency: 'USD', amount: '145000.00', date: '2026-11-14', status: 'APPROVED' },
    { companyId: compSaasId, bankId: bankSaasUsd, periodId: periodNovSaasId, deptId: null, coaCode: '6101', direction: 'OUTFLOW', category: 'OPERATING', lineType: 'PAYROLL', desc: 'Engineering & Product payroll', counterparty: 'Gusto / Payroll', currency: 'USD', amount: '195000.00', date: '2026-11-25', status: 'APPROVED' },
    { companyId: compTrdId, bankId: bankTrdSgd, periodId: periodNovTrdId, deptId: null, coaCode: '4101', direction: 'INFLOW', category: 'OPERATING', lineType: 'CUSTOMER_COLLECTION', desc: 'Pengapalan kontrak olahan sawit & polimer SG', counterparty: 'Pacific Trade Partners', currency: 'SGD', amount: '680000.00', date: '2026-11-11', status: 'APPROVED' },
    { companyId: compTrdId, bankId: bankTrdSgd, periodId: periodNovTrdId, deptId: null, coaCode: '5101', direction: 'OUTFLOW', category: 'OPERATING', lineType: 'SUPPLIER_PAYMENT', desc: 'Pelunasan kargo CPO & logistik pelabuhan', counterparty: 'Jurong Logistics Hub', currency: 'SGD', amount: '495000.00', date: '2026-11-16', status: 'APPROVED' },
    { companyId: compTrdId, bankId: bankTrdUsd, periodId: periodNovTrdId, deptId: null, coaCode: '4101', direction: 'INFLOW', category: 'OPERATING', lineType: 'CUSTOMER_COLLECTION', desc: 'Settlement Letter of Credit ekspor USD', counterparty: 'Sumitomo Trading', currency: 'USD', amount: '240000.00', date: '2026-11-21', status: 'APPROVED' },
  ];

  for (const r of txRows) {
    db.prepare(
      `INSERT INTO cash_transactions (
         id, tenant_id, company_id, department_id, bank_account_id, fiscal_period_id,
         coa_id, is_internal_transfer, direction, category, direct_line_type,
         description, counterparty, currency_code, amount_decimal, transaction_date,
         status, maker_id, checker_id
       ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      tenantId,
      r.companyId,
      r.deptId,
      r.bankId,
      r.periodId,
      coaByCode.get(r.coaCode) ?? null,
      r.direction,
      r.category,
      r.lineType,
      r.desc,
      r.counterparty,
      r.currency,
      r.amount,
      r.date,
      r.status,
      actorId,
      r.status === 'APPROVED' ? actorId : null
    );
  }

  // Atomic Internal Bank Transfer (Mandiri IDR -> Kas Kecil Gresik IDR, excluded from OCF inflows/outflows)
  const xferLinkId = crypto.randomUUID();
  const xferOutId = crypto.randomUUID();
  const xferInId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO cash_transactions (
       id, tenant_id, company_id, branch_id, bank_account_id, fiscal_period_id,
       coa_id, is_internal_transfer, transfer_link_id, direction, category, direct_line_type,
       description, counterparty, currency_code, amount_decimal, transaction_date,
       status, maker_id, checker_id
     ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, 'OUTFLOW', 'OPERATING', 'INTERNAL_TRANSFER', 'Pengisian kas operasional pabrik Gresik', 'Kas Kecil Pabrik Gresik', 'IDR', '250000000.00', '2026-11-19', 'APPROVED', ?, ?)`
  ).run(xferOutId, tenantId, compMfgId, branchJktId, bankMfgIdr, periodNovMfgId, coaByCode.get('1101') ?? null, xferLinkId, actorId, actorId);
  db.prepare(
    `INSERT INTO cash_transactions (
       id, tenant_id, company_id, branch_id, bank_account_id, fiscal_period_id,
       coa_id, is_internal_transfer, transfer_link_id, direction, category, direct_line_type,
       description, counterparty, currency_code, amount_decimal, transaction_date,
       status, maker_id, checker_id
     ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, 'INFLOW', 'OPERATING', 'INTERNAL_TRANSFER', 'Penerimaan pengisian kas operasional dari Mandiri HQ', 'Giro Operasional Utama IDR', 'IDR', '250000000.00', '2026-11-19', 'APPROVED', ?, ?)`
  ).run(xferInId, tenantId, compMfgId, branchSbyId, cashMfgHand, periodNovMfgId, coaByCode.get('1101') ?? null, xferLinkId, actorId, actorId);
  db.prepare(
    `INSERT INTO transaction_transfer_links (
       id, tenant_id, company_id, from_bank_account_id, to_bank_account_id,
       outflow_transaction_id, inflow_transaction_id, currency_code, amount_decimal,
       transfer_date, reference_number, status, created_by
     ) VALUES (?, ?, ?, ?, ?, ?, ?, 'IDR', '250000000.00', '2026-11-19', 'TRF-GRS-1119', 'APPROVED', ?)`
  ).run(xferLinkId, tenantId, compMfgId, bankMfgIdr, cashMfgHand, xferOutId, xferInId, actorId);

  // Treasury Instruments
  db.prepare(
    `INSERT INTO treasury_instruments (id, tenant_id, company_id, instrument_type, name, counterparty_bank, currency_code, principal_decimal, outstanding_decimal, annual_interest_rate_pct, day_count_basis, start_date, maturity_date, covenant_min_dscr, status)
     VALUES (?, ?, ?, 'DEPOSIT', 'Deposito Berjangka 3 Bulan', 'Bank BRI', 'IDR', '15000000000.00', '15000000000.00', '6.15', 365, '2026-10-01', '2027-01-01', NULL, 'ACTIVE')`
  ).run(crypto.randomUUID(), tenantId, compMfgId);

  db.prepare(
    `INSERT INTO treasury_instruments (id, tenant_id, company_id, instrument_type, name, counterparty_bank, currency_code, principal_decimal, outstanding_decimal, annual_interest_rate_pct, day_count_basis, start_date, maturity_date, covenant_min_dscr, status)
     VALUES (?, ?, ?, 'LOAN', 'Kredit Investasi Pabrik Lini 3-4', 'Bank Mandiri', 'IDR', '60000000000.00', '42000000000.00', '8.75', 360, '2024-06-01', '2028-06-01', '1.25', 'ACTIVE')`
  ).run(crypto.randomUUID(), tenantId, compMfgId);

  db.prepare(
    `INSERT INTO treasury_instruments (id, tenant_id, company_id, instrument_type, name, counterparty_bank, currency_code, principal_decimal, outstanding_decimal, annual_interest_rate_pct, day_count_basis, start_date, maturity_date, covenant_min_dscr, status)
     VALUES (?, ?, ?, 'CREDIT_FACILITY', 'Fasilitas Modal Kerja USD', 'BCA', 'USD', '1000000.00', '450000.00', '6.40', 360, '2026-01-15', '2027-01-15', '1.20', 'ACTIVE')`
  ).run(crypto.randomUUID(), tenantId, compMfgId);

  // AR/AP Items
  const arApRows: Array<[string, string, string, string, string, string, string, string, string, string, string]> = [
    [compMfgId, 'AR', 'PT Ritel Modern Sejahtera', 'INV-AR-2026-101', '2026-10-01', '2026-11-15', 'IDR', '6400000000.00', '2000000000.00', 'MEDIUM', 'OVERDUE'],
    [compMfgId, 'AR', 'PT Mitra Industri Timur', 'INV-AR-2026-118', '2026-11-04', '2026-12-19', 'IDR', '8900000000.00', '0.00', 'LOW', 'OPEN'],
    [compMfgId, 'AP', 'PT Petrokimia Nusantara', 'INV-AP-2026-882', '2026-10-20', '2026-12-05', 'IDR', '4600000000.00', '0.00', 'LOW', 'OPEN'],
    [compMfgId, 'AP', 'Mitsui Polymers Pte Ltd', 'INV-AP-2026-901', '2026-10-05', '2026-11-20', 'USD', '280000.00', '0.00', 'HIGH', 'OVERDUE'],
    [compSaasId, 'AR', 'PT Bank Digital Nasional', 'INV-SAAS-404', '2026-11-01', '2026-12-01', 'USD', '185000.00', '0.00', 'LOW', 'OPEN'],
    [compTrdId, 'AR', 'Straits Polymers Ltd', 'INV-TRD-902', '2026-11-10', '2026-12-25', 'SGD', '420000.00', '0.00', 'LOW', 'OPEN'],
    [compTrdId, 'AP', 'Jurong Logistics Hub', 'INV-VTRD-301', '2026-11-08', '2026-12-15', 'SGD', '180000.00', '0.00', 'MEDIUM', 'OPEN'],
  ];
  for (const r of arApRows) {
    db.prepare(
      `INSERT INTO ar_ap_items (id, tenant_id, company_id, ledger_type, counterparty_name, invoice_number, issue_date, due_date, currency_code, amount_decimal, paid_decimal, credit_risk_rating, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(crypto.randomUUID(), tenantId, r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9], r[10]);
  }

  // Budgets (legacy summary rows + Phase 3 versioned lines, allocations & revision history)
  const budgetRows: Array<[string, string, string, string, string, string, string, string]> = [
    [compMfgId, '2026-11', 'Pendapatan Penjualan Manufaktur', 'REVENUE', 'IDR', '24000000000.00', '25057000000.00', '4101'],
    [compMfgId, '2026-11', 'Biaya Bahan Baku & Produksi (COGS)', 'EXPENSE', 'IDR', '15800000000.00', '16150000000.00', '5101'],
    [compMfgId, '2026-11', 'Beban Operasional & Payroll', 'EXPENSE', 'IDR', '4200000000.00', '3980000000.00', '6101'],
    [compMfgId, '2026-11', 'Belanja Modal Mesin (CAPEX)', 'CAPEX', 'IDR', '3000000000.00', '2800000000.00', '1201'],
    [compSaasId, '2026-11', 'Subscription Revenue (MRR)', 'REVENUE', 'USD', '325000.00', '310000.00', '4101'],
    [compSaasId, '2026-11', 'Cloud & Engineering OPEX', 'EXPENSE', 'USD', '310000.00', '340000.00', '6201'],
    [compTrdId, '2026-11', 'Pendapatan Distribusi Komoditas SG', 'REVENUE', 'SGD', '650000.00', '680000.00', '4101'],
    [compTrdId, '2026-11', 'Beban Kargo & Logistik Pelabuhan', 'EXPENSE', 'SGD', '480000.00', '495000.00', '5101'],
  ];
  for (const b of budgetRows) {
    db.prepare(
      `INSERT INTO budgets (id, tenant_id, company_id, period_code, category_name, account_nature, currency_code, budget_decimal, actual_decimal)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(crypto.randomUUID(), tenantId, b[0], b[1], b[2], b[3], b[4], b[5], b[6]);
  }

  // Multi-period Financial Statement Inputs (2026-10 + 2026-11 with full opening balances & assets/OCF/labor for ALL 16 ratios)
  db.prepare(
    `INSERT INTO financial_statement_inputs (
      id, tenant_id, company_id, period_code, currency_code,
      revenue, cogs, opex, depreciation, amortization,
      interest_income, interest_expense, tax_expense, net_income,
      non_cash_expenses, non_cash_gains, change_in_operating_working_capital,
      current_assets, inventory, prepaid_expenses, trade_receivables, trade_payables,
      current_liabilities, total_debt, total_equity, average_invested_capital, nopat,
      capex, credit_sales, credit_purchases, period_days, fixed_cost, variable_cost_ratio,
      opening_trade_receivables, opening_trade_payables, opening_inventory, opening_total_assets, opening_total_equity,
      total_assets, non_operating_current_assets, long_term_debt, operating_cash_flow, labor_expense
    ) VALUES (?, ?, ?, '2026-10', 'IDR',
      '23800000000.00', '15450000000.00', '3850000000.00', '840000000.00', '115000000.00',
      '68000000.00', '355000000.00', '910000000.00', '3403000000.00',
      '955000000.00', '0.00', '-1200000000.00',
      '94200000000.00', '21100000000.00', '1150000000.00', '12600000000.00', '8450000000.00',
      '41200000000.00', '51000000000.00', '114323000000.00', '142500000000.00', '3650000000.00',
      '1500000000.00', '23800000000.00', '15450000000.00', 31, '4805000000.00', '0.6492',
      '12100000000.00', '8100000000.00', '20500000000.00', '224000000000.00', '110920000000.00',
      '228500000000.00', '1450000000.00', '43500000000.00', '3158000000.00', '1920000000.00'
    )`
  ).run(crypto.randomUUID(), tenantId, compMfgId);

  db.prepare(
    `INSERT INTO financial_statement_inputs (
      id, tenant_id, company_id, period_code, currency_code,
      revenue, cogs, opex, depreciation, amortization,
      interest_income, interest_expense, tax_expense, net_income,
      non_cash_expenses, non_cash_gains, change_in_operating_working_capital,
      current_assets, inventory, prepaid_expenses, trade_receivables, trade_payables,
      current_liabilities, total_debt, total_equity, average_invested_capital, nopat,
      capex, credit_sales, credit_purchases, period_days, fixed_cost, variable_cost_ratio,
      opening_trade_receivables, opening_trade_payables, opening_inventory, opening_total_assets, opening_total_equity,
      total_assets, non_operating_current_assets, long_term_debt, operating_cash_flow, labor_expense
    ) VALUES (?, ?, ?, '2026-11', 'IDR',
      '25057000000.00', '16150000000.00', '3980000000.00', '850000000.00', '120000000.00',
      '75000000.00', '345000000.00', '980000000.00', '3677000000.00',
      '970000000.00', '0.00', '-1640000000.00',
      '98500000000.00', '22400000000.00', '1200000000.00', '13300000000.00', '9038000000.00',
      '42500000000.00', '60000000000.00', '118000000000.00', '145000000000.00', '3890000000.00',
      '2800000000.00', '25057000000.00', '16150000000.00', 30, '4950000000.00', '0.6445',
      '12600000000.00', '8450000000.00', '21100000000.00', '228500000000.00', '114323000000.00',
      '236800000000.00', '1500000000.00', '51500000000.00', '5805000000.00', '3150000000.00'
    )`
  ).run(crypto.randomUUID(), tenantId, compMfgId);

  db.prepare(
    `INSERT INTO financial_statement_inputs (
      id, tenant_id, company_id, period_code, currency_code,
      revenue, cogs, opex, depreciation, amortization,
      interest_income, interest_expense, tax_expense, net_income,
      non_cash_expenses, non_cash_gains, change_in_operating_working_capital,
      current_assets, inventory, prepaid_expenses, trade_receivables, trade_payables,
      current_liabilities, total_debt, total_equity, average_invested_capital, nopat,
      capex, credit_sales, credit_purchases, period_days, fixed_cost, variable_cost_ratio,
      opening_trade_receivables, opening_trade_payables, opening_inventory, opening_total_assets, opening_total_equity,
      total_assets, non_operating_current_assets, long_term_debt, operating_cash_flow, labor_expense
    ) VALUES (?, ?, ?, '2026-11', 'USD',
      '310000.00', '68000.00', '212000.00', '12000.00', '8000.00',
      '2500.00', '0.00', '4500.00', '8000.00',
      '20000.00', '0.00', '12500.00',
      '1180000.00', '0.00', '45000.00', '185000.00', '65000.00',
      '290000.00', '0.00', '1450000.00', '1200000.00', '8000.00',
      '8000.00', '310000.00', '68000.00', 30, '212000.00', '0.2194',
      '165000.00', '58000.00', '0.00', '1710000.00', '1442000.00',
      '1740000.00', '15000.00', '0.00', '40500.00', '195000.00'
    )`
  ).run(crypto.randomUUID(), tenantId, compSaasId);

  db.prepare(
    `INSERT INTO financial_statement_inputs (
      id, tenant_id, company_id, period_code, currency_code,
      revenue, cogs, opex, depreciation, amortization,
      interest_income, interest_expense, tax_expense, net_income,
      non_cash_expenses, non_cash_gains, change_in_operating_working_capital,
      current_assets, inventory, prepaid_expenses, trade_receivables, trade_payables,
      current_liabilities, total_debt, total_equity, average_invested_capital, nopat,
      capex, credit_sales, credit_purchases, period_days, fixed_cost, variable_cost_ratio,
      opening_trade_receivables, opening_trade_payables, opening_inventory, opening_total_assets, opening_total_equity,
      total_assets, non_operating_current_assets, long_term_debt, operating_cash_flow, labor_expense
    ) VALUES (?, ?, ?, '2026-11', 'SGD',
      '680000.00', '495000.00', '98000.00', '9500.00', '2000.00',
      '4200.00', '8500.00', '14000.00', '78200.00',
      '11500.00', '0.00', '-18000.00',
      '2450000.00', '380000.00', '28000.00', '420000.00', '180000.00',
      '610000.00', '350000.00', '2120000.00', '2380000.00', '84500.00',
      '15000.00', '680000.00', '495000.00', 30, '109500.00', '0.7279',
      '395000.00', '165000.00', '350000.00', '2980000.00', '2041800.00',
      '3080000.00', '22000.00', '250000.00', '71700.00', '52000.00'
    )`
  ).run(crypto.randomUUID(), tenantId, compTrdId);

  // --- Phase 2 Seeding ---
  // 1. Bank Account Balance History & Bank Transactions
  const bankAccs: Array<[string, string, string, string, string, string, string]> = [
    [bankMfgIdr, compMfgId, 'IDR', '42850000000.00', '38850000000.00', '3500000000.00', '500000000.00'],
    [bankMfgUsd, compMfgId, 'USD', '1450000.00', '1300000.00', '150000.00', '0.00'],
    [cashMfgHand, compMfgId, 'IDR', '385000000.00', '385000000.00', '0.00', '0.00'],
    [bankSaasUsd, compSaasId, 'USD', '920000.00', '870000.00', '50000.00', '0.00'],
    [bankTrdSgd, compTrdId, 'SGD', '1340000.00', '1260000.00', '80000.00', '0.00'],
    [bankTrdUsd, compTrdId, 'USD', '510000.00', '390000.00', '120000.00', '0.00'],
  ];
  for (const [bId, cId, cur, ledg, avail, restr, blkd] of bankAccs) {
    db.prepare(
      `INSERT INTO bank_account_balances (id, tenant_id, company_id, bank_account_id, as_of_date, currency_code, ledger_balance_decimal, available_balance_decimal, restricted_balance_decimal, blocked_balance_decimal, pending_balance_decimal, source_reference, created_by)
       VALUES (?, ?, ?, ?, '2026-11-29', ?, ?, ?, ?, ?, '0.00', 'DEMO_SYNC', ?)`
    ).run(crypto.randomUUID(), tenantId, cId, bId, cur, ledg, avail, restr, blkd, actorId);
  }

  db.prepare(
    `INSERT INTO bank_transactions (id, tenant_id, company_id, bank_account_id, transaction_date, value_date, description, reference_number, debit_decimal, credit_decimal, currency_code, counterparty, transaction_category, reconciliation_status, fingerprint, source, created_by)
     VALUES (?, ?, ?, ?, '2026-11-05', '2026-11-05', 'Pelunasan distributor Jawa Barat (Batch Nov)', 'MT940-88101', '0.00', '18400000000.00', 'IDR', 'PT Distribusi Sentosa', 'CUSTOMER_COLLECTION', 'AUTO_MATCHED', 'fp-demo-1', 'CSV_IMPORT', ?)`
  ).run(crypto.randomUUID(), tenantId, compMfgId, bankMfgIdr, actorId);
  db.prepare(
    `INSERT INTO bank_transactions (id, tenant_id, company_id, bank_account_id, transaction_date, value_date, description, reference_number, debit_decimal, credit_decimal, currency_code, counterparty, transaction_category, reconciliation_status, fingerprint, source, created_by)
     VALUES (?, ?, ?, ?, '2026-11-08', '2026-11-08', 'Pembelian bijih plastik & bahan baku lokal', 'MT940-88102', '9200000000.00', '0.00', 'IDR', 'PT Petrokimia Nusantara', 'SUPPLIER_PAYMENT', 'AUTO_MATCHED', 'fp-demo-2', 'CSV_IMPORT', ?)`
  ).run(crypto.randomUUID(), tenantId, compMfgId, bankMfgIdr, actorId);
  db.prepare(
    `INSERT INTO bank_transactions (id, tenant_id, company_id, bank_account_id, transaction_date, value_date, description, reference_number, debit_decimal, credit_decimal, currency_code, counterparty, transaction_category, reconciliation_status, fingerprint, source, created_by)
     VALUES (?, ?, ?, ?, '2026-11-29', '2026-11-29', 'Biaya Administrasi Kliring Bank Nov', 'FEE-1129', '1250000.00', '0.00', 'IDR', 'Bank Mandiri', 'BANK_FEE', 'UNMATCHED', 'fp-demo-3', 'CSV_IMPORT', ?)`
  ).run(crypto.randomUUID(), tenantId, compMfgId, bankMfgIdr, actorId);

  db.prepare(
    `INSERT INTO bank_reconciliations (id, tenant_id, company_id, bank_account_id, period_code, statement_date, currency_code, statement_opening_balance, statement_closing_balance, book_closing_balance, reconciled_difference, explained_variance_notes, matched_count, unmatched_count, status, created_by)
     VALUES (?, ?, ?, ?, '2026-11', '2026-11-29', 'IDR', '38820000000.00', '42848750000.00', '42850000000.00', '-1250000.00', 'Biaya kliring akhir bulan Rp 1.250.000 belum dijurnal', 2, 1, 'DRAFT', ?)`
  ).run(crypto.randomUUID(), tenantId, compMfgId, bankMfgIdr, actorId);

  // 2. Deposits + Schedules
  const depId = crypto.randomUUID();
  const depCalc = calculateDepositSchedule({
    principal: '15000000000.00',
    annualInterestRatePct: '6.15',
    startDate: '2026-10-01',
    maturityDate: '2027-01-01',
    dayCountConvention: 365,
    compoundingConvention: 'MONTHLY',
    taxRatePct: '20.00',
    earlyWithdrawalPenaltyPct: '0.50',
    asOfDate: '2026-11-29',
  });
  db.prepare(
    `INSERT INTO deposits (id, tenant_id, company_id, bank_name, deposit_number, currency_code, principal_decimal, interest_rate_pct, start_date, maturity_date, day_count_convention, interest_payment_frequency, compounding_convention, tax_rate_pct, early_withdrawal_penalty_pct, accrued_gross_interest_decimal, projected_net_interest_decimal, status, created_by)
     VALUES (?, ?, ?, 'Bank BRI', 'DEP-BRI-2026-01', 'IDR', '15000000000.00', '6.15', '2026-10-01', '2027-01-01', 365, 'AT_MATURITY', 'MONTHLY', '20.00', '0.50', ?, ?, 'ACTIVE', ?)`
  ).run(depId, tenantId, compMfgId, depCalc.accruedToDateGross, depCalc.netInterest, actorId);
  for (const s of depCalc.schedules) {
    db.prepare(
      `INSERT INTO deposit_schedules (id, tenant_id, company_id, deposit_id, period_no, accrual_date, days_count, opening_principal_decimal, gross_interest_decimal, tax_withheld_decimal, net_interest_decimal, closing_balance_decimal, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PROJECTED')`
    ).run(crypto.randomUUID(), tenantId, compMfgId, depId, s.periodNo, s.accrualDate, s.daysCount, s.openingPrincipal, s.grossInterest, s.taxWithheld, s.netInterest, s.closingBalance);
  }

  // 3. Credit Facilities + Fixed & Floating Loans + Amortization Schedules
  const facId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO credit_facilities (id, tenant_id, company_id, lender_name, facility_code, facility_type, currency_code, facility_limit_decimal, drawn_amount_decimal, available_limit_decimal, commitment_fee_pct, maturity_date, covenant_min_dscr, covenant_max_debt_equity, collateral_reference, status, created_by)
     VALUES (?, ?, ?, 'Bank Mandiri', 'FAC-MDR-KI-01', 'TERM_LOAN', 'IDR', '60000000000.00', '42000000000.00', '18000000000.00', '0.50', '2028-06-01', '1.25', '2.00', 'Fidusia Mesin Pabrik Gresik', 'ACTIVE', ?)`
  ).run(facId, tenantId, compMfgId, actorId);

  const facBcaId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO credit_facilities (id, tenant_id, company_id, lender_name, facility_code, facility_type, currency_code, facility_limit_decimal, drawn_amount_decimal, available_limit_decimal, commitment_fee_pct, maturity_date, covenant_min_dscr, covenant_max_debt_equity, collateral_reference, status, created_by)
     VALUES (?, ?, ?, 'Bank BCA', 'FAC-BCA-RCF-02', 'REVOLVING', 'IDR', '30000000000.00', '18000000000.00', '12000000000.00', '0.35', '2027-08-01', '1.25', '1.80', 'Piutang & Persediaan Manufaktur', 'ACTIVE', ?)`
  ).run(facBcaId, tenantId, compMfgId, actorId);

  const loanFixedId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO loans (id, tenant_id, company_id, facility_id, lender_name, loan_number, facility_type, currency_code, facility_limit_decimal, principal_drawn_decimal, outstanding_principal_decimal, interest_rate_type, benchmark_rate_name, benchmark_rate_pct, spread_pct, effective_interest_rate_pct, day_count_basis, amortization_method, repayment_frequency, term_months, grace_period_months, upfront_fee_decimal, covenant_min_dscr, collateral_reference, start_date, maturity_date, status, created_by)
     VALUES (?, ?, ?, ?, 'Bank Mandiri', 'LN-MDR-2026-001', 'TERM_LOAN', 'IDR', '60000000000.00', '42000000000.00', '42000000000.00', 'FIXED', 'Fixed Swap 5Y', '6.00', '2.75', '8.75', 360, 'EQUAL_PRINCIPAL', 'MONTHLY', 12, 0, '150000000.00', '1.25', 'Aset Pabrik Gresik', '2026-12-01', '2027-12-01', 'ACTIVE', ?)`
  ).run(loanFixedId, tenantId, compMfgId, facId, actorId);

  const loanFloatingId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO loans (id, tenant_id, company_id, facility_id, lender_name, loan_number, facility_type, currency_code, facility_limit_decimal, principal_drawn_decimal, outstanding_principal_decimal, interest_rate_type, benchmark_rate_name, benchmark_rate_pct, spread_pct, effective_interest_rate_pct, day_count_basis, amortization_method, repayment_frequency, term_months, grace_period_months, upfront_fee_decimal, covenant_min_dscr, collateral_reference, start_date, maturity_date, status, created_by)
     VALUES (?, ?, ?, ?, 'Bank BCA', 'LN-BCA-FLT-2026', 'WORKING_CAPITAL', 'IDR', '30000000000.00', '18000000000.00', '18000000000.00', 'FLOATING', 'JIBOR 3M', '6.50', '2.25', '8.75', 360, 'ANNUITY', 'MONTHLY', 12, 0, '45000000.00', '1.25', 'Inventory & AR Pledge', '2026-12-01', '2027-08-01', 'ACTIVE', ?)`
  ).run(loanFloatingId, tenantId, compMfgId, facBcaId, actorId);

  const loanSchedFixed = generateLoanAmortizationSchedule({
    principal: '42000000000.00',
    annualInterestRatePct: '8.75',
    termMonths: 12,
    gracePeriodMonths: 0,
    amortizationMethod: 'EQUAL_PRINCIPAL',
    repaymentFrequency: 'MONTHLY',
    dayCountBasis: 360,
    startDate: '2026-12-01',
  });
  for (const inst of loanSchedFixed.installments) {
    db.prepare(
      `INSERT INTO loan_schedules (id, tenant_id, company_id, loan_id, installment_no, due_date, opening_principal_decimal, principal_due_decimal, interest_due_decimal, total_installment_decimal, closing_principal_decimal, is_grace_period, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SCHEDULED')`
    ).run(crypto.randomUUID(), tenantId, compMfgId, loanFixedId, inst.installmentNo, inst.dueDate, inst.openingPrincipal, inst.principalDue, inst.interestDue, inst.totalInstallment, inst.closingPrincipal, inst.isGracePeriod ? 1 : 0);
  }

  const loanSchedFloat = generateLoanAmortizationSchedule({
    principal: '18000000000.00',
    annualInterestRatePct: '8.75',
    termMonths: 12,
    gracePeriodMonths: 0,
    amortizationMethod: 'ANNUITY',
    repaymentFrequency: 'MONTHLY',
    dayCountBasis: 360,
    startDate: '2026-12-01',
  });
  for (const inst of loanSchedFloat.installments) {
    db.prepare(
      `INSERT INTO loan_schedules (id, tenant_id, company_id, loan_id, installment_no, due_date, opening_principal_decimal, principal_due_decimal, interest_due_decimal, total_installment_decimal, closing_principal_decimal, is_grace_period, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SCHEDULED')`
    ).run(crypto.randomUUID(), tenantId, compMfgId, loanFloatingId, inst.installmentNo, inst.dueDate, inst.openingPrincipal, inst.principalDue, inst.interestDue, inst.totalInstallment, inst.closingPrincipal, inst.isGracePeriod ? 1 : 0);
  }

  // Cash Pooling Rule, FX Exposures & Treasury Limits
  db.prepare(
    `INSERT INTO cash_pooling_rules (id, tenant_id, company_id, rule_name, header_account_id, participant_account_id, pooling_type, target_balance_decimal, sweep_trigger_decimal, frequency, status, created_by)
     VALUES (?, ?, ?, 'Daily ZBA Pabrik Gresik ke Pusat', ?, ?, 'TARGET_BALANCE', '250000000.00', '500000000.00', 'DAILY', 'ACTIVE', ?)`
  ).run(crypto.randomUUID(), tenantId, compMfgId, bankMfgIdr, cashMfgHand, actorId);

  db.prepare(
    `INSERT INTO fx_exposures (id, tenant_id, company_id, as_of_date, foreign_currency, reporting_currency, foreign_assets_decimal, foreign_liabilities_decimal, net_exposure_foreign_decimal, spot_rate_decimal, net_exposure_reporting_decimal, hedge_coverage_pct, shock_10pct_impact_decimal, status)
     VALUES (?, ?, ?, '2026-11-29', 'USD', 'IDR', '1450000.00', '730000.00', '720000.00', '15850.00', '11412000000.00', '45.00', '1141200000.00', 'ACTIVE')`
  ).run(crypto.randomUUID(), tenantId, compMfgId);

  db.prepare(
    `INSERT INTO fx_exposures (id, tenant_id, company_id, as_of_date, foreign_currency, reporting_currency, foreign_assets_decimal, foreign_liabilities_decimal, net_exposure_foreign_decimal, spot_rate_decimal, net_exposure_reporting_decimal, hedge_coverage_pct, shock_10pct_impact_decimal, status)
     VALUES (?, ?, ?, '2026-11-29', 'SGD', 'IDR', '1760000.00', '180000.00', '1580000.00', '11820.00', '18675600000.00', '35.00', '1867560000.00', 'ACTIVE')`
  ).run(crypto.randomUUID(), tenantId, compTrdId);

  db.prepare(
    `INSERT INTO treasury_limits (id, tenant_id, company_id, limit_type, entity_name, currency_code, limit_amount_decimal, current_utilization_decimal, warning_threshold_pct, status)
     VALUES (?, ?, ?, 'COUNTERPARTY_EXPOSURE', 'Bank Mandiri Group', 'IDR', '50000000000.00', '42850000000.00', '80.00', 'ACTIVE')`
  ).run(crypto.randomUUID(), tenantId, compMfgId);

  // 4. AR Customers, Invoices & Receipts
  const cust1 = crypto.randomUUID();
  const cust2 = crypto.randomUUID();
  const custSaas = crypto.randomUUID();
  const custTrd = crypto.randomUUID();
  db.prepare(
    `INSERT INTO customers (id, tenant_id, company_id, customer_code, customer_name, customer_type, currency_code, credit_limit_decimal, payment_terms_days, credit_risk_category, contact_email, status, created_by)
     VALUES (?, ?, ?, 'CUST-001', 'PT Ritel Modern Sejahtera', 'CORPORATE', 'IDR', '15000000000.00', 45, 'MEDIUM', 'ap@ritelmodern.co.id', 'ACTIVE', ?)`
  ).run(cust1, tenantId, compMfgId, actorId);
  db.prepare(
    `INSERT INTO customers (id, tenant_id, company_id, customer_code, customer_name, customer_type, currency_code, credit_limit_decimal, payment_terms_days, credit_risk_category, contact_email, status, created_by)
     VALUES (?, ?, ?, 'CUST-002', 'PT Mitra Industri Timur', 'CORPORATE', 'IDR', '20000000000.00', 45, 'LOW', 'finance@mitraindustri.co.id', 'ACTIVE', ?)`
  ).run(cust2, tenantId, compMfgId, actorId);
  db.prepare(
    `INSERT INTO customers (id, tenant_id, company_id, customer_code, customer_name, customer_type, currency_code, credit_limit_decimal, payment_terms_days, credit_risk_category, contact_email, status, created_by)
     VALUES (?, ?, ?, 'CUST-SAAS-01', 'PT Bank Digital Nasional', 'CORPORATE', 'USD', '500000.00', 30, 'LOW', 'procurement@bankdigital.id', 'ACTIVE', ?)`
  ).run(custSaas, tenantId, compSaasId, actorId);
  db.prepare(
    `INSERT INTO customers (id, tenant_id, company_id, customer_code, customer_name, customer_type, currency_code, credit_limit_decimal, payment_terms_days, credit_risk_category, contact_email, status, created_by)
     VALUES (?, ?, ?, 'CUST-TRD-01', 'Straits Polymers Ltd', 'CORPORATE', 'SGD', '1200000.00', 45, 'LOW', 'settlement@straitspolymers.sg', 'ACTIVE', ?)`
  ).run(custTrd, tenantId, compTrdId, actorId);

  const arInv1 = crypto.randomUUID();
  const arInv2 = crypto.randomUUID();
  const arInv3 = crypto.randomUUID();
  const arInv4 = crypto.randomUUID();
  db.prepare(
    `INSERT INTO customer_invoices (id, tenant_id, company_id, customer_id, invoice_number, invoice_date, due_date, currency_code, subtotal_decimal, tax_decimal, invoice_amount_decimal, paid_amount_decimal, outstanding_decimal, collection_probability, status, created_by)
     VALUES (?, ?, ?, ?, 'INV-AR-2026-101', '2026-10-01', '2026-11-15', 'IDR', '5765765765.77', '634234234.23', '6400000000.00', '2000000000.00', '4400000000.00', '0.85', 'PARTIALLY_PAID', ?)`
  ).run(arInv1, tenantId, compMfgId, cust1, actorId);
  db.prepare(
    `INSERT INTO customer_invoices (id, tenant_id, company_id, customer_id, invoice_number, invoice_date, due_date, currency_code, subtotal_decimal, tax_decimal, invoice_amount_decimal, paid_amount_decimal, outstanding_decimal, collection_probability, status, created_by)
     VALUES (?, ?, ?, ?, 'INV-AR-2026-118', '2026-11-04', '2026-12-19', 'IDR', '8018018018.02', '881981981.98', '8900000000.00', '0.00', '8900000000.00', '0.96', 'POSTED', ?)`
  ).run(arInv2, tenantId, compMfgId, cust2, actorId);
  db.prepare(
    `INSERT INTO customer_invoices (id, tenant_id, company_id, customer_id, invoice_number, invoice_date, due_date, currency_code, subtotal_decimal, tax_decimal, invoice_amount_decimal, paid_amount_decimal, outstanding_decimal, collection_probability, status, created_by)
     VALUES (?, ?, ?, ?, 'INV-SAAS-404', '2026-11-01', '2026-12-01', 'USD', '185000.00', '0.00', '185000.00', '0.00', '185000.00', '0.97', 'POSTED', ?)`
  ).run(arInv3, tenantId, compSaasId, custSaas, actorId);
  db.prepare(
    `INSERT INTO customer_invoices (id, tenant_id, company_id, customer_id, invoice_number, invoice_date, due_date, currency_code, subtotal_decimal, tax_decimal, invoice_amount_decimal, paid_amount_decimal, outstanding_decimal, collection_probability, status, created_by)
     VALUES (?, ?, ?, ?, 'INV-TRD-902', '2026-11-10', '2026-12-25', 'SGD', '385321.10', '34678.90', '420000.00', '0.00', '420000.00', '0.95', 'POSTED', ?)`
  ).run(arInv4, tenantId, compTrdId, custTrd, actorId);

  const rec1 = crypto.randomUUID();
  db.prepare(
    `INSERT INTO customer_receipts (id, tenant_id, company_id, customer_id, bank_account_id, receipt_number, receipt_date, currency_code, amount_decimal, allocated_decimal, unallocated_decimal, payment_method, status, created_by)
     VALUES (?, ?, ?, ?, ?, 'RCV-2026-0091', '2026-11-18', 'IDR', '2000000000.00', '2000000000.00', '0.00', 'BANK_TRANSFER', 'POSTED', ?)`
  ).run(rec1, tenantId, compMfgId, cust1, bankMfgIdr, actorId);
  db.prepare(
    `INSERT INTO customer_receipt_allocations (id, tenant_id, company_id, receipt_id, invoice_id, allocated_amount_decimal, allocation_date, created_by)
     VALUES (?, ?, ?, ?, ?, '2000000000.00', '2026-11-18', ?)`
  ).run(crypto.randomUUID(), tenantId, compMfgId, rec1, arInv1, actorId);

  // 5. AP Vendors, Invoices & Payment Plans
  const vend1 = crypto.randomUUID();
  const vend2 = crypto.randomUUID();
  const vendTrd = crypto.randomUUID();
  db.prepare(
    `INSERT INTO vendors (id, tenant_id, company_id, vendor_code, vendor_name, vendor_category, currency_code, payment_terms_days, bank_name, bank_account_encrypted, bank_account_masked, risk_classification, status, created_by)
     VALUES (?, ?, ?, 'VEND-001', 'PT Petrokimia Nusantara', 'RAW_MATERIAL', 'IDR', 45, 'Bank Mandiri', ?, ?, 'LOW', 'ACTIVE', ?)`
  ).run(vend1, tenantId, compMfgId, encryptAccountNumber('1240008819921'), maskAccountNumber('1240008819921'), actorId);
  db.prepare(
    `INSERT INTO vendors (id, tenant_id, company_id, vendor_code, vendor_name, vendor_category, currency_code, payment_terms_days, bank_name, bank_account_encrypted, bank_account_masked, risk_classification, status, created_by)
     VALUES (?, ?, ?, 'VEND-002', 'Mitsui Polymers Pte Ltd', 'RAW_MATERIAL', 'USD', 45, 'MUFG Bank', ?, ?, 'HIGH', 'ACTIVE', ?)`
  ).run(vend2, tenantId, compMfgId, encryptAccountNumber('991002837112'), maskAccountNumber('991002837112'), actorId);
  db.prepare(
    `INSERT INTO vendors (id, tenant_id, company_id, vendor_code, vendor_name, vendor_category, currency_code, payment_terms_days, bank_name, bank_account_encrypted, bank_account_masked, risk_classification, status, created_by)
     VALUES (?, ?, ?, 'VEND-TRD-01', 'Jurong Logistics Hub', 'LOGISTICS', 'SGD', 30, 'OCBC Bank', ?, ?, 'MEDIUM', 'ACTIVE', ?)`
  ).run(vendTrd, tenantId, compTrdId, encryptAccountNumber('655009182736'), maskAccountNumber('655009182736'), actorId);

  const apInv1 = crypto.randomUUID();
  const apInv2 = crypto.randomUUID();
  const apInv3 = crypto.randomUUID();
  db.prepare(
    `INSERT INTO vendor_invoices (id, tenant_id, company_id, vendor_id, invoice_number, invoice_date, due_date, currency_code, subtotal_decimal, tax_decimal, invoice_amount_decimal, paid_amount_decimal, outstanding_decimal, early_discount_pct, payment_priority, payment_status, approval_status, created_by)
     VALUES (?, ?, ?, ?, 'INV-AP-2026-882', '2026-10-20', '2026-12-05', 'IDR', '4144144144.14', '455855855.86', '4600000000.00', '0.00', '4600000000.00', '1.50', 'HIGH', 'SCHEDULED', 'APPROVED', ?)`
  ).run(apInv1, tenantId, compMfgId, vend1, actorId);
  db.prepare(
    `INSERT INTO vendor_invoices (id, tenant_id, company_id, vendor_id, invoice_number, invoice_date, due_date, currency_code, subtotal_decimal, tax_decimal, invoice_amount_decimal, paid_amount_decimal, outstanding_decimal, early_discount_pct, payment_priority, payment_status, approval_status, created_by)
     VALUES (?, ?, ?, ?, 'INV-AP-2026-901', '2026-10-05', '2026-11-20', 'USD', '280000.00', '0.00', '280000.00', '0.00', '280000.00', '0.00', 'CRITICAL', 'OVERDUE', 'APPROVED', ?)`
  ).run(apInv2, tenantId, compMfgId, vend2, actorId);
  db.prepare(
    `INSERT INTO vendor_invoices (id, tenant_id, company_id, vendor_id, invoice_number, invoice_date, due_date, currency_code, subtotal_decimal, tax_decimal, invoice_amount_decimal, paid_amount_decimal, outstanding_decimal, early_discount_pct, payment_priority, payment_status, approval_status, created_by)
     VALUES (?, ?, ?, ?, 'INV-VTRD-301', '2026-11-08', '2026-12-15', 'SGD', '180000.00', '0.00', '180000.00', '0.00', '180000.00', '0.50', 'NORMAL', 'UNPAID', 'APPROVED', ?)`
  ).run(apInv3, tenantId, compTrdId, vendTrd, actorId);

  db.prepare(
    `INSERT INTO payment_plans (id, tenant_id, company_id, plan_name, vendor_invoice_id, proposed_payment_date, proposed_amount_decimal, priority, cash_check_status, approval_status, notes, created_by)
     VALUES (?, ?, ?, 'Pembayaran Prioritas Bahan Baku Des', ?, '2026-12-04', '4600000000.00', 'HIGH', 'SUFFICIENT', 'APPROVED', 'Ambil early discount 1.5%', ?)`
  ).run(crypto.randomUUID(), tenantId, compMfgId, apInv1, actorId);

  // 6. Inventory Locations, Items, Movements & Valuation
  const locId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO inventory_locations (id, tenant_id, company_id, branch_id, code, name, location_type, status)
     VALUES (?, ?, ?, ?, 'WH-GRS-01', 'Gudang Bahan Baku & Jadi Gresik', 'WAREHOUSE', 'ACTIVE')`
  ).run(locId, tenantId, compMfgId, branchSbyId);

  const item1 = crypto.randomUUID();
  const item2 = crypto.randomUUID();
  db.prepare(
    `INSERT INTO inventory_items (id, tenant_id, company_id, sku, item_name, category, unit_of_measure, currency_code, valuation_method, standard_unit_cost_decimal, reorder_level_qty, status, created_by)
     VALUES (?, ?, ?, 'RM-PP-RESIN', 'Resin Polypropylene Grade A', 'RAW_MATERIAL', 'KG', 'IDR', 'FIFO', '18500.00', '250000.00', 'ACTIVE', ?)`
  ).run(item1, tenantId, compMfgId, actorId);
  db.prepare(
    `INSERT INTO inventory_items (id, tenant_id, company_id, sku, item_name, category, unit_of_measure, currency_code, valuation_method, standard_unit_cost_decimal, reorder_level_qty, status, created_by)
     VALUES (?, ?, ?, 'FG-PACK-IND', 'Kemasan Industri Terkustomisasi', 'FINISHED_GOOD', 'CARTON', 'IDR', 'WEIGHTED_AVERAGE', '125000.00', '25000.00', 'ACTIVE', ?)`
  ).run(item2, tenantId, compMfgId, actorId);

  const mvtItem1 = [
    { id: crypto.randomUUID(), movementDate: '2026-11-01', movementType: 'OPENING' as const, quantity: '600000', unitCost: '18000' },
    { id: crypto.randomUUID(), movementDate: '2026-11-10', movementType: 'RECEIPT' as const, quantity: '400000', unitCost: '19000' },
    { id: crypto.randomUUID(), movementDate: '2026-11-20', movementType: 'ISSUE' as const, quantity: '350000', unitCost: '0' },
  ];
  for (const m of mvtItem1) {
    db.prepare(
      `INSERT INTO inventory_movements (id, tenant_id, company_id, item_id, location_id, movement_type, movement_date, quantity_decimal, unit_cost_decimal, total_cost_decimal, reference_number, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'MVT-DEMO', ?)`
    ).run(m.id, tenantId, compMfgId, item1, locId, m.movementType, m.movementDate, m.quantity, m.unitCost, String(Number(m.quantity) * Number(m.unitCost)), actorId);
  }
  const fifoRes = calculateInventoryValuation(mvtItem1, 'FIFO');
  db.prepare(
    `INSERT INTO inventory_balances (id, tenant_id, company_id, item_id, location_id, quantity_on_hand, weighted_avg_cost_decimal, total_value_decimal, last_movement_date)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, '2026-11-20')`
  ).run(crypto.randomUUID(), tenantId, compMfgId, item1, locId, fifoRes.quantityOnHand, fifoRes.averageUnitCost, fifoRes.totalInventoryValue);

  db.prepare(
    `INSERT INTO inventory_movements (id, tenant_id, company_id, item_id, location_id, movement_type, movement_date, quantity_decimal, unit_cost_decimal, total_cost_decimal, reference_number, created_by)
     VALUES (?, ?, ?, ?, ?, 'OPENING', '2026-11-01', '100000', '102500', '10250000000.00', 'OPEN-FG', ?)`
  ).run(crypto.randomUUID(), tenantId, compMfgId, item2, locId, actorId);
  db.prepare(
    `INSERT INTO inventory_balances (id, tenant_id, company_id, item_id, location_id, quantity_on_hand, weighted_avg_cost_decimal, total_value_decimal, last_movement_date)
     VALUES (?, ?, ?, ?, ?, '100000.0000', '102500.00', '10250000000.00', '2026-11-01')`
  ).run(crypto.randomUUID(), tenantId, compMfgId, item2, locId);

  db.prepare(
    `INSERT INTO working_capital_assumptions (id, tenant_id, company_id, target_dso_days, target_dpo_days, target_dio_days, safety_stock_buffer_pct, revenue_growth_assumption_pct, effective_period, owner)
     VALUES (?, ?, ?, '42.00', '45.00', '48.00', '12.00', '8.50', '2026-11', 'CFO Manufaktur')`
  ).run(crypto.randomUUID(), tenantId, compMfgId);

  // 7. Budget Versions (Published + Draft Project Budget), Lines, Allocations, Revision Histories & Plans
  const bvId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO budget_versions (id, tenant_id, company_id, budget_code, budget_name, budget_type, budget_scope, business_unit, fiscal_year, period_code, version_number, currency_code, total_budget_decimal, total_actual_decimal, status, last_actual_sync_at, overspending_alert_pct, maker_id, approver_id, published_at)
     VALUES (?, ?, ?, 'BUD-2026-11', 'Anggaran Operasional & CAPEX Nov 2026', 'ANNUAL', 'COMPANY', 'Manufaktur Industri', '2026', '2026-11', 1, 'IDR', '47000000000.00', '47987000000.00', 'PUBLISHED', ?, '95.00', ?, ?, datetime('now'))`
  ).run(bvId, tenantId, compMfgId, nowIso, actorId, actorId);

  const bvProjId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO budget_versions (id, tenant_id, company_id, budget_code, budget_name, budget_type, budget_scope, project_code, business_unit, fiscal_year, period_code, version_number, currency_code, total_budget_decimal, total_actual_decimal, status, overspending_alert_pct, maker_id)
     VALUES (?, ?, ?, 'BUD-2027-SOLAR', 'Anggaran Proyek Otomasi & Panel Surya Q1 2027', 'CAPEX', 'PROJECT', 'PRJ-SOLAR-01', 'Pabrik Gresik', '2027', '2027-01', 1, 'IDR', '8500000000.00', '0.00', 'DRAFT', '90.00', ?)`
  ).run(bvProjId, tenantId, compMfgId, actorId);

  for (const b of budgetRows.filter((x) => x[0] === compMfgId)) {
    const blId = crypto.randomUUID();
    const coaId = coaByCode.get(b[7]) ?? null;
    db.prepare(
      `INSERT INTO budget_lines (id, tenant_id, company_id, budget_version_id, cost_center_code, period_code, category_name, account_nature, currency_code, budget_decimal, actual_decimal, coa_id, business_unit, utilization_alert_pct)
       VALUES (?, ?, ?, ?, 'CC-FIN-01', ?, ?, ?, ?, ?, ?, ?, 'Manufaktur Industri', '90.00')`
    ).run(blId, tenantId, compMfgId, bvId, b[1], b[2], b[3], b[4], b[5], b[6], coaId);

    // Cost-center allocation split 60% Operations / 40% HQ Finance for expenses
    if (b[3] === 'EXPENSE') {
      const allocOps = (Number(b[5]) * 0.6).toFixed(2);
      const actOps = (Number(b[6]) * 0.6).toFixed(2);
      const allocHq = (Number(b[5]) * 0.4).toFixed(2);
      const actHq = (Number(b[6]) * 0.4).toFixed(2);
      db.prepare(
        `INSERT INTO budget_allocations (id, tenant_id, company_id, budget_version_id, budget_line_id, period_code, department_id, cost_center_code, coa_id, allocation_pct, allocated_decimal, actual_decimal, currency_code, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'CC-OPS-02', ?, '60.00', ?, ?, 'IDR', 'Alokasi pabrik & lini produksi Gresik')`
      ).run(crypto.randomUUID(), tenantId, compMfgId, bvId, blId, b[1], deptOpsId, coaId, allocOps, actOps);
      db.prepare(
        `INSERT INTO budget_allocations (id, tenant_id, company_id, budget_version_id, budget_line_id, period_code, department_id, cost_center_code, coa_id, allocation_pct, allocated_decimal, actual_decimal, currency_code, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'CC-FIN-01', ?, '40.00', ?, ?, 'IDR', 'Alokasi kantor pusat Jakarta')`
      ).run(crypto.randomUUID(), tenantId, compMfgId, bvId, blId, b[1], deptFinId, coaId, allocHq, actHq);
    }
  }

  db.prepare(
    `INSERT INTO budget_lines (id, tenant_id, company_id, budget_version_id, cost_center_code, period_code, category_name, account_nature, currency_code, budget_decimal, actual_decimal, coa_id, project_code, project_name, business_unit, utilization_alert_pct)
     VALUES (?, ?, ?, ?, 'CC-OPS-02', '2027-01', 'Instalasi Panel Surya & Inverter Pabrik', 'CAPEX', 'IDR', '8500000000.00', '0.00', ?, 'PRJ-SOLAR-01', 'Solar Rooftop & Energy Efficiency', 'Pabrik Gresik', '90.00')`
  ).run(crypto.randomUUID(), tenantId, compMfgId, bvProjId, coaByCode.get('1201') ?? null);

  const revisions: Array<[number, 'CREATE' | 'APPROVE' | 'PUBLISH' | 'SYNC_ACTUALS', string]> = [
    [1, 'CREATE', 'Inisiasi draf anggaran operasional & CAPEX November 2026'],
    [2, 'APPROVE', 'Persetujuan CFO Grup setelah verifikasi batas belanja modal'],
    [3, 'PUBLISH', 'Publikasi versi baseline resmi BUD-2026-11'],
    [4, 'SYNC_ACTUALS', 'Sinkronisasi realisasi transaksi kas & akrual COA periode 2026-11'],
  ];
  for (const [revNo, chType, reason] of revisions) {
    db.prepare(
      `INSERT INTO budget_revision_histories (id, tenant_id, company_id, budget_version_id, revision_number, change_type, reason, changed_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(crypto.randomUUID(), tenantId, compMfgId, bvId, revNo, chType, reason, actorId);
  }

  db.prepare(
    `INSERT INTO capex_plans (id, tenant_id, company_id, budget_version_id, project_name, asset_category, currency_code, planned_amount_decimal, investment_date, payment_schedule, useful_life_years, approval_status)
     VALUES (?, ?, ?, ?, 'Ekspansi Lini Injeksi Otomatis #4', 'MACHINERY', 'IDR', '2800000000.00', '2026-12-15', 'MILESTONE', 10, 'APPROVED')`
  ).run(crypto.randomUUID(), tenantId, compMfgId, bvId);

  db.prepare(
    `INSERT INTO financial_assumptions (id, tenant_id, company_id, category, assumption_key, assumption_name, value_decimal, unit, source, effective_period, owner, confidence, approval_status, version_number, created_by)
     VALUES (?, ?, ?, 'MACRO', 'INFLATION_RATE', 'Inflasi Bahan Baku Lokal', '4.20', '%', 'BPS & Bank Indonesia', '2027', 'Budget Analyst', 'HIGH', 'APPROVED', 1, ?)`
  ).run(crypto.randomUUID(), tenantId, compMfgId, actorId);

  // 13-Week Rolling Forecast
  const fmId = crypto.randomUUID();
  const fvId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO forecast_models (id, tenant_id, company_id, model_name, granularity, cash_flow_method, currency_code, status, created_by)
     VALUES (?, ?, ?, '13-Week Rolling Treasury Forecast [DEMO]', 'THIRTEEN_WEEK', 'HYBRID', 'IDR', 'ACTIVE', ?)`
  ).run(fmId, tenantId, compMfgId, actorId);

  const wBuckets = Array.from({ length: 13 }, (_, idx) => {
    const startDt = new Date('2026-11-30T00:00:00Z');
    startDt.setUTCDate(startDt.getUTCDate() + idx * 7);
    const endDt = new Date(startDt);
    endDt.setUTCDate(endDt.getUTCDate() + 6);
    return {
      weekIndex: idx + 1,
      label: `W${idx + 1}`,
      startDate: startDt.toISOString().slice(0, 10),
      endDate: endDt.toISOString().slice(0, 10),
      arCollections: idx === 0 ? '4200000000.00' : idx === 2 ? '8544000000.00' : '3100000000.00',
      otherOperatingInflows: '450000000.00',
      apPayments: idx === 0 ? '4600000000.00' : '1850000000.00',
      payrollAndTax: idx % 4 === 3 ? '3250000000.00' : '250000000.00',
      otherOpex: '320000000.00',
      capexOutflow: idx === 4 ? '1400000000.00' : '0.00',
      depositMaturityInflow: idx === 5 ? '15153750000.00' : '0.00',
      debtDrawdownInflow: '0.00',
      debtServiceOutflow: idx % 4 === 0 ? '3806250000.00' : '0.00',
    };
  });

  const fc13 = buildThirteenWeekForecast({
    beginningCash: '62217500000.00',
    minimumOperatingCash: '20647500000.00',
    buckets: wBuckets,
    indirectBaseline: {
      netIncome: '12450000000.00',
      nonCashExpenses: '2910000000.00',
      nonCashGains: '0.00',
      changeInOperatingWorkingCapital: '-1450000000.00',
    },
  });

  db.prepare(
    `INSERT INTO forecast_versions (id, tenant_id, company_id, forecast_model_id, version_number, version_label, start_date, horizon_count, reconciliation_status, beginning_cash_decimal, ending_cash_decimal, direct_ocf_total, indirect_ocf_total, variance_decimal, approval_status, is_locked, forecast_method, forecast_category, data_lineage_json, confidence_breakdown_json, created_by)
     VALUES (?, ?, ?, ?, 1, 'Q4-2026 Baseline 13W', '2026-11-30', 13, ?, ?, ?, ?, ?, ?, 'PUBLISHED', 0, 'DRIVER_BASED', 'HYBRID_CASH_FLOW', ?, ?, ?)`
  ).run(
    fvId,
    tenantId,
    compMfgId,
    fmId,
    fc13.reconciliationStatus,
    fc13.beginningCash,
    fc13.endingCash,
    fc13.directOcfTotal,
    fc13.indirectOcfTotal,
    fc13.varianceDecimal,
    JSON.stringify({ sources: ['AR Invoices', 'AP Payment Plans', 'Loan Schedules', 'Deposit Maturities'] }),
    JSON.stringify({ HIGH: '68%', MEDIUM: '24%', LOW: '8%' }),
    actorId
  );

  for (const p of fc13.periods) {
    const fpId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO forecast_periods (id, forecast_version_id, period_index, period_label, start_date, end_date, beginning_cash_decimal, ending_cash_decimal)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(fpId, fvId, p.weekIndex, p.label, p.startDate, p.endDate, p.beginningCash, p.endingCash);
    db.prepare(
      `INSERT INTO forecast_lines (id, forecast_version_id, forecast_period_id, line_method, section, line_code, line_label, direction, amount_decimal, source_reference)
       VALUES (?, ?, ?, 'DIRECT', 'OPERATING', 'OP_INFLOW', 'Penerimaan Pelanggan & Operasional', 'INFLOW', ?, 'AR Collection Schedule')`
    ).run(crypto.randomUUID(), fvId, fpId, p.operatingInflows);
    db.prepare(
      `INSERT INTO forecast_lines (id, forecast_version_id, forecast_period_id, line_method, section, line_code, line_label, direction, amount_decimal, source_reference)
       VALUES (?, ?, ?, 'DIRECT', 'OPERATING', 'OP_OUTFLOW', 'Pembayaran Pemasok, Gaji & OPEX', 'OUTFLOW', ?, 'AP & Payroll Schedule')`
    ).run(crypto.randomUUID(), fvId, fpId, p.operatingOutflows);
  }

  db.prepare(
    `INSERT INTO forecast_actual_comparisons (id, tenant_id, company_id, forecast_version_id, period_label, forecast_cash_flow_decimal, actual_cash_flow_decimal, variance_decimal, accuracy_pct)
     VALUES (?, ?, ?, ?, '2026-11', '8250000000.00', '9880500000.00', '1630500000.00', '83.50')`
  ).run(crypto.randomUUID(), tenantId, compMfgId, fvId);

  // 8. Industries Catalog & Assignments
  for (const tpl of INDUSTRY_TEMPLATES) {
    db.prepare(
      `INSERT OR IGNORE INTO industries (code, name, sector_group, description) VALUES (?, ?, ?, ?)`
    ).run(tpl.code, tpl.name, tpl.sectorGroup, tpl.profile);
    db.prepare(
      `INSERT OR IGNORE INTO industry_templates (id, industry_code, profile, revenue_drivers_json, cost_drivers_json, working_capital_drivers_json, treasury_drivers_json)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `indtpl-${tpl.code.toLowerCase()}`,
      tpl.code,
      tpl.profile,
      JSON.stringify(tpl.revenueDrivers),
      JSON.stringify(tpl.costDrivers),
      JSON.stringify(tpl.workingCapitalDrivers),
      JSON.stringify(tpl.treasuryDrivers)
    );
    for (const kpi of tpl.kpis) {
      db.prepare(
        `INSERT OR IGNORE INTO industry_kpi_definitions (id, industry_code, kpi_key, label, unit, formula_expression, direction, benchmark_target, alert_threshold)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(`indkpi-${tpl.code.toLowerCase()}-${kpi.key}`, tpl.code, kpi.key, kpi.label, kpi.unit, kpi.key, kpi.direction, kpi.benchmarkTarget, kpi.alertThreshold);
    }
  }

  db.prepare(
    `INSERT INTO company_industry_assignments (id, tenant_id, company_id, industry_code, custom_drivers_json, enabled_indicators_json, exposure_params_json, saved_profile_name, assigned_by)
     VALUES (?, ?, ?, 'MANUFACTURING', ?, ?, ?, 'Profil Manufaktur Ekspor Gresik', ?)`
  ).run(
    crypto.randomUUID(),
    tenantId,
    compMfgId,
    JSON.stringify({ capacity_utilization: '84.5', scrap_rate: '1.6', energy_cost_ratio: '9.2' }),
    JSON.stringify(['FP.CPI.TOTL.ZG', 'BI_7DRR', 'ECB_USD_IDR']),
    JSON.stringify({ importRawMaterialSharePct: '42', exportRevenueSharePct: '24' }),
    actorId
  );
  db.prepare(
    `INSERT INTO company_industry_assignments (id, tenant_id, company_id, industry_code, custom_drivers_json, enabled_indicators_json, exposure_params_json, saved_profile_name, assigned_by)
     VALUES (?, ?, ?, 'SAAS', ?, ?, ?, 'Profil B2B Cloud Recurring', ?)`
  ).run(
    crypto.randomUUID(),
    tenantId,
    compSaasId,
    JSON.stringify({ arr_growth: '38.0', monthly_churn: '1.4' }),
    JSON.stringify(['ECB_USD_IDR', 'BI_7DRR']),
    JSON.stringify({ usdCloudCostSharePct: '65' }),
    actorId
  );
  db.prepare(
    `INSERT INTO company_industry_assignments (id, tenant_id, company_id, industry_code, custom_drivers_json, enabled_indicators_json, exposure_params_json, saved_profile_name, assigned_by)
     VALUES (?, ?, ?, 'DISTRIBUTION', ?, ?, ?, 'Profil Perdagangan Regional SGD', ?)`
  ).run(
    crypto.randomUUID(),
    tenantId,
    compTrdId,
    JSON.stringify({ inventory_turnover: '11.4', freight_cost_pct: '6.8' }),
    JSON.stringify(['ECB_SGD_IDR', 'ECB_USD_IDR']),
    JSON.stringify({ commodityPassThroughPct: '60' }),
    actorId
  );

  db.prepare(
    `INSERT INTO industry_forecast_drivers (id, tenant_id, company_id, industry_code, driver_key, driver_label, driver_value, unit, impact_target)
     VALUES (?, ?, ?, 'MANUFACTURING', 'capacity_utilization', 'Utilisasi Kapasitas Pabrik', '84.5', '%', 'REVENUE')`
  ).run(crypto.randomUUID(), tenantId, compMfgId);

  // 9. Scenarios (5 scenarios incl. MANAGEMENT + PESSIMISTIC + STRESS), Snapshots & Scenario Comparison
  const scenarioSpecs: Array<{
    id: string;
    name: string;
    type: 'BASE' | 'OPTIMISTIC' | 'PESSIMISTIC' | 'STRESS' | 'CUSTOM';
    profile: 'STANDARD' | 'MANAGEMENT' | 'STRESS_TEST';
    published: number;
    revG: string;
    cogs: string;
    fxShock: string;
    rateShock: string;
    dso: string;
    description: string;
  }> = [
    {
      id: crypto.randomUUID(),
      name: 'Base Case FY2027 [DEMO]',
      type: 'BASE',
      profile: 'STANDARD',
      published: 1,
      revG: '8.5',
      cogs: '64.5',
      fxShock: '0.0',
      rateShock: '0',
      dso: '45',
      description: 'Proyeksi dasar konsensus komite treasury FY2027.',
    },
    {
      id: crypto.randomUUID(),
      name: 'Optimistic Expansion [DEMO]',
      type: 'OPTIMISTIC',
      profile: 'STANDARD',
      published: 0,
      revG: '14.5',
      cogs: '62.0',
      fxShock: '-1.5',
      rateShock: '-50',
      dso: '38',
      description: 'Ekspansi kapasitas lini #4 berjalan penuh dan penurunan harga resin.',
    },
    {
      id: crypto.randomUUID(),
      name: 'Pessimistic Demand Slowdown [DEMO]',
      type: 'PESSIMISTIC',
      profile: 'STANDARD',
      published: 0,
      revG: '-2.5',
      cogs: '67.5',
      fxShock: '4.0',
      rateShock: '100',
      dso: '58',
      description: 'Perlambatan permintaan ritel domestik dan perpanjangan termin piutang.',
    },
    {
      id: crypto.randomUUID(),
      name: 'Management Target FY2027 [DEMO]',
      type: 'CUSTOM',
      profile: 'MANAGEMENT',
      published: 1,
      revG: '12.0',
      cogs: '63.0',
      fxShock: '1.5',
      rateShock: '25',
      dso: '40',
      description: 'Target kinerja direksi dengan efisiensi pengadaan & optimalisasi modal kerja.',
    },
    {
      id: crypto.randomUUID(),
      name: 'FX & Rate Stress Test [DEMO]',
      type: 'STRESS',
      profile: 'STRESS_TEST',
      published: 0,
      revG: '-6.0',
      cogs: '71.0',
      fxShock: '8.5',
      rateShock: '200',
      dso: '68',
      description: 'Skenario tekanan makroekonomi berat: depresiasi IDR +8.5% & kenaikan suku bunga +200 bps.',
    },
  ];

  const comparisonMatrix: Array<Record<string, unknown>> = [];
  let baseEndingCashForComp: string | null = null;
  let baseOcfForComp: string | null = null;

  for (const s of scenarioSpecs) {
    db.prepare(
      `INSERT INTO scenarios (id, tenant_id, company_id, name, scenario_type, scenario_profile, description, base_scenario_id, entity_scope, forecast_period_label, horizon_months, is_published, status, version, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'COMPANY', '12M Rolling FY2027', 12, ?, 'ACTIVE', 1, ?)`
    ).run(
      s.id,
      tenantId,
      compMfgId,
      s.name,
      s.type,
      s.profile,
      s.description,
      s.type === 'BASE' ? null : scenarioSpecs[0].id,
      s.published,
      actorId
    );

    const assumpItems: Array<[string, string, string, string]> = [
      ['revenueGrowthPct', 'Pertumbuhan Pendapatan Tahunan', s.revG, '%'],
      ['cogsPct', 'Rasio Harga Pokok Penjualan (COGS)', s.cogs, '%'],
      ['fxShockPct', 'Asumsi Perubahan Kurs Bahan Baku Impor', s.fxShock, '%'],
      ['interestRateShockBps', 'Asumsi Perubahan Suku Bunga Pinjaman', s.rateShock, 'bps'],
      ['dsoDays', 'Target Days Sales Outstanding (DSO)', s.dso, 'hari'],
      ['dpoDays', 'Target Days Payable Outstanding (DPO)', '42', 'hari'],
      ['dioDays', 'Target Days Inventory Outstanding (DIO)', '48', 'hari'],
    ];
    for (const [k, n, v, u] of assumpItems) {
      db.prepare(
        `INSERT INTO assumptions (id, tenant_id, company_id, scenario_id, key, name, value_decimal, unit, effective_period, source, owner, confidence, approval_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, '2027', 'Treasury Modeling [DEMO]', 'Group CFO', 'HIGH', 'APPROVED')`
      ).run(crypto.randomUUID(), tenantId, compMfgId, s.id, k, n, v, u);
    }

    db.prepare(
      `INSERT INTO scenario_versions (id, tenant_id, company_id, scenario_id, version_number, owner_id, period_label, approval_status, calculation_status, assumptions_snapshot_json)
       VALUES (?, ?, ?, ?, 1, ?, '12M', 'APPROVED', 'COMPLETED', ?)`
    ).run(
      crypto.randomUUID(),
      tenantId,
      compMfgId,
      s.id,
      actorId,
      JSON.stringify({
        revenueGrowthPct: s.revG,
        cogsPct: s.cogs,
        fxShockPct: s.fxShock,
        interestRateShockBps: s.rateShock,
        dsoDays: s.dso,
        dpoDays: '42',
        dioDays: '48',
      })
    );

    const simInput = {
      startingCash: '62217500000.00',
      minimumCashBuffer: '18500000000.00',
      annualBaseRevenue: '300684000000.00',
      baseCogsPct: '64.45',
      baseOpexAmount: '47760000000.00',
      baseCapexAmount: '33600000000.00',
      totalDebt: '60000000000.00',
      baseInterestRatePct: '8.75',
      fxExposedAmount: '11412000000.00',
      assumptions: {
        revenueGrowthPct: s.revG,
        cogsPct: s.cogs,
        dsoDays: s.dso,
        dpoDays: '42',
        dioDays: '48',
        interestRateShockBps: s.rateShock,
        fxShockPct: s.fxShock,
      },
      horizonMonths: 12,
    };
    const simOut = runDeterministicScenarioSimulation(simInput);

    const runId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO scenario_calculation_runs (id, tenant_id, company_id, scenario_id, run_status, input_snapshot_json, output_snapshot_json, completed_at, triggered_by)
       VALUES (?, ?, ?, ?, 'COMPLETED', ?, ?, datetime('now'), ?)`
    ).run(runId, tenantId, compMfgId, s.id, JSON.stringify(simInput), JSON.stringify(simOut), actorId);

    db.prepare(
      `INSERT INTO scenario_results (id, run_id, tenant_id, company_id, currency_code, revenue_total, ebitda_total, net_income_total, operating_cash_flow_total, free_cash_flow_total, beginning_cash, ending_cash, minimum_cash, liquidity_gap, debt_outstanding, debt_service_total, ending_working_capital, dso_days, dpo_days, dio_days, ccc_days, cash_runway_months, monthly_series_json)
       VALUES (?, ?, ?, ?, 'IDR', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '42', '48', ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      runId,
      tenantId,
      compMfgId,
      simOut.revenueTotal,
      simOut.ebitdaTotal,
      simOut.netIncomeTotal,
      simOut.operatingCashFlowTotal,
      simOut.freeCashFlowTotal,
      simOut.beginningCash,
      simOut.endingCash,
      simOut.minimumCash,
      simOut.liquidityGap,
      simOut.debtOutstanding,
      simOut.debtServiceTotal,
      simOut.endingWorkingCapital,
      s.dso,
      String(48 + Number(s.dso) - 42),
      simOut.cashRunwayMonths,
      JSON.stringify(simOut.monthlySeries)
    );

    const cashRunwayStatus: 'BURN' | 'CASH_GENERATING' | 'INSUFFICIENT_DATA' = simOut.cashRunwayMonths
      ? 'BURN'
      : 'CASH_GENERATING';

    db.prepare(
      `INSERT INTO forecast_snapshots (id, tenant_id, company_id, scenario_id, scenario_name, version, currency_code, reconciliation_status, direct_ocf_total, indirect_ocf_total, variance_decimal, ending_cash_decimal, minimum_cash_decimal, liquidity_gap_decimal, cash_runway_months, cash_runway_status, monthly_projection_json, is_published, created_by)
       VALUES (?, ?, ?, ?, ?, 1, 'IDR', 'reconciled', ?, ?, '0.00', ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      tenantId,
      compMfgId,
      s.id,
      s.name,
      simOut.operatingCashFlowTotal,
      simOut.operatingCashFlowTotal,
      simOut.endingCash,
      simOut.minimumCash,
      simOut.liquidityGap,
      simOut.cashRunwayMonths,
      cashRunwayStatus,
      JSON.stringify(simOut.monthlySeries),
      s.published,
      actorId
    );

    if (baseEndingCashForComp === null) {
      baseEndingCashForComp = simOut.endingCash;
      baseOcfForComp = simOut.operatingCashFlowTotal;
    }
    const endDelta = (Number(simOut.endingCash) - Number(baseEndingCashForComp)).toFixed(2);
    const endDeltaPct = Number(baseEndingCashForComp) !== 0
      ? (((Number(simOut.endingCash) - Number(baseEndingCashForComp)) / Math.abs(Number(baseEndingCashForComp))) * 100).toFixed(2)
      : '0.00';
    const ocfDelta = (Number(simOut.operatingCashFlowTotal) - Number(baseOcfForComp)).toFixed(2);

    comparisonMatrix.push({
      scenarioId: s.id,
      name: s.name,
      scenarioType: s.type,
      version: 1,
      endingCash: simOut.endingCash,
      minimumCash: simOut.minimumCash,
      liquidityGap: simOut.liquidityGap,
      directOcfTotal: simOut.operatingCashFlowTotal,
      indirectOcfTotal: simOut.operatingCashFlowTotal,
      cashRunwayMonths: simOut.cashRunwayMonths,
      cashRunwayStatus,
      isBase: s.type === 'BASE',
      deltaEndingCashVsBase: endDelta,
      deltaEndingCashPctVsBase: endDeltaPct,
      deltaDirectOcfVsBase: ocfDelta,
      assumptions: {
        revenueGrowthPct: s.revG,
        cogsPct: s.cogs,
        fxShockPct: s.fxShock,
        interestRateShockBps: s.rateShock,
        dsoDays: s.dso,
      },
    });
  }

  db.prepare(
    `INSERT INTO scenario_comparisons (id, tenant_id, company_id, comparison_name, base_scenario_id, compared_scenario_ids_json, summary_json, created_by)
     VALUES (?, ?, ?, 'Perbandingan Komprehensif 5 Skenario FY2027 [DEMO]', ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    tenantId,
    compMfgId,
    scenarioSpecs[0].id,
    JSON.stringify(scenarioSpecs.map((s) => s.id)),
    JSON.stringify({
      matrix: comparisonMatrix,
      summaryNotes: 'Perbandingan Base vs Optimistic vs Pessimistic vs Management Target vs Stress Test',
    }),
    actorId
  );

  // 10. Phase 2 Comprehensive Cash Calendar & Liquidity Alerts
  const minRuleId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO minimum_cash_rules (id, tenant_id, company_id, bank_account_id, rule_name, currency_code, minimum_balance_decimal, warning_buffer_pct, effective_from, is_active, created_by)
     VALUES (?, ?, ?, NULL, 'Penyangga Kas Operasional Minimum Grup Manufaktur', 'IDR', '18500000000.00', '15.00', '2026-11-01', 1, ?)`
  ).run(minRuleId, tenantId, compMfgId, actorId);

  const recPayrollId = crypto.randomUUID();
  const recTaxId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO recurring_cash_events (id, tenant_id, company_id, bank_account_id, event_name, event_type, direction, category, direct_line_type, counterparty, currency_code, amount_decimal, frequency, start_date, next_run_date, day_of_month, reminder_days_before, status, created_by)
     VALUES (?, ?, ?, ?, 'Penggajian Bulanan Pusat & Pabrik Gresik', 'PAYROLL', 'OUTFLOW', 'OPERATING', 'PAYROLL', 'Payroll Karyawan', 'IDR', '3150000000.00', 'MONTHLY', '2026-11-25', '2026-12-25', 25, 5, 'ACTIVE', ?)`
  ).run(recPayrollId, tenantId, compMfgId, bankMfgIdr, actorId);

  db.prepare(
    `INSERT INTO recurring_cash_events (id, tenant_id, company_id, bank_account_id, event_name, event_type, direction, category, direct_line_type, counterparty, currency_code, amount_decimal, frequency, start_date, next_run_date, day_of_month, reminder_days_before, status, created_by)
     VALUES (?, ?, ?, ?, 'Setoran PPh & PPN Masa Bulanan', 'TAX', 'OUTFLOW', 'OPERATING', 'TAX_PAYMENT', 'DJP Kemenkeu', 'IDR', '1420000000.00', 'MONTHLY', '2026-11-15', '2026-12-15', 15, 3, 'ACTIVE', ?)`
  ).run(recTaxId, tenantId, compMfgId, bankMfgIdr, actorId);

  const calEventPayroll = crypto.randomUUID();
  const calEventCapex = crypto.randomUUID();
  db.prepare(
    `INSERT INTO cash_calendar_events (id, tenant_id, company_id, bank_account_id, title, event_type, source_module, counterparty, direction, category, currency_code, amount_decimal, scheduled_date, original_date, status, is_recurring, recurring_rule_id, reminder_days_before, notes, created_by)
     VALUES (?, ?, ?, ?, 'Penggajian Bulanan Desember 2026', 'RECURRING', 'RECURRING_RULE', 'Payroll Karyawan', 'OUTFLOW', 'OPERATING', 'IDR', '3150000000.00', '2026-12-25', '2026-12-25', 'PLANNED', 1, ?, 5, 'Jadwal payroll bulanan otomatis', ?)`
  ).run(calEventPayroll, tenantId, compMfgId, bankMfgIdr, recPayrollId, actorId);

  db.prepare(
    `INSERT INTO cash_calendar_events (id, tenant_id, company_id, bank_account_id, title, event_type, source_module, counterparty, direction, category, currency_code, amount_decimal, scheduled_date, original_date, status, is_recurring, reminder_days_before, notes, created_by)
     VALUES (?, ?, ?, ?, 'Termin 2 Pembelian Mesin Injeksi #4', 'CAPEX', 'CAPEX_PLAN', 'PT Teknik Presisi', 'OUTFLOW', 'INVESTING', 'IDR', '1400000000.00', '2026-12-15', '2026-12-15', 'UPCOMING', 0, 5, 'Milestone pembayaran mesin lini 4', ?)`
  ).run(calEventCapex, tenantId, compMfgId, bankMfgIdr, actorId);

  db.prepare(
    `INSERT INTO cash_event_reminders (id, tenant_id, company_id, calendar_event_id, remind_at, channel, status, message)
     VALUES (?, ?, ?, ?, '2026-12-10', 'IN_APP', 'PENDING', 'Pengingat H-5: Termin 2 Pembelian Mesin Injeksi #4 sebesar IDR 1,400,000,000.00 jatuh tempo 2026-12-15')`
  ).run(crypto.randomUUID(), tenantId, compMfgId, calEventCapex);

  db.prepare(
    `INSERT INTO liquidity_alerts (id, tenant_id, company_id, bank_account_id, alert_type, severity, threshold_decimal, projected_decimal, shortfall_decimal, alert_date, message, status)
     VALUES (?, ?, ?, ?, 'SHORTAGE_WARNING', 'MEDIUM', '15000000000.00', '14250000000.00', '750000000.00', '2026-12-28', 'Proyeksi saldo Giro Operasional IDR mendekati batas minimum pasca jadwal cicilan pinjaman & payroll Desember.', 'OPEN')`
  ).run(crypto.randomUUID(), tenantId, compMfgId, bankMfgIdr);

  // 11. Phase 4: Formula Governance Registry, Macro Observations, News, Impact Assessments, Commodities & 4-Domain Sensitivity
  const formulaCount = syncCalculationRegistryToDb(db);

  // Macro observations (upsert cleanly on UNIQUE(indicator_id, observation_date))
  const obsData: Array<[string, string, string, string, string]> = [
    ['mi-cpi', '2026-10-31', '2.65', '2.78', 'https://api.worldbank.org/v2/country/IDN/indicator/FP.CPI.TOTL.ZG'],
    ['mi-gdp', '2026-09-30', '5.05', '5.11', 'https://api.worldbank.org/v2/country/IDN/indicator/NY.GDP.MKTP.KD.ZG'],
    ['mi-fx', '2026-11-29', '15850.00', '15620.00', 'https://api.worldbank.org/v2/country/IDN/indicator/PA.NUS.FCRF'],
    ['mi-birate', '2026-11-20', '6.00', '6.25', 'https://www.bi.go.id/id/statistik/indikator/bi-rate.aspx'],
    ['mi-jisdor', '2026-11-29', '15850.00', '15710.00', 'https://www.bi.go.id/id/statistik/informasi-kurs/jisdor'],
    ['mi-ecb-usd', '2026-11-29', '15850.00', '15680.00', 'https://api.frankfurter.app/latest?from=USD&to=IDR'],
    ['mi-ecb-eur', '2026-11-29', '16950.00', '16790.00', 'https://api.frankfurter.app/latest?from=EUR&to=IDR'],
    ['mi-ecb-sgd', '2026-11-29', '11820.00', '11710.00', 'https://api.frankfurter.app/latest?from=SGD&to=IDR'],
  ];
  for (const [indId, obsDate, val, prev, url] of obsData) {
    db.prepare(
      `INSERT INTO macro_observations (id, indicator_id, observation_date, publication_date, retrieval_date, value_decimal, historical_value_decimal, validation_status, original_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'VERIFIED', ?)
       ON CONFLICT(indicator_id, observation_date) DO UPDATE SET
         value_decimal = excluded.value_decimal,
         historical_value_decimal = excluded.historical_value_decimal,
         retrieval_date = excluded.retrieval_date`
    ).run(crypto.randomUUID(), indId, obsDate, obsDate, todayDate, val, prev, url);

    const existingRev = db
      .prepare(`SELECT id FROM macro_observation_revisions WHERE indicator_id = ? AND observation_date = ? LIMIT 1`)
      .get(indId, obsDate);
    if (!existingRev) {
      db.prepare(
        `INSERT INTO macro_observation_revisions (id, indicator_id, observation_date, revision_type, previous_value_decimal, revised_value_decimal, source_url)
         VALUES (?, ?, ?, 'INITIAL', ?, ?, ?)`
      ).run(crypto.randomUUID(), indId, obsDate, prev, val, url);
    }
  }

  db.prepare(
    `INSERT INTO macro_data_sync_logs (id, tenant_id, source_code, sync_mode, status, records_fetched, records_inserted, duplicates_skipped, started_at, completed_at)
     VALUES (?, ?, 'FRANKFURTER_ECB', 'MANUAL', 'SUCCESS', 8, 8, 0, ?, ?)`
  ).run(crypto.randomUUID(), tenantId, nowIso, nowIso);

  const macroNewsSeed: Array<[string, string, string, string, string, string, string[], string[], string[], number]> = [
    ['ms-bi', 'MONETARY', 'INFLATION', 'Bank Indonesia Pertahankan BI-Rate di 6,00% Jaga Stabilitas Rupiah', 'Rapat Dewan Gubernur BI mempertahankan suku bunga acuan 6,00% untuk mengendalikan inflasi IHK di sasaran 2,5±1% sekaligus meredam volatilitas nilai tukar.', 'https://www.bi.go.id/id/publikasi/ruang-media/news-release', ['MANUFACTURING', 'SAAS', 'TRADING_DISTRIBUTION'], ['Bank Indonesia', 'BI-Rate'], ['BI_7DRR', 'FP.CPI.TOTL.ZG'], 91],
    ['ms-frankfurter', 'FX_MARKET', 'FX', 'Kurs Referensi USD/IDR Bergerak ke Rp15.850 Seiring Permintaan Impor Akhir Tahun', 'Tekanan musiman pembayaran impor bahan baku dan pelunasan kupon valas meningkatkan sensitivitas arus kas perusahaan manufaktur berbasis impor.', 'https://api.frankfurter.app/latest', ['MANUFACTURING', 'TRADING_DISTRIBUTION'], ['European Central Bank', 'USD/IDR'], ['ECB_USD_IDR', 'BI_JISDOR_USD'], 89],
    ['ms-antara', 'COMMODITY', 'ENERGY', 'Harga Minyak Mentah Brent Menguat Mendekati USD 79/Barel Picu Kenaikan Biaya Resin Petrokimia', 'Kenaikan harga minyak dunia berdampak langsung pada biaya bahan baku polimer, tarif pelayaran kontainer, dan margin manufaktur kemasan.', 'https://www.antaranews.com/ekonomi', ['MANUFACTURING', 'LOGISTICS', 'TRADING_DISTRIBUTION'], ['Brent Crude', 'OPEC+'], ['FP.CPI.TOTL.ZG'], 86],
    ['ms-bps', 'INFLATION', 'INFLATION', 'BPS Catat Inflasi Tahunan Terkendali di 2,65% YoY dengan Pertumbuhan Industri Pengolahan 5,05%', 'Stabilitas harga pangan dan energi menjaga daya beli domestik serta mendukung ekspansi utilitas pabrik sektor manufaktur.', 'https://www.bps.go.id/pressrelease', ['MANUFACTURING', 'RETAIL_FMCG'], ['BPS'], ['FP.CPI.TOTL.ZG', 'NY.GDP.MKTP.KD.ZG'], 78],
  ];
  for (const [srcId, catCode, topic, headline, summary, url, inds, ents, relInds, relScore] of macroNewsSeed) {
    const fp = crypto.createHash('sha256').update(`demo-news-${headline}`).digest('hex').slice(0, 32);
    db.prepare(
      `INSERT INTO macro_news (id, tenant_id, source_id, category_code, headline, summary, original_url, publication_date, retrieval_date, verification_status, fingerprint, topic, country, industry_codes_json, extracted_entities_json, related_indicator_codes_json, relevance_score)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'VERIFIED', ?, ?, 'ID', ?, ?, ?, ?)
       ON CONFLICT(fingerprint) DO UPDATE SET tenant_id = excluded.tenant_id, retrieval_date = excluded.retrieval_date`
    ).run(
      crypto.randomUUID(),
      tenantId,
      srcId,
      catCode,
      headline,
      summary,
      url,
      '2026-11-28',
      todayDate,
      fp,
      topic,
      JSON.stringify(inds),
      JSON.stringify(ents),
      JSON.stringify(relInds),
      relScore
    );
  }

  // Macro Intelligence Items + Impact Assessments (incl. 1 Manual Override w/ full audit justification)
  const macroItemsSeed: Array<{
    companyId: string;
    source: string;
    url: string;
    headline: string;
    summary: string;
    topic: 'INFLATION' | 'INTEREST_RATE' | 'FX' | 'COMMODITY' | 'REGULATION' | 'MACRO_OUTLOOK' | 'INDUSTRY_NEWS';
    indCode: string;
    reliability: 'OFFICIAL' | 'VERIFIED_MEDIA' | 'ANALYST';
    scores: [number, number, number, number, number, number];
    impactScore: string;
    level: 'VERY_LOW' | 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';
    dir: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL' | 'UNCERTAIN';
    driver: string;
    grossExp: string;
    netExp: string;
    estImpact: string;
    currency: CurrencyCode;
    action: string;
    override?: { origScore: string; reason: string };
  }> = [
    {
      companyId: compMfgId,
      source: 'Frankfurter / ECB & Bank Indonesia',
      url: 'https://www.bi.go.id/id/statistik/informasi-kurs/jisdor',
      headline: 'Depresiasi Rupiah USD/IDR ke Rp15.850 (+2,1% MoM) Meningkatkan Biaya Impor Bahan Baku',
      summary: 'Pelemahan IDR berdampak pada bahan baku polimer impor USD yang belum seluruhnya di-hedging.',
      topic: 'FX',
      indCode: 'MANUFACTURING',
      reliability: 'OFFICIAL',
      scores: [85, 82, 84, 88, 75, 92],
      impactScore: '84.20',
      level: 'CRITICAL',
      dir: 'NEGATIVE',
      driver: 'COGS Impor & Kewajiban AP Valas',
      grossExp: '18500000000.00',
      netExp: '10175000000.00',
      estImpact: '-864875000.00',
      currency: 'IDR',
      action: 'Tambah rasio lindung nilai FX forward untuk kontrak bahan baku Q1 menjadi 70%.',
    },
    {
      companyId: compMfgId,
      source: 'Bank Indonesia RDG',
      url: 'https://www.bi.go.id/id/statistik/indikator/bi-rate.aspx',
      headline: 'Suku Bunga Acuan BI-Rate 6,00% & JIBOR 3M Tetap Ketat Memengaruhi Fasilitas Kredit Mengambang',
      summary: 'Kredit modal kerja floating IDR 18 Miliar berpotensi terkena penyesuaian bunga saat rollover kuartalan.',
      topic: 'INTEREST_RATE',
      indCode: 'MANUFACTURING',
      reliability: 'OFFICIAL',
      scores: [72, 75, 74, 70, 80, 82],
      impactScore: '76.50',
      level: 'HIGH',
      dir: 'NEGATIVE',
      driver: 'Beban Bunga Pinjaman Floating',
      grossExp: '18000000000.00',
      netExp: '18000000000.00',
      estImpact: '-270000000.00',
      currency: 'IDR',
      action: 'Kunci interest rate swap atau optimalkan pelunasan sebagian fasilitas revolving dari excess cash.',
      override: {
        origScore: '69.80',
        reason: 'Komite Treasury menaikkan skor menjadi 76.50 karena jadwal repricing JIBOR jatuh pada Desember 2026.',
      },
    },
    {
      companyId: compMfgId,
      source: 'Market Commodity Reference',
      url: 'https://www.antaranews.com/ekonomi',
      headline: 'Kenaikan Harga Brent Crude Oil (+9%) Menekan Harga Resin Petrokimia & Pengiriman',
      summary: 'Eksposur neto pembelian resin petrokimia berisiko menaikkan HPP jika tidak dilakukan forward contract.',
      topic: 'COMMODITY',
      indCode: 'MANUFACTURING',
      reliability: 'VERIFIED_MEDIA',
      scores: [78, 70, 76, 75, 68, 88],
      impactScore: '75.80',
      level: 'HIGH',
      dir: 'NEGATIVE',
      driver: 'Harga Bahan Baku Turunan Migas (Resin PP)',
      grossExp: '24800000000.00',
      netExp: '15400000000.00',
      estImpact: '-1540000000.00',
      currency: 'IDR',
      action: 'Kunci kontrak harga tetap pemasok domestik untuk 60% kebutuhan kuartal depan.',
    },
    {
      companyId: compTrdId,
      source: 'World Bank & BPS RI',
      url: 'https://api.worldbank.org/v2/country/IDN/indicator/NY.GDP.MKTP.KD.ZG',
      headline: 'Pertumbuhan PDB Regional ASEAN 5,05% Mendorong Permintaan Ekspor Distribusi Komoditas',
      summary: 'Ekspansi volume perdagangan ASEAN memberi dorongan positif terhadap arus kas masuk SGD dan USD.',
      topic: 'MACRO_OUTLOOK',
      indCode: 'TRADING_DISTRIBUTION',
      reliability: 'OFFICIAL',
      scores: [64, 78, 60, 55, 72, 85],
      impactScore: '68.40',
      level: 'HIGH',
      dir: 'POSITIVE',
      driver: 'Pertumbuhan Volume Ekspor Regional',
      grossExp: '12500000000.00',
      netExp: '9800000000.00',
      estImpact: '784000000.00',
      currency: 'IDR',
      action: 'Siapkan batas kredit perdagangan tambahan untuk mitra eksportir tier-1.',
    },
  ];

  for (const m of macroItemsSeed) {
    const itemId = crypto.randomUUID();
    const assessId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO macro_intelligence_items (
         id, tenant_id, company_id, source, original_url, publication_date, retrieval_date,
         headline, summary, topic, industry_relevance_code, reliability, verification_status,
         exposure_score, probability_score, severity_score, urgency_score, duration_score, industry_relevance_score,
         impact_score, impact_direction, affected_financial_driver, exposure_base_decimal,
         estimated_financial_impact_decimal, currency_code, confidence, evidence, recommended_action
       ) VALUES (?, ?, ?, ?, ?, '2026-11-28', ?, ?, ?, ?, ?, ?, 'VERIFIED', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'HIGH', ?, ?)`
    ).run(
      itemId,
      tenantId,
      m.companyId,
      m.source,
      m.url,
      todayDate,
      m.headline,
      m.summary,
      m.topic,
      m.indCode,
      m.reliability,
      m.scores[0],
      m.scores[1],
      m.scores[2],
      m.scores[3],
      m.scores[4],
      m.scores[5],
      m.impactScore,
      m.dir,
      m.driver,
      m.grossExp,
      m.estImpact,
      m.currency,
      `Observasi makro resmi per ${todayDate}`,
      m.action
    );

    db.prepare(
      `INSERT INTO macro_impact_assessments (
         id, tenant_id, company_id, macro_item_id, impact_score, impact_level, impact_direction,
         affected_driver, gross_exposure_decimal, net_exposure_decimal, estimated_financial_impact_decimal,
         currency_code, review_status, confidence_score, data_completeness_status,
         is_manual_override, override_reason, override_by, override_at, original_impact_score
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 88, 'COMPLETE', ?, ?, ?, ?, ?)`
    ).run(
      assessId,
      tenantId,
      m.companyId,
      itemId,
      m.impactScore,
      m.level,
      m.dir,
      m.driver,
      m.grossExp,
      m.netExp,
      m.estImpact,
      m.currency,
      m.override ? 'REVIEWED' : 'PENDING_REVIEW',
      m.override ? 1 : 0,
      m.override?.reason ?? '',
      m.override ? actorId : null,
      m.override ? nowIso : null,
      m.override?.origScore ?? null
    );

    if (m.level === 'CRITICAL') {
      db.prepare(
        `INSERT INTO macro_alerts (id, tenant_id, company_id, assessment_id, severity, message, status)
         VALUES (?, ?, ?, ?, 'CRITICAL', ?, 'OPEN')`
      ).run(crypto.randomUUID(), tenantId, m.companyId, assessId, `Risiko Makro CRITICAL: ${m.headline}`);
    }
  }

  // Commodity Prices & 4-Layer Commodity Exposures (PHYSICAL, CONTRACTED, FORECAST, HEDGED)
  const commodityPriceSeed: Array<[string, string, string, string, CurrencyCode, string]> = [
    ['cmd-brent', '2026-11-15', '74.20', 'BBL', 'USD', 'ICE Brent Benchmark'],
    ['cmd-brent', '2026-11-29', '78.90', 'BBL', 'USD', 'ICE Brent Benchmark'],
    ['cmd-coal', '2026-11-15', '128.50', 'MT', 'USD', 'Newcastle Thermal Coal'],
    ['cmd-coal', '2026-11-29', '134.00', 'MT', 'USD', 'Newcastle Thermal Coal'],
    ['cmd-cpo', '2026-11-15', '13650000.00', 'MT', 'IDR', 'KPBN / CPO Referensi'],
    ['cmd-cpo', '2026-11-29', '14280000.00', 'MT', 'IDR', 'KPBN / CPO Referensi'],
    ['cmd-nickel', '2026-11-29', '16150.00', 'MT', 'USD', 'LME Nickel Settlement'],
  ];
  for (const [cmdId, dt, pr, unit, cur, src] of commodityPriceSeed) {
    recordCommodityPrice({ db, tenantId, commodityId: cmdId, priceDate: dt, priceDecimal: pr, unit, currencyCode: cur, sourceName: src });
  }

  const commodityExpSeed: Array<{
    companyId: string;
    commodityId: string;
    layer: 'PHYSICAL' | 'CONTRACTED' | 'FORECAST' | 'HEDGED';
    dir: 'PURCHASE' | 'SALES' | 'INVENTORY';
    vol: string;
    unit: string;
    price: string;
    cur: CurrencyCode;
    period: string;
    hedgedPct: string;
    notes: string;
  }> = [
    { companyId: compMfgId, commodityId: 'cmd-brent', layer: 'PHYSICAL', dir: 'INVENTORY', vol: '4200', unit: 'BBL', price: '76.50', cur: 'USD', period: '2026-11', hedgedPct: '0.00', notes: 'Stok bahan baku petrokimia setara ekuivalen brent' },
    { companyId: compMfgId, commodityId: 'cmd-brent', layer: 'CONTRACTED', dir: 'PURCHASE', vol: '9500', unit: 'BBL', price: '78.20', cur: 'USD', period: '2026-12', hedgedPct: '35.00', notes: 'Komitmen pengadaan kuartal I 2027' },
    { companyId: compMfgId, commodityId: 'cmd-brent', layer: 'FORECAST', dir: 'PURCHASE', vol: '12000', unit: 'BBL', price: '78.90', cur: 'USD', period: '2027-Q1', hedgedPct: '25.00', notes: 'Proyeksi kebutuhan energi & bahan baku petrokimia' },
    { companyId: compMfgId, commodityId: 'cmd-brent', layer: 'HEDGED', dir: 'PURCHASE', vol: '6800', unit: 'BBL', price: '77.50', cur: 'USD', period: '2027-Q1', hedgedPct: '100.00', notes: 'Kontrak commodity swap jangka 3 bulan' },
    { companyId: compMfgId, commodityId: 'cmd-coal', layer: 'CONTRACTED', dir: 'PURCHASE', vol: '8500', unit: 'MT', price: '132.00', cur: 'USD', period: '2027-Q1', hedgedPct: '40.00', notes: 'Kebutuhan boiler pabrik Gresik' },
    { companyId: compTrdId, commodityId: 'cmd-cpo', layer: 'PHYSICAL', dir: 'INVENTORY', vol: '650', unit: 'MT', price: '14100000.00', cur: 'IDR', period: '2026-11', hedgedPct: '0.00', notes: 'Stok tangki timbun pelabuhan' },
    { companyId: compTrdId, commodityId: 'cmd-cpo', layer: 'FORECAST', dir: 'SALES', vol: '2200', unit: 'MT', price: '14280000.00', cur: 'IDR', period: '2027-Q1', hedgedPct: '50.00', notes: 'Rencana ekspor kuartal I' },
    { companyId: compTrdId, commodityId: 'cmd-cpo', layer: 'HEDGED', dir: 'SALES', vol: '1100', unit: 'MT', price: '14200000.00', cur: 'IDR', period: '2027-Q1', hedgedPct: '100.00', notes: 'Lindung nilai forward penjualan CPO' },
  ];
  for (const ce of commodityExpSeed) {
    createCommodityExposure({
      db,
      tenantId,
      companyId: ce.companyId,
      commodityId: ce.commodityId,
      exposureLayer: ce.layer,
      direction: ce.dir,
      volumeDecimal: ce.vol,
      unit: ce.unit,
      priceAssumptionDecimal: ce.price,
      currencyCode: ce.cur,
      exposurePeriod: ce.period,
      hedgedRatioPct: ce.hedgedPct,
      notes: ce.notes,
      actorId,
    });
  }

  // Stress Test Runs (3 comprehensive runs on compMfgId)
  executeAndSaveStressTest({
    db,
    tenantId,
    companyId: compMfgId,
    currencyCode: 'IDR',
    actorId,
    stressParams: {
      stressType: 'COMBINED_STRESS',
      scenarioName: 'Simulasi Tekanan Ganda: Depresiasi FX +10%, Suku Bunga +200bps, Penurunan Revenue -12% [DEMO]',
      revenueDeclinePct: '12',
      collectionDelayDays: 25,
      customerDefaultPct: '4',
      opCostIncreasePct: '6',
      supplierPriceIncreasePct: '8',
      interestRateHikeBps: '200',
      fxShockPct: '10',
      commodityShockPct: '15',
      refinancingShortfallPct: '20',
    },
  });
  executeAndSaveStressTest({
    db,
    tenantId,
    companyId: compMfgId,
    currencyCode: 'IDR',
    actorId,
    stressParams: {
      stressType: 'FX_DEPRECIATION',
      scenarioName: 'Stress Test Depresiasi Rupiah Ekstrem +12% [DEMO]',
      fxShockPct: '12',
      supplierPriceIncreasePct: '5',
    },
  });
  executeAndSaveStressTest({
    db,
    tenantId,
    companyId: compMfgId,
    currencyCode: 'IDR',
    actorId,
    stressParams: {
      stressType: 'INTEREST_RATE_HIKE',
      scenarioName: 'Stress Test Kenaikan Suku Bunga +250 bps [DEMO]',
      interestRateHikeBps: '250',
    },
  });

  // 4-Domain Sensitivity Analyses (FX, INTEREST_RATE, COMMODITY, INFLATION)
  runAndSaveFourDomainSensitivity({
    db,
    tenantId,
    companyId: compMfgId,
    domain: 'FX',
    analysisName: 'Sensitivitas Kurs USD/IDR (+8%) terhadap Aset & Impor Bahan Baku',
    currencyCode: 'IDR',
    shockOverrides: { fxMovementPct: '8' },
    actorId,
  });
  runAndSaveFourDomainSensitivity({
    db,
    tenantId,
    companyId: compMfgId,
    domain: 'INTEREST_RATE',
    analysisName: 'Sensitivitas Kenaikan Suku Bunga (+150 bps) Pinjaman Floating JIBOR',
    currencyCode: 'IDR',
    shockOverrides: { rateShockBps: '150' },
    actorId,
  });
  runAndSaveFourDomainSensitivity({
    db,
    tenantId,
    companyId: compMfgId,
    domain: 'COMMODITY',
    analysisName: 'Sensitivitas Harga Energi & Petrokimia (+12%) Terhadap Margin',
    currencyCode: 'IDR',
    shockOverrides: { commodityPriceChangePct: '12' },
    actorId,
  });
  runAndSaveFourDomainSensitivity({
    db,
    tenantId,
    companyId: compMfgId,
    domain: 'INFLATION',
    analysisName: 'Sensitivitas Inflasi Upah & OPEX (+4.5%) dengan 40% Pass-Through',
    currencyCode: 'IDR',
    shockOverrides: { inflationShockPct: '4.5', sellingPricePassThroughPct: '40' },
    actorId,
  });

  // 12. Phase 3: Debt Covenants, Risk Register, EWS Rules & Alerts, Enterprise Approvals, Consolidation & Connectors
  createDebtCovenant({
    db,
    tenantId,
    companyId: compMfgId,
    loanId: loanFixedId,
    covenantName: 'Mandiri Term Loan Min DSCR',
    metricCode: 'DSCR',
    operator: 'GTE',
    thresholdDecimal: '1.25',
    warningBufferPct: '10.00',
    definitionNotes: 'Minimum Debt Service Coverage Ratio tahunan sesuai PK Bank Mandiri.',
  });
  createDebtCovenant({
    db,
    tenantId,
    companyId: compMfgId,
    loanId: loanFixedId,
    covenantName: 'Mandiri Max Net Debt / EBITDA',
    metricCode: 'NET_DEBT_TO_EBITDA',
    operator: 'LTE',
    thresholdDecimal: '3.50',
    warningBufferPct: '15.00',
    definitionNotes: 'Maksimum rasio Net Debt terhadap EBITDA tahunan yang disetahunkan.',
  });
  createDebtCovenant({
    db,
    tenantId,
    companyId: compMfgId,
    loanId: loanFloatingId,
    covenantName: 'BCA Revolving Max Debt / Equity',
    metricCode: 'DEBT_TO_EQUITY',
    operator: 'LTE',
    thresholdDecimal: '1.50',
    warningBufferPct: '15.00',
    definitionNotes: 'Batas maksimal leverage Debt-to-Equity fasilitas kredit modal kerja BCA.',
  });
  createDebtCovenant({
    db,
    tenantId,
    companyId: compMfgId,
    loanId: loanFloatingId,
    covenantName: 'Minimum Current Ratio Likuiditas',
    metricCode: 'CURRENT_RATIO',
    operator: 'GTE',
    thresholdDecimal: '1.50',
    warningBufferPct: '10.00',
    definitionNotes: 'Aset lancar terhadap liabilitas jangka pendek minimal 1.50x.',
  });

  const risk1 = createRiskRegisterEntry({
    db,
    tenantId,
    companyId: compMfgId,
    riskCode: 'RSK-FX-001',
    category: 'FX',
    title: 'Volatilitas Kurs USD/IDR Terhadap Bahan Baku Resin Impor',
    description: '42% bahan baku dibeli dalam USD sementara 76% penjualan dalam IDR.',
    probabilityScore: 4,
    impactScore: 5,
    mitigationPlan: 'Terapkan kebijakan hedging forward minimal 70% untuk eksposur AP USD 90 hari.',
    residualProbability: 3,
    residualImpact: 3,
    dueDate: '2026-12-31',
    ownerUserId: actorId,
    evidenceReference: 'FX-POLICY-2026-REV2',
  });
  const risk2 = createRiskRegisterEntry({
    db,
    tenantId,
    companyId: compMfgId,
    riskCode: 'RSK-LIQ-002',
    category: 'LIQUIDITY',
    title: 'Konsentrasi Dana di Bank Mandiri & Jadwal Pembayaran Akhir Tahun',
    description: 'Lebih dari 65% kas grup terkonsentrasi pada satu bank dengan jatuh tempo CAPEX dan cicilan bersamaan.',
    probabilityScore: 3,
    impactScore: 4,
    mitigationPlan: 'Diversifikasi penempatan deposito ke BRI/BCA dan aktivasi Daily ZBA Cash Pooling.',
    residualProbability: 2,
    residualImpact: 3,
    dueDate: '2026-12-20',
    ownerUserId: actorId,
    evidenceReference: 'TREASURY-LIMIT-Q4',
  });
  createRiskRegisterEntry({
    db,
    tenantId,
    companyId: compMfgId,
    riskCode: 'RSK-IR-003',
    category: 'INTEREST_RATE',
    title: 'Kenaikan Suku Bunga Mengambang (JIBOR) Fasilitas Modal Kerja',
    description: 'Pinjaman IDR 18 Miliar di BCA menggunakan suku bunga floating yang sensitif terhadap kenaikan BI-Rate.',
    probabilityScore: 3,
    impactScore: 3,
    mitigationPlan: 'Siapkan opsi pelunasan dipercepat dari kelebihan likuiditas deposito jatuh tempo Januari 2027.',
    residualProbability: 2,
    residualImpact: 2,
    dueDate: '2027-01-15',
    ownerUserId: actorId,
    evidenceReference: 'LOAN-BCA-FLT-2026',
  });
  createRiskRegisterEntry({
    db,
    tenantId,
    companyId: compMfgId,
    riskCode: 'RSK-CP-004',
    category: 'COUNTERPARTY',
    title: 'Keterlambatan Pelunasan Piutang Distributor Utama (AR Overdue > 45 Hari)',
    description: 'Tagihan INV-AR-2026-101 PT Ritel Modern Sejahtera melewati jatuh tempo sebesar IDR 4,4 Miliar.',
    probabilityScore: 4,
    impactScore: 3,
    mitigationPlan: 'Eksekusi skema cicilan terjamin dan tahan batas kredit order baru sampai saldo overdue lunas.',
    residualProbability: 2,
    residualImpact: 2,
    dueDate: '2026-12-10',
    ownerUserId: actorId,
    evidenceReference: 'AR-AGING-2026-11',
  });
  createRiskRegisterEntry({
    db,
    tenantId,
    companyId: compTrdId,
    riskCode: 'RSK-MAC-005',
    category: 'MACRO',
    title: 'Fluktuasi Harga CPO & Biaya Logistik Selat Singapura',
    description: 'Kenaikan tarif angkut maritim berdampak pada margin perdagangan bersih komoditas ekspor.',
    probabilityScore: 3,
    impactScore: 3,
    mitigationPlan: 'Gunakan klausul pass-through indeks harga FOB dalam kontrak pelanggan kuartal I.',
    residualProbability: 2,
    residualImpact: 2,
    dueDate: '2027-01-31',
    ownerUserId: actorId,
    evidenceReference: 'TRD-RISK-Q4',
  });

  db.prepare(`UPDATE financial_risk_register SET status = 'MITIGATING' WHERE id = ?`).run(risk1.id);
  db.prepare(
    `INSERT INTO risk_review_history (id, risk_id, reviewer_id, previous_status, new_status, notes)
     VALUES (?, ?, ?, 'OPEN', 'MITIGATING', 'Kontrak forward USD bertahap telah disetujui komite ALCO.')`
  ).run(crypto.randomUUID(), risk1.id, actorId);
  db.prepare(`UPDATE financial_risk_register SET status = 'MONITORED' WHERE id = ?`).run(risk2.id);
  db.prepare(
    `INSERT INTO risk_review_history (id, risk_id, reviewer_id, previous_status, new_status, notes)
     VALUES (?, ?, ?, 'OPEN', 'MONITORED', 'Dipantau mingguan melalui kalender kas 13 minggu.')`
  ).run(crypto.randomUUID(), risk2.id, actorId);

  // Early Warning System rules + automatic scan over live [DEMO] data
  ensureDefaultEwsRules(db, tenantId);
  const ewsResult = runEarlyWarningScan({
    db,
    tenantId,
    companyIds: [compMfgId, compSaasId, compTrdId],
    reportingCurrency: 'IDR',
  });

  // Enterprise Approval Workflows (inserted directly without nested BEGIN IMMEDIATE; maker = staffId, checker = actorId)
  const approvalSpecs: Array<{
    companyId: string;
    type: string;
    title: string;
    entity: string;
    recordId: string;
    amount: string;
    currency: string;
    curLevel: number;
    reqLevel: number;
    status: string;
    reviewerId: string | null;
    approverId: string | null;
    dueDate: string;
    evidenceRef: string;
    history: Array<[string, string, string, number, string]>;
  }> = [
    {
      companyId: compMfgId,
      type: 'PAYMENT_PROPOSAL',
      title: 'Pembayaran Prioritas Bahan Baku PT Petrokimia Nusantara (Early Discount 1.5%)',
      entity: 'payment_plans',
      recordId: apInv1,
      amount: '4600000000.00',
      currency: 'IDR',
      curLevel: 1,
      reqLevel: 2,
      status: 'UNDER_REVIEW',
      reviewerId: actorId,
      approverId: null,
      dueDate: '2026-12-04',
      evidenceRef: 'INV-AP-2026-882',
      history: [
        ['NEW', 'SUBMITTED', staffId, 1, 'Diajukan untuk memanfaatkan diskon pelunasan cepat 1,5%'],
        ['SUBMITTED', 'UNDER_REVIEW', actorId, 1, 'Verifikasi kecukupan kas tersedia Giro Mandiri IDR'],
      ],
    },
    {
      companyId: compMfgId,
      type: 'TREASURY_PLACEMENT',
      title: 'Rollover & Top-Up Deposito Berjangka Bank BRI IDR 15 Miliar',
      entity: 'deposits',
      recordId: depId,
      amount: '15000000000.00',
      currency: 'IDR',
      curLevel: 2,
      reqLevel: 2,
      status: 'APPROVED',
      reviewerId: actorId,
      approverId: actorId,
      dueDate: '2026-12-30',
      evidenceRef: 'DEP-BRI-2026-01',
      history: [
        ['NEW', 'SUBMITTED', staffId, 1, 'Usulan perpanjangan tenor 3 bulan rate 6,15% p.a.'],
        ['SUBMITTED', 'APPROVED', actorId, 2, 'Disetujui Group CFO dengan covenant likuiditas aman'],
      ],
    },
    {
      companyId: compMfgId,
      type: 'BUDGET_APPROVAL',
      title: 'Publikasi Anggaran Operasional & CAPEX November 2026 (BUD-2026-11)',
      entity: 'budget_versions',
      recordId: bvId,
      amount: '47000000000.00',
      currency: 'IDR',
      curLevel: 2,
      reqLevel: 2,
      status: 'EXECUTED',
      reviewerId: actorId,
      approverId: actorId,
      dueDate: '2026-11-30',
      evidenceRef: 'BUD-2026-11',
      history: [
        ['NEW', 'SUBMITTED', staffId, 1, 'Pengajuan anggaran operasional periode November'],
        ['SUBMITTED', 'APPROVED', actorId, 2, 'Disetujui oleh komite keuangan grup'],
        ['APPROVED', 'EXECUTED', actorId, 2, 'Dipublikasikan sebagai baseline anggaran aktif'],
      ],
    },
    {
      companyId: compSaasId,
      type: 'SCENARIO_PUBLICATION',
      title: 'Pengajuan Revisi Proyeksi Arus Kas Cloud SaaS FY2027',
      entity: 'scenarios',
      recordId: scenarioSpecs[3].id,
      amount: '310000.00',
      currency: 'USD',
      curLevel: 1,
      reqLevel: 1,
      status: 'SUBMITTED',
      reviewerId: null,
      approverId: null,
      dueDate: '2026-12-12',
      evidenceRef: 'SCEN-MGMT-2027',
      history: [['NEW', 'SUBMITTED', staffId, 1, 'Menunggu persetujuan akhir Group CFO']],
    },
  ];

  for (const wf of approvalSpecs) {
    const wfId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO enterprise_approval_workflows (
         id, tenant_id, company_id, workflow_type, title, related_entity, related_record_id,
         amount_decimal, currency_code, current_level, required_level, status,
         initiator_id, reviewer_id, approver_id, due_date, evidence_ref
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      wfId,
      tenantId,
      wf.companyId,
      wf.type,
      wf.title,
      wf.entity,
      wf.recordId,
      wf.amount,
      wf.currency,
      wf.curLevel,
      wf.reqLevel,
      wf.status,
      staffId,
      wf.reviewerId,
      wf.approverId,
      wf.dueDate,
      wf.evidenceRef
    );
    for (const [prev, next, act, lvl, cmt] of wf.history) {
      db.prepare(
        `INSERT INTO enterprise_approval_history (id, workflow_id, tenant_id, previous_status, new_status, actor_id, approval_level, comment)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(crypto.randomUUID(), wfId, tenantId, prev, next, act, lvl, cmt);
    }
  }

  // Group Financial Consolidation: Translation Policies, Intercompany Transactions & Consolidation Run
  ensureDefaultTranslationPolicies(db, tenantId);
  const seededConnectors = ensureDefaultConnectors(db, tenantId);
  const econConnector = seededConnectors.find((c) => String(c.connector_category) === 'ECONOMIC_DATA');
  if (econConnector) {
    db.prepare(
      `INSERT INTO connector_sync_logs (id, tenant_id, connector_id, action, status, records_processed, latency_ms, detail, executed_by)
       VALUES (?, ?, ?, 'SYNC', 'SUCCESS', 6, 142, 'World Bank & ANTARA RSS feed simulasi terverifikasi [DEMO]', ?)`
    ).run(crypto.randomUUID(), tenantId, String(econConnector.id), actorId);
  }
  db.prepare(
    `INSERT OR IGNORE INTO dr_policies (tenant_id, target_rpo_minutes, target_rto_ms, retention_count, auto_verify_enabled, updated_by)
     VALUES (?, 60, 30000, 10, 1, ?)`
  ).run(tenantId, actorId);

  createIntercompanyTransaction({
    db,
    tenantId,
    fromCompanyId: compMfgId,
    toCompanyId: compSaasId,
    periodCode: '2026-11',
    icType: 'RECEIVABLE',
    referenceNo: 'IC-2026-11-001',
    currencyCode: 'USD',
    amountDecimal: '125000.00',
    counterpartyReportedDecimal: '125000.00',
    createdBy: actorId,
  });
  createIntercompanyTransaction({
    db,
    tenantId,
    fromCompanyId: compMfgId,
    toCompanyId: compTrdId,
    periodCode: '2026-11',
    icType: 'LOAN',
    referenceNo: 'IC-2026-11-002',
    currencyCode: 'SGD',
    amountDecimal: '350000.00',
    counterpartyReportedDecimal: '350000.00',
    createdBy: actorId,
  });
  createIntercompanyTransaction({
    db,
    tenantId,
    fromCompanyId: compTrdId,
    toCompanyId: compMfgId,
    periodCode: '2026-11',
    icType: 'CASH_TRANSFER',
    referenceNo: 'IC-2026-11-003',
    currencyCode: 'USD',
    amountDecimal: '85000.00',
    counterpartyReportedDecimal: '85000.00',
    createdBy: actorId,
  });

  // Compute deterministic consolidation summary without nested BEGIN IMMEDIATE
  const companyCashTotals = [
    {
      companyId: compMfgId,
      companyName: 'PT Nusantara Manufaktur Tbk [DEMO]',
      cashInReporting: '66217500000.00',
      debtInReporting: '60000000000.00',
      arInReporting: '13300000000.00',
      apInReporting: '9038000000.00',
    },
    {
      companyId: compSaasId,
      companyName: 'PT Nusantara Digital SaaS [DEMO]',
      cashInReporting: '14582000000.00',
      debtInReporting: '0.00',
      arInReporting: '2932250000.00',
      apInReporting: '0.00',
    },
    {
      companyId: compTrdId,
      companyName: 'Nusantara Global Trading Pte Ltd [DEMO]',
      cashInReporting: '23922300000.00',
      debtInReporting: '0.00',
      arInReporting: '4964400000.00',
      apInReporting: '2127600000.00',
    },
  ];
  const icRowsForSum = db
    .prepare(`SELECT * FROM intercompany_transactions WHERE tenant_id = ? AND period_code = '2026-11'`)
    .all(tenantId) as Array<Record<string, unknown>>;
  const rateMap: Record<string, number> = { IDR: 1, USD: 15850, SGD: 11820 };
  const icMapped = icRowsForSum.map((ic) => {
    const mult = rateMap[String(ic.currency_code)] ?? 1;
    return {
      id: String(ic.id),
      fromCompanyId: String(ic.from_company_id),
      toCompanyId: String(ic.to_company_id),
      icType: String(ic.ic_type),
      amountReporting: (Number(ic.amount_decimal) * mult).toFixed(2),
      counterpartyReportedReporting: (Number(ic.counterparty_reported_decimal) * mult).toFixed(2),
    };
  });
  const consolSummary = computeConsolidationSummary({
    companyCashTotals,
    intercompanyTransactions: icMapped,
  });
  const consolRunId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO consolidation_runs (
       id, tenant_id, group_id, period_code, reporting_currency, status,
       total_cash_before_elim_decimal, total_elim_decimal, consolidated_cash_decimal,
       intercompany_variance_decimal, summary_json, created_by, approved_by, published_at
     ) VALUES (?, ?, ?, '2026-11', 'IDR', 'PUBLISHED', ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    consolRunId,
    tenantId,
    groupId,
    consolSummary.totalCashBeforeElim,
    consolSummary.totalEliminationAmount,
    consolSummary.consolidatedCash,
    consolSummary.intercompanyVariance,
    JSON.stringify({ companyTotals: companyCashTotals, ...consolSummary }),
    actorId,
    actorId,
    nowIso
  );
  for (const elim of consolSummary.eliminations) {
    db.prepare(
      `INSERT INTO elimination_entries (id, consolidation_run_id, tenant_id, intercompany_tx_id, description, currency_code, elimination_amount_decimal, debit_account, credit_account, created_by)
       VALUES (?, ?, ?, ?, ?, 'IDR', ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      consolRunId,
      tenantId,
      elim.intercompanyTxId,
      elim.description,
      elim.eliminationAmountDecimal,
      elim.debitAccount,
      elim.creditAccount,
      actorId
    );
  }

  recordAuditLog(db, {
    tenantId,
    companyId: null,
    actorId,
    actorEmail,
    action: 'SEED_FULL_DEMO_SIMULATION',
    entity: 'tenant',
    entityId: tenantId,
    after: {
      group: 'PT Nusantara Holding Tbk [DEMO]',
      companies: [compMfgId, compSaasId, compTrdId],
      formulaCount,
      ewsCreated: ewsResult.createdCount,
    },
    correlationId,
  });

  return {
    tenantId,
    groupId,
    companyIds: [compMfgId, compSaasId, compTrdId],
    summary: {
      companies: 3,
      bankAccounts: 6,
      transactions: txRows.length + 2,
      budgets: budgetRows.length,
      financialStatements: 4,
      scenarios: scenarioSpecs.length,
      stressTests: 3,
      macroItems: macroItemsSeed.length,
      commodityExposures: commodityExpSeed.length,
      sensitivities: 4,
      covenants: 4,
      risks: 5,
      ewsAlerts: ewsResult.alerts.length,
      approvals: approvalSpecs.length,
      consolidationRuns: 1,
      formulaCount,
    },
  };
}

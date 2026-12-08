import crypto from 'crypto';
import Decimal from 'decimal.js';
import { Router } from 'express';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { encryptAccountNumber, maskAccountNumber } from '../config/env';
import { recordAuditLog } from '../db/database';
import {
  AuthedRequest,
  checkTenantCompanyPermission,
  getAccessibleCompanyIds,
  requireAuth,
} from '../security/auth';
import { BatchImportDomain, BatchRowError } from '../../types/dataInput';
import { ModuleCode } from '../../types/ctms';

const CORE_CURRENCIES = ['IDR', 'USD', 'SGD', 'EUR', 'JPY', 'AUD'] as const;
const EXTENDED_CURRENCIES = ['IDR', 'USD', 'SGD', 'EUR', 'JPY', 'CNY', 'AUD', 'GBP'] as const;
const MAX_BATCH_ROWS = 500;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PERIOD_RE = /^\d{4}-\d{2}$/;

const BATCH_DOMAINS = [
  'branches',
  'departments',
  'bank_accounts',
  'cash_transactions',
  'treasury_instruments',
  'ar_ap_items',
  'budgets',
  'exchange_rates',
] as const;

const RECORD_DOMAINS = [
  'companies',
  'branches',
  'departments',
  'bank_accounts',
  'cash_transactions',
  'treasury_instruments',
  'ar_ap_items',
  'budgets',
  'statement_inputs',
  'exchange_rates',
] as const;

const DIRECT_LINE_TYPES = [
  'CUSTOMER_COLLECTION',
  'SUPPLIER_PAYMENT',
  'PAYROLL',
  'TAX_PAYMENT',
  'OPERATING_EXPENSE',
  'CAPEX',
  'DEBT_SERVICE',
  'INTEREST_INCOME',
  'INTEREST_EXPENSE',
  'OTHER_CASH',
] as const;

function parseDecimalSafe(raw: unknown): Decimal | null {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (!s) return null;
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  try {
    const d = new Decimal(s);
    if (!d.isFinite()) return null;
    return d;
  } catch {
    return null;
  }
}

function isValidIsoDate(val: string): boolean {
  if (!DATE_RE.test(val)) return false;
  const parsed = new Date(`${val}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === val;
}

function escapeCsvCell(val: unknown): string {
  let str = val === null || val === undefined ? '' : String(val);
  // Neutralize spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function summarizeAuditRow(action: string, entity: string, afterJson: string | null): string {
  if (!afterJson) return `${action} (${entity})`;
  try {
    const obj = JSON.parse(afterJson) as Record<string, unknown>;
    if (action.startsWith('BATCH_IMPORT_')) {
      const count = obj.insertedCount ?? 0;
      const skipped = obj.duplicateSkipped ?? 0;
      return `Impor massal ${count} baris${Number(skipped) > 0 ? ` (${skipped} duplikat dilewati)` : ''}`;
    }
    const label =
      obj.transactionNumber ||
      obj.invoiceNumber ||
      obj.accountName ||
      obj.categoryName ||
      obj.name ||
      obj.periodCode ||
      (obj.fromCurrency && obj.toCurrency ? `${obj.fromCurrency}/${obj.toCurrency} = ${obj.rate}` : '');
    const amount =
      obj.amountDecimal || obj.balanceDecimal || obj.principalDecimal || obj.budgetDecimal || '';
    const currency = obj.currencyCode || obj.baseCurrency || '';
    const parts = [label ? String(label) : entity];
    if (amount) parts.push(`${currency ? `${currency} ` : ''}${amount}`);
    return parts.join(' · ').slice(0, 140);
  } catch {
    return `${action} (${entity})`;
  }
}

const DOMAIN_MODULE_MAP: Record<BatchImportDomain, ModuleCode> = {
  branches: 'organization',
  departments: 'organization',
  bank_accounts: 'cash',
  cash_transactions: 'cash',
  treasury_instruments: 'treasury',
  ar_ap_items: 'working_capital',
  budgets: 'planning',
  exchange_rates: 'organization',
};

const TEMPLATE_CONFIG: Record<
  BatchImportDomain,
  { filename: string; headers: string[]; sampleRows: (ctx: { bankName: string; period: string; today: string }) => string[][] }
> = {
  cash_transactions: {
    filename: 'template_transaksi_kas_ctms.csv',
    headers: [
      'transactionDate',
      'bankAccountName',
      'direction',
      'category',
      'directLineType',
      'description',
      'counterparty',
      'currencyCode',
      'amountDecimal',
      'referenceNumber',
      'isIntercompany',
    ],
    sampleRows: ({ bankName, today }) => [
      [
        today,
        bankName,
        'INFLOW',
        'OPERATING',
        'CUSTOMER_COLLECTION',
        'Pelunasan invoice penjualan korporasi batch A',
        'PT Mitra Distribusi Nusantara',
        'IDR',
        '250000000.00',
        'INV-2026-1001',
        'false',
      ],
      [
        today,
        bankName,
        'OUTFLOW',
        'OPERATING',
        'SUPPLIER_PAYMENT',
        'Pembayaran bahan baku industri periode berjalan',
        'PT Sumber Material Utama',
        'IDR',
        '118500000.00',
        'PO-2026-4412',
        'false',
      ],
    ],
  },
  bank_accounts: {
    filename: 'template_rekening_bank_ctms.csv',
    headers: [
      'accountName',
      'bankName',
      'accountHolder',
      'accountNumber',
      'accountType',
      'currencyCode',
      'balanceDecimal',
      'restrictedDecimal',
      'minimumOperatingDecimal',
      'openingBalanceDate',
      'description',
    ],
    sampleRows: ({ today }) => [
      [
        'Giro Operasional Utama IDR',
        'Bank Mandiri',
        'PT Nusantara Holding Tbk',
        '1240009812345',
        'OPERATING',
        'IDR',
        '3500000000.00',
        '0.00',
        '500000000.00',
        today,
        'Rekening operasional harian kantor pusat',
      ],
      [
        'Treasury Pool USD',
        'Bank BCA',
        'PT Nusantara Holding Tbk',
        '008812349901',
        'TREASURY_POOL',
        'USD',
        '185000.00',
        '25000.00',
        '50000.00',
        today,
        'Rekening pooling likuiditas valas USD',
      ],
    ],
  },
  treasury_instruments: {
    filename: 'template_instrumen_treasury_ctms.csv',
    headers: [
      'instrumentType',
      'name',
      'counterpartyBank',
      'currencyCode',
      'principalDecimal',
      'outstandingDecimal',
      'annualInterestRatePct',
      'dayCountBasis',
      'startDate',
      'maturityDate',
      'covenantMinDscr',
    ],
    sampleRows: () => [
      [
        'DEPOSIT',
        'Deposito Berjangka 3 Bulan Mandiri',
        'Bank Mandiri',
        'IDR',
        '2000000000.00',
        '2000000000.00',
        '5.75',
        '365',
        '2026-11-01',
        '2027-02-01',
        '',
      ],
      [
        'LOAN',
        'Fasilitas Kredit Modal Kerja Q4',
        'Bank BNI',
        'IDR',
        '5000000000.00',
        '4250000000.00',
        '8.90',
        '360',
        '2026-06-01',
        '2028-06-01',
        '1.25',
      ],
    ],
  },
  ar_ap_items: {
    filename: 'template_faktur_ar_ap_ctms.csv',
    headers: [
      'ledgerType',
      'counterpartyName',
      'invoiceNumber',
      'issueDate',
      'dueDate',
      'currencyCode',
      'amountDecimal',
      'paidDecimal',
      'creditRiskRating',
      'status',
    ],
    sampleRows: ({ today }) => [
      [
        'AR',
        'PT Mega Retail Indonesia',
        'AR-2026-8801',
        today,
        '2027-01-05',
        'IDR',
        '420000000.00',
        '0.00',
        'LOW',
        'OPEN',
      ],
      [
        'AP',
        'PT Logistik Pelabuhan Prima',
        'AP-2026-3104',
        today,
        '2026-12-28',
        'IDR',
        '145000000.00',
        '45000000.00',
        'MEDIUM',
        'PARTIAL',
      ],
    ],
  },
  budgets: {
    filename: 'template_anggaran_budget_ctms.csv',
    headers: [
      'periodCode',
      'categoryName',
      'accountNature',
      'currencyCode',
      'budgetDecimal',
      'actualDecimal',
    ],
    sampleRows: ({ period }) => [
      [period, 'Pendapatan Penjualan Domestik', 'REVENUE', 'IDR', '4800000000.00', '4620000000.00'],
      [period, 'Beban Operasional & Logistik', 'EXPENSE', 'IDR', '1450000000.00', '1390000000.00'],
      [period, 'Investasi Mesin & Otomasi', 'CAPEX', 'IDR', '650000000.00', '520000000.00'],
    ],
  },
  exchange_rates: {
    filename: 'template_kurs_valas_ctms.csv',
    headers: ['fromCurrency', 'toCurrency', 'rate', 'effectiveDate', 'source'],
    sampleRows: ({ today }) => [
      ['USD', 'IDR', '15925.00', today, 'Bank Indonesia JISDOR'],
      ['SGD', 'IDR', '11890.50', today, 'Bank Indonesia JISDOR'],
      ['EUR', 'IDR', '17210.00', today, 'Bank Indonesia JISDOR'],
    ],
  },
  branches: {
    filename: 'template_cabang_ctms.csv',
    headers: ['code', 'name', 'city'],
    sampleRows: () => [
      ['JKT-HQ', 'Kantor Pusat Jakarta', 'Jakarta Selatan'],
      ['SBY-OPS', 'Cabang Operasional Surabaya', 'Surabaya'],
    ],
  },
  departments: {
    filename: 'template_departemen_ctms.csv',
    headers: ['costCenterCode', 'name', 'profitCenterCode', 'branchCode'],
    sampleRows: () => [
      ['CC-TREAS', 'Corporate Treasury & Cash', 'PC-HQ', 'JKT-HQ'],
      ['CC-OPS01', 'Operasional & Supply Chain', 'PC-OPS', 'SBY-OPS'],
    ],
  },
};

function resolveCompanyScope(
  db: DatabaseSync,
  req: AuthedRequest,
  tenantId: string,
  companyIdParam: string | null,
  moduleCode: ModuleCode = 'cash'
): { companyIds: string[]; tenantAllowed: boolean } {
  const user = req.user!;
  const hasTenantMembership =
    user.isSuperAdmin || user.memberships.some((m) => m.tenantId === tenantId);
  if (!hasTenantMembership) {
    return { companyIds: [], tenantAllowed: false };
  }

  let accessible = getAccessibleCompanyIds(db, user, tenantId, moduleCode, 'view');
  if (accessible.length === 0) {
    accessible = getAccessibleCompanyIds(db, user, tenantId, 'organization', 'view');
  }
  if (companyIdParam) {
    return {
      companyIds: accessible.includes(companyIdParam) ? [companyIdParam] : [],
      tenantAllowed: true,
    };
  }
  return { companyIds: accessible, tenantAllowed: true };
}

export function createDataInputRoutes(db: DatabaseSync): Router {
  const router = Router();
  router.use('/data-input', requireAuth(db));

  // 1. Summary & Dropdown Metadata for Enterprise Data Input Hub
  router.get('/data-input/summary', (req: AuthedRequest, res) => {
    const querySchema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().optional(),
    });
    const parsed = querySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Parameter tenantId wajib diisi.' });
      return;
    }

    const { tenantId } = parsed.data;
    const requestedCompanyId = parsed.data.companyId?.trim() || null;
    const { companyIds, tenantAllowed } = resolveCompanyScope(db, req, tenantId, requestedCompanyId);
    if (!tenantAllowed) {
      res.status(403).json({ code: 'TENANT_ACCESS_DENIED', error: 'Akses tenant ditolak.' });
      return;
    }

    const countByCompanies = (table: string): number => {
      if (companyIds.length === 0) return 0;
      const ph = companyIds.map(() => '?').join(',');
      const row = db
        .prepare(`SELECT COUNT(*) as cnt FROM ${table} WHERE tenant_id = ? AND company_id IN (${ph})`)
        .get(tenantId, ...companyIds) as { cnt: number };
      return Number(row?.cnt ?? 0);
    };

    const allCompaniesCount = (
      db
        .prepare(`SELECT COUNT(*) as cnt FROM companies WHERE tenant_id = ?`)
        .get(tenantId) as { cnt: number }
    ).cnt;

    const fxCount = (
      db
        .prepare(`SELECT COUNT(*) as cnt FROM exchange_rates WHERE tenant_id = ?`)
        .get(tenantId) as { cnt: number }
    ).cnt;

    const ph = companyIds.map(() => '?').join(',');

    const branches =
      companyIds.length > 0
        ? (db
            .prepare(
              `SELECT id, company_id as companyId, name, code, city
               FROM branches
               WHERE tenant_id = ? AND company_id IN (${ph})
               ORDER BY code ASC, name ASC`
            )
            .all(tenantId, ...companyIds) as Array<{
            id: string;
            companyId: string;
            name: string;
            code: string;
            city: string;
          }>)
        : [];

    const departments =
      companyIds.length > 0
        ? (db
            .prepare(
              `SELECT id, company_id as companyId, branch_id as branchId, name,
                      cost_center_code as costCenterCode, profit_center_code as profitCenterCode
               FROM departments
               WHERE tenant_id = ? AND company_id IN (${ph})
               ORDER BY cost_center_code ASC, name ASC`
            )
            .all(tenantId, ...companyIds) as Array<{
            id: string;
            companyId: string;
            branchId: string | null;
            name: string;
            costCenterCode: string;
            profitCenterCode: string | null;
          }>)
        : [];

    let coaAccounts: Array<{ id: string; code: string; name: string; accountType: string }> = [];
    try {
      coaAccounts = db
        .prepare(
          `SELECT id, code, name, account_type as accountType
           FROM chart_of_accounts
           WHERE tenant_id = ? AND is_active = 1 AND is_header = 0
           ORDER BY code ASC
           LIMIT 250`
        )
        .all(tenantId) as Array<{ id: string; code: string; name: string; accountType: string }>;
    } catch {
      coaAccounts = [];
    }

    const lockedPeriods =
      companyIds.length > 0
        ? (db
            .prepare(
              `SELECT company_id as companyId, period_code as periodCode
               FROM fiscal_periods
               WHERE tenant_id = ? AND company_id IN (${ph}) AND status = 'LOCKED'
               ORDER BY period_code DESC`
            )
            .all(tenantId, ...companyIds) as Array<{ companyId: string; periodCode: string }>)
        : [];

    const statementInputs =
      companyIds.length > 0
        ? (db
            .prepare(
              `SELECT id, company_id as companyId, period_code as periodCode, currency_code as currencyCode,
                      revenue, cogs, opex, depreciation, amortization,
                      interest_expense as interestExpense, tax_expense as taxExpense,
                      net_income as netIncome, non_cash_expenses as nonCashExpenses,
                      non_cash_gains as nonCashGains,
                      change_in_operating_working_capital as changeInOperatingWorkingCapital,
                      current_assets as currentAssets, inventory, prepaid_expenses as prepaidExpenses,
                      trade_receivables as tradeReceivables, trade_payables as tradePayables,
                      current_liabilities as currentLiabilities, total_debt as totalDebt,
                      total_equity as totalEquity, capex, period_days as periodDays,
                      updated_at as updatedAt
               FROM financial_statement_inputs
               WHERE tenant_id = ? AND company_id IN (${ph})
               ORDER BY period_code DESC, updated_at DESC
               LIMIT 40`
            )
            .all(tenantId, ...companyIds) as Array<Record<string, unknown>>)
        : [];

    const rawLogs = db
      .prepare(
        `SELECT id, company_id, actor_email, action, entity, entity_id, after_json, correlation_id, created_at
         FROM audit_logs
         WHERE tenant_id = ?
           AND (
             action LIKE 'CREATE_%'
             OR action LIKE 'UPSERT_%'
             OR action LIKE 'BATCH_IMPORT_%'
           )
         ORDER BY created_at DESC
         LIMIT 35`
      )
      .all(tenantId) as Array<{
      id: string;
      company_id: string | null;
      actor_email: string;
      action: string;
      entity: string;
      entity_id: string;
      after_json: string | null;
      correlation_id: string;
      created_at: string;
    }>;

    const recentLogs = rawLogs
      .filter((r) => !requestedCompanyId || !r.company_id || r.company_id === requestedCompanyId)
      .slice(0, 25)
      .map((r) => ({
        id: r.id,
        companyId: r.company_id,
        actorEmail: r.actor_email,
        action: r.action,
        entity: r.entity,
        entityId: r.entity_id,
        summary: summarizeAuditRow(r.action, r.entity, r.after_json),
        correlationId: r.correlation_id || '',
        createdAt: r.created_at,
      }));

    res.json({
      tenantId,
      companyId: requestedCompanyId,
      counts: {
        companies: requestedCompanyId ? companyIds.length : Number(allCompaniesCount ?? 0),
        branches: countByCompanies('branches'),
        departments: countByCompanies('departments'),
        bank_accounts: countByCompanies('bank_accounts'),
        cash_transactions: countByCompanies('cash_transactions'),
        treasury_instruments: countByCompanies('treasury_instruments'),
        ar_ap_items: countByCompanies('ar_ap_items'),
        budgets: countByCompanies('budgets'),
        statement_inputs: countByCompanies('financial_statement_inputs'),
        exchange_rates: Number(fxCount ?? 0),
      },
      branches,
      departments,
      coaAccounts,
      lockedPeriods,
      statementInputs,
      recentLogs,
    });
  });

  // 2. Searchable Latest Records per Domain
  router.get('/data-input/records/:domain', (req: AuthedRequest, res) => {
    const paramSchema = z.object({ domain: z.enum(RECORD_DOMAINS) });
    const querySchema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().optional(),
      q: z.string().max(120).optional(),
      limit: z.coerce.number().int().min(1).max(200).optional(),
    });
    const pParsed = paramSchema.safeParse(req.params);
    const qParsed = querySchema.safeParse(req.query);
    if (!pParsed.success || !qParsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Domain atau parameter query tidak valid.' });
      return;
    }

    const { domain } = pParsed.data;
    const { tenantId, q } = qParsed.data;
    const limit = qParsed.data.limit ?? 50;
    const requestedCompanyId = qParsed.data.companyId?.trim() || null;
    const searchLike = q?.trim() ? `%${q.trim().toLowerCase()}%` : null;

    const { companyIds, tenantAllowed } = resolveCompanyScope(db, req, tenantId, requestedCompanyId);
    if (!tenantAllowed) {
      res.status(403).json({ code: 'TENANT_ACCESS_DENIED', error: 'Akses tenant ditolak.' });
      return;
    }

    if (domain === 'exchange_rates') {
      const rows = searchLike
        ? db
            .prepare(
              `SELECT id, from_currency as fromCurrency, to_currency as toCurrency, rate,
                      effective_date as effectiveDate, source, created_at as createdAt
               FROM exchange_rates
               WHERE tenant_id = ?
                 AND (LOWER(from_currency) LIKE ? OR LOWER(to_currency) LIKE ? OR LOWER(source) LIKE ? OR effective_date LIKE ?)
               ORDER BY effective_date DESC, created_at DESC
               LIMIT ?`
            )
            .all(tenantId, searchLike, searchLike, searchLike, searchLike, limit)
        : db
            .prepare(
              `SELECT id, from_currency as fromCurrency, to_currency as toCurrency, rate,
                      effective_date as effectiveDate, source, created_at as createdAt
               FROM exchange_rates
               WHERE tenant_id = ?
               ORDER BY effective_date DESC, created_at DESC
               LIMIT ?`
            )
            .all(tenantId, limit);
      res.json({ domain, total: rows.length, rows });
      return;
    }

    if (companyIds.length === 0) {
      res.json({ domain, total: 0, rows: [] });
      return;
    }

    const ph = companyIds.map(() => '?').join(',');
    let rows: unknown[] = [];

    switch (domain) {
      case 'companies':
        rows = db
          .prepare(
            `SELECT c.id, c.code, c.name, c.legal_entity_name as legalEntityName, c.tax_id as taxId,
                    c.industry_code as industryCode, c.base_currency as baseCurrency, c.created_at as createdAt
             FROM companies c
             WHERE c.tenant_id = ? AND c.id IN (${ph})
               ${searchLike ? 'AND (LOWER(c.code) LIKE ? OR LOWER(c.name) LIKE ? OR LOWER(c.industry_code) LIKE ?)' : ''}
             ORDER BY c.created_at DESC
             LIMIT ?`
          )
          .all(tenantId, ...companyIds, ...(searchLike ? [searchLike, searchLike, searchLike] : []), limit);
        break;

      case 'branches':
        rows = db
          .prepare(
            `SELECT b.id, b.company_id as companyId, c.code as companyCode, b.code, b.name, b.city, b.created_at as createdAt
             FROM branches b
             JOIN companies c ON c.id = b.company_id
             WHERE b.tenant_id = ? AND b.company_id IN (${ph})
               ${searchLike ? 'AND (LOWER(b.code) LIKE ? OR LOWER(b.name) LIKE ? OR LOWER(b.city) LIKE ?)' : ''}
             ORDER BY b.created_at DESC
             LIMIT ?`
          )
          .all(tenantId, ...companyIds, ...(searchLike ? [searchLike, searchLike, searchLike] : []), limit);
        break;

      case 'departments':
        rows = db
          .prepare(
            `SELECT d.id, d.company_id as companyId, c.code as companyCode, d.cost_center_code as costCenterCode,
                    d.name, d.profit_center_code as profitCenterCode, d.created_at as createdAt
             FROM departments d
             JOIN companies c ON c.id = d.company_id
             WHERE d.tenant_id = ? AND d.company_id IN (${ph})
               ${searchLike ? 'AND (LOWER(d.cost_center_code) LIKE ? OR LOWER(d.name) LIKE ?)' : ''}
             ORDER BY d.created_at DESC
             LIMIT ?`
          )
          .all(tenantId, ...companyIds, ...(searchLike ? [searchLike, searchLike] : []), limit);
        break;

      case 'bank_accounts':
        rows = db
          .prepare(
            `SELECT ba.id, ba.company_id as companyId, c.code as companyCode, ba.account_name as accountName,
                    ba.bank_name as bankName, COALESCE(ba.account_number_masked, ba.account_number) as accountNumberMasked,
                    ba.account_type as accountType, ba.currency_code as currencyCode,
                    ba.balance_decimal as balanceDecimal, ba.restricted_decimal as restrictedDecimal,
                    ba.minimum_operating_decimal as minimumOperatingDecimal, COALESCE(ba.status, 'ACTIVE') as status,
                    ba.created_at as createdAt
             FROM bank_accounts ba
             JOIN companies c ON c.id = ba.company_id
             WHERE ba.tenant_id = ? AND ba.company_id IN (${ph})
               ${searchLike ? 'AND (LOWER(ba.account_name) LIKE ? OR LOWER(ba.bank_name) LIKE ? OR LOWER(ba.currency_code) LIKE ?)' : ''}
             ORDER BY ba.created_at DESC
             LIMIT ?`
          )
          .all(tenantId, ...companyIds, ...(searchLike ? [searchLike, searchLike, searchLike] : []), limit);
        break;

      case 'cash_transactions':
        rows = db
          .prepare(
            `SELECT ct.id, ct.company_id as companyId, c.code as companyCode, ct.transaction_number as transactionNumber,
                    ct.transaction_date as transactionDate, ba.account_name as bankAccountName,
                    ct.direction, ct.category, ct.direct_line_type as directLineType,
                    ct.description, ct.counterparty, ct.reference_number as referenceNumber,
                    ct.currency_code as currencyCode, ct.amount_decimal as amountDecimal,
                    ct.status, ct.created_at as createdAt
             FROM cash_transactions ct
             JOIN companies c ON c.id = ct.company_id
             LEFT JOIN bank_accounts ba ON ba.id = ct.bank_account_id
             WHERE ct.tenant_id = ? AND ct.company_id IN (${ph})
               ${searchLike ? 'AND (LOWER(ct.description) LIKE ? OR LOWER(ct.counterparty) LIKE ? OR LOWER(COALESCE(ct.reference_number, \'\')) LIKE ? OR LOWER(COALESCE(ct.transaction_number, \'\')) LIKE ?)' : ''}
             ORDER BY ct.transaction_date DESC, ct.created_at DESC
             LIMIT ?`
          )
          .all(
            tenantId,
            ...companyIds,
            ...(searchLike ? [searchLike, searchLike, searchLike, searchLike] : []),
            limit
          );
        break;

      case 'treasury_instruments':
        rows = db
          .prepare(
            `SELECT ti.id, ti.company_id as companyId, c.code as companyCode, ti.instrument_type as instrumentType,
                    ti.name, ti.counterparty_bank as counterpartyBank, ti.currency_code as currencyCode,
                    ti.principal_decimal as principalDecimal, ti.outstanding_decimal as outstandingDecimal,
                    ti.annual_interest_rate_pct as annualInterestRatePct, ti.start_date as startDate,
                    ti.maturity_date as maturityDate, ti.status, ti.created_at as createdAt
             FROM treasury_instruments ti
             JOIN companies c ON c.id = ti.company_id
             WHERE ti.tenant_id = ? AND ti.company_id IN (${ph})
               ${searchLike ? 'AND (LOWER(ti.name) LIKE ? OR LOWER(ti.counterparty_bank) LIKE ? OR LOWER(ti.instrument_type) LIKE ?)' : ''}
             ORDER BY ti.created_at DESC
             LIMIT ?`
          )
          .all(tenantId, ...companyIds, ...(searchLike ? [searchLike, searchLike, searchLike] : []), limit);
        break;

      case 'ar_ap_items':
        rows = db
          .prepare(
            `SELECT a.id, a.company_id as companyId, c.code as companyCode, a.ledger_type as ledgerType,
                    a.invoice_number as invoiceNumber, a.counterparty_name as counterpartyName,
                    a.issue_date as issueDate, a.due_date as dueDate, a.currency_code as currencyCode,
                    a.amount_decimal as amountDecimal, a.paid_decimal as paidDecimal,
                    a.credit_risk_rating as creditRiskRating, a.status, a.created_at as createdAt
             FROM ar_ap_items a
             JOIN companies c ON c.id = a.company_id
             WHERE a.tenant_id = ? AND a.company_id IN (${ph})
               ${searchLike ? 'AND (LOWER(a.invoice_number) LIKE ? OR LOWER(a.counterparty_name) LIKE ? OR LOWER(a.ledger_type) LIKE ?)' : ''}
             ORDER BY a.due_date ASC, a.created_at DESC
             LIMIT ?`
          )
          .all(tenantId, ...companyIds, ...(searchLike ? [searchLike, searchLike, searchLike] : []), limit);
        break;

      case 'budgets':
        rows = db
          .prepare(
            `SELECT b.id, b.company_id as companyId, c.code as companyCode, b.period_code as periodCode,
                    b.category_name as categoryName, b.account_nature as accountNature,
                    b.currency_code as currencyCode, b.budget_decimal as budgetDecimal,
                    b.actual_decimal as actualDecimal, b.created_at as createdAt
             FROM budgets b
             JOIN companies c ON c.id = b.company_id
             WHERE b.tenant_id = ? AND b.company_id IN (${ph})
               ${searchLike ? 'AND (LOWER(b.category_name) LIKE ? OR LOWER(b.period_code) LIKE ? OR LOWER(b.account_nature) LIKE ?)' : ''}
             ORDER BY b.period_code DESC, b.created_at DESC
             LIMIT ?`
          )
          .all(tenantId, ...companyIds, ...(searchLike ? [searchLike, searchLike, searchLike] : []), limit);
        break;

      case 'statement_inputs':
        rows = db
          .prepare(
            `SELECT f.id, f.company_id as companyId, c.code as companyCode, f.period_code as periodCode,
                    f.currency_code as currencyCode, f.revenue, f.cogs, f.opex, f.net_income as netIncome,
                    f.current_assets as currentAssets, f.current_liabilities as currentLiabilities,
                    f.total_debt as totalDebt, f.total_equity as totalEquity, f.capex,
                    f.updated_at as updatedAt
             FROM financial_statement_inputs f
             JOIN companies c ON c.id = f.company_id
             WHERE f.tenant_id = ? AND f.company_id IN (${ph})
               ${searchLike ? 'AND (LOWER(f.period_code) LIKE ? OR LOWER(c.code) LIKE ?)' : ''}
             ORDER BY f.period_code DESC, f.updated_at DESC
             LIMIT ?`
          )
          .all(tenantId, ...companyIds, ...(searchLike ? [searchLike, searchLike] : []), limit);
        break;
    }

    res.json({ domain, total: rows.length, rows });
  });

  // 3. Download Clean CSV Template (formula-injection safe)
  router.get('/data-input/template/:domain', (req: AuthedRequest, res) => {
    const paramSchema = z.object({ domain: z.enum(BATCH_DOMAINS) });
    const parsed = paramSchema.safeParse(req.params);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Template domain tidak dikenal.' });
      return;
    }

    const domain = parsed.data.domain;
    const tenantId = typeof req.query.tenantId === 'string' ? req.query.tenantId.trim() : '';
    const companyId = typeof req.query.companyId === 'string' ? req.query.companyId.trim() : '';

    let sampleBankName = 'Giro Operasional Utama IDR';
    if (tenantId) {
      const user = req.user!;
      const allowed = user.isSuperAdmin || user.memberships.some((m) => m.tenantId === tenantId);
      if (allowed) {
        const bankRow = companyId
          ? (db
              .prepare(
                `SELECT account_name FROM bank_accounts WHERE tenant_id = ? AND company_id = ? AND COALESCE(status,'ACTIVE')='ACTIVE' LIMIT 1`
              )
              .get(tenantId, companyId) as { account_name: string } | undefined)
          : (db
              .prepare(
                `SELECT account_name FROM bank_accounts WHERE tenant_id = ? AND COALESCE(status,'ACTIVE')='ACTIVE' LIMIT 1`
              )
              .get(tenantId) as { account_name: string } | undefined);
        if (bankRow?.account_name) sampleBankName = bankRow.account_name;
      }
    }

    const today = new Date().toISOString().slice(0, 10);
    const period = today.slice(0, 7);
    const tpl = TEMPLATE_CONFIG[domain];
    const lines = [
      tpl.headers.map(escapeCsvCell).join(','),
      ...tpl.sampleRows({ bankName: sampleBankName, period, today }).map((row) =>
        row.map(escapeCsvCell).join(',')
      ),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${tpl.filename}"`);
    res.send(`\uFEFF${lines.join('\r\n')}\r\n`);
  });

  // 4. Single Branch Create
  router.post('/data-input/branches', (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      code: z.string().trim().min(2).max(24),
      name: z.string().trim().min(2).max(120),
      city: z.string().trim().max(80).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input cabang tidak valid.', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'organization', 'create')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk menambah cabang pada perusahaan ini.' });
      return;
    }

    const company = db
      .prepare(`SELECT id FROM companies WHERE id = ? AND tenant_id = ?`)
      .get(d.companyId, d.tenantId) as { id: string } | undefined;
    if (!company) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Entitas perusahaan tidak ditemukan.' });
      return;
    }

    const codeUpper = d.code.toUpperCase();
    const dup = db
      .prepare(`SELECT id FROM branches WHERE company_id = ? AND UPPER(code) = ?`)
      .get(d.companyId, codeUpper) as { id: string } | undefined;
    if (dup) {
      res.status(409).json({ code: 'DUPLICATE_RECORD', error: `Kode cabang "${codeUpper}" sudah terdaftar.` });
      return;
    }

    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO branches (id, tenant_id, company_id, code, name, city) VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, d.tenantId, d.companyId, codeUpper, d.name, d.city ?? '');

    recordAuditLog(db, {
      tenantId: d.tenantId,
      companyId: d.companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'CREATE_BRANCH',
      entity: 'branch',
      entityId: id,
      after: { code: codeUpper, name: d.name, city: d.city ?? '' },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.status(201).json({ id, code: codeUpper, name: d.name });
  });

  // 5. Single Department / Cost Center Create
  router.post('/data-input/departments', (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().min(1),
      branchId: z.string().nullable().optional(),
      name: z.string().trim().min(2).max(120),
      costCenterCode: z.string().trim().min(2).max(32),
      profitCenterCode: z.string().trim().max(32).nullable().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Input departemen tidak valid.', details: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    if (!checkTenantCompanyPermission(req.user!, d.tenantId, d.companyId, 'organization', 'create')) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk menambah departemen pada perusahaan ini.' });
      return;
    }

    const company = db
      .prepare(`SELECT id FROM companies WHERE id = ? AND tenant_id = ?`)
      .get(d.companyId, d.tenantId) as { id: string } | undefined;
    if (!company) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Entitas perusahaan tidak ditemukan.' });
      return;
    }

    if (d.branchId) {
      const br = db
        .prepare(`SELECT id FROM branches WHERE id = ? AND company_id = ? AND tenant_id = ?`)
        .get(d.branchId, d.companyId, d.tenantId) as { id: string } | undefined;
      if (!br) {
        res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Cabang yang dipilih tidak ditemukan pada perusahaan target.' });
        return;
      }
    }

    const ccUpper = d.costCenterCode.toUpperCase();
    const dup = db
      .prepare(`SELECT id FROM departments WHERE company_id = ? AND UPPER(cost_center_code) = ?`)
      .get(d.companyId, ccUpper) as { id: string } | undefined;
    if (dup) {
      res.status(409).json({ code: 'DUPLICATE_RECORD', error: `Cost center "${ccUpper}" sudah terdaftar.` });
      return;
    }

    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO departments (id, tenant_id, company_id, branch_id, name, cost_center_code, profit_center_code)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(id, d.tenantId, d.companyId, d.branchId ?? null, d.name, ccUpper, d.profitCenterCode?.trim() || null);

    recordAuditLog(db, {
      tenantId: d.tenantId,
      companyId: d.companyId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'CREATE_DEPARTMENT',
      entity: 'department',
      entityId: id,
      after: { costCenterCode: ccUpper, name: d.name, profitCenterCode: d.profitCenterCode?.trim() || null },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.status(201).json({ id, costCenterCode: ccUpper, name: d.name });
  });

  // 6. Universal Enterprise Batch Validation (Dry-Run) & Atomic Commit
  router.post('/data-input/batch', (req: AuthedRequest, res) => {
    const bodySchema = z.object({
      tenantId: z.string().min(1),
      companyId: z.string().nullable().optional(),
      domain: z.enum(BATCH_DOMAINS),
      dryRun: z.boolean().optional(),
      skipInvalid: z.boolean().optional(),
      autoApproveCash: z.boolean().optional(),
      saveCashAsDraft: z.boolean().optional(),
      rows: z.array(z.record(z.string(), z.unknown())).min(1).max(MAX_BATCH_ROWS),
    });

    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        error: `Payload batch tidak valid (minimal 1, maksimal ${MAX_BATCH_ROWS} baris).`,
        details: parsed.error.flatten(),
      });
      return;
    }

    const { tenantId, domain, rows } = parsed.data;
    const companyId = parsed.data.companyId?.trim() || null;
    const dryRun = Boolean(parsed.data.dryRun);
    const skipInvalid = Boolean(parsed.data.skipInvalid);
    const user = req.user!;

    if (domain !== 'exchange_rates' && !companyId) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Entitas perusahaan target wajib dipilih untuk domain ini.' });
      return;
    }

    // RBAC check
    const mod = DOMAIN_MODULE_MAP[domain];
    const permAction = domain === 'exchange_rates' ? 'update' : 'create';
    const hasPerm =
      domain === 'ar_ap_items'
        ? checkTenantCompanyPermission(user, tenantId, companyId, 'ar', 'create') ||
          checkTenantCompanyPermission(user, tenantId, companyId, 'ap', 'create') ||
          checkTenantCompanyPermission(user, tenantId, companyId, 'working_capital', 'create')
        : checkTenantCompanyPermission(user, tenantId, domain === 'exchange_rates' ? null : companyId, mod, permAction);

    if (!hasPerm) {
      res.status(403).json({
        code: 'FORBIDDEN',
        error: `Akses ditolak untuk menginput data massal pada domain ${domain}.`,
      });
      return;
    }

    if (companyId) {
      const comp = db
        .prepare(`SELECT id FROM companies WHERE id = ? AND tenant_id = ?`)
        .get(companyId, tenantId) as { id: string } | undefined;
      if (!comp) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Perusahaan target tidak ditemukan pada tenant ini.' });
        return;
      }
    }

    const errors: BatchRowError[] = [];
    const validEntries: Array<{ rowIndex: number; data: Record<string, unknown> }> = [];
    let duplicateSkipped = 0;

    // Preload lookup maps for target company
    const bankById = new Map<string, { id: string; name: string; currency: string; balance: string; status: string }>();
    const bankByName = new Map<string, { id: string; name: string; currency: string; balance: string; status: string }>();
    const lockedPeriodSet = new Set<string>();
    const periodIdByCode = new Map<string, string>();
    const branchIdByCode = new Map<string, string>();

    if (companyId) {
      const banks = db
        .prepare(
          `SELECT id, account_name, currency_code, balance_decimal, COALESCE(status, 'ACTIVE') as status
           FROM bank_accounts WHERE tenant_id = ? AND company_id = ?`
        )
        .all(tenantId, companyId) as Array<{
        id: string;
        account_name: string;
        currency_code: string;
        balance_decimal: string;
        status: string;
      }>;
      for (const b of banks) {
        const entry = {
          id: b.id,
          name: b.account_name,
          currency: b.currency_code,
          balance: b.balance_decimal,
          status: b.status,
        };
        bankById.set(b.id, entry);
        bankByName.set(b.account_name.trim().toLowerCase(), entry);
      }

      const periods = db
        .prepare(`SELECT id, period_code, status FROM fiscal_periods WHERE company_id = ?`)
        .all(companyId) as Array<{ id: string; period_code: string; status: string }>;
      for (const p of periods) {
        periodIdByCode.set(p.period_code, p.id);
        if (p.status === 'LOCKED') lockedPeriodSet.add(p.period_code);
      }

      const brs = db
        .prepare(`SELECT id, code FROM branches WHERE tenant_id = ? AND company_id = ?`)
        .all(tenantId, companyId) as Array<{ id: string; code: string }>;
      for (const br of brs) {
        branchIdByCode.set(br.code.trim().toUpperCase(), br.id);
      }
    }

    const seenKeys = new Set<string>();
    const addErr = (rowIndex: number, field: string, message: string) => {
      errors.push({ rowIndex, field, message });
    };

    for (let i = 0; i < rows.length; i++) {
      const rowIndex = i + 1;
      const r = rows[i];
      const str = (key: string): string => String(r[key] ?? '').trim();
      const rowErrorsBefore = errors.length;

      if (domain === 'cash_transactions') {
        const transactionDate = str('transactionDate');
        const bankAccountIdRaw = str('bankAccountId');
        const bankAccountNameRaw = str('bankAccountName');
        const direction = str('direction').toUpperCase();
        const category = (str('category') || 'OPERATING').toUpperCase();
        const directLineType = (str('directLineType') || 'OTHER_CASH').toUpperCase();
        const description = str('description');
        const counterparty = str('counterparty');
        const currencyCode = (str('currencyCode') || 'IDR').toUpperCase();
        const amount = parseDecimalSafe(r.amountDecimal);
        const referenceNumber = str('referenceNumber');
        const isIntercompanyRaw = str('isIntercompany').toLowerCase();
        const isIntercompany = ['true', '1', 'ya', 'yes'].includes(isIntercompanyRaw);

        if (!isValidIsoDate(transactionDate)) {
          addErr(rowIndex, 'transactionDate', 'Tanggal harus berformat YYYY-MM-DD yang valid.');
        } else {
          const pCode = transactionDate.slice(0, 7);
          if (lockedPeriodSet.has(pCode)) {
            addErr(rowIndex, 'transactionDate', `Periode ${pCode} berstatus LOCKED.`);
          }
        }

        const bank =
          (bankAccountIdRaw ? bankById.get(bankAccountIdRaw) : undefined) ||
          (bankAccountNameRaw ? bankByName.get(bankAccountNameRaw.toLowerCase()) : undefined);
        if (!bank) {
          addErr(rowIndex, 'bankAccountName', 'Rekening bank tidak ditemukan pada perusahaan target.');
        } else if (bank.status === 'INACTIVE') {
          addErr(rowIndex, 'bankAccountName', `Rekening "${bank.name}" berstatus INACTIVE.`);
        }

        if (direction !== 'INFLOW' && direction !== 'OUTFLOW') {
          addErr(rowIndex, 'direction', 'Arah harus INFLOW atau OUTFLOW.');
        }
        if (!['OPERATING', 'INVESTING', 'FINANCING'].includes(category)) {
          addErr(rowIndex, 'category', 'Kategori harus OPERATING, INVESTING, atau FINANCING.');
        }
        if (!(DIRECT_LINE_TYPES as readonly string[]).includes(directLineType)) {
          addErr(rowIndex, 'directLineType', `Pos arus kas "${directLineType}" tidak dikenal.`);
        }
        if (description.length < 3) {
          addErr(rowIndex, 'description', 'Deskripsi minimal 3 karakter.');
        }
        if (counterparty.length < 1) {
          addErr(rowIndex, 'counterparty', 'Counterparty / pihak lawan wajib diisi.');
        }
        if (!(EXTENDED_CURRENCIES as readonly string[]).includes(currencyCode)) {
          addErr(rowIndex, 'currencyCode', `Mata uang "${currencyCode}" tidak didukung.`);
        }
        if (!amount || amount.lessThanOrEqualTo(0)) {
          addErr(rowIndex, 'amountDecimal', 'Nominal harus angka positif (> 0).');
        }

        if (errors.length === rowErrorsBefore && bank && amount) {
          const idempKey = referenceNumber
            ? `batch:${companyId}:${transactionDate}:${direction}:${amount.toFixed(2)}:${referenceNumber.toLowerCase()}`
            : null;
          if (idempKey) {
            const existsInDb = db
              .prepare(`SELECT id FROM cash_transactions WHERE company_id = ? AND idempotency_key = ?`)
              .get(companyId!, idempKey) as { id: string } | undefined;
            if (existsInDb || seenKeys.has(idempKey)) {
              duplicateSkipped += 1;
              continue;
            }
            seenKeys.add(idempKey);
          }

          validEntries.push({
            rowIndex,
            data: {
              transactionDate,
              bankAccountId: bank.id,
              bankCurrency: bank.currency,
              periodId: periodIdByCode.get(transactionDate.slice(0, 7)) ?? null,
              direction,
              category,
              directLineType,
              description: description.slice(0, 280),
              counterparty: counterparty.slice(0, 160),
              referenceNumber: referenceNumber ? referenceNumber.slice(0, 80) : null,
              currencyCode,
              amountDecimal: amount.toFixed(2),
              isIntercompany: isIntercompany ? 1 : 0,
              idempotencyKey: idempKey,
            },
          });
        }
      } else if (domain === 'bank_accounts') {
        const accountName = str('accountName');
        const bankName = str('bankName');
        const accountHolder = str('accountHolder');
        const accountNumber = str('accountNumber');
        const accountType = (str('accountType') || 'OPERATING').toUpperCase();
        const currencyCode = (str('currencyCode') || 'IDR').toUpperCase();
        const balance = parseDecimalSafe(r.balanceDecimal ?? '0');
        const restricted = parseDecimalSafe(r.restrictedDecimal ?? '0');
        const minimumOperating = parseDecimalSafe(r.minimumOperatingDecimal ?? '0');
        const openingBalanceDate = str('openingBalanceDate') || new Date().toISOString().slice(0, 10);
        const description = str('description');

        if (accountName.length < 2) addErr(rowIndex, 'accountName', 'Nama rekening minimal 2 karakter.');
        if (bankName.length < 2) addErr(rowIndex, 'bankName', 'Nama bank minimal 2 karakter.');
        if (accountNumber.length < 3) addErr(rowIndex, 'accountNumber', 'Nomor rekening minimal 3 karakter.');
        if (!['OPERATING', 'CASH_ON_HAND', 'ESCROW', 'TREASURY_POOL'].includes(accountType)) {
          addErr(rowIndex, 'accountType', 'Tipe harus OPERATING, CASH_ON_HAND, ESCROW, atau TREASURY_POOL.');
        }
        if (!(CORE_CURRENCIES as readonly string[]).includes(currencyCode)) {
          addErr(rowIndex, 'currencyCode', 'Mata uang rekening harus IDR, USD, SGD, EUR, JPY, atau AUD.');
        }
        if (!balance || balance.lessThan(0)) addErr(rowIndex, 'balanceDecimal', 'Saldo tidak boleh negatif.');
        if (!restricted || restricted.lessThan(0)) addErr(rowIndex, 'restrictedDecimal', 'Saldo terbatas tidak valid.');
        if (!minimumOperating || minimumOperating.lessThan(0)) {
          addErr(rowIndex, 'minimumOperatingDecimal', 'Saldo minimum tidak valid.');
        }
        if (!isValidIsoDate(openingBalanceDate)) {
          addErr(rowIndex, 'openingBalanceDate', 'Tanggal saldo awal harus YYYY-MM-DD.');
        }

        if (errors.length === rowErrorsBefore && balance && restricted && minimumOperating) {
          validEntries.push({
            rowIndex,
            data: {
              accountName: accountName.slice(0, 140),
              bankName: bankName.slice(0, 120),
              accountHolder: accountHolder.slice(0, 120),
              accountNumber: accountNumber.slice(0, 64),
              accountType,
              currencyCode,
              balanceDecimal: balance.toFixed(2),
              restrictedDecimal: restricted.toFixed(2),
              minimumOperatingDecimal: minimumOperating.toFixed(2),
              openingBalanceDate,
              description: description.slice(0, 240),
            },
          });
        }
      } else if (domain === 'treasury_instruments') {
        const instrumentType = str('instrumentType').toUpperCase();
        const name = str('name');
        const counterpartyBank = str('counterpartyBank');
        const currencyCode = (str('currencyCode') || 'IDR').toUpperCase();
        const principal = parseDecimalSafe(r.principalDecimal);
        const outstanding = parseDecimalSafe(r.outstandingDecimal ?? r.principalDecimal);
        const interestRate = parseDecimalSafe(r.annualInterestRatePct);
        const dayCount = Number(str('dayCountBasis') || '365');
        const startDate = str('startDate');
        const maturityDate = str('maturityDate');
        const dscrRaw = str('covenantMinDscr');
        const dscr = dscrRaw ? parseDecimalSafe(dscrRaw) : null;

        if (!['DEPOSIT', 'INVESTMENT', 'LOAN', 'CREDIT_FACILITY'].includes(instrumentType)) {
          addErr(rowIndex, 'instrumentType', 'Tipe harus DEPOSIT, INVESTMENT, LOAN, atau CREDIT_FACILITY.');
        }
        if (name.length < 2) addErr(rowIndex, 'name', 'Nama instrumen minimal 2 karakter.');
        if (counterpartyBank.length < 2) addErr(rowIndex, 'counterpartyBank', 'Bank mitra minimal 2 karakter.');
        if (!(CORE_CURRENCIES as readonly string[]).includes(currencyCode)) {
          addErr(rowIndex, 'currencyCode', 'Mata uang harus IDR, USD, SGD, EUR, JPY, atau AUD.');
        }
        if (!principal || principal.lessThanOrEqualTo(0)) {
          addErr(rowIndex, 'principalDecimal', 'Pokok (principal) harus > 0.');
        }
        if (!outstanding || outstanding.lessThan(0)) {
          addErr(rowIndex, 'outstandingDecimal', 'Outstanding tidak boleh negatif.');
        }
        if (!interestRate || interestRate.lessThan(0) || interestRate.greaterThan(100)) {
          addErr(rowIndex, 'annualInterestRatePct', 'Bunga tahunan harus 0–100%.');
        }
        if (dayCount !== 360 && dayCount !== 365) {
          addErr(rowIndex, 'dayCountBasis', 'Day count basis harus 360 atau 365.');
        }
        if (!isValidIsoDate(startDate)) addErr(rowIndex, 'startDate', 'Tanggal mulai harus YYYY-MM-DD.');
        if (!isValidIsoDate(maturityDate)) addErr(rowIndex, 'maturityDate', 'Jatuh tempo harus YYYY-MM-DD.');
        if (isValidIsoDate(startDate) && isValidIsoDate(maturityDate) && maturityDate < startDate) {
          addErr(rowIndex, 'maturityDate', 'Jatuh tempo tidak boleh sebelum tanggal mulai.');
        }
        if (dscrRaw && (!dscr || dscr.lessThan(0))) {
          addErr(rowIndex, 'covenantMinDscr', 'Covenant DSCR harus angka >= 0.');
        }

        if (errors.length === rowErrorsBefore && principal && outstanding && interestRate) {
          validEntries.push({
            rowIndex,
            data: {
              instrumentType,
              name: name.slice(0, 160),
              counterpartyBank: counterpartyBank.slice(0, 120),
              currencyCode,
              principalDecimal: principal.toFixed(2),
              outstandingDecimal: outstanding.toFixed(2),
              annualInterestRatePct: interestRate.toFixed(4),
              dayCountBasis: dayCount,
              startDate,
              maturityDate,
              covenantMinDscr: dscr ? dscr.toFixed(2) : null,
            },
          });
        }
      } else if (domain === 'ar_ap_items') {
        const ledgerType = str('ledgerType').toUpperCase();
        const counterpartyName = str('counterpartyName');
        const invoiceNumber = str('invoiceNumber');
        const issueDate = str('issueDate');
        const dueDate = str('dueDate');
        const currencyCode = (str('currencyCode') || 'IDR').toUpperCase();
        const amount = parseDecimalSafe(r.amountDecimal);
        const paid = parseDecimalSafe(r.paidDecimal ?? '0');
        const creditRiskRating = (str('creditRiskRating') || 'LOW').toUpperCase();
        const status = (str('status') || 'OPEN').toUpperCase();

        if (ledgerType !== 'AR' && ledgerType !== 'AP') {
          addErr(rowIndex, 'ledgerType', 'Tipe buku harus AR atau AP.');
        } else {
          const itemMod: ModuleCode = ledgerType === 'AR' ? 'ar' : 'ap';
          if (!checkTenantCompanyPermission(user, tenantId, companyId, itemMod, 'create')) {
            addErr(rowIndex, 'ledgerType', `Anda tidak memiliki izin tambah faktur ${ledgerType}.`);
          }
        }
        if (counterpartyName.length < 2) addErr(rowIndex, 'counterpartyName', 'Nama pelanggan/pemasok minimal 2 karakter.');
        if (invoiceNumber.length < 2) addErr(rowIndex, 'invoiceNumber', 'Nomor faktur minimal 2 karakter.');
        if (!isValidIsoDate(issueDate)) addErr(rowIndex, 'issueDate', 'Tanggal faktur harus YYYY-MM-DD.');
        if (!isValidIsoDate(dueDate)) addErr(rowIndex, 'dueDate', 'Jatuh tempo harus YYYY-MM-DD.');
        if (!(CORE_CURRENCIES as readonly string[]).includes(currencyCode)) {
          addErr(rowIndex, 'currencyCode', 'Mata uang harus IDR, USD, SGD, EUR, JPY, atau AUD.');
        }
        if (!amount || amount.lessThanOrEqualTo(0)) addErr(rowIndex, 'amountDecimal', 'Nominal faktur harus > 0.');
        if (!paid || paid.lessThan(0)) addErr(rowIndex, 'paidDecimal', 'Nominal terbayar tidak boleh negatif.');
        if (amount && paid && paid.greaterThan(amount)) {
          addErr(rowIndex, 'paidDecimal', 'Nominal terbayar melebihi nominal faktur.');
        }
        if (!['LOW', 'MEDIUM', 'HIGH'].includes(creditRiskRating)) {
          addErr(rowIndex, 'creditRiskRating', 'Risiko kredit harus LOW, MEDIUM, atau HIGH.');
        }
        if (!['OPEN', 'PARTIAL', 'PAID', 'OVERDUE', 'DISPUTED'].includes(status)) {
          addErr(rowIndex, 'status', 'Status harus OPEN, PARTIAL, PAID, OVERDUE, atau DISPUTED.');
        }

        if (errors.length === rowErrorsBefore && amount && paid) {
          const dupKey = `${ledgerType}:${invoiceNumber.toLowerCase()}`;
          const exists = db
            .prepare(`SELECT id FROM ar_ap_items WHERE company_id = ? AND ledger_type = ? AND LOWER(invoice_number) = ?`)
            .get(companyId!, ledgerType, invoiceNumber.toLowerCase()) as { id: string } | undefined;
          if (exists || seenKeys.has(dupKey)) {
            duplicateSkipped += 1;
            continue;
          }
          seenKeys.add(dupKey);

          validEntries.push({
            rowIndex,
            data: {
              ledgerType,
              counterpartyName: counterpartyName.slice(0, 160),
              invoiceNumber: invoiceNumber.slice(0, 80),
              issueDate,
              dueDate,
              currencyCode,
              amountDecimal: amount.toFixed(2),
              paidDecimal: paid.toFixed(2),
              creditRiskRating,
              status,
            },
          });
        }
      } else if (domain === 'budgets') {
        const periodCode = str('periodCode');
        const categoryName = str('categoryName');
        const accountNature = str('accountNature').toUpperCase();
        const currencyCode = (str('currencyCode') || 'IDR').toUpperCase();
        const budget = parseDecimalSafe(r.budgetDecimal);
        const actual = parseDecimalSafe(r.actualDecimal ?? '0');

        if (!PERIOD_RE.test(periodCode)) addErr(rowIndex, 'periodCode', 'Periode harus berformat YYYY-MM (contoh: 2026-12).');
        if (categoryName.length < 2) addErr(rowIndex, 'categoryName', 'Nama kategori anggaran minimal 2 karakter.');
        if (!['REVENUE', 'EXPENSE', 'CAPEX'].includes(accountNature)) {
          addErr(rowIndex, 'accountNature', 'Sifat akun harus REVENUE, EXPENSE, atau CAPEX.');
        }
        if (!(EXTENDED_CURRENCIES as readonly string[]).includes(currencyCode)) {
          addErr(rowIndex, 'currencyCode', `Mata uang "${currencyCode}" tidak didukung.`);
        }
        if (!budget || budget.lessThan(0)) addErr(rowIndex, 'budgetDecimal', 'Nilai anggaran harus angka >= 0.');
        if (!actual || actual.lessThan(0)) addErr(rowIndex, 'actualDecimal', 'Nilai aktual harus angka >= 0.');

        if (errors.length === rowErrorsBefore && budget && actual) {
          validEntries.push({
            rowIndex,
            data: {
              periodCode,
              categoryName: categoryName.slice(0, 160),
              accountNature,
              currencyCode,
              budgetDecimal: budget.toFixed(2),
              actualDecimal: actual.toFixed(2),
            },
          });
        }
      } else if (domain === 'exchange_rates') {
        const fromCurrency = str('fromCurrency').toUpperCase();
        const toCurrency = str('toCurrency').toUpperCase();
        const rate = parseDecimalSafe(r.rate);
        const effectiveDate = str('effectiveDate');
        const source = str('source') || 'Manual Enterprise Entry';

        if (!(CORE_CURRENCIES as readonly string[]).includes(fromCurrency)) {
          addErr(rowIndex, 'fromCurrency', 'Mata uang asal harus IDR, USD, SGD, EUR, JPY, atau AUD.');
        }
        if (!(CORE_CURRENCIES as readonly string[]).includes(toCurrency)) {
          addErr(rowIndex, 'toCurrency', 'Mata uang tujuan harus IDR, USD, SGD, EUR, JPY, atau AUD.');
        }
        if (fromCurrency === toCurrency) {
          addErr(rowIndex, 'toCurrency', 'Mata uang asal dan tujuan tidak boleh sama.');
        }
        if (!rate || rate.lessThanOrEqualTo(0)) {
          addErr(rowIndex, 'rate', 'Kurs harus angka positif (> 0).');
        }
        if (!isValidIsoDate(effectiveDate)) {
          addErr(rowIndex, 'effectiveDate', 'Tanggal efektif harus YYYY-MM-DD.');
        }

        if (errors.length === rowErrorsBefore && rate) {
          validEntries.push({
            rowIndex,
            data: {
              fromCurrency,
              toCurrency,
              rate: rate.toFixed(6).replace(/\.?0+$/, (m) => (m.startsWith('.') ? '.00' : '')),
              effectiveDate,
              source: source.slice(0, 120),
            },
          });
        }
      } else if (domain === 'branches') {
        const code = str('code').toUpperCase();
        const name = str('name');
        const city = str('city');
        if (code.length < 2 || code.length > 24) addErr(rowIndex, 'code', 'Kode cabang 2–24 karakter.');
        if (name.length < 2) addErr(rowIndex, 'name', 'Nama cabang minimal 2 karakter.');
        if (errors.length === rowErrorsBefore) {
          if (branchIdByCode.has(code) || seenKeys.has(code)) {
            duplicateSkipped += 1;
            continue;
          }
          seenKeys.add(code);
          validEntries.push({
            rowIndex,
            data: { code, name: name.slice(0, 120), city: city.slice(0, 80) },
          });
        }
      } else if (domain === 'departments') {
        const costCenterCode = str('costCenterCode').toUpperCase();
        const name = str('name');
        const profitCenterCode = str('profitCenterCode') || null;
        const branchCode = str('branchCode').toUpperCase();
        const branchId = branchCode ? branchIdByCode.get(branchCode) ?? null : null;

        if (costCenterCode.length < 2 || costCenterCode.length > 32) {
          addErr(rowIndex, 'costCenterCode', 'Kode cost center 2–32 karakter.');
        }
        if (name.length < 2) addErr(rowIndex, 'name', 'Nama departemen minimal 2 karakter.');
        if (branchCode && !branchId) {
          addErr(rowIndex, 'branchCode', `Kode cabang "${branchCode}" tidak ditemukan.`);
        }

        if (errors.length === rowErrorsBefore) {
          const exists = db
            .prepare(`SELECT id FROM departments WHERE company_id = ? AND UPPER(cost_center_code) = ?`)
            .get(companyId!, costCenterCode) as { id: string } | undefined;
          if (exists || seenKeys.has(costCenterCode)) {
            duplicateSkipped += 1;
            continue;
          }
          seenKeys.add(costCenterCode);
          validEntries.push({
            rowIndex,
            data: {
              costCenterCode,
              name: name.slice(0, 120),
              profitCenterCode: profitCenterCode ? profitCenterCode.slice(0, 32) : null,
              branchId,
            },
          });
        }
      }
    }

    const errorRowSet = new Set(errors.map((e) => e.rowIndex));
    if (dryRun) {
      res.json({
        domain,
        dryRun: true,
        totalRows: rows.length,
        validCount: validEntries.length,
        errorCount: errorRowSet.size,
        insertedCount: 0,
        duplicateSkipped,
        errors,
        insertedIds: [],
        message:
          errorRowSet.size === 0
            ? `Validasi lolos: ${validEntries.length} baris siap disimpan${duplicateSkipped > 0 ? ` (${duplicateSkipped} duplikat akan dilewati)` : ''}.`
            : `Ditemukan ${errorRowSet.size} baris bermasalah dari ${rows.length} baris.`,
      });
      return;
    }

    if (errors.length > 0 && !skipInvalid) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        domain,
        dryRun: false,
        totalRows: rows.length,
        validCount: validEntries.length,
        errorCount: errorRowSet.size,
        insertedCount: 0,
        duplicateSkipped,
        errors,
        insertedIds: [],
        error: `Gagal menyimpan: ${errorRowSet.size} baris belum valid. Perbaiki error atau aktifkan mode lewati baris tidak valid.`,
      });
      return;
    }

    if (validEntries.length === 0) {
      res.status(200).json({
        domain,
        dryRun: false,
        totalRows: rows.length,
        validCount: 0,
        errorCount: errorRowSet.size,
        insertedCount: 0,
        duplicateSkipped,
        errors,
        insertedIds: [],
        message:
          duplicateSkipped > 0
            ? `Tidak ada baris baru (${duplicateSkipped} baris sudah terdaftar sebelumnya).`
            : 'Tidak ada baris valid untuk disimpan.',
      });
      return;
    }

    const canDirectApproveCash =
      domain === 'cash_transactions' &&
      !parsed.data.saveCashAsDraft &&
      Boolean(parsed.data.autoApproveCash) &&
      checkTenantCompanyPermission(user, tenantId, companyId, 'cash', 'approve');
    const cashStatus = parsed.data.saveCashAsDraft
      ? 'DRAFT'
      : canDirectApproveCash
        ? 'APPROVED'
        : 'PENDING_APPROVAL';

    const insertedIds: string[] = [];
    const nowIso = new Date().toISOString();

    db.exec('BEGIN IMMEDIATE');
    try {
      for (const entry of validEntries) {
        const id = crypto.randomUUID();
        const d = entry.data;

        if (domain === 'cash_transactions') {
          const txDate = String(d.transactionDate);
          const txNumber = `TX-${txDate.replace(/-/g, '')}-${id.slice(0, 6).toUpperCase()}`;
          db.prepare(
            `INSERT INTO cash_transactions (
               id, tenant_id, company_id, bank_account_id, fiscal_period_id, transaction_number,
               direction, category, direct_line_type, description, counterparty, reference_number,
               currency_code, amount_decimal, transaction_date, value_date, is_intercompany,
               status, source_type, maker_id, submitted_by, submitted_at, checker_id, approved_at, idempotency_key
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'IMPORT', ?, ?, ?, ?, ?, ?)`
          ).run(
            id,
            tenantId,
            companyId!,
            String(d.bankAccountId),
            (d.periodId as string | null) ?? null,
            txNumber,
            String(d.direction),
            String(d.category),
            String(d.directLineType),
            String(d.description),
            String(d.counterparty),
            (d.referenceNumber as string | null) ?? null,
            String(d.currencyCode),
            String(d.amountDecimal),
            txDate,
            txDate,
            Number(d.isIntercompany),
            cashStatus,
            user.id,
            cashStatus === 'DRAFT' ? null : user.id,
            cashStatus === 'DRAFT' ? null : nowIso,
            canDirectApproveCash ? user.id : null,
            canDirectApproveCash ? nowIso : null,
            (d.idempotencyKey as string | null) ?? null
          );

          if (cashStatus === 'APPROVED' && d.bankCurrency === d.currencyCode) {
            const curRow = db
              .prepare(`SELECT balance_decimal FROM bank_accounts WHERE id = ?`)
              .get(String(d.bankAccountId)) as { balance_decimal: string };
            const cur = new Decimal(curRow.balance_decimal);
            const amt = new Decimal(String(d.amountDecimal));
            const next = d.direction === 'INFLOW' ? cur.plus(amt) : cur.minus(amt);
            db.prepare(
              `UPDATE bank_accounts SET balance_decimal = ?, last_synced_at = datetime('now') WHERE id = ?`
            ).run(next.toFixed(2), String(d.bankAccountId));
          }
        } else if (domain === 'bank_accounts') {
          const rawAcct = String(d.accountNumber);
          const masked = maskAccountNumber(rawAcct);
          const encrypted = encryptAccountNumber(rawAcct);
          db.prepare(
            `INSERT INTO bank_accounts (
               id, tenant_id, company_id, account_name, bank_name, account_holder, description,
               account_number, account_number_encrypted, account_number_masked, account_type,
               currency_code, opening_balance_decimal, opening_balance_date, balance_decimal,
               restricted_decimal, blocked_decimal, minimum_operating_decimal, status
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '0.00', ?, 'ACTIVE')`
          ).run(
            id,
            tenantId,
            companyId!,
            String(d.accountName),
            String(d.bankName),
            String(d.accountHolder),
            String(d.description),
            masked,
            encrypted,
            masked,
            String(d.accountType),
            String(d.currencyCode),
            String(d.balanceDecimal),
            String(d.openingBalanceDate),
            String(d.balanceDecimal),
            String(d.restrictedDecimal),
            String(d.minimumOperatingDecimal)
          );
        } else if (domain === 'treasury_instruments') {
          db.prepare(
            `INSERT INTO treasury_instruments (
               id, tenant_id, company_id, instrument_type, name, counterparty_bank, currency_code,
               principal_decimal, outstanding_decimal, annual_interest_rate_pct, day_count_basis,
               start_date, maturity_date, covenant_min_dscr, status
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')`
          ).run(
            id,
            tenantId,
            companyId!,
            String(d.instrumentType),
            String(d.name),
            String(d.counterpartyBank),
            String(d.currencyCode),
            String(d.principalDecimal),
            String(d.outstandingDecimal),
            String(d.annualInterestRatePct),
            Number(d.dayCountBasis),
            String(d.startDate),
            String(d.maturityDate),
            (d.covenantMinDscr as string | null) ?? null
          );
        } else if (domain === 'ar_ap_items') {
          db.prepare(
            `INSERT INTO ar_ap_items (
               id, tenant_id, company_id, ledger_type, counterparty_name, invoice_number,
               issue_date, due_date, currency_code, amount_decimal, paid_decimal,
               credit_risk_rating, status
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            id,
            tenantId,
            companyId!,
            String(d.ledgerType),
            String(d.counterpartyName),
            String(d.invoiceNumber),
            String(d.issueDate),
            String(d.dueDate),
            String(d.currencyCode),
            String(d.amountDecimal),
            String(d.paidDecimal),
            String(d.creditRiskRating),
            String(d.status)
          );
        } else if (domain === 'budgets') {
          db.prepare(
            `INSERT INTO budgets (
               id, tenant_id, company_id, period_code, category_name, account_nature,
               currency_code, budget_decimal, actual_decimal
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            id,
            tenantId,
            companyId!,
            String(d.periodCode),
            String(d.categoryName),
            String(d.accountNature),
            String(d.currencyCode),
            String(d.budgetDecimal),
            String(d.actualDecimal)
          );
        } else if (domain === 'exchange_rates') {
          db.prepare(
            `INSERT INTO exchange_rates (
               id, tenant_id, from_currency, to_currency, rate, effective_date, source
             ) VALUES (?, ?, ?, ?, ?, ?, ?)`
          ).run(
            id,
            tenantId,
            String(d.fromCurrency),
            String(d.toCurrency),
            String(d.rate),
            String(d.effectiveDate),
            String(d.source)
          );
        } else if (domain === 'branches') {
          db.prepare(
            `INSERT INTO branches (id, tenant_id, company_id, code, name, city)
             VALUES (?, ?, ?, ?, ?, ?)`
          ).run(id, tenantId, companyId!, String(d.code), String(d.name), String(d.city));
        } else if (domain === 'departments') {
          db.prepare(
            `INSERT INTO departments (id, tenant_id, company_id, branch_id, name, cost_center_code, profit_center_code)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          ).run(
            id,
            tenantId,
            companyId!,
            (d.branchId as string | null) ?? null,
            String(d.name),
            String(d.costCenterCode),
            (d.profitCenterCode as string | null) ?? null
          );
        }

        insertedIds.push(id);
      }

      recordAuditLog(db, {
        tenantId,
        companyId: companyId ?? undefined,
        actorId: user.id,
        actorEmail: user.email,
        action: `BATCH_IMPORT_${domain.toUpperCase()}`,
        entity: domain,
        entityId: insertedIds[0] ?? crypto.randomUUID(),
        after: {
          domain,
          totalRows: rows.length,
          insertedCount: insertedIds.length,
          duplicateSkipped,
          errorCount: errorRowSet.size,
          cashStatus: domain === 'cash_transactions' ? cashStatus : undefined,
        },
        ipAddress: req.ip,
        correlationId: req.correlationId || '',
      });

      db.exec('COMMIT');
    } catch {
      db.exec('ROLLBACK');
      res.status(500).json({
        code: 'DATABASE_ERROR',
        error: 'Gagal menyimpan batch ke database. Seluruh transaksi dibatalkan (rollback).',
      });
      return;
    }

    res.status(201).json({
      domain,
      dryRun: false,
      totalRows: rows.length,
      validCount: validEntries.length,
      errorCount: errorRowSet.size,
      insertedCount: insertedIds.length,
      duplicateSkipped,
      errors,
      insertedIds,
      message: `Berhasil menyimpan ${insertedIds.length} baris ${domain.replace(/_/g, ' ')}${
        duplicateSkipped > 0 ? ` (${duplicateSkipped} duplikat dilewati)` : ''
      }${errorRowSet.size > 0 ? ` · ${errorRowSet.size} baris dilewati karena tidak valid` : ''}.`,
    });
  });

  return router;
}

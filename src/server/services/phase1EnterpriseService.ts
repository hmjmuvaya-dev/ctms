import crypto from 'crypto';
import Decimal from 'decimal.js';
import { DatabaseSync } from 'node:sqlite';
import { calculateDetailedCashPosition } from '../../lib/financial-engine/cash-position';
import { calculateDirectCashFlowReport } from '../../lib/financial-engine/cash-flow';
import { CashFlowGrouping } from '../../lib/financial-engine/calculation-types';
import {
  BankMasterItem,
  CashFlowCategoryItem,
  CashPositionSnapshot,
  CurrencyCode,
  CurrencyItem,
} from '../../types/ctms';
import { recordAuditLog } from '../db/database';
import { loadBankAccounts, loadCashTransactions, loadExchangeRates } from './companyContextService';

export function listCurrencies(db: DatabaseSync): CurrencyItem[] {
  const rows = db.prepare(`SELECT * FROM currencies ORDER BY code ASC`).all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    code: String(r.code) as CurrencyCode,
    name: String(r.name),
    symbol: String(r.symbol),
    decimalPlaces: Number(r.decimal_places),
    isActive: Number(r.is_active) === 1,
  }));
}

export function listBankMaster(db: DatabaseSync): BankMasterItem[] {
  const rows = db.prepare(`SELECT * FROM bank_master ORDER BY name ASC`).all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    code: String(r.code),
    name: String(r.name),
    swiftCode: String(r.swift_code),
    countryCode: String(r.country_code),
    isActive: Number(r.is_active) === 1,
  }));
}

export function listCashFlowCategories(db: DatabaseSync): CashFlowCategoryItem[] {
  const rows = db
    .prepare(`SELECT * FROM cash_flow_categories ORDER BY cash_flow_section ASC, category_name ASC`)
    .all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    categoryCode: String(r.category_code),
    categoryName: String(r.category_name),
    cashFlowSection: String(r.cash_flow_section) as CashFlowCategoryItem['cashFlowSection'],
    directionRule: String(r.direction_rule) as CashFlowCategoryItem['directionRule'],
    isActive: Number(r.is_active) === 1,
  }));
}

export function getDetailedCashPositionForScope(params: {
  db: DatabaseSync;
  tenantId: string;
  companyIds: string[];
  reportingCurrency: CurrencyCode;
  cutoffDate: string;
  requiredLiquidity?: string | null;
  canViewFullAccountNumber?: boolean;
}) {
  const accounts = loadBankAccounts(params.db, params.tenantId, params.companyIds, params.canViewFullAccountNumber ?? true)
    .filter((a) => a.status !== 'INACTIVE');
  const transactions = loadCashTransactions(params.db, params.tenantId, params.companyIds);
  const rates = loadExchangeRates(params.db, params.tenantId);

  return calculateDetailedCashPosition({
    accounts,
    transactions,
    reportingCurrency: params.reportingCurrency,
    rates,
    cutoffDate: params.cutoffDate,
    requiredLiquidity: params.requiredLiquidity ?? null,
    useCutoffLedger: false,
  });
}

export function refreshCashPositionSnapshot(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string | null;
  companyIds: string[];
  reportingCurrency: CurrencyCode;
  snapshotDate: string;
  requiredLiquidity?: string | null;
  actorId: string;
  actorEmail: string;
  correlationId: string;
}): CashPositionSnapshot {
  const calc = getDetailedCashPositionForScope({
    db: params.db,
    tenantId: params.tenantId,
    companyIds: params.companyIds,
    reportingCurrency: params.reportingCurrency,
    cutoffDate: params.snapshotDate,
    requiredLiquidity: params.requiredLiquidity ?? null,
  });

  const r = calc.result;
  const id = crypto.randomUUID();
  const metadataJson = JSON.stringify({
    formula_code: calc.formula_code,
    formula_version: calc.formula_version,
    source_record_ids: calc.source_record_ids,
    unconvertedCurrencies: r.unconvertedCurrencies,
    gapStatus: r.gapStatus,
  });

  // Idempotent delete + insert because SQLite treats NULL company_id as distinct in UNIQUE constraints
  params.db
    .prepare(
      `DELETE FROM cash_position_snapshots
       WHERE tenant_id = ? AND ((? IS NULL AND company_id IS NULL) OR company_id = ?) AND snapshot_date = ? AND currency_code = ?`
    )
    .run(params.tenantId, params.companyId, params.companyId, params.snapshotDate, params.reportingCurrency);

  params.db
    .prepare(
      `INSERT INTO cash_position_snapshots (
        id, tenant_id, company_id, snapshot_date, currency_code,
        total_cash, restricted_cash, blocked_cash, available_cash,
        minimum_operating_cash, excess_cash, required_liquidity, cash_position_gap,
        calculation_version, metadata_json, calculated_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      params.tenantId,
      params.companyId,
      params.snapshotDate,
      params.reportingCurrency,
      r.totalCash,
      r.restrictedCash,
      r.blockedCash,
      r.availableCash,
      r.minimumOperatingCash,
      r.excessCash,
      r.requiredLiquidity,
      r.cashPositionGap,
      calc.formula_version,
      metadataJson,
      params.actorId
    );

  recordAuditLog(params.db, {
    tenantId: params.tenantId,
    companyId: params.companyId,
    actorId: params.actorId,
    actorEmail: params.actorEmail,
    action: 'REFRESH_CASH_POSITION_SNAPSHOT',
    entity: 'cash_position_snapshot',
    entityId: id,
    after: { snapshotDate: params.snapshotDate, currency: params.reportingCurrency, totalCash: r.totalCash },
    correlationId: params.correlationId,
  });

  const saved = params.db.prepare(`SELECT * FROM cash_position_snapshots WHERE id = ?`).get(id) as Record<string, unknown>;
  return {
    id: String(saved.id),
    tenantId: String(saved.tenant_id),
    companyId: saved.company_id ? String(saved.company_id) : null,
    snapshotDate: String(saved.snapshot_date),
    currencyCode: String(saved.currency_code) as CurrencyCode,
    totalCash: String(saved.total_cash),
    restrictedCash: String(saved.restricted_cash),
    blockedCash: String(saved.blocked_cash),
    availableCash: String(saved.available_cash),
    minimumOperatingCash: String(saved.minimum_operating_cash),
    excessCash: String(saved.excess_cash),
    requiredLiquidity: saved.required_liquidity ? String(saved.required_liquidity) : null,
    cashPositionGap: saved.cash_position_gap ? String(saved.cash_position_gap) : null,
    calculationVersion: String(saved.calculation_version),
    metadataJson: String(saved.metadata_json),
    calculatedAt: String(saved.calculated_at),
    calculatedBy: String(saved.calculated_by),
  };
}

export function getDirectCashFlowReportForScope(params: {
  db: DatabaseSync;
  tenantId: string;
  companyIds: string[];
  reportingCurrency: CurrencyCode;
  grouping: CashFlowGrouping;
  startDate: string;
  endDate: string;
  excludeIntercompany: boolean;
  branchId?: string | null;
  category?: string | null;
  search?: string | null;
}) {
  const accounts = loadBankAccounts(params.db, params.tenantId, params.companyIds, false).filter((a) => a.status !== 'INACTIVE');
  const allTransactions = loadCashTransactions(params.db, params.tenantId, params.companyIds);
  const rates = loadExchangeRates(params.db, params.tenantId);

  const filteredTransactions = allTransactions.filter((t) => {
    if (params.branchId && t.branchId !== params.branchId) return false;
    if (params.category && params.category !== 'ALL' && t.category !== params.category) return false;
    if (params.search && params.search.trim()) {
      const q = params.search.trim().toLowerCase();
      const hay = `${t.description} ${t.counterparty} ${t.directLineType} ${t.referenceNumber ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const scopedAccounts = params.branchId ? accounts.filter((a) => a.branchId === params.branchId) : accounts;
  const pos = calculateDetailedCashPosition({
    accounts: scopedAccounts,
    transactions: allTransactions,
    reportingCurrency: params.reportingCurrency,
    rates,
    cutoffDate: params.endDate,
  });

  const fullPeriod = calculateDirectCashFlowReport({
    transactions: filteredTransactions,
    beginningCash: '0.00',
    reportingCurrency: params.reportingCurrency,
    rates,
    grouping: params.grouping,
    startDate: params.startDate,
    endDate: params.endDate,
    excludeIntercompany: params.excludeIntercompany,
  });

  const beginningCash = new Decimal(pos.result.totalCash).minus(new Decimal(fullPeriod.result.netCashFlow)).toFixed(2);
  return calculateDirectCashFlowReport({
    transactions: filteredTransactions,
    beginningCash,
    reportingCurrency: params.reportingCurrency,
    rates,
    grouping: params.grouping,
    startDate: params.startDate,
    endDate: params.endDate,
    excludeIntercompany: params.excludeIntercompany,
  });
}

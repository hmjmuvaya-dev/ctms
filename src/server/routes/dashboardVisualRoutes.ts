import crypto from 'crypto';
import Decimal from 'decimal.js';
import { Router } from 'express';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { convertAmount } from '../../lib/financial-engine/calculations';
import { d, formatCurrencyDisplay, toMoneyString } from '../../lib/financial-engine/decimalUtils';
import { CurrencyCode } from '../../types/ctms';
import { recordAuditLog } from '../db/database';
import { AuthedRequest, checkTenantCompanyPermission, requireAuth } from '../security/auth';
import { loadArApInventoryOverview } from '../services/arApInventoryService';
import { loadBudgetingAndForecastOverview } from '../services/budgetForecastService';
import { loadCashCalendarOverview, loadLiquidityDashboardAndAlerts } from '../services/cashCalendarLiquidityService';
import { listSensitivityAnalyses, loadCommodityOverview } from '../services/commoditySensitivityService';
import {
  buildCompanyFinancialAnalytics,
  loadBankAccounts,
  loadCashTransactions,
  loadExchangeRates,
} from '../services/companyContextService';
import { loadMacroDashboard } from '../services/macroFeedService';
import { loadRiskDashboard } from '../services/phase3EnterpriseService';
import { buildIntegratedExecutiveSummary } from '../services/phase3Phase4IntegrationService';
import { loadIndustryIntelligenceForCompany } from '../services/scenarioIndustryService';
import { loadTreasuryOverview } from '../services/treasuryPhase2Service';
import { resolveScopeCompanyIds } from './coreRoutes';

const CURRENCIES = ['IDR', 'USD', 'SGD', 'EUR', 'JPY', 'CNY', 'AUD', 'GBP'] as const;

function safeNum(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function safeParseJson<T>(raw: unknown, fallback: T): T {
  try {
    return JSON.parse(String(raw ?? '')) as T;
  } catch {
    return fallback;
  }
}

export function createDashboardVisualRoutes(db: DatabaseSync): Router {
  const router = Router();

  // ======================== 1. USER-SCOPED DASHBOARD PERSONALIZATION ========================
  router.get('/dashboard/preferences', requireAuth(db), (req: AuthedRequest, res) => {
    const tenantId = String(req.query.tenantId || '').trim();
    const dashboardKey = String(req.query.dashboardKey || '').trim();
    if (!tenantId) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Parameter tenantId wajib diisi.' });
      return;
    }

    const hasMembership =
      req.user!.isSuperAdmin || req.user!.memberships.some((m) => m.tenantId === tenantId);
    if (!hasMembership) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk tenant ini.' });
      return;
    }

    const rows = dashboardKey
      ? (db
          .prepare(
            `SELECT * FROM dashboard_user_layouts
             WHERE tenant_id = ? AND user_id = ? AND dashboard_key = ?
             ORDER BY is_active DESC, updated_at DESC`
          )
          .all(tenantId, req.user!.id, dashboardKey) as Array<Record<string, unknown>>)
      : (db
          .prepare(
            `SELECT * FROM dashboard_user_layouts
             WHERE tenant_id = ? AND user_id = ?
             ORDER BY dashboard_key ASC, is_active DESC, updated_at DESC`
          )
          .all(tenantId, req.user!.id) as Array<Record<string, unknown>>);

    const layouts = rows.map((r) => ({
      id: String(r.id),
      tenantId: String(r.tenant_id),
      dashboardKey: String(r.dashboard_key),
      presetName: String(r.preset_name),
      isActive: Number(r.is_active) === 1,
      isFavorite: Number(r.is_favorite) === 1,
      roleTemplate: String(r.role_template || 'EXECUTIVE'),
      widgetOrder: safeParseJson<string[]>(r.widget_order_json, []),
      hiddenWidgets: safeParseJson<string[]>(r.hidden_widgets_json, []),
      widgetSizes: safeParseJson<Record<string, 'sm' | 'md' | 'lg' | 'full'>>(r.widget_sizes_json, {}),
      filterPreset: safeParseJson<Record<string, unknown>>(r.filter_preset_json, {}),
      updatedAt: String(r.updated_at || ''),
    }));

    const favorites = layouts
      .filter((l) => l.isFavorite)
      .map((l) => l.dashboardKey)
      .filter((v, i, a) => a.indexOf(v) === i);

    res.json({ layouts, favorites });
  });

  router.put('/dashboard/preferences', requireAuth(db), (req: AuthedRequest, res) => {
    const schema = z.object({
      tenantId: z.string().min(1).max(100),
      dashboardKey: z.string().min(2).max(64).regex(/^[a-z0-9_-]+$/),
      presetName: z.string().min(1).max(60).default('DEFAULT'),
      isFavorite: z.boolean().optional(),
      roleTemplate: z.string().min(2).max(40).default('EXECUTIVE'),
      widgetOrder: z.array(z.string().min(1).max(64)).max(40).default([]),
      hiddenWidgets: z.array(z.string().min(1).max(64)).max(40).default([]),
      widgetSizes: z.record(z.string().max(64), z.enum(['sm', 'md', 'lg', 'full'])).default({}),
      filterPreset: z.record(z.string().max(40), z.union([z.string().max(120), z.boolean(), z.null()])).default({}),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        error: 'Payload preferensi personalisasi dashboard tidak valid.',
      });
      return;
    }

    const p = parsed.data;
    const hasMembership =
      req.user!.isSuperAdmin || req.user!.memberships.some((m) => m.tenantId === p.tenantId);
    if (!hasMembership) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Akses ditolak untuk tenant ini.' });
      return;
    }

    const payloadBytes =
      JSON.stringify(p.widgetOrder).length +
      JSON.stringify(p.hiddenWidgets).length +
      JSON.stringify(p.widgetSizes).length +
      JSON.stringify(p.filterPreset).length;
    if (payloadBytes > 32768) {
      res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Ukuran konfigurasi layout melebihi batas 32 KB.' });
      return;
    }

    const cleanPreset = p.presetName.trim();
    const existing = db
      .prepare(
        `SELECT id, is_favorite FROM dashboard_user_layouts
         WHERE tenant_id = ? AND user_id = ? AND dashboard_key = ? AND preset_name = ?`
      )
      .get(p.tenantId, req.user!.id, p.dashboardKey, cleanPreset) as
      | { id: string; is_favorite: number }
      | undefined;

    const id = existing?.id ?? crypto.randomUUID();
    const favVal = p.isFavorite !== undefined ? (p.isFavorite ? 1 : 0) : existing?.is_favorite ?? 0;

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `UPDATE dashboard_user_layouts
         SET is_active = 0
         WHERE tenant_id = ? AND user_id = ? AND dashboard_key = ?`
      ).run(p.tenantId, req.user!.id, p.dashboardKey);

      db.prepare(
        `INSERT INTO dashboard_user_layouts (
           id, tenant_id, user_id, dashboard_key, preset_name, is_active, is_favorite,
           role_template, widget_order_json, hidden_widgets_json, widget_sizes_json, filter_preset_json, updated_at
         ) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(tenant_id, user_id, dashboard_key, preset_name) DO UPDATE SET
           is_active = 1,
           is_favorite = excluded.is_favorite,
           role_template = excluded.role_template,
           widget_order_json = excluded.widget_order_json,
           hidden_widgets_json = excluded.hidden_widgets_json,
           widget_sizes_json = excluded.widget_sizes_json,
           filter_preset_json = excluded.filter_preset_json,
           updated_at = datetime('now')`
      ).run(
        id,
        p.tenantId,
        req.user!.id,
        p.dashboardKey,
        cleanPreset,
        favVal,
        p.roleTemplate,
        JSON.stringify(p.widgetOrder),
        JSON.stringify(p.hiddenWidgets),
        JSON.stringify(p.widgetSizes),
        JSON.stringify(p.filterPreset)
      );
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({
        code: 'INTERNAL_ERROR',
        error: err instanceof Error ? err.message : 'Gagal menyimpan preferensi layout dashboard.',
      });
      return;
    }

    recordAuditLog(db, {
      tenantId: p.tenantId,
      companyId: null,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'SAVE_DASHBOARD_LAYOUT',
      entity: 'dashboard_user_layouts',
      entityId: id,
      after: {
        dashboardKey: p.dashboardKey,
        presetName: cleanPreset,
        hiddenCount: p.hiddenWidgets.length,
        isFavorite: favVal === 1,
      },
      ipAddress: req.ip,
      correlationId: req.correlationId || '',
    });

    res.json({
      id,
      dashboardKey: p.dashboardKey,
      presetName: cleanPreset,
      isFavorite: favVal === 1,
      roleTemplate: p.roleTemplate,
      widgetOrder: p.widgetOrder,
      hiddenWidgets: p.hiddenWidgets,
      widgetSizes: p.widgetSizes,
      filterPreset: p.filterPreset,
      updatedAt: new Date().toISOString(),
    });
  });

  router.delete('/dashboard/preferences/:id', requireAuth(db), (req: AuthedRequest, res) => {
    const id = String(req.params.id || '');
    const row = db
      .prepare(`SELECT id, tenant_id, user_id FROM dashboard_user_layouts WHERE id = ?`)
      .get(id) as { id: string; tenant_id: string; user_id: string } | undefined;
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Preset layout tidak ditemukan.' });
      return;
    }
    if (row.user_id !== req.user!.id) {
      res.status(403).json({ code: 'FORBIDDEN', error: 'Anda hanya dapat menghapus preset milik sendiri.' });
      return;
    }
    db.prepare(`DELETE FROM dashboard_user_layouts WHERE id = ? AND user_id = ?`).run(id, req.user!.id);
    res.json({ deleted: true, id });
  });

  // ======================== 2. SERVER-SIDE AGGREGATED VISUAL BUNDLE (14 DASHBOARDS) ========================
  router.get('/dashboard/visual-bundle', requireAuth(db), (req: AuthedRequest, res) => {
    const scope = resolveScopeCompanyIds(db, req, res, 'analysis', 'view');
    if (!scope) return;

    const rawCur = String(req.query.currency || 'IDR').toUpperCase();
    const reportingCurrency = (CURRENCIES.includes(rawCur as CurrencyCode) ? rawCur : 'IDR') as CurrencyCode;
    const excludeIntercompany = req.query.excludeIntercompany !== 'false';
    const dateFrom = req.query.dateFrom ? String(req.query.dateFrom).slice(0, 10) : null;
    const dateTo = req.query.dateTo ? String(req.query.dateTo).slice(0, 10) : null;
    const industryFilter = req.query.industry ? String(req.query.industry).toUpperCase().trim() : null;
    const periodCode = req.query.periodCode ? String(req.query.periodCode).slice(0, 10) : null;

    const { tenantId } = scope;
    let companyIds = [...scope.companyIds];

    // Load companies in tenant for lookup and optional industry filter
    const placeholdersAll = companyIds.map(() => '?').join(',');
    const companyRows =
      companyIds.length > 0
        ? (db
            .prepare(
              `SELECT id, name, code, base_currency, industry_code
               FROM companies WHERE tenant_id = ? AND id IN (${placeholdersAll})`
            )
            .all(tenantId, ...companyIds) as Array<{
            id: string;
            name: string;
            code: string;
            base_currency: CurrencyCode;
            industry_code: string;
          }>)
        : [];

    if (industryFilter && industryFilter !== 'ALL') {
      const matched = companyRows.filter((c) => String(c.industry_code).toUpperCase() === industryFilter);
      if (matched.length > 0) {
        companyIds = matched.map((c) => c.id);
      }
    }

    const companyMap = new Map(companyRows.map((c) => [c.id, c]));
    const rates = loadExchangeRates(db, tenantId);
    const toRep = (amount: unknown, cur: unknown): Decimal => {
      const srcCur = (CURRENCIES.includes(String(cur || 'IDR') as CurrencyCode)
        ? String(cur)
        : 'IDR') as CurrencyCode;
      return convertAmount(String(amount ?? '0'), srcCur, reportingCurrency, rates);
    };

    const user = req.user!;
    const canView = (mod: Parameters<typeof checkTenantCompanyPermission>[3]) =>
      user.isSuperAdmin || checkTenantCompanyPermission(user, tenantId, scope.selectedCompanyId, mod, 'view');

    const analytics = buildCompanyFinancialAnalytics({
      db,
      tenantId,
      companyIds,
      reportingCurrency,
      excludeIntercompany,
    });

    const integrated = buildIntegratedExecutiveSummary({
      db,
      tenantId,
      companyIds,
      reportingCurrency,
      dateFrom,
      dateTo,
    });

    // Always mask account numbers in aggregated visual payload
    const accounts = canView('cash') ? loadBankAccounts(db, tenantId, companyIds, false) : [];
    const allTx = canView('cash') ? loadCashTransactions(db, tenantId, companyIds) : [];
    const filteredTx = allTx.filter((t) => {
      if (excludeIntercompany && t.isIntercompany) return false;
      if (dateFrom && t.transactionDate < dateFrom) return false;
      if (dateTo && t.transactionDate > dateTo) return false;
      if (periodCode && periodCode !== 'ALL' && !t.transactionDate.startsWith(periodCode)) return false;
      return true;
    });
    const approvedTx = filteredTx.filter((t) => t.status === 'APPROVED');

    // ---------------- Cash Position Breakdowns ----------------
    const byBankMap = new Map<string, { bankName: string; balance: Decimal; restricted: Decimal; count: number }>();
    const byCurrencyMap = new Map<string, { currency: string; native: Decimal; reporting: Decimal; count: number }>();
    const byEntityMap = new Map<
      string,
      { companyId: string; name: string; industry: string; balance: Decimal; available: Decimal; restricted: Decimal; inflow: Decimal; outflow: Decimal }
    >();

    for (const c of companyRows) {
      if (!companyIds.includes(c.id)) continue;
      byEntityMap.set(c.id, {
        companyId: c.id,
        name: c.name,
        industry: c.industry_code,
        balance: new Decimal(0),
        available: new Decimal(0),
        restricted: new Decimal(0),
        inflow: new Decimal(0),
        outflow: new Decimal(0),
      });
    }

    for (const acc of accounts) {
      if (acc.status === 'INACTIVE') continue;
      const balRep = toRep(acc.balanceDecimal, acc.currencyCode);
      const resRep = toRep(acc.restrictedDecimal, acc.currencyCode).plus(toRep(acc.blockedDecimal, acc.currencyCode));
      const availRep = balRep.minus(resRep);

      const b = byBankMap.get(acc.bankName) || {
        bankName: acc.bankName,
        balance: new Decimal(0),
        restricted: new Decimal(0),
        count: 0,
      };
      b.balance = b.balance.plus(balRep);
      b.restricted = b.restricted.plus(resRep);
      b.count += 1;
      byBankMap.set(acc.bankName, b);

      const cu = byCurrencyMap.get(acc.currencyCode) || {
        currency: acc.currencyCode,
        native: new Decimal(0),
        reporting: new Decimal(0),
        count: 0,
      };
      cu.native = cu.native.plus(d(acc.balanceDecimal));
      cu.reporting = cu.reporting.plus(balRep);
      cu.count += 1;
      byCurrencyMap.set(acc.currencyCode, cu);

      const ent = byEntityMap.get(acc.companyId);
      if (ent) {
        ent.balance = ent.balance.plus(balRep);
        ent.available = ent.available.plus(availRep);
        ent.restricted = ent.restricted.plus(resRep);
      }
    }

    // ---------------- Time-Series & Daily / Monthly Cash Flows ----------------
    const dailyMap = new Map<string, { date: string; inflow: Decimal; outflow: Decimal; net: Decimal; operating: Decimal; investing: Decimal; financing: Decimal }>();
    const monthlyMap = new Map<string, { period: string; inflow: Decimal; outflow: Decimal; net: Decimal; operating: Decimal; investing: Decimal; financing: Decimal }>();
    const categoryFlowMap = new Map<string, { key: string; direction: 'INFLOW' | 'OUTFLOW'; category: string; lineType: string; total: Decimal; count: number }>();

    for (const tx of approvedTx) {
      const amtRep = toRep(tx.amountDecimal, tx.currencyCode);
      const day = tx.transactionDate.slice(0, 10);
      const mon = tx.transactionDate.slice(0, 7);
      const isIn = tx.direction === 'INFLOW';
      const signed = isIn ? amtRep : amtRep.negated();

      const dm = dailyMap.get(day) || {
        date: day,
        inflow: new Decimal(0),
        outflow: new Decimal(0),
        net: new Decimal(0),
        operating: new Decimal(0),
        investing: new Decimal(0),
        financing: new Decimal(0),
      };
      if (isIn) dm.inflow = dm.inflow.plus(amtRep);
      else dm.outflow = dm.outflow.plus(amtRep);
      dm.net = dm.net.plus(signed);
      if (tx.category === 'OPERATING') dm.operating = dm.operating.plus(signed);
      else if (tx.category === 'INVESTING') dm.investing = dm.investing.plus(signed);
      else dm.financing = dm.financing.plus(signed);
      dailyMap.set(day, dm);

      const mm = monthlyMap.get(mon) || {
        period: mon,
        inflow: new Decimal(0),
        outflow: new Decimal(0),
        net: new Decimal(0),
        operating: new Decimal(0),
        investing: new Decimal(0),
        financing: new Decimal(0),
      };
      if (isIn) mm.inflow = mm.inflow.plus(amtRep);
      else mm.outflow = mm.outflow.plus(amtRep);
      mm.net = mm.net.plus(signed);
      if (tx.category === 'OPERATING') mm.operating = mm.operating.plus(signed);
      else if (tx.category === 'INVESTING') mm.investing = mm.investing.plus(signed);
      else mm.financing = mm.financing.plus(signed);
      monthlyMap.set(mon, mm);

      const cKey = `${tx.direction}|${tx.category}|${tx.directLineType}`;
      const cf = categoryFlowMap.get(cKey) || {
        key: cKey,
        direction: tx.direction,
        category: tx.category,
        lineType: tx.directLineType,
        total: new Decimal(0),
        count: 0,
      };
      cf.total = cf.total.plus(amtRep);
      cf.count += 1;
      categoryFlowMap.set(cKey, cf);

      const ent = byEntityMap.get(tx.companyId);
      if (ent) {
        if (isIn) ent.inflow = ent.inflow.plus(amtRep);
        else ent.outflow = ent.outflow.plus(amtRep);
      }
    }

    const sortedDaily = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));
    const currentTotalCash = d(analytics.cashPosition.totalCash);
    const totalPeriodNet = sortedDaily.reduce((acc, row) => acc.plus(row.net), new Decimal(0));
    let runningBalance = currentTotalCash.minus(totalPeriodNet);

    const dailyCashSeries = sortedDaily.map((row) => {
      runningBalance = runningBalance.plus(row.net);
      return {
        date: row.date,
        inflow: Number(row.inflow.toFixed(2)),
        outflow: Number(row.outflow.toFixed(2)),
        net: Number(row.net.toFixed(2)),
        operating: Number(row.operating.toFixed(2)),
        investing: Number(row.investing.toFixed(2)),
        financing: Number(row.financing.toFixed(2)),
        closingBalance: Number(runningBalance.toFixed(2)),
      };
    });

    // Also include historical cash_position_snapshots if available
    const snapRows =
      companyIds.length > 0
        ? (db
            .prepare(
              `SELECT snapshot_date, currency_code, SUM(CAST(total_cash AS REAL)) as total_cash, SUM(CAST(available_cash AS REAL)) as available_cash
               FROM cash_position_snapshots
               WHERE tenant_id = ? AND company_id IN (${companyIds.map(() => '?').join(',')})
               GROUP BY snapshot_date, currency_code
               ORDER BY snapshot_date ASC LIMIT 60`
            )
            .all(tenantId, ...companyIds) as Array<{
            snapshot_date: string;
            currency_code: string;
            total_cash: number;
            available_cash: number;
          }>)
        : [];

    const snapByDate = new Map<string, { date: string; totalCash: Decimal; availableCash: Decimal }>();
    for (const s of snapRows) {
      const curS = snapByDate.get(s.snapshot_date) || {
        date: s.snapshot_date,
        totalCash: new Decimal(0),
        availableCash: new Decimal(0),
      };
      curS.totalCash = curS.totalCash.plus(toRep(s.total_cash, s.currency_code));
      curS.availableCash = curS.availableCash.plus(toRep(s.available_cash, s.currency_code));
      snapByDate.set(s.snapshot_date, curS);
    }

    const monthlyCashSeries = Array.from(monthlyMap.values())
      .sort((a, b) => a.period.localeCompare(b.period))
      .map((m) => ({
        period: m.period,
        inflow: Number(m.inflow.toFixed(2)),
        outflow: Number(m.outflow.toFixed(2)),
        net: Number(m.net.toFixed(2)),
        operating: Number(m.operating.toFixed(2)),
        investing: Number(m.investing.toFixed(2)),
        financing: Number(m.financing.toFixed(2)),
      }));

    // Cash Concentration Heatmap (Entity x Bank)
    const bankNames = Array.from(byBankMap.keys()).sort();
    const entityNames = Array.from(byEntityMap.values()).map((e) => e.name);
    const concentrationMatrix: Array<[number, number, number]> = [];
    for (let ei = 0; ei < companyIds.length; ei++) {
      const cid = companyIds[ei];
      for (let bi = 0; bi < bankNames.length; bi++) {
        const bName = bankNames[bi];
        const sum = accounts
          .filter((a) => a.companyId === cid && a.bankName === bName && a.status !== 'INACTIVE')
          .reduce((acc, a) => acc.plus(toRep(a.balanceDecimal, a.currencyCode)), new Decimal(0));
        if (sum.greaterThan(0)) {
          concentrationMatrix.push([bi, ei, Number(sum.toFixed(2))]);
        }
      }
    }

    // Sankey cash flow links (strictly mapped source -> Pool Kas -> destination)
    const sankeyNodeSet = new Set<string>();
    const sankeyLinks: Array<{ source: string; target: string; value: number }> = [];
    const lineLabelMap: Record<string, string> = {
      CUSTOMER_COLLECTION: 'Penerimaan Pelanggan',
      SALES_RECEIPT: 'Penjualan Tunai',
      SUPPLIER_PAYMENT: 'Pembayaran Pemasok',
      PAYROLL: 'Gaji & Tunjangan',
      OPEX_PAYMENT: 'Beban Operasional',
      TAX_PAYMENT: 'Pembayaran Pajak',
      INTEREST_INCOME: 'Pendapatan Bunga',
      INTEREST_PAYMENT: 'Beban Bunga',
      CAPEX_PURCHASE: 'Belanja Modal (CAPEX)',
      ASSET_DISPOSAL: 'Penjualan Aset',
      DEBT_DRAWDOWN: 'Pencairan Pinjaman',
      DEBT_REPAYMENT: 'Pelunasan Pokok Utang',
      DIVIDEND_PAYMENT: 'Pembayaran Dividen',
      EQUITY_INJECTION: 'Setoran Modal',
      OTHER_OPERATING: 'Operasional Lainnya',
    };
    const poolLabel = 'Kas & Bank Korporasi';
    for (const cf of categoryFlowMap.values()) {
      const val = Number(cf.total.toFixed(2));
      if (val <= 0) continue;
      const nice = lineLabelMap[cf.lineType] || cf.lineType.replace(/_/g, ' ');
      if (cf.direction === 'INFLOW') {
        const src = `Masuk: ${nice}`;
        sankeyNodeSet.add(src);
        sankeyNodeSet.add(poolLabel);
        sankeyLinks.push({ source: src, target: poolLabel, value: val });
      } else {
        const tgt = `Keluar: ${nice}`;
        sankeyNodeSet.add(poolLabel);
        sankeyNodeSet.add(tgt);
        sankeyLinks.push({ source: poolLabel, target: tgt, value: val });
      }
    }

    // ---------------- Phase 2 Domain Overviews (RBAC-gated) ----------------
    const treasuryRaw = canView('treasury') ? loadTreasuryOverview(db, tenantId, companyIds) : null;
    const liquidityRaw = canView('treasury')
      ? loadLiquidityDashboardAndAlerts({
          db,
          tenantId,
          companyIds,
          reportingCurrency,
          asOfDate: dateTo || '2026-11-29',
        })
      : null;
    const calRaw = canView('cash')
      ? loadCashCalendarOverview({
          db,
          tenantId,
          companyIds,
          startDate: dateFrom || '2026-10-01',
          endDate: dateTo || '2026-12-31',
          reportingCurrency,
          todayDate: '2026-11-29',
        })
      : null;
    const wcRaw = canView('working_capital')
      ? loadArApInventoryOverview(db, tenantId, companyIds, dateTo || '2026-11-29')
      : null;
    const budgetRaw = canView('planning') ? loadBudgetingAndForecastOverview(db, tenantId, companyIds) : null;

    // Debt Maturity & Treasury
    const debtMaturity = (treasuryRaw?.loans || []).map((l) => ({
      id: String(l.id),
      name: String(l.loan_name || l.loan_code || 'Pinjaman'),
      lender: String(l.lender_name || 'Bank'),
      company: companyMap.get(String(l.company_id))?.name || '-',
      startDate: String(l.start_date || '2026-01-01'),
      maturityDate: String(l.maturity_date || '2027-12-31'),
      outstanding: Number(toRep(l.outstanding_principal_decimal ?? l.principal_decimal, l.currency_code).toFixed(2)),
      ratePct: safeNum(l.interest_rate_pct),
      type: String(l.interest_type || l.loan_type || 'TERM_LOAN'),
      status: String(l.status || 'ACTIVE'),
    }));

    const poolingLinks: Array<{ source: string; target: string; value: number }> = [];
    const poolingNodes = new Set<string>();
    const accNameMap = new Map(accounts.map((a) => [a.id, `${a.bankName} · ${a.accountName}`]));
    for (const rule of treasuryRaw?.cashPoolingRules || []) {
      const src = accNameMap.get(String(rule.source_account_id)) || 'Rekening Sumber';
      const tgt = accNameMap.get(String(rule.target_account_id || rule.header_account_id)) || 'Master Pool';
      const sweepVal = safeNum(rule.target_balance_decimal || rule.sweep_threshold_decimal || rule.min_transfer_decimal);
      if (src !== tgt) {
        const execSum = (liquidityRaw?.poolingExecutions || [])
          .filter((ex) => String(ex.rule_id) === String(rule.id))
          .reduce((acc, ex) => acc + Number(toRep(ex.transferred_amount_decimal ?? ex.amount_decimal, ex.currency_code || 'IDR')), 0);
        const linkVal = execSum > 0 ? execSum : sweepVal;
        if (linkVal > 0) {
          poolingNodes.add(src);
          poolingNodes.add(tgt);
          poolingLinks.push({ source: src, target: tgt, value: Number(linkVal.toFixed(2)) });
        }
      }
    }

    // Payment Calendar Heatmap rows (date -> total outflow / net activity)
    const calRawObj = calRaw as unknown as {
      dailyProjection?: Array<Record<string, unknown>>;
      dailyTimeline?: Array<Record<string, unknown>>;
    } | null;
    const calRows = calRawObj?.dailyProjection || calRawObj?.dailyTimeline || [];
    const calHeatmap = calRows.map((dRow) => ({
      date: String(dRow.date || ''),
      inflow: safeNum(dRow.inflow ?? dRow.totalInflow),
      outflow: safeNum(dRow.outflow ?? dRow.totalOutflow),
      net: safeNum(dRow.net ?? dRow.netFlow),
      closingBalance: safeNum(dRow.closingBalance ?? dRow.projectedClosingBalance ?? dRow.endingBalance),
    }));

    // Working capital concentration by customer/vendor & inventory categories
    const arByCustomer = new Map<string, number>();
    for (const inv of wcRaw?.arInvoices || []) {
      const st = String(inv.status || '');
      if (st === 'PAID' || st === 'CANCELLED' || st === 'VOID') continue;
      const name = String(inv.customer_name || 'Pelanggan');
      const amt = Number(toRep(inv.outstanding_decimal ?? inv.total_amount_decimal, inv.currency_code));
      if (amt > 0) arByCustomer.set(name, (arByCustomer.get(name) || 0) + amt);
    }
    const apByVendor = new Map<string, number>();
    for (const inv of wcRaw?.apInvoices || []) {
      const st = String(inv.status || '');
      if (st === 'PAID' || st === 'CANCELLED' || st === 'VOID') continue;
      const name = String(inv.vendor_name || 'Pemasok');
      const amt = Number(toRep(inv.outstanding_decimal ?? inv.total_amount_decimal, inv.currency_code));
      if (amt > 0) apByVendor.set(name, (apByVendor.get(name) || 0) + amt);
    }
    const invByCategory = new Map<string, number>();
    const itemCatMap = new Map(
      (wcRaw?.inventoryItems || []).map((it) => [String(it.id), { cat: String(it.category || 'RAW_MATERIAL'), cur: String(it.currency_code || 'IDR') }])
    );
    let totalInventoryVal = 0;
    for (const bal of wcRaw?.inventoryBalances || []) {
      const meta = itemCatMap.get(String(bal.item_id));
      const val = Number(toRep(bal.total_value_decimal, meta?.cur || 'IDR'));
      if (val > 0) {
        const cat = meta?.cat || 'RAW_MATERIAL';
        invByCategory.set(cat, (invByCategory.get(cat) || 0) + val);
        totalInventoryVal += val;
      }
    }

    // Historical Financial Statements for Ratio & Profitability Trends
    const stmtHistoryRows =
      companyIds.length > 0
        ? (db
            .prepare(
              `SELECT period_code, currency_code, revenue, cogs, opex, depreciation, amortization, net_income,
                      current_assets, current_liabilities, prepaid_expenses, total_assets,
                      total_debt, total_equity, inventory, trade_receivables, trade_payables, period_days
               FROM financial_statement_inputs
               WHERE tenant_id = ? AND company_id IN (${companyIds.map(() => '?').join(',')})
               ORDER BY period_code ASC`
            )
            .all(tenantId, ...companyIds) as Array<Record<string, unknown>>)
        : [];

    const stmtByPeriod = new Map<
      string,
      {
        period: string;
        revenue: number;
        cogs: number;
        opex: number;
        ebitda: number;
        netIncome: number;
        currentAssets: number;
        currentLiabilities: number;
        cash: number;
        totalAssets: number;
        totalDebt: number;
        totalEquity: number;
        inventory: number;
        ar: number;
        ap: number;
        periodDays: number;
      }
    >();
    for (const s of stmtHistoryRows) {
      const p = String(s.period_code);
      const cur = s.currency_code;
      const curRec = stmtByPeriod.get(p) || {
        period: p,
        revenue: 0,
        cogs: 0,
        opex: 0,
        ebitda: 0,
        netIncome: 0,
        currentAssets: 0,
        currentLiabilities: 0,
        cash: 0,
        totalAssets: 0,
        totalDebt: 0,
        totalEquity: 0,
        inventory: 0,
        ar: 0,
        ap: 0,
        periodDays: Number(s.period_days || 30),
      };
      const rev = Number(toRep(s.revenue, cur));
      const cogs = Number(toRep(s.cogs, cur));
      const opex = Number(toRep(s.opex, cur));
      const da = Number(toRep(s.depreciation, cur)) + Number(toRep(s.amortization, cur));
      const ca = Number(toRep(s.current_assets, cur));
      const inv = Number(toRep(s.inventory, cur));
      const ar = Number(toRep(s.trade_receivables, cur));
      const prep = Number(toRep(s.prepaid_expenses, cur));
      curRec.revenue += rev;
      curRec.cogs += cogs;
      curRec.opex += opex;
      curRec.ebitda += rev - cogs - opex + da;
      curRec.netIncome += Number(toRep(s.net_income, cur));
      curRec.currentAssets += ca;
      curRec.currentLiabilities += Number(toRep(s.current_liabilities, cur));
      curRec.cash += Math.max(0, ca - inv - ar - prep);
      curRec.totalAssets += Number(toRep(s.total_assets, cur));
      curRec.totalDebt += Number(toRep(s.total_debt, cur));
      curRec.totalEquity += Number(toRep(s.total_equity, cur));
      curRec.inventory += inv;
      curRec.ar += ar;
      curRec.ap += Number(toRep(s.trade_payables, cur));
      stmtByPeriod.set(p, curRec);
    }

    const ratioTrend = Array.from(stmtByPeriod.values())
      .sort((a, b) => a.period.localeCompare(b.period))
      .map((s) => {
        const days = s.periodDays > 0 ? s.periodDays : 30;
        const dso = s.revenue > 0 ? Number(((s.ar / s.revenue) * days).toFixed(1)) : null;
        const dpo = s.cogs > 0 ? Number(((s.ap / s.cogs) * days).toFixed(1)) : null;
        const dio = s.cogs > 0 ? Number(((s.inventory / s.cogs) * days).toFixed(1)) : null;
        const ccc = dso !== null && dpo !== null && dio !== null ? Number((dso + dio - dpo).toFixed(1)) : null;
        return {
          period: s.period,
          revenue: Number(s.revenue.toFixed(2)),
          ebitda: Number(s.ebitda.toFixed(2)),
          netIncome: Number(s.netIncome.toFixed(2)),
          currentRatio: s.currentLiabilities > 0 ? Number((s.currentAssets / s.currentLiabilities).toFixed(2)) : null,
          quickRatio: s.currentLiabilities > 0 ? Number(((s.currentAssets - s.inventory) / s.currentLiabilities).toFixed(2)) : null,
          cashRatio: s.currentLiabilities > 0 ? Number((s.cash / s.currentLiabilities).toFixed(2)) : null,
          grossMarginPct: s.revenue > 0 ? Number((((s.revenue - s.cogs) / s.revenue) * 100).toFixed(2)) : null,
          operatingMarginPct: s.revenue > 0 ? Number((((s.revenue - s.cogs - s.opex) / s.revenue) * 100).toFixed(2)) : null,
          netMarginPct: s.revenue > 0 ? Number(((s.netIncome / s.revenue) * 100).toFixed(2)) : null,
          debtToEquity: s.totalEquity > 0 ? Number((s.totalDebt / s.totalEquity).toFixed(2)) : null,
          netWorkingCapital: Number((s.currentAssets - s.currentLiabilities).toFixed(2)),
          ar: Number(s.ar.toFixed(2)),
          ap: Number(s.ap.toFixed(2)),
          inventory: Number(s.inventory.toFixed(2)),
          dsoDays: dso,
          dpoDays: dpo,
          dioDays: dio,
          cccDays: ccc,
        };
      });

    // Scenarios & Forecast snapshots
    const scenarioRows =
      companyIds.length > 0 && canView('scenarios')
        ? (db
            .prepare(
              `SELECT fs.id, fs.company_id, fs.scenario_id, fs.scenario_name, fs.version, fs.currency_code,
                      fs.ending_cash_decimal, fs.minimum_cash_decimal, fs.liquidity_gap_decimal,
                      fs.direct_ocf_total, fs.cash_runway_months, fs.cash_runway_status,
                      fs.monthly_projection_json, fs.created_at,
                      COALESCE(s.scenario_type, 'CUSTOM') as scenario_type
               FROM forecast_snapshots fs
               LEFT JOIN scenarios s ON s.id = fs.scenario_id
               WHERE fs.tenant_id = ? AND fs.company_id IN (${companyIds.map(() => '?').join(',')})
               ORDER BY fs.created_at DESC LIMIT 24`
            )
            .all(tenantId, ...companyIds) as Array<Record<string, unknown>>)
        : [];

    const assumptionMap = new Map<string, Record<string, string>>();
    if (scenarioRows.length > 0 && canView('scenarios')) {
      const sIds = Array.from(new Set(scenarioRows.map((r) => String(r.scenario_id))));
      const aRows = db
        .prepare(
          `SELECT scenario_id, key, value_decimal, unit FROM assumptions
           WHERE tenant_id = ? AND scenario_id IN (${sIds.map(() => '?').join(',')})`
        )
        .all(tenantId, ...sIds) as Array<{ scenario_id: string; key: string; value_decimal: string; unit: string }>;
      for (const a of aRows) {
        const cur = assumptionMap.get(a.scenario_id) || {};
        cur[a.key] = `${a.value_decimal}${a.unit === 'PCT' || a.unit === '%' ? '%' : a.unit ? ` ${a.unit}` : ''}`;
        assumptionMap.set(a.scenario_id, cur);
      }
    }

    const scenarioSnapshots = scenarioRows.map((r) => {
      const cur = r.currency_code;
      const monthly = safeParseJson<Array<Record<string, unknown>>>(r.monthly_projection_json, []).map((m) => ({
        monthIndex: Number(m.monthIndex ?? m.month ?? 0),
        label: String(m.periodCode || m.label || `Bln ${m.monthIndex ?? m.month ?? 1}`),
        inflow: Number(toRep(m.cashInflow ?? m.inflow ?? 0, cur).toFixed(2)),
        outflow: Number(toRep(m.cashOutflow ?? m.outflow ?? 0, cur).toFixed(2)),
        netCashFlow: Number(toRep(m.netCashFlow ?? 0, cur).toFixed(2)),
        endingCash: Number(toRep(m.endingCash ?? m.closingCash ?? 0, cur).toFixed(2)),
        ebitda: Number(toRep(m.ebitda ?? 0, cur).toFixed(2)),
      }));
      return {
        id: String(r.id),
        companyId: String(r.company_id),
        companyName: companyMap.get(String(r.company_id))?.name || '-',
        scenarioId: String(r.scenario_id),
        scenarioName: String(r.scenario_name),
        scenarioType: String(r.scenario_type || 'CUSTOM'),
        version: Number(r.version ?? 1),
        endingCash: Number(toRep(r.ending_cash_decimal, cur).toFixed(2)),
        minimumCash: Number(toRep(r.minimum_cash_decimal, cur).toFixed(2)),
        liquidityGap: Number(toRep(r.liquidity_gap_decimal, cur).toFixed(2)),
        directOcf: Number(toRep(r.direct_ocf_total, cur).toFixed(2)),
        runwayMonths: r.cash_runway_months !== null ? safeNum(r.cash_runway_months) : null,
        runwayStatus: String(r.cash_runway_status || 'INSUFFICIENT_DATA'),
        assumptions: assumptionMap.get(String(r.scenario_id)) || {},
        monthly,
        createdAt: String(r.created_at || ''),
      };
    });

    // Risk, EWS, Macro, Commodity, Sensitivity, Industry
    const riskRaw = canView('risk') ? loadRiskDashboard(db, tenantId, companyIds, reportingCurrency) : null;
    const ewsAlertsRaw =
      companyIds.length > 0 && canView('risk')
        ? (db
            .prepare(
              `SELECT * FROM early_warning_alerts
               WHERE tenant_id = ? AND (company_id IS NULL OR company_id IN (${companyIds.map(() => '?').join(',')}))
               ORDER BY rowid DESC LIMIT 40`
            )
            .all(tenantId, ...companyIds) as Array<Record<string, unknown>>)
        : [];
    const macroRaw = canView('macro') ? loadMacroDashboard(db, tenantId, companyIds) : null;
    const macroObservationsRaw = canView('macro')
      ? (db
          .prepare(
            `SELECT o.id, o.indicator_id, i.code as indicator_code, i.name as indicator_name, i.unit,
                    o.observation_date, o.value_decimal, o.validation_status
             FROM macro_observations o
             JOIN macro_indicators i ON i.id = o.indicator_id
             ORDER BY o.observation_date ASC LIMIT 240`
          )
          .all() as Array<Record<string, unknown>>)
      : [];
    const commodityRaw = canView('macro') ? loadCommodityOverview(db, tenantId, companyIds, reportingCurrency) : null;
    const sensitivitiesRaw = canView('risk') ? listSensitivityAnalyses(db, tenantId, companyIds) : [];
    const primaryCompId = scope.selectedCompanyId || companyIds[0] || '';
    const industryRaw = primaryCompId
      ? loadIndustryIntelligenceForCompany(db, tenantId, primaryCompId, reportingCurrency)
      : null;

    // Stress Test Runs
    const stressRows =
      companyIds.length > 0 && canView('risk')
        ? (db
            .prepare(
              `SELECT * FROM stress_test_runs
               WHERE tenant_id = ? AND company_id IN (${companyIds.map(() => '?').join(',')})
               ORDER BY created_at DESC LIMIT 20`
            )
            .all(tenantId, ...companyIds) as Array<Record<string, unknown>>)
        : [];

    // ---------------- Dynamic Calculation-Engine Executive Insights ----------------
    const insights: Array<{
      id: string;
      category: string;
      severity: 'INFO' | 'WARNING' | 'CRITICAL' | 'POSITIVE';
      title: string;
      description: string;
      metricValue: string;
      source: string;
      targetDashboard: string;
    }> = [];

    const cashGap = d(analytics.cashPosition.cashPositionGap);
    if (cashGap.lessThan(0)) {
      insights.push({
        id: 'ins-cash-gap',
        category: 'Likuiditas',
        severity: 'CRITICAL',
        title: 'Defisit Kas Terhadap Kebutuhan Minimum',
        description: `Kas tersedia saat ini berada di bawah ambang batas likuiditas minimum operasional sebesar ${toMoneyString(cashGap.abs())} ${reportingCurrency}.`,
        metricValue: `${toMoneyString(cashGap)} ${reportingCurrency}`,
        source: 'Cash Position Engine',
        targetDashboard: 'treasury',
      });
    } else if (d(analytics.cashPosition.totalCash).greaterThan(0)) {
      insights.push({
        id: 'ins-cash-surplus',
        category: 'Likuiditas',
        severity: 'POSITIVE',
        title: 'Surplus Penyangga Likuiditas Terjaga',
        description: `Kas tersedia melampaui kebutuhan likuiditas minimum sebesar ${toMoneyString(cashGap)} ${reportingCurrency}.`,
        metricValue: `+${toMoneyString(cashGap)} ${reportingCurrency}`,
        source: 'Cash Position Engine',
        targetDashboard: 'cash-position',
      });
    }

    const netCf = d(analytics.cashFlow.netCashFlow);
    if (approvedTx.length > 0) {
      insights.push({
        id: 'ins-net-cf',
        category: 'Arus Kas',
        severity: netCf.greaterThanOrEqualTo(0) ? 'POSITIVE' : 'WARNING',
        title: netCf.greaterThanOrEqualTo(0) ? 'Arus Kas Bersih Positif' : 'Arus Kas Bersih Negatif (Net Outflow)',
        description: `Dari ${approvedTx.length} transaksi disetujui, arus kas masuk ${toMoneyString(d(analytics.cashFlow.totalCashInflow))} vs keluar ${toMoneyString(d(analytics.cashFlow.totalCashOutflow))} ${reportingCurrency}.`,
        metricValue: `${toMoneyString(netCf)} ${reportingCurrency}`,
        source: 'Direct Cash Flow Engine',
        targetDashboard: 'cash-flow',
      });
    }

    if (integrated.budgetSummary.overspendAlertCount > 0) {
      insights.push({
        id: 'ins-budget-over',
        category: 'Anggaran',
        severity: 'WARNING',
        title: `${integrated.budgetSummary.overspendAlertCount} Pos Anggaran Melebihi Pagu`,
        description: `Utilisasi anggaran beban tercatat ${integrated.budgetSummary.utilizationPct ?? 'N/A'}% dengan deviasi tidak menguntungkan yang perlu tinjauan.`,
        metricValue: `${integrated.budgetSummary.utilizationPct ?? '0'}%`,
        source: 'Budget Variance Engine',
        targetDashboard: 'budget',
      });
    }

    const arOverdue = d(analytics.workingCapital.arOverdueTotal);
    if (arOverdue.greaterThan(0)) {
      insights.push({
        id: 'ins-ar-overdue',
        category: 'Modal Kerja',
        severity: 'WARNING',
        title: 'Piutang Jatuh Tempo Perlu Penagihan',
        description: `Terdapat piutang melewati jatuh tempo senilai ${toMoneyString(arOverdue)} ${reportingCurrency} (DSO: ${analytics.workingCapital.dsoDays ?? 'N/A'} hari).`,
        metricValue: `${toMoneyString(arOverdue)} ${reportingCurrency}`,
        source: 'AR Aging Engine',
        targetDashboard: 'working-capital',
      });
    }

    const activeEws = ewsAlertsRaw.filter(
      (a) => String(a.status) === 'OPEN' || String(a.status) === 'ACKNOWLEDGED' || String(a.status) === 'ACTIVE'
    );
    if (activeEws.length > 0) {
      insights.push({
        id: 'ins-ews',
        category: 'Risiko & EWS',
        severity: activeEws.some((a) => String(a.severity) === 'CRITICAL') ? 'CRITICAL' : 'WARNING',
        title: `${activeEws.length} Peringatan Dini (EWS) Aktif`,
        description: String(activeEws[0].message || activeEws[0].title || 'Indikator risiko melewati ambang batas.'),
        metricValue: `${activeEws.length} alert`,
        source: 'Early Warning Engine',
        targetDashboard: 'stress-testing',
      });
    }

    if (debtMaturity.length > 0) {
      const nextMat = [...debtMaturity].sort((a, b) => a.maturityDate.localeCompare(b.maturityDate))[0];
      insights.push({
        id: 'ins-debt-mat',
        category: 'Utang & Covenant',
        severity: 'INFO',
        title: `Jatuh Tempo Fasilitas Terdekat: ${nextMat.maturityDate}`,
        description: `${nextMat.name} (${nextMat.lender}) memiliki saldo terutang ${formatCurrencyDisplay(nextMat.outstanding, reportingCurrency)} dengan bunga ${nextMat.ratePct.toLocaleString('id-ID', { maximumFractionDigits: 2 })}%.`,
        metricValue: nextMat.maturityDate,
        source: 'Treasury Debt Schedule',
        targetDashboard: 'treasury',
      });
    }

    if ((macroRaw?.assessments || []).length > 0) {
      const topMacro = [...(macroRaw?.assessments || [])].sort(
        (a, b) => safeNum(b.impact_score) - safeNum(a.impact_score)
      )[0];
      insights.push({
        id: 'ins-macro',
        category: 'Makro Ekonomi',
        severity: safeNum(topMacro.impact_score) >= 70 ? 'WARNING' : 'INFO',
        title: `Eksposur Makro Utama: Skor ${safeNum(topMacro.impact_score).toFixed(0)}/100`,
        description: String(topMacro.headline || topMacro.rationale || 'Perubahan indikator ekonomi makro memengaruhi sensitivitas kas.'),
        metricValue: `${safeNum(topMacro.impact_score).toFixed(0)}/100`,
        source: 'Macro Intelligence Engine',
        targetDashboard: 'macro-intelligence',
      });
    }

    // Real Notification Center items
    const notifications: Array<{
      id: string;
      type: 'APPROVAL' | 'EWS' | 'LIQUIDITY';
      severity: 'INFO' | 'WARNING' | 'CRITICAL';
      title: string;
      detail: string;
      createdAt: string;
      targetTab: string;
    }> = [];

    if (analytics.counts.pendingApprovals > 0) {
      notifications.push({
        id: 'notif-pending-tx',
        type: 'APPROVAL',
        severity: 'WARNING',
        title: `${analytics.counts.pendingApprovals} Transaksi Menunggu Persetujuan`,
        detail: 'Perlu pemeriksaan Maker-Checker pada modul Manajemen Kas / Pusat Persetujuan.',
        createdAt: new Date().toISOString(),
        targetTab: 'approval',
      });
    }
    for (const a of activeEws.slice(0, 5)) {
      notifications.push({
        id: `notif-ews-${String(a.id)}`,
        type: 'EWS',
        severity: String(a.severity) === 'CRITICAL' ? 'CRITICAL' : 'WARNING',
        title: String(a.rule_name || a.title || 'Peringatan Dini Risiko'),
        detail: String(a.message || ''),
        createdAt: String(a.triggered_at || a.created_at || ''),
        targetTab: 'risk',
      });
    }
    for (const la of (liquidityRaw?.alerts || []).slice(0, 3)) {
      notifications.push({
        id: `notif-liq-${String(la.id)}`,
        type: 'LIQUIDITY',
        severity: String(la.severity) === 'CRITICAL' ? 'CRITICAL' : 'WARNING',
        title: String(la.alert_type || 'Peringatan Likuiditas'),
        detail: String(la.message || ''),
        createdAt: String(la.created_at || ''),
        targetTab: 'treasury',
      });
    }

    // Budget lines enriched (with proper revenue vs expense favorable/unfavorable semantics)
    const budgetLines = (budgetRaw?.budgetLines || []).map((bl) => {
      const nature = String(bl.account_nature || 'EXPENSE') as 'REVENUE' | 'EXPENSE' | 'CAPEX' | 'CASH_FLOW';
      const bud = Number(toRep(bl.budget_decimal, bl.currency_code).toFixed(2));
      const act = Number(toRep(bl.actual_decimal, bl.currency_code).toFixed(2));
      const rawDiff = act - bud;
      const isFavorable = nature === 'REVENUE' ? act >= bud : act <= bud;
      const utilizationPct = bud > 0 ? Number(((act / bud) * 100).toFixed(1)) : 0;
      return {
        id: String(bl.id),
        companyId: String(bl.company_id),
        companyName: companyMap.get(String(bl.company_id))?.name || '-',
        department: String(bl.department_name || bl.cost_center_code || 'Umum'),
        costCenter: String(bl.cost_center_code || 'CC-00'),
        periodCode: String(bl.period_code || ''),
        categoryName: String(bl.category_name || ''),
        accountNature: nature,
        budget: bud,
        actual: act,
        variance: Number(rawDiff.toFixed(2)),
        utilizationPct,
        status: Math.abs(rawDiff) < 0.01 ? 'ON_TARGET' : isFavorable ? 'FAVORABLE' : 'UNFAVORABLE',
      };
    });

    const macroRiskScore =
      (macroRaw?.assessments || []).length > 0
        ? Number(
            (
              (macroRaw?.assessments || []).reduce((acc, a) => acc + safeNum(a.impact_score), 0) /
              (macroRaw?.assessments || []).length
            ).toFixed(1)
          )
        : 0;

    res.json({
      generatedAt: new Date().toISOString(),
      filters: {
        tenantId,
        companyIds,
        reportingCurrency,
        excludeIntercompany,
        dateFrom,
        dateTo,
        periodCode,
        industryFilter,
      },
      dataFreshness: integrated.dataFreshness,
      analytics,
      comprehensiveRatios: integrated.comprehensiveRatios,
      budgetSummary: integrated.budgetSummary,
      insights,
      notifications,
      cashPosition: {
        byBank: Array.from(byBankMap.values())
          .map((b) => ({
            bankName: b.bankName,
            balance: Number(b.balance.toFixed(2)),
            restricted: Number(b.restricted.toFixed(2)),
            count: b.count,
          }))
          .sort((a, b) => b.balance - a.balance),
        byCurrency: Array.from(byCurrencyMap.values())
          .map((c) => ({
            currency: c.currency,
            native: Number(c.native.toFixed(2)),
            reporting: Number(c.reporting.toFixed(2)),
            count: c.count,
          }))
          .sort((a, b) => b.reporting - a.reporting),
        byEntity: Array.from(byEntityMap.values())
          .map((e) => ({
            companyId: e.companyId,
            name: e.name,
            industry: e.industry,
            balance: Number(e.balance.toFixed(2)),
            available: Number(e.available.toFixed(2)),
            restricted: Number(e.restricted.toFixed(2)),
            inflow: Number(e.inflow.toFixed(2)),
            outflow: Number(e.outflow.toFixed(2)),
            netFlow: Number(e.inflow.minus(e.outflow).toFixed(2)),
          }))
          .sort((a, b) => b.balance - a.balance),
        snapshots: Array.from(snapByDate.values())
          .sort((a, b) => a.date.localeCompare(b.date))
          .map((s) => ({
            date: s.date,
            totalCash: Number(s.totalCash.toFixed(2)),
            availableCash: Number(s.availableCash.toFixed(2)),
          })),
        concentration: {
          banks: bankNames,
          entities: entityNames,
          matrix: concentrationMatrix,
        },
        accounts: accounts.map((a) => ({
          id: a.id,
          companyId: a.companyId,
          companyName: companyMap.get(a.companyId)?.name || '-',
          accountName: a.accountName,
          bankName: a.bankName,
          accountNumberMasked: a.accountNumberMasked || a.accountNumber,
          accountType: a.accountType,
          currencyCode: a.currencyCode,
          balanceNative: Number(d(a.balanceDecimal).toFixed(2)),
          balanceReporting: Number(toRep(a.balanceDecimal, a.currencyCode).toFixed(2)),
          restrictedReporting: Number(toRep(a.restrictedDecimal, a.currencyCode).toFixed(2)),
          minimumReporting: Number(toRep(a.minimumOperatingDecimal, a.currencyCode).toFixed(2)),
          status: a.status || 'ACTIVE',
        })),
      },
      cashFlow: {
        dailySeries: dailyCashSeries,
        monthlySeries: monthlyCashSeries,
        categories: Array.from(categoryFlowMap.values())
          .map((c) => ({
            direction: c.direction,
            category: c.category,
            lineType: c.lineType,
            label: lineLabelMap[c.lineType] || c.lineType.replace(/_/g, ' '),
            total: Number(c.total.toFixed(2)),
            count: c.count,
          }))
          .sort((a, b) => b.total - a.total),
        sankey: {
          nodes: Array.from(sankeyNodeSet).map((name) => ({ name })),
          links: sankeyLinks,
        },
        recentTransactions: filteredTx.slice(0, 60).map((t) => ({
          id: t.id,
          companyName: companyMap.get(t.companyId)?.name || '-',
          date: t.transactionDate,
          direction: t.direction,
          category: t.category,
          lineType: t.directLineType,
          label: lineLabelMap[t.directLineType] || t.directLineType,
          description: t.description,
          counterparty: t.counterparty,
          currencyCode: t.currencyCode,
          amountNative: Number(d(t.amountDecimal).toFixed(2)),
          amountReporting: Number(toRep(t.amountDecimal, t.currencyCode).toFixed(2)),
          status: t.status,
        })),
      },
      treasury: {
        liquiditySummary: liquidityRaw?.summary ?? null,
        debtMaturity,
        creditFacilities: (treasuryRaw?.creditFacilities || []).map((f) => ({
          id: String(f.id),
          lender: String(f.lender_name || ''),
          code: String(f.facility_code || ''),
          type: String(f.facility_type || ''),
          limit: Number(toRep(f.facility_limit_decimal, f.currency_code).toFixed(2)),
          drawn: Number(toRep(f.utilized_amount_decimal ?? f.drawn_amount_decimal ?? 0, f.currency_code).toFixed(2)),
          maturityDate: String(f.maturity_date || ''),
        })),
        deposits: (treasuryRaw?.deposits || []).map((dep) => ({
          id: String(dep.id),
          bank: String(dep.bank_name || ''),
          principal: Number(toRep(dep.principal_decimal, dep.currency_code).toFixed(2)),
          ratePct: safeNum(dep.annual_interest_rate_pct),
          maturityDate: String(dep.maturity_date || ''),
          status: String(dep.status || ''),
        })),
        fxExposures: (treasuryRaw?.fxExposures || []).map((fx) => ({
          currency: String(fx.currency_code || ''),
          netExposure: Number(d(String(fx.net_exposure_decimal ?? '0')).toFixed(2)),
          hedgedAmount: Number(d(String(fx.hedged_amount_decimal ?? '0')).toFixed(2)),
          hedgeRatioPct: safeNum(fx.hedge_ratio_pct),
        })),
        paymentCalendar: calHeatmap,
        poolingSankey: {
          nodes: Array.from(poolingNodes).map((name) => ({ name })),
          links: poolingLinks,
        },
        liquidityAlerts: (liquidityRaw?.alerts || []).slice(0, 15),
        liquiditySnapshots: (liquidityRaw?.snapshots || []).slice(0, 30),
      },
      budget: {
        versions: budgetRaw?.budgetVersions || [],
        lines: budgetLines,
        utilizationSummary: budgetRaw?.utilizationSummary ?? null,
      },
      workingCapital: {
        arAging: wcRaw?.arAging ?? null,
        apAging: wcRaw?.apAging ?? null,
        arByCustomer: Array.from(arByCustomer.entries())
          .map(([name, value]) => ({ name, value: Number(value.toFixed(2)) }))
          .sort((a, b) => b.value - a.value),
        apByVendor: Array.from(apByVendor.entries())
          .map(([name, value]) => ({ name, value: Number(value.toFixed(2)) }))
          .sort((a, b) => b.value - a.value),
        inventoryByCategory: Array.from(invByCategory.entries()).map(([name, value]) => ({
          name: name.replace(/_/g, ' '),
          value: Number(value.toFixed(2)),
        })),
        totalInventoryValue: Number(totalInventoryVal.toFixed(2)),
        arInvoicesCount: (wcRaw?.arInvoices || []).length,
        apInvoicesCount: (wcRaw?.apInvoices || []).length,
        arCollectionForecast: (wcRaw?.arCollectionForecast || []).slice(0, 20),
        customerAgingRows: (wcRaw?.arInvoices || []).slice(0, 30).map((inv) => ({
          invoiceNumber: String(inv.invoice_number || ''),
          customerName: String(inv.customer_name || ''),
          dueDate: String(inv.due_date || ''),
          currencyCode: String(inv.currency_code || 'IDR'),
          outstanding: Number(toRep(inv.outstanding_decimal ?? inv.total_amount_decimal, inv.currency_code).toFixed(2)),
          status: String(inv.status || ''),
        })),
        vendorAgingRows: (wcRaw?.apInvoices || []).slice(0, 30).map((inv) => ({
          invoiceNumber: String(inv.invoice_number || ''),
          vendorName: String(inv.vendor_name || ''),
          dueDate: String(inv.due_date || ''),
          currencyCode: String(inv.currency_code || 'IDR'),
          outstanding: Number(toRep(inv.outstanding_decimal ?? inv.total_amount_decimal, inv.currency_code).toFixed(2)),
          status: String(inv.status || ''),
        })),
      },
      ratioTrend,
      forecast: {
        models: budgetRaw?.forecastModels || [],
        versions: budgetRaw?.forecastVersions || [],
        periods: (budgetRaw?.forecastPeriods || []).map((fp) => ({
          versionId: String(fp.forecast_version_id || ''),
          label: String(fp.period_label || fp.period_start_date || ''),
          periodStart: String(fp.period_start_date || ''),
          inflow: Number(toRep(fp.projected_inflow_decimal ?? 0, fp.currency_code || reportingCurrency).toFixed(2)),
          outflow: Number(toRep(fp.projected_outflow_decimal ?? 0, fp.currency_code || reportingCurrency).toFixed(2)),
          net: Number(toRep(fp.projected_net_decimal ?? 0, fp.currency_code || reportingCurrency).toFixed(2)),
          closingCash: Number(toRep(fp.projected_closing_cash_decimal ?? 0, fp.currency_code || reportingCurrency).toFixed(2)),
          actualClosingCash:
            fp.actual_closing_cash_decimal !== null && fp.actual_closing_cash_decimal !== undefined
              ? Number(toRep(fp.actual_closing_cash_decimal, fp.currency_code || reportingCurrency).toFixed(2))
              : null,
        })),
        comparisons: budgetRaw?.forecastComparisons || [],
      },
      scenarios: scenarioSnapshots,
      stressTests: stressRows.map((s) => {
        const cur = s.currency_code || reportingCurrency;
        const baseObj = safeParseJson<Record<string, unknown>>(s.baseline_json, {});
        const resObj = safeParseJson<Record<string, unknown>>(s.calculation_result_json, {});
        const paramsObj = safeParseJson<Record<string, unknown>>(s.stress_assumptions_json, {});
        const mitigations = safeParseJson<string[]>(s.mitigation_options_json, []);
        const baseCashRaw = baseObj.availableCash ?? baseObj.totalCash ?? baseObj.baselineCash ?? 0;
        const impactRaw = s.liquidity_impact_decimal ?? resObj.liquidityImpact ?? 0;
        const baseCash = Number(toRep(baseCashRaw, cur).toFixed(2));
        const cashImpact = Number(toRep(impactRaw, cur).toFixed(2));
        const stressedCashRaw = resObj.stressedAvailableCash ?? resObj.stressedCash;
        const stressedCash =
          stressedCashRaw !== undefined && stressedCashRaw !== null
            ? Number(toRep(stressedCashRaw, cur).toFixed(2))
            : Number((baseCash + cashImpact).toFixed(2));
        const ebitdaImpact = Number(toRep(resObj.ebitdaImpact ?? resObj.profitImpact ?? 0, cur).toFixed(2));
        const baseRunway =
          baseObj.runwayMonths !== null && baseObj.runwayMonths !== undefined
            ? safeNum(baseObj.runwayMonths)
            : null;
        const deltaRunway =
          s.cash_runway_impact_months !== null && s.cash_runway_impact_months !== undefined
            ? safeNum(s.cash_runway_impact_months)
            : null;
        const stressedRunway =
          resObj.stressedRunwayMonths !== null && resObj.stressedRunwayMonths !== undefined
            ? safeNum(resObj.stressedRunwayMonths)
            : baseRunway !== null && deltaRunway !== null
            ? Math.max(0, Number((baseRunway + deltaRunway).toFixed(1)))
            : deltaRunway;
        const liqGapRaw = resObj.stressedLiquidityGap ?? resObj.liquidityGap ?? 0;
        return {
          id: String(s.id),
          companyId: String(s.company_id),
          companyName: companyMap.get(String(s.company_id))?.name || '-',
          scenarioName: String(s.scenario_name || s.stress_type || 'Stress Test'),
          stressType: String(s.stress_type || 'COMBINED_STRESS'),
          baselineCash: baseCash,
          stressedCash,
          cashImpact,
          ebitdaImpact,
          baselineRunwayMonths: baseRunway,
          stressedRunwayMonths: stressedRunway,
          liquidityGap: Number(toRep(liqGapRaw, cur).toFixed(2)),
          severity: String(s.risk_severity || 'MODERATE'),
          parameters: paramsObj,
          result: resObj,
          mitigations: Array.isArray(mitigations) ? mitigations.map(String) : [],
          createdAt: String(s.tested_at || s.created_at || ''),
        };
      }),
      risk: {
        covenants: riskRaw?.covenants || [],
        riskRegister: riskRaw?.riskRegister || [],
        alerts: ewsAlertsRaw,
      },
      macro: {
        riskScore: macroRiskScore,
        indicators: macroRaw?.indicators || [],
        observations: macroObservationsRaw,
        news: (macroRaw?.news || []).slice(0, 30),
        assessments: (macroRaw?.assessments || []).slice(0, 30),
        syncLogs: (macroRaw?.syncLogs || []).slice(0, 10),
        exchangeRates: rates,
      },
      industry: industryRaw,
      commodity: commodityRaw,
      sensitivities: sensitivitiesRaw,
      meta: {
        companyCount: companyIds.length,
        companies: companyRows.map((c) => ({
          id: c.id,
          name: c.name,
          code: c.code,
          baseCurrency: c.base_currency,
          industryCode: c.industry_code,
        })),
        permissions: {
          cash: canView('cash'),
          treasury: canView('treasury'),
          workingCapital: canView('working_capital'),
          planning: canView('planning'),
          scenarios: canView('scenarios'),
          risk: canView('risk'),
          macro: canView('macro'),
        },
      },
    });
  });

  return router;
}

import http from 'http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { escapeHtml, formatCompactNumber, formatExactTooltipValue } from '../lib/charts/chartTheme';
import { formatCurrencyDisplay, formatIdrNominal } from '../lib/financial-engine/decimalUtils';
import { createExpressApp } from '../server/appFactory';
import { initDatabase } from '../server/db/database';

let server: http.Server;
let baseUrl = '';
let adminToken = '';
let demoTenantId = '';

async function reqJson<T = Record<string, unknown>>(
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {}
): Promise<{ status: number; data: T }> {
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

describe('CTMS Visual Dashboard & Personalization Audit Suite', () => {
  const db = initDatabase(':memory:');

  beforeAll(async () => {
    const app = createExpressApp(db);
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;

    const auto = await reqJson<{ token: string }>('/api/auth/auto-enter', { method: 'POST' });
    expect([200, 201]).toContain(auto.status);
    adminToken = auto.data.token;

    const seeded = await reqJson<{ tenantId: string }>('/api/demo/seed-full-simulation', {
      method: 'POST',
      token: adminToken,
    });
    expect([200, 201]).toContain(seeded.status);
    demoTenantId = seeded.data.tenantId;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
  });

  it('escapes HTML safely for ECharts tooltip formatters (XSS guard)', () => {
    const raw = `<img src=x onerror="alert('xss')"> & "Bank"`;
    const escaped = escapeHtml(raw);
    expect(escaped).not.toContain('<img');
    expect(escaped).toContain('&lt;img');
    expect(escaped).toContain('&amp;');
    expect(escaped).toContain('&quot;Bank&quot;');
    expect(formatCompactNumber(2_500_000_000, 'IDR')).toBe('Rp2,50 M');
    expect(formatCompactNumber(1_250_000_000_000, 'IDR')).toBe('Rp1,25 T');
    expect(formatCompactNumber(125_400_000, 'IDR')).toBe('Rp125,4 Jt');
    expect(formatCompactNumber(-750_000, 'IDR')).toBe('-Rp750 Rb');
    expect(formatCompactNumber(999_900, 'IDR')).toBe('Rp1,0 Jt');
    expect(formatCompactNumber(0, 'IDR')).toBe('Rp0');
    expect(formatCompactNumber(-0, 'IDR')).toBe('Rp0');
    expect(formatCompactNumber(1_250_000, 'USD')).toBe('$1.25M');
    expect(formatCompactNumber(1_250_000, 'JPY')).toBe('¥1.25M');
    expect(formatExactTooltipValue(42_850_000_000, 'IDR')).toBe('Rp42.850.000.000');
    expect(formatCurrencyDisplay('1500000.00', 'IDR')).toBe('Rp1.500.000');
    expect(formatCurrencyDisplay('1500000.50', 'IDR')).toBe('Rp1.500.000,50');
    expect(formatCurrencyDisplay('-1250000.00', 'IDR')).toBe('-Rp1.250.000');
    expect(formatIdrNominal('9999999999999999.75')).toBe('Rp9.999.999.999.999.999,75');
  });

  it('returns populated 14-dashboard visual bundle with masked bank accounts and 16 ratios', async () => {
    const res = await reqJson<{
      cashPosition: { byBank: unknown[]; byCurrency: unknown[]; byEntity: unknown[]; accounts: Array<{ accountNumberMasked: string }> };
      cashFlow: { dailySeries: unknown[]; monthlySeries: unknown[]; sankey: { links: unknown[] } };
      treasury: { debtMaturity: unknown[]; paymentCalendar: unknown[] };
      budget: { lines: unknown[] };
      workingCapital: { arByCustomer: unknown[]; apByVendor: unknown[] };
      comprehensiveRatios: { ratios: Array<{ status: string; value: unknown }> };
      ratioTrend: unknown[];
      forecast: { periods: unknown[] };
      scenarios: unknown[];
      stressTests: Array<{ scenarioName: string; baselineCash: number; stressedCash: number }>;
      macro: { indicators: unknown[]; observations: unknown[]; news: unknown[] };
      industry: Record<string, unknown> | null;
      commodity: Record<string, unknown> | null;
      sensitivities: unknown[];
      insights: unknown[];
      notifications: unknown[];
    }>(`/api/dashboard/visual-bundle?tenantId=${encodeURIComponent(demoTenantId)}&currency=IDR`, {
      token: adminToken,
    });

    expect(res.status).toBe(200);
    const b = res.data;
    expect(b.cashPosition.byBank.length).toBeGreaterThan(0);
    expect(b.cashPosition.byCurrency.length).toBeGreaterThan(0);
    expect(b.cashPosition.byEntity.length).toBeGreaterThan(0);
    expect(b.cashPosition.accounts.length).toBeGreaterThan(0);
    for (const acc of b.cashPosition.accounts) {
      expect(acc.accountNumberMasked).toContain('*');
    }

    expect(b.cashFlow.dailySeries.length).toBeGreaterThan(0);
    expect(b.cashFlow.monthlySeries.length).toBeGreaterThan(0);
    expect(b.cashFlow.sankey.links.length).toBeGreaterThan(0);

    expect(b.treasury.debtMaturity.length).toBeGreaterThan(0);
    expect(b.budget.lines.length).toBeGreaterThan(0);
    expect(b.workingCapital.arByCustomer.length).toBeGreaterThan(0);
    expect(b.comprehensiveRatios.ratios.length).toBe(16);
    expect(b.ratioTrend.length).toBeGreaterThan(0);
    expect(b.scenarios.length).toBeGreaterThan(0);
    expect(b.stressTests.length).toBeGreaterThan(0);
    expect(b.macro.indicators.length).toBeGreaterThan(0);
    expect(b.industry).not.toBeNull();
    expect(b.commodity).not.toBeNull();
    expect(b.sensitivities.length).toBeGreaterThan(0);
    expect(b.insights.length).toBeGreaterThan(0);
  });

  it('converts reporting currency dynamically (IDR vs USD)', async () => {
    const idrRes = await reqJson<{ analytics: { cashPosition: { totalCash: string } } }>(
      `/api/dashboard/visual-bundle?tenantId=${encodeURIComponent(demoTenantId)}&currency=IDR`,
      { token: adminToken }
    );
    const usdRes = await reqJson<{ analytics: { cashPosition: { totalCash: string } } }>(
      `/api/dashboard/visual-bundle?tenantId=${encodeURIComponent(demoTenantId)}&currency=USD`,
      { token: adminToken }
    );
    expect(idrRes.status).toBe(200);
    expect(usdRes.status).toBe(200);
    expect(Number(idrRes.data.analytics.cashPosition.totalCash)).toBeGreaterThan(
      Number(usdRes.data.analytics.cashPosition.totalCash) * 100
    );
  });

  it('supports user-scoped dashboard layout preferences CRUD & rejects unauthenticated/invalid requests', async () => {
    const unauth = await reqJson('/api/dashboard/preferences?tenantId=' + demoTenantId);
    expect(unauth.status).toBe(401);

    const saved = await reqJson<{ id: string; presetName: string; isFavorite: boolean }>(
      '/api/dashboard/preferences',
      {
        method: 'PUT',
        token: adminToken,
        body: {
          tenantId: demoTenantId,
          dashboardKey: 'executive',
          presetName: 'Board Pack Q4',
          isFavorite: true,
          roleTemplate: 'CFO',
          widgetOrder: ['w-cash-trend', 'w-inflow-outflow'],
          hiddenWidgets: ['w-macro-trend'],
          widgetSizes: { 'w-cash-trend': 'full' },
          filterPreset: { currency: 'USD', excludeIntercompany: true },
        },
      }
    );
    expect(saved.status).toBe(200);
    expect(saved.data.presetName).toBe('Board Pack Q4');
    expect(saved.data.isFavorite).toBe(true);

    const loaded = await reqJson<{
      layouts: Array<{ id: string; presetName: string }>;
      favorites: string[];
    }>(`/api/dashboard/preferences?tenantId=${encodeURIComponent(demoTenantId)}`, {
      token: adminToken,
    });
    expect(loaded.status).toBe(200);
    expect(loaded.data.favorites).toContain('executive');
    expect(loaded.data.layouts.some((l) => l.presetName === 'Board Pack Q4')).toBe(true);

    // Reject oversized/invalid dashboardKey
    const badKey = await reqJson('/api/dashboard/preferences', {
      method: 'PUT',
      token: adminToken,
      body: {
        tenantId: demoTenantId,
        dashboardKey: '../invalid key!',
        presetName: 'bad',
      },
    });
    expect(badKey.status).toBe(400);

    const deleted = await reqJson<{ deleted: boolean }>(
      `/api/dashboard/preferences/${encodeURIComponent(saved.data.id)}`,
      { method: 'DELETE', token: adminToken }
    );
    expect(deleted.status).toBe(200);
    expect(deleted.data.deleted).toBe(true);
  });
});

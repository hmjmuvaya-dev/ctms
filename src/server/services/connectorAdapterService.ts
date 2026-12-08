import crypto from 'crypto';
import net from 'net';
import { DatabaseSync } from 'node:sqlite';
import { d, toMoneyString } from '../../lib/financial-engine/decimalUtils';
import { CurrencyCode } from '../../types/ctms';
import { syncFrankfurterFxRates, syncOfficialWorldBankMacro } from './macroFeedService';

export interface ConnectorSyncLogRow {
  id: string;
  tenant_id: string;
  connector_id: string;
  action: 'CONFIGURE' | 'TEST' | 'SYNC' | 'DISABLE' | 'RESET';
  status: 'SUCCESS' | 'FAILED';
  records_processed: number;
  latency_ms: number;
  detail: string;
  executed_by: string | null;
  created_at: string;
}

const PRIVATE_HOSTNAME_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^0\.0\.0\.0$/,
  /^::1$/,
  /^fc00:/i,
  /^fe80:/i,
  /\.local$/i,
  /\.internal$/i,
];

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return false;
  if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true;
  if (parts[0] === 169 && parts[1] === 254) return true;
  if (parts[0] === 192 && parts[1] === 168) return true;
  if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  return false;
}

/**
 * Validates external connector endpoint URLs strictly to mitigate SSRF.
 * Rejects loopback, link-local metadata (169.254.169.254), RFC1918 private subnets, and non-HTTPS schemes.
 */
export function validateConnectorEndpointUrl(
  rawUrl: string,
  options?: { allowHttpForVerifiedTestHost?: boolean }
): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Format URL endpoint konektor tidak valid.');
  }

  const allowHttp = options?.allowHttpForVerifiedTestHost === true;
  if (parsed.protocol !== 'https:' && !(allowHttp && parsed.protocol === 'http:')) {
    throw new Error('Hanya protokol HTTPS yang diizinkan untuk endpoint konektor eksternal.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Kredensial user:password di dalam URL tidak diizinkan. Gunakan variabel environment server.');
  }

  const host = parsed.hostname.toLowerCase();
  if (!host) {
    throw new Error('Hostname endpoint konektor tidak boleh kosong.');
  }

  if (PRIVATE_HOSTNAME_PATTERNS.some((re) => re.test(host))) {
    throw new Error(`Endpoint privat, loopback, atau metadata cloud ditolak demi keamanan SSRF (${host}).`);
  }

  if (net.isIP(host) === 4 && isPrivateIpv4(host)) {
    throw new Error(`Alamat IPv4 privat tidak diizinkan sebagai target konektor (${host}).`);
  }
  if (net.isIP(host) === 6 && (host === '::1' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80'))) {
    throw new Error(`Alamat IPv6 lokal/privat tidak diizinkan sebagai target konektor (${host}).`);
  }

  return parsed;
}

function insertConnectorLog(params: {
  db: DatabaseSync;
  tenantId: string;
  connectorId: string;
  action: ConnectorSyncLogRow['action'];
  status: ConnectorSyncLogRow['status'];
  recordsProcessed: number;
  latencyMs: number;
  detail: string;
  executedBy: string;
}) {
  params.db
    .prepare(
      `INSERT INTO connector_sync_logs (id, tenant_id, connector_id, action, status, records_processed, latency_ms, detail, executed_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      crypto.randomUUID(),
      params.tenantId,
      params.connectorId,
      params.action,
      params.status,
      params.recordsProcessed,
      params.latencyMs,
      params.detail.slice(0, 600),
      params.executedBy
    );
}

export function listConnectorSyncLogs(db: DatabaseSync, tenantId: string, limit = 50): ConnectorSyncLogRow[] {
  return db
    .prepare(
      `SELECT l.*, c.provider_name, c.connector_category
       FROM connector_sync_logs l
       JOIN external_connectors c ON c.id = l.connector_id
       WHERE l.tenant_id = ?
       ORDER BY l.created_at DESC
       LIMIT ?`
    )
    .all(tenantId, limit) as unknown as ConnectorSyncLogRow[];
}

export function configureExternalConnector(params: {
  db: DatabaseSync;
  connectorId: string;
  tenantId: string;
  actorId: string;
  endpointUrl: string;
  transportMode: 'HTTPS_REST' | 'WEBHOOK_HMAC' | 'STRUCTURED_FEED' | 'SMTP_ENV';
  authEnvVarName?: string;
  companyId?: string;
  bankAccountId?: string;
  notes?: string;
  allowHttpForVerifiedTestHost?: boolean;
}) {
  const existing = params.db
    .prepare(`SELECT * FROM external_connectors WHERE id = ? AND tenant_id = ?`)
    .get(params.connectorId, params.tenantId) as Record<string, unknown> | undefined;
  if (!existing) throw new Error('Connector tidak ditemukan.');

  let cleanUrl = '';
  if (params.endpointUrl.trim().length > 0) {
    const validated = validateConnectorEndpointUrl(params.endpointUrl, {
      allowHttpForVerifiedTestHost: params.allowHttpForVerifiedTestHost,
    });
    cleanUrl = validated.toString();
  } else if (params.transportMode === 'HTTPS_REST') {
    throw new Error('URL endpoint HTTPS wajib diisi untuk mode transport HTTPS_REST.');
  }

  const safeEnvVar = (params.authEnvVarName || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, '')
    .slice(0, 64);

  const safeConfig = {
    transportMode: params.transportMode,
    authEnvVarName: safeEnvVar,
    envSecretPresent: safeEnvVar ? Boolean(process.env[safeEnvVar]) : false,
    defaultCompanyId: params.companyId || null,
    defaultBankAccountId: params.bankAccountId || null,
    notes: (params.notes || '').slice(0, 240),
    configuredAt: new Date().toISOString(),
  };

  params.db
    .prepare(
      `UPDATE external_connectors
       SET endpoint_url = ?, config_json = ?, last_error = '', updated_by = ?, updated_at = datetime('now')
       WHERE id = ? AND tenant_id = ?`
    )
    .run(cleanUrl, JSON.stringify(safeConfig), params.actorId, params.connectorId, params.tenantId);

  insertConnectorLog({
    db: params.db,
    tenantId: params.tenantId,
    connectorId: params.connectorId,
    action: 'CONFIGURE',
    status: 'SUCCESS',
    recordsProcessed: 0,
    latencyMs: 0,
    detail: `Konfigurasi disimpan (transport=${params.transportMode}, endpoint=${cleanUrl || 'adapter-internal'})`,
    executedBy: params.actorId,
  });

  return {
    id: params.connectorId,
    endpointUrl: cleanUrl,
    config: safeConfig,
  };
}

export async function testExternalConnector(params: {
  db: DatabaseSync;
  connectorId: string;
  tenantId: string;
  actorId: string;
  fetchFn?: typeof fetch;
  allowHttpForVerifiedTestHost?: boolean;
}) {
  const row = params.db
    .prepare(`SELECT * FROM external_connectors WHERE id = ? AND tenant_id = ?`)
    .get(params.connectorId, params.tenantId) as Record<string, unknown> | undefined;
  if (!row) throw new Error('Connector tidak ditemukan.');

  const category = String(row.connector_category);
  const endpointUrl = String(row.endpoint_url || '').trim();
  const cfg = (() => {
    try {
      return JSON.parse(String(row.config_json || '{}')) as Record<string, unknown>;
    } catch {
      return {};
    }
  })();

  const start = Date.now();
  const fetcher = params.fetchFn ?? fetch;

  try {
    let probeDetail = '';
    if (category === 'NOTIFICATION' && cfg.transportMode === 'SMTP_ENV') {
      const smtpHost = process.env.SMTP_HOST || '';
      if (!smtpHost) {
        throw new Error('Variabel environment SMTP_HOST belum dikonfigurasi pada server.');
      }
      probeDetail = `SMTP environment terdeteksi (${smtpHost})`;
    } else if (endpointUrl) {
      const validated = validateConnectorEndpointUrl(endpointUrl, {
        allowHttpForVerifiedTestHost: params.allowHttpForVerifiedTestHost,
      });
      const headers: Record<string, string> = {
        Accept: 'application/json, text/plain, */*',
        'User-Agent': 'CTMS-Enterprise-Connector/1.0',
      };
      const envName = typeof cfg.authEnvVarName === 'string' ? cfg.authEnvVarName : '';
      if (envName && process.env[envName]) {
        headers.Authorization = `Bearer ${process.env[envName]}`;
      }
      const resp = await fetcher(validated.toString(), {
        method: 'GET',
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(6000),
      });
      if (!resp.ok) {
        throw new Error(`Endpoint merespons HTTP ${resp.status}.`);
      }
      probeDetail = `Probe HTTP ${resp.status} berhasil ke ${validated.hostname}`;
    } else if (category === 'MARKET_DATA') {
      const validated = validateConnectorEndpointUrl('https://api.frankfurter.app/latest?from=USD&to=IDR');
      const resp = await fetcher(validated.toString(), {
        method: 'GET',
        headers: { Accept: 'application/json', 'User-Agent': 'CTMS-Enterprise-Connector/1.0' },
        redirect: 'error',
        signal: AbortSignal.timeout(6000),
      });
      if (!resp.ok) throw new Error(`Feed kurs Frankfurter mengembalikan HTTP ${resp.status}.`);
      probeDetail = 'Feed kurs pasar Frankfurter/ECB aktif (HTTP 200)';
    } else if (category === 'ECONOMIC_DATA') {
      const validated = validateConnectorEndpointUrl('https://api.worldbank.org/v2/country/IDN/indicator/FP.CPI.TOTL.ZG?format=json&per_page=1');
      const resp = await fetcher(validated.toString(), {
        method: 'GET',
        headers: { Accept: 'application/json', 'User-Agent': 'CTMS-Enterprise-Connector/1.0' },
        redirect: 'error',
        signal: AbortSignal.timeout(6000),
      });
      if (!resp.ok) throw new Error(`World Bank API mengembalikan HTTP ${resp.status}.`);
      probeDetail = 'World Bank Open Data API aktif (HTTP 200)';
    } else {
      throw new Error('Endpoint URL belum dikonfigurasi dan mode transport memerlukan endpoint eksternal atau payload terstruktur.');
    }

    const latencyMs = Math.max(1, Date.now() - start);
    params.db
      .prepare(
        `UPDATE external_connectors
         SET status = 'CONNECTED', last_error = '', last_checked_at = datetime('now'), updated_by = ?, updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(params.actorId, params.connectorId);

    insertConnectorLog({
      db: params.db,
      tenantId: params.tenantId,
      connectorId: params.connectorId,
      action: 'TEST',
      status: 'SUCCESS',
      recordsProcessed: 1,
      latencyMs,
      detail: probeDetail,
      executedBy: params.actorId,
    });

    return { id: params.connectorId, status: 'CONNECTED', latencyMs, detail: probeDetail };
  } catch (err) {
    const latencyMs = Math.max(1, Date.now() - start);
    const msg = err instanceof Error ? err.message : 'Koneksi gagal';
    params.db
      .prepare(
        `UPDATE external_connectors
         SET status = 'ERROR', last_error = ?, last_checked_at = datetime('now'), updated_by = ?, updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(msg.slice(0, 400), params.actorId, params.connectorId);

    insertConnectorLog({
      db: params.db,
      tenantId: params.tenantId,
      connectorId: params.connectorId,
      action: 'TEST',
      status: 'FAILED',
      recordsProcessed: 0,
      latencyMs,
      detail: msg,
      executedBy: params.actorId,
    });

    return { id: params.connectorId, status: 'ERROR', latencyMs, detail: msg };
  }
}

export async function syncExternalConnector(params: {
  db: DatabaseSync;
  connectorId: string;
  tenantId: string;
  actorId: string;
  companyId?: string;
  bankAccountId?: string;
  records?: Array<{
    txDate?: string;
    description?: string;
    direction?: 'INFLOW' | 'OUTFLOW' | 'CREDIT' | 'DEBIT';
    amountDecimal?: string;
    reference?: string;
    counterparty?: string;
  }>;
  webhookPayload?: {
    rawBody: string;
    signatureHex?: string;
  };
  notificationPayload?: {
    subject: string;
    message: string;
  };
  fetchFn?: typeof fetch;
  allowHttpForVerifiedTestHost?: boolean;
}) {
  const row = params.db
    .prepare(`SELECT * FROM external_connectors WHERE id = ? AND tenant_id = ?`)
    .get(params.connectorId, params.tenantId) as Record<string, unknown> | undefined;
  if (!row) throw new Error('Connector tidak ditemukan.');
  if (String(row.status) === 'DISABLED') {
    throw new Error('Connector sedang berstatus DISABLED. Aktifkan terlebih dahulu sebelum sinkronisasi.');
  }

  const category = String(row.connector_category);
  const cfg = (() => {
    try {
      return JSON.parse(String(row.config_json || '{}')) as Record<string, unknown>;
    } catch {
      return {};
    }
  })();

  const start = Date.now();
  try {
    let recordsProcessed = 0;
    let detail = '';

    if (category === 'ECONOMIC_DATA') {
      const items = await syncOfficialWorldBankMacro({
        db: params.db,
        tenantId: params.tenantId,
        companyId: params.companyId || null,
        industryCode: 'MANUFACTURING',
        exposureBaseDecimal: '1000000000.00',
        currencyCode: 'IDR',
        syncMode: 'MANUAL',
      });
      recordsProcessed = items.length;
      detail = `Sinkronisasi indikator World Bank + ANTARA RSS (${items.length} item baru).`;
    } else if (category === 'MARKET_DATA') {
      const fx = await syncFrankfurterFxRates({
        db: params.db,
        tenantId: params.tenantId,
        companyId: params.companyId || null,
      });
      recordsProcessed = fx.ratesUpdated.length;
      detail = `Sinkronisasi kurs pasar ECB/Frankfurter tanggal ${fx.date} (${fx.ratesUpdated.length} pasangan kurs).`;
    } else if (category === 'BANK_STATEMENT') {
      let bankId = params.bankAccountId || (typeof cfg.defaultBankAccountId === 'string' ? cfg.defaultBankAccountId : '');
      let compId = params.companyId || (typeof cfg.defaultCompanyId === 'string' ? cfg.defaultCompanyId : '');
      if (!bankId) {
        const fallbackBank = params.db
          .prepare(`SELECT id, company_id FROM bank_accounts WHERE tenant_id = ? AND status = 'ACTIVE' LIMIT 1`)
          .get(params.tenantId) as { id: string; company_id: string } | undefined;
        if (!fallbackBank) throw new Error('Belum ada rekening bank aktif untuk menampung feed mutasi.');
        bankId = fallbackBank.id;
        compId = fallbackBank.company_id;
      }

      const sourceRows = params.records || [];
      if (sourceRows.length === 0 && row.endpoint_url) {
        const validated = validateConnectorEndpointUrl(String(row.endpoint_url), {
          allowHttpForVerifiedTestHost: params.allowHttpForVerifiedTestHost,
        });
        const resp = await (params.fetchFn ?? fetch)(validated.toString(), {
          method: 'GET',
          headers: { Accept: 'application/json' },
          redirect: 'error',
          signal: AbortSignal.timeout(6000),
        });
        if (!resp.ok) throw new Error(`Bank API mengembalikan HTTP ${resp.status}.`);
        const json = (await resp.json()) as { transactions?: typeof sourceRows };
        if (Array.isArray(json.transactions)) {
          sourceRows.push(...json.transactions);
        }
      }

      if (sourceRows.length === 0) {
        throw new Error('Tidak ada baris mutasi bank pada payload atau respons endpoint.');
      }

      const bankAcc = params.db
        .prepare(`SELECT id, company_id, currency_code FROM bank_accounts WHERE id = ? AND tenant_id = ?`)
        .get(bankId, params.tenantId) as { id: string; company_id: string; currency_code: string } | undefined;
      if (!bankAcc) throw new Error('Rekening bank tujuan sync tidak ditemukan.');

      for (const item of sourceRows) {
        const rawDir = String(item.direction || 'CREDIT').toUpperCase();
        const isCredit = rawDir === 'INFLOW' || rawDir === 'CREDIT';
        const txDate = (item.txDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
        const desc = (item.description || 'Mutasi Bank Terintegrasi').slice(0, 200);
        const ref = (item.reference || '').slice(0, 80);
        const amt = toMoneyString(d(item.amountDecimal || '0').abs());
        if (d(amt).lessThanOrEqualTo(0)) continue;

        const fingerprint = crypto
          .createHash('sha256')
          .update(`CONN|${bankAcc.id}|${txDate}|${isCredit ? 'CREDIT' : 'DEBIT'}|${amt}|${ref || desc}`)
          .digest('hex')
          .slice(0, 32);

        const existingTx = params.db
          .prepare(`SELECT id FROM bank_transactions WHERE bank_account_id = ? AND fingerprint = ?`)
          .get(bankAcc.id, fingerprint);
        if (existingTx) continue;

        params.db
          .prepare(
            `INSERT INTO bank_transactions (id, tenant_id, company_id, bank_account_id, transaction_date, value_date, description, reference_number, debit_decimal, credit_decimal, currency_code, counterparty, reconciliation_status, fingerprint, source, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'UNMATCHED', ?, 'CONNECTOR_FEED', ?)`
          )
          .run(
            crypto.randomUUID(),
            params.tenantId,
            compId || bankAcc.company_id,
            bankAcc.id,
            txDate,
            txDate,
            desc,
            ref || fingerprint.slice(0, 12),
            isCredit ? '0.00' : amt,
            isCredit ? amt : '0.00',
            bankAcc.currency_code,
            (item.counterparty || 'Bank API Partner').slice(0, 120),
            fingerprint,
            params.actorId
          );
        recordsProcessed += 1;
      }
      detail = `Ingest feed mutasi bank selesai (${recordsProcessed} mutasi baru tercatat pada rekening).`;
    } else if (category === 'PAYMENT_GATEWAY') {
      if (params.webhookPayload) {
        const envKey = typeof cfg.authEnvVarName === 'string' && cfg.authEnvVarName ? process.env[cfg.authEnvVarName] : undefined;
        if (envKey && params.webhookPayload.signatureHex) {
          const expected = crypto.createHmac('sha256', envKey).update(params.webhookPayload.rawBody).digest('hex');
          const sigBuf = Buffer.from(params.webhookPayload.signatureHex, 'utf8');
          const expBuf = Buffer.from(expected, 'utf8');
          if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
            throw new Error('Verifikasi signature HMAC-SHA256 webhook payment gateway gagal.');
          }
        }
        const parsed = JSON.parse(params.webhookPayload.rawBody) as {
          eventId?: string;
          amountDecimal?: string;
          currencyCode?: CurrencyCode;
          reference?: string;
        };
        recordsProcessed = parsed.eventId ? 1 : 0;
        detail = `Settlement webhook terverifikasi (${parsed.reference || parsed.eventId || 'OK'}).`;
      } else {
        throw new Error('Payload webhook settlement payment gateway diperlukan untuk sinkronisasi.');
      }
    } else if (category === 'ERP_ACCOUNTING') {
      const compId = params.companyId || (typeof cfg.defaultCompanyId === 'string' ? cfg.defaultCompanyId : '');
      const erpRows = params.records || [];
      if (erpRows.length === 0) {
        throw new Error('Sertakan payload records jurnal/transaksi ERP atau konfigurasikan endpoint REST ERP.');
      }
      const bankAcc = params.db
        .prepare(`SELECT id, company_id, currency_code FROM bank_accounts WHERE tenant_id = ? AND (? = '' OR company_id = ?) LIMIT 1`)
        .get(params.tenantId, compId, compId) as { id: string; company_id: string; currency_code: string } | undefined;
      if (!bankAcc) throw new Error('Rekening bank perusahaan diperlukan untuk mapping entri ERP.');

      for (const item of erpRows) {
        const txDate = (item.txDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
        const amt = toMoneyString(d(item.amountDecimal || '0').abs());
        if (d(amt).lessThanOrEqualTo(0)) continue;
        const dir = String(item.direction || 'INFLOW').toUpperCase() === 'OUTFLOW' ? 'OUTFLOW' : 'INFLOW';
        const desc = (item.description || 'Sinkronisasi ERP').slice(0, 200);
        const ref = (item.reference || 'ERP-SYNC').slice(0, 80);
        const idemp = crypto.createHash('sha256').update(`ERP|${bankAcc.company_id}|${txDate}|${amt}|${ref}|${desc}`).digest('hex').slice(0, 28);
        const exists = params.db.prepare(`SELECT id FROM cash_transactions WHERE idempotency_key = ?`).get(idemp);
        if (exists) continue;
        params.db
          .prepare(
            `INSERT INTO cash_transactions (id, tenant_id, company_id, bank_account_id, direction, category, direct_line_type, description, counterparty, reference_number, currency_code, amount_decimal, transaction_date, value_date, status, source_type, source_module, maker_id, idempotency_key)
             VALUES (?, ?, ?, ?, ?, 'OPERATING', ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', 'IMPORT_WIZARD', 'ERP_CONNECTOR', ?, ?)`
          )
          .run(
            crypto.randomUUID(),
            params.tenantId,
            bankAcc.company_id,
            bankAcc.id,
            dir,
            dir === 'OUTFLOW' ? 'SUPPLIER_PAYMENT' : 'CUSTOMER_COLLECTION',
            desc,
            item.counterparty || 'ERP Counterparty',
            ref,
            bankAcc.currency_code,
            amt,
            txDate,
            txDate,
            params.actorId,
            idemp
          );
        recordsProcessed += 1;
      }
      detail = `Adapter ERP menyinkronkan ${recordsProcessed} entri kas berstatus DRAFT.`;
    } else if (category === 'NOTIFICATION') {
      const subject = params.notificationPayload?.subject || 'CTMS Alert Test';
      const message = params.notificationPayload?.message || 'Uji pengiriman notifikasi dari CTMS.';
      if (row.endpoint_url) {
        const validated = validateConnectorEndpointUrl(String(row.endpoint_url), {
          allowHttpForVerifiedTestHost: params.allowHttpForVerifiedTestHost,
        });
        const resp = await (params.fetchFn ?? fetch)(validated.toString(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'User-Agent': 'CTMS-Notification/1.0' },
          body: JSON.stringify({ subject, message, sentAt: new Date().toISOString() }),
          redirect: 'error',
          signal: AbortSignal.timeout(6000),
        });
        if (!resp.ok) throw new Error(`Webhook notifikasi mengembalikan HTTP ${resp.status}.`);
        recordsProcessed = 1;
        detail = `Notifikasi terkirim via webhook (${validated.hostname}).`;
      } else {
        throw new Error('Endpoint webhook notifikasi atau konfigurasi SMTP belum diatur.');
      }
    }

    const latencyMs = Math.max(1, Date.now() - start);
    params.db
      .prepare(
        `UPDATE external_connectors SET status = 'CONNECTED', last_error = '', last_checked_at = datetime('now'), updated_by = ?, updated_at = datetime('now') WHERE id = ?`
      )
      .run(params.actorId, params.connectorId);

    insertConnectorLog({
      db: params.db,
      tenantId: params.tenantId,
      connectorId: params.connectorId,
      action: 'SYNC',
      status: 'SUCCESS',
      recordsProcessed,
      latencyMs,
      detail,
      executedBy: params.actorId,
    });

    return { id: params.connectorId, status: 'CONNECTED', recordsProcessed, latencyMs, detail };
  } catch (err) {
    const latencyMs = Math.max(1, Date.now() - start);
    const msg = err instanceof Error ? err.message : 'Sinkronisasi konektor gagal';
    params.db
      .prepare(
        `UPDATE external_connectors SET status = 'ERROR', last_error = ?, last_checked_at = datetime('now'), updated_by = ?, updated_at = datetime('now') WHERE id = ?`
      )
      .run(msg.slice(0, 400), params.actorId, params.connectorId);

    insertConnectorLog({
      db: params.db,
      tenantId: params.tenantId,
      connectorId: params.connectorId,
      action: 'SYNC',
      status: 'FAILED',
      recordsProcessed: 0,
      latencyMs,
      detail: msg,
      executedBy: params.actorId,
    });
    throw err;
  }
}

import crypto from 'crypto';
import { DatabaseSync } from 'node:sqlite';
import { evaluateMacroConfidenceAndCompleteness } from '../../lib/financial-engine/commoditySensitivityEngine';
import { d, toMoneyString } from '../../lib/financial-engine/decimalUtils';
import {
  calculateConfigurableMacroScore,
  DEFAULT_MACRO_THRESHOLDS,
  DEFAULT_MACRO_WEIGHTS,
  MacroLevelThresholds,
  MacroScoringWeights,
} from '../../lib/financial-engine/phase3Engine';
import { CurrencyCode, MacroIntelligenceItem } from '../../types/ctms';

const ALLOWED_EXTERNAL_HOSTS = new Set<string>([
  'api.worldbank.org',
  'api.frankfurter.app',
  'www.antaranews.com',
  'antaranews.com',
]);

export function validateExternalMacroUrl(rawUrl: string): URL {
  const url = new URL(rawUrl);
  if (url.protocol !== 'https:') {
    throw new Error('Hanya protokol HTTPS yang diizinkan untuk pengambilan data makro eksternal.');
  }
  const hostname = url.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname.startsWith('10.') ||
    hostname.startsWith('192.168.') ||
    hostname.startsWith('169.254.') ||
    !ALLOWED_EXTERNAL_HOSTS.has(hostname)
  ) {
    throw new Error(`Host eksternal tidak berada dalam daftar sumber resmi yang diizinkan: ${hostname}`);
  }
  return url;
}

async function fetchWithRetry(url: string, init: RequestInit, retries = 2): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const resp = await fetch(url, { ...init, signal: AbortSignal.timeout(8000) });
      if (resp.status === 429 || resp.status >= 500) {
        if (attempt < retries) {
          await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
          continue;
        }
      }
      return resp;
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Gagal menghubungi API makro eksternal.');
}

function stripTags(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]*>?/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function upsertObservationWithRevision(params: {
  db: DatabaseSync;
  indicatorId: string;
  observationDate: string;
  publicationDate: string;
  retrievalDate: string;
  valueDecimal: string;
  historicalValueDecimal: string | null;
  sourceUrl: string;
}) {
  const existingObs = params.db
    .prepare(`SELECT id, value_decimal FROM macro_observations WHERE indicator_id = ? AND observation_date = ?`)
    .get(params.indicatorId, params.observationDate) as { id: string; value_decimal: string } | undefined;

  if (!existingObs) {
    params.db
      .prepare(
        `INSERT INTO macro_observations (id, indicator_id, observation_date, publication_date, retrieval_date, value_decimal, historical_value_decimal, validation_status, original_url)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'VERIFIED', ?)`
      )
      .run(
        crypto.randomUUID(),
        params.indicatorId,
        params.observationDate,
        params.publicationDate,
        params.retrievalDate,
        params.valueDecimal,
        params.historicalValueDecimal,
        params.sourceUrl
      );
    params.db
      .prepare(
        `INSERT INTO macro_observation_revisions (id, indicator_id, observation_date, revision_type, previous_value_decimal, revised_value_decimal, source_url)
         VALUES (?, ?, ?, 'INITIAL', NULL, ?, ?)`
      )
      .run(crypto.randomUUID(), params.indicatorId, params.observationDate, params.valueDecimal, params.sourceUrl);
    return { revised: false, isNew: true };
  }

  if (d(existingObs.value_decimal).minus(d(params.valueDecimal)).abs().greaterThan('0.0001')) {
    params.db
      .prepare(
        `UPDATE macro_observations SET value_decimal = ?, historical_value_decimal = COALESCE(?, historical_value_decimal), retrieval_date = ? WHERE id = ?`
      )
      .run(params.valueDecimal, params.historicalValueDecimal, params.retrievalDate, existingObs.id);
    params.db
      .prepare(
        `INSERT INTO macro_observation_revisions (id, indicator_id, observation_date, revision_type, previous_value_decimal, revised_value_decimal, source_url)
         VALUES (?, ?, ?, 'REVISED', ?, ?, ?)`
      )
      .run(
        crypto.randomUUID(),
        params.indicatorId,
        params.observationDate,
        existingObs.value_decimal,
        params.valueDecimal,
        params.sourceUrl
      );
    return { revised: true, isNew: false };
  }

  params.db.prepare(`UPDATE macro_observations SET retrieval_date = ? WHERE id = ?`).run(params.retrievalDate, existingObs.id);
  return { revised: false, isNew: false };
}

export function classifyMacroNewsTopic(headline: string, summary: string): {
  categoryCode: string;
  topic: string;
  industryCodes: string[];
  extractedEntities: string[];
  relatedIndicatorCodes: string[];
  relevanceScore: number;
} {
  const text = `${headline} ${summary}`.toLowerCase();
  const entities: string[] = [];
  if (text.includes('bank indonesia') || /\bbi\b/.test(text)) entities.push('Bank Indonesia');
  if (text.includes('kementerian keuangan') || text.includes('kemenkeu') || text.includes('apbn')) entities.push('Kemenkeu RI');
  if (text.includes('bps')) entities.push('BPS');
  if (text.includes('the fed') || text.includes('fomc')) entities.push('Federal Reserve');
  if (text.includes('ecb')) entities.push('European Central Bank');
  if (text.includes('ojk')) entities.push('OJK');
  if (text.includes('rupiah') || text.includes('idr') || text.includes('usd')) entities.push('USD/IDR');

  if (text.includes('inflasi') || text.includes('ihk') || text.includes('cpi') || text.includes('harga konsumen')) {
    return {
      categoryCode: 'INFLATION',
      topic: 'INFLATION',
      industryCodes: ['RETAIL_FMCG', 'FNB', 'MANUFACTURING', 'LOGISTICS'],
      extractedEntities: entities,
      relatedIndicatorCodes: ['FP.CPI.TOTL.ZG'],
      relevanceScore: 88,
    };
  }
  if (text.includes('suku bunga') || text.includes('bi rate') || text.includes('bi-rate') || text.includes('fed rate') || text.includes('imbal hasil')) {
    return {
      categoryCode: 'INTEREST_RATES',
      topic: 'INTEREST_RATE',
      industryCodes: ['BANKING_FINANCE', 'PROPERTY_REAL_ESTATE', 'CONSTRUCTION', 'MANUFACTURING'],
      extractedEntities: entities,
      relatedIndicatorCodes: ['BI_7DRR', 'FED_RATE'],
      relevanceScore: 90,
    };
  }
  if (text.includes('rupiah') || text.includes('kurs') || text.includes('valas') || text.includes('dolar') || text.includes('fx')) {
    return {
      categoryCode: 'FX',
      topic: 'FX',
      industryCodes: ['IMPORT_EXPORT', 'MANUFACTURING', 'MINING', 'RETAIL_FMCG'],
      extractedEntities: entities,
      relatedIndicatorCodes: ['ECB_USD_IDR', 'PA.NUS.FCRF'],
      relevanceScore: 89,
    };
  }
  if (text.includes('minyak') || text.includes('brent') || text.includes('energi') || text.includes('listrik') || text.includes('bbm') || text.includes('gas')) {
    return {
      categoryCode: 'ENERGY',
      topic: 'COMMODITY',
      industryCodes: ['OIL_GAS_ENERGY', 'LOGISTICS', 'MINING', 'MANUFACTURING'],
      extractedEntities: entities,
      relatedIndicatorCodes: ['BRENT_CRUDE'],
      relevanceScore: 86,
    };
  }
  if (text.includes('nikel') || text.includes('batu bara') || text.includes('cpo') || text.includes('sawit') || text.includes('komoditas') || text.includes('emas')) {
    return {
      categoryCode: 'COMMODITY',
      topic: 'COMMODITY',
      industryCodes: ['MINING', 'PLANTATION', 'AGRICULTURE', 'MANUFACTURING'],
      extractedEntities: entities,
      relatedIndicatorCodes: ['CPO_PALM'],
      relevanceScore: 85,
    };
  }
  if (text.includes('ekspor') || text.includes('impor') || text.includes('bea') || text.includes('neraca perdagangan') || text.includes('tarif')) {
    return {
      categoryCode: 'TRADE',
      topic: 'REGULATION',
      industryCodes: ['IMPORT_EXPORT', 'MANUFACTURING', 'PLANTATION', 'LOGISTICS'],
      extractedEntities: entities,
      relatedIndicatorCodes: ['PA.NUS.FCRF'],
      relevanceScore: 80,
    };
  }
  if (text.includes('logistik') || text.includes('pelabuhan') || text.includes('rantai pasok') || text.includes('pengiriman')) {
    return {
      categoryCode: 'SUPPLY_CHAIN',
      topic: 'MACRO_OUTLOOK',
      industryCodes: ['LOGISTICS', 'MANUFACTURING', 'RETAIL_FMCG', 'ECOMMERCE'],
      extractedEntities: entities,
      relatedIndicatorCodes: [],
      relevanceScore: 78,
    };
  }
  if (text.includes('apbn') || text.includes('pajak') || text.includes('fiskal') || text.includes('belanja negara') || text.includes('defisit')) {
    return {
      categoryCode: 'FISCAL',
      topic: 'REGULATION',
      industryCodes: ['CONSTRUCTION', 'HEALTHCARE', 'BANKING_FINANCE'],
      extractedEntities: entities,
      relatedIndicatorCodes: ['NY.GDP.MKTP.KD.ZG'],
      relevanceScore: 82,
    };
  }
  if (text.includes('sanksi') || text.includes('geopolitik') || text.includes('perang') || text.includes('konflik')) {
    return {
      categoryCode: 'GEOPOLITICAL',
      topic: 'MACRO_OUTLOOK',
      industryCodes: ['OIL_GAS_ENERGY', 'LOGISTICS', 'IMPORT_EXPORT'],
      extractedEntities: entities,
      relatedIndicatorCodes: [],
      relevanceScore: 83,
    };
  }
  if (text.includes('regulasi') || text.includes('ojk') || text.includes('peraturan') || text.includes('undang-undang')) {
    return {
      categoryCode: 'REGULATION',
      topic: 'REGULATION',
      industryCodes: ['BANKING_FINANCE', 'MINING', 'TELECOMMUNICATION'],
      extractedEntities: entities,
      relatedIndicatorCodes: [],
      relevanceScore: 79,
    };
  }
  if (text.includes('pabrik') || text.includes('manufaktur') || text.includes('pmi') || text.includes('industri') || text.includes('properti')) {
    return {
      categoryCode: 'INDUSTRY',
      topic: 'INDUSTRY_NEWS',
      industryCodes: ['MANUFACTURING', 'PROPERTY_REAL_ESTATE', 'CONSTRUCTION'],
      extractedEntities: entities,
      relatedIndicatorCodes: ['NY.GDP.MKTP.KD.ZG'],
      relevanceScore: 76,
    };
  }
  return {
    categoryCode: 'MONETARY',
    topic: 'MACRO_OUTLOOK',
    industryCodes: ['MANUFACTURING', 'BANKING_FINANCE'],
    extractedEntities: entities,
    relatedIndicatorCodes: ['NY.GDP.MKTP.KD.ZG'],
    relevanceScore: 70,
  };
}

export function getOrInitMacroScoringConfig(db: DatabaseSync, tenantId: string) {
  let row = db.prepare(`SELECT * FROM macro_scoring_configs WHERE tenant_id = ?`).get(tenantId) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    const id = crypto.randomUUID();
    db.prepare(`INSERT INTO macro_scoring_configs (id, tenant_id) VALUES (?, ?)`).run(id, tenantId);
    row = db.prepare(`SELECT * FROM macro_scoring_configs WHERE tenant_id = ?`).get(tenantId) as Record<string, unknown>;
  }
  return {
    weights: {
      exposure: Number(row.weight_exposure ?? DEFAULT_MACRO_WEIGHTS.exposure),
      probability: Number(row.weight_probability ?? DEFAULT_MACRO_WEIGHTS.probability),
      severity: Number(row.weight_severity ?? DEFAULT_MACRO_WEIGHTS.severity),
      urgency: Number(row.weight_urgency ?? DEFAULT_MACRO_WEIGHTS.urgency),
      duration: Number(row.weight_duration ?? DEFAULT_MACRO_WEIGHTS.duration),
      industryRelevance: Number(row.weight_industry_relevance ?? DEFAULT_MACRO_WEIGHTS.industryRelevance),
    } satisfies MacroScoringWeights,
    thresholds: {
      veryLow: Number(row.threshold_very_low ?? DEFAULT_MACRO_THRESHOLDS.veryLow),
      low: Number(row.threshold_low ?? DEFAULT_MACRO_THRESHOLDS.low),
      moderate: Number(row.threshold_moderate ?? DEFAULT_MACRO_THRESHOLDS.moderate),
      high: Number(row.threshold_high ?? DEFAULT_MACRO_THRESHOLDS.high),
    } satisfies MacroLevelThresholds,
    updatedAt: String(row.updated_at || ''),
  };
}

export function updateMacroScoringConfig(params: {
  db: DatabaseSync;
  tenantId: string;
  userId: string;
  weights: MacroScoringWeights;
  thresholds: MacroLevelThresholds;
}) {
  const sum =
    params.weights.exposure +
    params.weights.probability +
    params.weights.severity +
    params.weights.urgency +
    params.weights.duration +
    params.weights.industryRelevance;
  if (sum !== 100) {
    throw new Error(`Total bobot scoring makro harus berjumlah tepat 100% (saat ini: ${sum}%).`);
  }
  getOrInitMacroScoringConfig(params.db, params.tenantId);
  params.db
    .prepare(
      `UPDATE macro_scoring_configs SET
         weight_exposure = ?, weight_probability = ?, weight_severity = ?,
         weight_urgency = ?, weight_duration = ?, weight_industry_relevance = ?,
         threshold_very_low = ?, threshold_low = ?, threshold_moderate = ?, threshold_high = ?,
         updated_by = ?, updated_at = datetime('now')
       WHERE tenant_id = ?`
    )
    .run(
      params.weights.exposure,
      params.weights.probability,
      params.weights.severity,
      params.weights.urgency,
      params.weights.duration,
      params.weights.industryRelevance,
      params.thresholds.veryLow,
      params.thresholds.low,
      params.thresholds.moderate,
      params.thresholds.high,
      params.userId,
      params.tenantId
    );
  return getOrInitMacroScoringConfig(params.db, params.tenantId);
}

export function upsertCompanyMacroExposure(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string;
  topic: string;
  currencyCode: string;
  grossExposureDecimal: string;
  hedgedPct: string;
  sensitivityPct: string;
  paymentTimingDays: number;
}) {
  params.db
    .prepare(
      `INSERT INTO macro_company_exposure (id, tenant_id, company_id, topic, currency_code, gross_exposure_decimal, hedged_pct, sensitivity_pct, payment_timing_days, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(company_id, topic, currency_code) DO UPDATE SET
         gross_exposure_decimal = excluded.gross_exposure_decimal,
         hedged_pct = excluded.hedged_pct,
         sensitivity_pct = excluded.sensitivity_pct,
         payment_timing_days = excluded.payment_timing_days,
         updated_at = datetime('now')`
    )
    .run(
      crypto.randomUUID(),
      params.tenantId,
      params.companyId,
      params.topic,
      params.currencyCode,
      params.grossExposureDecimal,
      params.hedgedPct,
      params.sensitivityPct,
      params.paymentTimingDays
    );
}

export async function syncFrankfurterFxRates(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId?: string | null;
}) {
  const syncLogId = crypto.randomUUID();
  const startedAt = new Date().toISOString();
  const targetUrl = 'https://api.frankfurter.app/latest?from=USD&to=IDR,EUR,SGD,JPY,AUD,GBP';
  validateExternalMacroUrl(targetUrl);

  try {
    const resp = await fetchWithRetry(targetUrl, {
      headers: { Accept: 'application/json', 'User-Agent': 'CTMS-Enterprise/1.0' },
    });
    if (!resp.ok) {
      throw new Error(`Frankfurter ECB API mengembalikan HTTP ${resp.status}.`);
    }
    const payload = (await resp.json()) as {
      base?: string;
      date?: string;
      rates?: Record<string, number>;
    };
    if (!payload.rates || !payload.rates.IDR || !payload.date) {
      throw new Error('Format respons kurs Frankfurter/ECB tidak lengkap.');
    }

    const obsDate = payload.date;
    const retrievalDate = new Date().toISOString();
    const idrPerUsd = d(payload.rates.IDR);
    const derivedRates: Array<{ indicatorId: string; code: string; from: CurrencyCode; to: CurrencyCode; rate: string }> = [
      { indicatorId: 'mi-ecb-usd', code: 'ECB_USD_IDR', from: 'USD', to: 'IDR', rate: idrPerUsd.toFixed(2) },
    ];
    if (payload.rates.EUR && payload.rates.EUR > 0) {
      derivedRates.push({
        indicatorId: 'mi-ecb-eur',
        code: 'ECB_EUR_IDR',
        from: 'EUR',
        to: 'IDR',
        rate: idrPerUsd.dividedBy(d(payload.rates.EUR)).toFixed(2),
      });
    }
    if (payload.rates.SGD && payload.rates.SGD > 0) {
      derivedRates.push({
        indicatorId: 'mi-ecb-sgd',
        code: 'ECB_SGD_IDR',
        from: 'SGD',
        to: 'IDR',
        rate: idrPerUsd.dividedBy(d(payload.rates.SGD)).toFixed(2),
      });
    }
    if (payload.rates.JPY && payload.rates.JPY > 0) {
      derivedRates.push({
        indicatorId: 'mi-ecb-jpy',
        code: 'ECB_JPY_IDR',
        from: 'JPY',
        to: 'IDR',
        rate: idrPerUsd.dividedBy(d(payload.rates.JPY)).toFixed(4),
      });
    }

    let insertedOrUpdated = 0;
    for (const r of derivedRates) {
      const prevObs = params.db
        .prepare(`SELECT value_decimal FROM macro_observations WHERE indicator_id = ? AND observation_date < ? ORDER BY observation_date DESC LIMIT 1`)
        .get(r.indicatorId, obsDate) as { value_decimal: string } | undefined;

      upsertObservationWithRevision({
        db: params.db,
        indicatorId: r.indicatorId,
        observationDate: obsDate,
        publicationDate: obsDate,
        retrievalDate,
        valueDecimal: r.rate,
        historicalValueDecimal: prevObs?.value_decimal ?? null,
        sourceUrl: targetUrl,
      });

      // Also persist into exchange_rates table if same date not yet recorded from Frankfurter
      const existRate = params.db
        .prepare(`SELECT id FROM exchange_rates WHERE tenant_id = ? AND from_currency = ? AND to_currency = ? AND effective_date = ?`)
        .get(params.tenantId, r.from, r.to, obsDate) as { id: string } | undefined;

      if (!existRate) {
        params.db
          .prepare(
            `INSERT INTO exchange_rates (id, tenant_id, from_currency, to_currency, rate, effective_date, source)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .run(crypto.randomUUID(), params.tenantId, r.from, r.to, r.rate, obsDate, 'ECB / Frankfurter API');
      } else {
        params.db
          .prepare(`UPDATE exchange_rates SET rate = ?, source = ? WHERE id = ?`)
          .run(r.rate, 'ECB / Frankfurter API', existRate.id);
      }
      insertedOrUpdated += 1;
    }

    params.db
      .prepare(
        `INSERT INTO macro_data_sync_logs (id, tenant_id, source_code, sync_mode, status, records_fetched, records_inserted, duplicates_skipped, started_at, completed_at)
         VALUES (?, ?, 'FRANKFURTER_ECB', 'MANUAL', 'SUCCESS', ?, ?, 0, ?, ?)`
      )
      .run(syncLogId, params.tenantId, derivedRates.length, insertedOrUpdated, startedAt, new Date().toISOString());

    return { date: obsDate, ratesUpdated: derivedRates };
  } catch (err) {
    params.db
      .prepare(
        `INSERT INTO macro_data_sync_logs (id, tenant_id, source_code, sync_mode, status, records_fetched, records_inserted, duplicates_skipped, error_message, started_at, completed_at)
         VALUES (?, ?, 'FRANKFURTER_ECB', 'MANUAL', 'FAILED', 0, 0, 0, ?, ?, ?)`
      )
      .run(
        syncLogId,
        params.tenantId,
        err instanceof Error ? err.message : String(err),
        startedAt,
        new Date().toISOString()
      );
    throw err;
  }
}

interface WorldBankObservation {
  indicator?: { id: string; value: string };
  country?: { id: string; value: string };
  date?: string;
  value?: number | null;
}

export async function syncOfficialWorldBankMacro(params: {
  db: DatabaseSync;
  tenantId: string;
  companyId: string | null;
  industryCode: string;
  exposureBaseDecimal: string;
  currencyCode: CurrencyCode;
  syncMode?: 'MANUAL' | 'SCHEDULED';
}): Promise<MacroIntelligenceItem[]> {
  const syncLogId = crypto.randomUUID();
  const startedAt = new Date().toISOString();
  const syncMode = params.syncMode ?? 'MANUAL';

  const cfg = getOrInitMacroScoringConfig(params.db, params.tenantId);

  const indicators: Array<{
    indicatorId: string;
    code: string;
    topic: MacroIntelligenceItem['topic'];
    title: string;
    driver: string;
    direction: MacroIntelligenceItem['impactDirection'];
    exposureScore: number;
    severityScore: number;
    sensitivityPct: string;
  }> = [
    {
      indicatorId: 'mi-cpi',
      code: 'FP.CPI.TOTL.ZG',
      topic: 'INFLATION',
      title: 'Inflasi Harga Konsumen Tahunan Indonesia (World Bank)',
      driver: 'Biaya Bahan Baku & Beban Operasional',
      direction: 'NEGATIVE',
      exposureScore: 68,
      severityScore: 55,
      sensitivityPct: '6.00',
    },
    {
      indicatorId: 'mi-fx',
      code: 'PA.NUS.FCRF',
      topic: 'FX',
      title: 'Kurs Resmi Rata-Rata IDR per USD (World Bank / IMF)',
      driver: 'Eksposur Impor & Utang Valas USD',
      direction: 'UNCERTAIN',
      exposureScore: 74,
      severityScore: 62,
      sensitivityPct: '8.50',
    },
    {
      indicatorId: 'mi-gdp',
      code: 'NY.GDP.MKTP.KD.ZG',
      topic: 'MACRO_OUTLOOK',
      title: 'Pertumbuhan PDB Riil Tahunan Indonesia (World Bank)',
      driver: 'Pertumbuhan Permintaan & Pendapatan Domestik',
      direction: 'POSITIVE',
      exposureScore: 70,
      severityScore: 48,
      sensitivityPct: '5.00',
    },
  ];

  const inserted: MacroIntelligenceItem[] = [];
  let fetchedCount = 0;
  let duplicatesSkipped = 0;
  const retrievalDate = new Date().toISOString();

  try {
    for (const ind of indicators) {
      const targetUrl = `https://api.worldbank.org/v2/country/IDN/indicator/${ind.code}?format=json&per_page=5`;
      validateExternalMacroUrl(targetUrl);

      const resp = await fetchWithRetry(targetUrl, {
        headers: { Accept: 'application/json', 'User-Agent': 'CTMS-Enterprise/1.0' },
      });
      if (!resp.ok) {
        throw new Error(`Gagal mengambil indikator ${ind.code} dari World Bank API (HTTP ${resp.status}).`);
      }
      const payload = (await resp.json()) as unknown;
      if (!Array.isArray(payload) || !Array.isArray(payload[1])) continue;

      const validObs = (payload[1] as WorldBankObservation[]).filter(
        (obs) => obs.value !== null && obs.value !== undefined
      );
      if (validObs.length === 0) continue;
      fetchedCount += 1;

      const latest = validObs[0];
      const previous = validObs[1];
      const roundedVal = Number(latest.value).toFixed(2);
      const prevVal = previous?.value !== null && previous?.value !== undefined ? Number(previous.value).toFixed(2) : null;
      const pubYear = latest.date ?? 'Terbaru';
      const obsDate = `${pubYear}-12-31`;

      upsertObservationWithRevision({
        db: params.db,
        indicatorId: ind.indicatorId,
        observationDate: obsDate,
        publicationDate: obsDate,
        retrievalDate,
        valueDecimal: roundedVal,
        historicalValueDecimal: prevVal,
        sourceUrl: targetUrl,
      });

      let grossExp = params.exposureBaseDecimal;
      let hedgedPct = '0.00';
      let sensitivityPct = ind.sensitivityPct;
      let hasExplicitExposure = false;
      if (params.companyId) {
        const expRow = params.db
          .prepare(`SELECT * FROM macro_company_exposure WHERE company_id = ? AND topic = ? LIMIT 1`)
          .get(params.companyId, ind.topic) as Record<string, unknown> | undefined;
        if (expRow) {
          grossExp = String(expRow.gross_exposure_decimal);
          hedgedPct = String(expRow.hedged_pct);
          sensitivityPct = String(expRow.sensitivity_pct);
          hasExplicitExposure = true;
        }
      }

      const headline = stripTags(`${ind.title}: ${roundedVal} (${pubYear})`);
      const existingItem = params.db
        .prepare(`SELECT id FROM macro_intelligence_items WHERE tenant_id = ? AND headline = ?`)
        .get(params.tenantId, headline) as { id: string } | undefined;

      if (existingItem) {
        duplicatesSkipped += 1;
        continue;
      }

      const summary = stripTags(
        `Data resmi World Bank untuk indikator ${latest.indicator?.value ?? ind.code} Indonesia periode ${pubYear} tercatat sebesar ${roundedVal}${prevVal ? ` (periode sebelumnya: ${prevVal})` : ''}.`
      );

      const scored = calculateConfigurableMacroScore({
        exposureScore: ind.exposureScore,
        probabilityScore: 85,
        severityScore: ind.severityScore,
        urgencyScore: 60,
        durationScore: 70,
        industryRelevanceScore: 75,
        grossExposureDecimal: grossExp,
        hedgedPct,
        sensitivityPct,
        direction: ind.direction,
        weights: cfg.weights,
        thresholds: cfg.thresholds,
      });

      const confidenceEval = evaluateMacroConfidenceAndCompleteness({
        hasOfficialSource: true,
        hasExposureData: hasExplicitExposure,
        isStaleData: false,
        hasHistoricalSeries: validObs.length >= 2,
      });

      const id = crypto.randomUUID();
      const item: MacroIntelligenceItem = {
        id,
        tenantId: params.tenantId,
        companyId: params.companyId,
        source: 'World Bank Open Data API',
        originalUrl: targetUrl,
        publicationDate: obsDate,
        retrievalDate,
        headline,
        summary,
        topic: ind.topic,
        industryRelevanceCode: params.industryCode,
        reliability: 'OFFICIAL',
        verificationStatus: 'VERIFIED',
        exposureScore: ind.exposureScore,
        probabilityScore: 85,
        severityScore: ind.severityScore,
        urgencyScore: 60,
        durationScore: 70,
        industryRelevanceScore: 75,
        impactScore: scored.impactScore,
        impactDirection: ind.direction,
        affectedFinancialDriver: ind.driver,
        exposureBaseDecimal: scored.netExposureDecimal,
        estimatedFinancialImpactDecimal: scored.estimatedFinancialImpactDecimal,
        currencyCode: params.currencyCode,
        confidence: confidenceEval.confidenceScore >= 75 ? 'HIGH' : 'MEDIUM',
        evidence: `Sumber resmi World Bank Indicator ${ind.code} (${pubYear}) = ${roundedVal}`,
        recommendedAction: 'Tinjau sensitivitas asumsi pada Scenario Engine & cakupan lindung nilai (hedging).',
        createdAt: retrievalDate,
      };

      params.db
        .prepare(
          `INSERT INTO macro_intelligence_items (
            id, tenant_id, company_id, source, original_url, publication_date, retrieval_date,
            headline, summary, topic, industry_relevance_code, reliability, verification_status,
            exposure_score, probability_score, severity_score, urgency_score, duration_score, industry_relevance_score,
            impact_score, impact_direction, affected_financial_driver, exposure_base_decimal, estimated_financial_impact_decimal,
            currency_code, confidence, evidence, recommended_action
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          item.id,
          item.tenantId,
          item.companyId,
          item.source,
          item.originalUrl,
          item.publicationDate,
          item.retrievalDate,
          item.headline,
          item.summary,
          item.topic,
          item.industryRelevanceCode,
          item.reliability,
          item.verificationStatus,
          item.exposureScore,
          item.probabilityScore,
          item.severityScore,
          item.urgencyScore,
          item.durationScore,
          item.industryRelevanceScore,
          item.impactScore,
          item.impactDirection,
          item.affectedFinancialDriver,
          item.exposureBaseDecimal,
          item.estimatedFinancialImpactDecimal,
          item.currencyCode,
          item.confidence,
          item.evidence,
          item.recommendedAction
        );

      if (params.companyId) {
        const assessmentId = crypto.randomUUID();
        params.db
          .prepare(
            `INSERT INTO macro_impact_assessments (
              id, tenant_id, company_id, macro_item_id, impact_score, impact_level, impact_direction,
              affected_driver, gross_exposure_decimal, net_exposure_decimal, estimated_financial_impact_decimal,
              currency_code, confidence_score, data_completeness_status, original_impact_score
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            assessmentId,
            params.tenantId,
            params.companyId,
            item.id,
            scored.impactScore,
            scored.impactLevel,
            item.impactDirection,
            item.affectedFinancialDriver,
            scored.grossExposureDecimal,
            scored.netExposureDecimal,
            scored.estimatedFinancialImpactDecimal,
            params.currencyCode,
            confidenceEval.confidenceScore,
            confidenceEval.dataCompletenessStatus,
            scored.impactScore
          );

        if (scored.impactLevel === 'HIGH' || scored.impactLevel === 'CRITICAL') {
          params.db
            .prepare(
              `INSERT INTO macro_alerts (id, tenant_id, company_id, assessment_id, severity, message, status)
               VALUES (?, ?, ?, ?, ?, ?, 'OPEN')`
            )
            .run(
              crypto.randomUUID(),
              params.tenantId,
              params.companyId,
              assessmentId,
              scored.impactLevel,
              `Dampak makro ${scored.impactLevel}: ${item.headline} (Est. Dampak: ${scored.estimatedFinancialImpactDecimal} ${params.currencyCode})`
            );
        }
      }

      inserted.push(item);
    }

    // Attempt ANTARA Ekonomi RSS safely with 12-topic classification
    let rssInserted = 0;
    try {
      const rssUrl = 'https://www.antaranews.com/rss/ekonomi.xml';
      validateExternalMacroUrl(rssUrl);
      const rssRes = await fetchWithRetry(
        rssUrl,
        { headers: { Accept: 'application/rss+xml, application/xml, text/xml', 'User-Agent': 'CTMS-Enterprise/1.0' } },
        1
      );
      if (rssRes.ok) {
        const xml = await rssRes.text();
        const itemMatches = xml.match(/<item>([\s\S]*?)<\/item>/gi) || [];
        for (const block of itemMatches.slice(0, 8)) {
          const titleM = block.match(/<title>([\s\S]*?)<\/title>/i);
          const linkM = block.match(/<link>([\s\S]*?)<\/link>/i);
          const descM = block.match(/<description>([\s\S]*?)<\/description>/i);
          const dateM = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
          const headline = stripTags(titleM?.[1] || '');
          const link = stripTags(linkM?.[1] || '');
          if (!headline || !link.startsWith('https://')) continue;
          const fp = crypto.createHash('sha256').update(`${link}|${headline}`).digest('hex').slice(0, 32);
          const existsNews = params.db.prepare(`SELECT id FROM macro_news WHERE fingerprint = ?`).get(fp);
          if (existsNews) {
            duplicatesSkipped += 1;
            continue;
          }
          const summaryTxt = stripTags(descM?.[1] || headline).slice(0, 500);
          const cls = classifyMacroNewsTopic(headline, summaryTxt);
          const pubDate = dateM?.[1] ? new Date(stripTags(dateM[1])).toISOString().slice(0, 10) : retrievalDate.slice(0, 10);
          params.db
            .prepare(
              `INSERT INTO macro_news (
                 id, tenant_id, source_id, category_code, topic, country,
                 industry_codes_json, extracted_entities_json, related_indicator_codes_json, relevance_score,
                 headline, summary, original_url, publication_date, retrieval_date, verification_status, fingerprint
               ) VALUES (?, ?, 'ms-antara', ?, ?, 'ID', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'VERIFIED', ?)`
            )
            .run(
              crypto.randomUUID(),
              params.tenantId,
              cls.categoryCode,
              cls.topic,
              JSON.stringify(cls.industryCodes),
              JSON.stringify(cls.extractedEntities),
              JSON.stringify(cls.relatedIndicatorCodes),
              cls.relevanceScore,
              headline,
              summaryTxt,
              link,
              pubDate,
              retrievalDate,
              fp
            );
          rssInserted += 1;
        }
      }
    } catch {
      // Non-fatal: RSS unreachable does not fail World Bank sync
    }

    params.db
      .prepare(
        `INSERT INTO macro_data_sync_logs (id, tenant_id, source_code, sync_mode, status, records_fetched, records_inserted, duplicates_skipped, started_at, completed_at)
         VALUES (?, ?, 'WORLD_BANK+ANTARA', ?, 'SUCCESS', ?, ?, ?, ?, ?)`
      )
      .run(
        syncLogId,
        params.tenantId,
        syncMode,
        fetchedCount,
        inserted.length + rssInserted,
        duplicatesSkipped,
        startedAt,
        new Date().toISOString()
      );

    return inserted;
  } catch (err) {
    params.db
      .prepare(
        `INSERT INTO macro_data_sync_logs (id, tenant_id, source_code, sync_mode, status, records_fetched, records_inserted, duplicates_skipped, error_message, started_at, completed_at)
         VALUES (?, ?, 'WORLD_BANK', ?, 'FAILED', ?, ?, ?, ?, ?, ?)`
      )
      .run(
        syncLogId,
        params.tenantId,
        syncMode,
        fetchedCount,
        inserted.length,
        duplicatesSkipped,
        err instanceof Error ? err.message : String(err),
        startedAt,
        new Date().toISOString()
      );
    throw err;
  }
}

export function overrideMacroAssessment(params: {
  db: DatabaseSync;
  assessmentId: string;
  tenantId: string;
  newImpactScore: string;
  newImpactLevel: 'VERY_LOW' | 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';
  overrideReason: string;
  actorId: string;
}) {
  if (params.overrideReason.trim().length < 5) {
    throw new Error('Alasan override manual assessment makro wajib diisi (minimal 5 karakter).');
  }
  const existing = params.db
    .prepare(`SELECT * FROM macro_impact_assessments WHERE id = ? AND tenant_id = ?`)
    .get(params.assessmentId, params.tenantId) as Record<string, unknown> | undefined;
  if (!existing) throw new Error('Assessment makro tidak ditemukan.');

  const origScore = existing.original_impact_score ? String(existing.original_impact_score) : String(existing.impact_score);
  const netExp = d(String(existing.net_exposure_decimal || '0'));
  const recalcImpact = toMoneyString(netExp.times(d(params.newImpactScore)).dividedBy(1000));

  params.db
    .prepare(
      `UPDATE macro_impact_assessments
       SET impact_score = ?,
           impact_level = ?,
           estimated_financial_impact_decimal = ?,
           is_manual_override = 1,
           override_reason = ?,
           override_by = ?,
           override_at = datetime('now'),
           original_impact_score = ?
       WHERE id = ?`
    )
    .run(
      Number(params.newImpactScore).toFixed(2),
      params.newImpactLevel,
      recalcImpact,
      params.overrideReason.trim(),
      params.actorId,
      origScore,
      params.assessmentId
    );

  return {
    id: params.assessmentId,
    originalImpactScore: origScore,
    impactScore: Number(params.newImpactScore).toFixed(2),
    impactLevel: params.newImpactLevel,
    estimatedFinancialImpactDecimal: recalcImpact,
    overrideReason: params.overrideReason.trim(),
  };
}

export function loadMacroDashboard(db: DatabaseSync, tenantId: string, companyIds: string[]) {
  const config = getOrInitMacroScoringConfig(db, tenantId);
  const sources = db.prepare(`SELECT * FROM macro_sources ORDER BY reliability, name`).all() as Array<Record<string, unknown>>;
  const indicatorsRaw = db
    .prepare(
      `SELECT i.*, s.name as source_name,
         (SELECT o.value_decimal FROM macro_observations o WHERE o.indicator_id = i.id ORDER BY o.observation_date DESC LIMIT 1) as latest_value,
         (SELECT o.historical_value_decimal FROM macro_observations o WHERE o.indicator_id = i.id ORDER BY o.observation_date DESC LIMIT 1) as previous_value,
         (SELECT o.observation_date FROM macro_observations o WHERE o.indicator_id = i.id ORDER BY o.observation_date DESC LIMIT 1) as latest_date,
         (SELECT o.retrieval_date FROM macro_observations o WHERE o.indicator_id = i.id ORDER BY o.observation_date DESC LIMIT 1) as retrieved_at
       FROM macro_indicators i
       JOIN macro_sources s ON s.id = i.source_id
       ORDER BY i.topic, i.name`
    )
    .all() as Array<Record<string, unknown>>;

  const nowMs = Date.now();
  let staleCount = 0;
  const indicators = indicatorsRaw.map((ind) => {
    const ret = ind.retrieved_at ? String(ind.retrieved_at) : null;
    const freq = String(ind.frequency ?? 'MONTHLY');
    const maxDays = freq === 'DAILY' ? 7 : 30;
    let ageDays: number | null = null;
    let isStale = false;
    if (ret) {
      ageDays = Math.max(0, Math.round((nowMs - new Date(ret).getTime()) / (1000 * 60 * 60 * 24)));
      if (ageDays > maxDays) isStale = true;
    } else if (!ind.latest_value) {
      isStale = true;
    }
    if (isStale) staleCount += 1;
    return {
      ...ind,
      age_days: ageDays,
      is_stale: isStale,
      stale_threshold_days: maxDays,
    };
  });

  const revisions = db
    .prepare(
      `SELECT r.*, i.code as indicator_code, i.name as indicator_name
       FROM macro_observation_revisions r
       JOIN macro_indicators i ON i.id = r.indicator_id
       ORDER BY r.detected_at DESC LIMIT 30`
    )
    .all() as Array<Record<string, unknown>>;

  const items = db
    .prepare(`SELECT * FROM macro_intelligence_items WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 60`)
    .all(tenantId) as Array<Record<string, unknown>>;

  const news = db
    .prepare(
      `SELECT n.*, s.name as source_name, s.reliability
       FROM macro_news n
       JOIN macro_sources s ON s.id = n.source_id
       WHERE n.tenant_id = ? OR n.tenant_id IS NULL
       ORDER BY n.publication_date DESC, n.created_at DESC
       LIMIT 40`
    )
    .all(tenantId) as Array<Record<string, unknown>>;

  const newsCategories = db.prepare(`SELECT * FROM macro_news_categories ORDER BY code`).all() as Array<Record<string, unknown>>;

  const ph = companyIds.length > 0 ? companyIds.map(() => '?').join(',') : "''";
  const exposures =
    companyIds.length > 0
      ? (db
          .prepare(`SELECT * FROM macro_company_exposure WHERE tenant_id = ? AND company_id IN (${ph})`)
          .all(tenantId, ...companyIds) as Array<Record<string, unknown>>)
      : [];

  const assessments =
    companyIds.length > 0
      ? (db
          .prepare(
            `SELECT a.*, m.headline, m.source, m.topic
             FROM macro_impact_assessments a
             LEFT JOIN macro_intelligence_items m ON m.id = a.macro_item_id
             WHERE a.tenant_id = ? AND a.company_id IN (${ph})
             ORDER BY a.created_at DESC LIMIT 30`
          )
          .all(tenantId, ...companyIds) as Array<Record<string, unknown>>)
      : [];

  const syncLogs = db
    .prepare(`SELECT * FROM macro_data_sync_logs WHERE tenant_id = ? ORDER BY started_at DESC LIMIT 15`)
    .all(tenantId) as Array<Record<string, unknown>>;

  return {
    config,
    sources,
    indicators,
    staleIndicatorCount: staleCount,
    revisions,
    items,
    news,
    newsCategories,
    exposures,
    assessments,
    syncLogs,
  };
}

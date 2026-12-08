import Decimal from 'decimal.js';
import { CurrencyCode, ExchangeRate } from '../../types/ctms';
import { CurrencyConversionDetail } from './calculation-types';
import { d, roundMoney, roundRate } from './rounding';

export interface RateResolution {
  rate: Decimal;
  rateDate: string | null;
  method: 'IDENTITY' | 'DIRECT' | 'INVERSE' | 'TRIANGULATED';
}

export function tryResolveExchangeRate(
  fromCurrency: CurrencyCode,
  toCurrency: CurrencyCode,
  rates: ExchangeRate[],
  asOfDate?: string
): RateResolution | null {
  if (fromCurrency === toCurrency) {
    return { rate: new Decimal(1), rateDate: asOfDate ?? null, method: 'IDENTITY' };
  }

  const eligible = asOfDate ? rates.filter((r) => r.effectiveDate <= asOfDate) : rates;
  const pool = eligible.length > 0 ? eligible : rates;

  const direct = pool
    .filter((r) => r.fromCurrency === fromCurrency && r.toCurrency === toCurrency)
    .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))[0];
  if (direct && d(direct.rate).greaterThan(0)) {
    return { rate: d(direct.rate), rateDate: direct.effectiveDate, method: 'DIRECT' };
  }

  const inverse = pool
    .filter((r) => r.fromCurrency === toCurrency && r.toCurrency === fromCurrency)
    .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))[0];
  if (inverse && d(inverse.rate).greaterThan(0)) {
    return { rate: new Decimal(1).dividedBy(d(inverse.rate)), rateDate: inverse.effectiveDate, method: 'INVERSE' };
  }

  const pivots: CurrencyCode[] = ['IDR', 'USD'];
  for (const pivot of pivots) {
    if (pivot !== fromCurrency && pivot !== toCurrency) {
      const r1 = pool
        .filter((r) => r.fromCurrency === fromCurrency && r.toCurrency === pivot)
        .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))[0];
      const r2 = pool
        .filter((r) => r.fromCurrency === pivot && r.toCurrency === toCurrency)
        .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))[0];
      if (r1 && r2 && d(r1.rate).greaterThan(0) && d(r2.rate).greaterThan(0)) {
        return {
          rate: d(r1.rate).times(d(r2.rate)),
          rateDate: r1.effectiveDate <= r2.effectiveDate ? r1.effectiveDate : r2.effectiveDate,
          method: 'TRIANGULATED',
        };
      }
      const r1Inv = pool
        .filter((r) => r.fromCurrency === pivot && r.toCurrency === fromCurrency)
        .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))[0];
      const r2Inv = pool
        .filter((r) => r.fromCurrency === toCurrency && r.toCurrency === pivot)
        .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))[0];
      if (r1 && r2Inv && d(r2Inv.rate).greaterThan(0)) {
        return {
          rate: d(r1.rate).dividedBy(d(r2Inv.rate)),
          rateDate: r1.effectiveDate,
          method: 'TRIANGULATED',
        };
      }
      if (r1Inv && r2 && d(r1Inv.rate).greaterThan(0)) {
        return {
          rate: d(r2.rate).dividedBy(d(r1Inv.rate)),
          rateDate: r2.effectiveDate,
          method: 'TRIANGULATED',
        };
      }
    }
  }

  return null;
}

export function convertCurrencySafe(
  amount: string | number | Decimal,
  fromCurrency: CurrencyCode,
  toCurrency: CurrencyCode,
  rates: ExchangeRate[],
  asOfDate?: string
): CurrencyConversionDetail {
  const sourceAmt = d(amount);
  const res = tryResolveExchangeRate(fromCurrency, toCurrency, rates, asOfDate);
  if (!res) {
    return {
      sourceCurrency: fromCurrency,
      sourceAmount: roundMoney(sourceAmt),
      baseCurrency: toCurrency,
      exchangeRate: null,
      rateDate: null,
      conversionMethod: 'UNAVAILABLE',
      convertedAmount: null,
    };
  }
  return {
    sourceCurrency: fromCurrency,
    sourceAmount: roundMoney(sourceAmt),
    baseCurrency: toCurrency,
    exchangeRate: roundRate(res.rate),
    rateDate: res.rateDate,
    conversionMethod: res.method,
    convertedAmount: roundMoney(sourceAmt.times(res.rate)),
  };
}

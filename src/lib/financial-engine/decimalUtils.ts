import Decimal from 'decimal.js';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export function d(value: string | number | Decimal | null | undefined): Decimal {
  if (value === null || value === undefined || value === '') {
    return new Decimal(0);
  }
  return new Decimal(value);
}

export function add(a: string | number | Decimal, b: string | number | Decimal): Decimal {
  return d(a).plus(d(b));
}

export function sub(a: string | number | Decimal, b: string | number | Decimal): Decimal {
  return d(a).minus(d(b));
}

export function mul(a: string | number | Decimal, b: string | number | Decimal): Decimal {
  return d(a).times(d(b));
}

export function safeDiv(
  numerator: string | number | Decimal,
  denominator: string | number | Decimal
): Decimal | null {
  const den = d(denominator);
  if (den.isZero()) return null;
  return d(numerator).dividedBy(den);
}

export function toMoneyString(value: Decimal | string | number, decimals = 2): string {
  return d(value).toFixed(decimals);
}

export function toRatioString(value: Decimal | null, decimals = 2): string | null {
  if (value === null) return null;
  return value.toFixed(decimals);
}

export function formatCurrencyDisplay(amountStr: string, currencyCode: string): string {
  const num = Number(d(amountStr).toFixed(2));
  const locale = currencyCode === 'IDR' ? 'id-ID' : 'en-US';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: currencyCode,
    maximumFractionDigits: currencyCode === 'IDR' ? 0 : 2,
  }).format(num);
}

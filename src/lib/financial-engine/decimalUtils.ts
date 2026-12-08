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

function groupThousands(intDigits: string, separator: string): string {
  return intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, separator);
}

/**
 * Formats an Indonesian Rupiah nominal according to EYD V & Indonesian accounting convention:
 * - Symbol `Rp` without trailing period or space (e.g. `Rp1.500.000`, `-Rp1.500.000`)
 * - Dot (`.`) thousand separator, comma (`,`) decimal separator
 * - Uses Decimal.js directly to avoid floating-point precision loss on large enterprise amounts
 */
export function formatIdrNominal(
  amount: string | number | Decimal | null | undefined,
  options?: { showDecimals?: 'auto' | 'always' | 'never' }
): string {
  const mode = options?.showDecimals ?? 'auto';
  let val: Decimal;
  try {
    val = d(amount);
  } catch {
    return 'Rp0';
  }
  if (!val.isFinite()) return 'N/A';

  const rounded =
    mode === 'never'
      ? val.toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
      : val.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  if (rounded.isZero()) {
    return mode === 'always' ? 'Rp0,00' : 'Rp0';
  }

  const sign = rounded.isNegative() ? '-' : '';
  const fixed = rounded.abs().toFixed(mode === 'never' ? 0 : 2);
  const [intPart, decPart] = fixed.split('.');
  const formattedInt = groupThousands(intPart, '.');

  if (mode === 'always') {
    return `${sign}Rp${formattedInt},${decPart ?? '00'}`;
  }
  if (mode === 'auto' && decPart && decPart !== '00') {
    return `${sign}Rp${formattedInt},${decPart}`;
  }
  return `${sign}Rp${formattedInt}`;
}

export function formatCurrencyDisplay(amountStr: string | number | Decimal | null | undefined, currencyCode: string): string {
  const code = String(currencyCode || 'IDR').toUpperCase();
  if (code === 'IDR') {
    return formatIdrNominal(amountStr, { showDecimals: 'auto' });
  }
  let val: Decimal;
  try {
    val = d(amountStr);
  } catch {
    return `${code} 0`;
  }
  if (!val.isFinite()) return 'N/A';
  const normalized = val.isZero() ? new Decimal(0) : val;
  const num = Number(normalized.toFixed(code === 'JPY' ? 0 : 2));
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: code,
      minimumFractionDigits: code === 'JPY' ? 0 : 2,
      maximumFractionDigits: code === 'JPY' ? 0 : 2,
    }).format(num);
  } catch {
    return `${code} ${num.toLocaleString('en-US', { maximumFractionDigits: code === 'JPY' ? 0 : 2 })}`;
  }
}


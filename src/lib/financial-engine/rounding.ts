import Decimal from 'decimal.js';
import { d, toMoneyString, toRatioString } from './decimalUtils';
import { FinancialCalculationError } from './calculation-errors';

export { d, toMoneyString, toRatioString };

export function parseStrictDecimal(value: string | number | Decimal, fieldName = 'amount'): Decimal {
  try {
    const parsed = d(value);
    if (!parsed.isFinite()) {
      throw new FinancialCalculationError('INVALID_DECIMAL_INPUT', `Nilai ${fieldName} tidak valid.`);
    }
    return parsed;
  } catch (err) {
    if (err instanceof FinancialCalculationError) throw err;
    throw new FinancialCalculationError('INVALID_DECIMAL_INPUT', `Format desimal ${fieldName} tidak valid.`);
  }
}

export function roundMoney(value: string | number | Decimal, decimalPlaces = 2): string {
  return d(value).toDecimalPlaces(decimalPlaces, Decimal.ROUND_HALF_UP).toFixed(decimalPlaces);
}

export function roundRate(value: string | number | Decimal, decimalPlaces = 8): string {
  return d(value).toDecimalPlaces(decimalPlaces, Decimal.ROUND_HALF_UP).toFixed(decimalPlaces);
}

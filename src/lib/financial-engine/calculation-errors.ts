export type CalculationErrorCode =
  | 'CURRENCY_RATE_MISSING'
  | 'INVALID_DECIMAL_INPUT'
  | 'NEGATIVE_AMOUNT_NOT_ALLOWED'
  | 'CURRENCY_MISMATCH'
  | 'INSUFFICIENT_DATA';

export class FinancialCalculationError extends Error {
  readonly code: CalculationErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(code: CalculationErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'FinancialCalculationError';
    this.code = code;
    this.details = details;
  }
}

import { DatabaseSync } from 'node:sqlite';
import {
  calculateBudgetVariance,
  calculateCashFlowHybrid,
  calculateCashPosition,
  calculateProfitabilityLiquidity,
  calculateTreasuryMetrics,
  calculateWorkingCapital,
  convertAmount,
} from '../../lib/financial-engine/calculations';
import { toMoneyString } from '../../lib/financial-engine/decimalUtils';
import {
  ArApItem,
  BankAccount,
  BudgetLine,
  CashTransaction,
  Company,
  CurrencyCode,
  ExchangeRate,
  FinancialStatementInput,
  TreasuryInstrument,
} from '../../types/ctms';
import Decimal from 'decimal.js';

export function mapCompanyRow(r: Record<string, unknown>): Company {
  return {
    id: String(r.id),
    tenantId: String(r.tenant_id),
    groupId: String(r.group_id),
    name: String(r.name),
    legalEntityName: String(r.legal_entity_name),
    taxId: String(r.tax_id ?? ''),
    code: String(r.code),
    industryCode: String(r.industry_code),
    baseCurrency: String(r.base_currency) as CurrencyCode,
    fiscalYearStartMonth: Number(r.fiscal_year_start_month),
    isDemo: Number(r.is_demo) === 1,
    createdAt: String(r.created_at),
  };
}

export function loadExchangeRates(db: DatabaseSync, tenantId: string): ExchangeRate[] {
  const rows = db
    .prepare(`SELECT * FROM exchange_rates WHERE tenant_id = ? ORDER BY effective_date DESC`)
    .all(tenantId) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    tenantId: String(r.tenant_id),
    fromCurrency: String(r.from_currency) as CurrencyCode,
    toCurrency: String(r.to_currency) as CurrencyCode,
    rate: String(r.rate),
    effectiveDate: String(r.effective_date),
    source: String(r.source),
    createdAt: String(r.created_at),
  }));
}

export function loadBankAccounts(
  db: DatabaseSync,
  tenantId: string,
  companyIds: string[],
  canViewFullAccountNumber = true
): BankAccount[] {
  if (companyIds.length === 0) return [];
  const placeholders = companyIds.map(() => '?').join(',');
  const rows = db
    .prepare(`SELECT * FROM bank_accounts WHERE tenant_id = ? AND company_id IN (${placeholders}) ORDER BY created_at DESC`)
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;
  return rows.map((r) => {
    const masked = r.account_number_masked ? String(r.account_number_masked) : '****';
    const rawNum = String(r.account_number || masked);
    return {
      id: String(r.id),
      tenantId: String(r.tenant_id),
      companyId: String(r.company_id),
      branchId: r.branch_id ? String(r.branch_id) : null,
      bankMasterId: r.bank_master_id ? String(r.bank_master_id) : null,
      accountName: String(r.account_name),
      bankName: String(r.bank_name),
      accountHolder: r.account_holder ? String(r.account_holder) : '',
      description: r.description ? String(r.description) : '',
      accountNumber: canViewFullAccountNumber ? rawNum : masked,
      accountNumberMasked: masked,
      accountType: String(r.account_type) as BankAccount['accountType'],
      currencyCode: String(r.currency_code) as CurrencyCode,
      openingBalanceDecimal: r.opening_balance_decimal ? String(r.opening_balance_decimal) : String(r.balance_decimal),
      openingBalanceDate: r.opening_balance_date ? String(r.opening_balance_date) : '2026-11-01',
      balanceDecimal: String(r.balance_decimal),
      restrictedDecimal: String(r.restricted_decimal),
      blockedDecimal: String(r.blocked_decimal),
      minimumOperatingDecimal: String(r.minimum_operating_decimal),
      status: r.status ? (String(r.status) as 'ACTIVE' | 'INACTIVE') : 'ACTIVE',
      lastSyncedAt: String(r.last_synced_at),
      createdAt: String(r.created_at),
    };
  });
}

export function loadCashTransactions(db: DatabaseSync, tenantId: string, companyIds: string[]): CashTransaction[] {
  if (companyIds.length === 0) return [];
  const placeholders = companyIds.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT * FROM cash_transactions WHERE tenant_id = ? AND company_id IN (${placeholders}) ORDER BY transaction_date DESC, created_at DESC`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    tenantId: String(r.tenant_id),
    companyId: String(r.company_id),
    branchId: r.branch_id ? String(r.branch_id) : null,
    departmentId: r.department_id ? String(r.department_id) : null,
    bankAccountId: String(r.bank_account_id),
    fiscalPeriodId: r.fiscal_period_id ? String(r.fiscal_period_id) : null,
    coaId: r.coa_id ? String(r.coa_id) : null,
    transactionNumber: r.transaction_number ? String(r.transaction_number) : null,
    direction: String(r.direction) as CashTransaction['direction'],
    category: String(r.category) as CashTransaction['category'],
    directLineType: String(r.direct_line_type) as CashTransaction['directLineType'],
    description: String(r.description),
    counterparty: String(r.counterparty),
    referenceNumber: r.reference_number ? String(r.reference_number) : null,
    currencyCode: String(r.currency_code) as CurrencyCode,
    amountDecimal: String(r.amount_decimal),
    exchangeRateDecimal: r.exchange_rate_decimal ? String(r.exchange_rate_decimal) : null,
    baseCurrencyAmountDecimal: r.base_currency_amount_decimal ? String(r.base_currency_amount_decimal) : null,
    transactionDate: String(r.transaction_date),
    valueDate: r.value_date ? String(r.value_date) : null,
    isIntercompany: Number(r.is_intercompany) === 1,
    intercompanyCounterpartyId: r.intercompany_counterparty_id ? String(r.intercompany_counterparty_id) : null,
    isInternalTransfer: Number(r.is_internal_transfer) === 1,
    transferLinkId: r.transfer_link_id ? String(r.transfer_link_id) : null,
    status: String(r.status) as CashTransaction['status'],
    sourceType: r.source_type ? String(r.source_type) : 'MANUAL',
    makerId: String(r.maker_id),
    submittedBy: r.submitted_by ? String(r.submitted_by) : null,
    checkerId: r.checker_id ? String(r.checker_id) : null,
    approvedAt: r.approved_at ? String(r.approved_at) : null,
    reversalOfId: r.reversal_of_id ? String(r.reversal_of_id) : null,
    idempotencyKey: r.idempotency_key ? String(r.idempotency_key) : null,
    createdAt: String(r.created_at),
  }));
}

export function loadTreasuryInstruments(db: DatabaseSync, tenantId: string, companyIds: string[]): TreasuryInstrument[] {
  if (companyIds.length === 0) return [];
  const placeholders = companyIds.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT * FROM treasury_instruments WHERE tenant_id = ? AND company_id IN (${placeholders}) ORDER BY maturity_date ASC`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    tenantId: String(r.tenant_id),
    companyId: String(r.company_id),
    instrumentType: String(r.instrument_type) as TreasuryInstrument['instrumentType'],
    name: String(r.name),
    counterpartyBank: String(r.counterparty_bank),
    currencyCode: String(r.currency_code) as CurrencyCode,
    principalDecimal: String(r.principal_decimal),
    outstandingDecimal: String(r.outstanding_decimal),
    annualInterestRatePct: String(r.annual_interest_rate_pct),
    dayCountBasis: Number(r.day_count_basis) === 360 ? 360 : 365,
    startDate: String(r.start_date),
    maturityDate: String(r.maturity_date),
    covenantMinDscr: r.covenant_min_dscr ? String(r.covenant_min_dscr) : null,
    status: String(r.status) as TreasuryInstrument['status'],
    createdAt: String(r.created_at),
  }));
}

export function loadArApItems(db: DatabaseSync, tenantId: string, companyIds: string[]): ArApItem[] {
  if (companyIds.length === 0) return [];
  const placeholders = companyIds.map(() => '?').join(',');
  const rows = db
    .prepare(`SELECT * FROM ar_ap_items WHERE tenant_id = ? AND company_id IN (${placeholders}) ORDER BY due_date ASC`)
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    tenantId: String(r.tenant_id),
    companyId: String(r.company_id),
    ledgerType: String(r.ledger_type) as ArApItem['ledgerType'],
    counterpartyName: String(r.counterparty_name),
    invoiceNumber: String(r.invoice_number),
    issueDate: String(r.issue_date),
    dueDate: String(r.due_date),
    currencyCode: String(r.currency_code) as CurrencyCode,
    amountDecimal: String(r.amount_decimal),
    paidDecimal: String(r.paid_decimal),
    creditRiskRating: String(r.credit_risk_rating) as ArApItem['creditRiskRating'],
    status: String(r.status) as ArApItem['status'],
    createdAt: String(r.created_at),
  }));
}

export function loadBudgets(db: DatabaseSync, tenantId: string, companyIds: string[]): BudgetLine[] {
  if (companyIds.length === 0) return [];
  const placeholders = companyIds.map(() => '?').join(',');
  const rows = db
    .prepare(`SELECT * FROM budgets WHERE tenant_id = ? AND company_id IN (${placeholders}) ORDER BY period_code DESC`)
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    tenantId: String(r.tenant_id),
    companyId: String(r.company_id),
    periodCode: String(r.period_code),
    categoryName: String(r.category_name),
    accountNature: String(r.account_nature) as BudgetLine['accountNature'],
    currencyCode: String(r.currency_code) as CurrencyCode,
    budgetDecimal: String(r.budget_decimal),
    actualDecimal: String(r.actual_decimal),
    createdAt: String(r.created_at),
  }));
}

export function loadConsolidatedStatementInput(
  db: DatabaseSync,
  tenantId: string,
  companyIds: string[],
  reportingCurrency: CurrencyCode,
  rates: ExchangeRate[]
): FinancialStatementInput | null {
  if (companyIds.length === 0) return null;
  const placeholders = companyIds.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT * FROM financial_statement_inputs WHERE tenant_id = ? AND company_id IN (${placeholders}) ORDER BY updated_at DESC`
    )
    .all(tenantId, ...companyIds) as Array<Record<string, unknown>>;

  if (rows.length === 0) return null;

  // Take latest per company, convert explicitly to reportingCurrency, then aggregate
  const seenCompany = new Set<string>();
  const latestPerCompany: Array<Record<string, unknown>> = [];
  for (const r of rows) {
    const cid = String(r.company_id);
    if (!seenCompany.has(cid)) {
      seenCompany.add(cid);
      latestPerCompany.push(r);
    }
  }

  const sumField = (field: string): string => {
    let acc = new Decimal(0);
    for (const r of latestPerCompany) {
      const cur = String(r.currency_code) as CurrencyCode;
      acc = acc.plus(convertAmount(String(r[field] ?? '0'), cur, reportingCurrency, rates));
    }
    return toMoneyString(acc);
  };

  return {
    id: 'consolidated',
    tenantId,
    companyId: companyIds.length === 1 ? companyIds[0] : 'GROUP',
    periodCode: String(latestPerCompany[0].period_code),
    currencyCode: reportingCurrency,
    revenue: sumField('revenue'),
    cogs: sumField('cogs'),
    opex: sumField('opex'),
    depreciation: sumField('depreciation'),
    amortization: sumField('amortization'),
    interestIncome: sumField('interest_income'),
    interestExpense: sumField('interest_expense'),
    taxExpense: sumField('tax_expense'),
    netIncome: sumField('net_income'),
    nonCashExpenses: sumField('non_cash_expenses'),
    nonCashGains: sumField('non_cash_gains'),
    changeInOperatingWorkingCapital: sumField('change_in_operating_working_capital'),
    currentAssets: sumField('current_assets'),
    inventory: sumField('inventory'),
    prepaidExpenses: sumField('prepaid_expenses'),
    tradeReceivables: sumField('trade_receivables'),
    tradePayables: sumField('trade_payables'),
    currentLiabilities: sumField('current_liabilities'),
    totalDebt: sumField('total_debt'),
    totalEquity: sumField('total_equity'),
    averageInvestedCapital: sumField('average_invested_capital'),
    nopat: sumField('nopat'),
    capex: sumField('capex'),
    creditSales: sumField('credit_sales'),
    creditPurchases: sumField('credit_purchases'),
    periodDays: Number(latestPerCompany[0].period_days ?? 30),
    fixedCost: sumField('fixed_cost'),
    variableCostRatio: String(latestPerCompany[0].variable_cost_ratio ?? '0.50'),
    openingTradeReceivables: latestPerCompany[0].opening_trade_receivables ? sumField('opening_trade_receivables') : null,
    openingTradePayables: latestPerCompany[0].opening_trade_payables ? sumField('opening_trade_payables') : null,
    openingInventory: latestPerCompany[0].opening_inventory ? sumField('opening_inventory') : null,
    openingTotalAssets: latestPerCompany[0].opening_total_assets ? sumField('opening_total_assets') : null,
    openingTotalEquity: latestPerCompany[0].opening_total_equity ? sumField('opening_total_equity') : null,
    totalAssets: sumField('total_assets'),
    nonOperatingCurrentAssets: sumField('non_operating_current_assets'),
    longTermDebt: sumField('long_term_debt'),
    operatingCashFlow: sumField('operating_cash_flow'),
    laborExpense: sumField('labor_expense'),
    updatedAt: String(latestPerCompany[0].updated_at),
  };
}

export function buildCompanyFinancialAnalytics(params: {
  db: DatabaseSync;
  tenantId: string;
  companyIds: string[];
  reportingCurrency: CurrencyCode;
  excludeIntercompany?: boolean;
  departmentId?: string | null;
  dateFrom?: string | null;
  dateTo?: string | null;
}) {
  const { db, tenantId, companyIds, reportingCurrency } = params;
  const rates = loadExchangeRates(db, tenantId);
  const accounts = loadBankAccounts(db, tenantId, companyIds);
  let transactions = loadCashTransactions(db, tenantId, companyIds);
  if (params.departmentId) {
    transactions = transactions.filter((t) => t.departmentId === params.departmentId);
  }
  if (params.dateFrom) {
    transactions = transactions.filter((t) => t.transactionDate >= params.dateFrom!);
  }
  if (params.dateTo) {
    transactions = transactions.filter((t) => t.transactionDate <= params.dateTo!);
  }

  const instruments = loadTreasuryInstruments(db, tenantId, companyIds);
  const arApItems = loadArApItems(db, tenantId, companyIds);
  const budgets = loadBudgets(db, tenantId, companyIds);
  const statementInput = loadConsolidatedStatementInput(db, tenantId, companyIds, reportingCurrency, rates);

  const ph = companyIds.length > 0 ? companyIds.map(() => '?').join(',') : "''";
  const companies =
    companyIds.length > 0
      ? (db.prepare(`SELECT * FROM companies WHERE tenant_id = ? AND id IN (${ph})`).all(tenantId, ...companyIds) as Array<Record<string, unknown>>).map(mapCompanyRow)
      : [];

  // Working capital trend across available statement periods
  const wcTrendRows =
    companyIds.length > 0
      ? (db
          .prepare(
            `SELECT period_code, currency_code,
                    SUM(CAST(current_assets AS REAL)) as ca,
                    SUM(CAST(current_liabilities AS REAL)) as cl,
                    SUM(CAST(trade_receivables AS REAL)) as ar,
                    SUM(CAST(inventory AS REAL)) as inv,
                    SUM(CAST(trade_payables AS REAL)) as ap
             FROM financial_statement_inputs
             WHERE tenant_id = ? AND company_id IN (${ph})
             GROUP BY period_code, currency_code
             ORDER BY period_code ASC
             LIMIT 12`
          )
          .all(tenantId, ...companyIds) as Array<Record<string, unknown>>)
      : [];

  const workingCapitalTrend = wcTrendRows.map((r) => {
    const cur = String(r.currency_code) as CurrencyCode;
    const ca = convertAmount(String(r.ca ?? 0), cur, reportingCurrency, rates);
    const cl = convertAmount(String(r.cl ?? 0), cur, reportingCurrency, rates);
    const ar = convertAmount(String(r.ar ?? 0), cur, reportingCurrency, rates);
    const inv = convertAmount(String(r.inv ?? 0), cur, reportingCurrency, rates);
    const ap = convertAmount(String(r.ap ?? 0), cur, reportingCurrency, rates);
    return {
      periodCode: String(r.period_code),
      netWorkingCapital: toMoneyString(ca.minus(cl)),
      operatingWorkingCapital: toMoneyString(ar.plus(inv).minus(ap)),
    };
  });

  // Required liquidity = AP overdue/open due within 30 days + pending outflows
  const todayIso = new Date().toISOString().slice(0, 10);
  let requiredLiq = new Decimal(0);
  for (const item of arApItems) {
    if (item.ledgerType === 'AP' && item.status !== 'PAID') {
      const rem = new Decimal(item.amountDecimal).minus(new Decimal(item.paidDecimal));
      if (rem.greaterThan(0)) {
        requiredLiq = requiredLiq.plus(convertAmount(rem, item.currencyCode, reportingCurrency, rates));
      }
    }
  }

  const cashPosition = calculateCashPosition(accounts, toMoneyString(requiredLiq), reportingCurrency, rates);

  // Beginning cash approximation = current total cash minus approved net cash flow in current data
  const tempCf = calculateCashFlowHybrid(
    transactions,
    '0.00',
    statementInput,
    reportingCurrency,
    rates,
    { excludeIntercompany: params.excludeIntercompany }
  );
  const begCash = new Decimal(cashPosition.totalCash).minus(new Decimal(tempCf.netCashFlow));
  const cashFlow = calculateCashFlowHybrid(
    transactions,
    toMoneyString(begCash),
    statementInput,
    reportingCurrency,
    rates,
    { excludeIntercompany: params.excludeIntercompany }
  );

  const workingCapital = calculateWorkingCapital(statementInput, arApItems, reportingCurrency, rates, todayIso);
  const treasury = calculateTreasuryMetrics(
    instruments,
    cashPosition.availableCash,
    statementInput,
    cashFlow.ocfDirect,
    reportingCurrency,
    rates
  );
  const profitabilityLiquidity = calculateProfitabilityLiquidity(
    statementInput,
    cashPosition.availableCash,
    cashFlow.ocfDirect,
    treasury.netDebt,
    workingCapital.cccDays,
    reportingCurrency,
    rates
  );
  const budgetVariance = calculateBudgetVariance(budgets, reportingCurrency, rates);

  return {
    reportingCurrency,
    companyCount: companyIds.length,
    companies,
    statement: statementInput,
    cashPosition,
    cashFlow,
    workingCapital,
    workingCapitalTrend,
    treasury,
    profitabilityLiquidity,
    budgetVariance,
    counts: {
      bankAccounts: accounts.length,
      transactions: transactions.length,
      pendingApprovals: transactions.filter((t) => t.status === 'PENDING_APPROVAL').length,
      treasuryInstruments: instruments.length,
      arApItems: arApItems.length,
    },
  };
}

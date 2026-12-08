import { CurrencyCode, ExchangeRate } from './ctms';

export interface FinancialAnalytics {
  cashPosition: {
    totalCash: string;
    availableCash: string;
    restrictedCash: string;
    blockedCash?: string;
    minimumOperatingCash: string;
    excessCash?: string;
    cashPositionGap: string;
    [key: string]: unknown;
  };
  cashFlow: {
    totalCashInflow: string;
    totalCashOutflow: string;
    netCashFlow: string;
    directOperatingCashFlow: string;
    indirectOperatingCashFlow: string;
    investingCashFlow: string;
    financingCashFlow: string;
    reconciliationVariance: string;
    reconciliationStatus: string;
    [key: string]: unknown;
  };
  workingCapital: {
    netWorkingCapital: string;
    arTotal: string;
    apTotal: string;
    arOverdueTotal: string;
    apOverdueTotal: string;
    dsoDays: string | null;
    dpoDays: string | null;
    dioDays: string | null;
    cccDays: string | null;
    [key: string]: unknown;
  };
  ratios?: {
    currentRatio?: string | null;
    quickRatio?: string | null;
    cashRatio?: string | null;
    debtToEquity?: string | null;
    grossProfitMarginPct?: string | null;
    netProfitMarginPct?: string | null;
    [key: string]: unknown;
  };
  profitabilityLiquidity?: {
    currentRatio?: string | null;
    quickRatio?: string | null;
    cashRatio?: string | null;
    grossMarginPct?: string | null;
    netMarginPct?: string | null;
    [key: string]: unknown;
  };
  treasury?: {
    debtToEquity?: string | null;
    dscr?: string | null;
    debtToEbitda?: string | null;
    [key: string]: unknown;
  };
  counts: {
    pendingApprovals: number;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export type VisualDashboardKey =
  | 'executive'
  | 'cash-position'
  | 'cash-flow'
  | 'treasury'
  | 'budget'
  | 'working-capital'
  | 'financial-ratios'
  | 'forecast'
  | 'scenarios'
  | 'stress-testing'
  | 'macro-intelligence'
  | 'industry-intelligence'
  | 'commodity-exposure'
  | 'sensitivity'
  | 'ai-intelligence'
  | 'group-consolidation'
  | 'approval-governance'
  | 'system-monitoring';

export type WidgetSize = 'sm' | 'md' | 'lg' | 'full';

export type DataViewMode = 'ACTUAL' | 'FORECAST' | 'COMBINED';

export interface DashboardLayoutPreference {
  id: string;
  tenantId: string;
  dashboardKey: string;
  presetName: string;
  isActive: boolean;
  isFavorite: boolean;
  roleTemplate: string;
  widgetOrder: string[];
  hiddenWidgets: string[];
  widgetSizes: Record<string, WidgetSize>;
  filterPreset: Record<string, string | boolean | null>;
  updatedAt: string;
}

export interface DynamicInsight {
  id: string;
  category: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL' | 'POSITIVE';
  title: string;
  description: string;
  metricValue: string;
  source: string;
  targetDashboard: string;
}

export interface NotificationItem {
  id: string;
  type: 'APPROVAL' | 'EWS' | 'LIQUIDITY';
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  title: string;
  detail: string;
  createdAt: string;
  targetTab: string;
}

export interface ComprehensiveRatioItem {
  key: string;
  code?: string;
  label: string;
  category: 'LIQUIDITY' | 'SOLVENCY' | 'PROFITABILITY' | 'EFFICIENCY' | string;
  value: string | number | null;
  unit: string;
  formula: string;
  definition?: string;
  status: string;
  reason?: string | null;
  periodCode?: string;
  numerator?: string | null;
  denominator?: string | null;
}

export interface VisualDashboardBundle {
  generatedAt: string;
  filters: {
    tenantId: string;
    companyIds: string[];
    reportingCurrency: CurrencyCode;
    excludeIntercompany: boolean;
    dateFrom: string | null;
    dateTo: string | null;
    periodCode: string | null;
    industryFilter: string | null;
  };
  dataFreshness: Record<string, unknown>;
  analytics: FinancialAnalytics;
  comprehensiveRatios: {
    ratios?: ComprehensiveRatioItem[];
    summary?: Record<string, unknown>;
    byCategory?: Record<string, ComprehensiveRatioItem[]>;
    periodCode?: string;
    availableCount?: number;
    unavailableCount?: number;
  };
  budgetSummary: {
    totalBudgetExpense?: string;
    totalActualExpense?: string;
    totalBudgetRevenue?: string;
    totalActualRevenue?: string;
    utilizationPct?: string | null;
    overspendAlertCount: number;
    varianceExpense?: string;
    varianceRevenue?: string;
    [key: string]: unknown;
  };
  insights: DynamicInsight[];
  notifications: NotificationItem[];
  cashPosition: {
    byBank: Array<{ bankName: string; balance: number; restricted: number; count: number }>;
    byCurrency: Array<{ currency: string; native: number; reporting: number; count: number }>;
    byEntity: Array<{
      companyId: string;
      name: string;
      industry: string;
      balance: number;
      available: number;
      restricted: number;
      inflow: number;
      outflow: number;
      netFlow: number;
    }>;
    snapshots: Array<{ date: string; totalCash: number; availableCash: number }>;
    concentration: {
      banks: string[];
      entities: string[];
      matrix: Array<[number, number, number]>;
    };
    accounts: Array<{
      id: string;
      companyId: string;
      companyName: string;
      accountName: string;
      bankName: string;
      accountNumberMasked: string;
      accountType: string;
      currencyCode: string;
      balanceNative: number;
      balanceReporting: number;
      restrictedReporting: number;
      minimumReporting: number;
      status: string;
    }>;
  };
  cashFlow: {
    dailySeries: Array<{
      date: string;
      inflow: number;
      outflow: number;
      net: number;
      operating: number;
      investing: number;
      financing: number;
      closingBalance: number;
    }>;
    monthlySeries: Array<{
      period: string;
      inflow: number;
      outflow: number;
      net: number;
      operating: number;
      investing: number;
      financing: number;
    }>;
    categories: Array<{
      direction: 'INFLOW' | 'OUTFLOW';
      category: string;
      lineType: string;
      label: string;
      total: number;
      count: number;
    }>;
    sankey: {
      nodes: Array<{ name: string }>;
      links: Array<{ source: string; target: string; value: number }>;
    };
    recentTransactions: Array<{
      id: string;
      companyName: string;
      date: string;
      direction: 'INFLOW' | 'OUTFLOW';
      category: string;
      lineType: string;
      label: string;
      description: string;
      counterparty: string;
      currencyCode: string;
      amountNative: number;
      amountReporting: number;
      status: string;
    }>;
  };
  treasury: {
    liquiditySummary: Record<string, unknown> | null;
    debtMaturity: Array<{
      id: string;
      name: string;
      lender: string;
      company: string;
      startDate: string;
      maturityDate: string;
      outstanding: number;
      ratePct: number;
      type: string;
      status: string;
    }>;
    creditFacilities: Array<{
      id: string;
      lender: string;
      code: string;
      type: string;
      limit: number;
      drawn: number;
      maturityDate: string;
    }>;
    deposits: Array<{
      id: string;
      bank: string;
      principal: number;
      ratePct: number;
      maturityDate: string;
      status: string;
    }>;
    fxExposures: Array<{
      currency: string;
      netExposure: number;
      hedgedAmount: number;
      hedgeRatioPct: number;
    }>;
    paymentCalendar: Array<{
      date: string;
      inflow: number;
      outflow: number;
      net: number;
      closingBalance: number;
    }>;
    poolingSankey: {
      nodes: Array<{ name: string }>;
      links: Array<{ source: string; target: string; value: number }>;
    };
    liquidityAlerts: Array<Record<string, unknown>>;
    liquiditySnapshots: Array<Record<string, unknown>>;
  };
  budget: {
    versions: Array<Record<string, unknown>>;
    lines: Array<{
      id: string;
      companyId: string;
      companyName: string;
      department: string;
      costCenter: string;
      periodCode: string;
      categoryName: string;
      accountNature: 'REVENUE' | 'EXPENSE' | 'CAPEX' | 'CASH_FLOW';
      budget: number;
      actual: number;
      variance: number;
      utilizationPct: number;
      status: 'FAVORABLE' | 'UNFAVORABLE' | 'ON_TARGET';
    }>;
    utilizationSummary: Record<string, unknown> | null;
  };
  workingCapital: {
    arAging: Record<string, unknown> | null;
    apAging: Record<string, unknown> | null;
    arByCustomer: Array<{ name: string; value: number }>;
    apByVendor: Array<{ name: string; value: number }>;
    inventoryByCategory: Array<{ name: string; value: number }>;
    totalInventoryValue: number;
    arInvoicesCount: number;
    apInvoicesCount: number;
    arCollectionForecast: Array<Record<string, unknown>>;
    customerAgingRows: Array<{
      invoiceNumber: string;
      customerName: string;
      dueDate: string;
      currencyCode: string;
      outstanding: number;
      status: string;
    }>;
    vendorAgingRows: Array<{
      invoiceNumber: string;
      vendorName: string;
      dueDate: string;
      currencyCode: string;
      outstanding: number;
      status: string;
    }>;
  };
  ratioTrend: Array<{
    period: string;
    revenue: number;
    ebitda: number;
    netIncome: number;
    currentRatio: number | null;
    quickRatio: number | null;
    cashRatio: number | null;
    grossMarginPct: number | null;
    operatingMarginPct: number | null;
    netMarginPct: number | null;
    debtToEquity: number | null;
    netWorkingCapital: number;
    ar: number;
    ap: number;
    inventory: number;
    dsoDays: number | null;
    dpoDays: number | null;
    dioDays: number | null;
    cccDays: number | null;
  }>;
  forecast: {
    models: Array<Record<string, unknown>>;
    versions: Array<Record<string, unknown>>;
    periods: Array<{
      versionId: string;
      label: string;
      periodStart: string;
      inflow: number;
      outflow: number;
      net: number;
      closingCash: number;
      actualClosingCash: number | null;
    }>;
    comparisons: Array<Record<string, unknown>>;
  };
  scenarios: Array<{
    id: string;
    companyId: string;
    companyName: string;
    scenarioId: string;
    scenarioName: string;
    scenarioType: string;
    version: number;
    endingCash: number;
    minimumCash: number;
    liquidityGap: number;
    directOcf: number;
    runwayMonths: number | null;
    runwayStatus: string;
    assumptions: Record<string, unknown>;
    monthly: Array<{
      monthIndex: number;
      label: string;
      inflow: number;
      outflow: number;
      netCashFlow: number;
      endingCash: number;
      ebitda: number;
    }>;
    createdAt: string;
  }>;
  stressTests: Array<{
    id: string;
    companyId: string;
    companyName: string;
    scenarioName: string;
    stressType: string;
    baselineCash: number;
    stressedCash: number;
    cashImpact: number;
    ebitdaImpact: number;
    baselineRunwayMonths: number | null;
    stressedRunwayMonths: number | null;
    liquidityGap: number;
    severity: string;
    parameters: Record<string, unknown>;
    result: Record<string, unknown>;
    mitigations: string[];
    createdAt: string;
  }>;
  risk: {
    covenants: Array<Record<string, unknown>>;
    riskRegister: Array<Record<string, unknown>>;
    alerts: Array<Record<string, unknown>>;
  };
  macro: {
    riskScore: number;
    indicators: Array<Record<string, unknown>>;
    observations: Array<Record<string, unknown>>;
    news: Array<Record<string, unknown>>;
    assessments: Array<Record<string, unknown>>;
    syncLogs: Array<Record<string, unknown>>;
    exchangeRates: ExchangeRate[];
  };
  industry: Record<string, unknown> | null;
  commodity: Record<string, unknown> | null;
  sensitivities: Array<Record<string, unknown>>;
  meta: {
    companyCount: number;
    companies: Array<{
      id: string;
      name: string;
      code: string;
      baseCurrency: string;
      industryCode: string;
    }>;
    permissions: {
      cash: boolean;
      treasury: boolean;
      workingCapital: boolean;
      planning: boolean;
      scenarios: boolean;
      risk: boolean;
      macro: boolean;
    };
  };
}

export interface CrossFilterState {
  bankName?: string;
  entityName?: string;
  currency?: string;
  category?: string;
  direction?: 'INFLOW' | 'OUTFLOW';
  department?: string;
  period?: string;
  counterparty?: string;
}

export interface ExtendedVisualBundle {
  generatedAt: string;
  aiIntelligence: {
    geminiConfigured: boolean;
    logs: Array<Record<string, unknown>>;
    actionItems: Array<Record<string, unknown>>;
    ewsAlerts: Array<Record<string, unknown>>;
    macroAssessments: Array<Record<string, unknown>>;
  };
  groupConsolidation: {
    intercompanyTransactions: Array<Record<string, unknown>>;
    consolidationRuns: Array<Record<string, unknown>>;
    relationships: Array<Record<string, unknown>>;
  };
  approvalGovernance: {
    workflows: Array<Record<string, unknown>>;
    delegations: Array<Record<string, unknown>>;
    txStatusCounts: Array<{ status: string; total: number }>;
    auditByDay: Array<{ day: string; total: number }>;
    auditByAction: Array<{ action: string; total: number }>;
    totalAuditLogs: number;
  };
  systemMonitoring: {
    uptimeSeconds: number;
    nodeVersion: string;
    memoryRssMb: number;
    memoryHeapUsedMb: number;
    sqliteMigrations: number;
    sqliteTables: number;
    supabaseMigrationCount: number;
    supabaseRlsPoliciesCount: number;
    supabaseConfigured: boolean;
    redisConfigured: boolean;
    connectors: Array<Record<string, unknown>>;
    backups: Array<Record<string, unknown>>;
    drDrills: Array<Record<string, unknown>>;
    scheduledReportRuns: Array<Record<string, unknown>>;
    scheduledReportsCount: number;
    documentsCount: number;
    automationRulesCount: number;
    securityEvents: Array<Record<string, unknown>>;
  };
}

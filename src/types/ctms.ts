export type RoleCode =
  | 'SUPER_ADMIN'
  | 'GROUP_ADMIN'
  | 'GROUP_CFO'
  | 'COMPANY_CFO'
  | 'FINANCE_DIRECTOR'
  | 'TREASURY_MANAGER'
  | 'FINANCE_MANAGER'
  | 'FINANCIAL_CONTROLLER'
  | 'ACCOUNTANT'
  | 'AP_OFFICER'
  | 'AR_OFFICER'
  | 'BUDGET_ANALYST'
  | 'RISK_MANAGER'
  | 'AUDITOR'
  | 'EXECUTIVE_VIEWER';

export type ModuleCode =
  | 'organization'
  | 'cash'
  | 'treasury'
  | 'planning'
  | 'budget'
  | 'forecast'
  | 'ar'
  | 'ap'
  | 'working_capital'
  | 'analysis'
  | 'scenarios'
  | 'macro'
  | 'ai_analyst'
  | 'risk'
  | 'approval'
  | 'consolidation'
  | 'reporting'
  | 'governance';

export type ActionCode =
  | 'view'
  | 'create'
  | 'update'
  | 'delete'
  | 'submit'
  | 'approve'
  | 'reject'
  | 'publish'
  | 'run'
  | 'export'
  | 'reconcile'
  | 'lock'
  | 'unlock'
  | 'administer';

export type AccessScope = 'GROUP' | 'COMPANY' | 'BRANCH' | 'DEPARTMENT' | 'OWN';

export type CurrencyCode = 'IDR' | 'USD' | 'SGD' | 'EUR' | 'JPY' | 'CNY' | 'AUD' | 'GBP';

export type StandardApiErrorCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'TENANT_ACCESS_DENIED'
  | 'COMPANY_ACCESS_DENIED'
  | 'VALIDATION_ERROR'
  | 'DUPLICATE_RECORD'
  | 'PERIOD_LOCKED'
  | 'TRANSACTION_INVALID_STATE'
  | 'CURRENCY_RATE_MISSING'
  | 'DATABASE_ERROR'
  | 'NOT_FOUND';

export interface Tenant {
  id: string;
  name: string;
  code: string;
  defaultCurrency: CurrencyCode;
  timezone?: string;
  fiscalYearStartMonth?: number;
  status?: 'ACTIVE' | 'INACTIVE';
  isDemo: boolean;
  createdAt: string;
}

export interface CorporateGroup {
  id: string;
  tenantId: string;
  name: string;
  code: string;
  reportingCurrency: CurrencyCode;
  isDemo: boolean;
  createdAt: string;
}

export interface Company {
  id: string;
  tenantId: string;
  groupId: string;
  name: string;
  legalEntityName: string;
  taxId: string;
  code: string;
  industryCode: string;
  baseCurrency: CurrencyCode;
  fiscalYearStartMonth: number;
  isDemo: boolean;
  createdAt: string;
}

export interface Branch {
  id: string;
  tenantId: string;
  companyId: string;
  name: string;
  code: string;
  city: string;
  createdAt: string;
}

export interface Department {
  id: string;
  tenantId: string;
  companyId: string;
  branchId: string | null;
  name: string;
  costCenterCode: string;
  profitCenterCode: string | null;
  createdAt: string;
}

export interface FiscalPeriod {
  id: string;
  tenantId: string;
  companyId: string;
  periodCode: string; // e.g. "2026-11"
  startDate: string;
  endDate: string;
  status: 'OPEN' | 'LOCKED';
  lockedBy: string | null;
  lockedAt: string | null;
}

export interface ExchangeRate {
  id: string;
  tenantId: string;
  fromCurrency: CurrencyCode;
  toCurrency: CurrencyCode;
  rate: string; // exact decimal string
  effectiveDate: string;
  source: string;
  createdAt: string;
}

export interface UserMembership {
  id: string;
  tenantId: string;
  userId: string;
  groupId: string | null;
  companyId: string | null;
  branchId: string | null;
  departmentId: string | null;
  roleCode: RoleCode;
  scope: AccessScope;
  approvalLimitDecimal: string;
}

export type TenantPermissionOverrides = Record<
  string,
  Partial<Record<ModuleCode, Partial<Record<ActionCode, boolean>>>>
>;

export interface AuthenticatedUser {
  id: string;
  email: string;
  username?: string;
  fullName: string;
  hasPin?: boolean;
  isSuperAdmin: boolean;
  isActive: boolean;
  status?: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  memberships: UserMembership[];
  customPermissions?: TenantPermissionOverrides;
}

export interface BankAccount {
  id: string;
  tenantId: string;
  companyId: string;
  branchId: string | null;
  bankMasterId?: string | null;
  accountName: string;
  bankName: string;
  accountHolder?: string;
  description?: string;
  accountNumber: string;
  accountNumberMasked?: string;
  accountType: 'OPERATING' | 'CASH_ON_HAND' | 'ESCROW' | 'TREASURY_POOL';
  currencyCode: CurrencyCode;
  openingBalanceDecimal?: string;
  openingBalanceDate?: string;
  balanceDecimal: string;
  restrictedDecimal: string;
  blockedDecimal: string;
  minimumOperatingDecimal: string;
  status?: 'ACTIVE' | 'INACTIVE';
  lastSyncedAt: string;
  createdAt: string;
}

export type CashFlowCategory = 'OPERATING' | 'INVESTING' | 'FINANCING';
export type DirectLineType =
  | 'CUSTOMER_COLLECTION'
  | 'SUPPLIER_PAYMENT'
  | 'PAYROLL'
  | 'TAX_PAYMENT'
  | 'OPERATING_EXPENSE'
  | 'CAPEX'
  | 'DEBT_SERVICE'
  | 'INTEREST_INCOME'
  | 'INTEREST_EXPENSE'
  | 'OTHER_CASH';

export type WorkflowStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'CANCELLED';

export interface CashTransaction {
  id: string;
  tenantId: string;
  companyId: string;
  branchId: string | null;
  departmentId: string | null;
  bankAccountId: string;
  fiscalPeriodId: string | null;
  coaId?: string | null;
  transactionNumber?: string | null;
  direction: 'INFLOW' | 'OUTFLOW';
  category: CashFlowCategory;
  directLineType: DirectLineType;
  description: string;
  counterparty: string;
  referenceNumber?: string | null;
  currencyCode: CurrencyCode;
  amountDecimal: string;
  exchangeRateDecimal?: string | null;
  baseCurrencyAmountDecimal?: string | null;
  transactionDate: string;
  valueDate?: string | null;
  isIntercompany: boolean;
  intercompanyCounterpartyId: string | null;
  isInternalTransfer?: boolean;
  transferLinkId?: string | null;
  status: WorkflowStatus;
  sourceType?: string;
  makerId: string;
  submittedBy?: string | null;
  checkerId: string | null;
  approvedAt?: string | null;
  reversalOfId?: string | null;
  idempotencyKey: string | null;
  createdAt: string;
}

export interface ChartOfAccountItem {
  id: string;
  tenantId: string;
  parentId: string | null;
  code: string;
  name: string;
  accountType: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
  cashFlowSection: 'OPERATING' | 'INVESTING' | 'FINANCING' | null;
  normalBalance: 'DEBIT' | 'CREDIT';
  isHeader: boolean;
  isActive: boolean;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export interface TransactionAttachmentItem {
  id: string;
  tenantId: string;
  companyId: string;
  transactionId: string;
  fileName: string;
  mimeType: 'application/pdf' | 'image/png' | 'image/jpeg';
  fileSizeBytes: number;
  sha256Checksum: string;
  uploadedBy: string;
  createdAt: string;
}

export interface TransactionTransferLinkItem {
  id: string;
  tenantId: string;
  companyId: string;
  fromBankAccountId: string;
  toBankAccountId: string;
  outflowTransactionId: string;
  inflowTransactionId: string;
  currencyCode: CurrencyCode;
  amountDecimal: string;
  transferDate: string;
  referenceNumber: string | null;
  status: WorkflowStatus;
  createdBy: string;
  createdAt: string;
}

export interface CurrencyItem {
  code: CurrencyCode;
  name: string;
  symbol: string;
  decimalPlaces: number;
  isActive: boolean;
}

export interface BankMasterItem {
  id: string;
  code: string;
  name: string;
  swiftCode: string;
  countryCode: string;
  isActive: boolean;
}

export interface CashFlowCategoryItem {
  id: string;
  categoryCode: string;
  categoryName: string;
  cashFlowSection: 'OPERATING' | 'INVESTING' | 'FINANCING';
  directionRule: 'INFLOW' | 'OUTFLOW' | 'BOTH';
  isActive: boolean;
}

export interface LegalEntityItem {
  id: string;
  tenantId: string;
  companyId: string;
  code: string;
  name: string;
  taxId: string;
  registrationNumber: string;
  status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
  createdAt: string;
}

export interface BusinessUnitItem {
  id: string;
  tenantId: string;
  companyId: string;
  code: string;
  name: string;
  status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
  createdAt: string;
}

export interface CostCenterItem {
  id: string;
  tenantId: string;
  companyId: string;
  departmentId: string | null;
  code: string;
  name: string;
  status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
  createdAt: string;
}

export interface ProfitCenterItem {
  id: string;
  tenantId: string;
  companyId: string;
  businessUnitId: string | null;
  code: string;
  name: string;
  status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
  createdAt: string;
}

export interface CounterpartyItem {
  id: string;
  tenantId: string;
  companyId: string | null;
  code: string;
  name: string;
  counterpartyType: 'CUSTOMER' | 'SUPPLIER' | 'BANK' | 'TAX_AUTHORITY' | 'INTERCOMPANY' | 'OTHER';
  taxId: string;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
}

export interface CashPositionSnapshot {
  id: string;
  tenantId: string;
  companyId: string | null;
  snapshotDate: string;
  currencyCode: CurrencyCode;
  totalCash: string;
  restrictedCash: string;
  blockedCash: string;
  availableCash: string;
  minimumOperatingCash: string;
  excessCash: string;
  requiredLiquidity: string | null;
  cashPositionGap: string | null;
  calculationVersion: string;
  metadataJson: string;
  calculatedAt: string;
  calculatedBy: string;
}

export interface TreasuryInstrument {
  id: string;
  tenantId: string;
  companyId: string;
  instrumentType: 'DEPOSIT' | 'INVESTMENT' | 'LOAN' | 'CREDIT_FACILITY';
  name: string;
  counterpartyBank: string;
  currencyCode: CurrencyCode;
  principalDecimal: string;
  outstandingDecimal: string;
  annualInterestRatePct: string;
  dayCountBasis: 360 | 365;
  startDate: string;
  maturityDate: string;
  covenantMinDscr: string | null;
  status: 'ACTIVE' | 'MATURED' | 'SETTLED';
  createdAt: string;
}

export interface ArApItem {
  id: string;
  tenantId: string;
  companyId: string;
  ledgerType: 'AR' | 'AP';
  counterpartyName: string;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  currencyCode: CurrencyCode;
  amountDecimal: string;
  paidDecimal: string;
  creditRiskRating: 'LOW' | 'MEDIUM' | 'HIGH';
  status: 'OPEN' | 'PARTIAL' | 'PAID' | 'OVERDUE' | 'DISPUTED';
  createdAt: string;
}

export interface BudgetLine {
  id: string;
  tenantId: string;
  companyId: string;
  periodCode: string;
  categoryName: string;
  accountNature: 'REVENUE' | 'EXPENSE' | 'CAPEX';
  currencyCode: CurrencyCode;
  budgetDecimal: string;
  actualDecimal: string;
  createdAt: string;
}

export interface FinancialStatementInput {
  id: string;
  tenantId: string;
  companyId: string;
  periodCode: string;
  currencyCode: CurrencyCode;
  revenue: string;
  cogs: string;
  opex: string;
  depreciation: string;
  amortization: string;
  interestIncome: string;
  interestExpense: string;
  taxExpense: string;
  netIncome: string;
  nonCashExpenses: string;
  nonCashGains: string;
  changeInOperatingWorkingCapital: string;
  currentAssets: string;
  inventory: string;
  prepaidExpenses: string;
  tradeReceivables: string;
  tradePayables: string;
  currentLiabilities: string;
  totalDebt: string;
  totalEquity: string;
  averageInvestedCapital: string;
  nopat: string;
  capex: string;
  creditSales: string;
  creditPurchases: string;
  periodDays: number;
  fixedCost: string;
  variableCostRatio: string; // 0..1
  openingTradeReceivables?: string | null;
  openingTradePayables?: string | null;
  openingInventory?: string | null;
  openingTotalAssets?: string | null;
  openingTotalEquity?: string | null;
  totalAssets?: string;
  nonOperatingCurrentAssets?: string;
  longTermDebt?: string;
  operatingCashFlow?: string;
  laborExpense?: string;
  updatedAt: string;
}

export type ScenarioType = 'BASE' | 'OPTIMISTIC' | 'PESSIMISTIC' | 'STRESS' | 'CUSTOM' | 'MANAGEMENT';

export interface AssumptionItem {
  id: string;
  tenantId: string;
  companyId: string;
  scenarioId: string;
  key: string;
  name: string;
  valueDecimal: string;
  unit: string;
  currencyCode: CurrencyCode | null;
  effectivePeriod: string;
  source: string;
  owner: string;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  approvalStatus: WorkflowStatus;
  version: number;
  createdAt: string;
}

export interface ScenarioModel {
  id: string;
  tenantId: string;
  companyId: string;
  name: string;
  scenarioType: ScenarioType;
  horizonMonths: number;
  isPublished: boolean;
  version: number;
  createdBy: string;
  createdAt: string;
}

export interface ForecastSnapshot {
  id: string;
  tenantId: string;
  companyId: string;
  scenarioId: string;
  scenarioName: string;
  version: number;
  currencyCode: CurrencyCode;
  reconciliationStatus: 'reconciled' | 'variance_detected' | 'insufficient_data';
  directOcfTotal: string;
  indirectOcfTotal: string;
  varianceDecimal: string;
  endingCashDecimal: string;
  minimumCashDecimal: string;
  liquidityGapDecimal: string;
  cashRunwayMonths: string | null;
  cashRunwayStatus: 'BURN' | 'CASH_GENERATING' | 'INSUFFICIENT_DATA';
  monthlyProjectionJson: string;
  isPublished: boolean;
  createdBy: string;
  createdAt: string;
}

export interface IndustryTemplate {
  code: string;
  name: string;
  sectorGroup: string;
  profile: string;
  revenueDrivers: string[];
  costDrivers: string[];
  workingCapitalDrivers: string[];
  treasuryDrivers: string[];
  kpis: {
    key: string;
    label: string;
    unit: string;
    benchmarkTarget: string;
    alertThreshold: string;
    direction: 'HIGHER_BETTER' | 'LOWER_BETTER';
  }[];
  riskIndicators: string[];
  defaultAssumptions: {
    revenueGrowthPct: string;
    cogsPct: string;
    opexPctOfRevenue: string;
    dsoDays: string;
    dpoDays: string;
    dioDays: string;
    capexPctOfRevenue: string;
  };
}

export interface MacroIntelligenceItem {
  id: string;
  tenantId: string;
  companyId: string | null;
  source: string;
  originalUrl: string;
  publicationDate: string;
  retrievalDate: string;
  headline: string;
  summary: string;
  topic: 'INFLATION' | 'INTEREST_RATE' | 'FX' | 'COMMODITY' | 'REGULATION' | 'MACRO_OUTLOOK' | 'INDUSTRY_NEWS';
  industryRelevanceCode: string;
  reliability: 'OFFICIAL' | 'VERIFIED_MEDIA' | 'ANALYST';
  verificationStatus: 'VERIFIED' | 'PENDING_REVIEW' | 'FLAGGED';
  exposureScore: number;
  probabilityScore: number;
  severityScore: number;
  urgencyScore: number;
  durationScore: number;
  industryRelevanceScore: number;
  impactScore: string;
  impactDirection: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL' | 'UNCERTAIN';
  affectedFinancialDriver: string;
  exposureBaseDecimal: string;
  estimatedFinancialImpactDecimal: string;
  currencyCode: CurrencyCode;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  evidence: string;
  recommendedAction: string;
  createdAt: string;
}

export interface AiAnalysisRecord {
  id: string;
  tenantId: string;
  companyId: string;
  userId: string;
  analysisType: string;
  promptQuestion: string;
  ringkasan: string;
  buktiData: string[];
  asumsi: string[];
  tingkatKeyakinan: 'TINGGI' | 'SEDANG' | 'RENDAH' | 'DATA_BELUM_CUKUP';
  keterbatasan: string[];
  rekomendasi: string[];
  waktuAnalisis: string;
  correlationId: string;
}

export interface AuditLogEntry {
  id: string;
  tenantId: string;
  companyId: string | null;
  actorId: string;
  actorEmail: string;
  action: string;
  entity: string;
  entityId: string;
  beforeJson: string | null;
  afterJson: string | null;
  ipAddress: string;
  correlationId: string;
  createdAt: string;
}

export interface Phase3AiAnalysisLog extends AiAnalysisRecord {
  promptVersion?: string;
  modelIdentifier?: string;
  entityScope?: string;
  periodLabel?: string;
  findings?: string[];
  risks?: string[];
  structuredOutputJson?: string;
  usageMetadataJson?: string;
  reviewStatus?: 'GENERATED' | 'REVIEWED' | 'FLAGGED';
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  userFeedback?: 'HELPFUL' | 'NEEDS_REVISION' | null;
  feedbackNote?: string;
}

export interface AiActionItem {
  id: string;
  tenantId: string;
  companyId: string;
  analysisId: string;
  title: string;
  description: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  status: 'OPEN' | 'IN_PROGRESS' | 'COMPLETED' | 'DISMISSED';
  dueDate: string | null;
  createdBy: string;
  createdAt: string;
}

export interface DebtCovenantItem {
  id: string;
  tenantId: string;
  companyId: string;
  loanId: string | null;
  covenantName: string;
  metricCode: 'NET_DEBT_TO_EBITDA' | 'DEBT_TO_EQUITY' | 'DSCR' | 'INTEREST_COVERAGE' | 'CURRENT_RATIO';
  operator: 'GTE' | 'LTE';
  thresholdDecimal: string;
  warningBufferPct: string;
  definitionNotes: string;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
}

export interface RiskRegisterItem {
  id: string;
  tenantId: string;
  companyId: string;
  riskCode: string;
  category: 'LIQUIDITY' | 'FX' | 'INTEREST_RATE' | 'COUNTERPARTY' | 'DEBT_COVENANT' | 'MACRO' | 'OPERATIONAL';
  title: string;
  description: string;
  probabilityScore: number;
  impactScore: number;
  inherentRiskScore: number;
  mitigationPlan: string;
  residualProbability: number;
  residualImpact: number;
  residualRiskScore: number;
  dueDate: string | null;
  status: 'OPEN' | 'MITIGATING' | 'MONITORED' | 'CLOSED';
  evidenceReference: string;
  createdAt: string;
}

export interface EarlyWarningAlertItem {
  id: string;
  tenantId: string;
  companyId: string | null;
  alertType: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  fingerprint: string;
  relatedEntity: string;
  relatedRecordId: string;
  triggerCondition: string;
  triggerValueDecimal: string;
  thresholdDecimal: string;
  status: 'OPEN' | 'ACKNOWLEDGED' | 'IN_PROGRESS' | 'RESOLVED' | 'DISMISSED';
  resolutionNote: string;
  generatedAt: string;
  updatedAt: string;
}

export interface EnterpriseApprovalWorkflowItem {
  id: string;
  tenantId: string;
  companyId: string;
  workflowType:
    | 'BUDGET_APPROVAL'
    | 'FORECAST_APPROVAL'
    | 'SCENARIO_PUBLICATION'
    | 'PAYMENT_PROPOSAL'
    | 'TREASURY_PLACEMENT'
    | 'LOAN_APPROVAL'
    | 'JOURNAL_ADJUSTMENT'
    | 'MASTER_DATA'
    | 'PERIOD_LOCK'
    | 'REPORT_PUBLICATION'
    | 'RISK_MITIGATION';
  title: string;
  relatedEntity: string;
  relatedRecordId: string;
  amountDecimal: string;
  currencyCode: CurrencyCode;
  currentLevel: number;
  requiredLevel: number;
  status:
    | 'DRAFT'
    | 'SUBMITTED'
    | 'UNDER_REVIEW'
    | 'APPROVED'
    | 'REJECTED'
    | 'RETURNED_FOR_REVISION'
    | 'CANCELLED'
    | 'EXECUTED';
  initiatorId: string;
  reviewerId: string | null;
  approverId: string | null;
  dueDate: string | null;
  evidenceRef: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConsolidationRunItem {
  id: string;
  tenantId: string;
  groupId: string;
  periodCode: string;
  reportingCurrency: CurrencyCode;
  status: 'DRAFT' | 'IN_PROGRESS' | 'RECONCILED' | 'EXCEPTIONS' | 'APPROVED' | 'PUBLISHED';
  totalCashBeforeElimDecimal: string;
  totalElimDecimal: string;
  consolidatedCashDecimal: string;
  intercompanyVarianceDecimal: string;
  summaryJson: string;
  createdBy: string;
  approvedBy: string | null;
  publishedAt: string | null;
  createdAt: string;
}

export interface ExternalConnectorItem {
  id: string;
  tenantId: string;
  connectorCategory: 'BANK_STATEMENT' | 'ERP_ACCOUNTING' | 'PAYMENT_GATEWAY' | 'MARKET_DATA' | 'ECONOMIC_DATA' | 'NOTIFICATION';
  providerName: string;
  status: 'CONNECTED' | 'NOT_CONNECTED' | 'ERROR' | 'DISABLED';
  endpointUrl: string;
  configJson: string;
  lastCheckedAt: string | null;
  updatedAt: string;
}


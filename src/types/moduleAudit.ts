// Shared TypeScript types for CTMS Module Inventory & System Audit

export type AvailabilityStatus = 'NOT_AVAILABLE' | 'AVAILABLE' | 'PARTIAL' | 'UNVERIFIED';
export type ActivationStatus = 'ACTIVE' | 'INACTIVE' | 'UNCONFIGURED' | 'UNKNOWN';
export type FunctionalityStatus = 'NORMAL' | 'PARTIAL' | 'NOT_WORKING' | 'ERROR' | 'NOT_TESTED';
export type IntegrationStatus =
  | 'FRONTEND_ONLY'
  | 'BACKEND_ONLY'
  | 'DATABASE_CONNECTED'
  | 'API_CONNECTED'
  | 'FULL'
  | 'BROKEN'
  | 'UNVERIFIED';
export type TestingStatus =
  | 'UNIT_PASSED'
  | 'INTEGRATION_PASSED'
  | 'E2E_PASSED'
  | 'SECURITY_PASSED'
  | 'UAT_PASSED'
  | 'NOT_TESTED'
  | 'FAILED';

export type AuditPriority = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
export type FindingRiskLevel = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
export type FindingRemediationStatus =
  | 'OPEN'
  | 'MARKED_FOR_CORRECTION'
  | 'IN_PROGRESS'
  | 'VERIFIED'
  | 'CLOSED';

export type DependencyStatus =
  | 'CONNECTED'
  | 'PARTIALLY_CONNECTED'
  | 'DISCONNECTED'
  | 'NOT_VERIFIED';

export type TestCaseStatus = 'PASSED' | 'FAILED' | 'NOT_AVAILABLE' | 'NOT_TESTED' | 'ERROR';

export type FinalSystemStatus =
  | 'Not Started'
  | 'In Progress'
  | 'Partially Complete'
  | 'Implemented, Not Fully Verified'
  | 'Audit Failed'
  | 'Audit Passed'
  | 'Production Ready';

export type AuditSubmenuId =
  | 'overview'
  | 'master-checklist'
  | 'submodule-checklist'
  | 'functionality'
  | 'integration'
  | 'database'
  | 'security'
  | 'financial-calc'
  | 'testing'
  | 'history'
  | 'findings'
  | 'reports'
  | 'configuration';

export type AuditReportType =
  | 'overall_completeness'
  | 'phase_completion'
  | 'module_availability'
  | 'submodule_availability'
  | 'functionality_audit'
  | 'integration_audit'
  | 'database_audit'
  | 'security_audit'
  | 'financial_calculation'
  | 'testing_report'
  | 'critical_findings'
  | 'remediation_report'
  | 'production_readiness';

export interface AuditPhaseRecord {
  id: string;
  tenantId: string;
  phaseNumber: number;
  code: string;
  name: string;
  description: string;
  sortOrder: number;
}

export interface AuditModuleRecord {
  id: string;
  tenantId: string;
  phaseId: string;
  phaseNumber: number;
  phaseName?: string;
  moduleNumber: number;
  code: string;
  name: string;
  description: string;
  priority: AuditPriority;
  isChecked: boolean;
  availabilityStatus: AvailabilityStatus;
  activationStatus: ActivationStatus;
  functionalityStatus: FunctionalityStatus;
  integrationStatus: IntegrationStatus;
  testingStatus: TestingStatus;
  frontendConnected: boolean;
  backendConnected: boolean;
  databaseConnected: boolean;
  apiConnected: boolean;
  progressPct: number;
  frontendLocation: string;
  routePath: string;
  components: string[];
  apiEndpoints: string[];
  dbTables: string[];
  migrations: string[];
  dependencies: string[];
  requiredPermissions: string[];
  checkResultSummary: string;
  errorFound: string;
  evidenceSummary: string;
  remediationNotes: string;
  targetDate: string | null;
  finalStatus: string;
  ownerName: string;
  lastAuditedAt: string | null;
  lastAuditor: string | null;
  submoduleCount?: number;
  submoduleAvailableCount?: number;
  submodulePartialCount?: number;
  submoduleNormalCount?: number;
  submoduleTestedCount?: number;
  submodules?: AuditSubmoduleRecord[];
}

export interface AuditSubmoduleRecord {
  id: string;
  tenantId: string;
  phaseId: string;
  moduleId: string;
  phaseNumber: number;
  phaseName?: string;
  moduleNumber: number;
  moduleName?: string;
  submoduleOrder: number;
  code: string;
  groupName: string;
  name: string;
  description: string;
  priority: AuditPriority;
  isChecked: boolean;
  availabilityStatus: AvailabilityStatus;
  activationStatus: ActivationStatus;
  functionalityStatus: FunctionalityStatus;
  integrationStatus: IntegrationStatus;
  testingStatus: TestingStatus;
  frontendConnected: boolean;
  backendConnected: boolean;
  databaseConnected: boolean;
  apiConnected: boolean;
  progressPct: number;
  frontendLocation: string;
  routePath: string;
  components: string[];
  apiEndpoints: string[];
  dbTables: string[];
  migrations: string[];
  dependencies: string[];
  requiredPermissions: string[];
  checkResultSummary: string;
  errorFound: string;
  evidenceSummary: string;
  remediationNotes: string;
  targetDate: string | null;
  finalStatus: string;
  lastAuditedAt: string | null;
  lastAuditor: string | null;
}

export interface AuditPhaseSummary {
  id: string;
  phaseNumber: number;
  code: string;
  name: string;
  description: string;
  totalModules: number;
  totalSubmodules: number;
  availableModules: number;
  partialModules: number;
  notAvailableModules: number;
  unverifiedModules: number;
  activeModules: number;
  inactiveModules: number;
  normalModules: number;
  problematicModules: number;
  notTestedModules: number;
  passedModules: number;
  failedModules: number;
  submoduleAvailable: number;
  submodulePartial: number;
  submoduleNotAvailable: number;
  submoduleUnverified: number;
  completionPct: number;
  auditPassPct: number;
}

export interface AuditRunRecord {
  id: string;
  tenantId: string;
  runType: 'FULL' | 'MODULE' | 'FINANCIAL' | 'INTEGRATION' | 'SECURITY' | 'DATABASE';
  scopeModuleId: string | null;
  status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED';
  progressPct: number;
  currentStage: string;
  startedAt: string;
  completedAt: string | null;
  durationMs: number;
  auditorName: string;
  appVersion: string;
  totalPhases: number;
  totalModules: number;
  totalSubmodules: number;
  completionRatePct: number;
  verifiedPassRatePct: number;
  unverifiedCount: number;
  availabilityScore: number;
  activationScore: number;
  functionalityScore: number;
  integrationScore: number;
  testingScore: number;
  securityScore: number;
  financialAccuracyScore: number;
  finalSystemStatus: FinalSystemStatus;
  readinessReason: string;
  summary: Record<string, unknown>;
}

export interface AuditOverviewPayload {
  kpis: {
    totalPhases: number;
    totalModules: number;
    totalSubmodules: number;
    modulesAvailable: number;
    modulesPartial: number;
    modulesNotAvailable: number;
    modulesUnverified: number;
    modulesActive: number;
    modulesInactive: number;
    modulesUnconfigured: number;
    modulesUnknownActivation: number;
    modulesNormal: number;
    modulesPartialFunction: number;
    modulesProblematic: number;
    modulesNotTested: number;
    modulesPassedAudit: number;
    modulesFailedAudit: number;
    submodulesAvailable: number;
    submodulesPartial: number;
    submodulesNotAvailable: number;
    submodulesUnverified: number;
    submodulesNormal: number;
    submodulesNotTested: number;
    submodulesTested: number;
    submodulesPassed: number;
    submodulesFailed: number;
  };
  progress: {
    moduleCompletenessPct: number;
    submoduleCompletenessPct: number;
    moduleActivationPct: number;
    functionalityPct: number;
    integrationPct: number;
    testingPct: number;
    securityValidationPct: number;
    financialCalculationPct: number;
  };
  scores: {
    availabilityScore: number;
    activationScore: number;
    functionalityScore: number;
    integrationScore: number;
    testingScore: number;
    securityScore: number;
    financialAccuracyScore: number;
    completionRatePct: number;
    verifiedPassRatePct: number;
    verifiedItemsCount: number;
    passedVerifiedItemsCount: number;
    unverifiedItemsCount: number;
    totalCatalogItems: number;
    finalSystemStatus: FinalSystemStatus;
    readinessReason: string;
    readinessGates: Array<{
      gate: string;
      required: string;
      actual: string;
      passed: boolean;
    }>;
  };
  findingsSummary: {
    total: number;
    open: number;
    verified: number;
    closed: number;
    critical: number;
    high: number;
    medium: number;
    low: number;
  };
  integrationSummary: {
    total: number;
    connected: number;
    partiallyConnected: number;
    disconnected: number;
    notVerified: number;
  };
  financialCalcSummary: {
    total: number;
    passed: number;
    failed: number;
    notAvailable: number;
    notTested: number;
    error: number;
  };
  phases: AuditPhaseSummary[];
  moduleMatrix: Array<{
    id: string;
    moduleNumber: number;
    phaseNumber: number;
    code: string;
    name: string;
    availabilityStatus: AvailabilityStatus;
    activationStatus: ActivationStatus;
    functionalityStatus: FunctionalityStatus;
    integrationStatus: IntegrationStatus;
    testingStatus: TestingStatus;
    progressPct: number;
    submoduleCount: number;
  }>;
  latestRun: AuditRunRecord | null;
  recentRuns: AuditRunRecord[];
  permissions: {
    canView: boolean;
    canEditNotes: boolean;
    canRunAudit: boolean;
    canManageConfig: boolean;
    canVerifyCloseFindings: boolean;
    role: string;
  };
}

export interface AuditEvidenceRecord {
  id: string;
  tenantId: string;
  targetType: 'MODULE' | 'SUBMODULE' | 'FINDING' | 'RUN';
  targetId: string;
  runId: string | null;
  evidenceType: 'STATIC_SCAN' | 'HTTP_PROBE' | 'DB_INSPECT' | 'CALC_TEST' | 'UPLOAD' | 'NOTE' | 'SCREENSHOT';
  title: string;
  contentText: string;
  fileName: string | null;
  mimeType: string | null;
  fileSizeBytes: number;
  hasAttachment: boolean;
  sourceRef: string;
  redacted: boolean;
  createdAt: string;
  createdBy: string | null;
}

export interface AuditFindingRecord {
  id: string;
  tenantId: string;
  runId: string | null;
  findingCode: string;
  title: string;
  moduleId: string | null;
  moduleName: string;
  submoduleId: string | null;
  submoduleName: string;
  riskLevel: FindingRiskLevel;
  category: string;
  description: string;
  evidenceText: string;
  impact: string;
  recommendation: string;
  picUser: string;
  targetDate: string | null;
  remediationStatus: FindingRemediationStatus;
  verifiedAt: string | null;
  verifiedBy: string | null;
  reauditResult: string;
  closedAt: string | null;
  closedBy: string | null;
  isAutoGenerated: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuditTestCaseRecord {
  id: string;
  tenantId: string;
  code: string;
  category: 'FINANCIAL_CALC' | 'INTEGRATION' | 'SECURITY' | 'DATABASE' | 'FUNCTIONAL';
  formulaName: string;
  moduleNumber: number;
  engineFunction: string;
  description: string;
  inputJson: Record<string, unknown>;
  expectedOutputJson: Record<string, unknown>;
  tolerance: number;
  actualOutputJson: Record<string, unknown>;
  diffDetail: string;
  status: TestCaseStatus;
  lastRunId: string | null;
  lastRunAt: string | null;
  durationMs: number;
}

export interface AuditDependencyRecord {
  id: string;
  tenantId: string;
  code: string;
  sourceModuleNumber: number;
  sourceModuleName: string;
  targetModuleNumber: number;
  targetModuleName: string;
  dataFlowLabel: string;
  flowType: string;
  status: DependencyStatus;
  evidenceText: string;
  apiVerified: boolean;
  dbVerified: boolean;
  logicVerified: boolean;
  lastCheckedAt: string | null;
}

export interface AuditHistoryRecord {
  id: string;
  tenantId: string;
  entityType: string;
  entityId: string;
  action: string;
  actorId: string | null;
  actorName: string;
  actorRole: string;
  beforeJson: unknown;
  afterJson: unknown;
  note: string;
  correlationId: string | null;
  createdAt: string;
}

export interface AuditConfigurationRecord {
  id: string;
  tenantId: string;
  configKey: string;
  numericTolerance: number;
  enableLiveHttpProbe: boolean;
  probeTimeoutMs: number;
  minAvailabilityForReady: number;
  minFunctionalityForReady: number;
  minIntegrationForReady: number;
  minTestingForReady: number;
  minSecurityForReady: number;
  minFinancialForReady: number;
  requireZeroCriticalFindings: boolean;
  requireZeroHighFindings: boolean;
  appVersion: string;
  organizationLabel: string;
  catalogVersion: string;
  updatedAt: string;
}

export interface DatabaseAuditPayload {
  sqlite: {
    totalTables: number;
    totalIndexes: number;
    totalTriggers: number;
    migrationsApplied: number;
    migrationFiles: string[];
    tablesWithTenantId: number;
    tablesWithForeignKeys: number;
    tables: Array<{
      name: string;
      columnCount: number;
      indexCount: number;
      foreignKeyCount: number;
      rowCount: number;
      hasTenantId: boolean;
      hasCreatedAt: boolean;
    }>;
  };
  supabase: {
    migrationCount: number;
    migrationFiles: string[];
    totalTablesDeclared: number;
    rlsEnabledCount: number;
    rlsCoveragePct: number;
    policyCount: number;
    appendOnlyTriggers: number;
    missingRlsTables: string[];
  };
  auditTablesStatus: Array<{
    name: string;
    existsInSqlite: boolean;
    existsInSupabase: boolean;
    rlsEnabledInSupabase: boolean;
    rowCount: number;
  }>;
}

export interface SecurityAuditPayload {
  overallScore: number;
  checks: Array<{
    code: string;
    name: string;
    category: string;
    status: 'PASSED' | 'WARNING' | 'FAILED' | 'UNVERIFIED';
    detail: string;
    evidence: string;
  }>;
  rbacRoles: Array<{
    role: string;
    permissionCount: number;
    canViewAudit: boolean;
    canEditNotes: boolean;
    canRunAudit: boolean;
    canManageConfig: boolean;
    canVerifyCloseFindings: boolean;
  }>;
  protectedRouteFiles: Array<{
    file: string;
    routeCount: number;
    hasRequireAuth: boolean;
    hasZodValidation: boolean;
  }>;
  environmentFlags: {
    sessionSecretConfigured: boolean;
    supabaseConfigured: boolean;
    redisConfigured: boolean;
    geminiConfigured: boolean;
  };
}

export const AUDIT_REPORT_CATALOG: Array<{
  type: AuditReportType;
  number: number;
  title: string;
  description: string;
  category: string;
}> = [
  { type: 'overall_completeness', number: 1, title: 'Overall System Completeness Report', description: 'Ringkasan eksekutif kelengkapan 8 Phase, 66 modul, 998 submodul, 7 skor audit, dan status akhir sistem.', category: 'Executive' },
  { type: 'phase_completion', number: 2, title: 'Phase Completion Report', description: 'Perbandingan detail progres, ketersediaan, aktivasi, fungsi, dan kelulusan audit Phase 1 hingga Phase 8.', category: 'Executive' },
  { type: 'module_availability', number: 3, title: 'Module Availability Report', description: 'Daftar lengkap 66 modul dengan 5 dimensi status terpisah, lokasi file, API, tabel DB, dan bukti.', category: 'Checklist' },
  { type: 'submodule_availability', number: 4, title: 'Submodule Availability Report', description: 'Daftar lengkap seluruh 998 submodul master architecture beserta status keberadaan, aktivasi, dan pengujian.', category: 'Checklist' },
  { type: 'functionality_audit', number: 5, title: 'Functionality Audit Report', description: 'Evaluasi fungsi bisnis, status Normal/Sebagian/Error/Belum Diuji, dan error yang ditemukan per modul.', category: 'Technical' },
  { type: 'integration_audit', number: 6, title: 'Integration Audit Report', description: 'Peta ketergantungan antarmodul, koneksi frontend-API-database, dan status aliran data aktual.', category: 'Technical' },
  { type: 'database_audit', number: 7, title: 'Database Audit Report', description: 'Audit tabel SQLite & Supabase, migration, foreign key, index, isolasi tenant, dan cakupan RLS.', category: 'Technical' },
  { type: 'security_audit', number: 8, title: 'Security Audit Report', description: 'Audit autentikasi, matriks RBAC 15 peran, proteksi route, RLS, header keamanan, dan sanitasi secret.', category: 'Security' },
  { type: 'financial_calculation', number: 9, title: 'Financial Calculation Audit Report', description: 'Hasil pengujian 34 formula keuangan inti melawan fungsi produksi (input, expected, actual, tolerance, diff).', category: 'Financial' },
  { type: 'testing_report', number: 10, title: 'Testing Report', description: 'Rekap hasil eksekusi pengujian unit, integrasi, E2E, keamanan, dan riwayat audit run.', category: 'Quality' },
  { type: 'critical_findings', number: 11, title: 'Critical Findings Report', description: 'Daftar temuan risiko Critical & High beserta dampak, bukti teknis, dan rekomendasi remediasi.', category: 'Governance' },
  { type: 'remediation_report', number: 12, title: 'Remediation Report', description: 'Seluruh temuan audit, PIC penanggung jawab, target penyelesaian, status perbaikan, dan verifikasi ulang.', category: 'Governance' },
  { type: 'production_readiness', number: 13, title: 'Final Production Readiness Report', description: 'Penilaian gerbang kesiapan produksi berdasarkan bukti nyata (keamanan, integritas data, formula, integrasi, testing).', category: 'Executive' },
];

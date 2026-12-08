export type AuditTestStatus =
  | 'PASS'
  | 'FAIL'
  | 'WARNING'
  | 'NOT_TESTED'
  | 'BLOCKED'
  | 'NOT_APPLICABLE';

export type AuditSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO';
export type AuditRiskCategory = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
export type AuditEnvironment = 'LOCAL' | 'STAGING' | 'PRODUCTION';
export type AuditMode = 'FULL' | 'MODULE' | 'RETEST' | 'SELF_AUDIT';
export type AuditRunStatus = 'QUEUED' | 'RUNNING' | 'PAUSED' | 'STOPPED' | 'COMPLETED' | 'FAILED';
export type RemediationStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'ACCEPTED_RISK';

export type AuditDimensionId =
  | 'functional'
  | 'security'
  | 'performance'
  | 'code_quality'
  | 'reliability'
  | 'accessibility'
  | 'compatibility'
  | 'deployment';

export const DIMENSION_WEIGHTS: Record<AuditDimensionId, number> = {
  functional: 25,
  security: 20,
  performance: 15,
  code_quality: 10,
  reliability: 10,
  accessibility: 8,
  compatibility: 7,
  deployment: 5,
};

export const DIMENSION_LABELS: Record<AuditDimensionId, { name: string; labelId: string; description: string }> = {
  functional: {
    name: 'Functional Integrity & API/DB',
    labelId: 'Integritas Fungsional & API/DB',
    description: 'Validasi endpoint API, integritas relasional DB, aturan bisnis, RLS, dan automated test suite.',
  },
  security: {
    name: 'Security (OWASP & ASVS)',
    labelId: 'Keamanan (OWASP & ASVS)',
    description: 'Cakupan autentikasi route, deteksi secret, proteksi injeksi, header keamanan, CORS, dan audit dependensi.',
  },
  performance: {
    name: 'Performance & Efficiency',
    labelId: 'Performa & Efisiensi',
    description: 'Latensi API (Avg/P50/P90/P95/P99), throughput, ukuran bundle dist/, query DB, dan memori/CPU runtime.',
  },
  code_quality: {
    name: 'Code Quality & Architecture',
    labelId: 'Kualitas Kode & Arsitektur',
    description: 'Kompilasi TypeScript ketat, kompleksitas file, ketergantungan sirkular, broken imports, dan pola tidak aman.',
  },
  reliability: {
    name: 'Reliability & Resilience',
    labelId: 'Keandalan & Ketahanan',
    description: 'Penanganan JSON rusak (400), route 404 terstruktur, token invalid (401), readiness check, dan fallback offline.',
  },
  accessibility: {
    name: 'Accessibility (WCAG 2.2 AA)',
    labelId: 'Aksesibilitas (WCAG 2.2 AA)',
    description: 'Rasio kontras warna riil (luminansi relatif), atribut semantik JSX/HTML, modal ARIA, dan preferensi motion.',
  },
  compatibility: {
    name: 'Compatibility & Responsiveness',
    labelId: 'Kompatibilitas & Responsivitas',
    description: 'Cakupan CSS responsif lintas 9 viewport (320–1920px), matriks browser desktop/mobile, serta status Playwright.',
  },
  deployment: {
    name: 'Deployment Readiness',
    labelId: 'Kesiapan Deployment',
    description: 'Skrip build/start, kelengkapan .env.example, konfigurasi serverless/Docker/Vercel, dan kesiapan DR/backup.',
  },
};

export const ALL_DIMENSIONS: AuditDimensionId[] = [
  'functional',
  'security',
  'performance',
  'code_quality',
  'reliability',
  'accessibility',
  'compatibility',
  'deployment',
];

export type ScoreClassification =
  | 'Excellent'
  | 'Very Good'
  | 'Good'
  | 'Needs Improvement'
  | 'Poor'
  | 'Critical Condition'
  | 'NOT_TESTED';

export interface ToolAvailabilityEntry {
  tool: string;
  category: 'static' | 'e2e' | 'performance' | 'security' | 'runtime' | 'dependency';
  available: boolean;
  path?: string;
  impactWhenMissing: string;
  installHint: string;
}

export interface StackAdapterInfo {
  id: string;
  ecosystem: 'javascript_typescript' | 'python' | 'database' | 'infrastructure' | 'api';
  name: string;
  detected: boolean;
  versionHint?: string;
  evidenceFiles: string[];
  recommendedTools: string[];
}

export interface StackSummary {
  primaryLanguage: string;
  languages: string[];
  frontendFrameworks: string[];
  backendFrameworks: string[];
  databases: string[];
  infrastructure: string[];
  apiStyles: string[];
  packageManagers: string[];
  adapters: StackAdapterInfo[];
  recommendedToolchain: string[];
}

export interface RepoRouteInfo {
  method: string;
  path: string;
  file: string;
  line: number;
  hasAuthGuard: boolean;
}

export interface RepoTableInfo {
  tableName: string;
  source: 'sqlite' | 'postgres';
  file: string;
  hasRls?: boolean;
}

export interface RepoSummary {
  rootName: string;
  scannedAt: string;
  scopeSubdir?: string;
  totalFiles: number;
  totalLines: number;
  totalBytes: number;
  languageBreakdown: Array<{ language: string; files: number; lines: number; bytes: number; sharePct: number }>;
  frontendFiles: number;
  backendFiles: number;
  testFiles: number;
  configFiles: number;
  migrationFiles: { sqlite: number; supabase: number };
  apiRoutes: RepoRouteInfo[];
  dbTables: RepoTableInfo[];
  dependencyEdges: number;
  circularDependencies: string[][];
  brokenImports: Array<{ file: string; specifier: string; line: number }>;
  duplicateFilenames: Array<{ name: string; paths: string[] }>;
  duplicateContentGroups: Array<{ hash: string; bytes: number; paths: string[] }>;
  unusedFiles: string[];
  unusedDependencies: string[];
  missingDependencies: string[];
  envExampleKeys: string[];
  referencedEnvKeys: string[];
  undocumentedEnvKeys: string[];
  largestFiles: Array<{ file: string; lines: number; bytes: number }>;
}

export interface AuditTestRecord {
  id: string;
  testCode: string;
  dimension: AuditDimensionId;
  category: string;
  scenario: string;
  testType: 'AUTOMATED' | 'STATIC' | 'DYNAMIC' | 'BENCHMARK' | 'MANUAL_REQUIRED';
  testInput: string;
  expectedResult: string;
  actualResult: string;
  status: AuditTestStatus;
  durationMs: number;
  errorDetail?: string | null;
  evidence: Record<string, unknown>;
  executedAt: string;
}

export interface AuditFindingRecord {
  id: string;
  findingCode: string;
  module: string;
  dimension: AuditDimensionId;
  title: string;
  description: string;
  severity: AuditSeverity;
  cvssScore: number | null;
  likelihood: number; // 1..5
  impact: number; // 1..5
  riskScore: number; // 1..25
  riskCategory: AuditRiskCategory;
  symptom: string;
  rootCause: string;
  affectedFile: string | null;
  affectedLine: number | null;
  technicalImpact: string;
  businessImpact: string;
  reproductionSteps: string;
  evidenceText: string;
  remediationPriority: 'P0' | 'P1' | 'P2' | 'P3' | 'P4';
  proposedSolution: string;
  validationCriteria: string;
  remediationStatus: RemediationStatus;
  resolvedAt?: string | null;
  notes?: string;
}

export interface DimensionScore {
  dimension: AuditDimensionId;
  name: string;
  labelId: string;
  weightPct: number;
  score: number | null; // null if NOT_TESTED
  classification: ScoreClassification;
  status: 'TESTED' | 'PARTIAL' | 'NOT_TESTED' | 'BLOCKED';
  coveragePct: number;
  totalChecks: number;
  passed: number;
  failed: number;
  warning: number;
  blocked: number;
  notTested: number;
  notApplicable: number;
  findingsCount: number;
  criticalCount: number;
  highCount: number;
  weightedContribution: number | null;
}

export interface StrategicOption {
  tier: 'QUICK_FIX' | 'STANDARD_FIX' | 'STRUCTURAL_REFACTOR' | 'LONG_TERM_ARCHITECTURE';
  title: string;
  summary: string;
  pros: string[];
  cons: string[];
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  effortEstimate: string;
  whenToUse: string;
}

export interface DimensionIntelligence {
  dimension: AuditDimensionId;
  labelId: string;
  score: number | null;
  classification: ScoreClassification;
  descriptive: string;
  diagnostic: string;
  impact: string;
  prescriptive: string[];
  strategicOptions: StrategicOption[];
}

export interface ExecutiveIntelligence {
  summaryParagraph: string;
  readinessVerdict: 'PRODUCTION_READY' | 'CONDITIONAL_RELEASE' | 'NOT_READY' | 'INSUFFICIENT_EVIDENCE';
  readinessHeadline: string;
  criticalGateTriggered: boolean;
  criticalGateReasons: string[];
  topStrengths: string[];
  topRisks: string[];
  limitationsAndManualNeeds: string[];
  dimensions: Record<string, DimensionIntelligence>;
}

export interface EndpointLatencySample {
  endpoint: string;
  method: string;
  concurrency: number;
  requests: number;
  successCount: number;
  errorCount: number;
  errorRatePct: number;
  avgMs: number;
  minMs: number;
  p50Ms: number;
  p90Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  rps: number;
}

export interface PerformanceSummary {
  measuredAt: string;
  distExists: boolean;
  totalDistBytes: number;
  jsBundleBytes: number;
  cssBundleBytes: number;
  chunkCount: number;
  largestChunks: Array<{ file: string; bytes: number; kb: number }>;
  apiBenchmarks: EndpointLatencySample[];
  sqliteBenchmarks: Array<{ queryName: string; iterations: number; avgMs: number; p95Ms: number; rowCount: number }>;
  runtimeResources: {
    rssMb: number;
    heapUsedMb: number;
    heapTotalMb: number;
    externalMb: number;
    cpuLoad1m: number;
    cpuCount: number;
    nodeVersion: string;
    uptimeSec: number;
  };
  coreWebVitals: {
    status: 'BLOCKED' | 'NOT_TESTED' | 'MEASURED';
    reason: string;
    lcpMs: number | null;
    inpMs: number | null;
    cls: number | null;
    fcpMs: number | null;
    ttfbMs: number | null;
  };
  loadProfiles: Array<{
    profile: string;
    targetUsers: number;
    status: AuditTestStatus;
    note: string;
    p95Ms?: number;
    rps?: number;
    errorRatePct?: number;
  }>;
}

export interface ContrastCheckEntry {
  theme: 'dark' | 'light';
  pairName: string;
  foreground: string;
  background: string;
  ratio: number;
  requiredRatio: number;
  level: 'AA_NORMAL' | 'AA_LARGE';
  passed: boolean;
}

export interface CompatibilitySummary {
  browsers: Array<{
    platform: 'Desktop' | 'Mobile';
    browser: string;
    engine: string;
    status: AuditTestStatus;
    verificationMethod: 'STATIC_CSS_TARGET' | 'AUTOMATED_BROWSER' | 'MANUAL_REQUIRED';
    note: string;
  }>;
  viewports: Array<{
    widthPx: number;
    label: string;
    category: 'Mobile' | 'Tablet' | 'Laptop' | 'Desktop';
    tailwindBreakpoint: string;
    cssClassesDetected: number;
    staticOverflowProtection: boolean;
    liveRenderStatus: AuditTestStatus;
    note: string;
  }>;
  contrastChecks: ContrastCheckEntry[];
  staticA11yMetrics: {
    hasHtmlLang: boolean;
    hasViewportMeta: boolean;
    blocksPinchZoom: boolean;
    imgCount: number;
    imgMissingAlt: number;
    dialogCount: number;
    dialogMissingAriaModal: number;
    iconButtonSuspects: number;
    hasReducedMotionSupport: boolean;
    hasFocusVisibleSupport: boolean;
    headingCounts: Record<string, number>;
  };
  automatedVsManualNote: string;
}

export interface AuditLogEntry {
  timestamp: string;
  level: 'INFO' | 'WARN' | 'ERROR' | 'SUCCESS';
  stage: string;
  message: string;
}

export interface AuditRunOptions {
  environment: AuditEnvironment;
  mode: AuditMode;
  modules: AuditDimensionId[];
  runVitest: boolean;
  includeLoadTest: boolean;
  confirmProductionLoad: boolean;
  targetSubdir?: string; // used internally for SELF_AUDIT only (never arbitrary path!)
}

export interface AuditRunDetail {
  id: string;
  tenantId: string;
  environment: AuditEnvironment;
  mode: AuditMode;
  status: AuditRunStatus;
  targetScope: string;
  parentRunId: string | null;
  selectedModules: AuditDimensionId[];
  options: AuditRunOptions;
  progressPct: number;
  currentStage: string | null;
  startedAt: string;
  completedAt: string | null;
  durationMs: number;
  overallScore: number | null;
  classification: ScoreClassification;
  coveragePct: number;
  confidencePct: number;
  productionReady: boolean;
  readinessReason: string;
  counts: {
    critical: number;
    high: number;
    medium: number;
    low: number;
    info: number;
    passed: number;
    failed: number;
    warning: number;
    blocked: number;
    notTested: number;
    notApplicable: number;
    totalTests: number;
    totalFindings: number;
  };
  repoSummary: RepoSummary | null;
  stackSummary: StackSummary | null;
  scores: DimensionScore[];
  performance: PerformanceSummary | null;
  compatibility: CompatibilitySummary | null;
  intelligence: ExecutiveIntelligence | null;
  toolAvailability: ToolAvailabilityEntry[];
  logs: AuditLogEntry[];
  errorMessage: string | null;
  createdBy: string | null;
  tests: AuditTestRecord[];
  findings: AuditFindingRecord[];
}

export interface AuditRunComparison {
  baseRunId: string;
  targetRunId: string;
  baseStartedAt: string;
  targetStartedAt: string;
  overallScoreDelta: number | null;
  coverageDelta: number;
  dimensionDeltas: Array<{
    dimension: AuditDimensionId;
    labelId: string;
    baseScore: number | null;
    targetScore: number | null;
    delta: number | null;
  }>;
  newFindings: AuditFindingRecord[];
  resolvedFindings: AuditFindingRecord[];
  persistentFindings: number;
  testRegressions: Array<{
    testCode: string;
    scenario: string;
    dimension: AuditDimensionId;
    baseStatus: AuditTestStatus;
    targetStatus: AuditTestStatus;
  }>;
  testImprovements: Array<{
    testCode: string;
    scenario: string;
    dimension: AuditDimensionId;
    baseStatus: AuditTestStatus;
    targetStatus: AuditTestStatus;
  }>;
}

export interface ModuleAuditResult {
  tests: AuditTestRecord[];
  findings: AuditFindingRecord[];
}

export function classifyScore(score: number | null): ScoreClassification {
  if (score === null || Number.isNaN(score)) return 'NOT_TESTED';
  if (score >= 95) return 'Excellent';
  if (score >= 85) return 'Very Good';
  if (score >= 75) return 'Good';
  if (score >= 60) return 'Needs Improvement';
  if (score >= 40) return 'Poor';
  return 'Critical Condition';
}

export function computeRiskCategory(likelihood: number, impact: number): {
  riskScore: number;
  riskCategory: AuditRiskCategory;
} {
  const l = Math.max(1, Math.min(5, Math.round(likelihood)));
  const i = Math.max(1, Math.min(5, Math.round(impact)));
  const riskScore = l * i;
  if (riskScore >= 20) return { riskScore, riskCategory: 'CRITICAL' };
  if (riskScore >= 15) return { riskScore, riskCategory: 'HIGH' };
  if (riskScore >= 8) return { riskScore, riskCategory: 'MEDIUM' };
  return { riskScore, riskCategory: 'LOW' };
}

export function makeSafeFinding(
  params: Omit<AuditFindingRecord, 'id' | 'riskScore' | 'riskCategory' | 'remediationStatus'> & {
    id: string;
    remediationStatus?: RemediationStatus;
  }
): AuditFindingRecord {
  const { riskScore, riskCategory } = computeRiskCategory(params.likelihood, params.impact);
  return {
    ...params,
    likelihood: Math.max(1, Math.min(5, Math.round(params.likelihood))),
    impact: Math.max(1, Math.min(5, Math.round(params.impact))),
    riskScore,
    riskCategory,
    remediationStatus: params.remediationStatus ?? 'OPEN',
    resolvedAt: null,
    notes: '',
  };
}

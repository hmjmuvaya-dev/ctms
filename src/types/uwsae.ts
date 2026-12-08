export type {
  AuditDimensionId,
  AuditEnvironment,
  AuditFindingRecord,
  AuditLogEntry,
  AuditMode,
  AuditRiskCategory,
  AuditRunComparison,
  AuditRunDetail,
  AuditRunOptions,
  AuditRunStatus,
  AuditSeverity,
  AuditTestRecord,
  AuditTestStatus,
  CompatibilitySummary,
  ContrastCheckEntry,
  DimensionIntelligence,
  DimensionScore,
  EndpointLatencySample,
  ExecutiveIntelligence,
  PerformanceSummary,
  RemediationStatus,
  RepoRouteInfo,
  RepoSummary,
  RepoTableInfo,
  ScoreClassification,
  StackAdapterInfo,
  StackSummary,
  StrategicOption,
  ToolAvailabilityEntry,
} from '../server/uwsae/types';

export interface AuditRunSummaryItem {
  id: string;
  tenantId: string;
  environment: 'LOCAL' | 'STAGING' | 'PRODUCTION';
  mode: 'FULL' | 'MODULE' | 'RETEST' | 'SELF_AUDIT';
  status: 'QUEUED' | 'RUNNING' | 'PAUSED' | 'STOPPED' | 'COMPLETED' | 'FAILED';
  targetScope: string;
  parentRunId: string | null;
  selectedModules: string[];
  progressPct: number;
  currentStage: string | null;
  startedAt: string;
  completedAt: string | null;
  durationMs: number;
  overallScore: number | null;
  classification: string;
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
}

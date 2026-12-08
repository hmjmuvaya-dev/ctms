import crypto from 'crypto';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { runAccessibilityAndCompatAudit } from './accessibilityAndCompatAudit';
import { runFunctionalAndApiAudit } from './functionalAndApiAudit';
import { runPerformanceAudit } from './performanceAudit';
import { runReliabilityAndDeployAudit } from './reliabilityAndDeployAudit';
import { scanRepository } from './repoScanner';
import { buildAuditIntelligence, computeWeightedScores } from './scoringAndIntelligence';
import { runSecurityAudit } from './securityAudit';
import { detectStackAdapters, probeToolAvailability } from './stackAdapters';
import { runCodeQualityAudit } from './staticAndQualityAudit';
import {
  ALL_DIMENSIONS,
  AuditDimensionId,
  AuditEnvironment,
  AuditFindingRecord,
  AuditLogEntry,
  AuditMode,
  AuditRunComparison,
  AuditRunDetail,
  AuditRunOptions,
  AuditRunStatus,
  AuditTestRecord,
  CompatibilitySummary,
  DIMENSION_LABELS,
  PerformanceSummary,
  RemediationStatus,
} from './types';

interface ActiveRunControl {
  paused: boolean;
  stopped: boolean;
}

const activeControls = new Map<string, ActiveRunControl>();

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function waitWhilePaused(runId: string, db: DatabaseSync): Promise<'CONTINUE' | 'STOPPED'> {
  const ctrl = activeControls.get(runId);
  if (!ctrl) return 'CONTINUE';
  if (ctrl.stopped) return 'STOPPED';
  while (ctrl.paused && !ctrl.stopped) {
    db.prepare(`UPDATE uwsae_audit_runs SET status = 'PAUSED' WHERE id = ?`).run(runId);
    await new Promise((r) => setTimeout(r, 200));
  }
  if (ctrl.stopped) return 'STOPPED';
  db.prepare(`UPDATE uwsae_audit_runs SET status = 'RUNNING' WHERE id = ?`).run(runId);
  return 'CONTINUE';
}

export function controlAuditRun(
  db: DatabaseSync,
  tenantId: string,
  runId: string,
  action: 'PAUSE' | 'RESUME' | 'STOP'
): { ok: boolean; status: AuditRunStatus; message: string } {
  const row = db
    .prepare(`SELECT id, status FROM uwsae_audit_runs WHERE id = ? AND tenant_id = ?`)
    .get(runId, tenantId) as { id: string; status: AuditRunStatus } | undefined;
  if (!row) {
    return { ok: false, status: 'FAILED', message: 'Sesi audit tidak ditemukan.' };
  }
  const ctrl = activeControls.get(runId);
  if (!ctrl || ['COMPLETED', 'FAILED', 'STOPPED'].includes(row.status)) {
    return { ok: false, status: row.status, message: `Sesi audit sudah berada pada status ${row.status}.` };
  }
  if (action === 'PAUSE') {
    ctrl.paused = true;
    db.prepare(`UPDATE uwsae_audit_runs SET status = 'PAUSED' WHERE id = ?`).run(runId);
    return { ok: true, status: 'PAUSED', message: 'Eksekusi audit dijeda.' };
  }
  if (action === 'RESUME') {
    ctrl.paused = false;
    db.prepare(`UPDATE uwsae_audit_runs SET status = 'RUNNING' WHERE id = ?`).run(runId);
    return { ok: true, status: 'RUNNING', message: 'Eksekusi audit dilanjutkan.' };
  }
  ctrl.stopped = true;
  ctrl.paused = false;
  db.prepare(`UPDATE uwsae_audit_runs SET status = 'STOPPED', completed_at = datetime('now') WHERE id = ?`).run(runId);
  return { ok: true, status: 'STOPPED', message: 'Eksekusi audit dihentikan oleh pengguna.' };
}

export interface StartAuditInput {
  tenantId: string;
  userId: string | null;
  environment: AuditEnvironment;
  mode: AuditMode;
  modules?: AuditDimensionId[];
  runVitest?: boolean;
  includeLoadTest?: boolean;
  confirmProductionLoad?: boolean;
  parentRunId?: string | null;
  baseUrl: string | null;
  authToken?: string | null;
  targetScope?: string;
  scopeSubdirs?: string[];
  awaitCompletion?: boolean;
}

/**
 * Starts a real evidence-based UWSAE audit run, persisting live progress, logs, tests, and findings to SQLite.
 */
export async function startAuditRun(db: DatabaseSync, input: StartAuditInput): Promise<AuditRunDetail> {
  const runId = crypto.randomUUID();
  const rootDir = path.resolve(process.cwd());
  const selectedModules: AuditDimensionId[] =
    input.modules && input.modules.length > 0
      ? Array.from(new Set(input.modules.filter((m): m is AuditDimensionId => ALL_DIMENSIONS.includes(m))))
      : [...ALL_DIMENSIONS];

  const options: AuditRunOptions = {
    environment: input.environment,
    mode: input.mode,
    modules: selectedModules,
    runVitest: Boolean(input.runVitest),
    includeLoadTest: Boolean(input.includeLoadTest),
    confirmProductionLoad: Boolean(input.confirmProductionLoad),
    targetSubdir: input.scopeSubdirs?.join(', '),
  };

  const startedAt = new Date().toISOString();
  const targetScope = input.targetScope ?? (input.mode === 'SELF_AUDIT' ? 'UWSAE_SELF_AUDIT' : 'FULL_REPOSITORY');

  db.prepare(
    `INSERT INTO uwsae_audit_runs (
      id, tenant_id, environment, mode, status, target_scope, parent_run_id,
      selected_modules_json, options_json, progress_pct, current_stage, started_at, created_by
    ) VALUES (?, ?, ?, ?, 'RUNNING', ?, ?, ?, ?, 5, 'Inisialisasi Audit Engine', ?, ?)`
  ).run(
    runId,
    input.tenantId,
    input.environment,
    input.mode,
    targetScope,
    input.parentRunId ?? null,
    JSON.stringify(selectedModules),
    JSON.stringify(options),
    startedAt,
    input.userId
  );

  const ctrl: ActiveRunControl = { paused: false, stopped: false };
  activeControls.set(runId, ctrl);

  const execute = async () => {
    const tStart = Date.now();
    const logs: AuditLogEntry[] = [];
    const log = (level: AuditLogEntry['level'], stage: string, message: string, progressPct?: number) => {
      logs.push({ timestamp: new Date().toISOString(), level, stage, message });
      if (logs.length > 300) logs.shift();
      const serialized = JSON.stringify(logs);
      if (progressPct !== undefined) {
        db.prepare(
          `UPDATE uwsae_audit_runs SET current_stage = ?, logs_json = ?, progress_pct = ? WHERE id = ?`
        ).run(stage, serialized, progressPct, runId);
      } else {
        db.prepare(
          `UPDATE uwsae_audit_runs SET current_stage = ?, logs_json = ? WHERE id = ?`
        ).run(stage, serialized, runId);
      }
    };

    const allTests: AuditTestRecord[] = [];
    const allFindings: AuditFindingRecord[] = [];
    let perfSummary: PerformanceSummary | null = null;
    let compatSummary: CompatibilitySummary | null = null;

    try {
      log('INFO', 'Discovery', `Memulai audit UWSAE (${input.mode} · ${input.environment} · scope=${targetScope})`, 8);

      const tools = probeToolAvailability(rootDir);
      const stackSummary = detectStackAdapters(rootDir);
      const availCount = tools.filter((t) => t.available).length;
      log(
        'INFO',
        'Discovery',
        `Stack terdeteksi: ${stackSummary.primaryLanguage} · Frontend(${stackSummary.frontendFrameworks.join(', ') || '-'}) · Backend(${stackSummary.backendFrameworks.join(', ') || '-'}) · DB(${stackSummary.databases.join(', ') || '-'}) · Tool tersedia: ${availCount}/${tools.length}`,
        14
      );

      if ((await waitWhilePaused(runId, db)) === 'STOPPED') throw new Error('__STOPPED__');

      log('INFO', 'Repository Scan', 'Memindai filesystem, route API, tabel SQL, dependency graph, dan .env.example...', 20);
      const repoScan = scanRepository(rootDir, input.scopeSubdirs);
      db.prepare(
        `UPDATE uwsae_audit_runs SET repo_summary_json = ?, stack_summary_json = ?, tool_availability_json = ? WHERE id = ?`
      ).run(JSON.stringify(repoScan.summary), JSON.stringify(stackSummary), JSON.stringify(tools), runId);
      log(
        'SUCCESS',
        'Repository Scan',
        `Selesai: ${repoScan.summary.totalFiles} berkas (${repoScan.summary.totalLines.toLocaleString('id-ID')} baris), ${repoScan.summary.apiRoutes.length} route API, ${repoScan.summary.dbTables.length} definisi tabel SQL.`,
        28
      );

      const stepWeights = new Map<AuditDimensionId, number>();
      const totalSelected = Math.max(1, selectedModules.length);
      let completedCount = 0;
      const nextProgress = () => Math.min(88, 28 + Math.round(((++completedCount) / totalSelected) * 60));

      // 1. Code Quality
      if (selectedModules.includes('code_quality')) {
        if ((await waitWhilePaused(runId, db)) === 'STOPPED') throw new Error('__STOPPED__');
        log('INFO', 'Code Quality', 'Menjalankan tsc --noEmit dan analisis kualitas kode statis...');
        const res = await runCodeQualityAudit(rootDir, repoScan.summary, repoScan.files);
        allTests.push(...res.tests);
        allFindings.push(...res.findings);
        log('SUCCESS', 'Code Quality', `Selesai: ${res.tests.length} pemeriksaan, ${res.findings.length} temuan.`, nextProgress());
      }
      stepWeights.set('code_quality', 1);

      // 2. Functional & API/DB
      if (selectedModules.includes('functional')) {
        if ((await waitWhilePaused(runId, db)) === 'STOPPED') throw new Error('__STOPPED__');
        log('INFO', 'Functional & API/DB', `Memeriksa integritas SQLite, RLS PostgreSQL, loopback API${options.runVitest ? ', dan Vitest suite' : ''}...`);
        const res = await runFunctionalAndApiAudit(rootDir, db, repoScan.summary, {
          baseUrl: input.baseUrl,
          authToken: input.authToken,
          tenantId: input.tenantId,
          runVitest: options.runVitest,
        });
        allTests.push(...res.tests);
        allFindings.push(...res.findings);
        log('SUCCESS', 'Functional & API/DB', `Selesai: ${res.tests.length} pemeriksaan, ${res.findings.length} temuan.`, nextProgress());
      }

      // 3. Security (OWASP)
      if (selectedModules.includes('security')) {
        if ((await waitWhilePaused(runId, db)) === 'STOPPED') throw new Error('__STOPPED__');
        log('INFO', 'Security Audit', 'Menjalankan audit OWASP Top 10 (auth route, secret scan, injeksi, header HTTP, CORS, CVE)...');
        const res = await runSecurityAudit(rootDir, repoScan.summary, repoScan.files, tools, input.baseUrl);
        allTests.push(...res.tests);
        allFindings.push(...res.findings);
        log('SUCCESS', 'Security Audit', `Selesai: ${res.tests.length} pemeriksaan, ${res.findings.length} temuan.`, nextProgress());
      }

      // 4. Performance
      if (selectedModules.includes('performance')) {
        if ((await waitWhilePaused(runId, db)) === 'STOPPED') throw new Error('__STOPPED__');
        log('INFO', 'Performance Audit', 'Mengukur bundle dist/, query SQLite, latensi API loopback, dan resource Node.js...');
        const res = await runPerformanceAudit(rootDir, db, tools, {
          baseUrl: input.baseUrl,
          authToken: input.authToken,
          tenantId: input.tenantId,
          environment: input.environment,
          includeLoadTest: options.includeLoadTest,
          confirmProductionLoad: options.confirmProductionLoad,
        });
        allTests.push(...res.tests);
        allFindings.push(...res.findings);
        perfSummary = res.summary;
        log('SUCCESS', 'Performance Audit', `Selesai: ${res.tests.length} pemeriksaan, ${res.summary.apiBenchmarks.length} benchmark API.`, nextProgress());
      }

      // 5. Accessibility & Compatibility (run once if either selected, filter tests if only one)
      if (selectedModules.includes('accessibility') || selectedModules.includes('compatibility')) {
        if ((await waitWhilePaused(runId, db)) === 'STOPPED') throw new Error('__STOPPED__');
        log('INFO', 'A11y & Compatibility', 'Menghitung rasio kontras WCAG 2.2 AA, atribut semantik TSX, dan cakupan 9 viewport...');
        const res = runAccessibilityAndCompatAudit(rootDir, repoScan.files, tools);
        const filteredTests = res.tests.filter((t) => selectedModules.includes(t.dimension));
        const filteredFindings = res.findings.filter((f) => selectedModules.includes(f.dimension));
        allTests.push(...filteredTests);
        allFindings.push(...filteredFindings);
        compatSummary = res.summary;
        if (selectedModules.includes('accessibility')) nextProgress();
        if (selectedModules.includes('compatibility')) completedCount++;
        log(
          'SUCCESS',
          'A11y & Compatibility',
          `Selesai: ${filteredTests.length} pemeriksaan, ${res.summary.contrastChecks.length} cek kontras WCAG.`,
          Math.min(88, 28 + Math.round((completedCount / totalSelected) * 60))
        );
      }

      // 6. Reliability & Deployment Readiness
      if (selectedModules.includes('reliability') || selectedModules.includes('deployment')) {
        if ((await waitWhilePaused(runId, db)) === 'STOPPED') throw new Error('__STOPPED__');
        log('INFO', 'Reliability & Deploy', 'Menguji ketahanan error HTTP (400/404/401), ErrorBoundary, backup/DR, dan kesiapan deploy...');
        const res = await runReliabilityAndDeployAudit(rootDir, repoScan.summary, repoScan.files, {
          baseUrl: input.baseUrl,
          environment: input.environment,
        });
        const filteredTests = res.tests.filter((t) => selectedModules.includes(t.dimension));
        const filteredFindings = res.findings.filter((f) => selectedModules.includes(f.dimension));
        allTests.push(...filteredTests);
        allFindings.push(...filteredFindings);
        log('SUCCESS', 'Reliability & Deploy', `Selesai: ${filteredTests.length} pemeriksaan, ${filteredFindings.length} temuan.`, 90);
      }

      // 7. Weighted Scoring & Automated Audit Intelligence
      log('INFO', 'Intelligence Engine', 'Menghitung skor berbobot 8 dimensi, Critical Gate, dan menyusun analisis 5-bagian...', 94);
      const scoring = computeWeightedScores(allTests, allFindings);
      const intelligence = buildAuditIntelligence(scoring, allTests, allFindings, repoScan.summary, tools);

      // Persist tests and findings transactionally
      const insertTest = db.prepare(
        `INSERT INTO uwsae_audit_tests (
          id, run_id, tenant_id, test_code, dimension, category, scenario, test_type,
          test_input, expected_result, actual_result, status, duration_ms, error_detail, evidence_json, executed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const insertFinding = db.prepare(
        `INSERT INTO uwsae_audit_findings (
          id, run_id, tenant_id, finding_code, module, dimension, title, description, severity, cvss_score,
          likelihood, impact, risk_score, risk_category, symptom, root_cause, affected_file, affected_line,
          technical_impact, business_impact, reproduction_steps, evidence_text, remediation_priority,
          proposed_solution, validation_criteria, remediation_status, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const t of allTests) {
        insertTest.run(
          t.id, runId, input.tenantId, t.testCode, t.dimension, t.category, t.scenario, t.testType,
          t.testInput, t.expectedResult, t.actualResult, t.status, t.durationMs, t.errorDetail ?? null,
          JSON.stringify(t.evidence ?? {}), t.executedAt
        );
      }
      for (const f of allFindings) {
        insertFinding.run(
          f.id, runId, input.tenantId, f.findingCode, f.module, f.dimension, f.title, f.description, f.severity, f.cvssScore,
          f.likelihood, f.impact, f.riskScore, f.riskCategory, f.symptom, f.rootCause, f.affectedFile, f.affectedLine,
          f.technicalImpact, f.businessImpact, f.reproductionSteps, f.evidenceText, f.remediationPriority,
          f.proposedSolution, f.validationCriteria, f.remediationStatus, f.notes ?? ''
        );
      }

      const durationMs = Date.now() - tStart;
      logs.push({
        timestamp: new Date().toISOString(),
        level: 'SUCCESS',
        stage: 'Completed',
        message: `Audit selesai dalam ${durationMs}ms · Skor: ${scoring.overallScore ?? 'N/A'}/100 (${scoring.classification}) · Cakupan: ${scoring.coveragePct}% · Temuan: ${scoring.counts.totalFindings}`,
      });

      db.prepare(
        `UPDATE uwsae_audit_runs SET
          status = 'COMPLETED',
          progress_pct = 100,
          current_stage = 'Selesai',
          completed_at = ?,
          duration_ms = ?,
          overall_score = ?,
          classification = ?,
          coverage_pct = ?,
          confidence_pct = ?,
          production_ready = ?,
          readiness_reason = ?,
          critical_count = ?,
          high_count = ?,
          medium_count = ?,
          low_count = ?,
          info_count = ?,
          passed_count = ?,
          failed_count = ?,
          warning_count = ?,
          blocked_count = ?,
          not_tested_count = ?,
          not_applicable_count = ?,
          scores_json = ?,
          performance_json = ?,
          compatibility_json = ?,
          intelligence_json = ?,
          logs_json = ?
        WHERE id = ?`
      ).run(
        new Date().toISOString(),
        durationMs,
        scoring.overallScore,
        scoring.classification,
        scoring.coveragePct,
        scoring.confidencePct,
        scoring.productionReady ? 1 : 0,
        scoring.readinessReason,
        scoring.counts.critical,
        scoring.counts.high,
        scoring.counts.medium,
        scoring.counts.low,
        scoring.counts.info,
        scoring.counts.passed,
        scoring.counts.failed,
        scoring.counts.warning,
        scoring.counts.blocked,
        scoring.counts.notTested,
        scoring.counts.notApplicable,
        JSON.stringify(scoring.dimensionScores),
        JSON.stringify(perfSummary ?? {}),
        JSON.stringify(compatSummary ?? {}),
        JSON.stringify(intelligence),
        JSON.stringify(logs),
        runId
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === '__STOPPED__') {
        logs.push({ timestamp: new Date().toISOString(), level: 'WARN', stage: 'Stopped', message: 'Audit dihentikan oleh pengguna.' });
        db.prepare(
          `UPDATE uwsae_audit_runs SET status = 'STOPPED', completed_at = ?, duration_ms = ?, logs_json = ? WHERE id = ?`
        ).run(new Date().toISOString(), Date.now() - tStart, JSON.stringify(logs), runId);
      } else {
        logs.push({ timestamp: new Date().toISOString(), level: 'ERROR', stage: 'Failed', message: msg });
        db.prepare(
          `UPDATE uwsae_audit_runs SET status = 'FAILED', completed_at = ?, duration_ms = ?, error_message = ?, logs_json = ? WHERE id = ?`
        ).run(new Date().toISOString(), Date.now() - tStart, msg.slice(0, 500), JSON.stringify(logs), runId);
      }
    } finally {
      activeControls.delete(runId);
    }
  };

  if (input.awaitCompletion) {
    await execute();
  } else {
    void execute();
  }

  return getAuditRunDetail(db, input.tenantId, runId)!;
}

export function listAuditRuns(db: DatabaseSync, tenantId: string, limit = 30): Array<Omit<AuditRunDetail, 'tests' | 'findings' | 'repoSummary' | 'performance' | 'compatibility' | 'intelligence' | 'logs'>> {
  const rows = db
    .prepare(
      `SELECT id, tenant_id, environment, mode, status, target_scope, parent_run_id,
              selected_modules_json, options_json, progress_pct, current_stage,
              started_at, completed_at, duration_ms, overall_score, classification,
              coverage_pct, confidence_pct, production_ready, readiness_reason,
              critical_count, high_count, medium_count, low_count, info_count,
              passed_count, failed_count, warning_count, blocked_count, not_tested_count, not_applicable_count,
              scores_json, stack_summary_json, tool_availability_json, error_message, created_by
       FROM uwsae_audit_runs
       WHERE tenant_id = ?
       ORDER BY started_at DESC
       LIMIT ?`
    )
    .all(tenantId, Math.max(1, Math.min(100, limit))) as Array<Record<string, unknown>>;

  return rows.map((r) => {
    const passed = Number(r.passed_count ?? 0);
    const failed = Number(r.failed_count ?? 0);
    const warning = Number(r.warning_count ?? 0);
    const blocked = Number(r.blocked_count ?? 0);
    const notTested = Number(r.not_tested_count ?? 0);
    const notApplicable = Number(r.not_applicable_count ?? 0);
    const critical = Number(r.critical_count ?? 0);
    const high = Number(r.high_count ?? 0);
    const medium = Number(r.medium_count ?? 0);
    const low = Number(r.low_count ?? 0);
    const info = Number(r.info_count ?? 0);
    return {
      id: String(r.id),
      tenantId: String(r.tenant_id),
      environment: r.environment as AuditEnvironment,
      mode: r.mode as AuditMode,
      status: r.status as AuditRunStatus,
      targetScope: String(r.target_scope ?? 'FULL_REPOSITORY'),
      parentRunId: r.parent_run_id ? String(r.parent_run_id) : null,
      selectedModules: safeJsonParse(r.selected_modules_json as string, []),
      options: safeJsonParse(r.options_json as string, {
        environment: 'LOCAL',
        mode: 'FULL',
        modules: [],
        runVitest: false,
        includeLoadTest: false,
        confirmProductionLoad: false,
      }),
      progressPct: Number(r.progress_pct ?? 0),
      currentStage: r.current_stage ? String(r.current_stage) : null,
      startedAt: String(r.started_at),
      completedAt: r.completed_at ? String(r.completed_at) : null,
      durationMs: Number(r.duration_ms ?? 0),
      overallScore: r.overall_score === null || r.overall_score === undefined ? null : Number(r.overall_score),
      classification: (r.classification as AuditRunDetail['classification']) ?? 'NOT_TESTED',
      coveragePct: Number(r.coverage_pct ?? 0),
      confidencePct: Number(r.confidence_pct ?? 0),
      productionReady: Number(r.production_ready ?? 0) === 1,
      readinessReason: String(r.readiness_reason ?? ''),
      counts: {
        critical,
        high,
        medium,
        low,
        info,
        passed,
        failed,
        warning,
        blocked,
        notTested,
        notApplicable,
        totalTests: passed + failed + warning + blocked + notTested + notApplicable,
        totalFindings: critical + high + medium + low + info,
      },
      stackSummary: safeJsonParse(r.stack_summary_json as string, null),
      scores: safeJsonParse(r.scores_json as string, []),
      toolAvailability: safeJsonParse(r.tool_availability_json as string, []),
      errorMessage: r.error_message ? String(r.error_message) : null,
      createdBy: r.created_by ? String(r.created_by) : null,
    };
  });
}

export function getAuditRunDetail(db: DatabaseSync, tenantId: string, runId: string): AuditRunDetail | null {
  const r = db
    .prepare(`SELECT * FROM uwsae_audit_runs WHERE id = ? AND tenant_id = ?`)
    .get(runId, tenantId) as Record<string, unknown> | undefined;
  if (!r) return null;

  const testRows = db
    .prepare(`SELECT * FROM uwsae_audit_tests WHERE run_id = ? AND tenant_id = ? ORDER BY test_code ASC`)
    .all(runId, tenantId) as Array<Record<string, unknown>>;

  const findingRows = db
    .prepare(`SELECT * FROM uwsae_audit_findings WHERE run_id = ? AND tenant_id = ? ORDER BY risk_score DESC, finding_code ASC`)
    .all(runId, tenantId) as Array<Record<string, unknown>>;

  const tests: AuditTestRecord[] = testRows.map((t) => ({
    id: String(t.id),
    testCode: String(t.test_code),
    dimension: t.dimension as AuditDimensionId,
    category: String(t.category),
    scenario: String(t.scenario),
    testType: t.test_type as AuditTestRecord['testType'],
    testInput: String(t.test_input ?? ''),
    expectedResult: String(t.expected_result ?? ''),
    actualResult: String(t.actual_result ?? ''),
    status: t.status as AuditTestRecord['status'],
    durationMs: Number(t.duration_ms ?? 0),
    errorDetail: t.error_detail ? String(t.error_detail) : null,
    evidence: safeJsonParse(t.evidence_json as string, {}),
    executedAt: String(t.executed_at),
  }));

  const findings: AuditFindingRecord[] = findingRows.map((f) => ({
    id: String(f.id),
    findingCode: String(f.finding_code),
    module: String(f.module),
    dimension: f.dimension as AuditDimensionId,
    title: String(f.title),
    description: String(f.description),
    severity: f.severity as AuditFindingRecord['severity'],
    cvssScore: f.cvss_score === null || f.cvss_score === undefined ? null : Number(f.cvss_score),
    likelihood: Number(f.likelihood),
    impact: Number(f.impact),
    riskScore: Number(f.risk_score),
    riskCategory: f.risk_category as AuditFindingRecord['riskCategory'],
    symptom: String(f.symptom ?? ''),
    rootCause: String(f.root_cause ?? ''),
    affectedFile: f.affected_file ? String(f.affected_file) : null,
    affectedLine: f.affected_line === null || f.affected_line === undefined ? null : Number(f.affected_line),
    technicalImpact: String(f.technical_impact ?? ''),
    businessImpact: String(f.business_impact ?? ''),
    reproductionSteps: String(f.reproduction_steps ?? ''),
    evidenceText: String(f.evidence_text ?? ''),
    remediationPriority: f.remediation_priority as AuditFindingRecord['remediationPriority'],
    proposedSolution: String(f.proposed_solution ?? ''),
    validationCriteria: String(f.validation_criteria ?? ''),
    remediationStatus: f.remediation_status as RemediationStatus,
    resolvedAt: f.resolved_at ? String(f.resolved_at) : null,
    notes: String(f.notes ?? ''),
  }));

  const repoRaw = safeJsonParse<Record<string, unknown>>(r.repo_summary_json as string, {});
  const stackRaw = safeJsonParse<Record<string, unknown>>(r.stack_summary_json as string, {});
  const perfRaw = safeJsonParse<Record<string, unknown>>(r.performance_json as string, {});
  const compatRaw = safeJsonParse<Record<string, unknown>>(r.compatibility_json as string, {});
  const intelRaw = safeJsonParse<Record<string, unknown>>(r.intelligence_json as string, {});

  const passed = Number(r.passed_count ?? 0);
  const failed = Number(r.failed_count ?? 0);
  const warning = Number(r.warning_count ?? 0);
  const blocked = Number(r.blocked_count ?? 0);
  const notTested = Number(r.not_tested_count ?? 0);
  const notApplicable = Number(r.not_applicable_count ?? 0);

  return {
    id: String(r.id),
    tenantId: String(r.tenant_id),
    environment: r.environment as AuditEnvironment,
    mode: r.mode as AuditMode,
    status: r.status as AuditRunStatus,
    targetScope: String(r.target_scope ?? 'FULL_REPOSITORY'),
    parentRunId: r.parent_run_id ? String(r.parent_run_id) : null,
    selectedModules: safeJsonParse(r.selected_modules_json as string, []),
    options: safeJsonParse(r.options_json as string, {
      environment: 'LOCAL',
      mode: 'FULL',
      modules: [],
      runVitest: false,
      includeLoadTest: false,
      confirmProductionLoad: false,
    }),
    progressPct: Number(r.progress_pct ?? 0),
    currentStage: r.current_stage ? String(r.current_stage) : null,
    startedAt: String(r.started_at),
    completedAt: r.completed_at ? String(r.completed_at) : null,
    durationMs: Number(r.duration_ms ?? 0),
    overallScore: r.overall_score === null || r.overall_score === undefined ? null : Number(r.overall_score),
    classification: (r.classification as AuditRunDetail['classification']) ?? 'NOT_TESTED',
    coveragePct: Number(r.coverage_pct ?? 0),
    confidencePct: Number(r.confidence_pct ?? 0),
    productionReady: Number(r.production_ready ?? 0) === 1,
    readinessReason: String(r.readiness_reason ?? ''),
    counts: {
      critical: Number(r.critical_count ?? 0),
      high: Number(r.high_count ?? 0),
      medium: Number(r.medium_count ?? 0),
      low: Number(r.low_count ?? 0),
      info: Number(r.info_count ?? 0),
      passed,
      failed,
      warning,
      blocked,
      notTested,
      notApplicable,
      totalTests: tests.length || passed + failed + warning + blocked + notTested + notApplicable,
      totalFindings: findings.length,
    },
    repoSummary: Object.keys(repoRaw).length > 0 ? (repoRaw as unknown as AuditRunDetail['repoSummary']) : null,
    stackSummary: Object.keys(stackRaw).length > 0 ? (stackRaw as unknown as AuditRunDetail['stackSummary']) : null,
    scores: safeJsonParse(r.scores_json as string, []),
    performance: Object.keys(perfRaw).length > 0 ? (perfRaw as unknown as PerformanceSummary) : null,
    compatibility: Object.keys(compatRaw).length > 0 ? (compatRaw as unknown as CompatibilitySummary) : null,
    intelligence: Object.keys(intelRaw).length > 0 ? (intelRaw as unknown as AuditRunDetail['intelligence']) : null,
    toolAvailability: safeJsonParse(r.tool_availability_json as string, []),
    logs: safeJsonParse(r.logs_json as string, []),
    errorMessage: r.error_message ? String(r.error_message) : null,
    createdBy: r.created_by ? String(r.created_by) : null,
    tests,
    findings,
  };
}

export function updateFindingRemediation(
  db: DatabaseSync,
  tenantId: string,
  findingId: string,
  status: RemediationStatus,
  notes?: string
): { finding: AuditFindingRecord; runSummary: { overallScore: number | null; productionReady: boolean } } | null {
  const existing = db
    .prepare(`SELECT id, run_id FROM uwsae_audit_findings WHERE id = ? AND tenant_id = ?`)
    .get(findingId, tenantId) as { id: string; run_id: string } | undefined;
  if (!existing) return null;

  const resolvedAt = status === 'RESOLVED' ? new Date().toISOString() : null;
  db.prepare(
    `UPDATE uwsae_audit_findings
     SET remediation_status = ?, resolved_at = ?, notes = COALESCE(?, notes), updated_at = datetime('now')
     WHERE id = ? AND tenant_id = ?`
  ).run(status, resolvedAt, notes !== undefined ? notes : null, findingId, tenantId);

  // Recalculate run severity counts & scores dynamically when a finding changes status
  const detail = getAuditRunDetail(db, tenantId, existing.run_id);
  if (!detail) return null;
  const recalc = computeWeightedScores(detail.tests, detail.findings);
  db.prepare(
    `UPDATE uwsae_audit_runs SET
      overall_score = ?, classification = ?, production_ready = ?, readiness_reason = ?,
      critical_count = ?, high_count = ?, medium_count = ?, low_count = ?, info_count = ?, scores_json = ?
     WHERE id = ? AND tenant_id = ?`
  ).run(
    recalc.overallScore,
    recalc.classification,
    recalc.productionReady ? 1 : 0,
    recalc.readinessReason,
    recalc.counts.critical,
    recalc.counts.high,
    recalc.counts.medium,
    recalc.counts.low,
    recalc.counts.info,
    JSON.stringify(recalc.dimensionScores),
    existing.run_id,
    tenantId
  );

  const updatedFinding = detail.findings.find((f) => f.id === findingId)!;
  return {
    finding: updatedFinding,
    runSummary: { overallScore: recalc.overallScore, productionReady: recalc.productionReady },
  };
}

export function compareAuditRuns(base: AuditRunDetail, target: AuditRunDetail): AuditRunComparison {
  const overallScoreDelta =
    base.overallScore !== null && target.overallScore !== null
      ? Number((target.overallScore - base.overallScore).toFixed(1))
      : null;
  const coverageDelta = Number((target.coveragePct - base.coveragePct).toFixed(1));

  const dimensionDeltas = ALL_DIMENSIONS.map((dim) => {
    const b = base.scores.find((s) => s.dimension === dim)?.score ?? null;
    const t = target.scores.find((s) => s.dimension === dim)?.score ?? null;
    return {
      dimension: dim,
      labelId: DIMENSION_LABELS[dim].labelId,
      baseScore: b,
      targetScore: t,
      delta: b !== null && t !== null ? Number((t - b).toFixed(1)) : null,
    };
  });

  const findingKey = (f: AuditFindingRecord) => `${f.findingCode}::${f.affectedFile ?? f.module}`;
  const baseKeys = new Set(base.findings.filter((f) => f.remediationStatus !== 'RESOLVED').map(findingKey));
  const targetOpen = target.findings.filter((f) => f.remediationStatus !== 'RESOLVED');
  const targetKeys = new Set(targetOpen.map(findingKey));

  const newFindings = targetOpen.filter((f) => !baseKeys.has(findingKey(f)));
  const resolvedFindings = base.findings
    .filter((f) => f.remediationStatus !== 'RESOLVED')
    .filter((f) => !targetKeys.has(findingKey(f)));
  const persistentFindings = targetOpen.filter((f) => baseKeys.has(findingKey(f))).length;

  const rank = (s: AuditTestRecord['status']): number => {
    switch (s) {
      case 'PASS': return 3;
      case 'WARNING': return 2;
      case 'FAIL': return 1;
      default: return 0;
    }
  };
  const baseTestMap = new Map(base.tests.map((t) => [t.testCode, t]));
  const testRegressions: AuditRunComparison['testRegressions'] = [];
  const testImprovements: AuditRunComparison['testImprovements'] = [];

  for (const t of target.tests) {
    const prev = baseTestMap.get(t.testCode);
    if (!prev) continue;
    const br = rank(prev.status);
    const tr = rank(t.status);
    if (br > 0 && tr > 0 && tr < br) {
      testRegressions.push({
        testCode: t.testCode,
        scenario: t.scenario,
        dimension: t.dimension,
        baseStatus: prev.status,
        targetStatus: t.status,
      });
    } else if (br > 0 && tr > 0 && tr > br) {
      testImprovements.push({
        testCode: t.testCode,
        scenario: t.scenario,
        dimension: t.dimension,
        baseStatus: prev.status,
        targetStatus: t.status,
      });
    }
  }

  return {
    baseRunId: base.id,
    targetRunId: target.id,
    baseStartedAt: base.startedAt,
    targetStartedAt: target.startedAt,
    overallScoreDelta,
    coverageDelta,
    dimensionDeltas,
    newFindings,
    resolvedFindings,
    persistentFindings,
    testRegressions,
    testImprovements,
  };
}

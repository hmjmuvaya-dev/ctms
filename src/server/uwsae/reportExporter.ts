import { AuditRunDetail } from './types';

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * CSV Formula Injection neutralization (OWASP):
 * Prefix any cell beginning with =, +, -, @, tab, or CR with a single quote.
 */
export function sanitizeCsvCell(value: unknown): string {
  let str = String(value ?? '').replace(/\r?\n/g, ' ');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

/**
 * Generates structured 18-section JSON report per UWSAE specification.
 */
export function buildJsonReport(run: AuditRunDetail): Record<string, unknown> {
  return {
    schema: 'UWSAE-REPORT-18-SECTIONS-v1',
    generatedAt: new Date().toISOString(),
    sections: {
      '1_executive_summary': {
        runId: run.id,
        environment: run.environment,
        mode: run.mode,
        targetScope: run.targetScope,
        status: run.status,
        startedAt: run.startedAt,
        completedAt: run.completedAt,
        durationMs: run.durationMs,
        overallScore: run.overallScore,
        classification: run.classification,
        coveragePct: run.coveragePct,
        confidencePct: run.confidencePct,
        productionReady: run.productionReady,
        readinessReason: run.readinessReason,
        counts: run.counts,
        summaryParagraph: run.intelligence?.summaryParagraph ?? '',
      },
      '2_system_overview_and_stack': run.stackSummary,
      '3_audit_scope_and_methodology': {
        selectedModules: run.selectedModules,
        options: run.options,
        principle: 'Evidence-based execution only; missing external binaries are marked BLOCKED/NOT_TESTED without fabricated PASS statuses.',
      },
      '4_repository_intelligence_map': run.repoSummary,
      '5_automated_tool_availability': run.toolAvailability,
      '6_weighted_scoring_matrix': run.scores,
      '7_functional_and_api_db_results': run.tests.filter((t) => t.dimension === 'functional'),
      '8_code_quality_and_static_analysis': run.tests.filter((t) => t.dimension === 'code_quality'),
      '9_performance_and_load_observatory': run.performance,
      '10_security_audit_owasp_asvs': run.tests.filter((t) => t.dimension === 'security'),
      '11_accessibility_wcag_2_2_aa': {
        tests: run.tests.filter((t) => t.dimension === 'accessibility'),
        contrastChecks: run.compatibility?.contrastChecks ?? [],
        staticMetrics: run.compatibility?.staticA11yMetrics ?? null,
      },
      '12_browser_and_device_compatibility': {
        tests: run.tests.filter((t) => t.dimension === 'compatibility'),
        browsers: run.compatibility?.browsers ?? [],
        viewports: run.compatibility?.viewports ?? [],
      },
      '13_reliability_and_resilience': run.tests.filter((t) => t.dimension === 'reliability'),
      '14_deployment_readiness': run.tests.filter((t) => t.dimension === 'deployment'),
      '15_findings_and_root_cause_register': run.findings,
      '16_risk_assessment_matrix_5x5': run.findings.map((f) => ({
        findingCode: f.findingCode,
        title: f.title,
        severity: f.severity,
        likelihood: f.likelihood,
        impact: f.impact,
        riskScore: f.riskScore,
        riskCategory: f.riskCategory,
        remediationStatus: f.remediationStatus,
      })),
      '17_automated_audit_intelligence_and_strategic_roadmap': run.intelligence,
      '18_evidence_logs_and_limitations': {
        limitations: run.intelligence?.limitationsAndManualNeeds ?? [],
        automatedVsManualNote: run.compatibility?.automatedVsManualNote ?? '',
        logs: run.logs,
      },
    },
  };
}

/**
 * Generates formula-injection-safe CSV export containing tests & findings register.
 */
export function buildCsvReport(run: AuditRunDetail): string {
  const lines: string[] = [];
  lines.push(
    [
      'RECORD_TYPE',
      'CODE',
      'DIMENSION',
      'CATEGORY_OR_MODULE',
      'TITLE_OR_SCENARIO',
      'STATUS_OR_SEVERITY',
      'RISK_SCORE',
      'DURATION_MS',
      'FILE_LOCATION',
      'EXPECTED_OR_ROOT_CAUSE',
      'ACTUAL_OR_SOLUTION',
      'REMEDIATION_STATUS',
    ]
      .map(sanitizeCsvCell)
      .join(',')
  );

  for (const t of run.tests) {
    lines.push(
      [
        'TEST',
        t.testCode,
        t.dimension,
        t.category,
        t.scenario,
        t.status,
        '',
        t.durationMs,
        '',
        t.expectedResult,
        t.actualResult,
        '',
      ]
        .map(sanitizeCsvCell)
        .join(',')
    );
  }

  for (const f of run.findings) {
    lines.push(
      [
        'FINDING',
        f.findingCode,
        f.dimension,
        f.module,
        f.title,
        f.severity,
        `${f.riskScore}/25 (${f.riskCategory})`,
        '',
        f.affectedFile ? `${f.affectedFile}${f.affectedLine ? `:${f.affectedLine}` : ''}` : '',
        f.rootCause,
        f.proposedSolution,
        f.remediationStatus,
      ]
        .map(sanitizeCsvCell)
        .join(',')
    );
  }

  return lines.join('\r\n');
}

/**
 * Generates sanitized standalone 18-section HTML report (print-to-PDF ready).
 * All interpolated values pass through escapeHtml() to prevent XSS.
 */
export function buildHtmlReport(run: AuditRunDetail): string {
  const dimRows = run.scores
    .map(
      (d) => `<tr>
        <td>${escapeHtml(d.labelId)}</td>
        <td class="num">${escapeHtml(d.weightPct)}%</td>
        <td class="num">${d.score === null ? 'NOT TESTED' : `${escapeHtml(d.score)}/100`}</td>
        <td>${escapeHtml(d.classification)}</td>
        <td class="num">${escapeHtml(d.coveragePct)}%</td>
        <td class="num">${escapeHtml(d.passed)} / ${escapeHtml(d.warning)} / ${escapeHtml(d.failed)} / ${escapeHtml(d.blocked)}</td>
        <td class="num">${escapeHtml(d.findingsCount)}</td>
      </tr>`
    )
    .join('');

  const testRows = run.tests
    .map(
      (t) => `<tr>
        <td class="mono">${escapeHtml(t.testCode)}</td>
        <td>${escapeHtml(t.dimension)}</td>
        <td>${escapeHtml(t.category)}</td>
        <td>${escapeHtml(t.scenario)}</td>
        <td class="status-${escapeHtml(t.status.toLowerCase())}">${escapeHtml(t.status)}</td>
        <td>${escapeHtml(t.actualResult)}</td>
        <td class="num">${escapeHtml(t.durationMs)}ms</td>
      </tr>`
    )
    .join('');

  const findingRows =
    run.findings.length === 0
      ? '<tr><td colspan="7">Tidak ada temuan tercatat pada eksekusi audit ini.</td></tr>'
      : run.findings
          .map(
            (f) => `<tr>
        <td class="mono">${escapeHtml(f.findingCode)}</td>
        <td><strong>${escapeHtml(f.severity)}</strong></td>
        <td class="num">${escapeHtml(f.riskScore)}/25 (${escapeHtml(f.riskCategory)})</td>
        <td>${escapeHtml(f.title)}<div class="sub">${escapeHtml(f.rootCause)}</div></td>
        <td class="mono">${escapeHtml(f.affectedFile ?? f.module)}${f.affectedLine ? `:${escapeHtml(f.affectedLine)}` : ''}</td>
        <td>${escapeHtml(f.proposedSolution)}</td>
        <td>${escapeHtml(f.remediationStatus)}</td>
      </tr>`
          )
          .join('');

  const toolRows = run.toolAvailability
    .map(
      (t) => `<tr>
        <td>${escapeHtml(t.tool)}</td>
        <td>${escapeHtml(t.category)}</td>
        <td>${t.available ? 'TERSEDIA' : 'TIDAK TERPASANG'}</td>
        <td>${escapeHtml(t.available ? t.path ?? '-' : t.impactWhenMissing)}</td>
      </tr>`
    )
    .join('');

  const perfRows = (run.performance?.apiBenchmarks ?? [])
    .map(
      (b) => `<tr>
        <td class="mono">${escapeHtml(b.method)} ${escapeHtml(b.endpoint)}</td>
        <td class="num">${escapeHtml(b.concurrency)}</td>
        <td class="num">${escapeHtml(b.requests)}</td>
        <td class="num">${escapeHtml(b.avgMs)}ms</td>
        <td class="num">${escapeHtml(b.p50Ms)}ms</td>
        <td class="num">${escapeHtml(b.p90Ms)}ms</td>
        <td class="num">${escapeHtml(b.p95Ms)}ms</td>
        <td class="num">${escapeHtml(b.p99Ms)}ms</td>
        <td class="num">${escapeHtml(b.rps)}/s</td>
        <td class="num">${escapeHtml(b.errorRatePct)}%</td>
      </tr>`
    )
    .join('');

  const contrastRows = (run.compatibility?.contrastChecks ?? [])
    .map(
      (c) => `<tr>
        <td>${escapeHtml(c.theme.toUpperCase())}</td>
        <td>${escapeHtml(c.pairName)}</td>
        <td class="mono">${escapeHtml(c.foreground)} / ${escapeHtml(c.background)}</td>
        <td class="num">${escapeHtml(c.ratio)}:1</td>
        <td class="num">${escapeHtml(c.requiredRatio)}:1</td>
        <td>${c.passed ? 'PASS' : 'FAIL'}</td>
      </tr>`
    )
    .join('');

  const intelBlocks = Object.values(run.intelligence?.dimensions ?? {})
    .map(
      (di) => `<div class="card">
        <h3>${escapeHtml(di.labelId)} — ${di.score === null ? 'NOT TESTED' : `${escapeHtml(di.score)}/100 (${escapeHtml(di.classification)})`}</h3>
        <p><strong>Deskriptif:</strong> ${escapeHtml(di.descriptive)}</p>
        <p><strong>Diagnostik:</strong> ${escapeHtml(di.diagnostic)}</p>
        <p><strong>Dampak:</strong> ${escapeHtml(di.impact)}</p>
        <p><strong>Preskriptif:</strong> ${escapeHtml(di.prescriptive.join(' | '))}</p>
      </div>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>Laporan Audit UWSAE — ${escapeHtml(run.id.slice(0, 8))}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; background: #f8fafc; margin: 0; padding: 24px; line-height: 1.5; }
    .container { max-width: 1120px; margin: 0 auto; background: #fff; border: 1px solid #cbd5e1; padding: 32px; }
    h1 { font-size: 22px; margin: 0 0 6px; }
    h2 { font-size: 15px; margin: 28px 0 10px; padding-bottom: 6px; border-bottom: 1px solid #cbd5e1; color: #0f172a; }
    h3 { font-size: 13px; margin: 0 0 6px; }
    .meta { font-size: 12px; color: #475569; margin-bottom: 18px; }
    .kpis { display: grid; grid-template-columns: repeat(5, 1fr); gap: 12px; margin: 16px 0; }
    .kpi { border: 1px solid #cbd5e1; padding: 12px; background: #f8fafc; }
    .kpi-label { font-size: 11px; text-transform: uppercase; color: #475569; }
    .kpi-val { font-size: 20px; font-weight: 700; font-family: ui-monospace, monospace; margin-top: 4px; }
    table { width: 100%; border-collapse: collapse; font-size: 11.5px; margin-top: 8px; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #f1f5f9; font-weight: 600; }
    .num { text-align: right; font-family: ui-monospace, monospace; white-space: nowrap; }
    .mono { font-family: ui-monospace, monospace; font-size: 11px; }
    .sub { font-size: 10.5px; color: #475569; margin-top: 3px; }
    .card { border: 1px solid #e2e8f0; padding: 12px; margin-bottom: 10px; background: #f8fafc; font-size: 12px; }
    .status-pass { color: #047857; font-weight: 700; }
    .status-fail { color: #be123c; font-weight: 700; }
    .status-warning { color: #b45309; font-weight: 700; }
    .status-blocked, .status-not_tested { color: #475569; font-weight: 600; }
    @media print { body { background: #fff; padding: 0; } .container { border: none; padding: 12px; } }
  </style>
</head>
<body>
  <div class="container">
    <h1>Laporan Audit Sistem Web Komprehensif (UWSAE — 18 Bagian)</h1>
    <div class="meta">
      Run ID: <span class="mono">${escapeHtml(run.id)}</span> · Lingkungan: <strong>${escapeHtml(run.environment)}</strong> · Mode: <strong>${escapeHtml(run.mode)}</strong> · Scope: ${escapeHtml(run.targetScope)} · Waktu: ${escapeHtml(run.startedAt)} · Durasi: ${escapeHtml(run.durationMs)}ms
    </div>

    <div class="kpis">
      <div class="kpi"><div class="kpi-label">Skor Berbobot</div><div class="kpi-val">${run.overallScore === null ? 'N/A' : `${escapeHtml(run.overallScore)}/100`}</div></div>
      <div class="kpi"><div class="kpi-label">Klasifikasi</div><div class="kpi-val" style="font-size:15px">${escapeHtml(run.classification)}</div></div>
      <div class="kpi"><div class="kpi-label">Cakupan Uji</div><div class="kpi-val">${escapeHtml(run.coveragePct)}%</div></div>
      <div class="kpi"><div class="kpi-label">Keyakinan Bukti</div><div class="kpi-val">${escapeHtml(run.confidencePct)}%</div></div>
      <div class="kpi"><div class="kpi-label">Status Produksi</div><div class="kpi-val" style="font-size:14px">${run.productionReady ? 'SIAP' : 'BELUM SIAP'}</div></div>
    </div>

    <h2>1. Ringkasan Eksekutif & Verdict Kesiapan</h2>
    <p>${escapeHtml(run.intelligence?.summaryParagraph ?? run.readinessReason)}</p>
    <p><strong>Prinsip Integritas Bukti:</strong> Seluruh hasil berasal dari eksekusi nyata. Pemeriksaan tanpa tool eksternal ditandai jujur sebagai <code>BLOCKED</code> atau <code>NOT_TESTED</code> dan tidak pernah dipalsukan menjadi <code>PASS</code>.</p>

    <h2>2. Ikhtisar Sistem & Adaptor Teknologi</h2>
    <p>Bahasa Utama: <strong>${escapeHtml(run.stackSummary?.primaryLanguage ?? '-')}</strong> · Frontend: ${escapeHtml(run.stackSummary?.frontendFrameworks.join(', ') || '-')} · Backend: ${escapeHtml(run.stackSummary?.backendFrameworks.join(', ') || '-')} · Database: ${escapeHtml(run.stackSummary?.databases.join(', ') || '-')} · Infrastruktur: ${escapeHtml(run.stackSummary?.infrastructure.join(', ') || '-')}</p>

    <h2>3. Ruang Lingkup & Metodologi Audit</h2>
    <p>Dimensi dipilih: ${escapeHtml(run.selectedModules.join(', '))} · Vitest aktif: ${run.options.runVitest ? 'Ya' : 'Tidak'} · Load benchmark lokal: ${run.options.includeLoadTest ? 'Ya' : 'Tidak'}.</p>

    <h2>4. Peta Repository Intelligence</h2>
    <p>Total berkas: <strong>${escapeHtml(run.repoSummary?.totalFiles ?? 0)}</strong> · Total baris: <strong>${escapeHtml(run.repoSummary?.totalLines ?? 0)}</strong> · API routes: <strong>${escapeHtml(run.repoSummary?.apiRoutes.length ?? 0)}</strong> · Migrasi SQLite/Supabase: <strong>${escapeHtml(run.repoSummary?.migrationFiles.sqlite ?? 0)} / ${escapeHtml(run.repoSummary?.migrationFiles.supabase ?? 0)}</strong> · Circular deps: ${escapeHtml(run.repoSummary?.circularDependencies.length ?? 0)} · Broken imports: ${escapeHtml(run.repoSummary?.brokenImports.length ?? 0)}.</p>

    <h2>5. Ketersediaan Toolchain Eksternal (Honest Gate)</h2>
    <table><thead><tr><th>Tool</th><th>Kategori</th><th>Status</th><th>Path / Dampak</th></tr></thead><tbody>${toolRows}</tbody></table>

    <h2>6. Matriks Skor Berbobot 8 Dimensi (Total 100%)</h2>
    <table><thead><tr><th>Dimensi</th><th>Bobot</th><th>Skor</th><th>Klasifikasi</th><th>Cakupan</th><th>P / W / F / B</th><th>Temuan</th></tr></thead><tbody>${dimRows}</tbody></table>

    <h2>7–14. Daftar Lengkap Bukti Kasus Uji Terlaksana (${escapeHtml(run.tests.length)} Uji)</h2>
    <table><thead><tr><th>Kode</th><th>Dimensi</th><th>Kategori</th><th>Skenario</th><th>Status</th><th>Hasil Aktual</th><th>Durasi</th></tr></thead><tbody>${testRows}</tbody></table>

    <h2>9b. Observatory Latensi API Nyata</h2>
    <table><thead><tr><th>Endpoint</th><th>C</th><th>Req</th><th>Avg</th><th>P50</th><th>P90</th><th>P95</th><th>P99</th><th>RPS</th><th>Err%</th></tr></thead><tbody>${perfRows || '<tr><td colspan="10">Tidak ada sampel latensi API tereksekusi.</td></tr>'}</tbody></table>

    <h2>11b. Verifikasi Kontras WCAG 2.2 AA (Luminansi Relatif)</h2>
    <table><thead><tr><th>Tema</th><th>Pasangan Warna</th><th>Hex</th><th>Rasio</th><th>Min AA</th><th>Status</th></tr></thead><tbody>${contrastRows || '<tr><td colspan="6">Tidak tersedia.</td></tr>'}</tbody></table>

    <h2>15 & 16. Register Temuan, Akar Masalah & Matriks Risiko 5×5 (${escapeHtml(run.findings.length)} Temuan)</h2>
    <table><thead><tr><th>Kode</th><th>Severity</th><th>Skor Risiko</th><th>Judul & Akar Masalah</th><th>Lokasi</th><th>Solusi Rekomendasi</th><th>Status</th></tr></thead><tbody>${findingRows}</tbody></table>

    <h2>17. Automated Audit Intelligence & Analisis Strategis</h2>
    ${intelBlocks}

    <h2>18. Keterbatasan Otomasi, Kebutuhan Uji Manual & Log Eksekusi</h2>
    <p>${escapeHtml(run.compatibility?.automatedVsManualNote ?? '')}</p>
    <ul>${(run.intelligence?.limitationsAndManualNeeds ?? []).map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
  </div>
</body>
</html>`;
}

// Audit Report Generator — Produces ALL 13 required audit reports in Excel (.xlsx),
// CSV (UTF-8 BOM, formula-injection safe), and PDF-ready printable HTML.

import ExcelJS from 'exceljs';
import type { DatabaseSync } from 'node:sqlite';
import {
  AUDIT_REPORT_CATALOG,
  type AuditReportType,
} from '../../types/moduleAudit';
import {
  getDatabaseAuditSnapshot,
  getOverviewSnapshot,
  getSecurityAuditSnapshot,
} from './autoDetectionEngine';
import {
  escapeCsvCell,
  escapeHtml,
  sanitizeSpreadsheetCell,
} from './secretRedactor';

interface BuiltReportTable {
  title: string;
  subtitle: string;
  generatedAt: string;
  organization: string;
  appVersion: string;
  auditor: string;
  totalModules: number;
  totalSubmodules: number;
  finalStatus: string;
  completionRatePct: number;
  verifiedPassRatePct: number;
  conclusion: string;
  recommendations: string[];
  columns: string[];
  rows: Array<Array<string | number>>;
}

function buildReportTable(
  db: DatabaseSync,
  tenantId: string,
  reportType: AuditReportType,
  auditorName: string
): BuiltReportTable {
  const overview = getOverviewSnapshot(db, tenantId, 'AUDITOR');
  const cfg = db
    .prepare(`SELECT organization_label, app_version FROM audit_configurations WHERE tenant_id = ? AND config_key = 'DEFAULT'`)
    .get(tenantId) as { organization_label?: string; app_version?: string } | undefined;

  const meta = AUDIT_REPORT_CATALOG.find((c) => c.type === reportType) ?? AUDIT_REPORT_CATALOG[0];
  const generatedAt = new Date().toISOString();
  const organization = cfg?.organization_label ?? 'CTMS Enterprise Holding Group';
  const appVersion = cfg?.app_version ?? '6.0.0-enterprise';

  const recommendations: string[] = [];
  if (overview.findingsSummary.critical > 0) {
    recommendations.push(`Selesaikan segera ${overview.findingsSummary.critical} temuan Critical sebelum go-live produksi.`);
  }
  if (overview.findingsSummary.high > 0) {
    recommendations.push(`Tindak lanjuti ${overview.findingsSummary.high} temuan High terkait modul/API/integrasi utama.`);
  }
  if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 16) {
    recommendations.push('Konfigurasikan environment variable SESSION_SECRET (minimal 32 karakter acak) untuk HMAC-SHA256 pada produksi.');
  }
  if (overview.kpis.modulesNotTested > 0) {
    recommendations.push(`Tambahkan regression test otomatis untuk ${overview.kpis.modulesNotTested} modul yang masih berstatus Belum Diuji.`);
  }
  if (overview.kpis.submodulesNotAvailable > 0) {
    recommendations.push(`Evaluasi prioritas bisnis untuk ${overview.kpis.submodulesNotAvailable} submodul opsional yang belum diimplementasikan.`);
  }
  if (recommendations.length === 0) {
    recommendations.push('Pertahankan eksekusi Run Full System Audit secara berkala setiap rilis versi baru.');
  }

  const base = {
    title: meta.title,
    subtitle: meta.description,
    generatedAt,
    organization,
    appVersion,
    auditor: auditorName,
    totalModules: overview.kpis.totalModules,
    totalSubmodules: overview.kpis.totalSubmodules,
    finalStatus: overview.scores.finalSystemStatus,
    completionRatePct: overview.scores.completionRatePct,
    verifiedPassRatePct: overview.scores.verifiedPassRatePct,
    conclusion: overview.scores.readinessReason,
    recommendations,
  };

  switch (reportType) {
    case 'overall_completeness':
      return {
        ...base,
        columns: ['Dimensi / Metrik', 'Nilai Aktual', 'Keterangan / Denominator'],
        rows: [
          ['Total Phase', overview.kpis.totalPhases, 'Master architecture Phase 1–8'],
          ['Total Modul', overview.kpis.totalModules, 'Katalog resmi 66 modul'],
          ['Total Submodul', overview.kpis.totalSubmodules, 'Seluruh submodul Section 5'],
          ['Modul Tersedia (Penuh)', overview.kpis.modulesAvailable, `Sebagian: ${overview.kpis.modulesPartial}, Belum: ${overview.kpis.modulesNotAvailable}, Unverified: ${overview.kpis.modulesUnverified}`],
          ['Modul Aktif', overview.kpis.modulesActive, `Unconfigured: ${overview.kpis.modulesUnconfigured}, Nonaktif: ${overview.kpis.modulesInactive}`],
          ['Modul Berfungsi Normal', overview.kpis.modulesNormal, `Bermasalah/Sebagian: ${overview.kpis.modulesProblematic}, Belum Diuji: ${overview.kpis.modulesNotTested}`],
          ['Modul Lulus Audit', overview.kpis.modulesPassedAudit, `Gagal Audit: ${overview.kpis.modulesFailedAudit}`],
          ['Submodul Tersedia', overview.kpis.submodulesAvailable, `Sebagian: ${overview.kpis.submodulesPartial}, Belum: ${overview.kpis.submodulesNotAvailable}`],
          ['Availability Score', `${overview.scores.availabilityScore}%`, 'Bobot 50% modul + 50% submodul'],
          ['Activation Score', `${overview.scores.activationScore}%`, `Dari ${overview.kpis.totalModules} modul`],
          ['Functionality Score', `${overview.scores.functionalityScore}%`, `Dari ${overview.kpis.totalModules} modul`],
          ['Integration Score', `${overview.scores.integrationScore}%`, `${overview.integrationSummary.connected}/${overview.integrationSummary.total} dependency connected`],
          ['Testing Score', `${overview.scores.testingScore}%`, 'Item belum diuji tidak dihitung lulus'],
          ['Security Score', `${overview.scores.securityScore}%`, 'Auth, RBAC, RLS, CSP, CORS, Secrets'],
          ['Financial Accuracy Score', `${overview.scores.financialAccuracyScore}%`, `${overview.financialCalcSummary.passed}/${overview.financialCalcSummary.total} formula lulus`],
          ['Completion Rate', `${overview.scores.completionRatePct}%`, `Dari ${overview.scores.totalCatalogItems} item katalog`],
          ['Verified Pass Rate', `${overview.scores.verifiedPassRatePct}%`, `${overview.scores.passedVerifiedItemsCount}/${overview.scores.verifiedItemsCount} item terverifikasi`],
          ['Temuan Audit', overview.findingsSummary.total, `Critical:${overview.findingsSummary.critical} | High:${overview.findingsSummary.high} | Medium:${overview.findingsSummary.medium} | Low:${overview.findingsSummary.low}`],
          ['Status Akhir Sistem', overview.scores.finalSystemStatus, overview.scores.readinessReason],
        ],
      };

    case 'phase_completion':
      return {
        ...base,
        columns: ['Phase', 'Nama Phase', 'Total Modul', 'Total Submodul', 'Tersedia', 'Sebagian', 'Belum', 'Aktif', 'Normal', 'Bermasalah', 'Belum Diuji', 'Kelengkapan %', 'Lulus Audit %'],
        rows: overview.phases.map((p) => [
          p.code,
          p.name,
          p.totalModules,
          p.totalSubmodules,
          p.availableModules,
          p.partialModules,
          p.notAvailableModules,
          p.activeModules,
          p.normalModules,
          p.problematicModules,
          p.notTestedModules,
          `${p.completionPct}%`,
          `${p.auditPassPct}%`,
        ]),
      };

    case 'module_availability': {
      const mods = db
        .prepare('SELECT * FROM audit_modules WHERE tenant_id = ? ORDER BY module_number ASC')
        .all(tenantId) as Array<Record<string, unknown>>;
      return {
        ...base,
        columns: ['No', 'Kode', 'Phase', 'Nama Modul', 'Prioritas', 'Availability', 'Activation', 'Functionality', 'Integration', 'Testing', 'Progress %', 'Frontend', 'Bukti Ringkas', 'Last Audit', 'Auditor'],
        rows: mods.map((m) => [
          Number(m.module_number),
          String(m.code),
          `P${m.phase_number}`,
          String(m.name),
          String(m.priority),
          String(m.availability_status),
          String(m.activation_status),
          String(m.functionality_status),
          String(m.integration_status),
          String(m.testing_status),
          `${Number(m.progress_pct ?? 0)}%`,
          String(m.frontend_location ?? ''),
          String(m.evidence_summary ?? ''),
          String(m.last_audited_at ?? '-'),
          String(m.last_auditor ?? '-'),
        ]),
      };
    }

    case 'submodule_availability': {
      const subs = db
        .prepare(`
          SELECT s.*, m.name as module_name
          FROM audit_submodules s
          JOIN audit_modules m ON m.id = s.module_id
          WHERE s.tenant_id = ?
          ORDER BY s.module_number ASC, s.submodule_order ASC
        `)
        .all(tenantId) as Array<Record<string, unknown>>;
      return {
        ...base,
        columns: ['Kode', 'Phase', 'Modul', 'Grup', 'Submodul', 'Availability', 'Activation', 'Functionality', 'Integration', 'Testing', 'Progress %', 'Bukti'],
        rows: subs.map((s) => [
          String(s.code),
          `P${s.phase_number}`,
          `${s.module_number}. ${s.module_name}`,
          String(s.group_name ?? ''),
          String(s.name),
          String(s.availability_status),
          String(s.activation_status),
          String(s.functionality_status),
          String(s.integration_status),
          String(s.testing_status),
          `${Number(s.progress_pct ?? 0)}%`,
          String(s.evidence_summary ?? ''),
        ]),
      };
    }

    case 'functionality_audit': {
      const mods = db
        .prepare('SELECT * FROM audit_modules WHERE tenant_id = ? ORDER BY module_number ASC')
        .all(tenantId) as Array<Record<string, unknown>>;
      return {
        ...base,
        columns: ['Kode', 'Modul', 'Functionality', 'Activation', 'Status Final', 'Hasil Pemeriksaan', 'Error Ditemukan', 'Catatan Perbaikan'],
        rows: mods.map((m) => [
          String(m.code),
          String(m.name),
          String(m.functionality_status),
          String(m.activation_status),
          String(m.final_status),
          String(m.check_result_summary ?? ''),
          String(m.error_found ?? '-'),
          String(m.remediation_notes ?? '-'),
        ]),
      };
    }

    case 'integration_audit': {
      const deps = db
        .prepare('SELECT * FROM audit_dependencies WHERE tenant_id = ? ORDER BY code ASC')
        .all(tenantId) as Array<Record<string, unknown>>;
      return {
        ...base,
        columns: ['Kode', 'Modul Sumber', 'Modul Tujuan', 'Aliran Data', 'Tipe', 'Status', 'DB Verified', 'API Verified', 'Logic Verified', 'Bukti'],
        rows: deps.map((d) => [
          String(d.code),
          `M${String(d.source_module_number).padStart(2, '0')} ${d.source_module_name}`,
          `M${String(d.target_module_number).padStart(2, '0')} ${d.target_module_name}`,
          String(d.data_flow_label),
          String(d.flow_type),
          String(d.status),
          Number(d.db_verified) ? 'YES' : 'NO',
          Number(d.api_verified) ? 'YES' : 'NO',
          Number(d.logic_verified) ? 'YES' : 'NO',
          String(d.evidence_text ?? ''),
        ]),
      };
    }

    case 'database_audit': {
      const dbSnap = getDatabaseAuditSnapshot(db);
      return {
        ...base,
        columns: ['Nama Tabel (SQLite)', 'Jumlah Kolom', 'Index', 'Foreign Key', 'Jumlah Baris', 'Isolasi tenant_id', 'Timestamp created_at'],
        rows: dbSnap.sqlite.tables.map((t) => [
          t.name,
          t.columnCount,
          t.indexCount,
          t.foreignKeyCount,
          t.rowCount,
          t.hasTenantId ? 'YES' : 'NO',
          t.hasCreatedAt ? 'YES' : 'NO',
        ]),
      };
    }

    case 'security_audit': {
      const secSnap = getSecurityAuditSnapshot(db);
      return {
        ...base,
        columns: ['Kode', 'Pemeriksaan Keamanan', 'Kategori', 'Status', 'Detail', 'Bukti'],
        rows: secSnap.checks.map((c) => [c.code, c.name, c.category, c.status, c.detail, c.evidence]),
      };
    }

    case 'financial_calculation': {
      const tcs = db
        .prepare(`SELECT * FROM audit_test_cases WHERE tenant_id = ? AND category = 'FINANCIAL_CALC' ORDER BY code ASC`)
        .all(tenantId) as Array<Record<string, unknown>>;
      return {
        ...base,
        columns: ['Kode', 'Formula', 'Modul', 'Fungsi Engine', 'Input', 'Expected', 'Actual', 'Toleransi', 'Status', 'Detail Selisih', 'Durasi (ms)'],
        rows: tcs.map((t) => [
          String(t.code),
          String(t.formula_name),
          `M${String(t.module_number).padStart(2, '0')}`,
          String(t.engine_function),
          String(t.input_json),
          String(t.expected_output_json),
          String(t.actual_output_json),
          Number(t.tolerance),
          String(t.status),
          String(t.diff_detail ?? ''),
          Number(t.duration_ms ?? 0),
        ]),
      };
    }

    case 'testing_report': {
      const runs = db
        .prepare('SELECT * FROM audit_test_runs WHERE tenant_id = ? ORDER BY started_at DESC LIMIT 30')
        .all(tenantId) as Array<Record<string, unknown>>;
      return {
        ...base,
        columns: ['Run ID', 'Tipe', 'Status', 'Mulai', 'Durasi (ms)', 'Auditor', 'Completion %', 'Verified Pass %', 'Financial %', 'Security %', 'Status Akhir'],
        rows: runs.map((r) => [
          String(r.id).slice(0, 8),
          String(r.run_type),
          String(r.status),
          String(r.started_at),
          Number(r.duration_ms ?? 0),
          String(r.auditor_name ?? ''),
          `${Number(r.completion_rate_pct ?? 0)}%`,
          `${Number(r.verified_pass_rate_pct ?? 0)}%`,
          `${Number(r.financial_accuracy_score ?? 0)}%`,
          `${Number(r.security_score ?? 0)}%`,
          String(r.final_system_status ?? ''),
        ]),
      };
    }

    case 'critical_findings': {
      const rows = db
        .prepare(
          `SELECT * FROM audit_findings WHERE tenant_id = ? AND risk_level IN ('CRITICAL', 'HIGH') ORDER BY CASE risk_level WHEN 'CRITICAL' THEN 1 ELSE 2 END, created_at DESC`
        )
        .all(tenantId) as Array<Record<string, unknown>>;
      return {
        ...base,
        columns: ['Kode', 'Risiko', 'Kategori', 'Judul Masalah', 'Modul', 'Deskripsi', 'Bukti', 'Dampak', 'Rekomendasi', 'PIC', 'Target', 'Status'],
        rows: rows.map((f) => [
          String(f.finding_code),
          String(f.risk_level),
          String(f.category),
          String(f.title),
          String(f.module_name),
          String(f.description),
          String(f.evidence_text),
          String(f.impact),
          String(f.recommendation),
          String(f.pic_user || '-'),
          String(f.target_date || '-'),
          String(f.remediation_status),
        ]),
      };
    }

    case 'remediation_report': {
      const rows = db
        .prepare(
          `SELECT * FROM audit_findings WHERE tenant_id = ? ORDER BY CASE risk_level WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END, created_at DESC`
        )
        .all(tenantId) as Array<Record<string, unknown>>;
      return {
        ...base,
        columns: ['Kode', 'Risiko', 'Judul', 'Modul', 'Status Perbaikan', 'PIC', 'Target Selesai', 'Diverifikasi Oleh', 'Hasil Audit Ulang', 'Ditutup Pada'],
        rows: rows.map((f) => [
          String(f.finding_code),
          String(f.risk_level),
          String(f.title),
          String(f.module_name),
          String(f.remediation_status),
          String(f.pic_user || '-'),
          String(f.target_date || '-'),
          String(f.verified_by || '-'),
          String(f.reaudit_result || '-'),
          String(f.closed_at || '-'),
        ]),
      };
    }

    case 'production_readiness':
      return {
        ...base,
        columns: ['Gerbang Kesiapan Produksi', 'Kriteria Wajib', 'Nilai Aktual', 'Status Gerbang'],
        rows: overview.scores.readinessGates.map((g) => [
          g.gate,
          g.required,
          g.actual,
          g.passed ? 'PASSED' : 'BLOCKED',
        ]),
      };
  }
}

export async function generateAuditReportExport(
  db: DatabaseSync,
  params: {
    tenantId: string;
    reportType: AuditReportType;
    format: 'xlsx' | 'csv' | 'html';
    auditorName: string;
  }
): Promise<{ buffer: Buffer; contentType: string; fileName: string }> {
  const report = buildReportTable(db, params.tenantId, params.reportType, params.auditorName);
  const stamp = report.generatedAt.slice(0, 10);
  const slug = `ctms-audit-${params.reportType.replace(/_/g, '-')}-${stamp}`;

  if (params.format === 'csv') {
    const metaLines = [
      ['Laporan', report.title],
      ['Organisasi', report.organization],
      ['Versi Aplikasi', report.appVersion],
      ['Tanggal & Waktu Audit', report.generatedAt],
      ['Auditor', report.auditor],
      ['Total Modul', report.totalModules],
      ['Total Submodul', report.totalSubmodules],
      ['Completion Rate', `${report.completionRatePct}%`],
      ['Verified Pass Rate', `${report.verifiedPassRatePct}%`],
      ['Status Akhir', report.finalStatus],
      ['Kesimpulan', report.conclusion],
      ['Rekomendasi', report.recommendations.join(' | ')],
      [],
    ].map((r) => r.map(escapeCsvCell).join(','));

    const headerLine = report.columns.map(escapeCsvCell).join(',');
    const bodyLines = report.rows.map((r) => r.map(escapeCsvCell).join(','));
    const csv = '\uFEFF' + [...metaLines, headerLine, ...bodyLines].join('\r\n');
    return {
      buffer: Buffer.from(csv, 'utf8'),
      contentType: 'text/csv; charset=utf-8',
      fileName: `${slug}.csv`,
    };
  }

  if (params.format === 'xlsx') {
    const wb = new ExcelJS.Workbook();
    wb.creator = report.auditor;
    wb.created = new Date(report.generatedAt);

    const summarySheet = wb.addWorksheet('Executive Summary');
    summarySheet.columns = [
      { header: 'Field', key: 'k', width: 28 },
      { header: 'Value', key: 'v', width: 85 },
    ];
    summarySheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    summarySheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    const summaryPairs: Array<[string, string | number]> = [
      ['Judul Laporan', report.title],
      ['Deskripsi', report.subtitle],
      ['Organisasi', report.organization],
      ['Versi Aplikasi', report.appVersion],
      ['Tanggal & Waktu Audit', report.generatedAt],
      ['Auditor', report.auditor],
      ['Total Modul', report.totalModules],
      ['Total Submodul', report.totalSubmodules],
      ['Completion Rate', `${report.completionRatePct}%`],
      ['Verified Pass Rate', `${report.verifiedPassRatePct}%`],
      ['Status Akhir Sistem', report.finalStatus],
      ['Kesimpulan', report.conclusion],
      ['Rekomendasi', report.recommendations.join(' | ')],
    ];
    for (const [k, v] of summaryPairs) {
      summarySheet.addRow({ k, v: sanitizeSpreadsheetCell(v) });
    }

    const dataSheet = wb.addWorksheet('Audit Data');
    dataSheet.addRow(report.columns.map(sanitizeSpreadsheetCell));
    const hRow = dataSheet.getRow(1);
    hRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    hRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    for (const r of report.rows) {
      dataSheet.addRow(r.map((cell) => (typeof cell === 'number' ? cell : sanitizeSpreadsheetCell(cell))));
    }
    dataSheet.columns.forEach((col, i) => {
      const hdrLen = String(report.columns[i] ?? '').length;
      col.width = Math.min(Math.max(hdrLen + 6, 14), 48);
    });

    const ab = await wb.xlsx.writeBuffer();
    return {
      buffer: Buffer.from(ab),
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      fileName: `${slug}.xlsx`,
    };
  }

  // Printable PDF-ready HTML report
  const tableHeader = report.columns.map((c) => `<th>${escapeHtml(c)}</th>`).join('');
  const tableRows = report.rows
    .map((r) => `<tr>${r.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`)
    .join('\n');
  const recItems = report.recommendations.map((rec) => `<li>${escapeHtml(rec)}</li>`).join('');

  const html = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(report.title)} — CTMS Enterprise</title>
<style>
  @page { size: A4 landscape; margin: 14mm; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif; color: #0f172a; background: #fff; margin: 24px; font-size: 11px; line-height: 1.45; }
  .header { border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: flex-start; }
  h1 { margin: 0 0 4px 0; font-size: 18px; letter-spacing: -0.01em; }
  .sub { color: #475569; margin: 0; font-size: 11px; }
  .status { display: inline-block; padding: 4px 10px; border: 1px solid #0f172a; font-weight: 700; font-size: 11px; border-radius: 4px; background: #f1f5f9; }
  .meta-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 16px; background: #f8fafc; border: 1px solid #cbd5e1; padding: 10px; border-radius: 4px; }
  .meta-item label { display: block; font-size: 9px; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; }
  .meta-item strong { font-size: 11px; color: #0f172a; font-variant-numeric: tabular-nums; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 10px; }
  th { background: #0f172a; color: #fff; text-align: left; padding: 6px 8px; font-weight: 600; border: 1px solid #0f172a; }
  td { padding: 5px 8px; border: 1px solid #cbd5e1; vertical-align: top; word-break: break-word; font-variant-numeric: tabular-nums; }
  tr:nth-child(even) td { background: #f8fafc; }
  .box { margin-top: 16px; border: 1px solid #cbd5e1; padding: 10px 12px; border-radius: 4px; background: #f8fafc; }
  .box h3 { margin: 0 0 6px 0; font-size: 12px; }
  .print-btn { padding: 6px 12px; background: #0f172a; color: #fff; border: none; border-radius: 4px; cursor: pointer; font-size: 11px; }
  @media print { .no-print { display: none; } body { margin: 0; } }
</style>
</head>
<body>
  <div class="header">
    <div>
      <h1>${escapeHtml(report.title)}</h1>
      <p class="sub">${escapeHtml(report.subtitle)}</p>
    </div>
    <div style="text-align:right">
      <div class="status">${escapeHtml(report.finalStatus)}</div>
      <div class="no-print" style="margin-top:8px">
        <button class="print-btn" onclick="window.print()">Cetak / Simpan sebagai PDF</button>
      </div>
    </div>
  </div>

  <div class="meta-grid">
    <div class="meta-item"><label>Organisasi</label><strong>${escapeHtml(report.organization)}</strong></div>
    <div class="meta-item"><label>Versi Aplikasi</label><strong>${escapeHtml(report.appVersion)}</strong></div>
    <div class="meta-item"><label>Tanggal &amp; Waktu Audit</label><strong>${escapeHtml(report.generatedAt)}</strong></div>
    <div class="meta-item"><label>Auditor</label><strong>${escapeHtml(report.auditor)}</strong></div>
    <div class="meta-item"><label>Total Modul</label><strong>${report.totalModules} modul (8 Phase)</strong></div>
    <div class="meta-item"><label>Total Submodul</label><strong>${report.totalSubmodules} submodul</strong></div>
    <div class="meta-item"><label>Completion Rate</label><strong>${report.completionRatePct}%</strong></div>
    <div class="meta-item"><label>Verified Pass Rate</label><strong>${report.verifiedPassRatePct}%</strong></div>
  </div>

  <table>
    <thead><tr>${tableHeader}</tr></thead>
    <tbody>${tableRows || '<tr><td colspan="99">Tidak ada baris data.</td></tr>'}</tbody>
  </table>

  <div class="box">
    <h3>Kesimpulan</h3>
    <p style="margin:0 0 8px 0">${escapeHtml(report.conclusion)}</p>
    <h3>Rekomendasi</h3>
    <ul style="margin:0; padding-left:18px">${recItems}</ul>
  </div>
</body>
</html>`;

  return {
    buffer: Buffer.from(html, 'utf8'),
    contentType: 'text/html; charset=utf-8',
    fileName: `${slug}.html`,
  };
}

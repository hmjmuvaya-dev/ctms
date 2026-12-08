import { formatShortTimestamp } from './chartTheme';

export interface DashboardExportMetadata {
  dashboardTitle: string;
  tenantName: string;
  scopeLabel: string;
  currency: string;
  dateRange: string;
  mode: string;
  excludeIntercompany: boolean;
  generatedAt: string;
  sourceNote: string;
  limitationsNote?: string;
}

function csvCell(raw: unknown): string {
  const s = String(raw ?? '');
  // Prevent CSV formula injection in spreadsheet apps
  const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  if (/[",\n\r;]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportDashboardCsv(
  meta: DashboardExportMetadata,
  columns: string[],
  rows: Array<Array<string | number | null | undefined>>,
  filePrefix: string
): void {
  const headerLines = [
    ['Laporan Dashboard', meta.dashboardTitle],
    ['Organisasi / Tenant', meta.tenantName],
    ['Entitas / Cakupan', meta.scopeLabel],
    ['Mata Uang Pelaporan', meta.currency],
    ['Rentang Tanggal / Periode', meta.dateRange],
    ['Mode Tampilan', meta.mode],
    ['Eliminasi Intercompany', meta.excludeIntercompany ? 'Aktif' : 'Nonaktif'],
    ['Timestamp Generasi', formatShortTimestamp(meta.generatedAt)],
    ['Sumber Data', meta.sourceNote],
    ['Catatan Keterbatasan', meta.limitationsNote || 'Nilai berasal dari mesin kalkulasi server CTMS tanpa angka fabrikasi.'],
    [],
    columns,
    ...rows,
  ];
  const csv = '\uFEFF' + headerLines.map((line) => line.map(csvCell).join(',')).join('\r\n');
  const stamp = new Date().toISOString().slice(0, 10);
  triggerDownload(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), `${filePrefix}_${meta.currency}_${stamp}.csv`);
}

export function exportDashboardExcelHtml(
  meta: DashboardExportMetadata,
  columns: string[],
  rows: Array<Array<string | number | null | undefined>>,
  filePrefix: string
): void {
  const esc = (v: unknown) =>
    String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  const safeVal = (v: unknown) => {
    const s = String(v ?? '');
    return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  };
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    table{border-collapse:collapse;font-family:Calibri,Arial,sans-serif;font-size:11pt;}
    th,td{border:1px solid #CBD5E1;padding:6px 10px;}
    th{background:#111821;color:#F4F7FB;font-weight:bold;}
    .meta{background:#F1F5F9;font-weight:bold;}
  </style></head><body>
    <table>
      <tr><td class="meta">Dashboard</td><td colspan="${Math.max(1, columns.length - 1)}">${esc(meta.dashboardTitle)}</td></tr>
      <tr><td class="meta">Organisasi</td><td colspan="${Math.max(1, columns.length - 1)}">${esc(meta.tenantName)} · ${esc(meta.scopeLabel)}</td></tr>
      <tr><td class="meta">Mata Uang & Periode</td><td colspan="${Math.max(1, columns.length - 1)}">${esc(meta.currency)} · ${esc(meta.dateRange)} · Mode ${esc(meta.mode)}</td></tr>
      <tr><td class="meta">Eliminasi Intercompany</td><td colspan="${Math.max(1, columns.length - 1)}">${meta.excludeIntercompany ? 'Aktif' : 'Nonaktif'} · Dibuat ${esc(formatShortTimestamp(meta.generatedAt))}</td></tr>
      <tr><td class="meta">Sumber Data</td><td colspan="${Math.max(1, columns.length - 1)}">${esc(meta.sourceNote)}</td></tr>
      <tr><td colspan="${columns.length}"></td></tr>
      <thead><tr>${columns.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>
      <tbody>${rows
        .map(
          (r) =>
            `<tr>${r
              .map((cell) =>
                typeof cell === 'number' && Number.isFinite(cell)
                  ? `<td style="text-align:right">${cell}</td>`
                  : `<td>${esc(safeVal(cell))}</td>`
              )
              .join('')}</tr>`
        )
        .join('')}</tbody>
    </table>
  </body></html>`;
  const stamp = new Date().toISOString().slice(0, 10);
  triggerDownload(
    new Blob(['\uFEFF' + html], { type: 'application/vnd.ms-excel;charset=utf-8;' }),
    `${filePrefix}_${meta.currency}_${stamp}.xls`
  );
}

export function triggerPrintPdf(): void {
  window.print();
}

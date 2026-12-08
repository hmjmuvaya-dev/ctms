import { formatCurrencyDisplay } from '../../lib/financial-engine/decimalUtils';
import type { ReportPayload } from './reportingExportService';

const NON_MONETARY_COL_RE =
  /(count|qty|quantity|days|hari|pct|percent|rate|ratio|score|step|year|month|period|(^|_)id$|number|code|version|hours|age|dso|dpo|dio|ccc|tenor|index|rank|rows)/i;
const MONETARY_COL_RE =
  /(amount|balance|cash|inflow|outflow|budget|actual|variance|limit|principal|interest|outstanding|debt|deposit|revenue|expense|cost|exposure|value|net|gross|opening|closing|ending|beginning|paid|receivable|payable|elimination|shortfall|gap|surplus|headroom|impact|mae|rmse|total_|nominal|saldo|nilai|pagu|biaya|pendapatan|utang|piutang|tagihan)/i;

function formatPdfCellValue(
  colKey: string,
  colLabel: string,
  rawVal: unknown,
  row: Record<string, unknown>,
  defaultCurrency: string
): { text: string; isNumeric: boolean } {
  if (rawVal === null || rawVal === undefined || rawVal === '') {
    return { text: '-', isNumeric: false };
  }
  const str = String(rawVal).trim();
  const isPureNum = typeof rawVal === 'number' || /^-?\d+(\.\d+)?$/.test(str);
  if (!isPureNum) {
    return { text: str, isNumeric: /^-?(Rp|\$|€|¥|S\$|A\$|£)?[\d.,]+%?$/.test(str) };
  }
  const num = Number(str);
  if (!Number.isFinite(num)) {
    return { text: '-', isNumeric: false };
  }
  const meta = `${colKey} ${colLabel}`;
  if (!NON_MONETARY_COL_RE.test(colKey) && MONETARY_COL_RE.test(meta)) {
    const rowCur = String(row.currency_code ?? row.currency ?? row.currencyCode ?? defaultCurrency ?? 'IDR');
    return { text: formatCurrencyDisplay(str, rowCur), isNumeric: true };
  }
  if (/year|tahun|period|code|kode|number|nomor|(^|_)id$/i.test(colKey)) {
    return { text: str, isNumeric: true };
  }
  return { text: num.toLocaleString('id-ID', { maximumFractionDigits: 2 }), isNumeric: true };
}

/**
 * Escapes ASCII-normalized text for PDF 1.4 literal string tokens.
 */
function escapePdfText(input: string): string {
  const normalized = input
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\x20-\x7E]/g, (ch) => {
      if (ch === '–' || ch === '—') return '-';
      if (ch === '’' || ch === '‘') return "'";
      if (ch === '”' || ch === '“') return '"';
      if (ch === '…') return '...';
      if (ch === '·') return '|';
      return ' ';
    });
  return normalized.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  if (maxChars <= 3) return text.slice(0, maxChars);
  return `${text.slice(0, maxChars - 3)}...`;
}

/**
 * Generates a valid, standards-compliant multi-page PDF 1.4 binary buffer
 * (A4 Landscape, 842 x 595 pt) for any canonical CTMS financial report payload.
 * Uses built-in PDF Type1 Helvetica / Helvetica-Bold / Courier fonts with zero external binaries.
 */
export function reportToPdfBuffer(payload: ReportPayload): Buffer {
  const pageWidth = 842;
  const pageHeight = 595;
  const marginX = 34;
  const usableWidth = pageWidth - marginX * 2;

  const visibleCols = payload.columns.slice(0, 8);
  const colCount = Math.max(1, visibleCols.length);
  const colWidth = usableWidth / colCount;
  const maxCharsPerCell = Math.max(10, Math.floor((colWidth - 8) / 4.4));

  const rowsPerPage = 28;
  const totalRows = payload.rows.length;
  const totalPages = Math.max(1, Math.ceil(totalRows / rowsPerPage));

  const pageStreams: string[] = [];

  for (let p = 0; p < totalPages; p += 1) {
    const startIdx = p * rowsPerPage;
    const slice = payload.rows.slice(startIdx, startIdx + rowsPerPage);
    const ops: string[] = [];

    // Header band
    ops.push('0.06 0.09 0.14 rg');
    ops.push(`${marginX} ${pageHeight - 66} ${usableWidth} 38 re f`);

    // Brand + Title
    ops.push('1 1 1 rg');
    ops.push('BT /F2 12 Tf');
    ops.push(`${marginX + 12} ${pageHeight - 45} Td (${escapePdfText(payload.reportName)}) Tj ET`);
    ops.push('BT /F1 8 Tf');
    ops.push(
      `${marginX + 12} ${pageHeight - 58} Td (${escapePdfText(
        `CTMS Enterprise | ${payload.metadata.tenantName} - ${payload.metadata.companyName} | Code: ${payload.reportCode}`
      )}) Tj ET`
    );

    // Metadata strip
    ops.push('0.95 0.96 0.98 rg');
    ops.push(`${marginX} ${pageHeight - 92} ${usableWidth} 22 re f`);
    ops.push('0.84 0.87 0.91 RG 0.5 w');
    ops.push(`${marginX} ${pageHeight - 92} ${usableWidth} 22 re S`);

    ops.push('0.18 0.24 0.32 rg');
    ops.push('BT /F1 7.5 Tf');
    const metaLine = `Periode: ${payload.metadata.reportingPeriod}  |  Mata Uang: ${payload.metadata.currencyCode}  |  Data per: ${payload.metadata.dataAsOf}  |  Formula: ${payload.metadata.formulaVersion}  |  Status: ${payload.metadata.publicationStatus}  |  Baris: ${payload.metadata.rowCount}`;
    ops.push(`${marginX + 10} ${pageHeight - 84} Td (${escapePdfText(metaLine)}) Tj ET`);

    // Table header
    const tableTop = pageHeight - 114;
    const headerHeight = 18;
    ops.push('0.12 0.24 0.44 rg');
    ops.push(`${marginX} ${tableTop - headerHeight} ${usableWidth} ${headerHeight} re f`);

    ops.push('1 1 1 rg');
    for (let c = 0; c < visibleCols.length; c += 1) {
      const x = marginX + c * colWidth + 4;
      const label = truncateText(String(visibleCols[c].label || visibleCols[c].key), maxCharsPerCell);
      ops.push('BT /F2 7.5 Tf');
      ops.push(`${x.toFixed(1)} ${(tableTop - 12).toFixed(1)} Td (${escapePdfText(label)}) Tj ET`);
    }

    // Table rows
    const rowHeight = 14.5;
    if (slice.length === 0) {
      ops.push('0.35 0.42 0.50 rg');
      ops.push('BT /F1 9 Tf');
      ops.push(
        `${marginX + 12} ${(tableTop - headerHeight - 24).toFixed(1)} Td (${escapePdfText(
          'Tidak ada data pada periode dan filter yang dipilih.'
        )}) Tj ET`
      );
    } else {
      for (let r = 0; r < slice.length; r += 1) {
        const rowY = tableTop - headerHeight - (r + 1) * rowHeight;
        if (r % 2 === 1) {
          ops.push('0.97 0.98 0.99 rg');
          ops.push(`${marginX} ${rowY.toFixed(1)} ${usableWidth} ${rowHeight.toFixed(1)} re f`);
        }
        ops.push('0.86 0.89 0.92 RG 0.35 w');
        ops.push(`${marginX} ${rowY.toFixed(1)} m ${marginX + usableWidth} ${rowY.toFixed(1)} l S`);

        const row = slice[r];
        ops.push('0.10 0.14 0.20 rg');
        for (let c = 0; c < visibleCols.length; c += 1) {
          const colDef = visibleCols[c];
          const rawVal = row[colDef.key];
          const { text: formatted, isNumeric } = formatPdfCellValue(
            colDef.key,
            colDef.label,
            rawVal,
            row,
            String(payload.metadata.currencyCode || 'IDR')
          );
          const x = marginX + c * colWidth + 4;
          const fontRef = isNumeric ? '/F3' : '/F1';
          ops.push(`BT ${fontRef} 6.8 Tf`);
          ops.push(
            `${x.toFixed(1)} ${(rowY + 4.2).toFixed(1)} Td (${escapePdfText(
              truncateText(formatted, maxCharsPerCell)
            )}) Tj ET`
          );
        }
      }
    }

    // Outer table border
    const renderedRowsHeight = Math.max(1, slice.length) * rowHeight;
    ops.push('0.78 0.82 0.87 RG 0.6 w');
    ops.push(
      `${marginX} ${(tableTop - headerHeight - renderedRowsHeight).toFixed(1)} ${usableWidth} ${(
        headerHeight + renderedRowsHeight
      ).toFixed(1)} re S`
    );

    // Note if columns truncated
    if (payload.columns.length > 8) {
      ops.push('0.40 0.46 0.54 rg');
      ops.push('BT /F1 6.8 Tf');
      ops.push(
        `${marginX} 42 Td (${escapePdfText(
          `Catatan: Menampilkan 8 dari ${payload.columns.length} kolom pada tata letak PDF A4 Landscape. Unduh XLSX/CSV untuk seluruh kolom.`
        )}) Tj ET`
      );
    }

    // Footer
    ops.push('0.82 0.85 0.89 RG 0.5 w');
    ops.push(`${marginX} 32 m ${marginX + usableWidth} 32 l S`);
    ops.push('0.38 0.44 0.52 rg');
    ops.push('BT /F1 7 Tf');
    ops.push(
      `${marginX} 20 Td (${escapePdfText(
        `Dibuat: ${payload.metadata.generatedAt} | Sumber: ${payload.metadata.sourceDataReference}`
      )}) Tj ET`
    );
    ops.push('BT /F1 7 Tf');
    ops.push(
      `${pageWidth - marginX - 95} 20 Td (${escapePdfText(`Halaman ${p + 1} dari ${totalPages}`)}) Tj ET`
    );

    pageStreams.push(ops.join('\n'));
  }

  // Assemble PDF objects
  // 1: Catalog, 2: Pages, 3: F1 Helvetica, 4: F2 Helvetica-Bold, 5: F3 Courier
  // Then for each page: (6 + p*2) Page obj, (7 + p*2) Content stream obj
  const objects: string[] = [];
  const pageObjIds = pageStreams.map((_, idx) => 6 + idx * 2);

  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjIds.length} >>\nendobj\n`
  );
  objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');
  objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n');
  objects.push('5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n');

  for (let p = 0; p < pageStreams.length; p += 1) {
    const pageId = 6 + p * 2;
    const contentId = 7 + p * 2;
    const streamData = pageStreams[p];
    const byteLen = Buffer.byteLength(streamData, 'latin1');
    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentId} 0 obj\n<< /Length ${byteLen} >>\nstream\n${streamData}\nendstream\nendobj\n`
    );
  }

  const header = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const parts: Buffer[] = [Buffer.from(header, 'latin1')];
  const offsets: number[] = [0];
  let currentOffset = parts[0].length;

  for (const obj of objects) {
    offsets.push(currentOffset);
    const buf = Buffer.from(obj, 'latin1');
    parts.push(buf);
    currentOffset += buf.length;
  }

  const xrefOffset = currentOffset;
  const xrefLines = [`xref\n0 ${objects.length + 1}\n`, '0000000000 65535 f \n'];
  for (let i = 1; i <= objects.length; i += 1) {
    xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  parts.push(Buffer.from(xrefLines.join('') + trailer, 'latin1'));

  return Buffer.concat(parts);
}

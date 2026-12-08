import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts';
import {
  AlertTriangle,
  BarChart3,
  Download,
  FileText,
  Info,
  Maximize2,
  Minimize2,
  Table2,
  X,
} from 'lucide-react';
import { formatShortTimestamp, getChartPalette } from '../../lib/charts/chartTheme';

export interface EChartCardProps {
  title: string;
  subtitle?: string;
  option: echarts.EChartsOption | null;
  isDark: boolean;
  height?: number;
  loading?: boolean;
  error?: string | null;
  emptyTitle?: string;
  emptyMessage?: string;
  sourceLabel?: string;
  dataTag?: 'Data Aktual' | 'Data Pasar' | 'Proyeksi' | 'Simulasi' | 'Interpretasi AI';
  updatedAt?: string | null;
  formula?: string;
  summaryText?: string;
  onPointClick?: (params: {
    name?: string;
    seriesName?: string;
    value?: unknown;
    dataIndex?: number;
    data?: unknown;
  }) => void;
  headerAction?: React.ReactNode;
  className?: string;
  defaultRenderer?: 'canvas' | 'svg';
}

interface AccessibleTableData {
  columns: string[];
  rows: Array<Array<string | number>>;
  truncated: boolean;
}

const MAX_TABLE_ROWS = 120;
const numFormatter = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });

function formatCellValue(raw: unknown): string | number {
  if (raw === null || raw === undefined || raw === '') return '—';
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? numFormatter.format(raw) : '—';
  }
  if (typeof raw === 'object' && 'value' in (raw as Record<string, unknown>)) {
    return formatCellValue((raw as Record<string, unknown>).value);
  }
  if (Array.isArray(raw)) {
    return raw.map((v) => (typeof v === 'number' && Number.isFinite(v) ? numFormatter.format(v) : String(v ?? ''))).join(', ');
  }
  return String(raw);
}

function extractAccessibleTableData(option: echarts.EChartsOption | null): AccessibleTableData | null {
  if (!option || typeof option !== 'object') return null;

  const opt = option as Record<string, unknown>;
  const rawSeries = Array.isArray(opt.series) ? opt.series : opt.series ? [opt.series] : [];
  const seriesList = rawSeries.filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'));

  if (!seriesList.length) return null;

  // 1. Axis-based category charts (bar, line, scatter, area, heatmap)
  const pickCategories = (axisRaw: unknown): string[] | null => {
    const axis = Array.isArray(axisRaw) ? axisRaw[0] : axisRaw;
    if (!axis || typeof axis !== 'object') return null;
    const data = (axis as Record<string, unknown>).data;
    if (!Array.isArray(data) || data.length === 0) return null;
    return data.map((d) =>
      d && typeof d === 'object' && 'value' in (d as Record<string, unknown>)
        ? String((d as Record<string, unknown>).value)
        : String(d ?? '')
    );
  };

  const xCats = pickCategories(opt.xAxis);
  const yCats = pickCategories(opt.yAxis);
  const categories = xCats ?? yCats;

  const firstType = String(seriesList[0].type ?? '');

  // Heatmap matrix [xIdx, yIdx, val]
  if (firstType === 'heatmap' && xCats && yCats && Array.isArray(seriesList[0].data)) {
    const matrix: Record<string, unknown> = {};
    for (const pt of seriesList[0].data as unknown[]) {
      if (Array.isArray(pt) && pt.length >= 3) {
        matrix[`${pt[1]}_${pt[0]}`] = pt[2];
      }
    }
    const truncated = yCats.length > MAX_TABLE_ROWS;
    const rows = yCats.slice(0, MAX_TABLE_ROWS).map((yc, yi) => [
      yc,
      ...xCats.map((_xc, xi) => formatCellValue(matrix[`${yi}_${xi}`])),
    ]);
    return { columns: ['Dimensi', ...xCats], rows, truncated };
  }

  // Pie / Funnel / Treemap / Gauge
  if (['pie', 'funnel', 'treemap', 'gauge'].includes(firstType)) {
    const data = Array.isArray(seriesList[0].data) ? seriesList[0].data : [];
    if (!data.length) return null;
    const truncated = data.length > MAX_TABLE_ROWS;
    const rows = data.slice(0, MAX_TABLE_ROWS).map((item, idx) => {
      if (item && typeof item === 'object') {
        const rec = item as Record<string, unknown>;
        return [String(rec.name ?? `Item ${idx + 1}`), formatCellValue(rec.value)];
      }
      return [`Item ${idx + 1}`, formatCellValue(item)];
    });
    return {
      columns: ['Kategori', String(seriesList[0].name ?? 'Nilai')],
      rows,
      truncated,
    };
  }

  // Radar
  if (firstType === 'radar' && opt.radar && typeof opt.radar === 'object') {
    const radarCfg = (Array.isArray(opt.radar) ? opt.radar[0] : opt.radar) as Record<string, unknown>;
    const indicators = Array.isArray(radarCfg?.indicator) ? radarCfg.indicator : [];
    const data = Array.isArray(seriesList[0].data) ? seriesList[0].data : [];
    if (indicators.length && data.length) {
      const seriesNames = data.map((d, i) =>
        d && typeof d === 'object' && 'name' in (d as Record<string, unknown>)
          ? String((d as Record<string, unknown>).name)
          : `Seri ${i + 1}`
      );
      const rows = indicators.slice(0, MAX_TABLE_ROWS).map((ind, idx) => {
        const label =
          ind && typeof ind === 'object' && 'name' in (ind as Record<string, unknown>)
            ? String((ind as Record<string, unknown>).name)
            : `Indikator ${idx + 1}`;
        return [
          label,
          ...data.map((d) => {
            const vals = d && typeof d === 'object' ? (d as Record<string, unknown>).value : undefined;
            return Array.isArray(vals) ? formatCellValue(vals[idx]) : '—';
          }),
        ];
      });
      return {
        columns: ['Indikator', ...seriesNames],
        rows,
        truncated: indicators.length > MAX_TABLE_ROWS,
      };
    }
  }

  // Standard category series (bar, line, area, etc.)
  if (categories && categories.length > 0) {
    const tabularSeries = seriesList.filter((s) => Array.isArray(s.data));
    if (!tabularSeries.length) return null;
    const truncated = categories.length > MAX_TABLE_ROWS;
    const cols = [
      'Kategori',
      ...tabularSeries.map((s, i) => String(s.name || `Seri ${i + 1}`)),
    ];
    const rows = categories.slice(0, MAX_TABLE_ROWS).map((cat, idx) => [
      cat,
      ...tabularSeries.map((s) => {
        const arr = s.data as unknown[];
        return formatCellValue(arr[idx]);
      }),
    ]);
    return { columns: cols, rows, truncated };
  }

  return null;
}

export const EChartCanvas: React.FC<{
  option: echarts.EChartsOption;
  renderer?: 'canvas' | 'svg';
  height: number | string;
  onPointClick?: EChartCardProps['onPointClick'];
  instanceRef?: React.MutableRefObject<echarts.ECharts | null>;
}> = ({ option, renderer = 'canvas', height, onPointClick, instanceRef }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const localChartRef = useRef<echarts.ECharts | null>(null);
  const clickHandlerRef = useRef(onPointClick);
  clickHandlerRef.current = onPointClick;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = echarts.init(el, undefined, { renderer });
    localChartRef.current = chart;
    if (instanceRef) instanceRef.current = chart;

    const handleClick = (params: unknown) => {
      if (!clickHandlerRef.current || !params || typeof params !== 'object') return;
      const p = params as Record<string, unknown>;
      clickHandlerRef.current({
        name: typeof p.name === 'string' ? p.name : undefined,
        seriesName: typeof p.seriesName === 'string' ? p.seriesName : undefined,
        value: p.value,
        dataIndex: typeof p.dataIndex === 'number' ? p.dataIndex : undefined,
        data: p.data,
      });
    };
    chart.on('click', handleClick);

    const observer = new ResizeObserver(() => {
      if (!chart.isDisposed()) {
        chart.resize();
      }
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      chart.off('click', handleClick);
      if (!chart.isDisposed()) {
        chart.dispose();
      }
      localChartRef.current = null;
      if (instanceRef) instanceRef.current = null;
    };
  }, [renderer, instanceRef]);

  useEffect(() => {
    const chart = localChartRef.current;
    if (!chart || chart.isDisposed()) return;
    chart.setOption(option, { notMerge: true, lazyUpdate: true });
  }, [option, renderer]);

  return (
    <div
      ref={containerRef}
      style={{ height: typeof height === 'number' ? `${height}px` : height, width: '100%' }}
      className={onPointClick ? 'cursor-pointer select-none' : 'select-none'}
    />
  );
};

export const EChartCard: React.FC<EChartCardProps> = ({
  title,
  subtitle,
  option,
  isDark,
  height = 290,
  loading = false,
  error = null,
  emptyTitle = 'Data belum tersedia',
  emptyMessage = 'Tambahkan transaksi atau jalankan Simulasi Full Data [DEMO] untuk mengisi grafik ini.',
  sourceLabel,
  dataTag,
  updatedAt,
  formula,
  summaryText,
  onPointClick,
  headerAction,
  className = '',
  defaultRenderer = 'canvas',
}) => {
  const [renderer, setRenderer] = useState<'canvas' | 'svg'>(defaultRenderer);
  const [fullscreen, setFullscreen] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [showFormula, setShowFormula] = useState(false);
  const [showDataTable, setShowDataTable] = useState(false);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const modalChartRef = useRef<echarts.ECharts | null>(null);
  const palette = getChartPalette(isDark);

  const tableData = useMemo(
    () => (showDataTable ? extractAccessibleTableData(option) : null),
    [showDataTable, option]
  );

  useEffect(() => {
    if (!fullscreen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [fullscreen]);

  const handleExportImage = (format: 'png' | 'svg') => {
    const target = fullscreen ? modalChartRef.current : chartRef.current;
    if (!target || target.isDisposed()) return;
    const slug = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    if (format === 'svg' && renderer !== 'svg') {
      setRenderer('svg');
      window.setTimeout(() => {
        const svgTarget = fullscreen ? modalChartRef.current : chartRef.current;
        if (!svgTarget || svgTarget.isDisposed()) return;
        const dataUrl = svgTarget.getDataURL({ type: 'svg', backgroundColor: palette.bgCard });
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = `${slug}.svg`;
        a.click();
      }, 220);
      return;
    }
    const dataUrl = target.getDataURL({
      type: format === 'svg' ? 'svg' : 'png',
      pixelRatio: 2,
      backgroundColor: palette.bgCard,
    });
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${slug}.${format}`;
    a.click();
  };

  const tagColor =
    dataTag === 'Data Aktual'
      ? 'text-emerald-700 dark:text-[#35C78A]'
      : dataTag === 'Data Pasar'
      ? 'text-cyan-700 dark:text-[#28C7D9]'
      : dataTag === 'Proyeksi'
      ? 'text-blue-700 dark:text-[#438DFF]'
      : dataTag === 'Interpretasi AI'
      ? 'text-violet-700 dark:text-[#9874F5]'
      : 'text-amber-700 dark:text-[#F4C95D]';

  const toolbarBtnBase =
    'rounded-md p-1.5 text-slate-500 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-900 dark:text-[#8C9AB0] dark:hover:bg-[#1B2633] dark:hover:text-[#F4F7FB]';
  const toolbarBtnActive =
    'bg-slate-100 text-cyan-700 dark:bg-[#1B2633] dark:text-[#28C7D9]';

  return (
    <>
      <section
        aria-label={title}
        className={`chart-card flex flex-col rounded-xl border border-[#DCE3EC] bg-white transition-colors duration-150 dark:border-[#293544] dark:bg-[#151D27] ${className}`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#DCE3EC]/70 px-4 py-3 dark:border-[#293544]/80">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h3 className="truncate font-display text-[13.5px] font-semibold tracking-tight text-slate-900 dark:text-[#F4F7FB]">
                {title}
              </h3>
              {dataTag && (
                <span className={`text-[11px] font-medium whitespace-nowrap ${tagColor}`}>
                  · {dataTag}
                </span>
              )}
            </div>
            {subtitle && (
              <p className="mt-0.5 truncate text-[11.5px] text-slate-600 dark:text-[#8C9AB0]">
                {subtitle}
              </p>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1 print:hidden">
            {headerAction}
            {formula && (
              <button
                type="button"
                onClick={() => setShowFormula((v) => !v)}
                title="Lihat definisi & rumus"
                aria-label={`Tampilkan rumus untuk ${title}`}
                aria-pressed={showFormula}
                className={`${toolbarBtnBase} ${showFormula ? toolbarBtnActive : ''}`}
              >
                <Info className="h-3.5 w-3.5" />
              </button>
            )}
            {summaryText && (
              <button
                type="button"
                onClick={() => setShowSummary((v) => !v)}
                title="Ringkasan teks aksesibilitas"
                aria-label={`Tampilkan ringkasan teks untuk ${title}`}
                aria-pressed={showSummary}
                className={`${toolbarBtnBase} ${showSummary ? toolbarBtnActive : ''}`}
              >
                <FileText className="h-3.5 w-3.5" />
              </button>
            )}
            {option && !loading && !error && (
              <>
                <button
                  type="button"
                  onClick={() => setShowDataTable((v) => !v)}
                  title={showDataTable ? 'Kembali ke tampilan grafik' : 'Tampilkan tabel data aksesibel'}
                  aria-label={showDataTable ? `Tampilkan grafik ${title}` : `Tampilkan tabel data ${title}`}
                  aria-pressed={showDataTable}
                  className={`${toolbarBtnBase} ${showDataTable ? toolbarBtnActive : ''}`}
                >
                  <Table2 className="h-3.5 w-3.5" />
                </button>
                {!showDataTable && (
                  <button
                    type="button"
                    onClick={() => handleExportImage('png')}
                    title="Unduh PNG"
                    aria-label={`Unduh PNG grafik ${title}`}
                    className={toolbarBtnBase}
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFullscreen(true)}
                  title="Layar penuh"
                  aria-label={`Buka layar penuh grafik ${title}`}
                  className={toolbarBtnBase}
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>
        </div>

        {showFormula && formula && (
          <div className="border-b border-[#DCE3EC]/70 bg-[#F8FAFC] px-4 py-2 font-mono text-[11px] text-slate-700 dark:border-[#293544]/80 dark:bg-[#111821] dark:text-[#A6B1BF]">
            <span className="font-sans font-semibold text-slate-800 dark:text-[#F4F7FB]">Rumus: </span>
            {formula}
          </div>
        )}

        <div className="relative flex-1 px-3 py-3">
          {loading ? (
            <div
              role="status"
              aria-live="polite"
              aria-label={`Memuat grafik ${title}`}
              style={{ height: `${height}px` }}
              className="flex flex-col justify-between rounded-lg bg-[#F8FAFC] p-4 dark:bg-[#111821]"
            >
              <span className="sr-only">Memuat visualisasi {title}...</span>
              <div className="h-3 w-1/3 rounded bg-slate-200 dark:bg-[#1B2633]" />
              <div className="flex flex-1 items-end gap-2 pt-6">
                {[38, 62, 50, 82, 68, 74, 56, 90, 64, 72].map((pct, i) => (
                  <div
                    key={i}
                    style={{ height: `${pct}%` }}
                    className="flex-1 rounded-t bg-slate-200/80 dark:bg-[#1B2633]"
                  />
                ))}
              </div>
              <div className="mt-3 h-2.5 w-2/3 rounded bg-slate-200 dark:bg-[#1B2633]" />
            </div>
          ) : error ? (
            <div
              role="alert"
              style={{ height: `${height}px` }}
              className="flex flex-col items-center justify-center rounded-lg border border-dashed border-rose-300 bg-rose-50/50 px-6 text-center dark:border-[#F06470]/35 dark:bg-[#F06470]/8"
            >
              <AlertTriangle className="mb-2 h-6 w-6 text-rose-600 dark:text-[#F06470]" />
              <p className="text-xs font-semibold text-rose-800 dark:text-[#F06470]">Gagal memuat visualisasi</p>
              <p className="mt-1 max-w-xs text-[11px] text-slate-600 dark:text-[#A6B1BF]">{error}</p>
            </div>
          ) : !option ? (
            <div
              style={{ height: `${height}px` }}
              className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#DCE3EC] bg-[#F8FAFC]/70 px-6 text-center dark:border-[#293544] dark:bg-[#111821]/60"
            >
              <BarChart3 className="mb-2 h-6 w-6 text-slate-500 dark:text-[#8C9AB0]" />
              <p className="text-xs font-semibold text-slate-800 dark:text-[#F4F7FB]">{emptyTitle}</p>
              <p className="mt-1 max-w-sm text-[11px] text-slate-600 dark:text-[#8C9AB0]">{emptyMessage}</p>
            </div>
          ) : showDataTable ? (
            <div
              style={{ maxHeight: `${height}px` }}
              className="overflow-auto rounded-lg border border-[#DCE3EC] dark:border-[#293544]"
            >
              {tableData ? (
                <table className="w-full border-collapse text-left text-[11.5px]">
                  <caption className="sr-only">Tabel data alternatif untuk {title}</caption>
                  <thead className="sticky top-0 bg-[#F8FAFC] text-slate-700 dark:bg-[#111821] dark:text-[#A6B1BF]">
                    <tr>
                      {tableData.columns.map((col, ci) => (
                        <th
                          key={ci}
                          scope="col"
                          className={`border-b border-[#DCE3EC] px-3 py-2 font-semibold whitespace-nowrap dark:border-[#293544] ${
                            ci > 0 ? 'text-right' : ''
                          }`}
                        >
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8EDF4] dark:divide-[#1E2A38]">
                    {tableData.rows.map((row, ri) => (
                      <tr key={ri} className="hover:bg-slate-50 dark:hover:bg-[#1B2633]/60">
                        {row.map((cell, ci) => (
                          <td
                            key={ci}
                            className={`px-3 py-1.5 text-slate-800 dark:text-[#F4F7FB] ${
                              ci > 0 ? 'text-right font-mono tabular-nums' : 'font-medium'
                            }`}
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="flex h-36 flex-col items-center justify-center px-6 text-center text-xs text-slate-600 dark:text-[#A6B1BF]">
                  <p>Format grafik kustom ini tidak berbentuk tabel seri standar.</p>
                  {summaryText && <p className="mt-1 text-[11px] text-slate-500 dark:text-[#8C9AB0]">{summaryText}</p>}
                </div>
              )}
              {tableData?.truncated && (
                <p className="border-t border-[#DCE3EC] bg-[#F8FAFC] px-3 py-1.5 text-[11px] text-slate-600 dark:border-[#293544] dark:bg-[#111821] dark:text-[#8C9AB0]">
                  Menampilkan {MAX_TABLE_ROWS} baris pertama. Gunakan ekspor CSV/Excel untuk seluruh data.
                </p>
              )}
            </div>
          ) : (
            <EChartCanvas
              option={option}
              renderer={renderer}
              height={height}
              onPointClick={onPointClick}
              instanceRef={chartRef}
            />
          )}

          {showSummary && summaryText && (
            <p className="mt-2 rounded-lg border border-[#DCE3EC] bg-[#F8FAFC] px-3 py-2 text-[11.5px] leading-relaxed text-slate-700 dark:border-[#293544] dark:bg-[#111821] dark:text-[#A6B1BF]">
              {summaryText}
            </p>
          )}
        </div>

        {(sourceLabel || updatedAt) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#DCE3EC]/60 px-4 py-1.5 text-[11px] text-slate-500 dark:border-[#293544]/60 dark:text-[#8C9AB0]">
            <span className="min-w-0 truncate">{sourceLabel ? `Sumber: ${sourceLabel}` : ''}</span>
            <div className="flex shrink-0 items-center gap-2 font-mono">
              {updatedAt && <span>Update {formatShortTimestamp(updatedAt)}</span>}
              {option && !loading && !showDataTable && (
                <button
                  type="button"
                  onClick={() => setRenderer((r) => (r === 'canvas' ? 'svg' : 'canvas'))}
                  className="whitespace-nowrap uppercase transition-colors hover:text-cyan-700 dark:hover:text-[#28C7D9] print:hidden"
                  title="Ubah renderer Canvas / SVG"
                  aria-label={`Ganti renderer grafik ${title}, saat ini ${renderer.toUpperCase()}`}
                >
                  {renderer}
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {fullscreen && option && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`Layar penuh: ${title}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setFullscreen(false);
          }}
        >
          <div className="flex h-[88dvh] w-full max-w-6xl flex-col rounded-2xl border border-[#DCE3EC] bg-white shadow-2xl dark:border-[#293544] dark:bg-[#151D27]">
            <div className="flex items-center justify-between gap-3 border-b border-[#DCE3EC] px-6 py-4 dark:border-[#293544]">
              <div className="min-w-0">
                <h2 className="truncate font-display text-base font-semibold text-slate-900 dark:text-[#F4F7FB]">
                  {title}
                </h2>
                {subtitle && (
                  <p className="truncate text-xs text-slate-600 dark:text-[#A6B1BF]">{subtitle}</p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleExportImage('png')}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-[#293544] dark:text-[#F4F7FB] dark:hover:bg-[#1B2633]"
                >
                  <Download className="h-3.5 w-3.5" /> PNG
                </button>
                <button
                  type="button"
                  onClick={() => handleExportImage('svg')}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#DCE3EC] px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-[#293544] dark:text-[#F4F7FB] dark:hover:bg-[#1B2633]"
                >
                  <Download className="h-3.5 w-3.5" /> SVG
                </button>
                <button
                  type="button"
                  onClick={() => setFullscreen(false)}
                  className="rounded-lg p-1.5 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-[#A6B1BF] dark:hover:bg-[#1B2633] dark:hover:text-[#F4F7FB]"
                  title="Tutup layar penuh"
                  aria-label="Perkecil dari layar penuh"
                >
                  <Minimize2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setFullscreen(false)}
                  autoFocus
                  className="rounded-lg p-1.5 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-[#A6B1BF] dark:hover:bg-[#1B2633] dark:hover:text-[#F4F7FB]"
                  aria-label="Tutup layar penuh"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 p-5">
              <EChartCanvas
                option={option}
                renderer={renderer}
                height="100%"
                onPointClick={onPointClick}
                instanceRef={modalChartRef}
              />
            </div>
            {(sourceLabel || formula || summaryText) && (
              <div className="border-t border-[#DCE3EC] px-6 py-3 text-xs text-slate-600 dark:border-[#293544] dark:text-[#A6B1BF]">
                {summaryText && <p className="mb-1">{summaryText}</p>}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-[#8C9AB0]">
                  <span>{sourceLabel ? `Sumber: ${sourceLabel}` : ''}</span>
                  {formula && <span className="font-mono">Rumus: {formula}</span>}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};

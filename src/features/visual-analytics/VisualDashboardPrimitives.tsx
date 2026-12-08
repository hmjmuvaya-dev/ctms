import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowDownRight,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FilterX,
  Info,
  Printer,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { FinancialSparkline } from '../../components/charts/FinancialCharts';
import { formatShortTimestamp } from '../../lib/charts/chartTheme';
import {
  DashboardExportMetadata,
  exportDashboardCsv,
  exportDashboardExcelHtml,
  triggerPrintPdf,
} from '../../lib/charts/dashboardExport';
import {
  CrossFilterState,
  DashboardLayoutPreference,
  DynamicInsight,
  WidgetSize,
} from '../../types/visualDashboard';

export interface ExecKpiCardProps {
  label: string;
  value: string;
  secondary?: string;
  delta?: string | null;
  tone?: 'neutral' | 'positive' | 'negative' | 'warning' | 'info';
  sparkline?: number[];
  sparkColor?: string;
  formula?: string;
  dataTag?: string;
  isDark: boolean;
  onClick?: () => void;
}

export const ExecKpiCard: React.FC<ExecKpiCardProps> = ({
  label,
  value,
  secondary,
  delta,
  tone = 'neutral',
  sparkline,
  sparkColor,
  formula,
  dataTag,
  isDark,
  onClick,
}) => {
  const [showFormula, setShowFormula] = useState(false);

  const toneClass =
    tone === 'positive'
      ? 'text-emerald-600 dark:text-[#35C78A]'
      : tone === 'negative'
      ? 'text-rose-600 dark:text-[#F06470]'
      : tone === 'warning'
      ? 'text-amber-600 dark:text-[#F4C95D]'
      : tone === 'info'
      ? 'text-cyan-600 dark:text-[#28C7D9]'
      : 'text-slate-500 dark:text-[#A6B1BF]';

  const resolvedSpark =
    sparkColor ||
    (tone === 'positive'
      ? isDark
        ? '#35C78A'
        : '#16A34A'
      : tone === 'negative'
      ? isDark
        ? '#F06470'
        : '#DC2626'
      : tone === 'warning'
      ? isDark
        ? '#F4C95D'
        : '#CA8A04'
      : isDark
      ? '#28C7D9'
      : '#0891B2');

  return (
    <div
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      className={`group flex flex-col justify-between rounded-xl border border-[#DCE3EC] bg-white p-3.5 transition-colors dark:border-[#293544] dark:bg-[#151D27] ${
        onClick
          ? 'cursor-pointer hover:border-cyan-500/50 dark:hover:border-[#28C7D9]/50 dark:hover:bg-[#1B2633]'
          : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0 text-[11.5px] font-medium text-slate-600 dark:text-[#A6B1BF]">
          {label}
        </span>
        <div className="flex shrink-0 items-center gap-1 print:hidden">
          {formula && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowFormula((v) => !v);
              }}
              title="Lihat rumus kalkulasi"
              aria-label={`Tampilkan rumus ${label}`}
              aria-pressed={showFormula}
              className="rounded p-0.5 text-slate-500 transition-colors hover:text-cyan-700 dark:text-[#8C9AB0] dark:hover:text-[#28C7D9]"
            >
              <Info className="h-3.5 w-3.5" />
            </button>
          )}
          {onClick && (
            <ArrowRight className="h-3.5 w-3.5 text-slate-500 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-cyan-700 dark:text-[#5B6B80] dark:group-hover:text-[#28C7D9]" />
          )}
        </div>
      </div>

      <div className="mt-2 font-mono text-[20px] font-bold leading-tight tracking-tight text-slate-900 tabular-nums dark:text-[#F4F7FB]">
        {value}
      </div>

      {showFormula && formula ? (
        <p className="mt-2 rounded bg-[#F8FAFC] px-2 py-1 font-mono text-[10.5px] leading-snug text-slate-700 dark:bg-[#111821] dark:text-[#A6B1BF]">
          {formula}
        </p>
      ) : (
        <div className="mt-1.5 flex items-end justify-between gap-2">
          <div className="min-w-0">
            {delta && (
              <div className={`flex items-center gap-0.5 font-mono text-[11px] font-semibold tabular-nums ${toneClass}`}>
                {tone === 'positive' && <ArrowUpRight className="h-3 w-3 shrink-0" />}
                {tone === 'negative' && <ArrowDownRight className="h-3 w-3 shrink-0" />}
                <span className="truncate">{delta}</span>
              </div>
            )}
            {(secondary || dataTag) && (
              <p className="truncate text-[11px] text-slate-500 dark:text-[#8C9AB0]">
                {[secondary, dataTag].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
          {sparkline && sparkline.length >= 2 && (
            <div className="w-20 shrink-0">
              <FinancialSparkline data={sparkline} color={resolvedSpark} isDark={isDark} height={28} />
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const DashboardHeaderBar: React.FC<{
  title: string;
  subtitle: string;
  generatedAt?: string;
  metaLine?: string;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  onOpenPersonalize?: () => void;
  operationalLabel?: string;
  onOpenOperational?: () => void;
  exportConfig?: {
    meta: DashboardExportMetadata;
    columns: string[];
    rows: Array<Array<string | number | null | undefined>>;
    filePrefix: string;
  };
  extraActions?: React.ReactNode;
}> = ({
  title,
  subtitle,
  generatedAt,
  metaLine,
  isFavorite,
  onToggleFavorite,
  onOpenPersonalize,
  operationalLabel,
  onOpenOperational,
  exportConfig,
  extraActions,
}) => (
  <header className="flex flex-col gap-3 border-b border-[#DCE3EC] pb-4 dark:border-[#293544] lg:flex-row lg:items-end lg:justify-between">
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-[#F4F7FB] sm:text-2xl">
          {title}
        </h1>
        {onToggleFavorite && (
          <button
            type="button"
            onClick={onToggleFavorite}
            title={isFavorite ? 'Hapus dari favorit' : 'Tandai dashboard favorit'}
            aria-label={isFavorite ? `Hapus ${title} dari favorit` : `Tandai ${title} sebagai favorit`}
            aria-pressed={Boolean(isFavorite)}
            className="rounded-md p-1 text-slate-500 transition-colors hover:text-amber-600 dark:text-[#8C9AB0] dark:hover:text-[#F4C95D] print:hidden"
          >
            <Star
              className={`h-4 w-4 ${
                isFavorite ? 'fill-amber-400 text-amber-500 dark:fill-[#F4C95D] dark:text-[#F4C95D]' : ''
              }`}
            />
          </button>
        )}
      </div>
      <p className="mt-1 text-xs text-slate-600 dark:text-[#A6B1BF]">{subtitle}</p>
      {(metaLine || generatedAt) && (
        <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-[#8C9AB0]">
          {[metaLine, generatedAt ? `Data engine · ${formatShortTimestamp(generatedAt)}` : null]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
    </div>

    <div className="flex flex-wrap items-center gap-2 print:hidden">
      {extraActions}
      {operationalLabel && onOpenOperational && (
        <button
          type="button"
          onClick={onOpenOperational}
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-cyan-600/35 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-800 transition-colors hover:bg-cyan-500/20 dark:border-[#28C7D9]/40 dark:bg-[#28C7D9]/10 dark:text-[#28C7D9] dark:hover:bg-[#28C7D9]/20"
        >
          <ExternalLink className="h-3.5 w-3.5 shrink-0" />
          {operationalLabel}
        </button>
      )}
      {onOpenPersonalize && (
        <button
          type="button"
          onClick={onOpenPersonalize}
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#DCE3EC] bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-[#293544] dark:bg-[#151D27] dark:text-[#F4F7FB] dark:hover:bg-[#1B2633]"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
          Layout
        </button>
      )}
      {exportConfig && (
        <div className="inline-flex shrink-0 items-center overflow-hidden rounded-lg border border-[#DCE3EC] bg-white dark:border-[#293544] dark:bg-[#151D27]">
          <button
            type="button"
            onClick={() =>
              exportDashboardCsv(
                exportConfig.meta,
                exportConfig.columns,
                exportConfig.rows,
                exportConfig.filePrefix
              )
            }
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap px-2.5 py-1.5 text-[11.5px] font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:text-[#A6B1BF] dark:hover:bg-[#1B2633] dark:hover:text-[#F4F7FB]"
            title="Ekspor CSV lengkap dengan metadata filter"
          >
            <Download className="h-3.5 w-3.5 shrink-0" /> CSV
          </button>
          <button
            type="button"
            onClick={() =>
              exportDashboardExcelHtml(
                exportConfig.meta,
                exportConfig.columns,
                exportConfig.rows,
                exportConfig.filePrefix
              )
            }
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap border-l border-[#DCE3EC] px-2.5 py-1.5 text-[11.5px] font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-[#293544] dark:text-[#A6B1BF] dark:hover:bg-[#1B2633] dark:hover:text-[#F4F7FB]"
            title="Ekspor Excel (.xls) lengkap dengan metadata filter"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" /> Excel
          </button>
          <button
            type="button"
            onClick={triggerPrintPdf}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap border-l border-[#DCE3EC] px-2.5 py-1.5 text-[11.5px] font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-[#293544] dark:text-[#A6B1BF] dark:hover:bg-[#1B2633] dark:hover:text-[#F4F7FB]"
            title="Cetak / Simpan sebagai PDF"
          >
            <Printer className="h-3.5 w-3.5 shrink-0" /> PDF
          </button>
        </div>
      )}
    </div>
  </header>
);

export const CrossFilterBanner: React.FC<{
  filters: CrossFilterState;
  onClearKey: (key: keyof CrossFilterState) => void;
  onClearAll: () => void;
}> = ({ filters, onClearKey, onClearAll }) => {
  const entries = (Object.entries(filters) as Array<[keyof CrossFilterState, string | undefined]>).filter(
    ([, v]) => Boolean(v)
  );
  if (!entries.length) return null;

  const keyLabel: Record<keyof CrossFilterState, string> = {
    bankName: 'Bank',
    entityName: 'Entitas',
    currency: 'Mata Uang',
    category: 'Kategori',
    direction: 'Arah',
    department: 'Departemen',
    period: 'Periode',
    counterparty: 'Mitra',
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-cyan-500/35 bg-cyan-50/70 px-3.5 py-2 text-xs dark:border-[#28C7D9]/35 dark:bg-[#28C7D9]/10">
      <div className="flex flex-wrap items-center gap-3 text-slate-700 dark:text-[#F4F7FB]">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-cyan-700 dark:text-[#28C7D9]">
          Cross-Filter Aktif:
        </span>
        {entries.map(([k, v]) => (
          <button
            key={k}
            type="button"
            onClick={() => onClearKey(k)}
            className="inline-flex items-center gap-1 font-medium text-slate-800 underline decoration-cyan-500/60 underline-offset-4 hover:text-cyan-700 dark:text-[#F4F7FB] dark:hover:text-[#28C7D9]"
          >
            <span>
              {keyLabel[k]}: <strong>{v}</strong>
            </span>
            <X className="h-3 w-3" />
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={onClearAll}
        className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-700 hover:underline dark:text-[#28C7D9]"
      >
        <FilterX className="h-3.5 w-3.5" /> Reset Filter
      </button>
    </div>
  );
};

export const ExecutiveInsightsPanel: React.FC<{
  insights: DynamicInsight[];
  onNavigate: (tab: string) => void;
}> = ({ insights, onNavigate }) => {
  if (!insights.length) {
    return (
      <div className="rounded-xl border border-dashed border-[#DCE3EC] bg-white p-5 text-center text-xs text-slate-500 dark:border-[#293544] dark:bg-[#151D27] dark:text-[#8C9AB0]">
        Belum ada temuan otomatis. Tambahkan data kas/anggaran atau klik [DEMO] Full Simulation.
      </div>
    );
  }

  return (
    <section className="rounded-xl border border-[#DCE3EC] bg-white dark:border-[#293544] dark:bg-[#151D27]">
      <div className="flex items-center justify-between gap-2 border-b border-[#DCE3EC]/70 px-4 py-3 dark:border-[#293544]/80">
        <div className="min-w-0">
          <h3 className="font-display text-[13.5px] font-semibold text-slate-900 dark:text-[#F4F7FB]">
            Executive Insights — Berbasis Mesin Kalkulasi
          </h3>
          <p className="text-[11.5px] text-slate-600 dark:text-[#8C9AB0]">
            Dihasilkan secara dinamis dari posisi kas, arus kas, anggaran, piutang, EWS, dan indikator makro aktual
          </p>
        </div>
        <span className="shrink-0 whitespace-nowrap font-mono text-[11px] text-slate-500 dark:text-[#8C9AB0]">
          {insights.length} temuan aktif
        </span>
      </div>
      <div className="divide-y divide-[#DCE3EC]/70 dark:divide-[#293544]/70">
        {insights.map((ins) => {
          const sevColor =
            ins.severity === 'CRITICAL'
              ? 'text-rose-700 dark:text-[#F06470]'
              : ins.severity === 'WARNING'
              ? 'text-amber-700 dark:text-[#F4C95D]'
              : ins.severity === 'POSITIVE'
              ? 'text-emerald-700 dark:text-[#35C78A]'
              : 'text-cyan-700 dark:text-[#28C7D9]';
          const sevLabel =
            ins.severity === 'CRITICAL'
              ? 'Kritis'
              : ins.severity === 'WARNING'
              ? 'Peringatan'
              : ins.severity === 'POSITIVE'
              ? 'Positif'
              : 'Info';
          return (
            <button
              key={ins.id}
              type="button"
              onClick={() => onNavigate(ins.targetDashboard)}
              className="flex w-full items-start justify-between gap-4 px-4 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-[#1B2633]"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 text-[11px] font-semibold">
                  <span className={sevColor}>{sevLabel}</span>
                  <span className="font-medium text-slate-500 dark:text-[#8C9AB0]">· {ins.category}</span>
                  <span className="font-normal text-slate-500 dark:text-[#8C9AB0]">
                    · {ins.source}
                  </span>
                </div>
                <p className="mt-0.5 text-[13px] font-semibold text-slate-900 dark:text-[#F4F7FB]">
                  {ins.title}
                </p>
                <p className="mt-0.5 text-[11.5px] text-slate-600 dark:text-[#A6B1BF]">
                  {ins.description}
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <span className={`font-mono text-xs font-bold tabular-nums ${sevColor}`}>
                  {ins.metricValue}
                </span>
                <span className="inline-flex items-center gap-0.5 text-[11px] text-slate-500 dark:text-[#8C9AB0]">
                  Detail <ArrowRight className="h-3 w-3" />
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};

export interface DrillDownState {
  title: string;
  subtitle?: string;
  columns: string[];
  rows: Array<Array<string | number>>;
}

export const DrillDownDrawer: React.FC<{
  state: DrillDownState | null;
  onClose: () => void;
}> = ({ state, onClose }) => {
  useEffect(() => {
    if (!state) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [state, onClose]);

  if (!state) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={state.title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-2xl flex-col border-l border-[#DCE3EC] bg-white shadow-2xl dark:border-[#293544] dark:bg-[#111821]">
        <div className="flex items-start justify-between gap-4 border-b border-[#DCE3EC] px-5 py-4 dark:border-[#293544]">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-[#F4F7FB]">
              {state.title}
            </h3>
            {state.subtitle && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A6B1BF]">{state.subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel detail data"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-[#A6B1BF] dark:hover:bg-[#1B2633]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-auto p-5">
          {state.rows.length === 0 ? (
            <p className="text-center text-xs text-slate-500 dark:text-[#8C9AB0]">
              Tidak ada baris detail yang cocok dengan pilihan ini.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-[#DCE3EC] dark:border-[#293544]">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-slate-50 text-[10.5px] uppercase tracking-wider text-slate-500 dark:bg-[#151D27] dark:text-[#A6B1BF]">
                  <tr>
                    {state.columns.map((c) => (
                      <th key={c} className="border-b border-[#DCE3EC] px-3 py-2.5 font-semibold dark:border-[#293544]">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE3EC]/70 dark:divide-[#293544]/70">
                  {state.rows.map((r, ri) => (
                    <tr key={ri} className="hover:bg-slate-50/70 dark:hover:bg-[#1B2633]/70">
                      {r.map((cell, ci) => (
                        <td
                          key={ci}
                          className={`px-3 py-2 text-slate-700 dark:text-[#F4F7FB] ${
                            typeof cell === 'number' || /^[-+Rp$€¥S]/.test(String(cell))
                              ? 'font-mono tabular-nums'
                              : ''
                          }`}
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export interface WidgetCatalogItem {
  id: string;
  label: string;
  defaultSize: WidgetSize;
}

const ROLE_TEMPLATES: Record<string, { label: string; hide: string[] }> = {
  CEO: { label: 'CEO Overview', hide: ['w-bank-exposure'] },
  CFO: { label: 'CFO Full Suite', hide: [] },
  TREASURY: { label: 'Treasury Ops', hide: ['w-budget-bullet', 'w-ratios-radar'] },
  CONTROLLER: { label: 'Controller / Budget', hide: ['w-macro-trend', 'w-stress-bar'] },
  RISK: { label: 'Risk & EWS', hide: ['w-cash-bank', 'w-budget-bullet'] },
};

export const PersonalizationDrawer: React.FC<{
  open: boolean;
  onClose: () => void;
  dashboardKey: string;
  catalog: WidgetCatalogItem[];
  widgetOrder: string[];
  hiddenWidgets: string[];
  widgetSizes: Record<string, WidgetSize>;
  savedPresets: DashboardLayoutPreference[];
  onChangeLayout: (next: {
    widgetOrder: string[];
    hiddenWidgets: string[];
    widgetSizes: Record<string, WidgetSize>;
    roleTemplate?: string;
  }) => void;
  onSavePreset: (presetName: string, roleTemplate: string) => Promise<void>;
  onLoadPreset: (preset: DashboardLayoutPreference) => void;
  onDeletePreset: (id: string) => Promise<void>;
  onResetDefault: () => void;
}> = ({
  open,
  onClose,
  catalog,
  widgetOrder,
  hiddenWidgets,
  widgetSizes,
  savedPresets,
  onChangeLayout,
  onSavePreset,
  onLoadPreset,
  onDeletePreset,
  onResetDefault,
}) => {
  const [presetName, setPresetName] = useState('DEFAULT');
  const [roleTemplate, setRoleTemplate] = useState('CFO');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const catalogMap = new Map(catalog.map((c) => [c.id, c]));
  const orderedIds = [
    ...widgetOrder.filter((id) => catalogMap.has(id)),
    ...catalog.map((c) => c.id).filter((id) => !widgetOrder.includes(id)),
  ];

  const move = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= orderedIds.length) return;
    const next = [...orderedIds];
    const tmp = next[idx];
    next[idx] = next[target];
    next[target] = tmp;
    onChangeLayout({ widgetOrder: next, hiddenWidgets, widgetSizes });
  };

  const toggleHide = (id: string) => {
    const next = hiddenWidgets.includes(id)
      ? hiddenWidgets.filter((x) => x !== id)
      : [...hiddenWidgets, id];
    onChangeLayout({ widgetOrder: orderedIds, hiddenWidgets: next, widgetSizes });
  };

  const setSize = (id: string, sz: WidgetSize) => {
    onChangeLayout({
      widgetOrder: orderedIds,
      hiddenWidgets,
      widgetSizes: { ...widgetSizes, [id]: sz },
    });
  };

  const applyRole = (roleKey: string) => {
    setRoleTemplate(roleKey);
    const tpl = ROLE_TEMPLATES[roleKey];
    if (!tpl) return;
    onChangeLayout({
      widgetOrder: catalog.map((c) => c.id),
      hiddenWidgets: tpl.hide.filter((id) => catalogMap.has(id)),
      widgetSizes,
      roleTemplate: roleKey,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Personalisasi Layout Widget"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-[#DCE3EC] bg-white shadow-2xl dark:border-[#293544] dark:bg-[#111821]">
        <div className="flex items-center justify-between border-b border-[#DCE3EC] px-5 py-4 dark:border-[#293544]">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-[#F4F7FB]">
              Personalisasi Layout Widget
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-[#8C9AB0]">
              Tersimpan khusus per pengguna & tenant (tidak mengubah hak akses RBAC)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel personalisasi layout"
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:text-[#A6B1BF] dark:hover:bg-[#1B2633]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
          <div>
            <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#A6B1BF]">
              Template Peran (Role Presets)
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {Object.entries(ROLE_TEMPLATES).map(([k, v]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => applyRole(k)}
                  className={`rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-medium transition ${
                    roleTemplate === k
                      ? 'border-cyan-500 bg-cyan-500/10 text-cyan-700 dark:border-[#28C7D9] dark:text-[#28C7D9]'
                      : 'border-[#DCE3EC] text-slate-600 hover:bg-slate-50 dark:border-[#293544] dark:text-[#A6B1BF] dark:hover:bg-[#1B2633]'
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#A6B1BF]">
                Urutan, Visibilitas & Ukuran ({orderedIds.length - hiddenWidgets.length}/{orderedIds.length} aktif)
              </p>
              <button
                type="button"
                onClick={onResetDefault}
                className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-cyan-600 dark:text-[#A6B1BF] dark:hover:text-[#28C7D9]"
              >
                <RotateCcw className="h-3 w-3" /> Default
              </button>
            </div>
            <div className="space-y-1.5">
              {orderedIds.map((id, idx) => {
                const item = catalogMap.get(id)!;
                const isHidden = hiddenWidgets.includes(id);
                const sz = widgetSizes[id] || item.defaultSize;
                return (
                  <div
                    key={id}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 ${
                      isHidden
                        ? 'border-dashed border-[#DCE3EC] opacity-60 dark:border-[#293544]'
                        : 'border-[#DCE3EC] bg-slate-50/70 dark:border-[#293544] dark:bg-[#151D27]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleHide(id)}
                        aria-label={isHidden ? `Tampilkan widget ${item.label}` : `Sembunyikan widget ${item.label}`}
                        className="text-slate-500 hover:text-cyan-700 dark:text-[#A6B1BF] dark:hover:text-[#28C7D9]"
                        title={isHidden ? 'Tampilkan widget' : 'Sembunyikan widget'}
                      >
                        {isHidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      </button>
                      <span className="truncate font-medium text-slate-800 dark:text-[#F4F7FB]">
                        {item.label}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <select
                        value={sz}
                        aria-label={`Ukuran widget ${item.label}`}
                        onChange={(e) => setSize(id, e.target.value as WidgetSize)}
                        className="rounded border border-[#DCE3EC] bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-700 dark:border-[#293544] dark:bg-[#111821] dark:text-[#A6B1BF]"
                      >
                        <option value="sm">SM</option>
                        <option value="md">MD</option>
                        <option value="lg">LG</option>
                        <option value="full">FULL</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => move(idx, -1)}
                        disabled={idx === 0}
                        aria-label={`Geser ${item.label} ke atas`}
                        className="rounded p-0.5 text-slate-500 hover:text-slate-900 disabled:opacity-30 dark:text-[#8C9AB0] dark:hover:text-[#F4F7FB]"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => move(idx, 1)}
                        disabled={idx === orderedIds.length - 1}
                        aria-label={`Geser ${item.label} ke bawah`}
                        className="rounded p-0.5 text-slate-500 hover:text-slate-900 disabled:opacity-30 dark:text-[#8C9AB0] dark:hover:text-[#F4F7FB]"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="border-t border-[#DCE3EC] pt-4 dark:border-[#293544]">
            <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#A6B1BF]">
              Simpan Preset Layout
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                maxLength={50}
                placeholder="Nama preset (mis. Board Pack)"
                className="flex-1 rounded-lg border border-[#DCE3EC] bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-[#293544] dark:bg-[#151D27] dark:text-[#F4F7FB]"
              />
              <button
                type="button"
                disabled={saving || !presetName.trim()}
                onClick={async () => {
                  setSaving(true);
                  try {
                    await onSavePreset(presetName.trim(), roleTemplate);
                  } finally {
                    setSaving(false);
                  }
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-[#28C7D9] px-3 py-1.5 text-xs font-semibold text-[#0B0F14] transition hover:brightness-110 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" /> {saving ? '...' : 'Simpan'}
              </button>
            </div>
          </div>

          {savedPresets.length > 0 && (
            <div>
              <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#A6B1BF]">
                Preset Tersimpan ({savedPresets.length})
              </p>
              <div className="space-y-1.5">
                {savedPresets.map((pr) => (
                  <div
                    key={pr.id}
                    className="flex items-center justify-between rounded-lg border border-[#DCE3EC] px-3 py-2 dark:border-[#293544]"
                  >
                    <button
                      type="button"
                      onClick={() => onLoadPreset(pr)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate font-semibold text-slate-800 dark:text-[#F4F7FB]">
                        {pr.presetName} {pr.isActive ? '· Aktif' : ''}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-[#8C9AB0]">
                        Template {pr.roleTemplate} · {pr.hiddenWidgets.length} disembunyikan
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeletePreset(pr.id)}
                      className="rounded p-1 text-slate-500 hover:text-rose-500 dark:hover:text-[#F06470]"
                      title="Hapus preset"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export function widgetSpanClass(size: WidgetSize): string {
  switch (size) {
    case 'sm':
      return 'col-span-12 lg:col-span-4';
    case 'md':
      return 'col-span-12 lg:col-span-6';
    case 'lg':
      return 'col-span-12 lg:col-span-8';
    case 'full':
      return 'col-span-12';
  }
}

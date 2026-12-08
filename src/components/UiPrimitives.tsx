import React, { useEffect } from 'react';
import { HelpCircle, X } from 'lucide-react';
import { FormulaDefinition } from '../lib/financial-engine/registry';

interface KpiCardProps {
  title: string;
  value: string;
  subtitle: string;
  formulaId?: string;
  tone?: 'neutral' | 'positive' | 'warning' | 'danger';
  onInspectFormula?: (formulaId: string) => void;
  onDrillDown?: () => void;
}

export const KpiCard: React.FC<KpiCardProps> = ({
  title,
  value,
  subtitle,
  formulaId,
  tone = 'neutral',
  onInspectFormula,
  onDrillDown,
}) => {
  const toneClass =
    tone === 'positive'
      ? 'text-emerald-700 dark:text-[#35C78A]'
      : tone === 'warning'
        ? 'text-amber-700 dark:text-[#F4C95D]'
        : tone === 'danger'
          ? 'text-rose-700 dark:text-[#F06470]'
          : 'text-slate-900 dark:text-[#F4F7FB]';

  return (
    <div className="flex flex-col justify-between rounded-xl border border-[#DCE3EC] bg-white p-5 transition-colors duration-150 dark:border-[#293544] dark:bg-[#151D27]">
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0 text-xs font-medium text-slate-600 dark:text-[#A6B1BF]">{title}</span>
        {formulaId && onInspectFormula && (
          <button
            type="button"
            onClick={() => onInspectFormula(formulaId)}
            title="Lihat definisi formula dan sumber data"
            aria-label={`Lihat definisi rumus ${title}`}
            className="shrink-0 rounded p-0.5 text-slate-500 transition-colors hover:text-[#0F4C81] dark:text-[#8C9AB0] dark:hover:text-[#28C7D9]"
          >
            <HelpCircle className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className={`mt-2.5 font-mono text-xl font-bold tracking-tight tabular-nums ${toneClass}`}>
        {value}
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-[#8C9AB0]">
        <span className="min-w-0 truncate">{subtitle}</span>
        {onDrillDown && (
          <button
            type="button"
            onClick={onDrillDown}
            className="shrink-0 whitespace-nowrap font-medium text-[#0F4C81] hover:underline dark:text-[#28C7D9]"
          >
            Telusuri
          </button>
        )}
      </div>
    </div>
  );
};

export const EmptyState: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, description, actionLabel, onAction }) => (
  <div className="rounded-xl border border-[#DCE3EC] bg-white p-10 text-center dark:border-[#293544] dark:bg-[#151D27]">
    <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-[#F4F7FB]">{title}</h3>
    <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-600 dark:text-[#A6B1BF]">
      {description}
    </p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="mt-4 inline-flex shrink-0 items-center whitespace-nowrap rounded-lg bg-[#0F4C81] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#0c3c66] dark:bg-[#28C7D9] dark:text-[#0B0F14] dark:hover:brightness-110"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

export const FormulaInspectorModal: React.FC<{
  formula: FormulaDefinition | null;
  onClose: () => void;
}> = ({ formula, onClose }) => {
  useEffect(() => {
    if (!formula) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [formula, onClose]);

  if (!formula) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="formula-inspector-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-xl border border-[#DCE3EC] bg-white p-6 shadow-2xl dark:border-[#293544] dark:bg-[#151D27]">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs text-slate-500 dark:text-[#8C9AB0]">
              {formula.category} · Versi {formula.version}
            </div>
            <h3
              id="formula-inspector-title"
              className="mt-1 font-display text-base font-semibold text-slate-900 dark:text-[#F4F7FB]"
            >
              {formula.name}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            autoFocus
            aria-label="Tutup inspektor rumus"
            className="shrink-0 rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-[#A6B1BF] dark:hover:bg-[#1B2633] dark:hover:text-[#F4F7FB]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-[#A6B1BF]">
          {formula.description}
        </p>

        <div className="mt-4 overflow-x-auto rounded-lg border border-[#DCE3EC] bg-[#F8FAFC] p-3 font-mono text-xs text-slate-800 dark:border-[#293544] dark:bg-[#0B0F14] dark:text-[#F4F7FB]">
          {formula.mathematicalFormula}
        </div>

        <dl className="mt-4 space-y-2 text-xs">
          <div className="flex justify-between gap-4 border-b border-[#E8EDF4] py-1.5 dark:border-[#1E2A38]">
            <dt className="text-slate-500 dark:text-[#8C9AB0]">Satuan Output</dt>
            <dd className="font-medium text-slate-900 dark:text-[#F4F7FB]">{formula.outputUnit}</dd>
          </div>
          <div className="flex justify-between gap-4 border-b border-[#E8EDF4] py-1.5 dark:border-[#1E2A38]">
            <dt className="text-slate-500 dark:text-[#8C9AB0]">Periode</dt>
            <dd className="font-medium text-slate-900 dark:text-[#F4F7FB]">{formula.period}</dd>
          </div>
          <div className="border-b border-[#E8EDF4] py-1.5 dark:border-[#1E2A38]">
            <dt className="text-slate-500 dark:text-[#8C9AB0]">Perlakuan Data Kosong</dt>
            <dd className="mt-0.5 text-slate-800 dark:text-[#F4F7FB]">{formula.emptyDataBehavior}</dd>
          </div>
          <div className="py-1.5">
            <dt className="text-slate-500 dark:text-[#8C9AB0]">Asumsi & Batasan</dt>
            <dd className="mt-0.5 text-slate-800 dark:text-[#F4F7FB]">{formula.assumptionsAndLimitations}</dd>
          </div>
        </dl>
      </div>
    </div>
  );
};

const ACRONYMS = new Set(['OK', 'FX', 'AR', 'AP', 'AI', 'DB', 'ID', 'API', 'RLS', 'EWS', 'UAT', 'E2E', 'CSV', 'PDF', 'SLA', 'KYC', 'IC']);

function formatStatusLabel(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return raw;
  // Convert UPPER_SNAKE_CASE or ALLCAPS tokens into calm, readable labels
  if (/^[A-Z0-9_ -]+$/.test(trimmed) && (trimmed.includes('_') || trimmed.length > 4)) {
    return trimmed
      .split(/[_\s]+/)
      .filter(Boolean)
      .map((part) => (ACRONYMS.has(part) ? part : part.charAt(0) + part.slice(1).toLowerCase()))
      .join(' ');
  }
  return trimmed;
}

export const StatusBadge: React.FC<{
  status: string;
}> = ({ status }) => {
  const s = status.toUpperCase();
  const cls =
    s === 'APPROVED' || s === 'ACTIVE' || s === 'OPEN' || s === 'SUFFICIENT' || s === 'RECONCILED' || s === 'PAID' || s === 'POSTED' || s === 'SETTLED'
      ? 'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/12 text-emerald-800 dark:text-[#35C78A]'
      : s === 'PENDING_APPROVAL' || s === 'SUBMITTED' || s === 'DRAFT' || s === 'NOT_CONFIGURED' || s === 'PARTIAL' || s === 'IN_REVIEW'
        ? 'border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/12 text-amber-800 dark:text-[#F4C95D]'
        : s === 'REJECTED' || s === 'LOCKED' || s === 'INACTIVE' || s === 'DEFICIT' || s === 'CANCELLED' || s === 'UNAVAILABLE' || s === 'OVERDUE' || s === 'BREACH'
          ? 'border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/12 text-rose-800 dark:text-[#F06470]'
          : 'border-[#DCE3EC] dark:border-[#293544] bg-[#F8FAFC] dark:bg-[#1B2633] text-slate-700 dark:text-[#A6B1BF]';

  return (
    <span
      title={status}
      className={`inline-flex items-center whitespace-nowrap rounded border px-2 py-0.5 text-[11px] font-medium ${cls}`}
    >
      {formatStatusLabel(status)}
    </span>
  );
};

export const LoadingSkeleton: React.FC<{ rows?: number }> = ({ rows = 4 }) => (
  <div
    role="status"
    aria-live="polite"
    aria-label="Memuat data"
    className="animate-pulse space-y-3 rounded-xl border border-[#DCE3EC] bg-white p-5 dark:border-[#293544] dark:bg-[#151D27]"
  >
    <span className="sr-only">Memuat data...</span>
    <div className="h-4 w-40 rounded bg-slate-200 dark:bg-[#1B2633]" />
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="h-8 w-full rounded bg-slate-100 dark:bg-[#111821]" />
    ))}
  </div>
);

export const ErrorState: React.FC<{
  message: string;
  onRetry?: () => void;
}> = ({ message, onRetry }) => (
  <div
    role="alert"
    className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800 dark:border-[#F06470]/35 dark:bg-[#F06470]/10 dark:text-[#F06470]"
  >
    <span className="min-w-0 leading-relaxed">{message}</span>
    {onRetry && (
      <button
        type="button"
        onClick={onRetry}
        className="shrink-0 whitespace-nowrap rounded-lg border border-rose-300 px-3 py-1.5 font-medium transition-colors hover:bg-rose-100 dark:border-[#F06470]/40 dark:hover:bg-[#F06470]/20"
      >
        Coba Lagi
      </button>
    )}
  </div>
);

export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({ open, title, description, confirmLabel = 'Konfirmasi', danger = false, onConfirm, onCancel }) => {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="w-full max-w-md space-y-4 rounded-xl border border-[#DCE3EC] bg-white p-6 shadow-2xl dark:border-[#293544] dark:bg-[#151D27]">
        <h3
          id="confirm-dialog-title"
          className="font-display text-base font-semibold text-slate-900 dark:text-[#F4F7FB]"
        >
          {title}
        </h3>
        <p className="text-xs leading-relaxed text-slate-600 dark:text-[#A6B1BF]">{description}</p>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCancel}
            autoFocus
            className="shrink-0 whitespace-nowrap rounded-lg border border-[#DCE3EC] px-3.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-[#293544] dark:text-[#F4F7FB] dark:hover:bg-[#1B2633]"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`shrink-0 whitespace-nowrap rounded-lg px-4 py-1.5 text-xs font-medium text-white transition-colors ${
              danger
                ? 'bg-rose-700 hover:bg-rose-800 dark:bg-rose-600 dark:hover:bg-rose-700'
                : 'bg-[#0F4C81] hover:bg-[#0c3c66] dark:bg-[#28C7D9] dark:text-[#0B0F14] dark:hover:brightness-110'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export const PermissionGuard: React.FC<{
  allowed: boolean;
  fallback?: React.ReactNode;
  children: React.ReactNode;
}> = ({ allowed, fallback = null, children }) => {
  if (!allowed) return <>{fallback}</>;
  return <>{children}</>;
};

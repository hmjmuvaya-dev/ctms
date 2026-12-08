import { CurrencyCode } from '../../types/ctms';
import { formatCurrencyDisplay, formatIdrNominal } from '../financial-engine/decimalUtils';

export interface ChartPalette {
  isDark: boolean;
  bgMain: string;
  bgSecondary: string;
  bgCard: string;
  bgElevated: string;
  border: string;
  gridLine: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  cyan: string;
  blue: string;
  teal: string;
  purple: string;
  yellow: string;
  orange: string;
  red: string;
  green: string;
  series: string[];
  tooltipBg: string;
  tooltipBorder: string;
  tooltipText: string;
  crosshair: string;
  fontSans: string;
  fontMono: string;
}

export const DARK_PALETTE: ChartPalette = {
  isDark: true,
  bgMain: '#0B0F14',
  bgSecondary: '#111821',
  bgCard: '#151D27',
  bgElevated: '#1B2633',
  border: '#293544',
  gridLine: 'rgba(140, 154, 176, 0.16)',
  textPrimary: '#F4F7FB',
  textSecondary: '#A6B1BF',
  textMuted: '#8C9AB0',
  cyan: '#28C7D9',
  blue: '#438DFF',
  teal: '#22C7A9',
  purple: '#9874F5',
  yellow: '#F4C95D',
  orange: '#F2994A',
  red: '#F06470',
  green: '#35C78A',
  series: ['#28C7D9', '#438DFF', '#22C7A9', '#9874F5', '#F4C95D', '#F2994A', '#F06470', '#35C78A'],
  tooltipBg: 'rgba(17, 24, 33, 0.96)',
  tooltipBorder: '#293544',
  tooltipText: '#F4F7FB',
  crosshair: 'rgba(40, 199, 217, 0.45)',
  fontSans: "'DM Sans', system-ui, -apple-system, sans-serif",
  fontMono: "'JetBrains Mono', ui-monospace, monospace",
};

export const LIGHT_PALETTE: ChartPalette = {
  isDark: false,
  bgMain: '#F4F6F9',
  bgSecondary: '#FFFFFF',
  bgCard: '#FFFFFF',
  bgElevated: '#F8FAFC',
  border: '#DCE3EC',
  gridLine: 'rgba(82, 96, 116, 0.16)',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#526074',
  cyan: '#0891B2',
  blue: '#1D6FE8',
  teal: '#0D9488',
  purple: '#7C3AED',
  yellow: '#CA8A04',
  orange: '#EA580C',
  red: '#DC2626',
  green: '#16A34A',
  series: ['#0891B2', '#1D6FE8', '#0D9488', '#7C3AED', '#CA8A04', '#EA580C', '#DC2626', '#16A34A'],
  tooltipBg: 'rgba(255, 255, 255, 0.98)',
  tooltipBorder: '#CBD5E1',
  tooltipText: '#0F172A',
  crosshair: 'rgba(29, 111, 232, 0.4)',
  fontSans: "'DM Sans', system-ui, -apple-system, sans-serif",
  fontMono: "'JetBrains Mono', ui-monospace, monospace",
};

export function getChartPalette(isDark: boolean): ChartPalette {
  return isDark ? DARK_PALETTE : LIGHT_PALETTE;
}

/**
 * Escapes untrusted strings before rendering inside ECharts HTML tooltip formatters.
 */
export function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const CURRENCY_SYMBOL: Record<string, string> = {
  IDR: 'Rp',
  USD: '$',
  SGD: 'S$',
  EUR: '€',
  JPY: '¥',
  CNY: '¥',
  AUD: 'A$',
  GBP: '£',
};

function formatIdFixed(value: number, decimals: number): string {
  return value.toLocaleString('id-ID', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatCompactNumber(value: number, currency?: CurrencyCode | string, unit?: string): string {
  if (!Number.isFinite(value)) return 'N/A';
  if (Object.is(value, -0) || value === 0) {
    if (currency === 'IDR') return 'Rp0';
    const sym0 = currency ? `${CURRENCY_SYMBOL[currency] || `${currency} `}` : '';
    const suffix0 = unit && !currency ? ` ${unit}` : '';
    return `${sym0}0${suffix0}`;
  }

  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);

  if (currency === 'IDR') {
    if (abs >= 1e12) {
      return `${sign}Rp${formatIdFixed(abs / 1e12, 2)} T`;
    }
    if (abs >= 1e9) {
      const mVal = abs / 1e9;
      if (Number(mVal.toFixed(2)) >= 1000) return `${sign}Rp${formatIdFixed(abs / 1e12, 2)} T`;
      return `${sign}Rp${formatIdFixed(mVal, 2)} M`;
    }
    if (abs >= 1e6) {
      const jtVal = abs / 1e6;
      if (Number(jtVal.toFixed(1)) >= 1000) return `${sign}Rp${formatIdFixed(abs / 1e9, 2)} M`;
      return `${sign}Rp${formatIdFixed(jtVal, 1)} Jt`;
    }
    if (abs >= 1e3) {
      const rbVal = Math.round(abs / 1e3);
      if (rbVal >= 1000) return `${sign}Rp${formatIdFixed(abs / 1e6, 1)} Jt`;
      return `${sign}Rp${rbVal.toLocaleString('id-ID')} Rb`;
    }
    return `${sign}Rp${Math.round(abs).toLocaleString('id-ID')}`;
  }

  const sym = currency ? (CURRENCY_SYMBOL[currency] ? CURRENCY_SYMBOL[currency] : `${currency} `) : '';
  const suffix = unit && !currency ? ` ${unit}` : '';

  if (abs >= 1e12) return `${sign}${sym}${(abs / 1e12).toFixed(2)}T${suffix}`;
  if (abs >= 1e9) return `${sign}${sym}${(abs / 1e9).toFixed(2)}B${suffix}`;
  if (abs >= 1e6) return `${sign}${sym}${(abs / 1e6).toFixed(2)}M${suffix}`;
  if (abs >= 1e3) return `${sign}${sym}${(abs / 1e3).toFixed(1)}K${suffix}`;
  return `${sign}${sym}${abs.toLocaleString('id-ID', { maximumFractionDigits: 2 })}${suffix}`;
}

export function formatExactTooltipValue(value: number, currency?: CurrencyCode | string, unit?: string): string {
  if (!Number.isFinite(value)) return 'N/A';
  if (currency) {
    if (currency === 'IDR') {
      return formatIdrNominal(value, { showDecimals: 'auto' });
    }
    return formatCurrencyDisplay(String(value), currency);
  }
  if (unit === '%') return `${formatIdFixed(value, 2)}%`;
  if (unit === 'x') return `${formatIdFixed(value, 2)}x`;
  if (unit === 'hari' || unit === 'days') return `${formatIdFixed(value, 1)} hari`;
  if (unit) return `${value.toLocaleString('id-ID', { maximumFractionDigits: 2 })} ${unit}`;
  return value.toLocaleString('id-ID', { maximumFractionDigits: 2 });
}

export function formatShortTimestamp(iso?: string | null): string {
  if (!iso) return 'Belum tersedia';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return String(iso);
  return dt.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function buildTooltipBase(p: ChartPalette) {
  return {
    backgroundColor: p.tooltipBg,
    borderColor: p.tooltipBorder,
    borderWidth: 1,
    padding: [10, 12],
    textStyle: {
      color: p.tooltipText,
      fontFamily: p.fontSans,
      fontSize: 12,
    },
    extraCssText:
      'border-radius: 10px; box-shadow: 0 12px 28px -6px rgba(0, 0, 0, 0.45); backdrop-filter: blur(8px); max-width: 320px;',
    confine: true,
  };
}

export function buildAxisStyle(p: ChartPalette) {
  return {
    axisLine: { lineStyle: { color: p.border, width: 1 } },
    axisTick: { show: false },
    axisLabel: {
      color: p.textSecondary,
      fontFamily: p.fontMono,
      fontSize: 10.5,
    },
    splitLine: {
      lineStyle: { color: p.gridLine, type: 'dashed' as const },
    },
  };
}

export function buildLegendStyle(p: ChartPalette) {
  return {
    type: 'scroll' as const,
    bottom: 0,
    icon: 'roundRect',
    itemWidth: 10,
    itemHeight: 6,
    itemGap: 14,
    textStyle: {
      color: p.textSecondary,
      fontFamily: p.fontSans,
      fontSize: 11,
    },
    pageIconColor: p.cyan,
    pageTextStyle: { color: p.textMuted, fontSize: 10 },
  };
}

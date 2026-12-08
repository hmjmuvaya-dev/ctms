import React, { useMemo } from 'react';
import * as echarts from 'echarts';
import {
  buildAxisStyle,
  buildLegendStyle,
  buildTooltipBase,
  escapeHtml,
  formatCompactNumber,
  formatExactTooltipValue,
  getChartPalette,
} from '../../lib/charts/chartTheme';
import { EChartCanvas, EChartCard, EChartCardProps } from './EChartCard';

type CardShellProps = Omit<EChartCardProps, 'option'>;

export interface SeriesInput {
  name: string;
  data: Array<number | null>;
  color?: string;
  dashed?: boolean;
  area?: boolean;
  stack?: string;
  yAxisIndex?: number;
  smooth?: boolean;
  type?: 'line' | 'bar';
  showSymbol?: boolean;
}

function formatAxisSeriesTooltip(
  params: unknown,
  currency?: string,
  unit?: string,
  extraSubtitle?: string
): string {
  const list = Array.isArray(params) ? params : [params];
  if (list.length === 0) return '';
  const first = list[0] as Record<string, unknown>;
  const label = escapeHtml(first.axisValueLabel ?? first.name ?? '');
  const rows = list
    .map((item) => {
      const it = item as Record<string, unknown>;
      const val = typeof it.value === 'number' ? it.value : Number(it.value);
      const formatted = Number.isFinite(val) ? formatExactTooltipValue(val, currency, unit) : 'N/A';
      const marker = typeof it.color === 'string' ? it.color : '#28C7D9';
      return `<div style="display:flex;align-items:center;justify-content:space-between;gap:16px;margin-top:4px;">
        <span style="display:inline-flex;align-items:center;gap:6px;opacity:0.88;">
          <span style="width:8px;height:8px;border-radius:2px;background:${escapeHtml(marker)};display:inline-block;"></span>
          ${escapeHtml(it.seriesName)}
        </span>
        <strong style="font-family:'JetBrains Mono',monospace;font-variant-numeric:tabular-nums;">${escapeHtml(formatted)}</strong>
      </div>`;
    })
    .join('');
  return `<div style="min-width:170px;">
    <div style="font-weight:600;margin-bottom:4px;font-size:12px;">${label}</div>
    ${extraSubtitle ? `<div style="font-size:10px;opacity:0.65;margin-bottom:4px;">${escapeHtml(extraSubtitle)}</div>` : ''}
    ${rows}
  </div>`;
}

// 1. FinancialLineChart (supports multi-series, dashed comparison/forecast, dataZoom, dual axis)
export const FinancialLineChart: React.FC<
  CardShellProps & {
    categories: string[];
    series: SeriesInput[];
    currency?: string;
    unit?: string;
    secondaryUnit?: string;
    enableZoom?: boolean;
    referenceLine?: { value: number; label: string; color?: string };
  }
> = ({
  categories,
  series,
  currency,
  unit,
  secondaryUnit,
  enableZoom = false,
  referenceLine,
  isDark,
  ...cardProps
}) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    const hasData = categories.length > 0 && series.some((s) => s.data.some((v) => v !== null && Number.isFinite(v)));
    if (!hasData) return null;
    const p = getChartPalette(isDark);
    const axis = buildAxisStyle(p);
    const hasSecondary = series.some((s) => s.yAxisIndex === 1);

    return {
      backgroundColor: 'transparent',
      animationDuration: 420,
      tooltip: {
        ...buildTooltipBase(p),
        trigger: 'axis',
        axisPointer: { type: 'cross', lineStyle: { color: p.crosshair, type: 'dashed' } },
        formatter: (params: unknown) => formatAxisSeriesTooltip(params, currency, unit),
      },
      legend: series.length > 1 ? buildLegendStyle(p) : undefined,
      grid: {
        top: 18,
        left: 14,
        right: hasSecondary ? 18 : 16,
        bottom: (series.length > 1 ? 34 : 16) + (enableZoom ? 28 : 0),
        containLabel: true,
      },
      dataZoom: enableZoom
        ? [
            { type: 'inside', throttle: 60 },
            {
              type: 'slider',
              height: 16,
              bottom: series.length > 1 ? 26 : 4,
              borderColor: p.border,
              backgroundColor: p.bgSecondary,
              fillerColor: isDark ? 'rgba(40,199,217,0.18)' : 'rgba(8,145,178,0.14)',
              textStyle: { color: p.textMuted, fontSize: 9 },
            },
          ]
        : undefined,
      xAxis: {
        type: 'category',
        data: categories,
        boundaryGap: false,
        axisLine: axis.axisLine,
        axisTick: axis.axisTick,
        axisLabel: { ...axis.axisLabel, hideOverlap: true },
      },
      yAxis: hasSecondary
        ? [
            {
              type: 'value',
              axisLabel: {
                ...axis.axisLabel,
                formatter: (v: number) => formatCompactNumber(v, currency, unit),
              },
              splitLine: axis.splitLine,
            },
            {
              type: 'value',
              axisLabel: {
                ...axis.axisLabel,
                formatter: (v: number) => formatCompactNumber(v, undefined, secondaryUnit || '%'),
              },
              splitLine: { show: false },
            },
          ]
        : {
            type: 'value',
            axisLabel: {
              ...axis.axisLabel,
              formatter: (v: number) => formatCompactNumber(v, currency, unit),
            },
            splitLine: axis.splitLine,
          },
      series: series.map((s, idx) => {
        const color = s.color || p.series[idx % p.series.length];
        return {
          name: s.name,
          type: s.type || 'line',
          yAxisIndex: s.yAxisIndex || 0,
          data: s.data,
          smooth: s.smooth ?? 0.28,
          connectNulls: true,
          showSymbol: s.showSymbol ?? categories.length <= 14,
          symbolSize: 6,
          lineStyle: {
            width: 2.2,
            color,
            type: s.dashed ? 'dashed' : 'solid',
          },
          itemStyle: { color },
          areaStyle: s.area
            ? {
                color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                  { offset: 0, color: `${color}40` },
                  { offset: 1, color: `${color}03` },
                ]),
              }
            : undefined,
          markLine:
            idx === 0 && referenceLine
              ? {
                  symbol: 'none',
                  silent: true,
                  lineStyle: { color: referenceLine.color || p.yellow, type: 'dashed', width: 1.5 },
                  label: {
                    formatter: referenceLine.label,
                    color: referenceLine.color || p.yellow,
                    fontSize: 10,
                    position: 'insideEndTop',
                  },
                  data: [{ yAxis: referenceLine.value }],
                }
              : undefined,
        };
      }),
    };
  }, [categories, series, currency, unit, secondaryUnit, enableZoom, referenceLine, isDark]);

  return <EChartCard {...cardProps} isDark={isDark} option={option} />;
};

// 2. FinancialAreaChart (smooth gradient area trend)
export const FinancialAreaChart: React.FC<
  CardShellProps & {
    categories: string[];
    series: SeriesInput[];
    currency?: string;
    unit?: string;
    stacked?: boolean;
    enableZoom?: boolean;
    referenceLine?: { value: number; label: string; color?: string };
  }
> = ({ series, stacked = false, ...rest }) => {
  const areaSeries = useMemo(
    () =>
      series.map((s) => ({
        ...s,
        area: true,
        stack: stacked ? 'total' : s.stack,
      })),
    [series, stacked]
  );
  return <FinancialLineChart {...rest} series={areaSeries} />;
};

// 3. FinancialBarChart (grouped, stacked, horizontal ranked, diverging +/-)
export const FinancialBarChart: React.FC<
  CardShellProps & {
    categories: string[];
    series: SeriesInput[];
    currency?: string;
    unit?: string;
    horizontal?: boolean;
    stacked?: boolean;
    diverging?: boolean;
    colorByPoint?: string[];
  }
> = ({
  categories,
  series,
  currency,
  unit,
  horizontal = false,
  stacked = false,
  diverging = false,
  colorByPoint,
  isDark,
  ...cardProps
}) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    const hasData = categories.length > 0 && series.some((s) => s.data.some((v) => v !== null && Number.isFinite(v)));
    if (!hasData) return null;
    const p = getChartPalette(isDark);
    const axis = buildAxisStyle(p);

    const catAxis: echarts.XAXisComponentOption | echarts.YAXisComponentOption = {
      type: 'category',
      data: categories,
      axisLine: axis.axisLine,
      axisTick: axis.axisTick,
      axisLabel: {
        ...axis.axisLabel,
        width: horizontal ? 128 : undefined,
        overflow: 'truncate',
        interval: horizontal ? 0 : 'auto',
      },
    };
    const valAxis: echarts.XAXisComponentOption | echarts.YAXisComponentOption = {
      type: 'value',
      axisLabel: {
        ...axis.axisLabel,
        formatter: (v: number) => formatCompactNumber(v, currency, unit),
      },
      splitLine: axis.splitLine,
    };

    return {
      backgroundColor: 'transparent',
      animationDuration: 380,
      tooltip: {
        ...buildTooltipBase(p),
        trigger: 'axis',
        axisPointer: { type: 'shadow', shadowStyle: { color: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.04)' } },
        formatter: (params: unknown) => formatAxisSeriesTooltip(params, currency, unit),
      },
      legend: series.length > 1 ? buildLegendStyle(p) : undefined,
      grid: {
        top: 14,
        left: 12,
        right: horizontal ? 24 : 14,
        bottom: series.length > 1 ? 34 : 16,
        containLabel: true,
      },
      xAxis: horizontal ? (valAxis as echarts.XAXisComponentOption) : (catAxis as echarts.XAXisComponentOption),
      yAxis: horizontal
        ? ({ ...catAxis, inverse: true } as echarts.YAXisComponentOption)
        : (valAxis as echarts.YAXisComponentOption),
      series: series.map((s, idx) => {
        const baseColor = s.color || p.series[idx % p.series.length];
        return {
          name: s.name,
          type: 'bar',
          stack: stacked ? s.stack || 'stack' : undefined,
          barMaxWidth: horizontal ? 18 : 28,
          itemStyle: {
            borderRadius: stacked ? [0, 0, 0, 0] : horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0],
            color: (params: { dataIndex: number; value: unknown }) => {
              if (colorByPoint && colorByPoint[params.dataIndex]) return colorByPoint[params.dataIndex];
              if (diverging) {
                const v = Number(params.value ?? 0);
                return v >= 0 ? p.green : p.red;
              }
              return baseColor;
            },
          },
          data: s.data,
        };
      }),
    };
  }, [categories, series, currency, unit, horizontal, stacked, diverging, colorByPoint, isDark]);

  return <EChartCard {...cardProps} isDark={isDark} option={option} />;
};

// 4. FinancialWaterfallChart (Cash Flow Bridge / Variance Bridge / Stress Impact)
export interface WaterfallStep {
  label: string;
  value: number;
  isTotal?: boolean;
}

export const FinancialWaterfallChart: React.FC<
  CardShellProps & {
    steps: WaterfallStep[];
    currency?: string;
    unit?: string;
  }
> = ({ steps, currency, unit, isDark, ...cardProps }) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    if (!steps.length) return null;
    const p = getChartPalette(isDark);
    const axis = buildAxisStyle(p);

    const helpers: number[] = [];
    const positives: Array<number | string> = [];
    const negatives: Array<number | string> = [];
    const totals: Array<number | string> = [];
    let running = 0;

    for (const st of steps) {
      if (st.isTotal) {
        const val = st.value;
        helpers.push(val >= 0 ? 0 : val);
        totals.push(Math.abs(val));
        positives.push('-');
        negatives.push('-');
        running = val;
      } else if (st.value >= 0) {
        helpers.push(running);
        positives.push(st.value);
        negatives.push('-');
        totals.push('-');
        running += st.value;
      } else {
        running += st.value;
        helpers.push(running);
        negatives.push(Math.abs(st.value));
        positives.push('-');
        totals.push('-');
      }
    }

    return {
      backgroundColor: 'transparent',
      tooltip: {
        ...buildTooltipBase(p),
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (params: unknown) => {
          const arr = (Array.isArray(params) ? params : [params]) as Array<Record<string, unknown>>;
          const idx = Number(arr[0]?.dataIndex ?? 0);
          const step = steps[idx];
          if (!step) return '';
          const typeTxt = step.isTotal ? 'Total / Saldo' : step.value >= 0 ? 'Penambahan (+)' : 'Pengurangan (-)';
          const clr = step.isTotal ? p.blue : step.value >= 0 ? p.green : p.red;
          return `<div>
            <div style="font-weight:600;margin-bottom:4px;">${escapeHtml(step.label)}</div>
            <div style="font-size:11px;opacity:0.75;">${escapeHtml(typeTxt)}</div>
            <div style="margin-top:4px;font-family:'JetBrains Mono',monospace;font-weight:700;color:${clr};">
              ${escapeHtml(formatExactTooltipValue(step.value, currency, unit))}
            </div>
          </div>`;
        },
      },
      legend: {
        ...buildLegendStyle(p),
        data: ['Total', 'Positif', 'Negatif'],
      },
      grid: { top: 18, left: 12, right: 14, bottom: 36, containLabel: true },
      xAxis: {
        type: 'category',
        data: steps.map((s) => s.label),
        axisLine: axis.axisLine,
        axisTick: axis.axisTick,
        axisLabel: { ...axis.axisLabel, overflow: 'truncate', width: 88 },
      },
      yAxis: {
        type: 'value',
        axisLabel: {
          ...axis.axisLabel,
          formatter: (v: number) => formatCompactNumber(v, currency, unit),
        },
        splitLine: axis.splitLine,
      },
      series: [
        {
          name: 'Base',
          type: 'bar',
          stack: 'wf',
          silent: true,
          itemStyle: { borderColor: 'transparent', color: 'transparent' },
          data: helpers,
        },
        {
          name: 'Total',
          type: 'bar',
          stack: 'wf',
          barMaxWidth: 34,
          itemStyle: { color: p.blue, borderRadius: [4, 4, 0, 0] },
          data: totals,
        },
        {
          name: 'Positif',
          type: 'bar',
          stack: 'wf',
          barMaxWidth: 34,
          itemStyle: { color: p.green, borderRadius: [4, 4, 0, 0] },
          data: positives,
        },
        {
          name: 'Negatif',
          type: 'bar',
          stack: 'wf',
          barMaxWidth: 34,
          itemStyle: { color: p.red, borderRadius: [4, 4, 0, 0] },
          data: negatives,
        },
      ],
    };
  }, [steps, currency, unit, isDark]);

  return <EChartCard {...cardProps} isDark={isDark} option={option} />;
};

// 5. FinancialDonutChart (max readable slices, center total KPI)
export const FinancialDonutChart: React.FC<
  CardShellProps & {
    items: Array<{ name: string; value: number; color?: string }>;
    currency?: string;
    unit?: string;
    centerLabel?: string;
  }
> = ({ items, currency, unit, centerLabel, isDark, ...cardProps }) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    const valid = items.filter((i) => Number.isFinite(i.value) && i.value > 0);
    if (!valid.length) return null;
    const p = getChartPalette(isDark);
    const total = valid.reduce((acc, i) => acc + i.value, 0);

    return {
      backgroundColor: 'transparent',
      tooltip: {
        ...buildTooltipBase(p),
        trigger: 'item',
        formatter: (param: unknown) => {
          const it = param as Record<string, unknown>;
          const val = Number(it.value ?? 0);
          const pct = total > 0 ? ((val / total) * 100).toFixed(1) : '0.0';
          return `<div>
            <div style="font-weight:600;">${escapeHtml(it.name)}</div>
            <div style="margin-top:4px;font-family:'JetBrains Mono',monospace;font-weight:600;">
              ${escapeHtml(formatExactTooltipValue(val, currency, unit))}
            </div>
            <div style="font-size:11px;opacity:0.75;margin-top:2px;">Porsi: ${escapeHtml(pct)}%</div>
          </div>`;
        },
      },
      legend: buildLegendStyle(p),
      title: {
        text: formatCompactNumber(total, currency, unit),
        subtext: centerLabel || 'Total',
        left: 'center',
        top: '39%',
        textStyle: {
          color: p.textPrimary,
          fontFamily: p.fontMono,
          fontSize: 15,
          fontWeight: 700,
        },
        subtextStyle: {
          color: p.textMuted,
          fontFamily: p.fontSans,
          fontSize: 10.5,
        },
        itemGap: 3,
      },
      series: [
        {
          type: 'pie',
          radius: ['54%', '76%'],
          center: ['50%', '44%'],
          padAngle: 2,
          itemStyle: {
            borderRadius: 5,
            borderColor: p.bgCard,
            borderWidth: 2,
          },
          label: { show: false },
          emphasis: {
            scale: true,
            scaleSize: 5,
          },
          data: valid.map((it, idx) => ({
            name: it.name,
            value: it.value,
            itemStyle: { color: it.color || p.series[idx % p.series.length] },
          })),
        },
      ],
    };
  }, [items, currency, unit, centerLabel, isDark]);

  return <EChartCard {...cardProps} isDark={isDark} option={option} />;
};

// 6. FinancialRadarChart (Financial health / Scenario multi-dimension comparison)
export const FinancialRadarChart: React.FC<
  CardShellProps & {
    indicators: Array<{ name: string; max: number }>;
    series: Array<{ name: string; values: number[]; color?: string }>;
    unit?: string;
  }
> = ({ indicators, series, unit, isDark, ...cardProps }) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    if (indicators.length < 3 || !series.length) return null;
    const p = getChartPalette(isDark);
    return {
      backgroundColor: 'transparent',
      tooltip: {
        ...buildTooltipBase(p),
        trigger: 'item',
        formatter: (param: unknown) => {
          const it = param as { name?: string; value?: number[] };
          const vals = Array.isArray(it.value) ? it.value : [];
          return `<div>
            <div style="font-weight:600;margin-bottom:4px;">${escapeHtml(it.name)}</div>
            ${indicators
              .map(
                (ind, i) => `<div style="display:flex;justify-content:space-between;gap:14px;font-size:11px;margin-top:2px;">
                  <span style="opacity:0.8;">${escapeHtml(ind.name)}</span>
                  <strong style="font-family:'JetBrains Mono',monospace;">${escapeHtml(
                    formatExactTooltipValue(vals[i] ?? 0, undefined, unit)
                  )}</strong>
                </div>`
              )
              .join('')}
          </div>`;
        },
      },
      legend: buildLegendStyle(p),
      radar: {
        radius: '64%',
        center: ['50%', '46%'],
        indicator: indicators.map((i) => ({ name: i.name, max: Math.max(i.max, 1) })),
        axisName: { color: p.textSecondary, fontSize: 10.5, fontFamily: p.fontSans },
        splitArea: { areaStyle: { color: [isDark ? 'rgba(255,255,255,0.02)' : 'rgba(15,23,42,0.02)', 'transparent'] } },
        splitLine: { lineStyle: { color: p.border } },
        axisLine: { lineStyle: { color: p.border } },
      },
      series: [
        {
          type: 'radar',
          data: series.map((s, idx) => {
            const c = s.color || p.series[idx % p.series.length];
            return {
              name: s.name,
              value: s.values,
              lineStyle: { color: c, width: 2 },
              itemStyle: { color: c },
              areaStyle: { color: `${c}28` },
            };
          }),
        },
      ],
    };
  }, [indicators, series, unit, isDark]);

  return <EChartCard {...cardProps} isDark={isDark} option={option} />;
};

// 7. FinancialHeatmap (Concentration / Sensitivity Matrix / Risk Severity / Ratio Matrix)
export const FinancialHeatmap: React.FC<
  CardShellProps & {
    xLabels: string[];
    yLabels: string[];
    data: Array<[number, number, number]>;
    currency?: string;
    unit?: string;
    colorScale?: 'sequential' | 'diverging' | 'risk';
  }
> = ({ xLabels, yLabels, data, currency, unit, colorScale = 'sequential', isDark, ...cardProps }) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    if (!xLabels.length || !yLabels.length || !data.length) return null;
    const p = getChartPalette(isDark);
    const axis = buildAxisStyle(p);
    const vals = data.map((d) => d[2]);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const colors =
      colorScale === 'risk'
        ? [p.green, p.yellow, p.orange, p.red]
        : colorScale === 'diverging'
        ? [p.red, isDark ? '#1B2633' : '#E2E8F0', p.green]
        : isDark
        ? ['#152536', '#1E4E6E', '#28C7D9']
        : ['#E0F2FE', '#38BDF8', '#0284C7'];

    return {
      backgroundColor: 'transparent',
      tooltip: {
        ...buildTooltipBase(p),
        position: 'top',
        formatter: (param: unknown) => {
          const it = param as { value?: [number, number, number] };
          if (!it.value) return '';
          const [xi, yi, val] = it.value;
          return `<div>
            <div style="font-weight:600;">${escapeHtml(yLabels[yi] ?? '')} × ${escapeHtml(xLabels[xi] ?? '')}</div>
            <div style="margin-top:4px;font-family:'JetBrains Mono',monospace;font-weight:700;">
              ${escapeHtml(formatExactTooltipValue(val, currency, unit))}
            </div>
          </div>`;
        },
      },
      grid: { top: 12, left: 12, right: 16, bottom: 48, containLabel: true },
      xAxis: {
        type: 'category',
        data: xLabels,
        axisLine: axis.axisLine,
        axisTick: axis.axisTick,
        axisLabel: { ...axis.axisLabel, overflow: 'truncate', width: 84 },
        splitArea: { show: false },
      },
      yAxis: {
        type: 'category',
        data: yLabels,
        axisLine: axis.axisLine,
        axisTick: axis.axisTick,
        axisLabel: { ...axis.axisLabel, overflow: 'truncate', width: 112 },
        splitArea: { show: false },
      },
      visualMap: {
        min: min === max ? 0 : min,
        max: max === min ? max + 1 : max,
        calculable: false,
        orient: 'horizontal',
        left: 'center',
        bottom: 0,
        itemWidth: 10,
        itemHeight: 110,
        textStyle: { color: p.textMuted, fontSize: 10, fontFamily: p.fontMono },
        inRange: { color: colors },
        formatter: (v: unknown) => formatCompactNumber(Number(v), currency, unit),
      },
      series: [
        {
          type: 'heatmap',
          data,
          label: {
            show: xLabels.length * yLabels.length <= 36,
            color: p.textPrimary,
            fontSize: 10,
            fontFamily: p.fontMono,
            formatter: (param: unknown) => {
              const v = (param as { value?: [number, number, number] }).value?.[2] ?? 0;
              return formatCompactNumber(v, currency, unit);
            },
          },
          itemStyle: {
            borderColor: p.bgCard,
            borderWidth: 2,
            borderRadius: 4,
          },
        },
      ],
    };
  }, [xLabels, yLabels, data, currency, unit, colorScale, isDark]);

  return <EChartCard {...cardProps} isDark={isDark} option={option} />;
};

// 8. FinancialTreemap (Entity / Bank / Cost / Customer / Vendor / Commodity Exposure)
export const FinancialTreemap: React.FC<
  CardShellProps & {
    items: Array<{ name: string; value: number; subtitle?: string }>;
    currency?: string;
    unit?: string;
  }
> = ({ items, currency, unit, isDark, ...cardProps }) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    const valid = items.filter((i) => Number.isFinite(i.value) && i.value > 0);
    if (!valid.length) return null;
    const p = getChartPalette(isDark);
    const total = valid.reduce((acc, i) => acc + i.value, 0);

    return {
      backgroundColor: 'transparent',
      tooltip: {
        ...buildTooltipBase(p),
        formatter: (param: unknown) => {
          const it = param as { name?: string; value?: number };
          const val = Number(it.value ?? 0);
          const pct = total > 0 ? ((val / total) * 100).toFixed(1) : '0.0';
          return `<div>
            <div style="font-weight:600;">${escapeHtml(it.name)}</div>
            <div style="margin-top:4px;font-family:'JetBrains Mono',monospace;font-weight:700;">
              ${escapeHtml(formatExactTooltipValue(val, currency, unit))}
            </div>
            <div style="font-size:11px;opacity:0.75;">Porsi: ${escapeHtml(pct)}%</div>
          </div>`;
        },
      },
      series: [
        {
          type: 'treemap',
          roam: false,
          nodeClick: false,
          breadcrumb: { show: false },
          width: '100%',
          height: '96%',
          top: 4,
          itemStyle: {
            borderColor: p.bgCard,
            borderWidth: 2,
            gapWidth: 2,
            borderRadius: 6,
          },
          label: {
            show: true,
            color: '#F4F7FB',
            fontFamily: p.fontSans,
            fontSize: 11,
            fontWeight: 600,
            formatter: (param: unknown) => {
              const it = param as { name?: string; value?: number };
              const val = Number(it.value ?? 0);
              const pct = total > 0 ? ((val / total) * 100).toFixed(0) : '0';
              return `${it.name}\n${formatCompactNumber(val, currency, unit)} (${pct}%)`;
            },
          },
          data: valid.map((it, idx) => ({
            name: it.name,
            value: it.value,
            itemStyle: {
              color: p.series[idx % p.series.length],
              opacity: isDark ? 0.88 : 0.92,
            },
          })),
        },
      ],
    };
  }, [items, currency, unit, isDark]);

  return <EChartCard {...cardProps} isDark={isDark} option={option} />;
};

// 9. FinancialSankey (Strict flow diagram — renders only with valid non-cyclic positive links)
export const FinancialSankey: React.FC<
  CardShellProps & {
    nodes: Array<{ name: string }>;
    links: Array<{ source: string; target: string; value: number }>;
    currency?: string;
    unit?: string;
  }
> = ({ nodes, links, currency, unit, isDark, ...cardProps }) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    const validLinks = links.filter((l) => l.source && l.target && l.source !== l.target && l.value > 0);
    if (!nodes.length || !validLinks.length) return null;
    const p = getChartPalette(isDark);
    const nodeNames = new Set<string>();
    for (const l of validLinks) {
      nodeNames.add(l.source);
      nodeNames.add(l.target);
    }

    return {
      backgroundColor: 'transparent',
      tooltip: {
        ...buildTooltipBase(p),
        trigger: 'item',
        formatter: (param: unknown) => {
          const it = param as { dataType?: string; data?: { source?: string; target?: string; value?: number; name?: string }; value?: number };
          if (it.dataType === 'edge' && it.data) {
            return `<div>
              <div style="font-weight:600;">${escapeHtml(it.data.source)} → ${escapeHtml(it.data.target)}</div>
              <div style="margin-top:4px;font-family:'JetBrains Mono',monospace;font-weight:700;">
                ${escapeHtml(formatExactTooltipValue(Number(it.data.value ?? 0), currency, unit))}
              </div>
            </div>`;
          }
          return `<div>
            <div style="font-weight:600;">${escapeHtml(it.data?.name ?? '')}</div>
            <div style="margin-top:4px;font-family:'JetBrains Mono',monospace;">
              ${escapeHtml(formatExactTooltipValue(Number(it.value ?? 0), currency, unit))}
            </div>
          </div>`;
        },
      },
      series: [
        {
          type: 'sankey',
          left: 10,
          right: 120,
          top: 10,
          bottom: 10,
          emphasis: { focus: 'adjacency' },
          nodeGap: 10,
          nodeWidth: 14,
          label: {
            color: p.textSecondary,
            fontSize: 10.5,
            fontFamily: p.fontSans,
          },
          lineStyle: { color: 'gradient', curveness: 0.45, opacity: 0.42 },
          data: Array.from(nodeNames).map((name, idx) => ({
            name,
            itemStyle: {
              color: name.startsWith('Masuk:')
                ? p.green
                : name.startsWith('Keluar:')
                ? p.orange
                : p.series[idx % p.series.length],
              borderWidth: 0,
            },
          })),
          links: validLinks,
        },
      ],
    };
  }, [nodes, links, currency, unit, isDark]);

  return <EChartCard {...cardProps} isDark={isDark} option={option} />;
};

// 10. FinancialGauge (Budget Utilization, DSCR, Health Score, Risk Index)
export const FinancialGauge: React.FC<
  CardShellProps & {
    value: number | null;
    min?: number;
    max?: number;
    unit?: string;
    label?: string;
    zones?: Array<[number, string]>;
  }
> = ({ value, min = 0, max = 100, unit = '%', label = '', zones, isDark, ...cardProps }) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    if (value === null || !Number.isFinite(value)) return null;
    const p = getChartPalette(isDark);
    const defaultZones: Array<[number, string]> = zones || [
      [0.65, p.green],
      [0.85, p.yellow],
      [1, p.red],
    ];
    return {
      backgroundColor: 'transparent',
      series: [
        {
          type: 'gauge',
          startAngle: 205,
          endAngle: -25,
          min,
          max,
          center: ['50%', '58%'],
          radius: '92%',
          axisLine: {
            roundCap: true,
            lineStyle: {
              width: 14,
              color: defaultZones,
            },
          },
          pointer: {
            length: '58%',
            width: 4,
            itemStyle: { color: p.textPrimary },
          },
          axisTick: { show: false },
          splitLine: { length: 8, lineStyle: { color: p.border, width: 1.5 } },
          axisLabel: {
            distance: 18,
            color: p.textMuted,
            fontSize: 9.5,
            fontFamily: p.fontMono,
          },
          title: {
            offsetCenter: [0, '32%'],
            color: p.textSecondary,
            fontSize: 11,
            fontFamily: p.fontSans,
          },
          detail: {
            valueAnimation: true,
            offsetCenter: [0, '10%'],
            fontSize: 22,
            fontWeight: 700,
            fontFamily: p.fontMono,
            color: p.textPrimary,
            formatter: (v: number) => `${v.toFixed(unit === 'x' ? 2 : 1)}${unit}`,
          },
          data: [{ value: Math.min(max, Math.max(min, value)), name: label }],
        },
      ],
    };
  }, [value, min, max, unit, label, zones, isDark]);

  return <EChartCard {...cardProps} isDark={isDark} option={option} />;
};

// 11. FinancialBulletChart (Budget vs Actual with Target Marker)
export interface BulletRow {
  label: string;
  actual: number;
  target: number;
  favorable?: boolean;
}

export const FinancialBulletChart: React.FC<
  CardShellProps & {
    rows: BulletRow[];
    currency?: string;
    unit?: string;
  }
> = ({ rows, currency, unit, isDark, ...cardProps }) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    if (!rows.length) return null;
    const p = getChartPalette(isDark);
    const axis = buildAxisStyle(p);

    return {
      backgroundColor: 'transparent',
      tooltip: {
        ...buildTooltipBase(p),
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (params: unknown) => {
          const list = (Array.isArray(params) ? params : [params]) as Array<Record<string, unknown>>;
          const idx = Number(list[0]?.dataIndex ?? 0);
          const r = rows[idx];
          if (!r) return '';
          const pct = r.target > 0 ? ((r.actual / r.target) * 100).toFixed(1) : '0.0';
          return `<div>
            <div style="font-weight:600;margin-bottom:4px;">${escapeHtml(r.label)}</div>
            <div style="font-size:11px;">Aktual: <strong style="font-family:'JetBrains Mono',monospace;">${escapeHtml(formatExactTooltipValue(r.actual, currency, unit))}</strong></div>
            <div style="font-size:11px;">Anggaran / Target: <strong style="font-family:'JetBrains Mono',monospace;">${escapeHtml(formatExactTooltipValue(r.target, currency, unit))}</strong></div>
            <div style="font-size:11px;margin-top:2px;color:${r.favorable === false ? p.red : p.green};">Realisasi: ${escapeHtml(pct)}%</div>
          </div>`;
        },
      },
      legend: { ...buildLegendStyle(p), data: ['Target / Anggaran', 'Realisasi Aktual'] },
      grid: { top: 14, left: 12, right: 20, bottom: 34, containLabel: true },
      xAxis: {
        type: 'value',
        axisLabel: { ...axis.axisLabel, formatter: (v: number) => formatCompactNumber(v, currency, unit) },
        splitLine: axis.splitLine,
      },
      yAxis: {
        type: 'category',
        inverse: true,
        data: rows.map((r) => r.label),
        axisLine: axis.axisLine,
        axisTick: axis.axisTick,
        axisLabel: { ...axis.axisLabel, width: 126, overflow: 'truncate' },
      },
      series: [
        {
          name: 'Target / Anggaran',
          type: 'bar',
          barWidth: 20,
          barGap: '-75%',
          z: 1,
          itemStyle: {
            color: isDark ? 'rgba(117,131,151,0.28)' : 'rgba(148,163,184,0.32)',
            borderRadius: [0, 4, 4, 0],
          },
          data: rows.map((r) => r.target),
        },
        {
          name: 'Realisasi Aktual',
          type: 'bar',
          barWidth: 10,
          z: 3,
          itemStyle: {
            borderRadius: [0, 3, 3, 0],
            color: (params: { dataIndex: number }) => {
              const r = rows[params.dataIndex];
              if (r?.favorable === false) return p.red;
              if (r?.favorable === true) return p.green;
              return p.cyan;
            },
          },
          data: rows.map((r) => r.actual),
        },
      ],
    };
  }, [rows, currency, unit, isDark]);

  return <EChartCard {...cardProps} isDark={isDark} option={option} />;
};

// 12. FinancialScatterChart (Scatter / Bubble Risk-Exposure Correlation)
export interface ScatterPoint {
  name: string;
  x: number;
  y: number;
  size?: number;
  group?: string;
}

export const FinancialScatterChart: React.FC<
  CardShellProps & {
    points: ScatterPoint[];
    xLabel: string;
    yLabel: string;
    xCurrency?: string;
    yCurrency?: string;
    xUnit?: string;
    yUnit?: string;
  }
> = ({ points, xLabel, yLabel, xCurrency, yCurrency, xUnit, yUnit, isDark, ...cardProps }) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    if (!points.length) return null;
    const p = getChartPalette(isDark);
    const axis = buildAxisStyle(p);
    const maxSize = Math.max(...points.map((pt) => Math.abs(pt.size ?? 1)), 1);

    return {
      backgroundColor: 'transparent',
      tooltip: {
        ...buildTooltipBase(p),
        trigger: 'item',
        formatter: (param: unknown) => {
          const d = (param as { data?: { name: string; value: [number, number, number]; group?: string } }).data;
          if (!d) return '';
          return `<div>
            <div style="font-weight:600;">${escapeHtml(d.name)}</div>
            ${d.group ? `<div style="font-size:10.5px;opacity:0.7;">${escapeHtml(d.group)}</div>` : ''}
            <div style="font-size:11px;margin-top:4px;">${escapeHtml(xLabel)}: <strong style="font-family:'JetBrains Mono',monospace;">${escapeHtml(formatExactTooltipValue(d.value[0], xCurrency, xUnit))}</strong></div>
            <div style="font-size:11px;">${escapeHtml(yLabel)}: <strong style="font-family:'JetBrains Mono',monospace;">${escapeHtml(formatExactTooltipValue(d.value[1], yCurrency, yUnit))}</strong></div>
          </div>`;
        },
      },
      grid: { top: 20, left: 16, right: 20, bottom: 32, containLabel: true },
      xAxis: {
        type: 'value',
        name: xLabel,
        nameLocation: 'middle',
        nameGap: 22,
        nameTextStyle: { color: p.textMuted, fontSize: 10 },
        axisLabel: { ...axis.axisLabel, formatter: (v: number) => formatCompactNumber(v, xCurrency, xUnit) },
        splitLine: axis.splitLine,
      },
      yAxis: {
        type: 'value',
        name: yLabel,
        nameTextStyle: { color: p.textMuted, fontSize: 10 },
        axisLabel: { ...axis.axisLabel, formatter: (v: number) => formatCompactNumber(v, yCurrency, yUnit) },
        splitLine: axis.splitLine,
      },
      series: [
        {
          type: 'scatter',
          symbolSize: (val: number[]) => 12 + (Math.abs(val[2] ?? 1) / maxSize) * 28,
          data: points.map((pt, idx) => ({
            name: pt.name,
            group: pt.group,
            value: [pt.x, pt.y, pt.size ?? 1] as [number, number, number],
            itemStyle: {
              color: p.series[idx % p.series.length],
              opacity: 0.85,
              borderColor: p.bgCard,
              borderWidth: 1.5,
            },
          })),
        },
      ],
    };
  }, [points, xLabel, yLabel, xCurrency, yCurrency, xUnit, yUnit, isDark]);

  return <EChartCard {...cardProps} isDark={isDark} option={option} />;
};

// 13. FinancialTimeline (Debt Maturity, Contract Maturity, News Impact Timeline)
export interface TimelineItem {
  label: string;
  date: string;
  value: number;
  category?: string;
  color?: string;
}

export const FinancialTimeline: React.FC<
  CardShellProps & {
    items: TimelineItem[];
    currency?: string;
    unit?: string;
  }
> = ({ items, currency, unit, isDark, ...cardProps }) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    if (!items.length) return null;
    const p = getChartPalette(isDark);
    const axis = buildAxisStyle(p);
    const sorted = [...items].sort((a, b) => a.date.localeCompare(b.date));

    return {
      backgroundColor: 'transparent',
      tooltip: {
        ...buildTooltipBase(p),
        trigger: 'item',
        formatter: (param: unknown) => {
          const idx = (param as { dataIndex?: number }).dataIndex ?? 0;
          const it = sorted[idx];
          if (!it) return '';
          return `<div>
            <div style="font-weight:600;">${escapeHtml(it.label)}</div>
            <div style="font-size:11px;opacity:0.75;">Tanggal: ${escapeHtml(it.date)}${it.category ? ` · ${escapeHtml(it.category)}` : ''}</div>
            <div style="margin-top:4px;font-family:'JetBrains Mono',monospace;font-weight:700;">
              ${escapeHtml(formatExactTooltipValue(it.value, currency, unit))}
            </div>
          </div>`;
        },
      },
      grid: { top: 18, left: 14, right: 20, bottom: 26, containLabel: true },
      xAxis: {
        type: 'category',
        data: sorted.map((i) => i.date),
        axisLine: axis.axisLine,
        axisTick: axis.axisTick,
        axisLabel: { ...axis.axisLabel, hideOverlap: true },
      },
      yAxis: {
        type: 'value',
        axisLabel: { ...axis.axisLabel, formatter: (v: number) => formatCompactNumber(v, currency, unit) },
        splitLine: axis.splitLine,
      },
      series: [
        {
          type: 'bar',
          barMaxWidth: 22,
          data: sorted.map((it, idx) => ({
            value: it.value,
            name: it.label,
            itemStyle: {
              color: it.color || p.series[idx % p.series.length],
              borderRadius: [4, 4, 0, 0],
            },
          })),
        },
      ],
    };
  }, [items, currency, unit, isDark]);

  return <EChartCard {...cardProps} isDark={isDark} option={option} />;
};

// 14. FinancialCalendarHeatmap (Daily Payment & Outflow Schedule)
export const FinancialCalendarHeatmap: React.FC<
  CardShellProps & {
    entries: Array<{ date: string; value: number }>;
    currency?: string;
    unit?: string;
  }
> = ({ entries, currency, unit, isDark, ...cardProps }) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    const valid = entries.filter((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.date));
    if (!valid.length) return null;
    const p = getChartPalette(isDark);
    const sorted = [...valid].sort((a, b) => a.date.localeCompare(b.date));
    const minDate = sorted[0].date;
    const maxDate = sorted[sorted.length - 1].date;
    const maxVal = Math.max(...sorted.map((e) => Math.abs(e.value)), 1);

    return {
      backgroundColor: 'transparent',
      tooltip: {
        ...buildTooltipBase(p),
        formatter: (param: unknown) => {
          const val = (param as { value?: [string, number] }).value;
          if (!val) return '';
          return `<div>
            <div style="font-weight:600;">${escapeHtml(val[0])}</div>
            <div style="margin-top:4px;font-family:'JetBrains Mono',monospace;font-weight:700;">
              ${escapeHtml(formatExactTooltipValue(val[1], currency, unit))}
            </div>
          </div>`;
        },
      },
      visualMap: {
        min: 0,
        max: maxVal,
        orient: 'horizontal',
        left: 'center',
        bottom: 4,
        itemWidth: 10,
        itemHeight: 110,
        textStyle: { color: p.textMuted, fontSize: 10, fontFamily: p.fontMono },
        inRange: {
          color: isDark ? ['#15212E', '#1F5C73', '#28C7D9', '#F4C95D'] : ['#E2E8F0', '#BAE6FD', '#0891B2', '#D97706'],
        },
        formatter: (v: unknown) => formatCompactNumber(Number(v), currency, unit),
      },
      calendar: {
        top: 32,
        left: 34,
        right: 16,
        bottom: 44,
        range: [minDate, maxDate],
        cellSize: ['auto', 20],
        splitLine: { lineStyle: { color: p.border, width: 1 } },
        itemStyle: {
          color: isDark ? '#111821' : '#F8FAFC',
          borderColor: p.bgCard,
          borderWidth: 2,
        },
        yearLabel: { show: false },
        monthLabel: { color: p.textSecondary, fontSize: 10.5 },
        dayLabel: { color: p.textMuted, fontSize: 9.5, nameMap: ['M', 'S', 'S', 'R', 'K', 'J', 'S'] },
      },
      series: [
        {
          type: 'heatmap',
          coordinateSystem: 'calendar',
          data: sorted.map((e) => [e.date, Math.abs(e.value)]),
        },
      ],
    };
  }, [entries, currency, unit, isDark]);

  return <EChartCard {...cardProps} isDark={isDark} option={option} />;
};

// 15. FinancialTornadoChart (Sensitivity upside vs downside bar chart)
export interface TornadoItem {
  label: string;
  downside: number;
  upside: number;
}

export const FinancialTornadoChart: React.FC<
  CardShellProps & {
    items: TornadoItem[];
    currency?: string;
    unit?: string;
  }
> = ({ items, currency, unit, isDark, ...cardProps }) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    if (!items.length) return null;
    const p = getChartPalette(isDark);
    const axis = buildAxisStyle(p);
    const sorted = [...items].sort(
      (a, b) => Math.abs(b.upside - b.downside) - Math.abs(a.upside - a.downside)
    );

    return {
      backgroundColor: 'transparent',
      tooltip: {
        ...buildTooltipBase(p),
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (params: unknown) => {
          const arr = (Array.isArray(params) ? params : [params]) as Array<Record<string, unknown>>;
          const idx = Number(arr[0]?.dataIndex ?? 0);
          const it = sorted[idx];
          if (!it) return '';
          return `<div>
            <div style="font-weight:600;margin-bottom:4px;">${escapeHtml(it.label)}</div>
            <div style="font-size:11px;color:${p.red};">Dampak Negatif (Shock): <strong style="font-family:'JetBrains Mono',monospace;">${escapeHtml(formatExactTooltipValue(it.downside, currency, unit))}</strong></div>
            <div style="font-size:11px;color:${p.green};">Dampak Positif (Upside): <strong style="font-family:'JetBrains Mono',monospace;">${escapeHtml(formatExactTooltipValue(it.upside, currency, unit))}</strong></div>
          </div>`;
        },
      },
      legend: { ...buildLegendStyle(p), data: ['Dampak Negatif', 'Dampak Positif'] },
      grid: { top: 14, left: 12, right: 20, bottom: 34, containLabel: true },
      xAxis: {
        type: 'value',
        axisLabel: { ...axis.axisLabel, formatter: (v: number) => formatCompactNumber(v, currency, unit) },
        splitLine: axis.splitLine,
      },
      yAxis: {
        type: 'category',
        inverse: true,
        data: sorted.map((i) => i.label),
        axisLine: axis.axisLine,
        axisTick: axis.axisTick,
        axisLabel: { ...axis.axisLabel, width: 136, overflow: 'truncate' },
      },
      series: [
        {
          name: 'Dampak Negatif',
          type: 'bar',
          stack: 'tornado',
          barMaxWidth: 18,
          itemStyle: { color: p.red, borderRadius: [4, 0, 0, 4] },
          data: sorted.map((i) => (i.downside <= 0 ? i.downside : -Math.abs(i.downside))),
        },
        {
          name: 'Dampak Positif',
          type: 'bar',
          stack: 'tornado',
          barMaxWidth: 18,
          itemStyle: { color: p.green, borderRadius: [0, 4, 4, 0] },
          data: sorted.map((i) => Math.abs(i.upside)),
        },
      ],
    };
  }, [items, currency, unit, isDark]);

  return <EChartCard {...cardProps} isDark={isDark} option={option} />;
};

// 16. FinancialSunburstChart (Hierarchical Budget / Cost Allocation)
export interface SunburstNode {
  name: string;
  value?: number;
  children?: SunburstNode[];
}

export const FinancialSunburstChart: React.FC<
  CardShellProps & {
    data: SunburstNode[];
    currency?: string;
    unit?: string;
  }
> = ({ data, currency, unit, isDark, ...cardProps }) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    if (!data.length) return null;
    const p = getChartPalette(isDark);
    return {
      backgroundColor: 'transparent',
      tooltip: {
        ...buildTooltipBase(p),
        formatter: (param: unknown) => {
          const it = param as { name?: string; value?: number };
          return `<div>
            <div style="font-weight:600;">${escapeHtml(it.name)}</div>
            <div style="margin-top:4px;font-family:'JetBrains Mono',monospace;font-weight:700;">
              ${escapeHtml(formatExactTooltipValue(Number(it.value ?? 0), currency, unit))}
            </div>
          </div>`;
        },
      },
      color: p.series,
      series: [
        {
          type: 'sunburst',
          radius: ['22%', '90%'],
          itemStyle: {
            borderRadius: 4,
            borderColor: p.bgCard,
            borderWidth: 2,
          },
          label: {
            color: '#F4F7FB',
            fontSize: 9.5,
            minAngle: 14,
            overflow: 'truncate',
          },
          data,
        },
      ],
    };
  }, [data, currency, unit, isDark]);

  return <EChartCard {...cardProps} isDark={isDark} option={option} />;
};

// 17. FinancialSparkline (Compact inline KPI card sparkline)
export const FinancialSparkline: React.FC<{
  data: number[];
  color?: string;
  isDark: boolean;
  height?: number;
}> = ({ data, color, isDark, height = 34 }) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    const clean = data.filter((v) => Number.isFinite(v));
    if (clean.length < 2) return null;
    const p = getChartPalette(isDark);
    const stroke = color || p.cyan;
    return {
      animation: false,
      grid: { top: 3, right: 2, bottom: 2, left: 2 },
      xAxis: { type: 'category', show: false, boundaryGap: false, data: clean.map((_, i) => i) },
      yAxis: { type: 'value', show: false, scale: true },
      series: [
        {
          type: 'line',
          data: clean,
          smooth: 0.35,
          showSymbol: false,
          lineStyle: { color: stroke, width: 1.8 },
          areaStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: `${stroke}38` },
              { offset: 1, color: `${stroke}00` },
            ]),
          },
        },
      ],
    };
  }, [data, color, isDark]);

  if (!option) return null;
  return <EChartCanvas option={option} height={height} renderer="canvas" />;
};

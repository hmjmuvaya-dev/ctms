import React, { useMemo } from 'react';
import type * as echarts from 'echarts';
import { EChartCard } from './EChartCard';
import { getChartPalette } from '../../lib/charts/chartTheme';

interface BaseChartProps {
  title: string;
  subtitle?: string;
  isDark: boolean;
  height?: number;
  sourceLabel?: string;
  dataTag?: 'Data Aktual' | 'Data Pasar' | 'Proyeksi' | 'Simulasi' | 'Interpretasi AI';
  formula?: string;
  className?: string;
}

// 19. Funnel Chart (Approval / Collection Pipeline)
export const FinancialFunnelChart: React.FC<
  BaseChartProps & { data: Array<{ name: string; value: number }> }
> = ({ title, subtitle, isDark, height = 300, sourceLabel, dataTag, formula, className, data }) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    if (!data.length) return null;
    const p = getChartPalette(isDark);
    return {
      color: p.series,
      tooltip: {
        trigger: 'item',
        backgroundColor: p.tooltipBg,
        borderColor: p.tooltipBorder,
        textStyle: { color: p.tooltipText, fontFamily: p.fontSans, fontSize: 12 },
      },
      legend: { bottom: 0, textStyle: { color: p.textSecondary, fontSize: 11 } },
      series: [
        {
          name: title,
          type: 'funnel',
          left: '10%',
          top: 16,
          bottom: 40,
          width: '80%',
          minSize: '18%',
          maxSize: '100%',
          sort: 'descending',
          gap: 3,
          label: { show: true, position: 'inside', color: '#ffffff', fontSize: 11, fontFamily: p.fontMono },
          itemStyle: { borderColor: p.bgCard, borderWidth: 1 },
          data,
        },
      ],
    };
  }, [data, isDark, title]);

  return (
    <EChartCard
      title={title}
      subtitle={subtitle}
      option={option}
      isDark={isDark}
      height={height}
      sourceLabel={sourceLabel}
      dataTag={dataTag}
      formula={formula}
      className={className}
    />
  );
};

// 22. Candlestick Chart (FX & Commodity OHLC)
export const FinancialCandlestickChart: React.FC<
  BaseChartProps & {
    dates: string[];
    values: Array<[number, number, number, number]>; // [open, close, low, high]
  }
> = ({ title, subtitle, isDark, height = 300, sourceLabel, dataTag, formula, className, dates, values }) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    if (!dates.length || !values.length) return null;
    const p = getChartPalette(isDark);
    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'cross' },
        backgroundColor: p.tooltipBg,
        borderColor: p.tooltipBorder,
        textStyle: { color: p.tooltipText, fontSize: 12 },
      },
      grid: { left: 56, right: 20, top: 20, bottom: 32 },
      xAxis: {
        type: 'category',
        data: dates,
        axisLine: { lineStyle: { color: p.border } },
        axisLabel: { color: p.textSecondary, fontSize: 11 },
      },
      yAxis: {
        scale: true,
        splitLine: { lineStyle: { color: p.gridLine } },
        axisLabel: { color: p.textSecondary, fontFamily: p.fontMono, fontSize: 11 },
      },
      series: [
        {
          name: 'OHLC',
          type: 'candlestick',
          data: values,
          itemStyle: {
            color: p.green,
            color0: p.red,
            borderColor: p.green,
            borderColor0: p.red,
          },
        },
      ],
    };
  }, [dates, values, isDark]);

  return (
    <EChartCard
      title={title}
      subtitle={subtitle}
      option={option}
      isDark={isDark}
      height={height}
      sourceLabel={sourceLabel}
      dataTag={dataTag}
      formula={formula}
      className={className}
    />
  );
};

// 23. Box Plot Chart (Distribution of Cash Flows / Variances)
export const FinancialBoxPlotChart: React.FC<
  BaseChartProps & {
    categories: string[];
    boxes: Array<[number, number, number, number, number]>; // [min, Q1, median, Q3, max]
  }
> = ({ title, subtitle, isDark, height = 300, sourceLabel, dataTag, formula, className, categories, boxes }) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    if (!categories.length || !boxes.length) return null;
    const p = getChartPalette(isDark);
    return {
      tooltip: {
        trigger: 'item',
        backgroundColor: p.tooltipBg,
        borderColor: p.tooltipBorder,
        textStyle: { color: p.tooltipText, fontSize: 12 },
      },
      grid: { left: 56, right: 20, top: 20, bottom: 32 },
      xAxis: {
        type: 'category',
        data: categories,
        axisLine: { lineStyle: { color: p.border } },
        axisLabel: { color: p.textSecondary, fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: p.gridLine } },
        axisLabel: { color: p.textSecondary, fontFamily: p.fontMono, fontSize: 11 },
      },
      series: [
        {
          name: 'Distribusi',
          type: 'boxplot',
          data: boxes,
          itemStyle: {
            color: isDark ? 'rgba(67,141,255,0.22)' : 'rgba(13,110,253,0.12)',
            borderColor: p.blue,
            borderWidth: 1.5,
          },
        },
      ],
    };
  }, [categories, boxes, isDark]);

  return (
    <EChartCard
      title={title}
      subtitle={subtitle}
      option={option}
      isDark={isDark}
      height={height}
      sourceLabel={sourceLabel}
      dataTag={dataTag}
      formula={formula}
      className={className}
    />
  );
};

// 24. Histogram Chart (Frequency Bins)
export const FinancialHistogramChart: React.FC<
  BaseChartProps & { bins: Array<{ label: string; count: number }> }
> = ({ title, subtitle, isDark, height = 280, sourceLabel, dataTag, formula, className, bins }) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    if (!bins.length) return null;
    const p = getChartPalette(isDark);
    return {
      tooltip: {
        trigger: 'axis',
        backgroundColor: p.tooltipBg,
        borderColor: p.tooltipBorder,
        textStyle: { color: p.tooltipText, fontSize: 12 },
      },
      grid: { left: 48, right: 16, top: 18, bottom: 34 },
      xAxis: {
        type: 'category',
        data: bins.map((b) => b.label),
        axisLine: { lineStyle: { color: p.border } },
        axisLabel: { color: p.textSecondary, fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: p.gridLine } },
        axisLabel: { color: p.textSecondary, fontFamily: p.fontMono, fontSize: 11 },
      },
      series: [
        {
          name: 'Frekuensi',
          type: 'bar',
          barCategoryGap: '4%',
          data: bins.map((b) => b.count),
          itemStyle: { color: p.teal, borderRadius: [2, 2, 0, 0] },
        },
      ],
    };
  }, [bins, isDark]);

  return (
    <EChartCard
      title={title}
      subtitle={subtitle}
      option={option}
      isDark={isDark}
      height={height}
      sourceLabel={sourceLabel}
      dataTag={dataTag}
      formula={formula}
      className={className}
    />
  );
};

// 25. Density Plot (Smooth Kernel Curve)
export const FinancialDensityPlotChart: React.FC<
  BaseChartProps & { points: Array<{ x: string; density: number }> }
> = ({ title, subtitle, isDark, height = 280, sourceLabel, dataTag, formula, className, points }) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    if (!points.length) return null;
    const p = getChartPalette(isDark);
    return {
      tooltip: {
        trigger: 'axis',
        backgroundColor: p.tooltipBg,
        borderColor: p.tooltipBorder,
        textStyle: { color: p.tooltipText, fontSize: 12 },
      },
      grid: { left: 48, right: 16, top: 18, bottom: 32 },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: points.map((pt) => pt.x),
        axisLabel: { color: p.textSecondary, fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: p.gridLine } },
        axisLabel: { color: p.textSecondary, fontFamily: p.fontMono, fontSize: 11 },
      },
      series: [
        {
          name: 'Densitas',
          type: 'line',
          smooth: 0.5,
          showSymbol: false,
          data: points.map((pt) => pt.density),
          lineStyle: { color: p.cyan, width: 2 },
          areaStyle: { color: isDark ? 'rgba(40,199,217,0.18)' : 'rgba(13,110,253,0.12)' },
        },
      ],
    };
  }, [points, isDark]);

  return (
    <EChartCard
      title={title}
      subtitle={subtitle}
      option={option}
      isDark={isDark}
      height={height}
      sourceLabel={sourceLabel}
      dataTag={dataTag}
      formula={formula}
      className={className}
    />
  );
};

// 26. Parallel Coordinates (Multi-Entity / Scenario Comparison)
export const FinancialParallelChart: React.FC<
  BaseChartProps & {
    dimensions: Array<{ name: string; max?: number }>;
    rows: Array<{ name: string; values: number[] }>;
  }
> = ({ title, subtitle, isDark, height = 300, sourceLabel, dataTag, formula, className, dimensions, rows }) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    if (!dimensions.length || !rows.length) return null;
    const p = getChartPalette(isDark);
    return {
      color: p.series,
      legend: { bottom: 0, textStyle: { color: p.textSecondary, fontSize: 11 } },
      parallel: { left: '7%', right: '7%', top: 28, bottom: 44 },
      parallelAxis: dimensions.map((dim, i) => ({
        dim: i,
        name: dim.name,
        max: dim.max,
        nameTextStyle: { color: p.textSecondary, fontSize: 11 },
        axisLine: { lineStyle: { color: p.border } },
        axisLabel: { color: p.textMuted, fontFamily: p.fontMono, fontSize: 10 },
      })),
      series: rows.map((row, idx) => ({
        name: row.name,
        type: 'parallel' as const,
        lineStyle: { width: 2, opacity: 0.82, color: p.series[idx % p.series.length] },
        data: [row.values],
      })),
    };
  }, [dimensions, rows, isDark]);

  return (
    <EChartCard
      title={title}
      subtitle={subtitle}
      option={option}
      isDark={isDark}
      height={height}
      sourceLabel={sourceLabel}
      dataTag={dataTag}
      formula={formula}
      className={className}
    />
  );
};

// 28. Network Graph & 37. Chord (Circular) Diagram — Intercompany & Cash Pooling
export const FinancialNetworkGraphChart: React.FC<
  BaseChartProps & {
    nodes: Array<{ name: string; value?: number; symbolSize?: number }>;
    links: Array<{ source: string; target: string; value?: number; label?: string }>;
    layout?: 'circular' | 'force';
  }
> = ({
  title,
  subtitle,
  isDark,
  height = 320,
  sourceLabel,
  dataTag,
  formula,
  className,
  nodes,
  links,
  layout = 'circular',
}) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    if (!nodes.length) return null;
    const p = getChartPalette(isDark);
    return {
      color: p.series,
      tooltip: {
        backgroundColor: p.tooltipBg,
        borderColor: p.tooltipBorder,
        textStyle: { color: p.tooltipText, fontSize: 12 },
      },
      series: [
        {
          type: 'graph',
          layout,
          roam: true,
          circular: { rotateLabel: false },
          force: { repulsion: 220, edgeLength: 100 },
          label: { show: true, position: 'right', color: p.textPrimary, fontSize: 11 },
          edgeSymbol: ['circle', 'arrow'],
          edgeSymbolSize: [4, 9],
          lineStyle: { color: 'source', curveness: layout === 'circular' ? 0.28 : 0.14, width: 2, opacity: 0.75 },
          data: nodes.map((n, i) => ({
            name: n.name,
            value: n.value ?? 1,
            symbolSize: n.symbolSize ?? Math.max(22, Math.min(46, 20 + i * 3)),
            itemStyle: { color: p.series[i % p.series.length] },
          })),
          links: links.map((l) => ({
            source: l.source,
            target: l.target,
            value: l.value ?? 1,
            label: l.label ? { show: true, formatter: l.label, fontSize: 10, color: p.textSecondary } : undefined,
          })),
        },
      ],
    };
  }, [nodes, links, layout, isDark]);

  return (
    <EChartCard
      title={title}
      subtitle={subtitle}
      option={option}
      isDark={isDark}
      height={height}
      sourceLabel={sourceLabel}
      dataTag={dataTag}
      formula={formula}
      className={className}
    />
  );
};

// 29. Range / Confidence Band Chart
export const FinancialRangeChart: React.FC<
  BaseChartProps & {
    labels: string[];
    lower: number[];
    mid: number[];
    upper: number[];
  }
> = ({ title, subtitle, isDark, height = 290, sourceLabel, dataTag, formula, className, labels, lower, mid, upper }) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    if (!labels.length) return null;
    const p = getChartPalette(isDark);
    const band = upper.map((u, i) => Math.max(0, u - (lower[i] ?? 0)));
    return {
      tooltip: {
        trigger: 'axis',
        backgroundColor: p.tooltipBg,
        borderColor: p.tooltipBorder,
        textStyle: { color: p.tooltipText, fontSize: 12 },
      },
      legend: { bottom: 0, textStyle: { color: p.textSecondary, fontSize: 11 } },
      grid: { left: 56, right: 20, top: 20, bottom: 38 },
      xAxis: { type: 'category', data: labels, axisLabel: { color: p.textSecondary, fontSize: 11 } },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: p.gridLine } },
        axisLabel: { color: p.textSecondary, fontFamily: p.fontMono, fontSize: 11 },
      },
      series: [
        {
          name: 'Batas Bawah',
          type: 'line',
          data: lower,
          stack: 'confidence-band',
          lineStyle: { opacity: 0 },
          symbol: 'none',
          silent: true,
        },
        {
          name: 'Rentang Keyakinan',
          type: 'line',
          data: band,
          stack: 'confidence-band',
          lineStyle: { opacity: 0 },
          areaStyle: { color: isDark ? 'rgba(67,141,255,0.22)' : 'rgba(13,110,253,0.14)' },
          symbol: 'none',
        },
        {
          name: 'Proyeksi Tengah',
          type: 'line',
          data: mid,
          smooth: true,
          lineStyle: { color: p.blue, width: 2.5 },
          itemStyle: { color: p.blue },
        },
      ],
    };
  }, [labels, lower, mid, upper, isDark]);

  return (
    <EChartCard
      title={title}
      subtitle={subtitle}
      option={option}
      isDark={isDark}
      height={height}
      sourceLabel={sourceLabel}
      dataTag={dataTag}
      formula={formula}
      className={className}
    />
  );
};

// 30. Error Bar Chart (Forecast Variance Intervals)
export const FinancialErrorBarChart: React.FC<
  BaseChartProps & {
    categories: string[];
    items: Array<{ value: number; low: number; high: number }>;
  }
> = ({ title, subtitle, isDark, height = 280, sourceLabel, dataTag, formula, className, categories, items }) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    if (!categories.length || !items.length) return null;
    const p = getChartPalette(isDark);
    return {
      tooltip: {
        trigger: 'axis',
        backgroundColor: p.tooltipBg,
        borderColor: p.tooltipBorder,
        textStyle: { color: p.tooltipText, fontSize: 12 },
      },
      grid: { left: 56, right: 16, top: 20, bottom: 32 },
      xAxis: { type: 'category', data: categories, axisLabel: { color: p.textSecondary, fontSize: 11 } },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: p.gridLine } },
        axisLabel: { color: p.textSecondary, fontFamily: p.fontMono, fontSize: 11 },
      },
      series: [
        {
          name: 'Nilai Aktual / Tengah',
          type: 'bar',
          barWidth: '42%',
          data: items.map((it) => it.value),
          itemStyle: { color: p.blue, borderRadius: [3, 3, 0, 0] },
        },
        {
          name: 'Batas Atas',
          type: 'scatter',
          symbol: 'rect',
          symbolSize: [14, 2.5],
          data: items.map((it) => it.high),
          itemStyle: { color: p.green },
        },
        {
          name: 'Batas Bawah',
          type: 'scatter',
          symbol: 'rect',
          symbolSize: [14, 2.5],
          data: items.map((it) => it.low),
          itemStyle: { color: p.red },
        },
      ],
    };
  }, [categories, items, isDark]);

  return (
    <EChartCard
      title={title}
      subtitle={subtitle}
      option={option}
      isDark={isDark}
      height={height}
      sourceLabel={sourceLabel}
      dataTag={dataTag}
      formula={formula}
      className={className}
    />
  );
};

// 32. Gantt Chart (Debt Maturity / Project Schedule)
export const FinancialGanttChart: React.FC<
  BaseChartProps & {
    tasks: Array<{ name: string; startOffset: number; duration: number; color?: string }>;
    unitLabel?: string;
  }
> = ({ title, subtitle, isDark, height = 290, sourceLabel, dataTag, formula, className, tasks, unitLabel = 'Bulan' }) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    if (!tasks.length) return null;
    const p = getChartPalette(isDark);
    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: p.tooltipBg,
        borderColor: p.tooltipBorder,
        textStyle: { color: p.tooltipText, fontSize: 12 },
      },
      grid: { left: 130, right: 24, top: 16, bottom: 32 },
      xAxis: {
        type: 'value',
        name: unitLabel,
        nameTextStyle: { color: p.textMuted, fontSize: 11 },
        splitLine: { lineStyle: { color: p.gridLine } },
        axisLabel: { color: p.textSecondary, fontFamily: p.fontMono, fontSize: 11 },
      },
      yAxis: {
        type: 'category',
        inverse: true,
        data: tasks.map((t) => t.name),
        axisLabel: { color: p.textSecondary, fontSize: 11 },
      },
      series: [
        {
          name: 'Mulai',
          type: 'bar',
          stack: 'gantt',
          silent: true,
          itemStyle: { color: 'transparent' },
          data: tasks.map((t) => t.startOffset),
        },
        {
          name: `Durasi (${unitLabel})`,
          type: 'bar',
          stack: 'gantt',
          barWidth: 16,
          data: tasks.map((t, i) => ({
            value: t.duration,
            itemStyle: { color: t.color || p.series[i % p.series.length], borderRadius: 3 },
          })),
        },
      ],
    };
  }, [tasks, unitLabel, isDark]);

  return (
    <EChartCard
      title={title}
      subtitle={subtitle}
      option={option}
      isDark={isDark}
      height={height}
      sourceLabel={sourceLabel}
      dataTag={dataTag}
      formula={formula}
      className={className}
    />
  );
};

// 35. Stream Graph (ThemeRiver)
export const FinancialStreamGraphChart: React.FC<
  BaseChartProps & {
    data: Array<[string, number, string]>; // [date, value, seriesName]
  }
> = ({ title, subtitle, isDark, height = 290, sourceLabel, dataTag, formula, className, data }) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    if (!data.length) return null;
    const p = getChartPalette(isDark);
    return {
      color: p.series,
      tooltip: {
        trigger: 'axis',
        backgroundColor: p.tooltipBg,
        borderColor: p.tooltipBorder,
        textStyle: { color: p.tooltipText, fontSize: 12 },
      },
      singleAxis: {
        type: 'time',
        bottom: 28,
        axisLabel: { color: p.textSecondary, fontSize: 11 },
        splitLine: { show: true, lineStyle: { color: p.gridLine } },
      },
      series: [
        {
          type: 'themeRiver',
          label: { color: p.textPrimary, fontSize: 11 },
          data,
        },
      ],
    };
  }, [data, isDark]);

  return (
    <EChartCard
      title={title}
      subtitle={subtitle}
      option={option}
      isDark={isDark}
      height={height}
      sourceLabel={sourceLabel}
      dataTag={dataTag}
      formula={formula}
      className={className}
    />
  );
};

// 39. Dot Matrix Chart (Proportional Unit Grid for SLA / Risk / Compliance)
export const FinancialDotMatrixChart: React.FC<
  BaseChartProps & {
    segments: Array<{ label: string; count: number; color?: string }>;
    columns?: number;
  }
> = ({ title, subtitle, isDark, height = 260, sourceLabel, dataTag, formula, className, segments, columns = 10 }) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    const total = segments.reduce((a, s) => a + Math.max(0, Math.round(s.count)), 0);
    if (total === 0) return null;
    const p = getChartPalette(isDark);
    const scale = total > 100 ? 100 / total : 1;
    let cursor = 0;
    const series = segments.map((seg, sIdx) => {
      const n = Math.max(seg.count > 0 ? 1 : 0, Math.round(seg.count * scale));
      const pts: Array<[number, number]> = [];
      for (let i = 0; i < n && cursor < 100; i += 1) {
        pts.push([cursor % columns, Math.floor(cursor / columns)]);
        cursor += 1;
      }
      return {
        name: `${seg.label} (${seg.count})`,
        type: 'scatter' as const,
        symbolSize: 13,
        data: pts,
        itemStyle: { color: seg.color || p.series[sIdx % p.series.length] },
      };
    });
    const maxRow = Math.max(1, Math.ceil(cursor / columns));
    return {
      legend: { bottom: 0, textStyle: { color: p.textSecondary, fontSize: 11 } },
      tooltip: {
        backgroundColor: p.tooltipBg,
        borderColor: p.tooltipBorder,
        textStyle: { color: p.tooltipText, fontSize: 12 },
      },
      grid: { left: 24, right: 24, top: 18, bottom: 44 },
      xAxis: { type: 'value', min: -0.5, max: columns - 0.5, show: false },
      yAxis: { type: 'value', min: -0.5, max: maxRow - 0.5, show: false, inverse: true },
      series,
    };
  }, [segments, columns, isDark]);

  return (
    <EChartCard
      title={title}
      subtitle={subtitle}
      option={option}
      isDark={isDark}
      height={height}
      sourceLabel={sourceLabel}
      dataTag={dataTag}
      formula={formula}
      className={className}
    />
  );
};

// 40. Combination Chart (Bar + Line Dual Axis)
export const FinancialComboChart: React.FC<
  BaseChartProps & {
    labels: string[];
    barName: string;
    barData: number[];
    lineName: string;
    lineData: number[];
    barSecondaryName?: string;
    barSecondaryData?: number[];
  }
> = ({
  title,
  subtitle,
  isDark,
  height = 300,
  sourceLabel,
  dataTag,
  formula,
  className,
  labels,
  barName,
  barData,
  lineName,
  lineData,
  barSecondaryName,
  barSecondaryData,
}) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    if (!labels.length) return null;
    const p = getChartPalette(isDark);
    const series: echarts.SeriesOption[] = [
      {
        name: barName,
        type: 'bar',
        data: barData,
        itemStyle: { color: p.blue, borderRadius: [3, 3, 0, 0] },
      },
    ];
    if (barSecondaryName && barSecondaryData) {
      series.push({
        name: barSecondaryName,
        type: 'bar',
        data: barSecondaryData,
        itemStyle: { color: p.teal, borderRadius: [3, 3, 0, 0] },
      });
    }
    series.push({
      name: lineName,
      type: 'line',
      yAxisIndex: 1,
      smooth: true,
      data: lineData,
      lineStyle: { color: p.orange, width: 2.5 },
      itemStyle: { color: p.orange },
    });
    return {
      tooltip: {
        trigger: 'axis',
        backgroundColor: p.tooltipBg,
        borderColor: p.tooltipBorder,
        textStyle: { color: p.tooltipText, fontSize: 12 },
      },
      legend: { bottom: 0, textStyle: { color: p.textSecondary, fontSize: 11 } },
      grid: { left: 56, right: 56, top: 20, bottom: 40 },
      xAxis: { type: 'category', data: labels, axisLabel: { color: p.textSecondary, fontSize: 11 } },
      yAxis: [
        {
          type: 'value',
          splitLine: { lineStyle: { color: p.gridLine } },
          axisLabel: { color: p.textSecondary, fontFamily: p.fontMono, fontSize: 11 },
        },
        {
          type: 'value',
          splitLine: { show: false },
          axisLabel: { color: p.orange, fontFamily: p.fontMono, fontSize: 11 },
        },
      ],
      series,
    };
  }, [labels, barName, barData, barSecondaryName, barSecondaryData, lineName, lineData, isDark]);

  return (
    <EChartCard
      title={title}
      subtitle={subtitle}
      option={option}
      isDark={isDark}
      height={height}
      sourceLabel={sourceLabel}
      dataTag={dataTag}
      formula={formula}
      className={className}
    />
  );
};

// 34. Marimekko / Proportional Stacked Breakdown & 36. Circle Packing & 31. Geo Exposure Grid
export const FinancialMarimekkoChart: React.FC<
  BaseChartProps & {
    categories: string[];
    seriesList: Array<{ name: string; data: number[] }>;
  }
> = ({ title, subtitle, isDark, height = 280, sourceLabel, dataTag, formula, className, categories, seriesList }) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    if (!categories.length || !seriesList.length) return null;
    const p = getChartPalette(isDark);
    const colTotals = categories.map((_, cIdx) =>
      seriesList.reduce((acc, s) => acc + Math.max(0, s.data[cIdx] ?? 0), 0)
    );
    return {
      color: p.series,
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: p.tooltipBg,
        borderColor: p.tooltipBorder,
        textStyle: { color: p.tooltipText, fontSize: 12 },
      },
      legend: { bottom: 0, textStyle: { color: p.textSecondary, fontSize: 11 } },
      grid: { left: 48, right: 16, top: 18, bottom: 40 },
      xAxis: { type: 'category', data: categories, axisLabel: { color: p.textSecondary, fontSize: 11 } },
      yAxis: {
        type: 'value',
        max: 100,
        axisLabel: { color: p.textSecondary, fontFamily: p.fontMono, fontSize: 11, formatter: '{value}%' },
        splitLine: { lineStyle: { color: p.gridLine } },
      },
      series: seriesList.map((s) => ({
        name: s.name,
        type: 'bar' as const,
        stack: 'pct',
        barCategoryGap: '2%',
        data: s.data.map((v, cIdx) => (colTotals[cIdx] > 0 ? Number(((v / colTotals[cIdx]) * 100).toFixed(1)) : 0)),
      })),
    };
  }, [categories, seriesList, isDark]);

  return (
    <EChartCard
      title={title}
      subtitle={subtitle}
      option={option}
      isDark={isDark}
      height={height}
      sourceLabel={sourceLabel}
      dataTag={dataTag}
      formula={formula}
      className={className}
    />
  );
};

export const FinancialCirclePackingChart: React.FC<
  BaseChartProps & {
    items: Array<{ name: string; group: string; value: number }>;
  }
> = ({ title, subtitle, isDark, height = 290, sourceLabel, dataTag, formula, className, items }) => {
  const option = useMemo<echarts.EChartsOption | null>(() => {
    if (!items.length) return null;
    const p = getChartPalette(isDark);
    const maxVal = Math.max(1, ...items.map((it) => Math.abs(it.value)));
    const groups = Array.from(new Set(items.map((it) => it.group)));
    return {
      color: p.series,
      tooltip: {
        backgroundColor: p.tooltipBg,
        borderColor: p.tooltipBorder,
        textStyle: { color: p.tooltipText, fontSize: 12 },
      },
      series: [
        {
          type: 'graph',
          layout: 'force',
          roam: false,
          force: { repulsion: 130, gravity: 0.25 },
          label: { show: true, color: '#ffffff', fontSize: 10 },
          data: items.map((it) => {
            const gIdx = groups.indexOf(it.group);
            return {
              name: it.name,
              value: it.value,
              symbolSize: Math.max(26, Math.min(72, Math.sqrt(Math.abs(it.value) / maxVal) * 68)),
              itemStyle: { color: p.series[gIdx % p.series.length], opacity: 0.9 },
            };
          }),
        },
      ],
    };
  }, [items, isDark]);

  return (
    <EChartCard
      title={title}
      subtitle={subtitle}
      option={option}
      isDark={isDark}
      height={height}
      sourceLabel={sourceLabel}
      dataTag={dataTag}
      formula={formula}
      className={className}
    />
  );
};

export interface ChartLibraryCatalogItem {
  number: number;
  name: string;
  tier: 'CORE' | 'ADVANCED';
  component: string;
  file: 'FinancialCharts.tsx' | 'AdvancedFinancialCharts.tsx';
  useCase: string;
}

/**
 * Complete registry of all 40 Apache ECharts visualization components (21 Core + 19 Advanced)
 * matching Master Prompt Induk Bagian 5.
 */
export const CHART_COMPONENT_REGISTRY: ChartLibraryCatalogItem[] = [
  // Core Charts (1–21)
  { number: 1, name: 'Line Chart', tier: 'CORE', component: 'FinancialLineChart', file: 'FinancialCharts.tsx', useCase: 'Tren saldo kas, rasio & kurs FX' },
  { number: 2, name: 'Area Chart', tier: 'CORE', component: 'FinancialAreaChart', file: 'FinancialCharts.tsx', useCase: 'Akumulasi kas & arus kas kumulatif' },
  { number: 3, name: 'Stacked Area Chart', tier: 'CORE', component: 'FinancialAreaChart (stacked)', file: 'FinancialCharts.tsx', useCase: 'Komposisi likuiditas multi-mata uang' },
  { number: 4, name: 'Bar Chart', tier: 'CORE', component: 'FinancialBarChart', file: 'FinancialCharts.tsx', useCase: 'Kas per bank, aging AR/AP & varians' },
  { number: 5, name: 'Horizontal Bar Chart', tier: 'CORE', component: 'FinancialBarChart (horizontal)', file: 'FinancialCharts.tsx', useCase: 'Ranking entitas, pelanggan & pemasok' },
  { number: 6, name: 'Grouped Bar Chart', tier: 'CORE', component: 'FinancialBarChart (grouped)', file: 'FinancialCharts.tsx', useCase: 'Budget vs Actual & Inflow vs Outflow' },
  { number: 7, name: 'Stacked Bar Chart', tier: 'CORE', component: 'FinancialBarChart (stacked)', file: 'FinancialCharts.tsx', useCase: 'Struktur utang & jatuh tempo per lender' },
  { number: 8, name: 'Donut Chart', tier: 'CORE', component: 'FinancialDonutChart', file: 'FinancialCharts.tsx', useCase: 'Proporsi kas tersedia vs terbatas' },
  { number: 9, name: 'Pie Chart', tier: 'CORE', component: 'FinancialDonutChart (radius 0)', file: 'FinancialCharts.tsx', useCase: 'Distribusi biaya & persediaan' },
  { number: 10, name: 'Waterfall Chart', tier: 'CORE', component: 'FinancialWaterfallChart', file: 'FinancialCharts.tsx', useCase: 'Bridge kas awal ke kas akhir & stress impact' },
  { number: 11, name: 'Gauge Chart', tier: 'CORE', component: 'FinancialGauge', file: 'FinancialCharts.tsx', useCase: 'Utilisasi budget, skor risiko & health score' },
  { number: 12, name: 'Bullet Chart', tier: 'CORE', component: 'FinancialBulletChart', file: 'FinancialCharts.tsx', useCase: 'Realisasi KPI terhadap ambang target' },
  { number: 13, name: 'Scatter Plot', tier: 'CORE', component: 'FinancialScatterChart', file: 'FinancialCharts.tsx', useCase: 'Korelasi risiko vs imbal hasil / likuiditas' },
  { number: 14, name: 'Bubble Chart', tier: 'CORE', component: 'FinancialScatterChart (sized)', file: 'FinancialCharts.tsx', useCase: 'Matriks eksposur entitas 3 variabel' },
  { number: 15, name: 'Radar Chart', tier: 'CORE', component: 'FinancialRadarChart', file: 'FinancialCharts.tsx', useCase: 'Financial Health Radar 5 dimensi rasio' },
  { number: 16, name: 'Heatmap', tier: 'CORE', component: 'FinancialHeatmap', file: 'FinancialCharts.tsx', useCase: 'Konsentrasi bank vs entitas & matriks risiko 5x5' },
  { number: 17, name: 'Treemap', tier: 'CORE', component: 'FinancialTreemap', file: 'FinancialCharts.tsx', useCase: 'Eksposur komoditas & struktur anggaran' },
  { number: 18, name: 'Sankey Diagram', tier: 'CORE', component: 'FinancialSankey', file: 'FinancialCharts.tsx', useCase: 'Aliran sumber kas ke penggunaan & cash pooling' },
  { number: 19, name: 'Funnel Chart', tier: 'CORE', component: 'FinancialFunnelChart', file: 'AdvancedFinancialCharts.tsx', useCase: 'Corong persetujuan transaksi & penagihan AR' },
  { number: 20, name: 'Timeline Chart', tier: 'CORE', component: 'FinancialTimeline', file: 'FinancialCharts.tsx', useCase: 'Linimasa berita makro & jadwal jatuh tempo' },
  { number: 21, name: 'Calendar Heatmap', tier: 'CORE', component: 'FinancialCalendarHeatmap', file: 'FinancialCharts.tsx', useCase: 'Intensitas arus kas & agenda pembayaran harian' },
  // Advanced Charts (22–40)
  { number: 22, name: 'Candlestick Chart', tier: 'ADVANCED', component: 'FinancialCandlestickChart', file: 'AdvancedFinancialCharts.tsx', useCase: 'Pergerakan OHLC kurs FX & harga komoditas' },
  { number: 23, name: 'Box Plot', tier: 'ADVANCED', component: 'FinancialBoxPlotChart', file: 'AdvancedFinancialCharts.tsx', useCase: 'Sebaran kuartil transaksi & varians departemen' },
  { number: 24, name: 'Histogram', tier: 'ADVANCED', component: 'FinancialHistogramChart', file: 'AdvancedFinancialCharts.tsx', useCase: 'Distribusi frekuensi nominal transaksi & aging' },
  { number: 25, name: 'Density Plot', tier: 'ADVANCED', component: 'FinancialDensityPlotChart', file: 'AdvancedFinancialCharts.tsx', useCase: 'Kurva probabilitas hasil proyeksi / simulasi' },
  { number: 26, name: 'Parallel Coordinates', tier: 'ADVANCED', component: 'FinancialParallelChart', file: 'AdvancedFinancialCharts.tsx', useCase: 'Perbandingan multi-metrik lintas entitas/skenario' },
  { number: 27, name: 'Sunburst', tier: 'ADVANCED', component: 'FinancialSunburstChart', file: 'FinancialCharts.tsx', useCase: 'Hierarki grup -> entitas -> kategori kas' },
  { number: 28, name: 'Network Graph', tier: 'ADVANCED', component: 'FinancialNetworkGraphChart (force)', file: 'AdvancedFinancialCharts.tsx', useCase: 'Jejaring kepemilikan & pinjaman intercompany' },
  { number: 29, name: 'Range Chart', tier: 'ADVANCED', component: 'FinancialRangeChart', file: 'AdvancedFinancialCharts.tsx', useCase: 'Rentang keyakinan (confidence band) forecast' },
  { number: 30, name: 'Error Bar', tier: 'ADVANCED', component: 'FinancialErrorBarChart', file: 'AdvancedFinancialCharts.tsx', useCase: 'Interval deviasi MAE/RMSE proyeksi vs aktual' },
  { number: 31, name: 'Choropleth / Country Exposure', tier: 'ADVANCED', component: 'FinancialTreemap / Bar (Geo-safe)', file: 'FinancialCharts.tsx', useCase: 'Eksposur negara/yurisdiksi mata uang tanpa aset peta eksternal' },
  { number: 32, name: 'Gantt Chart', tier: 'ADVANCED', component: 'FinancialGanttChart', file: 'AdvancedFinancialCharts.tsx', useCase: 'Jadwal tenor pinjaman & arus kas proyek' },
  { number: 33, name: 'Tornado Chart', tier: 'ADVANCED', component: 'FinancialTornadoChart', file: 'FinancialCharts.tsx', useCase: 'Sensitivitas upside/downside 4 domain makro' },
  { number: 34, name: 'Marimekko Chart', tier: 'ADVANCED', component: 'FinancialMarimekkoChart', file: 'AdvancedFinancialCharts.tsx', useCase: 'Proporsi 100% pendapatan/biaya per entitas' },
  { number: 35, name: 'Stream Graph', tier: 'ADVANCED', component: 'FinancialStreamGraphChart', file: 'AdvancedFinancialCharts.tsx', useCase: 'Evolusi proporsi arus kas antar-aktivitas' },
  { number: 36, name: 'Circle Packing', tier: 'ADVANCED', component: 'FinancialCirclePackingChart', file: 'AdvancedFinancialCharts.tsx', useCase: 'Klaster eksposur saldo bank & risiko' },
  { number: 37, name: 'Chord Diagram', tier: 'ADVANCED', component: 'FinancialNetworkGraphChart (circular)', file: 'AdvancedFinancialCharts.tsx', useCase: 'Aliran silang transaksi intercompany & mata uang' },
  { number: 38, name: 'Calendar Chart', tier: 'ADVANCED', component: 'FinancialCalendarHeatmap', file: 'FinancialCharts.tsx', useCase: 'Kalender kas harian & peringatan defisit' },
  { number: 39, name: 'Dot Matrix', tier: 'ADVANCED', component: 'FinancialDotMatrixChart', file: 'AdvancedFinancialCharts.tsx', useCase: 'Grid unit kepatuhan SLA, approval & risiko' },
  { number: 40, name: 'Combination Chart', tier: 'ADVANCED', component: 'FinancialComboChart', file: 'AdvancedFinancialCharts.tsx', useCase: 'Batang arus kas + garis rasio sumbu ganda' },
];

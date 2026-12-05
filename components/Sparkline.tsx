/**
 * components/Sparkline.tsx
 * Tiny recharts AreaChart used inside MetricCard.
 * Shows up to N data points. Stale (restored from IDB) points are rendered
 * in a muted colour; live points use the specified colour.
 *
 * Must be a "use client" component because Recharts uses ResizeObserver and window.
 */
"use client";

import {
  AreaChart,
  Area,
  ResponsiveContainer,
  Tooltip as ReTooltip,
} from "recharts";
import type { HistoryPoint } from "@/lib/types";

interface SparklineProps {
  data:      HistoryPoint[];
  dataKey:   keyof Omit<HistoryPoint, "ts" | "stale">;
  color?:    string;
  height?:   number;
  /** Show up to this many data points (latest N) */
  maxPoints?: number;
}

export function Sparkline({
  data,
  dataKey,
  color   = "#34d399",  // emerald-400
  height  = 40,
  maxPoints = 60,
}: SparklineProps) {
  if (data.length === 0) {
    return <div style={{ height }} className="w-full opacity-20" />;
  }

  const slice = data.slice(-maxPoints);

  // Find first live index to separate stale/live segments
  const firstLiveIdx = slice.findIndex((p) => !p.stale);

  // Annotate: give stale points a `__stale` key with the value,
  // and live points a `__live` key. Recharts renders gaps for undefined.
  const chartData = slice.map((p, i) => ({
    ts:      p.ts,
    __stale: i < firstLiveIdx || firstLiveIdx === -1
               ? (i < firstLiveIdx ? p[dataKey] : undefined)
               : undefined,
    __live:  firstLiveIdx === -1 || i >= firstLiveIdx ? p[dataKey] : undefined,
  }));

  // When all points are stale (no live yet), use __stale for all
  const allStale = firstLiveIdx === -1;
  const finalData = allStale
    ? slice.map((p) => ({ ts: p.ts, __stale: p[dataKey], __live: undefined }))
    : chartData;

  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={finalData} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
        {/* Gradient fills */}
        <defs>
          <linearGradient id={`sparkFill-${dataKey}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%"  stopColor={color} stopOpacity={0.25} />
            <stop offset="95%" stopColor={color} stopOpacity={0}    />
          </linearGradient>
          <linearGradient id={`sparkFillStale-${dataKey}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%"  stopColor={color} stopOpacity={0.10} />
            <stop offset="95%" stopColor={color} stopOpacity={0}    />
          </linearGradient>
        </defs>

        {/* Stale segment — dashed stroke, muted fill */}
        <Area
          type="monotone"
          dataKey="__stale"
          stroke={color}
          strokeOpacity={0.35}
          strokeDasharray="3 3"
          strokeWidth={1.5}
          fill={`url(#sparkFillStale-${dataKey})`}
          dot={false}
          isAnimationActive={false}
          connectNulls={false}
        />

        {/* Live segment */}
        <Area
          type="monotone"
          dataKey="__live"
          stroke={color}
          strokeOpacity={0.9}
          strokeWidth={1.5}
          fill={`url(#sparkFill-${dataKey})`}
          dot={false}
          isAnimationActive={false}
          connectNulls={false}
        />

        <ReTooltip
          contentStyle={{ display: "none" }}
          cursor={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

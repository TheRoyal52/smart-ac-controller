/**
 * components/MetricCard.tsx
 * Dark glassmorphism card showing a single electrical metric
 * with a recharts sparkline and an optional trend arrow.
 */
"use client";

import { memo, type ReactNode } from "react";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import { cn } from "@/lib/utils";
import { Sparkline } from "@/components/Sparkline";
import type { HistoryPoint } from "@/lib/types";

interface MetricCardProps {
  id:         string;
  label:      string;
  value:      string;
  unit?:      string;
  icon:       ReactNode;
  color?:     string;   // hex or tailwind-compatible CSS colour for accent + sparkline
  colorClass?: string;  // Tailwind class for text colour
  history?:   HistoryPoint[];
  historyKey?: keyof Omit<HistoryPoint, "ts" | "stale">;
  trend?:     "up" | "down" | "flat" | null;
  className?: string;
}

export const MetricCard = memo(function MetricCard({
  id,
  label,
  value,
  unit,
  icon,
  color      = "#10b981",
  colorClass = "text-emerald-600 dark:text-emerald-400",
  history    = [],
  historyKey,
  trend,
  className,
}: MetricCardProps) {
  const TrendIcon =
    trend === "up"   ? TrendingUp   :
    trend === "down" ? TrendingDown :
    trend === "flat" ? Minus        : null;

  return (
    <article
      id={id}
      aria-label={`${label}: ${value}${unit ? " " + unit : ""}`}
      className={cn(
        "relative flex flex-col gap-3 rounded-2xl p-4 overflow-hidden",
        "bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800/60",
        "shadow-sm dark:shadow-none backdrop-blur-sm transition-colors",
        "before:absolute before:inset-0 before:rounded-2xl before:pointer-events-none",
        className,
      )}
    >
      {/* Decorative top gradient line */}
      <div
        aria-hidden
        className="absolute top-0 left-4 right-4 h-px rounded-full opacity-60"
        style={{ background: `linear-gradient(90deg, transparent, ${color}50, transparent)` }}
      />

      {/* Header row */}
      <div className="flex items-center justify-between gap-2">
        <div className={cn("opacity-85", colorClass)}>{icon}</div>
        {TrendIcon && (
          <span
            className={cn(
              "flex items-center text-[10px] font-semibold gap-0.5",
              trend === "up"   && "text-emerald-600 dark:text-emerald-400",
              trend === "down" && "text-red-600 dark:text-red-400",
              trend === "flat" && "text-zinc-500",
            )}
            aria-hidden
          >
            <TrendIcon size={12} />
          </span>
        )}
      </div>

      {/* Value */}
      <div className="flex items-end gap-1.5 leading-none">
        <span
          className={cn(
            "font-metric text-2xl font-bold tabular-nums",
            colorClass,
          )}
        >
          {value}
        </span>
        {unit && (
          <span className="text-xs text-zinc-600 dark:text-zinc-400 mb-0.5 font-medium">{unit}</span>
        )}
      </div>

      {/* Label */}
      <p className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400 uppercase tracking-widest -mt-1">
        {label}
      </p>

      {/* Sparkline */}
      {historyKey && history.length > 0 && (
        <div className="-mx-4 -mb-4 mt-auto" aria-hidden>
          <Sparkline
            data={history}
            dataKey={historyKey}
            color={color}
            height={36}
          />
        </div>
      )}
    </article>
  );
});

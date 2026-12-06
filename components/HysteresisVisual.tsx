/**
 * components/HysteresisVisual.tsx
 * SVG voltage hysteresis band visualizer for the /protection page.
 *
 * Shows a vertical voltage scale from (UV - 20V) to (OV + 20V) with:
 *   - RED zone:   above OV threshold
 *   - GREEN zone: normal operating range (recover to OV)
 *   - AMBER zone: between UV and recover (recovery hold zone)
 *   - RED zone:   below UV threshold
 *   - Current voltage marker (blue dot + label)
 *
 * The scale is dynamic — it adjusts to the OV/UV values.
 */
"use client";

import { useMemo } from "react";
import { useAppStore } from "@/lib/store";

interface HysteresisVisualProps {
  ov:      number;  // overvoltage trip threshold
  uv:      number;  // undervoltage trip threshold
  recover: number;  // recovery voltage
  currentV?: number; // live voltage from telemetry
}

const VIEWBOX_HEIGHT = 280;
const VIEWBOX_WIDTH  = 160;
const PADDING        = 20;
const BAR_X          = 60;
const BAR_WIDTH      = 36;

export function HysteresisVisual({ ov, uv, recover, currentV }: HysteresisVisualProps) {
  const theme = useAppStore((s) => s.theme);
  const isDark = theme === "dark";
  const outlineColor = isDark ? "#3f3f46" : "#d4d4d8";
  const recColor     = isDark ? "#a3e635" : "#16a34a";
  const uvColor      = isDark ? "#f97316" : "#ea580c";
  const liveColor    = isDark ? "#60a5fa" : "#0284c7";
  const tickColor    = isDark ? "#71717a" : "#52525b";
  const minV = uv  - 20;
  const maxV = ov  + 20;
  const range = maxV - minV;

  const toY = useMemo(
    () => (v: number) =>
      PADDING + ((maxV - v) / range) * (VIEWBOX_HEIGHT - 2 * PADDING),
    [maxV, range],
  );

  const ovY      = toY(ov);
  const uvY      = toY(uv);
  const recoverY = toY(recover);
  const topY     = PADDING;
  const bottomY  = VIEWBOX_HEIGHT - PADDING;

  const liveY = currentV !== undefined ? toY(currentV) : null;

  const ticks = useMemo(() => {
    const step = range > 80 ? 20 : 10;
    const result: number[] = [];
    for (let v = Math.ceil(minV / step) * step; v <= maxV; v += step) {
      result.push(v);
    }
    return result;
  }, [minV, maxV, range]);

  return (
    <figure
      aria-label={`Voltage hysteresis visualizer: OV=${ov}V, UV=${uv}V, Recovery=${recover}V`}
      className="flex flex-col items-center gap-2"
    >
      <svg
        viewBox={`0 0 ${VIEWBOX_WIDTH} ${VIEWBOX_HEIGHT}`}
        className="w-full max-w-[180px]"
        role="img"
        aria-hidden
      >
        {/* OV zone (above OV — red) */}
        <rect
          x={BAR_X} y={topY}
          width={BAR_WIDTH} height={ovY - topY}
          fill="#ef4444" fillOpacity={0.25} rx={4}
        />

        {/* Normal zone (recover → OV — green) */}
        <rect
          x={BAR_X} y={ovY}
          width={BAR_WIDTH} height={recoverY - ovY}
          fill="#22c55e" fillOpacity={0.20} rx={0}
        />

        {/* Hysteresis hold zone (UV → recover — amber) */}
        <rect
          x={BAR_X} y={recoverY}
          width={BAR_WIDTH} height={uvY - recoverY}
          fill="#f59e0b" fillOpacity={0.20} rx={0}
        />

        {/* UV zone (below UV — red) */}
        <rect
          x={BAR_X} y={uvY}
          width={BAR_WIDTH} height={bottomY - uvY}
          fill="#ef4444" fillOpacity={0.25} rx={4}
        />

        {/* Bar outline */}
        <rect
          x={BAR_X} y={topY}
          width={BAR_WIDTH} height={bottomY - topY}
          fill="none" stroke={outlineColor} strokeWidth={1} rx={4}
        />

        {/* Threshold lines */}
        <ThresholdLine x={BAR_X} y={ovY}      label={`${ov}V OV`}      color="#ef4444"   barW={BAR_WIDTH} />
        <ThresholdLine x={BAR_X} y={recoverY} label={`${recover}V Rec`} color={recColor}  barW={BAR_WIDTH} />
        <ThresholdLine x={BAR_X} y={uvY}      label={`${uv}V UV`}       color={uvColor}   barW={BAR_WIDTH} />

        {/* Tick marks and voltage labels */}
        {ticks.map((v) => {
          const y = toY(v);
          const isThreshold = v === ov || v === uv || v === recover;
          if (isThreshold) return null;
          return (
            <g key={v}>
              <line
                x1={BAR_X - 4} y1={y} x2={BAR_X} y2={y}
                stroke={tickColor} strokeWidth={0.5}
              />
              <text
                x={BAR_X - 6} y={y + 3}
                fontSize={7} textAnchor="end" fill={tickColor}
                fontFamily="monospace"
              >
                {v}
              </text>
            </g>
          );
        })}

        {/* Live voltage marker */}
        {liveY !== null && currentV !== undefined && (
          <g>
            {/* Dashed line across bar */}
            <line
              x1={BAR_X} y1={liveY} x2={BAR_X + BAR_WIDTH} y2={liveY}
              stroke={liveColor} strokeWidth={1.5} strokeDasharray="3 2"
            />
            {/* Dot */}
            <circle cx={BAR_X + BAR_WIDTH / 2} cy={liveY} r={4} fill={liveColor} />
            {/* Label */}
            <text
              x={BAR_X + BAR_WIDTH + 4}
              y={liveY + 4}
              fontSize={8} fill={liveColor} fontFamily="monospace" fontWeight="600"
            >
              {currentV.toFixed(1)}V
            </text>
          </g>
        )}
      </svg>

      {/* Legend */}
      <figcaption className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-[10px]">
        <LegItem color="bg-red-500/60"    label="Trip zone" />
        <LegItem color="bg-emerald-500/40" label="Normal"   />
        <LegItem color="bg-amber-500/40"  label="Hold zone" />
        {currentV !== undefined && (
          <LegItem color="bg-sky-500 dark:bg-sky-400" label={`Live: ${currentV.toFixed(1)}V`} />
        )}
      </figcaption>
    </figure>
  );
}

function ThresholdLine({
  x, y, label, color, barW,
}: { x: number; y: number; label: string; color: string; barW: number }) {
  return (
    <g>
      <line
        x1={x} y1={y} x2={x + barW} y2={y}
        stroke={color} strokeWidth={1.5}
      />
      <text
        x={x + barW + 4} y={y + 3.5}
        fontSize={7.5} fill={color} fontFamily="monospace" fontWeight="600"
      >
        {label}
      </text>
    </g>
  );
}

function LegItem({ color, label }: { color: string; label: string }) {
  return (
    <div className="flex items-center gap-1 text-zinc-600 dark:text-zinc-400">
      <span className={`w-2.5 h-2.5 rounded-sm ${color}`} />
      {label}
    </div>
  );
}

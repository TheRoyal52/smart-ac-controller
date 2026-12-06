/**
 * components/PowerTriangle.tsx
 * Animated SVG power triangle (phasor diagram).
 * Shows the relationship between:
 *   W   = Active power   (horizontal leg — base)
 *   VAR = Reactive power (vertical leg — height)
 *   VA  = Apparent power (hypotenuse)
 *   PF  = cos(θ) = W/VA
 *   Hz  = Grid frequency
 *
 * The triangle is drawn in a 200×130 viewBox.
 * Uses CSS transitions for animated value changes.
 */
"use client";

import { memo, useMemo } from "react";
import { useAppStore } from "@/lib/store";
import { formatWatts } from "@/lib/utils";

interface PowerTriangleProps {
  w:   number;
  var: number;
  va:  number;
  pf:  number;
  hz:  number;
}

export const PowerTriangle = memo(function PowerTriangle({ w, var: varVal, va, pf, hz }: PowerTriangleProps) {
  const theme = useAppStore((s) => s.theme);
  const isDark = theme === "dark";
  const wColor   = isDark ? "#34d399" : "#059669";
  const varColor = isDark ? "#f59e0b" : "#d97706";
  const vaColor  = isDark ? "#38bdf8" : "#0284c7";
  const pfColor  = isDark ? "#a78bfa" : "#7c3aed";
  const rightAngleColor = isDark ? "#52525b" : "#a1a1aa";

  // Normalise to fit into the SVG viewBox
  const { wx, wy, varX, varY, vaX, vaY } = useMemo(() => {
    const maxSide = Math.max(Math.abs(w), Math.abs(varVal), Math.abs(va), 1);
    const scale   = 150 / maxSide; // scale to fit in ~150px

    const ox = 25;  // origin x
    const oy = 110; // origin y (bottom-left)

    // W goes to the right along the base
    const wx  = ox + Math.abs(w)    * scale;
    const wy  = oy;

    // VAR goes upward from (wx, oy)
    const varX = wx;
    const varY = oy - Math.abs(varVal) * scale;

    // VA goes from origin to (wx, varY) — the hypotenuse end
    const vaX = wx;
    const vaY = varY;

    return { wx, wy, varX, varY, vaX, vaY };
  }, [w, varVal, va]);

  const angle = pf > 0 && pf <= 1 ? Math.acos(Math.min(pf, 1)) * (180 / Math.PI) : 0;

  return (
    <figure aria-label={`Power triangle: ${formatWatts(w)} active, ${Math.round(varVal)} VAR reactive, PF ${pf.toFixed(2)}`}>
      <svg
        viewBox="0 0 200 130"
        className="w-full"
        overflow="visible"
        role="img"
        aria-hidden
      >
        {/* Origin marker */}
        <circle cx={25} cy={110} r={2.5} fill="#71717a" />

        {/* Angle arc */}
        {angle > 0 && angle < 90 && (
          <path
            d={describeArc(25, 110, 20, 0, -angle)}
            fill="none"
            stroke={pfColor}
            strokeWidth={1}
            strokeDasharray="3 2"
            opacity={0.7}
          />
        )}
        <text x={48} y={100} fontSize="8" fill={pfColor} opacity={0.9}>
          θ={angle.toFixed(1)}°
        </text>

        {/* W — horizontal base (green) */}
        <line
          x1={25} y1={110} x2={wx} y2={wy}
          stroke={wColor} strokeWidth={2.5} strokeLinecap="round"
        />
        <text
          x={(25 + wx) / 2}
          y={124}
          fontSize="8.5"
          textAnchor="middle"
          fill={wColor}
          fontFamily="monospace"
          fontWeight="600"
        >
          {formatWatts(w)} (W)
        </text>

        {/* VAR — vertical height (amber) */}
        {Math.abs(varVal) > 0 && (
          <>
            <line
              x1={varX} y1={varY} x2={varX} y2={wy}
              stroke={varColor} strokeWidth={2.5} strokeLinecap="round"
            />
            <text
              x={varX + 5}
              y={(varY + wy) / 2}
              fontSize="8.5"
              textAnchor="start"
              fill={varColor}
              fontFamily="monospace"
              fontWeight="600"
            >
              {Math.round(Math.abs(varVal))} VAR
            </text>
          </>
        )}

        {/* VA — hypotenuse (sky blue) */}
        <line
          x1={25} y1={110} x2={vaX} y2={vaY}
          stroke={vaColor} strokeWidth={2} strokeLinecap="round" strokeDasharray="5 3"
        />
        <text
          x={(25 + vaX) / 2 - 8}
          y={(110 + vaY) / 2 - 4}
          fontSize="8.5"
          textAnchor="middle"
          fill={vaColor}
          fontFamily="monospace"
          fontWeight="600"
        >
          {formatWatts(va).replace("W", "VA")}
        </text>

        {/* Right angle marker at (wx, wy) */}
        <path
          d={`M ${wx - 8} ${wy} L ${wx - 8} ${wy - 8} L ${wx} ${wy - 8}`}
          fill="none"
          stroke={rightAngleColor}
          strokeWidth={1}
        />
      </svg>

      {/* Legend */}
      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 mt-1">
        <LegendItem color={wColor}   label="Active"   value={formatWatts(w)} />
        <LegendItem color={varColor} label="Reactive" value={`${Math.round(Math.abs(varVal))} VAR`} />
        <LegendItem color={vaColor}  label="Apparent" value={formatWatts(va).replace("W", "VA")} />
        <LegendItem color={pfColor}  label="PF"       value={pf.toFixed(2)} />
        <LegendItem color="#71717a"  label="Hz"       value={`${hz.toFixed(1)} Hz`} />
      </figcaption>
    </figure>
  );
});

function LegendItem({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <div className="flex items-center gap-1.5 text-[10px]">
      <span className="w-2 h-2 rounded-sm shrink-0" style={{ background: color }} />
      <span className="text-zinc-600 dark:text-zinc-400">{label}</span>
      <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-200">{value}</span>
    </div>
  );
}

// ─── SVG arc helper ───────────────────────────────────────────────────────────

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number): string {
  const start  = polarToCartesian(cx, cy, r, endAngle);
  const end    = polarToCartesian(cx, cy, r, startAngle);
  const large  = endAngle - startAngle <= -180 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${large} 0 ${end.x} ${end.y}`;
}

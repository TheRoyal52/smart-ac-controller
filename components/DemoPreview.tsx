/**
 * components/DemoPreview.tsx
 * Looping interactive live-demo preview of the AC controller using fake data.
 * Zero MQTT / broker connection needed - runs purely in browser state.
 *
 * Featured on the "/" Landing page so prospective users can immediately
 * experience the real-time reactivity, power triangle, and relay controls.
 */
"use client";

import { useEffect, useState, useMemo } from "react";
import {
  Zap,
  Gauge,
  Activity,
  Waves,
  ShieldCheck,
  AlertTriangle,
  RotateCcw,
  Sparkles,
  ToggleLeft,
  ToggleRight,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface DemoLine {
  id: number;
  name: string;
  on: boolean;
  baseWatts: number;
  reason: "manual" | "overload" | "normal";
}

const INITIAL_DEMO_LINES: DemoLine[] = [
  { id: 1, name: "Living Room AC", on: true, baseWatts: 1300, reason: "normal" },
  { id: 2, name: "Water Heater", on: true, baseWatts: 900, reason: "normal" },
];

export function DemoPreview() {
  const [lines, setLines] = useState<DemoLine[]>(INITIAL_DEMO_LINES);
  const [voltage, setVoltage] = useState(231.4);
  const [frequency, setFrequency] = useState(50.02);
  const [pf, setPf] = useState(0.97);
  const [source, setSource] = useState<"grid" | "inverter">("grid");
  const [tick, setTick] = useState(0);

  const activeCap = source === "grid" ? 2800 : 1200;

  // 1-second simulation clock with realistic electrical noise
  useEffect(() => {
    const timer = setInterval(() => {
      setTick((t) => t + 1);
      // Realistic mains fluctuations
      setVoltage(Number((230 + (Math.random() * 4 - 2)).toFixed(1)));
      setFrequency(Number((50 + (Math.random() * 0.1 - 0.05)).toFixed(2)));
      setPf(Number((0.96 + Math.random() * 0.03).toFixed(2)));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Compute live watts based on ON relays + minor jitter
  const totalWatts = useMemo(() => {
    const active = lines
      .filter((l) => l.on)
      .reduce((sum, l) => sum + l.baseWatts, 0);
    const noise = Math.sin(tick) * 25;
    return Math.max(0, Math.round(active + noise));
  }, [lines, tick]);

  const currentAmps = Number((totalWatts / (voltage * pf || 1)).toFixed(2));
  const apparentVa = Math.round(voltage * currentAmps);
  const reactiveVar = Math.round(
    Math.sqrt(Math.max(0, apparentVa * apparentVa - totalWatts * totalWatts))
  );

  const isOverloadWarning = totalWatts > activeCap * 0.85;

  const toggleLine = (id: number) => {
    setLines((prev) =>
      prev.map((l) => (l.id === id ? { ...l, on: !l.on, reason: "manual" } : l))
    );
  };

  const resetDemo = () => {
    setLines(INITIAL_DEMO_LINES);
    setSource("grid");
  };

  return (
    <div className="relative rounded-3xl bg-zinc-900/90 border border-zinc-800 shadow-2xl overflow-hidden backdrop-blur-xl">
      {/* Top Banner */}
      <div className="flex items-center justify-between px-5 py-3.5 bg-zinc-950/70 border-b border-zinc-800/80">
        <div className="flex items-center gap-2">
          <span className="relative flex h-2.5 w-2.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
          </span>
          <span className="text-xs font-bold text-zinc-200 uppercase tracking-wider">
            Simulated Live Preview
          </span>
          <span className="hidden sm:inline text-[10px] text-zinc-500 bg-zinc-800/60 rounded px-2 py-0.5">
            1 Hz Telemetry
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* Source switch */}
          <button
            type="button"
            onClick={() => setSource((s) => (s === "grid" ? "inverter" : "grid"))}
            className={cn(
              "text-xs px-2.5 py-1 rounded-full border font-semibold transition-all duration-150",
              source === "grid"
                ? "bg-sky-500/10 text-sky-400 border-sky-500/30"
                : "bg-amber-500/10 text-amber-400 border-amber-500/30"
            )}
          >
            {source === "grid" ? "Grid (2800W)" : "Inverter (1200W)"}
          </button>

          <button
            type="button"
            onClick={resetDemo}
            title="Reset simulation"
            className="p-1 text-zinc-500 hover:text-zinc-200 transition-colors"
          >
            <RotateCcw size={14} />
          </button>
        </div>
      </div>

      <div className="p-5 space-y-5">
        {/* Overload Alert if approaching cap */}
        {isOverloadWarning && (
          <div className="flex items-center gap-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 px-3.5 py-2 text-amber-300 text-xs animate-pulse">
            <AlertTriangle size={15} className="shrink-0" />
            <span className="font-semibold">
              Load Shedding Trigger: Consumption ({totalWatts}W) &gt; 85% of active {source} cap ({activeCap}W)
            </span>
          </div>
        )}

        {/* 4 Primary Gauges */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-2xl bg-zinc-950/60 border border-zinc-800/60 p-3.5 space-y-1">
            <div className="flex items-center justify-between text-sky-400">
              <Activity size={15} />
              <span className="text-[10px] text-zinc-500 uppercase">Volts</span>
            </div>
            <div className="text-xl font-black font-mono text-zinc-100 tabular-nums">
              {voltage} <span className="text-xs text-zinc-500 font-normal">V</span>
            </div>
            <div className="text-[10px] text-emerald-400 flex items-center gap-1 font-medium">
              <ShieldCheck size={11} /> 180V–250V OK
            </div>
          </div>

          <div className="rounded-2xl bg-zinc-950/60 border border-zinc-800/60 p-3.5 space-y-1">
            <div className="flex items-center justify-between text-amber-400">
              <Gauge size={15} />
              <span className="text-[10px] text-zinc-500 uppercase">Current</span>
            </div>
            <div className="text-xl font-black font-mono text-zinc-100 tabular-nums">
              {currentAmps} <span className="text-xs text-zinc-500 font-normal">A</span>
            </div>
            <div className="text-[10px] text-zinc-500 font-mono">
              PF: {pf}
            </div>
          </div>

          <div className="rounded-2xl bg-zinc-950/60 border border-zinc-800/60 p-3.5 space-y-1">
            <div className="flex items-center justify-between text-emerald-400">
              <Zap size={15} />
              <span className="text-[10px] text-zinc-500 uppercase">Power</span>
            </div>
            <div className="text-xl font-black font-mono text-zinc-100 tabular-nums">
              {totalWatts} <span className="text-xs text-zinc-500 font-normal">W</span>
            </div>
            <div className="text-[10px] text-zinc-500">
              {Math.round((totalWatts / activeCap) * 100)}% of Cap
            </div>
          </div>

          <div className="rounded-2xl bg-zinc-950/60 border border-zinc-800/60 p-3.5 space-y-1">
            <div className="flex items-center justify-between text-violet-400">
              <Waves size={15} />
              <span className="text-[10px] text-zinc-500 uppercase">Freq</span>
            </div>
            <div className="text-xl font-black font-mono text-zinc-100 tabular-nums">
              {frequency} <span className="text-xs text-zinc-500 font-normal">Hz</span>
            </div>
            <div className="text-[10px] text-zinc-500 font-mono">
              {apparentVa} VA · {reactiveVar} VAR
            </div>
          </div>
        </div>

        {/* 4 Interactive Relays */}
        <div>
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">
              Interactive Relays (Tap to toggle)
            </span>
            <span className="text-[11px] text-emerald-400 flex items-center gap-1">
              <Sparkles size={12} /> Instant ESP32 Response
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {lines.map((line, idx) => {
              const isLowestPriorityOn =
                isOverloadWarning &&
                line.on &&
                line.id === lines.filter((l) => l.on).slice(-1)[0]?.id;

              return (
                <div
                  key={line.id}
                  onClick={() => toggleLine(line.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      toggleLine(line.id);
                    }
                  }}
                  className={cn(
                    "flex items-center justify-between p-3 rounded-2xl border transition-all duration-150 cursor-pointer select-none",
                    line.on
                      ? "bg-zinc-950/80 border-emerald-500/30 hover:border-emerald-500/50"
                      : "bg-zinc-950/40 border-zinc-800/50 opacity-60 hover:opacity-80"
                  )}
                >
                  <div className="flex items-center gap-3">
                    <span className="w-5 h-5 rounded-full bg-zinc-800 flex items-center justify-center text-[10px] font-bold text-zinc-400 font-mono">
                      {idx + 1}
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-zinc-100">
                          {line.name}
                        </span>
                        {isLowestPriorityOn && (
                          <span className="text-[9px] bg-amber-500/20 text-amber-300 border border-amber-500/30 px-1.5 py-0.2 rounded font-semibold animate-pulse">
                            Next to shed
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-zinc-500 font-mono">
                        {line.on ? `~${line.baseWatts} W` : "OFF · 0 W"}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        "text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded",
                        line.on
                          ? "bg-emerald-500/15 text-emerald-400"
                          : "bg-zinc-800 text-zinc-500"
                      )}
                    >
                      {line.on ? "ON" : "OFF"}
                    </span>
                    {line.on ? (
                      <ToggleRight size={24} className="text-emerald-400" />
                    ) : (
                      <ToggleLeft size={24} className="text-zinc-600" />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

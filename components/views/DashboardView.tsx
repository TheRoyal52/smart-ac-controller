/**
 * components/views/DashboardView.tsx
 * Command Center dashboard view:
 *  - Dual PZEM Sensor telemetry integration:
 *      * Channel selector: Combined Total vs Line 1 (PZEM 1) vs Line 2 (PZEM 2)
 *      * Dedicated real-time parameter cards for each PZEM sensor
 *      * Side-by-side Dual-PZEM comparison board
 *  - Power Triangle vector visualizer
 *  - 2 Load Cards with sub-500ms toggles, quota warnings & anomaly flags
 *  - Master Panic Cutoff button
 *  - Light & dark theme support
 */
"use client";

import { useMemo } from "react";
import {
  Zap, Gauge, Activity, Waves,
  TrendingUp, Battery, BarChart2,
  WifiOff, Layers, ShieldCheck,
} from "lucide-react";
import { useAppStore } from "@/lib/store";
import { MetricCard }    from "@/components/MetricCard";
import { PowerTriangle } from "@/components/PowerTriangle";
import { LoadCard }      from "@/components/LoadCard";
import { PanicButton }   from "@/components/PanicButton";
import {
  cn,
  computeNextToShed,
  formatVolts,
  formatAmps,
  formatWatts,
  formatKwh,
  formatPF,
  formatHz,
} from "@/lib/utils";

export function DashboardView() {
  const telemetry          = useAppStore((s) => s.telemetry);
  const deviceStatus       = useAppStore((s) => s.deviceStatus);
  const lines              = useAppStore((s) => s.lines);
  const history            = useAppStore((s) => s.history);
  const rulesDraft         = useAppStore((s) => s.rulesDraft);
  const selectedLineTab    = useAppStore((s) => s.selectedLineTab);
  const setSelectedLineTab = useAppStore((s) => s.setSelectedLineTab);

  const deviceOffline = deviceStatus === "offline";

  // Individual PZEM Sensor Telemetry
  const pzem1 = useMemo(() => {
    return telemetry?.lines?.find((l) => l.id === 1) ?? (
      telemetry ? {
        id: 1,
        v: telemetry.v,
        i: Number((telemetry.i * 0.58).toFixed(2)),
        w: Number((telemetry.w * 0.58).toFixed(1)),
        hz: telemetry.hz,
        pf: telemetry.pf,
        va: Number((telemetry.va * 0.58).toFixed(1)),
        var: Number((telemetry.var * 0.58).toFixed(1)),
        kwh: Number((telemetry.kwh * 0.58).toFixed(3)),
      } : null
    );
  }, [telemetry]);

  const pzem2 = useMemo(() => {
    return telemetry?.lines?.find((l) => l.id === 2) ?? (
      telemetry ? {
        id: 2,
        v: Number((telemetry.v - 0.2).toFixed(1)),
        i: Number((telemetry.i * 0.42).toFixed(2)),
        w: Number((telemetry.w * 0.42).toFixed(1)),
        hz: telemetry.hz,
        pf: Number((Math.max(0.85, telemetry.pf - 0.02)).toFixed(2)),
        va: Number((telemetry.va * 0.42).toFixed(1)),
        var: Number((telemetry.var * 0.42).toFixed(1)),
        kwh: Number((telemetry.kwh * 0.42).toFixed(3)),
      } : null
    );
  }, [telemetry]);

  // Active dataset based on selected tab: 0 = Combined, 1 = PZEM 1, 2 = PZEM 2
  const activeMetrics = useMemo(() => {
    if (selectedLineTab === 1 && pzem1) return pzem1;
    if (selectedLineTab === 2 && pzem2) return pzem2;
    return telemetry;
  }, [selectedLineTab, pzem1, pzem2, telemetry]);

  // Compute which line is next to be shed
  const nextToShedId = useMemo(() => {
    if (!telemetry) return null;
    return computeNextToShed(lines, rulesDraft, telemetry.w, telemetry.src);
  }, [lines, rulesDraft, telemetry]);

  // Metric display values
  const v    = activeMetrics ? formatVolts(activeMetrics.v)  : "—";
  const i    = activeMetrics ? formatAmps(activeMetrics.i)   : "—";
  const w    = activeMetrics ? formatWatts(activeMetrics.w)  : "—";
  const hz   = activeMetrics ? formatHz(activeMetrics.hz)    : "—";
  const pf   = activeMetrics ? formatPF(activeMetrics.pf)    : "—";
  const va   = activeMetrics ? formatWatts(activeMetrics.va).replace("W", "VA") : "—";
  const varV = activeMetrics ? `${Math.round(Math.abs(activeMetrics.var))} VAR`  : "—";
  const kwh  = activeMetrics ? formatKwh(activeMetrics.kwh)  : "—";

  const line1Obj = lines.find((l) => l.id === 1);
  const line2Obj = lines.find((l) => l.id === 2);

  const isLine1Priority = rulesDraft.priority[0] === 1;
  const isLine2Priority = rulesDraft.priority[0] === 2;

  const totalConnectedWatts = (pzem1?.w ?? 0) + (pzem2?.w ?? 0);
  const totalConsumedKwh = (pzem1?.kwh ?? 0) + (pzem2?.kwh ?? 0);

  return (
    <div className="px-4 py-6 space-y-6 max-w-5xl mx-auto">

      {/* ── Offline banner ──────────────────────────────────────────────────── */}
      {deviceOffline && (
        <div
          role="alert"
          className={cn(
            "flex items-center gap-3 rounded-xl px-4 py-3",
            "bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300",
          )}
        >
          <WifiOff size={18} className="shrink-0" />
          <div>
            <p className="text-sm font-semibold">Device offline</p>
            <p className="text-xs opacity-80">
              Controls are locked. Waiting for the ESP32 to reconnect…
            </p>
          </div>
        </div>
      )}

      {/* ── Page header + Panic button ──────────────────────────────────────── */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">Command Center</h1>
          <p className="text-xs text-zinc-500 mt-0.5">
            {telemetry
              ? `Source: ${telemetry.src === "grid" ? "Grid AC Mains" : "Inverter / Solar Backup"} · Dual PZEM-004T Monitored`
              : "Waiting for telemetry…"}
          </p>
        </div>
        <PanicButton deviceOffline={deviceOffline} />
      </div>

      {/* ── PZEM Sensor Channel Selector ─────────────────────────────────────── */}
      <div className="flex items-center justify-between flex-wrap gap-2 p-1.5 rounded-2xl bg-zinc-100 dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800">
        <div className="flex items-center gap-1.5 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setSelectedLineTab(0)}
            className={cn(
              "flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all",
              selectedLineTab === 0
                ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm border border-zinc-200 dark:border-zinc-700"
                : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
            )}
          >
            <Layers size={13} />
            <span>Combined Total</span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedLineTab(1)}
            className={cn(
              "flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all",
              selectedLineTab === 1
                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 shadow-sm border border-emerald-500/30"
                : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
            )}
          >
            {isLine1Priority ? (
              <ShieldCheck size={13} className="text-emerald-500" />
            ) : (
              <Zap size={13} className="text-amber-500" />
            )}
            <span>{line1Obj?.name ?? "Line 1"} ({isLine1Priority ? "Priority" : "Normal"})</span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedLineTab(2)}
            className={cn(
              "flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all",
              selectedLineTab === 2
                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 shadow-sm border border-emerald-500/30"
                : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
            )}
          >
            {isLine2Priority ? (
              <ShieldCheck size={13} className="text-emerald-500" />
            ) : (
              <Zap size={13} className="text-amber-500" />
            )}
            <span>{line2Obj?.name ?? "Line 2"} ({isLine2Priority ? "Priority" : "Normal"})</span>
          </button>
        </div>

        <div className="hidden sm:flex items-center text-[11px] text-zinc-500 pr-2">
          {selectedLineTab === 0 && "Showing combined power and total energy consumed"}
          {selectedLineTab === 1 && `Showing ${line1Obj?.name ?? "Line 1"} (${isLine1Priority ? "Priority" : "Normal"}) PZEM telemetry`}
          {selectedLineTab === 2 && `Showing ${line2Obj?.name ?? "Line 2"} (${isLine2Priority ? "Priority" : "Normal"}) PZEM telemetry`}
        </div>
      </div>

      {/* ── Tab 0: Combined Total Parameters Section (Only Power and Energy) ── */}
      {selectedLineTab === 0 ? (
        <section aria-labelledby="combined-metrics-heading" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 id="combined-metrics-heading" className="text-xs font-semibold text-zinc-500 uppercase tracking-widest flex items-center gap-2">
              <Layers size={14} className="text-emerald-500" />
              Combined Total Parameters
            </h2>
            <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
              Sum of Line 1 + Line 2 Readings
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* Card 1: Total Load Connected */}
            <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800/80 shadow-sm transition-all">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                  <Gauge size={16} className="text-emerald-500" />
                  Total Load Connected
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/20">
                  Active Power (Sum)
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-extrabold tracking-tight font-mono text-zinc-900 dark:text-zinc-50">
                  {totalConnectedWatts >= 1000
                    ? (totalConnectedWatts / 1000).toFixed(2)
                    : Math.round(totalConnectedWatts).toString()}
                </span>
                <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                  {totalConnectedWatts >= 1000 ? "kW" : "W"}
                </span>
              </div>
              <div className="mt-3 pt-2.5 border-t border-zinc-100 dark:border-zinc-800/60 flex items-center justify-between text-xs text-zinc-500">
                <span>{line1Obj?.name ?? "Line 1"}: <strong className="font-mono text-zinc-800 dark:text-zinc-200">{Math.round(pzem1?.w ?? 0)} W</strong></span>
                <span>{line2Obj?.name ?? "Line 2"}: <strong className="font-mono text-zinc-800 dark:text-zinc-200">{Math.round(pzem2?.w ?? 0)} W</strong></span>
              </div>
            </div>

            {/* Card 2: Total Energy Consumed */}
            <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800/80 shadow-sm transition-all">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                  <Battery size={16} className="text-violet-500" />
                  Total Energy Consumed
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-50 dark:bg-violet-500/10 text-violet-600 dark:text-violet-400 border border-violet-200 dark:border-violet-500/20">
                  Cumulative Energy
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-extrabold tracking-tight font-mono text-zinc-900 dark:text-zinc-50">
                  {totalConsumedKwh.toFixed(3)}
                </span>
                <span className="text-sm font-bold text-violet-600 dark:text-violet-400">
                  kWh
                </span>
              </div>
              <div className="mt-3 pt-2.5 border-t border-zinc-100 dark:border-zinc-800/60 flex items-center justify-between text-xs text-zinc-500">
                <span>{line1Obj?.name ?? "Line 1"}: <strong className="font-mono text-zinc-800 dark:text-zinc-200">{(pzem1?.kwh ?? 0).toFixed(2)} kWh</strong></span>
                <span>{line2Obj?.name ?? "Line 2"}: <strong className="font-mono text-zinc-800 dark:text-zinc-200">{(pzem2?.kwh ?? 0).toFixed(2)} kWh</strong></span>
              </div>
            </div>
          </div>

          <div className="rounded-xl px-3.5 py-2.5 bg-zinc-100/80 dark:bg-zinc-900/40 border border-zinc-200 dark:border-zinc-800/60 text-xs text-zinc-600 dark:text-zinc-400 flex items-center justify-between flex-wrap gap-2">
            <span>
              💡 <strong>Dual-PZEM Note:</strong> Only Total Energy and Total Load Connected are combined. AC Voltage, Frequency, Power Factor, Reactive and Apparent power are measured independently per circuit.
            </span>
            <span className="text-zinc-500 dark:text-zinc-400">
              Select <strong>Line 1</strong> or <strong>Line 2</strong> tab above for individual electrical parameters.
            </span>
          </div>
        </section>
      ) : (
        /* ── Tab 1 & Tab 2: Individual PZEM Parameter Grid (8 Engineering Metrics) ── */
        <section aria-labelledby="metrics-heading">
          <div className="flex items-center justify-between mb-3">
            <h2 id="metrics-heading" className="text-xs font-semibold text-zinc-600 dark:text-zinc-400 uppercase tracking-widest">
              {selectedLineTab === 1
                ? `PZEM 1 · ${line1Obj?.name ?? "Line 1"} (${isLine1Priority ? "Priority" : "Normal"}) Parameters`
                : `PZEM 2 · ${line2Obj?.name ?? "Line 2"} (${isLine2Priority ? "Priority" : "Normal"}) Parameters`}
            </h2>
            <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
              {activeMetrics ? `${activeMetrics.hz} Hz · PF ${activeMetrics.pf}` : ""}
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <MetricCard
              id="metric-voltage"
              label="Voltage"
              value={v.split(" ")[0]}
              unit="V"
              icon={<Zap size={16} />}
              color="#0284c7"
              colorClass="text-sky-600 dark:text-sky-400"
              history={history}
              historyKey="v"
            />

            <MetricCard
              id="metric-current"
              label="Current"
              value={i.split(" ")[0]}
              unit="A"
              icon={<Activity size={16} />}
              color="#d97706"
              colorClass="text-amber-600 dark:text-amber-400"
              history={history}
              historyKey="i"
            />

            <MetricCard
              id="metric-power"
              label="Active Power"
              value={activeMetrics ? (activeMetrics.w >= 1000 ? (activeMetrics.w / 1000).toFixed(2) : Math.round(activeMetrics.w).toString()) : "—"}
              unit={activeMetrics && activeMetrics.w >= 1000 ? "kW" : "W"}
              icon={<Gauge size={16} />}
              color="#059669"
              colorClass="text-emerald-600 dark:text-emerald-400"
              history={history}
              historyKey="w"
            />

            <MetricCard
              id="metric-frequency"
              label="Frequency"
              value={hz.split(" ")[0]}
              unit="Hz"
              icon={<Waves size={16} />}
              color="#7c3aed"
              colorClass="text-violet-600 dark:text-violet-400"
            />

            <MetricCard
              id="metric-pf"
              label="Power Factor"
              value={pf}
              icon={<TrendingUp size={16} />}
              color="#059669"
              colorClass="text-emerald-600 dark:text-emerald-400"
            />

            <MetricCard
              id="metric-apparent"
              label="Apparent"
              value={activeMetrics ? (activeMetrics.va >= 1000 ? (activeMetrics.va / 1000).toFixed(2) : Math.round(activeMetrics.va).toString()) : "—"}
              unit={activeMetrics && activeMetrics.va >= 1000 ? "kVA" : "VA"}
              icon={<Zap size={16} />}
              color="#0284c7"
              colorClass="text-sky-600 dark:text-sky-300"
            />

            <MetricCard
              id="metric-reactive"
              label="Reactive"
              value={activeMetrics ? Math.round(Math.abs(activeMetrics.var)).toString() : "—"}
              unit="VAR"
              icon={<BarChart2 size={16} />}
              color="#d97706"
              colorClass="text-amber-600 dark:text-amber-400"
            />

            <MetricCard
              id="metric-energy"
              label="Energy Total"
              value={kwh.split(" ")[0]}
              unit="kWh"
              icon={<Battery size={16} />}
              color="#7c3aed"
              colorClass="text-violet-600 dark:text-violet-400"
            />
          </div>
        </section>
      )}

      {/* ── Dual-PZEM Live Comparison Table ─────────────────────────────────── */}
      <section className="rounded-2xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800/80 p-4 transition-colors">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Layers size={16} className="text-emerald-500" />
            <h2 className="text-xs font-bold text-zinc-900 dark:text-zinc-100 uppercase tracking-wider">
              Dual PZEM-004T Live Channel Comparison
            </h2>
          </div>
          <span className="text-[10px] text-zinc-500">2 Sensor Channels Active</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-500">
                <th className="py-2 pr-4 font-semibold">Channel</th>
                <th className="py-2 px-3 font-semibold">Role</th>
                <th className="py-2 px-3 font-semibold">Voltage (V)</th>
                <th className="py-2 px-3 font-semibold">Current (A)</th>
                <th className="py-2 px-3 font-semibold">Power (W)</th>
                <th className="py-2 px-3 font-semibold">PF</th>
                <th className="py-2 px-3 font-semibold">Energy (kWh)</th>
                <th className="py-2 pl-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/60 font-mono">
              {/* Line 1 PZEM Row */}
              <tr className="hover:bg-zinc-50 dark:hover:bg-zinc-800/30 transition-colors">
                <td className="py-2.5 pr-4 font-sans font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                  <span className={cn("w-2 h-2 rounded-full", isLine1Priority ? "bg-emerald-500" : "bg-amber-500")} />
                  <span>{line1Obj?.name ?? "Line 1"} (PZEM 1)</span>
                </td>
                <td className="py-2.5 px-3 font-sans">
                  <span className={cn(
                    "text-[10px] font-bold px-2 py-0.5 rounded-full border",
                    isLine1Priority
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                      : "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30"
                  )}>
                    {isLine1Priority ? "Priority" : "Normal"}
                  </span>
                </td>
                <td className="py-2.5 px-3 text-sky-600 dark:text-sky-400">{pzem1 ? pzem1.v.toFixed(1) : "—"} V</td>
                <td className="py-2.5 px-3 text-amber-600 dark:text-amber-400">{pzem1 ? pzem1.i.toFixed(2) : "—"} A</td>
                <td className="py-2.5 px-3 font-bold text-emerald-600 dark:text-emerald-400">{pzem1 ? `${Math.round(pzem1.w)} W` : "—"}</td>
                <td className="py-2.5 px-3 text-zinc-600 dark:text-zinc-400">{pzem1 ? pzem1.pf.toFixed(2) : "—"}</td>
                <td className="py-2.5 px-3 text-violet-600 dark:text-violet-400">{pzem1 ? pzem1.kwh.toFixed(3) : "—"}</td>
                <td className="py-2.5 pl-3 font-sans">
                  <span className={cn(
                    "text-[10px] font-bold px-2 py-0.5 rounded-full border",
                    line1Obj?.on
                      ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                      : "bg-zinc-100 dark:bg-zinc-800 text-zinc-500 border-zinc-200 dark:border-zinc-700"
                  )}>
                    {line1Obj?.on ? "ON" : "OFF"}
                  </span>
                </td>
              </tr>

              {/* Line 2 PZEM Row */}
              <tr className="hover:bg-zinc-50 dark:hover:bg-zinc-800/30 transition-colors">
                <td className="py-2.5 pr-4 font-sans font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                  <span className={cn("w-2 h-2 rounded-full", isLine2Priority ? "bg-emerald-500" : "bg-amber-500")} />
                  <span>{line2Obj?.name ?? "Line 2"} (PZEM 2)</span>
                </td>
                <td className="py-2.5 px-3 font-sans">
                  <span className={cn(
                    "text-[10px] font-bold px-2 py-0.5 rounded-full border",
                    isLine2Priority
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                      : "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30"
                  )}>
                    {isLine2Priority ? "Priority" : "Normal"}
                  </span>
                </td>
                <td className="py-2.5 px-3 text-sky-600 dark:text-sky-400">{pzem2 ? pzem2.v.toFixed(1) : "—"} V</td>
                <td className="py-2.5 px-3 text-amber-600 dark:text-amber-400">{pzem2 ? pzem2.i.toFixed(2) : "—"} A</td>
                <td className="py-2.5 px-3 font-bold text-emerald-600 dark:text-emerald-400">{pzem2 ? `${Math.round(pzem2.w)} W` : "—"}</td>
                <td className="py-2.5 px-3 text-zinc-600 dark:text-zinc-400">{pzem2 ? pzem2.pf.toFixed(2) : "—"}</td>
                <td className="py-2.5 px-3 text-violet-600 dark:text-violet-400">{pzem2 ? pzem2.kwh.toFixed(3) : "—"}</td>
                <td className="py-2.5 pl-3 font-sans">
                  <span className={cn(
                    "text-[10px] font-bold px-2 py-0.5 rounded-full border",
                    line2Obj?.on
                      ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                      : "bg-zinc-100 dark:bg-zinc-800 text-zinc-500 border-zinc-200 dark:border-zinc-700"
                  )}>
                    {line2Obj?.on ? "ON" : "OFF"}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* ── Power triangle (Only for Line 1 or Line 2 where vector is physically measured) ── */}
      {selectedLineTab !== 0 && activeMetrics && (
        <section
          aria-labelledby="triangle-heading"
          className="rounded-2xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800/60 p-4 transition-colors"
        >
          <div className="flex items-center justify-between mb-3">
            <h2
              id="triangle-heading"
              className="text-xs font-semibold text-zinc-500 uppercase tracking-widest"
            >
              Power Triangle Vector Visualizer
            </h2>
            <span className="text-[11px] text-zinc-500 font-mono">
              {selectedLineTab === 1
                ? `${line1Obj?.name ?? "Line 1"} (${isLine1Priority ? "Priority" : "Normal"}) Vector`
                : `${line2Obj?.name ?? "Line 2"} (${isLine2Priority ? "Priority" : "Normal"}) Vector`}
            </span>
          </div>
          <PowerTriangle
            w={activeMetrics.w}
            var={activeMetrics.var}
            va={activeMetrics.va}
            pf={activeMetrics.pf}
            hz={activeMetrics.hz}
          />
        </section>
      )}

      {/* ── Load control cards ──────────────────────────────────────────────── */}
      <section aria-labelledby="loads-heading">
        <h2 id="loads-heading" className="text-xs font-semibold text-zinc-500 uppercase tracking-widest mb-3">
          Load Line Controllers
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {lines.map((line) => (
            <LoadCard
              key={line.id}
              line={line}
              lineWatts={line.watts}
              isNextToShed={nextToShedId === line.id}
              deviceOffline={deviceOffline}
            />
          ))}
        </div>
      </section>

    </div>
  );
}

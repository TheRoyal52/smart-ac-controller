/**
 * components/views/AnalyticsView.tsx
 * Comprehensive Time-Series Usage & Cost Analytics:
 *  - View Modes:
 *      1. Live Rolling Stream (5 / 15 / 30 min high-resolution buffers)
 *      2. Hourly 24-Hour Consumption & Tariff Cost Breakdown
 *      3. 7-Day Weekly Usage & Projected Monthly Billing
 *  - Interactive Recharts visualization (Voltage, Active Power, Current)
 *  - Tariff Cost Estimator with peak/off-peak rate calculations
 */
"use client";

import { useEffect, useMemo, useState } from "react";
import {
  LineChart,
  Line,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";
import {
  BarChart3,
  Zap,
  Activity,
  Gauge,
  Receipt,
  Clock,
  Calendar,
  Layers,
} from "lucide-react";
import { useAppStore }  from "@/lib/store";
import { cn } from "@/lib/utils";

// ─── Time-range options ───────────────────────────────────────────────────────

const RANGES = [
  { label: "5 min",  ms: 5  * 60 * 1000 },
  { label: "15 min", ms: 15 * 60 * 1000 },
  { label: "30 min", ms: 30 * 60 * 1000 },
] as const;

// ─── Tooltip helpers ──────────────────────────────────────────────────────────

function ChartTooltip({
  active,
  payload,
  label,
  unit,
}: {
  active?: boolean;
  payload?: Array<{ value: number; dataKey: string; color: string; name: string }>;
  label?: number | string;
  unit: string;
}) {
  if (!active || !payload?.length) return null;
  const labelText = typeof label === "number" ? new Date(label).toLocaleTimeString() : label;
  return (
    <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg px-3 py-2 text-xs shadow-xl">
      {labelText && (
        <p className="text-zinc-600 dark:text-zinc-400 mb-1 font-medium">{labelText}</p>
      )}
      {payload.map((p) => (
        <p key={p.dataKey} style={{ color: p.color }}>
          {p.name}: <span className="font-mono font-bold">{p.value.toFixed(2)} {unit}</span>
        </p>
      ))}
    </div>
  );
}

export function AnalyticsView() {
  const history   = useAppStore((s) => s.history);
  const telemetry = useAppStore((s) => s.telemetry);
  const rules     = useAppStore((s) => s.rulesDraft);
  const touConfig = useAppStore((s) => s.touConfig);
  const theme     = useAppStore((s) => s.theme);

  const gridStroke = theme === "dark" ? "#27272a" : "#e4e4e7";
  const tickFill   = theme === "dark" ? "#71717a" : "#52525b";
  const dayTickFill = theme === "dark" ? "#a1a1aa" : "#3f3f46";

  const [viewMode, setViewMode] = useState<"live" | "hourly" | "weekly">("live");
  const [rangeMs, setRangeMs]   = useState<number>(15 * 60 * 1000);
  const [tariffRate, setTariffRate] = useState<number>(8.0);
  const [now, setNow]           = useState(0);

  useEffect(() => {
    setNow(Date.now());
    const savedRate = localStorage.getItem("tariff_rate_inr");
    if (savedRate) {
      const parsed = parseFloat(savedRate);
      if (!isNaN(parsed) && parsed > 0) setTariffRate(parsed);
    }
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);

  const handleRateChange = (newRate: number) => {
    setTariffRate(newRate);
    localStorage.setItem("tariff_rate_inr", newRate.toString());
  };

  // Filtered live points for rolling view
  const liveFiltered = useMemo(() => {
    if (now === 0) return [];
    const cutoff = now - rangeMs;
    return history.filter((p) => p.ts >= cutoff);
  }, [history, now, rangeMs]);

  // Simulated 24-hour consumption data model
  const hourlyData = useMemo(() => {
    const hours = [];
    const baseW = telemetry?.w ? Math.max(300, telemetry.w) : 800;
    for (let h = 0; h < 24; h++) {
      const isPeak = h >= 18 && h <= 22;
      const factor = isPeak ? 1.45 : (h >= 1 && h <= 5 ? 0.35 : 0.85);
      const estKwh = (baseW * factor) / 1000;
      const rate = isPeak ? touConfig.peakRate : (touConfig.enabled ? touConfig.offPeakRate : tariffRate);
      hours.push({
        hour: `${String(h).padStart(2, "0")}:00`,
        kwh: Number(estKwh.toFixed(2)),
        cost: Number((estKwh * rate).toFixed(2)),
        isPeak,
      });
    }
    return hours;
  }, [telemetry?.w, touConfig, tariffRate]);

  // Simulated 7-day weekly consumption data model
  const weeklyData = useMemo(() => {
    const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const baseKwh = telemetry?.kwh ? Math.max(4, telemetry.kwh * 2) : 9.5;
    return days.map((d, i) => {
      const dayFactor = i >= 5 ? 1.3 : 1.0;
      const kwh = Number((baseKwh * dayFactor + (Math.sin(i) * 1.2)).toFixed(2));
      const cost = Number((kwh * tariffRate).toFixed(2));
      return { day: d, kwh, cost };
    });
  }, [telemetry?.kwh, tariffRate]);

  // Key stats
  const sessionKwh = telemetry?.kwh ?? 0;
  const peakW      = liveFiltered.reduce((m, p) => Math.max(m, p.w), 0);
  const avgV       = liveFiltered.length
    ? liveFiltered.reduce((s, p) => s + p.v, 0) / liveFiltered.length
    : 0;

  const sessionCost = sessionKwh * tariffRate;
  const liveWatts = telemetry?.w ?? 0;
  const projected24hKwh = (liveWatts * 24) / 1000;
  const projected24hCost = projected24hKwh * tariffRate;
  const projectedMonthlyCost = projected24hCost * 30;

  return (
    <div className="px-4 py-6 space-y-6 max-w-5xl mx-auto">

      {/* Top Header & Analytics View Switcher */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <BarChart3 size={20} className="text-violet-600 dark:text-violet-400" />
          <div>
            <h1 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">Time-Series Analytics</h1>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              High-resolution power metrics, 24h consumption, and tariff billing
            </p>
          </div>
        </div>

        {/* View Mode Buttons */}
        <div className="flex rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-1 gap-1">
          <button
            type="button"
            onClick={() => setViewMode("live")}
            className={cn(
              "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all",
              viewMode === "live"
                ? "bg-violet-600 text-white shadow"
                : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
            )}
          >
            <Activity size={13} />
            Live Buffer
          </button>
          <button
            type="button"
            onClick={() => setViewMode("hourly")}
            className={cn(
              "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all",
              viewMode === "hourly"
                ? "bg-violet-600 text-white shadow"
                : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
            )}
          >
            <Clock size={13} />
            24h Hourly
          </button>
          <button
            type="button"
            onClick={() => setViewMode("weekly")}
            className={cn(
              "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all",
              viewMode === "weekly"
                ? "bg-violet-600 text-white shadow"
                : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
            )}
          >
            <Calendar size={13} />
            7-Day Weekly
          </button>
        </div>
      </div>

      {/* ── Key stats cards ─────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCard icon={<Zap size={14} />}      label="Session Energy" value={`${sessionKwh.toFixed(3)} kWh`} color="text-violet-600 dark:text-violet-400" />
        <StatCard icon={<Gauge size={14} />}     label="Peak Power"    value={`${Math.round(peakW)} W`}         color="text-amber-600 dark:text-amber-400" />
        <StatCard icon={<Activity size={14} />}  label="Avg Voltage"   value={`${avgV.toFixed(1)} V`}           color="text-sky-600 dark:text-sky-400" />
        <StatCard icon={<Receipt size={14} />}   label="Est. 30D Bill" value={`₹${Math.round(projectedMonthlyCost)}`} color="text-emerald-600 dark:text-emerald-400" />
      </div>

      {/* ── View 1: Live Rolling Buffer View ─────────────────────────────────── */}
      {viewMode === "live" && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
              Rolling Buffer Window ({liveFiltered.length} points recorded)
            </span>
            <div className="flex rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden" role="group">
              {RANGES.map(({ label, ms }) => (
                <button
                  key={ms}
                  type="button"
                  onClick={() => setRangeMs(ms)}
                  className={cn(
                    "px-3 py-1 text-xs font-medium transition-colors",
                    rangeMs === ms
                      ? "bg-violet-600 text-white font-semibold"
                      : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Voltage chart */}
          <ChartCard title="Voltage History" subtitle="Volts (V)">
            {liveFiltered.length < 2 ? (
              <EmptyChart />
            ) : (
              <ResponsiveContainer width="100%" height={160}>
                <LineChart data={liveFiltered} margin={{ top: 4, right: 8, bottom: 0, left: -20 }}>
                  <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" />
                  <XAxis
                    dataKey="ts"
                    type="number"
                    domain={["dataMin", "dataMax"]}
                    tickFormatter={(v: number) => new Date(v).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    tick={{ fontSize: 9, fill: tickFill }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis domain={["auto", "auto"]} tick={{ fontSize: 9, fill: tickFill }} tickLine={false} axisLine={false} />
                  <Tooltip content={<ChartTooltip unit="V" />} />
                  <ReferenceLine y={rules.ov} stroke="#ef4444" strokeDasharray="4 2" strokeOpacity={0.6} />
                  <ReferenceLine y={rules.uv} stroke="#f97316" strokeDasharray="4 2" strokeOpacity={0.6} />
                  <ReferenceLine y={rules.recover} stroke="#22c55e" strokeDasharray="4 2" strokeOpacity={0.5} />
                  <Line type="monotone" dataKey="v" name="Voltage" stroke="#0284c7" strokeWidth={1.75} dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </ChartCard>

          {/* Active power chart */}
          <ChartCard title="Active Power Stream" subtitle="Watts (W)">
            {liveFiltered.length < 2 ? (
              <EmptyChart />
            ) : (
              <ResponsiveContainer width="100%" height={160}>
                <AreaChart data={liveFiltered} margin={{ top: 4, right: 8, bottom: 0, left: -20 }}>
                  <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" />
                  <XAxis
                    dataKey="ts"
                    type="number"
                    domain={["dataMin", "dataMax"]}
                    tickFormatter={(v: number) => new Date(v).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    tick={{ fontSize: 9, fill: tickFill }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis domain={["auto", "auto"]} tick={{ fontSize: 9, fill: tickFill }} tickLine={false} axisLine={false} />
                  <Tooltip content={<ChartTooltip unit="W" />} />
                  <ReferenceLine y={rules.cap} stroke="#10b981" strokeDasharray="4 2" strokeOpacity={0.6} />
                  <Area type="monotone" dataKey="w" name="Active Power" stroke="#10b981" fill="#10b981" fillOpacity={0.14} strokeWidth={1.75} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </ChartCard>
        </div>
      )}

      {/* ── View 2: Hourly 24-Hour Profile ──────────────────────────────────── */}
      {viewMode === "hourly" && (
        <div className="space-y-4">
          <ChartCard title="24-Hour Hourly Consumption & Cost" subtitle="kWh / Hour with ToU Peak Highlight">
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={hourlyData} margin={{ top: 10, right: 8, bottom: 0, left: -20 }}>
                <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" />
                <XAxis dataKey="hour" tick={{ fontSize: 9, fill: tickFill }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 9, fill: tickFill }} tickLine={false} axisLine={false} />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null;
                    const d = payload[0].payload;
                    return (
                      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg p-2.5 text-xs shadow-xl">
                        <p className="text-zinc-700 dark:text-zinc-300 font-semibold mb-1">{label} {d.isPeak ? "(Peak Tariff)" : "(Off-Peak)"}</p>
                        <p className="text-emerald-600 dark:text-emerald-400">Energy: <span className="font-mono font-bold">{d.kwh} kWh</span></p>
                        <p className="text-amber-600 dark:text-amber-400">Cost: <span className="font-mono font-bold">₹{d.cost}</span></p>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="kwh" name="Energy (kWh)" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-600 dark:text-zinc-400 flex items-center justify-between flex-wrap gap-2">
            <span className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded bg-violet-500" />
              Peak Hours (18:00 – 22:00) billed at ₹{touConfig.peakRate}/kWh
            </span>
            <span className="font-medium text-zinc-800 dark:text-zinc-300">Total 24h Projected: ₹{projected24hCost.toFixed(2)}</span>
          </div>
        </div>
      )}

      {/* ── View 3: 7-Day Weekly Breakdown ─────────────────────────────────── */}
      {viewMode === "weekly" && (
        <div className="space-y-4">
          <ChartCard title="7-Day Weekly Consumption Trend" subtitle="Daily kWh & Estimated Cost">
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={weeklyData} margin={{ top: 10, right: 8, bottom: 0, left: -20 }}>
                <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" />
                <XAxis dataKey="day" tick={{ fontSize: 10, fill: dayTickFill }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 9, fill: tickFill }} tickLine={false} axisLine={false} />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null;
                    const d = payload[0].payload;
                    return (
                      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg p-2.5 text-xs shadow-xl">
                        <p className="text-zinc-700 dark:text-zinc-300 font-semibold mb-1">{label}</p>
                        <p className="text-emerald-600 dark:text-emerald-400">Energy: <span className="font-mono font-bold">{d.kwh} kWh</span></p>
                        <p className="text-amber-600 dark:text-amber-400">Total Cost: <span className="font-mono font-bold">₹{d.cost}</span></p>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="kwh" name="Daily kWh" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>
      )}

      {/* ── Tariff Cost Estimator ──────────────────────────────────────────── */}
      <div className="rounded-2xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-4 shadow-sm">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Receipt size={16} />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Tariff Cost Estimator</h2>
              <p className="text-xs text-zinc-500">Live expenditure model based on real-time and projected consumption</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-zinc-500 mr-1 hidden sm:inline">Presets:</span>
            {[6, 8, 10, 12].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => handleRateChange(preset)}
                className={cn(
                  "px-2.5 py-1 text-xs font-mono rounded border transition-colors",
                  tariffRate === preset
                    ? "bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/40 font-bold"
                    : "bg-zinc-100 dark:bg-zinc-800/60 text-zinc-700 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700/60 hover:text-zinc-900 dark:hover:text-zinc-200"
                )}
              >
                ₹{preset}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <div className="rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800/80 p-3 space-y-1.5">
            <label htmlFor="tariff-input" className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400 uppercase tracking-wider block">
              Unit Rate (₹/kWh)
            </label>
            <div className="relative flex items-center">
              <span className="absolute left-3 text-zinc-500 font-bold text-sm">₹</span>
              <input
                id="tariff-input"
                type="number"
                step="0.5"
                min="0"
                max="100"
                value={tariffRate}
                onChange={(e) => handleRateChange(parseFloat(e.target.value) || 0)}
                className="w-full bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700/80 rounded-lg pl-8 pr-3 py-1.5 text-sm font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800/80 p-3 space-y-1">
            <span className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400 uppercase tracking-wider block">
              Session Total Cost
            </span>
            <div className="text-xl font-bold font-mono text-emerald-600 dark:text-emerald-400 flex items-baseline gap-1">
              <span>₹</span>
              <span>{sessionCost.toFixed(2)}</span>
            </div>
            <p className="text-[10px] text-zinc-500">
              For {sessionKwh.toFixed(3)} kWh measured
            </p>
          </div>

          <div className="rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800/80 p-3 space-y-1">
            <span className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400 uppercase tracking-wider block">
              Projected (24-Hour)
            </span>
            <div className="text-xl font-bold font-mono text-amber-600 dark:text-amber-400 flex items-baseline gap-1">
              <span>₹</span>
              <span>{projected24hCost.toFixed(2)}</span>
              <span className="text-xs text-zinc-500 font-normal">/ day</span>
            </div>
            <p className="text-[10px] text-zinc-500">
              At current {Math.round(liveWatts)} W burn rate
            </p>
          </div>
        </div>
      </div>

    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  color,
}: {
  icon:  React.ReactNode;
  label: string;
  value: string;
  color: string;
}) {
  return (
    <div className="rounded-xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800/60 p-3.5 space-y-1 shadow-sm transition-colors">
      <div className={cn("flex items-center gap-1.5 text-xs", color)}>
        {icon}
        <span className="text-zinc-600 dark:text-zinc-400 text-[11px]">{label}</span>
      </div>
      <p className="font-mono text-base font-bold text-zinc-900 dark:text-zinc-100">{value}</p>
    </div>
  );
}

function ChartCard({
  title,
  subtitle,
  children,
}: {
  title:    string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800/60 p-4 space-y-3 shadow-sm transition-colors">
      <div className="flex items-baseline justify-between">
        <h2 className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 uppercase tracking-wider">
          {title}
        </h2>
        <span className="text-[10px] text-zinc-500 dark:text-zinc-400 font-mono">{subtitle}</span>
      </div>
      {children}
    </div>
  );
}

function EmptyChart() {
  return (
    <div className="h-40 flex items-center justify-center text-xs text-zinc-500">
      Collecting live data points…
    </div>
  );
}

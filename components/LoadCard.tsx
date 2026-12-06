/**
 * components/LoadCard.tsx
 * Control card for a single AC load line powered by dedicated PZEM-004T telemetry.
 *
 * Features:
 *  - Real-time parameters from dedicated PZEM sensor (V, I, W, PF, kWh)
 *  - Priority classification: Priority (Protected) vs Normal (Sheds first)
 *  - Specific Daily Energy Quota progress bar with autonomous trip status
 *  - Overload wattage limit indicator
 *  - Sub-500ms toggle switch with optimistic pending spinner and watchdog
 *  - Light and Dark mode styling
 */
"use client";

import { useCallback, useEffect, useRef, useMemo } from "react";
import { toast } from "sonner";
import {
  Zap, AlertTriangle, Loader2, ShieldCheck,
  AlertCircle, Activity, Gauge, Flame,
} from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { useAppStore } from "@/lib/store";
import { formatWatts, formatAmps } from "@/lib/utils";
import { cn } from "@/lib/utils";
import type { LineState, LineReason } from "@/lib/types";

// ─── Reason badge config ──────────────────────────────────────────────────────

const REASON_LABELS: Partial<Record<LineReason, { label: string; className: string }>> = {
  voltage:  { label: "Voltage trip",   className: "text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/20" },
  overload: { label: "Overload trip",  className: "text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/20" },
  panic:    { label: "Panic cutoff",   className: "text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/20" },
  quota:    { label: "Energy limit trip", className: "text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-500/10 border-purple-200 dark:border-purple-500/20" },
};

interface LoadCardProps {
  line:          LineState;
  lineWatts?:    number;
  isNextToShed?: boolean;
  deviceOffline: boolean;
}

export function LoadCard({
  line,
  lineWatts,
  isNextToShed = false,
  deviceOffline,
}: LoadCardProps) {
  const setLinePending = useAppStore((s) => s.setLinePending);
  const rulesDraft     = useAppStore((s) => s.rulesDraft);
  const telemetry      = useAppStore((s) => s.telemetry);
  const anomalies      = useAppStore((s) => s.anomalies);
  const mqttClient     = useAppStore((s) => s.mqttClient);
  const deviceId       = process.env.NEXT_PUBLIC_DEVICE_ID ?? "esp32_01";

  const pendingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const lineIdx = line.id - 1;
  const isPriorityLine = rulesDraft.priority[0] === line.id;

  // Real-time metrics from dedicated PZEM sensor (if available) or line estimate
  const pzem = line.metrics ?? telemetry?.lines?.find((m) => m.id === line.id);
  const activeW   = pzem ? pzem.w : (lineWatts ?? (line.on ? 500 : 0));
  const activeI   = pzem ? pzem.i : (line.on ? activeW / (telemetry?.v || 230) : 0);
  const activeKwh = pzem ? pzem.kwh : (telemetry ? telemetry.kwh * (line.id === 1 ? 0.58 : 0.42) : 0);

  // Overload wattage limit for this line
  const linePowerCap = rulesDraft.lineCaps[lineIdx] ?? 0;
  const isOverloadWarning = linePowerCap > 0 && activeW >= linePowerCap * 0.9;

  // Specific energy limit for this line
  const lineEnergyQuota = rulesDraft.quotas[lineIdx] ?? 0;
  const quotaPercent = lineEnergyQuota > 0 ? Math.min(100, (activeKwh / lineEnergyQuota) * 100) : 0;
  const isQuota80 = lineEnergyQuota > 0 && quotaPercent >= 80 && quotaPercent < 95;
  const isQuota95 = lineEnergyQuota > 0 && quotaPercent >= 95;
  const isQuotaTripped = line.reason === "quota" || (lineEnergyQuota > 0 && activeKwh >= lineEnergyQuota);

  // Check recent anomalies on this line
  const recentAnomaly = useMemo(() => {
    return anomalies.find((a) => a.lineId === line.id && Date.now() - a.ts < 5 * 60 * 1000);
  }, [anomalies, line.id]);

  // ── PENDING flow ──────────────────────────────────────────────────────────
  const handleToggle = useCallback(() => {
    if (deviceOffline || line.pending) return;

    setLinePending(line.id, true);

    const targetOn = !line.on;
    const targetState = targetOn ? "ON" : "OFF";
    const payload = JSON.stringify({
      on: targetOn,
      state: targetState,
    });

    const topics = Array.from(new Set([
      `panel/${deviceId}/line/${line.id}/cmd`,
      `panel/esp32_01/line/${line.id}/cmd`,
      `panel/esp01/line/${line.id}/cmd`,
    ]));

    if (mqttClient?.connected) {
      topics.forEach((t) => {
        mqttClient.publish(t, payload, { qos: 1 });
      });
    } else {
      setLinePending(line.id, false);
      toast.error(`${line.name}: Not connected to broker`);
      return;
    }

    pendingTimerRef.current = setTimeout(() => {
      setLinePending(line.id, false);
      toast.error(`${line.name}: Device did not respond — try again`);
      pendingTimerRef.current = null;
    }, 2000);
  }, [line, deviceOffline, setLinePending, mqttClient, deviceId]);

  useEffect(() => {
    if (!line.pending && pendingTimerRef.current) {
      clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = null;
    }
  }, [line.pending]);

  useEffect(() => {
    return () => {
      if (pendingTimerRef.current) clearTimeout(pendingTimerRef.current);
    };
  }, []);

  const disabled  = deviceOffline || line.pending;
  const reasonCfg = line.on ? null : REASON_LABELS[line.reason] ?? null;

  return (
    <article
      id={`load-card-${line.id}`}
      aria-label={`${line.name}: ${line.on ? "ON" : "OFF"}`}
      className={cn(
        "relative flex flex-col gap-3.5 rounded-2xl p-4 sm:p-5",
        "bg-white dark:bg-zinc-900/80 border transition-all duration-300 shadow-sm",
        line.on
          ? isPriorityLine
            ? "border-emerald-500/50 dark:border-emerald-500/40 shadow-emerald-500/5 ring-1 ring-emerald-500/20"
            : "border-sky-500/40 dark:border-sky-500/30"
          : "border-zinc-200 dark:border-zinc-800/60",
        isNextToShed && line.on && "border-amber-500/60 ring-2 ring-amber-500/20",
        deviceOffline && "opacity-60",
      )}
    >
      {/* Top badges bar */}
      <div className="flex items-center justify-between gap-1 flex-wrap">
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold border",
            isPriorityLine
              ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30"
              : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700/60"
          )}
        >
          {isPriorityLine ? (
            <>
              <ShieldCheck size={11} className="text-emerald-500" />
              <span>Priority Load (Protected)</span>
            </>
          ) : (
            <>
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              <span>Normal Load (Shed First)</span>
            </>
          )}
        </span>

        <div className="flex items-center gap-1">
          {/* Overload warning */}
          {isOverloadWarning && line.on && (
            <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold bg-red-50 dark:bg-red-500/20 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-500/40 animate-pulse">
              <Flame size={10} />
              Near Wattage Cap
            </span>
          )}

          {/* Next to shed badge */}
          {isNextToShed && line.on && (
            <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold bg-amber-50 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-500/40 animate-pulse">
              <AlertTriangle size={10} />
              Next to shed
            </span>
          )}
        </div>
      </div>

      {/* Header row: name + ON/OFF state badge */}
      <div className="flex items-center justify-between gap-2 mt-0.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            aria-hidden
            className={cn(
              "flex items-center justify-center w-8 h-8 rounded-xl shrink-0 transition-colors",
              line.on
                ? "bg-emerald-50 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400"
                : "bg-zinc-100 dark:bg-zinc-800 text-zinc-400",
            )}
          >
            <Zap size={16} />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-bold truncate text-zinc-900 dark:text-zinc-100 block">
                {line.name}
              </span>
              <span className={cn(
                "text-[10px] font-bold px-1.5 py-0.5 rounded border leading-none",
                isPriorityLine
                  ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/40"
                  : "bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-500/40"
              )}>
                {isPriorityLine ? "Priority" : "Normal"}
              </span>
            </div>
            <span className="text-[10px] text-zinc-500 dark:text-zinc-400 font-mono">
              Sensor: PZEM-{line.id} {pzem ? `(V: ${pzem.v.toFixed(1)}V)` : ""}
            </span>
          </div>
        </div>

        {/* State badge */}
        <span
          className={cn(
            "shrink-0 inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider border",
            line.on
              ? "bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30"
              : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700/40",
          )}
        >
          {line.on ? "ON" : "OFF"}
        </span>
      </div>

      {/* Real-time PZEM Measurement Grid for this line */}
      <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200/80 dark:border-zinc-800/80 text-xs">
        <div>
          <span className="text-[10px] text-zinc-500 dark:text-zinc-400 block">Active Power</span>
          <span className="font-mono font-bold text-zinc-900 dark:text-white text-sm">
            {line.on ? `${Math.round(activeW)} W` : "0 W"}
          </span>
        </div>
        <div>
          <span className="text-[10px] text-zinc-500 dark:text-zinc-400 block">Current</span>
          <span className="font-mono font-bold text-amber-600 dark:text-amber-400 text-sm">
            {line.on ? `${activeI.toFixed(2)} A` : "0.00 A"}
          </span>
        </div>
        <div>
          <span className="text-[10px] text-zinc-500 dark:text-zinc-400 block">Energy Used</span>
          <span className="font-mono font-bold text-violet-600 dark:text-violet-400 text-sm">
            {activeKwh.toFixed(3)} <span className="text-[10px] font-normal">kWh</span>
          </span>
        </div>
      </div>

      {/* Trip Reason / Anomaly flag if turned off */}
      {!line.on && reasonCfg && (
        <div>
          <span className={cn("inline-flex items-center rounded-md px-2.5 py-1 text-xs border font-semibold", reasonCfg.className)}>
            {reasonCfg.label}
          </span>
        </div>
      )}

      {/* Per-Line Daily Energy Quota Progress Bar & Trip Alert */}
      {lineEnergyQuota > 0 && (
        <div className="space-y-1 pt-1 border-t border-zinc-100 dark:border-zinc-800/60">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-zinc-500 font-medium">Daily Energy Limit</span>
            <span className={cn(
              "font-mono font-bold",
              isQuotaTripped ? "text-red-500 font-black" : isQuota95 ? "text-red-500" : isQuota80 ? "text-amber-500" : "text-zinc-700 dark:text-zinc-300"
            )}>
              {activeKwh.toFixed(2)} / {lineEnergyQuota} kWh ({Math.round(quotaPercent)}%)
            </span>
          </div>
          <div className="h-2 w-full bg-zinc-100 dark:bg-zinc-800 rounded-full overflow-hidden">
            <div
              className={cn(
                "h-full rounded-full transition-all duration-500",
                isQuotaTripped ? "bg-red-500" : isQuota95 ? "bg-red-500" : isQuota80 ? "bg-amber-400" : "bg-emerald-500"
              )}
              style={{ width: `${quotaPercent}%` }}
            />
          </div>
          {isQuotaTripped && (
            <p className="text-[10px] text-red-500 font-bold flex items-center gap-1">
              <AlertCircle size={11} />
              100% Energy Limit Reached — Circuit Tripped
            </p>
          )}
          {isQuota95 && !isQuotaTripped && (
            <p className="text-[10px] text-red-500 font-semibold flex items-center gap-1">
              <AlertCircle size={11} />
              Critical: 95% quota reached — relay trips at {lineEnergyQuota} kWh
            </p>
          )}
          {isQuota80 && !isQuota95 && !isQuotaTripped && (
            <p className="text-[10px] text-amber-500 flex items-center gap-1">
              <AlertTriangle size={11} />
              Warning: 80% daily quota buffer reached
            </p>
          )}
        </div>
      )}

      {/* Toggle switch row */}
      <div className="flex items-center justify-between gap-3 mt-auto pt-2.5 border-t border-zinc-100 dark:border-zinc-800/60">
        <span className="text-xs text-zinc-500">
          {disabled && !line.pending ? "Offline" : line.pending ? "Confirming with ESP32…" : line.on ? "Relay engaged" : "Relay isolated"}
        </span>

        <div className="relative flex items-center">
          <Switch
            checked={line.on}
            onCheckedChange={handleToggle}
            disabled={disabled}
            aria-label={`Toggle ${line.name}`}
            size="default"
          />
          {line.pending && (
            <span
              className="absolute inset-0 flex items-center justify-center bg-white/60 dark:bg-black/40 rounded-full"
              aria-live="polite"
              aria-label="Waiting for device confirmation"
            >
              <Loader2
                size={16}
                className="animate-spin text-emerald-500"
                aria-hidden
              />
            </span>
          )}
        </div>
      </div>
    </article>
  );
}

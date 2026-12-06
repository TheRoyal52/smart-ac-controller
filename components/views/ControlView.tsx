/**
 * components/views/ControlView.tsx
 * Control view — configure 2-line priority selection, line names,
 * power caps, daily quotas, Time-of-Use (ToU) scheduling, and Local LAN Fallback.
 */
"use client";

import { useState, useCallback } from "react";
import { toast } from "sonner";
import {
  Settings2, RotateCcw, Check, X,
  ZapOff, AlertTriangle, ShieldCheck,
  Clock, Wifi, ArrowUpDown, Zap,
  Radio,
} from "lucide-react";
import { Input }     from "@/components/ui/input";
import { Label }     from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Button }    from "@/components/ui/button";
import { Switch }    from "@/components/ui/switch";
import { PriorityList } from "@/components/PriorityList";
import { useAppStore }  from "@/lib/store";
import { validateRules } from "@/lib/utils";
import { cn } from "@/lib/utils";

const MAX_NAME_LEN = 16;

export function ControlView() {
  const lines        = useAppStore((s) => s.lines);
  const rulesDraft   = useAppStore((s) => s.rulesDraft);
  const rulesApplied = useAppStore((s) => s.rulesApplied);
  const setRulesDraft  = useAppStore((s) => s.setRulesDraft);
  const resetRulesDraft = useAppStore((s) => s.resetRulesDraft);
  const setPriorityLine = useAppStore((s) => s.setPriorityLine);
  const setLineName    = useAppStore((s) => s.setLineName);
  const resetLineNames = useAppStore((s) => s.resetLineNames);
  const touConfig    = useAppStore((s) => s.touConfig);
  const setTouConfig = useAppStore((s) => s.setTouConfig);
  const lanConfig    = useAppStore((s) => s.lanConfig);
  const setLanConfig = useAppStore((s) => s.setLanConfig);
  const mqttClient   = useAppStore((s) => s.mqttClient);
  const deviceStatus = useAppStore((s) => s.deviceStatus);
  const deviceId     = process.env.NEXT_PUBLIC_DEVICE_ID ?? "esp32_01";

  const [nameErrors, setNameErrors] = useState<Record<number, string>>({});

  // Current Priority Line is index 0 of priority array
  const currentPriorityId = rulesDraft.priority[0] === 2 ? 2 : 1;

  // ── Line name validation ───────────────────────────────────────────────────

  const handleNameChange = useCallback(
    (id: number, raw: string) => {
      const trimmed = raw.trimStart();
      setNameErrors((prev) => {
        const next = { ...prev };
        if (trimmed.length > MAX_NAME_LEN) {
          next[id] = `Max ${MAX_NAME_LEN} chars`;
        } else {
          delete next[id];
        }
        return next;
      });
      if (raw.length <= MAX_NAME_LEN) {
        setLineName(id, raw);
      }
    },
    [setLineName],
  );

  const handleNameBlur = useCallback(
    (id: number, raw: string) => {
      setLineName(id, raw.trim());
      setNameErrors((prev) => { const n = { ...prev }; delete n[id]; return n; });
    },
    [setLineName],
  );

  // ── Priority reorder ──────────────────────────────────────────────────────

  const handleReorder = useCallback(
    (newOrder: number[]) => {
      setRulesDraft({ priority: newOrder });
    },
    [setRulesDraft],
  );

  // ── Apply rules ───────────────────────────────────────────────────────────

  const validationErrors = validateRules(rulesDraft);
  const hasErrors        = validationErrors.length > 0;
  const isDirty          = JSON.stringify(rulesDraft) !== JSON.stringify(rulesApplied);

  const handleApply = useCallback(() => {
    if (hasErrors) return;

    if (!mqttClient?.connected) {
      toast.error("Not connected to broker — cannot publish rules");
      return;
    }

    const topic = `panel/${deviceId}/config/rules`;
    mqttClient.publish(
      topic,
      JSON.stringify(rulesDraft),
      { qos: 1, retain: true },
    );
    toast.success("Rules published — waiting for device confirmation…");
  }, [hasErrors, mqttClient, deviceId, rulesDraft]);

  const line1 = lines.find((l) => l.id === 1);
  const line2 = lines.find((l) => l.id === 2);

  return (
    <div className="px-4 py-6 space-y-8 max-w-2xl mx-auto">

      {/* Page header */}
      <div className="flex items-center gap-3">
        <Settings2 size={20} className="text-emerald-500 dark:text-emerald-400" />
        <div>
          <h1 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">Control & Configuration</h1>
          <p className="text-xs text-zinc-500">
            2-Line priority selection, power caps, energy quotas, and automation rules
          </p>
        </div>
      </div>

      {/* ── Section 1: 2-Line Priority Line Selection ────────────────────────── */}
      <section aria-labelledby="priority-selection-heading" className="space-y-3">
        <div>
          <h2 id="priority-selection-heading" className="text-sm font-semibold text-zinc-900 dark:text-zinc-200 flex items-center gap-2">
            <ShieldCheck size={16} className="text-emerald-500" />
            Priority Line Selection (2 Lines)
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Select which AC circuit is the <strong>Priority Line</strong> (protected, last to shed)
            and which is the <strong>Normal Line</strong> (first to shed during grid overloads).
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          {/* Option A: Line 1 is Priority */}
          <button
            type="button"
            onClick={() => setPriorityLine(1)}
            className={cn(
              "text-left p-4 rounded-2xl border transition-all relative overflow-hidden shadow-sm",
              currentPriorityId === 1
                ? "bg-emerald-50 dark:bg-emerald-950/20 border-emerald-500/60 ring-2 ring-emerald-500/20"
                : "bg-white dark:bg-zinc-900/80 border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700"
            )}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-zinc-900 dark:text-zinc-200">
                {line1?.name ?? "Line 1"} is Priority
              </span>
              <span className={cn(
                "w-4 h-4 rounded-full border flex items-center justify-center text-[10px]",
                currentPriorityId === 1
                  ? "border-emerald-500 bg-emerald-500 text-white font-bold"
                  : "border-zinc-400 dark:border-zinc-600"
              )}>
                {currentPriorityId === 1 && "✓"}
              </span>
            </div>
            <div className="space-y-1 text-xs">
              <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-medium">
                <Zap size={12} />
                <span>Priority: {line1?.name ?? "Line 1"} (Protected)</span>
              </div>
              <div className="flex items-center gap-1.5 text-zinc-500 dark:text-zinc-400">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                <span>Normal: {line2?.name ?? "Line 2"} (Sheds first)</span>
              </div>
            </div>
          </button>

          {/* Option B: Line 2 is Priority */}
          <button
            type="button"
            onClick={() => setPriorityLine(2)}
            className={cn(
              "text-left p-4 rounded-2xl border transition-all relative overflow-hidden shadow-sm",
              currentPriorityId === 2
                ? "bg-emerald-50 dark:bg-emerald-950/20 border-emerald-500/60 ring-2 ring-emerald-500/20"
                : "bg-white dark:bg-zinc-900/80 border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700"
            )}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-zinc-900 dark:text-zinc-200">
                {line2?.name ?? "Line 2"} is Priority
              </span>
              <span className={cn(
                "w-4 h-4 rounded-full border flex items-center justify-center text-[10px]",
                currentPriorityId === 2
                  ? "border-emerald-500 bg-emerald-500 text-white font-bold"
                  : "border-zinc-400 dark:border-zinc-600"
              )}>
                {currentPriorityId === 2 && "✓"}
              </span>
            </div>
            <div className="space-y-1 text-xs">
              <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-medium">
                <Zap size={12} />
                <span>Priority: {line2?.name ?? "Line 2"} (Protected)</span>
              </div>
              <div className="flex items-center gap-1.5 text-zinc-500 dark:text-zinc-400">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                <span>Normal: {line1?.name ?? "Line 1"} (Sheds first)</span>
              </div>
            </div>
          </button>
        </div>

        {/* Drag-and-drop sortable ranking visualizer */}
        <div className="pt-2">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
              Drag-and-Drop Priority Queue:
            </span>
            <span className="text-[11px] text-zinc-500">
              Drag handle to invert ranking
            </span>
          </div>
          <PriorityList
            lines={lines}
            priority={rulesDraft.priority}
            onReorder={handleReorder}
          />
        </div>
      </section>

      <Separator className="bg-zinc-200 dark:bg-zinc-800" />

      {/* ── Section 2: Line Names ───────────────────────────────────────────── */}
      <section aria-labelledby="names-heading">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 id="names-heading" className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Line Friendly Names
            </h2>
            <p className="text-xs text-zinc-500">
              Stored locally on this device (max 16 chars).
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={resetLineNames}
            className="text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 gap-1.5 text-xs"
            aria-label="Reset all line names to defaults"
          >
            <RotateCcw size={13} />
            Reset names
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {lines.map((line) => (
            <div key={line.id} className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label
                  htmlFor={`name-input-${line.id}`}
                  className="text-xs text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5 font-medium"
                >
                  Line {line.id}
                  {rulesDraft.priority[0] === line.id ? (
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20">(Priority)</span>
                  ) : (
                    <span className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20">(Normal)</span>
                  )}
                </Label>
              </div>
              <div className="relative">
                <Input
                  id={`name-input-${line.id}`}
                  value={line.name}
                  onChange={(e) => handleNameChange(line.id, e.target.value)}
                  onBlur={(e) => handleNameBlur(line.id, e.target.value)}
                  maxLength={MAX_NAME_LEN + 1}
                  placeholder={`Line ${line.id}`}
                  className={cn(
                    "bg-zinc-50 dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 pr-12",
                    nameErrors[line.id] && "border-red-500 focus-visible:ring-red-500",
                  )}
                  aria-describedby={nameErrors[line.id] ? `name-error-${line.id}` : undefined}
                  aria-invalid={!!nameErrors[line.id]}
                />
                <span
                  className={cn(
                    "absolute right-3 top-1/2 -translate-y-1/2 text-[10px] tabular-nums",
                    line.name.length > MAX_NAME_LEN ? "text-red-500" : "text-zinc-400",
                  )}
                  aria-hidden
                >
                  {line.name.length}/{MAX_NAME_LEN}
                </span>
              </div>
              {nameErrors[line.id] && (
                <p id={`name-error-${line.id}`} role="alert" className="text-[11px] text-red-500">
                  {nameErrors[line.id]}
                </p>
              )}
            </div>
          ))}
        </div>
      </section>

      <Separator className="bg-zinc-200 dark:bg-zinc-800" />

      {/* ── Section 3: Power Caps & Daily Quotas ─────────────────────────────── */}
      <section aria-labelledby="caps-heading">
        <h2 id="caps-heading" className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-1">
          Power Caps & Energy Quotas
        </h2>
        <p className="text-xs text-zinc-500 mb-4">
          Hardware wattage thresholds and daily consumption ceilings.
        </p>

        {/* Global caps */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5">
          <div className="space-y-1.5 p-3.5 rounded-xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 shadow-sm">
            <Label htmlFor="cap-grid" className="text-xs font-semibold text-sky-600 dark:text-sky-400">
              Global Grid Active Cap (W)
            </Label>
            <Input
              id="cap-grid"
              type="number"
              min={0}
              max={20000}
              value={rulesDraft.cap}
              onChange={(e) => setRulesDraft({ cap: Number(e.target.value) })}
              className="bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 font-mono"
            />
            <p className="text-[10px] text-zinc-500">
              Stage 1 sheds Normal line; Stage 2 cuts Priority after 2.5s if still &gt; cap. Auto-recovers at cap − 100 W.
            </p>
          </div>
          <div className="space-y-1.5 p-3.5 rounded-xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 shadow-sm">
            <Label htmlFor="cap-inverter" className="text-xs font-semibold text-amber-600 dark:text-amber-400">
              Global Inverter/Solar Cap (W)
            </Label>
            <Input
              id="cap-inverter"
              type="number"
              min={0}
              max={20000}
              value={rulesDraft.capInverter}
              onChange={(e) => setRulesDraft({ capInverter: Number(e.target.value) })}
              className="bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 font-mono"
            />
            <p className="text-[10px] text-zinc-500">
              Enforces stricter limits when telemetry source is "inverter".
            </p>
          </div>
        </div>

        {/* Per-line instantaneous power caps & daily quotas */}
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400 px-1 font-semibold">
            <span>Per-Line Controls (2 Lines)</span>
            <span>Instantaneous Cap (W) | Daily Quota (kWh)</span>
          </div>

          {lines.map((line, idx) => (
            <div
              key={line.id}
              className="p-3 rounded-xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 shadow-sm grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-3"
            >
              <div className="flex items-center gap-2">
                <ZapOff size={14} className="text-zinc-400 shrink-0" />
                <div>
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 block truncate">
                    {line.name}
                  </span>
                  <span className="text-[10px] text-zinc-500">
                    {rulesDraft.priority[0] === line.id ? "Priority Line" : "Normal Line"}
                  </span>
                </div>
              </div>

              <div className="hidden sm:block w-px h-8 bg-zinc-200 dark:bg-zinc-800" aria-hidden />

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label htmlFor={`line-cap-${line.id}`} className="text-[10px] text-zinc-600 dark:text-zinc-400 block mb-1 font-medium">
                    Max Watts (0=off)
                  </Label>
                  <Input
                    id={`line-cap-${line.id}`}
                    type="number"
                    min={0}
                    max={10000}
                    aria-label={`${line.name} power cap`}
                    value={rulesDraft.lineCaps[idx] ?? 0}
                    onChange={(e) => {
                      const caps = [...rulesDraft.lineCaps];
                      caps[idx] = Number(e.target.value);
                      setRulesDraft({ lineCaps: caps });
                    }}
                    className="bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 text-xs font-mono h-8"
                    placeholder="W"
                  />
                </div>
                <div>
                  <Label htmlFor={`line-quota-${line.id}`} className="text-[10px] text-zinc-600 dark:text-zinc-400 block mb-1 font-medium">
                    Daily Quota (0=off)
                  </Label>
                  <Input
                    id={`line-quota-${line.id}`}
                    type="number"
                    min={0}
                    max={1000}
                    step={0.1}
                    aria-label={`${line.name} daily kWh quota`}
                    value={rulesDraft.quotas[idx] ?? 0}
                    onChange={(e) => {
                      const quotas = [...rulesDraft.quotas];
                      quotas[idx] = Number(e.target.value);
                      setRulesDraft({ quotas });
                    }}
                    className="bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 text-xs font-mono h-8"
                    placeholder="kWh"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <Separator className="bg-zinc-200 dark:bg-zinc-800" />

      {/* ── Section 4: Time-of-Use (ToU) Scheduling ─────────────────────────── */}
      <section aria-labelledby="tou-heading" className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock size={16} className="text-violet-500" />
            <h2 id="tou-heading" className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Time-of-Use (ToU) Scheduling
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-zinc-600 dark:text-zinc-400 font-medium">Enable</span>
            <Switch
              checked={touConfig.enabled}
              onCheckedChange={(enabled) => setTouConfig({ enabled })}
              aria-label="Toggle Time of Use Scheduling"
            />
          </div>
        </div>

        <p className="text-xs text-zinc-500">
          Configure peak tariff hours and automatically shed normal priority loads to reduce electric bills.
        </p>

        <div className={cn("grid grid-cols-1 sm:grid-cols-2 gap-3", !touConfig.enabled && "opacity-50 pointer-events-none")}>
          <div className="space-y-1.5 p-3.5 rounded-xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 shadow-sm">
            <Label className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">Peak Window (Start - End)</Label>
            <div className="grid grid-cols-2 gap-2">
              <Input
                type="time"
                value={touConfig.peakStart}
                onChange={(e) => setTouConfig({ peakStart: e.target.value })}
                className="bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 text-xs font-mono"
              />
              <Input
                type="time"
                value={touConfig.peakEnd}
                onChange={(e) => setTouConfig({ peakEnd: e.target.value })}
                className="bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 text-xs font-mono"
              />
            </div>
          </div>

          <div className="space-y-1.5 p-3.5 rounded-xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 shadow-sm">
            <Label className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">Tariff Rates (₹/kWh)</Label>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Input
                  type="number"
                  step="0.5"
                  value={touConfig.peakRate}
                  onChange={(e) => setTouConfig({ peakRate: Number(e.target.value) })}
                  className="bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 text-xs font-mono"
                  placeholder="Peak"
                />
                <span className="text-[10px] text-zinc-500 font-medium mt-0.5 block">Peak Rate</span>
              </div>
              <div>
                <Input
                  type="number"
                  step="0.5"
                  value={touConfig.offPeakRate}
                  onChange={(e) => setTouConfig({ offPeakRate: Number(e.target.value) })}
                  className="bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 text-xs font-mono"
                  placeholder="Off-Peak"
                />
                <span className="text-[10px] text-zinc-500 font-medium mt-0.5 block">Off-Peak Rate</span>
              </div>
            </div>
          </div>
        </div>

        <div className={cn(
          "flex items-center justify-between p-3.5 rounded-xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 shadow-sm",
          !touConfig.enabled && "opacity-50 pointer-events-none"
        )}>
          <div>
            <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Auto-Shed Normal Line During Peak
            </p>
            <p className="text-[11px] text-zinc-500">
              Automatically cuts the normal load circuit when peak rate starts.
            </p>
          </div>
          <Switch
            checked={touConfig.autoShedNormalInPeak}
            onCheckedChange={(autoShedNormalInPeak) => setTouConfig({ autoShedNormalInPeak })}
            aria-label="Auto shed normal load during peak"
          />
        </div>
      </section>

      <Separator className="bg-zinc-200 dark:bg-zinc-800" />

      {/* ── Section 5: Local LAN Fallback ───────────────────────────────────── */}
      <section aria-labelledby="lan-heading" className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Wifi size={16} className="text-sky-500" />
            <h2 id="lan-heading" className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Local LAN Direct Fallback
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-zinc-600 dark:text-zinc-400 font-medium">Fallback</span>
            <Switch
              checked={lanConfig.enabled}
              onCheckedChange={(enabled) => setLanConfig({ enabled })}
              aria-label="Toggle LAN Fallback"
            />
          </div>
        </div>

        <p className="text-xs text-zinc-500">
          Connects directly to the ESP32 WebSocket server on your local Wi-Fi router if cloud internet drops.
        </p>

        <div className={cn("space-y-2 p-3.5 rounded-xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 shadow-sm", !lanConfig.enabled && "opacity-50 pointer-events-none")}>
          <Label htmlFor="lan-url-input" className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
            ESP32 Local WebSocket URL
          </Label>
          <div className="flex gap-2">
            <Input
              id="lan-url-input"
              value={lanConfig.lanUrl}
              onChange={(e) => setLanConfig({ lanUrl: e.target.value })}
              placeholder="ws://192.168.1.100:81 or ws://esp32_01.local:81"
              className="bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 text-xs font-mono"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                toast.info(`Local LAN route set to ${lanConfig.lanUrl}`);
              }}
              className="border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 text-xs"
            >
              Test
            </Button>
          </div>
          <p className="text-[10px] text-zinc-500">
            Status: {lanConfig.isUsingLan ? "Connected via Local LAN" : "Standby (Cloud MQTT Active)"}
          </p>
        </div>
      </section>

      <Separator className="bg-zinc-200 dark:bg-zinc-800" />

      {/* ── Validation errors ───────────────────────────────────────────────── */}
      {hasErrors && (
        <div
          role="alert"
          className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 space-y-1"
        >
          <div className="flex items-center gap-2 text-red-600 dark:text-red-400 mb-2">
            <AlertTriangle size={14} />
            <span className="text-xs font-semibold">Validation errors</span>
          </div>
          {validationErrors.map((err) => (
            <p key={err} className="text-xs text-red-600 dark:text-red-300">• {err}</p>
          ))}
        </div>
      )}

      {/* ── Apply / Discard ─────────────────────────────────────────────────── */}
      <div className="flex gap-3 pt-2">
        <Button
          id="discard-rules-btn"
          variant="outline"
          onClick={resetRulesDraft}
          disabled={!isDirty}
          className="flex-1 border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 gap-2 font-medium"
        >
          <X size={14} />
          Discard
        </Button>
        <Button
          id="apply-rules-btn"
          onClick={handleApply}
          disabled={hasErrors || !isDirty || deviceStatus === "offline"}
          className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white gap-2 font-semibold shadow-sm"
        >
          <Check size={14} />
          Apply
        </Button>
      </div>
      {deviceStatus === "offline" && (
        <p className="text-xs text-amber-600 dark:text-amber-400 text-center">
          Device is offline — rules will be applied when it reconnects
        </p>
      )}

    </div>
  );
}

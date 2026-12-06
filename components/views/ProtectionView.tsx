/**
 * components/views/ProtectionView.tsx
 * Multi-layer Hardware Protection Configuration:
 *  1. Voltage Fluctuation Protection (Over-Voltage, Under-Voltage, Hysteresis Recovery, Hold & Stagger)
 *  2. Active Power Overload Protection (Global Grid/Inverter caps & Per-Line Overload Wattage Cutoffs)
 *  3. Specific Energy Limit Protection (Per-Line kWh ceilings with autonomous relay trip)
 *  4. Hysteresis band vector visualizer
 *  5. Full Light & Dark mode support
 */
"use client";

import { useCallback } from "react";
import { toast } from "sonner";
import {
  ShieldCheck, Check, X, AlertTriangle,
  ZapOff, BatteryCharging, AlertOctagon,
  Flame, BatteryWarning, ShieldAlert,
} from "lucide-react";
import { Slider }    from "@/components/ui/slider";
import { Label }     from "@/components/ui/label";
import { Input }     from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Button }    from "@/components/ui/button";
import { HysteresisVisual } from "@/components/HysteresisVisual";
import { useAppStore }      from "@/lib/store";
import { validateRules }    from "@/lib/utils";
import { cn }               from "@/lib/utils";

export function ProtectionView() {
  const telemetry    = useAppStore((s) => s.telemetry);
  const lines        = useAppStore((s) => s.lines);
  const rulesDraft   = useAppStore((s) => s.rulesDraft);
  const rulesApplied = useAppStore((s) => s.rulesApplied);
  const setRulesDraft   = useAppStore((s) => s.setRulesDraft);
  const resetRulesDraft = useAppStore((s) => s.resetRulesDraft);
  const mqttClient   = useAppStore((s) => s.mqttClient);
  const deviceStatus = useAppStore((s) => s.deviceStatus);
  const deviceId     = process.env.NEXT_PUBLIC_DEVICE_ID ?? "esp32_01";

  const validationErrors = validateRules(rulesDraft);
  const hasErrors        = validationErrors.length > 0;
  const isDirty          = JSON.stringify(rulesDraft) !== JSON.stringify(rulesApplied);

  const line1 = lines.find((l) => l.id === 1);
  const line2 = lines.find((l) => l.id === 2);

  // Line 1 and Line 2 PZEM readings
  const line1Pzem = telemetry?.lines?.find((l) => l.id === 1);
  const line2Pzem = telemetry?.lines?.find((l) => l.id === 2);

  const line1Kwh = line1Pzem?.kwh ?? (telemetry ? telemetry.kwh * 0.58 : 0);
  const line2Kwh = line2Pzem?.kwh ?? (telemetry ? telemetry.kwh * 0.42 : 0);

  const isLine1Priority = rulesDraft.priority[0] === 1;
  const isLine2Priority = rulesDraft.priority[0] === 2;

  const handleApply = useCallback(() => {
    if (hasErrors) return;
    if (!mqttClient?.connected) {
      toast.error("Not connected to broker");
      return;
    }
    mqttClient.publish(
      `panel/${deviceId}/config/rules`,
      JSON.stringify(rulesDraft),
      { qos: 1, retain: true },
    );
    toast.success("Protection & overload rules published to ESP32 flash!");
  }, [hasErrors, mqttClient, deviceId, rulesDraft]);

  return (
    <div className="px-4 py-6 space-y-8 max-w-4xl mx-auto">

      {/* Page header */}
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-500 dark:text-emerald-400 flex items-center justify-center">
          <ShieldAlert size={22} />
        </div>
        <div>
          <h1 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">Protection & Safety Limits</h1>
          <p className="text-xs text-zinc-500">
            Hardware-enforced overvoltage, active power overload & daily energy quota trip thresholds
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-8">
        {/* Left column: Protection controls */}
        <div className="space-y-8">

          {/* ── Section 1: Overload Protection ─────────────────────────────── */}
          <section aria-labelledby="overload-heading" className="space-y-4">
            <div className="flex items-center gap-2">
              <Flame size={18} className="text-amber-500" />
              <h2 id="overload-heading" className="text-sm font-bold text-zinc-900 dark:text-zinc-100 uppercase tracking-wider">
                Active Power Overload Protection
              </h2>
            </div>
            <p className="text-xs text-zinc-500 -mt-2">
              Trips relays or initiates autonomous priority load shedding when power demands exceed circuit capacity.
            </p>

            {/* Global Grid & Inverter Overload Caps */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="p-3.5 rounded-2xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-1.5">
                <Label htmlFor="grid-cap-input" className="text-xs font-semibold text-sky-600 dark:text-sky-400">
                  Global Grid Cap (W)
                </Label>
                <Input
                  id="grid-cap-input"
                  type="number"
                  min={100}
                  max={20000}
                  value={rulesDraft.cap}
                  onChange={(e) => setRulesDraft({ cap: Number(e.target.value) })}
                  className="bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 font-mono text-sm"
                />
                <p className="text-[10px] text-zinc-500">
                  Stage 1 sheds Normal line first; waits 2.5s before Stage 2 cuts Priority if still &gt; cap. Auto-recovers at cap − 100 W.
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-1.5">
                <Label htmlFor="inv-cap-input" className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                  Inverter / Backup Cap (W)
                </Label>
                <Input
                  id="inv-cap-input"
                  type="number"
                  min={100}
                  max={15000}
                  value={rulesDraft.capInverter}
                  onChange={(e) => setRulesDraft({ capInverter: Number(e.target.value) })}
                  className="bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 font-mono text-sm"
                />
                <p className="text-[10px] text-zinc-500">
                  Enforces stricter ceiling when running on battery / solar backup.
                </p>
              </div>
            </div>

            {/* Per-Line Instantaneous Wattage Cutoffs */}
            <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-3">
              <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block">
                Per-Line Instantaneous Overload Trip Ceilings (0 = Disabled)
              </span>

              <div className="space-y-3">
                {/* Line 1 Overload limit */}
                <div className="grid grid-cols-[1fr_auto_110px] items-center gap-2">
                  <div>
                    <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 block">
                      {line1?.name ?? "Line 1"} ({isLine1Priority ? "Priority" : "Normal"}) Overload Cutoff
                    </span>
                    <span className="text-[10px] text-zinc-500">
                      Trips Line 1 relay instantly if PZEM 1 wattage exceeds this limit.
                    </span>
                  </div>
                  <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400">Watts:</span>
                  <Input
                    type="number"
                    min={0}
                    max={10000}
                    step={50}
                    value={rulesDraft.lineCaps[0] ?? 0}
                    onChange={(e) => {
                      const caps = [...rulesDraft.lineCaps];
                      caps[0] = Number(e.target.value);
                      setRulesDraft({ lineCaps: caps });
                    }}
                    className="bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 font-mono text-xs h-8"
                    placeholder="0 = off"
                  />
                </div>

                {/* Line 2 Overload limit */}
                <div className="grid grid-cols-[1fr_auto_110px] items-center gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                  <div>
                    <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 block">
                      {line2?.name ?? "Line 2"} ({isLine2Priority ? "Priority" : "Normal"}) Overload Cutoff
                    </span>
                    <span className="text-[10px] text-zinc-500">
                      Trips Line 2 relay instantly if PZEM 2 wattage exceeds this limit.
                    </span>
                  </div>
                  <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400">Watts:</span>
                  <Input
                    type="number"
                    min={0}
                    max={10000}
                    step={50}
                    value={rulesDraft.lineCaps[1] ?? 0}
                    onChange={(e) => {
                      const caps = [...rulesDraft.lineCaps];
                      caps[1] = Number(e.target.value);
                      setRulesDraft({ lineCaps: caps });
                    }}
                    className="bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 font-mono text-xs h-8"
                    placeholder="0 = off"
                  />
                </div>
              </div>
            </div>
          </section>

          <Separator className="bg-zinc-200 dark:bg-zinc-800" />

          {/* ── Section 2: Specific Energy Limits (kWh Quota Auto-Trip) ────── */}
          <section aria-labelledby="energy-limits-heading" className="space-y-4">
            <div className="flex items-center gap-2">
              <BatteryWarning size={18} className="text-violet-500" />
              <h2 id="energy-limits-heading" className="text-sm font-bold text-zinc-900 dark:text-zinc-100 uppercase tracking-wider">
                Specific Energy Limits (Daily kWh Quota Trip)
              </h2>
            </div>
            <p className="text-xs text-zinc-500 -mt-2">
              Set maximum daily energy limits per circuit. The ESP32 autonomously trips the relay when energy reaches 100% of this limit.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Line 1 Energy Limit */}
              <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                    {line1?.name ?? "Line 1"} ({isLine1Priority ? "Priority" : "Normal"}) Energy Limit
                  </span>
                  <span className="text-[10px] font-mono text-zinc-500">PZEM 1</span>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    min={0}
                    max={500}
                    step={0.1}
                    value={rulesDraft.quotas[0] ?? 0}
                    onChange={(e) => {
                      const q = [...rulesDraft.quotas];
                      q[0] = Number(e.target.value);
                      setRulesDraft({ quotas: q });
                    }}
                    className="bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 font-mono text-xs"
                    placeholder="0 = unlimited"
                  />
                  <span className="text-xs font-semibold text-zinc-500">kWh</span>
                </div>
                {/* Progress bar */}
                {rulesDraft.quotas[0] > 0 && (
                  <div className="space-y-1 pt-1">
                    <div className="flex items-center justify-between text-[10px] text-zinc-500">
                      <span>Consumed: {line1Kwh.toFixed(2)} kWh</span>
                      <span>{Math.round((line1Kwh / rulesDraft.quotas[0]) * 100)}%</span>
                    </div>
                    <div className="h-1.5 w-full bg-zinc-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all",
                          line1Kwh >= rulesDraft.quotas[0]
                            ? "bg-red-500"
                            : line1Kwh >= rulesDraft.quotas[0] * 0.8
                            ? "bg-amber-500"
                            : "bg-emerald-500"
                        )}
                        style={{ width: `${Math.min(100, (line1Kwh / rulesDraft.quotas[0]) * 100)}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Line 2 Energy Limit */}
              <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                    {line2?.name ?? "Line 2"} ({isLine2Priority ? "Priority" : "Normal"}) Energy Limit
                  </span>
                  <span className="text-[10px] font-mono text-zinc-500">PZEM 2</span>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    min={0}
                    max={500}
                    step={0.1}
                    value={rulesDraft.quotas[1] ?? 0}
                    onChange={(e) => {
                      const q = [...rulesDraft.quotas];
                      q[1] = Number(e.target.value);
                      setRulesDraft({ quotas: q });
                    }}
                    className="bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 font-mono text-xs"
                    placeholder="0 = unlimited"
                  />
                  <span className="text-xs font-semibold text-zinc-500">kWh</span>
                </div>
                {/* Progress bar */}
                {rulesDraft.quotas[1] > 0 && (
                  <div className="space-y-1 pt-1">
                    <div className="flex items-center justify-between text-[10px] text-zinc-500">
                      <span>Consumed: {line2Kwh.toFixed(2)} kWh</span>
                      <span>{Math.round((line2Kwh / rulesDraft.quotas[1]) * 100)}%</span>
                    </div>
                    <div className="h-1.5 w-full bg-zinc-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all",
                          line2Kwh >= rulesDraft.quotas[1]
                            ? "bg-red-500"
                            : line2Kwh >= rulesDraft.quotas[1] * 0.8
                            ? "bg-amber-500"
                            : "bg-emerald-500"
                        )}
                        style={{ width: `${Math.min(100, (line2Kwh / rulesDraft.quotas[1]) * 100)}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>

          <Separator className="bg-zinc-200 dark:bg-zinc-800" />

          {/* ── Section 3: Voltage Thresholds (OV / UV / Recovery) ─────────── */}
          <section aria-labelledby="voltage-heading">
            <h2 id="voltage-heading" className="text-sm font-bold text-zinc-900 dark:text-zinc-100 uppercase tracking-wider mb-5">
              Voltage Fluctuation Limits
            </h2>

            {/* OV */}
            <SliderField
              id="ov-slider"
              label="Overvoltage (OV) trip cutoff"
              value={rulesDraft.ov}
              min={230}
              max={280}
              step={1}
              unit="V"
              color="text-red-500 dark:text-red-400"
              description="Trips all relays immediately when voltage spikes above this ceiling."
              onChange={(v) => setRulesDraft({ ov: v })}
            />

            {/* UV */}
            <SliderField
              id="uv-slider"
              label="Undervoltage (UV) trip cutoff"
              value={rulesDraft.uv}
              min={140}
              max={210}
              step={1}
              unit="V"
              color="text-amber-500 dark:text-amber-400"
              description="Trips all relays immediately when voltage sags below this floor."
              onChange={(v) => setRulesDraft({ uv: v })}
            />

            {/* Recovery */}
            <SliderField
              id="recover-slider"
              label="Hysteresis recovery voltage"
              value={rulesDraft.recover}
              min={rulesDraft.uv + 5}
              max={rulesDraft.ov - 5}
              step={1}
              unit="V"
              color="text-emerald-500 dark:text-emerald-400"
              description="Relays only begin reconnecting once voltage stabilizes back in this safe band."
              onChange={(v) => setRulesDraft({ recover: v })}
            />
          </section>

          <Separator className="bg-zinc-200 dark:bg-zinc-800" />

          {/* ── Section 4: Timing parameters ───────────────────────────────── */}
          <section aria-labelledby="timing-heading">
            <h2 id="timing-heading" className="text-sm font-bold text-zinc-900 dark:text-zinc-100 uppercase tracking-wider mb-4">
              Recovery Timing & Inrush Sequencing
            </h2>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5 p-3.5 rounded-2xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 shadow-sm">
                <Label htmlFor="hold-input" className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Hold Time (s)
                </Label>
                <Input
                  id="hold-input"
                  type="number"
                  min={1}
                  max={300}
                  value={rulesDraft.hold}
                  onChange={(e) => setRulesDraft({ hold: Number(e.target.value) })}
                  className="bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 font-mono text-sm"
                />
                <p className="text-[10px] text-zinc-500">
                  Safe hold duration before restoring voltage trips or auto-shed normal loads.
                </p>
              </div>

              <div className="space-y-1.5 p-3.5 rounded-2xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 shadow-sm">
                <Label htmlFor="stagger-input" className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Stagger Delay (s)
                </Label>
                <Input
                  id="stagger-input"
                  type="number"
                  min={0}
                  max={60}
                  value={rulesDraft.stagger}
                  onChange={(e) => setRulesDraft({ stagger: Number(e.target.value) })}
                  className="bg-zinc-50 dark:bg-zinc-950 border-zinc-300 dark:border-zinc-700 font-mono text-sm"
                />
                <p className="text-[10px] text-zinc-500">
                  Sequential delay between loads to avoid inrush surges.
                </p>
              </div>
            </div>
          </section>

          {/* ── Validation errors ───────────────────────────────────────────── */}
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
                <p key={err} className="text-xs text-red-600 dark:text-red-400">• {err}</p>
              ))}
            </div>
          )}

          {/* ── Apply / Discard ─────────────────────────────────────────────── */}
          <div className="flex gap-3 pt-2">
            <Button
              id="discard-protection-btn"
              variant="outline"
              onClick={resetRulesDraft}
              disabled={!isDirty}
              className="flex-1 border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 gap-2"
            >
              <X size={14} />
              Discard
            </Button>
            <Button
              id="apply-protection-btn"
              onClick={handleApply}
              disabled={hasErrors || !isDirty || deviceStatus === "offline"}
              className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white gap-2 shadow"
            >
              <Check size={14} />
              Apply Rules to ESP32
            </Button>
          </div>
        </div>

        {/* Right column: hysteresis visualizer */}
        <div className="flex flex-col items-center gap-3 lg:sticky lg:top-20">
          <p className="text-xs font-semibold text-zinc-500 uppercase tracking-widest">
            Hysteresis Visualizer
          </p>
          <div className="p-4 rounded-3xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 shadow-sm w-full flex flex-col items-center gap-3">
            <HysteresisVisual
              ov={rulesDraft.ov}
              uv={rulesDraft.uv}
              recover={rulesDraft.recover}
              currentV={telemetry?.v}
            />
            {isDirty && (
              <div className="w-full rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300 text-center">
                <strong>Unsaved draft:</strong> Click <strong>Apply Rules to ESP32</strong> so hardware flash stores OV {rulesDraft.ov}V / UV {rulesDraft.uv}V.
                {rulesApplied && (
                  <span className="block text-[10px] opacity-80 mt-0.5">
                    ESP32 currently has OV {rulesApplied.ov}V · UV {rulesApplied.uv}V
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

    </div>
  );
}

// ─── Slider field ─────────────────────────────────────────────────────────────

interface SliderFieldProps {
  id:          string;
  label:       string;
  value:       number;
  min:         number;
  max:         number;
  step:        number;
  unit:        string;
  color:       string;
  description: string;
  onChange:    (v: number) => void;
}

function SliderField({
  id, label, value, min, max, step, unit, color, description, onChange,
}: SliderFieldProps) {
  return (
    <div className="space-y-3 mb-6 p-4 rounded-2xl bg-white dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id} className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
          {label}
        </Label>
        <span className={`font-mono text-sm font-bold ${color}`}>
          {value} {unit}
        </span>
      </div>
      <Slider
        id={id}
        value={[value]}
        min={min}
        max={max}
        step={step}
        onValueChange={(val) => onChange(Array.isArray(val) ? (val as number[])[0]! : (val as number))}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={`${value} ${unit}`}
      />
      <div className="flex justify-between text-[10px] text-zinc-500 dark:text-zinc-400 gap-2">
        <span>{min} {unit}</span>
        <span className="text-zinc-600 dark:text-zinc-400 text-center">{description}</span>
        <span>{max} {unit}</span>
      </div>
    </div>
  );
}

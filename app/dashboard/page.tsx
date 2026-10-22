/**
 * app/dashboard/page.tsx
 * Stage 1 verification page.
 *
 * This is a temporary debug UI. It will be replaced with the full
 * Command Center dashboard in Stage 2. Its purpose is to verify that:
 *   - The MQTT client connects and subscribes
 *   - Telemetry payloads arrive and update the Zustand store
 *   - Line state messages are parsed and displayed
 *   - The device-offline watchdog fires correctly
 *   - History points accumulate in state
 *   - Zod validation rejects malformed payloads gracefully
 */
"use client";

import { useAppStore } from "@/lib/store";
import { ConnectionBadge } from "@/components/ConnectionBadge";
import {
  formatWatts, formatVolts, formatAmps, formatKwh, formatHz, formatPF,
} from "@/lib/utils";

export default function DashboardPage() {
  const telemetry        = useAppStore((s) => s.telemetry);
  const lines            = useAppStore((s) => s.lines);
  const connectionStatus = useAppStore((s) => s.connectionStatus);
  const deviceStatus     = useAppStore((s) => s.deviceStatus);
  const events           = useAppStore((s) => s.events);
  const history          = useAppStore((s) => s.history);
  const rulesDraft       = useAppStore((s) => s.rulesDraft);
  const rulesApplied     = useAppStore((s) => s.rulesApplied);

  return (
    <main className="min-h-[100dvh] bg-zinc-950 text-zinc-100 p-4 pb-24">
      {/* ─── Header ──────────────────────────────────────────────────────────── */}
      <header className="flex flex-col gap-3 mb-6">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-bold tracking-tight text-white">
            ⚡ AC Load Controller
          </h1>
          <span className="text-xs text-zinc-500 font-mono">Stage 1 / Debug</span>
        </div>
        <ConnectionBadge />
      </header>

      {/* ─── Offline banner ───────────────────────────────────────────────────── */}
      {deviceStatus === "offline" && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-red-500/40 bg-red-950/50 px-4 py-3 text-sm text-red-300"
        >
          <span className="font-semibold">Device offline</span> — controls disabled.
          Values shown below may be stale.
        </div>
      )}

      {/* ─── Telemetry ────────────────────────────────────────────────────────── */}
      <Section title="Telemetry" badge={telemetry ? "live" : "waiting…"}>
        {telemetry ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { label: "Voltage", value: formatVolts(telemetry.v) },
              { label: "Current", value: formatAmps(telemetry.i) },
              { label: "Power",   value: formatWatts(telemetry.w) },
              { label: "Hz",      value: formatHz(telemetry.hz) },
              { label: "PF",      value: formatPF(telemetry.pf) },
              { label: "VA",      value: formatWatts(telemetry.va) },
              { label: "VAR",     value: `${Math.round(telemetry.var)} VAR` },
              { label: "kWh",     value: formatKwh(telemetry.kwh) },
              { label: "Source",  value: telemetry.src === "grid" ? "🔌 Grid" : "☀️ Inverter" },
            ].map(({ label, value }) => (
              <MetricTile key={label} label={label} value={value} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-zinc-500 italic">
            No telemetry yet — waiting for the ESP32 (or simulator).
          </p>
        )}
      </Section>

      {/* ─── Lines ────────────────────────────────────────────────────────────── */}
      <Section title="Lines" badge={`${lines.filter((l) => l.on).length}/4 ON`}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {lines.map((line) => (
            <div
              key={line.id}
              className={`rounded-xl border p-3 text-sm transition-colors ${
                line.on
                  ? "border-emerald-500/40 bg-emerald-950/30"
                  : "border-zinc-700/40 bg-zinc-900"
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="font-semibold text-white">{line.name}</span>
                <span
                  className={`text-xs font-bold ${
                    line.on ? "text-emerald-400" : "text-zinc-500"
                  }`}
                >
                  {line.pending ? "⏳" : line.on ? "ON" : "OFF"}
                </span>
              </div>
              <span className="text-xs text-zinc-500 capitalize">{line.reason}</span>
            </div>
          ))}
        </div>
      </Section>

      {/* ─── Rules ────────────────────────────────────────────────────────────── */}
      <Section title="Rules draft" badge={rulesApplied ? "applied ✓" : "not yet applied"}>
        <pre className="text-xs text-zinc-400 overflow-auto rounded-lg bg-zinc-900 p-3 leading-relaxed">
          {JSON.stringify(rulesDraft, null, 2)}
        </pre>
      </Section>

      {/* ─── History ──────────────────────────────────────────────────────────── */}
      <Section title="History buffer" badge={`${history.length} pts`}>
        {history.length > 0 ? (
          <div className="text-xs text-zinc-500 space-y-0.5">
            {[...history].reverse().slice(0, 5).map((pt, i) => (
              <div key={i} className="flex gap-3 font-mono">
                <span className="text-zinc-600">
                  {new Date(pt.ts).toLocaleTimeString()}
                </span>
                <span className={pt.stale ? "text-amber-500" : "text-zinc-400"}>
                  {formatVolts(pt.v)} | {formatWatts(pt.w)}
                  {pt.stale && " (stale)"}
                </span>
              </div>
            ))}
            {history.length > 5 && (
              <p className="text-zinc-600 mt-1">…and {history.length - 5} more</p>
            )}
          </div>
        ) : (
          <p className="text-sm text-zinc-500 italic">No history yet.</p>
        )}
      </Section>

      {/* ─── Events ───────────────────────────────────────────────────────────── */}
      <Section title="Events" badge={`${events.length} total`}>
        {events.length > 0 ? (
          <ul className="space-y-1.5">
            {events.slice(0, 8).map((evt) => (
              <li
                key={evt.id}
                className={`text-xs rounded-lg px-3 py-2 flex gap-2 items-start ${
                  evt.sev === "CRITICAL"
                    ? "bg-red-950/60 text-red-300 border border-red-500/30"
                    : evt.sev === "WARNING"
                    ? "bg-amber-950/60 text-amber-300 border border-amber-500/30"
                    : "bg-zinc-900 text-zinc-400 border border-zinc-700/30"
                }`}
              >
                <span className="font-bold shrink-0">{evt.sev}</span>
                <span className="flex-1">{evt.msg}</span>
                <span className="text-zinc-600 shrink-0 font-mono">
                  {new Date(evt.ts * 1000).toLocaleTimeString()}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-zinc-500 italic">No events yet.</p>
        )}
      </Section>

      {/* ─── Verification checklist ───────────────────────────────────────────── */}
      <Section title="Stage 1 checklist" badge="">
        <ul className="text-xs text-zinc-400 space-y-1">
          <CheckItem ok={connectionStatus === "connected"} label="MQTT broker connected" />
          <CheckItem ok={deviceStatus === "online"}        label="Device online (telemetry received)" />
          <CheckItem ok={telemetry !== null}               label="Telemetry parsing (Zod)" />
          <CheckItem ok={history.length > 0}               label="History ring buffer accumulating" />
          <CheckItem ok={events.length > 0}                label="Events flowing (state changes)" />
          <CheckItem ok={rulesApplied !== null}            label="Config/applied echoed from device" />
        </ul>
        <p className="mt-3 text-xs text-zinc-600">
          Open DevTools → Application → IndexedDB → idb-keyval →{" "}
          <code className="font-mono">ac-ctrl:history</code> to verify persistence.
        </p>
      </Section>
    </main>
  );
}

// ─── Small helper components ─────────────────────────────────────────────────

function Section({
  title,
  badge,
  children,
}: {
  title: string;
  badge: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mb-5">
      <div className="flex items-center gap-2 mb-2">
        <h2 className="text-sm font-semibold text-zinc-300 uppercase tracking-wider">
          {title}
        </h2>
        {badge && (
          <span className="text-[10px] font-mono rounded-full bg-zinc-800 text-zinc-500 px-2 py-0.5">
            {badge}
          </span>
        )}
      </div>
      {children}
    </section>
  );
}

function MetricTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-zinc-900 border border-zinc-800 p-3">
      <div className="text-[10px] text-zinc-500 uppercase tracking-wider mb-1">{label}</div>
      <div className="text-sm font-bold font-mono text-white">{value}</div>
    </div>
  );
}

function CheckItem({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className="flex items-center gap-2">
      <span className={ok ? "text-emerald-400" : "text-zinc-600"}>
        {ok ? "✓" : "○"}
      </span>
      <span className={ok ? "text-zinc-300" : "text-zinc-600"}>{label}</span>
    </li>
  );
}

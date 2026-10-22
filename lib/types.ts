/**
 * lib/types.ts
 * All domain types for the Smart AC Load Controller PWA.
 * These mirror the MQTT contract defined in the spec exactly.
 * Do NOT add names to the ESP32 MQTT contract — names live only in localStorage.
 */

// ─── MQTT payloads (ESP32 ↔ App) ─────────────────────────────────────────────

/** panel/{id}/telemetry — published ~1/sec by the ESP32 */
export interface TelemetryPayload {
  v: number;   // Voltage (V)
  i: number;   // Current (A)
  w: number;   // Active power (W)
  hz: number;  // Frequency (Hz)
  pf: number;  // Power factor (0–1)
  va: number;  // Apparent power (VA)
  var: number; // Reactive power (VAR)
  kwh: number; // Energy accumulator (kWh, session total)
  src: "grid" | "inverter";
}

/** Possible reasons for a line state change */
export type LineReason = "manual" | "overload" | "voltage" | "quota" | "panic";

/** panel/{id}/line/{1-4}/state — retained, published by ESP32 */
export interface LineStatePayload {
  on: boolean;
  reason: LineReason;
}

/**
 * panel/{id}/config/rules  — published by app (retained)
 * panel/{id}/config/applied — echoed back by ESP32 (retained)
 */
export interface RulesPayload {
  cap: number;                                         // Grid total power cap (W)
  capInverter: number;                                 // Inverter total power cap (W)
  ov: number;                                          // Overvoltage trip threshold (V)
  uv: number;                                          // Undervoltage trip threshold (V)
  recover: number;                                     // Recovery voltage (V)
  hold: number;                                        // Hold time before reconnect (s)
  stagger: number;                                     // Stagger delay between boot-ups (s)
  priority: [number, number, number, number];          // Line IDs in priority order (index 0 = highest)
  lineCaps: [number, number, number, number];          // Per-line power caps (W, 0 = disabled)
  quotas: [number, number, number, number];            // Per-line daily kWh quotas (0 = disabled)
}

export type EventSeverity = "INFO" | "WARNING" | "CRITICAL";

/** panel/{id}/event — published by ESP32 on notable events */
export interface EventPayload {
  sev: EventSeverity;
  msg: string;
  ts: number; // Unix timestamp (seconds)
}

/** panel/{id}/cmd/panic — sent by app */
export interface PanicPayload {
  all: "off";
}

/** panel/{id}/line/{1-4}/cmd — sent by app */
export interface LineCommandPayload {
  on: boolean;
}

// ─── UI-level state ───────────────────────────────────────────────────────────

/**
 * UI-level line state.
 * Extends the MQTT LineStatePayload with app-only fields.
 * `name` lives in localStorage only — never sent to the ESP32.
 */
export interface LineState {
  id: number;        // 1–4
  name: string;      // Editable (max 16 chars), falls back to "Line N" if empty
  on: boolean;
  /** True while waiting for the ESP32 to confirm a toggle (2s timeout) */
  pending: boolean;
  reason: LineReason;
  /** Live wattage estimate from telemetry (optional — not in MQTT line state) */
  watts?: number;
}

export type ConnectionStatus = "connected" | "reconnecting" | "offline";
export type DeviceStatus = "online" | "offline" | "unknown";

/**
 * A single timestamped snapshot in the history ring buffer.
 * Persisted to IndexedDB every 10s; restored on app load.
 */
export interface HistoryPoint {
  ts: number;      // Unix timestamp (ms)
  v: number;       // Voltage
  w: number;       // Active power (W)
  i: number;       // Current (A)
  /** True if this point was restored from IndexedDB rather than received live */
  stale?: boolean;
}

/**
 * App-level event — combines MQTT events + state-change events where
 * reason ≠ "manual". Stored in the Zustand events array (max 100).
 */
export interface AppEvent {
  /** Unique ID (timestamp-based + random suffix) */
  id: string;
  sev: EventSeverity;
  msg: string;
  ts: number;   // Unix timestamp (seconds)
  read: boolean;
}

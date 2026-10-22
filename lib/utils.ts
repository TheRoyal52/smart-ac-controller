/**
 * lib/utils.ts
 * Pure, side-effect-free helper functions.
 * Safe to import from both server and client components.
 */

import type { LineState, RulesPayload } from "@/lib/types";

// ─── Number formatting ────────────────────────────────────────────────────────

/** Format watts: "1.2 kW" above 999W, "690 W" below */
export function formatWatts(w: number): string {
  if (w >= 1000) return `${(w / 1000).toFixed(1)} kW`;
  return `${Math.round(w)} W`;
}

/** Format volts to one decimal place */
export function formatVolts(v: number): string {
  return `${v.toFixed(1)} V`;
}

/** Format amps to two decimal places */
export function formatAmps(i: number): string {
  return `${i.toFixed(2)} A`;
}

/** Format kWh to three decimal places */
export function formatKwh(kwh: number): string {
  return `${kwh.toFixed(3)} kWh`;
}

/** Format power factor to two decimal places */
export function formatPF(pf: number): string {
  return pf.toFixed(2);
}

/** Format Hz to one decimal place */
export function formatHz(hz: number): string {
  return `${hz.toFixed(1)} Hz`;
}

// ─── Math helpers ─────────────────────────────────────────────────────────────

/** Clamp a value between min and max */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Linear interpolation */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Round to N decimal places */
export function round(n: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(n * factor) / factor;
}

// ─── Load-shedding logic (client-side, purely informational) ──────────────────

/**
 * Determine which ON line would be shed next if total watts exceed 85% of cap.
 * Returns the line ID (1–4) or null if no shedding is imminent.
 *
 * The ESP32 makes the real shedding decision; this is only for the
 * "Next to shed" amber badge on the dashboard.
 */
export function computeNextToShed(
  lines: LineState[],
  rules: RulesPayload,
  totalWatts: number,
  src: "grid" | "inverter"
): number | null {
  const activeCap = src === "inverter" ? rules.capInverter : rules.cap;
  const threshold = activeCap * 0.85;

  if (totalWatts < threshold) return null;

  // priority[0] = highest priority (last to shed), priority[3] = lowest (first to shed)
  // We walk from the end of the priority array to find the first ON line
  const onLineIds = new Set(lines.filter((l) => l.on).map((l) => l.id));

  for (let i = rules.priority.length - 1; i >= 0; i--) {
    const lineId = rules.priority[i];
    if (onLineIds.has(lineId)) {
      return lineId;
    }
  }

  return null;
}

// ─── Rules validation ─────────────────────────────────────────────────────────

export interface RulesValidationErrors {
  cap?: string;
  capInverter?: string;
  ov?: string;
  uv?: string;
  recover?: string;
  hold?: string;
  stagger?: string;
  lineCaps?: string[];
  quotas?: string[];
}

/**
 * Validate the rules draft before publishing to the ESP32.
 * Returns an error object; empty object means valid.
 */
export function validateRules(rules: RulesPayload): RulesValidationErrors {
  const errors: RulesValidationErrors = {};

  if (rules.cap <= 0) errors.cap = "Must be > 0 W";
  else if (rules.cap > 50000) errors.cap = "Must be ≤ 50 000 W";

  if (rules.capInverter <= 0) errors.capInverter = "Must be > 0 W";
  else if (rules.capInverter > 50000) errors.capInverter = "Must be ≤ 50 000 W";

  if (rules.ov < 230 || rules.ov > 280) errors.ov = "Must be 230–280 V";

  if (rules.uv < 150 || rules.uv > 220) errors.uv = "Must be 150–220 V";

  // recover must be < ov and > uv with at least a 10V margin
  if (rules.recover >= rules.ov) {
    errors.recover = `Must be < OV threshold (${rules.ov} V)`;
  } else if (rules.recover <= rules.uv + 10) {
    errors.recover = `Must be > UV + 10 V (> ${rules.uv + 10} V)`;
  }

  // Additional guard: ov > recover > uv
  if (!(rules.ov > rules.recover && rules.recover > rules.uv)) {
    if (!errors.ov && !errors.recover && !errors.uv) {
      errors.recover = "Must satisfy: OV > Recover > UV";
    }
  }

  if (rules.hold < 1 || rules.hold > 60) errors.hold = "Must be 1–60 s";
  if (rules.stagger < 0 || rules.stagger > 30) errors.stagger = "Must be 0–30 s";

  const lineCapsErrors: string[] = [];
  rules.lineCaps.forEach((cap, i) => {
    if (cap < 0) lineCapsErrors[i] = "Must be ≥ 0 W";
    else if (cap > 50000) lineCapsErrors[i] = "Must be ≤ 50 000 W";
    else lineCapsErrors[i] = "";
  });
  if (lineCapsErrors.some(Boolean)) errors.lineCaps = lineCapsErrors;

  const quotaErrors: string[] = [];
  rules.quotas.forEach((q, i) => {
    if (q < 0) quotaErrors[i] = "Must be ≥ 0 kWh";
    else if (q > 999) quotaErrors[i] = "Must be ≤ 999 kWh";
    else quotaErrors[i] = "";
  });
  if (quotaErrors.some(Boolean)) errors.quotas = quotaErrors;

  return errors;
}

/** Returns true if a rules validation result has any errors */
export function hasValidationErrors(errors: RulesValidationErrors): boolean {
  return Object.values(errors).some((v) =>
    Array.isArray(v) ? v.some(Boolean) : Boolean(v)
  );
}

// ─── Line name helpers ────────────────────────────────────────────────────────

/** Sanitise a user-supplied line name: trim + truncate to 16 chars */
export function sanitiseLineName(name: string, fallbackId: number): string {
  const trimmed = name.trim().slice(0, 16);
  return trimmed || `Line ${fallbackId}`;
}

// ─── Event ID generation ──────────────────────────────────────────────────────

/** Generate a unique event ID that is safe to use as a React key */
export function generateEventId(): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${Date.now()}-${rand}`;
}

// ─── Deep equality (shallow object compare, sufficient for rules) ─────────────

/** Shallow-compare two objects for equality (works for flat rules objects) */
export function shallowEqual<T extends Record<string, unknown>>(
  a: T,
  b: T
): boolean {
  if (a === b) return true;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    const va = a[key];
    const vb = b[key];
    if (Array.isArray(va) && Array.isArray(vb)) {
      if (va.length !== vb.length) return false;
      if (va.some((x, i) => x !== vb[i])) return false;
    } else if (va !== vb) {
      return false;
    }
  }
  return true;
}

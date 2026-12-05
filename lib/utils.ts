/**
 * lib/utils.ts
 * Central utility module.
 *
 * Includes:
 *   - cn(): Tailwind class-merge (used by shadcn/ui components)
 *   - Number formatters for metric display
 *   - Load-shedding "next to shed" computation
 *   - Rules validation
 *   - Pure string/object helpers
 *
 * shadcn/ui components import `cn` from "@/lib/utils" — that import is satisfied
 * by the export below. We use clsx + tailwind-merge which are explicitly installed.
 */

import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import type { LineState, RulesPayload } from "@/lib/types";

// ─── Tailwind class-merge ─────────────────────────────────────────────────────
// Used by shadcn/ui components and our own components via cn(...)
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

// ─── Number formatting ────────────────────────────────────────────────────────

/** Format watts: "1.2 kW" above 999 W, "690 W" below */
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

/** Clamp a value between min and max (inclusive) */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Round to N decimal places */
export function round(n: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(n * factor) / factor;
}

// ─── Load-shedding "next to shed" badge ───────────────────────────────────────

/**
 * Returns the ID (1–4) of the line that would be shed next if total watts
 * exceed 85% of the active cap, or null if shedding is not imminent.
 *
 * Rules:
 *   - Threshold = 85% of cap (or capInverter when src = "inverter")
 *   - "Next to shed" = lowest-priority ON line
 *     (last element in priority array that is currently ON)
 *
 * The ESP32 makes the real shedding decision; this is purely informational.
 */
export function computeNextToShed(
  lines: LineState[],
  rules: RulesPayload,
  totalWatts: number,
  src: "grid" | "inverter"
): number | null {
  const activeCap = src === "inverter" ? rules.capInverter : rules.cap;
  if (totalWatts < activeCap * 0.85) return null;

  const onLineIds = new Set(lines.filter((l) => l.on).map((l) => l.id));

  // Walk from lowest priority to highest, return first match that is ON
  for (let i = rules.priority.length - 1; i >= 0; i--) {
    const lineId = rules.priority[i];
    if (onLineIds.has(lineId)) return lineId;
  }
  return null;
}

// ─── Rules validation ─────────────────────────────────────────────────────────

/**
 * Validate the rules draft before publishing to the ESP32.
 * Returns a flat string[] of human-readable error messages.
 * An empty array means the rules are valid.
 */
export function validateRules(rules: RulesPayload): string[] {
  const errors: string[] = [];

  if (rules.cap <= 0 || rules.cap > 50000)
    errors.push("Grid cap must be 1–50,000 W");

  if (rules.capInverter <= 0 || rules.capInverter > 50000)
    errors.push("Inverter cap must be 1–50,000 W");

  if (rules.ov < 230 || rules.ov > 280)
    errors.push("OV threshold must be 230–280 V");

  if (rules.uv < 140 || rules.uv > 220)
    errors.push("UV threshold must be 140–220 V");

  if (rules.recover >= rules.ov)
    errors.push(`Recovery voltage must be below OV (${rules.ov} V)`);
  else if (rules.recover <= rules.uv + 5)
    errors.push(`Recovery voltage must be at least UV + 5 V (> ${rules.uv + 5} V)`);

  if (rules.hold < 1 || rules.hold > 300)
    errors.push("Hold time must be 1–300 s");

  if (rules.stagger < 0 || rules.stagger > 60)
    errors.push("Stagger delay must be 0–60 s");

  rules.lineCaps.forEach((c, i) => {
    if (c < 0) errors.push(`Line ${i + 1} cap must be ≥ 0 W`);
    else if (c > 50000) errors.push(`Line ${i + 1} cap must be ≤ 50,000 W`);
  });

  rules.quotas.forEach((q, i) => {
    if (q < 0) errors.push(`Line ${i + 1} quota must be ≥ 0 kWh`);
    else if (q > 999) errors.push(`Line ${i + 1} quota must be ≤ 999 kWh`);
  });

  return errors;
}

// ─── String helpers ───────────────────────────────────────────────────────────

/**
 * Sanitise a user-supplied line name:
 * trim whitespace, truncate to 16 chars, fall back to "Line N" if empty.
 */
export function sanitiseLineName(name: string, fallbackId: number): string {
  const trimmed = name.trim().slice(0, 16);
  return trimmed || `Line ${fallbackId}`;
}

// ─── Unique ID generation ─────────────────────────────────────────────────────

/** Generate a unique ID safe for use as React keys */
export function generateEventId(): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${Date.now()}-${rand}`;
}

// ─── Shallow equality (for rules comparison) ──────────────────────────────────

/**
 * Shallow-compare two flat objects (handles arrays as values).
 * Sufficient for comparing RulesPayload objects.
 */
export function shallowEqual<T extends Record<string, unknown>>(
  a: T,
  b: T
): boolean {
  if (a === b) return true;
  const keysA = Object.keys(a);
  if (keysA.length !== Object.keys(b).length) return false;
  return keysA.every((key) => {
    const va = a[key];
    const vb = b[key];
    if (Array.isArray(va) && Array.isArray(vb)) {
      return va.length === vb.length && va.every((x, i) => x === vb[i]);
    }
    return va === vb;
  });
}

/**
 * lib/schemas.ts
 * Zod schemas for every MQTT payload.
 * Use .safeParse() on every incoming message — never .parse() which throws.
 * Malformed payloads are logged and silently dropped; the app never crashes.
 */

import { z } from "zod";

// ─── MQTT inbound schemas ──────────────────────────────────────────────────────

export const LineTelemetrySchema = z.object({
  id:  z.number().int().min(1).max(4),
  v:   z.number().min(0).max(999),
  i:   z.number().min(0).max(999),
  w:   z.number().min(0).max(99999),
  hz:  z.number().min(0).max(100),
  pf:  z.number().min(0).max(1),
  va:  z.number().min(0).max(99999),
  var: z.number().min(-99999).max(99999),
  kwh: z.number().min(0),
});

export const TelemetrySchema = z.object({
  v:     z.number().min(0).max(999),
  i:     z.number().min(0).max(999),
  w:     z.number().min(0).max(99999),
  hz:    z.number().min(0).max(100),
  pf:    z.number().min(0).max(1),
  va:    z.number().min(0).max(99999),
  var:   z.number().min(-99999).max(99999),
  kwh:   z.number().min(0),
  src:   z.enum(["grid", "inverter"]),
  lines: z.array(LineTelemetrySchema).optional(),
});

export const LineStateSchema = z.preprocess((val: any) => {
  if (typeof val === "object" && val !== null) {
    let on = val.on;
    if (typeof on !== "boolean") {
      if (typeof val.state === "string") {
        on = val.state.toUpperCase() === "ON";
      } else if (typeof val.state === "boolean") {
        on = val.state;
      }
    }
    let reason = val.reason ?? "manual";
    if (typeof reason === "string") {
      const lower = reason.toLowerCase();
      if (lower.includes("manual")) reason = "manual";
      else if (lower.includes("overload") || lower.includes("shed")) reason = "overload";
      else if (lower.includes("volt")) reason = "voltage";
      else if (lower.includes("quota") || lower.includes("limit")) reason = "quota";
      else if (lower.includes("panic")) reason = "panic";
      else reason = "manual";
    }
    return { on: Boolean(on), reason };
  }
  return val;
}, z.object({
  on:     z.boolean(),
  reason: z.enum(["manual", "overload", "voltage", "quota", "panic"]),
}));

export const RulesSchema = z.object({
  cap:         z.number().int().min(1),
  capInverter: z.number().int().min(1),
  ov:          z.number().min(200).max(300),
  uv:          z.number().min(100).max(220),
  recover:     z.number().min(100).max(280),
  hold:        z.number().int().min(1).max(3600),
  stagger:     z.number().int().min(0).max(60),
  priority:    z.array(z.number().int()).min(2).max(4),
  lineCaps:    z.array(z.number().int()).min(2).max(4),
  quotas:      z.array(z.number()).min(2).max(4),
});

export const EventSchema = z.object({
  sev: z.enum(["INFO", "WARNING", "CRITICAL"]),
  msg: z.string().min(1).max(256),
  ts:  z.number().int().min(0),
});

/** The status topic carries a plain string, not JSON */
export const StatusSchema = z.enum(["online", "offline"]);

// ─── Inferred TypeScript types (use for type-safe destructuring of parsed data) ─

export type TelemetryData  = z.infer<typeof TelemetrySchema>;
export type LineStateData  = z.infer<typeof LineStateSchema>;
export type RulesData      = z.infer<typeof RulesSchema>;
export type EventData      = z.infer<typeof EventSchema>;

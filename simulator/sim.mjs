#!/usr/bin/env node
/**
 * simulator/sim.mjs
 * ─────────────────────────────────────────────────────────────────────────────
 * ESP32 device simulator for the Smart AC Load Controller PWA.
 *
 * This script mimics the MQTT contract of the real ESP32 firmware:
 *   • Publishes telemetry every 1 second with realistic noise
 *   • Maintains 4 relay states (all ON by default)
 *   • Responds to line cmd within ~150 ms (retained state topic)
 *   • Responds to panic cmd (turns all off)
 *   • Accepts config/rules and echoes config/applied within ~200 ms
 *   • Implements simple load shedding (if total W > cap, shed lowest-priority)
 *   • Sets Last Will to "offline" (retained) and publishes "online" on connect
 *   • Publishes events on shedding and voltage trips
 *
 * HOW TO RUN
 * ──────────
 *   # 1. Install dependencies (one time)
 *   cd simulator
 *   npm init -y && npm install mqtt dotenv
 *
 *   # OR, install at the project root (already in devDependencies after Stage 1)
 *   # The simulator reuses the project root's node_modules if they exist.
 *
 *   # 2. Copy ../.env.example to ../.env.local and fill in your broker details.
 *
 *   # 3. Start the simulator
 *   node simulator/sim.mjs
 *
 * INTERACTIVE COMMANDS (type in the terminal while the simulator is running)
 * ──────────────────────────────────────────────────────────────────────────
 *   v   → Surge voltage to 260 V for 3 seconds (triggers OV trip)
 *   h   → Toggle heavy load (+1500 W on Line 1)
 *   g   → Toggle source between "grid" and "inverter"
 *   1/2/3/4 → Toggle relay for that line (manual)
 *   q   → Graceful shutdown
 */

import { createRequire } from "module";
import { existsSync }    from "fs";
import { createInterface } from "readline";
import { fileURLToPath }  from "url";
import path               from "path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require   = createRequire(import.meta.url);

// ─── Load env vars (.env then .env.local; local takes precedence) ─────────────
const rootDir = path.resolve(__dirname, "..");

function loadEnv(filePath) {
  if (!existsSync(filePath)) return;
  // Use dotenv if available
  try {
    const dotenv = require("dotenv");
    dotenv.config({ path: filePath, override: true });
  } catch {
    // dotenv not installed — parse manually (basic key=value)
    const fs   = require("fs");
    const text = fs.readFileSync(filePath, "utf8");
    for (const line of text.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const [key, ...rest] = trimmed.split("=");
      const value = rest.join("=").replace(/^["']|["']$/g, "").trim();
      if (key && value && !(key in process.env)) {
        process.env[key] = value;
      }
    }
  }
}

// Load in order: .env first, then .env.local overrides
loadEnv(path.join(rootDir, ".env"));
loadEnv(path.join(rootDir, ".env.local"));

// ─── Validate config ──────────────────────────────────────────────────────────
const BROKER_URL = process.env.NEXT_PUBLIC_MQTT_URL;
const USERNAME   = process.env.NEXT_PUBLIC_MQTT_USER ?? "";
const PASSWORD   = process.env.NEXT_PUBLIC_MQTT_PASS ?? "";
const DEVICE_ID  = process.env.NEXT_PUBLIC_DEVICE_ID ?? "esp01";

if (!BROKER_URL) {
  console.error(
    "\n[Sim] ERROR: NEXT_PUBLIC_MQTT_URL is not set.\n" +
    "  Copy .env.example → .env.local and fill in your HiveMQ (or other) broker details.\n"
  );
  process.exit(1);
}

// ─── Load mqtt ────────────────────────────────────────────────────────────────
let mqtt;
try {
  mqtt = require("mqtt");
} catch {
  console.error(
    "\n[Sim] ERROR: mqtt package not found.\n" +
    "  Run: npm install mqtt\n"
  );
  process.exit(1);
}

// ─── Topic helpers ────────────────────────────────────────────────────────────
const t = {
  telemetry:   `panel/${DEVICE_ID}/telemetry`,
  lineState:   (n) => `panel/${DEVICE_ID}/line/${n}/state`,
  lineCmd:     (n) => `panel/${DEVICE_ID}/line/${n}/cmd`,
  rulesCmd:    `panel/${DEVICE_ID}/config/rules`,
  rulesApplied: `panel/${DEVICE_ID}/config/applied`,
  status:      `panel/${DEVICE_ID}/status`,
  event:       `panel/${DEVICE_ID}/event`,
  panicCmd:    `panel/${DEVICE_ID}/cmd/panic`,
};

// ─── Simulation state ─────────────────────────────────────────────────────────
/**
 * Nominal wattage per line (when ON, before noise).
 * Line index 0 = Line 1, etc.
 */
const LINE_BASE_WATTS  = [500, 400, 300, 200];
const LINE_NOISE_SIGMA = [20,  15,  10,   8];

let relays      = [true, true, true, true]; // true = ON
let heavyLoad   = false;                    // +1500 W on Line 1
let source      = "grid";                  // "grid" | "inverter"
let kwhAccum    = 0;
let lastTickMs  = Date.now();

/** When non-null, voltage is surging until this timestamp */
let surgingUntilMs = 0;

let rules = {
  cap:         2000,
  capInverter: 800,
  ov:          250,
  uv:          180,
  recover:     240,
  hold:        10,
  stagger:     3,
  priority:    [1, 2, 3, 4],
  lineCaps:    [0, 0, 0, 0],
  quotas:      [0, 0, 0, 0],
};

// ─── Math helpers ─────────────────────────────────────────────────────────────
/** Box-Muller normal distribution sample */
function gaussNoise(sigma) {
  const u1 = 1 - Math.random();
  const u2 = Math.random();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2) * sigma;
}

function round(n, decimals = 2) {
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

// ─── Load calculation ─────────────────────────────────────────────────────────
function computeLineWatts() {
  return LINE_BASE_WATTS.map((base, i) =>
    relays[i]
      ? Math.max(0, base + gaussNoise(LINE_NOISE_SIGMA[i]) + (i === 0 && heavyLoad ? 1500 : 0))
      : 0
  );
}

function computeTotalWatts(lineWatts) {
  return lineWatts.reduce((s, w) => s + w, 0);
}

// ─── MQTT client ─────────────────────────────────────────────────────────────
console.log(`[Sim] Connecting to ${BROKER_URL} as device "${DEVICE_ID}"…`);

const client = mqtt.connect(BROKER_URL, {
  username:        USERNAME || undefined,
  password:        PASSWORD || undefined,
  reconnectPeriod: 3000,
  connectTimeout:  15000,
  will: {
    // Last Will — published by broker if we disconnect ungracefully
    topic:   t.status,
    payload: JSON.stringify("offline"),
    qos:     1,
    retain:  true,
  },
});

// ─── Helpers ──────────────────────────────────────────────────────────────────
function publish(topic, payload, options = {}) {
  const raw = typeof payload === "string" ? payload : JSON.stringify(payload);
  client.publish(topic, raw, { qos: 1, ...options });
}

function publishLineState(lineIndex, reason = "manual") {
  const n = lineIndex + 1; // 1-based
  publish(t.lineState(n), { on: relays[lineIndex], reason }, { retain: true });
}

function publishEvent(sev, msg) {
  const ts = Math.floor(Date.now() / 1000);
  publish(t.event, { sev, msg, ts });
  console.log(`[Sim] EVENT [${sev}] ${msg}`);
}

function shedLine(lineIndex, reason) {
  relays[lineIndex] = false;
  publishLineState(lineIndex, reason);
  publishEvent("WARNING", `Line ${lineIndex + 1} shed: ${reason}`);
}

// ─── Load shedding logic ──────────────────────────────────────────────────────
function checkLoadShedding(lineWatts) {
  const cap = source === "inverter" ? rules.capInverter : rules.cap;
  const totalW = computeTotalWatts(lineWatts);
  if (totalW <= cap) return;

  // Find lowest-priority ON line (last in priority array that is currently ON)
  const priorityOrder = [...rules.priority]; // [highest_priority, ..., lowest_priority]
  for (let p = priorityOrder.length - 1; p >= 0; p--) {
    const lineId    = priorityOrder[p]; // 1-based
    const lineIndex = lineId - 1;
    if (relays[lineIndex]) {
      console.log(
        `[Sim] Load shed: total=${Math.round(totalW)}W > cap=${cap}W. ` +
        `Turning off Line ${lineId} (priority pos ${p}).`
      );
      shedLine(lineIndex, "overload");
      return; // shed one line per tick; recheck next tick
    }
  }
}

// ─── Voltage trip logic ────────────────────────────────────────────────────────
function checkVoltageTripAndRecover(v) {
  if (v > rules.ov) {
    // Turn off all lines that are ON
    let tripped = false;
    relays.forEach((on, i) => {
      if (on) { relays[i] = false; publishLineState(i, "voltage"); tripped = true; }
    });
    if (tripped) {
      publishEvent("CRITICAL", `Overvoltage trip: ${v.toFixed(1)} V > OV ${rules.ov} V`);
    }
  } else if (v < rules.uv) {
    let tripped = false;
    relays.forEach((on, i) => {
      if (on) { relays[i] = false; publishLineState(i, "voltage"); tripped = true; }
    });
    if (tripped) {
      publishEvent("CRITICAL", `Undervoltage trip: ${v.toFixed(1)} V < UV ${rules.uv} V`);
    }
  }
  // Note: auto-recovery after hold time is not simulated for simplicity.
  // The real ESP32 handles this internally.
}

// ─── Telemetry ticker ─────────────────────────────────────────────────────────
let tickInterval = null;

function tick() {
  const nowMs = Date.now();
  const dtSec = (nowMs - lastTickMs) / 1000;
  lastTickMs  = nowMs;

  // Voltage with noise (or surge)
  let v;
  if (nowMs < surgingUntilMs) {
    v = 260 + gaussNoise(0.5); // OV surge
  } else {
    v = 231.5 + gaussNoise(1.5);
  }
  v = round(v, 1);

  // Per-line watts (with noise)
  const lineWatts = computeLineWatts();
  const totalW    = computeTotalWatts(lineWatts);

  // kWh accumulation
  kwhAccum += (totalW * dtSec) / 3_600_000;

  // Derived electrical values
  const pf  = round(0.93 + Math.random() * 0.06, 2); // 0.93–0.99
  const va  = round(totalW / Math.max(pf, 0.01), 1);
  const varV = round(Math.sqrt(Math.max(0, va * va - totalW * totalW)), 1);
  const i   = round(totalW / Math.max(v, 1), 2);
  const hz  = round(50 + gaussNoise(0.05), 1);

  const payload = {
    v,
    i,
    w:   round(totalW, 1),
    hz,
    pf,
    va,
    var: varV,
    kwh: round(kwhAccum, 4),
    src: source,
  };

  publish(t.telemetry, payload);

  // Check voltage trip (before load shedding)
  checkVoltageTripAndRecover(v);

  // Check load shedding
  checkLoadShedding(lineWatts);
}

// ─── MQTT event handlers ──────────────────────────────────────────────────────
client.on("connect", () => {
  console.log(`[Sim] Connected to broker. Device ID: "${DEVICE_ID}"`);

  // Announce online status (retained)
  publish(t.status, "online", { retain: true });
  console.log(`[Sim] Status published: online`);

  // Publish initial retained state for all 4 lines
  for (let i = 0; i < 4; i++) publishLineState(i, "manual");
  console.log("[Sim] Initial line states published (all ON)");

  // Publish initial applied rules
  publish(t.rulesApplied, rules, { retain: true });
  console.log("[Sim] Initial config/applied published");

  // Start telemetry ticker
  if (tickInterval) clearInterval(tickInterval);
  tickInterval = setInterval(tick, 1000);
  console.log("[Sim] Telemetry ticker started (1 Hz)");
  console.log("[Sim] Commands: [v]=voltage surge, [h]=heavy load, [g]=grid/inverter, [1-4]=toggle line, [q]=quit");
});

client.on("reconnect", () => console.log("[Sim] Reconnecting…"));
client.on("offline",   () => console.log("[Sim] Broker offline"));
client.on("error",     (err) => console.error("[Sim] MQTT error:", err.message));

client.on("message", (topic, payload) => {
  let parsed;
  try {
    parsed = JSON.parse(payload.toString());
  } catch {
    return;
  }

  // ── Line command: panel/{id}/line/{n}/cmd ────────────────────────────────
  const lineMatch = topic.match(/^panel\/[^/]+\/line\/(\d+)\/cmd$/);
  if (lineMatch) {
    const lineId    = parseInt(lineMatch[1], 10);
    const lineIndex = lineId - 1;
    if (lineIndex < 0 || lineIndex > 3) return;
    if (typeof parsed.on !== "boolean") return;

    console.log(`[Sim] CMD → Line ${lineId}: ${parsed.on ? "ON" : "OFF"}`);

    // Simulate ESP32 processing delay (~150 ms)
    setTimeout(() => {
      relays[lineIndex] = parsed.on;
      publishLineState(lineIndex, "manual");
      console.log(`[Sim] Line ${lineId} confirmed: ${parsed.on ? "ON" : "OFF"}`);
    }, 150);
    return;
  }

  // ── Panic command: panel/{id}/cmd/panic ───────────────────────────────────
  if (topic === t.panicCmd) {
    if (parsed.all !== "off") return;
    console.log("[Sim] PANIC command received — turning all lines OFF");
    for (let i = 0; i < 4; i++) {
      relays[i] = false;
      // Stagger panic confirmations slightly for realism
      setTimeout(() => publishLineState(i, "panic"), i * 50);
    }
    publishEvent("CRITICAL", "Panic cutoff: all lines disabled by operator");
    return;
  }

  // ── Rules command: panel/{id}/config/rules ────────────────────────────────
  if (topic === t.rulesCmd) {
    console.log("[Sim] Config/rules received — validating and applying…");
    // Basic validation (mirrors Zod schema)
    if (
      typeof parsed.cap !== "number"    ||
      typeof parsed.ov  !== "number"    ||
      typeof parsed.uv  !== "number"    ||
      !Array.isArray(parsed.priority)   ||
      parsed.priority.length !== 4
    ) {
      console.warn("[Sim] Invalid config/rules payload — ignoring");
      return;
    }
    setTimeout(() => {
      rules = { ...rules, ...parsed };
      publish(t.rulesApplied, rules, { retain: true });
      console.log(`[Sim] Config/applied echoed. cap=${rules.cap}W, ov=${rules.ov}V, uv=${rules.uv}V`);
    }, 200);
    return;
  }
});

// Subscribe to all commands for this device
client.on("connect", () => {
  client.subscribe(`panel/${DEVICE_ID}/line/+/cmd`,    { qos: 1 });
  client.subscribe(`panel/${DEVICE_ID}/cmd/panic`,     { qos: 1 });
  client.subscribe(`panel/${DEVICE_ID}/config/rules`,  { qos: 1 });
});

// ─── Interactive keyboard commands ────────────────────────────────────────────
const rl = createInterface({ input: process.stdin, terminal: false });

rl.on("line", (line) => {
  const cmd = line.trim().toLowerCase();

  if (cmd === "v") {
    // 3-second voltage surge to 260 V (triggers OV trip)
    surgingUntilMs = Date.now() + 3000;
    console.log("[Sim] ⚡ Voltage surge started (260 V for 3 s)");
    publishEvent("WARNING", "Manual voltage surge triggered (260 V)");
    return;
  }

  if (cmd === "h") {
    heavyLoad = !heavyLoad;
    console.log(`[Sim] Heavy load ${heavyLoad ? "ADDED (+1500 W on Line 1)" : "REMOVED"}`);
    return;
  }

  if (cmd === "g") {
    source = source === "grid" ? "inverter" : "grid";
    console.log(`[Sim] Source switched to: ${source} (cap: ${source === "inverter" ? rules.capInverter : rules.cap} W)`);
    return;
  }

  if (["1", "2", "3", "4"].includes(cmd)) {
    const lineIndex = parseInt(cmd, 10) - 1;
    relays[lineIndex] = !relays[lineIndex];
    publishLineState(lineIndex, "manual");
    console.log(`[Sim] Line ${cmd} toggled: ${relays[lineIndex] ? "ON" : "OFF"}`);
    return;
  }

  if (cmd === "q") {
    console.log("[Sim] Shutting down gracefully…");
    if (tickInterval) clearInterval(tickInterval);
    // Publish offline status before disconnecting
    publish(t.status, "offline", { retain: true });
    setTimeout(() => {
      client.end(false, {}, () => {
        console.log("[Sim] Disconnected. Bye!");
        process.exit(0);
      });
    }, 500);
    return;
  }

  if (cmd) {
    console.log("[Sim] Unknown command. Use: v, h, g, 1, 2, 3, 4, q");
  }
});

// ─── Graceful shutdown on Ctrl+C ──────────────────────────────────────────────
process.on("SIGINT", () => {
  console.log("\n[Sim] SIGINT received — shutting down…");
  if (tickInterval) clearInterval(tickInterval);
  publish(t.status, "offline", { retain: true });
  setTimeout(() => {
    client.end(false, {}, () => {
      console.log("[Sim] Disconnected. Bye!");
      process.exit(0);
    });
  }, 500);
});

#!/usr/bin/env node
/**
 * simulator/sim.mjs
 * ─────────────────────────────────────────────────────────────────────────────
 * ESP32 device simulator for the Smart AC Load Controller PWA (2-Line Model).
 *
 * This script mimics the MQTT contract of the real ESP32 firmware:
 *   • Publishes telemetry every 1 second with realistic noise
 *   • Maintains 2 physical relay states (Line 1 Priority, Line 2 Normal)
 *   • Responds to line cmd within ~150 ms (retained state topic)
 *   • Responds to panic cmd (turns all off)
 *   • Accepts config/rules and echoes config/applied within ~200 ms
 *   • Implements dynamic load shedding based on configured priority ranking
 *   • Sets Last Will to "offline" (retained) and publishes "online" on connect
 *   • Publishes events on shedding and voltage trips
 *
 * INTERACTIVE COMMANDS
 * ────────────────────
 *   v   → Surge voltage to 260 V for 3 seconds (triggers OV trip)
 *   h   → Toggle heavy load (+1200 W)
 *   a   → Trigger appliance anomaly spike (+850 W)
 *   g   → Toggle source between "grid" and "inverter"
 *   1/2 → Toggle relay for Line 1 or Line 2 (manual)
 *   q   → Graceful shutdown
 */

import { createRequire }    from "module";
import { existsSync, readFileSync } from "fs";
import { createInterface } from "readline";
import { fileURLToPath }   from "url";
import path                from "path";
import mqtt                from "mqtt";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require   = createRequire(import.meta.url);

// ─── Load env vars (.env then .env.local; local takes precedence) ─────────────
const rootDir = path.resolve(__dirname, "..");

function loadEnv(filePath) {
  if (!existsSync(filePath)) return;
  try {
    const dotenvPath = path.join(rootDir, "node_modules", "dotenv");
    const dotenv = existsSync(dotenvPath) ? require(dotenvPath) : require("dotenv");
    dotenv.config({ path: filePath, override: true });
  } catch {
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

loadEnv(path.join(rootDir, ".env"));
loadEnv(path.join(rootDir, ".env.local"));

// ─── Validate config ──────────────────────────────────────────────────────────
const BROKER_URL = process.env.NEXT_PUBLIC_MQTT_URL;
const USERNAME   = process.env.NEXT_PUBLIC_MQTT_USER ?? "";
const PASSWORD   = process.env.NEXT_PUBLIC_MQTT_PASS ?? "";
const DEVICE_ID  = process.env.NEXT_PUBLIC_DEVICE_ID ?? "esp32_01";

if (!BROKER_URL) {
  console.error(
    "\n[Sim] ERROR: NEXT_PUBLIC_MQTT_URL is not set.\n" +
    "  Copy .env.example → .env.local and fill in your HiveMQ (or other) broker details.\n"
  );
  process.exit(1);
}

// ─── Topic helpers ────────────────────────────────────────────────────────────
const t = {
  telemetry:    `panel/${DEVICE_ID}/telemetry`,
  lineState:    (n) => `panel/${DEVICE_ID}/line/${n}/state`,
  lineCmd:      (n) => `panel/${DEVICE_ID}/line/${n}/cmd`,
  rulesCmd:     `panel/${DEVICE_ID}/config/rules`,
  rulesApplied: `panel/${DEVICE_ID}/config/applied`,
  status:       `panel/${DEVICE_ID}/status`,
  event:        `panel/${DEVICE_ID}/event`,
  panicCmd:     `panel/${DEVICE_ID}/cmd/panic`,
};

// ─── Simulation state (2 Lines) ──────────────────────────────────────────────
const LINE_BASE_WATTS  = [900, 650];
const LINE_NOISE_SIGMA = [25,  20];

let relays      = [true, true]; // true = ON
let heavyLoad   = false;        // +1200 W
let anomalyLoad = 0;            // Transient wattage spike
let source      = "grid";       // "grid" | "inverter"
let kwhAccum    = 0.42;
let lastTickMs  = Date.now();

let surgingUntilMs = 0;

let rules = {
  cap:         2000,
  capInverter: 800,
  ov:          250,
  uv:          180,
  recover:     240,
  hold:        10,
  stagger:     3,
  priority:    [1, 2],
  lineCaps:    [0, 0],
  quotas:      [0, 0],
};

// ─── Math helpers ─────────────────────────────────────────────────────────────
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
      ? Math.max(0, base + gaussNoise(LINE_NOISE_SIGMA[i]) + (i === 0 && heavyLoad ? 1200 : 0) + (i === 1 ? anomalyLoad : 0))
      : 0
  );
}

function computeTotalWatts(lineWatts) {
  return lineWatts.reduce((s, w) => s + w, 0);
}

// ─── MQTT client ─────────────────────────────────────────────────────────────
console.log(`[Sim] Connecting to ${BROKER_URL} as device "${DEVICE_ID}" (2-Line Model)…`);

const client = mqtt.connect(BROKER_URL, {
  username:        USERNAME || undefined,
  password:        PASSWORD || undefined,
  reconnectPeriod: 3000,
  connectTimeout:  15000,
  will: {
    topic:   t.status,
    payload: JSON.stringify("offline"),
    qos:     1,
    retain:  true,
  },
});

function publish(topic, payload, options = {}) {
  const raw = typeof payload === "string" ? payload : JSON.stringify(payload);
  client.publish(topic, raw, { qos: 1, ...options });
}

function publishLineState(lineIndex, reason = "manual") {
  const n = lineIndex + 1;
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
  if (cap <= 0 || totalW <= cap) return;

  const priorityId    = rules.priority[0] === 2 ? 2 : 1;
  const normalId      = priorityId === 1 ? 2 : 1;
  const priorityIndex = priorityId - 1;
  const normalIndex   = normalId - 1;
  const priorityW     = lineWatts[priorityIndex] ?? 0;

  if (priorityW > cap) {
    if (relays[normalIndex]) {
      console.log(`[Sim] Shedding Normal Line ${normalId} (total=${Math.round(totalW)}W, priority=${Math.round(priorityW)}W > cap=${cap}W).`);
      shedLine(normalIndex, "overload");
    }
    if (relays[priorityIndex]) {
      console.log(`[Sim] Shedding Priority Line ${priorityId} (priority=${Math.round(priorityW)}W > cap=${cap}W).`);
      shedLine(priorityIndex, "overload");
    }
  } else if (relays[normalIndex]) {
    console.log(
      `[Sim] Load shed triggered: total=${Math.round(totalW)}W > cap=${cap}W, ` +
      `priority=${Math.round(priorityW)}W <= cap. Isolating only Normal Line ${normalId}.`
    );
    shedLine(normalIndex, "overload");
  }
}

// ─── Voltage trip logic ────────────────────────────────────────────────────────
function checkVoltageTripAndRecover(v) {
  if (v > rules.ov) {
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
}

// ─── Telemetry ticker ─────────────────────────────────────────────────────────
let tickInterval = null;

function tick() {
  const nowMs = Date.now();
  const dtSec = (nowMs - lastTickMs) / 1000;
  lastTickMs  = nowMs;

  let v;
  if (nowMs < surgingUntilMs) {
    v = 262 + gaussNoise(0.5);
  } else {
    v = 231.5 + gaussNoise(1.2);
  }
  v = round(v, 1);

  const lineWatts = computeLineWatts();
  const totalW    = computeTotalWatts(lineWatts);

  kwhAccum += (totalW * dtSec) / 3_600_000;

  const pf  = round(0.95 + Math.random() * 0.03, 2);
  const va  = round(totalW / Math.max(pf, 0.01), 1);
  const varV = round(Math.sqrt(Math.max(0, va * va - totalW * totalW)), 1);
  const i   = round(totalW / Math.max(v, 1), 2);
  const hz  = round(50 + gaussNoise(0.04), 1);

  const line1Kwh = round(kwhAccum * 0.58, 4);
  const line2Kwh = round(kwhAccum * 0.42, 4);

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
    lines: [
      {
        id: 1,
        v,
        i:   round(lineWatts[0] / Math.max(v, 1), 2),
        w:   round(lineWatts[0], 1),
        hz,
        pf:  round(Math.min(0.99, pf + 0.01), 2),
        va:  round(lineWatts[0] / Math.max(pf, 0.01), 1),
        var: round(Math.sqrt(Math.max(0, (lineWatts[0] / pf) ** 2 - lineWatts[0] ** 2)), 1),
        kwh: line1Kwh,
      },
      {
        id: 2,
        v:   round(v - 0.2, 1),
        i:   round(lineWatts[1] / Math.max(v, 1), 2),
        w:   round(lineWatts[1], 1),
        hz,
        pf:  round(Math.max(0.85, pf - 0.02), 2),
        va:  round(lineWatts[1] / Math.max(pf, 0.01), 1),
        var: round(Math.sqrt(Math.max(0, (lineWatts[1] / pf) ** 2 - lineWatts[1] ** 2)), 1),
        kwh: line2Kwh,
      },
    ],
  };

  publish(t.telemetry, payload);

  // Overload checks per-line
  if (rules.lineCaps[0] > 0 && lineWatts[0] > rules.lineCaps[0] && relays[0]) {
    console.log(`[Sim] Line 1 Overload trip: ${Math.round(lineWatts[0])}W > ${rules.lineCaps[0]}W`);
    shedLine(0, "overload");
  }
  if (rules.lineCaps[1] > 0 && lineWatts[1] > rules.lineCaps[1] && relays[1]) {
    console.log(`[Sim] Line 2 Overload trip: ${Math.round(lineWatts[1])}W > ${rules.lineCaps[1]}W`);
    shedLine(1, "overload");
  }

  // Energy limit checks per-line
  if (rules.quotas[0] > 0 && line1Kwh >= rules.quotas[0] && relays[0]) {
    console.log(`[Sim] Line 1 Energy limit trip: ${line1Kwh}kWh >= ${rules.quotas[0]}kWh`);
    shedLine(0, "quota");
  }
  if (rules.quotas[1] > 0 && line2Kwh >= rules.quotas[1] && relays[1]) {
    console.log(`[Sim] Line 2 Energy limit trip: ${line2Kwh}kWh >= ${rules.quotas[1]}kWh`);
    shedLine(1, "quota");
  }

  checkVoltageTripAndRecover(v);
  checkLoadShedding(lineWatts);
}

// ─── MQTT event handlers ──────────────────────────────────────────────────────
client.on("connect", () => {
  console.log(`[Sim] Connected to broker. Device ID: "${DEVICE_ID}"`);

  publish(t.status, "online", { retain: true });
  console.log(`[Sim] Status published: online`);

  // Publish initial retained state for 2 lines
  for (let i = 0; i < relays.length; i++) publishLineState(i, "manual");
  console.log("[Sim] Initial 2-line states published (Line 1 Priority, Line 2 Normal)");

  publish(t.rulesApplied, rules, { retain: true });
  console.log("[Sim] Initial config/applied published (priority: [1, 2])");

  if (tickInterval) clearInterval(tickInterval);
  tickInterval = setInterval(tick, 1000);
  console.log("[Sim] Telemetry ticker active (1 Hz)");
  console.log("[Sim] Commands: [v]=voltage surge, [h]=heavy load, [a]=anomaly spike, [g]=grid/inverter, [1,2]=toggle line, [q]=quit");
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

  // Line command: panel/{id}/line/{n}/cmd
  const lineMatch = topic.match(/^panel\/[^/]+\/line\/(\d+)\/cmd$/);
  if (lineMatch) {
    const lineId    = parseInt(lineMatch[1], 10);
    const lineIndex = lineId - 1;
    if (lineIndex < 0 || lineIndex >= relays.length) return;
    if (typeof parsed.on !== "boolean") return;

    console.log(`[Sim] CMD → Line ${lineId}: ${parsed.on ? "ON" : "OFF"}`);
    setTimeout(() => {
      relays[lineIndex] = parsed.on;
      publishLineState(lineIndex, "manual");
      console.log(`[Sim] Line ${lineId} confirmed: ${parsed.on ? "ON" : "OFF"}`);
    }, 150);
    return;
  }

  // Panic command: panel/{id}/cmd/panic
  if (topic === t.panicCmd) {
    if (parsed.all !== "off") return;
    console.log("[Sim] PANIC command received — cutting all lines OFF");
    for (let i = 0; i < relays.length; i++) {
      relays[i] = false;
      setTimeout(() => publishLineState(i, "panic"), i * 50);
    }
    publishEvent("CRITICAL", "Panic cutoff: all lines isolated simultaneously");
    return;
  }

  // Rules command: panel/{id}/config/rules
  if (topic === t.rulesCmd) {
    console.log("[Sim] Config/rules received — validating & applying…");
    if (
      typeof parsed.cap !== "number"    ||
      typeof parsed.ov  !== "number"    ||
      typeof parsed.uv  !== "number"    ||
      !Array.isArray(parsed.priority)
    ) {
      console.warn("[Sim] Invalid config/rules payload — ignoring");
      return;
    }
    setTimeout(() => {
      rules = { ...rules, ...parsed };
      publish(t.rulesApplied, rules, { retain: true });
      console.log(`[Sim] Config/applied echoed. cap=${rules.cap}W, priority=[${rules.priority.join(", ")}]`);
    }, 200);
    return;
  }
});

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
    surgingUntilMs = Date.now() + 3000;
    console.log("[Sim] ⚡ Voltage surge started (262 V for 3 s)");
    publishEvent("WARNING", "Manual voltage surge triggered (262 V)");
    return;
  }

  if (cmd === "h") {
    heavyLoad = !heavyLoad;
    console.log(`[Sim] Heavy load ${heavyLoad ? "ACTIVE (+1200 W on Line 1)" : "REMOVED"}`);
    return;
  }

  if (cmd === "a") {
    anomalyLoad = 850;
    console.log("[Sim] ⚠️ Appliance Anomaly Spike simulated (+850 W on Line 2)");
    setTimeout(() => {
      anomalyLoad = 0;
      console.log("[Sim] Anomaly spike settled back to normal baseline.");
    }, 4000);
    return;
  }

  if (cmd === "g") {
    source = source === "grid" ? "inverter" : "grid";
    console.log(`[Sim] Source switched to: ${source} (active cap: ${source === "inverter" ? rules.capInverter : rules.cap} W)`);
    return;
  }

  if (["1", "2"].includes(cmd)) {
    const lineIndex = parseInt(cmd, 10) - 1;
    relays[lineIndex] = !relays[lineIndex];
    publishLineState(lineIndex, "manual");
    console.log(`[Sim] Line ${cmd} toggled: ${relays[lineIndex] ? "ON" : "OFF"}`);
    return;
  }

  if (cmd === "q") {
    console.log("[Sim] Shutting down simulator…");
    if (tickInterval) clearInterval(tickInterval);
    publish(t.status, "offline", { retain: true });
    setTimeout(() => {
      client.end(false, {}, () => {
        console.log("[Sim] Disconnected cleanly.");
        process.exit(0);
      });
    }, 500);
    return;
  }

  if (cmd) {
    console.log("[Sim] Available commands: v (surge), h (heavy load), a (anomaly spike), g (grid/inverter), 1, 2, q (quit)");
  }
});

process.on("SIGINT", () => {
  console.log("\n[Sim] SIGINT received — shutting down…");
  if (tickInterval) clearInterval(tickInterval);
  publish(t.status, "offline", { retain: true });
  setTimeout(() => {
    client.end(false, {}, () => {
      console.log("[Sim] Disconnected cleanly.");
      process.exit(0);
    });
  }, 500);
});

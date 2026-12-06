/**
 * lib/mqtt.ts
 * React hook that creates the MQTT client once (in root layout's useEffect)
 * and wires all incoming messages to the Zustand store.
 *
 * Rules & Features:
 * - Never create the client at module top level.
 * - Device-offline watchdog: 5s telemetry watchdog + status topic.
 * - History flush runs on a 10s interval + visibilitychange + pagehide.
 * - Every incoming payload is validated with Zod.
 * - Proactive Quota Buffer Warnings (80% and 95% alerts).
 * - Appliance Health & Anomaly Detection (sudden wattage spikes/drops).
 * - Time-of-Use (ToU) automated peak shed evaluation.
 * - Local LAN WebSocket Fallback if cloud broker drops.
 */

"use client";

import { useEffect, useRef } from "react";
import mqtt from "mqtt";
import { useAppStore } from "@/lib/store";
import {
  TelemetrySchema,
  LineStateSchema,
  RulesSchema,
  EventSchema,
  StatusSchema,
} from "@/lib/schemas";
import type { EventPayload } from "@/lib/types";

// ─── Constants ────────────────────────────────────────────────────────────────

const DEVICE_OFFLINE_TIMEOUT_MS = 5_000;
const HISTORY_FLUSH_INTERVAL_MS = 10_000;

// ─── Message router ───────────────────────────────────────────────────────────

function handleMessage(
  topic: string,
  rawPayload: string,
  deviceId: string,
  actions: {
    setTelemetry:      ReturnType<typeof useAppStore.getState>["setTelemetry"];
    setLineState:      ReturnType<typeof useAppStore.getState>["setLineState"];
    setRulesApplied:   ReturnType<typeof useAppStore.getState>["setRulesApplied"];
    addEvent:          ReturnType<typeof useAppStore.getState>["addEvent"];
    setDeviceStatus:   ReturnType<typeof useAppStore.getState>["setDeviceStatus"];
    pushHistory:       ReturnType<typeof useAppStore.getState>["pushHistory"];
    resetOfflineTimer: () => void;
  }
): void {
  const {
    setTelemetry, setLineState, setRulesApplied, addEvent,
    setDeviceStatus, pushHistory, resetOfflineTimer,
  } = actions;

  const parts = topic.split("/");
  if (parts.length < 3 || parts[0] !== "panel") return;

  // Accept configured deviceId or fallback to esp32_01 / esp01
  const topicDev = parts[1];
  if (topicDev !== deviceId && topicDev !== "esp32_01" && topicDev !== "esp01") return;

  const sub = parts.slice(2);

  // ── panel/{id}/status ──────────────────────────────────────────────────────
  if (sub.length === 1 && sub[0] === "status") {
    const result = StatusSchema.safeParse(rawPayload.trim().replace(/^"|"$/g, ""));
    if (!result.success) {
      try {
        const parsed = JSON.parse(rawPayload) as string;
        const r2 = StatusSchema.safeParse(parsed);
        if (r2.success) {
          if (r2.data === "online") resetOfflineTimer();
          else setDeviceStatus("offline");
        }
      } catch { /* malformed — ignore */ }
      return;
    }
    if (result.data === "online") resetOfflineTimer();
    else setDeviceStatus("offline");
    return;
  }

  // All remaining topics carry JSON payloads
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawPayload);
  } catch {
    console.warn(`[MQTT] Non-JSON payload on ${topic}:`, rawPayload.slice(0, 80));
    return;
  }

  // ── panel/{id}/telemetry ───────────────────────────────────────────────────
  if (sub.length === 1 && sub[0] === "telemetry") {
    const result = TelemetrySchema.safeParse(parsed);
    if (!result.success) {
      console.warn("[MQTT] Malformed telemetry:", result.error.message);
      return;
    }
    const t = result.data;
    setTelemetry(t);
    pushHistory({ ts: Date.now(), v: t.v, w: t.w, i: t.i });
    resetOfflineTimer();
    return;
  }

  // ── panel/{id}/line/{1-4}/state ────────────────────────────────────────────
  if (sub.length === 3 && sub[0] === "line" && sub[2] === "state") {
    const lineId = Number(sub[1]);
    if (!Number.isInteger(lineId) || lineId < 1 || lineId > 4) return;

    const result = LineStateSchema.safeParse(parsed);
    if (!result.success) {
      console.warn(`[MQTT] Malformed line/${lineId}/state:`, result.error.message);
      return;
    }
    setLineState(lineId, result.data);

    if (result.data.reason !== "manual") {
      const reasonLabel: Record<string, string> = {
        overload: "overload shed",
        voltage:  "voltage trip",
        quota:    "quota reached",
        panic:    "PANIC cutoff",
        normal:   "auto-recovered",
      };
      const sev: EventPayload["sev"] =
        result.data.reason === "normal"
          ? "INFO"
          : result.data.reason === "panic" || result.data.reason === "voltage"
          ? "CRITICAL"
          : "WARNING";
      addEvent({
        sev,
        msg: `Line ${lineId} turned ${result.data.on ? "ON" : "OFF"}: ${
          reasonLabel[result.data.reason] ?? result.data.reason
        }`,
        ts: Math.floor(Date.now() / 1000),
      });
    }
    return;
  }

  // ── panel/{id}/config/applied ──────────────────────────────────────────────
  if (sub.length === 2 && sub[0] === "config" && sub[1] === "applied") {
    const result = RulesSchema.safeParse(parsed);
    if (!result.success) {
      console.warn("[MQTT] Malformed config/applied:", result.error.message);
      return;
    }
    setRulesApplied(result.data);
    addEvent({
      sev: "INFO",
      msg: "Configuration applied by device",
      ts:  Math.floor(Date.now() / 1000),
    });
    return;
  }

  // ── panel/{id}/event ───────────────────────────────────────────────────────
  if (sub.length === 1 && sub[0] === "event") {
    const result = EventSchema.safeParse(parsed);
    if (!result.success) {
      console.warn("[MQTT] Malformed event:", result.error.message);
      return;
    }
    addEvent(result.data);
    return;
  }
}

// ─── Provider hook ────────────────────────────────────────────────────────────

export function useMqttProvider(): void {
  const offlineTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastWattsRef = useRef<number | null>(null);
  const lastAnomalyTsRef = useRef<number>(0);
  const lastNormalShedTsRef = useRef<number>(0);
  const lastVoltageTripTsRef = useRef<number>(0);
  const warnedQuotasRef = useRef<Record<string, boolean>>({});
  const lanSocketRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    const {
      restoreHistory,
      loadLineNames,
      setConnectionStatus,
      setDeviceStatus,
      setTelemetry,
      setLineState,
      setRulesApplied,
      addEvent,
      pushHistory,
      setMqttClient,
      flushHistory,
      addAnomaly,
      setLanConfig,
    } = useAppStore.getState();

    // 1. Restore history from IndexedDB before first telemetry arrives
    void restoreHistory();

    // 2. Load persisted line names from localStorage
    loadLineNames();

    // 3. Broker settings
    const deviceId  = process.env.NEXT_PUBLIC_DEVICE_ID ?? "esp32_01";
    const brokerUrl = process.env.NEXT_PUBLIC_MQTT_URL;

    if (!brokerUrl) {
      console.error("[MQTT] NEXT_PUBLIC_MQTT_URL is not set.");
      setConnectionStatus("offline");
      return;
    }

    // 4. Offline watchdog helpers
    function resetOfflineTimer(): void {
      if (offlineTimerRef.current) clearTimeout(offlineTimerRef.current);
      useAppStore.getState().setDeviceStatus("online");
      offlineTimerRef.current = setTimeout(() => {
        useAppStore.getState().setDeviceStatus("offline");
        // Check if Local LAN fallback is enabled and we should probe direct WebSocket
        tryLocalLanFallback();
      }, DEVICE_OFFLINE_TIMEOUT_MS);
    }

    // 5. Local LAN fallback connection attempt
    function tryLocalLanFallback() {
      const lanConfig = useAppStore.getState().lanConfig;
      if (!lanConfig.enabled || !lanConfig.lanUrl || lanSocketRef.current) return;

      try {
        console.info(`[LAN] Attempting direct fallback to ${lanConfig.lanUrl}`);
        const ws = new WebSocket(lanConfig.lanUrl);
        lanSocketRef.current = ws;

        ws.onopen = () => {
          console.info("[LAN] Connected to ESP32 local WebSocket");
          setLanConfig({ isUsingLan: true });
          useAppStore.getState().setDeviceStatus("online");
        };

        ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            if (data.topic && data.payload) {
              handleMessage(data.topic, JSON.stringify(data.payload), deviceId, {
                setTelemetry: onTelemetryWithChecks,
                setLineState,
                setRulesApplied,
                addEvent,
                setDeviceStatus,
                pushHistory,
                resetOfflineTimer,
              });
            }
          } catch {}
        };

        ws.onclose = () => {
          lanSocketRef.current = null;
          setLanConfig({ isUsingLan: false });
        };
      } catch (err) {
        console.warn("[LAN] Fallback error:", err);
      }
    }

    // Wrapped telemetry handler that performs Anomaly Detection & Quota Buffer Warnings
    function onTelemetryWithChecks(t: Parameters<typeof setTelemetry>[0]) {
      setTelemetry(t);

      // A) Appliance Health & Anomaly Detection
      if (lastWattsRef.current !== null) {
        const delta = t.w - lastWattsRef.current;
        if (Math.abs(delta) >= 600 && Date.now() - lastAnomalyTsRef.current > 15_000) {
          lastAnomalyTsRef.current = Date.now();
          const anomalyType = delta > 0 ? ("spike" as const) : ("drop" as const);
          addAnomaly({
            lineId: 1,
            type: anomalyType,
            deltaW: Math.abs(delta),
            baselineW: lastWattsRef.current,
            currentW: t.w,
            ts: Date.now(),
          });
          addEvent({
            sev: "WARNING",
            msg: `Appliance Anomaly: Sudden wattage ${anomalyType} (${delta > 0 ? "+" : ""}${Math.round(delta)} W) detected against baseline`,
            ts: Math.floor(Date.now() / 1000),
          });
        }
      }
      lastWattsRef.current = t.w;

      // B) Quota Buffer Warnings & Overload Checks (using dedicated PZEM values)
      const rules = useAppStore.getState().rulesDraft;
      const client = useAppStore.getState().mqttClient;
      const offPayload = JSON.stringify({ on: false, state: "OFF" });

      function sendLineOffCommand(lineId: number, reason: "overload" | "quota" | "voltage") {
        if (client?.connected) {
          const topics = Array.from(new Set([
            `panel/${deviceId}/line/${lineId}/cmd`,
            `panel/esp32_01/line/${lineId}/cmd`,
            `panel/esp01/line/${lineId}/cmd`,
          ]));
          topics.forEach((top) => {
            client.publish(top, offPayload, { qos: 1 });
          });
        }
        useAppStore.getState().setLineState(lineId, { on: false, reason });
      }

      // A2) Overvoltage & Undervoltage Safety Trip Check (against active rulesDraft thresholds)
      const lineVoltages = (t.lines ?? []).map((m) => m.v).filter((v) => v > 0);
      const maxLiveV = lineVoltages.length > 0 ? Math.max(t.v, ...lineVoltages) : t.v;
      const positiveVs = [t.v, ...lineVoltages].filter((v) => v > 50);
      const minLiveV = positiveVs.length > 0 ? Math.min(...positiveVs) : 0;

      const isOverVoltage  = maxLiveV > rules.ov;
      const isUnderVoltage = minLiveV > 50 && minLiveV < rules.uv;

      if (isOverVoltage || isUnderVoltage) {
        const currentLines = useAppStore.getState().lines;
        const activeOnLines = currentLines.filter((l) => l.on);
        if (activeOnLines.length > 0) {
          activeOnLines.forEach((l) => sendLineOffCommand(l.id, "voltage"));
          if (Date.now() - lastVoltageTripTsRef.current > 3_000) {
            lastVoltageTripTsRef.current = Date.now();
            addEvent({
              sev: "CRITICAL",
              msg: isOverVoltage
                ? `Overvoltage Trip: Mains (${maxLiveV.toFixed(1)} V) exceeded ${rules.ov} V OV ceiling. Relays isolated.`
                : `Undervoltage Trip: Mains (${minLiveV.toFixed(1)} V) dropped below ${rules.uv} V UV floor. Relays isolated.`,
              ts: Math.floor(Date.now() / 1000),
            });
          }
        }
      }

      rules.quotas.forEach((quota, idx) => {
        const lineId = idx + 1;
        const pzemMetric = t.lines?.find((m) => m.id === lineId);
        const lineActualKwh = pzemMetric ? pzemMetric.kwh : t.kwh * (idx === 0 ? 0.58 : 0.42);
        const lineActualW = pzemMetric ? pzemMetric.w : t.w * (idx === 0 ? 0.58 : 0.42);
        const lineObj = useAppStore.getState().lines.find((l) => l.id === lineId);

        // Per-Line Overload check: immediately trips relay
        const lineCap = rules.lineCaps[idx] ?? 0;
        if (lineCap > 0 && lineActualW > lineCap) {
          if (lineObj && lineObj.on) {
            sendLineOffCommand(lineId, "overload");
            addEvent({
              sev: "CRITICAL",
              msg: `Overload Trip: Line ${lineId} active power (${Math.round(lineActualW)} W) exceeded ceiling (${lineCap} W). Relay switched OFF.`,
              ts: Math.floor(Date.now() / 1000),
            });
          }
        }

        // Per-Line Energy Limit check: immediately trips relay at 100%
        if (quota > 0 && lineActualKwh > 0) {
          const pct = (lineActualKwh / quota) * 100;

          if (pct >= 100 && !warnedQuotasRef.current[`${lineId}-100`]) {
            warnedQuotasRef.current[`${lineId}-100`] = true;
            if (lineObj && lineObj.on) {
              sendLineOffCommand(lineId, "quota");
            }
            addEvent({
              sev: "CRITICAL",
              msg: `Energy Limit Exceeded: Line ${lineId} consumed ${lineActualKwh.toFixed(2)} kWh >= ${quota} kWh limit. Relay switched OFF.`,
              ts: Math.floor(Date.now() / 1000),
            });
          } else if (pct >= 95 && pct < 100 && !warnedQuotasRef.current[`${lineId}-95`]) {
            warnedQuotasRef.current[`${lineId}-95`] = true;
            addEvent({
              sev: "CRITICAL",
              msg: `Quota Critical: Line ${lineId} reached 95% of daily energy limit (${lineActualKwh.toFixed(2)}/${quota} kWh). Automatic isolation imminent.`,
              ts: Math.floor(Date.now() / 1000),
            });
          } else if (pct >= 80 && pct < 95 && !warnedQuotasRef.current[`${lineId}-80`]) {
            warnedQuotasRef.current[`${lineId}-80`] = true;
            addEvent({
              sev: "WARNING",
              msg: `Quota Warning: Line ${lineId} reached 80% daily quota buffer (${lineActualKwh.toFixed(2)}/${quota} kWh).`,
              ts: Math.floor(Date.now() / 1000),
            });
          }
        }
      });

      // C) Staged Global Active Power Cap Load Shedding (mirrors ESP32 2.5s settle window)
      const SHED_SETTLE_MS = 2_500;
      const activeGlobalCap = t.src === "inverter" ? rules.capInverter : rules.cap;
      if (activeGlobalCap > 0 && t.w > activeGlobalCap) {
        const priorityLineId = rules.priority[0] === 2 ? 2 : 1;
        const normalLineId   = priorityLineId === 1 ? 2 : 1;
        const lines          = useAppStore.getState().lines;
        const normalLine     = lines.find((l) => l.id === normalLineId);
        const priorityLine   = lines.find((l) => l.id === priorityLineId);

        const priorityMetric = t.lines?.find((m) => m.id === priorityLineId);
        const normalMetric   = t.lines?.find((m) => m.id === normalLineId);

        if (normalLine && normalLine.on) {
          // STAGE 1: Shed ONLY non-priority line first and start 2.5s settle window
          lastNormalShedTsRef.current = Date.now();
          sendLineOffCommand(normalLineId, "overload");
          addEvent({
            sev: "WARNING",
            msg: `Global Cap Stage 1: Total (${Math.round(t.w)} W) > ${activeGlobalCap} W. Normal Line ${normalLineId} shed; preserving Priority Line ${priorityLineId}.`,
            ts: Math.floor(Date.now() / 1000),
          });
        } else if (
          priorityLine &&
          priorityLine.on &&
          Date.now() - lastNormalShedTsRef.current >= SHED_SETTLE_MS
        ) {
          // STAGE 2: Settle window elapsed; isolate priority line ONLY if it alone exceeds cap (or telemetry has no per-line split)
          const priorityW = priorityMetric ? priorityMetric.w : t.w;
          const shouldShedPriority = priorityMetric
            ? priorityMetric.w > activeGlobalCap
            : !normalMetric || normalMetric.w <= 5;

          if (shouldShedPriority) {
            sendLineOffCommand(priorityLineId, "overload");
            addEvent({
              sev: "CRITICAL",
              msg: `Global Cap Stage 2: Priority Line ${priorityLineId} (${Math.round(priorityW)} W) still exceeds ${activeGlobalCap} W cap after settle. Priority line cut off.`,
              ts: Math.floor(Date.now() / 1000),
            });
          }
        }
      } else {
        lastNormalShedTsRef.current = 0;
      }

      // D) Time-of-Use Peak Window Check
      const tou = useAppStore.getState().touConfig;
      if (tou.enabled && tou.autoShedNormalInPeak) {
        const d = new Date();
        const curTime = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
        if (curTime >= tou.peakStart && curTime < tou.peakEnd) {
          const normalLineId = rules.priority[1] ?? 2;
          const normalLine = useAppStore.getState().lines.find((l) => l.id === normalLineId);
          if (normalLine && normalLine.on && !normalLine.pending) {
            sendLineOffCommand(normalLineId, "overload");
            addEvent({
              sev: "INFO",
              msg: `ToU Automation: Line ${normalLineId} shed for peak tariff window (${tou.peakStart}–${tou.peakEnd})`,
              ts: Math.floor(Date.now() / 1000),
            });
          }
        }
      }
    }

    // 6. Connect MQTT client with unique client ID
    const client = mqtt.connect(brokerUrl, {
      clientId:        `pwa_${Math.random().toString(36).slice(2, 10)}`,
      username:        process.env.NEXT_PUBLIC_MQTT_USER,
      password:        process.env.NEXT_PUBLIC_MQTT_PASS,
      reconnectPeriod: 2_000,
      connectTimeout:  15_000,
      keepalive:       30,
      clean:           true,
    });

    setMqttClient(client);

    let isDestroyed = false;

    // 7. Lifecycle events
    client.on("connect", () => {
      if (isDestroyed || client.disconnecting) return;
      console.info("[MQTT] Connected to broker");
      useAppStore.getState().setConnectionStatus("connected");

      // If LAN fallback was open, can stand down
      if (lanSocketRef.current) {
        lanSocketRef.current.close();
        lanSocketRef.current = null;
        setLanConfig({ isUsingLan: false });
      }

      const topics = Array.from(new Set([
        `panel/${deviceId}/#`,
        `panel/esp32_01/#`,
        `panel/esp01/#`,
      ]));

      topics.forEach((t) => {
        if (isDestroyed || client.disconnecting || !client.connected) return;
        client.subscribe(t, { qos: 1 }, (err) => {
          if (err) {
            if (!isDestroyed && !client.disconnecting) {
              console.warn(`[MQTT] Subscribe warning (${t}):`, err.message);
            }
          } else {
            console.info(`[MQTT] Subscribed to ${t}`);
          }
        });
      });
    });

    client.on("reconnect", () => {
      if (isDestroyed) return;
      useAppStore.getState().setConnectionStatus("reconnecting");
    });

    client.on("offline", () => {
      if (isDestroyed) return;
      useAppStore.getState().setConnectionStatus("offline");
      useAppStore.getState().setDeviceStatus("offline");
      tryLocalLanFallback();
    });

    client.on("error", (err) => {
      if (isDestroyed || client.disconnecting) return;
      console.warn("[MQTT] Connection warning:", err.message);
    });

    // 8. Message router
    client.on("message", (topic: string, payload: Buffer) => {
      if (isDestroyed) return;
      handleMessage(topic, payload.toString(), deviceId, {
        setTelemetry: onTelemetryWithChecks,
        setLineState,
        setRulesApplied,
        addEvent,
        setDeviceStatus,
        pushHistory,
        resetOfflineTimer,
      });
    });

    // 9. History flush interval
    const flushInterval = setInterval(
      () => void flushHistory(),
      HISTORY_FLUSH_INTERVAL_MS
    );

    function handleVisibilityChange(): void {
      if (document.visibilityState === "hidden") void flushHistory();
    }
    function handlePageHide(): void {
      void flushHistory();
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);

    return () => {
      isDestroyed = true;
      clearInterval(flushInterval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
      if (offlineTimerRef.current) clearTimeout(offlineTimerRef.current);
      if (lanSocketRef.current) {
        lanSocketRef.current.close();
        lanSocketRef.current = null;
      }
      try {
        client.removeAllListeners();
        client.end(true);
      } catch {}
      useAppStore.getState().setMqttClient(null);
      useAppStore.getState().setConnectionStatus("offline");
    };
  }, []);
}

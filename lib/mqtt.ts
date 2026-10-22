/**
 * lib/mqtt.ts
 * React hook that creates the MQTT client once (in root layout's useEffect)
 * and wires all incoming messages to the Zustand store.
 *
 * Rules:
 * - Never create the client at module top level (would break SSR and cause
 *   multiple connections on hot reload).
 * - All store writes go through stable action refs from useAppStore.getState()
 *   to avoid stale closure issues inside the effect.
 * - Device-offline watchdog: if no telemetry arrives for 5 seconds, OR the
 *   status topic says "offline", mark the device offline.
 * - History flush runs on a 10s interval here (root layout), not tied to any
 *   page component. Also flushed on visibilitychange(hidden) and pagehide.
 * - Every incoming payload is validated with Zod's safeParse; malformed
 *   messages are logged and silently dropped — the app never crashes.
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

/** If no telemetry arrives within this window, mark the device offline */
const DEVICE_OFFLINE_TIMEOUT_MS = 5_000;

/** How often to flush history to IndexedDB (regardless of which page is open) */
const HISTORY_FLUSH_INTERVAL_MS = 10_000;

// ─── Message router ───────────────────────────────────────────────────────────

/**
 * Parse and route a single MQTT message.
 * All store actions are passed in explicitly to avoid capturing stale closures.
 */
function handleMessage(
  topic: string,
  rawPayload: string,
  deviceId: string,
  actions: {
    setTelemetry:     ReturnType<typeof useAppStore.getState>["setTelemetry"];
    setLineState:     ReturnType<typeof useAppStore.getState>["setLineState"];
    setRulesApplied:  ReturnType<typeof useAppStore.getState>["setRulesApplied"];
    addEvent:         ReturnType<typeof useAppStore.getState>["addEvent"];
    setDeviceStatus:  ReturnType<typeof useAppStore.getState>["setDeviceStatus"];
    pushHistory:      ReturnType<typeof useAppStore.getState>["pushHistory"];
    resetOfflineTimer: () => void;
  }
): void {
  const {
    setTelemetry, setLineState, setRulesApplied, addEvent,
    setDeviceStatus, pushHistory, resetOfflineTimer,
  } = actions;

  // Split: ["panel", deviceId, ...rest]
  const parts = topic.split("/");
  if (parts.length < 3 || parts[0] !== "panel" || parts[1] !== deviceId) return;

  const sub = parts.slice(2); // topic segments after "panel/{id}/"

  // ── panel/{id}/status ──────────────────────────────────────────────────────
  if (sub.length === 1 && sub[0] === "status") {
    const result = StatusSchema.safeParse(rawPayload.trim().replace(/^"|"$/g, ""));
    if (!result.success) {
      // Try parsing as JSON string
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

    // Synthesise an app event if the reason is not manual
    if (result.data.reason !== "manual") {
      const reasonLabel: Record<string, string> = {
        overload: "overload",
        voltage:  "voltage trip",
        quota:    "quota exceeded",
        panic:    "PANIC cutoff",
      };
      const sev: EventPayload["sev"] =
        result.data.reason === "panic" || result.data.reason === "voltage"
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

  // All other sub-topics (e.g. cmd echoes) are intentionally ignored
}

// ─── Provider hook ────────────────────────────────────────────────────────────

/**
 * useMqttProvider — call ONCE, in the root layout's client-side wrapper.
 * Creates the MQTT client, stores it in Zustand, and sets up all subscriptions.
 * The client lives for the entire app session; navigating between pages does
 * NOT trigger a reconnect.
 */
export function useMqttProvider(): void {
  const offlineTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    // Grab stable action refs from the store to avoid stale closure issues.
    // Zustand actions are stable references; they will not change between renders.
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
    } = useAppStore.getState();

    // 1. Restore history from IndexedDB before first telemetry arrives
    void restoreHistory();

    // 2. Load persisted line names from localStorage
    loadLineNames();

    // 3. Validate broker URL
    const deviceId  = process.env.NEXT_PUBLIC_DEVICE_ID ?? "esp01";
    const brokerUrl = process.env.NEXT_PUBLIC_MQTT_URL;

    if (!brokerUrl) {
      console.error(
        "[MQTT] NEXT_PUBLIC_MQTT_URL is not set. " +
        "Copy .env.example → .env.local and fill in your broker details."
      );
      setConnectionStatus("offline");
      return;
    }

    // 4. Offline watchdog helpers
    function resetOfflineTimer(): void {
      if (offlineTimerRef.current) clearTimeout(offlineTimerRef.current);
      // Update deviceStatus from stable action (no stale closure risk)
      useAppStore.getState().setDeviceStatus("online");
      offlineTimerRef.current = setTimeout(() => {
        useAppStore.getState().setDeviceStatus("offline");
      }, DEVICE_OFFLINE_TIMEOUT_MS);
    }

    // 5. Create the MQTT client (once per app session)
    const client = mqtt.connect(brokerUrl, {
      username:        process.env.NEXT_PUBLIC_MQTT_USER,
      password:        process.env.NEXT_PUBLIC_MQTT_PASS,
      reconnectPeriod: 2_000,   // mqtt.js backs off automatically
      connectTimeout:  15_000,
      keepalive:       30,
      clean:           true,
    });

    setMqttClient(client);

    // 6. Lifecycle events
    client.on("connect", () => {
      console.info("[MQTT] Connected to broker");
      useAppStore.getState().setConnectionStatus("connected");
      client.subscribe(`panel/${deviceId}/#`, { qos: 1 }, (err) => {
        if (err) console.error("[MQTT] Subscribe error:", err);
        else console.info(`[MQTT] Subscribed to panel/${deviceId}/#`);
      });
    });

    client.on("reconnect", () => {
      console.info("[MQTT] Reconnecting…");
      useAppStore.getState().setConnectionStatus("reconnecting");
    });

    client.on("offline", () => {
      console.warn("[MQTT] Broker offline / unreachable");
      useAppStore.getState().setConnectionStatus("offline");
      useAppStore.getState().setDeviceStatus("offline");
    });

    client.on("error", (err) => {
      // mqtt.js will retry; we only log the error
      console.error("[MQTT] Connection error:", err.message);
    });

    // 7. Message router
    client.on("message", (topic: string, payload: Buffer) => {
      handleMessage(topic, payload.toString(), deviceId, {
        setTelemetry,
        setLineState,
        setRulesApplied,
        addEvent,
        setDeviceStatus,
        pushHistory,
        resetOfflineTimer,
      });
    });

    // 8. History flush — runs in root layout, not tied to any page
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

    // 9. Cleanup (only fires if the root layout unmounts, which is rare in Next.js)
    return () => {
      clearInterval(flushInterval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
      if (offlineTimerRef.current) clearTimeout(offlineTimerRef.current);
      client.end();
      useAppStore.getState().setMqttClient(null);
      useAppStore.getState().setConnectionStatus("offline");
    };
  }, []); // Run once on mount — no dependencies
}

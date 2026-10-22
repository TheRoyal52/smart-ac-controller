/**
 * lib/store.ts
 * Zustand global store for the Smart AC Load Controller PWA.
 *
 * Key design decisions:
 * - Single store, single source of truth for all UI state.
 * - The MQTT client reference is stored here so page navigation
 *   never reconnects (the provider creates it once in root layout).
 * - History persistence uses idb-keyval. flush/restore are async and
 *   called from the MQTT provider (root layout), not from page components.
 * - Line names live in localStorage keyed by deviceId, NOT in the MQTT contract.
 * - All browser-only APIs (localStorage, IndexedDB) are guarded with
 *   typeof window checks to prevent SSR errors.
 */

import { create } from "zustand";
import type { MqttClient } from "mqtt";
import { get as idbGet, set as idbSet } from "idb-keyval";
import type {
  TelemetryPayload,
  LineState,
  LineReason,
  RulesPayload,
  EventPayload,
  ConnectionStatus,
  DeviceStatus,
  HistoryPoint,
  AppEvent,
} from "@/lib/types";
import { generateEventId, sanitiseLineName } from "@/lib/utils";

// ─── Constants ────────────────────────────────────────────────────────────────

const MAX_EVENTS = 100;
/** Keep 30 minutes of history in the ring buffer */
const MAX_HISTORY_MS = 30 * 60 * 1000;
const IDB_HISTORY_KEY = "ac-ctrl:history";

// ─── Default values ────────────────────────────────────────────────────────────

const DEFAULT_RULES: RulesPayload = {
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

function makeDefaultLines(): LineState[] {
  return ([1, 2, 3, 4] as const).map((id) => ({
    id,
    name:    `Line ${id}`,
    on:      false,
    pending: false,
    reason:  "manual" as LineReason,
  }));
}

// ─── Store interface ──────────────────────────────────────────────────────────

export interface AppStore {
  // ── MQTT client (set once by MqttProvider, never recreated on nav) ──────────
  mqttClient: MqttClient | null;
  setMqttClient: (client: MqttClient | null) => void;

  // ── Connection / device status ────────────────────────────────────────────
  connectionStatus: ConnectionStatus;
  setConnectionStatus: (status: ConnectionStatus) => void;

  deviceStatus: DeviceStatus;
  setDeviceStatus: (status: DeviceStatus) => void;

  // ── Telemetry ──────────────────────────────────────────────────────────────
  telemetry: TelemetryPayload | null;
  setTelemetry: (t: TelemetryPayload) => void;

  // ── Lines ──────────────────────────────────────────────────────────────────
  lines: LineState[];

  /** Called when a state message arrives from the ESP32. Clears pending. */
  setLineState: (
    id: number,
    payload: { on: boolean; reason: LineReason }
  ) => void;

  /** Set the pending spinner state for a toggle in flight */
  setLinePending: (id: number, pending: boolean) => void;

  /** Update a line's display name (persists to localStorage) */
  setLineName: (id: number, name: string) => void;

  /** Load line names from localStorage (called once by MqttProvider on mount) */
  loadLineNames: () => void;

  /**
   * Persist current line names to localStorage.
   * Internal helper; also exposed so the /control page can call it on blur.
   */
  saveLineNames: () => void;

  /** Reset all line names to "Line N" defaults and clear localStorage entry */
  resetLineNames: () => void;

  // ── Rules ──────────────────────────────────────────────────────────────────
  /** The draft being edited in the UI (not yet sent to the device) */
  rulesDraft: RulesPayload;

  /** The rules the ESP32 confirmed it actually applied (from config/applied) */
  rulesApplied: RulesPayload | null;

  /** Patch the draft without replacing it entirely */
  setRulesDraft: (patch: Partial<RulesPayload>) => void;

  /** Called when config/applied arrives — updates applied & syncs draft */
  setRulesApplied: (rules: RulesPayload) => void;

  /** Discard draft changes — revert to last applied (or defaults) */
  resetRulesDraft: () => void;

  // ── Events ─────────────────────────────────────────────────────────────────
  events: AppEvent[];
  unreadCount: number;

  /** Add an event from the MQTT event topic */
  addEvent: (e: EventPayload) => void;

  /** Mark every event as read (for the notification bell) */
  markAllEventsRead: () => void;

  // ── History ────────────────────────────────────────────────────────────────
  history: HistoryPoint[];

  /** Append a live telemetry point; prunes entries older than 30 min */
  pushHistory: (point: Omit<HistoryPoint, "stale">) => void;

  /**
   * Flush current history to IndexedDB.
   * Called on a 10s interval, visibilitychange(hidden), and pagehide.
   * All in the root MqttProvider — not tied to any specific page.
   */
  flushHistory: () => Promise<void>;

  /**
   * Restore history from IndexedDB on app load.
   * Drops points older than 30 min; marks restored points as stale=true.
   * Called before the first telemetry arrives.
   */
  restoreHistory: () => Promise<void>;
}

// ─── Store ────────────────────────────────────────────────────────────────────

export const useAppStore = create<AppStore>((set, get) => ({
  // ── MQTT ──────────────────────────────────────────────────────────────────
  mqttClient: null,
  setMqttClient: (client) => set({ mqttClient: client }),

  // ── Connection / device ───────────────────────────────────────────────────
  connectionStatus: "offline",
  setConnectionStatus: (connectionStatus) => set({ connectionStatus }),

  deviceStatus: "unknown",
  setDeviceStatus: (deviceStatus) => set({ deviceStatus }),

  // ── Telemetry ─────────────────────────────────────────────────────────────
  telemetry: null,
  setTelemetry: (telemetry) => set({ telemetry }),

  // ── Lines ─────────────────────────────────────────────────────────────────
  lines: makeDefaultLines(),

  setLineState: (id, { on, reason }) =>
    set((state) => ({
      lines: state.lines.map((l) =>
        l.id === id
          ? // Always clear pending when the ESP32 confirms state
            { ...l, on, reason, pending: false }
          : l
      ),
    })),

  setLinePending: (id, pending) =>
    set((state) => ({
      lines: state.lines.map((l) => (l.id === id ? { ...l, pending } : l)),
    })),

  setLineName: (id, rawName) => {
    const name = sanitiseLineName(rawName, id);
    set((state) => ({
      lines: state.lines.map((l) => (l.id === id ? { ...l, name } : l)),
    }));
    // Persist immediately after the synchronous state update
    get().saveLineNames();
  },

  loadLineNames: () => {
    if (typeof window === "undefined") return;
    const deviceId = process.env.NEXT_PUBLIC_DEVICE_ID ?? "esp01";
    try {
      const raw = localStorage.getItem(`names:${deviceId}`);
      if (!raw) return;
      const names = JSON.parse(raw) as Record<string, string>;
      set((state) => ({
        lines: state.lines.map((l) => ({
          ...l,
          name: sanitiseLineName(names[String(l.id)] ?? "", l.id),
        })),
      }));
    } catch {
      console.warn("[Store] Failed to load line names from localStorage");
    }
  },

  saveLineNames: () => {
    if (typeof window === "undefined") return;
    const deviceId = process.env.NEXT_PUBLIC_DEVICE_ID ?? "esp01";
    const names: Record<string, string> = {};
    get().lines.forEach((l) => { names[String(l.id)] = l.name; });
    try {
      localStorage.setItem(`names:${deviceId}`, JSON.stringify(names));
    } catch {
      console.warn("[Store] Failed to save line names to localStorage");
    }
  },

  resetLineNames: () => {
    if (typeof window === "undefined") return;
    const deviceId = process.env.NEXT_PUBLIC_DEVICE_ID ?? "esp01";
    try { localStorage.removeItem(`names:${deviceId}`); } catch { /* noop */ }
    set((state) => ({
      lines: state.lines.map((l) => ({ ...l, name: `Line ${l.id}` })),
    }));
  },

  // ── Rules ─────────────────────────────────────────────────────────────────
  rulesDraft:   { ...DEFAULT_RULES },
  rulesApplied: null,

  setRulesDraft: (patch) =>
    set((state) => ({ rulesDraft: { ...state.rulesDraft, ...patch } })),

  setRulesApplied: (rules) =>
    // When device echoes applied config, sync draft to reflect actual device state
    set({ rulesApplied: rules, rulesDraft: { ...rules } }),

  resetRulesDraft: () =>
    set((state) => ({
      rulesDraft: state.rulesApplied ? { ...state.rulesApplied } : { ...DEFAULT_RULES },
    })),

  // ── Events ────────────────────────────────────────────────────────────────
  events:      [],
  unreadCount: 0,

  addEvent: (e) =>
    set((state) => {
      const event: AppEvent = {
        id:    generateEventId(),
        sev:   e.sev,
        msg:   e.msg,
        ts:    e.ts,
        read:  false,
      };
      return {
        events:      [event, ...state.events].slice(0, MAX_EVENTS),
        unreadCount: state.unreadCount + 1,
      };
    }),

  markAllEventsRead: () =>
    set((state) => ({
      events:      state.events.map((e) => ({ ...e, read: true })),
      unreadCount: 0,
    })),

  // ── History ───────────────────────────────────────────────────────────────
  history: [],

  pushHistory: (point) =>
    set((state) => {
      const cutoff = Date.now() - MAX_HISTORY_MS;
      // Drop points older than 30 min, then append the new live point
      const next = [
        ...state.history.filter((p) => p.ts > cutoff),
        { ...point, stale: false as const },
      ];
      return { history: next };
    }),

  flushHistory: async () => {
    if (typeof window === "undefined") return;
    try {
      const history = get().history;
      await idbSet(IDB_HISTORY_KEY, history);
    } catch (err) {
      console.warn("[Store] IDB flush failed:", err);
    }
  },

  restoreHistory: async () => {
    if (typeof window === "undefined") return;
    try {
      const stored = await idbGet<HistoryPoint[]>(IDB_HISTORY_KEY);
      if (!stored || !Array.isArray(stored) || stored.length === 0) return;

      const cutoff = Date.now() - MAX_HISTORY_MS;
      const restored = stored
        .filter((p) => typeof p.ts === "number" && p.ts > cutoff)
        .map<HistoryPoint>((p) => ({ ...p, stale: true }));

      if (restored.length > 0) {
        set({ history: restored });
        console.info(
          `[Store] Restored ${restored.length} history points from IndexedDB` +
          ` (oldest: ${new Date(restored[0].ts).toLocaleTimeString()})`
        );
      }
    } catch (err) {
      console.warn("[Store] IDB restore failed:", err);
    }
  },
}));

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
import { toast } from "sonner";
import { playAlertTone } from "@/lib/sound";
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
  TouConfig,
  AnomalyRecord,
  LanFallbackConfig,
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
  priority:    [1, 2],
  lineCaps:    [0, 0],
  quotas:      [0, 0],
};

function makeDefaultLines(): LineState[] {
  return [
    {
      id: 1,
      name: "Line 1",
      on: false,
      pending: false,
      reason: "manual" as LineReason,
    },
    {
      id: 2,
      name: "Line 2",
      on: false,
      pending: false,
      reason: "manual" as LineReason,
    },
  ];
}

const DEFAULT_TOU: TouConfig = {
  enabled: true,
  peakStart: "18:00",
  peakEnd: "22:00",
  peakRate: 11.5,
  offPeakRate: 6.0,
  autoShedNormalInPeak: false,
};

const DEFAULT_LAN: LanFallbackConfig = {
  enabled: false,
  lanUrl: "ws://esp32_01.local:81",
  isUsingLan: false,
};

// ─── Store interface ──────────────────────────────────────────────────────────

export interface AppStore {
  // ── MQTT client (set once by MqttProvider, never recreated on nav) ──────────
  mqttClient: MqttClient | null;
  setMqttClient: (client: MqttClient | null) => void;

  // ── Navigation & Views ─────────────────────────────────────────────────────
  activeTab: string;
  setActiveTab: (tab: string) => void;
  selectedLineTab: number; // 0 = Combined/All, 1 = Line 1, 2 = Line 2
  setSelectedLineTab: (tab: number) => void;

  // ── Theme (Dark / Light) ──────────────────────────────────────────────────
  theme: "dark" | "light";
  setTheme: (theme: "dark" | "light") => void;
  toggleTheme: () => void;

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

  /** Set which line is Priority (first in list) and which is Normal (sheds first) */
  setPriorityLine: (priorityId: 1 | 2) => void;

  // ── Time-of-Use (ToU) Scheduling ──────────────────────────────────────────
  touConfig: TouConfig;
  setTouConfig: (cfg: Partial<TouConfig>) => void;

  // ── Appliance Health & Anomaly Flags ──────────────────────────────────────
  anomalies: AnomalyRecord[];
  addAnomaly: (a: Omit<AnomalyRecord, "id">) => void;
  clearAnomalies: () => void;

  // ── Local LAN Fallback ────────────────────────────────────────────────────
  lanConfig: LanFallbackConfig;
  setLanConfig: (cfg: Partial<LanFallbackConfig>) => void;

  // ── Sound Alarms ──────────────────────────────────────────────────────────
  soundMuted: boolean;
  toggleSoundMuted: () => void;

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
  // ── Navigation & Line selection ───────────────────────────────────────────
  activeTab: "/dashboard",
  setActiveTab: (activeTab) => set({ activeTab }),
  selectedLineTab: 0,
  setSelectedLineTab: (selectedLineTab) => set({ selectedLineTab }),

  // ── Theme (Dark / Light) ──────────────────────────────────────────────────
  theme: "dark",
  setTheme: (theme) => {
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("ac-ctrl:theme", theme);
        document.documentElement.classList.toggle("dark", theme === "dark");
      } catch {}
    }
    set({ theme });
  },
  toggleTheme: () => {
    const nextTheme = get().theme === "dark" ? "light" : "dark";
    get().setTheme(nextTheme);
  },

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
  setTelemetry: (telemetry) =>
    set((state) => {
      const updatedLines = state.lines.map((l) => {
        const pzemMetric = telemetry.lines?.find((m) => m.id === l.id);
        if (pzemMetric) {
          return {
            ...l,
            watts: pzemMetric.w,
            metrics: pzemMetric,
          };
        }
        return l;
      });
      return { telemetry, lines: updatedLines };
    }),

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
    // Store the raw value while the user is typing.
    // saveLineNames() will sanitise via sanitiseLineName before persisting.
    set((state) => ({
      lines: state.lines.map((l) => (l.id === id ? { ...l, name: rawName } : l)),
    }));
    // Debounce: persist only valid lengths (≤ 16 chars) to avoid thrashing storage
    if (rawName.length <= 16) get().saveLineNames();
  },

  loadLineNames: () => {
    if (typeof window === "undefined") return;
    // Restore Theme
    try {
      const savedTheme = localStorage.getItem("ac-ctrl:theme") as "dark" | "light" | null;
      if (savedTheme) {
        set({ theme: savedTheme });
        document.documentElement.classList.toggle("dark", savedTheme === "dark");
      }
    } catch {}

    const deviceId = process.env.NEXT_PUBLIC_DEVICE_ID ?? "esp32_01";
    try {
      const raw = localStorage.getItem(`names:${deviceId}`);
      if (!raw) return;
      const names = JSON.parse(raw) as Record<string, string>;
      let needsResave = false;
      const updatedLines = get().lines.map((l) => {
        let loaded = sanitiseLineName(names[String(l.id)] ?? "", l.id);
        // Clean legacy strings if "(Priority)" or "(Normal)" were saved in name
        const cleaned = loaded.replace(/\s*\((?:Priority|Normal)\)/gi, "").trim();
        if (cleaned !== loaded) {
          needsResave = true;
          loaded = cleaned || `Line ${l.id}`;
        }
        return {
          ...l,
          name: loaded,
        };
      });
      set({ lines: updatedLines });
      if (needsResave) {
        get().saveLineNames();
      }
    } catch {
      console.warn("[Store] Failed to load line names from localStorage");
    }
  },

  saveLineNames: () => {
    if (typeof window === "undefined") return;
    const deviceId = process.env.NEXT_PUBLIC_DEVICE_ID ?? "esp32_01";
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
    const deviceId = process.env.NEXT_PUBLIC_DEVICE_ID ?? "esp32_01";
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

  setPriorityLine: (priorityId: 1 | 2) => {
    const normalId = priorityId === 1 ? 2 : 1;
    set((state) => ({
      rulesDraft: {
        ...state.rulesDraft,
        priority: [priorityId, normalId],
      },
    }));
  },

  setRulesApplied: (rules) =>
    // When device echoes applied config, sync draft to reflect actual device state
    set({ rulesApplied: rules, rulesDraft: { ...rules } }),

  resetRulesDraft: () =>
    set((state) => ({
      rulesDraft: state.rulesApplied ? { ...state.rulesApplied } : { ...DEFAULT_RULES },
    })),

  // ── Time-of-Use (ToU) Scheduling ──────────────────────────────────────────
  touConfig: { ...DEFAULT_TOU },
  setTouConfig: (cfg) =>
    set((state) => {
      const updated = { ...state.touConfig, ...cfg };
      if (typeof window !== "undefined") {
        try { localStorage.setItem("ac-ctrl:tou-config", JSON.stringify(updated)); } catch {}
      }
      return { touConfig: updated };
    }),

  // ── Appliance Health & Anomaly Signatures ─────────────────────────────────
  anomalies: [],
  addAnomaly: (a) =>
    set((state) => ({
      anomalies: [
        { id: generateEventId(), ...a },
        ...state.anomalies,
      ].slice(0, 50),
    })),
  clearAnomalies: () => set({ anomalies: [] }),

  // ── Local LAN Fallback ────────────────────────────────────────────────────
  lanConfig: { ...DEFAULT_LAN },
  setLanConfig: (cfg) =>
    set((state) => {
      const updated = { ...state.lanConfig, ...cfg };
      if (typeof window !== "undefined") {
        try { localStorage.setItem("ac-ctrl:lan-config", JSON.stringify(updated)); } catch {}
      }
      return { lanConfig: updated };
    }),

  // ── Multi-Channel Sound Alarms ────────────────────────────────────────────
  soundMuted: false,
  toggleSoundMuted: () =>
    set((state) => {
      const next = !state.soundMuted;
      if (typeof window !== "undefined") {
        try { localStorage.setItem("ac-ctrl:sound-muted", String(next)); } catch {}
      }
      return { soundMuted: next };
    }),

  // ── Events ────────────────────────────────────────────────────────────────
  events:      [],
  unreadCount: 0,

  addEvent: (e) => {
    // Audio alarm tone
    playAlertTone(e.sev);

    // Show in-app toast notification
    if (typeof window !== "undefined") {
      if (e.sev === "CRITICAL") toast.error(e.msg);
      else if (e.sev === "WARNING") toast.warning(e.msg);
      else toast.info(e.msg);

      // Fire system browser Notification for WARNING / CRITICAL if granted
      if (
        (e.sev === "WARNING" || e.sev === "CRITICAL") &&
        "Notification" in window &&
        Notification.permission === "granted"
      ) {
        try {
          new Notification(
            `${e.sev === "CRITICAL" ? "CRITICAL ALERT" : "WARNING"}: AC Load Panel`,
            {
              body: e.msg,
              icon: "/icons/icon-192.png",
              badge: "/icons/icon-192.png",
            }
          );
        } catch {
          // Ignore notification errors in unsupported/restricted contexts
        }
      }
    }

    set((state) => {
      const event: AppEvent = {
        id:   generateEventId(),
        sev:  e.sev,
        msg:  e.msg,
        ts:   e.ts,
        read: false,
      };
      return {
        events:      [event, ...state.events].slice(0, MAX_EVENTS),
        unreadCount: state.unreadCount + 1,
      };
    });
  },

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

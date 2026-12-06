/**
 * components/AlertDrawer.tsx
 * Multi-Channel Alert Center:
 *  - Slide-in Sheet showing real-time event logs, trips, and quota alerts
 *  - Web Push notification toggle & browser permission request
 *  - Web Audio synthesized alarm tone Mute/Unmute toggle & Test tone
 *  - Appliance Health & Anomaly Flags log
 */
"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Info,
  AlertCircle,
  X,
  BellOff,
  Bell,
  Volume2,
  VolumeX,
  Activity,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetClose,
} from "@/components/ui/sheet";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { useAppStore } from "@/lib/store";
import { playAlertTone } from "@/lib/sound";
import { cn } from "@/lib/utils";
import type { AppEvent } from "@/lib/types";

// ─── Severity config ──────────────────────────────────────────────────────────

const SEV_CONFIG: Record<
  AppEvent["sev"],
  { icon: React.ReactNode; className: string; dotClass: string }
> = {
  INFO: {
    icon:      <Info size={14} aria-hidden />,
    className: "text-sky-600 dark:text-sky-400",
    dotClass:  "bg-sky-500 dark:bg-sky-400",
  },
  WARNING: {
    icon:      <AlertTriangle size={14} aria-hidden />,
    className: "text-amber-600 dark:text-amber-400",
    dotClass:  "bg-amber-500 dark:bg-amber-400",
  },
  CRITICAL: {
    icon:      <AlertCircle size={14} aria-hidden />,
    className: "text-red-600 dark:text-red-400",
    dotClass:  "bg-red-500 dark:bg-red-400",
  },
};

const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

function relativeTime(tsSeconds: number): string {
  const diffMs  = Date.now() - tsSeconds * 1000;
  const diffSec = Math.round(diffMs / 1000);

  if (diffSec < 60)    return rtf.format(-diffSec,           "second");
  if (diffSec < 3600)  return rtf.format(-Math.floor(diffSec / 60),  "minute");
  if (diffSec < 86400) return rtf.format(-Math.floor(diffSec / 3600),"hour");
  return rtf.format(-Math.floor(diffSec / 86400), "day");
}

function absoluteTime(tsSeconds: number): string {
  return new Date(tsSeconds * 1000).toLocaleString();
}

interface AlertDrawerProps {
  open:    boolean;
  onClose: () => void;
}

export function AlertDrawer({ open, onClose }: AlertDrawerProps) {
  const events           = useAppStore((s) => s.events);
  const markAllRead      = useAppStore((s) => s.markAllEventsRead);
  const soundMuted       = useAppStore((s) => s.soundMuted);
  const toggleSoundMuted = useAppStore((s) => s.toggleSoundMuted);
  const anomalies        = useAppStore((s) => s.anomalies);
  const [activeTab, setActiveTab] = useState<"events" | "anomalies">("events");
  const [notifPermission, setNotifPermission] = useState<string>("granted");

  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      setNotifPermission(Notification.permission);
    }
  }, []);

  const requestNotif = async () => {
    if (typeof window !== "undefined" && "Notification" in window) {
      const p = await Notification.requestPermission();
      setNotifPermission(p);
    }
  };

  useEffect(() => {
    if (open) markAllRead();
  }, [open, markAllRead]);

  return (
    <Sheet open={open} onOpenChange={(v: boolean) => !v && onClose()}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-md bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 flex flex-col p-0 text-zinc-900 dark:text-zinc-100"
        showCloseButton={false}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-zinc-200 dark:border-zinc-800 shrink-0">
          <div>
            <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">Multi-Channel Alert Center</h2>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              Live notifications, sound alarms & anomaly telemetry
            </p>
          </div>
          <div className="flex items-center gap-1">
            {/* Audio alarm mute / unmute button */}
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={toggleSoundMuted}
              className={cn(
                "h-8 w-8 rounded-lg",
                soundMuted ? "text-zinc-400 hover:text-zinc-600" : "text-emerald-500 hover:bg-emerald-500/10"
              )}
              title={soundMuted ? "Audio alarms muted" : "Audio alarms active"}
              aria-label={soundMuted ? "Unmute alarms" : "Mute alarms"}
            >
              {soundMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </Button>

            <SheetClose
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="h-8 w-8 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                  aria-label="Close alerts"
                />
              }
            >
              <X size={16} aria-hidden />
            </SheetClose>
          </div>
        </div>

        {/* Tab switcher: Events vs Appliance Anomalies */}
        <div className="flex border-b border-zinc-200 dark:border-zinc-800 px-4 pt-2 gap-4 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab("events")}
            className={cn(
              "pb-2 border-b-2 transition-colors",
              activeTab === "events"
                ? "border-emerald-500 text-emerald-600 dark:text-emerald-400"
                : "border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
            )}
          >
            System Events ({events.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("anomalies")}
            className={cn(
              "pb-2 border-b-2 transition-colors flex items-center gap-1.5",
              activeTab === "anomalies"
                ? "border-emerald-500 text-emerald-600 dark:text-emerald-400"
                : "border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
            )}
          >
            <Activity size={13} />
            Appliance Anomalies ({anomalies.length})
          </button>
        </div>

        {/* Push Notification permission banner */}
        {notifPermission === "default" && (
          <div className="flex items-center justify-between gap-3 px-4 py-2 bg-zinc-50 dark:bg-zinc-950/80 border-b border-zinc-200 dark:border-zinc-800 text-xs">
            <div className="flex items-center gap-2 text-zinc-700 dark:text-zinc-300">
              <Bell size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Enable background browser push alerts</span>
            </div>
            <button
              type="button"
              onClick={requestNotif}
              className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 hover:bg-emerald-100 dark:hover:bg-emerald-500/20 px-2.5 py-1 rounded transition-colors"
            >
              Enable
            </button>
          </div>
        )}

        {/* Tab contents */}
        {activeTab === "events" ? (
          <ScrollArea className="flex-1 overflow-auto">
            {events.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 py-16 text-zinc-500">
                <BellOff size={32} />
                <p className="text-sm">No events logged yet</p>
              </div>
            ) : (
              <ul className="divide-y divide-zinc-200 dark:divide-zinc-800/60" role="list">
                {events.map((event) => (
                  <EventItem key={event.id} event={event} />
                ))}
              </ul>
            )}
          </ScrollArea>
        ) : (
          <ScrollArea className="flex-1 overflow-auto p-4 space-y-3">
            {anomalies.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 py-16 text-zinc-500">
                <Activity size={32} />
                <p className="text-sm">No anomalous electrical signatures detected</p>
                <p className="text-xs text-zinc-500 text-center max-w-xs">
                  The panel monitors active power and flags unexpected spikes or drops exceeding ±600 W.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {anomalies.map((a) => (
                  <div
                    key={a.id}
                    className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950/80 border border-zinc-200 dark:border-zinc-800 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className={cn(
                        "font-semibold uppercase tracking-wider text-[10px] px-2 py-0.5 rounded",
                        a.type === "spike"
                          ? "bg-red-50 dark:bg-red-500/15 text-red-700 dark:text-red-400 border border-red-200 dark:border-red-500/30"
                          : "bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-500/30"
                      )}>
                        Wattage {a.type}
                      </span>
                      <span className="text-zinc-500 text-[10px]">
                        {new Date(a.ts).toLocaleTimeString()}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-700 dark:text-zinc-200">
                      Delta: <strong className="text-zinc-900 dark:text-white font-mono">{a.type === "spike" ? "+" : "-"}{Math.round(a.deltaW)} W</strong> from {Math.round(a.baselineW)} W baseline to {Math.round(a.currentW)} W.
                    </p>
                  </div>
                ))}
              </div>
            )}
          </ScrollArea>
        )}
      </SheetContent>
    </Sheet>
  );
}

// ─── Event list item ──────────────────────────────────────────────────────────

function EventItem({ event }: { event: AppEvent }) {
  const sev = SEV_CONFIG[event.sev];

  return (
    <li className={cn("flex gap-3 px-4 py-3", !event.read && "bg-emerald-50/70 dark:bg-zinc-800/30")}>
      <div className={cn("mt-0.5 shrink-0", sev.className)}>
        {sev.icon}
      </div>

      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-xs text-zinc-800 dark:text-zinc-200 leading-snug break-words">
          {event.msg}
        </p>
        <div className="flex items-center gap-2">
          <span
            className={cn("w-1.5 h-1.5 rounded-full shrink-0", sev.dotClass)}
            aria-label={event.sev}
          />
          <time
            dateTime={new Date(event.ts * 1000).toISOString()}
            title={absoluteTime(event.ts)}
            className="text-[10px] text-zinc-500"
          >
            {relativeTime(event.ts)}
          </time>
        </div>
      </div>

      {!event.read && (
        <span
          aria-label="Unread"
          className="mt-1.5 w-2 h-2 rounded-full bg-emerald-400 shrink-0"
        />
      )}
    </li>
  );
}

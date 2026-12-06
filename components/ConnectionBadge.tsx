/**
 * components/ConnectionBadge.tsx
 * Displays the MQTT broker connection status and device online/offline status.
 * Reads from Zustand store — no props needed.
 *
 * Three connection states: Connected, Reconnecting…, Broker offline
 * Two device states: online (shown in green), offline (shown in red/amber)
 */
"use client";

import { useAppStore } from "@/lib/store";
import type { ConnectionStatus, DeviceStatus } from "@/lib/types";
import { Wifi, WifiOff, RefreshCw, Radio, RadioTower } from "lucide-react";
import { cn } from "@/lib/utils-cn";

// ─── Sub-badge: MQTT broker connection ───────────────────────────────────────

const connectionConfig: Record<
  ConnectionStatus,
  { label: string; icon: React.ReactNode; className: string }
> = {
  connected: {
    label:     "Connected",
    icon:      <Wifi size={13} aria-hidden />,
    className: "bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30",
  },
  reconnecting: {
    label:     "Reconnecting…",
    icon:      <RefreshCw size={13} className="animate-spin" aria-hidden />,
    className: "bg-amber-50 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/30",
  },
  offline: {
    label:     "Broker offline",
    icon:      <WifiOff size={13} aria-hidden />,
    className: "bg-red-50 dark:bg-red-500/20 text-red-700 dark:text-red-400 border-red-200 dark:border-red-500/30",
  },
};

const deviceConfig: Record<
  DeviceStatus,
  { label: string; icon: React.ReactNode; className: string }
> = {
  online: {
    label:     "Device online",
    icon:      <RadioTower size={13} aria-hidden />,
    className: "bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30",
  },
  offline: {
    label:     "Device offline",
    icon:      <Radio size={13} aria-hidden />,
    className: "bg-red-50 dark:bg-red-500/20 text-red-700 dark:text-red-400 border-red-200 dark:border-red-500/30",
  },
  unknown: {
    label:     "Waiting…",
    icon:      <Radio size={13} className="opacity-60" aria-hidden />,
    className: "bg-zinc-100 dark:bg-zinc-700/40 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-600/30",
  },
};

// ─── Component ────────────────────────────────────────────────────────────────

interface ConnectionBadgeProps {
  /** When true, only shows the connection badge (not the device badge) */
  compact?: boolean;
  className?: string;
}

export function ConnectionBadge({ compact = false, className }: ConnectionBadgeProps) {
  const connectionStatus = useAppStore((s) => s.connectionStatus);
  const deviceStatus     = useAppStore((s) => s.deviceStatus);

  const conn   = connectionConfig[connectionStatus];
  const device = deviceConfig[deviceStatus];

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`Broker: ${conn.label}. Device: ${device.label}`}
      className={cn("flex items-center gap-2", className)}
    >
      {/* Broker badge */}
      <span
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5",
          "text-xs font-medium tabular-nums leading-none",
          "transition-colors duration-300",
          conn.className
        )}
      >
        {conn.icon}
        <span>{conn.label}</span>
      </span>

      {/* Device badge (hidden when compact) */}
      {!compact && (
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5",
            "text-xs font-medium leading-none",
            "transition-colors duration-300",
            device.className
          )}
        >
          {device.icon}
          <span>{device.label}</span>
        </span>
      )}
    </div>
  );
}

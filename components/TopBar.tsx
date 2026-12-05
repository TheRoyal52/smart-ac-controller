/**
 * components/TopBar.tsx
 * Fixed top navigation bar shown on all app pages.
 * Features:
 *  - Mobile brand title + source indicator (Grid / Inverter)
 *  - Theme Toggle (Light / Dark mode)
 *  - Notification bell with unread badge count
 *  - Connection badge
 */
"use client";

import { Bell, Zap, BatteryCharging, Sun, Moon } from "lucide-react";
import { useAppStore } from "@/lib/store";
import { ConnectionBadge } from "@/components/ConnectionBadge";
import { cn } from "@/lib/utils";

interface TopBarProps {
  onAlertBellClick?: () => void;
}

export function TopBar({ onAlertBellClick }: TopBarProps) {
  const telemetry    = useAppStore((s) => s.telemetry);
  const unreadCount  = useAppStore((s) => s.unreadCount);
  const theme        = useAppStore((s) => s.theme);
  const toggleTheme  = useAppStore((s) => s.toggleTheme);

  const src = telemetry?.src ?? null;

  return (
    <header
      className={cn(
        "fixed top-0 right-0 left-0 z-40 h-14",
        "md:left-60",
        "bg-white/90 dark:bg-zinc-950/95 backdrop-blur-md border-b border-zinc-200 dark:border-zinc-800",
        "flex items-center gap-2 sm:gap-3 px-3 sm:px-4 transition-colors",
      )}
    >
      {/* Brand (mobile only — desktop uses sidebar) */}
      <div className="flex items-center gap-2 md:hidden">
        <Zap size={18} className="text-emerald-500 dark:text-emerald-400 shrink-0" aria-hidden />
        <span className="text-sm font-bold text-zinc-900 dark:text-white">AC Controller</span>
      </div>

      {/* Source indicator */}
      {src && (
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1",
            "text-xs font-semibold border",
            src === "grid"
              ? "bg-sky-50 dark:bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-200 dark:border-sky-500/30"
              : "bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-500/30",
          )}
          aria-label={`Power source: ${src}`}
        >
          {src === "grid" ? (
            <Zap size={11} aria-hidden />
          ) : (
            <BatteryCharging size={11} aria-hidden />
          )}
          {src === "grid" ? "Grid" : "Inverter"}
        </span>
      )}

      {/* Spacer */}
      <div className="flex-1" />

      {/* Connection badge */}
      <ConnectionBadge compact className="hidden sm:flex" />

      {/* Theme Toggle (Light / Dark) */}
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
        title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
        className={cn(
          "flex items-center justify-center w-9 h-9 rounded-lg transition-colors",
          "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800",
        )}
      >
        {theme === "dark" ? (
          <Sun size={18} className="text-amber-400" aria-hidden />
        ) : (
          <Moon size={18} className="text-zinc-700" aria-hidden />
        )}
      </button>

      {/* Notification bell */}
      <button
        type="button"
        onClick={onAlertBellClick}
        aria-label={`Alerts${unreadCount > 0 ? ` — ${unreadCount} unread` : ""}`}
        className={cn(
          "relative flex items-center justify-center",
          "w-9 h-9 rounded-lg",
          "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800",
          "transition-colors duration-150",
        )}
      >
        <Bell size={18} aria-hidden />
        {unreadCount > 0 && (
          <span
            aria-hidden
            className={cn(
              "absolute -top-0.5 -right-0.5",
              "flex items-center justify-center",
              "min-w-[16px] h-4 px-1 rounded-full",
              "bg-red-500 text-white text-[9px] font-bold leading-none",
            )}
          >
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>
    </header>
  );
}

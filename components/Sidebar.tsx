/**
 * components/Sidebar.tsx
 * Desktop sidebar navigation — hidden on mobile, shown on md+.
 * Provides instant 0ms tab switching across core views with URL synchronization.
 * Supports light and dark modes with high contrast and smooth transitions.
 */
"use client";

import Link from "next/link";
import {
  LayoutDashboard,
  Sliders,
  ShieldCheck,
  BarChart3,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ConnectionBadge } from "@/components/ConnectionBadge";
import { useAppStore } from "@/lib/store";

const NAV_ITEMS = [
  { href: "/dashboard",  label: "Dashboard",  icon: LayoutDashboard },
  { href: "/control",    label: "Control",    icon: Sliders         },
  { href: "/protection", label: "Protection", icon: ShieldCheck     },
  { href: "/analytics",  label: "Analytics",  icon: BarChart3       },
] as const;

export function Sidebar() {
  const activeTab    = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  const handleNavClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    href: string
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    if (activeTab !== href) {
      setActiveTab(href);
      if (typeof window !== "undefined") {
        window.history.pushState(null, "", href);
      }
    }
  };

  return (
    <aside
      aria-label="Sidebar navigation"
      className={cn(
        "hidden md:flex flex-col",
        "fixed top-0 left-0 bottom-0 z-40 w-60",
        "bg-white dark:bg-zinc-900/95 backdrop-blur-md border-r border-zinc-200 dark:border-zinc-800",
        "transition-colors",
      )}
    >
      {/* Brand */}
      <div className="flex items-center gap-2.5 px-5 py-5 border-b border-zinc-200 dark:border-zinc-800">
        <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-500 dark:text-emerald-400">
          <Zap size={18} aria-hidden />
        </div>
        <div>
          <p className="text-sm font-bold text-zinc-900 dark:text-white leading-none">AC Controller</p>
          <p className="text-[10px] text-zinc-500 mt-0.5">Dual-PZEM Smart Panel</p>
        </div>
      </div>

      {/* Nav links */}
      <nav className="flex-1 px-3 py-4">
        <ul className="space-y-1" role="list">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active = activeTab.startsWith(href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  prefetch={true}
                  onClick={(e) => handleNavClick(e, href)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-3 px-3 py-2.5 rounded-lg select-none",
                    "text-sm font-medium transition-all duration-100 cursor-pointer",
                    active
                      ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-semibold shadow-sm"
                      : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100",
                  )}
                >
                  <Icon
                    size={18}
                    strokeWidth={active ? 2.5 : 1.75}
                    aria-hidden
                  />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Connection status at bottom */}
      <div className="px-4 py-4 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
        <ConnectionBadge className="flex-col items-start gap-1.5" />
        <p className="text-[10px] text-zinc-500 dark:text-zinc-600">
          Device: {process.env.NEXT_PUBLIC_DEVICE_ID ?? "esp32_01"}
        </p>
      </div>
    </aside>
  );
}

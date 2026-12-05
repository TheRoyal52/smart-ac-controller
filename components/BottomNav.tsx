/**
 * components/BottomNav.tsx
 * Fixed bottom navigation bar — shown on mobile, hidden on md+.
 * Provides instant 0ms tab switching across core views with URL synchronization.
 * Supports light & dark modes with iOS safe-area handling.
 */
"use client";

import Link from "next/link";
import {
  LayoutDashboard,
  Sliders,
  ShieldCheck,
  BarChart3,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/lib/store";

const NAV_ITEMS = [
  { href: "/dashboard",  label: "Dashboard",  icon: LayoutDashboard },
  { href: "/control",    label: "Control",    icon: Sliders         },
  { href: "/protection", label: "Protection", icon: ShieldCheck     },
  { href: "/analytics",  label: "Analytics",  icon: BarChart3       },
] as const;

export function BottomNav() {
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
    <nav
      aria-label="Main navigation"
      className={cn(
        "fixed bottom-0 inset-x-0 z-50 md:hidden",
        "bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md border-t border-zinc-200 dark:border-zinc-800",
        "pb-safe transition-colors",
      )}
    >
      <ul className="flex" role="list">
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const active = activeTab.startsWith(href);
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                prefetch={true}
                onClick={(e) => handleNavClick(e, href)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex flex-col items-center justify-center gap-1 py-2 w-full select-none",
                  "min-h-[56px] text-[10px] font-medium tracking-wide",
                  "transition-all duration-100 cursor-pointer",
                  active
                    ? "text-emerald-600 dark:text-emerald-400 font-semibold"
                    : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200",
                )}
              >
                <Icon
                  size={22}
                  strokeWidth={active ? 2.5 : 1.75}
                  aria-hidden
                />
                <span>{label}</span>
                {active && (
                  <span
                    aria-hidden
                    className="absolute bottom-[calc(env(safe-area-inset-bottom,0px)+4px)] w-4 h-0.5 rounded-full bg-emerald-500 dark:bg-emerald-400"
                  />
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

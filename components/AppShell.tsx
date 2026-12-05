/**
 * components/AppShell.tsx
 * Client wrapper that holds the navigation chrome (TopBar, Sidebar, BottomNav),
 * the AlertDrawer, and provides instant zero-delay tab switching across
 * the 4 main application views (/dashboard, /control, /protection, /analytics).
 *
 * When on "/" (landing page) or "/offline", standard children rendering is used.
 */
"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { TopBar }      from "@/components/TopBar";
import { Sidebar }     from "@/components/Sidebar";
import { BottomNav }   from "@/components/BottomNav";
import { AlertDrawer } from "@/components/AlertDrawer";
import { useAppStore } from "@/lib/store";
import { DashboardView }  from "@/components/views/DashboardView";
import { ControlView }    from "@/components/views/ControlView";
import { ProtectionView } from "@/components/views/ProtectionView";
import { AnalyticsView }  from "@/components/views/AnalyticsView";
import { cn } from "@/lib/utils";

interface AppShellProps {
  children: React.ReactNode;
}

const CORE_APP_ROUTES = ["/dashboard", "/control", "/protection", "/analytics"];

export function AppShell({ children }: AppShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const pathname = usePathname();
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  // Sync activeTab with pathname on direct load or route changes
  useEffect(() => {
    if (typeof window !== "undefined") {
      const p = window.location.pathname;
      if (CORE_APP_ROUTES.includes(p)) {
        setActiveTab(p);
      }
    }
  }, [pathname, setActiveTab]);

  // Support browser Back / Forward buttons instantly
  useEffect(() => {
    const handlePopState = () => {
      const p = window.location.pathname;
      if (CORE_APP_ROUTES.includes(p)) {
        setActiveTab(p);
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [setActiveTab]);

  // Landing page (/) uses its own full-screen layout without the app shell nav
  if (pathname === "/") {
    return <>{children}</>;
  }

  // Offline fallback page renders standalone
  if (pathname === "/offline") {
    return <>{children}</>;
  }

  const isCoreRoute = CORE_APP_ROUTES.includes(pathname) || CORE_APP_ROUTES.includes(activeTab);

  return (
    <>
      {/* Fixed sidebar — desktop only */}
      <Sidebar />

      {/* Fixed top bar */}
      <TopBar onAlertBellClick={() => setDrawerOpen(true)} />

      {/* Main content area */}
      <main
        id="main-content"
        className={cn(
          "min-h-dvh pt-14 md:pl-60",
          "pb-[calc(64px+env(safe-area-inset-bottom,0px))] md:pb-8",
        )}
      >
        {isCoreRoute ? (
          <>
            <div className={activeTab === "/dashboard" ? "block" : "hidden"}>
              <DashboardView />
            </div>
            <div className={activeTab === "/control" ? "block" : "hidden"}>
              <ControlView />
            </div>
            <div className={activeTab === "/protection" ? "block" : "hidden"}>
              <ProtectionView />
            </div>
            <div className={activeTab === "/analytics" ? "block" : "hidden"}>
              {activeTab === "/analytics" && <AnalyticsView />}
            </div>
          </>
        ) : (
          children
        )}
      </main>

      {/* Fixed bottom nav — mobile only */}
      <BottomNav />

      {/* Alert events drawer — triggered by notification bell */}
      <AlertDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </>
  );
}

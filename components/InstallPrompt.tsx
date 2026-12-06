/**
 * components/InstallPrompt.tsx
 * PWA "Add to Home Screen" install prompt.
 *
 * Listens for the browser's `beforeinstallprompt` event, then shows
 * a subtle bottom banner (above the BottomNav on mobile) when available.
 * The banner is dismissible; dismissed state is persisted in sessionStorage.
 *
 * Add <InstallPrompt /> to app/layout.tsx inside the MqttProvider.
 */
"use client";

import { useEffect, useState } from "react";
import { Download, X, Smartphone } from "lucide-react";
import { cn } from "@/lib/utils";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function InstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    // Check if already dismissed this session
    if (sessionStorage.getItem("pwa-install-dismissed") === "1") {
      setDismissed(true);
      return;
    }

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  if (!deferredPrompt || dismissed) return null;

  const handleInstall = async () => {
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    if (outcome === "dismissed") handleDismiss();
  };

  const handleDismiss = () => {
    sessionStorage.setItem("pwa-install-dismissed", "1");
    setDismissed(true);
  };

  return (
    <div
      role="dialog"
      aria-label="Install app prompt"
      className={cn(
        "fixed z-50 left-4 right-4",
        // Sit above BottomNav on mobile, above viewport edge on desktop
        "bottom-[calc(64px+env(safe-area-inset-bottom,0px)+12px)] md:bottom-6",
        "md:left-auto md:right-6 md:w-80",
      )}
    >
      <div
        className={cn(
          "flex items-center gap-3 rounded-2xl",
          "bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md",
          "border border-emerald-300 dark:border-emerald-500/25 shadow-xl shadow-zinc-900/15 dark:shadow-zinc-950/60",
          "px-4 py-3",
        )}
      >
        {/* Icon */}
        <div className="flex items-center justify-center w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 shrink-0">
          <Smartphone size={18} className="text-emerald-600 dark:text-emerald-400" aria-hidden />
        </div>

        {/* Text */}
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 leading-none mb-1">
            Install App
          </p>
          <p className="text-[10px] text-zinc-500 leading-tight">
            Add to home screen for the best experience
          </p>
        </div>

        {/* Install button */}
        <button
          type="button"
          onClick={handleInstall}
          className={cn(
            "flex items-center gap-1.5 rounded-lg px-2.5 py-1.5",
            "text-xs font-semibold text-emerald-700 dark:text-emerald-400",
            "bg-emerald-50 dark:bg-emerald-500/10 hover:bg-emerald-100 dark:hover:bg-emerald-500/20",
            "transition-colors duration-150 shrink-0",
          )}
          aria-label="Install the app"
        >
          <Download size={12} aria-hidden />
          Install
        </button>

        {/* Dismiss button */}
        <button
          type="button"
          onClick={handleDismiss}
          className="shrink-0 text-zinc-500 hover:text-zinc-800 dark:text-zinc-600 dark:hover:text-zinc-400 transition-colors"
          aria-label="Dismiss install prompt"
        >
          <X size={14} aria-hidden />
        </button>
      </div>
    </div>
  );
}

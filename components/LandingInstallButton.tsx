/**
 * components/LandingInstallButton.tsx
 * Interactive "Install App" button for the landing page.
 * Uses the beforeinstallprompt event when available, and provides
 * an iOS "Add to Home Screen" instructions sheet/modal fallback.
 */
"use client";

import { useEffect, useState } from "react";
import { Download, Share, PlusSquare, Check, Smartphone, X } from "lucide-react";
import { cn } from "@/lib/utils";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function LandingInstallButton() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isIOS, setIsIOS] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [showIOSModal, setShowIOSModal] = useState(false);

  useEffect(() => {
    // Check if running in standalone mode (already installed)
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsStandalone(standalone);

    // Detect iOS
    const userAgent = window.navigator.userAgent.toLowerCase();
    const isIosDevice =
      /iphone|ipad|ipod/.test(userAgent) &&
      !(window as unknown as { MSStream?: unknown }).MSStream;
    setIsIOS(isIosDevice);

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === "accepted") {
        setDeferredPrompt(null);
      }
    } else if (isIOS) {
      setShowIOSModal(true);
    } else {
      // Generic fallback for desktop / other browsers without event
      alert(
        "To install, tap your browser's menu (⋮ or Share) and select 'Install App' or 'Add to Home Screen'."
      );
    }
  };

  if (isStandalone) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-5 py-3 text-sm font-semibold text-emerald-400">
        <Check size={16} /> App Installed
      </span>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        className={cn(
          "w-full sm:w-auto flex items-center justify-center gap-2 rounded-xl",
          "border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20",
          "text-emerald-300 hover:text-emerald-200 font-bold px-6 py-3.5",
          "transition-all duration-150 shadow-md"
        )}
      >
        <Download size={18} />
        Install App
      </button>

      {/* iOS "Add to Home Screen" Instructions Modal */}
      {showIOSModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in"
        >
          <div className="relative w-full max-w-sm rounded-3xl bg-zinc-900 border border-zinc-800 p-6 space-y-4 shadow-2xl">
            <button
              type="button"
              onClick={() => setShowIOSModal(false)}
              className="absolute top-4 right-4 text-zinc-500 hover:text-zinc-200"
              aria-label="Close"
            >
              <X size={20} />
            </button>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 flex items-center justify-center text-emerald-400">
                <Smartphone size={20} />
              </div>
              <div>
                <h3 className="text-base font-bold text-zinc-100">
                  Install on iOS
                </h3>
                <p className="text-xs text-zinc-400">Add to your Home Screen</p>
              </div>
            </div>

            <ol className="space-y-3 text-xs text-zinc-300">
              <li className="flex items-start gap-3 bg-zinc-950/60 p-3 rounded-xl border border-zinc-800">
                <Share size={18} className="text-sky-400 shrink-0 mt-0.5" />
                <span>
                  1. Tap the <strong>Share</strong> button at the bottom of
                  Safari.
                </span>
              </li>
              <li className="flex items-start gap-3 bg-zinc-950/60 p-3 rounded-xl border border-zinc-800">
                <PlusSquare
                  size={18}
                  className="text-emerald-400 shrink-0 mt-0.5"
                />
                <span>
                  2. Scroll down and tap <strong>Add to Home Screen</strong>.
                </span>
              </li>
              <li className="flex items-start gap-3 bg-zinc-950/60 p-3 rounded-xl border border-zinc-800">
                <Check size={18} className="text-violet-400 shrink-0 mt-0.5" />
                <span>
                  3. Tap <strong>Add</strong> in the top-right corner to finish.
                </span>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSModal(false)}
              className="w-full rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white font-semibold py-2.5 text-xs transition-colors"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}

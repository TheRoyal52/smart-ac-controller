/**
 * app/offline/page.tsx
 * Offline fallback page served by the Serwist service worker when
 * the user navigates to an uncached route while offline.
 *
 * Deliberately minimal — no MQTT, no dynamic data.
 */
import Link from "next/link";
import { WifiOff, Zap } from "lucide-react";

export const metadata = {
  title: "Offline — AC Controller",
};

export default function OfflinePage() {
  return (
    <div className="min-h-dvh flex flex-col items-center justify-center gap-8 px-6 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
      {/* Icon */}
      <div className="flex items-center justify-center w-20 h-20 rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-sm">
        <WifiOff size={36} className="text-zinc-500 dark:text-zinc-600" />
      </div>

      {/* Text */}
      <div className="text-center space-y-2">
        <h1 className="text-xl font-bold">You&apos;re offline</h1>
        <p className="text-sm text-zinc-500 max-w-xs">
          This page isn&apos;t cached yet. Connect to the internet and try again,
          or go to the dashboard (which is cached and works offline).
        </p>
      </div>

      {/* CTA */}
      <Link
        href="/dashboard"
        className="flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold px-6 py-3 transition-colors"
      >
        <Zap size={16} />
        Go to Dashboard
      </Link>
    </div>
  );
}

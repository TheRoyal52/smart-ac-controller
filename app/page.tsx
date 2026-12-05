/**
 * app/page.tsx
 * Landing page - shown at "/" (the AppShell suppresses nav chrome for this route).
 *
 * Requirements:
 *  - Hero with short explanation of the system (ESP32 + PZEM-004T)
 *  - Feature cards: hysteresis protection, dynamic load shedding, per-line quotas, source profiles
 *  - Looping simulated live-demo preview using fake data (no MQTT needed)
 *  - "Install App" button using beforeinstallprompt (with iOS "Add to Home Screen" fallback)
 */
import Link from "next/link";
import {
  Zap,
  ShieldCheck,
  Scale,
  Sliders,
  BatteryCharging,
  Radio,
  ChevronRight,
  Cpu,
  Layers,
  Sparkles,
} from "lucide-react";
import { DemoPreview } from "@/components/DemoPreview";
import { LandingInstallButton } from "@/components/LandingInstallButton";

export const metadata = {
  title: "Smart AC Load Controller - IoT Power Management PWA",
  description:
    "Mobile-first PWA for monitoring and controlling an ESP32 + PZEM-004T AC load panel via MQTT. Features hysteresis protection, dynamic load shedding, and source profiles.",
};

export default function LandingPage() {
  return (
    <div className="min-h-dvh bg-zinc-950 text-zinc-100 overflow-x-hidden selection:bg-emerald-500/30">
      {/* ── Background ambient glow ─────────────────────────────────────────── */}
      <div aria-hidden className="fixed inset-0 pointer-events-none">
        <div className="absolute -top-64 -left-64 w-[500px] h-[500px] rounded-full bg-emerald-500/5 blur-3xl" />
        <div className="absolute top-1/3 -right-32 w-[400px] h-[400px] rounded-full bg-sky-500/5 blur-3xl" />
        <div className="absolute bottom-0 left-1/3 w-[600px] h-[400px] rounded-full bg-violet-500/5 blur-3xl" />
      </div>

      {/* ── Top Header Navigation ─────────────────────────────────────────── */}
      <header className="relative z-10 flex items-center justify-between px-6 py-4 border-b border-zinc-800/60 backdrop-blur-md">
        <div className="flex items-center gap-2.5">
          <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400">
            <Zap size={18} />
          </div>
          <span className="text-sm font-bold text-white tracking-tight">
            AC Load Controller
          </span>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/dashboard"
            className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-emerald-400 hover:text-emerald-300 transition-colors bg-emerald-500/10 hover:bg-emerald-500/20 px-3.5 py-1.5 rounded-xl border border-emerald-500/25"
          >
            Launch Console
            <ChevronRight size={15} />
          </Link>
        </div>
      </header>

      {/* ── Hero Section ──────────────────────────────────────────────────── */}
      <main className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 pt-12 pb-20 space-y-16">
        <section
          aria-labelledby="hero-heading"
          className="flex flex-col items-center text-center space-y-6 max-w-3xl mx-auto"
        >
          {/* Hardware Badge */}
          <span className="inline-flex items-center gap-2 rounded-full bg-zinc-900 border border-zinc-800 px-3.5 py-1.5 text-xs text-zinc-300 font-medium shadow-inner">
            <Radio size={12} className="text-emerald-400 animate-pulse" />
            <span>ESP32</span>
            <span className="text-zinc-600">·</span>
            <Cpu size={12} className="text-sky-400" />
            <span>PZEM-004T Multi-Meter</span>
            <span className="text-zinc-600">·</span>
            <span className="text-emerald-400 font-semibold">WebSockets wss://</span>
          </span>

          {/* Main Headline */}
          <h1
            id="hero-heading"
            className="text-4xl sm:text-5xl lg:text-6xl font-black leading-[1.1] tracking-tight"
          >
            Smart{" "}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 via-teal-300 to-sky-400">
              AC Load Controller
            </span>
          </h1>

          {/* System Explanation */}
          <p className="text-sm sm:text-base text-zinc-400 leading-relaxed max-w-2xl">
            An edge-autonomous smart panel powered by an{" "}
            <strong className="text-zinc-200 font-semibold">ESP32 micro-controller</strong>{" "}
            and high-precision{" "}
            <strong className="text-zinc-200 font-semibold">PZEM-004T sensor</strong>.
            Connect directly from your mobile browser over secure WebSockets. No cloud lock-in,
            no backend server — full autonomous protection stored directly in ESP32 flash memory.
          </p>

          {/* Action CTAs: Dashboard, Install App */}
          <div className="flex flex-col sm:flex-row items-center gap-3.5 w-full justify-center pt-2">
            <Link
              href="/dashboard"
              className="w-full sm:w-auto flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-8 py-3.5 transition-all duration-150 shadow-lg shadow-emerald-950"
            >
              <Zap size={18} />
              Open Live Dashboard
            </Link>
            <LandingInstallButton />
          </div>
        </section>

        {/* ── Looping Interactive Live-Demo Preview ───────────────────────── */}
        <section aria-label="Interactive Live Demo" className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2">
              <Sparkles size={16} className="text-emerald-400" />
              <h2 className="text-sm font-bold text-zinc-300 uppercase tracking-wider">
                Interactive Live Preview (No MQTT Needed)
              </h2>
            </div>
            <span className="text-xs text-zinc-500 hidden sm:inline">
              Try toggling relays to see autonomous load calculations
            </span>
          </div>
          <DemoPreview />
        </section>

        {/* ── Core Feature Cards ────────────────────────────────────────── */}
        <section aria-labelledby="features-heading" className="space-y-6 pt-6">
          <div className="text-center space-y-2">
            <h2
              id="features-heading"
              className="text-2xl sm:text-3xl font-black text-zinc-100 tracking-tight"
            >
              Industrial-Grade Energy Management
            </h2>
            <p className="text-xs sm:text-sm text-zinc-400 max-w-xl mx-auto">
              Hardware-enforced safety algorithms execute on the ESP32 even if the network is disconnected.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* 1. Hysteresis Protection */}
            <div className="rounded-3xl bg-zinc-900/60 border border-zinc-800/80 p-6 space-y-3 hover:border-zinc-700/80 transition-all duration-200">
              <div className="w-10 h-10 rounded-2xl bg-sky-500/10 text-sky-400 flex items-center justify-center">
                <ShieldCheck size={20} />
              </div>
              <h3 className="text-base font-bold text-zinc-100">
                Hysteresis Voltage Protection
              </h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Protects heavy induction loads and compressors from voltage dips and surges.
                Configurable over-voltage (OV) trip (230–280V), under-voltage (UV) trip (150–220V),
                and a hysteresis recovery band with a stabilization hold timer before reconnection.
              </p>
            </div>

            {/* 2. Dynamic Load Shedding */}
            <div className="rounded-3xl bg-zinc-900/60 border border-zinc-800/80 p-6 space-y-3 hover:border-zinc-700/80 transition-all duration-200">
              <div className="w-10 h-10 rounded-2xl bg-amber-500/10 text-amber-400 flex items-center justify-center">
                <Scale size={20} />
              </div>
              <h3 className="text-base font-bold text-zinc-100">
                Dynamic Load Shedding
              </h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Drag-and-drop priority sorting determines shedding order when total power exceeds
                the safety threshold. The app alerts with an amber &quot;Next to Shed&quot; badge
                at 85% capacity, and the ESP32 autonomously sheds the lowest priority relay on overload.
              </p>
            </div>

            {/* 3. Per-Line Quotas */}
            <div className="rounded-3xl bg-zinc-900/60 border border-zinc-800/80 p-6 space-y-3 hover:border-zinc-700/80 transition-all duration-200">
              <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
                <Sliders size={20} />
              </div>
              <h3 className="text-base font-bold text-zinc-100">
                Per-Line Daily Quotas &amp; Power Caps
              </h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Set individual wattage caps (e.g. 1500W limit on a bedroom circuit) and daily kWh quotas.
                Individual lines are tripped automatically when budget is exhausted, preventing runaway
                air conditioner or heater usage.
              </p>
            </div>

            {/* 4. Source Profiles (Grid vs Inverter) */}
            <div className="rounded-3xl bg-zinc-900/60 border border-zinc-800/80 p-6 space-y-3 hover:border-zinc-700/80 transition-all duration-200">
              <div className="w-10 h-10 rounded-2xl bg-violet-500/10 text-violet-400 flex items-center justify-center">
                <BatteryCharging size={20} />
              </div>
              <h3 className="text-base font-bold text-zinc-100">
                Source Profiles (Grid vs Inverter)
              </h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Automatic threshold adaptation based on active source telemetry. When switched to
                battery inverter or backup generator, the total system wattage cap drops instantly
                from mains cap (e.g. 3500W) to inverter cap (e.g. 1000W) to protect the inverter from tripping.
              </p>
            </div>
          </div>
        </section>

        {/* ── Architecture Highlights ────────────────────────────────────── */}
        <section className="rounded-3xl bg-zinc-900/40 border border-zinc-800/60 p-6 sm:p-8 space-y-6">
          <div className="flex items-center gap-3">
            <Layers size={22} className="text-emerald-400" />
            <h3 className="text-lg font-bold text-zinc-100">
              Zero-Backend Architecture
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-zinc-400">
            <div className="space-y-1.5 p-3 rounded-2xl bg-zinc-950/60 border border-zinc-800">
              <strong className="text-zinc-200 block font-semibold">1. WebSockets MQTT</strong>
              Browser connects directly to your broker (HiveMQ, Mosquitto, EMQX) over wss://.
            </div>
            <div className="space-y-1.5 p-3 rounded-2xl bg-zinc-950/60 border border-zinc-800">
              <strong className="text-zinc-200 block font-semibold">2. Edge Safety Logic</strong>
              ESP32 stores rules in non-volatile flash and enforces relay switching locally.
            </div>
            <div className="space-y-1.5 p-3 rounded-2xl bg-zinc-950/60 border border-zinc-800">
              <strong className="text-zinc-200 block font-semibold">3. IndexedDB History</strong>
              Rolling 30-minute electrical history buffer persisted client-side in the browser.
            </div>
          </div>
        </section>
      </main>

      {/* ── Footer ────────────────────────────────────────────────────────── */}
      <footer className="relative z-10 border-t border-zinc-800/80 px-6 py-8 text-center text-xs text-zinc-500">
        <p>
          Smart AC Load Controller PWA · ESP32 + PZEM-004T · Built with Next.js, Serwist, and Tailwind CSS
        </p>
      </footer>
    </div>
  );
}

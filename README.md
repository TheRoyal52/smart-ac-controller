# Smart AC Load Controller — PWA

A mobile-first Progressive Web App that monitors and controls an ESP32-based AC load panel over MQTT (WebSockets). The browser connects **directly** to the MQTT broker — no backend required.

---

## Architecture

```
Browser (Next.js PWA)
  │
  │  wss:// (MQTT over secure WebSockets)
  │
  ▼
MQTT Broker (HiveMQ Cloud / Mosquitto)
  │
  │  MQTT
  │
  ▼
ESP32 (PZEM-004T + relay board)
```

The ESP32 enforces all safety logic (overvoltage, load shedding, quotas). The app only **monitors**, **requests**, and **configures**.

---

## Prerequisites

- **Node.js 20+** (LTS recommended)
- **npm 10+**
- An MQTT broker reachable over `wss://` — [HiveMQ Cloud free tier](https://www.hivemq.com/mqtt-cloud-broker/) works out of the box

---

## Stage 1 — Installation

### 1. Set the project as your active workspace

Open the project directory in your editor/terminal:
```
C:\Users\bablu sharma\.gemini\antigravity\scratch\smart-ac-controller
```

### 2. Install dependencies

```bash
# Additional packages not included in the create-next-app scaffold
npm install mqtt zustand @dnd-kit/core @dnd-kit/sortable @dnd-kit/utilities \
  recharts idb-keyval lucide-react zod clsx tailwind-merge sonner

# shadcn/ui peer dep
npm install class-variance-authority
```

> **Note:** `@serwist/next` will be added in Stage 5 (PWA). Adding it now would require the service-worker file to exist.

### 3. initialise shadcn/ui

```bash
npx shadcn@latest init -d
```

Accept all defaults. Then add the components used in Stage 1:

```bash
npx shadcn@latest add badge button card
```

### 4. Configure your MQTT broker

```bash
cp .env.example .env.local
```

Edit `.env.local` and replace the placeholder values:

```
NEXT_PUBLIC_MQTT_URL=wss://YOUR-CLUSTER.s1.eu.hivemq.cloud:8884/mqtt
NEXT_PUBLIC_MQTT_USER=your-username
NEXT_PUBLIC_MQTT_PASS=your-password
NEXT_PUBLIC_DEVICE_ID=esp01
```

> **HiveMQ Cloud free tier:** Sign up at https://www.hivemq.com/mqtt-cloud-broker/, create a cluster, add a credential, and copy the connection details. The free tier supports up to 100 simultaneous connections over `wss://` on port 8884.

---

## Running the App

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) — it redirects to `/dashboard`.

Open **DevTools → Console** and look for:
```
[MQTT] Connected to broker
[MQTT] Subscribed to panel/esp01/#
```

---

## Running the Simulator

The simulator (`simulator/sim.mjs`) mimics the ESP32 firmware over the same MQTT broker.

```bash
# Terminal 2 — start the simulator
node simulator/sim.mjs
```

Expected output:
```
[Sim] Connecting to wss://… as device "esp01"…
[Sim] Connected to broker. Device ID: "esp01"
[Sim] Status published: online
[Sim] Initial line states published (all ON)
[Sim] Initial config/applied published
[Sim] Telemetry ticker started (1 Hz)
[Sim] Commands: [v]=voltage surge, [h]=heavy load, [g]=grid/inverter, [1-4]=toggle line, [q]=quit
```

> **Dependency:** The simulator uses the `mqtt` package. If it's not available, run `npm install mqtt` at the project root first (it's already in `devDependencies`).

### Simulator interactive commands

| Key | Effect |
|-----|--------|
| `v` | Surge voltage to 260 V for 3 seconds (triggers OV trip) |
| `h` | Toggle heavy load (+1500 W on Line 1) |
| `g` | Toggle source between Grid and Inverter |
| `1`–`4` | Toggle relay for that line (manual) |
| `q` | Graceful shutdown (publishes "offline" status) |

---

## Verifying Stage 1 (360px phone viewport)

Open Chrome DevTools, set device to **360×800 px** (e.g., Samsung Galaxy S20).

### ✅ Checklist

- [ ] Page loads at `/dashboard` with dark background, no horizontal scroll
- [ ] `ConnectionBadge` shows **"Connected"** (green) after a few seconds
- [ ] **"Device online"** badge appears within 2 s of the simulator starting
- [ ] Metric tiles update every second (voltage, power, etc.)
- [ ] **History buffer** accumulates points — count increases each second
- [ ] Stop the simulator → **"Device offline"** badge appears within 5 s
- [ ] Restart simulator → back to "Device online" within 2 s
- [ ] Type `h` in the simulator terminal → power jumps by ~1500 W in the UI
- [ ] Type `v` → voltage shows ~260 V and OV event appears in Events section
- [ ] Send malformed JSON to `panel/esp01/telemetry` via MQTT Explorer → no crash, console shows "Malformed telemetry"

### IndexedDB verification

Open DevTools → **Application → Storage → IndexedDB → idb-keyval-store**.
After 10 seconds, a key `ac-ctrl:history` should appear with an array of history points.
Refresh the page — the history section should show **"(stale)"** points from the restored buffer before new live data arrives.

---

## Project Structure

```
smart-ac-controller/
├── app/
│   ├── dashboard/
│   │   └── page.tsx          # Stage 1 debug page (→ full dashboard in Stage 2)
│   ├── layout.tsx             # Root layout with MqttProvider
│   ├── mqtt-provider.tsx      # "use client" MQTT boundary
│   └── page.tsx               # Root redirect → /dashboard
├── components/
│   └── ConnectionBadge.tsx    # Broker + device status pill
├── lib/
│   ├── types.ts               # All domain types (mirrors MQTT contract)
│   ├── schemas.ts             # Zod schemas for every payload
│   ├── store.ts               # Zustand global store
│   ├── mqtt.ts                # MQTT provider hook (creates client once)
│   ├── utils.ts               # Pure helpers (formatters, validators)
│   └── utils-cn.ts            # Tailwind class-merge (cn())
├── simulator/
│   └── sim.mjs                # ESP32 device simulator (Node ESM)
├── public/
│   └── icons/                 # PWA icons (see Icons section below)
├── .env.example               # Broker config template
└── README.md
```

---

## Icons

PWA icons are in `public/icons/`. Replace these files with your production icons before releasing:

| File | Size | Purpose |
|------|------|---------|
| `icon-192.png` | 192×192 | Standard PWA icon (home screen) |
| `icon-512.png` | 512×512 | Large PWA icon (splash screen) |
| `icon-512-maskable.png` | 512×512 | Maskable icon (Android adaptive; content in central 80%) |
| `apple-touch-icon.png` | 180×180 | iOS "Add to Home Screen" |
| `favicon.ico` | 32×32 | Browser tab favicon |

> **Maskable icons:** Content must stay within the central 80% safe zone (40px inset on all sides for a 512px icon). Use [maskable.app](https://maskable.app/) to preview.

---

## PWA Notes

> **Service worker only works in production.** Run `npm run build && npm run start` to test installability and offline behaviour.

To test PWA installability:
```bash
npm run build
npm run start
# Open Chrome → DevTools → Lighthouse → check "Progressive Web App"
```

The service worker (Serwist) will be added in **Stage 5**.

---

## Stages Roadmap

| Stage | Contents |
|-------|----------|
| **1 (current)** | Project setup, types, MQTT provider, Zustand store, simulator |
| 2 | Layout (bottom nav/sidebar), full dashboard, load cards, panic button |
| 3 | /control (drag-and-drop priority), /protection (sliders, hysteresis) |
| 4 | Alerts drawer, analytics charts, landing page |
| 5 | PWA (Serwist, manifest, offline page, install prompt), accessibility, README polish |

---

## Future Work (not in scope)

- **Backend / server-side Web Push** — currently using browser Notifications only
- **Authentication** — currently any client with the broker credentials can subscribe
- **Database** — history is ephemeral (IndexedDB, per-device)
- **Multi-device** — change `NEXT_PUBLIC_DEVICE_ID` to switch panels; a multi-device view is a future feature

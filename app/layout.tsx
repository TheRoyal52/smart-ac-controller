/**
 * app/layout.tsx
 * Root server layout. Wraps all pages in MqttProvider, AppShell, and Toaster.
 * - Dark theme always on (class="dark")
 * - Viewport set for mobile/notch
 * - TooltipProvider from shadcn wraps everything
 * - Sonner <Toaster> for PENDING timeout / panic / errors toasts
 */
import type { Metadata, Viewport } from "next";
import "./globals.css";
import { MqttProvider }    from "./mqtt-provider";
import { AppShell }        from "@/components/AppShell";
import { InstallPrompt }   from "@/components/InstallPrompt";
import { Toaster }         from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";

export const metadata: Metadata = {
  title:       "Smart AC Load Controller",
  description:
    "Mobile-first PWA for real-time monitoring and control of an ESP32 AC load panel via MQTT.",
  keywords:    ["IoT", "MQTT", "ESP32", "power management", "PWA"],
  authors:     [{ name: "AC Controller" }],
  // PWA apple-touch-icon and shortcut icon
  icons: {
    apple: "/icons/apple-touch-icon.png",
    icon:  "/icons/icon-192.png",
  },
  openGraph: {
    title:       "Smart AC Load Controller",
    description: "Real-time MQTT-powered ESP32 AC panel controller.",
    type:        "website",
  },
};

export const viewport: Viewport = {
  width:           "device-width",
  initialScale:    1,
  maximumScale:    1,
  userScalable:    false,
  viewportFit:     "cover",
  themeColor:      "#0f1117",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className="dark"
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              try {
                const t = localStorage.getItem('ac-ctrl:theme') || 'dark';
                if (t === 'dark') {
                  document.documentElement.classList.add('dark');
                } else {
                  document.documentElement.classList.remove('dark');
                }
              } catch (e) {}
            `,
          }}
        />
      </head>
      <body className="bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 antialiased overflow-x-hidden transition-colors">
        <MqttProvider>
          <TooltipProvider>
            <AppShell>
              {children}
            </AppShell>
            <InstallPrompt />
            <Toaster
              position="bottom-center"
              toastOptions={{
                className: "!bg-white dark:!bg-zinc-900 !border !border-zinc-200 dark:!border-zinc-700 !text-zinc-900 dark:!text-zinc-100 shadow-lg",
              }}
              expand
              richColors
            />
          </TooltipProvider>
        </MqttProvider>
      </body>
    </html>
  );
}

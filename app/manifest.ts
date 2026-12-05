/**
 * app/manifest.ts
 * Next.js 14+ metadata-based PWA manifest.
 * Generated at build time; served at /manifest.webmanifest.
 */
import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name:             "Smart AC Load Controller",
    short_name:       "AC Controller",
    description:      "IoT PWA for real-time monitoring and control of your ESP32 AC load panel.",
    start_url:        "/dashboard",
    display:          "standalone",
    orientation:      "portrait",
    background_color: "#09090b",
    theme_color:      "#0f1117",
    categories:       ["utilities", "productivity"],
    icons: [
      {
        src:     "/icons/icon-192.png",
        sizes:   "192x192",
        type:    "image/png",
        purpose: "any",
      },
      {
        src:     "/icons/icon-512.png",
        sizes:   "512x512",
        type:    "image/png",
        purpose: "any",
      },
      {
        src:     "/icons/icon-512-maskable.png",
        sizes:   "512x512",
        type:    "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name:       "Dashboard",
        short_name: "Dashboard",
        url:        "/dashboard",
        description: "Open the Command Center dashboard",
      },
      {
        name:       "Control",
        short_name: "Control",
        url:        "/control",
        description: "Configure load priorities and power caps",
      },
    ],
  };
}

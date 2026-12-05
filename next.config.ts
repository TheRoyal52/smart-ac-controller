/**
 * next.config.ts
 * Next.js configuration for the Smart AC Load Controller PWA.
 *
 * Stage 1: Basic configuration with Turbopack + Tailwind v4.
 * Stage 5: Serwist (PWA) wrapper — @serwist/next.
 *          Disabled in development (dev server doesn't need a SW).
 *
 * mqtt.js v5 ships browser-specific entry points (the `browser` field in its
 * package.json). Turbopack resolves those automatically. Webpack (production
 * builds) needs explicit fallbacks for the Node.js built-ins that mqtt's
 * server-side paths import (net, tls, fs, dns).
 */
import type { NextConfig } from "next";
import withSerwist from "@serwist/next";

// ─── Serwist PWA wrapper ──────────────────────────────────────────────────────

const withSerwistPlugin = withSerwist({
  swSrc:   "app/sw.ts",
  swDest:  "public/sw.js",
  // Only inject the SW in production — in dev we use the Turbopack server
  disable: process.env.NODE_ENV === "development",
});

// ─── Core Next.js config ──────────────────────────────────────────────────────

const nextConfig: NextConfig = {
  experimental: {
    cpus: 1,
  },
  // Turbopack (dev server) — CSS loaders for Tailwind v4
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as:      "*.css",
      },
    },
    // No resolveAlias needed: Turbopack respects mqtt's `browser` field
    // in its package.json, which maps to the browser-safe WebSocket-only build.
  },

  // Webpack config (used for `next build` / production)
  // mqtt.js server-side paths import Node built-ins. In the browser bundle
  // we must tell webpack not to try to resolve them.
  webpack: (config, { isServer }) => {
    if (!isServer) {
      config.resolve = config.resolve ?? {};
      config.resolve.fallback = {
        ...config.resolve.fallback,
        net:  false,
        tls:  false,
        fs:   false,
        dns:  false,
      };
    }
    return config;
  },

};

export default withSerwistPlugin(nextConfig);

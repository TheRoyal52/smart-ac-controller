/**
 * app/sw.ts — Serwist Service Worker for the Smart AC Load Controller PWA.
 *
 * Compiled by @serwist/next (separate from the main Next.js build).
 * This file is intentionally excluded from the main tsconfig so that
 * TypeScript doesn't mix dom + webworker global types.
 *
 * Caching strategy:
 *  - Pre-caches all Next.js static assets (JS/CSS/fonts).
 *  - Runtime caches images and API calls using Stale-While-Revalidate.
 *  - Navigation requests (HTML pages) fall back to /offline when offline.
 */
/// <reference lib="webworker" />
import { defaultCache } from "@serwist/next/worker";
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import { Serwist } from "serwist";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting:      true,
  clientsClaim:     true,
  navigationPreload: true,
  runtimeCaching:   defaultCache,
  fallbacks: {
    entries: [
      {
        url: "/offline",
        matcher({ request }) {
          return request.destination === "document";
        },
      },
    ],
  },
});

serwist.addEventListeners();

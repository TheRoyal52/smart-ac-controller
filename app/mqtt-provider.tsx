/**
 * app/mqtt-provider.tsx
 * Thin "use client" wrapper that calls useMqttProvider() once.
 * Placed in the root layout so the MQTT connection persists across
 * all page navigations without reconnecting.
 */
"use client";

import { useMqttProvider } from "@/lib/mqtt";

interface MqttProviderProps {
  children: React.ReactNode;
}

export function MqttProvider({ children }: MqttProviderProps) {
  // Initialise the MQTT connection and wire store actions.
  // This hook runs exactly once per app session.
  useMqttProvider();
  return <>{children}</>;
}

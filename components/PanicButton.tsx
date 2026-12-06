/**
 * components/PanicButton.tsx
 * Emergency "cut all power" button with two-step Dialog confirmation.
 *
 * Flow:
 *  1. User taps red "⚡ Panic Cutoff" button
 *  2. Dialog opens with warning and countdown
 *  3. User clicks "Confirm Cutoff" within 10 seconds
 *  4. Publishes panel/{id}/cmd/panic with { all: "off" }
 *  5. Also publishes individual line off commands as backup
 *  6. Dialog closes
 *
 * If the user closes the dialog or 10s elapses without confirming, nothing happens.
 */
"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { toast } from "sonner";
import { AlertTriangle, Zap } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useAppStore } from "@/lib/store";
import { cn } from "@/lib/utils";

const CONFIRM_TIMEOUT_SEC = 10;

interface PanicButtonProps {
  deviceOffline?: boolean;
  className?:     string;
}

export function PanicButton({ deviceOffline = false, className }: PanicButtonProps) {
  const [open, setOpen]         = useState(false);
  const [countdown, setCountdown] = useState(CONFIRM_TIMEOUT_SEC);

  const mqttClient = useAppStore((s) => s.mqttClient);
  const deviceId   = process.env.NEXT_PUBLIC_DEVICE_ID ?? "esp32_01";

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Start countdown when dialog opens, clear when closed
  useEffect(() => {
    if (open) {
      setCountdown(CONFIRM_TIMEOUT_SEC);
      timerRef.current = setInterval(() => {
        setCountdown((c) => {
          if (c <= 1) {
            setOpen(false);
            return CONFIRM_TIMEOUT_SEC;
          }
          return c - 1;
        });
      }, 1000);
    } else {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setCountdown(CONFIRM_TIMEOUT_SEC);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [open]);

  const handleConfirm = useCallback(() => {
    if (!mqttClient?.connected) {
      toast.error("Not connected to broker — cannot send panic command");
      setOpen(false);
      return;
    }

    const offPayload = JSON.stringify({ on: false, state: "OFF", all: "off" });
    const panicTopics = Array.from(new Set([
      `panel/${deviceId}/cmd/panic`,
      `panel/esp32_01/cmd/panic`,
      `panel/esp01/cmd/panic`,
    ]));
    panicTopics.forEach((t) => mqttClient.publish(t, offPayload, { qos: 1 }));

    // Belt-and-suspenders: also send individual line off commands
    for (let id = 1; id <= 2; id++) {
      const lineTopics = Array.from(new Set([
        `panel/${deviceId}/line/${id}/cmd`,
        `panel/esp32_01/line/${id}/cmd`,
        `panel/esp01/line/${id}/cmd`,
      ]));
      lineTopics.forEach((t) => mqttClient.publish(t, offPayload, { qos: 1 }));
    }

    toast.warning("⚡ Emergency cutoff sent — all lines are switching OFF");
    setOpen(false);
  }, [mqttClient, deviceId]);

  return (
    <>
      {/* Trigger button */}
      <button
        type="button"
        id="panic-button"
        onClick={() => !deviceOffline && setOpen(true)}
        disabled={deviceOffline}
        aria-label="Emergency panic cutoff — turns off all loads"
        className={cn(
          "flex items-center justify-center gap-2",
          "rounded-xl px-5 py-3 font-bold text-sm",
          "bg-red-600 hover:bg-red-500 active:bg-red-700",
          "text-white border border-red-500",
          "transition-all duration-150",
          "shadow-lg shadow-red-600/20 dark:shadow-red-900/40",
          "disabled:opacity-50 disabled:cursor-not-allowed",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-zinc-950",
          // Pulse animation to draw attention
          !deviceOffline && "animate-[pulse_3s_ease-in-out_infinite]",
          className,
        )}
      >
        <AlertTriangle size={16} aria-hidden />
        <span>Panic Cutoff</span>
        <Zap size={14} aria-hidden />
      </button>

      {/* Confirmation dialog */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="bg-white dark:bg-zinc-900 border-red-200 dark:border-red-500/30 text-zinc-900 dark:text-zinc-100">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600 dark:text-red-400">
              <AlertTriangle size={18} aria-hidden />
              Emergency Load Cutoff
            </DialogTitle>
            <DialogDescription className="text-zinc-600 dark:text-zinc-300">
              All relay lines will be immediately switched{" "}
              <strong>OFF</strong>. This cannot be undone automatically — you
              must manually re-enable each line.
            </DialogDescription>
          </DialogHeader>

          {/* Countdown bar */}
          <div className="space-y-1.5">
            <p className="text-xs text-zinc-500 text-center">
              Auto-cancel in <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-300">{countdown}s</span>
            </p>
            <div className="h-1 bg-zinc-200 dark:bg-zinc-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-red-500 transition-all duration-1000 ease-linear rounded-full"
                style={{ width: `${(countdown / CONFIRM_TIMEOUT_SEC) * 100}%` }}
              />
            </div>
          </div>

          <DialogFooter>
            <DialogClose
              render={
                <Button variant="outline" className="border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300" />
              }
            >
              Cancel
            </DialogClose>
            <Button
              id="panic-confirm-button"
              onClick={handleConfirm}
              className="bg-red-600 hover:bg-red-500 text-white border-red-500"
            >
              <AlertTriangle size={14} aria-hidden />
              Confirm Cutoff
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/**
 * lib/utils-cn.ts
 * Tailwind class-merge helper.
 * Separated from utils.ts so that utils.ts stays server-safe
 * (clsx / tailwind-merge are fine everywhere, but this keeps concerns clear).
 */
import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

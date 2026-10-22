/**
 * app/page.tsx
 * Root redirect to /dashboard.
 * In Stage 4 this will be replaced with the full landing page.
 */
import { redirect } from "next/navigation";

export default function RootPage() {
  redirect("/dashboard");
}

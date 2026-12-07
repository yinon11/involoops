import "server-only";
import type { EnvName } from "@/components/admin-console/shell";

/**
 * Which environment the admin console is running against, for the badge in
 * its top bar. Staff mixing up the sandbox copy of production with
 * production itself is the failure this exists to prevent.
 *
 * No dedicated env var exists, so this reads the public URL the deployment
 * already has to set: a hostname containing "sandbox" is the sandbox,
 * localhost (or no URL) is development, anything else is production.
 */
export function adminConsoleEnv(): EnvName {
  const raw = process.env.AUTH_URL ?? process.env.NEXTAUTH_URL ?? process.env.NEXT_PUBLIC_SITE_URL ?? "";
  let host = "";
  try {
    host = new URL(raw).hostname;
  } catch {
    return "development";
  }
  if (host.includes("sandbox")) return "sandbox";
  if (host === "localhost" || host === "127.0.0.1" || host.endsWith(".local")) return "development";
  return "production";
}

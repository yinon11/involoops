/**
 * Where a request that asks us to send email came from.
 *
 * `CF-IPCountry` is only believed when the connection to our proxy came from
 * Cloudflare: the server also answers direct connections, where anyone can
 * write that header. Pure logic, so `node --test` can run it.
 */
import { isCloudflareAddress, proxyPeer } from "../http/client-ip.ts";

export const ALLOWED_SENDER_COUNTRY = "IL";

/** Two-letter country of the sender, or null when it cannot be trusted. */
export function senderCountry(headers: {
  get(name: string): string | null;
}): string | null {
  // Our proxy writes the address that connected to it; take the last entry,
  // which is the one no client can choose.
  const peer = proxyPeer(headers);
  if (!peer || !isCloudflareAddress(peer)) {
    return null;
  }
  const country = headers.get("cf-ipcountry")?.trim().toUpperCase() ?? "";
  return /^[A-Z]{2}$/.test(country) ? country : null;
}

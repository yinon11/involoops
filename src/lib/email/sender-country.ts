/**
 * Where a request that asks us to send email came from.
 *
 * `CF-IPCountry` is only believed when the connection to our proxy came from
 * Cloudflare: the server also answers direct connections, where anyone can
 * write that header. Pure logic, so `node --test` can run it.
 */
import { BlockList, isIP } from "node:net";

export const ALLOWED_SENDER_COUNTRY = "IL";

// https://www.cloudflare.com/ips/, read 30 November 2026. A range missing here
// makes real senders look unknown, so they are refused rather than let through.
const CLOUDFLARE_RANGES = [
  "173.245.48.0/20",
  "103.21.244.0/22",
  "103.22.200.0/22",
  "103.31.4.0/22",
  "141.101.64.0/18",
  "108.162.192.0/18",
  "190.93.240.0/20",
  "188.114.96.0/20",
  "197.234.240.0/22",
  "198.41.128.0/17",
  "162.158.0.0/15",
  "104.16.0.0/13",
  "104.24.0.0/14",
  "172.64.0.0/13",
  "131.0.72.0/22",
  "2400:cb00::/32",
  "2606:4700::/32",
  "2803:f800::/32",
  "2405:b500::/32",
  "2405:8100::/32",
  "2a06:98c0::/29",
  "2c0f:f248::/32",
];

const cloudflare = new BlockList();
for (const range of CLOUDFLARE_RANGES) {
  const [network, prefix] = range.split("/");
  cloudflare.addSubnet(
    network,
    Number(prefix),
    isIP(network) === 6 ? "ipv6" : "ipv4",
  );
}

/** Two-letter country of the sender, or null when it cannot be trusted. */
export function senderCountry(headers: {
  get(name: string): string | null;
}): string | null {
  // Our proxy writes the address that connected to it; take the last entry,
  // which is the one no client can choose.
  const peer = (headers.get("x-forwarded-for")?.split(",").pop() ?? "")
    .trim()
    .replace(/^::ffff:(?=\d+\.)/i, "");
  const family = isIP(peer);
  if (!family || !cloudflare.check(peer, family === 6 ? "ipv6" : "ipv4")) {
    return null;
  }
  const country = headers.get("cf-ipcountry")?.trim().toUpperCase() ?? "";
  return /^[A-Z]{2}$/.test(country) ? country : null;
}

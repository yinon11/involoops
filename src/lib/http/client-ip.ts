/**
 * The address of the client that made a request, as far as it can be trusted.
 *
 * Our reverse proxy appends the address that connected to it, so the LAST
 * `X-Forwarded-For` entry is the only one no client can choose. When that
 * peer is Cloudflare, Cloudflare's own `CF-Connecting-IP` names the real
 * client. Anything earlier in `X-Forwarded-For` is whatever the client sent,
 * and keying a rate limit on it lets one client be anyone.
 *
 * Node-only (`node:net`). Pure logic, so `node --test` can run it.
 */
import { BlockList, isIP } from "node:net";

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

type HeaderLike = { get(name: string): string | null };

function normalise(ip: string): string {
  return ip.trim().replace(/^::ffff:(?=\d+\.)/i, "");
}

/** The address that connected to our proxy, or null when there is none. */
export function proxyPeer(headers: HeaderLike): string | null {
  const peer = normalise(headers.get("x-forwarded-for")?.split(",").pop() ?? "");
  return isIP(peer) ? peer : null;
}

export function isCloudflareAddress(ip: string): boolean {
  const family = isIP(ip);
  return family !== 0 && cloudflare.check(ip, family === 6 ? "ipv6" : "ipv4");
}

/** Best trustworthy client address, or "unknown". */
export function trustedClientIp(headers: HeaderLike): string {
  const peer = proxyPeer(headers);
  if (peer) {
    if (isCloudflareAddress(peer)) {
      const real = normalise(headers.get("cf-connecting-ip") ?? "");
      if (isIP(real)) return real;
    }
    return peer;
  }
  const real = normalise(headers.get("x-real-ip") ?? "");
  return isIP(real) ? real : "unknown";
}

/**
 * How a record was created: the channel, and what the request came from.
 *
 * Stored on the row at creation (see `outbound_invoices.created_*`) so the
 * admin console can answer "how do people use the app" without a separate
 * event pipeline. User-agent parsing is deliberately coarse: device class,
 * OS family and browser family are what the questions need, and a coarse
 * parser has nothing to keep up to date.
 */

export const CREATED_VIA = [
  "web",
  "mobile_app",
  "api",
  "mcp",
  "help_agent",
  "payment_link",
] as const;
export type CreatedVia = (typeof CREATED_VIA)[number];

export type DeviceClass = "desktop" | "mobile" | "tablet" | "server";

export interface CreationOrigin {
  via: CreatedVia;
  /** Raw User-Agent of the request that created the record, if any. */
  userAgent?: string | null;
  /** API key name or OAuth client, for API / MCP. */
  client?: string | null;
}

export interface ClientInfo {
  device: DeviceClass | null;
  os: string | null;
  browser: string | null;
}

export function parseUserAgent(ua: string | null | undefined): ClientInfo {
  const s = (ua ?? "").trim();
  if (!s) return { device: null, os: null, browser: null };

  // React Native's fetch: `App/1 CFNetwork/… Darwin/…` on iOS, `okhttp/…`
  // on Android. Neither says "iPhone" or "Android".
  const nativeApp = /CFNetwork|okhttp|Expo/i.test(s);
  const os =
    /okhttp/i.test(s) ? "Android"
    : /CFNetwork/i.test(s) ? "iOS"
    : /Windows NT/i.test(s) ? "Windows"
    : /iPhone|iPad|iPod/i.test(s) ? "iOS"
    : /Android/i.test(s) ? "Android"
    : /CrOS/i.test(s) ? "ChromeOS"
    : /Mac OS X|Macintosh|Darwin/i.test(s) ? "macOS"
    : /Linux/i.test(s) ? "Linux"
    : null;

  const browser =
    nativeApp ? "App"
    : /Edg\//i.test(s) ? "Edge"
    : /OPR\/|Opera/i.test(s) ? "Opera"
    : /SamsungBrowser/i.test(s) ? "Samsung"
    : /Firefox|FxiOS/i.test(s) ? "Firefox"
    : /Chrome|CriOS/i.test(s) ? "Chrome"
    : /Safari/i.test(s) ? "Safari"
    : null;

  const isBrowserLike = /Mozilla\//i.test(s);
  const device: DeviceClass | null =
    /iPad|Tablet/i.test(s) || (/Android/i.test(s) && !/Mobile/i.test(s)) ? "tablet"
    : nativeApp || /Mobi|iPhone|iPod|Android/i.test(s) ? "mobile"
    : os === "iOS" ? "mobile"
    : isBrowserLike && os ? "desktop"
    : !isBrowserLike ? "server"
    : null;

  return { device, os, browser };
}

/** Column values for a new row. Strings are clipped to their column widths. */
export function originColumns(origin: CreationOrigin | null | undefined): {
  createdVia: CreatedVia | null;
  createdDevice: DeviceClass | null;
  createdOs: string | null;
  createdBrowser: string | null;
  createdClient: string | null;
} {
  if (!origin) {
    return { createdVia: null, createdDevice: null, createdOs: null, createdBrowser: null, createdClient: null };
  }
  const info = parseUserAgent(origin.userAgent);
  return {
    createdVia: origin.via,
    createdDevice: info.device,
    createdOs: info.os,
    createdBrowser: info.browser,
    createdClient: origin.client?.trim().slice(0, 64) || null,
  };
}

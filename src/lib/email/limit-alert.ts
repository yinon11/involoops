import "server-only";

import { SendEmailCommand } from "@aws-sdk/client-sesv2";
import { getFromEmail, getSesClient } from "./ses";
import { getAdminEmail } from "./transactional";

const REPEAT_AFTER_MS = 24 * 60 * 60 * 1000;
/** When neither channel delivered: try again, but not on every request. */
const RETRY_AFTER_MS = 10 * 60 * 1000;

// One alert per account per day, shared by every server bundle of this process.
const globalStore = globalThis as unknown as {
  __emailLimitAlerts?: Map<string, number>;
};

export interface LimitReached {
  userId: string;
  accountEmail: string;
  dailyMax: number;
  isNewAccount: boolean;
}

async function toTelegram(text: string): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!token || !chatId) {
    console.warn("[email-alert] Telegram is not configured");
    return false;
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    // The URL holds the token, so only the status is ever logged.
    if (!res.ok) console.error("[email-alert] Telegram refused:", res.status);
    return res.ok;
  } catch (err) {
    console.error(
      "[email-alert] Telegram unreachable:",
      err instanceof Error ? err.name : "error",
    );
    return false;
  }
}

async function toAdminEmail(subject: string, text: string): Promise<boolean> {
  const client = getSesClient();
  const admin = getAdminEmail();
  if (!client || !admin) {
    console.warn("[email-alert] admin email is not configured");
    return false;
  }
  try {
    await client.send(
      new SendEmailCommand({
        FromEmailAddress: getFromEmail(),
        Destination: { ToAddresses: [admin] },
        Content: {
          Simple: {
            Subject: { Data: subject, Charset: "UTF-8" },
            Body: { Text: { Data: text, Charset: "UTF-8" } },
          },
        },
      }),
    );
    return true;
  } catch (err) {
    console.error(
      "[email-alert] admin email failed:",
      err instanceof Error ? err.message : "error",
    );
    return false;
  }
}

/** Telegram's message limit is 4,096 characters. */
const TELEGRAM_MAX_CHARS = 4000;

/**
 * A scheduled report to the owner: admin email first, Telegram as a copy
 * (cut to Telegram's length limit). Never throws.
 */
export async function sendOwnerReport(
  subject: string,
  text: string,
): Promise<{ email: boolean; telegram: boolean }> {
  const telegramText =
    text.length > TELEGRAM_MAX_CHARS
      ? `${text.slice(0, TELEGRAM_MAX_CHARS)}\n… (cut, full report by email)`
      : text;
  const [email, telegram] = await Promise.all([
    toAdminEmail(subject, text),
    toTelegram(telegramText),
  ]);
  return { email, telegram };
}

/**
 * Telegram and email to the admin, once per `key` per day. Never throws: an
 * alert that cannot be delivered must not change what the sender sees.
 */
async function alertOnce(
  key: string,
  subject: string,
  lines: string[],
): Promise<void> {
  const sent = (globalStore.__emailLimitAlerts ??= new Map());
  const now = Date.now();
  const last = sent.get(key);
  if (last !== undefined && now - last < REPEAT_AFTER_MS) return;
  // Marked before sending, so parallel requests produce one alert.
  sent.set(key, now);

  const when = new Date(now).toLocaleString("en-GB", {
    timeZone: "Asia/Jerusalem",
  });
  const text = [...lines, `Time: ${when} (Israel)`].join("\n");
  const delivered = await Promise.all([
    toTelegram(text),
    toAdminEmail(subject, text),
  ]);
  if (!delivered.some(Boolean)) {
    sent.set(key, now - REPEAT_AFTER_MS + RETRY_AFTER_MS);
  }
}

/** An account's usage in the last 24h is far outside normal (`src/lib/usage/anomalies.ts`). */
export function alertUsageAnomaly(event: {
  userId: string;
  email: string;
  accountAgeDays: number;
  issued24h: number;
  customers24h: number;
  inbound24h: number;
  topClient: string | null;
  reasons: string[];
}): Promise<void> {
  return alertOnce(
    `usage:${event.userId}`,
    `InvoLoops: unusual usage by ${event.email}`,
    [
      "InvoLoops: unusual usage in the last 24 hours.",
      `Account: ${event.email} (${event.accountAgeDays} days old)`,
      ...event.reasons.map((r) => `- ${r}`),
      `Issued: ${event.issued24h} to ${event.customers24h} customers. Inbound: ${event.inbound24h}.`,
      `Top API client: ${event.topClient ?? "none"}`,
      `User id: ${event.userId}`,
    ],
  );
}

/** An account used up its sends for the day. */
export function alertDailyLimitReached(event: LimitReached): Promise<void> {
  return alertOnce(
    `account:${event.userId}`,
    `InvoLoops: ${event.accountEmail} reached the daily email limit`,
    [
      "InvoLoops: an account reached its daily email limit.",
      `Account: ${event.accountEmail}`,
      `Limit: ${event.dailyMax} a day (${event.isNewAccount ? "new account" : "older account"})`,
      `User id: ${event.userId}`,
    ],
  );
}

/** The allowance shared by all new, or all older, accounts is used up. */
export function alertSharedLimitReached(event: {
  poolMax: number;
  isNewAccount: boolean;
  /** The account whose request found it used up: not necessarily the cause. */
  accountEmail: string;
}): Promise<void> {
  const who = event.isNewAccount ? "new accounts" : "older accounts";
  return alertOnce(
    `shared:${who}`,
    `InvoLoops: the shared daily email limit for ${who} is used up`,
    [
      `InvoLoops: the shared daily email limit for ${who} is used up.`,
      `Limit: ${event.poolMax} a day for all ${who} together.`,
      "No more of their email goes out until older sends are 24 hours old.",
      `Latest sender: ${event.accountEmail}`,
    ],
  );
}

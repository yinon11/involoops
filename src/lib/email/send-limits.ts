/**
 * Limits on email that a signed-in user can aim at any address.
 *
 * On 26-27 November 2026 two fresh accounts re-sent one invoice about 69,000
 * times, each time to a new recipient with their own subject and text. Normal
 * use never passed 3 invoice emails per account per day, so these limits are
 * far above real use and far below what makes the app worth abusing.
 *
 * Pure logic only (no database, no path aliases) so `node --test` can run it.
 */

export const SEND_LIMITS = {
  /** Accounts younger than this count as new. */
  newAccountDays: 14,
  newAccount: { perHour: 5, perDay: 5 },
  account: { perHour: 20, perDay: 20 },
  /** Sends of one document, to any recipients. */
  perDocumentPerDay: 5,
  /**
   * All accounts together, per day. New and older accounts draw on separate
   * pools, so a wave of fresh accounts cannot use up everyone's allowance.
   */
  pool: { newAccounts: 50, olderAccounts: 100 },
  /** An account that ever sent more than this in one day stays blocked. */
  abuseSendsInOneDay: 200,
} as const;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Sends counted from stored history, from before this process started. */
export interface SendBaseline {
  accountLastHour: number;
  accountLastDay: number;
  documentLastDay: number;
  poolLastDay: number;
}

/**
 * Switch for all invoice email. It was off on 30 November 2026 after the
 * phishing abuse, until Amazon SES reinstated the account; the limits, the
 * country check and the link check apply. Set to false to stop all invoice
 * email at once.
 */
export const INVOICE_EMAIL_ENABLED: boolean = true;

export const INVOICE_EMAIL_OFF_MESSAGE =
  "Sending invoices by email is temporarily turned off. Download the PDF and send it yourself.";

export interface SendAttempt {
  userId: string;
  documentId: string | null;
  isNewAccount: boolean;
}

interface LedgerEntry extends SendAttempt {
  at: number;
}

export interface SendLedger {
  /** History older than this comes from storage; newer attempts live here. */
  startedAt: number;
  entries: LedgerEntry[];
}

export function createSendLedger(now: number = Date.now()): SendLedger {
  return { startedAt: now, entries: [] };
}

export type SendDecision =
  /**
   * `dailyMax` is set when the account has no sends left for the day, `poolMax`
   * when the allowance all accounts of its age share is used up.
   */
  | { ok: true; dailyMax?: number; poolMax?: number }
  | {
      ok: false;
      reason: "account" | "document" | "pool";
      error: string;
      dailyMax?: number;
      poolMax?: number;
    };

/**
 * Check every limit and, if all pass, record the attempt. Synchronous on
 * purpose: nothing can run between the check and the record, so parallel
 * requests cannot slip past a limit together.
 */
export function reserveSend(
  ledger: SendLedger,
  baseline: SendBaseline,
  attempt: SendAttempt,
  now: number = Date.now(),
): SendDecision {
  ledger.entries = ledger.entries.filter((e) => e.at > now - DAY_MS);

  let accountHour = baseline.accountLastHour;
  let accountDay = baseline.accountLastDay;
  let documentDay = baseline.documentLastDay;
  let poolDay = baseline.poolLastDay;
  for (const e of ledger.entries) {
    if (e.userId === attempt.userId) {
      accountDay += 1;
      if (e.at > now - HOUR_MS) accountHour += 1;
    }
    if (attempt.documentId && e.documentId === attempt.documentId) {
      documentDay += 1;
    }
    if (e.isNewAccount === attempt.isNewAccount) poolDay += 1;
  }

  const account = attempt.isNewAccount
    ? SEND_LIMITS.newAccount
    : SEND_LIMITS.account;
  if (accountHour >= account.perHour || accountDay >= account.perDay) {
    return {
      ok: false,
      reason: "account",
      error:
        "You reached the email sending limit for now. Try again later, or contact support if you need a higher limit.",
      ...(accountDay >= account.perDay ? { dailyMax: account.perDay } : {}),
    };
  }
  if (attempt.documentId && documentDay >= SEND_LIMITS.perDocumentPerDay) {
    return {
      ok: false,
      reason: "document",
      error:
        "This document was already emailed several times today. Try again tomorrow, or download it and send it yourself.",
    };
  }
  const poolMax = attempt.isNewAccount
    ? SEND_LIMITS.pool.newAccounts
    : SEND_LIMITS.pool.olderAccounts;
  if (poolDay >= poolMax) {
    return {
      ok: false,
      reason: "pool",
      error:
        "Email sending is temporarily limited. Try again later, or download the document and send it yourself.",
      poolMax,
    };
  }

  ledger.entries.push({ ...attempt, at: now });
  return {
    ok: true,
    ...(accountDay + 1 >= account.perDay ? { dailyMax: account.perDay } : {}),
    ...(poolDay + 1 >= poolMax ? { poolMax } : {}),
  };
}

/** Our own domain: payment and verification links in invoice mail use it. */
const ALWAYS_ALLOWED_DOMAIN = "involoops.com";

// A link as a mail client would make one clickable: any scheme, "www.", or a
// domain with a common ending. The negative look-behind and look-ahead keep the
// domain part of an email address from counting.
const LINK_PATTERN =
  /(?:[a-z][a-z0-9+.-]*:\/\/|\bwww\.)[^\s<>"']+|(?<![@a-z0-9.-])(?:[a-z0-9-]+\.)+(?:com|net|org|info|biz|io|co|il|me|ly|app|dev|link|click|online|site|shop|store|xyz|top|live|club|ru|cn|tk|ml|ga|cf|gq|br|es|mx|ar|uk|de|fr|it|pt|nl|pl|in|us|eu)(?![a-z0-9@-]|\.[a-z0-9])(?:[/?#:][^\s<>"']*)?/giu;

function hostOf(link: string): string {
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(link)
    ? link
    : `http://${link}`;
  try {
    return new URL(withScheme).hostname.toLowerCase().replace(/\.$/, "");
  } catch {
    return "";
  }
}

/**
 * The first link in `text` that does not point at our own site, or null.
 * `appUrl` is the deployment's public address (the sandbox has its own host).
 */
export function findOutsideLink(
  text: string,
  appUrl?: string | null,
): string | null {
  const appHost = appUrl?.trim() ? hostOf(appUrl.trim()) : "";
  // Normalise look-alike full-width characters and drop invisible ones.
  const clean = text.normalize("NFKC").replace(/\p{Cf}/gu, "");
  for (const match of clean.matchAll(LINK_PATTERN)) {
    const link = match[0];
    const host = hostOf(link);
    const ours =
      host === ALWAYS_ALLOWED_DOMAIN ||
      host.endsWith(`.${ALWAYS_ALLOWED_DOMAIN}`) ||
      (appHost !== "" && host === appHost);
    if (!ours) return link;
  }
  return null;
}

const MAX_DISPLAY_NAME = 80;

/**
 * A user-typed name that is about to be mailed to an address nobody has proven
 * they own. Returns null when it is empty, long enough to carry a message, or
 * carries a link, so the caller falls back to a neutral word.
 */
export function safeDisplayName(
  name: string | null | undefined,
  appUrl?: string | null,
): string | null {
  const clean = name?.replace(/\s+/g, " ").trim() ?? "";
  if (!clean || clean.length > MAX_DISPLAY_NAME) return null;
  return findOutsideLink(clean, appUrl) ? null : clean;
}

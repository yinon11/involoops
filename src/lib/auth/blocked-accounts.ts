/**
 * Accounts that may not sign in, use the API or send email. Their data is kept.
 * Remove an id to let the account back in.
 *
 * No imports: the session callback also runs in the proxy.
 */
const BLOCKED_ACCOUNT_IDS: ReadonlySet<string> = new Set([
  // Sent phishing through invoice email, 26-27 November 2026.
  "2c397324-134e-4e06-9847-1966fb879a1f",
  "f0ead9ee-c5ea-4849-93a8-266d8d625365",
  // Linked to the two above (contact address, business name, timing).
  "fd082b90-f204-4b01-92f4-3056eba172d5",
  "7f50cb53-dd4b-46cc-8b66-9c1f5d9915a7",
  // Issued 483 receipts through the API in its first three days, December 2026.
  "b139b482-751b-477a-92ca-3327f7bcf39a",
]);

/** For reports that check blocked accounts stayed quiet (`src/lib/usage/daily-digest.ts`). */
export function blockedAccountIds(): string[] {
  return [...BLOCKED_ACCOUNT_IDS];
}

export function isBlockedAccount(userId: string | null | undefined): boolean {
  return Boolean(userId) && BLOCKED_ACCOUNT_IDS.has(String(userId).toLowerCase());
}

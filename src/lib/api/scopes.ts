/**
 * Public-API scope catalog. Deny-by-default: a route lists the scopes it
 * needs and `requireApiKey` rejects anything missing. See
 * docs/api/01-auth-and-api-keys.md.
 *
 * No `*` superscope — a "full access" key is one with every scope checked
 * at creation, which keeps the audit trail honest.
 */
export const SCOPES = [
  "me:read",
  "outbound:read",
  "outbound:write",
  "outbound:issue",
  "customers:read",
  "customers:write",
  "products:read",
  "products:write",
  "templates:read",
  "templates:write",
  "invoices:read",
  "invoices:write",
  "vendors:read",
  "vendors:write",
  "uploads:write",
  "audit:read",
  "archive:read",
  "shaam:read",
  "webhooks:write",
] as const;

export type Scope = (typeof SCOPES)[number];

/**
 * Scopes a test key (`inv_test_…`) may hold but never use. Test keys act on
 * the account's real records — there is no sandbox entity yet — so anything
 * that issues, sends, voids, credits or marks paid a legal document is
 * refused for them with `403 live_mode_required`. Drafts, customers and
 * reads stay open so an integration can be built against a test key.
 */
export const LIVE_ONLY_SCOPES: readonly Scope[] = ["outbound:issue"];

export function needsLiveKey(required: readonly Scope[]): boolean {
  return required.some((s) => LIVE_ONLY_SCOPES.includes(s));
}

const SCOPE_SET: ReadonlySet<string> = new Set(SCOPES);

export function isScope(value: unknown): value is Scope {
  return typeof value === "string" && SCOPE_SET.has(value);
}

export function parseScopes(values: readonly string[]): Scope[] {
  const out: Scope[] = [];
  for (const v of values) if (isScope(v)) out.push(v);
  return out;
}

import {
  enforceRateLimit,
  peekRateLimit,
  recordRateLimitHit,
} from "@/lib/rate-limit";

/**
 * Per-API-key rate limits. Burst + sustained. See
 * docs/api/03-rate-limiting-and-quotas.md.
 *
 * The underlying `enforceRateLimit(key, max, windowSec)` is process-local
 * today. When we move to multi-node, swap its store for Redis — this helper
 * does not change.
 */

export interface ApiKeyRateLimitDecision {
  ok: boolean;
  retryAfter: number;
  /** Which bucket triggered the rejection ("burst" or "sustained"), if any. */
  bucket: "burst" | "sustained" | null;
  burstRemaining: number;
  sustainedRemaining: number;
  sustainedLimit: number;
}

const DEFAULT_BURST_MAX = 60;
const DEFAULT_BURST_WINDOW_SEC = 1;
const DEFAULT_SUSTAINED_MAX = 1_000;
const DEFAULT_SUSTAINED_WINDOW_SEC = 60;

export async function enforceApiKeyLimits(
  apiKeyId: string,
): Promise<ApiKeyRateLimitDecision> {
  const burst = await enforceRateLimit(
    `apikey:burst:${apiKeyId}`,
    DEFAULT_BURST_MAX,
    DEFAULT_BURST_WINDOW_SEC,
  );
  if (!burst.ok) {
    return {
      ok: false,
      retryAfter: burst.retryAfter,
      bucket: "burst",
      burstRemaining: 0,
      sustainedRemaining: 0,
      sustainedLimit: DEFAULT_SUSTAINED_MAX,
    };
  }

  const sustained = await enforceRateLimit(
    `apikey:sustained:${apiKeyId}`,
    DEFAULT_SUSTAINED_MAX,
    DEFAULT_SUSTAINED_WINDOW_SEC,
  );
  if (!sustained.ok) {
    return {
      ok: false,
      retryAfter: sustained.retryAfter,
      bucket: "sustained",
      burstRemaining: burst.remaining,
      sustainedRemaining: 0,
      sustainedLimit: DEFAULT_SUSTAINED_MAX,
    };
  }

  return {
    ok: true,
    retryAfter: 0,
    bucket: null,
    burstRemaining: burst.remaining,
    sustainedRemaining: sustained.remaining,
    sustainedLimit: DEFAULT_SUSTAINED_MAX,
  };
}

/**
 * Auth-failure brake: 10 failed validations of the same publicId in 60s
 * triggers a temporary freeze. Slows credential-stuffing without
 * locking out a legitimate caller after a one-off typo.
 */
const AUTH_FAIL_MAX = 10;
const AUTH_FAIL_WINDOW_SEC = 60;

function authFailKey(publicId: string): string {
  return `apikey:auth_fail:${publicId}`;
}

/**
 * Is this key's public id currently braked for repeated auth failures?
 *
 * Checks without consuming the allowance. It replaced a version that used
 * `enforceRateLimit`, which records a hit on every call — so ten *successful*
 * requests exhausted the failure budget and the eleventh was refused with
 * "too many failed authentication attempts". That capped every API key and
 * every MCP session at ten requests a minute, well under the documented
 * 60/second burst, and blamed the caller's credentials for it.
 *
 * Only genuine authentication failures count now, via `recordAuthFailure`.
 */
export async function checkAuthFailureBrake(
  publicId: string,
): Promise<{ ok: boolean; retryAfter: number }> {
  const r = await peekRateLimit(
    authFailKey(publicId),
    AUTH_FAIL_MAX,
    AUTH_FAIL_WINDOW_SEC,
  );
  return { ok: r.ok, retryAfter: r.retryAfter };
}

/**
 * Count one failed authentication against this public id.
 *
 * Call for a credential that did not verify — unknown, revoked, expired,
 * wrong mode, wrong secret. **Not** for a valid key that merely lacks a
 * scope: those credentials authenticated fine, and charging authorization
 * failures to this brake would let a misconfigured client lock itself out.
 */
export async function recordAuthFailure(publicId: string): Promise<void> {
  await recordRateLimitHit(authFailKey(publicId), AUTH_FAIL_WINDOW_SEC);
}

export function rateLimitHeaders(
  decision: ApiKeyRateLimitDecision,
): Record<string, string> {
  return {
    "x-ratelimit-limit": String(decision.sustainedLimit),
    "x-ratelimit-remaining": String(decision.sustainedRemaining),
    "x-ratelimit-resource": "sustained",
    "x-ratelimit-burst-remaining": String(decision.burstRemaining),
  };
}

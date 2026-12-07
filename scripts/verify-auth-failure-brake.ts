/**
 * Verification harness for the API-key auth-failure brake.
 *
 * The brake exists to slow down someone guessing at one key's secret. It is
 * not a request limiter — that is `enforceApiKeyLimits` (60/second burst,
 * 1000/minute sustained, both documented in docs/api/03-rate-limiting-and-quotas.md).
 *
 * It used to be built on `enforceRateLimit`, which records a hit on every
 * call. So ten *successful* authentications exhausted the failure budget and
 * the eleventh was refused with "Too many failed authentication attempts for
 * this key." Every API key and every MCP session was capped at ten requests a
 * minute, and the error blamed the caller's credentials.
 *
 * The checks below pin both directions, because a brake that never fires is
 * as wrong as one that fires on success.
 *
 * Run: `npx tsx scripts/verify-auth-failure-brake.ts`
 * Needs DATABASE_URL; creates disposable users and cleans up after itself.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";

function loadEnvFile() {
  try {
    const raw = readFileSync(resolve(process.cwd(), ".env"), "utf8");
    for (const line of raw.split("\n")) {
      const t = line.trim();
      if (!t || t.startsWith("#")) continue;
      const eq = t.indexOf("=");
      if (eq === -1) continue;
      const key = t.slice(0, eq).trim();
      let val = t.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (process.env[key] === undefined) process.env[key] = val;
    }
  } catch {
    /* no .env */
  }
}
loadEnvFile();

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

process.env.API_KEY_PEPPER =
  process.env.API_KEY_PEPPER ||
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

type Result = { name: string; ok: boolean; detail: string };
const results: Result[] = [];
function record(name: string, ok: boolean, detail = "") {
  results.push({ name, ok, detail });
  const badge = ok ? "\x1b[32mPASS\x1b[0m" : "\x1b[31mFAIL\x1b[0m";
  console.log(`${badge}  ${name}${detail ? ` — ${detail}` : ""}`);
}

/** The brake's own limits, mirrored so the harness drives past them. */
const AUTH_FAIL_MAX = 10;

async function main() {
  const { db, postgresClient } = await import("../src/db/index");
  const { eq } = await import("drizzle-orm");
  const { users, businessEntities, businessEntityMembers, apiKeys } =
    await import("../src/db/schema");
  const { ALL_PERMISSIONS } = await import("../src/lib/rbac/permissions");
  const { generateApiKey } = await import("../src/lib/api/key-format");
  const { authenticateApiKey } = await import("../src/lib/api/authenticate");
  const { checkAuthFailureBrake, recordAuthFailure } = await import(
    "../src/lib/api/rate-limit"
  );
  const { peekRateLimit, recordRateLimitHit, enforceRateLimit } = await import(
    "../src/lib/rate-limit"
  );

  // ---- 1. The limiter primitives, in isolation --------------------------

  const k = `harness:${randomUUID()}`;
  const peeked = await peekRateLimit(k, 3, 60);
  const peekedAgain = await peekRateLimit(k, 3, 60);
  record(
    "peekRateLimit does not consume the allowance",
    peeked.ok &&
      peekedAgain.ok &&
      peeked.remaining === 3 &&
      peekedAgain.remaining === 3,
    `remaining ${peeked.remaining} then ${peekedAgain.remaining}`,
  );

  await recordRateLimitHit(k, 60);
  await recordRateLimitHit(k, 60);
  const afterTwo = await peekRateLimit(k, 3, 60);
  record(
    "recordRateLimitHit consumes it",
    afterTwo.ok && afterTwo.remaining === 1,
    `remaining ${afterTwo.remaining}`,
  );

  await recordRateLimitHit(k, 60);
  const exhausted = await peekRateLimit(k, 3, 60);
  record(
    "peekRateLimit reports a full bucket, with a retry-after",
    !exhausted.ok && exhausted.retryAfter >= 1,
    `ok=${exhausted.ok} retryAfter=${exhausted.retryAfter}`,
  );

  // `enforceRateLimit` must keep its check-and-record behaviour: everything
  // else in the app relies on one call being one attempt.
  const k2 = `harness:${randomUUID()}`;
  const e1 = await enforceRateLimit(k2, 2, 60);
  const e2 = await enforceRateLimit(k2, 2, 60);
  const e3 = await enforceRateLimit(k2, 2, 60);
  record(
    "enforceRateLimit still checks and records in one call",
    e1.ok && e2.ok && !e3.ok,
    `${e1.ok}/${e2.ok}/${e3.ok}`,
  );

  // ---- 2. The brake helpers --------------------------------------------

  const publicId = `probe${randomUUID().replace(/-/g, "").slice(0, 23)}`;
  const fresh = await checkAuthFailureBrake(publicId);
  record(
    "a public id with no history is not braked",
    fresh.ok,
    `ok=${fresh.ok}`,
  );

  for (let i = 0; i < AUTH_FAIL_MAX; i++) {
    await recordAuthFailure(publicId);
  }
  const braked = await checkAuthFailureBrake(publicId);
  record(
    `the brake fires after ${AUTH_FAIL_MAX} recorded failures`,
    !braked.ok,
    `ok=${braked.ok} retryAfter=${braked.retryAfter}`,
  );

  // Checking a braked id repeatedly must not extend the window — otherwise a
  // client polling while braked could never get out.
  const firstRetry = (await checkAuthFailureBrake(publicId)).retryAfter;
  for (let i = 0; i < 5; i++) await checkAuthFailureBrake(publicId);
  const laterRetry = (await checkAuthFailureBrake(publicId)).retryAfter;
  record(
    "checking a braked id does not extend its window",
    laterRetry <= firstRetry,
    `${firstRetry}s then ${laterRetry}s`,
  );

  // ---- 3. End to end through authenticateApiKey ------------------------

  const email = `verify-brake-${randomUUID()}@example.com`;
  const [user] = await db
    .insert(users)
    .values({ email })
    .returning({ id: users.id });
  const [entity] = await db
    .insert(businessEntities)
    .values({
      ownerUserId: user.id,
      legalName: "verify-auth-failure-brake",
      entityType: "OSEK_MURSHE",
      osekMurshe: String(100000000 + Math.floor(Math.random() * 899999999)),
      address: { street: "Test 1", city: "Tel Aviv", country: "IL" },
    })
    .returning({ id: businessEntities.id });
  await db.insert(businessEntityMembers).values({
    businessEntityId: entity.id,
    userId: user.id,
    role: "OWNER",
    permissions: ALL_PERMISSIONS,
  });

  async function mintKey(scopes: string[]) {
    const gen = generateApiKey("test");
    await db.insert(apiKeys).values({
      userId: user.id,
      name: `verify-brake ${scopes.join(",")}`,
      publicId: gen.publicId,
      secretHash: gen.secretHash,
      mode: gen.mode,
      scopes,
    });
    return gen;
  }

  // THE REGRESSION. Thirty valid authentications in a row, well past the
  // brake's budget of ten. Before the fix the eleventh threw.
  const goodKey = await mintKey(["outbound:read", "outbound:write"]);
  let authed = 0;
  let firstError = "";
  for (let i = 0; i < 30; i++) {
    try {
      await authenticateApiKey({
        authorizationHeader: `Bearer ${goodKey.token}`,
        ip: "127.0.0.1",
        required: ["outbound:read"],
      });
      authed += 1;
    } catch (err) {
      firstError = err instanceof Error ? err.message : String(err);
      break;
    }
  }
  record(
    "30 successful authentications in a row all succeed",
    authed === 30,
    authed === 30 ? "" : `stopped at ${authed}: ${firstError}`,
  );

  // A valid key missing a scope authenticated fine — it is an authorization
  // refusal. Charging it to the brake would let a misconfigured client lock
  // itself out of a key that works.
  const readOnly = await mintKey(["outbound:read"]);
  let scopeRefusals = 0;
  for (let i = 0; i < AUTH_FAIL_MAX + 5; i++) {
    try {
      await authenticateApiKey({
        authorizationHeader: `Bearer ${readOnly.token}`,
        ip: "127.0.0.1",
        required: ["outbound:write"],
      });
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code === "missing_scope") scopeRefusals += 1;
      else {
        firstError = `${code ?? "?"}: ${err instanceof Error ? err.message : String(err)}`;
        break;
      }
    }
  }
  record(
    "a missing scope is refused every time, and never trips the brake",
    scopeRefusals === AUTH_FAIL_MAX + 5,
    scopeRefusals === AUTH_FAIL_MAX + 5
      ? ""
      : `${scopeRefusals} scope refusals, then: ${firstError}`,
  );
  const stillWorks = await (async () => {
    try {
      await authenticateApiKey({
        authorizationHeader: `Bearer ${readOnly.token}`,
        ip: "127.0.0.1",
        required: ["outbound:read"],
      });
      return true;
    } catch {
      return false;
    }
  })();
  record(
    "that key still authenticates for the scope it does hold",
    stillWorks,
  );

  // The brake must still do its job: a wrong secret against a real public id.
  const victim = await mintKey(["outbound:read"]);
  const wrongSecret = `inv_test_${victim.publicId}.${"0".repeat(32)}`;
  let invalidRejections = 0;
  let brakeMessage = "";
  for (let i = 0; i < AUTH_FAIL_MAX + 3; i++) {
    try {
      await authenticateApiKey({
        authorizationHeader: `Bearer ${wrongSecret}`,
        ip: "127.0.0.1",
        required: ["outbound:read"],
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/failed authentication/i.test(msg)) {
        brakeMessage = msg;
        break;
      }
      invalidRejections += 1;
    }
  }
  record(
    "repeated wrong secrets DO trip the brake",
    brakeMessage !== "" && invalidRejections === AUTH_FAIL_MAX,
    `${invalidRejections} invalid-key rejections, then: ${brakeMessage || "never braked"}`,
  );

  // And the brake is scoped to the guessed public id, so one key being
  // attacked cannot lock out another.
  const bystander = await mintKey(["outbound:read"]);
  const bystanderOk = await (async () => {
    try {
      await authenticateApiKey({
        authorizationHeader: `Bearer ${bystander.token}`,
        ip: "127.0.0.1",
        required: ["outbound:read"],
      });
      return true;
    } catch {
      return false;
    }
  })();
  record(
    "a braked public id does not lock out a different key",
    bystanderOk,
  );

  // ---- cleanup ---------------------------------------------------------

  await db.delete(apiKeys).where(eq(apiKeys.userId, user.id));
  await db
    .delete(businessEntityMembers)
    .where(eq(businessEntityMembers.businessEntityId, entity.id));
  await db.delete(businessEntities).where(eq(businessEntities.id, entity.id));
  await db.delete(users).where(eq(users.id, user.id));

  const failed = results.filter((r) => !r.ok);
  console.log(
    `\n${results.length - failed.length}/${results.length} checks passed`,
  );
  await postgresClient.end();
  process.exit(failed.length === 0 ? 0 : 1);
}

void main();

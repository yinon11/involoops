/**
 * Verification harness for payment settlement
 * (`src/lib/payments/settle.ts`).
 *
 * Run: `DATABASE_URL=... NODE_OPTIONS="--require ./scripts/stub-server-only.cjs" npx tsx scripts/verify-payment-settlement.ts`
 *
 * Needs a real database, because every guarantee under test is about what
 * lands in rows, and two of them are enforced by Postgres itself (the unique
 * transaction constraint, and the check that a reusable page is never bound
 * or consumed).
 *
 * The provider is a fake adapter. That is the point of the adapter contract:
 * settlement asks "what really happened?" through `fetchTransaction`, so the
 * harness can answer with any truth it likes — including one that disagrees
 * with the callback body — and check that the body never wins.
 *
 * Writes only to its own fixtures (ids prefixed `9a9a0000-`) and removes them
 * afterwards. Do not point it at production.
 */

import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  businessEntities,
  paymentAttempts,
  paymentPages,
  paymentProviderConnections,
  users,
} from "@/db/schema";
import { encryptCredentials } from "@/lib/payments/credentials-crypto";
import { settleFromCallback } from "@/lib/payments/settle";
import type {
  ConfirmedPayment,
  NormalizedPaymentEvent,
  PaymentProviderAdapter,
} from "@/lib/payments/provider";

const P = "9a9a0000-0000-0000-0000-0000000000";
const USER = `${P}ff`;
const ENTITY = `${P}fe`;
const CONN = `${P}c1`;
const CONN_OTHER = `${P}c2`;
const PAGE_ONCE = `${P}a1`;
const PAGE_REUSE = `${P}a2`;
const PAGE_MISMATCH = `${P}a3`;
const PAGE_EDITED = `${P}a4`;
const PAGES = [PAGE_ONCE, PAGE_REUSE, PAGE_MISMATCH, PAGE_EDITED];

type R = { name: string; ok: boolean; detail: string };
const results: R[] = [];
function record(name: string, ok: boolean, detail = "") {
  results.push({ name, ok, detail });
  const tag = ok ? "\x1b[32mPASS\x1b[0m" : "\x1b[31mFAIL\x1b[0m";
  console.log(`${tag}  ${name}${detail ? ` — ${detail}` : ""}`);
}

async function cleanup() {
  await db.delete(paymentAttempts).where(inArray(paymentAttempts.connectionId, [CONN, CONN_OTHER]));
  await db.delete(paymentPages).where(inArray(paymentPages.id, PAGES));
  await db.delete(paymentProviderConnections).where(inArray(paymentProviderConnections.id, [CONN, CONN_OTHER]));
  await db.delete(businessEntities).where(eq(businessEntities.id, ENTITY));
  await db.delete(users).where(eq(users.id, USER));
}

/**
 * A provider whose answer to "what happened?" the harness controls. Only
 * `fetchTransaction` matters to settlement; the rest exist to satisfy the
 * contract and fail loudly if anything reaches them.
 */
function fakeAdapter(
  truth: (txn: string) => ConfirmedPayment | Error,
): PaymentProviderAdapter {
  const never = () => {
    throw new Error("settlement must not call this");
  };
  return {
    id: "grow",
    credentialFields: [],
    capabilities: {
      methods: ["card"],
      hostedPage: true,
      installments: true,
      refunds: false,
      webhookSignature: "none",
    },
    verifyCredentials: never,
    createCheckout: never,
    parseCallback: never,
    async fetchTransaction(_ctx, ref) {
      const t = truth(ref.externalTransactionId);
      if (t instanceof Error) throw t;
      return t;
    },
  };
}

function confirmed(txn: string, amount: string, extra: Partial<ConfirmedPayment> = {}): ConfirmedPayment {
  return {
    externalTransactionId: txn,
    reference: `ASM-${txn}`,
    amount,
    currency: "ILS",
    paidAt: new Date("2026-10-21T09:00:00Z"),
    methodKind: "card",
    cardSuffix: "4242",
    cardBrand: "visa",
    installments: 1,
    payer: { name: "Margalit Cohen", phone: "0501234567", email: "m@example.com" },
    ...extra,
  };
}

/** A callback body. `claimedAmount` is deliberately settable to a lie. */
function event(attemptId: string | null, txn: string | null, claimedAmount = "0.00"): NormalizedPaymentEvent {
  return {
    providerId: "grow",
    externalTransactionId: txn,
    providerProcessId: null,
    reference: null,
    claimedAmount,
    claimedCurrency: "ILS",
    methodKind: "card",
    cardSuffix: null,
    cardBrand: null,
    payer: { name: null, phone: null, email: null },
    ourReference: { attemptId, pageId: null },
    redactedBody: { transactionId: txn ?? "" },
  };
}

async function newAttempt(pageId: string, expectedAmount: string, connectionId = CONN): Promise<string> {
  const [row] = await db
    .insert(paymentAttempts)
    .values({
      paymentPageId: pageId,
      businessEntityId: ENTITY,
      connectionId,
      status: "redirected",
      expectedAmount,
      expectedCurrency: "ILS",
      documentState: "pending",
    })
    .returning({ id: paymentAttempts.id });
  return row.id;
}

async function attemptRow(id: string) {
  const [row] = await db.select().from(paymentAttempts).where(eq(paymentAttempts.id, id));
  return row;
}
async function pageRow(id: string) {
  const [row] = await db.select().from(paymentPages).where(eq(paymentPages.id, id));
  return row;
}

async function main() {
  // Settlement decrypts the connection's credentials. The harness has no real
  // secret and needs none: it encrypts and decrypts its own fixture.
  process.env.PAYMENT_CREDENTIALS_ENCRYPTION_SECRET ??= "verify-payment-settlement-only";

  await cleanup();
  try {
    await db.insert(users).values({ id: USER, email: "verify-settlement@example.invalid" });
    await db.insert(businessEntities).values({ id: ENTITY, ownerUserId: USER, legalName: "Settlement Harness Ltd" });
    const creds = encryptCredentials({ userId: "u", pageCode: "p" });
    for (const id of [CONN, CONN_OTHER]) {
      await db.insert(paymentProviderConnections).values({
        id,
        businessEntityId: ENTITY,
        userId: USER,
        provider: "grow",
        environment: id === CONN ? "sandbox" : "production",
        status: "connected",
        credentialsCiphertext: creds.ciphertext,
        credentialsIv: creds.iv,
        credentialsTag: creds.tag,
        webhookToken: `tok-${id}`,
      });
    }
    const base = { businessEntityId: ENTITY, userId: USER, connectionId: CONN, currency: "ILS" };
    await db.insert(paymentPages).values([
      { ...base, id: PAGE_ONCE, slug: "harnessonce1", kind: "one_time", title: "Debt", amount: "1180.00" },
      { ...base, id: PAGE_REUSE, slug: "harnessreus1", kind: "reusable", title: "Consultation", amount: "500.00" },
      { ...base, id: PAGE_MISMATCH, slug: "harnessmism1", kind: "one_time", title: "Mismatch", amount: "300.00" },
      { ...base, id: PAGE_EDITED, slug: "harnessedit1", kind: "one_time", title: "Edited", amount: "200.00" },
    ]);
    const [connection] = await db.select().from(paymentProviderConnections).where(eq(paymentProviderConnections.id, CONN));

    // ── One-time: the happy path ─────────────────────────────────────────
    const a1 = await newAttempt(PAGE_ONCE, "1180.00");
    const truthful = fakeAdapter((txn) => confirmed(txn, "1180.00"));
    const o1 = await settleFromCallback({ connection, adapter: truthful, event: event(a1, "TXN-1") });
    const r1 = await attemptRow(a1);
    const p1 = await pageRow(PAGE_ONCE);
    record("1. one-time: matching payment settles as paid",
      o1.kind === "settled" && r1.status === "paid" && r1.paidAmount === "1180.00",
      `outcome=${o1.kind} status=${r1.status} paid=${r1.paidAmount}`);
    record("2. one-time: the page is consumed by exactly that attempt",
      p1.status === "paid" && p1.paidAttemptId === a1,
      `page=${p1.status} owner=${p1.paidAttemptId === a1 ? "a1" : p1.paidAttemptId}`);
    record("3. the document is owed, not issued — phase 3 picks it up",
      r1.documentState === "pending" && r1.outboundInvoiceId === null,
      `document=${r1.documentState}`);
    record("4. the provider's reference and method are stored from the provider",
      r1.providerReference === "ASM-TXN-1" && r1.methodKind === "card" && r1.cardSuffix === "4242",
      `ref=${r1.providerReference} method=${r1.methodKind} suffix=${r1.cardSuffix}`);

    // ── Grow resends: idempotency ────────────────────────────────────────
    const o2 = await settleFromCallback({ connection, adapter: truthful, event: event(a1, "TXN-1") });
    const p2 = await pageRow(PAGE_ONCE);
    record("5. the same callback again is a no-op (Grow retries up to 5 more times)",
      o2.kind === "already_settled" && p2.paidAttemptId === a1,
      `outcome=${o2.kind}`);

    // ── One-time race: a second, separate payment for a consumed page ───
    const a2 = await newAttempt(PAGE_ONCE, "1180.00");
    const o3 = await settleFromCallback({ connection, adapter: truthful, event: event(a2, "TXN-2") });
    const r3 = await attemptRow(a2);
    const p3 = await pageRow(PAGE_ONCE);
    record("6. one-time: a second successful payment is superseded, not paid",
      o3.kind === "settled" && r3.status === "superseded",
      `status=${r3.status}`);
    record("7. a superseded payment never issues a document (it needs a refund)",
      r3.documentState === "blocked" && Boolean(r3.documentError?.includes("refund")),
      `document=${r3.documentState}`);
    record("8. the page still belongs to the first payment",
      p3.paidAttemptId === a1,
      `owner=${p3.paidAttemptId === a1 ? "a1" : p3.paidAttemptId}`);

    // ── The body is never trusted for money ──────────────────────────────
    // The callback CLAIMS the right amount; the provider says otherwise.
    const a3 = await newAttempt(PAGE_MISMATCH, "300.00");
    const liar = fakeAdapter((txn) => confirmed(txn, "3.00"));
    const o4 = await settleFromCallback({ connection, adapter: liar, event: event(a3, "TXN-3", "300.00") });
    const r4 = await attemptRow(a3);
    const p4 = await pageRow(PAGE_MISMATCH);
    record("9. provider truth wins over a callback body that claims the right amount",
      o4.kind === "settled" && r4.status === "amount_mismatch" && r4.paidAmount === "3.00",
      `status=${r4.status} stored=${r4.paidAmount} (body claimed 300.00)`);
    record("10. an amount mismatch blocks the document and does not consume the page",
      r4.documentState === "blocked" && p4.status === "active" && p4.paidAttemptId === null,
      `document=${r4.documentState} page=${p4.status}`);

    // A currency mismatch at the same numeric amount is still a mismatch.
    const a3b = await newAttempt(PAGE_MISMATCH, "300.00");
    const usd = fakeAdapter((txn) => confirmed(txn, "300.00", { currency: "USD" }));
    await settleFromCallback({ connection, adapter: usd, event: event(a3b, "TXN-3B", "300.00") });
    record("11. same number, different currency → mismatch",
      (await attemptRow(a3b)).status === "amount_mismatch");

    // ── Reusable: many payments is the point ─────────────────────────────
    const reuse: string[] = [];
    for (let i = 1; i <= 3; i++) {
      const a = await newAttempt(PAGE_REUSE, "500.00");
      reuse.push(a);
      await settleFromCallback({
        connection,
        adapter: fakeAdapter((txn) => confirmed(txn, "500.00")),
        event: event(a, `TXN-R${i}`),
      });
    }
    const reuseRows = await Promise.all(reuse.map(attemptRow));
    const pR = await pageRow(PAGE_REUSE);
    record("12. reusable: three payments are three paid attempts, none superseded",
      reuseRows.every((r) => r.status === "paid"),
      reuseRows.map((r) => r.status).join(","));
    record("13. reusable: the page stays active and is never consumed",
      pR.status === "active" && pR.paidAttemptId === null,
      `page=${pR.status} owner=${pR.paidAttemptId}`);
    record("14. reusable: each payment owes its own document",
      reuseRows.every((r) => r.documentState === "pending"),
      reuseRows.map((r) => r.documentState).join(","));

    // ── Snapshot, not the live page ──────────────────────────────────────
    const a5 = await newAttempt(PAGE_EDITED, "200.00");
    await db.update(paymentPages).set({ amount: "999.00" }).where(eq(paymentPages.id, PAGE_EDITED));
    await settleFromCallback({ connection, adapter: fakeAdapter((t) => confirmed(t, "200.00")), event: event(a5, "TXN-5") });
    record("15. a price edited mid-checkout does not change what the client agreed to",
      (await attemptRow(a5)).status === "paid",
      "snapshot 200.00, live page 999.00, provider 200.00 → paid");

    // ── Scope: a callback cannot reach another connection's attempt ──────
    const aOther = await newAttempt(PAGE_EDITED, "200.00", CONN_OTHER);
    const o6 = await settleFromCallback({ connection, adapter: truthful, event: event(aOther, "TXN-6") });
    record("16. an attempt on another connection resolves to nothing",
      o6.kind === "no_attempt" && (await attemptRow(aOther)).status === "redirected",
      `outcome=${o6.kind}`);
    const o7 = await settleFromCallback({ connection, adapter: truthful, event: event(null, "TXN-7") });
    const o8 = await settleFromCallback({ connection, adapter: truthful, event: event("not-a-uuid", "TXN-8") });
    record("17. a missing or malformed attempt id resolves to nothing (e.g. the verify probe)",
      o7.kind === "no_attempt" && o8.kind === "no_attempt");

    // ── Provider unreachable: leave it for the retry ─────────────────────
    const a9 = await newAttempt(PAGE_MISMATCH, "300.00");
    const down = fakeAdapter(() => new Error("Grow getTransactionInfo timed out"));
    const o9 = await settleFromCallback({ connection, adapter: down, event: event(a9, "TXN-9") });
    const r9 = await attemptRow(a9);
    record("18. provider unreachable → unconfirmed, attempt left payable for the retry",
      o9.kind === "unconfirmed" && r9.status === "redirected" && r9.paidAmount === null,
      `outcome=${o9.kind} status=${r9.status}`);
    const o9b = await settleFromCallback({ connection, adapter: truthful, event: event(a9, "TXN-9") });
    record("19. …and the retry then settles it",
      o9b.kind === "settled" && (await attemptRow(a9)).status === "amount_mismatch",
      "provider says 1180.00 on a 300.00 page → correctly a mismatch");

    // ── A callback with no transaction id cannot settle anything ─────────
    const a10 = await newAttempt(PAGE_MISMATCH, "300.00");
    const o10 = await settleFromCallback({ connection, adapter: truthful, event: event(a10, null) });
    record("20. no transaction id → unconfirmed, never settled",
      o10.kind === "unconfirmed" && (await attemptRow(a10)).status === "redirected");

    // ── Card data: four digits, whatever the provider sends ──────────────
    const a11 = await newAttempt(PAGE_MISMATCH, "300.00");
    await settleFromCallback({
      connection,
      adapter: fakeAdapter((t) => confirmed(t, "300.00", { cardSuffix: "4111-1111-1111-1111" })),
      event: event(a11, "TXN-11"),
    });
    const r11 = await attemptRow(a11);
    record("21. a provider that sends a full card number still stores only four digits",
      r11.cardSuffix === "1111",
      `stored=${r11.cardSuffix}`);

    // ── Postgres refuses the same transaction on two attempts ────────────
    const a12 = await newAttempt(PAGE_MISMATCH, "300.00");
    let threw = false;
    try {
      // TXN-1 already belongs to a1. A forged callback pairing it with a12:
      await settleFromCallback({ connection, adapter: fakeAdapter((t) => confirmed(t, "300.00")), event: event(a12, "TXN-1") });
    } catch {
      threw = true;
    }
    const paidWithTxn1 = await db.select({ id: paymentAttempts.id }).from(paymentAttempts)
      .where(eq(paymentAttempts.externalTransactionId, "TXN-1"));
    record("22. one transaction can never settle two attempts (unique constraint)",
      threw && paidWithTxn1.length === 1,
      `threw=${threw} rows with TXN-1=${paidWithTxn1.length}`);
  } finally {
    await cleanup();
  }

  const passed = results.filter((r) => r.ok).length;
  console.log(`\n[verify-payment-settlement] ${passed}/${results.length} passed`);
  process.exit(passed === results.length ? 0 : 1);
}

void main();

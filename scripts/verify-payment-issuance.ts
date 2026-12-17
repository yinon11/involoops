/**
 * Verification harness for payment → document issuance
 * (`src/lib/outbound/payment-link-issuance.ts`).
 *
 * Run: `DATABASE_URL=... NODE_OPTIONS="--require ./scripts/stub-server-only.cjs" npx tsx scripts/verify-payment-issuance.ts`
 *
 * Draft creation is REAL: the receipt a payment builds goes through
 * `createOutboundInvoiceOp`, so the app's own validators check every figure —
 * totals, VAT, and that the payment line sums to the agora. Issue, send and
 * queue are FAKE, because issuing needs a signing key, PDF rendering, archive
 * storage and SHAAM, none of which a CI job has. The fake issue moves the row
 * to `issued` exactly as the real one would, so resume logic is tested
 * against the state it really reads.
 *
 * What is under test is what this module owns: exactly one document per
 * payment — across retries, a crash at any step, and two runs at once — and
 * the line between a problem the seller must fix (blocked) and one worth
 * retrying (failed).
 *
 * Writes only to its own fixtures (ids prefixed `5a5a0000-`) and removes them
 * afterwards. Do not point it at production.
 */

import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  businessEntities,
  businessEntityMembers,
  customers,
  outboundEmailTemplates,
  outboundInvoices,
  paymentAttempts,
  paymentPages,
  paymentProviderConnections,
  users,
} from "@/db/schema";
import { documentAuditLog } from "@/db/schema/document-audit-log";
import { ROLE_PRESETS } from "@/lib/rbac/permissions";
import {
  attemptsDueForIssuance,
  expireAbandonedCheckouts,
  issueDocumentForAttempt,
  realIssuancePort,
  requeueAttempt,
  type IssuancePort,
} from "@/lib/outbound/payment-link-issuance";
import type { IssueFailure, IssueResult } from "@/lib/outbound/operations";

const P = "5a5a0000-0000-0000-0000-0000000000";
const OWNER = `${P}f1`;
const OWNER_PATUR = `${P}f2`;
const ENTITY = `${P}e1`;
const ENTITY_PATUR = `${P}e2`;
const CONN = `${P}c1`;
const CONN_PATUR = `${P}c2`;
const CUST_BOUND = `${P}b1`;
const PAGE_ONCE = `${P}a1`;
const PAGE_REUSE = `${P}a2`;
const PAGE_PATUR = `${P}a3`;
const PAGE_NOVAT = `${P}a4`;
const ENTITIES = [ENTITY, ENTITY_PATUR];

type R = { name: string; ok: boolean; detail: string };
const results: R[] = [];
function record(name: string, ok: boolean, detail = "") {
  results.push({ name, ok, detail });
  const tag = ok ? "\x1b[32mPASS\x1b[0m" : "\x1b[31mFAIL\x1b[0m";
  console.log(`${tag}  ${name}${detail ? ` — ${detail}` : ""}`);
}

async function cleanup() {
  await db.delete(documentAuditLog).where(inArray(documentAuditLog.businessEntityId, ENTITIES));
  await db.delete(paymentAttempts).where(inArray(paymentAttempts.businessEntityId, ENTITIES));
  await db.delete(outboundInvoices).where(inArray(outboundInvoices.businessEntityId, ENTITIES));
  await db.delete(paymentPages).where(inArray(paymentPages.businessEntityId, ENTITIES));
  await db.delete(paymentProviderConnections).where(inArray(paymentProviderConnections.businessEntityId, ENTITIES));
  await db.delete(customers).where(inArray(customers.userId, [OWNER, OWNER_PATUR]));
  await db.delete(businessEntityMembers).where(inArray(businessEntityMembers.businessEntityId, ENTITIES));
  await db.delete(businessEntities).where(inArray(businessEntities.id, ENTITIES));
  await db.delete(users).where(inArray(users.id, [OWNER, OWNER_PATUR]));
}

// ── Fake pipeline ──────────────────────────────────────────────────────────

let seq = 0;
type Behaviour = {
  issue?: "ok" | "throw" | "locked" | "transient" | "shaam_rejected";
  send?: "ok" | "throw" | "shaam_pending" | "fail";
};

/**
 * Real draft creation; scripted issue/send/queue that record their calls.
 * A successful fake issue writes the row to `issued` with a fiscal number,
 * as the real one would — that is the state a resume reads.
 */
function port(b: Behaviour = {}) {
  const calls = { issue: 0, send: [] as Array<{ to: string; subject: string }>, queue: 0 };
  const p: IssuancePort = {
    createDraft: realIssuancePort.createDraft,
    async issue(_caller, invoiceId): Promise<IssueResult | IssueFailure> {
      calls.issue++;
      const mode = b.issue ?? "ok";
      if (mode === "throw") throw new Error("simulated crash during issue");
      if (mode === "locked") return { success: false, documentsLocked: true, error: "This document cannot be issued until Israel Tax Authority approval." };
      if (mode === "shaam_rejected") return { success: false, shaamRejection: "REJECTED", error: "ITA refused the allocation." };
      if (mode === "transient") return { success: false, error: "Connection reset by the archive store." };
      seq++;
      const formattedNumber = `2026-TIR-${String(900000 + seq)}`;
      await db
        .update(outboundInvoices)
        .set({
          status: "issued",
          sequenceNumber: 900000 + seq,
          formattedNumber,
          invoiceNumber: formattedNumber,
          printedDate: sql`invoice_date`,
          issuedAt: new Date(),
        })
        .where(eq(outboundInvoices.id, invoiceId));
      return {
        success: true,
        formattedNumber,
        signedAt: new Date(),
        keyId: "fake",
        archiveChainSequence: seq,
        shaamStatus: "NOT_REQUIRED",
        allocationNumber: null,
      };
    },
    async send(_caller, input) {
      calls.send.push({ to: input.to, subject: input.subject });
      const mode = b.send ?? "ok";
      if (mode === "throw") throw new Error("simulated crash during send");
      if (mode === "shaam_pending") return { success: false, shaamGate: "PENDING", shaamStatus: "PENDING", allocationNumber: null, error: "Waiting for allocation." };
      if (mode === "fail") return { success: false, error: "SES rejected the message" };
      return { success: true, messageId: "fake-ses", newStatus: "sent", sentAt: new Date().toISOString(), handedKind: "original" };
    },
    async queue() {
      calls.queue++;
      return { success: true, queued: true, queuedAt: new Date().toISOString() };
    },
  };
  return { p, calls };
}

// ── Fixtures ───────────────────────────────────────────────────────────────

// 01:30 on the 21st in Israel (IDT, +3) is 22:30 on the 20th in UTC. The
// receipt must be dated by the Israel day the client paid on.
const PAID_AT = new Date("2026-10-20T22:30:00Z");

let txnSeq = 0;
async function paidAttempt(o: {
  pageId: string;
  entity?: string;
  conn?: string;
  amount: string;
  payerName?: string | null;
  payerEmail?: string | null;
  status?: "paid" | "amount_mismatch" | "superseded";
  documentState?: "pending" | "skipped";
  providerReference?: string | null;
}): Promise<string> {
  txnSeq++;
  const [row] = await db
    .insert(paymentAttempts)
    .values({
      paymentPageId: o.pageId,
      businessEntityId: o.entity ?? ENTITY,
      connectionId: o.conn ?? CONN,
      status: o.status ?? "paid",
      expectedAmount: o.amount,
      expectedCurrency: "ILS",
      paidAmount: o.amount,
      paidCurrency: "ILS",
      paidAt: PAID_AT,
      externalTransactionId: `TXN-I${txnSeq}`,
      providerReference: o.providerReference === undefined ? `ASM${txnSeq}` : o.providerReference,
      methodKind: "card",
      cardSuffix: "4242",
      payerName: o.payerName === undefined ? "מרגלית כהן" : o.payerName,
      payerPhone: "0501234567",
      payerEmail: o.payerEmail === undefined ? "margalit@example.com" : o.payerEmail,
      documentState: o.documentState ?? "pending",
    })
    .returning({ id: paymentAttempts.id });
  return row.id;
}

const attempt = async (id: string) => (await db.select().from(paymentAttempts).where(eq(paymentAttempts.id, id)))[0];
const invoice = async (id: string) => (await db.select().from(outboundInvoices).where(eq(outboundInvoices.id, id)))[0];
const invoiceCount = async (entity = ENTITY) =>
  (await db.select({ n: sql<number>`count(*)::int` }).from(outboundInvoices).where(eq(outboundInvoices.businessEntityId, entity)))[0].n;
const auditCount = async (docId: string) =>
  (await db.select({ n: sql<number>`count(*)::int` }).from(documentAuditLog)
    .where(and(eq(documentAuditLog.documentId, docId), eq(documentAuditLog.eventType, "PAYMENT_LINK_DOCUMENT_ISSUED"))))[0].n;

async function main() {
  await cleanup();
  try {
    // Two businesses: a regular one, and an Osek Patur (who may not issue a
    // tax invoice). Complete issuer details, or the real create op refuses.
    await db.insert(users).values([
      { id: OWNER, email: "issuance-owner@example.invalid" },
      { id: OWNER_PATUR, email: "issuance-patur@example.invalid" },
    ]);
    const address = { street: "הרצל 1", city: "רחובות" };
    await db.insert(businessEntities).values([
      { id: ENTITY, ownerUserId: OWNER, legalName: "סשה ייעוץ ומיסוי", entityType: "OSEK_MURSHE", osekMurshe: "958000011", address },
      { id: ENTITY_PATUR, ownerUserId: OWNER_PATUR, legalName: "עוסק פטור לדוגמה", entityType: "OSEK_PATUR", osekMurshe: "958000029", address },
    ]);
    await db.insert(businessEntityMembers).values([
      { businessEntityId: ENTITY, userId: OWNER, role: "OWNER", permissions: ROLE_PRESETS.OWNER },
      { businessEntityId: ENTITY_PATUR, userId: OWNER_PATUR, role: "OWNER", permissions: ROLE_PRESETS.OWNER },
    ]);
    await db.insert(customers).values({ id: CUST_BOUND, userId: OWNER, name: "מרגלית כהן", phone: "0501234567", email: "margalit@example.com" });
    for (const [id, entity, owner] of [[CONN, ENTITY, OWNER], [CONN_PATUR, ENTITY_PATUR, OWNER_PATUR]]) {
      await db.insert(paymentProviderConnections).values({
        id, businessEntityId: entity, userId: owner, provider: "grow", environment: "production", status: "connected", webhookToken: `tok-${id}`,
      });
    }
    type PageInsert = typeof paymentPages.$inferInsert;
    const page = (
      id: string,
      entity: string,
      owner: string,
      conn: string,
      extra: Pick<PageInsert, "kind" | "title" | "amount"> & Partial<PageInsert>,
    ): PageInsert => ({
      id, businessEntityId: entity, userId: owner, connectionId: conn, currency: "ILS", slug: `issu${id.slice(-8)}`, ...extra,
    });
    await db.insert(paymentPages).values([
      page(PAGE_ONCE, ENTITY, OWNER, CONN, { kind: "one_time", title: "הכנת דוח שנתי 2025", amount: "1180.00", customerId: CUST_BOUND }),
      page(PAGE_REUSE, ENTITY, OWNER, CONN, { kind: "reusable", title: "פגישת ייעוץ", amount: "500.00" }),
      page(PAGE_PATUR, ENTITY_PATUR, OWNER_PATUR, CONN_PATUR, { kind: "reusable", title: "שיעור פרטי", amount: "300.00", vatRate: "0" }),
      page(PAGE_NOVAT, ENTITY, OWNER, CONN, { kind: "reusable", title: "שירות ייצוא", amount: "1000.00", vatRate: "0" }),
    ]);

    // ── The happy path ──────────────────────────────────────────────────
    const a1 = await paidAttempt({ pageId: PAGE_ONCE, amount: "1180.00" });
    const f1 = port();
    const o1 = await issueDocumentForAttempt(a1, f1.p);
    const r1 = await attempt(a1);
    const doc1 = r1.outboundInvoiceId ? await invoice(r1.outboundInvoiceId) : undefined;
    record("1. a paid payment issues its document",
      o1.kind === "issued" && r1.documentState === "issued" && doc1?.status === "issued",
      `outcome=${o1.kind} state=${r1.documentState} doc=${doc1?.status}`);
    record("2. it is a tax invoice-receipt, priced as the seller priced it (1,180 → 1,000 + 180)",
      doc1?.documentType === "TAX_INVOICE_RECEIPT" && doc1.subtotal === "1000.00" && doc1.vatAmount === "180.00" && doc1.total === "1180.00",
      `${doc1?.documentType} ${doc1?.subtotal}+${doc1?.vatAmount}=${doc1?.total}`);
    const pay1 = doc1?.payments?.[0];
    record("3. the payment line is the confirmed gross, by card, with the provider's reference",
      pay1?.method === "card" && pay1.amount === 1180 && Boolean(pay1.reference?.includes("ASM")) && Boolean(pay1.reference?.includes("••4242")),
      JSON.stringify(pay1));
    record("4. dated by the Israel day the client paid (01:30 on the 21st, not the UTC 20th)",
      doc1?.invoiceDate === "2026-10-21" && pay1?.date === "2026-10-21",
      `invoiceDate=${doc1?.invoiceDate} payment.date=${pay1?.date}`);
    record("5. issued to the link's bound customer, with the payer's email on the document",
      doc1?.customerId === CUST_BOUND && doc1?.customerEmail === "margalit@example.com",
      `customer=${doc1?.customerId === CUST_BOUND ? "bound" : doc1?.customerId} email=${doc1?.customerEmail}`);
    record("6. emailed to the payer, subject naming the number and the business",
      f1.calls.send.length === 1 && f1.calls.send[0].to === "margalit@example.com" &&
        f1.calls.send[0].subject.includes(doc1?.formattedNumber ?? "∅") && f1.calls.send[0].subject.includes("סשה ייעוץ ומיסוי"),
      f1.calls.send[0]?.subject);
    record("7. the lease is released and nothing is left to retry or explain",
      r1.documentClaimedAt === null && r1.documentNextRetryAt === null && r1.documentError === null &&
        r1.documentErrorCode === null);
    record("8. the hash-chained audit log records that this payment caused this document",
      r1.outboundInvoiceId !== null && (await auditCount(r1.outboundInvoiceId)) === 1);

    // ── Exactly once ────────────────────────────────────────────────────
    const before = await invoiceCount();
    const f1b = port();
    const o1b = await issueDocumentForAttempt(a1, f1b.p);
    record("9. running it again does nothing — no second draft, no second issue",
      o1b.kind === "not_claimed" && (await invoiceCount()) === before && f1b.calls.issue === 0,
      `outcome=${o1b.kind}`);

    // Crash while issuing: the draft exists; the retry must reuse it.
    const a2 = await paidAttempt({ pageId: PAGE_ONCE, amount: "1180.00" });
    const o2 = await issueDocumentForAttempt(a2, port({ issue: "throw" }).p);
    const r2 = await attempt(a2);
    record("10. a crash while issuing is `failed`, with the draft id already saved and a retry scheduled",
      o2.kind === "failed" && r2.documentState === "failed" && r2.outboundInvoiceId !== null &&
        r2.documentNextRetryAt !== null && r2.documentNextRetryAt > new Date() && r2.documentClaimedAt === null,
      `state=${r2.documentState} draft=${Boolean(r2.outboundInvoiceId)} retryAt=${r2.documentNextRetryAt?.toISOString()}`);
    const countAfterCrash = await invoiceCount();
    const o2b = await issueDocumentForAttempt(a2, port().p);
    const r2b = await attempt(a2);
    record("11. the retry issues THAT draft — still one document for the payment",
      o2b.kind === "issued" && r2b.outboundInvoiceId === r2.outboundInvoiceId && (await invoiceCount()) === countAfterCrash,
      `same draft=${r2b.outboundInvoiceId === r2.outboundInvoiceId} docs ${countAfterCrash}→${await invoiceCount()}`);

    // Crash after the issue went through but before it was recorded.
    const a3 = await paidAttempt({ pageId: PAGE_ONCE, amount: "1180.00" });
    const f3 = port({ send: "throw" });
    await issueDocumentForAttempt(a3, f3.p);
    const r3 = await attempt(a3);
    const issuedBefore = r3.outboundInvoiceId ? (await invoice(r3.outboundInvoiceId)).status : null;
    const f3b = port();
    const o3b = await issueDocumentForAttempt(a3, f3b.p);
    record("12. a crash after issuing resumes at delivery — the document is not issued twice",
      issuedBefore === "issued" && o3b.kind === "issued" && f3.calls.issue === 1 && f3b.calls.issue === 0,
      `issue calls: first run ${f3.calls.issue}, resume ${f3b.calls.issue}`);
    record("13. …and the audit entry is still there exactly once",
      r3.outboundInvoiceId !== null && (await auditCount(r3.outboundInvoiceId)) === 1);

    // Two runs at once: the webhook's after() and the cron, racing.
    const a4 = await paidAttempt({ pageId: PAGE_ONCE, amount: "1180.00" });
    const beforeRace = await invoiceCount();
    const fRace = port();
    const raced = await Promise.all([issueDocumentForAttempt(a4, fRace.p), issueDocumentForAttempt(a4, fRace.p)]);
    const kinds = raced.map((o) => o.kind).sort();
    record("14. two runs at once: one issues, the other walks away, one document",
      kinds.join(",") === "issued,not_claimed" && (await invoiceCount()) === beforeRace + 1 && fRace.calls.issue === 1,
      `outcomes=${kinds.join(",")} new docs=${(await invoiceCount()) - beforeRace}`);

    // ── Blocked vs failed ───────────────────────────────────────────────
    const a5 = await paidAttempt({ pageId: PAGE_ONCE, amount: "1180.00" });
    const o5 = await issueDocumentForAttempt(a5, port({ issue: "locked" }).p);
    const r5 = await attempt(a5);
    record("15. the Tax Authority lock is `blocked` — the seller's to fix, never auto-retried",
      o5.kind === "blocked" && o5.code === r5.documentErrorCode &&
        r5.documentState === "blocked" && r5.documentNextRetryAt === null &&
        !(await attemptsDueForIssuance(100)).includes(a5),
      `state=${r5.documentState}`);
    const a5b = await paidAttempt({ pageId: PAGE_ONCE, amount: "1180.00" });
    await issueDocumentForAttempt(a5b, port({ issue: "shaam_rejected" }).p);
    record("16. a SHAAM refusal is `blocked` too", (await attempt(a5b)).documentState === "blocked");
    record("16a. each blocked payment carries the reason as a code the seller's page can translate",
      r5.documentErrorCode === "documents_locked" && (await attempt(a5b)).documentErrorCode === "shaam_refused",
      `${r5.documentErrorCode}, ${(await attempt(a5b)).documentErrorCode}`);

    const a6 = await paidAttempt({ pageId: PAGE_ONCE, amount: "1180.00" });
    await issueDocumentForAttempt(a6, port({ issue: "transient" }).p);
    const due6 = await attemptsDueForIssuance(100);
    record("17. a transient error is `failed`, and the cron waits out the backoff",
      (await attempt(a6)).documentState === "failed" && (await attempt(a6)).documentErrorCode === "transient" &&
        !due6.includes(a6));
    await db.update(paymentAttempts).set({ documentNextRetryAt: new Date(Date.now() - 1000) }).where(eq(paymentAttempts.id, a6));
    record("18. …then picks it up once the backoff has passed",
      (await attemptsDueForIssuance(100)).includes(a6));
    await db.update(paymentAttempts).set({ documentAttempts: 6 }).where(eq(paymentAttempts.id, a6));
    record("19. after six failures it stops retrying on its own and waits for a person",
      !(await attemptsDueForIssuance(100)).includes(a6));

    record("20. Retry puts a blocked payment back in line…",
      (await requeueAttempt(a5, ENTITY)) && (await attempt(a5)).documentState === "pending");
    record("21. …but only for its own business", !(await requeueAttempt(a5b, ENTITY_PATUR)));
    const o5r = await issueDocumentForAttempt(a5, port().p);
    record("22. once the seller fixed it, the retry issues", o5r.kind === "issued");

    // ── Delivery ────────────────────────────────────────────────────────
    const a7 = await paidAttempt({ pageId: PAGE_ONCE, amount: "1180.00" });
    const f7 = port({ send: "shaam_pending" });
    const o7 = await issueDocumentForAttempt(a7, f7.p);
    const r7 = await attempt(a7);
    record("23. waiting on a SHAAM allocation: the email is queued, not sent with an interim PDF",
      o7.kind === "issued" && o7.delivery === "queued" && f7.calls.queue === 1 && r7.documentState === "issued" &&
        r7.documentErrorCode === "delivery_queued",
      `delivery=${o7.kind === "issued" ? o7.delivery : "-"}`);
    const a8 = await paidAttempt({ pageId: PAGE_REUSE, amount: "500.00", payerEmail: null });
    const f8 = port();
    const o8 = await issueDocumentForAttempt(a8, f8.p);
    record("24. no email from the payer: still issued, nothing sent, the seller is told",
      o8.kind === "issued" && o8.delivery === "no_email" && f8.calls.send.length === 0 &&
        (await attempt(a8)).documentErrorCode === "delivery_no_email");
    const a9 = await paidAttempt({ pageId: PAGE_ONCE, amount: "1180.00" });
    const o9 = await issueDocumentForAttempt(a9, port({ send: "fail" }).p);
    record("25. a failed email never un-issues the document",
      o9.kind === "issued" && (await attempt(a9)).documentState === "issued");

    // The seller's own email text (outbound_email_templates), not the default.
    await db.insert(outboundEmailTemplates).values({
      userId: OWNER,
      locale: "he",
      subject: "קבלה {number} · {business}",
      body: "היי {customer}, תודה על התשלום.",
    });
    const a9b = await paidAttempt({ pageId: PAGE_ONCE, amount: "1180.00" });
    const f9b = port();
    await issueDocumentForAttempt(a9b, f9b.p);
    const n9b = (await invoice((await attempt(a9b)).outboundInvoiceId!)).formattedNumber;
    record("25b. the payer's email uses the seller's saved text, with the fields filled in",
      f9b.calls.send.length === 1 &&
        f9b.calls.send[0].subject.startsWith(`קבלה ${n9b} · `) &&
        !f9b.calls.send[0].subject.includes("{"),
      `subject="${f9b.calls.send[0]?.subject ?? "-"}"`);
    await db.delete(outboundEmailTemplates).where(eq(outboundEmailTemplates.userId, OWNER));

    // ── Customers from reusable links ───────────────────────────────────
    const a10 = await paidAttempt({ pageId: PAGE_REUSE, amount: "500.00", payerName: "דנה לוי", payerEmail: "dana@example.com" });
    await issueDocumentForAttempt(a10, port().p);
    const c10 = (await attempt(a10)).customerId;
    const a11 = await paidAttempt({ pageId: PAGE_REUSE, amount: "500.00", payerName: "דנה לוי", payerEmail: "DANA@example.com" });
    await issueDocumentForAttempt(a11, port().p);
    record("26. a reusable link's payer becomes a customer, and pays again as the same one",
      c10 !== null && (await attempt(a11)).customerId === c10,
      `same customer=${(await attempt(a11)).customerId === c10}`);
    const a12 = await paidAttempt({ pageId: PAGE_REUSE, amount: "500.00", payerName: "דנה לוי", payerEmail: "other@example.com" });
    await issueDocumentForAttempt(a12, port().p);
    const c12 = (await attempt(a12)).customerId;
    const [c12row] = c12 ? await db.select().from(customers).where(eq(customers.id, c12)) : [];
    record("27. a different person with the same name is NOT merged into the first",
      c12 !== null && c12 !== c10 && c12row?.email === "other@example.com",
      `name="${c12row?.name}"`);

    // ── Osek Patur, and VAT-off pages ───────────────────────────────────
    const a13 = await paidAttempt({ pageId: PAGE_PATUR, entity: ENTITY_PATUR, conn: CONN_PATUR, amount: "300.00" });
    const o13 = await issueDocumentForAttempt(a13, port().p);
    const d13 = (await attempt(a13)).outboundInvoiceId;
    const doc13 = d13 ? await invoice(d13) : undefined;
    record("28. an Osek Patur's payment produces a receipt (קבלה), never a tax invoice",
      o13.kind === "issued" && doc13?.documentType === "RECEIPT" && doc13.vatAmount === "0.00" && doc13.total === "300.00",
      `${doc13?.documentType} vat=${doc13?.vatAmount} total=${doc13?.total}`);
    const a14 = await paidAttempt({ pageId: PAGE_NOVAT, amount: "1000.00" });
    let confirmZeroVat: boolean | undefined;
    const f14 = port();
    const realIssue = f14.p.issue;
    f14.p.issue = async (caller, id, opts) => { confirmZeroVat = opts.confirmZeroVat; return realIssue(caller, id, opts); };
    await issueDocumentForAttempt(a14, f14.p);
    record("29. a page the seller set to 0% VAT confirms zero VAT when issuing",
      confirmZeroVat === true, `confirmZeroVat=${confirmZeroVat}`);

    // ── Only what is owed ───────────────────────────────────────────────
    const a15 = await paidAttempt({ pageId: PAGE_ONCE, amount: "1180.00", status: "amount_mismatch" });
    const a16 = await paidAttempt({ pageId: PAGE_ONCE, amount: "1180.00", status: "superseded" });
    const a17 = await paidAttempt({ pageId: PAGE_ONCE, amount: "1180.00", documentState: "skipped" });
    const os = await Promise.all([a15, a16, a17].map((a) => issueDocumentForAttempt(a, port().p)));
    record("30. mismatched, double-charged and auto-issue-off payments are never issued",
      os.every((o) => o.kind === "not_claimed"), os.map((o) => o.kind).join(","));

    const a18 = await paidAttempt({ pageId: PAGE_REUSE, amount: "500.00", providerReference: null });
    await issueDocumentForAttempt(a18, port().p);
    const d18 = (await attempt(a18)).outboundInvoiceId;
    const ref18 = d18 ? (await invoice(d18)).payments?.[0]?.reference : undefined;
    record("31. no provider reference: the transaction id stands in, so the line is never blank",
      Boolean(ref18?.includes("TXN-I")), `reference=${ref18}`);

    // ── Abandoned checkouts ─────────────────────────────────────────────
    const [stale] = await db.insert(paymentAttempts).values({
      paymentPageId: PAGE_REUSE, businessEntityId: ENTITY, connectionId: CONN, status: "redirected",
      expectedAmount: "500.00", expectedCurrency: "ILS", checkoutExpiresAt: new Date(Date.now() - 2 * 3600_000),
    }).returning({ id: paymentAttempts.id });
    const [fresh] = await db.insert(paymentAttempts).values({
      paymentPageId: PAGE_REUSE, businessEntityId: ENTITY, connectionId: CONN, status: "redirected",
      expectedAmount: "500.00", expectedCurrency: "ILS", checkoutExpiresAt: new Date(Date.now() + 5 * 60_000),
    }).returning({ id: paymentAttempts.id });
    await expireAbandonedCheckouts();
    record("32. an abandoned checkout expires; one still in progress does not",
      (await attempt(stale.id)).status === "expired" && (await attempt(fresh.id)).status === "redirected");
  } finally {
    await cleanup();
  }

  const passed = results.filter((r) => r.ok).length;
  console.log(`\n[verify-payment-issuance] ${passed}/${results.length} passed`);
  process.exit(passed === results.length ? 0 : 1);
}

void main();

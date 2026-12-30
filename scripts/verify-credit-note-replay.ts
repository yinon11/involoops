/**
 * Integration test. Use a disposable, migrated local database with a dev
 * signing key. Fixtures are retained because issued documents are immutable.
 * node --require ./scripts/stub-server-only.cjs --import tsx scripts/verify-credit-note-replay.ts
 */
import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { db, postgresClient } from "@/db";
import {
  users, businessEntities, businessEntityMembers, outboundInvoices,
} from "@/db/schema";
import { ROLE_PRESETS } from "@/lib/rbac/permissions";

const date = new Date().toISOString().slice(0, 10);
let failArchive = false;
let submissions = 0;

// Install process-local fakes before loading the route via tsx.
function stub(path: string, exports: object) {
  const id = require.resolve(path);
  require.cache[id] = { id, filename: id, loaded: true, exports } as NodeModule;
}

async function main() {
  assert(["127.0.0.1", "localhost"].includes(new URL(process.env.DATABASE_URL!).hostname));
  assert.match(process.env.SIGNING_KEY_ID!, /dev/);
  process.env.SIGNING_ENVIRONMENT = "sandbox";
  stub("@/lib/api/authenticate", {
    requireApiKey: async (req: Request) => ({
      user: { id: req.headers.get("x-test-user") },
      apiKey: { id: req.headers.get("x-test-session") }, rateLimit: {},
    }),
  });
  stub("@/lib/pdf/generate-pdf", { generateInvoicePdf: async () => Buffer.from("TEST") });
  stub("@/lib/archive/store", { archiveDocument: async () => {
    if (failArchive) throw new Error("test archive failure");
  } });
  stub("@/lib/storage", { uploadFile: async () => {} });
  stub("@/lib/outbound/finalize-pdf", { ensureCustomerCopyPdf: async () => {} });
  stub("@/lib/shaam/submit", { submitDocumentToShaam: async () => {
    submissions++;
    return { shaamStatus: "NOT_REQUIRED" };
  } });
  stub("@/lib/outbound/income-mirror", { mirrorIssuedIncomeForUser: async () => {} });
  stub("@/lib/webhooks/emit", { emitEvent: async () => {} });
  const { POST } = await import("@/app/api/v1/outbound-invoices/[id]/credit-note/route");

  const { signDocument } = await import("@/lib/signing/sign");

  async function seedBusiness() {
    const userId = randomUUID();
    const businessEntityId = randomUUID();
    const original = randomUUID();
    const other = randomUUID();
    await db.insert(users).values({ id: userId, email: userId + "@example.invalid" });
    await db.insert(businessEntities).values({
      id: businessEntityId, ownerUserId: userId, legalName: "TEST ONLY",
      entityType: "OSEK_MURSHE", osekMurshe: String(randomInt(900000000, 999999999)),
      address: { street: "Test", city: "Test" },
    });
    await db.insert(businessEntityMembers).values({
      userId, businessEntityId, role: "OWNER", permissions: ROLE_PRESETS.OWNER,
    });
    for (const [index, id] of [original, other].entries()) {
      const number = "TEST-" + (index + 1);
      await db.insert(outboundInvoices).values({
        id, userId, businessEntityId, invoiceDate: date, printedDate: date,
        taxYear: Number(date.slice(0, 4)), sequenceNumber: index + 1,
        formattedNumber: number, invoiceNumber: number, status: "draft",
        subtotal: "100.00", total: "100.00", netOfCreditsAmount: "100.00",
        sandboxDocument: true,
      });
      await signDocument({ invoiceId: id, actorUserId: userId });
    }
    return { userId, businessEntityId, original, other };
  }

  const { userId, businessEntityId, original, other } = await seedBusiness();
  async function credit(key: string, {
    amount = "25.00", session = randomUUID(), status = 201, id = original, actor = userId,
  }: { amount?: string; session?: string; status?: number | number[]; id?: string; actor?: string } = {}) {
    const url = "http://localhost/api/v1/outbound-invoices/" + id + "/credit-note";
    const req = new NextRequest(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "idempotency-key": key,
        "x-test-session": session,
        "x-test-user": actor,
      },
      body: JSON.stringify({ reason: "TEST partial refund", amount }),
    });
    const res = await POST(req, { params: Promise.resolve({ id }) });
    const body = await res.json();
    const allowed = Array.isArray(status) ? status : [status];
    assert(allowed.includes(res.status), JSON.stringify(body));
    return { body, status: res.status, replay: res.headers.get("idempotent-replay") };
  }

  const session = randomUUID();
  const first = await credit("refund-1", { session });
  assert.equal(first.replay, null);
  const cached = await credit("refund-1", { session });
  assert.deepEqual(cached.body, first.body);
  assert.equal(cached.replay, "true");
  // Simulate loss of the post-commit response cache.
  await postgresClient`delete from api_idempotency_keys where api_key_id = ${session}`;
  const retry = await credit("refund-1");
  console.log("Across sessions:", first.body.formatted_number, retry.body.formatted_number);
  assert.equal(retry.body.id, first.body.id);
  assert.equal(retry.replay, "true");
  assert.equal(retry.body.signed_at, first.body.signed_at);
  assert.equal((await credit("refund-1", { session })).body.id, first.body.id);
  const [partial] = await postgresClient`
    select net_of_credits_amount from outbound_invoices where id = ${original}`;
  assert.equal(partial.net_of_credits_amount, "75.00");
  await credit("refund-1", { amount: "26.00", status: 409 });
  await credit("refund-1", { id: other, status: 409 });
  await credit("too-much", { amount: "75.01", status: 422 });

  // Identical amounts and reasons with a fresh key are independent refunds.
  const pair = await Promise.all([credit("refund-2"), credit("refund-2")]);
  assert.notEqual(pair[0].body.id, first.body.id);
  assert.equal(pair[0].body.id, pair[1].body.id);
  assert.equal(pair.filter((r) => r.replay === "true").length, 1);
  assert.equal(submissions, 2);

  failArchive = true;
  const failed = await credit("refund-3", { session, status: 422 });
  assert.match(failed.body.detail, /test archive failure/);
  failArchive = false;
  const [balance] = await postgresClient`
    select net_of_credits_amount from outbound_invoices where id = ${original}`;
  assert.equal(balance.net_of_credits_amount, "50.00");
  const third = await credit("refund-3", { session });
  assert.equal(third.body.sequence_number, 3);
  const [last, concurrent] = await Promise.all([
    credit("refund-4", { session }),
    credit("refund-4", { session }),
  ]);
  assert.equal(last.body.id, concurrent.body.id);
  assert.equal((await credit("refund-4")).body.id, last.body.id);
  assert.equal((await credit("refund-1")).body.id, first.body.id);
  assert.equal(submissions, 4);

  const [row] = await postgresClient`
    select status, net_of_credits_amount from outbound_invoices where id = ${original}`;
  assert.equal(row.status, "voided");
  assert.equal(row.net_of_credits_amount, "0.00");
  const notes = await postgresClient`
    select i.sequence_number::int as n, l.amount, s.id as signature
    from outbound_invoices i
    left join document_links l on l.from_document_id = i.id and l.to_document_id = ${original}
    left join document_signatures s on s.document_id = i.id
    where i.references_document_id = ${original} order by i.sequence_number`;
  assert.deepEqual(notes.map((r) => r.n), [1, 2, 3, 4]);
  assert(notes.every((r) => r.amount === "25.00" && r.signature));
  const events = await postgresClient`
    select event_type from document_audit_log where document_id = ${original}`;
  assert.equal(events.filter((r) => r.event_type === "CREDIT_NOTE_ISSUED").length, 4);
  assert.equal(events.filter((r) => r.event_type === "VOIDED").length, 1);
  const [untouched] = await postgresClient`
    select net_of_credits_amount from outbound_invoices where id = ${other}`;
  assert.equal(untouched.net_of_credits_amount, "100.00");
  // The same key belongs to a separate operation in another business.
  const second = await seedBusiness();
  const owner = { actor: second.userId, id: second.original };
  const independent = await credit("refund-1", owner);
  assert.equal(independent.replay, null);
  assert.equal(independent.body.sequence_number, 1);
  assert.notEqual(independent.body.id, first.body.id);
  assert.equal(independent.body.references_document_id, second.original);
  assert.equal((await credit("refund-1", owner)).body.id, independent.body.id);
  assert.equal((await credit("refund-1")).body.id, first.body.id);
  for (const [actor, id] of [[userId, second.original], [second.userId, original]]) {
    const denied = await credit("refund-1", { actor, id, status: 422 });
    assert.equal(denied.body.detail, "cross_tenant");
    assert.equal(denied.replay, null);
    assert.equal(denied.body.id, undefined);
    assert(!JSON.stringify(denied.body).includes(first.body.id));
    assert(!JSON.stringify(denied.body).includes(independent.body.id));
  }
  console.log("Business isolation: independent credits, scoped replays and foreign requests rejected");

  // Different originals have different row locks. The unique index must
  // arbitrate this race without consuming a number for the losing request.
  const ids = [second.original, second.other];
  const race = await Promise.all(ids.map((id) =>
    credit("same-intent", { ...owner, id, status: [201, 409] }),
  ));
  assert.deepEqual(race.map((r) => r.status).sort(), [201, 409]);
  const winner = race.findIndex((r) => r.status === 201);
  assert.equal(race[winner].body.sequence_number, 2);
  assert.equal(race[winner].body.references_document_id, ids[winner]);
  const next = await credit("next-intent", { ...owner, id: ids[1 - winner] });
  assert.equal(next.body.sequence_number, 3);
  const balances = await postgresClient`
    select id, net_of_credits_amount from outbound_invoices
    where business_entity_id = ${second.businessEntityId} and document_type = 'TAX_INVOICE'`;
  assert.deepEqual(Object.fromEntries(balances.map((r) => [r.id, r.net_of_credits_amount])), {
    [second.original]: "50.00",
    [second.other]: "75.00",
  });
  // Check ownership of both ends of every credit link, including the replayed ones.
  const links = await postgresClient`
    select l.business_entity_id as owner, c.business_entity_id as child, p.business_entity_id as parent
    from document_links l
    join outbound_invoices c on c.id = l.from_document_id
    join outbound_invoices p on p.id = l.to_document_id
    where l.business_entity_id in (${businessEntityId}, ${second.businessEntityId})`;
  assert(links.every((r) => r.owner === r.child && r.owner === r.parent));
  assert.equal(links.filter((r) => r.owner === businessEntityId).length, 4);
  assert.equal(links.filter((r) => r.owner === second.businessEntityId).length, 3);
  assert.equal(submissions, 7);
  console.log("Cross-invoice race: 201/409, next sequence 3, balances 50.00 and 75.00");
  console.log("[verify-credit-note-replay] passed");
}

main().catch((err) => { console.error(err); process.exitCode = 1; })
  .finally(() => postgresClient.end());

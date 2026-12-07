/**
 * Verification harness for bulk customer import
 * (`src/lib/customers/import/job.ts`, `src/lib/customers/service.ts`,
 * `src/lib/customers/bulk-api.ts`).
 *
 * Run: `DATABASE_URL=... NODE_OPTIONS="--require ./scripts/stub-server-only.cjs" npx tsx scripts/verify-customer-import.ts`
 *
 * Needs a real database: dedupe, update-without-blanking, tenant isolation
 * and the job's resume / lease all come down to what lands in rows. Object
 * storage is an in-memory map (the job takes it as a dependency), so no
 * MinIO is needed.
 *
 * Covers acceptance criteria 1, 4, 7, 9, 10, 11, 13, 14 and 15 end to end.
 * The parser / mapping / checksum criteria are unit tests:
 * `npm run test:customer-import`.
 *
 * Writes only its own fixture users (ids prefixed `9c9c0000-`) and removes
 * them (and, by cascade, their customers and jobs) afterwards. Do not point
 * it at production.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { and, eq, inArray } from "drizzle-orm";
import { db, postgresClient } from "@/db";
import { customerImportJobs, customers, users } from "@/db/schema";
import { customerBulkSchema } from "@/lib/api/schemas";
import { runCustomerBulk } from "@/lib/customers/bulk-api";
import {
  commitImport,
  createImportDraft,
  deleteImportsForUser,
  MAX_OPEN_DRAFTS,
  failedRowsFile,
  getJobForUser,
  purgeExpiredImports,
  runImportJob,
  setImportStorageForTests,
  validateImport,
} from "@/lib/customers/import/job";
import { suggestMapping } from "@/lib/customers/import/fields";
import { parseImportFile, setParseLimitsForTests } from "@/lib/customers/import/parse-in-worker";
import { ImportFileError } from "@/lib/customers/import/read-file";
import { largeCsv } from "@/lib/customers/import/test-fixtures";

const P = "9c9c0000-0000-0000-0000-0000000000";
const USER_A = `${P}0a`;
const USER_B = `${P}0b`;
const FIX = join(process.cwd(), "src/lib/customers/import/__fixtures__");

const store = new Map<string, Buffer>();
/** Keys whose delete fails, to exercise the purge's retry. */
const failDeletes = new Set<string>();
setImportStorageForTests({
  async uploadFile(buf, key) {
    store.set(key, Buffer.from(buf));
    return key;
  },
  async downloadFile(key) {
    const b = store.get(key);
    if (!b) throw new Error(`missing ${key}`);
    return b;
  },
  async deleteFile(key) {
    if (failDeletes.has(key)) throw new Error("simulated S3 failure");
    store.delete(key);
  },
});

let failures = 0;
async function check(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (err) {
    failures++;
    console.error(`FAIL ${name}\n     ${(err as Error).message}`);
  }
}

async function importFile(
  userId: string,
  name: string,
  bytes: Uint8Array,
  mode: "skip" | "update" = "skip",
) {
  const cols = await createImportDraft(userId, name, bytes, "he");
  const mapping = suggestMapping(cols.headers);
  const preview = await validateImport(userId, cols.importId, {
    sheet: null,
    hasHeader: true,
    mapping,
    locale: "he",
  });
  await commitImport(userId, cols.importId, mode);
  await runImportJob(cols.importId);
  return { job: await getJobForUser(userId, cols.importId), preview };
}

const fixture = (n: string) => new Uint8Array(readFileSync(join(FIX, n)));
const countFor = async (userId: string) =>
  (await db.select({ id: customers.id }).from(customers).where(eq(customers.userId, userId))).length;

async function cleanup() {
  await db.delete(users).where(inArray(users.id, [USER_A, USER_B]));
}

async function main() {
  await cleanup();
  await db.insert(users).values([
    { id: USER_A, email: "verify-import-a@example.invalid" },
    { id: USER_B, email: "verify-import-b@example.invalid" },
  ]);

  await check("worker: parsing runs in a worker; over memory or time it is killed, not the app", async () => {
    // ~4.6 MB: 5,000 customers with long notes, just under the upload limit.
    const big = new TextEncoder().encode(
      "name,notes\n" + Array.from({ length: 5000 }, (_, i) => `Customer ${i},${"n".repeat(900)}`).join("\n"),
    );
    const ok = await parseImportFile("csv", big, null);
    assert.equal(ok.rows.length, 5001);
    const isTooComplex = (e: unknown) => e instanceof ImportFileError && e.code === "too_complex";
    try {
      setParseLimitsForTests({ heapMb: 16 });
      await assert.rejects(parseImportFile("csv", big, null), isTooComplex);
      setParseLimitsForTests({ timeoutMs: 1 });
      await assert.rejects(parseImportFile("csv", big, null), isTooComplex);
    } finally {
      setParseLimitsForTests(null);
    }
    // Parser errors still come back as their own codes, and the caller's bytes are intact.
    const zipAsCsv = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2]);
    await assert.rejects(
      parseImportFile("xlsx", zipAsCsv, null),
      (e: unknown) => e instanceof ImportFileError && e.code === "invalid_file",
    );
    assert.equal(zipAsCsv[0], 0x50);
    // Concurrency: more parses than slots all finish.
    const all = await Promise.all(Array.from({ length: 5 }, () => parseImportFile("csv", big, null)));
    assert.ok(all.every((r) => r.rows.length === 5001));
  });

  await check("1: template with 3 valid rows creates exactly 3 customers", async () => {
    const { job } = await importFile(USER_A, "template_valid.xlsx", fixture("template_valid.xlsx"));
    assert.equal(job.status, "done");
    assert.equal(job.createdCount, 3);
    assert.equal(await countFor(USER_A), 3);
  });

  await check("4: tax ID and zip keep leading zeros", async () => {
    const rows = await db.select().from(customers).where(eq(customers.userId, USER_A));
    const first = rows.find((r) => r.name === "לקוח ראשון")!;
    assert.equal(first.taxId, "000000018");
    assert.match(first.address ?? "", /6100000/);
    const csv = Buffer.from("שם,ח.פ,מיקוד\r\nאפסים,012345678,0123456\r\n", "utf8");
    const { job } = await importFile(USER_A, "zeros.csv", csv);
    assert.equal(job.createdCount, 1);
    const [z] = await db.select().from(customers).where(and(eq(customers.userId, USER_A), eq(customers.name, "אפסים")));
    assert.equal(z.taxId, "012345678");
    assert.equal(z.address, "0123456");
  });

  await check("9: re-importing the same file in Skip mode creates 0 customers", async () => {
    const before = await countFor(USER_A);
    const { job, preview } = await importFile(USER_A, "template_valid.xlsx", fixture("template_valid.xlsx"));
    assert.equal(preview.counts.duplicates, 3);
    assert.equal(job.createdCount, 0);
    assert.equal(job.skippedCount, 3);
    assert.equal(await countFor(USER_A), before);
  });

  await check("10: Update mode updates matches and doesn't blank empty cells", async () => {
    const [orig] = await db.select().from(customers).where(and(eq(customers.userId, USER_A), eq(customers.name, "לקוח ראשון")));
    assert.ok(orig.phone);
    // Same tax ID, new email, empty phone / address.
    const csv = Buffer.from("שם,ח.פ,מייל,טלפון,כתובת\r\nלקוח ראשון,000-000-018,new@example.com,,\r\n", "utf8");
    const { job } = await importFile(USER_A, "update.csv", csv, "update");
    assert.equal(job.updatedCount, 1);
    assert.equal(job.createdCount, 0);
    const [after] = await db.select().from(customers).where(eq(customers.id, orig.id));
    assert.equal(after.email, "new@example.com");
    assert.equal(after.phone, orig.phone);
    assert.equal(after.address, orig.address);
  });

  await check("13: user A's import never matches or modifies user B's customers", async () => {
    await db.insert(customers).values({ userId: USER_B, name: "לקוח ראשון", taxId: "000000018", email: "b@example.com" });
    const csv = Buffer.from("שם,ח.פ,מייל\r\nלקוח ראשון,000000018,changed@example.com\r\n", "utf8");
    await importFile(USER_A, "tenant.csv", csv, "update");
    const [b] = await db.select().from(customers).where(eq(customers.userId, USER_B));
    assert.equal(b.email, "b@example.com");
    // And B importing the same file creates B's own row, not a match on A.
    const { job } = await importFile(USER_B, "tenant.csv", Buffer.from("שם,ח.פ\r\nחדש של B,516004322\r\n", "utf8"));
    assert.equal(job.createdCount, 1);
    let foreign: unknown = null;
    try {
      await getJobForUser(USER_A, job.id);
    } catch (err) {
      foreign = err;
    }
    assert.ok(foreign, "A must not read B's job");
  });

  await check("7 + 14: failed rows file has a reason and escapes formulas", async () => {
    const { job } = await importFile(USER_A, "csv_injection.csv", fixture("csv_injection.csv"));
    assert.equal(job.failedCount, 1);
    assert.equal(job.createdCount, 1);
    const { body } = await failedRowsFile(USER_A, job.id);
    const text = body.toString("utf8");
    assert.ok(text.startsWith("﻿"));
    assert.ok(text.includes("'=HYPERLINK"), text);
    assert.ok(text.includes("חסר שם לקוח"), text);
    assert.equal(job.failedRows, null, "collected rows are cleared once the file is written");
  });

  await check("mixed errors: counts by outcome", async () => {
    const { job } = await importFile(USER_A, "mixed_errors.csv", fixture("mixed_errors.csv"));
    // 9 non-blank rows: 2 errors, 3 in-file duplicates, and 4 left — of
    // which "Dup By Tax A" (tax ID 000000018) matches the customer the
    // template import created earlier, so it is skipped, not created.
    assert.equal(job.totalRows, 9);
    assert.equal(job.failedCount, 2);
    assert.equal(job.skippedCount, 4);
    assert.equal(job.createdCount, 3);
    const [bad] = await db.select().from(customers).where(and(eq(customers.userId, USER_A), eq(customers.name, "Bad Email")));
    assert.equal(bad.email, null);
  });

  await check("concurrent workers: the lease lets one process the job", async () => {
    const csv = Buffer.from("name\r\nRace One\r\nRace Two\r\n", "utf8");
    const cols = await createImportDraft(USER_A, "race.csv", csv, "en");
    await validateImport(USER_A, cols.importId, { sheet: null, hasHeader: true, mapping: ["name"], locale: "en" });
    await commitImport(USER_A, cols.importId, "skip");
    await Promise.all([runImportJob(cols.importId), runImportJob(cols.importId), runImportJob(cols.importId)]);
    const job = await getJobForUser(USER_A, cols.importId);
    assert.equal(job.status, "done");
    assert.equal(job.createdCount, 2);
    assert.equal(job.processedRows, 2);
  });

  await check("resume: a crashed run continues from processed_rows", async () => {
    const cols = await createImportDraft(USER_B, "resume.csv", largeCsv(250), "he");
    await validateImport(USER_B, cols.importId, { sheet: null, hasHeader: true, mapping: suggestMapping(cols.headers), locale: "he" });
    await commitImport(USER_B, cols.importId, "skip");
    // Pretend a worker committed the first 100 rows' batch and died.
    await runImportJob(cols.importId);
    const before = await countFor(USER_B);
    await db
      .update(customerImportJobs)
      .set({ status: "running", processedRows: 100, lockedUntil: new Date(Date.now() - 1000), createdCount: 100 })
      .where(eq(customerImportJobs.id, cols.importId));
    await runImportJob(cols.importId);
    const job = await getJobForUser(USER_B, cols.importId);
    assert.equal(job.status, "done");
    assert.equal(job.processedRows, 250);
    // Rows 101..250 were matched as existing on resume, not created twice.
    assert.equal(await countFor(USER_B), before);
    assert.equal(job.skippedCount, 150);
  });

  await check("11: 5,000 rows import in under 2 minutes", async () => {
    const t0 = Date.now();
    const { job } = await importFile(USER_B, "large_5000.csv", largeCsv(5000));
    const ms = Date.now() - t0;
    assert.equal(job.status, "done");
    assert.equal(job.processedRows, 5000);
    assert.ok(ms < 120_000, `${ms} ms`);
    console.log(`     (${ms} ms)`);
  });

  await check("15: bulk API — 500 items get per-item results, 501 rejected", async () => {
    const items = Array.from({ length: 500 }, (_, i) => ({ name: `Bulk ${i}`, email: `bulk${i}@example.com` }));
    items[3] = { name: "Bad", email: "nope" } as never;
    items[4] = { name: "Bulk 0" } as never; // same name as item 0
    const res = await runCustomerBulk(USER_A, items, "skip");
    assert.equal(res.data.length, 500);
    assert.equal(res.data[0].status, "created");
    assert.equal(res.data[3].status, "failed");
    assert.equal(res.data[4].status, "skipped");
    assert.deepEqual(res.summary, { created: 498, updated: 0, skipped: 1, failed: 1 });
    const again = await runCustomerBulk(USER_A, items.slice(0, 3), "skip");
    assert.deepEqual(again.summary, { created: 0, updated: 0, skipped: 3, failed: 0 });
    const upd = await runCustomerBulk(USER_A, [{ email: "bulk1@example.com", name: "Bulk 1", phone: "050" }], "update");
    assert.equal(upd.data[0].status, "updated");
    assert.ok(!customerBulkSchema.safeParse({ customers: Array.from({ length: 501 }, () => ({ name: "x" })) }).success);
    assert.ok(customerBulkSchema.safeParse({ customers: items }).success);
  });

  await check("retention: imports older than 7 days are purged with their files", async () => {
    const [j] = await db.select().from(customerImportJobs).where(eq(customerImportJobs.userId, USER_A)).limit(1);
    await db
      .update(customerImportJobs)
      .set({ createdAt: new Date(Date.now() - 8 * 86_400_000) })
      .where(eq(customerImportJobs.id, j.id));
    const purged = await purgeExpiredImports();
    assert.ok(purged >= 1);
    assert.ok(!store.has(j.fileKey!));
    const left = await db.select().from(customerImportJobs).where(eq(customerImportJobs.id, j.id));
    assert.equal(left.length, 0);
  });

  const jobsOf = (userId: string) =>
    db.select().from(customerImportJobs).where(eq(customerImportJobs.userId, userId));

  await check(`drafts: an account keeps at most ${MAX_OPEN_DRAFTS} uncommitted uploads`, async () => {
    const bytes = fixture("template_valid.xlsx");
    const ids: string[] = [];
    for (let i = 0; i < MAX_OPEN_DRAFTS + 2; i++) {
      ids.push((await createImportDraft(USER_B, `d${i}.xlsx`, bytes, "he")).importId);
    }
    const drafts = (await jobsOf(USER_B)).filter((j) => j.status === "draft");
    assert.equal(drafts.length, MAX_OPEN_DRAFTS);
    assert.deepEqual(new Set(drafts.map((d) => d.id)), new Set(ids.slice(-MAX_OPEN_DRAFTS)));
    for (const k of [...store.keys()]) {
      if (ids.slice(0, 2).some((id) => k.includes(id))) assert.fail(`dropped draft's file kept: ${k}`);
    }
  });

  await check("drafts: uncommitted uploads expire after a day, committed imports don't", async () => {
    const [draft] = (await jobsOf(USER_B)).filter((j) => j.status === "draft");
    const [done] = (await jobsOf(USER_A)).filter((j) => j.status === "done");
    const dayAgo = new Date(Date.now() - 25 * 3_600_000);
    await db
      .update(customerImportJobs)
      .set({ createdAt: dayAgo })
      .where(inArray(customerImportJobs.id, [draft.id, done.id]));
    await purgeExpiredImports();
    const left = new Set((await db.select({ id: customerImportJobs.id }).from(customerImportJobs)).map((r) => r.id));
    assert.ok(!left.has(draft.id), "expired draft purged");
    assert.ok(left.has(done.id), "committed import kept until 7 days");
    assert.ok(!store.has(draft.fileKey!));
  });

  await check("purge: a failed file delete keeps the row so the next run retries", async () => {
    const [j] = (await jobsOf(USER_B)).filter((r) => r.status === "draft");
    await db
      .update(customerImportJobs)
      .set({ createdAt: new Date(Date.now() - 8 * 86_400_000) })
      .where(eq(customerImportJobs.id, j.id));
    failDeletes.add(j.fileKey!);
    await purgeExpiredImports();
    assert.equal((await db.select().from(customerImportJobs).where(eq(customerImportJobs.id, j.id))).length, 1);
    failDeletes.clear();
    await purgeExpiredImports();
    assert.equal((await db.select().from(customerImportJobs).where(eq(customerImportJobs.id, j.id))).length, 0);
    assert.ok(!store.has(j.fileKey!));
  });

  await check("commit: one active import per account; another account isn't blocked", async () => {
    const bytes = fixture("template_valid.xlsx");
    const prep = async (userId: string) => {
      const cols = await createImportDraft(userId, "t.xlsx", bytes, "he");
      await validateImport(userId, cols.importId, {
        sheet: null,
        hasHeader: true,
        mapping: suggestMapping(cols.headers),
        locale: "he",
      });
      return cols.importId;
    };
    const first = await prep(USER_B);
    const second = await prep(USER_B);
    const other = await prep(USER_A);
    // Two commits at once from the same account: exactly one wins.
    const both = await Promise.allSettled([commitImport(USER_B, first, "skip"), commitImport(USER_B, second, "skip")]);
    const rejected = both.filter((r) => r.status === "rejected");
    assert.equal(rejected.length, 1);
    assert.equal((rejected[0] as PromiseRejectedResult).reason.code, "import_in_progress");
    await commitImport(USER_A, other, "skip"); // a different account is unaffected
    for (const id of [first, second, other]) await runImportJob(id);
  });

  await check("account deletion: deleteImportsForUser removes that account's jobs and files only", async () => {
    const a = await jobsOf(USER_A);
    const b = await jobsOf(USER_B);
    assert.ok(a.length > 0 && b.length > 0);
    assert.equal(await deleteImportsForUser(USER_B), true);
    assert.equal((await jobsOf(USER_B)).length, 0);
    for (const j of b) for (const k of [j.fileKey, j.failedRowsKey]) if (k) assert.ok(!store.has(k));
    assert.equal((await jobsOf(USER_A)).length, a.length);
  });

  await cleanup();
}

main()
  .catch((err) => {
    failures++;
    console.error(err);
  })
  .finally(async () => {
    await postgresClient.end();
    if (failures) {
      console.error(`\n${failures} check(s) failed`);
      process.exit(1);
    }
    console.log("\ncustomer import: all checks passed");
  });

import "server-only";

/**
 * Server side of the bulk customer import: drafts, preview validation,
 * the commit, and the worker that writes the customers.
 *
 * Flow
 *   1. createImportDraft   — file → S3, parse once to check limits, row in
 *                            `customer_import_jobs` (status draft).
 *   2. describeColumns     — headers, suggested mapping, a sample (per sheet /
 *                            header toggle).
 *   3. validateImport      — mapping + options → counts and per-row results.
 *   4. commitImport        — draft → pending; the route starts the worker in
 *                            `after()`, /api/cron/customer-imports is the
 *                            safety net.
 *   5. runImportJob        — lease, then batches of 100 through
 *                            `bulkUpsertCustomers` (the same path as the API),
 *                            each batch committed with its progress counters.
 *
 * PII: nothing here logs names, emails or tax IDs — only job ids and codes.
 */

import { and, eq, lt, or, sql, inArray } from "drizzle-orm";
import { db } from "@/db";
import { customerImportJobs, customers, type CustomerImportJobRow } from "@/db/schema";
import * as s3 from "@/lib/storage";
import { bulkUpsertCustomers, type DuplicateMode } from "../service";
import { checkMapping, isImportField, suggestMapping, type ColumnMapping } from "./fields";
import { describeFailure, failedRowsCsv, type FailedRow } from "./failed-rows";
import {
  assertRowLimit,
  detectKind,
  ImportFileError,
  splitHeader,
  type ImportFileKind,
} from "./read-file";
import { parseImportFile } from "./parse-in-worker";
import { validateRows, type ImportLocale, type RowResult, type ValidationCounts } from "./validate";

export const IMPORT_BATCH_SIZE = 100;
export const IMPORT_RETENTION_DAYS = 7;
/**
 * Uploads that were never committed. Each preview stores the file, so cap
 * how many an account holds (older ones are dropped on the next upload)
 * and expire them after a day instead of the full retention window.
 */
export const MAX_OPEN_DRAFTS = 3;
export const DRAFT_RETENTION_HOURS = 24;
const LEASE_MS = 2 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const PREVIEW_ROWS = 20;
const FLAGGED_ROWS_CAP = 500;
const SAMPLE_ROWS = 5;

/**
 * Object storage used for the source and failed-rows files. S3 in the app;
 * `scripts/verify-customer-import.ts` swaps in an in-memory store so the
 * job can be exercised against a real database without MinIO.
 */
export interface ImportStorage {
  uploadFile(buf: Buffer, key: string, contentType: string): Promise<unknown>;
  downloadFile(key: string): Promise<Buffer>;
  deleteFile(key: string): Promise<void>;
}

let storage: ImportStorage = s3;

export function setImportStorageForTests(next: ImportStorage): void {
  storage = next;
}

export class ImportJobError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

function sourceKey(userId: string, jobId: string, kind: ImportFileKind): string {
  return `${userId}/customer-imports/${jobId}/source.${kind}`;
}

function failedKey(userId: string, jobId: string): string {
  return `${userId}/customer-imports/${jobId}/failed-rows.csv`;
}

const CONTENT_TYPES: Record<ImportFileKind, string> = {
  csv: "text/csv",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export function asLocale(v: unknown): ImportLocale {
  return v === "en" ? "en" : "he";
}

// ---------------------------------------------------------------------------
// Draft + columns

export interface ColumnsView {
  importId: string;
  fileName: string;
  sheetNames: string[];
  sheet: string;
  hasHeader: boolean;
  headers: string[];
  suggestedMapping: ColumnMapping;
  sample: string[][];
  rowCount: number;
}

async function readAndSplit(
  kind: ImportFileKind,
  bytes: Uint8Array,
  sheet: string | null,
  hasHeader: boolean,
) {
  // In a worker thread with a heap cap and a timeout (parse-in-worker.ts).
  const read = await parseImportFile(kind, bytes, sheet);
  const split = splitHeader(read.rows, hasHeader);
  const rowCount = assertRowLimit(split.data);
  if (rowCount === 0) throw new ImportFileError("empty");
  return { read, split, rowCount };
}

export async function createImportDraft(
  userId: string,
  fileName: string,
  bytes: Uint8Array,
  locale: ImportLocale,
): Promise<ColumnsView> {
  const kind = detectKind(fileName, bytes);
  const { read, split, rowCount } = await readAndSplit(kind, bytes, null, true);

  // Keep at most MAX_OPEN_DRAFTS (counting the one about to be created).
  const stale = await db
    .select({
      id: customerImportJobs.id,
      fileKey: customerImportJobs.fileKey,
      failedRowsKey: customerImportJobs.failedRowsKey,
    })
    .from(customerImportJobs)
    .where(and(eq(customerImportJobs.userId, userId), eq(customerImportJobs.status, "draft")))
    .orderBy(sql`${customerImportJobs.createdAt} desc`)
    .offset(MAX_OPEN_DRAFTS - 1);
  await deleteJobs(stale);

  const [job] = await db
    .insert(customerImportJobs)
    .values({
      userId,
      fileName: fileName.slice(0, 512),
      fileKind: kind,
      sizeBytes: bytes.length,
      sheetName: kind === "xlsx" ? read.sheet : null,
      hasHeader: true,
      locale,
      totalRows: rowCount,
    })
    .returning();
  const key = sourceKey(userId, job.id, kind);
  await storage.uploadFile(Buffer.from(bytes), key, CONTENT_TYPES[kind]);
  await db.update(customerImportJobs).set({ fileKey: key }).where(eq(customerImportJobs.id, job.id));

  return toColumnsView(job.id, fileName, read.sheetNames, read.sheet, true, split, rowCount);
}

function toColumnsView(
  importId: string,
  fileName: string,
  sheetNames: string[],
  sheet: string,
  hasHeader: boolean,
  split: ReturnType<typeof splitHeader>,
  rowCount: number,
): ColumnsView {
  return {
    importId,
    fileName,
    sheetNames,
    sheet,
    hasHeader,
    headers: split.headers,
    suggestedMapping: hasHeader ? suggestMapping(split.headers) : split.headers.map(() => null),
    sample: split.data.filter((r) => r.some((c) => c.trim())).slice(0, SAMPLE_ROWS),
    rowCount,
  };
}

export async function getJobForUser(userId: string, id: string): Promise<CustomerImportJobRow> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ImportJobError("not_found", 404);
  const [job] = await db
    .select()
    .from(customerImportJobs)
    .where(and(eq(customerImportJobs.id, id), eq(customerImportJobs.userId, userId)))
    .limit(1);
  if (!job) throw new ImportJobError("not_found", 404);
  return job;
}

async function loadSource(job: CustomerImportJobRow): Promise<Uint8Array> {
  if (!job.fileKey) throw new ImportJobError("file_expired", 410);
  return new Uint8Array(await storage.downloadFile(job.fileKey));
}

export async function describeColumns(
  userId: string,
  id: string,
  opts: { sheet: string | null; hasHeader: boolean },
): Promise<ColumnsView> {
  const job = await getJobForUser(userId, id);
  if (job.status !== "draft") throw new ImportJobError("already_committed", 409);
  const bytes = await loadSource(job);
  const kind = job.fileKind as ImportFileKind;
  const sheet = kind === "xlsx" ? opts.sheet ?? job.sheetName : null;
  const { read, split, rowCount } = await readAndSplit(kind, bytes, sheet, opts.hasHeader);
  return toColumnsView(job.id, job.fileName, read.sheetNames, read.sheet, opts.hasHeader, split, rowCount);
}

// ---------------------------------------------------------------------------
// Validate (preview)

export interface PreviewRow {
  rowNumber: number;
  status: RowResult["status"];
  messages: RowResult["messages"];
  customer: RowResult["customer"];
}

export interface ValidationView {
  importId: string;
  counts: ValidationCounts;
  /** Duplicates of existing customers (the ones "Update existing" touches). */
  existingDuplicates: number;
  /** The first 20 rows as they will be imported. */
  preview: PreviewRow[];
  /** Rows with a warning, error or duplicate (first 500), for the filters. */
  flagged: PreviewRow[];
}

export function parseMapping(raw: unknown, columnCount: number): ColumnMapping {
  if (!Array.isArray(raw) || raw.length > 500) throw new ImportJobError("invalid_mapping");
  const mapping: ColumnMapping = Array.from({ length: columnCount }, (_, i) => {
    const v = raw[i];
    if (v === null || v === undefined || v === "") return null;
    if (!isImportField(v)) throw new ImportJobError("invalid_mapping");
    return v;
  });
  const problems = checkMapping(mapping);
  if (problems.length) throw new ImportJobError(problems[0].code);
  return mapping;
}

async function existingCustomers(userId: string) {
  return db
    .select({ id: customers.id, name: customers.name, email: customers.email, taxId: customers.taxId })
    .from(customers)
    .where(eq(customers.userId, userId));
}

function toPreview(r: RowResult): PreviewRow {
  return { rowNumber: r.rowNumber, status: r.status, messages: r.messages, customer: r.customer };
}

export async function validateImport(
  userId: string,
  id: string,
  opts: { sheet: string | null; hasHeader: boolean; mapping: unknown; locale: ImportLocale },
): Promise<ValidationView> {
  const job = await getJobForUser(userId, id);
  if (job.status !== "draft") throw new ImportJobError("already_committed", 409);
  const bytes = await loadSource(job);
  const kind = job.fileKind as ImportFileKind;
  const sheet = kind === "xlsx" ? opts.sheet ?? job.sheetName : null;
  const { read, split, rowCount } = await readAndSplit(kind, bytes, sheet, opts.hasHeader);
  const mapping = parseMapping(opts.mapping, split.columnCount);

  const { results, counts } = validateRows(
    split.data,
    mapping,
    { locale: opts.locale, firstRowNumber: split.firstRowNumber },
    await existingCustomers(userId),
  );

  await db
    .update(customerImportJobs)
    .set({
      sheetName: kind === "xlsx" ? read.sheet : null,
      hasHeader: opts.hasHeader,
      mapping,
      locale: opts.locale,
      totalRows: rowCount,
      updatedAt: new Date(),
    })
    .where(and(eq(customerImportJobs.id, job.id), eq(customerImportJobs.status, "draft")));

  return {
    importId: job.id,
    counts,
    existingDuplicates: results.filter((r) => r.existingId).length,
    preview: results.slice(0, PREVIEW_ROWS).map(toPreview),
    flagged: results.filter((r) => r.status !== "valid").slice(0, FLAGGED_ROWS_CAP).map(toPreview),
  };
}

// ---------------------------------------------------------------------------
// Commit + status

export async function commitImport(userId: string, id: string, mode: DuplicateMode): Promise<void> {
  const job = await getJobForUser(userId, id);
  if (!job.mapping) throw new ImportJobError("not_validated", 409);
  // One active import per account: a backlog of queued jobs from one
  // account would otherwise hold up everyone's (the worker and the cron
  // run them oldest first). The advisory lock serialises two commits from
  // the same account, so both can't pass the check.
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`customer-import:${userId}`}, 0))`);
    const [active] = await tx
      .select({ id: customerImportJobs.id })
      .from(customerImportJobs)
      .where(
        and(
          eq(customerImportJobs.userId, userId),
          inArray(customerImportJobs.status, ["pending", "running"]),
        ),
      )
      .limit(1);
    if (active) throw new ImportJobError("import_in_progress", 409);
    const rows = await tx
      .update(customerImportJobs)
      .set({ status: "pending", duplicateMode: mode, updatedAt: new Date() })
      .where(and(eq(customerImportJobs.id, job.id), eq(customerImportJobs.status, "draft")))
      .returning({ id: customerImportJobs.id });
    if (rows.length === 0) throw new ImportJobError("already_committed", 409);
  });
}

export interface StatusView {
  importId: string;
  status: string;
  fileName: string;
  totalRows: number;
  processedRows: number;
  created: number;
  updated: number;
  skipped: number;
  failed: number;
  hasFailedRows: boolean;
  errorCode: string | null;
  createdAt: string;
  finishedAt: string | null;
}

export function toStatusView(job: CustomerImportJobRow): StatusView {
  return {
    importId: job.id,
    status: job.status,
    fileName: job.fileName,
    totalRows: job.totalRows,
    processedRows: job.processedRows,
    created: job.createdCount,
    updated: job.updatedCount,
    skipped: job.skippedCount,
    failed: job.failedCount,
    hasFailedRows: !!job.failedRowsKey,
    errorCode: job.errorCode,
    createdAt: job.createdAt.toISOString(),
    finishedAt: job.finishedAt?.toISOString() ?? null,
  };
}

export async function failedRowsFile(userId: string, id: string): Promise<{ name: string; body: Buffer }> {
  const job = await getJobForUser(userId, id);
  if (!job.failedRowsKey) throw new ImportJobError("not_found", 404);
  const base = job.fileName.replace(/\.[^.]+$/, "") || "customers";
  return { name: `${base}-failed-rows.csv`, body: await storage.downloadFile(job.failedRowsKey) };
}

// ---------------------------------------------------------------------------
// Worker

/** Take the lease. Returns the job when this caller now owns it. */
async function claim(id: string): Promise<CustomerImportJobRow | null> {
  const [job] = await db
    .update(customerImportJobs)
    .set({
      status: "running",
      lockedUntil: sql`now() + ${`${LEASE_MS} milliseconds`}::interval`,
      attempts: sql`${customerImportJobs.attempts} + 1`,
      startedAt: sql`coalesce(${customerImportJobs.startedAt}, now())`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(customerImportJobs.id, id),
        or(
          eq(customerImportJobs.status, "pending"),
          and(
            eq(customerImportJobs.status, "running"),
            lt(customerImportJobs.lockedUntil, sql`now()`),
          ),
        ),
      ),
    )
    .returning();
  return job ?? null;
}

async function failJob(id: string, code: string) {
  await db
    .update(customerImportJobs)
    .set({
      status: "failed",
      errorCode: code,
      lockedUntil: null,
      // The partial failed-rows list holds every cell of those rows; a job
      // that won't finish never turns it into the file, so drop it now
      // rather than keep it for the full retention window.
      failedRows: null,
      finishedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(customerImportJobs.id, id));
}

/**
 * Process an import job to completion. Safe to call from several places at
 * once: only the caller that wins the lease does any work.
 */
export async function runImportJob(id: string): Promise<void> {
  const job = await claim(id);
  if (!job) return;
  if (job.attempts > MAX_ATTEMPTS) {
    await failJob(job.id, "too_many_attempts");
    return;
  }
  try {
    await processJob(job);
  } catch (err) {
    const code = err instanceof ImportFileError || err instanceof ImportJobError ? err.code : "internal";
    // Another worker took over after our lease lapsed; it owns the job now.
    if (code === "lease_lost") return;
    console.error("[customer-import] job failed", { jobId: job.id, code });
    // An unexpected error leaves the lease to expire, so the cron retries
    // (bounded by MAX_ATTEMPTS). A bad file won't get better: fail now.
    if (code !== "internal") await failJob(job.id, code);
  }
}

async function processJob(job: CustomerImportJobRow): Promise<void> {
  const bytes = await loadSource(job);
  const kind = job.fileKind as ImportFileKind;
  const { split } = await readAndSplit(kind, bytes, job.sheetName, job.hasHeader);
  const mapping = parseMapping(job.mapping, split.columnCount);
  const locale = asLocale(job.locale);
  const mode: DuplicateMode = job.duplicateMode === "update" ? "update" : "skip";

  // Existing-customer matching happens at write time in bulkUpsertCustomers
  // (authoritative, and current); validation here only needs to find
  // errors and in-file duplicates.
  const { results } = validateRows(split.data, mapping, { locale, firstRowNumber: split.firstRowNumber }, []);

  if (job.totalRows !== results.length) {
    await db
      .update(customerImportJobs)
      .set({ totalRows: results.length })
      .where(eq(customerImportJobs.id, job.id));
  }

  for (let start = job.processedRows; start < results.length; start += IMPORT_BATCH_SIZE) {
    const batch = results.slice(start, start + IMPORT_BATCH_SIZE);
    await db.transaction(async (tx) => {
      const actionable = batch.filter((r) => r.customer && !r.inFileDuplicate);
      const outcomes = await bulkUpsertCustomers(
        job.userId,
        actionable.map((r) => r.customer!),
        mode,
        tx,
      );
      const outcomeByRow = new Map(actionable.map((r, i) => [r.rowNumber, outcomes[i]]));

      let created = 0;
      let updated = 0;
      let skipped = 0;
      const failed: FailedRow[] = [];
      for (const r of batch) {
        if (!r.customer) {
          failed.push({ raw: r.raw, error: describeFailure(r.messages, locale) });
          continue;
        }
        if (r.inFileDuplicate) {
          skipped++;
          continue;
        }
        const o = outcomeByRow.get(r.rowNumber)!;
        if (o.status === "created") created++;
        else if (o.status === "updated") updated++;
        else if (o.status === "skipped") skipped++;
        else failed.push({ raw: r.raw, error: describeFailure([], locale, o.error) });
      }

      const advanced = await tx
        .update(customerImportJobs)
        .set({
          processedRows: start + batch.length,
          createdCount: sql`${customerImportJobs.createdCount} + ${created}`,
          updatedCount: sql`${customerImportJobs.updatedCount} + ${updated}`,
          skippedCount: sql`${customerImportJobs.skippedCount} + ${skipped}`,
          failedCount: sql`${customerImportJobs.failedCount} + ${failed.length}`,
          failedRows: failed.length
            ? sql`coalesce(${customerImportJobs.failedRows}, '[]'::jsonb) || ${JSON.stringify(failed)}::jsonb`
            : undefined,
          lockedUntil: sql`now() + ${`${LEASE_MS} milliseconds`}::interval`,
          updatedAt: new Date(),
        })
        // Still ours, and still at the offset we read: otherwise another
        // worker took over after our lease lapsed, so roll this batch back.
        .where(
          and(
            eq(customerImportJobs.id, job.id),
            eq(customerImportJobs.status, "running"),
            eq(customerImportJobs.processedRows, start),
          ),
        )
        .returning({ id: customerImportJobs.id });
      if (advanced.length === 0) throw new ImportJobError("lease_lost", 409);
    });
  }

  // Write the failed-rows file, then mark done.
  const [fresh] = await db
    .select({ failedRows: customerImportJobs.failedRows })
    .from(customerImportJobs)
    .where(eq(customerImportJobs.id, job.id));
  let failedRowsKey: string | null = null;
  if (fresh?.failedRows?.length) {
    failedRowsKey = failedKey(job.userId, job.id);
    await storage.uploadFile(failedRowsCsv(job.hasHeader ? split.headers : [], fresh.failedRows), failedRowsKey, "text/csv");
  }
  await db
    .update(customerImportJobs)
    .set({
      status: "done",
      failedRowsKey,
      failedRows: null,
      lockedUntil: null,
      finishedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(eq(customerImportJobs.id, job.id), eq(customerImportJobs.status, "running")));
}

// ---------------------------------------------------------------------------
// Cron

/** Jobs committed but not finished whose worker is gone (or never ran). */
export async function resumeStaleImports(limit = 5): Promise<number> {
  const rows = await db
    .select({ id: customerImportJobs.id })
    .from(customerImportJobs)
    .where(
      or(
        eq(customerImportJobs.status, "pending"),
        and(eq(customerImportJobs.status, "running"), lt(customerImportJobs.lockedUntil, sql`now()`)),
      ),
    )
    .orderBy(customerImportJobs.createdAt)
    .limit(limit);
  for (const r of rows) await runImportJob(r.id);
  return rows.length;
}

type JobFiles = { id: string; fileKey: string | null; failedRowsKey: string | null };

/**
 * Delete jobs and their S3 objects. A job whose files could not all be
 * deleted keeps its row, so the next purge retries instead of orphaning
 * the object (the row is the only record of its key). Returns how many
 * jobs were fully removed.
 */
async function deleteJobs(jobs: readonly JobFiles[]): Promise<number> {
  const done: string[] = [];
  for (const j of jobs) {
    let ok = true;
    for (const key of [j.fileKey, j.failedRowsKey]) {
      if (!key) continue;
      try {
        await storage.deleteFile(key);
      } catch {
        ok = false;
        console.error("[customer-import] purge: delete failed", { jobId: j.id });
      }
    }
    if (ok) done.push(j.id);
  }
  const failed = jobs.filter((j) => !done.includes(j.id)).map((j) => j.id);
  if (failed.length > 0) {
    // Send them to the back of the purge queue, so rows whose files keep
    // failing can't fill every batch and stall the purge for good.
    await db
      .update(customerImportJobs)
      .set({ updatedAt: new Date() })
      .where(inArray(customerImportJobs.id, failed));
  }
  if (done.length > 0) {
    await db.delete(customerImportJobs).where(inArray(customerImportJobs.id, done));
  }
  return done.length;
}

const jobFiles = {
  id: customerImportJobs.id,
  fileKey: customerImportJobs.fileKey,
  failedRowsKey: customerImportJobs.failedRowsKey,
};

/**
 * Delete jobs (and their S3 objects) past retention: every import after
 * IMPORT_RETENTION_DAYS, uncommitted drafts after DRAFT_RETENTION_HOURS.
 */
export async function purgeExpiredImports(limit = 200): Promise<number> {
  const old = await db
    .select(jobFiles)
    .from(customerImportJobs)
    .where(
      or(
        lt(customerImportJobs.createdAt, sql`now() - ${`${IMPORT_RETENTION_DAYS} days`}::interval`),
        and(
          eq(customerImportJobs.status, "draft"),
          lt(customerImportJobs.createdAt, sql`now() - ${`${DRAFT_RETENTION_HOURS} hours`}::interval`),
        ),
      ),
    )
    .orderBy(customerImportJobs.updatedAt)
    .limit(limit);
  return deleteJobs(old);
}

/**
 * Account deletion: remove every import of `userId` with its files. The
 * user row's ON DELETE CASCADE would drop the job rows but not the S3
 * objects (customer lists, failed-rows files), so this must run first.
 * Returns false when some file could not be deleted.
 */
export async function deleteImportsForUser(userId: string): Promise<boolean> {
  const jobs = await db
    .select(jobFiles)
    .from(customerImportJobs)
    .where(eq(customerImportJobs.userId, userId));
  const removed = await deleteJobs(jobs);
  return removed === jobs.length;
}

/** The newest job for the import page's "last import" card. */
export async function latestImportForUser(userId: string): Promise<StatusView | null> {
  const [job] = await db
    .select()
    .from(customerImportJobs)
    .where(
      and(
        eq(customerImportJobs.userId, userId),
        inArray(customerImportJobs.status, ["pending", "running", "done", "failed"]),
      ),
    )
    .orderBy(sql`${customerImportJobs.createdAt} desc`)
    .limit(1);
  return job ? toStatusView(job) : null;
}

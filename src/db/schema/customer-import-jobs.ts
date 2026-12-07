import {
  pgTable,
  uuid,
  varchar,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  index,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { users } from "./users";

/**
 * Bulk customer import (CSV / XLSX). One row per uploaded file.
 *
 * State machine:
 *   draft     uploaded and parsed; the user is mapping / previewing.
 *   pending   committed; waiting for the worker (after() or the cron).
 *   running   a worker holds the lease (`locked_until`).
 *   done      every row processed; counters are final.
 *   failed    the job itself broke (file unreadable, etc.) — not "some
 *             rows failed", which is a `done` job with failed_count > 0.
 *
 * The source file lives in S3 under `{userId}/customer-imports/{id}/`, as
 * does the failed-rows CSV. Both, and the row, are purged 7 days after
 * creation by /api/cron/customer-imports.
 *
 * Progress is committed in the same transaction as each batch of ~100
 * customers, so `processed_rows` is exact and a crashed worker resumes
 * where it stopped.
 */
export const customerImportJobs = pgTable(
  "customer_import_jobs",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: varchar({ length: 16 }).notNull().default("draft"),
    fileKey: text("file_key"),
    fileName: varchar("file_name", { length: 512 }).notNull(),
    fileKind: varchar("file_kind", { length: 8 }).notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    /** Sheet to read (XLSX); null = first sheet. */
    sheetName: varchar("sheet_name", { length: 255 }),
    hasHeader: boolean("has_header").notNull().default(true),
    /** Column index → import field (or null = ignore). Set at validate. */
    mapping: jsonb().$type<(string | null)[]>(),
    duplicateMode: varchar("duplicate_mode", { length: 8 }).notNull().default("skip"),
    /** Locale used for the notes labels and the failed-rows wording. */
    locale: varchar({ length: 8 }).notNull().default("he"),
    totalRows: integer("total_rows").notNull().default(0),
    processedRows: integer("processed_rows").notNull().default(0),
    createdCount: integer("created_count").notNull().default(0),
    updatedCount: integer("updated_count").notNull().default(0),
    skippedCount: integer("skipped_count").notNull().default(0),
    failedCount: integer("failed_count").notNull().default(0),
    /** Failed rows collected while running: { raw: string[], error: string }[]. */
    failedRows: jsonb("failed_rows").$type<{ raw: string[]; error: string }[]>(),
    failedRowsKey: text("failed_rows_key"),
    errorCode: varchar("error_code", { length: 64 }),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    attempts: integer().notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    index("customer_import_jobs_user_idx").on(t.userId, t.createdAt),
    index("customer_import_jobs_status_idx").on(t.status, t.lockedUntil),
  ],
);

export const customerImportJobsRelations = relations(customerImportJobs, ({ one }) => ({
  user: one(users, { fields: [customerImportJobs.userId], references: [users.id] }),
}));

export type CustomerImportStatus = "draft" | "pending" | "running" | "done" | "failed";
export type CustomerImportJobRow = typeof customerImportJobs.$inferSelect;

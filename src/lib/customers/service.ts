import "server-only";

/**
 * The one place a customer row is written. The in-app action, the REST
 * API (`POST /v1/customers`, `/v1/customers/bulk`), the MCP tools and the
 * file import all go through here, so validation and side effects stay
 * identical across them.
 *
 * Scoped to one account (`userId`) by construction: every query carries
 * `customers.user_id = userId`.
 */

import { and, eq, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { customers } from "@/db/schema";
import { postgresSqlState } from "@/lib/postgres-errors";
import { DedupeIndex, type MatchedBy } from "./dedupe";
import { nameKey, normalizeTaxId } from "./import/normalize";
import type { CustomerInput } from "./import/validate";

export type CustomerRow = typeof customers.$inferSelect;

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = typeof db | Tx;

function isUniqueViolation(err: unknown): boolean {
  return postgresSqlState(err) === "23505";
}

export class CustomerNameConflictError extends Error {
  constructor() {
    super("Customer with this name already exists");
  }
}

export interface CustomerFields {
  name: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  taxId?: string | null;
  notes?: string | null;
}

export async function insertCustomer(
  userId: string,
  data: CustomerFields,
  exec: Executor = db,
): Promise<CustomerRow> {
  try {
    const [row] = await exec
      .insert(customers)
      .values({
        userId,
        name: data.name,
        email: data.email ?? null,
        phone: data.phone ?? null,
        address: data.address ?? null,
        taxId: data.taxId ?? null,
        notes: data.notes ?? null,
      })
      .returning();
    return row;
  } catch (err) {
    if (isUniqueViolation(err)) throw new CustomerNameConflictError();
    throw err;
  }
}

/** Patch only the keys present in `patch` (undefined = leave as is). */
export async function updateCustomerFields(
  userId: string,
  id: string,
  patch: Partial<CustomerFields>,
  exec: Executor = db,
): Promise<CustomerRow | null> {
  const set: Partial<typeof customers.$inferInsert> = { updatedAt: new Date() };
  if (patch.name !== undefined) set.name = patch.name;
  if (patch.email !== undefined) set.email = patch.email;
  if (patch.phone !== undefined) set.phone = patch.phone;
  if (patch.address !== undefined) set.address = patch.address;
  if (patch.taxId !== undefined) set.taxId = patch.taxId;
  if (patch.notes !== undefined) set.notes = patch.notes;
  try {
    const [row] = await exec
      .update(customers)
      .set(set)
      .where(and(eq(customers.id, id), eq(customers.userId, userId)))
      .returning();
    return row ?? null;
  } catch (err) {
    if (isUniqueViolation(err)) throw new CustomerNameConflictError();
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Bulk

export type DuplicateMode = "skip" | "update";

export type BulkItemResult =
  | { status: "created"; id: string }
  | { status: "updated"; id: string; matchedBy: MatchedBy }
  | { status: "skipped"; id: string; matchedBy: MatchedBy | "earlier_item" }
  | { status: "failed"; error: "name_conflict" | "write_failed" };

/**
 * Load this account's customers that could match any of `items` — by
 * normalised tax ID, lowercased email, or case-insensitive name. One query
 * per call, whatever the batch size.
 */
async function loadCandidates(userId: string, items: readonly CustomerInput[], exec: Executor) {
  const taxIds = [...new Set(items.map((i) => (i.taxId ? normalizeTaxId(i.taxId) : "")).filter(Boolean))];
  const emails = [...new Set(items.map((i) => i.email?.toLowerCase() ?? "").filter(Boolean))];
  const names = [...new Set(items.map((i) => nameKey(i.name)).filter(Boolean))];
  const conds = [];
  if (taxIds.length) {
    conds.push(inArray(sql`regexp_replace(${customers.taxId}, '[\\s.-]', '', 'g')`, taxIds));
  }
  if (emails.length) conds.push(inArray(sql`lower(${customers.email})`, emails));
  if (names.length) {
    conds.push(inArray(sql`lower(regexp_replace(btrim(${customers.name}), '\\s+', ' ', 'g'))`, names));
  }
  if (!conds.length) return [];
  return exec
    .select({ id: customers.id, name: customers.name, email: customers.email, taxId: customers.taxId })
    .from(customers)
    .where(and(eq(customers.userId, userId), or(...conds)));
}

/** The row the unique (user_id, name) index collided with. */
async function findByExactName(userId: string, name: string, exec: Executor) {
  const [row] = await exec
    .select({ id: customers.id })
    .from(customers)
    .where(and(eq(customers.userId, userId), eq(customers.name, name)))
    .limit(1);
  return row ?? null;
}

/** Only non-empty values overwrite: an empty cell never blanks a field. */
function nonEmptyPatch(c: CustomerInput): Partial<CustomerFields> {
  const p: Partial<CustomerFields> = {};
  if (c.name) p.name = c.name;
  if (c.email) p.email = c.email;
  if (c.phone) p.phone = c.phone;
  if (c.address) p.address = c.address;
  if (c.taxId) p.taxId = c.taxId;
  if (c.notes) p.notes = c.notes;
  return p;
}

/**
 * Create or match a batch of already-validated customers, in order.
 *
 * - Each item is matched against the account's existing customers and the
 *   items before it (tax ID → email → name). A match is skipped, or with
 *   `mode: "update"` patched with the item's non-empty fields.
 * - Each write runs in its own savepoint, so one failing row (say, a name
 *   race with another tab) doesn't roll back the batch.
 * - Callers pass a transaction to commit the batch atomically with their
 *   own bookkeeping (the import job's progress counters).
 */
export async function bulkUpsertCustomers(
  userId: string,
  items: readonly CustomerInput[],
  mode: DuplicateMode,
  exec: Executor = db,
): Promise<BulkItemResult[]> {
  const existing = await loadCandidates(userId, items, exec);
  const index = new DedupeIndex<{ id: string; earlier: boolean }>();
  for (const c of existing) index.add({ id: c.id, earlier: false }, c);

  const results: BulkItemResult[] = [];
  // Inside a transaction a nested transaction is a SAVEPOINT on
  // postgres-js; without one each statement commits on its own anyway.
  const run = (fn: (tx: Executor) => Promise<BulkItemResult>): Promise<BulkItemResult> =>
    exec === db ? fn(db) : (exec as Tx).transaction((sp) => fn(sp));

  for (const item of items) {
    const match = index.find(item);
    let result: BulkItemResult;
    try {
      if (match && mode === "skip") {
        result = {
          status: "skipped",
          id: match.id.id,
          matchedBy: match.id.earlier ? "earlier_item" : match.by,
        };
      } else if (match) {
        result = await run(async (tx) => {
          const row = await updateCustomerFields(userId, match.id.id, nonEmptyPatch(item), tx);
          if (!row) return { status: "failed", error: "write_failed" } as const;
          return { status: "updated", id: row.id, matchedBy: match.by } as const;
        });
        if (result.status === "updated") index.add({ id: result.id, earlier: true }, item);
      } else {
        try {
          result = await run(async (tx) => {
            const row = await insertCustomer(userId, item, tx);
            return { status: "created", id: row.id } as const;
          });
        } catch (err) {
          if (!(err instanceof CustomerNameConflictError)) throw err;
          // Another writer (a second tab, a bulk API call) created this name
          // after we loaded candidates. That row is the duplicate we would
          // have matched, so treat it like one instead of failing the item.
          const winner = await findByExactName(userId, item.name, exec);
          if (!winner) throw err;
          if (mode === "skip") {
            result = { status: "skipped", id: winner.id, matchedBy: "name" };
          } else {
            result = await run(async (tx) => {
              const row = await updateCustomerFields(userId, winner.id, nonEmptyPatch(item), tx);
              if (!row) return { status: "failed", error: "write_failed" } as const;
              return { status: "updated", id: row.id, matchedBy: "name" } as const;
            });
          }
        }
        if (result.status !== "failed") index.add({ id: result.id, earlier: true }, item);
      }
    } catch (err) {
      if (err instanceof CustomerNameConflictError) {
        result = { status: "failed", error: "name_conflict" };
      } else {
        // No PII in logs: the error class/code only.
        console.error("[customers] bulk write failed", {
          code: (err as { code?: string })?.code ?? (err as Error)?.name,
        });
        result = { status: "failed", error: "write_failed" };
      }
    }
    results.push(result);
  }
  return results;
}

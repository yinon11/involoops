import "server-only";

/**
 * `POST /v1/customers/bulk` and the MCP `bulk_create_customers` tool share
 * this: validate each item like `POST /customers` does, then create /
 * match through the same service the file import uses.
 */

import { customerCreateSchema } from "@/lib/api/schemas";
import { bulkUpsertCustomers, type DuplicateMode } from "./service";
import type { CustomerInput } from "./import/validate";

export type BulkApiItemResult =
  | { index: number; status: "created" | "updated"; id: string; matched_by?: string }
  | { index: number; status: "skipped"; id: string; matched_by: string }
  | {
      index: number;
      status: "failed";
      error: { code: string; title: string; errors?: { path: string; message: string }[] };
    };

export interface BulkApiResponse {
  object: "bulk_result";
  on_duplicate: DuplicateMode;
  summary: { created: number; updated: number; skipped: number; failed: number };
  data: BulkApiItemResult[];
}

function blankToNull(v: string | null | undefined): string | null {
  const t = v?.trim();
  return t ? t : null;
}

export async function runCustomerBulk(
  userId: string,
  items: readonly unknown[],
  mode: DuplicateMode,
): Promise<BulkApiResponse> {
  const data: (BulkApiItemResult | null)[] = items.map(() => null);
  const valid: { index: number; input: CustomerInput }[] = [];

  items.forEach((raw, index) => {
    const parsed = customerCreateSchema.safeParse(raw);
    if (!parsed.success) {
      data[index] = {
        index,
        status: "failed",
        error: {
          code: "validation_failed",
          title: "Item failed validation",
          errors: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
        },
      };
      return;
    }
    const b = parsed.data;
    const name = b.name.trim();
    if (!name) {
      data[index] = {
        index,
        status: "failed",
        error: { code: "validation_failed", title: "Item failed validation", errors: [{ path: "name", message: "required" }] },
      };
      return;
    }
    valid.push({
      index,
      input: {
        name,
        email: blankToNull(b.email),
        phone: blankToNull(b.phone),
        address: blankToNull(b.address),
        taxId: blankToNull(b.tax_id),
        notes: blankToNull(b.notes),
      },
    });
  });

  const outcomes = await bulkUpsertCustomers(
    userId,
    valid.map((v) => v.input),
    mode,
  );
  valid.forEach((v, i) => {
    const o = outcomes[i];
    if (o.status === "created") data[v.index] = { index: v.index, status: "created", id: o.id };
    else if (o.status === "updated") data[v.index] = { index: v.index, status: "updated", id: o.id, matched_by: o.matchedBy };
    else if (o.status === "skipped") data[v.index] = { index: v.index, status: "skipped", id: o.id, matched_by: o.matchedBy };
    else
      data[v.index] = {
        index: v.index,
        status: "failed",
        error:
          o.error === "name_conflict"
            ? { code: "conflict", title: "Another customer already has this name" }
            : { code: "internal_error", title: "Could not save this item; retry it" },
      };
  });

  const results = data as BulkApiItemResult[];
  const summary = { created: 0, updated: 0, skipped: 0, failed: 0 };
  for (const r of results) summary[r.status]++;
  return { object: "bulk_result", on_duplicate: mode, summary, data: results };
}

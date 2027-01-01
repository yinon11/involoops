"use server";

/*
 * Starting number for a document series.
 *
 * A business moving from another invoicing system continues its numbering
 * here instead of restarting at 1. A series is the allocator's own key,
 * (business entity, document type, tax year), so each type has its own
 * starting point. A new tax year continues from the previous year's last
 * number unless a starting number is set for it.
 *
 * The start is stored as `document_number_sequences.current_number =
 * start - 1`, which the allocator already reads (`GREATEST(current,
 * live max) + 1`). No column or migration is needed, and allocation is
 * untouched.
 *
 * It may change only while the series has no numbered document: once a
 * number is issued, moving the counter would leave a gap or a collision in
 * a statutory series. The check runs under the sequence row's lock, the
 * same lock every allocation takes, so a document issued concurrently is
 * either seen here or numbered after the new start.
 */

import { revalidatePath } from "next/cache";
import { and, eq, isNotNull, max, sql } from "drizzle-orm";
import { auth } from "@/auth";
import { db } from "@/db";
import { documentNumberSequences, outboundInvoices } from "@/db/schema";
import { getBusinessEntityForUserOrNull } from "@/lib/rbac/current-business-entity";
import { authorize } from "@/lib/rbac/authorize";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { appendAuditEntry } from "@/lib/audit/append";
import { todayInIsrael } from "@/lib/datetime/today";
import { MAX_SERIES_START } from "@/lib/documents/format-number";
import { priorYearsMaxByType } from "@/lib/documents/prior-years-max";
import {
  DOCUMENT_TYPES,
  isDocumentType,
  type DocumentType,
} from "@/lib/documents/types";

export type DocumentSeriesError =
  | "unauthorized"
  | "no_entity"
  | "invalid_number"
  | "already_issued"
  | "below_previous_year";

export interface DocumentSeriesRow {
  documentType: DocumentType;
  /** The number the next issued document in this series will get. */
  nextNumber: number;
  /** A document in this series already holds a number. */
  locked: boolean;
}

function currentTaxYear(): number {
  // The allocator keys on the printed date's year, which is an Israel date.
  return Number(todayInIsrael().slice(0, 4));
}

// `authorize` returns a shape rather than throwing, so a denied caller gets
// `{ ok: false, error: "unauthorized" }` back instead of an uncaught
// AuthorizationError in the client's transition.
async function requireEntity(
  permission: (typeof PERMISSIONS)[keyof typeof PERMISSIONS],
): Promise<
  | { userId: string; entityId: string; ownerUserId: string }
  | { error: "unauthorized" | "no_entity" }
> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { error: "unauthorized" as const };
  const entity = await getBusinessEntityForUserOrNull(userId);
  if (!entity) return { error: "no_entity" as const };
  const result = await authorize({
    userId,
    businessEntityId: entity.id,
    permission,
    route: "documentSeriesStart",
  });
  if (!result.allowed) return { error: "unauthorized" as const };
  return { userId, entityId: entity.id, ownerUserId: entity.ownerUserId };
}

export async function getDocumentSeries(): Promise<
  | {
      ok: true;
      taxYear: number;
      series: DocumentSeriesRow[];
      /** The caller may change a starting number (BUSINESS_ENTITY_EDIT). */
      canEdit: boolean;
    }
  | { ok: false; error: DocumentSeriesError }
> {
  const gate = await requireEntity(PERMISSIONS.DOCUMENT_VIEW);
  if ("error" in gate) return { ok: false, error: gate.error };
  const taxYear = currentTaxYear();

  const [edit, counters, issued, prior] = await Promise.all([
    authorize({
      userId: gate.userId,
      businessEntityId: gate.entityId,
      permission: PERMISSIONS.BUSINESS_ENTITY_EDIT,
      route: "documentSeriesStart",
    }),
    db
      .select({
        documentType: documentNumberSequences.documentType,
        currentNumber: documentNumberSequences.currentNumber,
      })
      .from(documentNumberSequences)
      .where(
        and(
          eq(documentNumberSequences.businessEntityId, gate.entityId),
          eq(documentNumberSequences.taxYear, taxYear),
        ),
      ),
    db
      .select({
        documentType: outboundInvoices.documentType,
        maxSeq: max(outboundInvoices.sequenceNumber),
      })
      .from(outboundInvoices)
      .where(
        and(
          eq(outboundInvoices.businessEntityId, gate.entityId),
          eq(outboundInvoices.taxYear, taxYear),
          isNotNull(outboundInvoices.sequenceNumber),
        ),
      )
      .groupBy(outboundInvoices.documentType),
    priorYearsMaxByType(gate.entityId, taxYear),
  ]);

  const currentByType = new Map(
    counters.map((r) => [r.documentType, Number(r.currentNumber)]),
  );
  const maxByType = new Map(
    issued.map((r) => [r.documentType, Number(r.maxSeq ?? 0)]),
  );
  const series = DOCUMENT_TYPES.map((documentType) => {
    const maxSeq = maxByType.get(documentType);
    return {
      documentType,
      nextNumber:
        Math.max(
          currentByType.get(documentType) ?? 0,
          maxSeq ?? prior.get(documentType) ?? 0,
        ) + 1,
      locked: maxSeq != null,
    };
  });
  return { ok: true, taxYear, series, canEdit: edit.allowed };
}

export async function setDocumentSeriesStart(input: {
  documentType: string;
  nextNumber: number;
}): Promise<{ ok: true } | { ok: false; error: DocumentSeriesError }> {
  const { documentType, nextNumber } = input;
  if (
    !isDocumentType(documentType) ||
    !Number.isSafeInteger(nextNumber) ||
    nextNumber < 1 ||
    nextNumber > MAX_SERIES_START
  ) {
    return { ok: false, error: "invalid_number" };
  }
  const gate = await requireEntity(PERMISSIONS.BUSINESS_ENTITY_EDIT);
  if ("error" in gate) return { ok: false, error: gate.error };
  const taxYear = currentTaxYear();

  const outcome = await db.transaction(async (tx) => {
    // Make sure the row exists, then hold its lock: every allocation for
    // this series upserts the same row and waits here.
    await tx.execute(sql`
      INSERT INTO document_number_sequences
        (business_entity_id, user_id, document_type, tax_year, current_number)
      VALUES (${gate.entityId}, ${gate.userId}, ${documentType}, ${taxYear}, 0)
      ON CONFLICT (business_entity_id, document_type, tax_year) DO NOTHING
    `);
    const [sequence] = await tx
      .select({
        id: documentNumberSequences.id,
        currentNumber: documentNumberSequences.currentNumber,
      })
      .from(documentNumberSequences)
      .where(
        and(
          eq(documentNumberSequences.businessEntityId, gate.entityId),
          eq(documentNumberSequences.documentType, documentType),
          eq(documentNumberSequences.taxYear, taxYear),
        ),
      )
      .for("update");
    if (!sequence) throw new Error("document number sequence row missing");
    const used = await tx.execute(sql`
      SELECT 1 FROM outbound_invoices
       WHERE business_entity_id = ${gate.entityId}
         AND document_type      = ${documentType}
         AND tax_year           = ${taxYear}
         AND sequence_number IS NOT NULL
       LIMIT 1
    `);
    if (used.length > 0) return "already_issued" as const;
    // A new year continues from the last number of earlier years; a start
    // at or below it would be ignored by the allocator, so refuse it here.
    const priorMax =
      (await priorYearsMaxByType(gate.entityId, taxYear)).get(documentType) ?? 0;
    if (nextNumber <= priorMax) return "below_previous_year" as const;
    await tx.execute(sql`
      UPDATE document_number_sequences
         SET current_number = ${nextNumber - 1}, updated_at = NOW()
       WHERE business_entity_id = ${gate.entityId}
         AND document_type      = ${documentType}
         AND tax_year           = ${taxYear}
    `);
    // A statutory series that does not start at 1 must say who moved it,
    // when, and from where. The entry is keyed on the sequence row (no
    // document exists yet) and joins the business's hash chain.
    const previousCurrent = Number(sequence.currentNumber);
    await appendAuditEntry({
      tx,
      businessEntityId: gate.entityId,
      userId: gate.ownerUserId,
      documentId: sequence.id,
      documentType,
      eventType: "UPDATED",
      eventPayload: {
        change: "SERIES_START",
        taxYear,
        previousNextNumber: previousCurrent + 1,
        nextNumber,
      },
      actor: { userId: gate.userId },
    });
    return "ok" as const;
  });

  if (outcome !== "ok") return { ok: false, error: outcome };
  revalidatePath("/creator/business-details");
  revalidatePath("/outbound/new");
  return { ok: true };
}

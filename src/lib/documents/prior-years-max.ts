import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { DocumentType } from "./types";

/**
 * Highest number each document type of a business reached before
 * `taxYear`: its issued documents or its counter (a starting number set
 * there), whichever is higher. A new tax year's series continues from it
 * — the allocator (`allocateDocumentNumberTx`) applies the same rule in
 * SQL; this read feeds the "next number" previews.
 */
export async function priorYearsMaxByType(
  businessEntityId: string,
  taxYear: number,
): Promise<Map<DocumentType, number>> {
  const rows = await db.execute<{ document_type: DocumentType; n: string | number }>(sql`
    SELECT document_type, MAX(n) AS n FROM (
      SELECT document_type, MAX(sequence_number) AS n
        FROM outbound_invoices
       WHERE business_entity_id = ${businessEntityId}
         AND tax_year < ${taxYear}
         AND sequence_number IS NOT NULL
       GROUP BY document_type
      UNION ALL
      SELECT document_type, MAX(current_number) AS n
        FROM document_number_sequences
       WHERE business_entity_id = ${businessEntityId}
         AND tax_year < ${taxYear}
       GROUP BY document_type
    ) prior
    GROUP BY document_type
  `);
  return new Map(rows.map((r) => [r.document_type, Number(r.n ?? 0)]));
}

import type { businessEntities } from "@/db/schema";
import type { TaxAuthorityConnection } from "@/lib/shaam/connection-state";

type Row = typeof businessEntities.$inferSelect;

export function serializeBusinessEntity(
  row: Row,
  /**
   * The entity's Tax Authority connection. Required rather than optional so
   * a new caller cannot silently drop the field from the public response.
   */
  taxAuthority: TaxAuthorityConnection,
) {
  return {
    object: "business_entity" as const,
    id: row.id,
    legal_name: row.legalName,
    legal_name_en: row.legalNameEn,
    osek_murshe: row.osekMurshe,
    entity_type: row.entityType,
    address: row.address ?? null,
    phone: row.phone,
    email: row.email,
    tax_year_starts_month: row.taxYearStartsMonth,
    default_vat_inclusive: row.defaultVatInclusive,
    tax_authority: taxAuthority,
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt.toISOString(),
  };
}

/**
 * Field length limits for a customer record. The public API's zod schema
 * (`customerCreateSchema`) and the bulk import both validate against these,
 * so a row that imports is a row the API would have accepted.
 *
 * name / email / phone / tax_id mirror the varchar lengths in
 * `src/db/schema/customers.ts`; address and notes are `text` columns with
 * the API's own caps.
 */
export const CUSTOMER_LIMITS = {
  name: 255,
  email: 255,
  phone: 50,
  address: 2000,
  taxId: 100,
  notes: 4000,
} as const;

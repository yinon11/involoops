/**
 * Row → customer mapping, normalisation and validation for the import.
 * Pure module: the server runs it for the preview and again inside the
 * job; tests run it directly.
 */

import { CUSTOMER_LIMITS } from "../limits.ts";
import { DedupeIndex, type DedupeCandidate, type MatchedBy } from "../dedupe.ts";
import type { ColumnMapping, ImportField } from "./fields.ts";
import {
  checkTaxId,
  cleanCell,
  isBlankRow,
  isIsrael,
  isValidEmail,
  normalizeName,
  normalizePhone,
  normalizeTaxId,
  splitEmails,
} from "./normalize.ts";

/** Values written to the customers table (null = leave empty). */
export interface CustomerInput {
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  taxId: string | null;
  notes: string | null;
}

export type RowStatus = "valid" | "warning" | "error" | "duplicate";

export type RowMessageCode =
  | "missing_name"
  | "too_long"
  | "invalid_email"
  | "extra_emails_in_notes"
  | "tax_id_checksum"
  | "tax_id_length"
  | "duplicate_in_file"
  | "duplicate_existing";

export interface RowMessage {
  code: RowMessageCode;
  field?: keyof CustomerInput;
  /** duplicate_in_file: the earlier row number. */
  row?: number;
  /** duplicate_existing: which key matched. */
  by?: MatchedBy;
}

export interface RowResult {
  /** 1-based row number as the user sees it in the spreadsheet. */
  rowNumber: number;
  status: RowStatus;
  messages: RowMessage[];
  customer: CustomerInput | null;
  /** Set for duplicate_existing. */
  existingId?: string;
  /** True for a later copy of a row already in this file: always skipped. */
  inFileDuplicate?: boolean;
  /** The original cells, for the failed-rows file. */
  raw: string[];
}

export interface ValidationCounts {
  total: number;
  valid: number;
  warnings: number;
  errors: number;
  duplicates: number;
}

export type ImportLocale = "he" | "en";

const NOTE_LABELS: Record<
  ImportLocale,
  { contact: string; mobile: string; emails: string; invalidEmail: string }
> = {
  he: { contact: "איש קשר", mobile: "נייד", emails: "כתובות מייל נוספות", invalidEmail: "מייל לא תקין" },
  en: { contact: "Contact", mobile: "Mobile", emails: "Other emails", invalidEmail: "Invalid email" },
};

function pick(cells: readonly string[], mapping: ColumnMapping): Partial<Record<ImportField, string>> {
  const out: Partial<Record<ImportField, string>> = {};
  mapping.forEach((field, i) => {
    if (!field) return;
    out[field] = cleanCell(cells[i]);
  });
  return out;
}

/**
 * Build the customer for one row. Returns the customer plus messages; a
 * message with code missing_name / too_long makes the row an error.
 */
export function buildCustomer(
  cells: readonly string[],
  mapping: ColumnMapping,
  locale: ImportLocale,
): { customer: CustomerInput; messages: RowMessage[] } {
  const v = pick(cells, mapping);
  const messages: RowMessage[] = [];
  const labels = NOTE_LABELS[locale];
  const noteLines: string[] = [];

  const name = normalizeName(v.name ?? "");
  if (!name) messages.push({ code: "missing_name", field: "name" });

  // Email: the first valid address is primary; the rest go to notes (the
  // schema has a single email column). An address that isn't valid is kept
  // in notes too, never dropped, so the user can still fix it by hand.
  let email: string | null = null;
  const emails = splitEmails(v.email ?? "");
  if (emails.length > 0) {
    const primaryIdx = emails.findIndex(isValidEmail);
    if (primaryIdx !== -1) email = emails[primaryIdx];
    const invalid = emails.filter((e) => !isValidEmail(e));
    const extras = emails.filter((e, i) => i !== primaryIdx && isValidEmail(e));
    if (invalid.length > 0) {
      noteLines.push(`${labels.invalidEmail}: ${invalid.join(", ")}`);
      messages.push({ code: "invalid_email", field: "email" });
    }
    if (extras.length > 0) {
      noteLines.push(`${labels.emails}: ${extras.join(", ")}`);
      messages.push({ code: "extra_emails_in_notes", field: "notes" });
    }
  }

  // Phone / mobile: one phone column in the schema.
  const phone = normalizePhone(v.phone ?? "");
  const mobile = normalizePhone(v.mobile ?? "");
  const phoneOut = phone || mobile || "";
  if (phone && mobile && phone !== mobile) noteLines.push(`${labels.mobile}: ${mobile}`);

  // Address: street, city + zip, and the country unless it's Israel.
  const street = v.address ?? "";
  const cityZip = [v.city ?? "", v.zip ?? ""].filter(Boolean).join(" ");
  const country = v.country && !isIsrael(v.country) ? v.country : "";
  const address = [street, cityZip, country].filter(Boolean).join(", ");

  const taxId = normalizeTaxId(v.taxId ?? "");
  const taxWarning = checkTaxId(taxId);
  if (taxWarning) messages.push({ code: taxWarning, field: "taxId" });

  if (v.contactPerson) noteLines.unshift(`${labels.contact}: ${v.contactPerson}`);
  const notes = [v.notes ?? "", ...noteLines].filter(Boolean).join("\n");

  const customer: CustomerInput = {
    name,
    email,
    phone: phoneOut || null,
    address: address || null,
    taxId: taxId || null,
    notes: notes || null,
  };

  // Length checks against the same limits the API enforces. The existing
  // create path rejects (it does not truncate), so we do too.
  for (const key of ["name", "email", "phone", "address", "taxId", "notes"] as const) {
    const val = customer[key];
    if (val && val.length > CUSTOMER_LIMITS[key]) {
      messages.push({ code: "too_long", field: key });
    }
  }
  return { customer, messages };
}

const ERROR_CODES: ReadonlySet<RowMessageCode> = new Set(["missing_name", "too_long"]);

export interface ExistingCustomer extends DedupeCandidate {
  id: string;
}

/**
 * Validate every data row.
 *
 * @param rows            data rows only (header already removed)
 * @param firstRowNumber  spreadsheet row number of rows[0] (2 with a header)
 * @param existing        the account's current customers, for duplicates
 */
export function validateRows(
  rows: readonly (readonly string[])[],
  mapping: ColumnMapping,
  opts: { locale: ImportLocale; firstRowNumber: number },
  existing: readonly ExistingCustomer[],
): { results: RowResult[]; counts: ValidationCounts } {
  const existingIndex = new DedupeIndex<string>();
  for (const c of existing) existingIndex.add(c.id, c);
  const fileIndex = new DedupeIndex<number>();

  const results: RowResult[] = [];
  const counts: ValidationCounts = { total: 0, valid: 0, warnings: 0, errors: 0, duplicates: 0 };

  rows.forEach((cells, i) => {
    if (isBlankRow(cells)) return;
    const rowNumber = opts.firstRowNumber + i;
    const { customer, messages } = buildCustomer(cells, mapping, opts.locale);
    const result: RowResult = {
      rowNumber,
      status: "valid",
      messages,
      customer,
      raw: cells.map((c) => c ?? ""),
    };

    if (messages.some((m) => ERROR_CODES.has(m.code))) {
      result.status = "error";
      result.customer = null;
    } else {
      const earlier = fileIndex.find(customer);
      if (earlier) {
        result.status = "duplicate";
        result.inFileDuplicate = true;
        messages.push({ code: "duplicate_in_file", row: earlier.id, by: earlier.by });
      } else {
        fileIndex.add(rowNumber, customer);
        const match = existingIndex.find(customer);
        if (match) {
          result.status = "duplicate";
          result.existingId = match.id;
          messages.push({ code: "duplicate_existing", by: match.by });
        } else if (messages.length > 0) {
          result.status = "warning";
        }
      }
    }

    counts.total++;
    if (result.status === "valid") counts.valid++;
    else if (result.status === "warning") counts.warnings++;
    else if (result.status === "error") counts.errors++;
    else counts.duplicates++;
    results.push(result);
  });

  return { results, counts };
}

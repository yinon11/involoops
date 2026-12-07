/**
 * Import target fields and the header synonym table used to auto-map a
 * spreadsheet's columns onto them.
 *
 * Pure module: no DB, no `server-only`, so the browser wizard and the
 * `node --test` suite import it directly. Relative imports carry `.ts`
 * for the same reason (see tsconfig `allowImportingTsExtensions`).
 *
 * Extending: Morning (Green Invoice) and iCount sample exports are still
 * pending. When they arrive, add their exact header texts to
 * `HEADER_SYNONYMS` below — nothing else needs to change. Headers are
 * compared after `normalizeHeader`, so case, quotes, dots, dashes,
 * underscores and extra spaces don't matter.
 */

/**
 * Fields a column can map to. The customers table has name, email, phone,
 * address, tax_id and notes. The rest are folded into those columns at
 * import time rather than added to the schema:
 *   - mobile        → phone when phone is empty, otherwise a line in notes
 *   - city/zip/country → appended to the address text
 *   - contactPerson → a line in notes
 * Payment terms are not offered: the schema has no place for them.
 */
export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 5000;
/** Columns read per row. Nobody has 500 customer columns; past this a CSV is refused. */
export const MAX_IMPORT_COLUMNS = 500;

/** "A", "B", … "AA" — for columns without a header. */
export function columnLetter(i: number): string {
  let s = "";
  let n = i + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export const IMPORT_FIELDS = [
  "name",
  "taxId",
  "email",
  "phone",
  "mobile",
  "address",
  "city",
  "zip",
  "country",
  "contactPerson",
  "notes",
] as const;

export type ImportField = (typeof IMPORT_FIELDS)[number];

export const REQUIRED_FIELDS: readonly ImportField[] = ["name"];

/** Column index → field, or null for "ignore this column". */
export type ColumnMapping = (ImportField | null)[];

export const HEADER_SYNONYMS: Record<ImportField, readonly string[]> = {
  name: [
    "name", "customer", "customer name", "client", "client name", "company",
    "company name", "business name", "display name", "full name",
    "שם", "שם לקוח", "לקוח", "שם הלקוח", "שם העסק", "שם חברה", "חברה",
    "שם מלא", "שם תצוגה",
    // Morning / iCount: add confirmed export headers here.
  ],
  taxId: [
    "tax id", "vat", "vat number", "vat id", "business id", "company id",
    "registration number", "id number",
    "ח.פ", "חפ", "ע.מ", "עמ", "עוסק מורשה", "מספר עוסק", "ת.ז", "תז",
    "תעודת זהות", "מספר זהות", "מס' עוסק", "ח.פ/ע.מ", "מספר חברה",
    // The template's own header, so a filled-in template maps itself.
    "ח.פ / ע.מ / ת.ז",
  ],
  email: [
    "email", "e-mail", "mail", "email address",
    "אימייל", "מייל", "דואל", 'דוא"ל', "דואר אלקטרוני", "כתובת מייל",
  ],
  phone: [
    "phone", "telephone", "tel", "phone number", "work phone",
    "טלפון", "טל", "מספר טלפון", "טלפון משרד",
  ],
  mobile: [
    "mobile", "cell", "cellphone", "mobile phone",
    "נייד", "פלאפון", "סלולרי", "טלפון נייד",
  ],
  address: [
    "address", "street", "street address", "billing address", "address 1",
    "כתובת", "רחוב", "כתובת למשלוח", "כתובת לחיוב",
  ],
  city: ["city", "town", "עיר", "ישוב", "יישוב"],
  zip: ["zip", "zip code", "postal code", "postcode", "מיקוד"],
  country: ["country", "מדינה", "ארץ"],
  contactPerson: [
    "contact", "contact person", "contact name", "איש קשר", "שם איש קשר",
  ],
  notes: [
    "notes", "note", "comments", "remarks", "description",
    "הערות", "הערה", "תיאור",
  ],
};

/**
 * Lowercase, trim, drop `.` `"` `'` `-` `_` `/` (and the Hebrew geresh /
 * gershayim), strip bidi marks, and collapse whitespace. "ח.פ / ע.מ" and
 * "חפ עמ" therefore compare equal.
 */
export function normalizeHeader(raw: string): string {
  return raw
    .replace(/[‎‏‪-‮﻿]/g, "")
    .toLowerCase()
    .replace(/[."'\-_/׳״]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/ /g, "");
}

let synonymIndex: Map<string, ImportField> | null = null;

function getSynonymIndex(): Map<string, ImportField> {
  if (synonymIndex) return synonymIndex;
  const m = new Map<string, ImportField>();
  for (const field of IMPORT_FIELDS) {
    for (const s of HEADER_SYNONYMS[field]) {
      const k = normalizeHeader(s);
      // First field to claim a synonym keeps it (table order = priority).
      if (k && !m.has(k)) m.set(k, field);
    }
  }
  synonymIndex = m;
  return m;
}

export function matchHeader(header: string): ImportField | null {
  const k = normalizeHeader(header);
  if (!k) return null;
  return getSynonymIndex().get(k) ?? null;
}

/**
 * Suggest a mapping for a header row. A field is assigned to at most one
 * column — the first column whose header matches it.
 */
export function suggestMapping(headers: readonly string[]): ColumnMapping {
  const used = new Set<ImportField>();
  return headers.map((h) => {
    const f = matchHeader(h);
    if (!f || used.has(f)) return null;
    used.add(f);
    return f;
  });
}

export type MappingProblem =
  | { code: "missing_required"; field: ImportField }
  | { code: "duplicate_field"; field: ImportField };

export function checkMapping(mapping: ColumnMapping): MappingProblem[] {
  const problems: MappingProblem[] = [];
  const seen = new Set<ImportField>();
  for (const f of mapping) {
    if (!f) continue;
    if (seen.has(f)) problems.push({ code: "duplicate_field", field: f });
    seen.add(f);
  }
  for (const r of REQUIRED_FIELDS) {
    if (!seen.has(r)) problems.push({ code: "missing_required", field: r });
  }
  return problems;
}

export function isImportField(v: unknown): v is ImportField {
  return typeof v === "string" && (IMPORT_FIELDS as readonly string[]).includes(v);
}

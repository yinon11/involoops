/**
 * The "download failed rows" file: the original cells plus an `error`
 * column, so the user can fix the rows and upload the same file again.
 * Pure module.
 */

import { toCsvWithBom } from "./csv.ts";
import { columnLetter } from "./fields.ts";
import type { RowMessage } from "./validate.ts";

export interface FailedRow {
  raw: string[];
  error: string;
}

export function failedRowsCsv(headers: readonly string[], rows: readonly FailedRow[]): Buffer {
  const width = Math.max(headers.length, ...rows.map((r) => r.raw.length));
  const head = Array.from({ length: width }, (_, i) => headers[i] || columnLetter(i));
  const body = rows.map((r) => [...Array.from({ length: width }, (_, i) => r.raw[i] ?? ""), r.error]);
  return toCsvWithBom([[...head, "error"], ...body]);
}

const FIELD_LABELS: Record<string, { he: string; en: string }> = {
  name: { he: "שם", en: "name" },
  email: { he: "אימייל", en: "email" },
  phone: { he: "טלפון", en: "phone" },
  address: { he: "כתובת", en: "address" },
  taxId: { he: "מספר עוסק", en: "tax ID" },
  notes: { he: "הערות", en: "notes" },
};

/**
 * One line of text for the failed-rows `error` column. The wizard renders
 * messages from the dictionary; this file is read in Excel, so it carries
 * its own short wording in the importer's language.
 */
export function describeFailure(
  messages: readonly RowMessage[],
  locale: "he" | "en",
  dbError?: "name_conflict" | "write_failed",
): string {
  if (dbError === "name_conflict") {
    return locale === "he" ? "כבר קיים לקוח אחר בשם הזה" : "Another customer already has this name";
  }
  if (dbError === "write_failed") {
    return locale === "he" ? "השמירה נכשלה, נסו שוב" : "Could not be saved, try again";
  }
  const parts: string[] = [];
  for (const m of messages) {
    if (m.code === "missing_name") parts.push(locale === "he" ? "חסר שם לקוח" : "Customer name is missing");
    if (m.code === "too_long") {
      const label = FIELD_LABELS[m.field ?? ""]?.[locale] ?? m.field ?? "";
      parts.push(locale === "he" ? `הערך בשדה ${label} ארוך מדי` : `The ${label} value is too long`);
    }
  }
  return parts.join("; ");
}

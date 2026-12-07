/**
 * Cell cleaning and per-field normalisation for customer import.
 * Pure module.
 */

import { z } from "zod";

/** LRM, RLM, LRE/RLE/PDF/LRO/RLO and the BOM. */
const INVISIBLE_MARKS = /[‎‏‪-‮﻿]/g;

/**
 * Trim and strip bidi marks. Also undoes our own formula escaping: a
 * failed-rows CSV prefixes "'" to cells like "+972…", and the user is
 * expected to re-upload that file after fixing it.
 */
export function cleanCell(raw: string | undefined | null): string {
  if (raw == null) return "";
  let v = String(raw).replace(INVISIBLE_MARKS, "").trim();
  if (v.length > 1 && v[0] === "'" && "=+-@".includes(v[1])) v = v.slice(1);
  return v;
}

export function isBlankRow(cells: readonly string[]): boolean {
  return cells.every((c) => cleanCell(c) === "");
}

/**
 * Phone: keep digits and one leading "+". International numbers stay
 * international — the existing create-customer path stores phones
 * verbatim (no E.164 rewriting), so we don't invent a convention here.
 */
export function normalizePhone(raw: string): string {
  const v = cleanCell(raw);
  if (!v) return "";
  const plus = v.startsWith("+");
  const digits = v.replace(/\D/g, "");
  if (!digits) return "";
  return plus ? `+${digits}` : digits;
}

/** Same validator the public API uses for `email` (zod `.email()`). */
const emailSchema = z.string().email();

export function isValidEmail(v: string): boolean {
  return emailSchema.safeParse(v).success;
}

/**
 * Split a cell that may hold several addresses ("a@x.com; b@y.com").
 * Lowercased and trimmed; empties dropped.
 */
export function splitEmails(raw: string): string[] {
  return cleanCell(raw)
    // Angle brackets too, so "Dana <dana@x.co>" yields the address.
    .split(/[,;\s<>]+/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

/** Strip spaces and dashes (and dots, which some exports use). */
export function normalizeTaxId(raw: string): string {
  return cleanCell(raw).replace(/[\s\-.]/g, "");
}

/**
 * Israeli 9-digit ID / company number check digit (the ת.ז algorithm,
 * which ח.פ and ע.מ numbers also satisfy): weights 1,2,1,2…; digits of
 * each product summed; total divisible by 10.
 */
export function isValidIsraeliId(id: string): boolean {
  if (!/^\d{9}$/.test(id)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    let d = Number(id[i]) * ((i % 2) + 1);
    if (d > 9) d -= 9;
    sum += d;
  }
  return sum % 10 === 0;
}

export type TaxIdWarning = "tax_id_checksum" | "tax_id_length";

/**
 * Warnings only — foreign VAT numbers and legacy data exist, so nothing
 * here blocks a row. Values with letters are treated as foreign and not
 * checked.
 */
export function checkTaxId(id: string): TaxIdWarning | null {
  if (!id) return null;
  if (!/^\d+$/.test(id)) return null;
  if (id.length !== 9) return "tax_id_length";
  return isValidIsraeliId(id) ? null : "tax_id_checksum";
}

export function normalizeName(raw: string): string {
  return cleanCell(raw).replace(/\s+/g, " ");
}

/** Dedupe key for names: trimmed, single-spaced, case-insensitive. */
export function nameKey(name: string): string {
  return normalizeName(name).toLowerCase();
}

const ISRAEL = new Set(["israel", "ישראל", "il", "isr"]);

export function isIsrael(country: string): boolean {
  return ISRAEL.has(cleanCell(country).toLowerCase());
}

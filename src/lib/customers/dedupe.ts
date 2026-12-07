/**
 * Duplicate matching for customers, shared by the file import and the
 * bulk API. Pure module.
 *
 * Priority (first match wins):
 *   1. tax ID (spaces / dashes / dots stripped) when both sides have one
 *   2. else email (lowercased) when both sides have one
 *   3. else the exact name (trimmed, single-spaced, case-insensitive)
 *
 * The index is always built from one account's customers; it never sees
 * another tenant's rows.
 */

import { nameKey, normalizeTaxId } from "./import/normalize.ts";

export type MatchedBy = "tax_id" | "email" | "name";

export interface DedupeCandidate {
  name: string;
  email: string | null;
  taxId: string | null;
}

export class DedupeIndex<Id = string> {
  private byTax = new Map<string, Id>();
  private byEmail = new Map<string, Id>();
  private byName = new Map<string, Id>();

  add(id: Id, c: DedupeCandidate): void {
    const tax = c.taxId ? normalizeTaxId(c.taxId) : "";
    const email = c.email ? c.email.trim().toLowerCase() : "";
    const name = nameKey(c.name);
    if (tax && !this.byTax.has(tax)) this.byTax.set(tax, id);
    if (email && !this.byEmail.has(email)) this.byEmail.set(email, id);
    if (name && !this.byName.has(name)) this.byName.set(name, id);
  }

  find(c: DedupeCandidate): { id: Id; by: MatchedBy } | null {
    const tax = c.taxId ? normalizeTaxId(c.taxId) : "";
    if (tax) {
      const id = this.byTax.get(tax);
      if (id !== undefined) return { id, by: "tax_id" };
    }
    const email = c.email ? c.email.trim().toLowerCase() : "";
    if (email) {
      const id = this.byEmail.get(email);
      if (id !== undefined) return { id, by: "email" };
    }
    const name = nameKey(c.name);
    if (name) {
      const id = this.byName.get(name);
      if (id !== undefined) return { id, by: "name" };
    }
    return null;
  }
}

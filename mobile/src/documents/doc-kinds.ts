import type { Copy } from "@/constants/copy";
import type { OutboundRow } from "@/hooks/use-outbound";

/**
 * The documents the phone issues. Proforma is the "payment request" that an
 * Osek Patur uses instead of a tax invoice; credit notes and delivery notes
 * stay on the web.
 */
export const PHONE_DOC_TYPES = ["RECEIPT", "TAX_INVOICE", "TAX_INVOICE_RECEIPT", "PROFORMA"] as const;
export type PhoneDocType = (typeof PHONE_DOC_TYPES)[number];

export function isPhoneDocType(value: unknown): value is PhoneDocType {
  return typeof value === "string" && (PHONE_DOC_TYPES as readonly string[]).includes(value);
}

/** An Osek Patur may not issue tax invoices (VAT law §22). */
export function isExemptDealer(entityType: string | null | undefined): boolean {
  return entityType === "OSEK_PATUR";
}

export function allowedDocTypes(entityType: string | null | undefined): PhoneDocType[] {
  return isExemptDealer(entityType)
    ? ["RECEIPT", "PROFORMA"]
    : ["TAX_INVOICE_RECEIPT", "TAX_INVOICE", "RECEIPT", "PROFORMA"];
}

/** What "I got paid" issues for this business. */
export function gotPaidType(entityType: string | null | undefined): PhoneDocType {
  return isExemptDealer(entityType) ? "RECEIPT" : "TAX_INVOICE_RECEIPT";
}

/** What "I'm asking for payment" issues for this business. */
export function askPayType(entityType: string | null | undefined): PhoneDocType {
  return isExemptDealer(entityType) ? "PROFORMA" : "TAX_INVOICE";
}

/**
 * The one big button on Home: the document this business issues most, so a
 * person who opens the app twice a quarter lands on their own habit. With
 * no history yet, "I got paid" is the safest guess (receipts are what most
 * of our businesses issue).
 */
export function primaryDocType(
  entityType: string | null | undefined,
  rows: OutboundRow[] | null,
): PhoneDocType {
  const allowed = allowedDocTypes(entityType);
  const counts = new Map<PhoneDocType, number>();
  for (const row of rows ?? []) {
    if (row.status === "draft" || row.status === "voided") continue;
    if (!isPhoneDocType(row.document_type) || !allowed.includes(row.document_type)) continue;
    counts.set(row.document_type, (counts.get(row.document_type) ?? 0) + 1);
  }
  let best: PhoneDocType | null = null;
  for (const [type, count] of counts) {
    if (best === null || count > (counts.get(best) ?? 0)) best = type;
  }
  return best ?? gotPaidType(entityType);
}

export function newDocLabel(type: PhoneDocType, t: Copy): string {
  switch (type) {
    case "RECEIPT":
      return t.newReceipt;
    case "TAX_INVOICE":
      return t.newTaxInvoice;
    case "TAX_INVOICE_RECEIPT":
      return t.newInvoiceReceipt;
    case "PROFORMA":
      return t.newProforma;
  }
}

export function docTypeLabel(type: string, t: Copy): string {
  switch (type) {
    case "RECEIPT":
      return t.docReceipt;
    case "TAX_INVOICE":
      return t.docTaxInvoice;
    case "TAX_INVOICE_RECEIPT":
      return t.docTaxInvoiceReceipt;
    case "PROFORMA":
      return t.docProformaLong;
    case "CREDIT_INVOICE":
      return t.docCreditInvoice;
    default:
      return type;
  }
}

export interface RecentCustomer {
  id: string;
  name: string;
  lastType: PhoneDocType | null;
  lastTotal: number;
  currency: string;
}

/**
 * Customers billed lately, newest first, one entry each. Rows from a server
 * without `customer_id` are matched by name against the customer list.
 */
export function recentCustomers(
  rows: OutboundRow[] | null,
  customers: { id: string; name: string }[] | null,
  limit = 8,
): RecentCustomer[] {
  const byName = new Map((customers ?? []).map((customer) => [customer.name, customer.id]));
  const seen = new Set<string>();
  const out: RecentCustomer[] = [];
  for (const row of rows ?? []) {
    if (row.status === "voided" || !row.customer_name) continue;
    const id = row.customer_id ?? byName.get(row.customer_name);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      name: row.customer_name,
      lastType: isPhoneDocType(row.document_type) ? row.document_type : null,
      lastTotal: Number(row.total) || 0,
      currency: row.currency ?? "ILS",
    });
    if (out.length >= limit) break;
  }
  return out;
}

/** Route to the "What happened?" sheet, optionally for one customer. */
export function newDocumentHref(customerId?: string) {
  return customerId
    ? ({ pathname: "/new-document", params: { customer: customerId } } as const)
    : ("/new-document" as const);
}

/** Route straight to the form for one document type. */
export function invoiceFormHref(type: PhoneDocType, customerId?: string) {
  return {
    pathname: "/invoice/new",
    params: customerId ? { type, customer: customerId } : { type },
  } as const;
}

/**
 * What to print as the document's number.
 *
 * A fiscal number can be reserved before the document is issued — the Tax
 * Authority is asked with that number, and saying "don't issue" leaves the
 * draft in place so the same number is reused. Until the document is
 * issued, that number must not appear on the page or the PDF. It would
 * read as a finished invoice.
 */
/** Placeholder printed until a document is issued. The first 8 id characters. */
export function draftDocumentLabel(id: string): string {
  return `DRAFT-${id.slice(0, 8)}`;
}

/**
 * Header on `GET /api/invoice-pdf`. The open page reads it so the preview
 * can keep showing the file that just went out.
 */
export const INVOICE_PDF_KIND_HEADER = "X-Invoice-Pdf-Kind";

export function displayDocumentNumber(doc: {
  id: string;
  status: string | null | undefined;
  formattedNumber: string | null | undefined;
}): string {
  if ((doc.status ?? "draft") !== "draft" && doc.formattedNumber) {
    return doc.formattedNumber;
  }
  return draftDocumentLabel(doc.id);
}

/**
 * A send composed on the draft screen still names the document
 * `DRAFT-<id prefix>`. Swap that placeholder for the fiscal number
 * before the message leaves. Text that never used the placeholder
 * is left as the sender wrote it.
 */
export function withIssuedDocumentNumber(
  text: string,
  documentId: string,
  formattedNumber: string,
): string {
  const label = draftDocumentLabel(documentId);
  if (!formattedNumber || formattedNumber === label) return text;
  return text.split(label).join(formattedNumber);
}

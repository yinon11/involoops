import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { pickInvoiceAttachments } from "./pick-invoice-attachment.ts";
import type { AttachmentRef } from "./attachments.ts";

function att(filename: string, size = 100_000): AttachmentRef {
  return { attachmentId: filename, filename, mimeType: "", size };
}

const names = (list: AttachmentRef[]) => list.map((a) => a.filename);

describe("pickInvoiceAttachments", () => {
  test("a receipt PDF wins over a Wallet ticket and a calendar invite", () => {
    // The Luma event email of 2026-12-31: the .pkpass used to win, was
    // refused as unsupported, and the receipt was never read.
    const picked = pickInvoiceAttachments([
      att("SFS Launching 2027: GTM Conference.pkpass", 60_000),
      att("invite.ics", 2_000),
      att("Receipt - SFS Launching 2027: GTM Conference.pdf", 40_000),
    ]);
    assert.deepEqual(names(picked), [
      "Receipt - SFS Launching 2027: GTM Conference.pdf",
    ]);
  });

  test("an invoice still beats a receipt in the same email", () => {
    const picked = pickInvoiceAttachments([
      att("Receipt-2201.pdf"),
      att("Invoice-2201.pdf"),
    ]);
    assert.deepEqual(names(picked), ["Invoice-2201.pdf"]);
  });

  test("a Hebrew receipt beats a terms PDF", () => {
    const picked = pickInvoiceAttachments([
      att("terms.pdf", 300_000),
      att("קבלה 1042.pdf"),
    ]);
    assert.deepEqual(names(picked), ["קבלה 1042.pdf"]);
  });

  test("only unsupported files: list is returned unchanged for the error", () => {
    const input = [att("ticket.pkpass"), att("invite.ics")];
    assert.deepEqual(names(pickInvoiceAttachments(input)), names(input));
  });

  test("ZIPs are kept next to the winner", () => {
    const picked = pickInvoiceAttachments([
      att("batch.zip"),
      att("invoice.pdf"),
      att("logo.png", 5_000),
    ]);
    assert.deepEqual(names(picked), ["batch.zip", "invoice.pdf"]);
  });

  test("a single attachment passes through", () => {
    const input = [att("ticket.pkpass")];
    assert.deepEqual(pickInvoiceAttachments(input), input);
  });
});

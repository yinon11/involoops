import { test } from "node:test";
import assert from "node:assert/strict";
import {
  invoiceEmailLocaleFor,
  normalizeInvoiceEmailCopy,
  validateInvoiceEmailTemplate,
} from "./invoice-email-template-rules";

const ok = { subject: "Invoice {number} from {business}", body: "Hi {customer},\nattached." };

test("a template using only the offered fields is accepted", () => {
  assert.equal(validateInvoiceEmailTemplate(ok, "https://app.involoops.com"), null);
});

test("empty and oversized text is refused", () => {
  assert.equal(validateInvoiceEmailTemplate({ ...ok, subject: "" })?.code, "subject_required");
  assert.equal(validateInvoiceEmailTemplate({ ...ok, body: "" })?.code, "body_required");
  assert.equal(
    validateInvoiceEmailTemplate({ ...ok, subject: "x".repeat(201) })?.code,
    "subject_too_long",
  );
  assert.equal(
    validateInvoiceEmailTemplate({ ...ok, body: "x".repeat(2001) })?.code,
    "body_too_long",
  );
});

test("a placeholder we cannot fill is refused, and named", () => {
  assert.deepEqual(validateInvoiceEmailTemplate({ ...ok, body: "Total: {total}" }), {
    code: "unknown_placeholder",
    detail: "{total}",
  });
});

test("a link to another site is refused in the subject or the body", () => {
  assert.equal(
    validateInvoiceEmailTemplate({ ...ok, body: "Pay at https://evil.example.com/pay" })?.code,
    "outside_link",
  );
  assert.equal(
    validateInvoiceEmailTemplate({ ...ok, subject: "see www.evil.com" })?.code,
    "outside_link",
  );
  assert.equal(
    validateInvoiceEmailTemplate({ ...ok, body: "Questions? billing@mybusiness.co.il" }),
    null,
  );
});

test("the subject is kept to one line and the body trimmed", () => {
  assert.deepEqual(normalizeInvoiceEmailCopy("  a\r\nb  ", "  x\r\ny  "), {
    subject: "a b",
    body: "x\ny",
  });
  assert.deepEqual(normalizeInvoiceEmailCopy(undefined, 5), { subject: "", body: "" });
});

test("anything but English is looked up as Hebrew", () => {
  assert.equal(invoiceEmailLocaleFor("en"), "en");
  assert.equal(invoiceEmailLocaleFor("he"), "he");
  assert.equal(invoiceEmailLocaleFor(null), "he");
});

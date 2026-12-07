import assert from "node:assert/strict";
import test from "node:test";
import {
  displayDocumentNumber,
  draftDocumentLabel,
  withIssuedDocumentNumber,
} from "./display-number.ts";

const id = "6879c8c9-7a95-493d-a04a-632591baf833";

test("draft label is the placeholder the draft screen prints", () => {
  assert.equal(draftDocumentLabel(id), "DRAFT-6879c8c9");
  assert.equal(
    displayDocumentNumber({ id, status: "draft", formattedNumber: "2026-TIR-000017" }),
    "DRAFT-6879c8c9",
  );
});

test("a send composed on the draft screen names the issued number", () => {
  const subject = withIssuedDocumentNumber(
    "חשבונית DRAFT-6879c8c9 מאת TTP GO LTD",
    id,
    "2026-TIR-000017",
  );
  const body = withIssuedDocumentNumber(
    "שלום Eyal,\n\nמצורפת חשבונית DRAFT-6879c8c9 כקובץ PDF.\n",
    id,
    "2026-TIR-000017",
  );
  assert.equal(subject, "חשבונית 2026-TIR-000017 מאת TTP GO LTD");
  assert.equal(body, "שלום Eyal,\n\nמצורפת חשבונית 2026-TIR-000017 כקובץ PDF.\n");
});

test("a message that already names the document is left alone", () => {
  const text = "Invoice 2026-TIR-000017 from TTP GO LTD";
  assert.equal(withIssuedDocumentNumber(text, id, "2026-TIR-000017"), text);
  assert.equal(
    withIssuedDocumentNumber("DRAFT-aaaaaaaa is someone else", id, "2026-TIR-000017"),
    "DRAFT-aaaaaaaa is someone else",
  );
});

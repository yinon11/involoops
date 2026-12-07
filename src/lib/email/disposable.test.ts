import assert from "node:assert/strict";
import { test } from "node:test";

import { isDisposableEmail } from "./disposable.ts";

test("refuses throwaway inboxes, however they are written", () => {
  for (const email of [
    "latod@linuzer.com",
    "x@lazago.com",
    "A.User@MAILINATOR.COM",
    "x@inbox.mailinator.com",
    "x@yopmail.com.",
  ]) {
    assert.equal(isDisposableEmail(email), true, email);
  }
});

test("leaves ordinary addresses alone", () => {
  for (const email of [
    "dana@gmail.com",
    "dana@walla.co.il",
    "office@acme.co.il",
    "x@notmailinator.com",
    "x@mailinator.com.example.org",
    "no-at-sign",
    "",
  ]) {
    assert.equal(isDisposableEmail(email), false, email);
  }
});

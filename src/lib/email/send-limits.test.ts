import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  INVOICE_EMAIL_ENABLED,
  SEND_LIMITS,
  createSendLedger,
  findOutsideLink,
  reserveSend,
  safeDisplayName,
} from "./send-limits.ts";
import { isBlockedAccount } from "../auth/blocked-accounts.ts";

const NONE = {
  accountLastHour: 0,
  accountLastDay: 0,
  documentLastDay: 0,
  poolLastDay: 0,
};
const HOUR = 60 * 60 * 1000;
const T0 = Date.UTC(2026, 11, 1);

function burst(
  count: number,
  make: (i: number) => { userId: string; documentId: string | null; isNewAccount: boolean },
) {
  const ledger = createSendLedger(T0);
  let passed = 0;
  for (let i = 0; i < count; i++) {
    if (reserveSend(ledger, NONE, make(i), T0 + i).ok) passed++;
  }
  return passed;
}

describe("reserveSend", () => {
  test("one document blasted to many recipients stops after a few", () => {
    const passed = burst(1000, () => ({ userId: "a", documentId: "d", isNewAccount: false }));
    assert.equal(passed, SEND_LIMITS.perDocumentPerDay);
  });

  test("a new account cannot pass its daily limit across documents", () => {
    const passed = burst(1000, (i) => ({ userId: "a", documentId: `d${i}`, isNewAccount: true }));
    assert.equal(passed, SEND_LIMITS.newAccount.perDay);
  });

  test("many new accounts together stop at the shared pool", () => {
    const passed = burst(1000, (i) => ({ userId: `u${i}`, documentId: `d${i}`, isNewAccount: true }));
    assert.equal(passed, SEND_LIMITS.pool.newAccounts);
  });

  test("a used-up new-account pool does not stop older accounts", () => {
    const ledger = createSendLedger(T0);
    const full = { ...NONE, poolLastDay: SEND_LIMITS.pool.newAccounts };
    assert.equal(reserveSend(ledger, full, { userId: "n", documentId: "d", isNewAccount: true }, T0).ok, false);
    assert.equal(reserveSend(ledger, NONE, { userId: "o", documentId: "e", isNewAccount: false }, T0).ok, true);
  });

  test("an older account gets the hourly limit, then the daily one", () => {
    const ledger = createSendLedger(T0);
    let passed = 0;
    for (let hour = 0; hour < 6; hour++) {
      for (let i = 0; i < 40; i++) {
        const at = T0 + hour * (HOUR + 1000) + i;
        const ok = reserveSend(ledger, NONE, { userId: "a", documentId: `d${hour}-${i}`, isNewAccount: false }, at).ok;
        if (ok) passed++;
      }
      if (hour === 0) assert.equal(passed, SEND_LIMITS.account.perHour);
    }
    assert.equal(passed, SEND_LIMITS.account.perDay);
  });

  test("history from before a restart counts", () => {
    const ledger = createSendLedger(T0);
    const history = { ...NONE, accountLastDay: SEND_LIMITS.account.perDay };
    assert.equal(reserveSend(ledger, history, { userId: "a", documentId: "d", isNewAccount: false }, T0).ok, false);
  });
});

describe("findOutsideLink", () => {
  const app = "https://sandbox.example.test";

  test("finds the ways a link gets written", () => {
    for (const text of [
      "Reiniciar: https://email.send2026002.bestreach.com/c/abc",
      "go to www.evil.example now",
      "pay at evil-site.com/pay",
      "visit bit.ly/x1",
      "see evil.com.",
      "https://involoops.com.evil.net/login",
      "https://involoops.com@evil.net/",
      "ｅｖｉｌ.ｃｏｍ",
      "evil​.com",
    ]) {
      assert.notEqual(findOutsideLink(text, app), null, text);
    }
  });

  test("leaves ordinary invoice text alone", () => {
    for (const text of [
      "Invoice 2026-TI-000001 from Acme Ltd.",
      "Hi Dana,\nAttached is invoice-2026-TI-000001.pdf for 1,200.50 ILS.\nThanks, e.g. net 30.",
      "Questions? Write to billing@acme.co.il",
      "Pay here: https://involoops.com/pay/abc123",
      "https://sandbox.example.test/pay/abc123",
      "היי, מצורפת חשבונית 12 מאת העסק שלי בע\"מ. תודה!",
    ]) {
      assert.equal(findOutsideLink(text, app), null, text);
    }
  });
});

test("invoice email is switched on", () => {
  assert.equal(INVOICE_EMAIL_ENABLED, true);
});

test("a typed name cannot carry a link or a message", () => {
  assert.equal(safeDisplayName("  Dana   Cohen "), "Dana Cohen");
  assert.equal(safeDisplayName("Verify at https://evil.example/x"), null);
  assert.equal(safeDisplayName("a".repeat(200)), null);
  assert.equal(safeDisplayName("   "), null);
});

test("the abusive accounts are blocked and nobody else", () => {
  assert.equal(isBlockedAccount("2C397324-134E-4E06-9847-1966FB879A1F"), true);
  assert.equal(isBlockedAccount("f0ead9ee-c5ea-4849-93a8-266d8d625365"), true);
  assert.equal(isBlockedAccount("30a1e940-0000-0000-0000-000000000000"), false);
  assert.equal(isBlockedAccount(undefined), false);
});

test("daily limits: 5 and 20 per account, 50 and 100 shared", () => {
  assert.deepEqual(SEND_LIMITS.pool, { newAccounts: 50, olderAccounts: 100 });
  assert.equal(SEND_LIMITS.newAccount.perDay, 5);
  assert.equal(SEND_LIMITS.account.perDay, 20);
});

test("the send that uses the last of the day is reported, and so are later ones", () => {
  const ledger = createSendLedger(T0);
  const flags: (number | undefined)[] = [];
  for (let i = 0; i < 7; i++) {
    flags.push(reserveSend(ledger, NONE, { userId: "n", documentId: `d${i}`, isNewAccount: true }, T0 + i).dailyMax);
  }
  assert.deepEqual(flags, [undefined, undefined, undefined, undefined, 5, 5, 5]);
});

test("using up a shared allowance is reported, to those who fill it and after", () => {
  const ledger = createSendLedger(T0);
  const full = SEND_LIMITS.pool.newAccounts;
  const seen: (number | undefined)[] = [];
  const nearlyFull = { ...NONE, poolLastDay: full - 2 };
  for (let i = 0; i < 3; i++) {
    seen.push(reserveSend(ledger, nearlyFull, { userId: `p${i}`, documentId: `d${i}`, isNewAccount: true }, T0 + i).poolMax);
  }
  assert.deepEqual(seen, [undefined, full, full]);
});

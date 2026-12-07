import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { senderToReplyTo } from "./intake-reply-policy.ts";

const INBOX = "intake@example.com";

function reply(fromAddress: string | null, registered: string[]) {
  return senderToReplyTo({
    fromAddress,
    inboxAddress: INBOX,
    isRecognized: async (a) => registered.includes(a.toLowerCase()),
  });
}

describe("senderToReplyTo", () => {
  test("an unrecognised sender gets no reply", async () => {
    assert.equal(await reply("stranger@example.org", []), null);
    assert.equal(await reply("complaints@email-abuse.amazonses.com", []), null);
  });

  test("a recognised sender gets the reply", async () => {
    assert.equal(
      await reply(" User@Example.org ", ["user@example.org"]),
      "User@Example.org",
    );
  });

  test("no From address, no reply", async () => {
    assert.equal(await reply(null, []), null);
    assert.equal(await reply("  ", []), null);
  });

  test("automated addresses and the inbox are never answered", async () => {
    const all = [
      "noreply@example.org",
      "no-reply@example.org",
      "mailer-daemon@example.org",
      "postmaster@example.org",
      INBOX,
    ];
    for (const address of all) {
      assert.equal(await reply(address, all), null, address);
    }
  });

  test("a failed lookup sends nothing", async () => {
    await assert.rejects(
      senderToReplyTo({
        fromAddress: "user@example.org",
        inboxAddress: INBOX,
        isRecognized: async () => {
          throw new Error("db down");
        },
      }),
    );
  });
});

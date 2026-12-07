/**
 * Checks the help agent's action allowlist against the real MCP server and the
 * ticket rules. No database: it only lists tools.
 *   NODE_OPTIONS="--require ./scripts/stub-server-only.cjs" npx tsx scripts/verify-help-actions.ts
 */
process.env.AUTH_SECRET ??= "verify-help-actions";

import assert from "node:assert/strict";
import { mcp } from "../src/lib/mcp/handler";
import {
  HELP_ACTIONS,
  issueTicket,
  MAX_ARGS_CHARS,
  redeemTicket,
  summarize,
} from "../src/lib/help-agent/actions";

async function main() {
  const req = new Request("http://localhost/api/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });
  const res = await mcp.fetch(req, {
    authInfo: { token: "x", clientId: "x", scopes: [], extra: {} },
  });
  const raw = await res.text();
  const frame = raw.includes("data:")
    ? raw.split("\n").filter((l) => l.startsWith("data:")).pop()!.slice(5)
    : raw;
  const names: string[] = JSON.parse(frame).result.tools.map(
    (t: { name: string }) => t.name,
  );
  for (const [name, def] of Object.entries(HELP_ACTIONS)) {
    assert.ok(names.includes(name), `allowlisted tool ${name} is not an MCP tool`);
    // A team member acting-as the owner is gated only by these.
    assert.ok(def.caps.length > 0, `${name} has no team capability`);
    if (def.kind !== "read") {
      assert.ok(
        def.caps.some((c) => c.startsWith("manage_")),
        `${name} changes data but needs no manage_ capability`,
      );
    }
  }

  // The dialog shows every signed field, labelled, or refuses.
  const s = await summarize("u1", "create_customer", { notes: "x".repeat(900), name: "Acme", phone: null }, "he");
  assert.ok(s.ok, "summary");
  if (s.ok) {
    const keys = s.summary.lines.map((l) => l.key);
    assert.deepEqual(keys, ["שם", "טלפון", "הערות"], "fixed order, free text last, cleared shown");
    assert.equal(s.summary.lines[1].value, "(יימחק)", "a cleared field is shown");
    assert.equal(s.summary.lines[2].value.length, 900, "value not cut");
  }
  const fake = await summarize("u1", "create_customer", { name: "a", "סה״כ": "100" }, "he");
  assert.deepEqual(fake, { ok: false, error: "unknown_field", field: "סה״כ" }, "undeclared key is refused");
  const fakeLine = await summarize("u1", "create_outbound_invoice_draft", { items: [{ description: "a", quantity: 1, unit_price: 1, total: 1, note: "x" }] }, "en");
  assert.deepEqual(fakeLine, { ok: false, error: "unknown_field", field: "items[1].note" }, "undeclared nested key is refused");
  const big = await summarize("u1", "create_customer", { name: "x".repeat(MAX_ARGS_CHARS) }, "en");
  assert.deepEqual(big, { ok: false, error: "too_large" }, "too large is refused");
  const many = await summarize("u1", "create_customer", { name: "a", notes: Array.from({ length: 100 }, (_, i) => `n${i}`) }, "en");
  assert.deepEqual(many, { ok: false, error: "too_large" }, "too many lines is refused");

  const args = { b: 2, a: { y: 1, x: 2 } };
  const t = issueTicket("u1", "create_customer", args);
  assert.equal(redeemTicket(t, "u2", "create_customer", args), false, "other user");
  assert.equal(redeemTicket(t, "u1", "create_customer", args, "member"), false, "other team member");
  assert.equal(redeemTicket(t, "u1", "update_customer", args), false, "other tool");
  assert.equal(redeemTicket(t, "u1", "create_customer", { ...args, b: 3 }), false, "other args");
  assert.equal(redeemTicket(t + "x", "u1", "create_customer", args), false, "tampered");
  assert.equal(redeemTicket(t, "u1", "create_customer", { a: { x: 2, y: 1 }, b: 2 }), true, "key order");
  assert.equal(redeemTicket(t, "u1", "create_customer", args), false, "single use");
  console.log(`ok: ${Object.keys(HELP_ACTIONS).length} actions, ${names.length} MCP tools`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

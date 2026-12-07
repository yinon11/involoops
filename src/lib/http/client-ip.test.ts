import assert from "node:assert/strict";
import { test } from "node:test";

import { trustedClientIp } from "./client-ip.ts";

const h = (values: Record<string, string>) => new Headers(values);
const CF = "172.68.1.10";

test("a client-written X-Forwarded-For entry is never the answer", () => {
  assert.equal(trustedClientIp(h({ "x-forwarded-for": "1.2.3.4, 203.0.113.9" })), "203.0.113.9");
  assert.equal(trustedClientIp(h({ "x-forwarded-for": "203.0.113.9" })), "203.0.113.9");
});

test("behind Cloudflare, CF-Connecting-IP names the client", () => {
  assert.equal(trustedClientIp(h({ "x-forwarded-for": `9.9.9.9, ${CF}`, "cf-connecting-ip": "198.51.100.7" })), "198.51.100.7");
  assert.equal(trustedClientIp(h({ "x-forwarded-for": `::ffff:${CF}`, "cf-connecting-ip": "2001:db8::1" })), "2001:db8::1");
});

test("CF-Connecting-IP from a direct connection is ignored", () => {
  assert.equal(trustedClientIp(h({ "x-forwarded-for": "203.0.113.9", "cf-connecting-ip": "198.51.100.7" })), "203.0.113.9");
});

test("garbage falls back", () => {
  assert.equal(trustedClientIp(h({ "x-forwarded-for": "not-an-ip" })), "unknown");
  assert.equal(trustedClientIp(h({ "x-real-ip": "203.0.113.9" })), "203.0.113.9");
  assert.equal(trustedClientIp(h({})), "unknown");
});

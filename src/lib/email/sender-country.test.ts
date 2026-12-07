import assert from "node:assert/strict";
import { test } from "node:test";

import { senderCountry } from "./sender-country.ts";

const h = (values: Record<string, string>) => new Headers(values);
const VIA_CLOUDFLARE = "172.68.1.10";

test("believes the country when Cloudflare made the connection", () => {
  assert.equal(senderCountry(h({ "x-forwarded-for": VIA_CLOUDFLARE, "cf-ipcountry": "IL" })), "IL");
  assert.equal(senderCountry(h({ "x-forwarded-for": "2606:4700::6810:1", "cf-ipcountry": "us" })), "US");
  assert.equal(senderCountry(h({ "x-forwarded-for": `::ffff:${VIA_CLOUDFLARE}`, "cf-ipcountry": "IL" })), "IL");
});

test("ignores a country written by someone connecting directly", () => {
  assert.equal(senderCountry(h({ "x-forwarded-for": "130.117.6.7", "cf-ipcountry": "IL" })), null);
  // A client-chosen first entry does not make a direct connection trusted.
  assert.equal(senderCountry(h({ "x-forwarded-for": `${VIA_CLOUDFLARE}, 130.117.6.7`, "cf-ipcountry": "IL" })), null);
  assert.equal(senderCountry(h({ "cf-ipcountry": "IL" })), null);
});

test("unknown and Tor are not a country", () => {
  for (const value of ["", "T1", "ISR"]) {
    assert.equal(senderCountry(h({ "x-forwarded-for": VIA_CLOUDFLARE, "cf-ipcountry": value })), null, value);
  }
});

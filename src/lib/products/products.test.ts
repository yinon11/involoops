/**
 * Saved items: field rules, the price a document line gets, search,
 * duplicate matching and the spreadsheet import / export.
 *
 *   npm run test:products
 */

import assert from "node:assert/strict";
import test from "node:test";
import {
  isValidBarcode,
  lineUnitPriceFor,
  lineUnitPriceInCurrency,
  normalizeProduct,
  parsePrice,
  priceBothWays,
  ProductDedupeIndex,
  searchProducts,
} from "./rules.ts";
import {
  planProductImport,
  PRODUCT_TEMPLATE_EXAMPLES,
  productSheetRows,
  type ProductSheetLabels,
} from "./import-file.ts";

const cents = (n: number) => Math.round(n * 100) / 100;

test("barcode check digit", () => {
  assert.equal(isValidBarcode("7290000000008"), true); // EAN-13
  assert.equal(isValidBarcode("7290000000009"), false);
  assert.equal(isValidBarcode("036000291452"), true); // UPC-A
  assert.equal(isValidBarcode("96385074"), true); // EAN-8
  assert.equal(isValidBarcode("12345"), false);
});

test("price parsing", () => {
  assert.equal(parsePrice("1,234.50"), "1234.50");
  assert.equal(parsePrice("₪ 99"), "99.00");
  assert.equal(parsePrice("12,5"), "12.50");
  assert.equal(parsePrice(""), "");
  assert.equal(parsePrice("abc"), null);
  assert.equal(parsePrice("-5"), null);
});

test("normalizeProduct cleans and reports every problem", () => {
  const ok = normalizeProduct({ name: "  Blue   shirt ", sku: " sh-1 ", barcode: "7290-0000-00008", unitPrice: "100" });
  assert.ok(ok.ok);
  assert.equal(ok.value.name, "Blue shirt");
  assert.equal(ok.value.sku, "sh-1");
  assert.equal(ok.value.barcode, "7290000000008");
  assert.equal(ok.value.unitPrice, "100.00");
  assert.equal(ok.value.currency, "ILS");
  assert.equal(ok.value.kind, "service");

  const bad = normalizeProduct({ name: " ", sku: "x".repeat(21), barcode: "123", unitPrice: "x" });
  assert.ok(!bad.ok);
  assert.deepEqual(bad.errors.sort(), ["barcode_invalid", "name_required", "price_invalid", "sku_too_long"]);

  // "Includes VAT" means nothing without a price.
  const noPrice = normalizeProduct({ name: "A", priceIncludesVat: true });
  assert.ok(noPrice.ok);
  assert.equal(noPrice.value.priceIncludesVat, false);
});

test("a price including VAT goes on the line before VAT and totals back", () => {
  const shelf = { unitPrice: "100.00", priceIncludesVat: true };
  assert.equal(lineUnitPriceFor(shelf, 18), 84.7458);
  // No VAT on the document: the saved price is what the customer pays.
  assert.equal(lineUnitPriceFor(shelf, 0), 100);
  assert.equal(lineUnitPriceFor({ unitPrice: "100.00", priceIncludesVat: false }, 18), 100);
  assert.equal(lineUnitPriceFor({ unitPrice: null, priceIncludesVat: true }, 18), null);

  // The document's arithmetic: lines rounded to cents, VAT on the exact sum.
  for (const [price, qty] of [["100.00", 1], ["100.00", 3], ["100.00", 7], ["9.99", 3], ["59.90", 12], ["1.00", 1]] as const) {
    const unit = lineUnitPriceFor({ unitPrice: price, priceIncludesVat: true }, 18)!;
    const subtotal = cents(qty * unit);
    const vat = cents(qty * unit * 0.18);
    assert.equal(cents(subtotal + vat), cents(Number(price) * qty), `${qty} x ${price}`);
  }
});

test("a price saved in another currency is converted through the shekel", () => {
  const rates = { USD: 3.5, EUR: 4 };
  const usd = { unitPrice: "120.00", priceIncludesVat: false, currency: "USD" };
  assert.equal(lineUnitPriceInCurrency(usd, 18, "USD", rates), 120);
  assert.equal(lineUnitPriceInCurrency(usd, 18, "ILS", rates), 420);
  assert.equal(lineUnitPriceInCurrency(usd, 18, "EUR", rates), 105);
  const ils = { unitPrice: "118.00", priceIncludesVat: true, currency: "ILS" };
  assert.equal(lineUnitPriceInCurrency(ils, 18, "ILS", undefined), 100);
  assert.equal(lineUnitPriceInCurrency(ils, 18, "EUR", rates), 25);
  assert.equal(lineUnitPriceInCurrency(ils, 0, "USD", rates), 33.71);
  // No rate, no guess.
  assert.equal(lineUnitPriceInCurrency(usd, 18, "ILS", {}), null);
  assert.equal(lineUnitPriceInCurrency(usd, 18, "GBP", rates), null);
  assert.equal(lineUnitPriceInCurrency({ ...usd, unitPrice: null }, 18, "ILS", rates), null);
});

test("price shown both ways", () => {
  assert.deepEqual(priceBothWays({ unitPrice: "100", priceIncludesVat: true }, 18), { beforeVat: 84.75, withVat: 100 });
  assert.deepEqual(priceBothWays({ unitPrice: "100", priceIncludesVat: false }, 18), { beforeVat: 100, withVat: 118 });
});

test("search ranks an exact code first and keeps the caller's order within a rank", () => {
  const list = [
    { name: "Shirt blue", description: null, sku: "SH-1", barcode: "7290000000008" },
    { name: "T-shirt", description: null, sku: "TS", barcode: null },
    { name: "Shoes", description: "sh-1 lookalike", sku: null, barcode: null },
  ];
  assert.deepEqual(searchProducts(list, "sh-1", 8).map((p) => p.name), ["Shirt blue", "Shoes"]);
  assert.deepEqual(searchProducts(list, "7290000000008", 8).map((p) => p.name), ["Shirt blue"]);
  assert.deepEqual(searchProducts(list, "sh", 8).map((p) => p.name), ["Shirt blue", "Shoes", "T-shirt"]);
  assert.equal(searchProducts(list, "", 2).length, 2);
  assert.equal(searchProducts(list, "zzz", 8).length, 0);
});

test("duplicates: SKU, then barcode, then name unless the codes disagree", () => {
  const index = new ProductDedupeIndex<string>();
  index.add("a", { name: "Shirt", sku: "A", barcode: null });
  assert.deepEqual(index.find({ name: "Other", sku: "a", barcode: null }), { id: "a", by: "sku" });
  assert.deepEqual(index.find({ name: " shirt ", sku: null, barcode: null }), { id: "a", by: "name" });
  assert.equal(index.find({ name: "Shirt", sku: "B", barcode: null }), null);
});

const LABELS: ProductSheetLabels = {
  fields: {
    name: "שם", sku: "מק״ט", barcode: "ברקוד", description: "הטקסט במסמך", price: "מחיר",
    priceIncludesVat: "המחיר כולל מע״מ", currency: "מטבע", unit: "יחידה", kind: "סוג", active: "פעיל",
  },
  kinds: { service: "שירות", goods: "מוצר" },
  yes: "כן",
  no: "לא",
};
const EN_LABELS: ProductSheetLabels = {
  fields: {
    name: "Name", sku: "SKU", barcode: "Barcode", description: "Text on the document", price: "Price",
    priceIncludesVat: "Price includes VAT", currency: "Currency", unit: "Unit", kind: "Type", active: "Active",
  },
  kinds: { service: "Service", goods: "Goods" },
  yes: "Yes",
  no: "No",
};

test("an exported sheet imports back unchanged, in both languages", () => {
  const archived = { ...PRODUCT_TEMPLATE_EXAMPLES[0], name: "Old", sku: "OLD", active: false };
  for (const labels of [LABELS, EN_LABELS]) {
    const rows = productSheetRows([...PRODUCT_TEMPLATE_EXAMPLES, archived], labels);
    const planned = planProductImport(rows);
    assert.ok(planned.ok);
    assert.deepEqual(planned.plan.problems, []);
    assert.ok(planned.plan.columns.every((c) => c.field), "every exported column is recognised");
    assert.deepEqual(
      planned.plan.valid.map((v) => v.product),
      [...PRODUCT_TEMPLATE_EXAMPLES, archived],
    );
  }
});

test("import: foreign headers, problems and in-file duplicates", () => {
  const planned = planProductImport([
    [],
    ["קוד פריט", "שם פריט", "מחיר כולל מע\"מ", "Stock", "סוג"],
    ["A1", "חולצה", "₪118", "4", "מוצר"],
    ["", "", "", "", ""],
    ["a1", "חולצה אחרת", "50", "1", ""],
    ["B2", "", "10", "", ""],
    ["C3", "ייעוץ", "abc", "", "weird"],
    ["D4", "ייעוץ", "", "", "שירות"],
  ]);
  assert.ok(planned.ok);
  const { plan } = planned;
  assert.deepEqual(plan.columns.map((c) => c.field), ["sku", "name", "price", null, "kind"]);
  assert.equal(plan.valid.length, 2);
  assert.deepEqual(
    { ...plan.valid[0].product },
    {
      name: "חולצה", description: null, sku: "A1", barcode: null, unitPrice: "118.00",
      priceIncludesVat: true, currency: "ILS", unit: null, kind: "goods", active: true,
    },
  );
  assert.equal(plan.valid[0].row, 3);
  // No price: "includes VAT" is dropped with it.
  assert.equal(plan.valid[1].product.priceIncludesVat, false);
  assert.deepEqual(plan.problems, [
    { row: 5, codes: ["duplicate_in_file"], duplicateOf: 3 },
    { row: 6, codes: ["name_required"] },
    { row: 7, codes: ["price_invalid", "kind_invalid"] },
  ]);
});

test("import: a before-VAT price column wins over an including-VAT one", () => {
  const planned = planProductImport([
    ["Name", "Price", "Price including VAT"],
    ["Hour", "100", "118"],
  ]);
  assert.ok(planned.ok);
  assert.deepEqual(planned.plan.columns.map((c) => c.field), ["name", "price", null]);
  assert.equal(planned.plan.valid[0].product.unitPrice, "100.00");
  assert.equal(planned.plan.valid[0].product.priceIncludesVat, false);
});

test("import: file-level refusals", () => {
  assert.deepEqual(planProductImport([[], [""]]), { ok: false, error: "empty_file" });
  assert.deepEqual(planProductImport([["Price"], ["5"]]), { ok: false, error: "no_name_column" });
  const many = [["Name"], ...Array.from({ length: 5001 }, (_, i) => [`item ${i}`])];
  assert.deepEqual(planProductImport(many), { ok: false, error: "too_many_rows" });
});

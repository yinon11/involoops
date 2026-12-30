# Spec 04 — Endpoint Catalog

> Definitive contracts for v1. Each entry lists method, path, required scopes, idempotency requirement, and notes on the action it wraps.

## Conventions recap

- All paths are under `/api/v1`.
- Every endpoint requires `Authorization: Bearer ...`.
- "Scopes" lists the **required** scope; other scopes are ignored.
- "Idempotent?" — `req` = `Idempotency-Key` header required; `opt` = supported but not required; `n/a` = read-only.
- "Wraps" — the existing server action that runs the business logic. The route handler authenticates, validates the body (Zod), calls the action, serializes the result.

---

## Health & meta

### `GET /health`
- Scopes: none (public).
- Returns `{ "status": "ok", "version": "1.0.0", "request_id": "..." }`.
- Used by load balancer probes; deliberately cheap.

### `GET /me`
- Scopes: `me:read`.
- Returns the user, plan, scopes on the calling key, and current usage:
  ```json
  {
    "user": { "id": "...", "email": "...", "name": "...", "display_currency": "ILS" },
    "business_entity": { "id": "...", "legal_name": "...", "osek_murshe": "..." },
    "api_key": { "id": "...", "name": "Production", "mode": "live", "scopes": ["..."] },
    "plan": { "id": "pro", "daily_quota": 100000 },
    "usage_today": { "requests": 8421, "extractions": 12 }
  }
  ```

### `GET /openapi.json`
- Scopes: none (public).
- The full OpenAPI 3.1 spec, generated from the Zod schemas at build time. See Spec 07.

---

## Business entity

### `GET /business-entity`
- Scopes: `me:read`. Returns the calling user's entity (one per user today).
- The response includes `tax_authority`, the entity's connection to the Israel Tax Authority invoice model, so a client can show whether issuing will work without sending the user to the web app to check:

```json
{
  "object": "business_entity",
  "legal_name": "…",
  "tax_authority": {
    "object": "tax_authority_connection",
    "connected": true,
    "state": "connected",
    "environment": "PROD",
    "authorized_at": "2026-08-02T09:14:00.000Z",
    "expires_at": "2026-10-31T09:14:00.000Z",
    "days_until_expiry": 12,
    "last_error_code": null
  }
}
```

| Field | Notes |
|---|---|
| `connected` | True for `connected` and `expiring_soon` — the states in which the entity can request allocation numbers. Branch on this, not on `state`. |
| `state` | `not_connected` (never authorized), `pending` (authorization started in the browser, never finished), `connected`, `expiring_soon` (refresh token lapses within 14 days — the same window the onboarding UI uses), `expired`, `revoked`, `error`. |
| `environment` | `UAT` or `PROD`, from `SHAAM_ENV`. The connection is per environment, so a sandbox deployment reports its own. |
| `expires_at` | When the refresh token lapses: 90 days from the grant, pushed out by each successful refresh. |
| `last_error_code` | Upstream code from the last failed token exchange. For support, not for display. |

Read-only. Authorizing and re-authorizing both run through gov.il's "הרשאה לפעולות דיגיטליות" flow in a browser and cannot be driven over this API — a client in the `expired` / `revoked` / `not_connected` states should link the user to Settings → ITA integration.

An `ACTIVE` row whose refresh token has already lapsed reports `expired`: `shaam-expire-scan` only flips the status once a day, and the dates are the truth in between. Implementation: `src/lib/shaam/connection-state.ts`.

---

## Outbound invoices (the invoice generator)

### `GET /outbound-invoices`
- Scopes: `outbound:read`.
- Filters: `status`, `document_type`, `customer_id`, `tax_year`, `date_from`, `date_to`, `shaam_status`, `q` (free-text on customer name + invoice number).
- Sort: `-invoice_date` (default), `-created_at`, `-total`.
- Cursor pagination (limit 50, max 200).
- Wraps `getOutboundInvoices(filters)`.

### `POST /outbound-invoices`
- Scopes: `outbound:write`. Idempotency: `req`.
- Body:
  ```json
  {
    "document_type": "tax_invoice",
    "customer_id": "uuid",
    "template_id": "uuid",
    "invoice_date": "2026-04-20",
    "due_date": "2026-05-20",
    "language": "he",
    "currency": "ILS",
    "vat_rate": "0.18",
    "items": [
      { "description": "Consulting — April", "quantity": "10", "unit_price": "450.00" }
    ],
    "notes": "Net-30."
  }
  ```
- Server computes line totals, subtotal, vat, total. Status starts as `draft`.
- Wraps `createOutboundInvoice()`.
- Returns `201` with the full document.

- A line may name the saved item it came from: `productId` (an id from `GET /products`) or `sku`. It is a reference only — `description` and `unitPrice` are still sent by the caller (use the product's `line_unit_price`), and may differ from the saved item for this one document. The reference must belong to the account; an unknown one is `422 validation_failed`. The SKU is stored on the line and never printed.

### `GET /outbound-invoices/{id}`
- Scopes: `outbound:read`.

### `PATCH /outbound-invoices/{id}`
- Scopes: `outbound:write`. Idempotency: `opt`. `If-Match: <version>` recommended.
- Allowed only when `status = "draft"`. Returns `409 document_immutable` otherwise.
- Wraps `updateOutboundInvoiceDraft()`.

### `DELETE /outbound-invoices/{id}`
- Scopes: `outbound:write`.
- Soft-deletes drafts only. A draft that already holds a number (an issue the Tax Authority refused) returns `409 document_immutable`: issue it, or cancel it through the refusal options. Wraps `deleteOutboundInvoice()`.

### `POST /outbound-invoices/{id}/issue`
- Scopes: `outbound:issue`. Idempotency: `req`.
- Allocates the next gapless number, computes signature, appends audit entry, flips status → `issued`. Returns the document with `formatted_number`, `pdf_url` (signed, 5-min TTL), `version` bumped.
- Concurrency: serialized per `(business_entity, document_type, tax_year)`. Returns `429 issue_path_busy` when the per-entity issue limit is hit.
- Period-locked invoice dates → `409 period_locked`.
- Wraps `issueOutboundInvoice()`.

### `POST /outbound-invoices/{id}/send`
- Scopes: `outbound:issue`. Idempotency: `req`.
- Body: `{ "to": ["client@example.com"], "cc": ["..."], "subject": "...", "body": "..." }` — all optional; defaults computed from the customer + template.
- Sends via SES, sets status → `sent` (if not already).
- Returns the message id and the resulting status.

### `POST /outbound-invoices/{id}/mark-paid`
- Scopes: `outbound:issue`. Idempotency: `req`.
- Body: `{ "paid_at": "2026-04-22", "payments": [...] }`.
- Wraps `updateOutboundInvoiceStatus(id, "paid", payments)`.

### `POST /outbound-invoices/{id}/void`
- Scopes: `outbound:issue`. Idempotency: `req`.
- Body: `{ "reason": "..." }`.
- Receipts, proformas and delivery notes only. A tax invoice, tax invoice-receipt or credit invoice returns `422 cannot_void_document_type`: cancel it with a credit note (below).

### `POST /outbound-invoices/{id}/credit-note`
- Scopes: `outbound:issue`. Idempotency: `req`.
- Issues a reverse charge against the source document. Body lets caller specify partial amounts.
- Wraps `issueCreditNote()`. Updates the source's `net_of_credits_amount`.

### `GET /outbound-invoices/{id}/pdf`
- Scopes: `outbound:read`.
- Returns `{ "url": "https://involoops.com/api/v1/outbound-invoices/{id}/pdf/file?token=...", "expires_in_seconds": 300 }`. The link streams the PDF from the app and expires after 5 minutes. No Authorization header is required on that second GET.

### `GET /outbound-invoices/{id}/audit`
- Scopes: `audit:read`.
- Returns the document's audit timeline (Spec 02 in `ita-compliance/`). Cursor paginated.

---

## Customers

### `GET /customers`
- Scopes: `customers:read`. Filters: `q` (name/email), `tax_id`. Sort: `-created_at`.

### `POST /customers`
- Scopes: `customers:write`. Idempotency: `req`.
- Body: `{ name, email?, phone?, address?, tax_id?, notes? }`.
- Unique on `(user_id, name)` — duplicates return `409 conflict` with the existing id.

### `POST /customers/bulk`
- Scopes: `customers:write`. Idempotency: `req`. Counts as **one** request against the rate limit.
- Body: `{ customers: [ { name, email?, phone?, address?, tax_id?, notes? }, … ], on_duplicate?: "skip" | "update" }` — 1 to **500** items; 501+ is `422 validation_failed`.
- Each item is validated like `POST /customers`, on its own: a bad item is `failed` with its `errors`, the rest still go through.
- Duplicates are matched against the account's customers, and against earlier items in the same request, by `tax_id` (spaces, dashes and dots ignored), else `email` (case-insensitive), else `name` (trimmed, case-insensitive). First match wins; never across accounts.
- `on_duplicate: "skip"` (default) leaves the existing customer unchanged. `"update"` overwrites its fields with the item's **non-empty** values; omitted or empty fields never blank existing data.
- Response `200`: `{ object: "bulk_result", on_duplicate, summary: { created, updated, skipped, failed }, data: [ { index, status: "created" | "updated" | "skipped" | "failed", id?, matched_by?, error? } ] }`, one entry per item in input order. `matched_by` is `tax_id`, `email`, `name`, or `earlier_item`.

### `GET / PATCH / DELETE /customers/{id}`
- Standard CRUD. `DELETE` blocks if the customer is referenced by any outbound invoice (return `409 in_use`); use soft-delete or merge.

## Products (saved items)

The products and services a business sells, kept so a document line can be filled from them. One price in one currency per product.

### `GET /products`
- Scopes: `products:read`. Filters: `q` (name, SKU, barcode or description), `include_archived` (default `false`). Sort: `-created_at`.
- Each product: `{ id, name, description, sku, barcode, unit_price, price_includes_vat, currency, unit, kind, active, line_unit_price, created_at, updated_at }`.
- `unit_price` is the price as saved; `price_includes_vat` says whether it includes VAT. `line_unit_price` is the before-VAT price to put on a document line that carries VAT (4 decimals when converted, so the document total comes back to the saved price). On a document without VAT, use `unit_price`.

### `POST /products`
- Scopes: `products:write`. Idempotency: `req`.
- Body: `{ name, description?, sku?, barcode?, unit_price?, price_includes_vat?, currency?, unit?, kind? }`. `kind` is `service` (default) or `goods`; `currency` defaults to `ILS`.
- `sku` (20 characters at most, compared case-insensitively) and `barcode` (EAN-8, UPC-A, EAN-13 or GTIN-14 with a valid check digit) are each unique per account: a clash is `409 conflict`. Names need not be unique.

### `POST /products/bulk`
- Scopes: `products:write`. Idempotency: `req`. Counts as **one** request against the rate limit.
- Body: `{ products: [ … ], on_duplicate?: "skip" | "update" }` — 1 to **500** items in the `POST /products` shape.
- Duplicates are matched against the account's products and earlier items in the request by `sku`, else `barcode`, else exact `name` (a name does not match when the two carry different codes). `"update"` writes the item's non-empty values only.
- Response `200`: same `bulk_result` shape as `POST /customers/bulk`; `matched_by` is `sku`, `barcode`, `name` or `earlier_item`.

### `GET / PATCH / DELETE /products/{id}`
- `PATCH` takes any of the create fields plus `active`. `DELETE` archives (`active: false`): a product is never removed, since document lines refer to it. Archived products are hidden from the document form and from `GET /products` unless `include_archived=true`.

---

## Templates

### `GET /invoice-templates`, `POST`, `GET /{id}`, `PATCH /{id}`, `DELETE /{id}`
- Scopes: `templates:read` / `templates:write`.
- Body fields: `name`, `default_currency`, `default_language`, `design` (JSONB pass-through; documented separately for stability).
- Wraps `getTemplates`, `upsertTemplate`, `deleteTemplate`.

---

## Books summary

### `GET /books`
- Scopes: `invoices:read`.
- How close this month's bookkeeping is to done. Separate from `/dashboard` on purpose: that endpoint answers what the business earned and spent, this one answers what the paperwork is still missing.
- Do **not** derive these by paging `/invoices` — the answer would only cover the rows you fetched.

```json
{
  "object": "books_summary",
  "currency": "ILS",
  "month": "2026-10",
  "readiness_percent": 72,
  "documents_total": 18,
  "documents_complete": 13,
  "documents_to_go": 5,
  "vat_reclaimable": 1284.6,
  "month_expenses": 9420.5,
  "needs_review_count": 7,
  "capture_streak_days": 4,
  "capture_days": [
    { "date": "2026-10-13", "count": 0 },
    { "date": "2026-10-14", "count": 2 },
    { "date": "2026-10-15", "count": 1 },
    { "date": "2026-10-16", "count": 1 },
    { "date": "2026-10-17", "count": 3 },
    { "date": "2026-10-18", "count": 1 },
    { "date": "2026-10-19", "count": 0 }
  ]
}
```

Definitions — all of them deliberate, because this endpoint replaces a client-side pass that had to approximate:

| Field | Definition |
|---|---|
| scope | The expense side only: `type = expense`, excluding the mirror rows of documents this business issued. Income has no input VAT to reclaim and no category to fill in. |
| `month` | Israel civil calendar. A document falls in it by its own date, falling back to its capture date when the extractor never found one. |
| `documents_total` | Documents in the month, **rejected ones excluded** — a rejected row can never become complete, so counting it would cap readiness below 100% for the rest of the month. |
| `documents_complete` | Approved, with an `expense_category`, a `vat_amount` (zero is a value), a document date, and a total above zero. |
| `readiness_percent` | `documents_complete / documents_total`, floored to a whole percent, 0 when the month is empty. Reads 100 only when `documents_to_go` is 0. Trust the counts over the percentage. |
| `vat_reclaimable` | Sum of `vat_amount × vat_credit_percent` over the month, converted to `currency`. Documents still being read (`status = processing`) are excluded. Partial-credit categories such as private-vehicle fuel sit at 66%, so this is lower than a plain sum of VAT. |
| `month_expenses` | The month's expenses in **any** status. `/dashboard`'s `money_out` counts approved rows only — the two figures are both correct and not interchangeable. |
| `needs_review_count` | Documents in **any** month that are neither processing nor rejected and not complete. This is a badge count, not a month figure. |
| `capture_streak_days` | Consecutive Israel-calendar days up to today with at least one capture. Today being empty does not break a streak that ran through yesterday. Income uploads count; issued-document mirrors do not. |
| `capture_days` | The last 7 Israel days, oldest first, zero-filled. The last entry is today. |

Calendar days are Israel civil days throughout (`src/lib/datetime/today.ts`). A UTC boundary would put anything captured between midnight and 02:00/03:00 local on the previous day, which for a streak means breaking it on exactly the night someone stayed up to do their bookkeeping.

Implementation: `src/lib/invoices/books.ts`.

---

## Inbound invoices (expenses)

### `GET /invoices`
- Scopes: `invoices:read`.
- Filters: `status`, `vendor_id`, `vendor_ids` (multi), `type` (`expense`/`income`), `year`, `month`, `months` (multi), `date_from`, `date_to`, `q`, `unlinked_vendor_only`.
- Sort: `-invoice_date`, `-created_at`, `-amount`. Cursor paginated.

### `GET /invoices/{id}`, `PATCH /invoices/{id}`, `DELETE /invoices/{id}`
- Scopes: `invoices:read` / `invoices:write`.
- `PATCH` accepts `vendor_name`, `invoice_number`, `invoice_date`, `amount`, `currency`, `vat_amount`, `amount_without_vat`, `description`, `expense_category` — at least one. Pending invoices only; anything else is `409 document_immutable`.

#### Expense category

The invoice record carries two fields for what was bought:

| Field | Type | Notes |
|---|---|---|
| `expense_category` | `string \| null` | The stored label, verbatim. Free text (max 64 chars) because the extraction LLM writes things like `computer` or `office furniture` here and the depreciation schedule prints them as-is. `null` when nothing classified the row. |
| `expense_category_key` | `"office" \| "vehicle" \| "software" \| "meals" \| "utilities" \| "professional" \| "marketing" \| "equipment" \| "other" \| null` | `expense_category` folded into a fixed set, for grouping, filtering and icons. `null` exactly when `expense_category` is `null`; a label we cannot place becomes `other`. |

`PATCH` writes `expense_category`. Send one of the nine keys and it round-trips: the label is stored verbatim and folds back to that same key, so a client whose picker *is* the fixed set can treat `expense_category` as the enum and ignore the free-text case. Send `null` or `""` to clear it.

The fold lives in `src/lib/invoices/expense-category.ts` and reads the stored label only — never the vendor or description — so "has a category" stays a fact about the row rather than a guess. That is what `GET /books` counts when it decides a document is complete.

#### Source

`source` says how the document reached the account. Always present, never null:

| Value | Written by |
|---|---|
| `mobile` | The phone app — an upload job authenticated with a device access token. |
| `web` | A browser upload (`/api/upload/process`, or the `processUploadedFile` action). |
| `email` | The Gmail intake: the user forwarded the invoice to their inbox address. |
| `api` | This API — `POST /uploads` + `/process` with an API key. |
| `issued` | The income mirror of a document this business issued itself. |
| `unknown` | Rows that predate the column and could not be attributed. |

Splitting a multi-invoice PDF gives the children the parent's source: they are the same document that arrived the same way.

Migration `0062_invoice_source` backfills what it can prove — `email` from `inbound_email_log.invoice_ids`, `mobile` / `api` from `upload_jobs` (a device session cannot be stored in `api_key_id`, so NULL there means the phone), `issued` from `outbound_invoice_id`. Everything else stays `unknown` rather than being defaulted to `web`, because an unprovable default is the guess this field exists to remove.

### `POST /invoices/{id}/approve` and `/reject`
- Scopes: `invoices:write`. Idempotency: `req`.
- Body for reject: `{ "reason": "..." }`.

### `POST /invoices/{id}/re-extract`
- Scopes: `invoices:write`. Idempotency: `req`.
- Triggers the extraction pipeline against the stored file. Asynchronous: returns `202` with a `processing_id`; final state arrives via webhook (`invoice.processed`) or polled via `GET /uploads/{id}`.

---

## Uploads (extraction)

### `POST /uploads`
- Scopes: `uploads:write`. Idempotency: `req`.
- Body: `{ "file_name": "april-receipts.pdf", "content_type": "application/pdf", "size_bytes": 12345 }`.
- Returns:
  ```json
  {
    "upload_id": "uuid",
    "url": "https://s3.../signed-put",
    "method": "PUT",
    "headers": { "Content-Type": "application/pdf" },
    "expires_at": "..."
  }
  ```
- Re-uses the same `presign:<userId>` rate-limit + monthly quota gates as the in-app upload flow.

### `POST /uploads/{upload_id}/process`
- Scopes: `uploads:write`. Idempotency: `req`.
- Body: `{ "type": "expense" | "income", "vendor_id_hint": "..." }` (both optional).
- Confirms the S3 object exists, enqueues extraction. Returns `202` with `{ upload_id, status: "queued" }`.
- Webhook `invoice.processed` fires when done; clients can also poll.

### `GET /uploads/{upload_id}`
- Scopes: `uploads:write` (or `invoices:read`).
- Returns `{ status, error?, invoice_id?, extracted: {...} }`.

---

## Vendors

### `GET /vendors`, `POST`, `GET /{id}`, `PATCH /{id}`, `DELETE /{id}`
- Scopes: `vendors:read` / `vendors:write`.
- Filters: `q`, `is_income_source`, `tracking_excluded`.

### `POST /vendors/{id}/aliases`
- Body: `{ "alias": "..." }`. Adds to the alias array. Idempotent on the value.

### `POST /vendors/{id}/merge`
- Body: `{ "into_vendor_id": "..." }`. Reassigns invoices, deletes the source. Audit-logged.

---

## Compliance read-only

### `GET /audit/entries`
- Scopes: `audit:read`.
- Filters: `business_entity_id`, `document_id`, `event_type`, `actor_user_id`, `date_from`, `date_to`. Cursor paginated.
- Wraps `listAuditEntries`.

### `GET /audit/verify-chain`
- Scopes: `audit:read`. Returns `{ ok, last_verified_sequence, broken_at? }`.

### `GET /archive/objects`
- Scopes: `archive:read`. Filters: `business_entity_id`, `kind`. Cursor paginated.

### `GET /archive/objects/{id}/verify`
- Scopes: `archive:read`. Recomputes the SHA-256, compares. Returns `{ ok, expected, actual }`.

### `GET /shaam/submissions`, `GET /shaam/submissions/{id}`
- Scopes: `shaam:read`.
- Filters: `status`, `document_id`. Returns submission state, allocation number, retry count, error code.

---

## Webhook endpoints (management)

(Delivery and event payloads in Spec 05.)

### `GET /webhook-endpoints`
- Scopes: `webhooks:write`.

### `POST /webhook-endpoints`
- Scopes: `webhooks:write`. Idempotency: `req`.
- Body: `{ "url": "https://...", "events": ["outbound_invoice.issued", ...], "description": "..." }`.
- Server generates and returns a `signing_secret` **once**. Stored hashed, never displayed again.

### `GET / PATCH / DELETE /webhook-endpoints/{id}`
- Standard CRUD.

### `POST /webhook-endpoints/{id}/rotate-secret`
- Returns the new secret once. Old secret stays valid for a 24h grace.

---

## Status code summary per group

| Group | Common codes |
|---|---|
| Reads | 200, 401, 403, 404, 429 |
| Creates (drafts, customers, vendors, templates) | 201, 400, 401, 403, 409 (idempotency replay or unique conflict), 422, 429 |
| Issues / sends / status transitions | 200, 401, 403, 409 (state, period lock, immutability), 422, 429 (issue path), 502 (SHAAM upstream) |
| Uploads | 201 / 202, 401, 403, 409, 415, 422, 429 |
| Webhooks mgmt | 201, 200, 401, 403, 404, 409, 422 |

## Action-handler shape (reference)

```ts
// src/app/api/v1/outbound-invoices/[id]/issue/route.ts
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const ctx = await requireApiKey(req, ["outbound:issue"]);
  return await withIdempotency(ctx, req, async () => {
    await enforceIssueLimit(ctx.businessEntity.id, /* documentType */ undefined, /* taxYear */ undefined);
    const issued = await issueOutboundInvoice({ id: params.id, userId: ctx.user.id });
    return { status: 200, body: serializeOutboundInvoice(issued) };
  });
}
```

This pattern stays the same across endpoints. If a route does not require idempotency (`GET`), `withIdempotency` is omitted.

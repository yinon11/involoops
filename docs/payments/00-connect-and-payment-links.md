# Payments — connect a clearing account, then sell with a link

**Status:** plan / not implemented. **Scope of this document:** the whole feature, A→Z, with the
*connect page* as the first buildable slice.

The behaviour being copied is Invoice4U's **דף תשלום מהיר** (quick payment page): the business
creates a payment link, sends it, the client pays on that page, and **only then** does the system
issue a **חשבונית מס קבלה** and email it to the client. The money is cleared by the business's own
Grow (Meshulam) account. InvoLoops never holds funds — its job is the link and the document.

Explicitly **not** this feature: Invoice4U's *payment button on an existing document* (issue first,
pay later, receipt closes it). That runs in the opposite order. It is a good Phase 5, and the schema
below leaves room for it (`payment_attempts.outbound_invoice_id` is nullable in both directions),
but it is not what we are building.

---

## 0. The one-paragraph summary

A new provider-agnostic payments layer (`src/lib/payments/`) modelled on the existing
`src/lib/shaam/` integration. One connect page at `/settings/payments` where a business pastes its
Grow credentials and gets a verified connection. One link builder at `/outbound/payment-links`. One
public page at `/pay/[slug]`. One webhook at `/api/webhooks/payments/[provider]/[connectionId]`
that, after re-verifying the payment against the provider, hands off to the same
create-draft → issue → email pipeline `studio-receipt.ts` already drives for Stripe
subscription receipts.

---

## 1. Why this fits the existing architecture

Four things in the repo make this cheaper than it looks:

| Existing thing | What it gives us |
|---|---|
| `src/lib/shaam/` + `/settings/ita-integration` | The exact pattern for "connect an external provider": readiness snapshot → stepper → connected card → token crypto. The connect page should be a sibling of this page, visually and structurally. |
| `src/lib/billing/studio-receipt.ts` | Proof that *payment webhook → `TAX_INVOICE_RECEIPT` with a payment entry → issue → idempotency key* already works end to end in this codebase. We are generalising it from "our Stripe" to "the tenant's Grow". |
| `TAX_INVOICE_RECEIPT` + `payments` jsonb + `validatePayments()` | The document we need already exists, already validates that payment entries sum to the total to the cent. |
| `qrcode` dep, `feature_interest_votes`, `error_events`, `rate-limit.ts`, `webhooks/` | QR for the link, "I want Cardcom" votes on the coming-soon cards, failure surfacing, public-route protection, outbound event emission. All already here. |

Two things in the repo make it harder, and the design has to answer them (see §7):

1. **`issueOutboundInvoiceOp` is synchronous and can legitimately refuse.** SHAAM can return
   REJECTED/HELD; `canIssueOutboundDocument()` gates everything behind `ITA_ISSUANCE_APPROVED`;
   `getMissingIssuerFields()` can block. A webhook cannot assume issuance succeeds.
2. **Grow retries its callback up to 5 times** and expects a fast ack. So the webhook must persist
   and return, never issue inline.

---

## 2. Routes, A→Z

### App (authenticated)

| Route | Purpose |
|---|---|
| `/settings/payments` | **The connect page.** Provider catalogue + connection state. |
| `/settings/payments/grow` | Per-provider wizard (steps live here; the card on the index deep-links in). |
| `/outbound/payment-links` | List of payment pages + "paid but not invoiced" alert bar. |
| `/outbound/payment-links/new` | Builder (form left, live preview right). |
| `/outbound/payment-links/[id]` | Edit + per-page activity (every attempt, its document). |

### Public (no session)

| Route | Purpose |
|---|---|
| `/pay/[slug]` | The client-facing sale page. Our UI, our branding, our i18n — then redirect/iframe to the provider's hosted form. |
| `/pay/[slug]/done` | Post-payment page (`?response=success` lands here). |
| `/api/webhooks/payments/[provider]/[connectionId]` | Server-to-server callback (`notifyUrl`). |
| `/api/cron/payment-reconcile` | Sweeps stuck attempts + retries failed issuance. |

`proxy.ts` additions: `/pay/*`, `/api/webhooks/payments/*` to the public allowlist
(`/api/cron/*` is already allowed). All of them `robots: noindex`, `referrer: no-referrer` —
copy the header block from `src/app/consent/[token]/page.tsx`, which is the existing precedent for
a public token-addressed page.

CSP: `next.config.ts` already ships `connect-src 'self' https:` and `frame-src 'self' blob: https:`,
so an iframe'd Grow form needs no CSP change. Verify before shipping, don't assume.

### Navigation

- Income group, after `collections`: `{ key: "paymentLinks", href: "/outbound/payment-links", icon: Link2 }`.
- Settings group, after `template`: `{ key: "payments", href: "/settings/payments", icon: CreditCard }`.
- New menu (`new-menu.tsx`) third item: **Payment link** → `/outbound/payment-links/new`.
  Creating is a verb; this is a genuinely different thing to make.

---

## 3. The provider abstraction (ready for the next provider)

`src/lib/payments/` — shared, so both the app routes and the webhook may import it without
tripping the ESLint domain boundary.

```
src/lib/payments/
  registry.ts            PROVIDER_IDS = ["grow", "cardcom", "tranzila", "paypal"] (only grow live)
  provider.ts            the adapter interface + normalized types
  credentials-crypto.ts  AES-256-GCM, copied from shaam/token-crypto.ts
  readiness.ts           connection-state snapshot that drives the stepper
  connection.ts          load/save/mask a connection (decrypt only in Node runtime)
  providers/grow.ts      the one real implementation
```

```ts
export interface PaymentProviderAdapter {
  id: ProviderId;

  /** Drives the connect form AND validation. One source of truth per provider. */
  credentialFields: ReadonlyArray<{
    key: string;                 // "userId" | "pageCode" | "apiKey"
    label: I18nKey;
    secret: boolean;             // masked after save, never returned to the client
    required: boolean;
    help?: I18nKey;
  }>;

  capabilities: {
    methods: PaymentMethodKind[];   // card | bit | apple_pay | google_pay | paypal
    hostedPage: boolean;
    installments: boolean;
    refunds: boolean;
    webhookSignature: "hmac" | "shared_secret" | "none";  // Grow: "none" → see §8
  };

  /** "Test connection" button. Must not move money. */
  verifyCredentials(c: Credentials, env: Env): Promise<VerifyResult>;

  /** Called from /pay/[slug] when the client presses Pay. */
  createCheckout(input: CheckoutInput): Promise<{
    redirectUrl: string;
    providerProcessId: string;
    providerProcessToken?: string;
    expiresAt: Date;              // Grow: now + 10 min
  }>;

  /** Webhook body → normalized event. Never trusts amounts. */
  parseCallback(req: Request, c: Credentials): Promise<NormalizedPaymentEvent>;

  /** Server-side re-read of the truth, before we issue anything. */
  fetchTransaction(ref: ProviderRef, c: Credentials): Promise<ConfirmedPayment>;

  /** Grow's approveTransaction: "I got your callback." Optional per provider. */
  acknowledge?(ref: ProviderRef, c: Credentials): Promise<void>;

  refund?(ref: ProviderRef, amount: Money, c: Credentials): Promise<RefundResult>;
}
```

```ts
export interface ConfirmedPayment {
  externalTransactionId: string;   // Grow: transactionId / transactionCode
  reference: string | null;        // Grow: asmachta
  amount: string;                  // decimal string, cents-exact
  currency: string;
  paidAt: Date;
  methodKind: PaymentMethodKind;
  cardSuffix: string | null;       // last 4 only. Never a PAN, ever.
  cardBrand: string | null;
  installments: number | null;
  payer: { name: string | null; phone: string | null; email: string | null };
}
```

**Grow specifics** (`providers/grow.ts`) — base `https://secure.meshulam.co.il` /
`https://sandbox.meshulam.co.il`, path `/api/light/server/1.0/`:

- `createPaymentProcess` — `multipart/form-data`, server-side only. Required: `pageCode`, `userId`,
  `sum`, `successUrl` (HTTPS), `cancelUrl`, `description`, `pageField[fullName]`, `pageField[phone]`.
  Useful optional: `pageField[email]`, `notifyUrl`, `invoiceNotifyUrl`, `paymentNum`/`maxPaymentNum`,
  `transactionTypes[]` (6 = Bit, 13 = Apple Pay, 14 = Google Pay), `cField1..9`,
  `productData[0][...]`. Returns a `url`, valid ~10 minutes.
- `notifyUrl` callback — form-encoded POST, **not JSON**. Fields seen in the wild:
  `transactionCode`, `paymentSum`, `paymentDate`, `fullName`, `payerPhone`, `payerEmail`,
  `cardSuffix`, `cardBrand`, `asmachta`, `paymentSource`, plus `processId`/`processToken`.
- `approveTransaction` (`pageCode`, `transactionId`) — acknowledgement only; it does not change the
  payment. Skip it for token charges and J4J5.
- `getTransactionInfo` / `getPaymentProcessInfo` — what reconciliation and the amount re-check use.
- Webhooks must be **enabled by Grow support** per account (`apisupport@grow.business`). That is a
  prerequisite step in the wizard, not an afterthought.
- `apiKey` is only for multi-business setups; keep it optional in the form.

> ⚠️ Field names above are assembled from Grow's public reference pages and one third-party
> summary, fetched 2026-10-21; `developers.grow.business` was not reachable from this environment to
> confirm the full schemas. **Before writing `providers/grow.ts`, confirm every field name against
> the account's own Grow docs/dashboard.** Pin the confirmed shapes in zod schemas so a silent
> provider change fails loudly instead of issuing a wrong invoice.

### Method → `PaymentEntry.method` mapping

Our `PAYMENT_METHODS` are `cash | check | card | bank_transfer | withholding_tax | other`, and
Uniform Structure field 1306 has to receive something defensible:

| Provider method | `PaymentEntry.method` | `reference` |
|---|---|---|
| Credit card, Apple Pay, Google Pay | `card` | `asmachta` + `•••• <suffix>` |
| Bit | `other` | `Bit · asmachta` |
| PayPal (future) | `other` | `PayPal · txn id` |

Bit as `other` is a judgement call worth confirming with the bookkeeper — it is neither a card nor a
bank transfer in the ITA's vocabulary. `other` maps to code 9 in
`src/lib/uniform-structure/build.ts`, which is the honest answer.

---

## 4. Schema (3 new tables, 1 enum, 2 audit event types)

### `payment_provider_connections`
One row per (business entity, provider, environment).

```
id, business_entity_id → restrict, user_id → cascade
provider            payment_provider enum
environment         'sandbox' | 'production'
status              'pending' | 'connected' | 'verification_failed' | 'disabled'
label               text         -- what the business calls this account
credentials_ct      text         -- AES-256-GCM ciphertext (whole JSON blob)
credentials_iv      text
credentials_tag     text
credentials_hint    jsonb        -- { pageCode: "••••3421" } for display only
enabled_methods     jsonb        -- what the business turned on, ∩ capabilities
webhook_token       text         -- our own unguessable path token (§8)
webhook_last_seen_at timestamptz
verified_at         timestamptz
last_verify_error   text
created_at, updated_at
unique (business_entity_id, provider, environment)
```

### `payment_pages`
The quick payment page itself.

```
id, business_entity_id, user_id, connection_id → restrict
slug                varchar(16) unique   -- random base32, never sequential
title               text not null
description         text
amount              numeric(12,2) not null      -- VAT-INCLUSIVE, as the business types it
currency            varchar(3) default 'ILS'
vat_rate            numeric(5,2)                -- frozen from the entity at create time
status              'active' | 'inactive' | 'paid' | 'expired' | 'archived'
auto_issue_document boolean not null default true
document_type       document_type default 'TAX_INVOICE_RECEIPT'
enabled_methods     jsonb
max_payment_num     integer                     -- installments
appearance          jsonb   -- { image: 'logo'|'custom'|'none', imageKey, background }
collect             jsonb   -- { name:'required', phone:'required', email:'required'|'optional' }
customer_id         → set null                  -- bound customer; pre-fills the payer fields
expires_at          timestamptz
-- One-time by decision (§12.5). Set together, by a conditional UPDATE
-- ... WHERE paid_attempt_id IS NULL, so two simultaneous payers cannot
-- both consume the page: the loser is flagged on its attempt instead of
-- silently producing a second charge nobody reconciles.
paid_at             timestamptz
paid_attempt_id     uuid
locale              varchar(5)
internal_note       text
created_at, updated_at, deleted_at
index (business_entity_id, status)
```

### `payment_attempts`
One row per checkout started. This table is the audit trail of money, and the reconciliation target.

```
id, payment_page_id → restrict (nullable, for the future document-attached flow)
business_entity_id, connection_id
status              'created'|'redirected'|'paid'|'failed'|'expired'|'refunded'|'amount_mismatch'
expected_amount, expected_currency                 -- snapshot of the page at click time
paid_amount, paid_currency
provider_process_id, provider_process_token
external_transaction_id   text                     -- the idempotency anchor
provider_reference        text                     -- asmachta
method_kind, card_suffix, card_brand, installments
payer_name, payer_phone, payer_email
paid_at, acknowledged_at
outbound_invoice_id → set null
document_state      'pending'|'issued'|'failed'|'skipped'|'blocked'
document_error      text
document_attempts   integer default 0
raw_callback        jsonb                          -- redacted
created_at, updated_at
unique (connection_id, external_transaction_id)    -- ← the single most important constraint
index (business_entity_id, status, created_at)
index (document_state) where document_state in ('pending','failed')
```

### Audit chain

Add to `auditEventTypeEnum`: `PAYMENT_RECEIVED`, `PAYMENT_LINK_DOCUMENT_ISSUED`. These go into
`document_audit_log` so *"this payment caused this document"* is tamper-evident, same as the
reverse-charge consent events. `actor_user_id` is `NOT NULL`, so the actor is the page owner with
payload `{ via: "payment_link", provider, external_transaction_id, page_id }` — the payload is what
says it wasn't a human.

### Outbound webhook events

Add to `src/lib/webhooks/events.ts`: `payment.received`, `payment_link.paid`. Additive only, per
that file's own rule.

---

## 5. The connect page, screen by screen

`/settings/payments` — **"תשלומים וסליקה" / "Payments & clearing"**. Structurally a sibling of
`/settings/ita-integration`: reuse `OnboardingProgressTracker`, `StepCard`,
`StepConfirmChecklist`, `StepConnected` — new components under
`src/components/settings/payments/`, same vocabulary, same card rhythm.

### A. Header
```
Payments & clearing
Create a payment link, send it, and the tax invoice-receipt is issued the moment the client pays.
→ Read the guide
```

### B. Trust strip — three facts, one line each, icons, no marketing voice
- **The money goes to your account.** Cleared by your own Grow account. InvoLoops never holds funds.
- **We store credentials, not cards.** API keys encrypted at rest; the card form is the provider's.
- **Disconnect whenever.** Existing documents are untouched; new links stop working.

This strip is not decoration. "Does this app touch my money?" is the first question an Israeli
עוסק asks about this screen, and answering it before they ask is what makes them connect.

### C. Provider catalogue
A grid of cards. **Grow** first and live; **Cardcom / Tranzila / PayPal** as dimmed
"coming soon" cards with a *"I want this"* button wired to the existing
`feature_interest_votes` + `src/lib/teasers/config.ts`. That is a real roadmap signal for free, and
it is the honest way to say "ready for other providers" without shipping dead UI.

### D. Grow card — four states, each fully designed

**1 · Not connected**
```
┌─────────────────────────────────────────────┐
│ [logo] Grow (Meshulam)          Not connected│
│ Clear credit card, Bit, Apple Pay and        │
│ Google Pay through your own Grow account.    │
│ ○──○──○──○  (4-step tracker, step 1)         │
│                              [ Connect ]     │
└─────────────────────────────────────────────┘
```

**2 · Verification failed** — amber ring, the provider's actual reason
("Grow refused the credentials: invalid pageCode"), `[Edit credentials] [Try again]`.
Never "something went wrong".

**3 · Connected** — green ring:
```
Grow (Meshulam)                        ✓ Connected
Account ••••3421 · Production
Methods:  Card ✓   Bit ✓   Apple Pay —   Google Pay ✓
Last verified 2 Oct, 14:21 · Last callback received 11 min ago

Webhook URL for Grow support
https://involoops.com/api/webhooks/payments/grow/8f2a…        [Copy]

[ Test connection ]  [ Edit credentials ]  [ Disable ]
```
"Last callback received" is the field that saves a support ticket. A connection that has never
received a callback renders a quiet amber hint: *"No callback received yet — webhooks may not be
enabled on your Grow account."*

**4 · Disabled** — grey, `[Re-enable]`, with a count of links it would reactivate.

### E. The wizard (`/settings/payments/grow`)

**Step 1 — What you need from Grow.** Three confirm-checkboxes (`StepConfirmChecklist` pattern):
① I have `userId` and `pageCode` from Grow support. ② I asked Grow to **enable webhooks** on my
account. ③ I know which methods are live (card / Bit / Apple Pay / Google Pay). With a copy-ready
email template for `apisupport@grow.business`, because this is the step where people stall.

**Step 2 — Credentials.** Environment segmented control (Sandbox | Production) with a plain-language
caption. Fields from `adapter.credentialFields`: `userId`, `pageCode`, `apiKey` *(only if you work
with multiple businesses)*. Secret inputs, paste-friendly, `autocomplete="off"`. Saved → masked
forever; editing replaces, never reveals.

**Step 3 — Register the webhook.** The generated URL, big, with `[Copy]`, plus "paste this into your
Grow dashboard or send it to Grow support" and a confirm checkbox. Explains in one sentence *why*:
"this is how we learn the client paid, and it is what triggers the invoice."

**Step 4 — Verify.** `[Test connection]` → `verifyCredentials()` (a probe that moves no money).
Result panel is per-capability, not a single boolean:
```
✓ Credentials accepted
✓ Payment page can be created
✓ Bit available            — Apple Pay not enabled on this account
⚠ No webhook callback seen yet — send a ₪1 test payment to confirm
```
Then an optional `[Send a ₪1 test payment]` that opens a real one-off link and watches for the
callback live. Completing it flips the connection to `connected` and the tracker to 4/4.

**Step 5 — Connected.** Summary + the CTA that is the whole point: **"Create your first payment link"**.

### F. Readiness gate — the part that is easy to forget
The connect page must also show, *before* the business builds a link, whether InvoLoops can actually
issue the document at the end:

```
⚠ Before a payment can produce an invoice
  ✓ Business details complete (legal name, osek murshe, address)
  ✓ ITA integration connected
  ✗ Document issuing is pending Tax Authority approval of this software
    → Payments will be collected and recorded, but the invoice will wait.
```
Derived from `getMissingIssuerFields()`, `getTenantReadiness()` and `canIssueOutboundDocument()`.
A business that connects Grow and only discovers at the first sale that nothing was issued will
never trust the feature again. Say it on the connect page, say it again in the link builder, and
say it a third time on the link's activity row.

---

## 6. The link builder and the public page

### Builder (`/outbound/payment-links/new`) — two columns, live preview
Form (left) mirrors Invoice4U's field list, in their order, because that order is what the target
user already knows:

1. **Title** — what is being sold. (Becomes the invoice line description.)
2. **Description** — optional, shown on the page only.
3. **Price including VAT** — one number. Under it, live and always visible:
   `Net ₪84.75 · VAT 18% ₪15.25 · Total ₪100.00` using the same `vatInclusiveSplit` arithmetic as
   `studio-receipt.ts`. Israeli sellers think in gross; the invoice needs net + VAT. Showing the
   split as they type is what prevents the "why is my invoice ₪84.75" support ticket.
4. **Page status** — Active / Inactive toggle. Inactive stops new payments, keeps the URL alive with
   a designed "closed" state.
5. **Number of payments (installments)** — a *primary* field, not advanced: a seller pricing a
   ₪1,180 job decides "up to 3 payments" in the same breath as the price. Stored as
   `max_payment_num` and sent as Grow's `maxPaymentNum`, which means **the seller sets the ceiling
   and the payer chooses within it** on the provider's page — 1 means a single payment and no
   selector. Show the resulting split as they type (`3 × ₪393.33`), because that is the number the
   client will ask about.
6. **Issue and email a tax invoice-receipt automatically** — on by default, with one sentence of
   what it does ("a חשבונית מס קבלה is issued in your name and emailed to the client") and a
   disabled+explained state when §5F says we can't issue yet.
7. **Payment methods** — checkboxes, limited to `connection.enabled_methods`; unavailable ones shown
   struck-through with "not enabled on your Grow account", linking back to the connect page.
8. **Appearance** — radio: account logo / upload an image / no image, + background. Reuse
   `src/app/api/upload/logo` and the preview machinery in `templates/template-preview.tsx`.
9. **Who it is for** — a customer picker, and the reason it is a primary field rather than an
   advanced one: the bound customer's name, phone and email pre-fill Grow's mandatory payer fields,
   so the client opens the link and only presses Pay. Leaving it empty is allowed (a seller may not
   have them on file yet) and then the public page collects the three fields itself — with the
   warning that matters: *"Without an email we cannot send the invoice automatically."*
10. **Advanced** (collapsed) — expiry date, custom thank-you text, internal note.

Right column: a phone-framed live render of the real `/pay/[slug]` component, in the page's own
locale and direction. Same component, not a mock — a preview that can drift from the real page is
worse than none.

### Share row (after save)
URL + `[Copy]` · **QR code** (the `qrcode` dep is already installed) · `[Share to WhatsApp]`
(`https://wa.me/?text=…`) · `[Email]` · `[Open preview]`. Copying *is* the hand-off; there is no
"issue invoice" button anywhere in this flow, and the UI should not imply one exists.

### Public page (`/pay/[slug]`)
RTL-first, mobile-first, one viewport, no navigation, no app chrome:

```
        [business logo]
        Hagit's Pilates
  ─────────────────────────────
  10-session pass
  Studio sessions, valid 6 months

        ₪ 450.00
     includes VAT ₪68.64
  ─────────────────────────────
  Payments    [ 1 ▾ ]  (1-3)
              3 × ₪150.00
  ─────────────────────────────
  Full name   [            ]
  Phone       [            ]   ← required by the clearing provider
  Email       [            ]   ← "we'll send your invoice here"
  ─────────────────────────────
  [ Pay by card ]  [ Pay with Bit ]
        [ Apple Pay ]
  ─────────────────────────────
  🔒 Payment processed by Grow.
     InvoLoops never sees your card details.
     Terms · Privacy · Accessibility
```

Pressing a method calls a server action → `createCheckout()` → inserts a `payment_attempts` row
(`created`) → redirects to Grow's URL (valid 10 min). The attempt row exists *before* the redirect,
which is what makes an abandoned payment visible rather than invisible.

**Every state is designed, none is a 404:** inactive ("this payment page is closed — contact the
business"), expired, usage limit reached, provider unavailable (with a retry), link not found,
amount/currency mismatch. Plus a `prefers-reduced-motion`-respecting pending state, because the
redirect takes a second and a frozen button reads as a broken page.

### Done page (`/pay/[slug]/done`)
```
✓ Payment received — ₪450.00
  Receipt 2026-TIR-000184 is on its way to hagit@example.com
```
If the document isn't issued yet (the common case, by a second or two), say *"your tax
invoice-receipt is being issued and will arrive by email within a minute"* — do **not** block this
page on issuance, and do **not** promise a number we don't have. Poll once or twice at most, then
settle on the promise.

---

## 7. What happens after payment (the hard part)

```
Grow → POST /api/webhooks/payments/grow/[connectionId]?t=<token>
  │
  ├─ 1. rate-limit + constant-time compare the path token           (fast reject)
  ├─ 2. adapter.parseCallback() → zod-validated NormalizedPaymentEvent
  ├─ 3. upsert payment_attempts ON CONFLICT (connection_id, external_transaction_id)
  │      → already paid? return 200 immediately. Grow retries 5×; this is the guard.
  ├─ 4. adapter.fetchTransaction()  ← re-read the truth from Grow, server-side
  │      amount/currency ≠ expected? → status 'amount_mismatch', alert, DO NOT ISSUE
  ├─ 5. status = 'paid', document_state = 'pending', audit PAYMENT_RECEIVED
  ├─ 6. adapter.acknowledge()  (Grow approveTransaction)
  └─ 7. return 200  ─────────────────────────────────────────────── ≤ a few hundred ms

then, out of band (Next 16 `after()`, with /api/cron/payment-reconcile as the safety net):
  ├─ find-or-create customer from payer details (name/phone/email, dedup on email then name)
  ├─ createOutboundInvoiceOp(TAX_INVOICE_RECEIPT, items=[title], payments=[{method, amount,
  │    currency, date, reference: asmachta}])     ← validatePayments() enforces the cent-exact sum
  ├─ issueOutboundInvoiceOp()                     ← SHAAM, signing, archive, gapless number
  ├─ sendOutboundInvoiceByEmailOp()               ← PDF attached, SES
  └─ document_state = 'issued' | 'failed' | 'blocked'; audit PAYMENT_LINK_DOCUMENT_ISSUED;
     emit payment.received + outbound_invoice.issued webhooks
```

**Step 4 is non-negotiable.** Grow's callback carries no signature
(`webhookSignature: "none"`), so the amount in the request body is attacker-controlled input. The
only trustworthy amount is the one we read back from Grow ourselves. Issuing a tax document off an
unverified body is the worst bug this feature could ship.

### When issuance fails
The money is already taken. The product's job is to make that loud, recoverable, and never silent:

- `document_state = 'failed' | 'blocked'`, with the real reason stored.
- Red bar on `/outbound/payment-links`: *"2 payments received without an invoice — review"*.
- Per-attempt row with `[Retry issuance]` and `[Issue manually]` (opens a pre-filled draft).
- `error_events` row + the existing error-digest cron.
- Email the business owner on the first failure per page per day.
- `/api/cron/payment-reconcile` retries `document_state = 'pending'|'failed'` with backoff, and
  expires `created`/`redirected` attempts older than 30 minutes via `getPaymentProcessInfo`.

A SHAAM `REJECTED`/`HELD` or the `ITA_ISSUANCE_APPROVED` lock is `blocked`, not `failed` — different
copy, no retry loop, a link to the thing the business must fix.


### 7a. As built (phase 3)

What the implementation settled that the sketch above left open:

- **Osek Patur → קבלה.** An עוסק פטור may not issue a חשבונית מס, so a payment to one
  produces a plain `RECEIPT` at 0%. Everyone else gets a `TAX_INVOICE_RECEIPT`. (The
  general invoice form has the same gap and does *not* yet enforce it — filed separately.)
- **Issued as the business owner.** The create operation resolves the issuer by owner,
  and the owner is the legal issuer. Who made the link goes into the audit payload.
- **Exactly one document per payment** rests on three things, each mutation-tested:
  1. a **lease** (`document_claimed_at`) — the webhook's `after()` and the cron can race;
     without it the harness produced two issued documents for one payment;
  2. the **draft id is saved the moment it exists** — a crash anywhere later resumes on
     that draft;
  3. the **invoice's own status** decides whether to issue — a resume after a successful
     issue goes straight to delivery.
- **`blocked` vs `failed`.** The Tax Authority lock, a SHAAM refusal, missing issuer
  details: `blocked`, never auto-retried — the same refusal would come back. Anything else
  is `failed`, retried after 1 min, 5 min, 30 min, 2 h, 6 h, 24 h, then left for a person.
  The seller sees the reason on the payment's row, with a Retry button.
- **Delivery.** Emailed to the payer with the send dialog's own default text. A document
  still waiting on its SHAAM allocation is **queued** (the existing cron sends it when the
  number arrives), never sent as an interim PDF. A failed email never un-issues anything.
  The audit log records the send as `auto_after_payment`, not `manual`.
- **Customers.** A one-time link's bound customer; otherwise the payer, matched by email,
  then by exact name — but never merged into a *different* person who happens to share the
  name (customers are unique by name per account; the second gets a record named with
  their email).
- **What the client is promised.** The done page promises an emailed invoice only when no
  *hard* gate is shut (business details, issuer fields, issuing unlocked). A missing Tax
  Authority connection does not withhold it: below the threshold no number is needed, and
  above it the document is still issued and its email queued.

**Known gap — a callback that never arrives.** If Grow's callback is lost for good (our
server down through every one of Grow's retries), the payment is taken and nothing here
learns of it; after an hour the reconcile cron marks that checkout `expired`. A callback
that arrives late still settles it — `expired` is not terminal — but nothing *asks* Grow.
The fix is an adapter method that reads a payment process by its id (Grow:
`getPaymentProcessInfo`) and a reconcile step that asks before expiring. Not built: it
cannot be exercised without a live Grow account.

---

## 8. Security

| Concern | Decision |
|---|---|
| Credentials at rest | AES-256-GCM, `credentials-crypto.ts` cloned from `shaam/token-crypto.ts`. Key: `PAYMENT_CREDENTIALS_ENCRYPTION_SECRET`, falling back to `sha256("payments:" + AUTH_SECRET)` — the salt prefix keeps it from colliding with the SHAAM/BYOK/MFA keys. |
| Credentials in transit to the client | Never. Server actions return `{ hint: "••••3421" }` only. Decryption is Node-runtime-only. |
| Webhook authenticity | Grow signs nothing. Defence in depth: (a) 128-bit `webhook_token` in the path/query, compared with `timingSafeEqual`; (b) **mandatory server-side `fetchTransaction()` re-verification before any document is issued**; (c) rate limit via `enforceRateLimit` + `clientIpFromRequest`; (d) a body that fails zod is logged and dropped, not guessed at. If Grow later offers HMAC or IP allowlisting, `capabilities.webhookSignature` is where it plugs in. |
| Replay | `unique (connection_id, external_transaction_id)`. Second delivery is a 200 with no side effects. |
| Multi-tenancy | Every read scoped by `business_entity_id`. The public slug is random base32 (never sequential) and resolves to exactly one page; the public page selects an explicit column list, never `select *` of a joined entity. |
| Card data | Never stored, never proxied. Hosted page only; we keep `card_suffix` + brand. Stated on the UI so the business can answer its own clients. |
| Logging | `raw_callback` redacted through an allowlist of keys. Follow `safeLogError` in the Stripe webhook — never log a full provider object. |
| SSRF | `successUrl`/`cancelUrl` built from `getPublicAppOrigin()`, never from request input. Custom redirect targets (advanced setting) go through `src/lib/webhooks/ssrf.ts`. |
| Disconnect | Soft: status `disabled`, credentials wiped, attempts and documents retained for the 7-year trail. |

---

## 9. Env (`.env.example` additions)

```
# ── Payments / clearing ────────────────────────────────────────────────
PAYMENT_CREDENTIALS_ENCRYPTION_SECRET=    # falls back to AUTH_SECRET (namespaced)
GROW_API_BASE_SANDBOX=https://sandbox.meshulam.co.il
GROW_API_BASE_PRODUCTION=https://secure.meshulam.co.il
PAYMENTS_TEST_AMOUNT=1                    # the "send a ₪1 test" button
```
Per-tenant credentials live in the DB, never in env — this is a multi-tenant app and each business
clears to its own account.

---

## 10. i18n

New top-level dictionary key `payments:` in both `en.ts` and `he.ts`, with sub-objects
`connect`, `providers`, `wizard`, `links`, `builder`, `publicPage`, `states`, `errors`.
**Hebrew is the primary language for this feature** — the target user is an Israeli עוסק selling to
Israeli clients. Write the Hebrew first and translate to English, not the other way round; the
public page is RTL by default and gets its direction from the link's own `locale` column (not the
visitor's cookie), exactly as `consent/[token]` does — the client has no account here, and the
seller chose the language when they made the link.

---

## 11. Build order

| Phase | Ships | Done when |
|---|---|---|
| ✅ **1 — Connect** | `src/lib/payments/` + adapter + `providers/grow.ts` + `payment_provider_connections` + crypto + `/settings/payments` + wizard + verify + webhook route that only persists & acknowledges + nav + i18n | A business connects Grow, presses Test connection, sends ₪1, and sees "callback received 10s ago". No invoice yet. |
| ✅ **2 — Link & pay** | `payment_pages` + `payment_attempts` + builder + share row + QR + `/pay/[slug]` + `createCheckout` | A client pays through a real link; the attempt row says `paid`. Still no invoice. |
| ✅ **3 — Document** | Issuance pipeline + `after()` handoff + reconcile cron + failure UX + audit event. *Not built:* a `payment.received` outbound webhook event (the document's own `outbound_invoice.*` events do fire) | Payment produces a חשבונית מס קבלה, emailed, visible in reports — and a *failed* issuance is impossible to miss. |
| **4 — Second provider** | One more adapter (Cardcom or Tranzila) | The abstraction is proven by use, not by intention. Anything provider-specific that leaked into the UI gets found here. |
| **5 — Later** | Payment button on an existing document (the other Invoice4U feature), refunds → credit notes, recurring/token charges, `invoiceNotifyUrl` | — |

Phase 1 is deliberately shippable alone: a connect page with nothing behind it is still a connect
page, and it is the slice that de-risks everything else (credentials, webhooks enabled on the
account, which methods actually exist).

---

## 12. Decisions worth making before code

1. **Own pay page, or straight redirect to Grow's hosted form?** ✅ **Settled: own thin page.**
   Recommended and chosen: own thin page
   (branding, VAT split, method choice, i18n, every edge state) → redirect. It is what Invoice4U
   does, and it is the only version where swapping providers doesn't change the client's experience.
2. **Auto-issue when the ITA gate is closed?** Recommended: collect the payment, record it, set
   `document_state = 'blocked'`, tell the business loudly, never fail the payment. Money taken with
   no document is a real compliance exposure, so this state must be impossible to ignore — but
   refusing the client's payment is worse.
3. **Bit → `other` in `PaymentEntry.method`?** Needs a bookkeeper's nod (§3).
4. **Does a payment link need a customer record?** ✅ **Settled: the link binds a customer.** The
   builder picks one, and that customer's name, phone and email pre-fill the payer fields — so the
   client types nothing, and Grow's mandatory phone (§13) is satisfied without asking them for it.
   It stays optional rather than required: a seller who does not have the client on file yet should
   not be blocked from making a link, and in that case the public page collects the three fields
   itself and phase 3 creates the customer from them (dedup on email, then exact name).
5. **One link = one sale, or reusable?** ✅ **Settled: both, chosen per link.** First decided as
   one-time only; reversed once Sasha described her standing links — "פגישת ייעוץ", "התייחסות
   לשימוע": fixed title, fixed price, sent to client after client and paid over and over. So a link
   has a **kind**, fixed at creation:
   - **one-time** — one client, one debt. Consumed by the first payment that *succeeds* (a declined
     card leaves it payable), via a conditional update. A second success is `superseded`: the client
     was charged twice, nothing is issued, and the seller is told to refund one.
   - **reusable** — for anyone. Never bound to a customer, never consumed; every payer enters their
     own details and every payment is its own sale with its own document to that payer.

   The database enforces the difference (`payment_pages_reusable_is_unbound`), not only the code:
   a reusable page carrying a customer would pre-fill a stranger's phone for every payer.

---

## 13. Sasha's flow, step by step

A bookkeeper who already works this way in Invoice4U described her routine. It is the acceptance
test for this feature, so here it is against the design, line by line.

| What she does | Covered | Where |
|---|---|---|
| Opens the clearing module's payment-management pages | ✅ | `/outbound/payment-links` (§2) |
| Creates a link and **types the amount herself** | ✅ | Builder field 3 (§6) |
| **Chooses the number of payments** | ✅ *(was wrong)* | Builder field 5 — promoted out of Advanced; `max_payment_num` |
| Writes a **title** — what it is for | ✅ | Builder field 1; becomes the invoice line description |
| The amount **already includes VAT** | ✅ | Price-including-VAT with the live net/VAT/total split |
| **Copies the link and emails it** to the client | ✅ | Share row: copy · QR · WhatsApp · email |
| The client **fills in their own card details and name** | ✅ | Grow's hosted form; we never see a card |
| The client **picks the number of payments, within her cap** | ✅ | `maxPaymentNum` → provider-side selector |
| On success the client **automatically receives the invoice** | ✅ | §7 — phase 3; this is the whole point |
| She does nothing afterwards: no marking paid, no second document | ✅ | Payment causes the document (§7) |
| Adds the clearing fee into the amount by hand | ⛔ *out of scope by decision* | She does the arithmetic; no fee field |

Two things her description exposes that the design has to answer honestly:

1. **Installments are a first-class field, not an advanced one.** She decides "up to 3 payments" in
   the same breath as the price. The plan had it collapsed under Advanced — corrected above. The
   semantics matter too: Grow's `maxPaymentNum` is a *ceiling*, so the seller caps and the payer
   chooses, which is exactly what she described ("לפי מה שהגדרתי מראש").

2. **Grow will demand a phone number from her client; Invoice4U's page may not.** `pageField[phone]`
   is required by `createPaymentProcess`, and `pageField[fullName]` must contain two words. So the
   page her client sees asks for one field more than the page she is used to. Three options, in
   order of preference: pre-fill both from a bound customer record so the client never types them;
   collect the phone with a plain label ("required by the payment provider"); or ask Grow whether
   the field can be made optional on the account. This is not a thing to discover in front of a
   paying client — it belongs in the plan, which is why it is here.

One default worth her opinion: she creates a link **per debt, per client**, so a link is one-shot in
practice. The plan defaults to reusable with `usage_limit = 1` available (§12.5). Her pattern argues
for one-time being the default instead, with reusable as the opt-in.

---

## Sources

- [Invoice4U — דף תשלום מהיר](https://www.invoice4u.co.il/%D7%93%D7%A3-%D7%AA%D7%A9%D7%9C%D7%95%D7%9D-%D7%9E%D7%94%D7%99%D7%A8-2/)
- [Invoice4U — כפתור תשלום](https://www.invoice4u.co.il/features/payment-button/)
- [Grow Payments — Create payment process](https://developers.grow.business/reference/create-payment-process-1)
- [Grow Payments — Server-to-server callback](https://developers.grow.business/reference/server-response)
- [Grow Payments — Approve transaction](https://developers.grow.business/reference/approve-transaction)
- [Grow Payments — Payment process overview](https://developers.grow.business/reference/the-process)
- [Grow Payments — Invoice server response](https://developers.grow.business/reference/invoice-server-response)

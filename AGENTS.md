# Agent / contributor guide — invoice app (Involoops)

## Next.js and framework versions

This repo uses **Next.js 16** with **React 19**. APIs and file layout can differ from older Next.js docs or from model training cutoffs.

- Before changing routing, RSC, `next/image`, middleware, or config, skim the in-repo guide: `node_modules/next/dist/docs/` (and deprecation notices in the same area).
- Prefer patterns already used in this codebase over generic Stack Overflow answers for older Next versions.

## Stack (short)

| Area | Choice |
|------|--------|
| App | Next.js App Router, TypeScript |
| DB | PostgreSQL via **Drizzle ORM** (`src/db/`, `drizzle.config.ts`, SQL under `drizzle/`) |
| Auth | **Auth.js v5** (`src/auth.ts`, `src/app/api/auth/`) |
| Files | S3-compatible (**MinIO** / AWS); clients in `src/lib/storage.ts`, `src/actions/upload-actions.ts` |
| Email | **Amazon SES** (`src/lib/email/ses.ts`, `SES_*` env vars) |
| Payments | **Stripe** (`src/lib/stripe.ts`, `src/app/api/webhooks/stripe/`) |
| Clearing (tenant's own) | **Grow/Meshulam**, provider-agnostic adapters in `src/lib/payments/` |
| UI | Tailwind v4, Radix/shadcn-style components under `src/components/ui/` |
| AI extraction | **Anthropic** (optional): `ANTHROPIC_API_KEY`; logic under `src/lib/extraction/` |

## Repository layout (where to look)

- `src/app/(app)/` — authenticated app shell (see **Main routes** below).
- `src/app/api/` — route handlers (webhooks, cron, upload, auth, public REST `v1/`).
- `src/features/expenses/` — inbound invoice intake, vendors, dashboards, duplicates (components + actions).
- `src/features/generator/` — outbound invoice creation, customers, templates, REST API helpers (components + actions).
- `src/actions/` — **shared / cross-domain** server actions only (auth, mfa, gdpr, locale, mode, subscription, etc.). Domain-specific actions live under `src/features/<domain>/actions/`.
- `src/components/` — **shared** UI only: `ui/`, `shell/`, `shared/`, `settings/`, `admin/`, `auth/`. Domain components live under `src/features/<domain>/components/`.
- `src/db/schema/` — Drizzle table definitions; keep migrations in sync with production. Schemas stay centralised so `relations.ts` can wire both domains.
- `src/lib/` — domain helpers (email, i18n, extraction, Stripe, Gmail, storage, etc.). `src/lib/outbound/` is generator-only by convention.
- `src/proxy.ts` — auth gate and public-route allowlist. Named `middleware.ts` until Next 16 deprecated that convention; the rename is the whole migration here, since the file was already a default export.
- `src/instrumentation.ts` — Node boot hook (e.g. Gmail `watch` renewal); must stay Edge-safe.
- `scripts/` — seeds, cron wrappers, Gmail OAuth helper; run with `npx tsx scripts/...`.

### Domain boundary (enforced by ESLint)

`src/features/expenses/**` and `src/features/generator/**` MUST NOT import each other. The rule lives in `eslint.config.mjs` (`no-restricted-imports`). The two sides meet only through:

- the shell `mode-switcher` / `creator-shell` (the user-facing toggle), and
- shared modules under `src/lib/**`, `src/db/**`, `src/components/{ui,shared,shell}/**`, `src/auth.ts`.

Anything outside both feature folders (e.g. `src/components/settings/**`) may import from either domain — those are consumers, not peers.

**Product / behavior spec (technology-agnostic):** `README.md`. **Env variable names and comments:** `.env.example` (source of truth).

## Main routes (`src/app/(app)/`)

| Area | Path segment |
|------|----------------|
| Dashboard & admin tabs | `dashboard/` |
| Invoice list / detail / upload | `invoices/`, `invoices/[id]/`, `invoices/upload/` |
| Pending approval | `pending/` |
| Review | `review/` |
| Duplicates | `duplicates/` |
| Income / profit | `income/`, `profit/` |
| Vendors | `vendors/`, `vendors/[id]/` |
| Outbound invoicing | `outbound/` |
| Settings | `settings/` |
| Tutorials | `tutorials/`, `tutorials/[slug]/` |
| User admin | `admin/users/` |

## Proxy (`src/proxy.ts`, formerly `middleware.ts`)

- **Default:** requests go through Auth.js middleware; unauthenticated users are redirected to `/login` with `callbackUrl`.
- **Skipped (public):** `/`, legal pages (`/privacy`, `/terms`, `/accessibility`, `/delete-account`), `/contact`, `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`, `/api/auth/*`, `/api/webhooks/ses`, `/api/webhooks/gmail`, `/api/webhooks/stripe`, `/api/webhooks/payments/*`, `/api/cron/*`, `/consent/*`, `/pay/*`.
- **Special case:** `/api/files/preview` — middleware skips `protectedAuth` (`NextResponse.next()` only) so the **route handler** enforces auth; avoids redirecting API/iframe clients to `/login` HTML.

## Auth (`src/auth.ts`)

- **Session strategy:** JWT (not DB sessions table).
- **Adapter:** Drizzle with explicit `users` / `accounts` table mapping (defaults would break OAuth).
- **`AUTH_URL` / `NEXTAUTH_URL`:** must match the browser URL; **HTTPS** here drives `useSecureCookies` and `__Secure-` cookie names—needed when the app is behind TLS termination and sees `http` internally (see comments in `auth.ts`).
- **Providers:** Google (if `AUTH_GOOGLE_*` set), credentials (email/password), plus internal “switch account” flow using `SESSION_COOKIE_NAME` / JWT decode (see file).

## Instrumentation (`src/instrumentation.ts`)

- Runs only in **Node** runtime (`NEXT_RUNTIME === "nodejs"`), not Edge.
- On startup, may renew Gmail **watch** subscription (`renewWatchIfExpiring` in `src/lib/gmail/renew.ts`). Safe no-op if `GMAIL_*` is unset or watch not registered.

## i18n (`src/lib/i18n/`)

- **Locales:** `en`, `he` (see `config.ts`).
- **Cookie:** `NEXT_LOCALE` (`LOCALE_COOKIE`).
- **Server API:** `getLocale()`, `getDictionary()`, `getLocaleTag()` in `server.ts`.
- **Adding a language:** steps are documented in `config.ts` (new locale, `localeConfig`, dictionary file, register in `dictionaries/index.ts`).

## Environment variables

Do not duplicate the full list here—**`.env.example`** is authoritative. Grouping for navigation:

| Group | Purpose |
|-------|---------|
| `AUTH_*`, `NEXTAUTH_URL` | Auth.js, OAuth, cookies |
| `DATABASE_URL` | Postgres |
| `S3_*`, `S3_PUBLIC_ENDPOINT` | Object storage (MinIO/AWS) |
| `SES_*` | Outbound email (SESv2) |
| `STRIPE_*` | Billing + webhook secret |
| `CRON_SECRET` | Bearer for `/api/cron/*` |
| `EMAIL_FUNNELS_ENABLED` | Master switch for funnel automation |
| `ANTHROPIC_API_KEY`, `USER_API_KEY_ENCRYPTION_SECRET` | LLM extraction + BYOK key encryption |
| `GMAIL_*` | **Separate** GCP/OAuth + Pub/Sub for inbox intake (not the same as `AUTH_GOOGLE_*`) |
| `DEFAULT_DISPLAY_CURRENCY`, `FX_*` | Dashboard FX display (`src/lib/fx.ts`) |
| `INVOICE_DEBUG_AUTH`, `INVOICE_DEBUG_DB` | Verbose auth / DB connection logging (`1` to enable) |

## Extraction pipeline

- PDF segmentation, text/vision/LLM extractors live under **`src/lib/extraction/`**.
- Optional **Anthropic** key for scans / LLM paths; users can **BYOK** in settings (encrypted with `USER_API_KEY_ENCRYPTION_SECRET` or derived from `AUTH_SECRET`).

## Conventions

- **Multi-tenancy:** scope all data by user; never leak cross-tenant rows.
- **Admin:** `users.isAdmin` (`src/lib/is-user-admin.ts`). Mirror existing admin actions for gated mutations.
- **Server actions:** small return payloads; `revalidatePath` / `router.refresh()` when UI must reflect writes.
- **Secrets:** never commit `.env`, `.env.local`, `.env.server`. Production deploy may rsync env separately (`production_deploy.sh`).

## Security-sensitive areas

- **Email to an address a user chose** — call `guardUserEmailSend` (`src/lib/email/send-guard.ts`) right before sending, with the user-written text. It limits volume per account, per document and for all accounts together, and refuses links to other sites. The sandbox sends no mail at all (`OUTBOUND_EMAIL=off` in `docker-compose.sandbox.yml`). It also refuses requests from outside Israel unless the account has the `email_outside_israel` grant (Admin > Users). Invoice email is currently switched off entirely (`INVOICE_EMAIL_ENABLED` in `send-limits.ts`). Added after two accounts sent about 69,000 phishing emails through invoice sending (November 2026).
- **A business's own invoice email text** — `outbound_email_templates`, one row per account per document language, edited at `/creator/template`. Read it only through `src/lib/outbound/invoice-email-template.ts`. Auto-send mails it with nobody reading it first, so the save action refuses outside links and unknown `{placeholders}` (`invoice-email-template-rules.ts`), and `guardUserEmailSend` still checks the rendered text at send time. Keep both.
- **Stripe webhook** — verify signature with `STRIPE_WEBHOOK_SECRET`.
- **Gmail webhook** — Pub/Sub OIDC audience (`GMAIL_PUBSUB_AUDIENCE`).
- **Cron** — require `Authorization: Bearer <CRON_SECRET>`.
- **Uploads** — preserve user scoping and size limits from existing presign/process routes.
- **Customer import files** — parsed only in a worker thread (`src/lib/customers/import/parse-in-worker.ts`: heap cap, timeout, empty env, 2 at a time). Never call `readImportFile` from request or job code directly. The worker is a separate esbuild bundle (`scripts/build-import-worker.mjs`, run by `npm run build`; outside production it rebuilds on first use).
- **File previews** — `/api/files/preview` refuses any object whose key is not under `{userId}/`. Sandbox copies of a production database trip this on every historical row; that is expected and documented in `docs/deployment-sandbox.md`. Never relax the check to quiet it — it cannot tell an account's own previous id from another account's.
- **CSP / headers** — global policy in `next.config.ts`; changing it can break GTM, MinIO, or PDF previews—test carefully.

## Payments / clearing (`src/lib/payments/`)

Two different things share the word "payments" in this repo. **Stripe** is how
InvoLoops bills its own subscribers (`src/lib/stripe.ts`). This section is the
other one: a business's **own** clearing account, used to take money from *its*
clients. InvoLoops never holds those funds — it creates the payment link and
issues the document.

- **Provider-agnostic by contract.** `provider.ts` defines the adapter; nothing
  above it may branch on `provider === "grow"`. The connect form is generated
  from `credentialFields`, the method checkboxes from `capabilities.methods`.
  Adding a provider is a file under `providers/` plus a `live: true` in
  `registry.ts` — the Postgres enum already holds every id, so no migration.
- **Credentials** are AES-256-GCM at rest (`credentials-crypto.ts`, same key
  derivation as `shaam/token-crypto.ts`). `credentialsFor()` is the only path to
  plaintext and is `server-only`; every read a page can reach returns the masked
  `ConnectionView`.
- **Grow signs nothing** (`capabilities.webhookSignature: "none"`). The
  unguessable per-connection token in the callback URL is authentication, not
  integrity: **no amount from a callback body may ever cause a tax document.**
  Re-read the transaction with `fetchTransaction()` and compare against the
  expected amount first. The webhook route says this where the issuance code
  will go.
- **The webhook persists and acknowledges, then returns.** Grow resends up to
  five more times without an acknowledgement, so issuance must happen out of
  band from the persisted row, never inline in the request.
- **Connect page:** `/settings/payments` (catalogue) → `/settings/payments/grow`
  (wizard). It also shows whether issuing the document could even succeed
  (`getIssuanceReadiness`) — a business that collects money and silently gets no
  invoice will not use the feature twice.
- Always on — there is no feature switch. Env: `PAYMENT_CREDENTIALS_ENCRYPTION_SECRET`
  (set it before the first business connects and never change it: rows encrypted under
  the old key stop decrypting). Per-tenant credentials live in the DB, never in env.
- **Payment links** (`pages.ts`, `checkout.ts`, `settle.ts`): `/outbound/payment-links`
  (seller) and public `/pay/[slug]` (client). A link is **one-time** (one client,
  consumed by the first *successful* payment) or **reusable** (a standing price, paid
  any number of times, never bound to a customer — enforced by a DB check).
- **`settle.ts` is the money logic.** It finds the attempt by the id we echoed to the
  provider, re-reads the transaction, compares against the attempt's snapshot (never the
  live page, never the body), then consumes a one-time page with a conditional update.
  `scripts/verify-payment-settlement.ts` covers it in CI with a fake adapter — extend it
  when you change settlement.
- **Public pages render bare.** The proxy sets `x-bare-page` on `/pay/*` and the root
  footer hides itself; the page carries its own privacy / terms / accessibility links,
  which are a legal requirement, not decoration.
- **Payment → document** (`src/lib/outbound/payment-link-issuance.ts`). A settled payment
  issues a חשבונית מס קבלה — a קבלה for an Osek Patur, who may not issue tax invoices —
  as the business owner, and emails it to the payer. Started by the webhook's `after()`;
  `/api/cron/payment-reconcile` (every 5 minutes, `docker/cron/crontab`) is the safety net.
  **Exactly one document per payment** rests on three things — keep all three: a lease
  (`document_claimed_at`) so the webhook and the cron never both issue; the draft id
  saved the moment it exists, so a crash resumes on that draft; and the invoice's own
  status deciding whether to issue, so a resume after a successful issue does not issue
  again. `blocked` (the seller must fix it) is never auto-retried; `failed` is, on a
  backoff. `scripts/verify-payment-issuance.ts` covers all of it — extend it when you
  change issuance.
- The public done page promises an emailed invoice only when no **hard** gate is shut
  (`canPromiseInvoiceForPage`). A missing Tax Authority connection is not one: below the
  allocation threshold no number is needed, and above it the email is queued.

## Saved items / products (`src/lib/products/`)

The "Items" (פריטים) list at `/outbound/products`: what a business sells, picked into a document line from the description box (`product-line-input.tsx`).

- **A line is a copy, not a link.** Picking an item copies its text and price onto the line; `productId` / `sku` / `unit` ride along in the line JSON as a reference only. Editing or archiving an item never changes a document. Items are archived, never deleted.
- **A price in another currency** is converted on the line at the Bank of Israel rate the form holds (`lineUnitPriceInCurrency`); with no rate it is left empty.
- **Lines are before VAT.** A price saved "including VAT" goes on the line as `price / 1.18` at **4 decimals** (`lineUnitPriceFor`), so the document total comes back to the saved price; the form takes VAT from the unrounded sum for the same reason. Don't round it to 2.
- **The SKU is never printed.** It is not in the signed canonical document or the PDF. `resolveLineProducts` (called by the create / update-draft operations) checks a line's `productId` / `sku` belongs to the account and stamps the catalogue's values; an unknown reference is refused.
- **Rules live in `rules.ts`** (pure): every write path — form, REST, MCP, file import — goes through `normalizeProduct`. SKU and barcode are unique per account; names are not.
- **Import** (`import-file.ts`, `/api/products/import`) is stateless and has no mapping step; the file is read by the customer import's worker (see Security-sensitive areas). Export uses the same columns, so it imports back. `npm run test:products` covers rules and import.
- Access rides on `view_outbound` / `manage_outbound`; API scopes are `products:read` / `products:write`.

## Email funnels

- DB-backed: `email_funnels`, steps, user state. Seed: `scripts/seed-email-funnels.ts`.
- **`EMAIL_FUNNELS_ENABLED=false`:** disables new entries and sends (`src/lib/email/funnel-enabled.ts`); unsubscribe/account cleanup still runs.
- Cron hits `POST /api/cron/funnel-emails` with `CRON_SECRET`.

## Cron and background work

- Host cron calls secured routes under `src/app/api/cron/`. Shell example: `scripts/cron-funnel-emails.sh`.

## Mobile app (`mobile/`)

The phone app is a separate Expo project, already created. Deploy instructions: [`mobile/README.md`](./mobile/README.md). Run EAS only from `mobile/`. The project is `@ttp-go/involoops` (`e11deda7-ffae-4405-a52f-061be40ed368`). Do not run `eas init` or any EAS command from the repository root — the root is this Next.js app, and EAS will create a new Expo project named after the folder.

## Deploy (typical)

- **`production_deploy.sh`:** rsync project (excludes `node_modules`, `.next`, `.git`), sync `.env`, then `docker compose up -d --build app`.
- **Disk:** monitor Docker images and build cache on small VPS; prune when needed.

## Git and scope

- Do **not** commit or push unless the user explicitly asks.
- Keep changes scoped; avoid drive-by refactors and **unsolicited** new markdown files (this file and `CLAUDE.md` are the agent entry points).

## Quality bar

- Match local style: imports, errors, component patterns.
- After non-trivial edits: `npm run lint` and `npm run build` when possible.
- No `npm test` wired by default.

## Common commands

| Task | Command |
|------|---------|
| Dev | `npm run dev` |
| Build / start | `npm run build` / `npm run start` |
| Lint | `npm run lint` |
| Drizzle | `npx drizzle-kit generate` / `push` (per team workflow) |
| Scripts | `npx tsx scripts/<name>.ts` |

## Local Docker (`docker-compose.yml`)

- Project name **`invoices`**. Ports: app **3055** → 3000, MinIO API **9105**, pgAdmin **5051** (often localhost-only). See file header for required env vars.

## In-app help agent (`src/components/shell/help-agent.tsx`)

A TalkToPC voice/text agent that teaches the product (navigate, highlight, read page headings) and, through allowlisted actions, reads and changes account data for the signed-in user. The component sets `window.__involoopsHelp` in the logged-in shell and then loads `https://cdn.talktopc.com/involoops-embed.js` (skipped inside iframes). No env vars (agent and app ids are built into the embed). The app owns the route map (`src/lib/help-agent/routes.ts`) and `data-highlight` keys; the embed script lives in `talktopc/ttp-sdk-front` (`embeds/involoops.js`). Renaming a route: update the map, run `npx tsx scripts/verify-help-routes.ts`. **Actions:** the agent can also run a fixed set of MCP tools as the signed-in user via the `involoops_action` browser tool → `host.action` → `POST /api/help/action` (session cookie, no token reaches TalkToPC). Allowlist, per-tool scopes, the team capabilities a member acting-as the owner must hold (checked on both phases — the session id alone is the owner's), and the signed confirm ticket live in `src/lib/help-agent/actions.ts`; the dialog shows every signed field and names the document or customer behind an id, and a call too large to show in full, or carrying a key the tool's schema does not declare, is refused; the click guards against the LLM, not against same-origin script (the embed itself can call the route), so keep the embed trusted; every change (and every irreversible one, marked `final`) needs a click in the dialog rendered by `help-agent.tsx`. Adding a tool: add it to `HELP_ACTIONS`, run `npx tsx scripts/verify-help-actions.ts` (needs `NODE_OPTIONS="--require ./scripts/stub-server-only.cjs"`). **Knowledge:** the agent's TalkToPC knowledge base is the public FAQ (`/he/faq`, `/en/faq`), every screen guide (`/he|en/learn/<slug>`) and the user guide, read from their URLs (`src/lib/help-agent/knowledge.ts`). TalkToPC reads a URL only when it is added, so after a deploy that changes `docs/faq`, `docs/help-pages*` or `docs/user-guide`, re-add the changed documents; `npx tsx scripts/build-help-agent-kb.ts` lists them and checks the Hebrew and English sources are in step.

import {
  pgTable,
  pgEnum,
  uuid,
  text,
  varchar,
  numeric,
  integer,
  boolean,
  jsonb,
  timestamp,
  index,
  unique,
  check,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import { users } from "./users";
import { businessEntities } from "./business-entities";
import { customers } from "./customers";
import { outboundInvoices } from "./outbound-invoices";
import { paymentProviderConnections } from "./payment-provider-connections";

/**
 * The two ways a seller actually uses a payment link.
 *
 *   one_time  one client, one debt. The seller types the amount for this
 *             client, often binds the customer, sends it, and the link is
 *             consumed by the first payment that succeeds.
 *   reusable  a standing price for a standard service — "פגישת ייעוץ",
 *             "התייחסות לשימוע". Created once, sent to client after client,
 *             paid any number of times. Never consumed, never bound to one
 *             customer: each payer enters their own details, and each payment
 *             is its own sale with its own document to that payer.
 *
 * The difference is not cosmetic. It decides whether a second successful
 * payment is a double charge to refund (`one_time` → `superseded`) or simply
 * the next client (`reusable` → `paid`).
 */
export const PAYMENT_PAGE_KINDS = ["one_time", "reusable"] as const;
export type PaymentPageKind = (typeof PAYMENT_PAGE_KINDS)[number];
export const paymentPageKindEnum = pgEnum(
  "payment_page_kind",
  PAYMENT_PAGE_KINDS,
);

/**
 * Lifecycle of a payment page.
 *
 * A `one_time` page is consumed by the first payment that *succeeds*.
 * "Succeeds" is the important word — a declined card must leave the link
 * payable, or a client whose first attempt fails is stuck with a dead link and
 * has to ask for a new one. A `reusable` page never reaches `paid`.
 *
 *   active    payable
 *   paid      a one-time page consumed by a successful payment (terminal)
 *   inactive  the seller closed it by hand; the URL still resolves and says so
 *   expired   past `expiresAt` (set lazily on read, and by the reconcile cron)
 *   archived  hidden from the list; kept for the money trail
 */
export const PAYMENT_PAGE_STATUSES = [
  "active",
  "paid",
  "inactive",
  "expired",
  "archived",
] as const;
export type PaymentPageStatus = (typeof PAYMENT_PAGE_STATUSES)[number];
export const paymentPageStatusEnum = pgEnum(
  "payment_page_status",
  PAYMENT_PAGE_STATUSES,
);

/**
 * How far a single checkout got.
 *
 *   created          our row exists; the client has not left for the provider
 *   redirected       sent to the provider's hosted page
 *   paid             the provider confirmed it, and we re-read it to be sure
 *   failed           the provider reported a failure, or the client cancelled
 *   expired          the provider's link timed out with nothing confirmed
 *   amount_mismatch  confirmed, but for an amount that is not what the page
 *                    asked for. Never issues a document; needs a human.
 *   superseded       confirmed, but the one-time page was already consumed by
 *                    another attempt. Money was taken twice; needs a human.
 *                    Cannot happen on a reusable page.
 */
export const PAYMENT_ATTEMPT_STATUSES = [
  "created",
  "redirected",
  "paid",
  "failed",
  "expired",
  "amount_mismatch",
  "superseded",
] as const;
export type PaymentAttemptStatus = (typeof PAYMENT_ATTEMPT_STATUSES)[number];
export const paymentAttemptStatusEnum = pgEnum(
  "payment_attempt_status",
  PAYMENT_ATTEMPT_STATUSES,
);

/**
 * Whether the document this payment should produce has been produced.
 *
 * Separate from `status` because the two fail independently: the money can be
 * taken (`status = paid`) while the document cannot be issued at all. That
 * combination is the one this whole feature has to surface rather than hide.
 *
 *   pending  owed, not yet attempted (phase 3 picks these up)
 *   issued   the document exists; `outboundInvoiceId` points at it
 *   failed   issuance was attempted and errored; retryable
 *   blocked  issuance cannot be attempted (ITA gate shut, SHAAM refused);
 *            not retryable until the seller fixes something
 *   skipped  the seller turned auto-issue off on the page
 */
export const PAYMENT_DOCUMENT_STATES = [
  "pending",
  "issued",
  "failed",
  "blocked",
  "skipped",
] as const;
export type PaymentDocumentState = (typeof PAYMENT_DOCUMENT_STATES)[number];
export const paymentDocumentStateEnum = pgEnum(
  "payment_document_state",
  PAYMENT_DOCUMENT_STATES,
);

/** What the public page shows above the amount. */
export interface PaymentPageAppearance {
  /** `logo` uses the business's saved logo; `none` shows no image. */
  image: "logo" | "none";
}

/**
 * A payment page: one sale, one link.
 *
 * The seller types a title and a VAT-inclusive price, picks who it is for and
 * how many instalments to allow, and gets a URL. Everything the client sees is
 * rendered from this row.
 *
 * `amount` is what the client pays, VAT included, exactly as the seller typed
 * it — Israeli sellers price in gross. The net/VAT split is derived at display
 * and at issuance from `vatRate`, never stored pre-split, so a rate change
 * cannot silently restate an old page.
 */
export const paymentPages = pgTable(
  "payment_pages",
  {
    id: uuid().primaryKey().defaultRandom(),
    businessEntityId: uuid("business_entity_id")
      .notNull()
      .references(() => businessEntities.id, { onDelete: "restrict" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /**
     * The clearing connection this page charges through. `restrict` so a
     * connection with pages cannot be deleted out from under them; disabling
     * a connection is the supported way to stop its pages.
     */
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => paymentProviderConnections.id, {
        onDelete: "restrict",
      }),

    /**
     * Public identifier in the URL. Random base32, never sequential — a
     * guessable slug would let anyone enumerate other businesses' sales,
     * including the amounts and who they are for.
     */
    slug: varchar({ length: 16 }).notNull(),

    kind: paymentPageKindEnum("kind").notNull().default("one_time"),

    /** What is being sold. Becomes the invoice line description. */
    title: text().notNull(),
    description: text(),

    /** VAT-inclusive, as typed. Decimal string, two places. */
    amount: numeric({ precision: 12, scale: 2 }).notNull(),
    currency: varchar({ length: 3 }).notNull().default("ILS"),
    /**
     * Frozen from the statutory rate when the page is created, so a page
     * created before a rate change keeps charging and invoicing at the rate
     * the seller priced with. 0 for a seller who does not charge VAT.
     */
    vatRate: numeric("vat_rate", { precision: 5, scale: 2 })
      .notNull()
      .default("18"),

    status: paymentPageStatusEnum("status").notNull().default("active"),

    /**
     * Ceiling on instalments, not a fixed count: the provider shows the payer
     * a selector from 1 to this number. 1 means a single payment and no
     * selector.
     */
    maxInstallments: integer("max_installments").notNull().default(1),

    /** Issue and email a חשבונית מס קבלה automatically once paid. */
    autoIssueDocument: boolean("auto_issue_document").notNull().default(true),

    /**
     * Methods offered, intersected with the connection's enabled set at
     * checkout time. Empty means "whatever the connection allows".
     */
    enabledMethods: jsonb("enabled_methods")
      .$type<string[]>()
      .notNull()
      .default([]),

    appearance: jsonb()
      .$type<PaymentPageAppearance>()
      .notNull()
      .default({ image: "logo" }),

    /**
     * Who a one-time link is for. The customer's name, phone and email
     * pre-fill the provider's mandatory payer fields so the client types
     * nothing. Optional: a seller who does not have them on file yet should not
     * be blocked, and then the public page collects the three fields itself.
     *
     * Always null on a reusable page, which by definition is for anyone —
     * binding one customer would pre-fill a stranger's phone for every payer.
     */
    customerId: uuid("customer_id").references(() => customers.id, {
      onDelete: "set null",
    }),

    expiresAt: timestamp("expires_at", { withTimezone: true }),

    /**
     * One-time consumption; always null on a reusable page. Written together
     * by a conditional
     * `UPDATE ... WHERE paid_attempt_id IS NULL`, so two simultaneous payers
     * cannot both consume the page: the loser is recorded as `superseded` on
     * its own attempt rather than silently producing a second charge that
     * nobody reconciles.
     */
    paidAt: timestamp("paid_at", { withTimezone: true }),
    paidAttemptId: uuid("paid_attempt_id"),

    /** Language the public page renders in — the seller's choice, not the visitor's. */
    locale: varchar({ length: 5 }).notNull().default("he"),
    /** Shown on the done page instead of the default thank-you. */
    thankYouNote: text("thank_you_note"),
    /** Seller-only. Never rendered on the public page. */
    internalNote: text("internal_note"),

    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    unique("payment_pages_slug_unique").on(table.slug),
    /**
     * A reusable page is for anyone: never bound to one customer, never
     * consumed. Enforced by the database because a page that broke either
     * rule would charge or invoice the wrong person.
     */
    check(
      "payment_pages_reusable_is_unbound",
      sql`${table.kind} = 'one_time' OR (${table.customerId} IS NULL AND ${table.paidAttemptId} IS NULL)`,
    ),
    index("payment_pages_entity_status_idx").on(
      table.businessEntityId,
      table.status,
    ),
    index("payment_pages_connection_idx").on(table.connectionId),
  ],
);

/**
 * One row per checkout started. This is the money trail, and the target the
 * reconcile cron sweeps.
 *
 * The row is written **before** the client is redirected to the provider, which
 * is what makes an abandoned payment visible instead of invisible.
 */
export const paymentAttempts = pgTable(
  "payment_attempts",
  {
    id: uuid().primaryKey().defaultRandom(),
    /**
     * Nullable so the future "pay this already-issued invoice" flow can share
     * this table without a page behind it.
     */
    paymentPageId: uuid("payment_page_id").references(() => paymentPages.id, {
      onDelete: "restrict",
    }),
    businessEntityId: uuid("business_entity_id")
      .notNull()
      .references(() => businessEntities.id, { onDelete: "restrict" }),
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => paymentProviderConnections.id, {
        onDelete: "restrict",
      }),

    status: paymentAttemptStatusEnum("status").notNull().default("created"),

    /**
     * Snapshot of what the page asked for, taken when the client pressed Pay.
     * The comparison the webhook makes is against *this*, not against the live
     * page — a seller editing the price mid-checkout must not retroactively
     * change what the client agreed to pay.
     */
    expectedAmount: numeric("expected_amount", {
      precision: 12,
      scale: 2,
    }).notNull(),
    expectedCurrency: varchar("expected_currency", { length: 3 }).notNull(),

    /** What the provider confirmed, read back from the provider itself. */
    paidAmount: numeric("paid_amount", { precision: 12, scale: 2 }),
    paidCurrency: varchar("paid_currency", { length: 3 }),

    providerProcessId: text("provider_process_id"),
    providerProcessToken: text("provider_process_token"),
    /** The provider's transaction id. The idempotency anchor. */
    externalTransactionId: text("external_transaction_id"),
    /** Grow: `asmachta`. Printed on the receipt as the payment reference. */
    providerReference: text("provider_reference"),

    methodKind: text("method_kind"),
    /** Last four digits only. A full card number must never reach us. */
    cardSuffix: varchar("card_suffix", { length: 4 }),
    cardBrand: text("card_brand"),
    installments: integer(),

    payerName: text("payer_name"),
    payerPhone: text("payer_phone"),
    payerEmail: text("payer_email"),

    paidAt: timestamp("paid_at", { withTimezone: true }),
    /** When the provider's hosted link stops working (~10 min for Grow). */
    checkoutExpiresAt: timestamp("checkout_expires_at", {
      withTimezone: true,
    }),
    /** When `acknowledge()` confirmed receipt of the callback. */
    acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true }),

    documentState: paymentDocumentStateEnum("document_state")
      .notNull()
      .default("pending"),
    documentError: text("document_error"),
    /**
     * Why, as a code (`PaymentDocumentReason`). `documentError` keeps the
     * operation's own message for logs; the seller's page renders this in
     * the seller's language — issuance often runs from the cron, where there
     * is no seller locale to write a sentence in.
     */
    documentErrorCode: text("document_error_code"),
    documentAttempts: integer("document_attempts").notNull().default(0),
    /**
     * A lease on issuing this attempt's document. Issuance starts from two
     * places — the webhook's after() hook and the reconcile cron — and they
     * must never both issue. Whoever moves this off NULL (or past an expired
     * lease) with a conditional update owns the attempt. A lease rather than
     * a row lock because issuing spans several transactions no lock covers.
     */
    documentClaimedAt: timestamp("document_claimed_at", { withTimezone: true }),
    /** When the cron may retry a failed issuance (backoff). */
    documentNextRetryAt: timestamp("document_next_retry_at", {
      withTimezone: true,
    }),
    /**
     * The customer the document was issued to, resolved once and stored so a
     * retry after a crash reuses it rather than creating a duplicate.
     */
    customerId: uuid("customer_id").references(() => customers.id, {
      onDelete: "set null",
    }),
    outboundInvoiceId: uuid("outbound_invoice_id").references(
      () => outboundInvoices.id,
      { onDelete: "set null" },
    ),

    /** Redacted through an allowlist — see `redactCallbackBody`. */
    rawCallback: jsonb("raw_callback").$type<Record<string, string>>(),

    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    /**
     * The single most important constraint in the feature. Grow resends a
     * callback up to five more times, so without this a retry would be
     * indistinguishable from a second payment — and in phase 3 that means a
     * second tax document against one payment.
     *
     * `external_transaction_id` is null until a provider confirms something,
     * and several in-flight attempts share that null. That is fine without a
     * partial index: a Postgres UNIQUE constraint treats NULLs as distinct,
     * so only two *confirmed* attempts for the same transaction collide.
     */
    unique("payment_attempts_connection_txn_unique").on(
      table.connectionId,
      table.externalTransactionId,
    ),
    index("payment_attempts_page_idx").on(table.paymentPageId),
    index("payment_attempts_entity_status_idx").on(
      table.businessEntityId,
      table.status,
      table.createdAt,
    ),
    index("payment_attempts_document_state_idx").on(table.documentState),
    index("payment_attempts_document_due_idx")
      .on(table.documentState, table.documentNextRetryAt)
      .where(sql`${table.status} = 'paid'`),
  ],
);

export const paymentPagesRelations = relations(paymentPages, ({ one, many }) => ({
  businessEntity: one(businessEntities, {
    fields: [paymentPages.businessEntityId],
    references: [businessEntities.id],
  }),
  user: one(users, {
    fields: [paymentPages.userId],
    references: [users.id],
  }),
  connection: one(paymentProviderConnections, {
    fields: [paymentPages.connectionId],
    references: [paymentProviderConnections.id],
  }),
  customer: one(customers, {
    fields: [paymentPages.customerId],
    references: [customers.id],
  }),
  attempts: many(paymentAttempts),
}));

export const paymentAttemptsRelations = relations(
  paymentAttempts,
  ({ one }) => ({
    page: one(paymentPages, {
      fields: [paymentAttempts.paymentPageId],
      references: [paymentPages.id],
    }),
    connection: one(paymentProviderConnections, {
      fields: [paymentAttempts.connectionId],
      references: [paymentProviderConnections.id],
    }),
    outboundInvoice: one(outboundInvoices, {
      fields: [paymentAttempts.outboundInvoiceId],
      references: [outboundInvoices.id],
    }),
  }),
);

export type PaymentPageRow = typeof paymentPages.$inferSelect;
export type PaymentAttemptRow = typeof paymentAttempts.$inferSelect;

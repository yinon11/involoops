import {
  pgTable,
  pgEnum,
  uuid,
  text,
  jsonb,
  timestamp,
  index,
  unique,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { users } from "./users";
import { businessEntities } from "./business-entities";
import { PAYMENT_PROVIDER_IDS } from "@/lib/payments/registry";

/**
 * Clearing providers InvoLoops can talk to. Single source of truth is
 * `PAYMENT_PROVIDER_IDS` in `src/lib/payments/registry.ts` — keep them in
 * sync, exactly as `documentTypeEnum` tracks `DOCUMENT_TYPES`.
 *
 * Only `grow` has an adapter today. The others are in the enum so that
 * adding one is a new file under `src/lib/payments/providers/` plus a
 * registry flag, not a migration.
 */
export const paymentProviderEnum = pgEnum(
  "payment_provider",
  PAYMENT_PROVIDER_IDS,
);

export const PAYMENT_ENVIRONMENTS = ["sandbox", "production"] as const;
export type PaymentEnvironment = (typeof PAYMENT_ENVIRONMENTS)[number];
export const paymentEnvironmentEnum = pgEnum(
  "payment_environment",
  PAYMENT_ENVIRONMENTS,
);

/**
 * Lifecycle of one business's connection to one clearing provider.
 *
 *   pending             credentials saved, never successfully verified
 *   connected           the provider accepted the credentials
 *   verification_failed the provider refused them; `lastVerifyError` says why
 *   disabled            the business turned it off; credentials are wiped
 *
 * `disabled` keeps the row rather than deleting it: payment pages and
 * (from phase 2) payment attempts reference the connection, and the money
 * trail has to stay readable for the statutory seven years even after the
 * business stops clearing through that account.
 */
export const PAYMENT_CONNECTION_STATUSES = [
  "pending",
  "connected",
  "verification_failed",
  "disabled",
] as const;
export type PaymentConnectionStatus =
  (typeof PAYMENT_CONNECTION_STATUSES)[number];
export const paymentConnectionStatusEnum = pgEnum(
  "payment_connection_status",
  PAYMENT_CONNECTION_STATUSES,
);

/**
 * Non-secret echo of the saved credentials, for display only.
 *
 * The connect page has to be able to say *which* account is connected
 * without being able to say what the key is — "Account ••••3421" is the
 * difference between a page a business trusts and a page that asks them to
 * re-paste credentials to find out what they already saved.
 */
export interface PaymentCredentialsHint {
  /** Masked identifiers, keyed by the adapter's own field keys. */
  [fieldKey: string]: string;
}

/**
 * The most recent server-to-server callback this connection received,
 * redacted down to the fields the UI shows. Not a transaction record —
 * phase 2's `payment_attempts` is that. This exists so the connected card
 * can say "last callback 11 minutes ago", which is the one piece of
 * information that tells a business whether Grow actually enabled webhooks
 * on their account.
 */
export interface PaymentWebhookSample {
  receivedAt: string;
  /** Provider's own transaction identifier, when the body carried one. */
  externalTransactionId: string | null;
  /** Decimal string, as the provider sent it. Display only. */
  amount: string | null;
  currency: string | null;
  /** `true` when `acknowledge()` (Grow's approveTransaction) succeeded. */
  acknowledged: boolean;
}

/**
 * One row per (business entity, provider, environment).
 *
 * Holds the encrypted API credentials InvoLoops uses to create checkout
 * sessions on behalf of the business. The business clears to its **own**
 * account — InvoLoops never holds funds — so these credentials are the
 * tenant's property and are treated like the SHAAM tokens next door:
 * AES-256-GCM at rest, decrypted only in the Node runtime, never returned
 * across the server→client boundary.
 *
 * Crypto lives in `src/lib/payments/credentials-crypto.ts`; the whole
 * credential set is encrypted as one JSON blob rather than column-per-field
 * so that adding a provider with different fields needs no migration.
 */
export const paymentProviderConnections = pgTable(
  "payment_provider_connections",
  {
    id: uuid().primaryKey().defaultRandom(),
    /**
     * Authoritative tenant scope. `restrict` because a connection is part
     * of the money trail: an entity with payment history must not be
     * deletable out from under it.
     */
    businessEntityId: uuid("business_entity_id")
      .notNull()
      .references(() => businessEntities.id, { onDelete: "restrict" }),
    /** Denormalised owner for quick query paths; not part of uniqueness. */
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: paymentProviderEnum("provider").notNull(),
    environment: paymentEnvironmentEnum("environment").notNull(),
    status: paymentConnectionStatusEnum("status").notNull().default("pending"),

    /** What the business calls this account. Free text, shown in the UI. */
    label: text("label"),

    /** AES-256-GCM over the JSON credential blob. Null once disabled. */
    credentialsCiphertext: text("credentials_ciphertext"),
    credentialsIv: text("credentials_iv"),
    credentialsTag: text("credentials_tag"),
    /** Masked, display-only echo. Safe to send to the client. */
    credentialsHint: jsonb("credentials_hint").$type<PaymentCredentialsHint>(),

    /**
     * Payment methods the business turned on, intersected with what the
     * adapter reports the account can actually do. Empty means "whatever
     * the provider's page offers" — a connection that has never been
     * verified does not yet know what it has.
     */
    enabledMethods: jsonb("enabled_methods")
      .$type<string[]>()
      .notNull()
      .default([]),
    /** What the last successful verify said this account supports. */
    detectedMethods: jsonb("detected_methods")
      .$type<string[]>()
      .notNull()
      .default([]),

    /**
     * 128 bits of randomness that make the callback URL unguessable.
     *
     * Grow signs nothing, so this token plus the mandatory server-side
     * re-read of the transaction (see the webhook route) is the whole
     * authenticity story. Rotatable without touching the credentials,
     * because the URL is the thing that gets pasted into a third party's
     * dashboard and support tickets.
     */
    webhookToken: text("webhook_token").notNull(),
    webhookLastSeenAt: timestamp("webhook_last_seen_at", {
      withTimezone: true,
    }),
    webhookLastSample: jsonb("webhook_last_sample")
      .$type<PaymentWebhookSample>(),

    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    lastVerifyError: text("last_verify_error"),
    lastVerifyAt: timestamp("last_verify_at", { withTimezone: true }),

    disabledAt: timestamp("disabled_at", { withTimezone: true }),

    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    /**
     * One connection per account per environment. A business testing in
     * sandbox and clearing in production holds two rows, which is why the
     * environment is part of the key rather than a mutable column.
     */
    unique("payment_provider_connections_entity_provider_env_unique").on(
      table.businessEntityId,
      table.provider,
      table.environment,
    ),
    index("payment_provider_connections_entity_idx").on(table.businessEntityId),
    index("payment_provider_connections_user_idx").on(table.userId),
  ],
);

export const paymentProviderConnectionsRelations = relations(
  paymentProviderConnections,
  ({ one }) => ({
    businessEntity: one(businessEntities, {
      fields: [paymentProviderConnections.businessEntityId],
      references: [businessEntities.id],
    }),
    user: one(users, {
      fields: [paymentProviderConnections.userId],
      references: [users.id],
    }),
  }),
);

export type PaymentProviderConnectionRow =
  typeof paymentProviderConnections.$inferSelect;

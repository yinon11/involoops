/**
 * Catalogue of clearing providers.
 *
 * This file is deliberately free of imports: `src/db/schema/
 * payment-provider-connections.ts` reads `PAYMENT_PROVIDER_IDS` to build the
 * Postgres enum, and Drizzle Kit loads the schema outside Next's module
 * graph. Anything pulled in here (server-only helpers, env access, the
 * adapter types) would break `drizzle-kit generate`.
 *
 * Adding a provider is: an id here, `live: true` once its adapter exists, and
 * a file under `providers/`. The enum already holds the id, so no migration.
 */

export const PAYMENT_PROVIDER_IDS = [
  "grow",
  "cardcom",
  "tranzila",
  "paypal",
] as const;

export type PaymentProviderId = (typeof PAYMENT_PROVIDER_IDS)[number];

/**
 * How a client can pay. Normalised across providers — Grow's
 * `transactionTypes` codes, Cardcom's and PayPal's own vocabularies all
 * collapse into these, so the link builder's checkboxes never speak a
 * single provider's dialect.
 */
export const PAYMENT_METHOD_KINDS = [
  "card",
  "bit",
  "apple_pay",
  "google_pay",
  "paypal",
] as const;

export type PaymentMethodKind = (typeof PAYMENT_METHOD_KINDS)[number];

export function isPaymentMethodKind(v: unknown): v is PaymentMethodKind {
  return (
    typeof v === "string" &&
    (PAYMENT_METHOD_KINDS as readonly string[]).includes(v)
  );
}

export function isPaymentProviderId(v: unknown): v is PaymentProviderId {
  return (
    typeof v === "string" &&
    (PAYMENT_PROVIDER_IDS as readonly string[]).includes(v)
  );
}

export interface PaymentProviderMeta {
  id: PaymentProviderId;
  /** Name as the provider writes it, for the card heading. */
  displayName: string;
  /**
   * `false` renders a "coming soon" card wired to the existing
   * feature-interest vote, instead of a Connect button that would fail.
   */
  live: boolean;
  /** Slug for `feature_interest_votes` on the not-yet-live cards. */
  interestSlug: string;
  /** Where the business gets its credentials. Shown in the wizard. */
  signupUrl: string;
  /** Who to email to get webhooks switched on, when the provider needs that. */
  supportEmail: string | null;
}

export const PAYMENT_PROVIDERS: Readonly<
  Record<PaymentProviderId, PaymentProviderMeta>
> = {
  grow: {
    id: "grow",
    displayName: "Grow (Meshulam)",
    live: true,
    interestSlug: "payments-grow",
    signupUrl: "https://www.grow.business/",
    // Grow enables server-to-server callbacks per account on request; the
    // wizard hands the business a ready-to-send email for this address.
    supportEmail: "apisupport@grow.business",
  },
  cardcom: {
    id: "cardcom",
    displayName: "Cardcom",
    live: false,
    interestSlug: "payments-cardcom",
    signupUrl: "https://www.cardcom.solutions/",
    supportEmail: null,
  },
  tranzila: {
    id: "tranzila",
    displayName: "Tranzila",
    live: false,
    interestSlug: "payments-tranzila",
    signupUrl: "https://www.tranzila.com/",
    supportEmail: null,
  },
  paypal: {
    id: "paypal",
    displayName: "PayPal",
    live: false,
    interestSlug: "payments-paypal",
    signupUrl: "https://www.paypal.com/il/business",
    supportEmail: null,
  },
};

/** Providers with a working adapter, in the order the catalogue shows them. */
export const LIVE_PAYMENT_PROVIDERS: ReadonlyArray<PaymentProviderMeta> =
  PAYMENT_PROVIDER_IDS.map((id) => PAYMENT_PROVIDERS[id]).filter((p) => p.live);

/** Providers rendered as "coming soon", in catalogue order. */
export const UPCOMING_PAYMENT_PROVIDERS: ReadonlyArray<PaymentProviderMeta> =
  PAYMENT_PROVIDER_IDS.map((id) => PAYMENT_PROVIDERS[id]).filter(
    (p) => !p.live,
  );

/**
 * The client-safe half of a `CredentialField`.
 *
 * The adapter's own descriptor carries a `RegExp`, which cannot cross the
 * server→client boundary, and validation belongs on the server anyway. The
 * connect form only needs to know what to render.
 */
export interface CredentialFieldDescriptor {
  key: string;
  /** Dictionary key suffix under `payments.fields.*`. */
  labelKey: string;
  secret: boolean;
  required: boolean;
  maxLength: number;
}

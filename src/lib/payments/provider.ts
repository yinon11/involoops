import "server-only";

import type { PaymentEnvironment } from "@/db/schema/payment-provider-connections";
import type {
  CredentialFieldDescriptor,
  PaymentMethodKind,
  PaymentProviderId,
} from "./registry";

/**
 * The adapter contract every clearing provider implements.
 *
 * The shape is capability-driven on purpose. Nothing above this layer may
 * branch on `provider === "grow"`: the connect form is generated from
 * `credentialFields`, the link builder's method checkboxes come from
 * `capabilities.methods`, and the webhook route decides how hard to verify
 * from `capabilities.webhookSignature`. When the second provider lands, the
 * UI should need no edits — if it does, something provider-specific leaked
 * upwards and belongs back in the adapter.
 */

/** One input on the connect page. Rendered in declaration order. */
export interface CredentialField {
  /** Key inside the encrypted credential blob, e.g. `pageCode`. */
  key: string;
  /** Dictionary key suffix under `payments.fields.*`. */
  labelKey: string;
  /** Masked after save and never sent back to the browser. */
  secret: boolean;
  required: boolean;
  /**
   * Characters this field is allowed to contain. Grow explicitly rejects
   * special characters in its parameters, so a paste that picked up a
   * trailing newline should fail here with something readable rather than
   * at the provider with a generic refusal.
   */
  pattern?: RegExp;
  maxLength: number;
  /**
   * Keep the last N characters visible in the hint (`••••3421`). Omit to
   * mask the value entirely — right for anything key-shaped.
   */
  hintTailLength?: number;
}

export interface ProviderCapabilities {
  /** Methods the provider can offer at all, before account-level checks. */
  methods: ReadonlyArray<PaymentMethodKind>;
  /** The client pays on the provider's own page (we never touch card data). */
  hostedPage: boolean;
  installments: boolean;
  refunds: boolean;
  /**
   * How a callback proves it came from the provider.
   *
   * `"none"` is not a shrug — it is the flag that *forces* the webhook route
   * to re-read the transaction from the provider before anything is issued.
   * A provider that later gains HMAC flips this and the route relaxes.
   */
  webhookSignature: "hmac" | "shared_secret" | "none";
}

export type Credentials = Readonly<Record<string, string>>;

export interface ProviderContext {
  credentials: Credentials;
  environment: PaymentEnvironment;
}

/** What `verifyCredentials` learned. Rendered per-line, not as one boolean. */
export interface VerifyResult {
  ok: boolean;
  /**
   * Provider's own refusal, already trimmed to something a human can read.
   * Null when `ok`.
   */
  error: string | null;
  /** Machine-readable reason, for copy that needs to differ per failure. */
  errorCode: string | null;
  /** Methods this *account* can actually use, when the provider says. */
  detectedMethods: ReadonlyArray<PaymentMethodKind>;
  /**
   * A live checkout URL the probe created, when the provider's only honest
   * credential check is "try to create a payment page". Opening it is how
   * the business triggers a real callback and proves webhooks are on.
   * Nobody is charged unless they choose to pay it.
   */
  probeCheckoutUrl: string | null;
}

export interface CheckoutInput {
  context: ProviderContext;
  /** VAT-inclusive amount, decimal string with 2 places. */
  amount: string;
  currency: string;
  /** Becomes the provider page's title and the invoice line description. */
  description: string;
  /** Where the client lands after paying / cancelling. HTTPS, ours. */
  successUrl: string;
  cancelUrl: string;
  /** Server-to-server callback. Ours, token-bearing. */
  notifyUrl: string;
  /** Pre-filled payer details, when the seller bound a customer to the link. */
  payer?: {
    name?: string | null;
    phone?: string | null;
    email?: string | null;
  };
  /** Which methods to offer, already intersected with the connection's set. */
  methods: ReadonlyArray<PaymentMethodKind>;
  /** Max installments, when the provider and the page both allow them. */
  maxInstallments?: number | null;
  /**
   * Opaque values echoed back in the callback, used to tie a callback to our
   * own attempt row without trusting anything else in the body.
   */
  reference: { attemptId?: string; pageId?: string };
}

export interface CheckoutSession {
  redirectUrl: string;
  providerProcessId: string | null;
  providerProcessToken: string | null;
  /** Grow's links last ~10 minutes; the attempt expires with them. */
  expiresAt: Date;
}

/** A callback body, normalised. Amounts here are NOT to be trusted. */
export interface NormalizedPaymentEvent {
  providerId: PaymentProviderId;
  /** The idempotency anchor. Null means the body was unusable. */
  externalTransactionId: string | null;
  providerProcessId: string | null;
  /** Grow: `asmachta`. Printed on the receipt as the payment reference. */
  reference: string | null;
  /** As claimed by the callback. Display and comparison only. */
  claimedAmount: string | null;
  claimedCurrency: string | null;
  methodKind: PaymentMethodKind | null;
  cardSuffix: string | null;
  cardBrand: string | null;
  payer: {
    name: string | null;
    phone: string | null;
    email: string | null;
  };
  /** Our own values, echoed back by the provider. */
  ourReference: { attemptId: string | null; pageId: string | null };
  /** Redacted copy of the raw body, for the audit trail. */
  redactedBody: Record<string, string>;
}

/** The authoritative payment, read back from the provider ourselves. */
export interface ConfirmedPayment {
  externalTransactionId: string;
  reference: string | null;
  /** Decimal string. This is the only amount allowed to cause a document. */
  amount: string;
  currency: string;
  paidAt: Date;
  methodKind: PaymentMethodKind;
  /** Last four digits only. A full card number must never reach us. */
  cardSuffix: string | null;
  cardBrand: string | null;
  installments: number | null;
  payer: { name: string | null; phone: string | null; email: string | null };
}

export interface PaymentProviderAdapter {
  id: PaymentProviderId;
  credentialFields: ReadonlyArray<CredentialField>;
  capabilities: ProviderCapabilities;

  /**
   * "Test connection". Must not move money and must not depend on a human
   * completing anything — the business presses a button and gets an answer.
   */
  verifyCredentials(ctx: ProviderContext): Promise<VerifyResult>;

  /** Start a checkout. Called from the public pay page (phase 2). */
  createCheckout(input: CheckoutInput): Promise<CheckoutSession>;

  /** Parse a callback body. Never throws on bad input — returns nulls. */
  parseCallback(
    body: Record<string, string>,
  ): Promise<NormalizedPaymentEvent> | NormalizedPaymentEvent;

  /**
   * Re-read the transaction from the provider. The webhook route calls this
   * before anything is issued, whatever the callback body said.
   */
  fetchTransaction(
    ctx: ProviderContext,
    ref: { externalTransactionId: string; providerProcessId?: string | null },
  ): Promise<ConfirmedPayment>;

  /**
   * Tell the provider we received the callback, where it expects that.
   * Grow resends up to five more times without it. Acknowledging is not
   * approving — it changes nothing about the payment.
   */
  acknowledge?(
    ctx: ProviderContext,
    ref: { externalTransactionId: string },
  ): Promise<void>;
}

/**
 * Resolve an adapter, or `null` when the provider has no implementation yet.
 *
 * Dynamic import keeps a provider's HTTP client out of the bundle until
 * something actually connects it, and keeps this module importable from the
 * Edge-safe parts of the tree.
 */
export async function getPaymentAdapter(
  providerId: PaymentProviderId,
): Promise<PaymentProviderAdapter | null> {
  switch (providerId) {
    case "grow": {
      const { growAdapter } = await import("./providers/grow");
      return growAdapter;
    }
    // cardcom / tranzila / paypal: enum members with no adapter yet. The
    // catalogue renders them as "coming soon" and never reaches this.
    default:
      return null;
  }
}

/**
 * Strip an adapter's credential fields down to what a client component may
 * receive. Validation stays here on the server, where the pattern lives.
 */
export function toFieldDescriptors(
  fields: ReadonlyArray<CredentialField>,
): CredentialFieldDescriptor[] {
  return fields.map((f) => ({
    key: f.key,
    labelKey: f.labelKey,
    secret: f.secret,
    required: f.required,
    maxLength: f.maxLength,
  }));
}

import "server-only";

import type { PaymentEnvironment } from "@/db/schema/payment-provider-connections";
import type { PaymentMethodKind } from "../registry";
import type {
  CheckoutInput,
  CheckoutSession,
  ConfirmedPayment,
  CredentialField,
  NormalizedPaymentEvent,
  PaymentProviderAdapter,
  ProviderCapabilities,
  ProviderContext,
  VerifyResult,
} from "../provider";

/**
 * Grow (formerly Meshulam) — the "Light" server API.
 *
 * Shape of the integration:
 *   - Every call is server-side `multipart/form-data`. Grow blocks requests
 *     that come from a browser, and rejects JSON bodies.
 *   - Credentials are a `userId` + `pageCode` pair issued by Grow support,
 *     plus an `apiKey` that only businesses clearing for several entities
 *     have. There is no OAuth and no self-service signup.
 *   - `createPaymentProcess` returns a hosted-page URL valid for about ten
 *     minutes. The client pays there; we never see a card number.
 *   - Grow then POSTs a form-encoded body to `notifyUrl`, and resends it up
 *     to five more times unless `approveTransaction` acknowledges it.
 *   - Nothing in that callback is signed. `webhookSignature: "none"` is what
 *     makes the webhook route re-read the transaction before trusting it.
 *
 * ⚠️ The exact parameter spellings below follow Grow's published reference
 * (`developers.grow.business`, api/light/server/1.0). They are validated
 * defensively — `pickString` tolerates the casing and naming variants seen
 * across Grow's own docs pages — but if Grow renames a field, the honest
 * failure mode is "verification failed with the provider's message", never
 * a silently wrong amount. Confirm against the account's own documentation
 * before going live, and keep `fetchTransaction` as the source of truth.
 */

const API_PATH = "/api/light/server/1.0";

const DEFAULT_BASES: Record<PaymentEnvironment, string> = {
  sandbox: "https://sandbox.meshulam.co.il",
  production: "https://secure.meshulam.co.il",
};

function baseUrl(environment: PaymentEnvironment): string {
  const override =
    environment === "sandbox"
      ? process.env.GROW_API_BASE_SANDBOX
      : process.env.GROW_API_BASE_PRODUCTION;
  const raw = override?.trim() || DEFAULT_BASES[environment];
  return raw.replace(/\/$/, "");
}

/**
 * Grow's `transactionTypes` codes for the alternative methods. Plain credit
 * card is the default and is not listed — sending no code means "card".
 */
const METHOD_CODES: Partial<Record<PaymentMethodKind, string>> = {
  bit: "6",
  apple_pay: "13",
  google_pay: "14",
};

/** Reverse map, for reading `paymentSource` / method hints off a callback. */
function methodFromSource(raw: string | null): PaymentMethodKind | null {
  if (!raw) return null;
  const v = raw.trim().toLowerCase();
  if (v.includes("bit")) return "bit";
  if (v.includes("apple")) return "apple_pay";
  if (v.includes("google")) return "google_pay";
  if (v.includes("paypal")) return "paypal";
  // Grow's own values for card are several ("credit", "cc", "1", ...);
  // anything that is not one of the wallets is a card as far as the
  // receipt's payment line is concerned.
  if (v.length > 0) return "card";
  return null;
}

const credentialFields: ReadonlyArray<CredentialField> = [
  {
    key: "userId",
    labelKey: "growUserId",
    secret: false,
    required: true,
    // Grow refuses parameters containing special characters; its ids are
    // alphanumeric with the occasional dash.
    pattern: /^[A-Za-z0-9_-]+$/,
    maxLength: 64,
    hintTailLength: 4,
  },
  {
    key: "pageCode",
    labelKey: "growPageCode",
    secret: false,
    required: true,
    pattern: /^[A-Za-z0-9_-]+$/,
    maxLength: 64,
    hintTailLength: 4,
  },
  {
    key: "apiKey",
    labelKey: "growApiKey",
    secret: true,
    required: false,
    maxLength: 256,
  },
];

const capabilities: ProviderCapabilities = {
  methods: ["card", "bit", "apple_pay", "google_pay"],
  hostedPage: true,
  installments: true,
  refunds: true,
  webhookSignature: "none",
};

/** Timeout for every Grow call. A hung clearing API must not hang a page. */
const TIMEOUT_MS = 15_000;

interface GrowResponse {
  status: number | null;
  /** Grow nests the useful payload under `data` on success. */
  data: Record<string, unknown>;
  /** Grow's own error text, when it sent one. */
  errorMessage: string | null;
  errorCode: string | null;
}

async function callGrow(
  environment: PaymentEnvironment,
  endpoint: string,
  params: Record<string, string>,
): Promise<GrowResponse> {
  const form = new FormData();
  for (const [k, v] of Object.entries(params)) {
    // Grow rejects empty parameters outright rather than ignoring them.
    if (v === "") continue;
    form.append(k, v);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${baseUrl(environment)}${API_PATH}/${endpoint}`, {
      method: "POST",
      body: form,
      signal: controller.signal,
      // Never let a clearing response be cached by an intermediary.
      cache: "no-store",
    });
  } finally {
    clearTimeout(timer);
  }

  const text = await res.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(
      `Grow ${endpoint} returned a non-JSON response (HTTP ${res.status})`,
    );
  }
  if (!parsed || typeof parsed !== "object") {
    throw new Error(`Grow ${endpoint} returned an unexpected payload`);
  }

  const root = parsed as Record<string, unknown>;
  const data =
    root.data && typeof root.data === "object" && !Array.isArray(root.data)
      ? (root.data as Record<string, unknown>)
      : {};

  return {
    status: typeof root.status === "number" ? root.status : null,
    data,
    errorMessage: pickString(root, ["err", "errMessage", "error", "message"]),
    errorCode: pickString(root, ["errCode", "errorCode", "code"]),
  };
}

/**
 * Read the first present string among several candidate keys.
 *
 * Grow's documentation spells some fields differently from page to page
 * (`transactionId` / `transactionCode`, `sum` / `paymentSum`). Accepting the
 * known aliases is cheaper than being wrong, and anything genuinely absent
 * still comes back null rather than as a guess.
 */
function pickString(
  obj: Record<string, unknown>,
  keys: readonly string[],
): string | null {
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === "string" && v.trim() !== "") return v.trim();
    if (typeof v === "number" && Number.isFinite(v)) return String(v);
  }
  return null;
}

/** Grow's error text, trimmed to something a seller can read in a card. */
function growError(res: GrowResponse, fallback: string): string {
  const msg = res.errorMessage?.replace(/\s+/g, " ").trim();
  if (msg && msg.length > 0) return msg.slice(0, 300);
  return fallback;
}

function requireCredentials(ctx: ProviderContext): {
  userId: string;
  pageCode: string;
  apiKey: string;
} {
  const userId = ctx.credentials.userId?.trim() ?? "";
  const pageCode = ctx.credentials.pageCode?.trim() ?? "";
  if (!userId || !pageCode) {
    throw new Error("Grow credentials are incomplete (userId / pageCode)");
  }
  return { userId, pageCode, apiKey: ctx.credentials.apiKey?.trim() ?? "" };
}

/** Grow wants plain decimals; it rejects thousands separators and symbols. */
function growAmount(decimal: string): string {
  const n = Number(decimal);
  if (!Number.isFinite(n) || n <= 0) {
    throw new Error(`Invalid amount for Grow: ${decimal}`);
  }
  return n.toFixed(2);
}

/**
 * Grow requires a two-word `fullName` and an Israeli mobile for every
 * payment page. The probe needs placeholder values that satisfy that
 * without pretending to be a real buyer.
 */
const PROBE_PAYER = {
  fullName: "InvoLoops Test",
  phone: "0500000000",
} as const;

function testAmount(): string {
  const raw = Number(process.env.PAYMENTS_TEST_AMOUNT ?? "1");
  return Number.isFinite(raw) && raw > 0 ? raw.toFixed(2) : "1.00";
}

function buildCheckoutParams(args: {
  userId: string;
  pageCode: string;
  apiKey: string;
  amount: string;
  description: string;
  successUrl: string;
  cancelUrl: string;
  notifyUrl?: string;
  payer?: CheckoutInput["payer"];
  methods: ReadonlyArray<PaymentMethodKind>;
  maxInstallments?: number | null;
  reference?: CheckoutInput["reference"];
}): Record<string, string> {
  const params: Record<string, string> = {
    pageCode: args.pageCode,
    userId: args.userId,
    sum: growAmount(args.amount),
    // Grow refuses special characters; keep the description to plain text.
    description: args.description.replace(/[^\p{L}\p{N} .,'"\-()]/gu, " ").slice(0, 120),
    successUrl: args.successUrl,
    cancelUrl: args.cancelUrl,
    "pageField[fullName]": args.payer?.name?.trim() || PROBE_PAYER.fullName,
    "pageField[phone]": args.payer?.phone?.trim() || PROBE_PAYER.phone,
    chargeType: "1",
  };
  if (args.apiKey) params.apiKey = args.apiKey;
  if (args.notifyUrl) params.notifyUrl = args.notifyUrl;
  if (args.payer?.email?.trim()) {
    params["pageField[email]"] = args.payer.email.trim();
  }
  if (args.maxInstallments && args.maxInstallments > 1) {
    params.maxPaymentNum = String(Math.min(12, args.maxInstallments));
  }

  // Alternative methods are opt-in per transaction. Card needs no code, so
  // a card-only page sends no `transactionTypes` at all.
  let idx = 0;
  for (const m of args.methods) {
    const code = METHOD_CODES[m];
    if (!code) continue;
    params[`transactionTypes[${idx}]`] = code;
    idx += 1;
  }

  // Custom fields come back on the callback, which is how an attempt row is
  // matched without trusting anything else in the body.
  if (args.reference?.attemptId) params.cField1 = args.reference.attemptId;
  if (args.reference?.pageId) params.cField2 = args.reference.pageId;

  return params;
}

export const growAdapter: PaymentProviderAdapter = {
  id: "grow",
  credentialFields,
  capabilities,

  /**
   * Grow has no "validate my credentials" endpoint, and no read-only call
   * that works before a transaction exists. The only honest check is to ask
   * it to create a payment page: wrong `userId`/`pageCode` fails there with
   * Grow's own message, and a success proves the credentials, the page code
   * and the requested methods all work on this account.
   *
   * No money moves. The URL is handed back so the business can optionally
   * pay the test amount themselves and prove the callback arrives — which
   * is the one thing nothing else can prove.
   */
  async verifyCredentials(ctx: ProviderContext): Promise<VerifyResult> {
    const { userId, pageCode, apiKey } = requireCredentials(ctx);
    const origin = (process.env.AUTH_URL ?? process.env.NEXTAUTH_URL ?? "")
      .trim()
      .replace(/\/$/, "");
    if (!origin.startsWith("https://")) {
      // Grow requires an HTTPS successUrl, so a deployment without a public
      // HTTPS origin cannot be verified. Say that, rather than blaming Grow.
      return {
        ok: false,
        error:
          "This deployment has no public HTTPS address (AUTH_URL). Grow requires an HTTPS return URL before a connection can be verified.",
        errorCode: "no_https_origin",
        detectedMethods: [],
        probeCheckoutUrl: null,
      };
    }

    let res: GrowResponse;
    try {
      res = await callGrow(
        ctx.environment,
        "createPaymentProcess",
        buildCheckoutParams({
          userId,
          pageCode,
          apiKey,
          amount: testAmount(),
          description: "InvoLoops connection test",
          successUrl: `${origin}/settings/payments/grow?test=success`,
          cancelUrl: `${origin}/settings/payments/grow?test=cancel`,
          methods: capabilities.methods,
        }),
      );
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? `Could not reach Grow: ${err.message}`
            : "Could not reach Grow.",
        errorCode: "unreachable",
        detectedMethods: [],
        probeCheckoutUrl: null,
      };
    }

    const url = pickString(res.data, ["url", "paymentUrl", "link"]);
    if (res.status !== 1 || !url) {
      return {
        ok: false,
        error: growError(res, "Grow refused the credentials."),
        errorCode: res.errorCode ?? "rejected",
        detectedMethods: [],
        probeCheckoutUrl: null,
      };
    }

    /**
     * Grow does not report which methods an account has enabled. Accepting
     * the page request with every method code requested is the closest
     * signal available, so report the provider's full set and let the
     * business untick what they know they lack — rather than inventing a
     * capability list the UI would present as fact.
     */
    return {
      ok: true,
      error: null,
      errorCode: null,
      detectedMethods: capabilities.methods,
      probeCheckoutUrl: url,
    };
  },

  async createCheckout(input: CheckoutInput): Promise<CheckoutSession> {
    const { userId, pageCode, apiKey } = requireCredentials(input.context);
    const res = await callGrow(
      input.context.environment,
      "createPaymentProcess",
      buildCheckoutParams({
        userId,
        pageCode,
        apiKey,
        amount: input.amount,
        description: input.description,
        successUrl: input.successUrl,
        cancelUrl: input.cancelUrl,
        notifyUrl: input.notifyUrl,
        payer: input.payer,
        methods: input.methods,
        maxInstallments: input.maxInstallments,
        reference: input.reference,
      }),
    );

    const url = pickString(res.data, ["url", "paymentUrl", "link"]);
    if (res.status !== 1 || !url) {
      throw new Error(growError(res, "Grow did not create a payment page."));
    }

    return {
      redirectUrl: url,
      providerProcessId: pickString(res.data, ["processId", "process_id"]),
      providerProcessToken: pickString(res.data, [
        "processToken",
        "process_token",
      ]),
      // Grow's hosted links expire in about ten minutes. Expiring the
      // attempt a minute early is safer than showing a dead page as live.
      expiresAt: new Date(Date.now() + 9 * 60_000),
    };
  },

  parseCallback(body: Record<string, string>): NormalizedPaymentEvent {
    const externalTransactionId = pickString(body, [
      "transactionId",
      "transactionCode",
      "transaction_id",
    ]);
    const claimedAmount = pickString(body, [
      "paymentSum",
      "sum",
      "payment_sum",
    ]);

    return {
      providerId: "grow",
      externalTransactionId,
      providerProcessId: pickString(body, ["processId", "process_id"]),
      reference: pickString(body, ["asmachta", "reference"]),
      claimedAmount,
      claimedCurrency: pickString(body, ["currency"]) ?? "ILS",
      methodKind: methodFromSource(
        pickString(body, ["paymentSource", "paymentType", "cardType"]),
      ),
      cardSuffix: pickString(body, ["cardSuffix", "card_suffix"]),
      cardBrand: pickString(body, ["cardBrand", "cardType", "card_brand"]),
      payer: {
        name: pickString(body, ["fullName", "payerName", "full_name"]),
        phone: pickString(body, ["payerPhone", "phone"]),
        email: pickString(body, ["payerEmail", "email"]),
      },
      ourReference: {
        attemptId: pickString(body, ["cField1"]),
        pageId: pickString(body, ["cField2"]),
      },
      redactedBody: redactCallbackBody(body),
    };
  },

  async fetchTransaction(
    ctx: ProviderContext,
    ref: { externalTransactionId: string },
  ): Promise<ConfirmedPayment> {
    const { userId, pageCode, apiKey } = requireCredentials(ctx);
    const res = await callGrow(ctx.environment, "getTransactionInfo", {
      pageCode,
      userId,
      ...(apiKey ? { apiKey } : {}),
      transactionId: ref.externalTransactionId,
    });

    if (res.status !== 1) {
      throw new Error(
        growError(res, "Grow did not return the transaction details."),
      );
    }

    const amount = pickString(res.data, [
      "sum",
      "paymentSum",
      "transactionSum",
    ]);
    if (!amount) {
      throw new Error(
        "Grow returned a transaction without an amount; refusing to treat it as paid.",
      );
    }

    const paidAtRaw = pickString(res.data, [
      "paymentDate",
      "transactionDate",
      "createDate",
    ]);
    const parsedDate = paidAtRaw ? new Date(paidAtRaw) : null;

    return {
      externalTransactionId:
        pickString(res.data, ["transactionId", "transactionCode"]) ??
        ref.externalTransactionId,
      reference: pickString(res.data, ["asmachta", "reference"]),
      amount: Number(amount).toFixed(2),
      currency: pickString(res.data, ["currency"]) ?? "ILS",
      // A provider date we cannot parse must not silently become "now" on a
      // document, but it also must not block a real payment: fall back to
      // the moment we confirmed it, which is accurate to the minute.
      paidAt:
        parsedDate && !Number.isNaN(parsedDate.getTime())
          ? parsedDate
          : new Date(),
      methodKind:
        methodFromSource(
          pickString(res.data, ["paymentSource", "paymentType", "cardType"]),
        ) ?? "card",
      cardSuffix: pickString(res.data, ["cardSuffix", "card_suffix"]),
      cardBrand: pickString(res.data, ["cardBrand", "card_brand"]),
      installments: (() => {
        const n = pickString(res.data, ["paymentsNum", "allPaymentsNum"]);
        const parsed = n ? Number(n) : NaN;
        return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
      })(),
      payer: {
        name: pickString(res.data, ["fullName", "payerName"]),
        phone: pickString(res.data, ["payerPhone", "phone"]),
        email: pickString(res.data, ["payerEmail", "email"]),
      },
    };
  },

  /**
   * `approveTransaction` is an acknowledgement, not an approval — it does
   * not charge, cancel or settle anything. Without it Grow resends the
   * callback five more times.
   */
  async acknowledge(
    ctx: ProviderContext,
    ref: { externalTransactionId: string },
  ): Promise<void> {
    const { pageCode } = requireCredentials(ctx);
    const res = await callGrow(ctx.environment, "approveTransaction", {
      pageCode,
      transactionId: ref.externalTransactionId,
    });
    if (res.status !== 1) {
      throw new Error(growError(res, "Grow refused the acknowledgement."));
    }
  },
};

/**
 * Keys worth keeping from a callback body for the audit trail.
 *
 * An allowlist, not a denylist: a provider that starts sending a new field
 * should not be able to widen what we log, and nothing resembling a card
 * number, CVV or token can get through a list that does not name it.
 */
const LOGGABLE_CALLBACK_KEYS = new Set([
  "status",
  "transactionId",
  "transactionCode",
  "transactionTypeId",
  "processId",
  "asmachta",
  "sum",
  "paymentSum",
  "currency",
  "paymentDate",
  "paymentsNum",
  "allPaymentsNum",
  "paymentSource",
  "paymentType",
  "cardSuffix",
  "cardBrand",
  "cardType",
  "fullName",
  "payerPhone",
  "payerEmail",
  "cField1",
  "cField2",
]);

export function redactCallbackBody(
  body: Record<string, string>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(body)) {
    if (!LOGGABLE_CALLBACK_KEYS.has(k)) continue;
    out[k] = typeof v === "string" ? v.slice(0, 200) : String(v);
  }
  return out;
}

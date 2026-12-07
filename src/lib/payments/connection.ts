import "server-only";

import { and, eq } from "drizzle-orm";
import { timingSafeEqual } from "node:crypto";
import { db } from "@/db";
import { paymentProviderConnections } from "@/db/schema";
import type {
  PaymentConnectionStatus,
  PaymentCredentialsHint,
  PaymentEnvironment,
  PaymentProviderConnectionRow,
  PaymentWebhookSample,
} from "@/db/schema/payment-provider-connections";
import {
  decryptCredentials,
  encryptCredentials,
  generateWebhookToken,
} from "./credentials-crypto";
import {
  getPaymentAdapter,
  type CredentialField,
  type ProviderContext,
} from "./provider";
import {
  isPaymentMethodKind,
  type PaymentMethodKind,
  type PaymentProviderId,
} from "./registry";

/**
 * Loading, masking and persisting a business's clearing connections.
 *
 * The rule this module exists to enforce: **a decrypted credential never
 * leaves the server.** Every read path that a page or a server action can
 * reach returns `ConnectionView`, which carries masked hints and no
 * ciphertext. `credentialsFor()` is the only way to the plaintext, it is
 * `server-only`, and it is used by the adapter calls alone.
 */

/** Everything the connect page needs, and nothing it must not have. */
export interface ConnectionView {
  id: string;
  provider: PaymentProviderId;
  environment: PaymentEnvironment;
  status: PaymentConnectionStatus;
  label: string | null;
  /** `{ pageCode: "••••3421" }` — display only. */
  hint: PaymentCredentialsHint;
  enabledMethods: PaymentMethodKind[];
  detectedMethods: PaymentMethodKind[];
  /** Full callback URL to hand to the provider. Contains the token. */
  webhookUrl: string;
  webhookLastSeenAt: string | null;
  webhookLastSample: PaymentWebhookSample | null;
  verifiedAt: string | null;
  lastVerifyAt: string | null;
  lastVerifyError: string | null;
  createdAt: string;
}

function methodList(raw: unknown): PaymentMethodKind[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isPaymentMethodKind);
}

/**
 * The public origin the provider will call back on.
 *
 * Deliberately built from configuration, never from a request: a callback
 * URL assembled from an attacker-controlled `Host` header would point a
 * third party's webhook at a host of their choosing.
 */
export function publicOrigin(): string {
  const raw = (process.env.AUTH_URL ?? process.env.NEXTAUTH_URL ?? "").trim();
  return raw.replace(/\/$/, "");
}

export function webhookUrlFor(row: {
  provider: string;
  id: string;
  webhookToken: string;
}): string {
  const origin = publicOrigin() || "https://your-domain.example";
  return `${origin}/api/webhooks/payments/${row.provider}/${row.id}?t=${row.webhookToken}`;
}

export function toConnectionView(
  row: PaymentProviderConnectionRow,
): ConnectionView {
  return {
    id: row.id,
    provider: row.provider as PaymentProviderId,
    environment: row.environment,
    status: row.status,
    label: row.label,
    hint: row.credentialsHint ?? {},
    enabledMethods: methodList(row.enabledMethods),
    detectedMethods: methodList(row.detectedMethods),
    webhookUrl: webhookUrlFor(row),
    webhookLastSeenAt: row.webhookLastSeenAt?.toISOString() ?? null,
    webhookLastSample: row.webhookLastSample ?? null,
    verifiedAt: row.verifiedAt?.toISOString() ?? null,
    lastVerifyAt: row.lastVerifyAt?.toISOString() ?? null,
    lastVerifyError: row.lastVerifyError,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Every connection a business entity holds, newest provider state first. */
export async function listConnections(
  businessEntityId: string,
): Promise<ConnectionView[]> {
  const rows = await db
    .select()
    .from(paymentProviderConnections)
    .where(eq(paymentProviderConnections.businessEntityId, businessEntityId));
  return rows.map(toConnectionView);
}

export async function findConnectionRow(params: {
  businessEntityId: string;
  provider: PaymentProviderId;
  environment: PaymentEnvironment;
}): Promise<PaymentProviderConnectionRow | null> {
  const [row] = await db
    .select()
    .from(paymentProviderConnections)
    .where(
      and(
        eq(
          paymentProviderConnections.businessEntityId,
          params.businessEntityId,
        ),
        eq(paymentProviderConnections.provider, params.provider),
        eq(paymentProviderConnections.environment, params.environment),
      ),
    )
    .limit(1);
  return row ?? null;
}

/**
 * Mask a credential for display.
 *
 * A field with `hintTailLength` keeps its last characters, because "which
 * account is this?" is a question the business needs answered. Everything
 * else — anything key-shaped — is masked whole: the length of a secret is
 * itself a small leak, so the mask is a fixed width.
 */
export function buildHint(
  fields: ReadonlyArray<CredentialField>,
  credentials: Record<string, string>,
): PaymentCredentialsHint {
  const hint: PaymentCredentialsHint = {};
  for (const field of fields) {
    const value = credentials[field.key]?.trim();
    if (!value) continue;
    if (field.hintTailLength && value.length > field.hintTailLength) {
      hint[field.key] = `••••${value.slice(-field.hintTailLength)}`;
    } else if (field.hintTailLength) {
      hint[field.key] = value;
    } else {
      hint[field.key] = "••••••••";
    }
  }
  return hint;
}

export interface CredentialValidationError {
  fieldKey: string;
  code: "required" | "too_long" | "invalid_characters";
}

/**
 * Validate a submitted credential set against the adapter's own field list.
 *
 * Catching a stray newline or a pasted label here matters more than it
 * looks: Grow refuses parameters with special characters, and its refusal
 * reads as "invalid credentials", which sends the business hunting for the
 * wrong problem.
 */
export function validateCredentials(
  fields: ReadonlyArray<CredentialField>,
  input: Record<string, unknown>,
): { values: Record<string, string>; errors: CredentialValidationError[] } {
  const values: Record<string, string> = {};
  const errors: CredentialValidationError[] = [];

  for (const field of fields) {
    const raw = input[field.key];
    const value = typeof raw === "string" ? raw.trim() : "";
    if (!value) {
      if (field.required) {
        errors.push({ fieldKey: field.key, code: "required" });
      }
      continue;
    }
    if (value.length > field.maxLength) {
      errors.push({ fieldKey: field.key, code: "too_long" });
      continue;
    }
    if (field.pattern && !field.pattern.test(value)) {
      errors.push({ fieldKey: field.key, code: "invalid_characters" });
      continue;
    }
    values[field.key] = value;
  }

  return { values, errors };
}

/**
 * Create or replace a connection's credentials.
 *
 * Saving always resets the connection to `pending` and clears the previous
 * verification: credentials the provider has not accepted yet must never
 * show as connected, and a stale green tick is worse than no tick.
 */
export async function upsertConnection(params: {
  businessEntityId: string;
  userId: string;
  provider: PaymentProviderId;
  environment: PaymentEnvironment;
  label: string | null;
  credentials: Record<string, string>;
  hint: PaymentCredentialsHint;
}): Promise<PaymentProviderConnectionRow> {
  const encrypted = encryptCredentials(params.credentials);
  const now = new Date();

  const [row] = await db
    .insert(paymentProviderConnections)
    .values({
      businessEntityId: params.businessEntityId,
      userId: params.userId,
      provider: params.provider,
      environment: params.environment,
      status: "pending",
      label: params.label,
      credentialsCiphertext: encrypted.ciphertext,
      credentialsIv: encrypted.iv,
      credentialsTag: encrypted.tag,
      credentialsHint: params.hint,
      webhookToken: generateWebhookToken(),
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [
        paymentProviderConnections.businessEntityId,
        paymentProviderConnections.provider,
        paymentProviderConnections.environment,
      ],
      // `webhookToken` is deliberately absent: re-saving credentials must
      // not rotate a URL that is already registered with the provider, or
      // the next payment's callback is silently rejected. Rotation is its
      // own explicit action.
      set: {
        status: "pending",
        label: params.label,
        credentialsCiphertext: encrypted.ciphertext,
        credentialsIv: encrypted.iv,
        credentialsTag: encrypted.tag,
        credentialsHint: params.hint,
        verifiedAt: null,
        lastVerifyError: null,
        lastVerifyAt: null,
        disabledAt: null,
        updatedAt: now,
      },
    })
    .returning();

  return row;
}

/**
 * The only path to a plaintext credential. `server-only` by module, and
 * never called from anything that renders.
 */
export async function credentialsFor(
  row: PaymentProviderConnectionRow,
): Promise<ProviderContext> {
  return {
    credentials: decryptCredentials({
      ciphertext: row.credentialsCiphertext ?? undefined,
      iv: row.credentialsIv ?? undefined,
      tag: row.credentialsTag ?? undefined,
    }),
    environment: row.environment,
  };
}

/** Run the adapter's probe and persist whatever it found. */
export async function verifyConnection(
  row: PaymentProviderConnectionRow,
): Promise<{ ok: boolean; error: string | null; probeUrl: string | null }> {
  const adapter = await getPaymentAdapter(row.provider as PaymentProviderId);
  if (!adapter) {
    return {
      ok: false,
      error: `No adapter is implemented for ${row.provider}.`,
      probeUrl: null,
    };
  }

  const now = new Date();
  let result;
  try {
    result = await adapter.verifyCredentials(await credentialsFor(row));
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Verification failed.";
    await db
      .update(paymentProviderConnections)
      .set({
        status: "verification_failed",
        lastVerifyError: message.slice(0, 500),
        lastVerifyAt: now,
        updatedAt: now,
      })
      .where(eq(paymentProviderConnections.id, row.id));
    return { ok: false, error: message, probeUrl: null };
  }

  if (!result.ok) {
    await db
      .update(paymentProviderConnections)
      .set({
        status: "verification_failed",
        lastVerifyError: (result.error ?? "Verification failed.").slice(0, 500),
        lastVerifyAt: now,
        updatedAt: now,
      })
      .where(eq(paymentProviderConnections.id, row.id));
    return { ok: false, error: result.error, probeUrl: null };
  }

  // A freshly verified connection offers every method the account was
  // probed with, unless the business already narrowed the list by hand —
  // re-verifying must not quietly switch Bit back on.
  const detected = [...result.detectedMethods];
  const previouslyChosen = methodList(row.enabledMethods);
  const enabled =
    previouslyChosen.length > 0
      ? previouslyChosen.filter((m) => detected.includes(m))
      : detected;

  await db
    .update(paymentProviderConnections)
    .set({
      status: "connected",
      detectedMethods: detected,
      enabledMethods: enabled,
      verifiedAt: now,
      lastVerifyAt: now,
      lastVerifyError: null,
      disabledAt: null,
      updatedAt: now,
    })
    .where(eq(paymentProviderConnections.id, row.id));

  return { ok: true, error: null, probeUrl: result.probeCheckoutUrl };
}

/**
 * Turn a connection off and wipe its credentials.
 *
 * The row survives: payment history references it, and the seven-year trail
 * has to stay readable. Re-enabling means pasting credentials again, which
 * is the right amount of friction for something that moves money.
 */
export async function disableConnection(id: string): Promise<void> {
  const now = new Date();
  await db
    .update(paymentProviderConnections)
    .set({
      status: "disabled",
      credentialsCiphertext: null,
      credentialsIv: null,
      credentialsTag: null,
      verifiedAt: null,
      disabledAt: now,
      updatedAt: now,
    })
    .where(eq(paymentProviderConnections.id, id));
}

/** New callback URL, for when the old one has been shared too widely. */
export async function rotateWebhookToken(id: string): Promise<void> {
  await db
    .update(paymentProviderConnections)
    .set({ webhookToken: generateWebhookToken(), updatedAt: new Date() })
    .where(eq(paymentProviderConnections.id, id));
}

export async function setEnabledMethods(
  id: string,
  methods: PaymentMethodKind[],
): Promise<void> {
  await db
    .update(paymentProviderConnections)
    .set({ enabledMethods: methods, updatedAt: new Date() })
    .where(eq(paymentProviderConnections.id, id));
}

/**
 * Load a connection for an inbound callback and check its token.
 *
 * The comparison is constant-time. The token is the only thing standing
 * between a stranger and a forged callback — a length-dependent or
 * short-circuiting compare leaks it a byte at a time.
 */
export async function loadConnectionForCallback(params: {
  provider: string;
  connectionId: string;
  token: string | null;
}): Promise<PaymentProviderConnectionRow | null> {
  if (!params.token) return null;

  const [row] = await db
    .select()
    .from(paymentProviderConnections)
    .where(eq(paymentProviderConnections.id, params.connectionId))
    .limit(1);

  if (!row) return null;
  if (row.provider !== params.provider) return null;
  if (row.status === "disabled") return null;

  const expected = Buffer.from(row.webhookToken, "utf8");
  const given = Buffer.from(params.token, "utf8");
  if (expected.length !== given.length) return null;
  if (!timingSafeEqual(expected, given)) return null;

  return row;
}

/** Record that a callback arrived, for the connected card's heartbeat. */
export async function recordWebhookSample(
  id: string,
  sample: PaymentWebhookSample,
): Promise<void> {
  const now = new Date();
  await db
    .update(paymentProviderConnections)
    .set({
      webhookLastSeenAt: now,
      webhookLastSample: sample,
      updatedAt: now,
    })
    .where(eq(paymentProviderConnections.id, id));
}

/**
 * The connection a new payment link should charge through.
 *
 * Production when it is connected; otherwise a connected sandbox, so a
 * business still testing can build and try links end to end. Callers must
 * surface the environment — a sandbox link sent to a real client charges
 * nothing, and the seller needs to see that before they send it.
 */
export async function pickChargingConnection(
  businessEntityId: string,
): Promise<PaymentProviderConnectionRow | null> {
  const rows = await db
    .select()
    .from(paymentProviderConnections)
    .where(
      and(
        eq(paymentProviderConnections.businessEntityId, businessEntityId),
        eq(paymentProviderConnections.status, "connected"),
      ),
    );
  return (
    rows.find((r) => r.environment === "production") ??
    rows.find((r) => r.environment === "sandbox") ??
    null
  );
}

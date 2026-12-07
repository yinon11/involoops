"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { getBusinessEntityForUserOrNull } from "@/lib/rbac/current-business-entity";
import { requirePermission } from "@/lib/rbac/authorize";
import { PERMISSIONS } from "@/lib/rbac/permissions";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  buildHint,
  disableConnection,
  findConnectionRow,
  rotateWebhookToken,
  setEnabledMethods,
  toConnectionView,
  upsertConnection,
  validateCredentials,
  verifyConnection,
  type ConnectionView,
} from "@/lib/payments/connection";
import { getPaymentAdapter } from "@/lib/payments/provider";
import { canUsePayments } from "@/lib/payments/availability";
import {
  isPaymentMethodKind,
  isPaymentProviderId,
  PAYMENT_PROVIDERS,
  type PaymentMethodKind,
  type PaymentProviderId,
} from "@/lib/payments/registry";
import {
  PAYMENT_ENVIRONMENTS,
  type PaymentEnvironment,
} from "@/db/schema/payment-provider-connections";
import type { ActionResult, ActionResultWith } from "@/types/action-result";

/**
 * Server actions behind the connect page.
 *
 * Three rules hold for every action here:
 *
 *   1. **Nothing returns a credential.** Results carry `ConnectionView`,
 *      which is masked by construction.
 *   2. **Every mutation re-resolves the caller's business entity** and
 *      checks that the connection it is about belongs to it. A connection
 *      id from the client is never trusted as proof of ownership.
 *   3. **Failures are returned, not thrown** (see `ActionResult`), because
 *      Next redacts thrown messages in production and "Grow refused the
 *      pageCode" is the whole value of the error.
 */

const SETTINGS_PATH = "/settings/payments";

interface Caller {
  userId: string;
  businessEntityId: string;
}

async function requireCaller(): Promise<
  { ok: true; caller: Caller } | { ok: false; error: string }
> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return { ok: false, error: "Unauthorized" };
  if (!(await canUsePayments(userId))) {
    return { ok: false, error: "Payments are coming soon." };
  }

  const entity = await getBusinessEntityForUserOrNull(userId);
  if (!entity) {
    return {
      ok: false,
      error:
        "Save your business details before connecting a clearing provider.",
    };
  }

  await requirePermission({
    userId,
    businessEntityId: entity.id,
    permission: PERMISSIONS.PAYMENTS_MANAGE,
    route: "payment-connection-actions",
  });

  return { ok: true, caller: { userId, businessEntityId: entity.id } };
}

function readProvider(raw: unknown): PaymentProviderId | null {
  if (!isPaymentProviderId(raw)) return null;
  return PAYMENT_PROVIDERS[raw].live ? raw : null;
}

function readEnvironment(raw: unknown): PaymentEnvironment | null {
  return typeof raw === "string" &&
    (PAYMENT_ENVIRONMENTS as readonly string[]).includes(raw)
    ? (raw as PaymentEnvironment)
    : null;
}

/**
 * Resolve a connection the caller is allowed to touch.
 *
 * Looks it up **by tenant**, not by id, and compares — so a guessed or
 * leaked uuid from another business resolves to nothing.
 */
async function loadOwnedConnection(
  caller: Caller,
  connectionId: string,
) {
  for (const environment of PAYMENT_ENVIRONMENTS) {
    for (const provider of Object.values(PAYMENT_PROVIDERS)) {
      if (!provider.live) continue;
      const row = await findConnectionRow({
        businessEntityId: caller.businessEntityId,
        provider: provider.id,
        environment,
      });
      if (row && row.id === connectionId) return row;
    }
  }
  return null;
}

export interface SaveConnectionInput {
  provider: string;
  environment: string;
  label?: string | null;
  /** Raw field values keyed by the adapter's `credentialFields[].key`. */
  credentials: Record<string, string>;
}

export interface SaveConnectionResult {
  connection: ConnectionView;
  /**
   * A live checkout URL from the verification probe, when the credentials
   * were accepted. Opening it and paying the test amount is how a business
   * proves Grow is actually sending callbacks.
   */
  probeCheckoutUrl: string | null;
  /** Present when the credentials saved but the provider refused them. */
  verifyError: string | null;
}

/**
 * Save credentials and immediately try to verify them.
 *
 * Saving and verifying are one action on purpose: a saved-but-unverified
 * connection is a trap — it looks like progress and does nothing — so the
 * business always learns the provider's answer in the same click.
 */
export async function savePaymentConnection(
  input: SaveConnectionInput,
): Promise<ActionResultWith<SaveConnectionResult>> {
  const gate = await requireCaller();
  if (!gate.ok) return { success: false, error: gate.error };
  const { caller } = gate;

  const provider = readProvider(input.provider);
  const environment = readEnvironment(input.environment);
  if (!provider || !environment) {
    return { success: false, error: "Unknown provider or environment." };
  }

  const adapter = await getPaymentAdapter(provider);
  if (!adapter) {
    return { success: false, error: "That provider is not available yet." };
  }

  const { values, errors } = validateCredentials(
    adapter.credentialFields,
    input.credentials ?? {},
  );
  if (errors.length > 0) {
    // One message, naming the fields, rather than a per-field map the
    // caller would have to re-render: the form has at most three inputs.
    const names = errors.map((e) => `${e.fieldKey} (${e.code})`).join(", ");
    return { success: false, error: `Check these fields: ${names}` };
  }

  // Credential submission is a cheap brute-force surface for a stolen
  // session, and verification calls a third party. Four saves a minute is
  // more than a human pasting two fields will ever need.
  const limit = await enforceRateLimit(
    `payments:save:${caller.userId}`,
    4,
    60,
  );
  if (!limit.ok) {
    return {
      success: false,
      error: `Too many attempts. Try again in ${limit.retryAfter}s.`,
    };
  }

  const label =
    typeof input.label === "string" && input.label.trim()
      ? input.label.trim().slice(0, 120)
      : null;

  const row = await upsertConnection({
    businessEntityId: caller.businessEntityId,
    userId: caller.userId,
    provider,
    environment,
    label,
    credentials: values,
    hint: buildHint(adapter.credentialFields, values),
  });

  const verified = await verifyConnection(row);
  const fresh = await findConnectionRow({
    businessEntityId: caller.businessEntityId,
    provider,
    environment,
  });

  revalidatePath(SETTINGS_PATH);
  revalidatePath(`${SETTINGS_PATH}/${provider}`);

  return {
    success: true,
    connection: toConnectionView(fresh ?? row),
    probeCheckoutUrl: verified.probeUrl,
    verifyError: verified.ok ? null : verified.error,
  };
}

export interface VerifyConnectionResult {
  connection: ConnectionView;
  probeCheckoutUrl: string | null;
  verifyError: string | null;
}

/** "Test connection". Calls the provider; moves no money. */
export async function verifyPaymentConnection(
  connectionId: string,
): Promise<ActionResultWith<VerifyConnectionResult>> {
  const gate = await requireCaller();
  if (!gate.ok) return { success: false, error: gate.error };
  const { caller } = gate;

  const row = await loadOwnedConnection(caller, connectionId);
  if (!row) return { success: false, error: "Connection not found." };
  if (row.status === "disabled") {
    return {
      success: false,
      error: "This connection is disabled. Re-enter the credentials first.",
    };
  }

  const limit = await enforceRateLimit(
    `payments:verify:${caller.userId}`,
    6,
    60,
  );
  if (!limit.ok) {
    return {
      success: false,
      error: `Too many tests. Try again in ${limit.retryAfter}s.`,
    };
  }

  const verified = await verifyConnection(row);
  const fresh = await loadOwnedConnection(caller, connectionId);

  revalidatePath(SETTINGS_PATH);
  revalidatePath(`${SETTINGS_PATH}/${row.provider}`);

  return {
    success: true,
    connection: toConnectionView(fresh ?? row),
    probeCheckoutUrl: verified.probeUrl,
    verifyError: verified.ok ? null : verified.error,
  };
}

/** Which methods the public page will offer. Narrowing only. */
export async function updatePaymentMethods(
  connectionId: string,
  methods: string[],
): Promise<ActionResult> {
  const gate = await requireCaller();
  if (!gate.ok) return { success: false, error: gate.error };

  const row = await loadOwnedConnection(gate.caller, connectionId);
  if (!row) return { success: false, error: "Connection not found." };

  const detected = Array.isArray(row.detectedMethods)
    ? row.detectedMethods.filter(isPaymentMethodKind)
    : [];
  // A business may only turn OFF methods the provider reported. Letting the
  // client add one would produce a public page offering a method the
  // account cannot clear, which fails in front of the paying client.
  const chosen: PaymentMethodKind[] = (methods ?? [])
    .filter(isPaymentMethodKind)
    .filter((m) => detected.includes(m));

  if (chosen.length === 0) {
    return {
      success: false,
      error: "Keep at least one payment method enabled.",
    };
  }

  await setEnabledMethods(connectionId, chosen);
  revalidatePath(SETTINGS_PATH);
  revalidatePath(`${SETTINGS_PATH}/${row.provider}`);
  return { success: true };
}

/** Turn the connection off and wipe the stored credentials. */
export async function disablePaymentConnection(
  connectionId: string,
): Promise<ActionResult> {
  const gate = await requireCaller();
  if (!gate.ok) return { success: false, error: gate.error };

  const row = await loadOwnedConnection(gate.caller, connectionId);
  if (!row) return { success: false, error: "Connection not found." };

  await disableConnection(connectionId);
  revalidatePath(SETTINGS_PATH);
  revalidatePath(`${SETTINGS_PATH}/${row.provider}`);
  return { success: true };
}

/**
 * Issue a new callback URL.
 *
 * The old URL stops working immediately, so the UI must say that the new
 * one has to reach the provider before the next payment — a rotated token
 * with a stale URL at Grow is a silent outage.
 */
export async function rotatePaymentWebhookToken(
  connectionId: string,
): Promise<ActionResultWith<{ connection: ConnectionView }>> {
  const gate = await requireCaller();
  if (!gate.ok) return { success: false, error: gate.error };

  const row = await loadOwnedConnection(gate.caller, connectionId);
  if (!row) return { success: false, error: "Connection not found." };

  await rotateWebhookToken(connectionId);
  const fresh = await loadOwnedConnection(gate.caller, connectionId);
  if (!fresh) return { success: false, error: "Connection not found." };

  revalidatePath(SETTINGS_PATH);
  revalidatePath(`${SETTINGS_PATH}/${row.provider}`);
  return { success: true, connection: toConnectionView(fresh) };
}

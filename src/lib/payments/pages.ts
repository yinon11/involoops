import "server-only";

import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { db } from "@/db";
import {
  businessEntities,
  customers,
  outboundInvoices,
  paymentAttempts,
  paymentPages,
  paymentProviderConnections,
} from "@/db/schema";
import type {
  PaymentAttemptRow,
  PaymentPageKind,
  PaymentPageRow,
  PaymentPageStatus,
} from "@/db/schema/payment-pages";
import { STATUTORY_VAT_RATE } from "@/lib/documents/vat";
import { addDays, isCalendarDate, startOfIsraelDay } from "@/lib/datetime/today";
import { isPaymentMethodKind, type PaymentMethodKind } from "./registry";

/**
 * Payment pages: one sale behind one link.
 *
 * Everything here is scoped by business entity. The two exits that are NOT
 * scoped by a session — `loadPublicPage` (the client opening the link) and
 * the settlement path the webhook drives — resolve a page by its unguessable
 * slug or by an id the provider echoed back, and return explicit column lists,
 * never a joined row, so a public page cannot leak a field nobody chose to
 * show.
 */

// ── Money ──────────────────────────────────────────────────────────────────
// Lives in `./money` so the builder can run the same split in the browser.
export { splitVatInclusive, approxInstallment } from "./money";
import { canPrefillPayer } from "./money";
import { canUsePayments } from "./availability";

// ── Slugs ──────────────────────────────────────────────────────────────────

const SLUG_ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789"; // no 0/o/1/l

/**
 * Random, unguessable, unambiguous when read aloud or retyped from a phone.
 *
 * 12 characters from a 32-symbol alphabet is 60 bits. The slug is not a
 * secret in the cryptographic sense — it is in an email — but it must not be
 * enumerable: behind it are an amount and, often, a customer's name.
 */
export function generateSlug(): string {
  const bytes = randomBytes(12);
  let out = "";
  for (let i = 0; i < 12; i++) {
    out += SLUG_ALPHABET[bytes[i] % SLUG_ALPHABET.length];
  }
  return out;
}

// ── Status ─────────────────────────────────────────────────────────────────

/**
 * The status a page actually has right now.
 *
 * Expiry is evaluated on read rather than relied upon from a cron, so a page
 * whose `expiresAt` passed a minute ago can never take a payment because the
 * sweep has not run yet.
 */
export function effectiveStatus(
  row: Pick<PaymentPageRow, "status" | "expiresAt" | "deletedAt">,
  now: Date = new Date(),
): PaymentPageStatus {
  if (row.deletedAt) return "archived";
  if (row.status === "active" && row.expiresAt && row.expiresAt <= now) {
    return "expired";
  }
  return row.status;
}

// ── Seller-side reads ──────────────────────────────────────────────────────

export interface PaymentPageListItem {
  id: string;
  slug: string;
  kind: PaymentPageKind;
  title: string;
  amount: string;
  currency: string;
  status: PaymentPageStatus;
  maxInstallments: number;
  customerName: string | null;
  createdAt: string;
  paidAt: string | null;
  /** Attempts that took money but need a human (mismatch / superseded). */
  needsAttention: number;
  /**
   * Successful payments. The headline for a reusable link ("14 payments"),
   * where status alone says only "active" forever.
   */
  paidCount: number;
  /** Paid, but the invoice is blocked or failed. Money with no document. */
  documentProblems: number;
}

export async function listPaymentPages(
  businessEntityId: string,
): Promise<PaymentPageListItem[]> {
  const rows = await db
    .select({
      page: paymentPages,
      customerName: customers.name,
    })
    .from(paymentPages)
    .leftJoin(customers, eq(customers.id, paymentPages.customerId))
    .where(
      and(
        eq(paymentPages.businessEntityId, businessEntityId),
        isNull(paymentPages.deletedAt),
      ),
    )
    .orderBy(desc(paymentPages.createdAt));

  if (rows.length === 0) return [];

  const tallies = await db
    .select({
      pageId: paymentAttempts.paymentPageId,
      attention: sql<number>`count(*) filter (where ${paymentAttempts.status} in ('amount_mismatch', 'superseded'))::int`,
      paid: sql<number>`count(*) filter (where ${paymentAttempts.status} = 'paid')::int`,
      documentProblems: sql<number>`count(*) filter (where ${paymentAttempts.status} = 'paid' and ${paymentAttempts.documentState} in ('blocked', 'failed'))::int`,
    })
    .from(paymentAttempts)
    .where(eq(paymentAttempts.businessEntityId, businessEntityId))
    .groupBy(paymentAttempts.paymentPageId);
  const tallyByPage = new Map(tallies.map((t) => [t.pageId, t]));

  return rows.map(({ page, customerName }) => ({
    id: page.id,
    slug: page.slug,
    kind: page.kind,
    title: page.title,
    amount: page.amount,
    currency: page.currency,
    status: effectiveStatus(page),
    maxInstallments: page.maxInstallments,
    customerName: customerName ?? null,
    createdAt: page.createdAt.toISOString(),
    paidAt: page.paidAt?.toISOString() ?? null,
    needsAttention: tallyByPage.get(page.id)?.attention ?? 0,
    paidCount: tallyByPage.get(page.id)?.paid ?? 0,
    documentProblems: tallyByPage.get(page.id)?.documentProblems ?? 0,
  }));
}

/** One page, only if it belongs to this entity. */
export async function getOwnedPaymentPage(
  businessEntityId: string,
  pageId: string,
): Promise<PaymentPageRow | null> {
  const [row] = await db
    .select()
    .from(paymentPages)
    .where(
      and(
        eq(paymentPages.id, pageId),
        eq(paymentPages.businessEntityId, businessEntityId),
      ),
    )
    .limit(1);
  return row ?? null;
}

export type AttemptWithDocument = PaymentAttemptRow & {
  /** The issued document's number, when there is one. */
  documentNumber: string | null;
};

export async function listAttemptsForPage(
  businessEntityId: string,
  pageId: string,
): Promise<AttemptWithDocument[]> {
  const rows = await db
    .select({ attempt: paymentAttempts, documentNumber: outboundInvoices.formattedNumber })
    .from(paymentAttempts)
    .leftJoin(outboundInvoices, eq(outboundInvoices.id, paymentAttempts.outboundInvoiceId))
    .where(
      and(
        eq(paymentAttempts.paymentPageId, pageId),
        eq(paymentAttempts.businessEntityId, businessEntityId),
      ),
    )
    .orderBy(desc(paymentAttempts.createdAt));
  return rows.map((r) => ({ ...r.attempt, documentNumber: r.documentNumber }));
}

// ── Seller-side writes ─────────────────────────────────────────────────────

export interface PaymentPageInput {
  /** Chosen at creation; ignored on edit (see `updatePaymentPage`). */
  kind: PaymentPageKind;
  title: string;
  description?: string | null;
  /** VAT-inclusive, as typed. */
  amount: string;
  /** Whether the amount carries VAT (false for an Osek Patur). */
  vatInclusive: boolean;
  maxInstallments: number;
  customerId?: string | null;
  autoIssueDocument: boolean;
  enabledMethods: string[];
  /** `YYYY-MM-DD`, meaning "valid through this day" in Israel. */
  expiresOn?: string | null;
  locale: "he" | "en";
  thankYouNote?: string | null;
  internalNote?: string | null;
}

export type PaymentPageValidationError =
  | "title_required"
  | "title_too_long"
  | "amount_invalid"
  | "amount_too_large"
  | "installments_invalid"
  | "expiry_in_past"
  | "customer_not_found"
  | "reusable_has_customer";

/** Grow accepts 1..12 instalments; the UI offers the same range. */
export const MAX_INSTALLMENTS = 12;
/** Upper bound on a single page. A typo guard, not a business rule. */
const MAX_AMOUNT = 1_000_000;

export async function validatePageInput(
  userId: string,
  input: PaymentPageInput,
): Promise<
  | { ok: true; normalized: NormalizedPageInput }
  | { ok: false; error: PaymentPageValidationError }
> {
  const kind: PaymentPageKind =
    input.kind === "reusable" ? "reusable" : "one_time";

  // A reusable link is for anyone. Binding one customer would pre-fill that
  // customer's phone for every stranger who opens it. The builder hides the
  // picker for reusable links; this is the guard behind it, and the database
  // check behind that.
  if (kind === "reusable" && input.customerId) {
    return { ok: false, error: "reusable_has_customer" };
  }

  const title = input.title?.trim() ?? "";
  if (!title) return { ok: false, error: "title_required" };
  if (title.length > 120) return { ok: false, error: "title_too_long" };

  const amountNum = Number(input.amount);
  if (!Number.isFinite(amountNum) || amountNum <= 0) {
    return { ok: false, error: "amount_invalid" };
  }
  if (amountNum > MAX_AMOUNT) return { ok: false, error: "amount_too_large" };
  // Reject a third decimal rather than rounding it silently: "1180.555" is a
  // typo, and quietly charging 1180.56 is a different price than was typed.
  if (Math.round(amountNum * 100) !== amountNum * 100) {
    return { ok: false, error: "amount_invalid" };
  }

  const installments = Math.trunc(Number(input.maxInstallments));
  if (
    !Number.isInteger(installments) ||
    installments < 1 ||
    installments > MAX_INSTALLMENTS
  ) {
    return { ok: false, error: "installments_invalid" };
  }

  // "Valid through the 31st" means the link works all of the 31st, Israel
  // time, and stops the moment the 1st begins there. Resolved through
  // `startOfIsraelDay` so the cut-off is exact across DST, rather than a
  // UTC midnight that would close the link two or three hours early.
  let expiresAt: Date | null = null;
  if (input.expiresOn) {
    if (!isCalendarDate(input.expiresOn)) {
      return { ok: false, error: "expiry_in_past" };
    }
    // Noon UTC is 14:00/15:00 in Israel — always inside that Israel day.
    const dayAfter = new Date(`${addDays(input.expiresOn, 1)}T12:00:00Z`);
    expiresAt = startOfIsraelDay(dayAfter);
    if (expiresAt <= new Date()) {
      return { ok: false, error: "expiry_in_past" };
    }
  }

  let customerId: string | null = null;
  if (input.customerId) {
    // Customers are scoped to the user, not the entity (see customers.ts).
    // Resolving by both is what stops a forged id from binding another
    // business's customer — and pre-filling a stranger's phone number.
    const [c] = await db
      .select({ id: customers.id })
      .from(customers)
      .where(
        and(eq(customers.id, input.customerId), eq(customers.userId, userId)),
      )
      .limit(1);
    if (!c) return { ok: false, error: "customer_not_found" };
    customerId = c.id;
  }

  const methods = (input.enabledMethods ?? []).filter(isPaymentMethodKind);

  return {
    ok: true,
    normalized: {
      kind,
      title,
      description: input.description?.trim() || null,
      amount: amountNum.toFixed(2),
      vatRate: input.vatInclusive ? String(STATUTORY_VAT_RATE) : "0",
      maxInstallments: installments,
      customerId,
      autoIssueDocument: Boolean(input.autoIssueDocument),
      enabledMethods: methods,
      expiresAt,
      locale: input.locale === "en" ? "en" : "he",
      thankYouNote: input.thankYouNote?.trim().slice(0, 500) || null,
      internalNote: input.internalNote?.trim().slice(0, 1000) || null,
    },
  };
}

export interface NormalizedPageInput {
  kind: PaymentPageKind;
  title: string;
  description: string | null;
  amount: string;
  vatRate: string;
  maxInstallments: number;
  customerId: string | null;
  autoIssueDocument: boolean;
  enabledMethods: PaymentMethodKind[];
  expiresAt: Date | null;
  locale: "he" | "en";
  thankYouNote: string | null;
  internalNote: string | null;
}

export async function insertPaymentPage(params: {
  businessEntityId: string;
  userId: string;
  connectionId: string;
  input: NormalizedPageInput;
}): Promise<PaymentPageRow> {
  // A slug collision at 60 bits is not a real event, but a unique-violation
  // retry is three lines and turns "not a real event" into "cannot happen".
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const [row] = await db
        .insert(paymentPages)
        .values({
          businessEntityId: params.businessEntityId,
          userId: params.userId,
          connectionId: params.connectionId,
          slug: generateSlug(),
          ...params.input,
        })
        .returning();
      return row;
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === "23505" && attempt < 2) continue;
      throw err;
    }
  }
  throw new Error("insertPaymentPage: could not allocate a unique slug");
}

/**
 * Save an edit.
 *
 * The kind is fixed at creation. Turning a one-time link into a reusable one
 * would leave a customer bound to a link meant for anyone, and the reverse
 * would make a link that already took several payments "consumed" by one of
 * them. Neither has a sensible meaning, so neither is offered.
 *
 * A **paid one-time** page accepts only the seller-facing note: its price,
 * VAT and instalments are history, and changing them would make the page
 * disagree with the money received and the document issued against it.
 *
 * A **reusable** page stays editable after any number of payments — raising
 * the consultation price next year is ordinary. Past payments are unaffected:
 * each attempt carries its own `expected_amount` snapshot, so neither an
 * edit nor a checkout already in flight can restate what anyone paid.
 */
export async function updatePaymentPage(
  pageId: string,
  businessEntityId: string,
  input: NormalizedPageInput,
  paid: boolean,
): Promise<void> {
  const now = new Date();
  // `kind` is stripped either way: it is fixed at creation.
  const editable: Partial<NormalizedPageInput> = { ...input };
  delete editable.kind;
  const values = paid
    ? { internalNote: input.internalNote, updatedAt: now }
    : { ...editable, updatedAt: now };
  await db
    .update(paymentPages)
    .set(values)
    .where(
      and(
        eq(paymentPages.id, pageId),
        eq(paymentPages.businessEntityId, businessEntityId),
      ),
    );
}

/**
 * Open or close a page by hand.
 *
 * A paid page cannot be reopened — it is one-time, and "reopen" on a consumed
 * link would mean a second charge for the same sale. The conditional update
 * enforces that even against a stale form.
 */
export async function setPaymentPageActive(
  pageId: string,
  businessEntityId: string,
  active: boolean,
): Promise<boolean> {
  const result = await db
    .update(paymentPages)
    .set({ status: active ? "active" : "inactive", updatedAt: new Date() })
    .where(
      and(
        eq(paymentPages.id, pageId),
        eq(paymentPages.businessEntityId, businessEntityId),
        isNull(paymentPages.paidAttemptId),
        sql`${paymentPages.status} in ('active', 'inactive', 'expired')`,
      ),
    )
    .returning({ id: paymentPages.id });
  return result.length > 0;
}

/** Hide a page from the list. Kept for the money trail. */
export async function archivePaymentPage(
  pageId: string,
  businessEntityId: string,
): Promise<void> {
  const now = new Date();
  await db
    .update(paymentPages)
    .set({ deletedAt: now, updatedAt: now })
    .where(
      and(
        eq(paymentPages.id, pageId),
        eq(paymentPages.businessEntityId, businessEntityId),
      ),
    );
}

// ── Public read ────────────────────────────────────────────────────────────

/**
 * Everything the public page may show. Deliberately narrow.
 *
 * Notably absent: the customer's phone and email. The page is sent to that
 * customer, but links get forwarded, and nothing on this page needs either
 * value — they pre-fill the provider's form server-side, at checkout, and
 * never reach the browser. The customer's *name* is shown, because "for
 * Margalit Cohen" is what tells the right person they are on the right page.
 */
export interface PublicPaymentPage {
  id: string;
  slug: string;
  kind: PaymentPageKind;
  title: string;
  description: string | null;
  amount: string;
  currency: string;
  vatRate: string;
  maxInstallments: number;
  status: PaymentPageStatus;
  locale: "he" | "en";
  thankYouNote: string | null;
  sellerName: string;
  customerName: string | null;
  /** True when the bound customer can satisfy the provider's payer fields. */
  payerPrefilled: boolean;
  /** Whether the connection behind the page can still take money. */
  connectionUsable: boolean;
  /**
   * A sandbox link charges nothing. The public page says so in a banner, so a
   * test link sent to a real client by mistake cannot pass for a payment.
   */
  sandbox: boolean;
}

export async function loadPublicPage(
  slug: string,
): Promise<PublicPaymentPage | null> {
  // Slugs come from a URL. Refuse anything that is not one of ours before it
  // reaches the database.
  if (!/^[a-z2-9]{12}$/.test(slug)) return null;

  const [row] = await db
    .select({
      id: paymentPages.id,
      slug: paymentPages.slug,
      kind: paymentPages.kind,
      title: paymentPages.title,
      description: paymentPages.description,
      amount: paymentPages.amount,
      currency: paymentPages.currency,
      vatRate: paymentPages.vatRate,
      maxInstallments: paymentPages.maxInstallments,
      status: paymentPages.status,
      expiresAt: paymentPages.expiresAt,
      deletedAt: paymentPages.deletedAt,
      locale: paymentPages.locale,
      thankYouNote: paymentPages.thankYouNote,
      sellerName: businessEntities.legalName,
      customerName: customers.name,
      customerPhone: customers.phone,
      connectionStatus: paymentProviderConnections.status,
      connectionEnvironment: paymentProviderConnections.environment,
      ownerUserId: paymentPages.userId,
    })
    .from(paymentPages)
    .innerJoin(
      businessEntities,
      eq(businessEntities.id, paymentPages.businessEntityId),
    )
    .innerJoin(
      paymentProviderConnections,
      eq(paymentProviderConnections.id, paymentPages.connectionId),
    )
    .leftJoin(customers, eq(customers.id, paymentPages.customerId))
    .where(eq(paymentPages.slug, slug))
    .limit(1);

  if (!row) return null;

  return {
    id: row.id,
    slug: row.slug,
    kind: row.kind,
    title: row.title,
    description: row.description,
    amount: row.amount,
    currency: row.currency,
    vatRate: row.vatRate,
    maxInstallments: row.maxInstallments,
    status: effectiveStatus(row),
    locale: row.locale === "en" ? "en" : "he",
    thankYouNote: row.thankYouNote,
    sellerName: row.sellerName,
    customerName: row.customerName ?? null,
    // The same rule checkout applies, so the page never shows fields that
    // checkout would then ignore (see `canPrefillPayer`).
    payerPrefilled: canPrefillPayer(row.customerName, row.customerPhone),
    // Before release, a link renders "unavailable" unless an admin made it.
    connectionUsable:
      row.connectionStatus === "connected" &&
      (await canUsePayments(row.ownerUserId)),
    sandbox: row.connectionEnvironment === "sandbox",
  };
}

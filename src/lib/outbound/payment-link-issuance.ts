import "server-only";

import { and, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  businessEntities,
  customers,
  outboundInvoices,
  paymentAttempts,
  paymentPages,
  paymentProviderConnections,
} from "@/db/schema";
import { documentAuditLog } from "@/db/schema/document-audit-log";
import type { PaymentAttemptRow } from "@/db/schema/payment-pages";
import type { DocumentType } from "@/lib/documents/types";
import type { PaymentMethod } from "@/lib/documents/payments";
import { InvoicePaymentValidationError } from "@/lib/documents/payments";
import { IssuerNotReadyError } from "@/lib/business-entity/identity";
import { appendAuditEntry } from "@/lib/audit/append";
import { israelDateString } from "@/lib/datetime/today";
import { dictionaries } from "@/lib/i18n/dictionaries";
import { format } from "@/lib/i18n/format";
import { splitVatInclusive } from "@/lib/payments/money";
import { PAYMENT_PROVIDERS, isPaymentProviderId } from "@/lib/payments/registry";
import {
  createOutboundInvoiceOp,
  issueOutboundInvoiceOp,
  queueOutboundInvoiceForDeliveryOp,
  sendOutboundInvoiceByEmailOp,
  type CallerContext,
  type CreateOutboundInput,
  type IssueFailure,
  type IssueOutboundInvoiceOptions,
  type IssueResult,
  type QueueOutboundInvoiceForDeliveryInput,
  type QueueOutboundInvoiceForDeliveryResult,
  type SendOutboundInvoiceByEmailInput,
  type SendOutboundInvoiceByEmailResult,
} from "./operations";

/**
 * Payment → document. The step that makes a payment link worth having.
 *
 * Once a payment settles as `paid`, its document is owed: a חשבונית מס קבלה
 * (a קבלה for an Osek Patur, who may not issue tax invoices), issued in the
 * business's name and emailed to the payer. The seller does nothing — no
 * marking paid, no second document. Payment is what causes the document.
 *
 * It goes through the same operations a seller's own documents go through —
 * gapless numbering, signing, SHAAM, archiving — and nothing here re-derives
 * any of their rules. What this module owns is the part they do not: running
 * unattended, more than once, after a crash, from two directions at once.
 *
 * ## How it stays at exactly one document per payment
 *
 * 1. **Lease.** Issuance starts from two places — the webhook's `after()`
 *    hook the moment a payment settles, and the reconcile cron as the safety
 *    net. Each must win a conditional update on `document_claimed_at` first;
 *    the loser walks away.
 * 2. **The draft id is saved the moment it exists.** A crash anywhere after
 *    that resumes on the same draft. Without this, a retry after a crash
 *    between "create" and "issue" would create a second draft — and issue it.
 * 3. **The invoice's own status decides whether to issue.** A resume whose
 *    issue already went through (crash before we recorded it) finds the
 *    document issued and moves on to delivery instead of issuing again.
 *
 * ## Blocked vs failed
 *
 * `blocked` is a problem only the seller can fix — the Tax Authority lock,
 * a SHAAM refusal, incomplete business details. Never retried on its own:
 * retrying a refusal produces the same refusal, and the attempt counter would
 * burn down for nothing. `failed` is transient — a timeout, a database blip —
 * and the cron retries it on a backoff.
 *
 * ## Testability
 *
 * The four calls into the document pipeline go through `IssuancePort`. The
 * real port is the operations; `scripts/verify-payment-issuance.ts` runs the
 * real draft creation (so the receipt is checked by the app's own validators)
 * against fake issue/send/queue, because issuing needs a signing key, PDF
 * rendering, archive storage and SHAAM, none of which a CI job has.
 */

// ── Port ───────────────────────────────────────────────────────────────────

export interface IssuancePort {
  createDraft(caller: CallerContext, input: CreateOutboundInput): Promise<{ id: string }>;
  issue(
    caller: CallerContext,
    invoiceId: string,
    options: IssueOutboundInvoiceOptions,
  ): Promise<IssueResult | IssueFailure>;
  send(
    caller: CallerContext,
    input: SendOutboundInvoiceByEmailInput,
  ): Promise<SendOutboundInvoiceByEmailResult>;
  queue(
    caller: CallerContext,
    input: QueueOutboundInvoiceForDeliveryInput,
  ): Promise<QueueOutboundInvoiceForDeliveryResult>;
}

export const realIssuancePort: IssuancePort = {
  createDraft: (caller, input) =>
    createOutboundInvoiceOp(caller, { ...input, origin: { via: "payment_link" } }),
  issue: (caller, id, options) => issueOutboundInvoiceOp(caller, id, options),
  send: (caller, input) =>
    // The audit log is a compliance record: it says this email was sent by
    // the system because a payment arrived, not by a person pressing Send.
    sendOutboundInvoiceByEmailOp(
      caller,
      { ...input, source: "auto_after_payment" },
      { background: true },
    ),
  queue: (caller, input) =>
    queueOutboundInvoiceForDeliveryOp(caller, input, { background: true }),
};

/** The seller pressing "retry": same steps, but there is a sender to check. */
export const sellerRetryPort: IssuancePort = {
  ...realIssuancePort,
  send: (caller, input) =>
    sendOutboundInvoiceByEmailOp(caller, {
      ...input,
      source: "auto_after_payment",
    }),
  queue: (caller, input) => queueOutboundInvoiceForDeliveryOp(caller, input),
};

// ── The receipt ────────────────────────────────────────────────────────────

/**
 * The provider's method, as the receipt's payment line records it.
 *
 * Cards and the wallets that carry a card (Apple Pay, Google Pay) are `card`.
 * Bit and PayPal are neither a card nor a bank transfer in the ITA's
 * vocabulary, so they are `other` (Uniform Structure code 9) — the honest
 * answer, flagged in the plan for a bookkeeper's confirmation.
 */
export function receiptPaymentMethod(methodKind: string | null): PaymentMethod {
  return methodKind === "card" ||
    methodKind === "apple_pay" ||
    methodKind === "google_pay" ||
    methodKind === null
    ? "card"
    : "other";
}

/**
 * The document type a payment produces for this business.
 *
 * An עוסק פטור may not issue a חשבונית מס, so a payment to one produces a
 * plain קבלה. Everyone else gets a חשבונית מס קבלה — the invoice and the
 * receipt in one document, because the money has already been received.
 */
export function receiptDocumentType(entityType: string): DocumentType {
  return entityType === "OSEK_PATUR" ? "RECEIPT" : "TAX_INVOICE_RECEIPT";
}

export interface ReceiptDraftArgs {
  entityType: string;
  title: string;
  locale: "he" | "en";
  /** The page's frozen VAT rate. Ignored for a RECEIPT, which carries none. */
  vatRate: string;
  /** What the provider confirmed — never the callback body. */
  paidAmount: string;
  currency: string;
  paidAt: Date;
  methodKind: string | null;
  providerName: string;
  providerReference: string | null;
  externalTransactionId: string | null;
  cardSuffix: string | null;
  customerId: string | null;
  payerEmail: string | null;
}

/**
 * Build the draft a payment issues as. Pure — the harness checks its output
 * against the real create operation, which re-derives and validates every
 * figure here.
 *
 * Net and VAT come from the same `splitVatInclusive` the builder showed the
 * seller, so the split on the document is the split they priced with. The
 * payment line carries the gross the provider confirmed, and the create op
 * insists it equals the total to the agora.
 */
export function buildReceiptDraft(a: ReceiptDraftArgs): CreateOutboundInput {
  const documentType = receiptDocumentType(a.entityType);
  // A pure receipt is issued at 0% by construction (see `showsVatBreakdown`):
  // the VAT, if any, belongs on a tax invoice, which an Osek Patur has none of.
  const vatRate = documentType === "RECEIPT" ? "0" : a.vatRate;
  const split = splitVatInclusive(a.paidAmount, vatRate);
  const date = israelDateString(a.paidAt);
  const method = receiptPaymentMethod(a.methodKind);

  // Every non-cash payment line needs a reference that ties it to the
  // real-world trail. The provider's own reference (Grow: asmachta) first;
  // its transaction id if that is missing; the card's last four for the
  // seller's eye when reconciling against a statement.
  const ref = a.providerReference || a.externalTransactionId || "—";
  const reference =
    method === "card"
      ? `${a.providerName} ${ref}${a.cardSuffix ? ` ••${a.cardSuffix}` : ""}`
      : `${a.providerName} ${ref}`;

  return {
    documentType,
    customerId: a.customerId,
    // The payer's address, printed on the document and used to send it —
    // even when the customer record holds another, the payer is who paid.
    customerEmail: a.payerEmail ?? undefined,
    invoiceDate: date,
    items: [
      {
        description: a.title,
        quantity: 1,
        // Line amounts are net, so the create op's re-derivation
        // (subtotal = Σ line totals; total = subtotal + VAT) holds.
        unitPrice: Number(split.net),
        total: Number(split.net),
      },
    ],
    subtotal: split.net,
    vatRate,
    vatAmount: split.vat,
    total: split.gross,
    currency: a.currency,
    language: a.locale,
    payments: [
      {
        method,
        amount: Number(split.gross),
        currency: a.currency,
        date,
        reference: reference.slice(0, 120),
      },
    ],
  };
}

// ── Lease ──────────────────────────────────────────────────────────────────

/** Long enough for a SHAAM round trip plus PDF rendering, with margin. */
const LEASE_MINUTES = 10;

/**
 * Take the attempt, or learn that someone else has it.
 *
 * Eligible: settled as `paid`, document still owed (`pending`, or `failed`
 * and being retried), and no live lease. Backoff is the cron's business, not
 * this function's — a seller pressing Retry should not be told to wait.
 */
async function claim(attemptId: string): Promise<PaymentAttemptRow | null> {
  const [row] = await db
    .update(paymentAttempts)
    .set({ documentClaimedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(paymentAttempts.id, attemptId),
        eq(paymentAttempts.status, "paid"),
        inArray(paymentAttempts.documentState, ["pending", "failed"]),
        or(
          isNull(paymentAttempts.documentClaimedAt),
          lt(
            paymentAttempts.documentClaimedAt,
            sql`now() - make_interval(mins => ${LEASE_MINUTES})`,
          ),
        ),
      ),
    )
    .returning();
  return row ?? null;
}

/** Backoff between automatic retries of a `failed` issuance. */
const RETRY_DELAYS_MINUTES = [1, 5, 30, 120, 360, 1440];
export const MAX_AUTOMATIC_ATTEMPTS = RETRY_DELAYS_MINUTES.length;

function nextRetryAt(attemptsSoFar: number, now: Date): Date | null {
  const delay = RETRY_DELAYS_MINUTES[attemptsSoFar - 1];
  return delay === undefined ? null : new Date(now.getTime() + delay * 60_000);
}

// ── Customer ───────────────────────────────────────────────────────────────

/**
 * Who the document is issued to.
 *
 * A one-time link's bound customer, when there is one. Otherwise the payer,
 * found by email, then by exact name — but a name match is only reused when
 * that customer's email is empty or the same. Customers are unique by name
 * per account, so two different people called David Cohen cannot both have
 * a record under that name; reusing the first one's would print his address
 * and tax id on the second one's receipt. The second gets a record named
 * with their email to tell them apart.
 */
async function resolveCustomerId(params: {
  attempt: PaymentAttemptRow;
  boundCustomerId: string | null;
  ownerUserId: string;
}): Promise<string | null> {
  const { attempt, boundCustomerId, ownerUserId } = params;
  if (attempt.customerId) return attempt.customerId;
  if (boundCustomerId) return boundCustomerId;

  const name = attempt.payerName?.trim();
  if (!name) return null;
  const email = attempt.payerEmail?.trim().toLowerCase() || null;

  if (email) {
    const [byEmail] = await db
      .select({ id: customers.id })
      .from(customers)
      .where(
        and(
          eq(customers.userId, ownerUserId),
          sql`lower(${customers.email}) = ${email}`,
        ),
      )
      .limit(1);
    if (byEmail) return byEmail.id;
  }

  const [byName] = await db
    .select({ id: customers.id, email: customers.email })
    .from(customers)
    .where(and(eq(customers.userId, ownerUserId), eq(customers.name, name)))
    .limit(1);
  if (byName && (!byName.email || !email || byName.email.toLowerCase() === email)) {
    return byName.id;
  }

  const recordName = byName ? `${name} (${email})` : name;
  try {
    const [created] = await db
      .insert(customers)
      .values({
        userId: ownerUserId,
        name: recordName.slice(0, 255),
        email: attempt.payerEmail?.trim() || null,
        phone: attempt.payerPhone?.trim() || null,
      })
      .returning({ id: customers.id });
    return created.id;
  } catch (err) {
    // Unique (user_id, name): a concurrent issuance created it a moment ago.
    if ((err as { code?: string })?.code !== "23505") throw err;
    const [again] = await db
      .select({ id: customers.id })
      .from(customers)
      .where(and(eq(customers.userId, ownerUserId), eq(customers.name, recordName)))
      .limit(1);
    if (again) return again.id;
    throw err;
  }
}

// ── Reasons ────────────────────────────────────────────────────────────────

/**
 * Why a payment's document is blocked, failed, or issued but not delivered.
 *
 * Stored as a code beside the operation's own message, and rendered in the
 * seller's language on the seller's page — issuance usually runs from the
 * cron, where there is no seller locale to write a sentence in. Every code
 * has an entry under `paymentLinks.reasons` in both dictionaries; the type
 * system holds them together.
 */
export const PAYMENT_DOCUMENT_REASONS = [
  // blocked — the seller must fix something
  "documents_locked",
  "shaam_refused",
  "customer_tax_id_required",
  "zero_vat_unconfirmed",
  "reverse_charge_blocked",
  "date_order",
  "issuer_not_ready",
  "payment_line_invalid",
  "draft_gone",
  "page_gone",
  // failed — retried on a backoff
  "transient",
  // issued — but delivery needs a look
  "delivery_queued",
  "delivery_no_email",
  "delivery_failed",
] as const;
export type PaymentDocumentReason = (typeof PAYMENT_DOCUMENT_REASONS)[number];

export function isPaymentDocumentReason(v: unknown): v is PaymentDocumentReason {
  return typeof v === "string" && (PAYMENT_DOCUMENT_REASONS as readonly string[]).includes(v);
}

// ── Failure classification ─────────────────────────────────────────────────

type Classified = {
  state: "blocked" | "failed";
  code: PaymentDocumentReason;
  reason: string;
};

function classifyIssueFailure(f: IssueFailure): Classified {
  const code: PaymentDocumentReason | null = f.documentsLocked
    ? "documents_locked"
    : f.shaamRejection || f.voluntaryAllocationDeclined
      ? "shaam_refused"
      : f.customerTaxIdRequired
        ? "customer_tax_id_required"
        : f.zeroVatConfirmationRequired
          ? "zero_vat_unconfirmed"
          : f.reverseChargeBlocked
            ? "reverse_charge_blocked"
            : f.dateOrder
              ? "date_order"
              : null;
  // Anything unflagged — including the per-customer daily cap, which clears
  // tomorrow — is retried rather than blocked.
  return code
    ? { state: "blocked", code, reason: f.error }
    : { state: "failed", code: "transient", reason: f.error };
}

function classifyCreateError(err: unknown): Classified {
  const reason = err instanceof Error ? err.message : String(err);
  // Missing issuer details or a payment line the validator refuses will
  // refuse identically on every retry. The seller has to fix something.
  if (err instanceof IssuerNotReadyError) {
    return { state: "blocked", code: "issuer_not_ready", reason };
  }
  if (err instanceof InvoicePaymentValidationError) {
    return { state: "blocked", code: "payment_line_invalid", reason };
  }
  return { state: "failed", code: "transient", reason };
}

// ── The run ────────────────────────────────────────────────────────────────

export type IssuanceOutcome =
  | { kind: "not_claimed" }
  | { kind: "issued"; invoiceId: string; formattedNumber: string | null; delivery: DeliveryOutcome }
  | { kind: "blocked"; code: PaymentDocumentReason; reason: string }
  | { kind: "failed"; code: PaymentDocumentReason; reason: string; retryAt: Date | null };

export type DeliveryOutcome = "sent" | "queued" | "no_email" | "failed";

export async function issueDocumentForAttempt(
  attemptId: string,
  port: IssuancePort = realIssuancePort,
): Promise<IssuanceOutcome> {
  const attempt = await claim(attemptId);
  if (!attempt) return { kind: "not_claimed" };

  // From here the lease is ours. Every exit below releases it.
  try {
    return await run(attempt, port);
  } catch (err) {
    // Anything unforeseen is transient until proven otherwise.
    return finishFailed(attempt, "transient", err instanceof Error ? err.message : String(err));
  }
}

async function run(
  attempt: PaymentAttemptRow,
  port: IssuancePort,
): Promise<IssuanceOutcome> {
  if (!attempt.paymentPageId || !attempt.paidAmount || !attempt.paidAt) {
    return finishBlocked(attempt, "page_gone", "This payment has no page or confirmed amount to issue a document from.");
  }

  const [ctx] = await db
    .select({
      page: paymentPages,
      entityId: businessEntities.id,
      entityType: businessEntities.entityType,
      legalName: businessEntities.legalName,
      ownerUserId: businessEntities.ownerUserId,
      provider: paymentProviderConnections.provider,
    })
    .from(paymentPages)
    .innerJoin(businessEntities, eq(businessEntities.id, paymentPages.businessEntityId))
    .innerJoin(paymentProviderConnections, eq(paymentProviderConnections.id, attempt.connectionId))
    .where(eq(paymentPages.id, attempt.paymentPageId))
    .limit(1);
  if (!ctx) return finishBlocked(attempt, "page_gone", "The payment link behind this payment no longer exists.");

  // Issued in the business's name, as its owner: the create operation
  // resolves the issuer by owner, and the owner is the legal issuer. Who made
  // the link is recorded in the audit payload below.
  const caller: CallerContext = { userId: ctx.ownerUserId, businessEntityId: ctx.entityId };

  // ── 1. Draft (once) ──────────────────────────────────────────────────
  let invoiceId = attempt.outboundInvoiceId;
  if (!invoiceId) {
    const customerId = await resolveCustomerId({
      attempt,
      boundCustomerId: ctx.page.kind === "one_time" ? ctx.page.customerId : null,
      ownerUserId: ctx.ownerUserId,
    });
    const draft = buildReceiptDraft({
      entityType: ctx.entityType,
      title: ctx.page.title,
      locale: ctx.page.locale === "en" ? "en" : "he",
      vatRate: ctx.page.vatRate,
      paidAmount: attempt.paidAmount,
      currency: attempt.paidCurrency ?? attempt.expectedCurrency,
      paidAt: attempt.paidAt,
      methodKind: attempt.methodKind,
      providerName: isPaymentProviderId(ctx.provider)
        ? PAYMENT_PROVIDERS[ctx.provider].displayName.split(" ")[0]
        : ctx.provider,
      providerReference: attempt.providerReference,
      externalTransactionId: attempt.externalTransactionId,
      cardSuffix: attempt.cardSuffix,
      customerId,
      payerEmail: attempt.payerEmail,
    });

    let created: { id: string };
    try {
      created = await port.createDraft(caller, draft);
    } catch (err) {
      const c = classifyCreateError(err);
      return c.state === "blocked" ? finishBlocked(attempt, c.code, c.reason) : finishFailed(attempt, c.code, c.reason);
    }
    invoiceId = created.id;
    // Saved before anything else can fail. This line is what makes a crash
    // between here and the end resume on this draft instead of making another.
    await db
      .update(paymentAttempts)
      .set({ outboundInvoiceId: invoiceId, customerId, updatedAt: new Date() })
      .where(eq(paymentAttempts.id, attempt.id));
  }

  // ── 2. Issue (unless a previous run already did) ─────────────────────
  const [invoice] = await db
    .select({
      status: outboundInvoices.status,
      deletedAt: outboundInvoices.deletedAt,
      formattedNumber: outboundInvoices.formattedNumber,
      documentType: outboundInvoices.documentType,
    })
    .from(outboundInvoices)
    .where(eq(outboundInvoices.id, invoiceId))
    .limit(1);
  if (!invoice || invoice.deletedAt || invoice.status === "voided") {
    return finishBlocked(
      attempt,
      "draft_gone",
      "The draft for this payment was deleted or voided. Issue the document by hand.",
    );
  }

  let formattedNumber = invoice.formattedNumber;
  if (invoice.status === "draft") {
    const issued = await port.issue(caller, invoiceId, {
      // A page with VAT off was a deliberate choice, made when the seller
      // created it (Osek Patur, or a zero-rated sale). That is the
      // confirmation the operation asks for.
      confirmZeroVat: Number(ctx.page.vatRate) === 0,
      // Delivery below emails the payer, including when the customer
      // preference is off. Skipping the preference here keeps one email.
      skipCustomerAutoSend: true,
    });
    if (!issued.success) {
      const c = classifyIssueFailure(issued);
      return c.state === "blocked" ? finishBlocked(attempt, c.code, c.reason) : finishFailed(attempt, c.code, c.reason);
    }
    formattedNumber = issued.formattedNumber;
  }

  // ── 3. The record that this payment caused this document ─────────────
  await appendIssuedAuditOnce({
    attempt,
    invoiceId,
    documentType: invoice.documentType,
    caller,
    pageId: ctx.page.id,
    linkCreatedBy: ctx.page.userId,
    provider: ctx.provider,
  });

  // ── 4. Deliver ───────────────────────────────────────────────────────
  const delivery = await deliver({
    port,
    caller,
    invoiceId,
    formattedNumber,
    to: attempt.payerEmail,
    payerName: attempt.payerName,
    business: ctx.legalName,
    locale: ctx.page.locale === "en" ? "en" : "he",
  });

  await db
    .update(paymentAttempts)
    .set({
      documentState: "issued",
      documentError: delivery.note,
      documentErrorCode: delivery.code,
      documentAttempts: attempt.documentAttempts + 1,
      documentNextRetryAt: null,
      documentClaimedAt: null,
      updatedAt: new Date(),
    })
    .where(eq(paymentAttempts.id, attempt.id));

  return { kind: "issued", invoiceId, formattedNumber, delivery: delivery.outcome };
}

async function appendIssuedAuditOnce(p: {
  attempt: PaymentAttemptRow;
  invoiceId: string;
  documentType: DocumentType;
  caller: CallerContext;
  pageId: string;
  linkCreatedBy: string;
  provider: string;
}): Promise<void> {
  // Once per document, even across a resume: a crash between this append
  // and the final state update must not leave two entries claiming the same
  // payment caused the document twice.
  const [existing] = await db
    .select({ id: documentAuditLog.id })
    .from(documentAuditLog)
    .where(
      and(
        eq(documentAuditLog.documentId, p.invoiceId),
        eq(documentAuditLog.eventType, "PAYMENT_LINK_DOCUMENT_ISSUED"),
      ),
    )
    .limit(1);
  if (existing) return;

  await appendAuditEntry({
    businessEntityId: p.caller.businessEntityId,
    userId: p.caller.userId,
    documentId: p.invoiceId,
    documentType: p.documentType,
    eventType: "PAYMENT_LINK_DOCUMENT_ISSUED",
    eventPayload: {
      paymentAttemptId: p.attempt.id,
      paymentPageId: p.pageId,
      linkCreatedBy: p.linkCreatedBy,
      provider: p.provider,
      externalTransactionId: p.attempt.externalTransactionId,
      providerReference: p.attempt.providerReference,
      paidAmount: p.attempt.paidAmount,
      paidCurrency: p.attempt.paidCurrency,
      paidAt: p.attempt.paidAt?.toISOString() ?? null,
    },
    actor: { userId: p.caller.userId },
  });
}

/**
 * Email the document to the payer.
 *
 * A document still waiting on its SHAAM allocation is not sent with an
 * interim PDF; it is queued, and the existing retry cron sends it the moment
 * the allocation arrives — the same choice a seller makes in the send dialog,
 * made for them. A delivery failure never un-issues anything: the document
 * exists, and the seller is told to send it themselves.
 */
async function deliver(p: {
  port: IssuancePort;
  caller: CallerContext;
  invoiceId: string;
  formattedNumber: string | null;
  to: string | null;
  payerName: string | null;
  business: string;
  locale: "he" | "en";
}): Promise<{ outcome: DeliveryOutcome; code: PaymentDocumentReason | null; note: string | null }> {
  const to = p.to?.trim();
  if (!to) {
    return {
      outcome: "no_email",
      code: "delivery_no_email",
      note: "Issued. The payer left no email, so send the document yourself.",
    };
  }

  const S = dictionaries[p.locale].outbound.sendModal;
  const vars = {
    number: p.formattedNumber ?? "",
    business: p.business,
    customer: p.payerName ?? "",
  };
  const subject = format(S.defaultSubject, vars);
  const body = format(S.defaultBody, vars);

  const sent = await p.port.send(p.caller, { invoiceId: p.invoiceId, to, subject, body });
  if (sent.success) return { outcome: "sent", code: null, note: null };

  if ("shaamGate" in sent && (sent.shaamGate === "PENDING" || sent.shaamGate === "OUTAGE_ISSUED")) {
    const queued = await p.port.queue(p.caller, { invoiceId: p.invoiceId, to, subject, body });
    if (queued.success) {
      return {
        outcome: "queued",
        code: "delivery_queued",
        note: "Issued. Waiting for the Tax Authority's allocation number; it will be emailed automatically when it arrives.",
      };
    }
    return {
      outcome: "failed",
      code: "delivery_failed",
      note: `Issued, but the email could not be queued: ${queued.error}`,
    };
  }
  return {
    outcome: "failed",
    code: "delivery_failed",
    note: `Issued, but the email failed: ${sent.error}. Send it from the document page.`,
  };
}

async function finishBlocked(
  attempt: PaymentAttemptRow,
  code: PaymentDocumentReason,
  reason: string,
): Promise<IssuanceOutcome> {
  await db
    .update(paymentAttempts)
    .set({
      documentState: "blocked",
      documentError: reason.slice(0, 1000),
      documentErrorCode: code,
      documentAttempts: attempt.documentAttempts + 1,
      documentNextRetryAt: null,
      documentClaimedAt: null,
      updatedAt: new Date(),
    })
    .where(eq(paymentAttempts.id, attempt.id));
  return { kind: "blocked", code, reason };
}

async function finishFailed(
  attempt: PaymentAttemptRow,
  code: PaymentDocumentReason,
  reason: string,
): Promise<IssuanceOutcome> {
  const now = new Date();
  const attempts = attempt.documentAttempts + 1;
  const retryAt = nextRetryAt(attempts, now);
  await db
    .update(paymentAttempts)
    .set({
      documentState: "failed",
      documentError: reason.slice(0, 1000),
      documentErrorCode: code,
      documentAttempts: attempts,
      documentNextRetryAt: retryAt,
      documentClaimedAt: null,
      updatedAt: now,
    })
    .where(eq(paymentAttempts.id, attempt.id));
  return { kind: "failed", code, reason, retryAt };
}

// ── Sweep ──────────────────────────────────────────────────────────────────

/**
 * Attempts the reconcile cron should try now.
 *
 * `pending` ones that nothing picked up (the process died before `after()`
 * ran), and `failed` ones whose backoff has elapsed and that have retries
 * left. A failed attempt that ran out of retries stays put until the seller
 * presses Retry — at that point a human has to look anyway.
 */
export async function attemptsDueForIssuance(limit = 20): Promise<string[]> {
  const rows = await db
    .select({ id: paymentAttempts.id })
    .from(paymentAttempts)
    .where(
      and(
        eq(paymentAttempts.status, "paid"),
        or(
          eq(paymentAttempts.documentState, "pending"),
          and(
            eq(paymentAttempts.documentState, "failed"),
            lt(paymentAttempts.documentAttempts, MAX_AUTOMATIC_ATTEMPTS),
            sql`${paymentAttempts.documentNextRetryAt} <= now()`,
          ),
        ),
      ),
    )
    .orderBy(paymentAttempts.paidAt)
    .limit(limit);
  return rows.map((r) => r.id);
}

/**
 * Put a blocked or failed attempt back in line, for the seller's Retry
 * button. Scoped by business entity: an attempt id from the client is never
 * proof of ownership.
 */
export async function requeueAttempt(
  attemptId: string,
  businessEntityId: string,
): Promise<boolean> {
  const rows = await db
    .update(paymentAttempts)
    .set({
      documentState: "pending",
      documentNextRetryAt: null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(paymentAttempts.id, attemptId),
        eq(paymentAttempts.businessEntityId, businessEntityId),
        eq(paymentAttempts.status, "paid"),
        inArray(paymentAttempts.documentState, ["blocked", "failed"]),
      ),
    )
    .returning({ id: paymentAttempts.id });
  return rows.length > 0;
}

/**
 * Expire checkouts the client walked away from.
 *
 * The provider's link died long ago and no callback came. Marked `expired` so
 * the seller's activity list stops showing them as in progress. Not terminal
 * for settlement: a callback that does arrive late still settles the attempt.
 */
export async function expireAbandonedCheckouts(): Promise<number> {
  const rows = await db
    .update(paymentAttempts)
    .set({ status: "expired", updatedAt: new Date() })
    .where(
      and(
        inArray(paymentAttempts.status, ["created", "redirected"]),
        sql`coalesce(${paymentAttempts.checkoutExpiresAt}, ${paymentAttempts.createdAt} + interval '10 minutes') < now() - interval '1 hour'`,
      ),
    )
    .returning({ id: paymentAttempts.id });
  return rows.length;
}

import "server-only";

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { AuthInfo } from "@modelcontextprotocol/server";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { customers, outboundInvoices } from "@/db/schema";
import type { Scope } from "@/lib/api/scopes";
import { mcp } from "@/lib/mcp/handler";
import type { Capability } from "@/lib/team/capabilities";

/**
 * What the in-app help agent may do on the user's behalf.
 *
 * The agent runs in TalkToPC's cloud, so it never holds a credential. It asks
 * the user's own browser, which calls `/api/help/action` with the session
 * cookie; that route runs the same MCP tools as `/api/mcp`, but only these,
 * each with only the scopes listed here.
 *
 *  - `read`   runs immediately.
 *  - `change` needs the user's click first: `prepare` returns a short-lived
 *             signed ticket plus a summary, the app shows a dialog, and only
 *             a click sends the ticket back to `run`. The agent controls the
 *             tool and arguments, never the click.
 *  - `final`  is a `change` that cannot be undone (issued documents are
 *             locked and legally binding), so the dialog says so.
 *
 * `caps` are the team capabilities a member acting-as the owner must hold —
 * the same gates the UI's server actions apply. The session's user id is the
 * owner's while acting-as, so without this check a member with view-only
 * access could issue documents through the agent. Every listed cap is
 * required; owners and admins hold all of them.
 */
export type ActionKind = "read" | "change" | "final";

interface ActionDef {
  kind: ActionKind;
  scopes: readonly Scope[];
  caps: readonly Capability[];
  he: string;
  en: string;
}

const R = "read" as const;
const C = "change" as const;
const F = "final" as const;

export const HELP_ACTIONS: Record<string, ActionDef> = {
  get_business_status: { kind: R, scopes: ["invoices:read"], caps: ["view_reports", "view_invoices"], he: "סטטוס העסק", en: "Business status" },
  get_expense_summary: { kind: R, scopes: ["invoices:read"], caps: ["view_reports", "view_invoices"], he: "סיכום הוצאות", en: "Expense summary" },
  get_spend_by_vendor: { kind: R, scopes: ["invoices:read"], caps: ["view_reports", "view_invoices"], he: "הוצאות לפי ספק", en: "Spend by vendor" },
  get_income_summary: { kind: R, scopes: ["invoices:read"], caps: ["view_reports", "view_outbound"], he: "סיכום הכנסות", en: "Income summary" },
  get_profit_summary: { kind: R, scopes: ["invoices:read"], caps: ["view_reports", "view_invoices", "view_outbound"], he: "סיכום רווח", en: "Profit summary" },
  get_spend_insights: { kind: R, scopes: ["invoices:read"], caps: ["view_reports", "view_invoices"], he: "תובנות הוצאות", en: "Spend insights" },
  list_inbound_invoices: { kind: R, scopes: ["invoices:read"], caps: ["view_invoices"], he: "רשימת חשבוניות ספק", en: "List supplier invoices" },
  list_vendors: { kind: R, scopes: ["vendors:read"], caps: ["view_vendors"], he: "רשימת ספקים", en: "List vendors" },
  list_customers: { kind: R, scopes: ["customers:read"], caps: ["view_customers"], he: "רשימת לקוחות", en: "List customers" },
  get_customer: { kind: R, scopes: ["customers:read"], caps: ["view_customers"], he: "פרטי לקוח", en: "Customer details" },
  list_invoice_templates: { kind: R, scopes: ["templates:read"], caps: ["view_outbound"], he: "תבניות מסמך", en: "Document templates" },
  list_outbound_invoices: { kind: R, scopes: ["outbound:read"], caps: ["view_outbound"], he: "רשימת מסמכים שהוצאו", en: "List sales documents" },
  get_outbound_invoice: { kind: R, scopes: ["outbound:read"], caps: ["view_outbound"], he: "פרטי מסמך", en: "Document details" },
  get_outbound_invoice_pdf_url: { kind: R, scopes: ["outbound:read"], caps: ["view_outbound"], he: "קישור ל-PDF", en: "PDF link" },
  get_business_entity: { kind: R, scopes: ["me:read"], caps: ["manage_settings"], he: "פרטי העסק", en: "Business details" },

  create_customer: { kind: C, scopes: ["customers:write"], caps: ["manage_customers"], he: "יצירת לקוח", en: "Create customer" },
  update_customer: { kind: C, scopes: ["customers:write"], caps: ["manage_customers"], he: "עדכון לקוח", en: "Update customer" },
  create_outbound_invoice_draft: { kind: C, scopes: ["outbound:write"], caps: ["manage_outbound"], he: "יצירת טיוטת מסמך", en: "Create document draft" },
  update_outbound_invoice_draft: { kind: C, scopes: ["outbound:write"], caps: ["manage_outbound"], he: "עדכון טיוטה", en: "Update draft" },
  delete_outbound_invoice_draft: { kind: C, scopes: ["outbound:write"], caps: ["manage_outbound"], he: "מחיקת טיוטה", en: "Delete draft" },

  issue_outbound_invoice: { kind: F, scopes: ["outbound:issue"], caps: ["manage_outbound"], he: "הפקת מסמך", en: "Issue document" },
  send_outbound_invoice: { kind: F, scopes: ["outbound:issue"], caps: ["manage_outbound"], he: "שליחת מסמך ללקוח במייל", en: "Email document to customer" },
  // paid → voided is the only move left after this, so it is not undoable.
  mark_outbound_invoice_paid: { kind: F, scopes: ["outbound:issue"], caps: ["manage_outbound"], he: "סימון מסמך כשולם", en: "Mark document paid" },
  void_outbound_invoice: { kind: F, scopes: ["outbound:issue"], caps: ["manage_outbound"], he: "ביטול מסמך", en: "Void document" },
  issue_outbound_credit_note: { kind: F, scopes: ["outbound:issue"], caps: ["manage_outbound"], he: "הפקת חשבונית זיכוי", en: "Issue credit note" },
};

/** Tools whose `id` argument is an outbound document / a customer. */
const DOCUMENT_ID_TOOLS = new Set([
  "update_outbound_invoice_draft",
  "delete_outbound_invoice_draft",
  "issue_outbound_invoice",
  "send_outbound_invoice",
  "mark_outbound_invoice_paid",
  "void_outbound_invoice",
  "issue_outbound_credit_note",
]);
const CUSTOMER_ID_TOOLS = new Set(["update_customer"]);

export function isHelpAction(name: unknown): name is string {
  return (
    typeof name === "string" &&
    Object.prototype.hasOwnProperty.call(HELP_ACTIONS, name)
  );
}

// ── tickets ────────────────────────────────────────────────────────────────

const TICKET_TTL_MS = 2 * 60 * 1000;
/**
 * Used ticket ids. In memory, so "single use" holds per process: fine for the
 * single app container today, and a restart only reopens tickets that expire
 * within two minutes anyway. Move this to the database before scaling out.
 */
const usedTickets = new Map<string, number>();

function secret(): string {
  const s = process.env.AUTH_SECRET;
  if (!s) throw new Error("AUTH_SECRET is not set");
  return s;
}

function sign(body: string): string {
  return createHmac("sha256", secret())
    .update(`help-action-v1\n${body}`)
    .digest("base64url");
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    return `{${Object.keys(o)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/**
 * A ticket binds one account, the team member acting in it (the owner's own
 * id when no one is acting-as), one tool and exact arguments for two minutes.
 */
export function issueTicket(
  userId: string,
  tool: string,
  args: unknown,
  actorId: string = userId,
): string {
  const payload = Buffer.from(
    JSON.stringify({
      u: userId,
      x: actorId,
      t: tool,
      a: stable(args),
      e: Date.now() + TICKET_TTL_MS,
      j: randomBytes(12).toString("base64url"),
    }),
  ).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function redeemTicket(
  ticket: string,
  userId: string,
  tool: string,
  args: unknown,
  actorId: string = userId,
): boolean {
  const [payload, sig] = ticket.split(".");
  if (!payload || !sig) return false;
  const expected = sign(payload);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  let body: { u?: unknown; x?: unknown; t?: unknown; a?: unknown; e?: unknown; j?: unknown };
  try {
    body = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return false;
  }
  if (typeof body.e !== "number" || body.e <= Date.now()) return false;
  if (body.u !== userId || body.x !== actorId || body.t !== tool || body.a !== stable(args)) return false;
  if (typeof body.j !== "string") return false;

  const now = Date.now();
  for (const [k, exp] of usedTickets) if (exp <= now) usedTickets.delete(k);
  if (usedTickets.has(body.j)) return false;
  usedTickets.set(body.j, body.e);
  return true;
}

// ── argument shape, from the MCP server's own input schemas ───────────────

type JsonSchema = {
  type?: string | string[];
  properties?: Record<string, JsonSchema>;
  items?: JsonSchema;
  anyOf?: JsonSchema[];
  oneOf?: JsonSchema[];
  additionalProperties?: unknown;
};

let schemasPromise: Promise<Map<string, JsonSchema>> | null = null;

/** Input schemas of every MCP tool, read once per process via `tools/list`. */
async function toolSchemas(): Promise<Map<string, JsonSchema>> {
  schemasPromise ??= (async () => {
    const res = await mcp.fetch(
      new Request("http://localhost/api/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      }),
      { authInfo: { token: "schemas", clientId: "schemas", scopes: [], extra: {} } },
    );
    const frame = lastFrame(res, await res.text());
    const tools = (JSON.parse(frame ?? "{}").result?.tools ?? []) as {
      name: string;
      inputSchema: JsonSchema;
    }[];
    return new Map(tools.map((t) => [t.name, t.inputSchema]));
  })().catch((err) => {
    schemasPromise = null;
    throw err;
  });
  return schemasPromise;
}

/**
 * The first argument path the tool's schema does not declare, or null. The
 * tool's parser would silently drop such a key, so the dialog would show a
 * line (with a label of the agent's choosing) that never runs: refuse it.
 */
function undeclaredPath(schema: JsonSchema | undefined, value: unknown, path: string): string | null {
  if (!schema) return null;
  const variants = schema.anyOf ?? schema.oneOf;
  if (variants) {
    const fit = variants.find((v) =>
      Array.isArray(value) ? v.type === "array" : value !== null && typeof value === "object" ? !!v.properties : false,
    );
    return fit ? undeclaredPath(fit, value, path) : null;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const hit = undeclaredPath(schema.items, value[i], `${path}[${i + 1}]`);
      if (hit) return hit;
    }
    return null;
  }
  if (value && typeof value === "object" && schema.properties && schema.additionalProperties !== true) {
    for (const [k, item] of Object.entries(value as Record<string, unknown>)) {
      const sub = schema.properties[k];
      const p = path ? `${path}.${k}` : k;
      if (!sub) return p;
      const hit = undeclaredPath(sub, item, p);
      if (hit) return hit;
    }
  }
  return null;
}

// ── summary shown in the confirmation dialog ──────────────────────────────

export interface ActionSummary {
  title: string;
  kind: ActionKind;
  lines: { key: string; value: string }[];
  /** Shown above the lines, in red. */
  warnings: string[];
}

/** Arguments larger than this are refused rather than shown in part. */
export const MAX_ARGS_CHARS = 16_000;
const MAX_SUMMARY_LINES = 80;

const KEY_LABELS: Record<string, { he: string; en: string }> = {
  to: { he: "נמען", en: "To" },
  subject: { he: "נושא", en: "Subject" },
  body: { he: "תוכן ההודעה", en: "Message" },
  amount: { he: "סכום", en: "Amount" },
  reason: { he: "סיבה", en: "Reason" },
  name: { he: "שם", en: "Name" },
  email: { he: "אימייל", en: "Email" },
  phone: { he: "טלפון", en: "Phone" },
  address: { he: "כתובת", en: "Address" },
  tax_id: { he: "מספר עוסק / ח.פ.", en: "Tax ID" },
  notes: { he: "הערות", en: "Notes" },
  document_type: { he: "סוג מסמך", en: "Document type" },
  customer_id: { he: "לקוח", en: "Customer" },
  template_id: { he: "תבנית", en: "Template" },
  invoice_date: { he: "תאריך ערך / תשלום", en: "Value / payment date" },
  due_date: { he: "תאריך לתשלום", en: "Due date" },
  items: { he: "שורה", en: "Line" },
  lines: { he: "שורה", en: "Line" },
  payments: { he: "תשלום", en: "Payment" },
  description: { he: "תיאור", en: "Description" },
  quantity: { he: "כמות", en: "Quantity" },
  unit_price: { he: "מחיר ליחידה", en: "Unit price" },
  subtotal: { he: "סכום לפני מע״מ", en: "Subtotal" },
  vat_rate: { he: "שיעור מע״מ", en: "VAT rate" },
  vat_amount: { he: "מע״מ", en: "VAT" },
  total: { he: "סה״כ", en: "Total" },
  currency: { he: "מטבע", en: "Currency" },
  confirm_zero_vat: { he: "אישור מסמך ללא מע״מ", en: "Confirm 0% VAT" },
  force: { he: "שליחה בכל זאת", en: "Send anyway" },
  queue_for_clear: { he: "המתנה למספר הקצאה", en: "Wait for allocation number" },
  id: { he: "מזהה", en: "ID" },
};

const DOC_TYPE_LABELS: Record<string, { he: string; en: string }> = {
  TAX_INVOICE: { he: "חשבונית מס", en: "Tax invoice" },
  TAX_INVOICE_RECEIPT: { he: "חשבונית מס קבלה", en: "Tax invoice-receipt" },
  RECEIPT: { he: "קבלה", en: "Receipt" },
  CREDIT_INVOICE: { he: "חשבונית זיכוי", en: "Credit invoice" },
  PROFORMA: { he: "חשבון עסקה", en: "Proforma" },
  DELIVERY_NOTE: { he: "תעודת משלוח", en: "Delivery note" },
};

const CONTEXT_LABELS = {
  he: {
    document: "מסמך",
    customer: "לקוח",
    total: "סה״כ",
    currentCustomer: "לקוח נוכחי",
    currentTotal: "סה״כ נוכחי",
    newCustomer: "לקוח חדש",
    recipient: "אימייל הלקוח",
    draft: "טיוטה",
    cleared: "(יימחק)",
    otherRecipient: "שימו לב: הנמען אינו האימייל של הלקוח במסמך.",
  },
  en: {
    document: "Document",
    customer: "Customer",
    total: "Total",
    currentCustomer: "Current customer",
    currentTotal: "Current total",
    newCustomer: "New customer",
    recipient: "Customer email",
    draft: "draft",
    cleared: "(cleared)",
    otherRecipient: "Note: the recipient is not the customer email on this document.",
  },
} as const;

/**
 * Top-level fields shown first, in this order, whatever order the agent sent
 * them in: who receives it and how much, before any free text. Long free
 * text goes last so it cannot push these below the fold.
 */
const FIRST_KEYS = [
  "to", "amount", "document_type", "total", "subtotal", "vat_rate", "vat_amount",
  "currency", "invoice_date", "due_date", "confirm_zero_vat", "force", "queue_for_clear",
  "name", "email", "tax_id", "phone",
];
const LAST_KEYS = ["subject", "body", "reason", "notes", "address"];

function orderedEntries(o: Record<string, unknown>): [string, unknown][] {
  const rank = (k: string) => {
    const f = FIRST_KEYS.indexOf(k);
    if (f >= 0) return f;
    const l = LAST_KEYS.indexOf(k);
    return l >= 0 ? 1000 + l : 500;
  };
  return Object.entries(o).sort(([a], [b]) => rank(a) - rank(b));
}

function labelFor(path: string, locale: "he" | "en"): string {
  // "items[2].unit_price" → "שורה 2 · מחיר ליחידה"
  return path
    .split(".")
    .map((seg) => {
      const m = /^([^[]+)(?:\[(\d+)\])?$/.exec(seg);
      if (!m) return seg;
      const label = KEY_LABELS[m[1]]?.[locale] ?? m[1];
      return m[2] ? `${label} ${m[2]}` : label;
    })
    .join(" · ");
}

function valueFor(key: string, v: unknown, locale: "he" | "en"): string {
  if (typeof v === "boolean") return locale === "he" ? (v ? "כן" : "לא") : v ? "Yes" : "No";
  if (key === "document_type" && typeof v === "string") return DOC_TYPE_LABELS[v]?.[locale] ?? v;
  return String(v);
}

export type SummaryResult =
  | { ok: true; summary: ActionSummary }
  | { ok: false; error: "too_large" | "not_found" }
  | { ok: false; error: "unknown_field"; field: string };

/**
 * Everything the ticket signs is shown: a call too large to show in full is
 * refused, never cut. For a tool that acts on an existing document or
 * customer, the dialog names it (number, customer, total) instead of
 * showing only its UUID, and an id that is not the user's is refused here.
 */
export async function summarize(
  userId: string,
  tool: string,
  args: Record<string, unknown>,
  locale: "he" | "en",
): Promise<SummaryResult> {
  const def = HELP_ACTIONS[tool];
  if (JSON.stringify(args).length > MAX_ARGS_CHARS) return { ok: false, error: "too_large" };
  const field = undeclaredPath((await toolSchemas()).get(tool), args, "");
  if (field) return { ok: false, error: "unknown_field", field };
  const updating = tool.startsWith("update_");

  const lines: { key: string; value: string }[] = [];
  const warnings: string[] = [];
  const L = CONTEXT_LABELS[locale];
  const id = typeof args.id === "string" ? args.id : null;
  const uuid = (v: unknown): v is string =>
    typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

  if (DOCUMENT_ID_TOOLS.has(tool)) {
    if (!uuid(id)) return { ok: false, error: "not_found" };
    const [doc] = await db
      .select({
        documentType: outboundInvoices.documentType,
        formattedNumber: outboundInvoices.formattedNumber,
        total: outboundInvoices.total,
        currency: outboundInvoices.currency,
        customerEmail: outboundInvoices.customerEmail,
        customerName: customers.name,
      })
      .from(outboundInvoices)
      .leftJoin(customers, eq(customers.id, outboundInvoices.customerId))
      .where(
        and(
          eq(outboundInvoices.id, id),
          eq(outboundInvoices.userId, userId),
          isNull(outboundInvoices.deletedAt),
        ),
      )
      .limit(1);
    if (!doc) return { ok: false, error: "not_found" };
    const type = DOC_TYPE_LABELS[doc.documentType]?.[locale] ?? doc.documentType;
    lines.push({ key: L.document, value: `${type} ${doc.formattedNumber ?? `(${L.draft})`}` });
    if (doc.customerName) {
      lines.push({ key: updating ? L.currentCustomer : L.customer, value: doc.customerName });
    }
    lines.push({
      key: updating ? L.currentTotal : L.total,
      value: `${doc.total} ${doc.currency ?? "ILS"}`,
    });
    if (tool === "send_outbound_invoice") {
      if (doc.customerEmail) lines.push({ key: L.recipient, value: doc.customerEmail });
      const to = typeof args.to === "string" ? args.to.trim().toLowerCase() : "";
      if (to && to !== (doc.customerEmail ?? "").trim().toLowerCase()) {
        warnings.push(L.otherRecipient);
      }
    }
  } else if (CUSTOMER_ID_TOOLS.has(tool)) {
    if (!uuid(id)) return { ok: false, error: "not_found" };
    const [c] = await db
      .select({ name: customers.name })
      .from(customers)
      .where(and(eq(customers.id, id), eq(customers.userId, userId)))
      .limit(1);
    if (!c) return { ok: false, error: "not_found" };
    lines.push({ key: L.currentCustomer, value: c.name });
  }

  const customerKey = updating ? L.newCustomer : L.customer;
  if (args.customer_id === null || args.customer_id === "") {
    lines.push({ key: customerKey, value: L.cleared });
  } else if (uuid(args.customer_id)) {
    const [c] = await db
      .select({ name: customers.name })
      .from(customers)
      .where(and(eq(customers.id, args.customer_id), eq(customers.userId, userId)))
      .limit(1);
    if (!c) return { ok: false, error: "not_found" };
    lines.push({ key: customerKey, value: c.name });
  }

  const named = DOCUMENT_ID_TOOLS.has(tool) || CUSTOMER_ID_TOOLS.has(tool);
  let tooMany = false;
  const walk = (path: string, leaf: string, v: unknown) => {
    if (tooMany) return;
    if (v === undefined) return;
    if (Array.isArray(v)) {
      v.forEach((item, i) => walk(`${path}[${i + 1}]`, leaf, item));
    } else if (v !== null && typeof v === "object") {
      for (const [k, item] of orderedEntries(v as Record<string, unknown>)) {
        // The id and customer were resolved to names above.
        if (!path && (k === "customer_id" || (k === "id" && named))) continue;
        walk(path ? `${path}.${k}` : k, k, item);
      }
    } else {
      if (lines.length >= MAX_SUMMARY_LINES) {
        tooMany = true;
        return;
      }
      // null / "" clear a field on update tools: say so rather than hide it.
      const value = v === null || v === "" ? L.cleared : valueFor(leaf, v, locale);
      lines.push({ key: labelFor(path, locale), value });
    }
  };
  walk("", "", args);
  if (tooMany) return { ok: false, error: "too_large" };

  return {
    ok: true,
    summary: { title: locale === "he" ? def.he : def.en, kind: def.kind, lines, warnings },
  };
}

// ── run a tool through the shared MCP handler ─────────────────────────────

function authFor(userId: string, tool: string, userAgent: string | null): AuthInfo {
  const def = HELP_ACTIONS[tool];
  return {
    token: "help-session",
    clientId: "involoops-help-agent",
    scopes: [...def.scopes],
    extra: {
      involoops: {
        userId,
        userEmail: "",
        userName: null,
        apiKeyId: "help-session",
        apiKeyName: "Help agent (session)",
        apiKeyMode: "live",
        apiKeyPublicId: "help-session",
        // The browser the user talked to the agent in, for usage analytics.
        userAgent,
      },
    },
  };
}

const MAX_RESULT_CHARS = 20_000;

/** The JSON-RPC message in an MCP response (plain JSON or the last SSE frame). */
function lastFrame(res: Response, raw: string): string | undefined {
  if (!(res.headers.get("content-type") ?? "").includes("event-stream")) return raw;
  return raw
    .split("\n")
    .filter((l) => l.startsWith("data:"))
    .map((l) => l.slice(5).trim())
    .pop();
}

export async function runHelpAction(
  userId: string,
  tool: string,
  args: Record<string, unknown>,
  origin: string,
  userAgent: string | null = null,
): Promise<{ ok: boolean; text: string }> {
  const req = new Request(`${origin}/api/mcp`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: tool, arguments: args },
    }),
  });
  const res = await mcp.fetch(req, { authInfo: authFor(userId, tool, userAgent) });
  const raw = await res.text();

  const frame = lastFrame(res, raw);
  if (!frame) return { ok: false, text: `empty response (${res.status})` };

  let msg: {
    result?: { isError?: boolean; content?: { type: string; text?: string }[] };
    error?: { message?: string };
  };
  try {
    msg = JSON.parse(frame);
  } catch {
    return { ok: false, text: `unreadable response (${res.status})` };
  }
  if (msg.error) return { ok: false, text: msg.error.message ?? "error" };
  const text = (msg.result?.content ?? [])
    .map((c) => (c.type === "text" ? (c.text ?? "") : ""))
    .join("\n")
    .slice(0, MAX_RESULT_CHARS);
  return { ok: !msg.result?.isError, text };
}

"use server";

import { db } from "@/db";
import { invoiceTemplates } from "@/db/schema";
import { auth } from "@/auth";
import { eq, and } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { isStorableLogoUrl } from "@/lib/templates/logo";
import type { TemplateDesignId } from "@/types/template";
import {
  isDocumentFontId,
  type DocumentFontId,
} from "@/lib/templates/document-fonts";

async function requireUserId(): Promise<string> {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Unauthorized");
  return session.user.id;
}

export async function getTemplates() {
  const userId = await requireUserId();
  return db
    .select()
    .from(invoiceTemplates)
    .where(eq(invoiceTemplates.userId, userId))
    .orderBy(invoiceTemplates.createdAt);
}

export async function getDefaultTemplate() {
  const userId = await requireUserId();
  const row = await db.query.invoiceTemplates.findFirst({
    where: and(
      eq(invoiceTemplates.userId, userId),
      eq(invoiceTemplates.isDefault, true)
    ),
  });
  return row ?? null;
}

export async function getTemplateById(id: string) {
  const userId = await requireUserId();
  const row = await db.query.invoiceTemplates.findFirst({
    where: and(
      eq(invoiceTemplates.id, id),
      eq(invoiceTemplates.userId, userId)
    ),
  });
  return row ?? null;
}

/**
 * Writable template fields. Issuer identity (name, address, tax ID) is
 * deliberately absent: it lives on `business_entities` and is resolved
 * at render time by `buildTemplateConfig`. The matching columns on
 * `invoice_templates` are legacy and are dropped in a later release.
 *
 * `businessPhone` / `businessEmail` are *overrides* — blank means
 * "inherit the business entity's value".
 */
export type TemplateInput = {
  name?: string;
  designId?: TemplateDesignId;
  fontId?: DocumentFontId;
  accentColor?: string;
  logoUrl?: string | null;
  businessPhone?: string;
  businessEmail?: string;
  businessWebsite?: string;
  showVatBreakdown?: boolean;
  showBankDetails?: boolean;
  bankAccountHolder?: string;
  bankName?: string;
  bankBranch?: string;
  bankAccountNumber?: string;
  bankIban?: string;
  bankSwift?: string;
  bankTransferNote?: string;
  defaultCurrency?: string;
  defaultLanguage?: string;
  isDefault?: boolean;
};

/**
 * The columns a caller may set. `TemplateInput` is only a compile-time type:
 * a server action receives whatever object the client posts, so spreading it
 * into `.set()` would let a caller write `userId` (moving the template, bank
 * details included, into another account) or any other column.
 */
const TEMPLATE_INPUT_KEYS = [
  "name",
  "designId",
  "fontId",
  "accentColor",
  "logoUrl",
  "businessPhone",
  "businessEmail",
  "businessWebsite",
  "showVatBreakdown",
  "showBankDetails",
  "bankAccountHolder",
  "bankName",
  "bankBranch",
  "bankAccountNumber",
  "bankIban",
  "bankSwift",
  "bankTransferNote",
  "defaultCurrency",
  "defaultLanguage",
  "isDefault",
] as const satisfies readonly (keyof TemplateInput)[];

function pickTemplateInput(raw: TemplateInput): TemplateInput {
  const out: Record<string, unknown> = {};
  if (!raw || typeof raw !== "object") return out as TemplateInput;
  for (const key of TEMPLATE_INPUT_KEYS) {
    if (Object.prototype.hasOwnProperty.call(raw, key)) out[key] = raw[key];
  }
  return out as TemplateInput;
}

export async function upsertTemplate(rawData: TemplateInput, id?: string) {
  const userId = await requireUserId();
  const data = pickTemplateInput(rawData);

  if (!isStorableLogoUrl(data.logoUrl, userId)) {
    throw new Error("Logo must be an uploaded image or an http(s) URL.");
  }

  // The renderer interpolates the accent into `style` attributes, so the
  // column is validated as hex on the way in. Refusing here rather than
  // coercing silently: a colour the user typed and
  // that then renders as something else is worse than an error. The
  // renderers coerce as well — rows predate this check.
  if (
    data.accentColor !== undefined &&
    !/^#[0-9a-fA-F]{6}$/.test(data.accentColor.trim())
  ) {
    throw new Error(
      `Accent colour must be a hex value such as #6366f1 (got ${data.accentColor}).`,
    );
  }

  if (data.fontId !== undefined && !isDocumentFontId(data.fontId)) {
    throw new Error(`Unknown font: ${String(data.fontId)}`);
  }

  if (id) {
    const [row] = await db
      .update(invoiceTemplates)
      .set({ ...data, updatedAt: new Date() })
      .where(
        and(eq(invoiceTemplates.id, id), eq(invoiceTemplates.userId, userId))
      )
      .returning();
    revalidatePath("/settings");
    revalidatePath("/outbound");
    revalidatePath("/creator/template");
    return row;
  }

  if (data.isDefault !== false) {
    await db
      .update(invoiceTemplates)
      .set({ isDefault: false })
      .where(eq(invoiceTemplates.userId, userId));
  }

  const [row] = await db
    .insert(invoiceTemplates)
    .values({
      ...data,
      userId,
      isDefault: data.isDefault ?? true,
    })
    .returning();
  revalidatePath("/settings");
  revalidatePath("/outbound");
  revalidatePath("/creator/template");
  return row;
}

export async function deleteTemplate(id: string) {
  const userId = await requireUserId();
  await db
    .delete(invoiceTemplates)
    .where(
      and(eq(invoiceTemplates.id, id), eq(invoiceTemplates.userId, userId))
    );
  revalidatePath("/settings");
}

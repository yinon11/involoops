/**
 * The typefaces a tenant can print their documents in.
 *
 * Client-safe: the template editor's dropdown and the on-screen preview
 * read this list, and the PDF pipeline reads it through
 * `@/lib/pdf/fonts/embed` (which owns the files on disk).
 *
 * Every font here is open-licensed (SIL OFL, licence beside each file in
 * `src/lib/pdf/fonts/`), covers Hebrew, Latin, digits and ₪, and is
 * embedded into the PDF from disk. That is the whole admission test.
 *
 * Why not Tahoma, Arial or David themselves, which is what people ask
 * for: they are Microsoft / Monotype fonts. The production container has
 * none of them, and their licences do not let us ship the files. The
 * list carries the closest open equivalents instead: Arimo is metrically
 * compatible with Arial and the closest in look to the "Windows" fonts
 * (Arial, Tahoma), David Libre is a revival of David, and Noto Sans Hebrew
 * is a plain, neutral sans.
 *
 * Stored in `invoice_templates.font_id` (TEXT). `coerceFontId` maps
 * nullish or unknown values to the default so older rows keep printing
 * exactly as before.
 *
 * Adding a font: drop the `.ttf` and its licence into `src/lib/pdf/fonts/`,
 * add the id here, its file(s) in `embed.ts`, and a `localFont` entry in
 * `preview-fonts.ts`.
 */

export const DOCUMENT_FONT_IDS = [
  "heebo",
  "arimo",
  "noto-sans-hebrew",
  "assistant",
  "rubik",
  "frank-ruhl-libre",
  "david-libre",
] as const;

export type DocumentFontId = (typeof DOCUMENT_FONT_IDS)[number];

/**
 * Heebo has printed every document so far. Keeping it as the default is
 * what makes this feature a no-op for every existing tenant.
 */
export const DEFAULT_DOCUMENT_FONT_ID: DocumentFontId = "heebo";

export interface DocumentFontInfo {
  /** The CSS family name the PDF's `@font-face` declares. */
  family: string;
  /** Generic fallback if the embedded file cannot be read. */
  generic: "sans-serif" | "serif";
  en: string;
  he: string;
}

export const DOCUMENT_FONTS: Record<DocumentFontId, DocumentFontInfo> = {
  heebo: {
    family: "Heebo",
    generic: "sans-serif",
    en: "Heebo (default)",
    he: "Heebo (ברירת מחדל)",
  },
  arimo: {
    family: "Arimo",
    generic: "sans-serif",
    en: "Arimo (like Arial)",
    he: "Arimo (כמו Arial)",
  },
  "noto-sans-hebrew": {
    family: "Noto Sans Hebrew",
    generic: "sans-serif",
    en: "Noto Sans Hebrew",
    he: "Noto Sans Hebrew",
  },
  assistant: {
    family: "Assistant",
    generic: "sans-serif",
    en: "Assistant",
    he: "Assistant",
  },
  rubik: {
    family: "Rubik",
    generic: "sans-serif",
    en: "Rubik",
    he: "Rubik",
  },
  "frank-ruhl-libre": {
    family: "Frank Ruhl Libre",
    generic: "serif",
    en: "Frank Ruhl Libre (serif)",
    he: "Frank Ruhl Libre (עם תגים)",
  },
  "david-libre": {
    family: "David Libre",
    generic: "serif",
    en: "David Libre (like David)",
    he: "David Libre (כמו David)",
  },
};

export function isDocumentFontId(value: unknown): value is DocumentFontId {
  return (
    typeof value === "string" &&
    (DOCUMENT_FONT_IDS as readonly string[]).includes(value)
  );
}

export function coerceFontId(value: unknown): DocumentFontId {
  return isDocumentFontId(value) ? value : DEFAULT_DOCUMENT_FONT_ID;
}

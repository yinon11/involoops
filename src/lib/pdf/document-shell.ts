import { pdfMarginCss } from "@/lib/pdf/page-box";
import { documentFontFaceCss } from "@/lib/pdf/fonts/embed";
import {
  DEFAULT_DOCUMENT_FONT_ID,
  DOCUMENT_FONTS,
  type DocumentFontId,
} from "@/lib/templates/document-fonts";
import { esc } from "@/lib/pdf/html-escape";

/**
 * The HTML wrapper every printed document shares: doctype, direction,
 * the embedded Hebrew font, the base reset, and the A4 `@page` box.
 *
 * Extracted from `render-invoice-html.ts` so a second renderer can reuse it
 * instead of copying it. The invoice path already maintains two parallel
 * sets of renderers (HTML for the PDF, React for the on-screen preview)
 * and the comments in those files record that they have drifted; a third
 * copy of the shell was not worth adding.
 *
 * Only what is genuinely common lives here. Anything document-specific —
 * the invoice's `#invoice-sheet` / `#invoice-signature` rules, whose
 * heights depend on whether the document is signed — is passed in through
 * `styles`, so each document keeps its own CSS verbatim.
 */

export type DocumentLang = "he" | "en";

export interface DocumentShellOptions {
  lang: DocumentLang;
  /** The template's chosen typeface. Defaults to Heebo. */
  fontId?: DocumentFontId;
  /** Document-specific CSS, inserted after the shared rules. */
  styles?: string;
  /** Markup placed directly inside `<body>`. */
  body: string;
}

export function documentDir(lang: DocumentLang): "rtl" | "ltr" {
  return lang === "he" ? "rtl" : "ltr";
}

/**
 * The body font stack.
 *
 * Default (Heebo): Hebrew documents put Heebo first; Latin ones fall
 * through to the system stack, exactly as before fonts were selectable.
 *
 * Any other font is a deliberate choice by the tenant, so it applies to
 * both languages. A serif choice falls back to serif, not to system-ui.
 */
export function documentFontFamily(
  lang: DocumentLang,
  fontId: DocumentFontId = DEFAULT_DOCUMENT_FONT_ID,
): string {
  if (fontId === DEFAULT_DOCUMENT_FONT_ID) {
    return `${lang === "he" ? "'Heebo', " : ""}system-ui, -apple-system, sans-serif`;
  }
  const { family, generic } = DOCUMENT_FONTS[fontId];
  return generic === "serif"
    ? `'${family}', serif`
    : `'${family}', system-ui, -apple-system, sans-serif`;
}

export function renderDocumentShell(options: DocumentShellOptions): string {
  const { lang, body } = options;
  const fontId = options.fontId ?? DEFAULT_DOCUMENT_FONT_ID;
  const dir = documentDir(lang);

  return `<!DOCTYPE html>
<html lang="${lang}" dir="${dir}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <style>${documentFontFaceCss(fontId)}
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: ${documentFontFamily(lang, fontId)};
      color: #1f2937;
      font-size: 14px;
      line-height: 1.5;
      position: relative;
    }${options.styles ?? ""}
    table { border-collapse: collapse; }
    tr { break-inside: avoid; page-break-inside: avoid; }
    @page {
      size: A4;
      margin: ${pdfMarginCss("top")} ${pdfMarginCss("right")} ${pdfMarginCss("bottom")} ${pdfMarginCss("left")};
    }
  </style>
</head>
<body>${body}</body>
</html>`;
}

/**
 * Diagonal overlay stamped across a document that must not be mistaken
 * for a final one — DRAFT on an unissued document, CANCELLED on a voided
 * one.
 */
export function renderWatermark(text: string): string {
  const fontSize = text.length > 6 ? 120 : 180;
  const letterSpacing = text.length > 6 ? 12 : 24;
  return `
    <div aria-hidden="true" style="
      position:fixed;
      inset:0;
      display:flex;
      align-items:center;
      justify-content:center;
      pointer-events:none;
      z-index:9999;
    ">
      <span style="
        transform:rotate(-30deg);
        font-size:${fontSize}px;
        font-weight:900;
        color:rgba(239,68,68,0.15);
        letter-spacing:${letterSpacing}px;
        white-space:nowrap;
      ">${esc(text)}</span>
    </div>
  `;
}

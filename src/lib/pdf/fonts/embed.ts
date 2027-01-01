import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DOCUMENT_FONTS,
  type DocumentFontId,
} from "@/lib/templates/document-fonts";

/**
 * The document font (Heebo unless the template picks another), embedded
 * into the PDF's HTML as a base64 `data:` URI.
 *
 * Why not a `<link>` to Google Fonts, which is what this used to be:
 * the PDF pipeline waits for the network to go idle
 * (`page.waitForNetworkIdle()`), so every invoice blocked on a third-party request.
 * A slow CDN made the user wait; a failed one fell back silently, and the
 * container installs only `fonts-noto fonts-noto-cjk fonts-freefont-ttf`
 * (see Dockerfile) — no Heebo — so the document would print in the wrong
 * typeface with no error anywhere.
 *
 * That exact failure already happened once in this repo, on the OG image
 * card: "their URLs are versioned, and the one this card used to fetch
 * started returning 404" (src/app/[locale]/opengraph-image.tsx). It was
 * fixed there by reading the font from disk. This is the same fix for
 * the PDF path.
 *
 * Why a data URI rather than a relative URL: `setContent` renders the
 * page at `about:blank`, so there is no base URL for a relative path to
 * resolve against. It is the same reason `resolveTemplateLogo` is called
 * with `embedAsDataUrl: true` on every PDF path.
 *
 * Why synchronous: `renderInvoiceHtml` is sync, so the CSS has to be
 * available without awaiting. The file is read once per
 * process per font and cached below — 100–500 KB on disk each.
 */

/**
 * `process.cwd()` is the project root both in dev and in the container
 * (the Dockerfile copies the tree to /app and starts there; there is no
 * `output: "standalone"` tracing to leave this file behind). Same
 * resolution the OG image route uses.
 */
const FONT_DIR = join(process.cwd(), "src/lib/pdf/fonts");

interface FontFile {
  file: string;
  /** A single weight, or a variable font's `min max` range. */
  weight: string;
}

/**
 * The files behind each selectable font (see
 * `@/lib/templates/document-fonts`). Variable fonts declare their whole
 * weight range off one file; David Libre ships as static weights.
 */
const FONT_FILES: Record<DocumentFontId, FontFile[]> = {
  heebo: [{ file: "Heebo[wght].ttf", weight: "100 900" }],
  arimo: [{ file: "Arimo[wght].ttf", weight: "400 700" }],
  "noto-sans-hebrew": [
    { file: "NotoSansHebrew[wdth,wght].ttf", weight: "100 900" },
  ],
  assistant: [{ file: "Assistant[wght].ttf", weight: "200 800" }],
  rubik: [{ file: "Rubik[wght].ttf", weight: "300 900" }],
  "frank-ruhl-libre": [{ file: "FrankRuhlLibre[wght].ttf", weight: "300 900" }],
  "david-libre": [
    { file: "DavidLibre-Regular.ttf", weight: "400" },
    { file: "DavidLibre-Bold.ttf", weight: "700" },
  ],
};

const cachedFontFaceCss = new Map<DocumentFontId, string>();

/**
 * `@font-face` block(s) for one selectable font. Only the chosen font is
 * embedded, so a document carries one typeface, not the whole catalogue.
 * Returns `""` if a file cannot be read, so a missing file degrades to
 * the system stack rather than throwing in the middle of generating
 * someone's invoice.
 */
export function documentFontFaceCss(fontId: DocumentFontId): string {
  const cached = cachedFontFaceCss.get(fontId);
  if (cached !== undefined) return cached;

  const { family } = DOCUMENT_FONTS[fontId];
  let css = "";
  for (const { file, weight } of FONT_FILES[fontId]) {
    const path = join(FONT_DIR, file);
    try {
      const base64 = readFileSync(path).toString("base64");
      css += `
    @font-face {
      font-family: '${family}';
      font-style: normal;
      font-weight: ${weight};
      font-display: block;
      src: url(data:font/ttf;base64,${base64}) format('truetype');
    }`;
    } catch (error) {
      console.error(
        `[pdf] ${family} not readable at ${path}; the document will fall back to the system stack.`,
        error,
      );
    }
  }

  cachedFontFaceCss.set(fontId, css);
  return css;
}

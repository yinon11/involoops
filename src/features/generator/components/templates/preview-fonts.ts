import localFont from "next/font/local";

import {
  DEFAULT_DOCUMENT_FONT_ID,
  DOCUMENT_FONTS,
  coerceFontId,
  type DocumentFontId,
} from "@/lib/templates/document-fonts";

/**
 * The on-screen preview's copy of the document fonts: the same `.ttf`
 * files the PDF embeds (`src/lib/pdf/fonts/`), served through next/font
 * so the preview shows the typeface the PDF will print in.
 *
 * `preload: false` on all of them: the browser downloads a font only
 * once the preview actually uses it, so offering seven fonts does not
 * cost a page load seven fonts.
 *
 * next/font needs literal arguments at module scope, hence one call per
 * font rather than a loop over the catalogue.
 */
const heebo = localFont({
  src: "../../../../lib/pdf/fonts/Heebo[wght].ttf",
  weight: "100 900",
  preload: false,
});
const arimo = localFont({
  src: "../../../../lib/pdf/fonts/Arimo[wght].ttf",
  weight: "400 700",
  preload: false,
});
const notoSansHebrew = localFont({
  src: "../../../../lib/pdf/fonts/NotoSansHebrew[wdth,wght].ttf",
  weight: "100 900",
  preload: false,
});
const assistant = localFont({
  src: "../../../../lib/pdf/fonts/Assistant[wght].ttf",
  weight: "200 800",
  preload: false,
});
const rubik = localFont({
  src: "../../../../lib/pdf/fonts/Rubik[wght].ttf",
  weight: "300 900",
  preload: false,
});
const frankRuhlLibre = localFont({
  src: "../../../../lib/pdf/fonts/FrankRuhlLibre[wght].ttf",
  weight: "300 900",
  preload: false,
});
const davidLibre = localFont({
  src: [
    { path: "../../../../lib/pdf/fonts/DavidLibre-Regular.ttf", weight: "400" },
    { path: "../../../../lib/pdf/fonts/DavidLibre-Bold.ttf", weight: "700" },
  ],
  preload: false,
});

const PREVIEW_FONTS: Record<DocumentFontId, { style: { fontFamily: string } }> = {
  heebo,
  arimo,
  "noto-sans-hebrew": notoSansHebrew,
  assistant,
  rubik,
  "frank-ruhl-libre": frankRuhlLibre,
  "david-libre": davidLibre,
};

/**
 * The preview's counterpart of `documentFontFamily` in
 * `@/lib/pdf/document-shell`: Heebo on Hebrew documents only by default
 * (Latin ones inherit, as the PDF falls through to the system stack),
 * and any chosen font on both languages.
 */
export function previewFontFamily(
  fontId: DocumentFontId | undefined,
  lang: "he" | "en",
): string {
  const id = coerceFontId(fontId);
  if (id === DEFAULT_DOCUMENT_FONT_ID && lang !== "he") return "inherit";
  return `${PREVIEW_FONTS[id].style.fontFamily}, ${DOCUMENT_FONTS[id].generic}`;
}

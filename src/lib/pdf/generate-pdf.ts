import { createHash } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import puppeteer from "puppeteer";
import { guardPdfPage } from "@/lib/pdf/guard-page";
import type { TemplateConfig, InvoiceData } from "@/types/template";
import {
  renderInvoiceHtml,
  type PdfSignatureStamp,
  type PdfCreditNoteBanner,
} from "./render-invoice-html";
import { signPdfBuffer } from "@/lib/signing/pdf-sign";
import { isPdfSigningConfigured } from "@/lib/signing/pdf-key-store";
import {
  mmToCssPx,
  pdfContentHeightMm,
  pdfContentWidthMm,
  pdfMarginCss,
} from "@/lib/pdf/page-box";

export interface GeneratedInvoicePdf {
  buffer: Buffer;
  /** Hex-encoded SHA-256 of `buffer`. Consumed by the PDF_GENERATED audit event. */
  sha256: string;
  byteLength: number;
  /** True when a PAdES-B signature was embedded. False for drafts and when the keystore is unconfigured. */
  padesSigned: boolean;
}

export interface GenerateInvoicePdfOptions {
  isDraft?: boolean;
  isVoided?: boolean;
  signature?: PdfSignatureStamp;
  creditNote?: PdfCreditNoteBanner;
}

/**
 * Chromium drops flex `margin-top: auto` when it paginates, which
 * pulls the signature block back up under the totals. Freeze the
 * gap the screen layout already resolved. Does not change the
 * footer's own size or the page margin.
 */
function pinSignatureFooterToPageBottom() {
  const footer = document.getElementById("invoice-signature");
  const sheet = document.getElementById("invoice-sheet");
  if (!footer || !sheet) return;
  // Only lock the gap flex already created inside this page. Adding
  // more pushes a multi-page invoice's block onto a following page.
  const usedMargin = parseFloat(getComputedStyle(footer).marginTop) || 0;
  footer.style.marginTop = `${usedMargin}px`;
  sheet.style.display = "block";
  sheet.style.minHeight = "auto";
}

/**
 * Reset the signature footer to a given size before a trial render:
 * `""` full size, `"1"` / `"2"` the compact steps styled in
 * `render-invoice-html.ts` (`data-compact`), `"hidden"` no footer at all
 * (only used to count the pages the content needs by itself).
 * `zoom` shrinks the whole document (CSS zoom: Chromium's own PDF `scale`
 * option misplaces right-to-left pages), and `sheetMinHeight` is the
 * one-page box under that zoom ("" for the stylesheet's own at 100%). Undoes `pinSignatureFooterToPageBottom`,
 * which must run again afterwards.
 */
function setSignatureFooterSize(
  size: string,
  zoom: number,
  sheetMinHeight: string,
) {
  const footer = document.getElementById("invoice-signature");
  const sheet = document.getElementById("invoice-sheet");
  if (!footer || !sheet) return;
  document.documentElement.style.zoom = zoom === 1 ? "" : String(zoom);
  sheet.style.display = "";
  sheet.style.minHeight = sheetMinHeight;
  footer.style.marginTop = "";
  footer.style.display = size === "hidden" ? "none" : "";
  if (size === "1" || size === "2") footer.dataset.compact = size;
  else delete footer.dataset.compact;
}

/**
 * Tries, in order, for a signature footer that would sit alone on the
 * last page: [footer size, zoom]. The two zoomed steps shrink the
 * whole document by at most 10%, which still prints 14px text at about
 * 9.5pt.
 */
const SIGNATURE_FIT_STEPS: ReadonlyArray<readonly [string, number]> = [
  ["1", 1],
  ["2", 1],
  ["2", 0.95],
  ["2", 0.9],
];

async function countPdfPages(pdf: Uint8Array): Promise<number> {
  const doc = await PDFDocument.load(pdf, { updateMetadata: false });
  return doc.getPageCount();
}

export async function generateInvoicePdf(
  config: TemplateConfig,
  invoice: InvoiceData,
  options: GenerateInvoicePdfOptions = {},
): Promise<GeneratedInvoicePdf> {
  const html = renderInvoiceHtml(config, invoice, options);

  const browser = await puppeteer.launch({
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
    ],
  });

  let unsignedBuffer: Buffer;
  try {
    const page = await browser.newPage();
    await guardPdfPage(page);
    // Match the A4 width so the frozen gap is the one print will use.
    await page.setViewport({
      width: mmToCssPx(pdfContentWidthMm()),
      height: mmToCssPx(pdfContentHeightMm()),
      deviceScaleFactor: 1,
    });
    await page.emulateMediaType("print");
    await page.setContent(html, { waitUntil: "load" });
    await page.waitForNetworkIdle();
    const he = invoice.language === "he";
    const renderPdf = (numbered: boolean) =>
      page.pdf({
        format: "A4",
        printBackground: true,
        // A one-page invoice has nothing to number. The label sits in
        // the bottom margin, so it never changes the page count.
        displayHeaderFooter: numbered,
        headerTemplate: "<div></div>",
        footerTemplate: he
          ? `<div style="font-size:10px;font-family:Heebo,'Noto Sans Hebrew',sans-serif;color:#6b7280;width:100%;text-align:center;">עמוד <span class="pageNumber"></span> מתוך <span class="totalPages"></span></div>`
          : `<div style="font-size:10px;font-family:system-ui,sans-serif;color:#6b7280;width:100%;text-align:center;">Page <span class="pageNumber"></span> of <span class="totalPages"></span></div>`,
        margin: {
          top: pdfMarginCss("top"),
          right: pdfMarginCss("right"),
          bottom: pdfMarginCss("bottom"),
          left: pdfMarginCss("left"),
        },
      });
    const applyFooterSize = async (size: string, zoom: number) => {
      await page.evaluate(
        setSignatureFooterSize,
        size,
        zoom,
        zoom === 1 ? "" : `${pdfContentHeightMm() / zoom}mm`,
      );
      if (size !== "hidden")
        await page.evaluate(pinSignatureFooterToPageBottom);
    };

    if (options.signature) {
      await page.evaluate(pinSignatureFooterToPageBottom);
    }
    let pdf = await renderPdf(false);
    let pages = await countPdfPages(pdf);

    // Never print a last page that holds nothing but the signature
    // footer. When the content alone needs fewer pages, shrink the
    // footer step by step, then the whole document a little, and keep
    // the first try that ends on the content's last page. If none does,
    // keep the normal footer on its own page.
    if (options.signature && pages > 1) {
      await applyFooterSize("hidden", 1);
      const contentPages = await countPdfPages(await renderPdf(false));
      let fitted = false;
      if (contentPages < pages) {
        for (const [size, zoom] of SIGNATURE_FIT_STEPS) {
          await applyFooterSize(size, zoom);
          const trial = await renderPdf(false);
          const trialPages = await countPdfPages(trial);
          if (trialPages <= contentPages) {
            pdf = trial;
            pages = trialPages;
            fitted = true;
            break;
          }
        }
      }
      if (!fitted) await applyFooterSize("", 1);
    }
    if (pages > 1) pdf = await renderPdf(true);
    unsignedBuffer = Buffer.from(pdf);
  } finally {
    await browser.close();
  }

  // PAdES-B signing is a pure post-render byte-in/byte-out step: we
  // sign any non-draft PDF when the keystore is configured. Drafts
  // carry the visible DRAFT watermark and are previews, never signed.
  //
  // The `signature` option draws a *visible* footer (signed-at, key id,
  // canonical-hash short, verify URL + QR code). All issued / finalised
  // / sent / credit-note PDFs pass it via `buildPdfSignatureStamp` /
  // `loadPdfSignatureStamp` (see `src/lib/pdf/signature-stamp.ts`) so
  // every customer-facing PDF carries a verifiable footer.
  // Drafts and not-yet-signed renders skip the footer.
  const shouldSign = options.isDraft !== true && isPdfSigningConfigured();
  const buffer = shouldSign ? await signPdfBuffer(unsignedBuffer) : unsignedBuffer;
  const sha256 = createHash("sha256").update(buffer).digest("hex");
  return {
    buffer,
    sha256,
    byteLength: buffer.byteLength,
    padesSigned: shouldSign,
  };
}

import puppeteer from "puppeteer";
import { guardPdfPage } from "@/lib/pdf/guard-page";

export interface HtmlToPdfMargin {
  top: string;
  bottom: string;
  left: string;
  right: string;
}

/**
 * The margins this function has always used. Note `bottom` is 16mm here
 * while `PDF_PAGE.marginBottomMm` is 18 — the two were never reconciled.
 * Kept as the default so the existing caller
 * (`outbound/reverse-charge-archive.ts`) renders exactly as before;
 * callers that want the shared page box pass `pdfMarginCss(...)`.
 */
const DEFAULT_MARGIN: HtmlToPdfMargin = {
  top: "16mm",
  bottom: "16mm",
  left: "14mm",
  right: "14mm",
};

/**
 * Render a self-contained HTML page to an A4 PDF. For documents that are
 * not invoices (those go through `generateInvoicePdf`, which also signs).
 */
export async function renderHtmlToPdf(
  html: string,
  margin: HtmlToPdfMargin = DEFAULT_MARGIN,
): Promise<Buffer> {
  const browser = await puppeteer.launch({
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
    ],
  });
  try {
    const page = await browser.newPage();
    await guardPdfPage(page);
    await page.emulateMediaType("print");
    await page.setContent(html, { waitUntil: "load" });
    await page.waitForNetworkIdle();
    const pdf = await page.pdf({
      format: "A4",
      printBackground: true,
      margin,
    });
    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}

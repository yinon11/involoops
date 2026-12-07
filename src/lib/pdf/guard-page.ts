import type { Page } from "puppeteer";
import { assertPublicHostname } from "@/lib/webhooks/ssrf";

/**
 * Keep the headless browser that renders PDFs off the server's own network.
 *
 * The HTML it renders carries user-chosen URLs (an external template logo),
 * and the browser runs inside the app's network, next to the database, the
 * bucket and the other containers. Without this, a logo URL pointing at an
 * internal address is fetched from inside, and an image found there is drawn
 * into a PDF the user downloads. Inline `data:` resources (our fonts, an
 * uploaded logo, the QR code) never touch the network and pass.
 *
 * Call before `page.setContent`.
 */
export async function guardPdfPage(page: Page): Promise<void> {
  if (process.env.WEBHOOK_ALLOW_PRIVATE_IPS === "1") return;
  await page.setRequestInterception(true);
  page.on("request", (request) => {
    if (request.isInterceptResolutionHandled()) return;
    void (async () => {
      let url: URL;
      try {
        url = new URL(request.url());
      } catch {
        await request.abort("blockedbyclient");
        return;
      }
      if (url.protocol === "data:" || url.protocol === "about:" || url.protocol === "blob:") {
        await request.continue();
        return;
      }
      if (url.protocol !== "http:" && url.protocol !== "https:") {
        await request.abort("blockedbyclient");
        return;
      }
      try {
        await assertPublicHostname(url.hostname);
      } catch {
        await request.abort("blockedbyclient");
        return;
      }
      await request.continue();
    })().catch(() => {
      // The page may already be closed; nothing to do.
    });
  });
}

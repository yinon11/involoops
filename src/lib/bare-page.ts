/**
 * Request header marking a page that renders without the site footer.
 *
 * Set by `src/proxy.ts` for public payment pages, read by
 * `src/components/footer.tsx`. A client can send it too; all it achieves is
 * hiding the footer from their own view of the page, so it is not checked
 * further. Never use it to gate anything that matters.
 */
export const BARE_PAGE_HEADER = "x-bare-page";

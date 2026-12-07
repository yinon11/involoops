/**
 * Placeholder mark for the template designer's preview pane, shown when
 * the tenant has not uploaded a logo of their own.
 *
 * Preview only, and deliberately so. Every template reserves a brand
 * slot, so an empty one left the designer's header lopsided — the issuer
 * name floating next to nothing on a sheet built around a mark — and
 * gave no sense of what a logo would do to the layout. This fills that
 * slot while the tenant is designing.
 *
 * It must never reach an issued document. `resolveTemplateLogo` (the
 * path every real invoice, PDF and draft preview goes through) still
 * returns `null` for an empty `logo_url`, so a tenant who uploads
 * nothing issues with no logo, exactly as before — printing a stock
 * mark on a tax invoice would put a brand they never chose on a legal
 * document. Nothing outside the designer may import this.
 *
 * Public asset, no auth needed: `src/proxy.ts`'s matcher excludes image
 * extensions, so the browser gets the bytes without a session.
 */
export const DEFAULT_TEMPLATE_LOGO_PATH =
  "/brand/templates/default-invoice-logo.png";

/**
 * The placeholder's turquoise, so a tenant who has picked neither logo
 * nor colour sees a preview whose accent and mark agree. `#353a7e` is
 * the mark's other colour if the pairing ever needs a second.
 */
export const DEFAULT_ACCENT_COLOR = "#3da698";

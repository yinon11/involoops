/**
 * HTML escaping for the PDF renderers.
 *
 * Every renderer interpolates user-controlled strings — customer names,
 * line descriptions, free-text notes — into hand-built HTML that
 * Puppeteer then executes as a real page. One shared escaper rather than
 * a copy per renderer: this is the function that keeps a customer name
 * containing `<script>` from becoming script in the document.
 */

export function esc(s: string | undefined | null): string {
  if (!s) return "";
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Escape, then turn newlines into `<br/>` for free-text blocks. */
export function nl2br(s: string | undefined | null): string {
  if (!s) return "";
  return esc(s).replace(/\n/g, "<br/>");
}

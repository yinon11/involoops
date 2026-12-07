/**
 * `Content-Disposition: attachment` with an ASCII fallback and an RFC 5987
 * `filename*` for Hebrew file names.
 */
export function contentDisposition(name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_") || "download";
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

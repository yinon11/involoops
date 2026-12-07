import { File, Paths } from "expo-file-system";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

/** A4 at 72 PPI, the page size an Israeli invoice is printed on. */
const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;

function contentTypeFor(uri: string): string {
  const lower = uri.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}

/**
 * Wraps scanned pages in a PDF.
 *
 * The images go in as data URIs rather than `file://` sources: the print
 * renderer loads the HTML from a temporary location of its own, and a
 * relative file reference does not resolve from there on either platform.
 *
 * `object-fit: contain` on a fixed A4 page keeps the scanner's aspect ratio
 * instead of stretching a receipt to the shape of a page.
 */
export async function imagesToPdf(uris: string[]): Promise<string> {
  if (uris.length === 0) throw new Error("Nothing to turn into a PDF");

  const pages = await Promise.all(
    uris.map(async (uri) => {
      const base64 = await new File(uri).base64();
      return `<div class="page"><img src="data:${contentTypeFor(uri)};base64,${base64}" /></div>`;
    }),
  );

  const html = `<!DOCTYPE html>
<html>
  <head><meta charset="utf-8" /></head>
  <style>
    @page { margin: 0; }
    html, body { margin: 0; padding: 0; background: #FFFFFF; }
    .page { width: ${PAGE_WIDTH}px; height: ${PAGE_HEIGHT}px; overflow: hidden; }
    .page + .page { page-break-before: always; }
    img { display: block; width: 100%; height: 100%; object-fit: contain; }
  </style>
  <body>${pages.join("")}</body>
</html>`;

  const printed = await Print.printToFileAsync({
    html,
    width: PAGE_WIDTH,
    height: PAGE_HEIGHT,
  });
  return printed.uri;
}

/** `invoice-2026-10-20.pdf` — something recognisable in a file list. */
export function pdfFileName(now: Date = new Date()): string {
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate(),
  ).padStart(2, "0")}-${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}`;
  return `invoice-${stamp}.pdf`;
}

/** Renames the printer's temporary file so what gets shared has a real name. */
export async function namePdf(pdfUri: string, fileName: string): Promise<string> {
  try {
    const source = new File(pdfUri);
    const target = new File(Paths.cache, fileName);
    if (target.exists) target.delete();
    await source.copy(target);
    return target.uri;
  } catch {
    // Keep the printer's own path rather than lose the document.
    return pdfUri;
  }
}

export type SaveOutcome = "saved" | "cancelled" | "shared";

/**
 * Puts the PDF somewhere the person can find it again.
 *
 * Android has a real "write this file where I say" picker, so that is what
 * Save does there. iOS has no such API — the share sheet is where "Save to
 * Files" lives — so Save and Share reach the same sheet on that platform.
 */
export async function savePdfToDevice(pdfUri: string, fileName: string): Promise<SaveOutcome> {
  if (Platform.OS === "android") {
    // Only the legacy namespace exposes the Storage Access Framework; the
    // current File/Directory API has no equivalent yet.
    const { StorageAccessFramework } = await import("expo-file-system/legacy");
    const permission = await StorageAccessFramework.requestDirectoryPermissionsAsync();
    if (!permission.granted) return "cancelled";
    const target = await StorageAccessFramework.createFileAsync(
      permission.directoryUri,
      fileName,
      "application/pdf",
    );
    await StorageAccessFramework.writeAsStringAsync(target, await new File(pdfUri).base64(), {
      encoding: "base64",
    });
    return "saved";
  }
  return sharePdf(pdfUri);
}

/** Hands the PDF to the OS share sheet — WhatsApp, Telegram, mail, Files. */
export async function sharePdf(pdfUri: string): Promise<SaveOutcome> {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error("Sharing is not available on this device");
  }
  await Sharing.shareAsync(pdfUri, {
    mimeType: "application/pdf",
    UTI: "com.adobe.pdf",
    dialogTitle: "Invoice",
  });
  return "shared";
}

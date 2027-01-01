"use client";

import { useEffect, useRef, useState } from "react";

import { reverseChargeCaption } from "@/lib/documents/reverse-charge-caption";
import {
  noAllocationNotice,
  noAllocationReason,
} from "@/lib/documents/no-allocation-notice";
import type {
  TemplateConfig,
  InvoiceData,
  TemplateDesignId,
  TemplateRendererProps,
} from "@/types/template";
import { coerceDesignId } from "@/types/template";
import { previewFontFamily } from "./preview-fonts";
import { ClassicTemplate } from "./renderers/classic-template";
import { ModernTemplate } from "./renderers/modern-template";
import { MinimalTemplate } from "./renderers/minimal-template";
import { BoldTemplate } from "./renderers/bold-template";
import { CompactTemplate } from "./renderers/compact-template";
import { SANDBOX_DOCUMENT_MARK } from "@/lib/shaam/sandbox";
import {
  mmToCssPx,
  pdfContentHeightMm,
  pdfMarginCss,
} from "@/lib/pdf/page-box";
import {
  documentWatermarkLabel,
  type DocumentWatermark,
} from "@/lib/documents/document-watermark";

interface PreviewSignature {
  signedAt: Date;
  keyId: string;
  canonicalJsonHashShort: string;
  verifyUrl: string;
  qrDataUrl: string;
}

interface TemplatePreviewProps {
  config: TemplateConfig;
  invoice: InvoiceData;
  className?: string;
  /**
   * When the document has been issued + signed, render the real
   * signature footer. Drafts and the template designer pass nothing
   * and get the same block with sample values, so the page still
   * ends where the issued PDF ends.
   */
  signature?: PreviewSignature | null;
  /**
   * Same diagonal mark the PDF download prints: DRAFT while unissued,
   * CANCELLED once voided (including a cancellation after an ITA refusal).
   */
  watermark?: DocumentWatermark | null;
}

function PreviewWatermark({
  text,
  language,
  fontId,
}: {
  text: string;
  language: "he" | "en";
  fontId: TemplateConfig["fontId"];
}) {
  const long = text.length > 6;
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden"
    >
      <span
        style={{
          transform: "rotate(-30deg)",
          fontSize: long ? 120 : 180,
          fontWeight: 900,
          color: "rgba(239,68,68,0.15)",
          letterSpacing: long ? 12 : 24,
          whiteSpace: "nowrap",
          fontFamily: previewFontFamily(fontId, language),
        }}
      >
        {text}
      </span>
    </div>
  );
}

const MOCK_KEY_ID = "involoops-preview";
const MOCK_HASH = "a1b2c3d4e5f67890";
const MOCK_VERIFY_URL = "https://involoops.com/verify/preview";

function mockSignedAt(invoiceDate: string | undefined): string {
  const day =
    invoiceDate && /^\d{4}-\d{2}-\d{2}/.test(invoiceDate)
      ? invoiceDate.slice(0, 10)
      : "2026-04-16";
  return `${day} 12:00:00 UTC`;
}

/** Finder-pattern square so the mock occupies the same box as the real QR. */
function MockQrMark({ className }: { className: string }) {
  const finder = (x: number, y: number) => (
    <g key={`${x}-${y}`} transform={`translate(${x} ${y})`}>
      <rect width="7" height="7" fill="#111827" />
      <rect x="1" y="1" width="5" height="5" fill="#fff" />
      <rect x="2" y="2" width="3" height="3" fill="#111827" />
    </g>
  );
  return (
    <svg
      viewBox="0 0 25 25"
      aria-hidden
      className={`${className} shrink-0 rounded border border-gray-200 bg-white`}
    >
      {finder(0, 0)}
      {finder(18, 0)}
      {finder(0, 18)}
      <rect x="10" y="10" width="2" height="2" fill="#111827" />
      <rect x="14" y="10" width="2" height="2" fill="#111827" />
      <rect x="10" y="14" width="2" height="2" fill="#111827" />
      <rect x="16" y="16" width="2" height="2" fill="#111827" />
      <rect x="12" y="18" width="2" height="2" fill="#111827" />
    </svg>
  );
}

/**
 * Footer sizes, the same steps the PDF takes (`SIGNATURE_FOOTER_CSS` in
 * `render-invoice-html.ts`) when the full footer would be alone on the
 * last page.
 */
type FooterSize = "full" | "compact" | "compact-2";

function SignatureFooter({
  labels,
  signature,
  invoiceDate,
  size = "full",
  footerRef,
}: {
  size?: FooterSize;
  footerRef?: React.Ref<HTMLDivElement>;
  labels: {
    signedBy: string;
    signedAt: string;
    keyId: string;
    hash: string;
    verifyCta: string;
    qrAlt: string;
  };
  signature?: PreviewSignature | null;
  invoiceDate?: string;
}) {
  const signedAt = signature
    ? `${signature.signedAt.toISOString().replace("T", " ").slice(0, 19)} UTC`
    : mockSignedAt(invoiceDate);
  const keyId = signature?.keyId ?? MOCK_KEY_ID;
  const hash = signature
    ? `${signature.canonicalJsonHashShort}…`
    : `${MOCK_HASH}…`;
  const verifyUrl = signature?.verifyUrl ?? MOCK_VERIFY_URL;

  const compact = size !== "full";
  const joined = size === "compact-2";
  const qrClass = compact
    ? joined
      ? "h-16 w-16 p-0.5"
      : "h-[76px] w-[76px] p-[3px]"
    : "h-24 w-24 p-1";
  const keyIdLine = (
    <>
      {labels.keyId}: <span className="font-mono break-all">{keyId}</span>
    </>
  );
  const hashLine = (
    <>
      {labels.hash}: <span className="font-mono break-all">{hash}</span>
    </>
  );

  return (
    <div
      ref={footerRef}
      className={`mt-auto ${compact ? (joined ? "pt-1.5" : "pt-3.5") : "pt-12"}`}
    >
      <div
        className={`flex flex-wrap items-start justify-between border-t border-gray-200 text-gray-700 ${
          compact
            ? `gap-4 text-[10px] ${joined ? "pt-1.5 leading-[1.3]" : "pt-2 leading-[1.35]"}`
            : "gap-6 pt-4 text-[11px]"
        }`}
      >
        <div
          className={`min-w-0 flex-1 ${compact ? "space-y-px" : "space-y-0.5"}`}
        >
          <p className="text-[11px] font-semibold">{labels.signedBy}</p>
          <p>
            {labels.signedAt}:{" "}
            <span className="font-mono break-all">{signedAt}</span>
          </p>
          {joined ? (
            <p>
              {keyIdLine} · {hashLine}
            </p>
          ) : (
            <>
              <p>{keyIdLine}</p>
              <p>{hashLine}</p>
            </>
          )}
          <p className={compact ? "pt-0.5" : "pt-1.5"}>
            {labels.verifyCta}:{" "}
            {signature ? (
              <a
                href={verifyUrl}
                target="_blank"
                rel="noreferrer"
                className="font-mono break-all text-indigo-700 underline"
              >
                {verifyUrl}
              </a>
            ) : (
              <span className="font-mono break-all">{verifyUrl}</span>
            )}
          </p>
        </div>
        {signature ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={signature.qrDataUrl}
            alt={labels.qrAlt}
            className={`${qrClass} shrink-0 rounded border border-gray-200 bg-white`}
          />
        ) : (
          <MockQrMark className={qrClass} />
        )}
      </div>
    </div>
  );
}

/**
 * A4 at the 96dpi CSS reference, the same page box the PDF prints
 * (`PDF_PAGE` in `@/lib/pdf/page-box`): 210mm x 297mm.
 */
const A4_WIDTH_PX = 794;
const A4_HEIGHT_PX = 1123;

/**
 * Fit an A4 sheet into whatever width the surrounding column happens to
 * give it, by scaling the whole sheet rather than reflowing it.
 *
 * The sheet used to be `min-h-[297mm]` with a free width, so in a
 * half-width column it rendered as a ~470px-wide strip almost 1123px
 * tall — the wrong aspect ratio by a wide margin, and worse, the text
 * inside stayed at full size, so headings wrapped and tables crowded in
 * ways the printed page never does. The preview disagreed with the PDF
 * precisely where it was supposed to agree.
 *
 * Fixing the width to A4 and scaling by `width / 794` keeps every
 * proportion — page, type size, line breaks — identical to the print,
 * just smaller. `transform` leaves the layout box at full size, so the
 * frame carries the scaled height itself and the sheet is taken out of
 * flow.
 */
function useA4Fit() {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);
  const [sheetHeight, setSheetHeight] = useState(A4_HEIGHT_PX);

  useEffect(() => {
    const frame = frameRef.current;
    const sheet = sheetRef.current;
    if (!frame || !sheet) return;

    const measure = () => {
      const width = frame.clientWidth;
      if (width > 0) {
        // Never scale up: a preview wider than the paper would print
        // smaller than it looks, which is the same lie in reverse.
        const next = Math.min(1, width / A4_WIDTH_PX);
        // Guarded because the frame's own height feeds a scrollbar in
        // the parent on some pages, which feeds back into clientWidth.
        // Without the epsilon that is a ResizeObserver loop.
        setScale((prev) => (Math.abs(prev - next) > 0.001 ? next : prev));
      }
      // Content past one page (many line items) extends the sheet; the
      // frame grows with it and the parent scrolls.
      const height = Math.max(A4_HEIGHT_PX, sheet.scrollHeight);
      setSheetHeight((prev) => (Math.abs(prev - height) > 0.5 ? height : prev));
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    observer.observe(sheet);
    return () => observer.disconnect();
  }, []);

  return { frameRef, sheetRef, scale, sheetHeight };
}

/**
 * The steps the PDF tries, in order, when the full signature footer would
 * be the only thing on the last page (`SIGNATURE_FIT_STEPS` in
 * `src/lib/pdf/generate-pdf.ts`): smaller footer, then the whole
 * document zoomed out a little.
 */
const FIT_STEPS: ReadonlyArray<{ footer: FooterSize; zoom: number }> = [
  { footer: "full", zoom: 1 },
  { footer: "compact", zoom: 1 },
  { footer: "compact-2", zoom: 1 },
  { footer: "compact-2", zoom: 0.95 },
  { footer: "compact-2", zoom: 0.9 },
];

/** Height of the printable area of one PDF page, in CSS px. */
const PAGE_CONTENT_PX = mmToCssPx(pdfContentHeightMm());
const PAGE_TOP_PX = mmToCssPx(parseFloat(pdfMarginCss("top")));
const PAGE_BOTTOM_PX = mmToCssPx(parseFloat(pdfMarginCss("bottom")));
/** Space between two page sheets when the preview shows several. */
const PAGE_GAP_PX = 16;

/**
 * Work out where the PDF's pages end, and shrink the footer the way the
 * PDF does when it alone would spill onto a new page.
 *
 * The sheet is one continuous flow, so page ends are estimated: one
 * printable page height after the previous end, moved up to the top of a
 * table row, a line of text or the signature footer that would straddle
 * it. Close to the PDF, not exact. `TemplatePreview` draws each page as
 * its own sheet from these.
 *
 * `step` indexes `FIT_STEPS`; -1 means no step fitted and the footer
 * stays full size on its own page, as in the PDF. It is keyed to the
 * content, so editing the document starts again from full size.
 */
function usePreviewPages(
  layoutKey: string,
  sheetRef: React.RefObject<HTMLDivElement | null>,
) {
  const flowRef = useRef<HTMLDivElement | null>(null);
  const footerRef = useRef<HTMLDivElement | null>(null);
  const [fit, setFit] = useState({ key: layoutKey, step: 0 });
  const step = fit.key === layoutKey ? fit.step : 0;
  const [breaks, setBreaks] = useState<number[]>([]);

  useEffect(() => {
    const sheet = sheetRef.current;
    const flow = flowRef.current;
    const footer = footerRef.current;
    if (!sheet || !flow || !footer) return;

    const measure = () => {
      const box = sheet.getBoundingClientRect();
      // The sheet is drawn scaled; measure in its own (unscaled) px.
      const k = sheet.offsetHeight > 0 ? box.height / sheet.offsetHeight : 1;
      if (k <= 0) return;
      const local = (y: number) => (y - box.top) / k;

      let contentEnd = PAGE_TOP_PX;
      for (const child of Array.from(flow.children)) {
        if (child === footer) continue;
        contentEnd = Math.max(
          contentEnd,
          local(child.getBoundingClientRect().bottom),
        );
      }
      const footerBox = footer.getBoundingClientRect();
      const footerHeight = footerBox.height / k;

      // Things a page may not cut through: table rows, each line of
      // text, and the signature footer as a whole. A page ends at the
      // top of the first one that would straddle its bottom edge.
      const blocks: { top: number; bottom: number }[] = [];
      for (const tr of Array.from(flow.querySelectorAll("tr"))) {
        const r = tr.getBoundingClientRect();
        blocks.push({ top: local(r.top), bottom: local(r.bottom) });
      }
      const walker = document.createTreeWalker(flow, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim()) continue;
        range.selectNodeContents(node);
        for (const r of Array.from(range.getClientRects())) {
          blocks.push({ top: local(r.top), bottom: local(r.bottom) });
        }
      }
      const footerBlock = {
        top: local(footerBox.top),
        bottom: local(footerBox.bottom),
      };

      const breaksFor = (end: number, withFooter: boolean) => {
        const all = withFooter ? [...blocks, footerBlock] : blocks;
        const out: number[] = [];
        let start = PAGE_TOP_PX;
        while (end - start > PAGE_CONTENT_PX + 1 && out.length < 50) {
          const edge = start + PAGE_CONTENT_PX;
          let cut = edge;
          for (const blk of all) {
            if (blk.top > start && blk.top < cut && blk.bottom > edge) {
              cut = blk.top;
            }
          }
          out.push(cut);
          start = cut;
        }
        return out;
      };
      const contentPages = breaksFor(contentEnd, false).length + 1;
      const next = breaksFor(
        Math.max(contentEnd + footerHeight, footerBlock.bottom),
        true,
      );

      if (next.length + 1 > contentPages && step >= 0) {
        const nextStep = step + 1 < FIT_STEPS.length ? step + 1 : -1;
        setFit({ key: layoutKey, step: nextStep });
        return;
      }

      setBreaks((prev) =>
        prev.length === next.length &&
        prev.every((v, i) => Math.abs(v - next[i]) < 0.5)
          ? prev
          : next,
      );
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(flow);
    return () => observer.disconnect();
  }, [layoutKey, step, sheetRef]);

  const current = step >= 0 ? FIT_STEPS[step] : FIT_STEPS[0];
  return {
    flowRef,
    footerRef,
    footerSize: current.footer,
    zoom: current.zoom,
    breaks,
  };
}

const RENDERERS: Record<
  TemplateDesignId,
  (props: TemplateRendererProps) => React.ReactElement
> = {
  classic: ClassicTemplate,
  modern: ModernTemplate,
  minimal: MinimalTemplate,
  bold: BoldTemplate,
  compact: CompactTemplate,
};

export function TemplatePreview({
  config,
  invoice,
  className,
  signature,
  watermark = null,
}: TemplatePreviewProps) {
  const Renderer = RENDERERS[coerceDesignId(config.designId)];
  const { frameRef, sheetRef, scale, sheetHeight } = useA4Fit();
  const layoutKey = JSON.stringify([
    config,
    invoice,
    signature?.verifyUrl ?? null,
  ]);
  const { flowRef, footerRef, footerSize, zoom, breaks } = usePreviewPages(
    layoutKey,
    sheetRef,
  );
  const lang = invoice.language === "he" ? "he" : "en";
  const dir = lang === "he" ? "rtl" : "ltr";
  const labels =
    lang === "he"
      ? {
          signedBy: "מסמך ממוחשב · חתום דיגיטלית על ידי InvoLoops",
          signedAt: "נחתם ב",
          keyId: "מזהה מפתח",
          hash: "טביעת hash",
          verifyCta: "אימות מסמך",
          qrAlt: "קוד QR לאימות",
        }
      : {
          signedBy: "Computerized document · Digitally signed by InvoLoops",
          signedAt: "Signed at",
          keyId: "Key ID",
          hash: "Hash",
          verifyCta: "Verify authenticity",
          qrAlt: "verification QR code",
        };

  // Everything inside the page margins. Rendered once for measuring (the
  // sheet below, which holds the refs) and, when the document runs past
  // one page, once more per page as a clipped copy.
  const renderFlow = (measured: boolean) => (
    <div
      ref={measured ? flowRef : undefined}
      className="flex flex-1 flex-col"
      style={zoom === 1 ? undefined : { zoom }}
    >
      {invoice.sandbox && (
        <div className="mb-4 rounded-md border-2 border-amber-700 bg-amber-50 px-4 py-3 text-sm font-bold tracking-wide text-amber-900">
          {SANDBOX_DOCUMENT_MARK}
        </div>
      )}
      <Renderer config={config} invoice={invoice} />
      {invoice.issuedWithoutAllocation && (
        <div className="mt-4 rounded-md border-2 border-amber-700 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          <p className="font-bold">{noAllocationNotice(invoice.language)}</p>
          <p className="mt-1 text-xs">{noAllocationReason(invoice.language)}</p>
        </div>
      )}
      {invoice.reverseCharge && (
        <div className="mt-4 rounded-md border-2 border-gray-800 px-4 py-2.5 text-sm font-bold text-gray-900">
          {reverseChargeCaption(invoice.language)}
        </div>
      )}
      <SignatureFooter
        labels={labels}
        signature={signature}
        invoiceDate={invoice.invoiceDate}
        size={footerSize}
        footerRef={measured ? footerRef : undefined}
      />
    </div>
  );
  const sheetStyle: React.CSSProperties = {
    width: A4_WIDTH_PX,
    minHeight: A4_HEIGHT_PX,
    // The PDF's own page margins, so the preview runs out of room where
    // the printed page does.
    padding: `${pdfMarginCss("top")} ${pdfMarginCss("right")} ${pdfMarginCss("bottom")} ${pdfMarginCss("left")}`,
  };
  const watermarkEl = watermark ? (
    <PreviewWatermark
      text={documentWatermarkLabel(lang, watermark)}
      language={lang}
      fontId={config.fontId}
    />
  ) : null;

  // Each printed page: where its slice of the flow starts and ends.
  const paged = breaks.length > 0;
  const starts = [PAGE_TOP_PX, ...breaks];
  const pages = starts.map((start, i) => ({
    start,
    end: i < breaks.length ? breaks[i] : sheetHeight - PAGE_BOTTOM_PX,
  }));
  const pageStep = A4_HEIGHT_PX * scale + PAGE_GAP_PX;
  const frameHeight = paged
    ? pages.length * pageStep - PAGE_GAP_PX
    : sheetHeight * scale;
  const cardClass = "rounded-lg border border-gray-200 bg-white shadow-sm";

  return (
    <div
      ref={frameRef}
      className={`relative ${paged ? "" : `overflow-hidden ${cardClass}`} ${className ?? ""}`}
      style={{ height: frameHeight }}
    >
      <div
        ref={sheetRef}
        dir={dir}
        aria-hidden={paged || undefined}
        className="absolute top-0 left-0 flex flex-col"
        style={{
          ...sheetStyle,
          transform: `scale(${scale})`,
          transformOrigin: "top left",
          // Measured, not shown, once the pages below take over.
          visibility: paged ? "hidden" : undefined,
        }}
      >
        {!paged && watermarkEl}
        {renderFlow(true)}
      </div>
      {paged &&
        pages.map((page, i) => (
          <div
            key={i}
            aria-hidden={i > 0 || undefined}
            className={`absolute inset-x-0 overflow-hidden ${cardClass}`}
            style={{ top: i * pageStep, height: A4_HEIGHT_PX * scale }}
          >
            <div
              // Pinned left: in a right-to-left page an overflowing fixed
              // width box would hang off the right edge before scaling.
              className="absolute top-0 left-0"
              style={{
                width: A4_WIDTH_PX,
                height: A4_HEIGHT_PX,
                transform: `scale(${scale})`,
                transformOrigin: "top left",
              }}
            >
              {watermarkEl}
              <div
                className="absolute inset-x-0 overflow-hidden"
                style={{
                  top: PAGE_TOP_PX,
                  height: Math.min(page.end - page.start, PAGE_CONTENT_PX),
                }}
              >
                <div
                  dir={dir}
                  className="absolute left-0 flex flex-col"
                  style={{ ...sheetStyle, top: -page.start }}
                >
                  {renderFlow(false)}
                </div>
              </div>
              <p
                className="absolute inset-x-0 text-center text-[10px] text-gray-500"
                style={{ bottom: PAGE_BOTTOM_PX / 2 - 6 }}
              >
                {lang === "he"
                  ? `עמוד ${i + 1} מתוך ${pages.length}`
                  : `Page ${i + 1} of ${pages.length}`}
              </p>
            </div>
          </div>
        ))}
    </div>
  );
}

const sampleInvoiceBase = {
  invoiceNumber: "0001",
  invoiceDate: "2026-04-16",
  dueDate: "2026-05-16",
  customerEmail: "alex@example.com",
  customerTaxId: "123456789",
  subtotal: 13000,
  vatRate: 18,
  vatAmount: 2340,
  total: 15340,
  currency: "ILS",
} as const;

/** Sample document for the template designer. Copy follows the document language. */
export function sampleInvoiceFor(language: string): InvoiceData {
  const he = language === "he";
  return {
    ...sampleInvoiceBase,
    customerName: he ? "ישראל ישראלי" : "Alex Morgan",
    customerAddress: he ? "רחוב הרצל 1\nתל אביב" : "1 Herzl Street\nTel Aviv",
    items: [
      {
        description: he ? "שירותי ייעוץ" : "Consulting",
        quantity: 10,
        unitPrice: 350,
        total: 3500,
      },
      {
        description: he ? "פיתוח אתר" : "Website development",
        quantity: 1,
        unitPrice: 8000,
        total: 8000,
      },
      {
        description: he ? "עיצוב גרפי" : "Graphic design",
        quantity: 3,
        unitPrice: 500,
        total: 1500,
      },
    ],
    language: he ? "he" : "en",
    notes: he ? "תודה על שיתוף הפעולה!" : "Thank you for your business.",
  };
}

export const sampleInvoice: InvoiceData = sampleInvoiceFor("he");

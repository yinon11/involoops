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
function MockQrMark() {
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
      className="h-24 w-24 shrink-0 rounded border border-gray-200 bg-white p-1"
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

function SignatureFooter({
  labels,
  signature,
  invoiceDate,
}: {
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

  return (
    <div className="mt-auto pt-12">
      <div className="flex flex-wrap items-start justify-between gap-6 border-t border-gray-200 pt-4 text-[11px] text-gray-700">
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="font-semibold">{labels.signedBy}</p>
          <p>
            {labels.signedAt}:{" "}
            <span className="font-mono break-all">{signedAt}</span>
          </p>
          <p>
            {labels.keyId}: <span className="font-mono break-all">{keyId}</span>
          </p>
          <p>
            {labels.hash}: <span className="font-mono break-all">{hash}</span>
          </p>
          <p className="pt-1.5">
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
            className="h-24 w-24 shrink-0 rounded border border-gray-200 bg-white p-1"
          />
        ) : (
          <MockQrMark />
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

  return (
    <div
      ref={frameRef}
      className={`relative overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm ${className ?? ""}`}
      style={{ height: sheetHeight * scale }}
    >
      <div
        ref={sheetRef}
        dir={dir}
        className="absolute top-0 left-0 flex flex-col p-8"
        style={{
          width: A4_WIDTH_PX,
          minHeight: A4_HEIGHT_PX,
          transform: `scale(${scale})`,
          transformOrigin: "top left",
        }}
      >
        {watermark && (
          <PreviewWatermark
            text={documentWatermarkLabel(lang, watermark)}
            language={lang}
            fontId={config.fontId}
          />
        )}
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
        />
      </div>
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

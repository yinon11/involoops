"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink, Mail, MessageCircle, QrCode } from "lucide-react";
import { useI18n } from "@/lib/i18n/client";
import { format } from "@/lib/i18n/format";

/**
 * The hand-off. Copying the link *is* sending the sale — there is no "issue
 * invoice" button anywhere in this flow, and nothing here implies one.
 *
 * WhatsApp and email open the seller's own app with the message written;
 * InvoLoops sends nothing itself. That keeps the message coming from the
 * seller's own number and address, which is what a client recognises and
 * trusts, and it means a link is never sent somewhere the seller did not see.
 */
export function ShareRow({
  url,
  title,
  sellerName,
  qrDataUrl,
}: {
  url: string;
  title: string;
  sellerName: string;
  /** Rendered server-side; the QR library stays out of the client bundle. */
  qrDataUrl: string;
}) {
  const { dict } = useI18n();
  const S = dict.paymentLinks.share;
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // The URL is on screen and selectable; just don't claim it was copied.
    }
  }

  const whatsapp = `https://wa.me/?text=${encodeURIComponent(
    format(S.whatsappText, { title, url }),
  )}`;
  const mailto = `mailto:?subject=${encodeURIComponent(
    format(S.emailSubject, { title }),
  )}&body=${encodeURIComponent(format(S.emailBody, { title, url, seller: sellerName }))}`;

  const btn =
    "inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50";

  return (
    <div className="space-y-3">
      <div className="flex items-stretch gap-2">
        <input
          readOnly
          dir="ltr"
          value={url}
          onFocus={(e) => e.currentTarget.select()}
          className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm text-slate-700"
        />
        <button
          type="button"
          onClick={copy}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {copied ? S.copied : S.copy}
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={btn}>
          <MessageCircle className="h-4 w-4" />
          {S.whatsapp}
        </a>
        <a href={mailto} className={btn}>
          <Mail className="h-4 w-4" />
          {S.email}
        </a>
        <button type="button" onClick={() => setShowQr((s) => !s)} className={btn} aria-expanded={showQr}>
          <QrCode className="h-4 w-4" />
          {S.qr}
        </button>
        <a href={url} target="_blank" rel="noopener noreferrer" className={btn}>
          <ExternalLink className="h-4 w-4" />
          {S.open}
        </a>
      </div>

      {showQr && (
        // eslint-disable-next-line @next/next/no-img-element -- a data: URL; next/image adds nothing here
        <img
          src={qrDataUrl}
          alt={S.qr}
          width={192}
          height={192}
          className="rounded-lg border border-slate-200 bg-white p-2"
        />
      )}
    </div>
  );
}

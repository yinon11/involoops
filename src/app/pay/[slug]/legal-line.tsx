import Link from "next/link";
import { Lock } from "lucide-react";
import { localePath } from "@/lib/seo/metadata";
import type { Dictionary } from "@/lib/i18n/dictionaries";

/**
 * The only links a payment page carries.
 *
 * The site footer is hidden here (see `src/lib/bare-page.ts`), but these three
 * are not optional: the privacy policy and terms govern the page the client is
 * paying on, and an accessibility statement must be reachable from every
 * public page under Israel's accessibility regulations. They render in the
 * page's own language, not the visitor's.
 */
export function LegalLine({
  locale,
  t,
}: {
  locale: "he" | "en";
  t: Dictionary["payPage"];
}) {
  const link = "hover:text-slate-600 hover:underline";
  return (
    <footer className="space-y-2 text-center text-xs text-slate-400">
      <p className="flex items-center justify-center gap-1.5">
        <Lock className="h-3 w-3" />
        {t.poweredBy}
      </p>
      <nav className="flex items-center justify-center gap-3">
        <Link href={localePath("/privacy", locale)} className={link}>
          {t.privacy}
        </Link>
        <span aria-hidden="true">·</span>
        <Link href={localePath("/terms", locale)} className={link}>
          {t.terms}
        </Link>
        <span aria-hidden="true">·</span>
        <Link href={localePath("/accessibility", locale)} className={link}>
          {t.accessibility}
        </Link>
      </nav>
    </footer>
  );
}

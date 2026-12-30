import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { requireGeneratorAccess } from "@/lib/features/require-generator-access";
import { ProductImportClient } from "@/features/generator/components/products/product-import-client";
import { getDictionary, getLocale } from "@/lib/i18n/server";
import { ensureCapOrNotFound } from "@/lib/team/enforce";

export const metadata = {
  title: "Import items",
  robots: { index: false, follow: false },
};

export default async function ProductImportPage() {
  await requireGeneratorAccess();
  await ensureCapOrNotFound("manage_outbound");
  const [dict, locale] = await Promise.all([getDictionary(), getLocale()]);
  const L = dict.products.import;
  const Back = locale === "he" ? ArrowRight : ArrowLeft;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link
          href="/outbound/products"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline"
        >
          <Back className="h-4 w-4" /> {L.back}
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">{L.title}</h1>
        <p className="text-sm text-muted-foreground">{L.subtitle}</p>
      </div>
      <ProductImportClient />
    </div>
  );
}

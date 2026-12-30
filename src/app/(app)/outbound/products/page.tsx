import { Package } from "lucide-react";
import { requireGeneratorAccess } from "@/lib/features/require-generator-access";
import { getProducts } from "@/features/generator/actions/product-actions";
import { ProductListClient } from "@/features/generator/components/products/product-list-client";
import { getDictionary } from "@/lib/i18n/server";
import { ensureCapOrNotFound, hasCap } from "@/lib/team/enforce";

export const metadata = {
  title: "Items",
  robots: { index: false, follow: false },
};

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const openCreate = (await searchParams).new === "1";
  await requireGeneratorAccess();
  await ensureCapOrNotFound("view_outbound");

  const [products, dict, canManage] = await Promise.all([
    getProducts(),
    getDictionary(),
    hasCap("manage_outbound"),
  ]);
  const L = dict.products.list;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Package className="h-6 w-6 text-violet-600" />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{L.title}</h1>
          <p className="text-sm text-muted-foreground">{L.subtitle}</p>
        </div>
      </div>
      <ProductListClient
        key={openCreate ? "new" : "list"}
        products={products}
        canManage={canManage}
        openCreate={openCreate && canManage}
      />
    </div>
  );
}

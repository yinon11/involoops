"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent } from "@/components/ui/card";
import { Archive, ArchiveRestore, Download, Package, Pencil, Plus, Search, Upload, X } from "lucide-react";
import {
  setProductActive,
  type ProductView,
} from "@/features/generator/actions/product-actions";
import { STATUTORY_VAT_RATE } from "@/lib/documents/vat";
import { format } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/client";
import { priceBothWays, searchProducts } from "@/lib/products/rules";
import { ProductFormDialog } from "./product-form-dialog";

function money(n: number, currency: string, tag: string): string {
  try {
    return new Intl.NumberFormat(tag, { style: "currency", currency }).format(n);
  } catch {
    return `${n.toFixed(2)} ${currency}`;
  }
}

/**
 * The items page: search, add, edit, archive / restore, export. The list is
 * small enough (a business's own catalogue) to filter in the browser with
 * the same matcher the document form's picker uses.
 */
export function ProductListClient({
  products: initial,
  canManage,
  openCreate = false,
}: {
  products: ProductView[];
  canManage: boolean;
  /** Arriving at `?new=1` opens the add dialog. */
  openCreate?: boolean;
}) {
  const router = useRouter();
  const { dict, tag } = useI18n();
  const L = dict.products.list;
  const [products, setProducts] = useState(initial);
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [creating, setCreating] = useState(openCreate);
  const [editing, setEditing] = useState<ProductView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const archivedCount = products.filter((p) => !p.active).length;
  const visible = useMemo(() => {
    const pool = showArchived ? products : products.filter((p) => p.active);
    return query.trim() ? searchProducts(pool, query, pool.length) : pool;
  }, [products, query, showArchived]);

  function upsert(p: ProductView) {
    setProducts((prev) => {
      const next = prev.some((x) => x.id === p.id) ? prev.map((x) => (x.id === p.id ? p : x)) : [...prev, p];
      return next.sort((a, b) => a.name.localeCompare(b.name));
    });
    startTransition(() => router.refresh());
  }

  function closeCreate(open: boolean) {
    setCreating(open);
    if (!open && openCreate) router.replace("/outbound/products", { scroll: false });
  }

  async function toggleActive(p: ProductView) {
    setPendingId(p.id);
    setError(null);
    try {
      const result = await setProductActive(p.id, !p.active);
      if (result.ok) upsert(result.product);
      else setError(L.actionFailed);
    } catch {
      setError(L.actionFailed);
    } finally {
      setPendingId(null);
    }
  }

  const addButton = canManage ? (
    <Button size="sm" onClick={() => setCreating(true)} data-highlight="products-add">
      <Plus className="me-1 h-4 w-4" />
      {products.length === 0 ? L.emptyCta : L.add}
    </Button>
  ) : null;

  const dialogs = (
    <>
      {creating && (
        <ProductFormDialog open onOpenChange={closeCreate} onSaved={upsert} />
      )}
      {editing && (
        <ProductFormDialog
          key={editing.id}
          open
          product={editing}
          onOpenChange={(open) => !open && setEditing(null)}
          onSaved={upsert}
        />
      )}
    </>
  );

  if (products.length === 0) {
    return (
      <>
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <Package className="h-8 w-8 text-slate-400" />
            <h2 className="text-base font-semibold text-slate-800">{L.emptyTitle}</h2>
            <p className="mx-auto max-w-md text-sm text-slate-500">{L.emptyBody}</p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {addButton}
              {canManage && (
                <Button asChild variant="outline" size="sm">
                  <Link href="/outbound/products/import">
                    <Upload className="me-2 h-4 w-4" />
                    {L.importCta}
                  </Link>
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
        {dialogs}
      </>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={L.searchPlaceholder}
            className="ps-9"
            aria-label={L.searchPlaceholder}
          />
        </div>
        {query.trim() && (
          <Button variant="ghost" size="sm" onClick={() => setQuery("")}>
            <X className="me-1 h-4 w-4" />
            {L.clear}
          </Button>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <a href="/api/products/export?format=csv" download>
              <Download className="me-1 h-4 w-4" />
              {L.exportCsv}
            </a>
          </Button>
          <Button asChild variant="outline" size="sm">
            <a href="/api/products/export?format=xlsx" download>
              <Download className="me-1 h-4 w-4" />
              {L.exportXlsx}
            </a>
          </Button>
          {canManage && (
            <Button asChild variant="outline" size="sm">
              <Link href="/outbound/products/import">
                <Upload className="me-1 h-4 w-4" />
                {L.importCta}
              </Link>
            </Button>
          )}
          {addButton}
        </div>
      </div>

      {archivedCount > 0 && (
        <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-muted-foreground">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-slate-300"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
          />
          {L.showArchived} ({archivedCount})
        </label>
      )}

      {error && (
        <div className="rounded-md bg-red-50 p-2 text-sm text-red-700" role="alert">
          {error}
        </div>
      )}

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{L.cols.name}</TableHead>
                <TableHead>{L.cols.sku}</TableHead>
                <TableHead className="text-end">{L.cols.price}</TableHead>
                <TableHead>{L.cols.unit}</TableHead>
                <TableHead>{L.cols.kind}</TableHead>
                {canManage && <TableHead className="w-24 text-end">{L.actions}</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={canManage ? 6 : 5} className="h-24 text-center text-sm text-muted-foreground">
                    {L.noResults}
                  </TableCell>
                </TableRow>
              ) : (
                visible.map((p) => {
                  const both = priceBothWays(p, STATUTORY_VAT_RATE);
                  return (
                    <TableRow key={p.id} className={p.active ? undefined : "opacity-60"}>
                      <TableCell className="font-medium">
                        <div className="flex flex-wrap items-center gap-2">
                          {canManage ? (
                            <button
                              type="button"
                              className="text-start text-primary hover:underline"
                              onClick={() => setEditing(p)}
                            >
                              {p.name}
                            </button>
                          ) : (
                            <span>{p.name}</span>
                          )}
                          {!p.active && <Badge variant="secondary">{L.archived}</Badge>}
                        </div>
                        {p.description && (
                          <p className="mt-0.5 line-clamp-1 text-xs font-normal text-muted-foreground">
                            {p.description}
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground" dir="ltr">
                        {p.sku ?? "—"}
                        {p.barcode && <div>{p.barcode}</div>}
                      </TableCell>
                      <TableCell className="text-end tabular-nums">
                        {both ? (
                          <>
                            <div>
                              {money(p.priceIncludesVat ? both.withVat : both.beforeVat, p.currency, tag)}{" "}
                              <span className="text-xs text-muted-foreground">
                                {p.priceIncludesVat ? L.withVat : L.beforeVat}
                              </span>
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {money(p.priceIncludesVat ? both.beforeVat : both.withVat, p.currency, tag)}{" "}
                              {p.priceIncludesVat ? L.beforeVat : L.withVat}
                            </div>
                          </>
                        ) : (
                          <span className="text-sm text-muted-foreground">{L.noPrice}</span>
                        )}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">{p.unit ?? "—"}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{L.kinds[p.kind]}</TableCell>
                      {canManage && (
                        <TableCell className="text-end">
                          <div className="flex justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => setEditing(p)}
                              aria-label={`${L.edit}: ${p.name}`}
                              title={L.edit}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              disabled={pendingId === p.id}
                              onClick={() => toggleActive(p)}
                              aria-label={`${p.active ? L.archive : L.restore}: ${p.name}`}
                              title={p.active ? L.archive : L.restore}
                            >
                              {p.active ? <Archive className="h-4 w-4" /> : <ArchiveRestore className="h-4 w-4" />}
                            </Button>
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <p className="text-sm text-muted-foreground">
        {format(L.totalCount, { count: visible.length })}
      </p>
      {dialogs}
    </div>
  );
}

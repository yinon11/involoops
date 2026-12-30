"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ChevronDown, ChevronUp, Loader2 } from "lucide-react";
import {
  createProduct,
  updateProduct,
  type ProductSaveResult,
  type ProductView,
} from "@/features/generator/actions/product-actions";
import { STATUTORY_VAT_RATE } from "@/lib/documents/vat";
import { format } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/client";
import {
  PRODUCT_LIMITS,
  parsePrice,
  priceBothWays,
  type ProductKindValue,
} from "@/lib/products/rules";

export const PRODUCT_CURRENCIES = ["ILS", "USD", "EUR", "GBP"] as const;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Present when editing; absent when creating. */
  product?: ProductView;
  /** Prefill for a new item (e.g. the text typed in a document line). */
  initial?: { name?: string; unitPrice?: string; currency?: string };
  onSaved: (product: ProductView) => void;
}

/**
 * Create / edit one saved item. Name and price are up front; the codes and
 * the rest sit behind "More details", since most businesses here sell
 * services and never need a SKU or a barcode.
 */
export function ProductFormDialog({ open, onOpenChange, product, initial, onSaved }: Props) {
  const { dict } = useI18n();
  const L = dict.products.form;
  const editing = Boolean(product);

  const [name, setName] = useState(product?.name ?? initial?.name ?? "");
  const [price, setPrice] = useState(product?.unitPrice ?? initial?.unitPrice ?? "");
  const [includesVat, setIncludesVat] = useState(product?.priceIncludesVat ?? false);
  const [currency, setCurrency] = useState(product?.currency ?? initial?.currency ?? "ILS");
  const [description, setDescription] = useState(product?.description ?? "");
  const [sku, setSku] = useState(product?.sku ?? "");
  const [barcode, setBarcode] = useState(product?.barcode ?? "");
  const [unit, setUnit] = useState(product?.unit ?? "");
  const [kind, setKind] = useState<ProductKindValue>(product?.kind ?? "service");
  const [showMore, setShowMore] = useState(
    Boolean(product?.description || product?.sku || product?.barcode || product?.unit || product?.kind === "goods"),
  );
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const parsedPrice = parsePrice(price);
  const both =
    parsedPrice && parsedPrice !== ""
      ? priceBothWays({ unitPrice: parsedPrice, priceIncludesVat: includesVat }, STATUTORY_VAT_RATE)
      : null;

  function explain(result: Exclude<ProductSaveResult, { ok: true }>): string[] {
    if (result.error === "validation") return result.fields.map((f) => L.errors[f] ?? L.errors.generic);
    return [L.errors[result.error] ?? L.errors.generic];
  }

  async function save() {
    if (!name.trim()) {
      setErrors([L.errors.name_required]);
      return;
    }
    setSaving(true);
    setErrors([]);
    try {
      const fields = {
        name,
        unitPrice: price.trim() === "" ? null : price,
        priceIncludesVat: includesVat,
        currency,
        description,
        sku,
        barcode,
        unit,
        kind,
      };
      const result = product ? await updateProduct(product.id, fields) : await createProduct(fields);
      if (!result.ok) {
        setErrors(explain(result));
        if (result.error !== "validation" || result.fields.some((f) => f !== "name_required" && f !== "price_invalid")) {
          setShowMore(true);
        }
        return;
      }
      onSaved(result.product);
      onOpenChange(false);
    } catch {
      setErrors([L.errors.generic]);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? L.editTitle : L.createTitle}</DialogTitle>
          <DialogDescription>{L.description}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="product-name">{L.name}</Label>
            <Input
              id="product-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={PRODUCT_LIMITS.name}
              autoFocus
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="product-price">{L.price}</Label>
              <Input
                id="product-price"
                inputMode="decimal"
                dir="ltr"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>{L.priceMode}</Label>
              <Select
                value={includesVat ? "with" : "before"}
                onValueChange={(v) => setIncludesVat(v === "with")}
              >
                <SelectTrigger aria-label={L.priceMode}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="before">{L.beforeVat}</SelectItem>
                  <SelectItem value="with">{L.includesVat}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>{L.currency}</Label>
              <Select value={currency} onValueChange={setCurrency}>
                <SelectTrigger aria-label={L.currency}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PRODUCT_CURRENCIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {both && (
            <p className="text-xs text-muted-foreground" dir="auto">
              {format(L.priceHint, {
                before: both.beforeVat.toFixed(2),
                with: both.withVat.toFixed(2),
                rate: STATUTORY_VAT_RATE,
              })}
            </p>
          )}

          <button
            type="button"
            onClick={() => setShowMore((v) => !v)}
            className="flex items-center gap-1 text-sm text-violet-700 hover:underline"
            aria-expanded={showMore}
          >
            {showMore ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            {showMore ? L.fewerDetails : L.moreDetails}
          </button>

          {showMore && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="product-description">{L.lineDescription}</Label>
                <Input
                  id="product-description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={PRODUCT_LIMITS.description}
                />
                <p className="text-xs text-muted-foreground">{L.lineDescriptionHint}</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="product-sku">{L.sku}</Label>
                  <Input
                    id="product-sku"
                    dir="ltr"
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    maxLength={PRODUCT_LIMITS.sku}
                  />
                  <p className="text-xs text-muted-foreground">{L.skuHint}</p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="product-barcode">{L.barcode}</Label>
                  <Input
                    id="product-barcode"
                    dir="ltr"
                    inputMode="numeric"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="product-unit">{L.unit}</Label>
                  <Input
                    id="product-unit"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    placeholder={L.unitPh}
                    maxLength={PRODUCT_LIMITS.unit}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>{L.kind}</Label>
                  <Select value={kind} onValueChange={(v) => setKind(v as ProductKindValue)}>
                    <SelectTrigger aria-label={L.kind}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="service">{dict.products.list.kinds.service}</SelectItem>
                      <SelectItem value="goods">{dict.products.list.kinds.goods}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          )}

          {errors.length > 0 && (
            <div className="space-y-1 rounded-md bg-red-50 p-2 text-sm text-red-700" role="alert">
              {errors.map((e) => (
                <p key={e}>{e}</p>
              ))}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            {L.cancel}
          </Button>
          <Button onClick={save} disabled={!name.trim() || saving}>
            {saving && <Loader2 className="me-1 h-4 w-4 animate-spin" />}
            {saving ? L.saving : editing ? L.save : L.create}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

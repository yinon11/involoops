"use client";

import { useId, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { Input } from "@/components/ui/input";
import type { ProductView } from "@/features/generator/actions/product-actions";
import { format } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/client";
import { productMatchRank, productNameKey, searchProducts } from "@/lib/products/rules";

const MAX_RESULTS = 8;

interface Props {
  value: string;
  onChange: (text: string) => void;
  products: ProductView[];
  /** A saved item was chosen for this line. */
  onPick: (product: ProductView) => void;
  /** Offer "save as an item" for the typed text. Absent when the user may not manage items. */
  onSaveAsItem?: (name: string) => void;
  placeholder: string;
  maxLength: number;
  className?: string;
  voiceField?: string;
  highlight?: string;
}

/**
 * The description box of a document line, with the account's saved items
 * underneath it. It stays a plain text box: nothing is filled in until the
 * user picks a row, and typing never searches-and-replaces what they wrote.
 *
 * A barcode scanner types the whole code and presses Enter, so Enter on an
 * exact SKU / barcode match picks that item without any arrow keys.
 */
export function ProductLineInput({
  value,
  onChange,
  products,
  onPick,
  onSaveAsItem,
  placeholder,
  maxLength,
  className,
  voiceField,
  highlight,
}: Props) {
  const { dict } = useI18n();
  const L = dict.products.picker;
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const query = value.trim();
  const results = open ? searchProducts(products, query, MAX_RESULTS) : [];
  const exactName =
    query !== "" && products.some((p) => productNameKey(p.name) === productNameKey(query));
  const canSave = Boolean(onSaveAsItem) && query.length >= 2 && !exactName;
  const rowCount = results.length + (canSave ? 1 : 0);
  const visible = open && rowCount > 0;

  function pick(product: ProductView) {
    onPick(product);
    setOpen(false);
    setActive(-1);
  }

  function choose(index: number) {
    if (index < results.length) pick(results[index]);
    else if (canSave) {
      setOpen(false);
      setActive(-1);
      onSaveAsItem?.(query);
    }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!visible) {
        setOpen(true);
        return;
      }
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((prev) => (prev + step + rowCount + (prev < 0 && step < 0 ? 1 : 0)) % rowCount);
      return;
    }
    if (e.key === "Escape") {
      if (visible) {
        e.preventDefault();
        setOpen(false);
        setActive(-1);
      }
      return;
    }
    if (e.key === "Enter" && visible) {
      if (active >= 0) {
        e.preventDefault();
        choose(active);
      } else if (results[0] && productMatchRank(results[0], query) === 0) {
        e.preventDefault();
        pick(results[0]);
      }
    }
  }

  function priceLabel(p: ProductView): string {
    if (p.unitPrice == null) return L.noPrice;
    return `${Number(p.unitPrice).toLocaleString(undefined, { maximumFractionDigits: 2 })} ${p.currency} · ${
      p.priceIncludesVat ? L.inclVat : L.beforeVat
    }`;
  }

  return (
    <div className={`relative ${className ?? ""}`}>
      <Input
        role="combobox"
        aria-expanded={visible}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={visible && active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        placeholder={placeholder}
        value={value}
        maxLength={maxLength}
        onChange={(e) => {
          onChange(e.target.value);
          // Only while the user is typing here: the help agent fills this
          // box from outside, and a list opened then would never close.
          setOpen(document.activeElement === e.target);
          setActive(-1);
        }}
        onFocus={() => {
          if (blurTimer.current) clearTimeout(blurTimer.current);
          setOpen(true);
        }}
        onBlur={() => {
          // Let a click on a row land before the list goes away.
          blurTimer.current = setTimeout(() => {
            setOpen(false);
            setActive(-1);
          }, 120);
        }}
        onKeyDown={onKeyDown}
        data-voice-field={voiceField}
        data-highlight={highlight}
      />
      {visible && (
        <ul
          id={listId}
          role="listbox"
          aria-label={L.heading}
          className="absolute start-0 top-full z-30 mt-1 max-h-72 w-full min-w-[min(22rem,85vw)] overflow-auto rounded-md border border-slate-200 bg-white py-1 text-sm shadow-lg"
        >
          {results.map((p, i) => (
            <li
              key={p.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={active === i}
              // mousedown, not click: the input must not lose focus first.
              onMouseDown={(e) => {
                e.preventDefault();
                pick(p);
              }}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-center justify-between gap-3 px-3 py-1.5 ${
                active === i ? "bg-violet-50" : ""
              }`}
            >
              <span className="min-w-0">
                <span className="block truncate font-medium" dir="auto">
                  {p.name}
                </span>
                {p.sku && (
                  <span className="block truncate text-xs text-muted-foreground" dir="ltr">
                    {p.sku}
                  </span>
                )}
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">{priceLabel(p)}</span>
            </li>
          ))}
          {canSave && (
            <li
              id={`${listId}-${results.length}`}
              role="option"
              aria-selected={active === results.length}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(results.length);
              }}
              onMouseEnter={() => setActive(results.length)}
              className={`flex cursor-pointer items-center gap-2 px-3 py-1.5 text-violet-700 ${
                results.length > 0 ? "border-t border-slate-100" : ""
              } ${active === results.length ? "bg-violet-50" : ""}`}
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span className="truncate" dir="auto">
                {format(L.saveAsItem, { name: query })}
              </span>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

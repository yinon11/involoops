"use client";

import { useMemo, useState, type ReactNode } from "react";
import * as Menu from "@radix-ui/react-dropdown-menu";
import {
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type RowSelectionState,
  type SortingState,
  type VisibilityState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Columns3, Download, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmt } from "@/lib/admin-console/i18n";
import { useAC } from "./context";
import { AcButton, EmptyState } from "./ui";
import { csvCell } from "@/lib/spreadsheet-safety";

/**
 * Column metadata the console's tables understand.
 *  - `label`: header text, also used in the column chooser and CSV header.
 *  - `csv`: plain-text value for export (cells often render badges).
 *  - `align: "end"`: numbers and amounts — logical, so it flips in RTL.
 */
declare module "@tanstack/react-table" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData, TValue> {
    label?: string;
    csv?: (row: TData) => string | number;
    align?: "end";
    /** Can't be hidden from the column chooser. */
    pinned?: boolean;
  }
}

export interface BulkAction<T> {
  label: string;
  icon?: ReactNode;
  onRun: (rows: T[]) => void;
}

export function DataTable<T>({
  data,
  columns,
  getRowId,
  onRowClick,
  rowClassName,
  bulkActions,
  toolbar,
  pageSize = 25,
  csvName = "export",
  initialHidden,
  emptyAction,
  selectable = true,
  maxHeight = "calc(100vh - 260px)",
}: {
  data: T[];
  columns: ColumnDef<T, unknown>[];
  getRowId: (row: T) => string;
  onRowClick?: (row: T) => void;
  /** Extra classes for a row, e.g. to tint rows that need attention. */
  rowClassName?: (row: T) => string | undefined;
  bulkActions?: BulkAction<T>[];
  toolbar?: ReactNode;
  pageSize?: number;
  csvName?: string;
  initialHidden?: string[];
  emptyAction?: ReactNode;
  selectable?: boolean;
  maxHeight?: string;
}) {
  const { t, f, themeClass, dir } = useAC();
  const [sorting, setSorting] = useState<SortingState>([]);
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [visibility, setVisibility] = useState<VisibilityState>(
    () => Object.fromEntries((initialHidden ?? []).map((k) => [k, false])),
  );

  const allColumns = useMemo<ColumnDef<T, unknown>[]>(() => {
    if (!selectable) return columns;
    return [
      {
        id: "_select",
        size: 36,
        enableSorting: false,
        meta: { pinned: true },
        header: ({ table }) => (
          <input
            type="checkbox"
            aria-label="Select all on this page"
            className="size-4 accent-[var(--ac-accent)]"
            checked={table.getIsAllPageRowsSelected()}
            ref={(el) => {
              if (el) el.indeterminate = table.getIsSomePageRowsSelected();
            }}
            onChange={table.getToggleAllPageRowsSelectedHandler()}
          />
        ),
        cell: ({ row }) => (
          <input
            type="checkbox"
            aria-label="Select row"
            className="size-4 accent-[var(--ac-accent)]"
            checked={row.getIsSelected()}
            onClick={(e) => e.stopPropagation()}
            onChange={row.getToggleSelectedHandler()}
          />
        ),
      },
      ...columns,
    ];
  }, [columns, selectable]);

  const table = useReactTable({
    data,
    columns: allColumns,
    getRowId,
    state: { sorting, rowSelection, columnVisibility: visibility },
    onSortingChange: setSorting,
    onRowSelectionChange: setRowSelection,
    onColumnVisibilityChange: setVisibility,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize } },
    enableRowSelection: selectable,
  });

  const selected = table.getSelectedRowModel().rows.map((r) => r.original);
  const { pageIndex } = table.getState().pagination;
  const total = table.getPrePaginationRowModel().rows.length;
  const from = total === 0 ? 0 : pageIndex * pageSize + 1;
  const to = Math.min(total, (pageIndex + 1) * pageSize);

  const exportCsv = (rows: T[]) => {
    const cols = table.getVisibleLeafColumns().filter((c) => c.id !== "_select");
    // Formula-escaped and quoted: rows hold user-supplied names and emails.
    const esc = csvCell;
    const lines = [
      cols.map((c) => esc(c.columnDef.meta?.label ?? c.id)).join(","),
      ...rows.map((r) =>
        cols
          .map((c) => {
            const m = c.columnDef.meta;
            if (m?.csv) return esc(m.csv(r));
            const acc = (c.columnDef as { accessorKey?: string }).accessorKey;
            return esc(acc ? (r as Record<string, unknown>)[acc] : "");
          })
          .join(","),
      ),
    ];
    // BOM so Excel opens Hebrew correctly.
    const blob = new Blob(["﻿" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${csvName}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="overflow-hidden rounded-lg border border-ac-border bg-ac-surface">
      {/* Toolbar — swaps to the bulk bar while rows are selected. */}
      <div className="flex min-h-12 flex-wrap items-center gap-2 border-b border-ac-border px-3 py-2">
        {selected.length > 0 ? (
          <>
            <span className="text-sm font-medium">{fmt(t.businesses.selected, { n: selected.length })}</span>
            <AcButton size="sm" variant="ghost" onClick={() => table.resetRowSelection()}>
              <X /> {t.businesses.clear}
            </AcButton>
            <div className="ms-auto flex flex-wrap gap-2">
              <AcButton size="sm" onClick={() => exportCsv(selected)}>
                <Download /> {t.businesses.bulkExport}
              </AcButton>
              {bulkActions?.map((b) => (
                <AcButton key={b.label} size="sm" onClick={() => b.onRun(selected)}>
                  {b.icon} {b.label}
                </AcButton>
              ))}
            </div>
          </>
        ) : (
          <>
            {toolbar}
            <div className="ms-auto flex gap-2">
              <Menu.Root dir={dir}>
                <Menu.Trigger asChild>
                  <AcButton size="sm">
                    <Columns3 /> {t.businesses.columns}
                  </AcButton>
                </Menu.Trigger>
                <Menu.Portal>
                  <Menu.Content
                    align="end"
                    sideOffset={4}
                    className={cn(themeClass, "z-50 min-w-48 rounded-lg border border-ac-border bg-ac-surface p-1 text-ac-text shadow-lg")}
                  >
                    {table
                      .getAllLeafColumns()
                      .filter((c) => !c.columnDef.meta?.pinned)
                      .map((c) => (
                        <Menu.CheckboxItem
                          key={c.id}
                          checked={c.getIsVisible()}
                          onCheckedChange={(v) => c.toggleVisibility(!!v)}
                          onSelect={(e) => e.preventDefault()}
                          className="flex h-8 cursor-pointer items-center gap-2 rounded px-2 text-sm outline-none data-[highlighted]:bg-ac-hover"
                        >
                          <span className="flex size-4 items-center justify-center rounded border border-ac-border">
                            <Menu.ItemIndicator>
                              <span className="block size-2.5 rounded-sm bg-ac-accent" />
                            </Menu.ItemIndicator>
                          </span>
                          {c.columnDef.meta?.label ?? c.id}
                        </Menu.CheckboxItem>
                      ))}
                  </Menu.Content>
                </Menu.Portal>
              </Menu.Root>
              <AcButton size="sm" onClick={() => exportCsv(table.getPrePaginationRowModel().rows.map((r) => r.original))}>
                <Download /> {t.businesses.exportCsv}
              </AcButton>
            </div>
          </>
        )}
      </div>

      {total === 0 ? (
        <EmptyState title={t.businesses.empty} action={emptyAction} />
      ) : (
        <div className="overflow-auto" style={{ maxHeight }}>
          <table className="w-full border-separate border-spacing-0 text-[13px]">
            <thead>
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id}>
                  {hg.headers.map((h) => {
                    const meta = h.column.columnDef.meta;
                    const sort = h.column.getIsSorted();
                    const canSort = h.column.getCanSort();
                    return (
                      <th
                        key={h.id}
                        scope="col"
                        aria-sort={sort === "asc" ? "ascending" : sort === "desc" ? "descending" : undefined}
                        style={{ width: h.column.columnDef.size !== 150 ? h.column.columnDef.size : undefined }}
                        className={cn(
                          "sticky top-0 z-10 border-b border-ac-border bg-ac-surface-2 px-3 py-2 text-xs font-semibold whitespace-nowrap text-ac-muted",
                          meta?.align === "end" ? "text-end" : "text-start",
                        )}
                      >
                        {h.isPlaceholder ? null : canSort ? (
                          <button
                            onClick={h.column.getToggleSortingHandler()}
                            className={cn("inline-flex items-center gap-1 hover:text-ac-text", meta?.align === "end" && "flex-row-reverse")}
                          >
                            {flexRender(h.column.columnDef.header, h.getContext())}
                            {sort === "asc" ? <ArrowUp className="size-3" /> : sort === "desc" ? <ArrowDown className="size-3" /> : null}
                          </button>
                        ) : (
                          flexRender(h.column.columnDef.header, h.getContext())
                        )}
                      </th>
                    );
                  })}
                </tr>
              ))}
            </thead>
            <tbody>
              {table.getRowModel().rows.map((row) => (
                <tr
                  key={row.id}
                  onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                  onKeyDown={
                    onRowClick
                      ? (e) => {
                          if (e.key === "Enter") onRowClick(row.original);
                        }
                      : undefined
                  }
                  tabIndex={onRowClick ? 0 : undefined}
                  data-selected={row.getIsSelected() || undefined}
                  className={cn(
                    "group",
                    onRowClick && "cursor-pointer",
                    "hover:bg-ac-hover data-[selected]:bg-ac-accent-soft",
                    rowClassName?.(row.original),
                  )}
                >
                  {row.getVisibleCells().map((cell) => (
                    <td
                      key={cell.id}
                      className={cn(
                        "h-10 border-b border-ac-border px-3 whitespace-nowrap",
                        cell.column.columnDef.meta?.align === "end" && "text-end tabular-nums",
                      )}
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Pager. Prev/next only — the real API is cursor-paginated, so there is no "jump to page 7". */}
      <div className="flex items-center justify-between gap-2 border-t border-ac-border px-3 py-2 text-xs text-ac-muted">
        <span>{fmt(t.businesses.showing, { from: f.int(from), to: f.int(to), total: f.int(total) })}</span>
        <div className="flex gap-1">
          <AcButton size="sm" variant="ghost" disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}>
            <ChevronLeft className="rtl:rotate-180" /> {t.businesses.prev}
          </AcButton>
          <AcButton size="sm" variant="ghost" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}>
            {t.businesses.next} <ChevronRight className="rtl:rotate-180" />
          </AcButton>
        </div>
      </div>
    </div>
  );
}

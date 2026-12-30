import {
  pgTable,
  uuid,
  varchar,
  text,
  numeric,
  boolean,
  timestamp,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import { users } from "./users";

/**
 * Saved items ("פריטים") a business puts on its outbound documents.
 *
 * A product is a shortcut for filling a document line, not inventory:
 * no stock, no cost price. Picking one copies its text and price onto
 * the line (`OutboundLineItem`), so editing or archiving a product never
 * changes a document that already exists.
 *
 * Scoped to one account by `user_id`, like `customers`.
 */
export const PRODUCT_KINDS = ["service", "goods"] as const;
export type ProductKind = (typeof PRODUCT_KINDS)[number];

export const products = pgTable(
  "products",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** What the search matches first. Not unique: two sizes can share a name. */
    name: varchar({ length: 255 }).notNull(),
    /** Longer text printed on the document line. Null means "use the name". */
    description: text(),
    /**
     * The business's own code (מק"ט). 20 characters is the width of the
     * internal-SKU field in the ITA uniform structure (D110 1259 / M100 1455).
     * Never printed on a document.
     */
    sku: varchar({ length: 20 }),
    /** EAN / UPC / GTIN: digits only, check digit validated on write. */
    barcode: varchar({ length: 14 }),
    /** Null means "no saved price — ask each time". */
    unitPrice: numeric("unit_price", { precision: 12, scale: 2 }),
    /**
     * Whether `unitPrice` already contains VAT. Document lines are always
     * before VAT, so the picker converts (see `lineUnitPriceFor`).
     */
    priceIncludesVat: boolean("price_includes_vat").notNull().default(false),
    currency: varchar({ length: 3 }).notNull().default("ILS"),
    /** Unit of measure as free text: hour, unit, kg, month. */
    unit: varchar({ length: 20 }),
    kind: varchar({ length: 16 }).$type<ProductKind>().notNull().default("service"),
    /** Archived products stay in the table but leave the picker. */
    active: boolean().notNull().default(true),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("products_user_id_sku_idx")
      // Case-insensitive: "ts-blk" and "TS-BLK" are the same item.
      .on(table.userId, sql`lower(${table.sku})`)
      .where(sql`${table.sku} IS NOT NULL`),
    uniqueIndex("products_user_id_barcode_idx")
      .on(table.userId, table.barcode)
      .where(sql`${table.barcode} IS NOT NULL`),
    index("products_user_id_name_idx").on(table.userId, table.name),
  ],
);

export const productsRelations = relations(products, ({ one }) => ({
  user: one(users, {
    fields: [products.userId],
    references: [users.id],
  }),
}));

export type ProductRow = typeof products.$inferSelect;

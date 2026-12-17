import {
  pgTable,
  uuid,
  varchar,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { users } from "./users";

/**
 * A business's own subject and body for the email that carries an issued
 * document to its customer. One row per account per language; no row means
 * the app's default text (`outbound.sendModal.defaultSubject` / `defaultBody`).
 *
 * Not to be confused with `email_templates`, which holds InvoLoops' own
 * system and funnel mail. Read through
 * `src/lib/outbound/invoice-email-template.ts`, never directly.
 */
export const outboundEmailTemplates = pgTable(
  "outbound_email_templates",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Language of the document being sent: "he" or "en". */
    locale: varchar({ length: 8 }).notNull(),
    subject: varchar({ length: 200 }).notNull(),
    body: text().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("outbound_email_templates_user_locale_idx").on(
      table.userId,
      table.locale,
    ),
  ],
);

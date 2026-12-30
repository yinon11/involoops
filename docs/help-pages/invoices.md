# Invoices (page key: invoices, route /invoices)
Purpose: every supplier invoice and receipt you kept, pending, approved or rejected, with search, filters and bulk actions. Title "All Invoices" ("כל החשבוניות"). Your own issued documents are under Income, Documents issued, not here.
Where: Invoices ("חשבוניות") in the sidebar.

## Tabs and filters
- Tabs **All**, **Expenses**, **Income** (income = invoices from vendors marked as income sources), each with a count.
- Search by invoice number, and filters for vendor, status (pending, approved, rejected, processing), invoice month, and accountant ("Sent to accountant" / "Not sent to accountant").
- **Export Excel** ("ייצוא לאקסל") downloads the rows as filtered.

## The table
Date, vendor, amount, VAT, currency, invoice number (with a copy button), uploaded date, status, and two buttons:
- **Re-run** ("חילוץ מחדש"): reads the file again with AI and moves the invoice back to Pending. It uses a slot of the monthly allowance.
- **Watch** (the eye): opens the invoice in a new tab.
Click a pending status to open it in the Pending queue. A "Fixed asset?" badge marks a purchase that may be equipment (see the invoice page).

## Selecting rows
Tick rows, or the top box for the rows on this page; **Select all (N)** then selects every row that matches the filters, not only this page. With rows selected:
- **Approve pending (N)** ("אשר ממתינים") approves the pending ones among them.
- **Bulk** actions: mark **Sent to accountant** ("נשלח לרו״ח") or **Not sent to accountant**. Use it to track what you already handed over.
- **Clear selection**.

Common questions: "I uploaded and nothing shows" (it's processing or in Pending); "some weren't marked as sent to the accountant" (the top box selects only the rows on screen; use Select all (N) for all matching rows); "can I delete one" (yes, from its page).
Go next: invoice-detail, upload, pending, vendors.

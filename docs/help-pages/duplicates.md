# Duplicates (page key: duplicates, route /duplicates)
Purpose: catch the same supplier invoice recorded twice, so you don't count or pay it twice. Title "Duplicate Finder" ("מאתר כפילויות").
Where: Expenses, Duplicates ("כפילויות").

## How invoices are grouped
Invoices land in one group when they share the same vendor, amount and date, or the same invoice number. The top line says how many groups and invoices were found.

## Each group
- Two invoices side by side, each with its file, upload date, status (approved, pending, rejected), invoice date, amount, VAT and description. With more than two in a group, the **First** and **Second** pickers choose which pair to compare.
- **Open** opens an invoice in a new tab.
- **Delete** removes that invoice and its file for good, after you confirm.
- **Not duplicates** ("לא כפילויות") / **Not duplicates — keep all** ("לא כפילויות — שמור הכול"): they really are separate bills. The group stops showing, and any of them still pending is approved at the same time.

When nothing is grouped: "No duplicates found".

## Good to know
At upload time the app also warns "Possible duplicate: another invoice has the same number". The Home page counts possible duplicates under "Needs your attention".

Common questions: "can I keep both" (yes, Not duplicates); "which one should I delete" (usually the newer upload; compare the two files first).
Go next: pending, invoices.

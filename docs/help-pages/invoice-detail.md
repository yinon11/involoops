# Supplier invoice page (page key: invoice-detail, route /invoices/<id>)
Purpose: one expense invoice: the file, the details read from it, and its history.

## Top
Vendor name (or "not linked yet"), invoice date, and status. A rejected invoice shows the rejection reason. If the vendor is wrong, **Change vendor** opens the vendor panel: type a name and **Save vendor**, or pick an existing vendor and **Use selected**.
If the invoice falls in a locked period, it shows "Period Locked" and can't be changed.

## Document Preview
The original file. On a phone, tap to open it; "Open in a new tab" works everywhere.

## Invoice Details
Vendor, category, date, invoice number, amount, VAT, currency, type (expense or income), description, the month it was added, the upload time, how it was read and how sure the app is.
- **Edit** ("עריכה"): change the date, number, amount, currency, VAT, type and description, then **Save**.
- **Sent to accountant** ("נשלח לרו״ח"): a switch for your own tracking of what you handed over.
- **Delete invoice**: removes the invoice and its file for good, after you confirm.

## Fixed asset
When the purchase looks like equipment, a banner asks "Detected as fixed asset — add to annual depreciation schedule?". **Yes, add to depreciation** adds it to the fixed assets in VAT estimates (written off over 3 years); **No, treat as expense** keeps it a regular expense.

## Audit Log
Every change: created, read by AI, edited, approved, rejected, read again.

Go next: invoices, pending, vendors, tax-estimates.

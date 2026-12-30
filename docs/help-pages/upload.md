# Add expense (page key: upload, route /invoices/upload)
Purpose: add supplier invoices and receipts you paid (expenses). The app reads each one and puts it in Pending for you to check and approve. Title "Upload Invoices" ("העלאת חשבוניות").
IRON RULE: Supplier invoices (expenses) can be added on ANY page just by dragging the file(s) onto the window; no menu, button or navigation needed. The app takes the files, starts the upload and opens this page to show progress. Always mention this first when someone asks how to upload or add an invoice or expense, then the other ways.
Where: New, Expense; the Add expense button on a phone; or drop files on any page.

## Three ways in
1. **Drag and drop anywhere** in the app, or onto the box on this page (upload-dropzone), or click the box to choose files. PDF, PNG, JPEG, WebP, TIFF, or a ZIP holding several invoices. Up to 25 MB a file. Several files at once are fine.
2. **Send invoices by email** ("שליחת חשבוניות באימייל") (upload-email): forward a supplier's email with the invoice attached to your personal forwarding address, and it is added automatically. The address shows on this card once you reserve it in Settings, Billing tab, "Email invoice forwarding". To forward from another inbox of yours, add that address under "Forward from another email" in the same place.
3. **The API or MCP**, for programs (see API keys).

## While it uploads
"Recently Processed" lists each file with its progress: Uploading, Extracting invoice data, Complete, Failed. When done it shows vendor, date, total and VAT, and either "Pending review" or "Auto-approved" (for vendors you set to auto-approve). Buttons: **View in pending**, **View invoice**, and for a likely repeat "Possible duplicate: another invoice has the same number" with **View existing invoice**. A ZIP can be stopped with **Stop**; files not started yet are skipped. **Clear list** empties the list (not the invoices).
A multi-page PDF holding several receipts can be split later in Pending with **Split**.

## What happens next
The app reads vendor, date, amount, VAT, currency and invoice number. Nothing counts as an expense until you approve it in Pending. Expenses don't need any Tax Authority approval; that is only for documents you issue.

## The monthly limit
Reading invoices uses AI. Each account gets 10 a month free. Every upload counts, including emailed invoices, duplicates, files that can't be read, and each Re-generate. When used up, uploads say "Monthly invoice limit reached". Add your own Claude API key in Settings, Billing tab, and the limit becomes 500 a month, paid to Anthropic directly. Otherwise it resets at the start of next month. Issuing your own documents is never limited by this.
If your own key can't use the model we need, a message offers **Use platform key & retry** (it uses the monthly free allowance) or managing your key.

Common questions: "where did my invoice go" (Pending, until you approve it); "a photo came out wrong" (fix the fields in Pending before approving; text PDFs read best); "can I upload a ZIP" (yes).
Go next: pending, duplicates, settings.

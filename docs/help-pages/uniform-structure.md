# Uniform Structure export (page key: uniform-structure, route /outbound/uniform-structure)
Purpose: files in the Tax Authority's official formats, for your accountant or for a tax audit: the Uniform Structure ("מבנה אחיד") of the documents you issued, its printed reports, and the monthly PCN874 VAT file for sales.
Where: Taxes, Uniform Structure ("מבנה אחיד").
If your business details aren't saved yet, the page asks you to complete them first, with a button to Business details.

## New export ("ייצוא חדש")
- Choose **Period start** and **Period end**. The period can't be longer than two years.
- **Generate export** ("הפק ייצוא") builds INI.TXT and BKMVDATA.TXT in the Tax Authority's format (version 1.31). When it's done, **Download ZIP**.
- **Print §2.6** and **Print Appendix 4 §5.4**: the printed summary reports the format requires, for the same period.
- "No invoices found for the selected period" means nothing was issued in those dates.

## Past exports
Each earlier export with its period, status (Pending, Running, Done, Failed), record counts and totals, and its download and print buttons.

## PCN874: monthly detailed VAT report, sales
- Choose a **Month**, then **Check figures** to see the sales records, taxable sales before VAT, VAT on sales, zero-rate or exempt sales, and VAT to pay from sales.
- **Download PCN874.TXT** for your accountant or the VAT reporting system.
- It holds only your sales: invoices, invoice-receipts and credit invoices issued in that month, by the date printed on them, rounded to whole shekels. Purchases are reported as zero; your accountant adds them.
- Notes list invoices to a customer with no valid business number (reported as a sale to an unidentified customer) and invoices whose allocation number hasn't arrived yet (download again once it does).

Common questions: "what does my accountant need" (usually the Uniform Structure ZIP for the year, or the Hashavshevet export, and PCN874 monthly); "are expenses included" (no; only documents you issued).
Go next: hashavshevet, business, tax-estimates.

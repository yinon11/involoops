# New credit invoice (page key: new-credit, route /outbound/new-credit and /outbound/<id>/credit)
Purpose: reverse all or part of a tax invoice or tax invoice-receipt you already issued, for example after a mistake, a return, a refund or a cancelled deal. An issued tax document can't be edited or deleted; a credit invoice ("חשבונית זיכוי") is the legal way to correct it.
Where: New, Document, then Credit Invoice in the type list; Income summary, Credit invoice; or Issue Credit Note on the invoice's own page.

## Step 1: choose the customer (credit-picker)
A list of customers that have an invoice that can still be credited. Type in "Filter by customer name" (credit-customer-search) to narrow it. If nobody is listed, no issued tax invoice has a balance left to credit.

## Step 2: choose the invoice
That customer's invoices that can be credited, with their number and what is left. Filter by invoice or allocation number (credit-invoice-search). An invoice already credited in full isn't shown.

## Step 3: the credit form
- **Referencing invoice** ("בגין חשבונית"): the original, with its allocation number if it has one.
- **Reason** ("סיבת הזיכוי"): Amount error, Customer detail error, Product return, Transaction cancellation, or Other, plus a short explanation of at least 10 characters.
- **Credit amount** ("סכום הזיכוי"), with a switch Includes VAT / Excludes VAT. "Available to credit" shows the maximum, and "After this credit" what will be left. Enter less than the full amount for a partial credit.
- A warning appears if a credit for the very same amount already exists on that invoice.
- **Issue Credit Note** and confirm. It is signed and archived at once and can't be undone.

## After issuing
The credit invoice has its own page and number series and appears in Documents issued. The original invoice shows its credit history and the balance left. To correct details rather than cancel the deal, credit the full amount and issue a new, correct invoice.

Common questions: "I issued an invoice by mistake" (credit it in full); "the customer paid less" (credit the difference); "can I credit a receipt" (no; a receipt is cancelled from its own page with Cancel receipt).
Go next: outbound, new-invoice.

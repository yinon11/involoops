# Sales document page (page key: document, route /outbound/<id>)
Purpose: one sales document, draft or issued: its status, the buttons for what can be done with it next, and its history.

## Header buttons (only the ones that apply are shown)
- **Issue …** ("הפק …") (doc-issue), on a draft: opens the issue window. It lists what happens: the document is signed, the final PDF is made, it is written to the archive for 7 years, and an allocation number is requested from the Tax Authority when needed. Confirm with **Sign and issue** (doc-confirm-issue). This can't be undone.
- **Discard draft** ("מחק טיוטה"), on a draft that has no number yet: deletes it.
- **Download PDF**.
- **Send** ("שלח") / **Resend** ("שלח שוב"), once issued: emails the PDF to the customer (see below).
- **Issue Receipt** ("הפק קבלה"), on an issued tax invoice that is not fully paid: opens a receipt prefilled with the open balance. Change the amount for a partial payment.
- **Convert to Tax Invoice** ("המר לחשבונית מס"), on an issued proforma or delivery note: a new tax invoice with the same customer and lines, linked to the source.
- **Issue Credit Note** ("הפק חשבונית זיכוי"), on an issued tax invoice or tax invoice-receipt with a balance left: the credit form (amount, reason, at least 10 characters of explanation). A full or partial credit.
- **Cancel …** ("בטל …"), on an issued receipt, proforma or delivery note: marks it cancelled. Its number stays used. Tax invoices are never cancelled this way; they are credited.

## Status
The status chip (doc-status): Draft, Issued, Sent, Paid, Partial, Voided. A draft also has a **Language** choice for the PDF.

## When issuing stops
- "Customer's tax ID needed": the document needs an allocation number, which needs the customer's 9-digit business number. **Edit customer**, then issue.
- "ITA authorization required": the amount is above the threshold and the business isn't connected to the Tax Authority. Connect first (Taxes, Tax Authority connection).
- "This tax invoice will be issued without VAT (0%)": a warning to check that zero VAT is intended.
- "No allocation number was issued": the Tax Authority declined a document that does not need one. Choose **Issue without an allocation number** or **Cancel this number**.
- A daily limit message: the draft is saved; your account reached its documents-per-day limit.

## Sending by email
After you issue, a window asks "Send this invoice to the customer?" with **Send now** or **Not now**. Tick "Remember my choice for …" to make it automatic for that customer. **Send** opens a form: To, Subject, Message (prefilled from your email text in Invoice template), and "Attach withholding-tax certificate" if you saved one. If the allocation number hasn't arrived yet, choose **Queue and auto-send** to email it the moment it arrives, or tick the box and **Send anyway**.

## Further down
- Key facts: issue date, customer, total, allocation number, signing time.
- The digital signature check ("Digital signature valid").
- Tax Authority status: Awaiting allocation, Allocation number received, Rejected, Held for review, and more, with **Retry** or **See the options** when something needs you.
- Receipts received and credit history, with links to each document, and a timeline of everything that happened.
- Reverse charge ("היפוך חיוב"), on a draft tax invoice: a switch that sets VAT to 0 when the buyer reports the VAT. It needs the buyer's business number and their signed consent: **Send for signature** emails them a link, and issuing unlocks when they sign.

Common questions: "can I edit an issued document" (no, by law; credit it and issue a new one); "can I edit a draft" (only its language; discard it and create a new one).
Go next: outbound, collections, ita, new-credit.

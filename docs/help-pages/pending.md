# Pending approval (page key: pending, route /pending)
Purpose: extracted invoices waiting for you to approve or reject. Only approved ones count in the expense overview and VAT estimates.
Layout: a vendor filter at the top, the queue of invoice cards, and pagination. Each card shows the file and the extracted fields with how sure the app is about each one. Fix any field, then approve or reject. Select all and bulk actions exist for the filtered list; "Regenerate filtered" re-reads the filtered invoices.
When the queue is empty it says "All caught up!".
If something is wrong with a reading, use the problem report on the card.
Typical questions: "what does approve do" (books it as an expense); "a field is wrong" (edit it on the card before approving).
Go next: duplicates if the app flagged a repeat; invoices for the approved list.

# Pending (page key: pending, route /pending)
Purpose: supplier invoices the app has read and that wait for you. Approve to count one as an expense, or reject it. Only approved invoices count in the expense summary, VAT estimates and reports. Title "Pending Invoices" ("חשבוניות ממתינות").
Where: Expenses, Pending ("ממתינות"); the number beside it is how many wait.

## Top of the page
- A vendor filter: all vendors, one vendor, or "Vendor not linked" (invoices whose supplier isn't matched yet).
- **Select all** and **Approve Selected (N)** ("אשר נבחרים") approve many at once.
- **Regenerate all** / **Regenerate filtered** ("הפק מחדש מסוננים") read the invoices again with AI. Each one uses a slot of the monthly allowance.

## Each invoice card
On one side the file; on the other the fields read from it: invoice date, vendor, amount, currency, VAT amount, invoice number, type (expense or income) and description, with how sure the app is (High, Medium, Low). Change any field, then:
- **Approve** ("אישור"): saves your edits and approves. It now counts as an expense.
- **Save** ("שמירה"): keeps your edits but leaves it pending.
- **Reject** ("דחייה"): asks for a reason; the invoice is kept as rejected and doesn't count.
- **Re-generate** ("הפק מחדש"): reads the original file again with AI.
- **Split** ("פיצול"), on a PDF with more than one page: uses AI to cut it into one invoice per receipt, each added to Pending. The original is deleted once the split works; parts that duplicate an invoice you already have are skipped.
- **Change vendor** ("החלף ספק"): if the supplier isn't in your list, type the name and **Save vendor**, or pick an existing vendor and **Use selected**. You must link a vendor before you can save or approve.
- **I have a problem with this invoice**: sends the invoice and your note to support, with your agreement to include recent app logs.

## Auto-approve
After you approve an invoice without changing anything, the app may ask "Want to auto-approve future invoices from this vendor?". Yes means future invoices from that vendor skip Pending. You can change it on the vendor's page, and turn the question off in Settings, Invoices tab, "Auto-approve prompt".

When nothing waits: "All caught up!".

Common questions: "why isn't my upload counted" (approve it here); "a field is wrong" (fix it on the card, then Approve); "the vendor name is wrong" (Change vendor, or fix the vendor on the Vendors page).
Go next: duplicates, invoices, vendors.

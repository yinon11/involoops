# Items (page key: items, route /outbound/products)
Purpose: the list of products and services the business sells, saved once and added to any invoice, receipt or proforma. Title "Items" ("פריטים").
Where: Income, Items ("פריטים"), right under Clients.
"Add item" ("הוספת פריט") opens a dialog: name, price, whether the price is before VAT or including VAT, currency. "More details" adds the text printed on the document (if different from the name), SKU ("מק״ט"), barcode, unit and type (service or goods). Only the name is required.
Price: one price in one currency per item. On a document in another currency the price is converted at the Bank of Israel rate, and a small note under the line says so. A price saved "including VAT" is converted to before-VAT on the document line, so the customer's total comes out as the saved price.
SKU is the business's own code. It helps find the item and is never printed on documents. SKU and barcode must each be unique in the account.
Each row has "Edit" ("עריכה") and "Archive" ("העברה לארכיון"). Editing an item never changes documents already created. Limits: SKU and unit up to 20 characters, the document text up to 500, a barcode of 8, 12, 13 or 14 digits.
Search by name, SKU or barcode. "Archive" hides an item from the document form without changing documents that already use it; "Show archived" and "Restore" bring it back. Items are never deleted.
"Export CSV" / "Export Excel" download the whole list. "Import items" adds many at once (see Import items).
Using an item: on the new document page, type in a line description and pick the item from the list.
Empty state: "No items yet".
Go next: new-invoice, items-import.

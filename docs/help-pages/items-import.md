# Import items (page key: items-import, route /outbound/products/import)
Purpose: add many items at once from a CSV or Excel (.xlsx) file, for example a price list exported from another invoicing system. Title "Import items" ("ייבוא פריטים"). Reached from "Import items" on the Items page.
Limits: one file, up to 5 MB and 5,000 rows. The first row must hold the column names. Old .xls files must be saved as .xlsx first.
Columns are recognised by their Hebrew or English names: name (required), SKU, barcode, text on the document, price, price includes VAT (yes/no), currency, unit, type, active. Other columns are ignored. A column called "price including VAT" is read as the price, saved as including VAT. "Download the CSV template" / "Excel template" give a file with the right headers and two example rows.
Steps:
1. Choose a file.
2. Choose what happens when an item already exists: keep the existing item (default) or update it from the file. Items are matched by SKU, then barcode, then exact name. Empty cells never erase data.
3. "Check the file": nothing is saved yet. Shows which columns were found, how many rows are ready, and the rows with problems (no name, bad barcode, price that is not a number, same SKU or barcode twice in the file).
4. "Import N items". At the end: added, updated, already existed, left out.
A file exported from the Items page can be edited and imported back.
Go next: items.

# Import customers (page key: clients-import, route /customers/import)
Purpose: add many customers at once from a CSV or Excel (.xlsx) file, for example a list exported from Morning (Green Invoice), iCount, Rivhit or Excel. Title "Import customers" ("ייבוא לקוחות"). Reached from the "Import customers" button on the Customers page.
Limits: one file, up to 5 MB and 5,000 customer rows. Old .xls files must be saved as .xlsx first.
Four steps:
1. Upload: drag a file or choose one. "Download the Excel template" gives a file with the right Hebrew headers and example rows; tax ID, phone and zip columns are text so leading zeros stay.
2. Match columns: each column of the file gets an InvoLoops field (customer name, tax ID, email, phone, mobile, address, city, zip, country, contact person, notes) or "Ignore this column". Columns with known Hebrew or English headers are matched automatically and marked "Matched"; the rest say "Check this". Customer name is required. City, zip and country are added to the address; contact person and extra emails go to notes. For Excel files with several sheets, pick the sheet. If the file has no header row, switch on "The first row is data, not headers".
3. Preview: nothing is saved yet. Shows counts of ready rows, rows with warnings (imported anyway: bad email is dropped, tax ID check digit or length), errors (skipped: no name, value too long) and duplicates. Duplicates are found by tax ID, then email, then name. If some customers already exist, choose "Skip duplicates" (default, nothing changes) or "Update existing" (fills in values from the file; empty cells never erase data). Then "Import N customers".
4. Import: progress bar; the user can leave the page and come back from the "Your last import" card. At the end: created, updated, skipped, failed. "Download failed rows" gives a CSV of the failed rows with an error column, to fix and upload again.
Importing the same file twice with "Skip duplicates" adds nothing new.
Go next: clients.

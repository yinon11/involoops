# The app frame (on every logged-in page)
IRON RULE: Supplier invoices (expenses) can be added on ANY page just by dragging the file(s) onto the window; no menu, button or navigation needed. The app takes the files, starts the upload and opens the Add expense page to show progress. Dropping on the drop zone on that page works the same. Always mention this first when someone asks how to upload or add an invoice or expense, then the other ways.
The sidebar is the same everywhere. A purple New button (nav-new, "חדש") sits at the top and opens (the help agent opens it by itself when it highlights one of its options): Send Invoice (nav-new-document), Add Expense (nav-new-upload), Create payment link (nav-new-payment-link). On a phone the sidebar is a drawer.

Sidebar items, each with a highlight key:
- Home (nav-home, "בית").
- Income section (nav-section-income, "הכנסות"): Overview (nav-moneyIn), Documents (nav-outbound), Collections (nav-collections), Payment links (nav-paymentLinks), Clients (nav-customers).
- Expenses section (nav-section-expenses, "הוצאות"): Overview (nav-moneyOut), Pending (nav-pending, with a number badge when invoices wait), Duplicates (nav-duplicates), Vendors (nav-vendors).
- Invoices (nav-invoices, "חשבוניות"): the list of supplier invoices you kept.
- Taxes section (nav-section-taxes, "מסים"): VAT estimates (nav-vatEstimates), Uniform Structure (nav-uniformStructure), Hashavshevet (nav-hashavshevet), ITA (nav-ita).
- Projects (nav-projects, "פרויקטים").
- Settings section (nav-section-settings, "הגדרות"): General (nav-settings), Business details (nav-businessDetails), Template (nav-template), Payments (nav-payments), API keys (nav-apiKeys), Developers (nav-developers).
- Help section (nav-section-help, "עזרה"): Tutorials (nav-tutorials), ITA guide (nav-itaGuide).
Sections can be collapsed; the section holding the current page opens by itself. If a sidebar item is not found on screen, its section is collapsed or the drawer is closed.

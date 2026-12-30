# The app frame: sidebar and New menu
Purpose: the parts of the screen that are the same on every logged-in page: the sidebar, the New menu, drag-and-drop for expenses, and the help assistant.
IRON RULE: Supplier invoices (expenses) can be added on ANY page just by dragging the file(s) onto the window; no menu, button or navigation needed. The app takes the files, starts the upload and opens the Add expense page to show progress. Always mention this first when someone asks how to upload or add an invoice or expense, then the other ways.

## Drag and drop anywhere
Drag one or more supplier invoices (PDF, photo or a ZIP of several) onto any page of the app. The upload starts at once and the Add expense page opens to show progress. They then wait in Pending for your approval.

## The New menu
The purple **New** button ("חדש") (nav-new) at the top of the sidebar opens a menu:
- **Document** ("מסמך") (nav-new-document): a tax invoice, tax invoice-receipt, receipt, proforma or delivery note.
- **Expense** ("הוצאה") (nav-new-upload): upload a supplier invoice or receipt.
- **Payment link** ("קישור לתשלום") (nav-new-payment-link): a link a customer pays online. Shown only where payment links are available.
- **Customer** ("לקוח") (nav-new-customer): save a customer you bill. Shown to users allowed to add customers.

## The sidebar
- **Home** ("בית") (nav-home): how the business is doing.
- **Income** ("הכנסות") (nav-section-income): Income summary (nav-moneyIn), Documents issued (nav-outbound), Collections (nav-collections), Payment links (nav-paymentLinks), Clients (nav-customers), Items ("פריטים") (nav-products).
- **Expenses** ("הוצאות") (nav-section-expenses): Expense summary (nav-moneyOut), Pending (nav-pending), with a number when expenses wait, Duplicates (nav-duplicates), Vendors (nav-vendors).
- **Invoices** ("חשבוניות") (nav-invoices): every supplier invoice you kept.
- **Taxes** ("מיסים") (nav-section-taxes): VAT estimates (nav-vatEstimates), Uniform Structure (nav-uniformStructure), Hashavshevet export (nav-hashavshevet), Tax Authority connection (nav-ita).
- **Projects** ("פרויקטים") (nav-projects): billing by milestones.
- **Settings** ("הגדרות") (nav-section-settings), only for users allowed to manage settings: General (nav-settings), Business details (nav-businessDetails), Invoice template (nav-template), Payments (nav-payments), API keys (nav-apiKeys), API docs (nav-developers).
- **Help** ("עזרה") (nav-section-help): Tutorials (nav-tutorials), Tax Authority guide (nav-itaGuide), Questions and answers (nav-faq), which opens the full FAQ in your language.

Sections fold. The section holding the current page opens by itself; click a section title to open or close it. On a phone the sidebar is a drawer behind the menu button, and a bar at the bottom has Home, Send invoice and Add expense.

## Top of the screen
- The language switch, Hebrew or English, for the app's screens. A document's own language is chosen on the document.
- A bell with reminders: invoices 90 or more days overdue, project milestones coming due, an expected VAT refund.
- The account menu (your initials): switch between your own account and accounts that invited you, Tutorials, and Sign out.
- If your email address is not verified yet, a banner offers to send the verification email again.

## Help assistant
The "עזרה" button opens the help assistant. Ask by voice or text. It can open pages and point at buttons, and with your permission it can read and change your data. Any change it suggests shows a confirmation window first; nothing changes until you click.

Agent: If a sidebar item is not found on screen, its section is folded or the phone drawer is closed.

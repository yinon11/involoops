# Questions people ask

*Questions sent to support and to the in-app helper, plus the ones every new user has, grouped by topic. For a tour of each screen and its buttons, see Help → Tutorials in the app, or the learning center at involoops.com/learn. Nothing here is tax advice.*

## Getting started

### What is InvoLoops?

A free invoicing and expenses app for Israeli businesses. You issue legal documents (tax invoices, receipts, credit invoices and more) with Tax Authority allocation numbers, and you keep the supplier invoices you pay, read for you by AI, in one place.

### What should I do first?

The **Get started** card on Home lists the steps: fill in your business details, connect to the Tax Authority, issue your first document and upload your first expense. Business details come first, because you can't issue a document until they are saved.

### Where are my business details?

**Settings → Business details**. Your legal name, business type, 9-digit business number, address, phone, email and the default VAT for new documents. They are printed on every document you issue.

### Can I switch the app to Hebrew or English?

Yes, with the language switch at the top of the screen. That changes the app's screens. The language of a document is chosen on the document itself, so you can issue English documents from a Hebrew app and the other way round.

### Can I use InvoLoops on my phone?

Yes, in the phone's browser. The sidebar becomes a menu behind the menu button, and a bar at the bottom has Home, Send invoice and Add expense.

### Is there a help assistant?

Yes. The "עזרה" button in the app opens it. Ask by voice or text. It can open pages and point at buttons, and with your permission it can read and change your data. Every change it suggests shows a confirmation window first, and nothing changes until you click.

## Cost and limits

### Is InvoLoops really free?

Yes. There are no plans or subscriptions to upgrade to. Issuing documents, the API, webhooks and MCP are all free, for an osek patur, an osek murshe or a company. The one thing that costs money is AI reading of supplier invoices you receive, and only past the free monthly allowance (see below), and that money goes to Anthropic, not to us.

### The Billing tab shows an "Upgrade" button. Is there a paid plan?

No. There is nothing to buy. To read more than 10 supplier invoices a month, add your own Claude API key on the same tab.

### How do you make money?

We don't, today. InvoLoops is built for the community and its code is open source under GPL-3.0. We can't promise the future, but there is no lock-in: you can export your data and leave at any time.

### How many documents can I issue a day?

New accounts can issue up to 10 documents a day for their first 7 days, then 30 a day. The limit is there to stop abuse of a free service, not to sell a bigger plan. If your business needs more, write to support@involoops.com with a few words about the business and we raise it (100, 300 or 1,000 a day). There is also a separate guard of 100 documents a day to any one customer, against a stuck automation. The same limits apply to documents issued through the API or MCP.

### Uploads say "Monthly invoice limit reached". What now?

That limit is on AI reading of supplier invoices (expenses), not on issuing. The free allowance is 10 a month. Add your own Claude API key in **Settings → Billing** and the limit becomes 500 a month, billed by Anthropic directly at their usage prices. Otherwise it starts again at the beginning of next month. Issuing your own documents is never limited by this.

### What counts toward the 10 a month?

Every supplier invoice the app reads: each upload, each invoice that arrives by email, each file in a ZIP, and each **Re-generate** or **Re-run**. Duplicates and files that can't be read count too, because the reading already happened.

### My account says "Access denied" after I issued a lot of documents.

Our safety systems pause an account that issues an unusual volume in a short time, and we email you when that happens. Your documents are kept, nothing is deleted. Reply to that email, or write to support, and tell us what the business does so we can review and restore access.

## Claude and AI keys

### When do I need a Claude API key?

Only to read more than 10 supplier invoices a month. Issuing never needs a key.

### Where do I add my key?

**Settings → Billing → Your Claude API key**. Paste the key and press **Verify & save key**. It is checked with Anthropic and stored encrypted. **Remove key** takes you back to the free allowance.

### I pay for Claude. Why doesn't my key work?

A Claude subscription (claude.ai, Pro or Max) is not an API key. InvoLoops needs a key from the Anthropic Console (console.anthropic.com or platform.claude.com), which starts with `sk-ant-` and is billed per use, separately from the subscription. Brand-new Console accounts sometimes need a little time or a small credit before every model is available.

### An upload says my key can't use the model.

Choose **Use platform key & retry** to read it with the free allowance instead, or check your key in the Anthropic Console.

### Can I issue an invoice from Claude without opening InvoLoops?

Yes. Connect InvoLoops to Claude, ChatGPT or another MCP client once, at `https://involoops.com/api/mcp`, by signing in with your InvoLoops account and approving the permissions. No API key is needed for that. Then ask in plain language: the assistant prepares a draft, shows it to you, and issues it only after you confirm.

## Issuing documents

### Which document do I issue?

- **Tax invoice**: you charge VAT and the customer hasn't paid yet.
- **Tax invoice / receipt**: you charge VAT and were paid now.
- **Receipt**: you received a payment, including against a tax invoice you already issued. An osek patur issues receipts.
- **Proforma (חשבון עסקה)**: a request for payment, not a tax document. Convert it to a tax invoice when you are paid.
- **Delivery note**: goods moved.
- **Credit invoice**: reverses all or part of a tax invoice.

Quotes and purchase orders are not separate document types yet.

### How do I issue a document?

**New → Document** (or **Income → Documents issued → New**). Choose the type and the customer, add lines, then **Create document**. That saves a draft. On the draft's page press **Issue** and confirm with **Sign and issue**. Issuing numbers, signs and archives the document, and requests an allocation number when one is needed.

### What happens when I press Issue?

The document gets its number, is digitally signed, the final PDF is made, it is kept in the archive for 7 years, and an allocation number is requested from the Tax Authority when needed. This can't be undone.

### How do I edit a draft?

In the web app a draft can't be edited yet, apart from its language. Discard it (**Discard draft** on the document page, or **Delete draft** on its row) and create a new one. Nothing was numbered, so nothing is lost. If you work through Claude, MCP or the API, drafts can be updated before you issue them.

### I made a mistake on an issued document.

Issued documents can't be edited or deleted, by law. A tax invoice or tax invoice / receipt is reversed with a **credit invoice** from its page, and then you issue a corrected one. A receipt, proforma or delivery note is cancelled from its own page instead, with no credit invoice. A cancelled document keeps its number.

### A deal was cancelled and I refunded the money. How do I record it?

Issue a credit invoice against the original tax invoice (or tax invoice / receipt). Programs can do the same through the API or MCP.

### How do I issue a partial credit?

On the credit form, enter less than the full amount. "Available to credit" shows the most you can credit, and "After this credit" what will be left. The form also asks for a reason and a short explanation of at least 10 characters.

### Can I credit a receipt?

No. A receipt is cancelled from its own page with **Cancel**. Credit invoices are only for tax invoices and tax invoice / receipts.

### The customer paid my tax invoice. How do I mark it paid?

Issue a receipt for it: **Issue Receipt** on the invoice's page, or **Issue receipt** on its row in Documents issued. The receipt is prefilled with the open balance. For a partial payment, change the amount; the rest stays open.

### How do I turn a proforma into a tax invoice?

Open the issued proforma and press **Convert to Tax Invoice**. A new tax invoice is created with the same customer and lines, linked to the proforma. A delivery note converts the same way.

### Which date is printed on the document?

The day you issue it. The **Date** field on the form is the value or payment date.

### Can I issue without VAT?

Yes. Choose **No VAT (0%)** on the form, or make it the default in **Settings → Business details**. For a tax invoice, the app asks you to confirm that zero VAT is intended.

### What is reverse charge?

A switch on a draft tax invoice that sets VAT to 0 when the buyer reports the VAT. It needs the buyer's business number and their signed consent: **Send for signature** emails them a link, and issuing unlocks when they sign.

### How do I record tax my customer withheld at source?

On a receipt or tax invoice / receipt, **Add withholding** in the payment details. Your withholding totals per customer are in **Taxes → VAT estimates**.

### Which payment methods can a receipt record?

Cash, check, credit card, bank transfer and other. Anything but cash needs a reference, such as the check number, the last card digits or the transfer number. The payments must add up to the total. A warning appears when cash passes the limit of the law on cash use.

### How many lines can a document have?

Up to 50 lines of up to 500 characters each, and notes of up to 4,000 characters. A negative line, such as a discount, is allowed as long as the total stays above zero.

### The form asks for the customer's tax ID.

On a shekel document above 5,000 NIS, the customer's tax ID is required. **Add tax ID** saves it on the customer from the form.

### Can I continue the numbering from my previous software?

Yes. **Settings → Business details → Document numbering**. Each document type has its own series: enter the next number for each one and save. A series can only be changed until its first document is issued in InvoLoops, so set it before you issue.

### Can I issue in dollars without the shekel amount on the PDF?

No. Israeli rules require a document in a foreign currency to show the shekel equivalent and the exchange rate, so the PDF always shows them next to the foreign amount, at the Bank of Israel rate.

### Can I issue a document in English?

Yes. Choose **Language: English** on the form. Add your **Legal Name (English)** in Business details so it prints on English documents.

### Can I have several brand names or logos under one business number?

Not yet. The issuer's name on the document comes from the business details, and each account has one template.

### Can I set up recurring invoices, for example a monthly retainer?

There is no built-in schedule yet. You can create them automatically from your own scheduled job through the API or MCP.

### I hit the daily limit while issuing.

The draft is saved. Issue it tomorrow, or write to support if your business regularly needs more (see "How many documents can I issue a day?").

## Look of the document

### How do I add my logo?

**Settings → Invoice template → Logo**: upload a PNG, JPEG, WebP or SVG of up to 2 MB, or give a public image address. Without a logo, documents are issued without one; the sample logo in the preview is never printed.

### Which fonts can the PDF use?

Heebo (the default), Arimo, Noto Sans Hebrew, Assistant, Rubik, Frank Ruhl Libre or David Libre, under **Settings → Invoice template**. Fonts like Tahoma and Arial can't be shipped with the app; Arimo is the closest match.

### Can I change the design or color?

Yes. **Settings → Invoice template**: five designs (Classic, Modern, Minimal, Bold, Compact) and an accent color, with a live preview. Changes apply to documents you issue from now on.

### My new logo doesn't show on old invoices.

Issued documents never change. The new look applies to documents issued from now on.

### How do I print my bank details on invoices?

**Settings → Invoice template → Print bank transfer details**. They are printed only on documents that ask for payment, a tax invoice and a proforma, and never on receipts, tax invoice / receipts, credit invoices or delivery notes.

### Can I print a different address or phone than my registered ones?

Yes. The **Contact details** in the template start from your business details; edit a field to print something else, or clear it to leave it off. Your legal name, business number and registered address can't be changed there, because a document must carry your registered details.

## Customers and items

### How do I add a customer?

**Income → Clients → Add customer**, or **New → Customer**. A customer typed on the new document form with **+ New customer** is saved too.

### Can I add many customers at once?

Yes. **Clients → Import customers** takes a CSV or Excel file (up to 5 MB and 5,000 rows), for example an export from another invoicing system, and lets you match the columns before anything is saved. Existing customers are found by tax ID, email or name; you choose whether to skip them or fill in what the file adds.

### I changed a customer's details. Why didn't old invoices change?

Issued documents keep what was printed on them. New documents use the new details.

### Can I delete a customer who has invoices?

Yes. Their issued documents stay exactly as they are; the customer just stops appearing in the lists and pickers.

### Is there a saved list of products and services?

Yes: **Income → Items**. Save a name and price once and pick it on any document by typing in a line description. You can also import items from a file, and export the list to CSV or Excel.

### If I change an item's price, do old documents change?

No. A line is a copy of the item. Editing or archiving an item never changes a document.

### Can I delete an item?

Items are archived, not deleted. **Archive** hides it from the document form; **Show archived** and **Restore** bring it back.

### I saved a price including VAT. Why does the line show a different number?

Document lines are before VAT. A price saved including VAT is converted to the amount before VAT, so the total the customer sees comes back to your saved price.

### Is the SKU printed on the document?

No. The SKU is your own code, used to find the item. It is never printed.

## Sending by email

### How do I email a document?

After you issue, a window asks "Send this invoice to the customer?": **Send now** or **Not now**. Later, use **Send** or **Resend** on the document's page. You can change the recipient, subject and message before sending.

### Will the invoice be emailed automatically?

Only if you choose so. After you issue, InvoLoops asks whether to send it. Tick "Remember my choice" for a customer you always send to, and from then on documents to that customer are emailed when issued, including documents issued through the API. If your own system already emails the customer, leave automatic sending off for that customer so they don't get it twice. Nothing is sent unless you issue or press Send.

### How do I turn automatic sending off for a customer?

There is no switch for it in the app yet. Write to support with the customer's name and we turn it off.

### Does the email go to the address I typed on the invoice?

Sending uses the email on the customer record. The email field on the document controls what is printed on the PDF. To send to a different address, fix the customer's email and press **Resend**.

### Can I change the email text?

Yes. **Settings → Invoice template → Invoice email**: a subject and message for Hebrew documents and for English ones, with fields such as the document number and customer name filled in for each email. Plain text only: links to other websites are refused.

### Can I get a copy of every invoice I email?

Yes. **Settings → Business details → Copy of invoice emails** sends a hidden copy (BCC) with the PDF to your account email.

### Can I attach my withholding-tax certificate?

Yes. Upload it as a PDF in **Settings → Business details → Certificates for customers** and choose **Attach to customer emails**. It is added to tax invoice emails, never to receipts.

### Sending says I reached a limit.

Email sending has limits to protect everyone from spam: in an account's first 14 days, 5 emails an hour and 5 a day; after that, 20 a day; and 5 a day for any one document. Links to other websites in the message are refused, and sending from outside Israel is blocked unless support has allowed it for your account.

### The allocation number hasn't arrived yet. Can I still send?

Choose **Queue and auto-send** to email it the moment the number arrives, or tick the box and **Send anyway**.

### How do I remind customers who haven't paid?

**Remind** on Home, under "Needs your attention", lists your unpaid invoices and emails each customer that has an email address the PDF of its unpaid invoice, after you confirm.

### I didn't get the verification or password-reset email.

Check spam and promotions, then use **Resend** or **Forgot password** once more. If it still doesn't arrive within a few minutes, write to support.

## Collections and projects

### Where do I see who hasn't paid me?

**Income → Collections**: open invoices, how long they have been open, and how fast customers pay on average. The same list is on the Income summary's **Outstanding** tab, and **Who owes you** on Home.

### The customer paid, but the invoice is still in Collections.

Issue a receipt for it. Once the receipts cover the amount, it leaves the list.

### What are projects?

**Projects** track a job billed in stages (milestones), such as a deposit, a delivery and a final payment. Each milestone's **Issue invoice** opens the new document form for the project's customer. The milestone is not linked to that document automatically yet, so it stays Pending; to record a payment for your books, issue a receipt for the invoice.

## Osek patur

### I'm an osek patur. What do I need to know?

Issue receipts. An osek patur may not issue tax invoices. Choose **No VAT** as the default in Business details. If your business details show the wrong business type, write to support from the email you signed up with, because the business number and type are locked once saved, to protect documents already issued.

### The form says an allocation number will be requested. Will my document be reported to the Tax Authority?

Only tax invoices and tax invoice / receipts are ever sent to the Tax Authority, and only when they include VAT and the amount before VAT is at or above the threshold (5,000 NIS since June 2026). Proformas, delivery notes and receipts are never sent, and a document with no VAT needs no allocation number. The note on the form is based on the amount alone.

### I typed the wrong business number when I signed up.

The number is locked once saved. Write to support from the email you signed up with and we correct it. Numbers shorter than 9 digits are shown with leading zeros, as on every Israeli ID; 012345678 and 12345678 are the same number.

## Tax Authority connection

### Is InvoLoops registered with the Israel Tax Authority?

Yes, as invoicing software.

### What is an allocation number?

A 9-digit number from the Tax Authority that a tax invoice above the threshold needs so that your customer can deduct the VAT. InvoLoops requests it automatically when you issue.

### Do I need to connect to the Tax Authority?

Only to issue tax invoices or tax invoice / receipts with VAT at or above the threshold (5,000 NIS before VAT since June 2026). Smaller invoices, receipts, proformas, delivery notes and documents without VAT don't need it.

### How do I connect?

**Taxes → Tax Authority connection**. Press **Authorize InvoLoops with ITA**, log in on gov.il with your own ID, approve the two InvoLoops permissions for your business, and you are back in about two minutes. Your gov.il password is typed only on gov.il. A company or partnership also needs to be registered as a תאגיד in the personal area, with a מורשה על. The **Tax Authority guide** under Help walks through it.

### Does the connection expire?

Yes. The page shows the expiry date and days left. You get a banner and emails 14, 7 and 1 days before; **Re-authorize with ITA** renews it in the same two minutes.

### Issuing says "ITA authorization required".

The invoice is above the threshold and the business isn't connected to the Tax Authority. Connect first, then issue the draft.

### Issuing says "Customer's tax ID needed".

An allocation number can only be requested with the customer's valid 9-digit business number. Edit the customer, then issue.

### The Tax Authority login never opens, or I get stuck on my phone.

Authorize from a desktop computer in Chrome. The authorization runs on the Tax Authority's own site, and mobile browsers (Safari on iPhone in particular) don't always complete the redirect.

### The Tax Authority shows "Sorry, this action cannot be completed right now" and a support phone number.

That message comes from the Tax Authority's site, not from InvoLoops. Try again later from a desktop browser. Make sure you log in to the personal area of the business itself (for a company, the authorized person for that company). If it keeps failing, write to support and we will check our side.

### The connection test passes, but invoices still fail.

The approval was probably given for a different taxpayer. Re-authorize for the business shown on the connection page.

## Expenses and reading invoices

### How do I add a supplier invoice?

Drag the file onto any page of the app. That's it: the upload starts and the Add expense page opens to show progress. You can also use **New → Expense**, or forward the supplier's email to your forwarding address.

### Which files can I upload?

PDF, PNG, JPEG, WebP, TIFF, or a ZIP holding several invoices, up to 25 MB a file.

### How do I forward invoices by email?

**Settings → Billing → Email invoice forwarding → Reserve my forwarding address**. Invoices emailed to that address are added automatically. To forward from another inbox of yours, add it under **Forward from another email** and confirm the link we send it.

### Does an upload count as an expense immediately?

No. It waits in **Pending** until you approve it. Only approved expenses count on the dashboards, the VAT estimates and the reports.

### Can I approve many invoices at once?

Yes. In Pending, **Select all** and **Approve Selected**. In the Invoices list, select rows and **Approve pending**.

### Can a supplier's invoices skip approval?

Yes. Turn on **Auto-approve invoices** on the vendor's page, or say yes when the app offers it after you approve an invoice unchanged. Use it only for suppliers whose invoices are read correctly every time.

### The scan of a handwritten or photographed invoice came out wrong.

Handwriting and photos are harder to read than PDFs. Open the invoice in Pending and correct the fields before you approve it. A PDF that already contains text is read more reliably.

### Can I teach the app how to read a supplier's invoices?

Yes. Add **Extraction notes** on the vendor's page, such as which date or total to use. Notes for every invoice go in **Settings → Invoices → General Extraction Notes**.

### One PDF holds several receipts.

Open it in Pending and press **Split**. Each receipt becomes its own invoice.

### The same supplier appears under two names.

**Expenses → Vendors**: tick both and **Merge selected**. The invoices move to the vendor you keep, and the other names become its aliases.

### I uploaded the same invoice twice.

**Expenses → Duplicates** groups invoices with the same vendor, amount and date, or the same invoice number. **Delete** the extra one, or **Not duplicates** if they really are separate bills.

### Can I delete an expense invoice?

Yes, from its page with **Delete invoice**. That removes the invoice and its file for good.

### Where do I see my recurring expenses?

**Expenses → Expense summary → Vendor Tracking** lists vendors you pay month after month.

### How do I compare two periods?

On the Expense summary, press **Compare**. It freezes the current filter and lets you choose a second one side by side.

### I marked invoices as sent to the accountant, but some weren't marked.

The checkbox at the top of the list selects only the rows shown on the screen. Press **Select all (N)** to select every row that matches the filters.

### A platform pays me and sends me a statement. Where does it go?

Mark that vendor as an **Income source** on the Vendors page or in **Settings → Invoices**. Documents you upload from it then count as income, under **Uploaded income** on the Income summary.

### The app flagged a purchase as a fixed asset.

Choose **Yes, add to depreciation** to write it off over 3 years in the VAT estimates, or **No, treat as expense**.

### Can I record the payment due date (net 30 / 60) of a supplier invoice?

Not yet.

## Taxes and reports

### Is the VAT estimate what I report?

No. **Taxes → VAT estimates** is a working estimate from the documents in the app, not a filing and not tax advice. It differs from your accountant's when expenses are missing or for rules the estimate doesn't know.

### What does my accountant need from me?

Usually the Uniform Structure file (מבנה אחיד) for the period or the Hashavshevet export, and the PCN874 file each month. All are under **Taxes**.

### What is the PCN874 file?

The monthly detailed VAT report. **Taxes → Uniform Structure → PCN874**: choose a month, **Check figures**, then **Download PCN874.TXT**. It holds only your sales; your accountant adds the purchases.

### How do I export to Hashavshevet?

**Taxes → Hashavshevet export**. First enter the account (card) numbers your accountant gives you on the **Export settings** tab, then choose a period on **Perform export** and download the ZIP.

### Are expenses included in the Uniform Structure file?

No. It holds the documents you issued.

## Accounts, team and data

### Can my accountant get access?

Yes. **Settings → Team**: invite them by email and tick what they may do, such as view or edit invoices, see reports or manage settings. The invitation works once, for that email, for 7 days.

### I was invited to someone's account. How do I switch?

From the account menu (your initials) at the top of the screen. In **Settings → General** you can choose to go straight into the other account when you sign in.

### How do I turn on two-step login?

**Settings → Security → Enable MFA**. Scan the QR code with an authenticator app, type the code and save the backup codes.

### I signed up with Google. Can I also sign in with a password?

Yes. **Settings → Security → Add a Password**.

### Is InvoLoops a replacement for my accountant?

No. InvoLoops issues documents legally and gives you a picture of the business. It does not file VAT or income tax reports, pay advances or prepare an annual report, and its expense classification and profit figures are estimates, not audited books. Keep your accountant for those.

### Can I export everything?

Yes. The Uniform Structure file (מבנה אחיד) and a Hashavshevet export are under **Taxes**, the supplier invoice list, vendors and items export to Excel, and the API gives programmatic access to your records.

### How do I delete my account?

**Settings → Data → Request account deletion**, confirmed with your password (if the account has one) and by typing DELETE. The account is erased after 30 days, and you can cancel until then. Issued tax documents may have to stay in the archive for the period the law requires.

### What is the "Sponsored" card on Home?

An offer from a partner. The partner sees nothing from your account unless you click and confirm the details it asks to share. You can hide it, and in **Settings → Data** stop us using your figures to choose offers.

### Can I take card payments through InvoLoops?

Payment links, where your customer pays online and the document is issued automatically, are coming soon. Most accounts see "Available soon" for now.

### Do you have phone support?

No. Write to support@involoops.com or use the contact form. We usually answer within one business day, Sunday to Thursday. This is a free product and support is best effort, not a professional accounting or tax service. Write from the email you log in with, so we can find your account.

## Developers

### Where is the API documented?

On the [developer docs](/developers).

### How do I create an API key?

**Settings → API keys → New API key**: a name, the mode and the scopes it needs. The key is shown in full only once; if you lose it, revoke it and create a new one.

### Is there a sandbox for testing an integration?

Create a **test key** under **Settings → API keys**. It reads data and creates drafts and customers on your real account, but can't issue, send, void or credit a document.

### My server gets error 1010 when it calls the API.

That is our network protection refusing the request before it reaches the app. Your key is not the problem. Send a normal `User-Agent` header and retry. If it persists, send support the status code and the response body.

### Can I connect my website or online store (for example Wix)?

There is no ready-made plugin. Any system that can make an HTTP call can create customers and issue documents through the REST API, or listen for webhooks.

### I self-host. Why is issuing paused?

Legal Israeli tax documents stay paused until the business running that server has its own Tax Authority software registration. Drafts and expenses still work.

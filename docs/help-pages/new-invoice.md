# New document form (page key: new-invoice, route /outbound/new)
Purpose: create a sales document as a draft: a tax invoice, tax invoice-receipt, receipt, proforma or delivery note. Nothing is numbered or sent until you issue it on the next page.
Where: New, then Document; or Income, Documents issued, New.

## Fields, top to bottom
- **Document type** ("סוג מסמך") (doc-type): Tax invoice ("חשבונית מס", you charge and are owed), Tax invoice-receipt ("חשבונית מס קבלה", charged and paid now), Receipt ("קבלה", money received), Proforma ("חשבון עסקה", a request for payment, not a tax document), Delivery note ("תעודת משלוח"). Choosing Credit invoice in this list moves you to the credit flow.
- **Issuing as** ("מנפיק בשם"): your business as it will be printed. If details are missing a banner asks you to complete Business details first; you can't create documents until then.
- **Customer** ("לקוח") (doc-customer): pick a saved customer or **+ New customer** and type name (doc-customer-name), tax ID (doc-customer-tax-id), address (doc-customer-address) and email (doc-customer-email). A new customer is saved for next time.
  - **Email on this invoice**: what is printed on the PDF. Clear it to leave it off. Sending uses the email on the customer record.
  - In shekels, above 5,000 NIS the customer's tax ID is required. If it is missing, **Add tax ID** ("הוסף מספר מזהה") saves it on the customer from here.
- **Date** ("תאריך") (doc-date): the value or payment date. The date printed on the document is the day you issue it.
- **Due date** ("תאריך לתשלום") (doc-due-date).
- **VAT** ("מע״מ") (doc-vat): Include VAT (18%) or No VAT (0%). The default comes from Business details.
- **Currency** ("מטבע") (doc-currency): a foreign-currency document also shows the shekel amount at the Bank of Israel rate.
- **Language** ("שפה") (doc-language): Hebrew or English headings on the PDF.
- **Line items** ("פירוט שורות"): description (doc-item-description), quantity and price before VAT. **Add item** ("הוסף שורה") (doc-add-item) adds a line. Up to 50 lines, 500 characters each. A negative line (a discount) is allowed if the total stays above zero.
  - Typing in a description lists your saved Items; picking one fills the text and price, still editable. "Save … as an item" saves what you typed for next time.
- **Payment details** ("פרטי תשלום"), required on a receipt or tax invoice-receipt: **Add payment** ("הוסף תשלום") (doc-add-payment) adds a row with method (doc-payment-method), amount (doc-payment-amount), date and reference (doc-payment-reference). Methods: cash, check, credit card, bank transfer, other. A reference (check number, last card digits, transfer number) is required for anything but cash. The payments must add up to the total. **Add withholding** ("הוספת ניכוי") (doc-add-withholding) records tax your customer withheld at source. A warning appears when cash passes the limit of the law on cash use.
- **Notes** ("הערות") (doc-notes): printed on the document, up to 4,000 characters.
- Totals: subtotal, VAT, total, and a note whether a Tax Authority allocation number will be requested.

## Buttons
- **Preview** ("תצוגה מקדימה") shows the document as it will look; **Back to edit** returns. On a wide screen a live preview sits beside the form.
- **Create document** ("יצירת מסמך") (doc-submit) saves the draft and opens its page. If something is missing, a list above the button says what.

## After saving
On the document page press **Issue** (doc-issue) and confirm (doc-confirm-issue). Issuing numbers, signs and archives the document; from then on it can't be edited.

Agent: it teaches and highlights; the user fills the fields and presses the buttons.
Go next: document, outbound, ita, items.

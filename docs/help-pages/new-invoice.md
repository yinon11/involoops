# New document form (page key: new-invoice, route /outbound/new)
Purpose: create a draft sales document. Default type is Tax invoice.
Fields, top to bottom, with highlight keys:
- Document type (doc-type): tax invoice, tax invoice-receipt, receipt, proforma, delivery note.
- Customer (doc-customer): pick one or add new; new customer fields: name (doc-customer-name), tax id (doc-customer-tax-id), address (doc-customer-address), email (doc-customer-email). Above a fixed ILS amount the tax id is required.
- Dates: issue date (doc-date), due date (doc-due-date).
- Currency (doc-currency), document language (doc-language), VAT setting (doc-vat).
- Line items: Add item (doc-add-item); the first line description is doc-item-description.
- Payments, for receipt types: Add payment (doc-add-payment), with amount (doc-payment-amount), method (doc-payment-method), reference (doc-payment-reference); Add withholding (doc-add-withholding) for tax withheld at source.
- Notes (doc-notes).
- Save draft (doc-submit).
After saving you land on the document page: its status (doc-status), then Issue (doc-issue), then a confirmation (doc-confirm-issue). Issue assigns the number, signs the PDF, and above the Tax Authority threshold requests an allocation number. After issue the lines and customer are locked.
Rules the agent must not break: it teaches and highlights; the user fills and presses the buttons.
Go next: outbound, ita if an allocation number is required.

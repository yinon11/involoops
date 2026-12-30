# Settings (page key: settings, route /settings)
Purpose: account settings in six tabs: General, Invoices, Security, Billing, Team and Data. Only users allowed to manage settings can open it. Business details, the invoice template, payments and API keys have their own items under Settings in the sidebar.
Where: Settings, General ("הגדרות", "כללי").

## General ("כללי")
- **Account**: your name and sign-in email.
- **Business Name** ("שם העסק"): your own business's name, so the app never mistakes you for the supplier on invoices you upload. Optional.
- **Dashboard Currency** ("מטבע לוח הבקרה"): ILS, USD, EUR or GBP. Totals on the dashboards are converted to it; each invoice keeps its own currency.
- **Auto switch for managed accounts**, shown when another business gave you access: on sign-in, go straight into it.

## Invoices ("חשבוניות"), about reading supplier invoices
- **General Extraction Notes**: plain-language hints for reading every invoice (for example which date to use). Vendor notes on a vendor's page are added after these.
- **Auto-approve prompt**: whether to ask "auto-approve future invoices from this vendor?" after you approve one unchanged.
- **Income Sources**: mark vendors that pay you. Their uploaded documents count as income ("Uploaded income").

## Security ("אבטחה")
- **Add a Password** / **Change Your Password**: at least 8 characters. If you signed up with Google, add one to also sign in with email.
- **Two-Factor Authentication** ("אימות דו-שלבי"): **Enable MFA**, scan the QR code with an authenticator app (Google Authenticator, Authy, 1Password), type the 6-digit code, and save the backup codes; each works once. Later: **Regenerate backup codes** or **Disable MFA** (needs your password and a code).
- **Signed-in phones**: phones signed in to the InvoLoops phone app; **Sign out** disconnects one.
- **Danger Zone** (also on the Data tab).

## Billing ("חיוב")
- **Plan & Usage** ("מסלול ושימוש"): supplier invoices read this month against the monthly allowance (10 free). There is nothing to buy: to read more, add your own key below.
- **Your Claude API key (BYOK)**: paste a key from the Anthropic Console (starts with sk-ant-) and **Verify & save key**. It is checked with Anthropic and stored encrypted. Your allowance becomes 500 a month and Anthropic bills you directly. **Remove key** to go back. A Claude.ai subscription is not an API key. Issuing documents never needs a key.
- **Email invoice forwarding**: **Reserve my forwarding address** once; supplier invoices emailed to it are added automatically. **Copy** copies it.
- **Forward from another email**: add another address of yours (an old inbox, a bookkeeper's) that may forward invoices in. It must confirm by a link we email it; **Resend link** or **Remove**.

## Team ("צוות")
**Team members**: enter an email, tick what the person may do (view or edit invoices, vendors, customers, issued documents, see reports, manage settings), **Send invitation**. The link works once, for that email, for 7 days. Pending invitations: **Resend** or **Revoke**. Active members: change permissions and **Save**, "Sign in directly to my account", or **Remove**. Only the account owner can change the team, not a member acting inside the account.

## Data ("נתונים")
- **Sponsored offers**: "Use my figures to choose offers". Off means we don't use your account's figures to pick offers; general offers may still show. Only the owner can change it.
- **Danger Zone** ("אזור מסוכן"): **Request account deletion**, confirmed with your password (if the account has one) and by typing DELETE. Everything is erased after 30 days; until then **Cancel deletion — keep my account** undoes it.

Common questions: "Monthly invoice limit reached" (Billing tab, add your own Claude key, or wait for next month); "invite my accountant" (Team tab); "turn on two-step login" (Security tab).
Go next: business, template, api-keys.

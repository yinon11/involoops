# API keys (page key: api-keys, route /settings/api-keys)
Purpose: keys that let your own programs, website or automation work with your InvoLoops account through the REST API. Title "API Keys" ("מפתחות API").
Where: Settings, API keys.

## Your keys
Each key shows its name, mode, how many scopes it has, when it was created and last used. **Revoke** ("ביטול") stops a key at once; programs using it start getting errors.
A key is shown in full only once, when you create it. If you lose it, revoke it and create a new one.

## New API key ("מפתח API חדש")
- **Name**, for example "Website" or "Staging".
- **Mode**: **Test** (keys start inv_test_) can read data and create drafts and customers, but can't issue, send, void or credit a document. **Live** (inv_live_) can do everything its scopes allow. Both act on your real account; there is no separate sandbox.
- **Scopes**: what the key may do, grouped as Me, Business entity, Outbound (issuing documents), Customers, Items, Templates, Invoices (expenses), Vendors, Uploads, Compliance, which is read only, and Webhooks. **Select all**, **Clear**, or "All" per group. Give a key only what the program needs.
- **Create key**, then **Copy** and store it in a password manager or your server's secret store, and press "I've saved it".

## Related
- **Read the developer docs** (also Settings, API docs): endpoints, webhooks and examples. The docs are the only full description of the API.
- **AI assistants (MCP)**: Claude, ChatGPT and other assistants connect to https://involoops.com/api/mcp by signing in with your InvoLoops account and approving the permissions; no API key is needed for that. The assistant prepares drafts and issues only after you confirm.
- Each key has its own rate limit. Issuing through the API follows the same daily document limit as the app.

Common questions: "is there a sandbox" (use a Test key); "my server gets error 1010" (our network protection blocked the request; send a normal User-Agent header); "I lost my key" (revoke and create a new one).
Go next: settings.

import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { registerInvoloopsTools } from "@/lib/mcp/tools";

/**
 * The MCP request handler, shared by `/api/mcp` (bearer auth) and the help
 * agent's `/api/help/action` (session auth, allowlisted tools). Authentication
 * happens before this is called; the handler only sees the resulting AuthInfo.
 */
const INSTRUCTIONS =
  "InvoLoops MCP server. Users connect by signing in to their InvoLoops account (OAuth). " +
  "API keys (Settings → API Keys) are also supported for direct API use. " +
  "For business health / expenses / overspend questions start with " +
  "get_business_status (needs invoices:read), then get_spend_by_vendor or " +
  "get_spend_insights, and list_inbound_invoices to drill down. " +
  "For issuing invoices: create_outbound_invoice_draft → " +
  "update_outbound_invoice_draft (fix before issue) → " +
  "issue_outbound_invoice → send_outbound_invoice (outbound:* scopes). " +
  "Unwanted drafts: delete_outbound_invoice_draft (outbound:write; drafts only). " +
  "Reverse an issued invoice: issue_outbound_credit_note (outbound:issue). " +
  "Other tools cover customers, templates, vendors list, and me/business entity.";

export const mcp = createMcpHandler(
  () => {
    const server = new McpServer(
      { name: "InvoLoops", version: "1.0.0" },
      { instructions: INSTRUCTIONS },
    );
    registerInvoloopsTools(server);
    return server;
  },
  {
    legacy: "stateless",
    onerror: (err) => {
      console.error("[mcp]", err);
    },
  },
);


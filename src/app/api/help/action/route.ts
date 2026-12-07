import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { hasCap } from "@/lib/team/enforce";
import {
  HELP_ACTIONS,
  isHelpAction,
  issueTicket,
  redeemTicket,
  runHelpAction,
  summarize,
} from "@/lib/help-agent/actions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Lets the in-app help agent run MCP tools as the signed-in user.
 *
 * Called only by the app's own browser code (HelpAgent), never by TalkToPC:
 * the session cookie is the credential, so nothing secret is handed to the
 * agent. Two phases:
 *   prepare  { phase, tool, args }          read → result; change → ticket + summary
 *   run      { phase, tool, args, ticket }  runs a change the user confirmed
 * See src/lib/help-agent/actions.ts for the allowlist and the ticket rules.
 */
export async function POST(req: Request) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return new NextResponse(null, { status: 401 });
  // While a team member acts as the owner, `userId` is the owner's; the
  // member's own id is the originator. Audit both.
  const actorId = session.user.originator?.id ?? userId;

  // A custom header cannot be sent cross-site without a CORS preflight, which
  // this route never grants; Sec-Fetch-Site covers browsers that send it.
  if (req.headers.get("x-involoops-help") !== "1") {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const limit = await enforceRateLimit(`help-action:${actorId}`, 30, 60);
  if (!limit.ok) {
    return NextResponse.json(
      { error: "rate_limited", retryAfter: limit.retryAfter },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
    );
  }

  let body: {
    phase?: unknown;
    tool?: unknown;
    args?: unknown;
    ticket?: unknown;
    locale?: unknown;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const tool = body.tool;
  if (!isHelpAction(tool)) {
    return NextResponse.json({ error: "tool_not_allowed" }, { status: 403 });
  }
  const args =
    body.args && typeof body.args === "object" && !Array.isArray(body.args)
      ? (body.args as Record<string, unknown>)
      : {};
  const locale = body.locale === "en" ? "en" : "he";
  const def = HELP_ACTIONS[tool];
  const kind = def.kind;
  const origin = new URL(req.url).origin;

  const audit = (outcome: string) =>
    console.info(
      JSON.stringify({ evt: "help-action", userId, actorId, tool, kind, outcome }),
    );

  // Same team gates as the UI (read from the session, like `hasCap` there).
  // Checked on both phases, so `run` never relies on the check `prepare` made.
  for (const cap of def.caps) {
    if (!(await hasCap(cap))) {
      audit("capability-denied");
      return NextResponse.json({ error: "permission_denied" }, { status: 403 });
    }
  }

  if (body.phase === "prepare") {
    if (kind === "read") {
      const r = await runHelpAction(userId, tool, args, origin, req.headers.get("user-agent"));
      audit(r.ok ? "read-ok" : "read-error");
      return NextResponse.json({ status: "done", ok: r.ok, text: r.text });
    }
    const s = await summarize(userId, tool, args, locale);
    if (!s.ok) {
      audit(`summary-${s.error}`);
      return NextResponse.json(
        "field" in s ? { error: s.error, field: s.field } : { error: s.error },
        { status: 422 },
      );
    }
    audit("needs-confirmation");
    return NextResponse.json({
      status: "confirm",
      ticket: issueTicket(userId, tool, args, actorId),
      summary: s.summary,
    });
  }

  if (body.phase === "run") {
    if (kind === "read") {
      return NextResponse.json({ error: "bad_request" }, { status: 400 });
    }
    const ticket = typeof body.ticket === "string" ? body.ticket : "";
    if (!redeemTicket(ticket, userId, tool, args, actorId)) {
      audit("ticket-rejected");
      return NextResponse.json({ error: "ticket_invalid" }, { status: 403 });
    }
    const r = await runHelpAction(userId, tool, args, origin, req.headers.get("user-agent"));
    audit(r.ok ? "change-ok" : "change-error");
    return NextResponse.json({ status: "done", ok: r.ok, text: r.text });
  }

  return NextResponse.json({ error: "bad_request" }, { status: 400 });
}

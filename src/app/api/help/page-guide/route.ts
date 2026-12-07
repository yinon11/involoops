import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { readPageGuide } from "@/lib/help-agent/page-guide";

/**
 * Markdown guide for one screen, read by the in-app help agent. Product
 * description only, but kept behind the session like the rest of the app.
 */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) return new NextResponse(null, { status: 401 });
  const key = new URL(req.url).searchParams.get("key") ?? "";
  const markdown = await readPageGuide(key);
  if (!markdown) return NextResponse.json({ error: "unknown_page" }, { status: 404 });
  return NextResponse.json(
    { key, markdown },
    { headers: { "Cache-Control": "private, max-age=300" } },
  );
}

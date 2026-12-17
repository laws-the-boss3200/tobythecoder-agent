import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getChatSessionOwner, listWorkspaceFiles } from "@/lib/db";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Lists the workspace files saved for one chat session owned by the caller. */
export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json({ error: "Sign in to view workspace files." }, { status: 401 });
  }

  const sessionId = new URL(request.url).searchParams.get("sessionId")?.trim() ?? "";
  if (sessionId.length === 0 || sessionId.length > 200) {
    return NextResponse.json({ error: "A sessionId is required." }, { status: 400 });
  }

  try {
    const owner = await getChatSessionOwner(sessionId);
    if (owner === null || owner.userEmail !== session.user.email) {
      return NextResponse.json({ error: "Not found." }, { status: 404 });
    }
    return NextResponse.json({ files: await listWorkspaceFiles(sessionId) });
  } catch (error) {
    logger.error("Unable to list workspace files", { error: (error as Error | undefined)?.message });
    return NextResponse.json({ error: "Unable to load workspace files." }, { status: 503 });
  }
}

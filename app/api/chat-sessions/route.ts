import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { isChatHistoryEnabled } from "@/lib/chat-history";
import { listChatSessions, saveChatSession } from "@/lib/db";
import { logger } from "@/lib/logger";

const chatSessionInput = z.object({
  sessionId: z.string().trim().min(1).max(200),
  title: z.string().trim().min(1).max(120),
});

type Caller = { readonly email: string | null } | undefined;

/** Resolves the signed-in caller; development runs without Better Auth. */
async function resolveCaller(request: Request): Promise<Caller> {
  if (process.env.NODE_ENV === "development") return { email: null };

  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return undefined;
  return { email: session.user.email };
}

export async function GET(request: Request) {
  // Dormant without a database: an empty list, not a 503 the UI would surface.
  if (!isChatHistoryEnabled()) {
    return NextResponse.json({ sessions: [] });
  }

  const caller = await resolveCaller(request);
  if (!caller) {
    return NextResponse.json({ error: "Sign in to load chat sessions." }, { status: 401 });
  }

  try {
    return NextResponse.json({ sessions: await listChatSessions(caller.email) });
  } catch (error) {
    logger.error("Unable to load chat sessions", { error: (error as Error | undefined)?.message });
    return NextResponse.json({ error: "Unable to load chat sessions." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  if (!isChatHistoryEnabled()) {
    return NextResponse.json({ saved: false });
  }

  const caller = await resolveCaller(request);
  if (!caller) {
    return NextResponse.json({ error: "Sign in to save chat sessions." }, { status: 401 });
  }

  const parsed = chatSessionInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "A sessionId and title are required." }, { status: 400 });
  }

  try {
    const saved = await saveChatSession({
      id: parsed.data.sessionId,
      title: parsed.data.title,
      userEmail: caller.email,
    });
    return NextResponse.json({ saved }, { status: saved ? 201 : 200 });
  } catch (error) {
    logger.error("Unable to save chat session", { error: (error as Error | undefined)?.message });
    return NextResponse.json({ error: "Unable to save chat session." }, { status: 503 });
  }
}

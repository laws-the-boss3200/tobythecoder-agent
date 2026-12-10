import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import {
  isDatabaseEnabled,
  listChatAttachmentsForMessages,
  listChatMessages,
  saveChatMessage,
} from "@/lib/db";
import { logger } from "@/lib/logger";

const messageInput = z.object({
  content: z.string().trim().min(1).max(20_000),
  role: z.enum(["user", "assistant"]),
  sessionId: z.string().trim().min(1).max(200).nullish(),
});

const NO_STORE = { "cache-control": "no-store" } as const;

/** The signed-in caller. Messages belong to an account, so there is no anonymous path. */
async function callerEmail(request: Request): Promise<string | undefined> {
  const session = await auth.api.getSession({ headers: request.headers });
  return session?.user.email;
}

export async function GET(request: Request) {
  const email = await callerEmail(request);
  if (!email) {
    return NextResponse.json({ error: "Sign in to load messages." }, { status: 401 });
  }
  if (!isDatabaseEnabled()) {
    return NextResponse.json({ error: "Message history is not configured." }, { status: 503 });
  }

  const limitParam = Number(new URL(request.url).searchParams.get("limit"));
  const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 200) : 50;

  try {
    const messages = await listChatMessages(email, limit);
    // Each saved message carries its own files, so a reload still shows them.
    const files = await listChatAttachmentsForMessages(
      email,
      messages.map((message) => message.id),
    );
    return NextResponse.json(
      { messages: messages.map((message) => ({ ...message, attachments: files.get(message.id) ?? [] })) },
      { headers: NO_STORE },
    );
  } catch (error) {
    logger.error("Unable to load chat messages", { error: (error as Error | undefined)?.message });
    return NextResponse.json({ error: "Unable to load messages." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const email = await callerEmail(request);
  if (!email) {
    return NextResponse.json({ error: "Sign in to save messages." }, { status: 401 });
  }

  const parsed = messageInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "A role and message text are required." },
      { status: 400 },
    );
  }
  if (!isDatabaseEnabled()) {
    return NextResponse.json({ error: "Message history is not configured." }, { status: 503 });
  }

  try {
    const id = await saveChatMessage({
      content: parsed.data.content,
      role: parsed.data.role,
      sessionId: parsed.data.sessionId ?? null,
      userEmail: email,
    });
    return NextResponse.json({ id, saved: true }, { status: 201 });
  } catch (error) {
    logger.error("Unable to save chat message", { error: (error as Error | undefined)?.message });
    return NextResponse.json({ error: "Unable to save the message." }, { status: 503 });
  }
}

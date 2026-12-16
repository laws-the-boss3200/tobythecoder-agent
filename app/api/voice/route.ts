import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { readVoiceConfig, voiceResponseFor } from "@/lib/voice";

type Caller = { readonly email: string | null } | undefined;

/** Resolves the signed-in caller; development runs without Better Auth. */
async function resolveCaller(request: Request): Promise<Caller> {
  if (process.env.NODE_ENV === "development") return { email: null };

  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return undefined;
  return { email: session.user.email };
}

/** Reads the reply text a play button sends. */
async function readText(request: Request): Promise<string> {
  const body = (await request.json().catch(() => null)) as { text?: unknown } | null;
  return typeof body?.text === "string" ? body.text : "";
}

export async function POST(request: Request) {
  const config = readVoiceConfig();
  const caller = await resolveCaller(request);
  const result = await voiceResponseFor({
    config,
    signedIn: caller !== undefined,
    text: await readText(request),
  });

  if (result.kind === "audio") {
    // A fresh ArrayBuffer keeps the bytes exact and the Blob type happy.
    const audio = new Uint8Array(result.audio).buffer;
    return new NextResponse(new Blob([audio], { type: "audio/mpeg" }), {
      headers: {
        "cache-control": "no-store",
        "content-length": String(result.audio.byteLength),
        "content-type": "audio/mpeg",
      },
      status: 200,
    });
  }

  if (result.status === 502) {
    logger.error("Voice synthesis failed");
  }
  return NextResponse.json(result.body, { status: result.status });
}

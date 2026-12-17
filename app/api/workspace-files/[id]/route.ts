import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { getWorkspaceFileForUser } from "@/lib/db";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Shows one saved workspace file inline, or downloads it with ?download=1. */
export async function GET(
  request: Request,
  context: { readonly params: Promise<{ readonly id: string }> },
) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) {
    return NextResponse.json({ error: "Sign in to view workspace files." }, { status: 401 });
  }

  const { id } = await context.params;
  if (id.length === 0 || id.length > 200) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  try {
    const file = await getWorkspaceFileForUser(id, session.user.email);
    if (file === null) return NextResponse.json({ error: "Not found." }, { status: 404 });

    const download = new URL(request.url).searchParams.get("download") === "1";
    const name = file.filePath.split("/").pop() || "file.txt";
    const disposition = `${download ? "attachment" : "inline"}; filename="${name.replace(/["\\\r\n]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(name)}`;
    return new NextResponse(file.content, {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Disposition": disposition,
        "Content-Type": "text/plain; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
      },
      status: 200,
    });
  } catch (error) {
    logger.error("Unable to read workspace file", { error: (error as Error | undefined)?.message });
    return NextResponse.json({ error: "Unable to load the file." }, { status: 503 });
  }
}

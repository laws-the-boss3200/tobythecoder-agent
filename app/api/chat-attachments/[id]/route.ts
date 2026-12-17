import { resolveSignedInCaller } from "@/lib/api-auth";
import { readChatAttachment } from "@/lib/chat-attachment-route";

export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const caller = await resolveSignedInCaller(request);
  const { id } = await params;
  const download = new URL(request.url).searchParams.get("download") === "1";
  return readChatAttachment(id, caller?.email, { download });
}

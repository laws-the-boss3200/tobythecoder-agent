import { resolveSignedInCaller } from "@/lib/api-auth";
import { readChatAttachment } from "@/lib/chat-attachment-route";

export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const caller = await resolveSignedInCaller(request);
  const { id } = await params;
  return readChatAttachment(id, caller?.email);
}

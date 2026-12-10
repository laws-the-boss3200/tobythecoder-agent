import { resolveSignedInCaller } from "@/lib/api-auth";
import { uploadChatAttachments } from "@/lib/chat-attachment-route";

// The upload reads a file into memory and writes bytes to Postgres: Node only.
export const runtime = "nodejs";

export async function POST(request: Request) {
  const caller = await resolveSignedInCaller(request);
  return uploadChatAttachments(request, caller?.email);
}

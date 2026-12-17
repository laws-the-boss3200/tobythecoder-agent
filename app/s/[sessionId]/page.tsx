import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { AuthenticatedAgentChat } from "@/app/_components/authenticated-agent-chat";
import { auth } from "@/lib/auth";
import { getChatSessionOwner } from "@/lib/db";

export default async function SessionPage({
  params,
}: {
  readonly params: Promise<{ readonly sessionId: string }>;
}) {
  const { sessionId } = await params;

  // A saved session belongs to one account. Someone else's session id cannot be
  // opened, even if they guess it; eve still enforces its own session access.
  const session = await auth.api.getSession({ headers: await headers() });
  if (session) {
    try {
      const owner = await getChatSessionOwner(sessionId);
      if (owner !== null && owner.userEmail !== session.user.email) notFound();
    } catch {
      // The store being unreachable must not lock a person out of their own chat.
    }
  }

  return <AuthenticatedAgentChat sessionId={sessionId} />;
}

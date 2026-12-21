import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/server-session";
import { isChatHistoryEnabled } from "@/lib/chat-history";
import { isVoiceEnabled } from "@/lib/voice";
import { AgentChat } from "./agent-chat";
import { AccountControl } from "./web-chat-auth";

export async function AuthenticatedAgentChat({
  sessionId,
  sessionless,
}: {
  readonly sessionId?: string;
  readonly sessionless?: boolean;
}) {
  // Resolved on the server: DATABASE_URL is not exposed to the client bundle.
  const chatHistoryEnabled = isChatHistoryEnabled();
  // The voice button is absent unless both ElevenLabs env vars are set.
  const voiceEnabled = isVoiceEnabled();

  const session = await getServerSession();
  if (!session) redirect("/login");

  return (
    <>
      <AgentChat
        chatHistoryEnabled={chatHistoryEnabled}
        sessionId={sessionId}
        sessionless={sessionless}
        voiceEnabled={voiceEnabled}
      />
      <AccountControl
        email={session.user.email}
        image={session.user.image}
        name={session.user.name}
      />
    </>
  );
}

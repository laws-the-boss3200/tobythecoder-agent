import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { isChatHistoryEnabled } from "@/lib/chat-history";
import { AgentChat } from "./agent-chat";
import { AccountControl, SignIn } from "./web-chat-auth";

export async function AuthenticatedAgentChat({
  sessionId,
  sessionless,
}: {
  readonly sessionId?: string;
  readonly sessionless?: boolean;
}) {
  // Resolved on the server: DATABASE_URL is not exposed to the client bundle.
  const chatHistoryEnabled = isChatHistoryEnabled();

  if (process.env.NODE_ENV === "development") {
    return (
      <AgentChat
        chatHistoryEnabled={chatHistoryEnabled}
        sessionId={sessionId}
        sessionless={sessionless}
      />
    );
  }

  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return <SignIn />;

  return (
    <>
      <AgentChat
        chatHistoryEnabled={chatHistoryEnabled}
        sessionId={sessionId}
        sessionless={sessionless}
      />
      <AccountControl
        email={session.user.email}
        image={session.user.image}
        name={session.user.name}
      />
    </>
  );
}

import type { Metadata } from "next";
import { AuthenticatedAgentChat } from "@/app/_components/authenticated-agent-chat";

export const metadata: Metadata = {
  title: "Chat",
  description: "Talk to Tobythecoder and get cited, verified answers.",
};

export default function ChatPage() {
  return <AuthenticatedAgentChat />;
}

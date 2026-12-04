import type { Metadata } from "next";
import { AuthenticatedAgentChat } from "@/app/_components/authenticated-agent-chat";

export const metadata: Metadata = {
  title: "Chat",
  description: "Build something new or fix a repo with Toby the Coder.",
};

export default function ChatPage() {
  return <AuthenticatedAgentChat />;
}

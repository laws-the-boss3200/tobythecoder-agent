"use client";

import { ClientError, type MessagePart } from "eve/client";
import {
  activeTurn,
  activity,
  failure,
  interaction,
  interactions,
  turns,
  type Activity,
} from "eve/events";
import { useEveAgent } from "eve/react";
import {
  ActivityIcon,
  AlertCircleIcon,
  BrainIcon,
  PlusIcon,
  ShieldIcon,
  SquareIcon,
  ZapIcon,
  type LucideIcon,
} from "lucide-react";
import { useRef, useState } from "react";
import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
  ConversationTopFade,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent } from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputButton,
  type PromptInputMessage,
  PromptInputSubmit,
  PromptInputTextarea,
  usePromptInputAttachments,
} from "@/components/ai-elements/prompt-input";
import { Button } from "@/components/ui/button";
import { Trace, TraceIcon, TraceLine, TraceTitle } from "@/components/ui/trace";
import { cn } from "@/lib/utils";
import { AgentMessage } from "./agent-message";
import { ElectrifiedBackground } from "./electrified-background";
import { RecentSessions } from "./recent-sessions";
import { WEB_CHAT_AGENT } from "@/app/eve-agent";

const DEFAULT_AGENT_NAME = "tobythecoder";
const DEFAULT_CHAT_TITLE = "New chat";
const AGENT_NAME = WEB_CHAT_AGENT ?? DEFAULT_AGENT_NAME;

export function AgentChat({
  chatHistoryEnabled,
  sessionId,
  sessionless = false,
}: {
  readonly chatHistoryEnabled: boolean;
  readonly sessionId?: string;
  readonly sessionless?: boolean;
}) {
  const [cancellationError, setCancellationError] = useState<string>();
  const [hasInputText, setHasInputText] = useState(false);
  const hasSubmittedMessage = useRef(false);
  const pendingSessionTitle = useRef<string | undefined>(undefined);
  const recordedSessionIds = useRef(new Set<string>());
  const recordSession = (nextSessionId: string, title: string) => {
    if (!chatHistoryEnabled || recordedSessionIds.current.has(nextSessionId)) return;
    recordedSessionIds.current.add(nextSessionId);
    // Chat history is a nice-to-have: a failed save never blocks the conversation.
    void fetch("/api/chat-sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sessionId: nextSessionId, title }),
    }).catch(() => undefined);
  };
  const replaceSessionRoute = (nextSessionId: string) => {
    if (sessionId !== undefined) return;
    // Framework routers (Next.js, TanStack Router) patch window.history; navigating
    // through them would remount this route and detach the active stream.
    History.prototype.replaceState.call(
      window.history,
      window.history.state,
      "",
      `/s/${encodeURIComponent(nextSessionId)}`,
    );
  };
  const agent = useEveAgent({
    agent: WEB_CHAT_AGENT,
    prewarm: hasInputText,
    initialSession:
      sessionId === undefined
        ? undefined
        : {
            sessionId,
            streamIndex: 0,
          },
    resume: sessionId !== undefined,
    onSessionChange(session) {
      if (!hasSubmittedMessage.current || session === undefined) return;
      replaceSessionRoute(session.sessionId);
      recordSession(session.sessionId, pendingSessionTitle.current ?? DEFAULT_CHAT_TITLE);
    },
  });

  const isBusy = agent.status === "busy";
  // A turn waiting on a person is open while the store is idle; it still takes steering and Stop.
  const turnOpen = activeTurn(agent.view) !== undefined;
  const isResuming = agent.status === "resuming";
  const isEmpty = agent.messages.length === 0;
  const lastMessage = agent.messages.at(-1);
  const isPendingAssistantShell =
    lastMessage?.role === "assistant" && lastMessage.parts.length === 0;
  const now = activity(agent.view);
  // Show what the agent is doing until its message has something to show, unless it waits on you.
  const showPendingThinking =
    isBusy &&
    now.kind !== "waiting-on-interaction" &&
    (lastMessage?.role !== "assistant" || isPendingAssistantShell);
  const failed =
    isBusy || isResuming ? undefined : failure(agent.view, turns(agent.view).at(-1)?.turnId);
  const turnFailure =
    failed?.code === "MODEL_CALL_FAILED"
      ? "The model is temporarily unavailable. Please try again."
      : failed?.message;
  const errorMessage = cancellationError ?? agent.error?.message ?? turnFailure;
  const hasConversationContent = sessionless || !isEmpty || errorMessage !== undefined;
  const showConversationLayout = isResuming || hasConversationContent;
  const activeSessionId = sessionId ?? agent.session?.sessionId;
  // A session that ended outside eve never settles its requests, so they stay open, yet it
  // accepts no answer. Once the server says so, stop offering them.
  const sessionEnded =
    agent.error instanceof ClientError && agent.error.code === "session_not_active";
  // Answers are accepted while work runs; the server's settlement closes each request.
  const canRespond = (interactionId: string) =>
    !isResuming && !sessionEnded && interaction(agent.view, interactionId)?.status === "open";
  // A tool call can ask several questions at once, and its message part holds only the latest.
  const questionsFor = (callId: string) =>
    interactions(agent.view).filter(
      (input) => input.request.kind === "question" && input.call?.callId === callId,
    );

  const requestCancellation = () => {
    setCancellationError(undefined);
    void agent.cancel().catch((error: unknown) => {
      setCancellationError(toErrorMessage(error));
    });
  };

  const handleSubmit = async (message: PromptInputMessage) => {
    const text = message.text.trim();
    if ((text.length === 0 && message.files.length === 0) || isResuming) return;

    setHasInputText(false);
    setCancellationError(undefined);
    pendingSessionTitle.current = text.slice(0, 120) || DEFAULT_CHAT_TITLE;
    hasSubmittedMessage.current = true;
    if (agent.session !== undefined) {
      replaceSessionRoute(agent.session.sessionId);
      // A session prewarmed while typing exists before its first message is admitted.
      recordSession(agent.session.sessionId, pendingSessionTitle.current);
    }
    const options = turnOpen ? { turnPolicy: "steer" as const } : undefined;

    if (message.files.length === 0) {
      await agent.send(text, options);
      return;
    }

    const parts: MessagePart[] = [];
    if (text.length > 0) {
      parts.push({ text, type: "text" });
    }
    for (const file of message.files) {
      parts.push({
        data: file.url,
        filename: file.filename,
        mediaType: file.mediaType,
        type: "file",
      });
    }

    await agent.send(parts, options);
  };

  const composer = (
    <PromptInput onSubmit={handleSubmit}>
      <PromptInputTextarea
        disabled={isResuming}
        onChange={(event) => setHasInputText(event.currentTarget.value.trim().length > 0)}
        placeholder="Route a command into the storm…"
      />
      <ComposerAction
        hasInputText={hasInputText}
        canCancel={turnOpen}
        isResuming={isResuming}
        onCancel={requestCancellation}
      />
    </PromptInput>
  );

  return (
    <main className="relative min-h-dvh overflow-hidden bg-transparent text-foreground">
      <ElectrifiedBackground />
      <div className="relative z-10 flex min-h-dvh flex-col">
        {showConversationLayout ? (
          <ChatHeader canStartNewChat={activeSessionId !== undefined} />
        ) : null}

        {showConversationLayout ? (
          <Conversation
            className="min-h-0 flex-1"
            initial={sessionId === undefined ? undefined : false}
            resize={activeSessionId === undefined ? "smooth" : "instant"}
            scrollRestorationKey={
              isEmpty || activeSessionId === undefined
                ? undefined
                : `eve:web-chat-scroll:${activeSessionId}`
            }
          >
            <ConversationTopFade className="top-16" />
            <ConversationContent className="mx-auto w-full max-w-3xl gap-6 px-4 pt-24 pb-48 sm:px-6">
              {chatHistoryEnabled && sessionless && isEmpty && !isResuming ? (
                <RecentSessions />
              ) : null}
              {agent.messages.map((message) =>
                showPendingThinking &&
                isPendingAssistantShell &&
                message.id === lastMessage.id ? null : (
                  <AgentMessage
                    canRespond={canRespond}
                    key={message.id}
                    message={message}
                    questionsFor={questionsFor}
                    view={agent.view}
                    onAnswers={async (answers) => {
                      setCancellationError(undefined);
                      await agent.respond(answers).catch((cause: unknown) => {
                        setCancellationError(
                          cause instanceof Error ? cause.message : "Unable to submit the answer.",
                        );
                      });
                    }}
                  />
                ),
              )}
              {showPendingThinking ? <PendingActivity activity={now} /> : null}
              {errorMessage ? <ErrorMessage message={errorMessage} /> : null}
            </ConversationContent>
            <ConversationScrollButton />
          </Conversation>
        ) : null}

        <div
          className={cn(
            "mx-auto w-full px-4 sm:px-6",
            showConversationLayout
              ? "fixed bottom-0 left-1/2 z-20 max-w-3xl -translate-x-1/2 pb-6"
              : "flex max-w-4xl flex-1 flex-col items-center justify-center gap-10 pb-[12vh] pt-24",
          )}
        >
          {showConversationLayout ? null : <RaidenHero agentName={AGENT_NAME} />}
          <div
            className={cn(
              "w-full rounded-3xl border p-1 shadow-[0_0_60px_rgba(56,189,248,0.4)]",
              showConversationLayout
                ? "border-cyan-400/30 bg-[#040812cc] backdrop-blur-xl"
                : "border-cyan-300/30 bg-[#050c19d9] backdrop-blur-2xl",
            )}
          >
            {composer}
          </div>
        </div>
      </div>
    </main>
  );
}

function RaidenHero({ agentName }: { readonly agentName: string }) {
  return (
    <div className="flex flex-col items-center gap-6 text-center text-slate-100">
      <span className="text-[11px] uppercase tracking-[0.65em] text-cyan-200/90">
        Lord Raiden's verification storm
      </span>
      <div className="space-y-4">
        <p className="text-4xl font-semibold tracking-tight text-white drop-shadow-[0_0_25px_rgba(14,165,233,0.65)] sm:text-5xl">
          KnowledgeForge • {agentName}
        </p>
        <p className="text-base text-slate-200 sm:text-lg">
          Mortal Kombat Outworld energy, but civilized: every claim electrified, every citation logged,
          every hallucination incinerated. Step into the storm and make the forge work for you.
        </p>
      </div>
      <div className="grid w-full gap-3 sm:grid-cols-3">
        <HeroStat detail="facts actively under charge" icon={ZapIcon} label="Surge" value="40K+" />
        <HeroStat detail="independent sources per verified claim" icon={ShieldIcon} label="Integrity" value="≥2" />
        <HeroStat detail="regression tolerance before rollback" icon={ActivityIcon} label="Daily gate" value="0.03" />
      </div>
    </div>
  );
}

function HeroStat({
  icon: Icon,
  label,
  value,
  detail,
}: {
  readonly icon: LucideIcon;
  readonly label: string;
  readonly value: string;
  readonly detail: string;
}) {
  return (
    <div className="flex flex-col items-center gap-1 rounded-2xl border border-white/15 bg-white/5 px-4 py-3 text-center shadow-[0_0_35px_rgba(14,165,233,0.35)]">
      <span className="rounded-full bg-cyan-400/20 p-2 text-cyan-200">
        <Icon className="size-4" />
      </span>
      <p className="text-2xl font-semibold text-white">{value}</p>
      <p className="text-[10px] uppercase tracking-[0.5em] text-cyan-100/80">{label}</p>
      <p className="text-sm text-slate-200/80">{detail}</p>
    </div>
  );
}

function ComposerAction({
  hasInputText,
  canCancel,
  isResuming,
  onCancel,
}: {
  readonly hasInputText: boolean;
  readonly canCancel: boolean;
  readonly isResuming: boolean;
  readonly onCancel: () => void;
}) {
  const attachments = usePromptInputAttachments();
  const canSubmit = hasInputText || attachments.files.length > 0;

  if (!canCancel || canSubmit) {
    return <PromptInputSubmit disabled={isResuming} />;
  }

  return (
    <PromptInputButton
      aria-label="Stop"
      className="absolute right-2.5 bottom-2.5"
      onClick={onCancel}
      variant="outline"
    >
      <SquareIcon className="size-3 fill-current" />
    </PromptInputButton>
  );
}

function ErrorMessage({ message }: { readonly message: string }) {
  return (
    <Message className="max-w-full" from="assistant">
      <MessageContent>
        <div
          className="flex w-full items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm"
          role="alert"
        >
          <AlertCircleIcon className="mt-0.5 size-4 shrink-0 text-destructive" />
          <div>
            <p className="font-medium">Request failed</p>
            <p className="mt-0.5 text-muted-foreground">{message}</p>
          </div>
        </div>
      </MessageContent>
    </Message>
  );
}

function ChatHeader({ canStartNewChat }: { readonly canStartNewChat: boolean }) {
  return (
    <header className="pointer-events-none fixed top-0 right-0 left-0 z-30 h-16">
      <div className="relative mx-auto flex h-full w-full max-w-4xl items-center justify-center border-b border-white/10 bg-[#030714cc] px-24 backdrop-blur-2xl">
        <span className="truncate text-sm uppercase tracking-[0.4em] text-cyan-100/80">
          {AGENT_NAME}
        </span>
        {canStartNewChat ? (
          <Button
            aria-label="Start a new chat"
            className="pointer-events-auto fixed top-4 right-6 border border-white/20 bg-white/5 pr-4 text-white hover:bg-white/10"
            onClick={() => window.location.assign("/s")}
            size="sm"
            type="button"
            variant="ghost"
          >
            <PlusIcon className="size-4" />
            <span className="hidden font-normal text-sm sm:inline">New chat</span>
          </Button>
        ) : null}
      </div>
    </header>
  );
}

function PendingActivity({ activity }: { readonly activity: Activity }) {
  return (
    <Message aria-live="polite" from="assistant">
      <MessageContent>
        <Trace>
          <TraceLine status="running">
            <TraceIcon>
              <BrainIcon />
            </TraceIcon>
            <TraceTitle>{activityLabel(activity)}</TraceTitle>
          </TraceLine>
        </Trace>
      </MessageContent>
    </Message>
  );
}

function activityLabel(activity: Activity): string {
  switch (activity.kind) {
    case "calling":
      return activity.names.join(", ");
    case "waiting-on-tasks":
      return `Waiting on ${activity.tasks.map((task) => task.name).join(", ")}`;
    case "compacting":
      return "Compacting the conversation";
    default:
      return "Thinking";
  }
}

function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unable to cancel the response.";
}

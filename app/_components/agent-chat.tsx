"use client";

import Link from "next/link";
import { ClientError } from "eve/client";
import {
  activeTurn,
  activity,
  calls,
  deliveries,
  failure,
  interaction,
  interactions,
  turns,
  type Activity,
  type SessionView,
} from "eve/events";
import { useEveAgent } from "eve/react";
import {
  ActivityIcon,
  AlertCircleIcon,
  BrainIcon,
  CopyIcon,
  PlusIcon,
  ShieldCheckIcon,
  ShieldIcon,
  SquareIcon,
  ZapIcon,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  CHAT_ATTACHMENT_ACCEPT,
  MAX_CHAT_ATTACHMENTS,
  MAX_CHAT_ATTACHMENT_BYTES,
  type ChatAttachmentView,
} from "@/lib/chat-attachment";
import { chatMessageError } from "@/lib/chat-message";
import { draftReceipt, flattenCallOutput, humanDuration, type ReceiptDraft } from "@/lib/turn-receipt";
import { classifyTask, explainTiming, measureSteps } from "@/lib/build-timing";
import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
  ConversationTopFade,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputAddButton,
  PromptInputAttachmentChips,
  PromptInputButton,
  type PromptInputMessage,
  PromptInputSubmit,
  PromptInputTextarea,
} from "@/components/ai-elements/prompt-input";
import { Button } from "@/components/ui/button";
import { Trace, TraceIcon, TraceLine, TraceTitle } from "@/components/ui/trace";
import { cn } from "@/lib/utils";
import type { LoopStep } from "@/agent/lib/model-router";
import { LOOP_STEP_TOOL, stepFromCall } from "@/agent/lib/loop-step";
import { appendTranscript } from "@/lib/dictation";
import { captionFor, modelLabel } from "@/lib/loop-rail";
import { AgentMessage } from "./agent-message";
import { BuildTimer, type BuildTimerState } from "./build-timer";
import { ChatAttachments } from "./chat-attachments";
import { DictationButton, useDictation } from "./dictation";
import { ElectrifiedBackground } from "./electrified-background";
import { LoopRail } from "./loop-rail";
import { RecentSessions } from "./recent-sessions";
import { TobyFace } from "./toby-face";
import { WEB_CHAT_AGENT } from "@/app/eve-agent";

const DEFAULT_AGENT_NAME = "tobythecoder";
const DEFAULT_CHAT_TITLE = "New chat";
const AGENT_NAME = WEB_CHAT_AGENT ?? DEFAULT_AGENT_NAME;

/** One saved message from the user's conversation in Postgres. */
type SavedChatMessage = {
  readonly attachments?: readonly ChatAttachmentView[];
  readonly content: string;
  readonly createdAt: string;
  readonly id: string;
  readonly role: "user" | "assistant";
};

/**
 * The prompt form clears itself on submit. A blocked message is put back so it
 * can be shortened instead of typed again.
 */
function restoreComposerText(text: string) {
  requestAnimationFrame(() => {
    const box = document.querySelector<HTMLTextAreaElement>('textarea[name="message"]');
    if (!box) return;
    box.value = text;
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

/**
 * Counts one real send against the account's daily limit before anything is
 * sent. A refusal carries the line the chat shows; a check that cannot run is
 * also a refusal, so an unreachable limit can never let a send through.
 */
type UsageSnapshot = {
  readonly limit: number;
  readonly plan: string;
  readonly remaining: number;
  readonly used: number;
};

type UsageState =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly usage: UsageSnapshot }
  | { readonly status: "error" };

function usageFromBody(body: unknown): UsageSnapshot | undefined {
  if (body === null || typeof body !== "object") return undefined;
  const value = body as Record<string, unknown>;
  if (
    typeof value.limit !== "number" ||
    typeof value.used !== "number" ||
    typeof value.remaining !== "number" ||
    typeof value.plan !== "string"
  ) {
    return undefined;
  }
  return { limit: value.limit, plan: value.plan, remaining: value.remaining, used: value.used };
}

async function reserveChatMessage(): Promise<{
  readonly allowed: boolean;
  readonly message?: string;
  readonly usage?: UsageSnapshot;
}> {
  try {
    const response = await fetch("/api/chat-quota", { method: "POST" });
    const body = (await response.json().catch(() => null)) as
      | { allowed?: unknown; error?: unknown }
      | null;
    if (response.ok && body?.allowed === true) {
      return { allowed: true, usage: usageFromBody(body) };
    }
    return {
      allowed: false,
      message:
        typeof body?.error === "string"
          ? body.error
          : "Your message limit could not be checked. Try again.",
    };
  } catch {
    return { allowed: false, message: "Your message limit could not be checked. Try again." };
  }
}

/** Writes one message to the signed-in user's saved conversation. */
async function postChatMessage(input: {
  readonly content: string;
  readonly role: "user" | "assistant";
  readonly sessionId: string | null;
}): Promise<string | undefined> {
  try {
    const response = await fetch("/api/chat-messages", {
      body: JSON.stringify(input),
      headers: { "content-type": "application/json" },
      method: "POST",
    });
    if (!response.ok) return undefined;
    const body = (await response.json().catch(() => null)) as { id?: unknown } | null;
    return typeof body?.id === "string" ? body.id : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Stores the chosen files against the message that was just saved. The composer
 * holds each choice as a data: URL, so the bytes travel back out from there.
 */
async function uploadChatAttachments(
  files: PromptInputMessage["files"],
  messageId: string,
): Promise<ChatAttachmentView[]> {
  const form = new FormData();
  form.append("messageId", messageId);
  for (const file of files) {
    const blob = await (await fetch(file.url)).blob();
    form.append("files", blob, file.filename ?? "attachment");
  }

  const response = await fetch("/api/chat-attachments", { body: form, method: "POST" });
  const body = (await response.json().catch(() => null)) as {
    attachments?: ChatAttachmentView[];
    error?: string;
  } | null;
  if (!response.ok) throw new Error(body?.error ?? "The files did not upload. Try again.");
  if (!Array.isArray(body?.attachments)) throw new Error("The files did not upload. Try again.");
  return body.attachments;
}

export function AgentChat({
  chatHistoryEnabled,
  sessionId,
  sessionless = false,
  voiceEnabled,
}: {
  readonly chatHistoryEnabled: boolean;
  readonly sessionId?: string;
  readonly sessionless?: boolean;
  readonly voiceEnabled: boolean;
}) {
  const [cancellationError, setCancellationError] = useState<string>();
  const [messageError, setMessageError] = useState<string>();
  const [savedMessages, setSavedMessages] = useState<SavedChatMessage[]>([]);
  const savedMessageIds = useRef(new Set<string>());
  // Files stored for messages this tab sent, keyed by the message eve shows.
  const pendingAttachments = useRef<{ attachments: ChatAttachmentView[]; text: string }[]>([]);
  const [attachmentsByMessageId, setAttachmentsByMessageId] = useState<
    Record<string, readonly ChatAttachmentView[]>
  >({});
  const [hasInputText, setHasInputText] = useState(false);
  const [usage, setUsage] = useState<UsageState>({ status: "loading" });
  const [receipt, setReceipt] = useState<(ReceiptDraft & { token: string }) | undefined>();
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/chat-quota", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Usage returned ${response.status}`);
        const snapshot = usageFromBody(await response.json());
        if (!snapshot) throw new Error("Usage was not in the answer.");
        setUsage({ status: "ready", usage: snapshot });
      })
      .catch(() => {
        if (!controller.signal.aborted) setUsage({ status: "error" });
      });
    return () => controller.abort();
  }, []);
  const [buildTimer, setBuildTimer] = useState<BuildTimerState>({ phase: "idle" });
  // The estimate the timer is comparing against, kept for the turn that ends.
  const estimateRef = useRef<{
    estimateSeconds: number | null;
    recentActuals: number[];
    sampleSize: number;
  }>({ estimateSeconds: null, recentActuals: [], sampleSize: 0 });
  const hasSubmittedMessage = useRef(false);
  const pendingSessionTitle = useRef<string | undefined>(undefined);
  const recordedSessionIds = useRef(new Set<string>());
  const recordedTurnIds = useRef(new Set<string>());
  const routedSessionId = useRef<string | undefined>(sessionId);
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
    // Write the URL only when the conversation id changes, not on every streamed event.
    if (routedSessionId.current === nextSessionId) return;
    const path = `/s/${encodeURIComponent(nextSessionId)}`;
    routedSessionId.current = nextSessionId;
    if (window.location.pathname === path) return;
    // Framework routers (Next.js, TanStack Router) patch window.history; navigating
    // through them would remount this route and detach the active stream.
    try {
      History.prototype.replaceState.call(window.history, window.history.state, "", path);
    } catch {
      // A browser history rate limit must never break the live turn.
    }
  };
  /**
   * Starts the timer the moment a task is sent. The estimate comes from the
   * server's stored history; with no history it stays null and says so.
   */
  const startBuildTimer = async (prompt: string) => {
    const startedAt = Date.now();
    estimateRef.current = { estimateSeconds: null, recentActuals: [], sampleSize: 0 };
    setBuildTimer({ phase: "estimating", startedAt });

    try {
      const response = await fetch("/api/build-timings/estimate", {
        body: JSON.stringify({ prompt }),
        headers: { "content-type": "application/json" },
        method: "POST",
      });
      const body = (await response.json().catch(() => ({}))) as {
        estimateSeconds?: number | null;
        recentActuals?: number[];
        sampleSize?: number;
      };
      const estimateSeconds =
        typeof body.estimateSeconds === "number" ? body.estimateSeconds : null;
      estimateRef.current = {
        estimateSeconds,
        recentActuals: Array.isArray(body.recentActuals) ? body.recentActuals : [],
        sampleSize: typeof body.sampleSize === "number" ? body.sampleSize : 0,
      };
      setBuildTimer({
        estimateSeconds,
        phase: "running",
        sampleSize: estimateRef.current.sampleSize,
        startedAt,
      });
    } catch {
      setBuildTimer({ estimateSeconds: null, phase: "running", sampleSize: 0, startedAt });
    }
  };

  /**
   * Closes the timer with the time the turn measured, Toby's explanation of the
   * gap, and one saved row so the next estimate has this build to learn from.
   */
  const recordBuildTiming = (
    draft: ReceiptDraft,
    turnCalls: readonly {
      endedAt?: string;
      error?: { message: string };
      label: string;
      name: string;
      startedAt?: string;
      state?: string;
    }[],
  ) => {
    const measurement = measureSteps(
      turnCalls.map((call) => ({
        endedAt: call.endedAt,
        error: call.error?.message,
        label: call.label,
        name: call.name,
        startedAt: call.startedAt,
        state: call.state,
      })),
    );
    const taskType = classifyTask(draft.prompt);
    const { estimateSeconds, recentActuals } = estimateRef.current;
    const cause = explainTiming({
      actualSeconds: draft.durationSeconds,
      estimateSeconds,
      measurement,
      recentActuals,
      taskType,
    });

    setBuildTimer({
      actualSeconds: draft.durationSeconds,
      cause,
      estimateSeconds,
      phase: "done",
    });

    // The record is additive: a store that is off or unreachable never interrupts
    // the conversation, and the timer still shows the measured result.
    void fetch("/api/build-timings", {
      body: JSON.stringify({
        actualSeconds: draft.durationSeconds,
        cause,
        estimateSeconds,
        failedSteps: measurement.failed,
        prompt: draft.prompt,
        stepCount: measurement.total,
        steps: turnCalls.map((call) => ({
          label: call.label.slice(0, 200),
          seconds:
            call.startedAt === undefined || call.endedAt === undefined
              ? null
              : Math.max(
                  0,
                  Math.round((Date.parse(call.endedAt) - Date.parse(call.startedAt)) / 1000),
                ),
          state: call.state ?? "unknown",
        })),
        taskType,
      }),
      headers: { "content-type": "application/json" },
      method: "POST",
    }).catch(() => undefined);
  };

  /**
   * A finished turn becomes a task with a proof receipt: its ordered tool steps, the
   * test counts those commands reported, and Verified only when they passed.
   */
  const recordTurn = (view: SessionView) => {
    const turn = turns(view)
      .filter((candidate) => candidate.status === "settled")
      .at(-1);
    if (turn === undefined || recordedTurnIds.current.has(turn.turnId)) return;

    const turnCalls = calls(view, { kind: "tool", turnId: turn.turnId });
    // A plain answer did no work, so it is a conversation, not a task.
    if (turnCalls.length === 0) {
      setBuildTimer({ phase: "idle" });
      return;
    }
    recordedTurnIds.current.add(turn.turnId);

    const asked = deliveries(view, { turnId: turn.turnId })
      .flatMap((delivery) => delivery.parts ?? [])
      .flatMap((part) => (part.kind === "text" ? [part.text] : []))
      .join("\n")
      .trim();

    const draft = draftReceipt(
      {
        calls: turnCalls.map((call) => ({
          endedAt: call.endedAt,
          error: call.error?.message,
          label: call.label,
          name: call.name,
          output: flattenOutput(call.output),
          startedAt: call.startedAt,
          state: call.state,
        })),
        prompt: asked.length > 0 ? asked : (pendingSessionTitle.current ?? ""),
        turnFailed: turn.outcome !== "completed",
      },
      { endedAt: turn.endedAt, startedAt: turn.startedAt },
    );

    recordBuildTiming(draft, turnCalls);

    // The receipt is additive: a store that is switched off or unreachable never
    // interrupts the conversation.
    void fetch("/api/receipts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(draft),
    })
      .then(async (response) => {
        if (!response.ok) return;
        const body = (await response.json()) as { token?: string };
        if (typeof body.token === "string") setReceipt({ ...draft, token: body.token });
      })
      .catch(() => undefined);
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
    onFinish(snapshot) {
      recordTurn(snapshot.view);
    },
  });

  // The saved files wait here until eve shows the message they belong to, then
  // they are pinned to that message id and never move again.
  useEffect(() => {
    if (pendingAttachments.current.length === 0) return;
    const claimed = new Set<number>();
    const found: Record<string, ChatAttachmentView[]> = {};
    for (const message of agent.messages) {
      if (message.role !== "user") continue;
      const text = message.parts
        .flatMap((part) => (part.type === "text" ? [part.text] : []))
        .join("\n")
        .trim();
      const index = pendingAttachments.current.findIndex(
        (pending, position) => !claimed.has(position) && pending.text === text,
      );
      if (index === -1) continue;
      claimed.add(index);
      found[message.id] = pendingAttachments.current[index]!.attachments;
    }
    if (claimed.size === 0) return;
    pendingAttachments.current = pendingAttachments.current.filter(
      (_, index) => !claimed.has(index),
    );
    setAttachmentsByMessageId((previous) => ({ ...previous, ...found }));
  }, [agent.messages]);

  // The stored conversation belongs to the account, and it is shown on the new
  // chat page, which has no eve session of its own to resume.
  useEffect(() => {
    if (sessionId !== undefined) return;
    const controller = new AbortController();
    fetch("/api/chat-messages?limit=50", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return;
        const body = (await response.json()) as { messages?: SavedChatMessage[] };
        setSavedMessages(body.messages ?? []);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [sessionId]);

  // One row per finished reply. A failed turn has no reply text, so it saves none.
  useEffect(() => {
    if (!chatHistoryEnabled || agent.status === "busy" || agent.status === "resuming") return;
    for (const message of agent.messages) {
      if (message.role !== "assistant" || savedMessageIds.current.has(message.id)) continue;
      const text = message.parts
        .flatMap((part) => (part.type === "text" ? [part.text] : []))
        .join("\n")
        .trim();
      if (text.length === 0) continue;
      savedMessageIds.current.add(message.id);
      void postChatMessage({
        content: text,
        role: "assistant",
        sessionId: agent.session?.sessionId ?? null,
      });
    }
  }, [agent.messages, agent.session?.sessionId, agent.status, chatHistoryEnabled]);

  const isBusy = agent.status === "busy";
  // A turn waiting on a person is open while the store is idle; it still takes steering and Stop.
  const turnOpen = activeTurn(agent.view) !== undefined;
  const isResuming = agent.status === "resuming";

  // The step the running turn declared, read the way agent/agent.ts reads it: the
  // latest completed `loop_step` call in that turn. No open turn means no step.
  const runningTurn = activeTurn(agent.view);
  const declaredStep =
    runningTurn === undefined
      ? undefined
      : calls(agent.view, { name: LOOP_STEP_TOOL, turnId: runningTurn.turnId })
          .filter((call) => call.state === "completed")
          .at(-1);
  // `understand` lights no rail step, so the rail stays dark until plan is declared.
  const loopStep: LoopStep | null =
    declaredStep === undefined ? null : stepFromCall(declaredStep);

  // Dictation writes into the uncontrolled text box the way the form reads it.
  const dictation = useDictation((spoken) => {
    const box = document.querySelector<HTMLTextAreaElement>('textarea[name="message"]');
    if (box === null) return;
    const next = appendTranscript(box.value, spoken);
    box.value = next;
    box.dispatchEvent(new Event("input", { bubbles: true }));
    setHasInputText(next.trim().length > 0);
  });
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
  // Saved messages are the conversation when the new-chat page opens, so the page
  // shows them instead of the empty hero.
  const hasSavedConversation = sessionId === undefined && savedMessages.length > 0;
  const hasConversationContent =
    sessionless || !isEmpty || errorMessage !== undefined || hasSavedConversation;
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
    const files = message.files;
    if (isResuming || isBusy) return;
    // A send ends the dictation, so words said afterwards do not land in the next box.
    if (dictation.listening) dictation.stop();
    if (text.length === 0 && files.length === 0) {
      setMessageError(chatMessageError(text));
      return;
    }
    if (text.length > 0) {
      const textError = chatMessageError(text);
      if (textError !== undefined) {
        setMessageError(textError);
        restoreComposerText(text);
        return;
      }
    }

    // Count the send before it happens: over the daily cap the chat shows a
    // clear line and nothing is sent, so no model call can run.
    const admission = await reserveChatMessage();
    if (!admission.allowed) {
      setMessageError(admission.message);
      restoreComposerText(text);
      return;
    }
    if (admission.usage) setUsage({ status: "ready", usage: admission.usage });

    setMessageError(undefined);
    const sessionForMessage = agent.session?.sessionId ?? null;
    // A file belongs to a saved message, so the message is saved first when files
    // are present. If either step fails, the send stops and the composer keeps
    // its chips: nothing was sent and nothing claims the files were.
    const prompt =
      text.length > 0
        ? text
        : `Attached: ${files.map((file) => file.filename ?? "file").join(", ")}`;

    if (files.length > 0) {
      if (!chatHistoryEnabled) {
        setMessageError("Sending files needs the message store. Try again later.");
        restoreComposerText(text);
        throw new Error("Chat history is off, so the files cannot be sent.");
      }
      const messageId = await postChatMessage({
        content: prompt,
        role: "user",
        sessionId: sessionForMessage,
      });
      if (messageId === undefined) {
        setMessageError("The message did not save, so the files were not sent. Try again.");
        restoreComposerText(text);
        throw new Error("The message did not save.");
      }
      try {
        const stored = await uploadChatAttachments(files, messageId);
        pendingAttachments.current.push({ attachments: stored, text: prompt });
      } catch (error) {
        setMessageError(
          error instanceof Error ? error.message : "The files did not upload. Try again.",
        );
        restoreComposerText(text);
        throw error;
      }
    } else if (chatHistoryEnabled) {
      // The conversation record is additive: a failed save never blocks a send.
      void postChatMessage({ content: prompt, role: "user", sessionId: sessionForMessage });
    }

    setHasInputText(false);
    setCancellationError(undefined);
    setReceipt(undefined);
    pendingSessionTitle.current = prompt.slice(0, 120) || DEFAULT_CHAT_TITLE;
    hasSubmittedMessage.current = true;
    // The timer starts on the send, not when the first token arrives.
    void startBuildTimer(prompt);
    if (agent.session !== undefined) {
      replaceSessionRoute(agent.session.sessionId);
      // A session prewarmed while typing exists before its first message is admitted.
      recordSession(agent.session.sessionId, pendingSessionTitle.current);
    }
    const options = turnOpen ? { turnPolicy: "steer" as const } : undefined;

    await agent.send(prompt, options);
  };

  const composer = (
    <PromptInput
      accept={CHAT_ATTACHMENT_ACCEPT}
      maxFileSize={MAX_CHAT_ATTACHMENT_BYTES}
      maxFiles={MAX_CHAT_ATTACHMENTS}
      multiple
      onError={(error) =>
        setMessageError(
          error.code === "max_file_size"
            ? "Each file can be up to 5 MB."
            : error.code === "max_files"
              ? `Add up to ${MAX_CHAT_ATTACHMENTS} files to one message.`
              : "That file type is not accepted. Use png, jpg, gif, webp, pdf, txt, csv, md, json, docx or xlsx.",
        )
      }
      onSubmit={handleSubmit}
    >
      <PromptInputAttachmentChips />
      <PromptInputTextarea
        disabled={isResuming}
        onChange={(event) => setHasInputText(event.currentTarget.value.trim().length > 0)}
        placeholder="Fix my repo, or build me something new…"
      />
      {/* Attach, dictate and send sit in one row under the text, so the message
          box needs no room reserved for a button. */}
      <div
        className="flex w-full items-center justify-between gap-2 px-2 pb-1.5"
        data-align="block-end"
        data-testid="composer-actions"
      >
        <div className="flex items-center gap-1">
          <PromptInputAddButton
            accept={CHAT_ATTACHMENT_ACCEPT}
            className="static"
            disabled={isResuming}
          />
          <DictationButton dictation={dictation} disabled={isResuming} />
        </div>
        <ComposerAction
          canCancel={turnOpen}
          className="static"
          isResuming={isResuming}
          onCancel={requestCancellation}
        />
      </div>
    </PromptInput>
  );

  return (
    <main className="relative min-h-dvh overflow-hidden bg-transparent text-foreground">
      <ElectrifiedBackground />
      <div
        className={cn(
          "relative z-10 flex flex-col",
          showConversationLayout ? "h-dvh overflow-hidden" : "min-h-dvh",
        )}
      >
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
            <ConversationTopFade />
            <ConversationContent className="mx-auto w-full max-w-3xl gap-6 px-4 pt-6 pb-8 sm:px-6">
              {chatHistoryEnabled && sessionless && isEmpty && !isResuming ? (
                <RecentSessions />
              ) : null}
              {savedMessages.length > 0 && isEmpty ? (
                <section aria-label="Saved chat">
                  {savedMessages.map((saved) => (
                    <Message from={saved.role} key={saved.id}>
                      <MessageContent>
                        <ChatAttachments attachments={saved.attachments ?? []} />
                        <MessageResponse caret="block">{saved.content}</MessageResponse>
                      </MessageContent>
                    </Message>
                  ))}
                </section>
              ) : null}
              {agent.messages.map((message) =>
                showPendingThinking &&
                isPendingAssistantShell &&
                message.id === lastMessage.id ? null : (
                  <AgentMessage
                    attachments={attachmentsByMessageId[message.id]}
                    canRespond={canRespond}
                    key={message.id}
                    message={message}
                    questionsFor={questionsFor}
                    view={agent.view}
                    voiceEnabled={voiceEnabled}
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
              {receipt === undefined ? null : <ReceiptNote receipt={receipt} />}
            </ConversationContent>
            <ConversationScrollButton />
          </Conversation>
        ) : null}

        <div
          className={cn(
            "mx-auto w-full px-4 sm:px-6",
            showConversationLayout
              ? "relative z-20 max-w-3xl shrink-0 pt-16 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:pt-[5.5rem] lg:pt-0"
              : "flex max-w-4xl flex-1 flex-col items-center justify-center gap-3 pb-4 pt-8 sm:gap-10 sm:pb-[12vh] sm:pt-24",
          )}
        >
          {showConversationLayout ? null : <WorkspaceHero />}
          <div
            className={cn(
              "relative w-full rounded-3xl border p-1 shadow-[0_0_60px_rgba(106,63,160,0.45)]",
              showConversationLayout
                ? "border-[color:var(--brand-purple)]/50 bg-[#0a0512cc] backdrop-blur-xl"
                : "border-[color:var(--brand-purple)]/40 bg-[#0a0512d9] backdrop-blur-2xl",
            )}
          >
            {messageError ? (
              <p
                className="mx-2 mt-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
                role="alert"
              >
                {messageError}
              </p>
            ) : null}
            <div className="px-2 pt-2">
              <BuildTimer state={buildTimer} />
            </div>
            <LoopRail active={loopStep} />
            {composer}
            <div className="flex items-center justify-between gap-3 px-3 pt-0.5 pb-1">
              <p
                className="truncate font-mono text-[10px] text-white/55"
                data-testid="model-label"
                title="Model for the current loop step"
              >
                {modelLabel(loopStep)}
              </p>
              <div className="flex shrink-0 items-center gap-3">
                {dictation.listening ? (
                  <p
                    className="flex shrink-0 items-center gap-1.5 text-[10px] text-[color:var(--brand-gold)]"
                    data-testid="dictation-listening"
                  >
                    <span className="size-1.5 animate-pulse rounded-full bg-[color:var(--brand-gold)] motion-reduce:animate-none" />
                    Listening…
                  </p>
                ) : null}
                <UsageMeter state={usage} />
              </div>
            </div>
            {dictation.error === undefined ? null : (
              <p
                className="px-3 pb-1 text-[11px] text-destructive"
                data-testid="dictation-error"
                role="alert"
              >
                {dictation.error}
              </p>
            )}
            <TobyFace caption={captionFor(loopStep)} coding={isBusy} />
          </div>
        </div>
      </div>
    </main>
  );
}

function WorkspaceHero() {
  return (
    <div className="flex flex-col items-center gap-3 text-center text-white sm:gap-6">
      <span className="section-label text-[11px] tracking-[0.5em] uppercase">
        AI coding agent
      </span>
      <div className="space-y-4">
        <p className="text-4xl font-semibold tracking-tight text-white drop-shadow-[0_0_25px_rgba(106,63,160,0.75)] sm:text-5xl">
          Toby the Coder
        </p>
        <p className="text-base text-white sm:text-lg">
          Tell Toby what to build or what is broken. It plans, writes the code, runs it, tests it and
          fixes what fails before it calls it done.
        </p>
      </div>
      <div className="grid w-full gap-3 sm:grid-cols-3">
        <HeroStat detail="a plain-English app from scratch" icon={ZapIcon} label="Mode 1" value="Build" />
        <HeroStat detail="bug, feature or refactor in your repo" icon={ShieldIcon} label="Mode 2" value="Fix" />
        <HeroStat detail="understand, plan, build, run, test, fix, deliver" icon={ActivityIcon} label="Every task" value="7 steps" />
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
    <div className="flex flex-col items-center gap-1 rounded-2xl border border-white/15 bg-white/5 px-4 py-2 text-center shadow-[0_0_35px_rgba(106,63,160,0.4)] sm:py-3">
      <span className="rounded-full bg-[color:var(--brand-gold)]/20 p-2 text-[color:var(--brand-gold)]">
        <Icon className="size-4" />
      </span>
      <p className="text-2xl font-semibold text-white">{value}</p>
      <p className="section-label text-[10px] uppercase tracking-[0.5em]">{label}</p>
      <p className="text-sm text-white/80">{detail}</p>
    </div>
  );
}

function ComposerAction({
  canCancel,
  className,
  isResuming,
  onCancel,
}: {
  readonly canCancel: boolean;
  readonly className?: string;
  readonly isResuming: boolean;
  readonly onCancel: () => void;
}) {
  // One message at a time: while a reply streams the button is Stop, not Send.
  if (canCancel) {
    return (
      <PromptInputButton
        aria-label="Stop"
        className={className}
        onClick={onCancel}
        variant="outline"
      >
        <SquareIcon className="size-3 fill-current" />
      </PromptInputButton>
    );
  }

  return <PromptInputSubmit className={className} disabled={isResuming} />;
}

function UsageMeter({ state }: { readonly state: UsageState }) {
  if (state.status !== "ready") return null;
  const { limit, plan, remaining, used } = state.usage;
  return (
    <p
      className="shrink-0 text-[10px] whitespace-nowrap text-white/75"
      data-testid="usage-meter"
      title="Daily messages used today. The count resets at midnight UTC."
    >
      {remaining > 0
        ? `${plan} · ${used}/${limit} messages today`
        : `${plan} · daily limit reached`}
    </p>
  );
}

function ReceiptNote({ receipt }: { readonly receipt: ReceiptDraft & { readonly token: string } }) {
  const [copied, setCopied] = useState(false);
  const path = `/receipts/${receipt.token}`;
  const copyShareLink = () => {
    void navigator.clipboard
      ?.writeText(`${window.location.origin}${path}`)
      .then(() => setCopied(true), () => undefined);
  };

  return (
    <section className="rounded-2xl border border-white/15 bg-white/[0.04] p-4">
      <div className="flex flex-wrap items-center gap-2">
        <ShieldCheckIcon className="size-4 text-[color:var(--brand-gold)]" />
        <h2 className="text-sm font-medium text-white">Proof receipt</h2>
        <span
          className={
            receipt.verified
              ? "rounded-full border border-emerald-400/40 bg-emerald-400/10 px-2.5 py-0.5 text-[10px] font-semibold tracking-[0.2em] text-emerald-300 uppercase"
              : "rounded-full border border-amber-400/40 bg-amber-400/10 px-2.5 py-0.5 text-[10px] font-semibold tracking-[0.2em] text-amber-300 uppercase"
          }
        >
          {receipt.verified ? "Verified" : "Needs Attention"}
        </span>
      </div>
      <p className="mt-2 text-sm leading-6 break-words text-white">{receipt.summary}</p>
      <p className="mt-1 text-xs text-white">
        {receipt.passed} passed · {receipt.failed} failed · {humanDuration(receipt.durationSeconds)} ·{" "}
        {receipt.events.length} step{receipt.events.length === 1 ? "" : "s"}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Link
          className="rounded-full border border-white/20 px-3 py-1.5 text-xs text-white transition hover:border-[color:var(--brand-gold)]"
          href={path}
          target="_blank"
        >
          Open the receipt
        </Link>
        <Button
          className="border border-white/20 bg-white/5 text-white hover:bg-white/10"
          onClick={copyShareLink}
          size="sm"
          type="button"
          variant="ghost"
        >
          <CopyIcon className="size-3.5" />
          {copied ? "Link copied" : "Copy share link"}
        </Button>
      </div>
    </section>
  );
}

/**
 * A call's output as text for the test counters. Long outputs keep both ends: a test
 * runner prints its totals at the end, and its first lines say what ran.
 */
function flattenOutput(value: unknown): string | undefined {
  const text = flattenCallOutput(value);
  if (text === undefined) return undefined;
  if (text.length <= MAX_OUTPUT_CHARS) return text;
  const head = text.slice(0, 8_000);
  const tail = text.slice(-(MAX_OUTPUT_CHARS - 8_000));
  return `${head}\n…\n${tail}`;
}

const MAX_OUTPUT_CHARS = 20_000;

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
    <header className="relative z-30 h-16 shrink-0">
      <div className="relative mx-auto flex h-full w-full max-w-4xl items-center justify-center border-b border-white/10 bg-[#07040ccc] px-24 backdrop-blur-2xl">
        <span className="truncate section-label text-sm uppercase tracking-[0.4em]">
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
      return "Toby is typing…";
  }
}

function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Unable to cancel the response.";
}

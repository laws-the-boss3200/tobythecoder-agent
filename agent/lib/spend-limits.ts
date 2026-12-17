import routesFile from "./model-routes.json" with { type: "json" };
import type { LoopStep } from "./model-router.ts";

/**
 * Every limit that decides what one person may spend on model calls lives here,
 * as a named constant. Nothing else in the repo hard-codes one of these numbers.
 *
 * The five limits:
 *  1. output tokens per model call (chat answers vs. work steps)
 *  2. history handed to a model call (last messages, input token budget)
 *  3. user messages per account per day (Postgres, free and paid)
 *  4. model calls and loop steps in one turn
 *  5. the cheap model for chat, understand and run
 */

/** One chat answer: short, so it cannot run away with the credits. */
export const CHAT_MAX_OUTPUT_TOKENS = 2_000;

/** One build, test or fix step: a diff and its explanation need more room. */
export const WORK_MAX_OUTPUT_TOKENS = 4_000;

/** The steps that get the larger output cap. Everything else gets the chat cap. */
export const WORK_STEPS = ["build", "test", "fix"] as const;

/** A model probe answers one word, so its call is capped hardest of all. */
export const PROBE_MAX_OUTPUT_TOKENS = 256;

/** The conversation handed to a model call: at most this many messages... */
export const HISTORY_MAX_MESSAGES = 10;

/** ...and at most this many input tokens, counted at CHARS_PER_TOKEN. */
export const HISTORY_MAX_INPUT_TOKENS = 12_000;

/** No tokenizer is installed, so one token is estimated as four characters. */
export const CHARS_PER_TOKEN = 4;

/**
 * One user message may cause this many model calls before the turn stops.
 * The full loop with eight fix loops uses at most 45 calls (22 loop steps,
 * each with a routing call and a work call, plus the final reply), so 48
 * leaves a small margin without letting a turn run away.
 */
export const TURN_MAX_MODEL_CALLS = 48;

/**
 * One user message may declare this many loop steps. The forward loop uses six
 * (understand, plan, build, run, test, deliver); eight fix loops add up to 16
 * more (fix, test), for a total of 22.
 */
export const TURN_MAX_LOOP_STEPS = 22;

/** One turn may run at most this many fix loops before it must deliver or stop. */
export const MAX_FIX_LOOPS = 8;

/** A free account may send this many messages per day, counted in UTC. */
export const FREE_DAILY_MESSAGES = 10;

/** The cheap model for chat, understand and run. */
export const CHEAP_MODEL = "openai/gpt-5-mini";

/** The steps that must run on CHEAP_MODEL even if a route lists another id first. */
export const CHEAP_STEPS: readonly LoopStep[] = ["understand", "run"];

const verifiedModels = routesFile.verifiedModels as unknown as readonly string[];

/** The loop steps that must run on the cheap model, or none. */
export function cheapModelFor(step: string | null | undefined): string | undefined {
  if (step === null || step === undefined) return CHEAP_MODEL;
  return (CHEAP_STEPS as readonly string[]).includes(step) ? CHEAP_MODEL : undefined;
}

/** True only when CHEAP_MODEL has been proven on the live gateway. */
export function cheapModelIsVerified(): boolean {
  return verifiedModels.includes(CHEAP_MODEL);
}

/** The output cap for one call in this step. A step outside the loop is a chat answer. */
export function maxOutputTokensForStep(step: string | null | undefined): number {
  return step !== null && step !== undefined && (WORK_STEPS as readonly string[]).includes(step)
    ? WORK_MAX_OUTPUT_TOKENS
    : CHAT_MAX_OUTPUT_TOKENS;
}

/**
 * The output cap for a call that names only its model id.
 *
 * The guarded AI Gateway provider (agent/lib/guarded-gateway.ts) wraps every
 * turn call eve makes and gets the model id, not the step. So the cap is the
 * largest cap of the steps that may run on that model: a model used by build,
 * test or fix keeps the work cap, and a model that only chat, understand or run
 * use gets the chat cap. An unknown id gets the chat cap.
 */
export function maxOutputTokensForModel(modelId: string): number {
  const steps = Object.keys(routesFile.steps ?? {}) as string[];
  const caps = steps
    .filter((step) => {
      const route = (routesFile.steps as Record<string, { models?: readonly string[] }>)[step];
      return Array.isArray(route?.models) && route.models.includes(modelId);
    })
    .map((step) => maxOutputTokensForStep(step));

  return caps.length === 0 ? CHAT_MAX_OUTPUT_TOKENS : Math.max(...caps);
}

/** Four characters per token, rounded up. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}

/** A model message as the AI SDK hands it over: a role and some content. */
export interface ModelMessageLike {
  readonly role?: string;
  readonly [key: string]: unknown;
}

/** The estimated input tokens of one message. */
function messageTokens(message: ModelMessageLike): number {
  return estimateTokens(JSON.stringify(message) ?? "");
}

/** The estimated input tokens of a list of messages. */
export function estimateMessagesTokens(messages: readonly ModelMessageLike[]): number {
  return messages.reduce((total, message) => total + messageTokens(message), 0);
}

export interface TrimmedHistory {
  /** The messages to send: every system message, then the newest of the rest. */
  readonly messages: ModelMessageLike[];
  /** How many messages were dropped from the front. */
  readonly dropped: number;
  /** The estimated input tokens of what is left. */
  readonly estimatedTokens: number;
}

/**
 * Trims a conversation to the history budget before a model call.
 *
 * The system prompt is never dropped. The rest is cut to the newest
 * HISTORY_MAX_MESSAGES messages, then from the oldest end until the estimated
 * input fits HISTORY_MAX_INPUT_TOKENS. A tool result whose call was cut is also
 * dropped, because a provider refuses a tool message with no call before it.
 */
export function trimHistory(
  messages: readonly ModelMessageLike[],
  limits: { readonly maxMessages?: number; readonly maxInputTokens?: number } = {},
): TrimmedHistory {
  const maxMessages = limits.maxMessages ?? HISTORY_MAX_MESSAGES;
  const maxInputTokens = limits.maxInputTokens ?? HISTORY_MAX_INPUT_TOKENS;

  const system = messages.filter((message) => message.role === "system");
  const rest = messages.filter((message) => message.role !== "system");

  const kept = rest.slice(Math.max(0, rest.length - maxMessages));
  let dropped = rest.length - kept.length;

  const fits = (): boolean => estimateMessagesTokens([...system, ...kept]) <= maxInputTokens;

  while (kept.length > 0 && !fits()) {
    kept.shift();
    dropped += 1;
  }

  // A tool result with no assistant tool call before it is an invalid request.
  while (kept.length > 0 && kept[0]?.role === "tool") {
    kept.shift();
    dropped += 1;
  }

  const finalMessages = [...system, ...kept];
  return {
    dropped,
    estimatedTokens: estimateMessagesTokens(finalMessages),
    messages: finalMessages,
  };
}

/** The options one generate or stream call may carry, and the fields this module sets. */
export interface ModelCallOptions {
  readonly prompt?: readonly ModelMessageLike[] | string;
  readonly maxOutputTokens?: number;
  readonly [key: string]: unknown;
}

/**
 * Applies the output cap and the history cap to the options of one model call.
 * Every generate and stream call the app makes goes through this function, so a
 * call can never run without a maxOutputTokens value.
 */
export function applyCallLimits<T extends ModelCallOptions>(
  options: T,
  step: string | null | undefined,
  maxOutputTokens: number = maxOutputTokensForStep(step),
): T & { readonly maxOutputTokens: number } {
  const trimmed = Array.isArray(options.prompt) ? trimHistory(options.prompt) : undefined;

  return {
    ...options,
    ...(trimmed === undefined ? {} : { prompt: trimmed.messages }),
    maxOutputTokens,
  } as T & { readonly maxOutputTokens: number };
}

/** One turn has used its model-call budget. The message is shown to the user. */
export class TurnModelCallLimitError extends Error {
  readonly limit: number;

  constructor(limit: number = TURN_MAX_MODEL_CALLS) {
    super(
      `This turn reached its limit of ${limit} model calls, so Toby stopped. Send a new message to continue.`,
    );
    this.name = "TurnModelCallLimitError";
    this.limit = limit;
  }
}

/** The line a turn shows when it reaches its model-call or step cap. */
export function turnLimitMessage(kind: "calls" | "steps"): string {
  return kind === "calls"
    ? `This turn reached its limit of ${TURN_MAX_MODEL_CALLS} model calls, so Toby stopped. Send a new message to continue.`
    : `This turn reached its limit of ${TURN_MAX_LOOP_STEPS} loop steps, so Toby stopped. Send a new message to continue.`;
}

interface TurnBudget {
  calls: number;
  steps: number;
  seenAt: number;
}

/** Turns are short; an hour is long enough to forget an abandoned one. */
const TURN_BUDGET_TTL_MS = 60 * 60 * 1000;
const budgets = new Map<string, TurnBudget>();

/**
 * Turn ids are only unique inside one session (`turn_0` starts every session),
 * so the session id is part of the budget key. Without it, all sessions on a
 * warm server shared one budget and turns were cancelled at random.
 */
function budgetKey(turnId: string, sessionId?: string | null): string {
  return sessionId ? `${sessionId}:${turnId}` : turnId;
}

function budgetFor(key: string): TurnBudget {
  const now = Date.now();
  for (const [entryKey, budget] of budgets) {
    if (now - budget.seenAt > TURN_BUDGET_TTL_MS) budgets.delete(entryKey);
  }

  const existing = budgets.get(key);
  if (existing !== undefined) {
    existing.seenAt = now;
    return existing;
  }

  const created: TurnBudget = { calls: 0, seenAt: now, steps: 0 };
  budgets.set(key, created);
  return created;
}

/**
 * Counts one model call against the turn and refuses the call that would go
 * past TURN_MAX_MODEL_CALLS. A turn with no id (the gateway probe) is not
 * counted.
 */
export function beginTurnModelCall(
  turnId: string | null | undefined,
  sessionId?: string | null,
): number {
  if (turnId === null || turnId === undefined) return 1;

  const budget = budgetFor(budgetKey(turnId, sessionId));
  budget.calls += 1;
  if (budget.calls > TURN_MAX_MODEL_CALLS) throw new TurnModelCallLimitError();
  return budget.calls;
}

/** Counts one model request for the eve hook, which cannot throw to stop a turn. */
export function noteTurnModelRequest(
  turnId: string,
  sessionId?: string | null,
): number {
  const budget = budgetFor(budgetKey(turnId, sessionId));
  budget.calls += 1;
  return budget.calls;
}

export interface LoopStepTake {
  readonly allowed: boolean;
  readonly count: number;
  readonly limit: number;
}

/**
 * Counts one declared loop step against the turn. The seventh step is allowed;
 * the eighth is refused with the clear message, so the turn stops instead of
 * walking the loop again.
 */
export function takeLoopStep(
  turnId: string | null | undefined,
  sessionId?: string | null,
): LoopStepTake {
  if (turnId === null || turnId === undefined) {
    return { allowed: true, count: 1, limit: TURN_MAX_LOOP_STEPS };
  }

  const budget = budgetFor(budgetKey(turnId, sessionId));
  if (budget.steps >= TURN_MAX_LOOP_STEPS) {
    return { allowed: false, count: budget.steps, limit: TURN_MAX_LOOP_STEPS };
  }

  budget.steps += 1;
  return { allowed: true, count: budget.steps, limit: TURN_MAX_LOOP_STEPS };
}

/** How many loop steps this turn has taken. */
export function loopStepsTaken(
  turnId: string | null | undefined,
  sessionId?: string | null,
): number {
  if (turnId === null || turnId === undefined) return 0;
  return budgets.get(budgetKey(turnId, sessionId))?.steps ?? 0;
}

/** How many model calls this turn has begun. */
export function modelCallsTaken(
  turnId: string | null | undefined,
  sessionId?: string | null,
): number {
  if (turnId === null || turnId === undefined) return 0;
  return budgets.get(budgetKey(turnId, sessionId))?.calls ?? 0;
}

/** Forgets one turn's budget, or every budget when called with no id. Tests use this. */
export function resetTurnBudget(turnId?: string | null, sessionId?: string | null): void {
  if (turnId === null || turnId === undefined) {
    budgets.clear();
    return;
  }
  budgets.delete(budgetKey(turnId, sessionId));
}

import { applyCallLimits, type ModelCallOptions } from "./spend-limits.ts";

/**
 * The chat answer's model call, served by Groq instead of the AI Gateway, so a
 * plain chat reply does not spend the paid gateway credits.
 *
 * This module is the only place that knows Groq's address or model id. It speaks
 * OpenAI's chat-completions format with plain `fetch`, so no provider package is
 * added to the dependency list, and it returns an AI SDK model (specification
 * version 4) so eve's turn keeps its tools, hooks and durable state: eve still
 * only sees a model id and calls it like any other model.
 *
 * Every call goes through `applyCallLimits()`, so the chat answer keeps the
 * 2000-token output cap and the 12000-token trimmed history.
 *
 * When Groq cannot answer (no key, 401, 429, 5xx, network error, or a request
 * Groq cannot take) the call is retried on the gateway chat model for the same
 * turn, so chat does not go dark. The fallback reason is logged once per turn.
 */

/** Groq's OpenAI-compatible endpoint, without the path. `GROQ_BASE_URL` overrides it for a local run. */
export const GROQ_BASE_URL = "https://api.groq.com/openai/v1";

/** The path this client calls on the base URL. */
export const GROQ_CHAT_PATH = "/chat/completions";

/** The Groq model that answers chat. */
export const GROQ_CHAT_MODEL = "openai/gpt-oss-120b";

/**
 * The id eve sees for the Groq chat model. eve resolves a model id string
 * through the AI SDK's default provider, which agent/lib/guarded-gateway.ts owns,
 * so this id is a name for "the Groq call" and never reaches the gateway.
 */
export const GROQ_CHAT_MODEL_ID = "groq/openai/gpt-oss-120b";

/** gpt-oss-120b's context window on Groq, which eve needs before a turn starts. */
export const GROQ_CONTEXT_WINDOW_TOKENS = 131_072;

/** A stalled Groq call is abandoned after this long, then the gateway answers. */
export const GROQ_TIMEOUT_MS = 120_000;

/** A message in the AI SDK's prompt shape: a role and text or typed parts. */
export type GroqPromptPart = {
  type: string;
  text?: string;
  input?: unknown;
  output?: unknown;
  toolCallId?: string;
  toolName?: string;
  data?: unknown;
  mediaType?: string;
  filename?: string;
};

export type GroqPromptMessage = {
  role: string;
  content: string | readonly GroqPromptPart[];
};

/** The tool the model may call, in the AI SDK's shape. */
type PromptTool = {
  type: string;
  name?: string;
  description?: string;
  inputSchema?: unknown;
};

/** The options one model call arrives with. Unknown fields are ignored. */
export type GroqCallOptions = {
  prompt?: readonly GroqPromptMessage[] | string;
  tools?: readonly PromptTool[];
  toolChoice?: { type: string; toolName?: string };
  temperature?: number;
  topP?: number;
  stopSequences?: readonly string[];
  seed?: number;
  abortSignal?: AbortSignal;
  [key: string]: unknown;
};

/** One message in the OpenAI format Groq accepts. */
type OpenAiMessage = {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[];
  tool_call_id?: string;
};

/** The body this client posts to Groq. */
interface GroqRequestBody {
  model: string;
  messages: OpenAiMessage[];
  max_completion_tokens: number;
  stream?: boolean;
  stream_options?: { include_usage: boolean };
  tools?: { type: "function"; function: { name: string; description?: string; parameters: unknown } }[];
  tool_choice?: "auto" | "none" | "required" | { type: "function"; function: { name: string } };
  temperature?: number;
  top_p?: number;
  stop?: string[];
  seed?: number;
}

/** Token counts as Groq reports them. */
interface GroqUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
}

/** One streamed or complete Groq answer. */
interface GroqCompletion {
  choices?: {
    index?: number;
    message?: {
      content?: string | null;
      tool_calls?: {
        id?: string;
        function?: { name?: string; arguments?: string };
      }[];
    };
    delta?: {
      content?: string | null;
      tool_calls?: {
        index?: number;
        id?: string;
        function?: { name?: string; arguments?: string };
      }[];
    };
    finish_reason?: string | null;
  }[];
  usage?: GroqUsage;
  x_groq?: { usage?: GroqUsage };
}

/** A Groq HTTP failure that carries the status the fallback rule reads. */
export class GroqRequestError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "GroqRequestError";
    this.status = status;
  }
}

/** 401, 429 and 5xx mean "Groq is not answering this turn"; anything else is a real refusal to surface. */
export function isGroqOutage(error: unknown): boolean {
  if (error instanceof GroqRequestError) {
    return error.status === 401 || error.status === 429 || error.status >= 500;
  }
  return error instanceof TypeError;
}

/** True when a Groq key is set. Without one the chat stays on the gateway model. */
export function groqIsConfigured(): boolean {
  return Boolean(process.env.GROQ_API_KEY?.trim());
}

/** The base URL this process calls: the constant, unless a local run overrides it. */
export function groqBaseUrl(): string {
  return process.env.GROQ_BASE_URL?.trim() || GROQ_BASE_URL;
}

let missingKeyReported = false;

/** Says once per process that chat is on the gateway model because no Groq key is set. */
export function noteGroqKeyMissing(): void {
  if (missingKeyReported) return;
  missingKeyReported = true;
  console.warn(
    "[groq-chat] GROQ_API_KEY is not set, so chat answers run on the gateway chat model.",
  );
}

/** The turn the current model call belongs to, set by the spend guard hook. */
let currentTurn: string | null = null;

/** Turn ids that already reported a fallback, so one turn logs its reason once. */
const turnsReported = new Map<string, number>();

/** One turn is short; an hour is long enough to forget an abandoned one. */
const TURN_TTL_MS = 60 * 60 * 1000;

/** Records the turn about to make a model call, so a fallback logs once for it. */
export function beginGroqTurn(turnId: string | null | undefined): void {
  currentTurn = turnId ?? null;
}

/** Forgets every turn id. Tests use this. */
export function resetGroqTurns(): void {
  currentTurn = null;
  turnsReported.clear();
  missingKeyReported = false;
}

/** Logs the fallback reason once for this turn, then stays quiet for the rest of it. */
function reportFallback(reason: string): void {
  const key = currentTurn ?? "process";
  const now = Date.now();

  for (const [id, at] of turnsReported) {
    if (now - at > TURN_TTL_MS) turnsReported.delete(id);
  }

  if (turnsReported.has(key)) return;
  turnsReported.set(key, now);

  console.warn(
    `[groq-chat] ${reason}, so this turn's chat answer uses the gateway chat model instead.`,
  );
}

/** A model the Groq call falls back to, which is the guarded gateway chat model. */
export interface FallbackModel {
  doGenerate(options: GroqCallOptions): Promise<unknown>;
  doStream(options: GroqCallOptions): Promise<unknown>;
}

export interface GroqChatModelOptions {
  readonly fallback: () => FallbackModel | Promise<FallbackModel>;
  readonly baseUrl?: string;
  readonly apiKey?: string;
  readonly fetch?: typeof fetch;
}

/** A text part of the prompt, as a string. */
function textOf(content: string | readonly GroqPromptPart[]): string {
  if (typeof content === "string") return content;
  return content
    .filter((part) => part.type === "text")
    .map((part) => part.text ?? "")
    .join("");
}

/** One tool result's text, whatever shape the AI SDK gave it. */
function toolResultText(output: unknown): string {
  const value = (output as { type?: string; value?: unknown; reason?: string } | undefined) ?? {};

  if (value.type === "text" || value.type === "error-text") return String(value.value ?? "");
  if (value.type === "json" || value.type === "error-json") return JSON.stringify(value.value ?? null);
  if (value.type === "execution-denied") return value.reason ?? "The tool call was denied.";
  if (value.type === "content" && Array.isArray(value.value)) {
    return (value.value as { type?: string; text?: string }[])
      .map((part) => (part.type === "text" ? part.text ?? "" : ""))
      .join("");
  }

  return typeof value.value === "string" ? value.value : JSON.stringify(value.value ?? "");
}

/** A tool call's arguments as the JSON string OpenAI expects. */
function argumentsOf(input: unknown): string {
  return typeof input === "string" ? input : JSON.stringify(input ?? {});
}

/**
 * The conversation in OpenAI's message format. `unsupported` names the reason a
 * message cannot go to Groq, when one cannot: gpt-oss-120b takes text only, so
 * a file part has to be answered by the gateway model.
 */
export function toOpenAiMessages(prompt: readonly GroqPromptMessage[]): {
  messages: OpenAiMessage[];
  unsupported?: string;
} {
  const messages: OpenAiMessage[] = [];
  let unsupported: string | undefined;

  for (const message of prompt) {
    const parts = typeof message.content === "string" ? [] : message.content;

    if (message.role === "system" || message.role === "user") {
      for (const part of parts) {
        if (part.type === "file" && unsupported === undefined) {
          unsupported = "the message carries a file gpt-oss-120b cannot read";
        }
      }

      messages.push({ content: textOf(message.content), role: message.role });
      continue;
    }

    if (message.role === "assistant") {
      const calls = parts
        .filter((part) => part.type === "tool-call")
        .map((part, index) => ({
          function: {
            arguments: argumentsOf(part.input),
            name: part.toolName ?? `tool_${index}`,
          },
          id: part.toolCallId ?? `call_${index}`,
          type: "function" as const,
        }));

      const text = textOf(message.content);
      messages.push({
        content: text === "" ? null : text,
        role: "assistant",
        ...(calls.length === 0 ? {} : { tool_calls: calls }),
      });
      continue;
    }

    if (message.role === "tool") {
      for (const part of parts) {
        if (part.type !== "tool-result") continue;
        messages.push({
          content: toolResultText(part.output),
          role: "tool",
          tool_call_id: part.toolCallId ?? "call_0",
        });
      }
    }
  }

  return { messages, unsupported };
}

/** The tools in OpenAI's shape. A provider tool is dropped, because Groq cannot run one. */
function toOpenAiTools(tools: readonly PromptTool[] | undefined): {
  tools?: { type: "function"; function: { name: string; description?: string; parameters: unknown } }[];
} {
  if (tools === undefined || tools.length === 0) return {};

  const converted: { type: "function"; function: { name: string; description?: string; parameters: unknown } }[] = [];

  for (const tool of tools) {
    // eve offers gateway-run tools (web_search) to gateway models only. Groq
    // runs its own functions, so that tool is left out of this call.
    if (tool.type !== "function" || tool.name === undefined) continue;

    converted.push({
      function: {
        ...(tool.description === undefined ? {} : { description: tool.description }),
        name: tool.name,
        parameters: tool.inputSchema ?? { type: "object", properties: {} },
      },
      type: "function",
    });
  }

  return { tools: converted.length === 0 ? undefined : converted };
}

/** The tool choice in OpenAI's shape. */
function toOpenAiToolChoice(
  choice: GroqCallOptions["toolChoice"],
): GroqRequestBody["tool_choice"] {
  if (choice === undefined) return undefined;
  if (choice.type === "auto" || choice.type === "none" || choice.type === "required") return choice.type;
  if (choice.type === "tool" && choice.toolName !== undefined) {
    return { function: { name: choice.toolName }, type: "function" };
  }
  return "auto";
}

/** A finish reason in the AI SDK's shape: a unified value, plus Groq's raw one. */
function toFinishReason(reason: string | null | undefined): { unified: string; raw: string | undefined } {
  const unified = (() => {
    switch (reason) {
      case "length":
        return "length";
      case "tool_calls":
      case "function_call":
        return "tool-calls";
      case "content_filter":
        return "content-filter";
      case "stop":
        return "stop";
      default:
        return "other";
    }
  })();

  return { raw: reason ?? undefined, unified };
}

/** The AI SDK's usage shape, from Groq's token counts. */
function toUsage(usage: GroqUsage | undefined): unknown {
  const input = usage?.prompt_tokens;
  const output = usage?.completion_tokens;

  return {
    inputTokens: {
      cacheRead: undefined,
      cacheWrite: undefined,
      noCache: input,
      total: input,
    },
    outputTokens: { reasoning: undefined, text: output, total: output },
  };
}

/** The body one call posts to Groq, with the spend limits already applied. */
function buildBody(options: GroqCallOptions, stream: boolean): { body: GroqRequestBody; unsupported?: string } {
  const rawPrompt = options.prompt ?? "";
  const prompt: readonly GroqPromptMessage[] =
    typeof rawPrompt === "string"
      ? [{ content: rawPrompt, role: "user" }]
      : (rawPrompt as readonly GroqPromptMessage[]);

  // The output cap and the history trim come from the one spend-limit module.
  const prepared = applyCallLimits({ ...options, prompt }, null);
  const trimmed = prepared.prompt as readonly GroqPromptMessage[];
  const conversation = toOpenAiMessages(trimmed);
  const tools = toOpenAiTools(options.tools);

  return {
    body: {
      max_completion_tokens: prepared.maxOutputTokens,
      messages: conversation.messages,
      model: GROQ_CHAT_MODEL,
      ...(stream ? { stream: true, stream_options: { include_usage: true } } : {}),
      ...(tools.tools === undefined ? {} : { tools: tools.tools }),
      ...(options.temperature === undefined ? {} : { temperature: options.temperature }),
      ...(options.topP === undefined ? {} : { top_p: options.topP }),
      ...(options.stopSequences === undefined || options.stopSequences.length === 0
        ? {}
        : { stop: [...options.stopSequences] }),
      ...(options.seed === undefined ? {} : { seed: options.seed }),
      ...(options.toolChoice === undefined
        ? {}
        : { tool_choice: toOpenAiToolChoice(options.toolChoice) }),
    },
    unsupported: conversation.unsupported,
  };
}

/** Posts to Groq and returns the response, or throws a GroqRequestError carrying the status. */
async function postGroq(
  input: { url: string; key: string; body: GroqRequestBody; signal: AbortSignal; call: typeof fetch },
): Promise<Response> {
  const response = await input.call(input.url, {
    body: JSON.stringify(input.body),
    headers: { authorization: `Bearer ${input.key}`, "content-type": "application/json" },
    method: "POST",
    signal: input.signal,
  });

  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).slice(0, 400);
    throw new GroqRequestError(
      `Groq answered ${response.status}${detail === "" ? "" : `: ${detail}`}`,
      response.status,
    );
  }

  return response;
}

/** Reads a server-sent-event body line by line. */
async function* readLines(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      let newline = buffer.indexOf("\n");
      while (newline !== -1) {
        yield buffer.slice(0, newline).replace(/\r$/, "");
        buffer = buffer.slice(newline + 1);
        newline = buffer.indexOf("\n");
      }
    }

    buffer += decoder.decode();
    if (buffer !== "") yield buffer.replace(/\r$/, "");
  } finally {
    reader.releaseLock();
  }
}

/** The JSON payload of one `data:` line, or undefined for a comment or [DONE]. */
function parseEvent(line: string): GroqCompletion | undefined {
  if (!line.startsWith("data:")) return undefined;

  const payload = line.slice(5).trim();
  if (payload === "" || payload === "[DONE]") return undefined;

  try {
    return JSON.parse(payload) as GroqCompletion;
  } catch {
    return undefined;
  }
}

/** One tool call as it arrives across streamed chunks. */
interface PendingCall {
  id?: string;
  name?: string;
  arguments: string;
}

/**
 * The Groq chat model: an AI SDK language model that calls Groq, and hands the
 * call to `fallback()` when Groq cannot answer it.
 */
export function groqChatModel(options: GroqChatModelOptions) {
  const call = options.fetch ?? fetch;
  const baseUrl = (options.baseUrl ?? groqBaseUrl()).replace(/\/+$/, "");
  const url = `${baseUrl}${GROQ_CHAT_PATH}`;

  const apiKey = (): string | undefined => options.apiKey ?? process.env.GROQ_API_KEY?.trim();

  /** The signal for this call: the caller's abort, plus this module's timeout. */
  const signalFor = (given: AbortSignal | undefined): AbortSignal => {
    const timeout = AbortSignal.timeout(GROQ_TIMEOUT_MS);
    return given === undefined ? timeout : AbortSignal.any([given, timeout]);
  };

  /** Answers from the fallback model, after logging why once for this turn. */
  const fallBack = async (
    reason: string,
    run: (model: FallbackModel) => Promise<unknown>,
  ): Promise<unknown> => {
    reportFallback(reason);
    return run(await options.fallback());
  };

  return {
    specificationVersion: "v4" as const,
    provider: "groq",
    modelId: GROQ_CHAT_MODEL,
    supportedUrls: {},

    async doGenerate(raw: GroqCallOptions): Promise<unknown> {
      const key = apiKey();
      if (key === undefined) {
        return fallBack("GROQ_API_KEY is not set", (model) => model.doGenerate(raw));
      }

      const { body, unsupported } = buildBody(raw, false);
      if (unsupported !== undefined) {
        return fallBack(unsupported, (model) => model.doGenerate(raw));
      }

      try {
        const response = await postGroq({
          body,
          call,
          key,
          signal: signalFor(raw.abortSignal),
          url,
        });
        const completion = (await response.json()) as GroqCompletion;
        const choice = completion.choices?.[0];
        const message = choice?.message;
        const text = message?.content ?? "";
        const calls = (message?.tool_calls ?? []).map((toolCall, index) => ({
          input: toolCall.function?.arguments ?? "{}",
          toolCallId: toolCall.id ?? `call_${index}`,
          toolName: toolCall.function?.name ?? `tool_${index}`,
          type: "tool-call" as const,
        }));

        return {
          content: [
            ...(text === "" ? [] : [{ text, type: "text" as const }]),
            ...calls,
          ],
          finishReason:
            calls.length > 0
              ? { raw: choice?.finish_reason ?? "tool_calls", unified: "tool-calls" }
              : toFinishReason(choice?.finish_reason),
          request: { body, url },
          usage: toUsage(completion.usage ?? completion.x_groq?.usage),
          warnings: [],
        };
      } catch (error) {
        if (!isGroqOutage(error)) throw error;
        return fallBack(reasonOf(error), (model) => model.doGenerate(raw));
      }
    },

    async doStream(raw: GroqCallOptions): Promise<unknown> {
      const key = apiKey();
      if (key === undefined) {
        return fallBack("GROQ_API_KEY is not set", (model) => model.doStream(raw));
      }

      const { body, unsupported } = buildBody(raw, true);
      if (unsupported !== undefined) {
        return fallBack(unsupported, (model) => model.doStream(raw));
      }

      let response: Response;
      try {
        response = await postGroq({
          body,
          call,
          key,
          signal: signalFor(raw.abortSignal),
          url,
        });
      } catch (error) {
        // Before the first token, a Groq outage can still be answered elsewhere.
        if (!isGroqOutage(error)) throw error;
        return fallBack(reasonOf(error), (model) => model.doStream(raw));
      }

      const stream = new ReadableStream<unknown>({
        async start(controller) {
          const push = (part: unknown): void => controller.enqueue(part);

          let textId: string | undefined;
          const calls = new Map<number, PendingCall>();
          let finishReason: string | undefined;
          let usage: GroqUsage | undefined;

          const closeText = (): void => {
            if (textId === undefined) return;
            push({ id: textId, type: "text-end" });
            textId = undefined;
          };

          try {
            push({ type: "stream-start", warnings: [] });

            for await (const line of readLines(response.body as ReadableStream<Uint8Array>)) {
              const event = parseEvent(line);
              if (event === undefined) continue;

              usage = event.usage ?? event.x_groq?.usage ?? usage;

              const choice = event.choices?.[0];
              if (choice === undefined) continue;

              if (typeof choice.delta?.content === "string" && choice.delta.content !== "") {
                if (textId === undefined) {
                  textId = "text-0";
                  push({ id: textId, type: "text-start" });
                }
                push({ delta: choice.delta.content, id: textId, type: "text-delta" });
              }

              for (const streamed of choice.delta?.tool_calls ?? []) {
                const index = streamed.index ?? 0;
                const pending = calls.get(index) ?? { arguments: "" };
                pending.id = streamed.id ?? pending.id;
                pending.name = streamed.function?.name ?? pending.name;
                pending.arguments += streamed.function?.arguments ?? "";
                calls.set(index, pending);
              }

              if (typeof choice.finish_reason === "string") finishReason = choice.finish_reason;
            }

            closeText();

            for (const [index, pending] of [...calls.entries()].sort((a, b) => a[0] - b[0])) {
              const id = pending.id ?? `call_${index}`;
              const name = pending.name ?? `tool_${index}`;
              push({ id, toolName: name, type: "tool-input-start" });
              push({ delta: pending.arguments, id, type: "tool-input-delta" });
              push({ id, type: "tool-input-end" });
              push({
                input: pending.arguments === "" ? "{}" : pending.arguments,
                toolCallId: id,
                toolName: name,
                type: "tool-call",
              });
            }

            push({
              finishReason:
                calls.size > 0
                  ? { raw: finishReason ?? "tool_calls", unified: "tool-calls" }
                  : toFinishReason(finishReason),
              type: "finish",
              usage: toUsage(usage),
            });
          } catch (error) {
            push({ error, type: "error" });
          } finally {
            controller.close();
          }
        },
      });

      return { request: { body, url }, response: { headers: response.headers }, stream };
    },
  };
}

/** The one-line reason a Groq failure fell back. */
function reasonOf(error: unknown): string {
  if (error instanceof GroqRequestError) {
    if (error.status === 401) return "Groq refused the key with 401";
    if (error.status === 429) return "Groq answered 429 (rate limited)";
    if (error.status >= 500) return `Groq answered ${error.status}`;
    return `Groq answered ${error.status}`;
  }
  if (error instanceof Error && error.name === "TimeoutError") return "Groq did not answer in time";
  return "Groq could not be reached";
}

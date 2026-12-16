import { applyCallLimits } from "./spend-limits.ts";

/**
 * Requesty: the main provider for every loop step.
 *
 * Requesty speaks OpenAI's chat-completions API at one base URL, so one key
 * reaches every model it lists. This module speaks that format with plain
 * `fetch`, the way agent/lib/groq-chat.ts speaks Groq, so no provider package is
 * added. It returns an AI SDK model (specification version 4), so eve's turn
 * keeps its tools, hooks and durable state.
 *
 * The Vercel AI Gateway is the backup: a router call that fails (low balance,
 * refused key, outage, an id the account does not serve) is answered by the
 * gateway model for the same turn, with the id the gateway knows. A cancelled
 * call is never retried.
 */

/** Requesty's OpenAI-compatible endpoint, without the path. `AI_BASE_URL` overrides it. */
export const REQUESTY_BASE_URL = "https://router.requesty.ai/v1";

/** The path this client calls on the base URL. */
export const REQUESTY_CHAT_PATH = "/chat/completions";

/** Key variables, most preferred first. */
export const REQUESTY_KEY_VARIABLES = ["REQUESTY_API_KEY", "AI_API_KEY"] as const;

/** A router call is abandoned after this long, then the gateway answers. */
export const REQUESTY_TIMEOUT_MS = 180_000;

/**
 * The gateway ids the routes name do not all exist on the router. Each one maps
 * to the router id that serves it, so a step runs on the router under a name it
 * has, and the gateway still answers to the name the route gives.
 */
export const ROUTER_MODEL_IDS: Readonly<Record<string, string>> = {
  "anthropic/claude-opus-4.5": "anthropic/claude-opus-5",
  "anthropic/claude-sonnet-4.5": "anthropic/claude-sonnet-5",
  "openai/gpt-5.1-codex": "openai/gpt-5.3-codex",
  "openai/gpt-5.1-thinking": "openai/gpt-5.5",
};

/** The router id for one gateway id. An id the table does not name keeps its own name. */
export function routerModelId(gatewayId: string): string {
  return ROUTER_MODEL_IDS[gatewayId] ?? gatewayId;
}

/** The key this process calls with, from the router's own variables only. */
export function requestyApiKey(): string | undefined {
  for (const name of REQUESTY_KEY_VARIABLES) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }

  return undefined;
}

/** True when a router key is set, so the router is the main provider. */
export function requestyIsConfigured(): boolean {
  return Boolean(requestyApiKey());
}

/** The base URL this process calls: the constant, unless a local run overrides it. */
export function requestyBaseUrl(): string {
  return process.env.AI_BASE_URL?.trim().replace(/\/+$/, "") || REQUESTY_BASE_URL;
}

/** A message part: text, a file, a tool call or a tool result. */
export type PromptPart = {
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

/** One message in the prompt eve hands to the model. */
export type PromptMessage = { role: string; content: string | readonly PromptPart[] };

/** The tools one call arrives with. */
type PromptTool = { type: string; name?: string; description?: string; inputSchema?: unknown };

/** The options one model call arrives with. Unknown fields are ignored. */
export type RequestyCallOptions = {
  prompt?: readonly PromptMessage[] | string;
  tools?: readonly PromptTool[];
  toolChoice?: { type: string; toolName?: string };
  temperature?: number;
  topP?: number;
  stopSequences?: readonly string[];
  seed?: number;
  abortSignal?: AbortSignal;
  [key: string]: unknown;
};

type OpenAiMessage = {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[];
  tool_call_id?: string;
};

type OpenAiTool = {
  type: "function";
  function: { name: string; description?: string; parameters: unknown };
};

/** The body this client posts to the router. */
interface RequestyRequestBody {
  model: string;
  messages: OpenAiMessage[];
  max_tokens: number;
  stream?: boolean;
  stream_options?: { include_usage: boolean };
  tools?: OpenAiTool[];
  tool_choice?: "auto" | "none" | "required" | { type: "function"; function: { name: string } };
  temperature?: number;
  top_p?: number;
  stop?: string[];
  seed?: number;
}

/** Token counts as the router reports them. */
interface RouterUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
}

/** One streamed or complete answer. */
interface RouterCompletion {
  choices?: {
    index?: number;
    message?: {
      content?: string | null;
      tool_calls?: { id?: string; function?: { name?: string; arguments?: string } }[];
    };
    delta?: {
      content?: string | null;
      tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[];
    };
    finish_reason?: string | null;
  }[];
  usage?: RouterUsage;
}

/** A model the router falls back to, which is the guarded gateway model. */
export interface FallbackModel {
  doGenerate(options: RequestyCallOptions): Promise<unknown>;
  doStream(options: RequestyCallOptions): Promise<unknown>;
}

export interface RequestyModelOptions {
  readonly fallback: () => FallbackModel | Promise<FallbackModel>;
  readonly baseUrl?: string;
  readonly apiKey?: string;
  readonly fetch?: typeof fetch;
}

/** The text of a message, whichever shape the part has. */
function textOf(content: string | readonly PromptPart[]): string {
  if (typeof content === "string") return content;
  return content
    .filter((part) => part.type === "text")
    .map((part) => part.text ?? "")
    .join("");
}

/** One tool result's text, whatever shape it has. */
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

function argumentsOf(input: unknown): string {
  return typeof input === "string" ? input : JSON.stringify(input ?? {});
}

/**
 * The conversation in OpenAI's message format. `unsupported` names the reason a
 * message cannot go to the router, when one cannot: the routed models take text
 * only, so a file part has to be answered by the gateway model.
 */
function toOpenAiMessages(prompt: readonly PromptMessage[]): {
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
          unsupported = "the message carries a file the router model cannot read";
        }
      }

      messages.push({ content: textOf(message.content), role: message.role });
      continue;
    }

    if (message.role === "assistant") {
      const calls = parts
        .filter((part) => part.type === "tool-call")
        .map((part, index) => ({
          function: { arguments: argumentsOf(part.input), name: part.toolName ?? `tool_${index}` },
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

/** The tools in OpenAI's shape. A provider tool is dropped, because the router cannot run one. */
function toOpenAiTools(tools: readonly PromptTool[] | undefined): { tools?: OpenAiTool[] } {
  if (tools === undefined || tools.length === 0) return {};

  const converted: OpenAiTool[] = [];

  for (const tool of tools) {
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

function toOpenAiToolChoice(choice: RequestyCallOptions["toolChoice"]): RequestyRequestBody["tool_choice"] {
  if (choice === undefined) return undefined;
  if (choice.type === "auto" || choice.type === "none" || choice.type === "required") return choice.type;
  if (choice.type === "tool" && choice.toolName !== undefined) {
    return { function: { name: choice.toolName }, type: "function" };
  }
  return "auto";
}

/** A finish reason in the AI SDK's shape: a unified value, plus the raw one. */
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

/** The AI SDK's usage shape, from the router's token counts. */
function toUsage(usage: RouterUsage | undefined): unknown {
  const input = usage?.prompt_tokens;
  const output = usage?.completion_tokens;

  return {
    inputTokens: { cacheRead: undefined, cacheWrite: undefined, noCache: input, total: input },
    outputTokens: { reasoning: undefined, text: output, total: output },
  };
}

/** The body one call posts, with the spend limits already applied. */
function buildBody(
  gatewayId: string,
  options: RequestyCallOptions,
  stream: boolean,
): { body: RequestyRequestBody; unsupported?: string } {
  const rawPrompt = options.prompt ?? "";
  const prompt: readonly PromptMessage[] =
    typeof rawPrompt === "string"
      ? [{ content: rawPrompt, role: "user" }]
      : (rawPrompt as readonly PromptMessage[]);

  // The output cap and the history trim come from the one spend-limit module.
  const prepared = applyCallLimits({ ...options, prompt }, null);
  const conversation = toOpenAiMessages(prepared.prompt as readonly PromptMessage[]);
  const tools = toOpenAiTools(options.tools);

  return {
    body: {
      max_tokens: prepared.maxOutputTokens,
      messages: conversation.messages,
      model: routerModelId(gatewayId),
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

/** Says once a minute why a turn moved to the gateway, so logs stay readable. */
const reported = new Map<string, number>();
const REPORT_TTL_MS = 60_000;

function reportFallback(gatewayId: string, reason: string): void {
  const now = Date.now();

  for (const [id, at] of reported) {
    if (now - at > REPORT_TTL_MS) reported.delete(id);
  }

  if (reported.has(gatewayId)) return;
  reported.set(gatewayId, now);

  console.warn(`[requesty] ${gatewayId} fell back to the AI Gateway: ${reason}`);
}

/** Forgets every reported id. Tests use this. */
export function resetRequestyReports(): void {
  reported.clear();
}

/** The one-line reason a router call moved to the gateway. */
function reasonOf(status: number, detail: string): string {
  if (status === 401 || status === 403) return `the router refused the key with ${status}`;
  if (status === 402) return "the router account has no balance";
  if (status === 404) return "the router does not serve this model id";
  if (status === 429) return "the router answered 429 (rate limited)";
  if (status >= 500) return `the router answered ${status}`;
  return detail === "" ? `the router answered ${status}` : `the router answered ${status}: ${detail}`;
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
function parseEvent(line: string): RouterCompletion | undefined {
  if (!line.startsWith("data:")) return undefined;

  const payload = line.slice(5).trim();
  if (payload === "" || payload === "[DONE]") return undefined;

  try {
    return JSON.parse(payload) as RouterCompletion;
  } catch {
    return undefined;
  }
}

/**
 * The Requesty model: an AI SDK language model that calls the router, and hands
 * the call to `fallback()` when the router cannot answer it.
 */
export function requestyModel(gatewayId: string, options: RequestyModelOptions) {
  const call = options.fetch ?? fetch;
  const url = `${(options.baseUrl ?? requestyBaseUrl()).replace(/\/+$/, "")}${REQUESTY_CHAT_PATH}`;
  const apiKey = (): string | undefined => options.apiKey ?? requestyApiKey();

  const signalFor = (given: AbortSignal | undefined): AbortSignal => {
    const timeout = AbortSignal.timeout(REQUESTY_TIMEOUT_MS);
    return given === undefined ? timeout : AbortSignal.any([given, timeout]);
  };

  /** A cancelled call belongs to the caller: it goes no further and logs nothing. */
  const cancelled = (given: AbortSignal | undefined): boolean => given?.aborted === true;

  const fallBack = async (
    reason: string,
    raw: RequestyCallOptions,
    stream: boolean,
  ): Promise<unknown> => {
    reportFallback(gatewayId, reason);
    const model = await options.fallback();
    return stream ? model.doStream(raw) : model.doGenerate(raw);
  };

  const post = async (body: RequestyRequestBody, given: AbortSignal | undefined): Promise<Response> => {
    const key = apiKey();
    if (key === undefined) throw new Error("no router key is set");

    return call(url, {
      body: JSON.stringify(body),
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      method: "POST",
      signal: signalFor(given),
    });
  };

  return {
    specificationVersion: "v4" as const,
    provider: "requesty",
    modelId: routerModelId(gatewayId),
    supportedUrls: {},

    async doGenerate(raw: RequestyCallOptions): Promise<unknown> {
      if (apiKey() === undefined) {
        return fallBack("REQUESTY_API_KEY is not set", raw, false);
      }

      const { body, unsupported } = buildBody(gatewayId, raw, false);
      if (unsupported !== undefined) return fallBack(unsupported, raw, false);

      let response: Response;
      try {
        response = await post(body, raw.abortSignal);
      } catch (error) {
        if (cancelled(raw.abortSignal)) throw error;
        return fallBack(error instanceof Error ? error.message : String(error), raw, false);
      }

      if (!response.ok) {
        const detail = (await response.text().catch(() => "")).slice(0, 400);
        if (cancelled(raw.abortSignal)) throw new Error("request cancelled");
        return fallBack(reasonOf(response.status, detail), raw, false);
      }

      const completion = (await response.json()) as RouterCompletion;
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
        content: [...(text === "" ? [] : [{ text, type: "text" as const }]), ...calls],
        finishReason:
          calls.length > 0
            ? { raw: choice?.finish_reason ?? "tool_calls", unified: "tool-calls" }
            : toFinishReason(choice?.finish_reason),
        request: { body, url },
        usage: toUsage(completion.usage),
        warnings: [],
      };
    },

    async doStream(raw: RequestyCallOptions): Promise<unknown> {
      if (apiKey() === undefined) {
        return fallBack("REQUESTY_API_KEY is not set", raw, true);
      }

      const { body, unsupported } = buildBody(gatewayId, raw, true);
      if (unsupported !== undefined) return fallBack(unsupported, raw, true);

      let response: Response;
      try {
        response = await post(body, raw.abortSignal);
      } catch (error) {
        if (cancelled(raw.abortSignal)) throw error;
        return fallBack(error instanceof Error ? error.message : String(error), raw, true);
      }

      if (!response.ok) {
        const detail = (await response.text().catch(() => "")).slice(0, 400);
        return fallBack(reasonOf(response.status, detail), raw, true);
      }

      const stream = new ReadableStream<unknown>({
        async start(controller) {
          const push = (part: unknown): void => controller.enqueue(part);

          let textId: string | undefined;
          const calls = new Map<number, { id?: string; name?: string; arguments: string }>();
          let finishReason: string | undefined;
          let usage: RouterUsage | undefined;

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

              usage = event.usage ?? usage;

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

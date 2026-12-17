import { createGateway, wrapLanguageModel } from "ai";

import { GROQ_CHAT_MODEL_ID, groqChatModel } from "./groq-chat.ts";
import { CHEAP_MODEL, applyCallLimits, maxOutputTokensForModel, type ModelCallOptions } from "./spend-limits.ts";

/**
 * The one model call path for eve's own turns.
 *
 * eve resolves a gateway model-id string through the AI SDK's global default
 * provider (`globalThis.AI_SDK_DEFAULT_PROVIDER`, or the `gateway` export when
 * that is unset). So when this provider is installed, every turn call eve makes
 * — the chat answer, each loop step and the compaction summary — is handed to
 * the wrapper below before it reaches the gateway. eve still sees a plain model
 * id, which keeps its tools, hooks and durable turn state unchanged.
 *
 * Two ids are special:
 *  - `GROQ_CHAT_MODEL_ID` is the chat answer, which Groq serves so a plain reply
 *    costs no gateway credits. If Groq cannot answer, that call runs on the
 *    gateway chat model instead (agent/lib/groq-chat.ts logs why).
 *  - every other id is a loop-step model, wrapped in `applyCallLimits()`: one
 *    call never leaves without a maxOutputTokens value, and its prompt is
 *    trimmed to the history budget.
 *
 * Every loop-step model goes straight to the AI Gateway. The Requesty router
 * mis-routed one call to a different task and later rejected a stored reasoning
 * item, so no turn depends on it. The cheap model still keeps its own cap.
 */

/** The part of an AI SDK provider this module needs. */
interface ProviderLike {
  languageModel(id: string): unknown;
}

/** A model wrapper that reads and rewrites the call options before the provider sees them. */
function capMiddleware(modelId: string) {
  return {
    specificationVersion: "v4" as const,
    async transformParams({ params }: { params: Record<string, unknown> }) {
      return applyCallLimits(
        params as ModelCallOptions,
        null,
        maxOutputTokensForModel(modelId),
      );
    },
  };
}

/** One gateway model with the spend limits applied to every call. */
function gatewayModel(base: ProviderLike, id: string, capId: string = id) {
  return wrapLanguageModel({
    model: base.languageModel(id) as never,
    middleware: capMiddleware(capId) as never,
  });
}

/** True when the model provider refused the call for going over a rate limit. */
export function isRateLimitError(error: unknown): boolean {
  if (error === null || typeof error !== "object") return false;
  const value = error as {
    cause?: unknown;
    message?: unknown;
    name?: unknown;
    status?: unknown;
    statusCode?: unknown;
  };
  if (value.status === 429 || value.statusCode === 429) return true;
  if (/rate.?limit/i.test(`${String(value.name ?? "")} ${String(value.message ?? "")}`)) return true;
  return value.cause === undefined ? false : isRateLimitError(value.cause);
}

/**
 * A model that tries the cheap gateway model when the routed model is rate
 * limited, then the verified thinking model if the cheap model is also rate
 * limited. Every fallback gets the same wrapped, trimmed prompt and output cap
 * as the routed model, because a raw gateway call with the caller's v4 options
 * loses the tool history.
 */
function withRateLimitFallback(base: ProviderLike, id: string) {
  type WrappedModel = {
    doGenerate(options: unknown): Promise<unknown>;
    doStream(options: unknown): Promise<unknown>;
  };
  const primary = gatewayModel(base, id) as unknown as WrappedModel;
  const fallbackIds = [CHEAP_MODEL, "openai/gpt-5.1-thinking"].filter((candidate) => candidate !== id);
  const fallbackModels = new Map<string, WrappedModel>();
  const fallback = (fallbackId: string): WrappedModel => {
    let model = fallbackModels.get(fallbackId);
    if (model === undefined) {
      model = gatewayModel(base, fallbackId, id) as unknown as WrappedModel;
      fallbackModels.set(fallbackId, model);
    }
    return model;
  };
  const attempt = async (method: "doGenerate" | "doStream", options: unknown) => {
    let lastError: unknown;
    const candidates = [primary, ...fallbackIds.map((fallbackId) => () => fallback(fallbackId))];
    for (const candidate of candidates) {
      try {
        return await (typeof candidate === "function" ? candidate() : candidate)[method](options);
      } catch (error) {
        if (!isRateLimitError(error)) throw error;
        lastError = error;
      }
    }
    throw lastError instanceof Error ? lastError : new Error("Rate limit reached on every fallback model.");
  };

  return new Proxy(primary as unknown as object, {
    get(target, property, receiver) {
      if (property === "doGenerate" || property === "doStream") {
        return (options: unknown) => attempt(property, options);
      }
      const value = Reflect.get(target, property, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

/**
 * A gateway provider whose every model applies the output cap and the history
 * cap, and whose chat id is served by Groq. `base` is the real gateway in
 * production; tests pass a fake one so the gateway they see is the options this
 * module produced.
 */
export function guardedProvider<T extends ProviderLike>(base: T) {
  return {
    specificationVersion: "v4",
    languageModel(id: string) {
      if (id === GROQ_CHAT_MODEL_ID) {
        // The chat answer runs on Groq. If Groq cannot answer this turn, the
        // same call is retried on the gateway chat model, with the same limits.
        return groqChatModel({ fallback: () => gatewayModel(base, CHEAP_MODEL) as never }) as never;
      }

      // Every loop-step model goes straight to the gateway, capped by the
      // wrapper, so every step runs on the id the route names. If that model
      // is out of rate limit, the cheap model answers the same call.
      return withRateLimitFallback(base, id) as never;
    },
  };
}

/**
 * True when the real gateway can authenticate. On Vercel Functions the OIDC
 * token is read from the request context by `@ai-sdk/gateway` (through
 * `getVercelOidcToken()`), not from `VERCEL_OIDC_TOKEN`, so `VERCEL=1` counts.
 */
function hasGatewayCredential(): boolean {
  return Boolean(
    process.env.AI_GATEWAY_API_KEY?.trim() ||
      process.env.VERCEL_OIDC_TOKEN?.trim() ||
      process.env.VERCEL === "1",
  );
}

/**
 * Installs the guarded provider as the AI SDK's default, once per process.
 *
 * Returns true when this process now sends every gateway model call through the
 * limits. It does nothing when something already set the default (a test or a
 * host owns it), or when no gateway credential is present: `eve dev` then keeps
 * its own local credential broker, and no paid call can run without a key.
 */
export function installGuardedGateway(): boolean {
  const globals = globalThis as { AI_SDK_DEFAULT_PROVIDER?: unknown };
  if (globals.AI_SDK_DEFAULT_PROVIDER !== undefined) return false;
  if (!hasGatewayCredential()) return false;

  const base = createGateway();
  globals.AI_SDK_DEFAULT_PROVIDER = guardedProvider(base as unknown as ProviderLike);
  return true;
}

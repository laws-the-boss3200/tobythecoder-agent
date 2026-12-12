import { createGateway, wrapLanguageModel } from "ai";

import { applyCallLimits, maxOutputTokensForModel, type ModelCallOptions } from "./spend-limits.ts";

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
 * The wrapper is `applyCallLimits()`: one call never leaves without a
 * maxOutputTokens value, and its prompt is trimmed to the history budget.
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

/**
 * A gateway provider whose every model applies the output cap and the history
 * cap. `base` is the real gateway in production; tests pass a fake one so the
 * gateway they see is the options this module produced.
 */
export function guardedProvider<T extends ProviderLike>(base: T) {
  return {
    specificationVersion: "v4",
    languageModel(id: string) {
      const model = base.languageModel(id);
      return wrapLanguageModel({
        model: model as never,
        middleware: capMiddleware(id) as never,
      });
    },
  };
}

/** True when a credential exists for the real gateway. */
function hasGatewayCredential(): boolean {
  return Boolean(
    process.env.AI_GATEWAY_API_KEY?.trim() || process.env.VERCEL_OIDC_TOKEN?.trim(),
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

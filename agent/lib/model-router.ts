import type { LanguageModel } from "ai";

import routesFile from "./model-routes.json" with { type: "json" };
import { PROBE_MAX_OUTPUT_TOKENS, applyCallLimits } from "./spend-limits.ts";

/**
 * The model router for the loop in `agent/instructions.md`. Each step runs on
 * the first model its route in `model-routes.json` lists that has answered on
 * the live gateway.
 *
 * Only ids in `verifiedModels` may run an agent turn: an id nobody has proven on
 * the live gateway would otherwise replace the working default. The remaining
 * ids stay on their routes as candidates for `scripts/check-model-router.mjs`.
 */

/** The seven loop steps, in order. A step name outside this list uses the default model. */
export const LOOP_STEPS = [
  "understand",
  "plan",
  "build",
  "run",
  "test",
  "fix",
  "deliver",
] as const;

export type LoopStep = (typeof LOOP_STEPS)[number];

export interface StepRoute {
  /** AI Gateway model ids, most preferred first. */
  readonly models: readonly string[];
  /** Limit for one attempt, in milliseconds. */
  readonly timeoutMs: number;
}

export type RouteTable = Readonly<Record<LoopStep, StepRoute>>;

export interface GenerateCall {
  model: string;
  prompt: string;
  signal?: AbortSignal;
}

/**
 * Credentials that reach the AI Gateway: an explicit key, or the Vercel OIDC
 * token `eve link` pulls into `.env.local`.
 */
export const GATEWAY_CREDENTIALS = ["AI_GATEWAY_API_KEY", "VERCEL_OIDC_TOKEN"] as const;

/** True when a real gateway call has a credential to use. */
export function hasGatewayCredentials(): boolean {
  return GATEWAY_CREDENTIALS.some((name) => Boolean(process.env[name]?.trim()));
}

/** Raised before any network call when the router has no credential to reach the gateway with. */
export class MissingGatewayKeyError extends Error {
  readonly variables = GATEWAY_CREDENTIALS;

  constructor() {
    super(
      `Neither ${GATEWAY_CREDENTIALS.join(" nor ")} is set, so the live gateway cannot be called. ` +
        "Run `eve link` to pull a Vercel OIDC token, or set AI_GATEWAY_API_KEY; " +
        "the router tests inject a mock gateway and need no credential.",
    );
    this.name = "MissingGatewayKeyError";
  }
}

/** The gateway said this model id cannot be used, rather than that the call failed. */
export class ModelRejectedError extends Error {
  readonly model: string;
  readonly statusCode?: number;

  constructor(model: string, cause: unknown) {
    super(`${model} cannot be used: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
    this.name = "ModelRejectedError";
    this.model = model;

    const status = (cause as { statusCode?: unknown } | null | undefined)?.statusCode;
    if (typeof status === "number") this.statusCode = status;
  }
}

/**
 * Statuses that answer the question "is this id usable": a refused model, a
 * missing model, or a request the gateway will never accept for it. Everything
 * else — timeouts, network errors, 429s, 5xx — says nothing about the id, so it
 * must not erase an earlier proof.
 */
const REJECTION_STATUS = new Set([400, 402, 403, 404, 422]);

/** True when the gateway rejected the id itself, not the attempt to reach it. */
export function isModelRejection(error: unknown): boolean {
  if (error instanceof ModelRejectedError) return true;

  const status = (error as { statusCode?: unknown } | null | undefined)?.statusCode;
  return typeof status === "number" && REJECTION_STATUS.has(status);
}

/**
 * The verified list after one check run: an id keeps its earlier proof when the
 * run could not reach it, loses it when the gateway rejected it, and is added
 * when it answered. Ids the run never tested are untouched.
 */
export function nextVerifiedModels(input: {
  previous: readonly string[];
  tested: readonly string[];
  answered: readonly string[];
  unreachable: readonly string[];
}): string[] {
  const tested = new Set(input.tested);
  const unreachable = new Set(input.unreachable);
  const verified = new Set(input.previous.filter((id) => !tested.has(id) || unreachable.has(id)));

  for (const id of input.answered) verified.add(id);

  // Keep the order the file already uses, so one run cannot churn it; ids the
  // file has never listed are appended.
  const known = input.previous.filter((id) => verified.has(id));
  const added = [...verified].filter((id) => !known.includes(id));

  return [...known, ...added];
}

/** One attempt ran past its route's timeoutMs and was abandoned. */
export class StepTimeoutError extends Error {
  readonly timeoutMs: number;

  constructor(timeoutMs: number) {
    super(`no answer within ${timeoutMs}ms`);
    this.name = "StepTimeoutError";
    this.timeoutMs = timeoutMs;
  }
}

interface RouterConfig {
  routes: RouteTable;
  verifiedModels: readonly string[];
  defaultModel: string;
}

function readConfig(): RouterConfig {
  const steps = routesFile.steps as unknown as Record<string, StepRoute>;

  for (const step of LOOP_STEPS) {
    const route = steps?.[step];
    if (!route || !Array.isArray(route.models) || route.models.length === 0) {
      throw new Error(`model-routes.json has no model for the "${step}" step`);
    }
    if (!Number.isFinite(route.timeoutMs) || route.timeoutMs <= 0) {
      throw new Error(`model-routes.json needs a positive timeoutMs for the "${step}" step`);
    }
  }

  const verifiedModels = routesFile.verifiedModels as unknown as readonly string[];
  if (!Array.isArray(verifiedModels) || verifiedModels.length === 0) {
    throw new Error("model-routes.json needs a non-empty verifiedModels list");
  }

  const defaultModel = routesFile.defaultModel as unknown as string;
  if (!verifiedModels.includes(defaultModel)) {
    throw new Error("model-routes.json defaultModel must be one of verifiedModels");
  }

  return { routes: steps as unknown as RouteTable, verifiedModels, defaultModel };
}

const config = readConfig();

/** The route for one loop step. The `loop_step` tool's schema only accepts these names. */
export function routeForStep(step: LoopStep, routes: RouteTable = config.routes): StepRoute {
  return routes[step];
}

const isLoopStepName = (step: string): step is LoopStep =>
  (LOOP_STEPS as readonly string[]).includes(step);

/**
 * The model an agent turn actually runs on: the step's first candidate that has
 * answered on the live gateway and that eve can size. A step with no such
 * candidate keeps the working default, so neither an unverified id nor one the
 * gateway catalog has dropped can take over a turn.
 *
 * `usable` is the catalog's evidence: eve refuses to start a turn on a model id
 * it has no context window for, so an id that is proven but not in that set must
 * give way to the default rather than fail the turn. Pass `undefined` when the
 * catalog is unknown, which trusts the proofs alone.
 */
export function safeModelForStep(
  step: string,
  routes: RouteTable = config.routes,
  verifiedModels: readonly string[] = config.verifiedModels,
  defaultModel: string = config.defaultModel,
  usable?: ReadonlySet<string>,
): string {
  const proven = isLoopStepName(step)
    ? routeForStep(step, routes).models.find(
        (model) => verifiedModels.includes(model) && (usable === undefined || usable.has(model)),
      )
    : undefined;

  return proven ?? defaultModel;
}

/** Every configured id that has not answered on the live gateway yet. */
export function unverifiedModels(routes: RouteTable = config.routes): string[] {
  const ids = new Set<string>();

  for (const step of LOOP_STEPS) {
    for (const model of routes[step].models) {
      if (!config.verifiedModels.includes(model)) ids.add(model);
    }
  }

  return [...ids];
}

/** A one-word answer should not take a minute, and a hung probe must not stall the check. */
export const PROBE_TIMEOUT_MS = 60_000;

const PROBE_PROMPT = "Reply with the single word ready.";

/**
 * One real call to exactly `model`, with no fallback and no alternate, so an
 * answer proves that id itself. A step that only got an answer from a
 * neighbour on its route says nothing about the id under test.
 *
 * Every probe is bounded: a call that hangs is abandoned with StepTimeoutError,
 * and a refusal is raised as ModelRejectedError so the check can tell an
 * unusable id from an unreachable one.
 */
export async function probeModel(
  model: string,
  options: { prompt?: string; timeoutMs?: number } = {},
): Promise<{ model: string; text: string }> {
  if (!hasGatewayCredentials()) throw new MissingGatewayKeyError();

  const { text } = await withTimeout(
    (signal) => gatewayGenerate({ model, prompt: options.prompt ?? PROBE_PROMPT, signal }),
    options.timeoutMs ?? PROBE_TIMEOUT_MS,
  ).catch((error: unknown) => {
    if (isModelRejection(error)) throw new ModelRejectedError(model, error);
    throw error;
  });

  if (text.trim() === "") throw new Error("the model answered with no text");

  return { model, text };
}

async function withTimeout<T>(run: (signal: AbortSignal) => Promise<T>, timeoutMs: number): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    return await Promise.race([
      run(controller.signal),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new StepTimeoutError(timeoutMs));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/** The catalog eve reads context windows from, so it can size a model before a turn starts. */
const CATALOG_URL = "https://ai-gateway.vercel.sh/v1/models";

/** A turn must not wait on this: a slow catalog gives up quickly and runs the default. */
export const CATALOG_TIMEOUT_MS = 5_000;

/** The catalog changes slowly; one read per isolate is enough to catch a dropped id. */
const CATALOG_TTL_MS = 10 * 60 * 1000;

/**
 * A failed read pins turns to the default model, so say so instead of going quiet.
 * Selection runs before every model call, so an outage would otherwise repeat the
 * same line once per call; the first failure of a stretch reports it and the rest
 * stay quiet until a read succeeds.
 */
let catalogOutage = false;
function noteCatalogOutage(detail: string): void {
  if (catalogOutage) return;
  catalogOutage = true;
  console.warn(`[model-router] ${detail}; steps keep the default model until the catalog reads again.`);
}

let catalogCache: { ids: ReadonlySet<string>; expiresAt: number } | null = null;

/**
 * The model ids the gateway currently lists with a context window, which is what
 * eve can size, or null when the catalog could not be read at all. Never throws:
 * a selection problem must not become a turn failure.
 */
export async function gatewayUsableModels(
  options: { fetch?: typeof fetch; timeoutMs?: number; ttlMs?: number } = {},
): Promise<ReadonlySet<string> | null> {
  const ttlMs = options.ttlMs ?? CATALOG_TTL_MS;
  const now = Date.now();

  if (catalogCache !== null && now < catalogCache.expiresAt) return catalogCache.ids;

  // The gateway model catalog is public, so selection works on Vercel Functions
  // too, where the OIDC token lives in the request context and not in an env var.
  const credential = process.env.AI_GATEWAY_API_KEY?.trim() || process.env.VERCEL_OIDC_TOKEN?.trim();

  try {
    const call = options.fetch ?? fetch;
    const response = await withTimeout(
      (signal) =>
        call(CATALOG_URL, {
          headers: credential ? { authorization: `Bearer ${credential}` } : {},
          signal,
        }),
      options.timeoutMs ?? CATALOG_TIMEOUT_MS,
    );
    if (!response.ok) {
      noteCatalogOutage(`the gateway catalog answered ${response.status}`);
      return null;
    }

    const body = (await response.json()) as { data?: Array<{ id?: unknown; context_window?: unknown }> };
    const ids = new Set<string>();

    for (const row of Array.isArray(body?.data) ? body.data : []) {
      const tokens = row.context_window;
      if (typeof row.id === "string" && Number.isInteger(tokens) && (tokens as number) > 0) ids.add(row.id);
    }

    if (ids.size === 0) {
      noteCatalogOutage("the gateway catalog listed no model with a context window");
      return null;
    }

    // A good read ends the outage, so a later one reports itself again.
    catalogOutage = false;
    if (ttlMs > 0) catalogCache = { ids, expiresAt: now + ttlMs };

    return ids;
  } catch (error) {
    noteCatalogOutage(`could not read the gateway catalog (${error instanceof Error ? error.message : String(error)})`);
    return null;
  }
}

async function gatewayGenerate({ model, prompt, signal }: GenerateCall): Promise<{ text: string }> {
  if (!hasGatewayCredentials()) throw new MissingGatewayKeyError();

  const { generateText } = await import("ai");
  // Ids live in model-routes.json, so the gateway accepts or rejects them at call
  // time; the SDK's model types only know the ids its own version shipped with.
  // A probe is a chat-shaped call: the output cap and the single-message history
  // cap come from the one spend-limit module, never from a number written here.
  const prepared = applyCallLimits(
    { model: model as LanguageModel, prompt, abortSignal: signal },
    null,
    PROBE_MAX_OUTPUT_TOKENS,
  );
  const result = await generateText({
    model: prepared.model as LanguageModel,
    prompt: prepared.prompt as string,
    abortSignal: prepared.abortSignal as AbortSignal | undefined,
    maxOutputTokens: prepared.maxOutputTokens,
  });

  return { text: result.text };
}

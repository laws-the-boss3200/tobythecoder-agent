import type { LanguageModel } from "ai";

import routesFile from "./model-routes.json" with { type: "json" };

/**
 * The model router for the loop in `agent/instructions.md`. Each step gets its
 * own model from `model-routes.json`, and the next model on the route is tried
 * when a call errors, times out, or answers with nothing.
 *
 * Only ids in `verifiedModels` may run an agent turn: an id nobody has proven on
 * the live gateway would otherwise replace the working default. The remaining
 * ids stay on their routes as candidates for `scripts/check-model-router.mjs`.
 */

/** The seven loop steps, in order. A step name outside this list uses the fallback route. */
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

/** One gateway call. The tests pass a mock here instead of the real gateway. */
export type Generate = (call: GenerateCall) => Promise<{ text: string }>;

export type AttemptOutcome = "ok" | "error" | "timeout";

export interface RouteAttempt {
  model: string;
  outcome: AttemptOutcome;
  detail?: string;
}

export interface RouteResult {
  step: string;
  model: string;
  text: string;
  attempts: RouteAttempt[];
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

/** One attempt ran past its route's timeoutMs and was abandoned. */
export class StepTimeoutError extends Error {
  readonly timeoutMs: number;

  constructor(timeoutMs: number) {
    super(`no answer within ${timeoutMs}ms`);
    this.name = "StepTimeoutError";
    this.timeoutMs = timeoutMs;
  }
}

/** Every model on the route failed; `attempts` says what each one did. */
export class RouterError extends Error {
  readonly step: string;
  readonly attempts: readonly RouteAttempt[];

  constructor(step: string, attempts: readonly RouteAttempt[]) {
    super(
      `every model on the ${step} route failed: ` +
        attempts
          .map((attempt) => `${attempt.model} (${attempt.outcome}${attempt.detail ? `: ${attempt.detail}` : ""})`)
          .join(", "),
    );
    this.name = "RouterError";
    this.step = step;
    this.attempts = attempts;
  }
}

const describe = (error: unknown): string => (error instanceof Error ? error.message : String(error));

interface RouterConfig {
  routes: RouteTable;
  fallback: StepRoute;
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

  const fallback = routesFile.fallback as unknown as StepRoute;
  if (!fallback?.models?.length) {
    throw new Error("model-routes.json has no fallback route");
  }

  const verifiedModels = routesFile.verifiedModels as unknown as readonly string[];
  if (!Array.isArray(verifiedModels) || verifiedModels.length === 0) {
    throw new Error("model-routes.json needs a non-empty verifiedModels list");
  }

  const defaultModel = routesFile.defaultModel as unknown as string;
  if (!verifiedModels.includes(defaultModel)) {
    throw new Error("model-routes.json defaultModel must be one of verifiedModels");
  }

  return { routes: steps as unknown as RouteTable, fallback, verifiedModels, defaultModel };
}

const config = readConfig();

/** The route for one step, or the fallback route for a name that is not in the loop. */
export function routeForStep(step: string, routes: RouteTable = config.routes): StepRoute {
  const route = (LOOP_STEPS as readonly string[]).includes(step)
    ? routes[step as LoopStep]
    : undefined;

  return route?.models?.length ? route : config.fallback;
}

/**
 * The model an agent turn actually runs on: the step's first candidate that has
 * answered on the live gateway. A step with no proven candidate keeps the
 * working default, so an unverified id can never take over a turn.
 */
export function safeModelForStep(
  step: string,
  routes: RouteTable = config.routes,
  verifiedModels: readonly string[] = config.verifiedModels,
  defaultModel: string = config.defaultModel,
): string {
  const proven = routeForStep(step, routes).models.find((model) => verifiedModels.includes(model));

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
  for (const model of config.fallback.models) {
    if (!config.verifiedModels.includes(model)) ids.add(model);
  }

  return [...ids];
}

/**
 * One real call to exactly `model`, with no fallback and no alternate, so an
 * answer proves that id itself. A step that only got an answer from a
 * neighbour on its route says nothing about the id under test.
 */
export async function probeModel(
  model: string,
  prompt = "Reply with the single word ready.",
): Promise<{ model: string; text: string }> {
  if (!hasGatewayCredentials()) throw new MissingGatewayKeyError();

  const { text } = await gatewayGenerate({ model, prompt });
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

async function gatewayGenerate({ model, prompt, signal }: GenerateCall): Promise<{ text: string }> {
  if (!hasGatewayCredentials()) throw new MissingGatewayKeyError();

  const { generateText } = await import("ai");
  // Ids live in model-routes.json, so the gateway accepts or rejects them at call
  // time; the SDK's model types only know the ids its own version shipped with.
  const result = await generateText({
    model: model as LanguageModel,
    prompt,
    abortSignal: signal,
  });

  return { text: result.text };
}

/**
 * Runs one loop step on its route: the first model that answers wins, and every
 * error, timeout or empty answer moves to the next model. Throws RouterError
 * once the whole route is spent.
 */
export async function generateForStep(input: {
  step: string;
  prompt: string;
  generate?: Generate;
  routes?: RouteTable;
}): Promise<RouteResult> {
  const route = routeForStep(input.step, input.routes);
  const call = input.generate ?? gatewayGenerate;

  // Fail before the first call rather than walking the route with no credentials.
  if (!input.generate && !hasGatewayCredentials()) throw new MissingGatewayKeyError();

  const attempts: RouteAttempt[] = [];

  for (const model of route.models) {
    try {
      const { text } = await withTimeout(
        (signal) => call({ model, prompt: input.prompt, signal }),
        route.timeoutMs,
      );

      if (typeof text !== "string" || text.trim() === "") throw new Error("the model answered with no text");

      attempts.push({ model, outcome: "ok" });
      return { step: input.step, model, text, attempts };
    } catch (error) {
      attempts.push({
        model,
        outcome: error instanceof StepTimeoutError ? "timeout" : "error",
        detail: describe(error),
      });
    }
  }

  throw new RouterError(input.step, attempts);
}

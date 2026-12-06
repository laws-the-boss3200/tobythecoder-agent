import assert from "node:assert/strict";
import { test } from "node:test";

import routesFile from "../agent/lib/model-routes.json" with { type: "json" };
import {
  LOOP_STEPS,
  MissingGatewayKeyError,
  ModelRejectedError,
  StepTimeoutError,
  gatewayUsableModels,
  isModelRejection,
  nextVerifiedModels,
  probeModel,
  routeForStep,
  safeModelForStep,
  unverifiedModels,
  type LoopStep,
  type RouteTable,
  type StepRoute,
} from "../agent/lib/model-router.ts";

/** The real config with one step swapped, so the timeouts stay short in tests. */
const withStep = (step: LoopStep, route: StepRoute): RouteTable => ({
  ...(routesFile.steps as unknown as RouteTable),
  [step]: route,
});

/** A catalog that lists one sizeable id, for tests that need a healthy read. */
const healthyCatalog = (async () =>
  new Response(JSON.stringify({ data: [{ id: "openai/gpt-5.1-thinking", context_window: 400000 }] }), {
    status: 200,
  })) as unknown as typeof fetch;

/** Save and restore the two gateway credentials a keyless test removes. */
const gatewayEnv = () => ({
  AI_GATEWAY_API_KEY: process.env.AI_GATEWAY_API_KEY,
  VERCEL_OIDC_TOKEN: process.env.VERCEL_OIDC_TOKEN,
});
const restoreGatewayEnv = (saved: ReturnType<typeof gatewayEnv>): void => {
  for (const [name, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
};

test("each loop step resolves to the first proven id on its own route", () => {
  for (const step of LOOP_STEPS) {
    const route = routeForStep(step);
    const expected = route.models.find((id) => routesFile.verifiedModels.includes(id)) ?? routesFile.defaultModel;

    assert.deepEqual(route, routesFile.steps[step], `step "${step}" should use its own route`);
    assert.equal(safeModelForStep(step), expected, `step "${step}" should run on ${expected}`);
  }
});

test("a step name outside the loop uses the default model", () => {
  assert.equal(safeModelForStep("ship it"), routesFile.defaultModel);
});

test("a probe proves one id on its own and never falls back", async () => {
  const saved = gatewayEnv();
  delete process.env.AI_GATEWAY_API_KEY;
  delete process.env.VERCEL_OIDC_TOKEN;

  try {
    // A route neighbour answering must not count: the probe has no route at all,
    // so it either reaches this exact id or reports nothing.
    await assert.rejects(() => probeModel("anthropic/claude-opus-4.5"), MissingGatewayKeyError);
  } finally {
    restoreGatewayEnv(saved);
  }
});

test("a refusal demotes an id while an unreachable gateway keeps its proof", () => {
  const refusal = Object.assign(new Error("Free tier users do not have access to this model"), { statusCode: 403 });
  const missing = Object.assign(new Error("Model not found"), { statusCode: 404 });
  const outage = Object.assign(new Error("upstream error"), { statusCode: 502 });
  const throttled = Object.assign(new Error("slow down"), { statusCode: 429 });
  const network = new TypeError("fetch failed");

  assert.equal(isModelRejection(refusal), true);
  assert.equal(isModelRejection(missing), true);
  assert.equal(isModelRejection(new ModelRejectedError("openai/gpt-5.1", refusal)), true);
  assert.equal(isModelRejection(outage), false);
  assert.equal(isModelRejection(throttled), false);
  assert.equal(isModelRejection(network), false);
  assert.equal(isModelRejection(new StepTimeoutError(1000)), false);
});

test("an unreachable id keeps its proof and a rejected one loses it", () => {
  const previous = ["openai/gpt-5.1-codex", "openai/gpt-5-mini", "openai/gpt-5.1"];

  // Full sweep: one answered, one timed out, one refused, one never tested.
  assert.deepEqual(
    nextVerifiedModels({
      previous,
      tested: ["openai/gpt-5.1-codex", "openai/gpt-5-mini", "openai/gpt-5.1"],
      answered: ["openai/gpt-5.1-codex"],
      unreachable: ["openai/gpt-5-mini"],
    }),
    ["openai/gpt-5.1-codex", "openai/gpt-5-mini"],
    "the timeout must not erase gpt-5-mini, and the refusal must drop gpt-5.1",
  );

  // A named subset leaves ids it never tested alone.
  assert.deepEqual(
    nextVerifiedModels({
      previous,
      tested: ["openai/gpt-5.1"],
      answered: [],
      unreachable: [],
    }),
    ["openai/gpt-5.1-codex", "openai/gpt-5-mini"],
  );

  // A plain outage changes nothing at all.
  assert.deepEqual(
    nextVerifiedModels({ previous, tested: previous, answered: [], unreachable: previous }),
    previous,
  );
});

test("the runtime only ever selects an id proven on the live gateway", () => {
  assert.ok(
    routesFile.verifiedModels.includes(routesFile.defaultModel),
    "the working default must itself be verified",
  );

  for (const step of [...LOOP_STEPS, "ship"]) {
    const model = safeModelForStep(step);
    assert.ok(
      routesFile.verifiedModels.includes(model),
      `step "${step}" resolved to ${model}, which is not verified`,
    );
  }
});

test("a step moves to its own model once that id is verified", () => {
  const routes = withStep("build", {
    models: ["openai/gpt-5-mini", "openai/gpt-5.1-codex"],
    timeoutMs: 1000,
  });

  assert.equal(
    safeModelForStep("build", routes, ["openai/gpt-5.1-codex", "openai/gpt-5-mini"], "openai/gpt-5.1-codex"),
    "openai/gpt-5-mini",
  );
  assert.equal(
    safeModelForStep("build", routes, ["openai/gpt-5.1-codex"], "openai/gpt-5.1-codex"),
    "openai/gpt-5.1-codex",
    "an unverified first candidate must not replace the working default",
  );
});

test("an id eve cannot size falls back to the default for that turn", () => {
  const routes = withStep("plan", {
    models: ["openai/gpt-5.1-thinking", "openai/gpt-5.1-codex"],
    timeoutMs: 1000,
  });
  const verified = ["openai/gpt-5.1-thinking", "openai/gpt-5.1-codex"];
  const fallback = "openai/gpt-5.1-codex";

  // The catalog has dropped the step's proven first choice, so eve would refuse
  // to start the turn on it; the default runs this turn instead.
  assert.equal(
    safeModelForStep("plan", routes, verified, fallback, new Set([fallback])),
    fallback,
    "a proven id the catalog dropped must not reach the runtime",
  );

  // With nothing usable at all, the turn still runs on the default.
  assert.equal(safeModelForStep("plan", routes, verified, fallback, new Set()), fallback);

  // While the catalog lists it, the step keeps its own model.
  assert.equal(safeModelForStep("plan", routes, verified, fallback, new Set(verified)), "openai/gpt-5.1-thinking");
});

test("the catalog gate keeps only ids with a context window and never throws", async () => {
  const saved = gatewayEnv();
  process.env.AI_GATEWAY_API_KEY = "test-credential";

  try {
    const listed = (async () =>
      new Response(
        JSON.stringify({
          data: [
            { id: "openai/gpt-5.1-thinking", context_window: 400000 },
            { id: "vendor/no-window" },
            { id: "vendor/zero-window", context_window: 0 },
          ],
        }),
        { status: 200 },
      )) as unknown as typeof fetch;

    const usable = await gatewayUsableModels({ fetch: listed, ttlMs: 0 });
    assert.deepEqual([...(usable ?? [])], ["openai/gpt-5.1-thinking"]);

    const refused = (async () => new Response("nope", { status: 503 })) as unknown as typeof fetch;
    assert.equal(await gatewayUsableModels({ fetch: refused, ttlMs: 0 }), null, "a failed read is unknown, not empty");

    const offline = (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    assert.equal(await gatewayUsableModels({ fetch: offline, ttlMs: 0 }), null);
  } finally {
    restoreGatewayEnv(saved);
  }
});

test("a stalled catalog read is abandoned quickly and reported", async () => {
  const saved = gatewayEnv();
  process.env.AI_GATEWAY_API_KEY = "test-credential";
  const warnings: string[] = [];
  const originalWarn = console.warn;
  console.warn = (message?: unknown) => {
    warnings.push(String(message));
  };

  try {
    // A good read first, so this starts from outside any outage.
    await gatewayUsableModels({ fetch: healthyCatalog, ttlMs: 0 });
    warnings.length = 0;

    const stalled = (() => new Promise<never>(() => {})) as unknown as typeof fetch;
    const started = Date.now();
    const result = await gatewayUsableModels({ fetch: stalled, timeoutMs: 50 });

    assert.equal(result, null, "a read that never answers proves nothing");
    assert.ok(Date.now() - started < 2000, "the catalog read must give up, not wait on the network");
    assert.equal(warnings.length, 1, "a failed read is logged, not swallowed");
    assert.match(warnings[0], /could not read the gateway catalog/);
  } finally {
    console.warn = originalWarn;
    restoreGatewayEnv(saved);
  }
});

test("a stretch of catalog failures is reported once, not once per call", async () => {
  const saved = gatewayEnv();
  process.env.AI_GATEWAY_API_KEY = "test-credential";
  const warnings: string[] = [];
  const originalWarn = console.warn;
  console.warn = (message?: unknown) => {
    warnings.push(String(message));
  };

  const refused = (async () => new Response("nope", { status: 503 })) as unknown as typeof fetch;

  try {
    await gatewayUsableModels({ fetch: healthyCatalog, ttlMs: 0 });
    warnings.length = 0;

    // Selection asks before every model call, so one outage is asked about many times.
    for (let call = 0; call < 5; call += 1) await gatewayUsableModels({ fetch: refused, ttlMs: 0 });
    assert.equal(warnings.length, 1, "one outage is one line, however many calls hit it");

    // A good read ends the outage, so the next one is news again.
    await gatewayUsableModels({ fetch: healthyCatalog, ttlMs: 0 });
    assert.equal(warnings.length, 1, "recovering does not add a line");
    await gatewayUsableModels({ fetch: refused, ttlMs: 0 });
    assert.equal(warnings.length, 2, "a new outage after a recovery is reported");
  } finally {
    console.warn = originalWarn;
    restoreGatewayEnv(saved);
  }
});

test("a step with no verified candidate keeps the working default", () => {
  const routes = withStep("test", { models: ["anthropic/claude-sonnet-4.5"], timeoutMs: 1000 });

  assert.equal(
    safeModelForStep("test", routes, ["openai/gpt-5.1-codex"], "openai/gpt-5.1-codex"),
    "openai/gpt-5.1-codex",
  );
});

test("the unproven ids are exactly the configured ids outside verifiedModels", () => {
  const configured = new Set<string>(LOOP_STEPS.flatMap((step) => routesFile.steps[step].models));
  const unverified = unverifiedModels();

  for (const id of unverified) {
    assert.ok(configured.has(id), `${id} is reported unverified but is not on a route`);
    assert.ok(!routesFile.verifiedModels.includes(id), `${id} is unverified and also verified`);
  }
  for (const id of configured) {
    if (!routesFile.verifiedModels.includes(id)) assert.ok(unverified.includes(id), `${id} is missing from the unverified list`);
  }
});

test("the config file covers all seven steps", () => {
  for (const step of LOOP_STEPS) {
    const route = routesFile.steps[step];

    assert.ok(route.models.length >= 1, `step "${step}" needs a model`);
    assert.ok(route.timeoutMs > 0, `step "${step}" needs a timeout`);

    for (const model of route.models) {
      assert.match(model, /^[a-z0-9-]+\/.+$/, `step "${step}" model ${model} should be a gateway id`);
    }
  }

  assert.deepEqual(
    Object.keys(routesFile.steps).sort(),
    [...LOOP_STEPS].sort(),
    "the config routes exactly the seven loop steps",
  );
  assert.equal("fallback" in routesFile, false, "there is no fallback route to walk any more");
});

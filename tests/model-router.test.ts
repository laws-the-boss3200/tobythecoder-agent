import assert from "node:assert/strict";
import { test } from "node:test";

import routesFile from "../agent/lib/model-routes.json" with { type: "json" };
import {
  LOOP_STEPS,
  MissingGatewayKeyError,
  ModelRejectedError,
  RouterError,
  StepTimeoutError,
  isModelRejection,
  nextVerifiedModels,
  generateForStep,
  probeModel,
  routeForStep,
  safeModelForStep,
  unverifiedModels,
  type Generate,
  type LoopStep,
  type RouteTable,
  type StepRoute,
} from "../agent/lib/model-router.ts";

/** The real config with one step swapped, so the timeouts stay short in tests. */
const withStep = (step: LoopStep, route: StepRoute): RouteTable => ({
  ...(routesFile.steps as unknown as RouteTable),
  [step]: route,
});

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

test("routes every loop step to the model its config names first", async () => {
  for (const step of LOOP_STEPS) {
    const calls: string[] = [];
    const mockGateway: Generate = async ({ model }) => {
      calls.push(model);
      return { text: `answer for ${step}` };
    };

    const result = await generateForStep({ step, prompt: "anything", generate: mockGateway });
    const expected = routesFile.steps[step].models[0];

    assert.deepEqual(calls, [expected], `step "${step}" should call ${expected}`);
    assert.equal(result.model, expected);
    assert.equal(result.text, `answer for ${step}`);
    assert.deepEqual(result.attempts.map((attempt) => attempt.outcome), ["ok"]);
  }
});

test("a step name outside the loop uses the fallback route", async () => {
  const calls: string[] = [];
  const mockGateway: Generate = async ({ model }) => {
    calls.push(model);
    return { text: "ok" };
  };

  await generateForStep({ step: "ship it", prompt: "anything", generate: mockGateway });

  assert.deepEqual(calls, [routesFile.fallback.models[0]]);
  assert.equal(routeForStep("ship it").models[0], routesFile.fallback.models[0]);
});

test("falls back to the next model when a model errors", async () => {
  const route = routesFile.steps.build;
  const [primary, backup] = route.models;
  const calls: string[] = [];
  const mockGateway: Generate = async ({ model }) => {
    calls.push(model);
    if (model === primary) throw new Error("gateway answered 503");
    return { text: "here is the code" };
  };

  const result = await generateForStep({ step: "build", prompt: "write it", generate: mockGateway });

  assert.deepEqual(calls, [primary, backup]);
  assert.equal(result.model, backup);
  assert.equal(result.text, "here is the code");
  assert.deepEqual(result.attempts, [
    { model: primary, outcome: "error", detail: "gateway answered 503" },
    { model: backup, outcome: "ok" },
  ]);
});

test("falls back to the next model when a model times out", async () => {
  const routes = withStep("fix", { models: ["slow/model", "quick/model"], timeoutMs: 20 });
  let slowSignal: AbortSignal | undefined;
  const mockGateway: Generate = async ({ model, signal }) => {
    if (model === "slow/model") {
      slowSignal = signal;
      return new Promise<{ text: string }>(() => {}); // never answers
    }
    return { text: "the bug is gone" };
  };

  const result = await generateForStep({ step: "fix", prompt: "fix it", generate: mockGateway, routes });

  assert.equal(result.attempts[0].model, "slow/model");
  assert.equal(result.attempts[0].outcome, "timeout");
  assert.match(result.attempts[0].detail ?? "", /20ms/);
  assert.equal(slowSignal?.aborted, true, "the timed-out call is aborted, not just ignored");
  assert.equal(result.model, "quick/model");
  assert.equal(result.text, "the bug is gone");
});

test("falls back when a model answers with no text", async () => {
  const route = routesFile.steps.test;
  const mockGateway: Generate = async ({ model }) => ({
    text: model === route.models[0] ? "   " : "tests added",
  });

  const result = await generateForStep({ step: "test", prompt: "test it", generate: mockGateway });

  assert.deepEqual(result.attempts.map((attempt) => attempt.outcome), ["error", "ok"]);
  assert.equal(result.model, route.models[1]);
});

test("reports every attempt when the whole route fails", async () => {
  const route = routesFile.steps.plan;
  const mockGateway: Generate = async ({ model }) => {
    throw new Error(`dead: ${model}`);
  };

  await assert.rejects(
    () => generateForStep({ step: "plan", prompt: "plan it", generate: mockGateway }),
    (error: unknown) => {
      assert.ok(error instanceof RouterError);
      assert.equal(error.step, "plan");
      assert.deepEqual(
        error.attempts.map((attempt) => attempt.model),
        route.models,
      );
      assert.deepEqual(
        error.attempts.map((attempt) => attempt.outcome),
        route.models.map(() => "error"),
      );
      assert.match(error.message, /every model on the plan route failed/);
      return true;
    },
  );
});

test("the live path refuses to run without a gateway credential", async () => {
  const saved = gatewayEnv();
  delete process.env.AI_GATEWAY_API_KEY;
  delete process.env.VERCEL_OIDC_TOKEN;

  try {
    await assert.rejects(() => generateForStep({ step: "deliver", prompt: "ship it" }), MissingGatewayKeyError);
  } finally {
    restoreGatewayEnv(saved);
  }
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

test("a step with no verified candidate keeps the working default", () => {
  const routes = withStep("test", { models: ["anthropic/claude-sonnet-4.5"], timeoutMs: 1000 });

  assert.equal(
    safeModelForStep("test", routes, ["openai/gpt-5.1-codex"], "openai/gpt-5.1-codex"),
    "openai/gpt-5.1-codex",
  );
});

test("the unproven ids are exactly the configured ids outside verifiedModels", () => {
  const configured = new Set<string>([
    ...LOOP_STEPS.flatMap((step) => routesFile.steps[step].models),
    ...routesFile.fallback.models,
  ]);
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
});

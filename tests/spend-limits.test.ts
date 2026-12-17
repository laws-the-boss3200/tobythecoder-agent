import assert from "node:assert/strict";
import { test } from "node:test";

import routesFile from "../agent/lib/model-routes.json" with { type: "json" };
import {
  CHAT_MAX_OUTPUT_TOKENS,
  CHEAP_MODEL,
  FREE_DAILY_MESSAGES,
  HISTORY_MAX_INPUT_TOKENS,
  HISTORY_MAX_MESSAGES,
  PROBE_MAX_OUTPUT_TOKENS,
  TURN_MAX_LOOP_STEPS,
  TURN_MAX_MODEL_CALLS,
  WORK_MAX_OUTPUT_TOKENS,
  TurnModelCallLimitError,
  applyCallLimits,
  beginTurnModelCall,
  cheapModelFor,
  cheapModelIsVerified,
  estimateTokens,
  loopStepsTaken,
  maxOutputTokensForModel,
  maxOutputTokensForStep,
  resetTurnBudget,
  takeLoopStep,
  trimHistory,
  turnLimitMessage,
  type ModelMessageLike,
} from "../agent/lib/spend-limits.ts";
import { guardedProvider, installGuardedGateway } from "../agent/lib/guarded-gateway.ts";
import { dailyMessageLimitForPlan, PRICING_PLANS } from "../lib/pricing.ts";

/** A fake gateway call: it records exactly what a real gateway would receive. */
function fakeGateway() {
  const calls: { maxOutputTokens: number | undefined; prompt: unknown }[] = [];

  const generate = (options: { prompt?: unknown; maxOutputTokens?: number }) => {
    calls.push({ maxOutputTokens: options.maxOutputTokens, prompt: options.prompt });
    return Promise.resolve({ text: "ready" });
  };

  return { calls, generate };
}

const history = (count: number, chars: number): ModelMessageLike[] => [
  { role: "system", content: "You are Toby." },
  ...Array.from({ length: count }, (_, index) => ({
    role: index % 2 === 0 ? "user" : "assistant",
    content: `message ${index} ${"x".repeat(chars)}`,
  })),
];

test("the output cap reaches every call, 2000 for chat and 4000 for work", async () => {
  const gateway = fakeGateway();

  const build = applyCallLimits({ prompt: [{ role: "user", content: "hi" }] }, "build");
  await gateway.generate(build);
  const chat = applyCallLimits({ prompt: [{ role: "user", content: "hi" }] }, null);
  await gateway.generate(chat);
  const probe = applyCallLimits({ prompt: "Reply ready." }, null, PROBE_MAX_OUTPUT_TOKENS);
  await gateway.generate(probe);

  assert.equal(maxOutputTokensForStep(null), CHAT_MAX_OUTPUT_TOKENS);
  assert.equal(maxOutputTokensForStep("understand"), CHAT_MAX_OUTPUT_TOKENS);
  assert.equal(maxOutputTokensForStep("deliver"), CHAT_MAX_OUTPUT_TOKENS);
  assert.equal(maxOutputTokensForStep("build"), WORK_MAX_OUTPUT_TOKENS);
  assert.equal(maxOutputTokensForStep("test"), WORK_MAX_OUTPUT_TOKENS);
  assert.equal(maxOutputTokensForStep("fix"), WORK_MAX_OUTPUT_TOKENS);

  assert.deepEqual(
    gateway.calls.map((call) => call.maxOutputTokens),
    [4000, 2000, PROBE_MAX_OUTPUT_TOKENS],
    "a call can never run without its cap",
  );
});

test("a call with no options of its own still gets a cap", () => {
  for (const step of [null, "understand", "plan", "build", "run", "test", "fix", "deliver"]) {
    const prepared = applyCallLimits({}, step);
    assert.equal(typeof prepared.maxOutputTokens, "number");
    assert.ok(prepared.maxOutputTokens > 0);
  }
});

test("history is trimmed to the last messages and the input budget, and keeps the system prompt", () => {
  const long = history(30, 4000);
  const trimmed = trimHistory(long);

  assert.equal(trimmed.messages[0]?.role, "system", "the system prompt is never dropped");
  assert.equal(trimmed.messages[0]?.content, "You are Toby.");
  assert.ok(trimmed.messages.length <= HISTORY_MAX_MESSAGES + 1);
  assert.ok(trimmed.estimatedTokens <= HISTORY_MAX_INPUT_TOKENS);
  assert.ok(trimmed.dropped > 0);

  // The newest message survives; the oldest are the ones that go.
  assert.ok(
    trimmed.messages.some((message) => String(message.content).startsWith("message 29")),
    "the newest message must stay",
  );
  assert.ok(
    !trimmed.messages.some((message) => String(message.content).startsWith("message 0 ")),
    "the oldest message must be dropped first",
  );
});

test("ten messages over the token budget are cut further, oldest first", () => {
  const wide = history(10, 8000);
  assert.ok(
    estimateTokens(JSON.stringify(wide)) > HISTORY_MAX_INPUT_TOKENS,
    "this conversation must start over the budget",
  );

  const trimmed = trimHistory(wide);
  assert.ok(trimmed.estimatedTokens <= HISTORY_MAX_INPUT_TOKENS);
  assert.ok(trimmed.messages.length < HISTORY_MAX_MESSAGES + 1);
  assert.equal(trimmed.messages[0]?.role, "system");
});

test("a tool result whose call was cut is dropped", () => {
  const messages: ModelMessageLike[] = [
    { role: "system", content: "You are Toby." },
    { role: "user", content: "old ".repeat(10000) },
    { role: "assistant", content: [{ type: "tool-call", toolName: "read" }] },
    { role: "tool", content: [{ type: "tool-result", toolName: "read" }] },
  ];

  const trimmed = trimHistory(messages, { maxInputTokens: 200 });
  assert.equal(trimmed.messages[0]?.role, "system");
  assert.notEqual(trimmed.messages[1]?.role, "tool", "a result with no call before it is invalid");
});

test("a turn stops at the model-call cap and the error says so", () => {
  const turnId = "turn-calls";
  resetTurnBudget(turnId);

  for (let call = 1; call <= TURN_MAX_MODEL_CALLS; call += 1) {
    assert.equal(beginTurnModelCall(turnId), call);
  }

  assert.throws(
    () => beginTurnModelCall(turnId),
    (error: unknown) =>
      error instanceof TurnModelCallLimitError &&
      error.message === turnLimitMessage("calls") &&
      error.message.includes(`${TURN_MAX_MODEL_CALLS} model calls`),
  );
});

test("one turn allows the full loop with eight fix loops and refuses the next step", () => {
  const turnId = "turn-steps";
  resetTurnBudget(turnId);

  for (let step = 1; step <= TURN_MAX_LOOP_STEPS; step += 1) {
    const take = takeLoopStep(turnId);
    assert.equal(take.allowed, true);
    assert.equal(take.count, step);
  }

  const refused = takeLoopStep(turnId);
  assert.equal(refused.allowed, false);
  assert.equal(refused.limit, TURN_MAX_LOOP_STEPS);
  assert.ok(turnLimitMessage("steps").includes(`${TURN_MAX_LOOP_STEPS} loop steps`));
  assert.equal(loopStepsTaken(turnId), TURN_MAX_LOOP_STEPS);

  // A different turn starts with a full budget.
  assert.equal(takeLoopStep("another-turn").allowed, true);
});

test("chat, understand and run choose the cheap model; the work steps keep their route", () => {
  assert.equal(cheapModelFor(null), CHEAP_MODEL, "a chat answer must run on the cheap model");
  assert.equal(cheapModelFor("understand"), CHEAP_MODEL);
  assert.equal(cheapModelFor("run"), CHEAP_MODEL);

  for (const step of ["plan", "build", "test", "fix", "deliver"]) {
    assert.equal(cheapModelFor(step), undefined, `${step} keeps the model its route names`);
  }

  assert.equal(cheapModelIsVerified(), true, "the cheap model must be proven on the gateway");
  assert.ok(
    routesFile.verifiedModels.includes(CHEAP_MODEL),
    "only a verified id may run a turn",
  );
});

/** A fake AI Gateway: it records the call options the guarded provider produced. */
function fakeGatewayProvider() {
  const calls: { modelId: string; maxOutputTokens?: number; prompt: ModelMessageLike[] }[] = [];

  const base = {
    languageModel(id: string) {
      return {
        modelId: id,
        provider: "gateway",
        specificationVersion: "v4",
        supportedUrls: {},
        async doGenerate(options: {
          prompt: ModelMessageLike[];
          maxOutputTokens?: number;
        }) {
          calls.push({ maxOutputTokens: options.maxOutputTokens, modelId: id, prompt: options.prompt });
          return {
            content: [{ text: "ready", type: "text" }],
            finishReason: "stop",
            usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
            warnings: [],
          };
        },
        async doStream(options: {
          prompt: ModelMessageLike[];
          maxOutputTokens?: number;
        }) {
          calls.push({ maxOutputTokens: options.maxOutputTokens, modelId: id, prompt: options.prompt });
          return {
            stream: new ReadableStream({
              start(controller) {
                controller.close();
              },
            }),
          };
        },
      };
    },
  };

  return { calls, provider: guardedProvider(base) };
}

/** A model object as the AI SDK hands it to a provider call. */
type ModelForStream = {
  doStream(options: { prompt: ModelMessageLike[]; maxOutputTokens?: number }): Promise<unknown>;
  doGenerate(options: { prompt: ModelMessageLike[]; maxOutputTokens?: number }): Promise<unknown>;
};

test("the chat turn call reaches the gateway with maxOutputTokens, not just the probe", async () => {
  const gateway = fakeGatewayProvider();

  // The chat answer: the dynamic model returns CHEAP_MODEL, eve resolves it
  // through the guarded provider, and no caller sets a cap.
  const chat = gateway.provider.languageModel(CHEAP_MODEL) as unknown as ModelForStream;
  await chat.doStream({ prompt: history(30, 4000) });

  const seen = gateway.calls[0];
  assert.ok(seen !== undefined, "the gateway must see the chat call");
  assert.equal(seen.modelId, CHEAP_MODEL);
  assert.equal(seen.maxOutputTokens, CHAT_MAX_OUTPUT_TOKENS, "the chat answer goes out capped");
  assert.equal(seen.prompt[0]?.role, "system", "the system prompt is never dropped");
  assert.equal(
    seen.prompt.filter((message) => message.role !== "system").length,
    HISTORY_MAX_MESSAGES,
    "the prompt the gateway sees is the trimmed history",
  );
  assert.ok(
    estimateTokens(JSON.stringify(seen.prompt)) <= HISTORY_MAX_INPUT_TOKENS,
    "the trimmed prompt fits the input budget",
  );

  // A work step on the pattern id keeps the larger cap.
  const work = gateway.provider.languageModel("openai/gpt-5.1-codex") as unknown as ModelForStream;
  await work.doGenerate({ prompt: [{ role: "user", content: "fix it" }] });
  assert.equal(gateway.calls[1]?.maxOutputTokens, WORK_MAX_OUTPUT_TOKENS);
});

test("the cap follows the model a step routes to", () => {
  assert.equal(maxOutputTokensForModel(CHEAP_MODEL), CHAT_MAX_OUTPUT_TOKENS);
  assert.equal(maxOutputTokensForModel("openai/gpt-5.1-thinking"), CHAT_MAX_OUTPUT_TOKENS);
  assert.equal(maxOutputTokensForModel("openai/gpt-5.1-codex"), WORK_MAX_OUTPUT_TOKENS);
  assert.equal(maxOutputTokensForModel("someone/unknown-model"), CHAT_MAX_OUTPUT_TOKENS);
});

test("installing the guarded gateway takes over the AI SDK default once", () => {
  const globals = globalThis as { AI_SDK_DEFAULT_PROVIDER?: unknown };
  const previous = globals.AI_SDK_DEFAULT_PROVIDER;
  const previousKey = process.env.AI_GATEWAY_API_KEY;
  const previousVercel = process.env.VERCEL;

  try {
    globals.AI_SDK_DEFAULT_PROVIDER = undefined;
    delete process.env.AI_GATEWAY_API_KEY;
    delete process.env.VERCEL;
    assert.equal(installGuardedGateway(), false, "no key, no guard: eve dev keeps its own broker");

    // Vercel Functions authenticate the gateway with the request OIDC token,
    // not an env variable, so the guard must install there too.
    process.env.VERCEL = "1";
    assert.equal(installGuardedGateway(), true, "Vercel runtime installs the guard");
    globals.AI_SDK_DEFAULT_PROVIDER = undefined;
    delete process.env.VERCEL;

    process.env.AI_GATEWAY_API_KEY = "test-key";
    assert.equal(installGuardedGateway(), true);
    assert.equal(typeof (globals.AI_SDK_DEFAULT_PROVIDER as { languageModel?: unknown }).languageModel, "function");
    assert.equal(installGuardedGateway(), false, "a second call leaves the installed provider alone");
  } finally {
    globals.AI_SDK_DEFAULT_PROVIDER = previous;
    if (previousKey === undefined) delete process.env.AI_GATEWAY_API_KEY;
    else process.env.AI_GATEWAY_API_KEY = previousKey;
    if (previousVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previousVercel;
  }
});

test("the daily cap is 10 for free and a number on every paid tier", () => {
  assert.equal(FREE_DAILY_MESSAGES, 10);
  assert.equal(dailyMessageLimitForPlan(undefined), undefined, "free accounts use the free limit");
  assert.equal(dailyMessageLimitForPlan("nope"), undefined);

  for (const plan of PRICING_PLANS) {
    assert.equal(typeof plan.dailyMessages, "number");
    assert.ok(plan.dailyMessages > FREE_DAILY_MESSAGES);
    assert.equal(dailyMessageLimitForPlan(plan.name), plan.dailyMessages);
    assert.equal(dailyMessageLimitForPlan(plan.name.toLowerCase()), plan.dailyMessages);
  }
});

test("two sessions with the same turn id do not share a budget", () => {
  resetTurnBudget();

  for (let call = 1; call <= TURN_MAX_MODEL_CALLS; call += 1) {
    assert.equal(beginTurnModelCall("turn_0", "session-a"), call);
  }
  assert.equal(beginTurnModelCall("turn_0", "session-b"), 1, "a new session with turn_0 starts at call one");

  for (let step = 1; step <= TURN_MAX_LOOP_STEPS; step += 1) {
    assert.equal(takeLoopStep("turn_0", "session-a").allowed, true);
  }
  assert.equal(takeLoopStep("turn_0", "session-a").allowed, false);
  assert.equal(loopStepsTaken("turn_0", "session-b"), 0);
  assert.equal(takeLoopStep("turn_0", "session-b").allowed, true);

  resetTurnBudget();
});

test("work-step models stay on the gateway even when a router key is set", async () => {
  const previous = process.env.REQUESTY_API_KEY;
  process.env.REQUESTY_API_KEY = "router-key";
  try {
    const gateway = fakeGatewayProvider();
    const work = gateway.provider.languageModel("openai/gpt-5.1-codex") as unknown as ModelForStream;
    await work.doGenerate({ prompt: [{ role: "user", content: "fix it" }] });
    assert.equal(gateway.calls.length, 1);
    assert.equal(gateway.calls[0]?.modelId, "openai/gpt-5.1-codex");
    assert.equal(gateway.calls[0]?.maxOutputTokens, WORK_MAX_OUTPUT_TOKENS);
  } finally {
    if (previous === undefined) delete process.env.REQUESTY_API_KEY;
    else process.env.REQUESTY_API_KEY = previous;
  }
});

test("a rate-limited work model falls back to the cheap gateway model", async () => {
  const seen: { modelId: string; maxOutputTokens?: number }[] = [];
  const provider = {
    languageModel(id: string) {
      if (id === "openai/gpt-5.1-codex") {
        return {
          modelId: id,
          provider: "gateway",
          specificationVersion: "v4",
          supportedUrls: {},
          doGenerate: async () => {
            throw Object.assign(new Error("Rate limit exceeded for openai/gpt-5.1-codex"), {
              name: "GatewayRateLimitError",
              statusCode: 429,
            });
          },
          doStream: async () => {
            throw Object.assign(new Error("Rate limit exceeded for openai/gpt-5.1-codex"), {
              name: "GatewayRateLimitError",
              statusCode: 429,
            });
          },
        };
      }
      return {
        modelId: id,
        provider: "gateway",
        specificationVersion: "v4",
        supportedUrls: {},
        doGenerate: async (options: { maxOutputTokens?: number }) => {
          seen.push({ modelId: id, maxOutputTokens: options.maxOutputTokens });
          return { content: [{ type: "text", text: "ready" }], finishReason: "stop", usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 }, warnings: [] };
        },
        doStream: async (options: { maxOutputTokens?: number }) => {
          seen.push({ modelId: id, maxOutputTokens: options.maxOutputTokens });
          return { stream: new ReadableStream({ start(controller) { controller.close(); } }) };
        },
      };
    },
  };
  const guarded = guardedProvider(provider);
  const model = guarded.languageModel("openai/gpt-5.1-codex") as unknown as ModelForStream;
  const result = await model.doStream({ prompt: [{ role: "user", content: "write it" }] });

  assert.ok(result !== undefined);
  assert.equal(seen[0]?.modelId, CHEAP_MODEL);
  assert.equal(seen[0]?.maxOutputTokens, WORK_MAX_OUTPUT_TOKENS);
});

test("a rate-limited cheap fallback moves on to the thinking model", async () => {
  const seen: { modelId: string; maxOutputTokens?: number }[] = [];
  const rateLimited = () => {
    throw Object.assign(new Error("Rate limit reached"), { name: "GatewayRateLimitError", statusCode: 429 });
  };
  const provider = {
    languageModel(id: string) {
      const modelId = id;
      return {
        modelId,
        provider: "gateway",
        specificationVersion: "v4",
        supportedUrls: {},
        doGenerate: async (options: { maxOutputTokens?: number }) => {
          if (modelId !== "openai/gpt-5.1-thinking") rateLimited();
          seen.push({ modelId, maxOutputTokens: options.maxOutputTokens });
          return { content: [{ type: "text", text: "ready" }], finishReason: "stop", usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 }, warnings: [] };
        },
        doStream: async (options: { maxOutputTokens?: number }) => {
          if (modelId !== "openai/gpt-5.1-thinking") rateLimited();
          seen.push({ modelId, maxOutputTokens: options.maxOutputTokens });
          return { stream: new ReadableStream({ start(controller) { controller.close(); } }) };
        },
      };
    },
  };
  const guarded = guardedProvider(provider);
  const model = guarded.languageModel("openai/gpt-5.1-codex") as unknown as ModelForStream;
  const result = await model.doStream({ prompt: [{ role: "user", content: "write it" }] });

  assert.ok(result !== undefined);
  assert.equal(seen.length, 1);
  assert.equal(seen[0]?.modelId, "openai/gpt-5.1-thinking");
  assert.equal(seen[0]?.maxOutputTokens, WORK_MAX_OUTPUT_TOKENS);
});

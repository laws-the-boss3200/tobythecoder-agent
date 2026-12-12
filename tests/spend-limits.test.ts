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
  maxOutputTokensForStep,
  resetTurnBudget,
  takeLoopStep,
  trimHistory,
  turnLimitMessage,
  type ModelMessageLike,
} from "../agent/lib/spend-limits.ts";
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

test("a turn stops at 12 model calls and the error says so", () => {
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
      /12 model calls/.test(error.message),
  );
});

test("one turn allows the seven loop steps and refuses the eighth", () => {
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
  assert.match(turnLimitMessage("steps"), /7 loop steps/);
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

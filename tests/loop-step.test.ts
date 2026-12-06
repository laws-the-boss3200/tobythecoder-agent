import assert from "node:assert/strict";
import { test } from "node:test";

import { LOOP_STEPS } from "../agent/lib/model-router.ts";
import { FIRST_STEP, LOOP_STEP_TOOL, stepFromCall } from "../agent/lib/loop-step.ts";

test("names the tool the model selector reads", () => {
  assert.equal(LOOP_STEP_TOOL, "loop_step");
  assert.equal(FIRST_STEP, "understand");
});

test("a completed declaration is the turn's step", () => {
  for (const step of LOOP_STEPS) {
    assert.equal(stepFromCall({ state: "completed", output: { step } }), step);
  }
});

test("no declaration yet leaves the turn on the first step", () => {
  assert.equal(stepFromCall(undefined), FIRST_STEP);
});

test("a call that is still running does not route the turn", () => {
  assert.equal(stepFromCall({ state: "running", output: { step: "build" } }), FIRST_STEP);
});

test("a failed declaration does not route the turn", () => {
  assert.equal(stepFromCall({ state: "failed", output: { step: "build" } }), FIRST_STEP);
});

test("output that is not a loop step leaves the turn on the first step", () => {
  assert.equal(stepFromCall({ state: "completed" }), FIRST_STEP);
  assert.equal(stepFromCall({ state: "completed", output: {} }), FIRST_STEP);
  assert.equal(stepFromCall({ state: "completed", output: { step: "ship" } }), FIRST_STEP);
  assert.equal(stepFromCall({ state: "completed", output: { step: 3 } }), FIRST_STEP);
});

import assert from "node:assert/strict";
import { test } from "node:test";

import { LOOP_STEPS } from "../agent/lib/model-router.ts";
import {
  FIRST_STEP,
  LOOP_STEP_TOOL,
  checkLoopStep,
  isRefusedLoopStep,
  loopGateFromMessages,
  stepFromCall,
} from "../agent/lib/loop-step.ts";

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

test("a refused declaration changes nothing and is not counted as a step", () => {
  const refused = { step: "run", refused: true };
  assert.equal(stepFromCall({ state: "completed", output: refused }), FIRST_STEP);
  assert.equal(isRefusedLoopStep({ output: refused }), true);
  assert.equal(isRefusedLoopStep({ output: { step: "build" } }), false);
});

function stepCall(id: string, step: string) {
  return {
    role: "assistant",
    content: [{ type: "tool-call", toolCallId: id, toolName: LOOP_STEP_TOOL, input: { step } }],
  };
}

function stepResult(id: string, output: unknown) {
  return {
    role: "tool",
    content: [{ type: "tool-result", toolCallId: id, toolName: LOOP_STEP_TOOL, output: { type: "json", value: output } }],
  };
}

function workCall(id: string, toolName: string) {
  return {
    role: "assistant",
    content: [{ type: "tool-call", toolCallId: id, toolName, input: {} }],
  };
}

test("the gate reads the accepted step and the work done since it", () => {
  const messages: unknown[] = [
    stepCall("l1", "understand"),
    stepResult("l1", { step: "understand", model: "openai/gpt-5-mini" }),
    stepCall("l2", "plan"),
    stepResult("l2", { step: "plan", model: "openai/gpt-5.1-thinking" }),
    stepCall("l3", "build"),
    stepResult("l3", { step: "build", model: "openai/gpt-5.1-codex" }),
    stepCall("l4", "run"),
    stepResult("l4", { step: "run", refused: true, message: "Refused" }),
    workCall("w1", "write_file"),
  ];
  const gate = loopGateFromMessages(messages);
  assert.equal(gate.activeStep, "build");
  assert.deepEqual([...gate.workSinceStep], ["write_file"]);
});

test("moving forward follows the loop order", () => {
  assert.deepEqual(checkLoopStep("understand", { activeStep: null, workSinceStep: new Set() }), { ok: true });
  assert.equal(checkLoopStep("plan", { activeStep: null, workSinceStep: new Set() }).ok, false);
  assert.equal(checkLoopStep("test", { activeStep: "build", workSinceStep: new Set(["write_file"]) }).ok, false);
  assert.equal(checkLoopStep("plan", { activeStep: "build", workSinceStep: new Set(["write_file"]) }).ok, false);
  assert.equal(checkLoopStep("build", { activeStep: "build", workSinceStep: new Set(["write_file"]) }).ok, false);
  assert.equal(checkLoopStep("run", { activeStep: "deliver", workSinceStep: new Set(["bash"]) }).ok, false);
  assert.deepEqual(checkLoopStep("plan", { activeStep: "understand", workSinceStep: new Set() }), { ok: true });
  assert.deepEqual(checkLoopStep("build", { activeStep: "plan", workSinceStep: new Set() }), { ok: true });
});

test("build, run, test and fix need real work before the step can move", () => {
  const noWork = { activeStep: "build" as const, workSinceStep: new Set<string>() };
  const refused = checkLoopStep("run", noWork);
  assert.equal(refused.ok, false);
  if (!refused.ok) assert.match(refused.message, /write_file/);

  for (const [active, next] of [["run", "test"], ["test", "fix"], ["test", "deliver"], ["fix", "test"]] as const) {
    const gate = { activeStep: active, workSinceStep: new Set(["read_file"]) };
    assert.equal(checkLoopStep(next, gate).ok, false, `${active} cannot leave on a read only`);
  }
  assert.deepEqual(checkLoopStep("run", { activeStep: "build", workSinceStep: new Set(["write_file"]) }), { ok: true });
  assert.deepEqual(checkLoopStep("test", { activeStep: "run", workSinceStep: new Set(["bash"]) }), { ok: true });
  assert.deepEqual(checkLoopStep("fix", { activeStep: "test", workSinceStep: new Set(["bash"]) }), { ok: true });
  assert.deepEqual(checkLoopStep("test", { activeStep: "fix", workSinceStep: new Set(["edit_file"]) }), { ok: true });
});

test("deliver needs passing test totals from the active step, and reads them from bash output", () => {
  const missing = checkLoopStep("deliver", { activeStep: "test", workSinceStep: new Set(["bash"]) });
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.match(missing.message, /node --test/);

  const failing = checkLoopStep("deliver", { activeStep: "test", workSinceStep: new Set(["bash"]), testPassed: 1, testFailed: 2 });
  assert.equal(failing.ok, false);
  if (!failing.ok) assert.match(failing.message, /2 failed/);

  assert.deepEqual(checkLoopStep("deliver", { activeStep: "test", workSinceStep: new Set(["bash"]), testPassed: 2, testFailed: 0 }), { ok: true });
  assert.equal(checkLoopStep("deliver", { activeStep: "fix", workSinceStep: new Set(["edit_file"]) }).ok, false, "fix must rerun the tests before delivering");

  const messages: unknown[] = [
    stepCall("l1", "test"),
    stepResult("l1", { step: "test" }),
    workCall("b1", "bash"),
    {
      role: "tool",
      content: [{
        type: "tool-result",
        toolCallId: "b1",
        toolName: "bash",
        output: { type: "json", value: { stdout: "v26.13.1\nℹ tests 2\nℹ pass 2\nℹ fail 0\n", stderr: "", exitCode: 0 } },
      }],
    },
  ];
  const gate = loopGateFromMessages(messages);
  assert.equal(gate.testPassed, 2);
  assert.equal(gate.testFailed, 0);
  assert.deepEqual(checkLoopStep("deliver", gate), { ok: true });
});

test("a turn allows eight fix loops and refuses the ninth", () => {
  const messages: unknown[] = [
    stepCall("l1", "understand"),
    stepResult("l1", { step: "understand" }),
    stepCall("l2", "plan"),
    stepResult("l2", { step: "plan" }),
    stepCall("l3", "build"),
    stepResult("l3", { step: "build" }),
    stepCall("l4", "run"),
    stepResult("l4", { step: "run" }),
    stepCall("l5", "test"),
    stepResult("l5", { step: "test" }),
  ];
  messages.push(workCall("w0", "bash"));
  let id = 0;
  for (let loop = 1; loop <= 8; loop += 1) {
    assert.equal(checkLoopStep("fix", loopGateFromMessages(messages)).ok, true, `fix loop ${loop} is allowed`);
    messages.push(stepCall(`f${loop}`, "fix"), stepResult(`f${loop}`, { step: "fix" }), workCall(`w${(id += 1)}`, "edit_file"));
    assert.equal(checkLoopStep("test", loopGateFromMessages(messages)).ok, true, `retest after fix ${loop} is allowed`);
    messages.push(stepCall(`t${loop}`, "test"), stepResult(`t${loop}`, { step: "test" }), workCall(`w${(id += 1)}`, "bash"));
  }
  messages.push({
    role: "tool",
    content: [{
      type: "tool-result",
      toolCallId: `w${id}`,
      toolName: "bash",
      output: { type: "json", value: { stdout: "ℹ tests 1\nℹ pass 1\nℹ fail 0\n", stderr: "", exitCode: 0 } },
    }],
  });
  const gate = loopGateFromMessages(messages);
  assert.equal(gate.fixLoops, 8);
  assert.equal(gate.activeStep, "test");
  const refused = checkLoopStep("fix", gate);
  assert.equal(refused.ok, false);
  if (!refused.ok) assert.match(refused.message, /8 fix loops/);
  assert.equal(checkLoopStep("deliver", gate).ok, true, "deliver is still allowed after eight fix loops");
});

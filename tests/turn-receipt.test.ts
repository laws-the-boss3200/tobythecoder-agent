import assert from "node:assert/strict";
import { test } from "node:test";

import { countTests, draftReceipt, flattenCallOutput } from "../lib/turn-receipt.ts";

const nodeTestOutput = [
  "✔ add works (1.458565ms)",
  "✔ subtract works (0.242629ms)",
  "ℹ tests 2",
  "ℹ suites 0",
  "ℹ pass 2",
  "ℹ fail 0",
  "ℹ cancelled 0",
  "ℹ skipped 0",
  "ℹ todo 0",
  "ℹ duration_ms 13.922956",
].join("\n");

test("node test totals are read from the real output", () => {
  assert.deepEqual(countTests(nodeTestOutput), { failed: 0, passed: 2 });
});

test("a passing bash test run verifies the receipt even when the label is Bash", () => {
  const draft = draftReceipt({
    calls: [
      { label: "Write app.mjs", name: "write_file", output: '{"existed":false}', state: "completed" },
      { label: "Bash", name: "bash", output: nodeTestOutput, state: "completed" },
    ],
    prompt: "Build a tiny calculator app and run the tests.",
    turnFailed: false,
  });

  assert.equal(draft.verified, true);
  assert.equal(draft.passed, 2);
  assert.equal(draft.failed, 0);
  assert.match(draft.summary, /Verified · The tests passed: 2 passed, 0 failed\./);
});

test("a bash result object keeps real newlines so node test totals are counted", () => {
  const wrapped = { type: "json", value: { exitCode: 0, stderr: "", stdout: `v26.13.1\n11.20.0\n${nodeTestOutput}` } };
  const flat = flattenCallOutput(wrapped) ?? "";
  assert.ok(flat.includes("\nℹ pass 2\n"));

  const draft = draftReceipt({
    calls: [
      { label: "Write test.mjs", name: "write_file", output: flattenCallOutput({ existed: false }), state: "completed" },
      { label: "Bash", name: "bash", output: flat, state: "completed" },
    ],
    prompt: "Build a tiny calculator app and run the tests.",
    turnFailed: false,
  });
  assert.equal(draft.verified, true);
  assert.equal(draft.passed, 2);
  assert.equal(draft.failed, 0);
});

test("a failing test total is never verified and reports the fail count", () => {
  const draft = draftReceipt({
    calls: [
      { label: "Bash", name: "bash", output: "ℹ pass 1\nℹ fail 1", state: "completed" },
    ],
    prompt: "Fix the failing tests.",
    turnFailed: false,
  });

  assert.equal(draft.verified, false);
  assert.equal(draft.passed, 1);
  assert.equal(draft.failed, 1);
  assert.match(draft.summary, /1 passed, 1 failed/);
});

test("output with no test totals is not verified", () => {
  const draft = draftReceipt({
    calls: [{ label: "Bash", name: "bash", output: "v26.13.1", state: "completed" }],
    prompt: "Check the Node version.",
    turnFailed: false,
  });

  assert.equal(draft.verified, false);
  assert.match(draft.summary, /No test run was recorded/);
});

import assert from "node:assert/strict";
import { test } from "node:test";

import {
  classifyTask,
  estimateFor,
  explainTiming,
  formatDifference,
  formatSeconds,
  measureSteps,
  median,
} from "../lib/build-timing.ts";

test("splits repo work from a new build the same way the receipt does", () => {
  assert.equal(classifyTask("fix the bug in my repo"), "repo");
  assert.equal(classifyTask("build me a landing page"), "build");
});

test("median ignores a single slow run and returns null with no data", () => {
  assert.equal(median([]), null);
  assert.equal(median([90, 100, 110, 5000]), 105);
  assert.equal(median([61, 89]), 75);
});

test("an estimate needs finished builds of that type", () => {
  assert.deepEqual(estimateFor("build", []), { estimateSeconds: null, sampleSize: 0 });

  const samples = [
    { actualSeconds: 300, taskType: "build" as const },
    { actualSeconds: 420, taskType: "build" as const },
    { actualSeconds: 60, taskType: "repo" as const },
  ];
  assert.deepEqual(estimateFor("build", samples), { estimateSeconds: 360, sampleSize: 2 });
  assert.deepEqual(estimateFor("repo", samples), { estimateSeconds: 60, sampleSize: 1 });
});

test("step measurement counts failures, a repeated step as a retry, and the slowest step", () => {
  const steps = [
    {
      endedAt: "2026-01-01T00:01:00.000Z",
      label: "pnpm test",
      name: "bash",
      startedAt: "2026-01-01T00:00:30.000Z",
      state: "completed",
    },
    {
      endedAt: "2026-01-01T00:00:10.000Z",
      label: "pnpm build",
      name: "bash",
      startedAt: "2026-01-01T00:00:00.000Z",
      state: "failed",
      error: "exit 1",
    },
    {
      endedAt: "2026-01-01T00:00:20.000Z",
      label: "pnpm build",
      name: "bash",
      startedAt: "2026-01-01T00:00:12.000Z",
      state: "completed",
    },
  ];

  const measured = measureSteps(steps);
  assert.equal(measured.total, 3);
  assert.equal(measured.failed, 1);
  // One failed run of a step that also ran again is one retry.
  assert.equal(measured.retried, 1);
  assert.deepEqual(measured.longest, { label: "pnpm test", seconds: 30 });
});

test("explains a miss only with measured facts, and says so when the record is empty", () => {
  const measured = measureSteps([
    {
      endedAt: "2026-01-01T00:01:00.000Z",
      label: "pnpm test",
      name: "bash",
      startedAt: "2026-01-01T00:00:00.000Z",
      state: "failed",
      error: "exit 1",
    },
  ]);

  const empty = explainTiming({
    actualSeconds: 60,
    estimateSeconds: null,
    measurement: measured,
    recentActuals: [],
    taskType: "build",
  });
  assert.match(empty, /No estimate was on file/);
  assert.match(empty, /It took 1m\./);
  assert.match(empty, /1 step ran, 1 failed/);

  const over = explainTiming({
    actualSeconds: 420,
    estimateSeconds: 300,
    measurement: measured,
    recentActuals: [300, 360],
    taskType: "build",
  });
  assert.match(over, /2m over the estimate of 5m/);
  assert.match(over, /1 failed step added time/);
  assert.match(over, /slowest step was "pnpm test" at 1m/);
  assert.match(over, /median of 5m 30s/);

  const clean = measureSteps([
    {
      endedAt: "2026-01-01T00:00:40.000Z",
      label: "pnpm test",
      name: "bash",
      startedAt: "2026-01-01T00:00:00.000Z",
      state: "completed",
    },
  ]);
  const under = explainTiming({
    actualSeconds: 40,
    estimateSeconds: 100,
    measurement: clean,
    recentActuals: [100],
    taskType: "build",
  });
  assert.match(under, /1m under the estimate of 1m 40s/);
  assert.match(under, /No step failed, so nothing was spent on retries/);
});

test("formats durations and the signed difference", () => {
  assert.equal(formatSeconds(0), "0s");
  assert.equal(formatSeconds(60), "1m");
  assert.equal(formatSeconds(125), "2m 5s");
  assert.equal(formatSeconds(null), "—");
  assert.equal(formatDifference(-42), "−42s");
  assert.equal(formatDifference(90), "+1m 30s");
  assert.equal(formatDifference(0), "0s");
});

/**
 * Turns one finished eve turn into the payload of a proof receipt.
 *
 * This module is deliberately free of React, database and eve imports so both the
 * browser (when a turn ends) and a plain Node check can call it with the same
 * facts. Every number it returns comes from what the run actually recorded: the
 * test counts are parsed out of the test commands' own output, and nothing is
 * inferred from the model's description of its work.
 */

export type TurnCall = {
  readonly endedAt?: string;
  /** The error text a failed call reported, if any. */
  readonly error?: string;
  readonly label: string;
  readonly name: string;
  /** The call's output, already flattened to text by the caller. */
  readonly output?: string;
  readonly startedAt?: string;
  readonly state?: string;
};

export type TurnFacts = {
  readonly calls: readonly TurnCall[];
  /** True when the turn did not finish cleanly (failed, cancelled or interrupted). */
  readonly turnFailed: boolean;
  readonly prompt: string;
};

export type ReceiptDraft = {
  readonly durationSeconds: number;
  readonly events: readonly { readonly message: string; readonly type: string }[];
  readonly failed: number;
  readonly mode: "build" | "repo";
  readonly passed: number;
  readonly prompt: string;
  readonly summary: string;
  readonly verified: boolean;
};

const MAX_EVENTS = 200;
const MAX_MESSAGE = 500;
const REPO_PROMPT = /\b(repo|repository|github|pull request|branch|refactor|bug|regression)\b/i;
const REPO_CALL = /\b(git|github|repo|repository)\b/i;
// Test runners worth counting: their output carries the pass/fail totals.
const TEST_CALL =
  /\b(test|tests|testing|vitest|jest|mocha|playwright|pytest|rspec|phpunit|junit|spec)\b/i;

function clip(value: string, max: number): string {
  const text = value.replace(/\s+/g, " ").trim();
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

function eventType(name: string): string {
  return clip(name, 40) || "step";
}

function countMatches(text: string, pattern: RegExp): number {
  let total = 0;
  for (const match of text.matchAll(pattern)) {
    const value = Number.parseInt(match[1] ?? "", 10);
    if (Number.isFinite(value)) total += value;
  }
  return total;
}

/**
 * Pass and fail totals a test command reported in its own output.
 *
 * Totals are read line by line so a runner's file or suite counts are not added to
 * its test counts: vitest prints "Test Files 3 passed" above "Tests 12 passed", and
 * only the second line is a test total.
 */
export function countTests(output: string): { readonly failed: number; readonly passed: number } {
  let passed = 0;
  let failed = 0;
  for (const rawLine of output.split("\n")) {
    const line = rawLine.trim();
    if (line.length === 0) continue;
    if (/^(test files|test suites|snapshots)\b/i.test(line)) continue;
    passed +=
      countMatches(line, /(\d+)\s+(?:tests?\s+)?passed\b/gi) +
      countMatches(line, /(\d+)\s+(?:tests?\s+)?passing\b/gi) +
      countMatches(line, /^(?:#|ℹ)\s*pass\s+(\d+)\b/gi);
    failed +=
      countMatches(line, /(\d+)\s+(?:tests?\s+)?(?:failed|failing)\b/gi) +
      countMatches(line, /(\d+)\s+(?:tests?\s+)?errors?\b/gi) +
      countMatches(line, /^(?:#|ℹ)\s*fail\s+(\d+)\b/gi);
  }
  return { failed, passed };
}

/**
 * A tool call's output as plain text with real newlines. Bash and other tools
 * return objects such as { stdout, stderr }, and a JSON dump would escape every
 * newline, hiding line-anchored totals like "ℹ pass 2" from countTests.
 */
export function flattenCallOutput(value: unknown, depth = 0): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "string") return value;

  if (typeof value === "object" && depth < 4) {
    const record = value as Record<string, unknown>;
    const fields = ["stdout", "stderr", "content", "text", "message", "output", "value"];
    const parts: string[] = [];
    let found = false;
    for (const field of fields) {
      if (!(field in record)) continue;
      const part = flattenCallOutput(record[field], depth + 1);
      if (part === undefined) continue;
      found = true;
      if (part.length > 0) parts.push(part);
    }
    if (found) return parts.join("\n");
  }

  try {
    return JSON.stringify(value);
  } catch {
    return undefined;
  }
}

function durationSeconds(calls: readonly TurnCall[], turn: { endedAt?: string; startedAt?: string }) {
  const starts = calls.flatMap((call) => (call.startedAt ? [Date.parse(call.startedAt)] : []));
  const ends = calls.flatMap((call) => (call.endedAt ? [Date.parse(call.endedAt)] : []));
  const start = [turn.startedAt ? Date.parse(turn.startedAt) : NaN, ...starts].filter(Number.isFinite);
  const end = [turn.endedAt ? Date.parse(turn.endedAt) : NaN, ...ends].filter(Number.isFinite);
  if (start.length === 0 || end.length === 0) return 0;
  const seconds = Math.round((Math.max(...end) - Math.min(...start)) / 1000);
  return Number.isFinite(seconds) ? Math.min(Math.max(seconds, 0), 86_400) : 0;
}

function looksLikeRepoWork(prompt: string, calls: readonly TurnCall[]): boolean {
  return REPO_PROMPT.test(prompt) || calls.some((call) => REPO_CALL.test(call.name));
}

export function draftReceipt(
  facts: TurnFacts,
  turn: { readonly endedAt?: string; readonly startedAt?: string } = {},
): ReceiptDraft {
  const ordered = facts.calls
    .map((call, index) => ({ call, index }))
    .sort((a, b) => {
      const left = a.call.startedAt === undefined ? NaN : Date.parse(a.call.startedAt);
      const right = b.call.startedAt === undefined ? NaN : Date.parse(b.call.startedAt);
      if (Number.isFinite(left) && Number.isFinite(right) && left !== right) return left - right;
      return a.index - b.index;
    })
    .map(({ call }) => call);

  const events = ordered.slice(0, MAX_EVENTS).map((call) => ({
    message: clip(
      [call.label, call.state === "failed" ? "(failed)" : undefined].filter(Boolean).join(" "),
      MAX_MESSAGE,
    ),
    type: eventType(call.name),
  }));

  let passed = 0;
  let failed = 0;
  for (const call of ordered) {
    // Trust real pass/fail totals from any command's output, even when the
    // tool label is just "Bash" and does not name the test runner.
    const counts = countTests(call.output ?? "");
    if (counts.passed > 0 || counts.failed > 0) {
      passed += counts.passed;
      failed += counts.failed;
      continue;
    }
    if (!TEST_CALL.test(`${call.name} ${call.label}`)) continue;
    // A test command that died before printing totals is still a failed run.
    if (call.state === "failed" || call.error !== undefined) failed += 1;
  }

  const verified = !facts.turnFailed && failed === 0 && passed > 0;
  const steps = `${ordered.length} step${ordered.length === 1 ? "" : "s"}`;
  let outcome: string;
  if (facts.turnFailed) {
    outcome = `The turn ended before it finished${passed + failed > 0 ? ` (${passed} passed, ${failed} failed)` : ""}.`;
  } else if (passed > 0 && failed === 0) {
    outcome = `The tests passed: ${passed} passed, 0 failed.`;
  } else if (failed > 0) {
    outcome = `${passed} passed, ${failed} failed, so this needs another look before it ships.`;
  } else {
    outcome = "No test run was recorded, so nothing here is verified.";
  }

  return {
    durationSeconds: durationSeconds(ordered, turn),
    events,
    failed,
    mode: looksLikeRepoWork(facts.prompt, ordered) ? "repo" : "build",
    passed,
    prompt: clip(facts.prompt, 4000) || "Untitled task",
    summary: clip(
      `${verified ? "Verified" : "Needs Attention"} · ${outcome} ${steps} recorded, taking ${humanDuration(durationSeconds(ordered, turn))}.`,
      2000,
    ),
    verified,
  };
}

export function humanDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "no recorded time";
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest === 0 ? `${minutes}m` : `${minutes}m ${rest}s`;
}

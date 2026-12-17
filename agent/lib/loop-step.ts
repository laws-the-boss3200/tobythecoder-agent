import { countTests, flattenCallOutput } from "../../lib/turn-receipt.ts";
import type { LoopStep } from "./model-router";
import { MAX_FIX_LOOPS } from "./spend-limits.ts";

/**
 * How the runtime knows which of the loop's steps it is on. The agent declares
 * a step with the `loop_step` tool, and the dynamic model in `agent/agent.ts`
 * reads the latest completed call to it (through `eve/events`) before every
 * model call, so each step runs on the model `model-routes.json` routes it to.
 */

/** The tool's name, which is also the call name the model selector filters on. */
export const LOOP_STEP_TOOL = "loop_step";

/** Every step, checked against the router's own union so the two cannot drift. */
const STEPS = [
  "understand",
  "plan",
  "build",
  "run",
  "test",
  "fix",
  "deliver",
] as const satisfies readonly LoopStep[];

/** A turn starts on `understand`, before the agent has declared anything. */
export const FIRST_STEP: LoopStep = "understand";

/** True only for a step name the router knows. */
export function isLoopStep(value: unknown): value is LoopStep {
  return typeof value === "string" && (STEPS as readonly string[]).includes(value);
}

/**
 * The step a finished `loop_step` call declared. A call that is still running,
 * failed, refused, or returned anything unexpected leaves the turn on
 * `FIRST_STEP`.
 */
export function stepFromCall(
  call: { readonly state: string; readonly output?: unknown } | undefined,
): LoopStep {
  if (call?.state !== "completed") return FIRST_STEP;

  const output = call.output as { step?: unknown; refused?: unknown } | undefined;
  if (output?.refused === true) return FIRST_STEP;
  return isLoopStep(output?.step) ? output.step : FIRST_STEP;
}

/** True when a completed `loop_step` call was refused and changed nothing. */
export function isRefusedLoopStep(call: { readonly output?: unknown }): boolean {
  return (call.output as { refused?: unknown } | undefined)?.refused === true;
}

/** What the turn's message history shows about the loop so far. */
export type LoopGate = {
  /** The last accepted step, or null before any accepted declaration. */
  readonly activeStep: LoopStep | null;
  /** Names of the non-loop tools called since that step was declared. */
  readonly workSinceStep: ReadonlySet<string>;
  /** Accepted fix declarations so far in this turn; at most MAX_FIX_LOOPS. */
  readonly fixLoops?: number;
  /** Test totals printed by commands since the active step was declared. */
  readonly testPassed?: number;
  readonly testFailed?: number;
};

/** The only steps allowed after each step. `deliver` is final. */
const NEXT_STEPS: Record<LoopStep, readonly LoopStep[]> = {
  understand: ["plan"],
  plan: ["build"],
  build: ["run"],
  run: ["test"],
  test: ["fix", "deliver"],
  fix: ["test", "deliver"],
  deliver: [],
};

/** The real work a model must do before it may leave a step. */
const WORK_BEFORE_LEAVING: Partial<Record<LoopStep, { tools: readonly string[]; message: string }>> = {
  build: {
    tools: ["write_file", "edit_file", "bash"],
    message:
      "Create or change the real files now with write_file, edit_file or bash. Do not call loop_step again until the files exist.",
  },
  run: {
    tools: ["bash"],
    message: "Run the code now with bash and read the output. Do not call loop_step again until the command has run.",
  },
  test: {
    tools: ["bash"],
    message: "Run the real test command with bash now and read its output. Do not call loop_step again until the tests have run.",
  },
  fix: {
    tools: ["write_file", "edit_file", "bash"],
    message: "Fix the cause now with edit_file, write_file or bash, then rerun the failing test with bash. Do not call loop_step again before that.",
  },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function toolResultValue(output: unknown): unknown {
  if (isRecord(output) && "value" in output) return output.value;
  return output;
}

/**
 * Rebuild the accepted step and the work done since it from the prompt
 * messages. A refused declaration is ignored, so it neither moves the step nor
 * resets the work counter.
 */
export function loopGateFromMessages(messages: readonly unknown[]): LoopGate {
  const pendingLoopCalls = new Map<string, unknown>();
  let activeStep: LoopStep | null = null;
  let work = new Set<string>();
  let fixLoops = 0;
  let testPassed = 0;
  let testFailed = 0;

  for (const message of messages) {
    if (!isRecord(message) || !Array.isArray(message.content)) continue;

    if (message.role === "assistant") {
      for (const part of message.content) {
        if (!isRecord(part) || part.type !== "tool-call" || typeof part.toolName !== "string") continue;
        if (part.toolName === LOOP_STEP_TOOL) {
          if (typeof part.toolCallId === "string") pendingLoopCalls.set(part.toolCallId, part.input);
        } else {
          work.add(part.toolName);
        }
      }
    } else if (message.role === "tool") {
      for (const part of message.content) {
        if (!isRecord(part) || part.type !== "tool-result" || part.toolName !== LOOP_STEP_TOOL) continue;
        const callId = typeof part.toolCallId === "string" ? part.toolCallId : "";
        const value = toolResultValue(part.output);
        if (isRecord(value) && value.refused === true) continue;
        const step = isRecord(value) && isLoopStep(value.step)
          ? value.step
          : isLoopStep(pendingLoopCalls.get(callId))
            ? pendingLoopCalls.get(callId)
            : undefined;
        if (isLoopStep(step)) {
          activeStep = step;
          work = new Set();
          testPassed = 0;
          testFailed = 0;
          if (step === "fix") fixLoops += 1;
        }
      }
      for (const part of message.content) {
        if (!isRecord(part) || part.type !== "tool-result" || part.toolName === LOOP_STEP_TOOL) continue;
        // Only the newest test totals in the step count, so a rerun after a
        // flaky first run is judged on what the last command printed.
        const totals = countTests(flattenCallOutput(part.output) ?? "");
        if (totals.passed > 0 || totals.failed > 0) {
          testPassed = totals.passed;
          testFailed = totals.failed;
        }
      }
    }
  }

  return { activeStep, workSinceStep: work, fixLoops, testPassed, testFailed };
}

export type LoopStepCheck = { readonly ok: true } | { readonly ok: false; readonly message: string };

/**
 * Decide if a `loop_step` call may move the turn. Moves must follow the loop
 * order, and build, run, test and fix must do real work before they may leave.
 */
export function checkLoopStep(step: LoopStep, gate: LoopGate): LoopStepCheck {
  const active = gate.activeStep;

  if (active === null) {
    if (step === FIRST_STEP) return { ok: true };
    return {
      ok: false,
      message: `Refused: no step is active yet. Call loop_step "understand" first, then do that step's work.`,
    };
  }

  if (step === active) {
    return {
      ok: false,
      message: `Refused: step "${active}" is already active and loop_step changed nothing. Do not call loop_step again for this step. Do the work now with the workspace tools.`,
    };
  }

  const next = NEXT_STEPS[active];
  if (!next.includes(step)) {
    const allowed = next.length === 0 ? "deliver is the final step: reply to the boss now and do not call loop_step again" : `the only allowed next step is ${next.map((name) => `"${name}"`).join(" or ")}`;
    return {
      ok: false,
      message: `Refused: you cannot move from "${active}" to "${step}" — ${allowed}.`,
    };
  }

  const gateRule = WORK_BEFORE_LEAVING[active];
  if (gateRule && !gateRule.tools.some((name) => gate.workSinceStep.has(name))) {
    return {
      ok: false,
      message: `Refused: step "${active}" has not done its work yet, so "${step}" is blocked and the model stays on "${active}". ${gateRule.message}`,
    };
  }

  if (step === "deliver" && (active === "test" || active === "fix")) {
    const failed = gate.testFailed ?? 0;
    const passed = gate.testPassed ?? 0;
    if (failed > 0) {
      return {
        ok: false,
        message: `Refused: the tests reported ${failed} failed, so this cannot be delivered. Call loop_step "fix" (up to ${MAX_FIX_LOOPS} fix loops), fix the cause and rerun the tests.`,
      };
    }
    if (passed === 0) {
      return {
        ok: false,
        message: `Refused: no passing test totals were recorded in step "${active}". Run the real test command with bash using the project's runner (for Node: node --test <file>, not plain node <file>) so it prints pass and fail totals, then call loop_step "deliver".`,
      };
    }
  }

  if (step === "fix" && (gate.fixLoops ?? 0) >= MAX_FIX_LOOPS) {
    return {
      ok: false,
      message: `Refused: this turn reached its limit of ${MAX_FIX_LOOPS} fix loops. Call loop_step "deliver" and report what is still failing.`,
    };
  }

  return { ok: true };
}

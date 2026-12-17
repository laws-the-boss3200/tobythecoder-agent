import { defineState } from "eve/context";
import { calls } from "eve/events";
import { defineHook } from "eve/hooks";

import { countTests, flattenCallOutput } from "../../lib/turn-receipt.ts";
import { LOOP_STEP_TOOL, isRefusedLoopStep, stepFromCall } from "../lib/loop-step.ts";

const attempts = defineState("toby.until-tests.attempts", () => 0);

const WORK_TOOLS = new Set(["write_file", "edit_file", "bash"]);

/** The text a tool call printed, from whichever output shape eve stored. */
function outputText(output: unknown): string {
  return flattenCallOutput(output) ?? "";
}

/** The next step a stopped build should take: toward run and test first. */
function nextInstruction(step: string | undefined): string {
  if (step === "build") return "Call loop_step run now. After it returns, run the tests with the project's runner (for Node: node --test <file>, not plain node <file>) and read the pass/fail totals.";
  if (step === "run") return "Call loop_step test now, run the tests with the project's runner (for Node: node --test <file>, not plain node <file>) and read the pass/fail totals.";
  if (step === "test") return "Call loop_step fix if a test failed, otherwise call loop_step deliver, then give the real result with the test totals.";
  if (step === "fix") return "Call loop_step test now after rerunning the tests with the project's runner and reading the pass/fail totals.";
  if (step === "plan") return "Call loop_step build now, create the real files, then continue through run and test.";
  return "Call loop_step understand, then move through plan, build and run, and run the real tests with bash.";
}

// A model can stop right after building with a summary that claims the tests
// passed even though no test command ran. This hook keeps the task moving: when
// a completed turn wrote or changed files but recorded no test totals, it
// continues the same session with a clear next step, at most twice in a row.
export default defineHook({
  events: {
    "turn.settled"(event, ctx) {
      if (event.data.outcome !== "completed") return;
      const turnId = event.data.turnId;
      const tools = calls(ctx.view, { kind: "tool", turnId }).filter(
        (call) => call.state === "completed",
      );

      const didWork = tools.some((call) => WORK_TOOLS.has(call.name));
      if (!didWork) return;

      const ranTests = tools.some((call) => {
        const counts = countTests(outputText(call.output));
        return counts.passed + counts.failed > 0;
      });
      if (ranTests) {
        attempts.update(() => 0);
        return;
      }

      const declared = calls(ctx.view, { name: LOOP_STEP_TOOL, turnId })
        .filter((call) => call.state === "completed" && !isRefusedLoopStep(call))
        .at(-1);
      const step = declared === undefined ? undefined : stepFromCall(declared);

      if (attempts.get() >= 2) return;
      attempts.update((count) => count + 1);
      ctx.continue(
        `Do not stop yet — this task is not done because no test result was recorded in the last turn. Do not reply with a summary or a greeting. ${nextInstruction(step)} Fix any failure and report the real test output.`,
      );
    },
  },
});

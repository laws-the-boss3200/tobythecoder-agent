import { defineTool } from "eve/tools";
import { z } from "zod";

import { LOOP_STEPS, gatewayUsableModels, routeForStep, safeModelForStep, unverifiedModels } from "../lib/model-router.ts";
import { checkLoopStep, loopGateFromMessages } from "../lib/loop-step.ts";
import { MAX_FIX_LOOPS, takeLoopStep, turnLimitMessage } from "../lib/spend-limits.ts";

// Declaring the step is what routes it: the dynamic model in `agent/agent.ts`
// reads the latest completed call to this tool and picks that step's model.
// A turn may declare at most the loop's seven steps; the eighth declaration is
// refused with a clear message, so a turn cannot walk the loop for ever.
export default defineTool({
  description:
    "Declare which step of the loop you are working in, so the runtime runs that step on its routed model. " +
    "Call it once at the start of each step, in order: understand, plan, build, run, test, fix, deliver. " +
    "It only picks the model for the step; it is not the work. After it returns, do the step's work in the same turn " +
    "with the workspace tools (bash, read_file, write_file, edit_file). Do not call it twice in a row. " +
    "Calls that skip ahead, repeat a step, or leave build/run/test/fix before doing real work are refused and the model stays on the current step. " +
    "After plan, keep going: call loop_step build, write the files, run the tests and deliver. " +
    "Run tests with the project's runner (for Node: node --test <file>, not plain node <file>) so the output carries real pass/fail totals; deliver is refused without passing totals. " +
    `At most ${MAX_FIX_LOOPS} fix loops are allowed in one turn; after the last one, deliver and report what is stuck. ` +
    "It returns the model the step will actually use, the unproven candidate ids, the step's timeout and the next action. " +
    "An id that has not answered on the live gateway cannot run a turn, so it stays a candidate.",
  inputSchema: z.object({ step: z.enum(LOOP_STEPS) }),
  async execute({ step }, ctx) {
    const check = checkLoopStep(step, loopGateFromMessages(ctx.messages));
    if (!check.ok) {
      // Refused: the step, the model and the step budget stay as they were.
      return {
        step,
        refused: true,
        message: check.message,
      };
    }

    const take = takeLoopStep(ctx.session.turn.id, ctx.session.id);
    if (!take.allowed) {
      // No route change, no new model: the turn is over its step budget.
      return {
        step,
        refused: true,
        limit: take.limit,
        message: turnLimitMessage("steps"),
      };
    }

    const route = routeForStep(step);
    // Report the model this turn will really run on, catalog gate included.
    const usable = await gatewayUsableModels();

    const next =
      step === "deliver"
        ? "Give the boss the real result now: files created, commands run, the real test output with pass/fail totals, and the live link or pull request. Do not call loop_step again."
        : step === "plan"
          ? "Do not stop at the plan. Call loop_step build now. After it returns, create the real files with write_file or bash — do not call loop_step again until the files exist."
          : step === "build"
            ? "Create or edit the real files now with write_file, edit_file or bash. After the files exist, call loop_step run."
            : step === "fix"
              ? `Fix the cause now with edit_file, write_file or bash, rerun the failing test with bash, then call loop_step test or deliver. Stop after ${MAX_FIX_LOOPS} fix loops and report what is stuck.`
              : step === "run"
                ? "Run the code with bash now and read the output. Test with the project's runner (for Node: node --test <file>), then call loop_step test."
                : step === "test"
                  ? "Run the real test command with bash now using the project's runner (for Node: node --test <file>, not plain node <file>) so it prints pass/fail totals. Read the output; if it fails, call loop_step fix; if it passes, call loop_step deliver. Do not claim a result you did not see."
                  : "Do this step's work now with bash, read_file, write_file or edit_file in this same turn. Do not call loop_step again until that work is done.";

    return {
      step,
      model: safeModelForStep(step, undefined, undefined, undefined, usable ?? new Set<string>()),
      candidates: route.models,
      unverified: unverifiedModels(),
      timeoutMs: route.timeoutMs,
      stepsUsed: take.count,
      next,
    };
  },
});

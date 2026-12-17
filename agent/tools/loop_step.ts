import { defineTool } from "eve/tools";
import { z } from "zod";

import { LOOP_STEPS, gatewayUsableModels, routeForStep, safeModelForStep, unverifiedModels } from "../lib/model-router.ts";
import { takeLoopStep, turnLimitMessage } from "../lib/spend-limits.ts";

// Declaring the step is what routes it: the dynamic model in `agent/agent.ts`
// reads the latest completed call to this tool and picks that step's model.
// A turn may declare at most the loop's seven steps; the eighth declaration is
// refused with a clear message, so a turn cannot walk the loop for ever.
export default defineTool({
  description:
    "Declare which step of the loop you are working in, so the runtime runs that step on its routed model. " +
    "Call it once at the start of each step: understand, plan, build, run, test, fix, deliver. " +
    "It only picks the model for the step; it is not the work. After it returns, do the step's work in the same turn " +
    "with the workspace tools (bash, read_file, write_file, edit_file). Do not call it twice in a row. " +
    "After plan, keep going: call loop_step build, write the files, run the tests and deliver. " +
    "It returns the model the step will actually use, the unproven candidate ids, the step's timeout and the next action. " +
    "An id that has not answered on the live gateway cannot run a turn, so it stays a candidate.",
  inputSchema: z.object({ step: z.enum(LOOP_STEPS) }),
  async execute({ step }, ctx) {
    const take = takeLoopStep(ctx.session.turn.id);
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
        ? "Give the boss the real result now: files created, commands run, test output and the live link or pull request."
        : step === "plan"
          ? "Do not stop at the plan. Next call loop_step build, then create the files with write_file or bash and run the tests in this same turn."
          : step === "build"
            ? "Create or edit the real files now with write_file, edit_file or bash. Do not call loop_step again until the files exist or the change is made."
            : step === "fix"
              ? "Fix the cause, rerun the failing test, then finish deliver. Stop after eight fix loops and report what is stuck."
              : step === "test"
                ? "Run the real test command with bash now and read its output. Do not claim a result you did not see."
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

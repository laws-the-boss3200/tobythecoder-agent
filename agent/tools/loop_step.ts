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
    "Call it at the start of every step: understand, plan, build, run, test, fix, deliver. " +
    "It returns the model the step will actually use, the unproven candidate ids, and the step's timeout. " +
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

    return {
      step,
      model: safeModelForStep(step, undefined, undefined, undefined, usable ?? new Set<string>()),
      candidates: route.models,
      unverified: unverifiedModels(),
      timeoutMs: route.timeoutMs,
      stepsUsed: take.count,
    };
  },
});

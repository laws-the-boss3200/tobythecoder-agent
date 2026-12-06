import { defineTool } from "eve/tools";
import { z } from "zod";

import { LOOP_STEPS, routeForStep, safeModelForStep, unverifiedModels } from "../lib/model-router";

// Declaring the step is what routes it: the dynamic model in `agent/agent.ts`
// reads the latest completed call to this tool and picks that step's model.
export default defineTool({
  description:
    "Declare which step of the loop you are working in, so the runtime runs that step on its routed model. " +
    "Call it at the start of every step: understand, plan, build, run, test, fix, deliver. " +
    "It returns the model the step will actually use, the unproven candidate ids, and the step's timeout. " +
    "An id that has not answered on the live gateway cannot run a turn, so it stays a candidate.",
  inputSchema: z.object({ step: z.enum(LOOP_STEPS) }),
  async execute({ step }) {
    const route = routeForStep(step);

    return {
      step,
      model: safeModelForStep(step),
      candidates: route.models,
      unverified: unverifiedModels(),
      timeoutMs: route.timeoutMs,
    };
  },
});

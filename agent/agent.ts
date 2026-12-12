import { defineAgent } from "eve";
import { calls } from "eve/events";
import { defineDynamic } from "eve/models";

import { installGuardedGateway } from "./lib/guarded-gateway.ts";
import { LOOP_STEP_TOOL, stepFromCall } from "./lib/loop-step.ts";
import { gatewayUsableModels, safeModelForStep } from "./lib/model-router.ts";
import { cheapModelFor, cheapModelIsVerified } from "./lib/spend-limits.ts";

export default defineAgent({
  // Before every model call, read the step the agent last declared with the
  // `loop_step` tool and return that step's model from the router, so each of
  // the seven steps runs on the model agent/lib/model-routes.json names for it.
  //
  // Chat, understand and run must run on the cheap model: an undeclared turn
  // (the first chat answer) and those two steps resolve to `openai/gpt-5-mini`
  // from agent/lib/spend-limits.ts, whatever a route lists first. Plan, build,
  // test, fix and deliver keep the models the route file already names.
  //
  // Only ids proven on the live gateway are selectable, and a proven id the
  // catalog has since dropped falls back to the default for the turn instead of
  // failing it. If the catalog cannot be read at all, only the default is safe.
  //
  // That same step is where the model call is guarded: `installGuardedGateway()`
  // makes the AI SDK's default provider the guarded one, so the call this step
  // selects goes out with maxOutputTokens and a trimmed prompt.
  "model": defineDynamic(async (ctx) => {
    installGuardedGateway();

    const declared = calls(ctx.view, { name: LOOP_STEP_TOOL, turnId: ctx.turn?.id })
      .filter((call) => call.state === "completed")
      .at(-1);

    const step = stepFromCall(declared);
    const usable = await gatewayUsableModels();

    const cheap = cheapModelFor(step);
    if (cheap !== undefined && cheapModelIsVerified() && (usable === null || usable.has(cheap))) {
      return cheap;
    }

    return safeModelForStep(step, undefined, undefined, undefined, usable ?? new Set<string>());
  }),
  "reasoning": "medium",
  "compaction": {
    "threshold": 0.7
  }
});

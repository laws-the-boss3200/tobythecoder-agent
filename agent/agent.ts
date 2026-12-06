import { defineAgent } from "eve";
import { calls } from "eve/events";
import { defineDynamic } from "eve/models";

import { LOOP_STEP_TOOL, stepFromCall } from "./lib/loop-step";
import { safeModelForStep } from "./lib/model-router";

export default defineAgent({
  // Before every model call, read the step the agent last declared with the
  // `loop_step` tool and return that step's model from the router, so each of
  // the seven steps runs on the model agent/lib/model-routes.json names for it.
  // Only ids proven on the live gateway are selectable; everything else keeps
  // the working default until `scripts/check-model-router.mjs` proves it.
  "model": defineDynamic((ctx) => {
    const declared = calls(ctx.view, { name: LOOP_STEP_TOOL, turnId: ctx.turn?.id })
      .filter((call) => call.state === "completed")
      .at(-1);

    return safeModelForStep(stepFromCall(declared));
  }),
  "reasoning": "medium",
  "compaction": {
    "threshold": 0.7
  }
});

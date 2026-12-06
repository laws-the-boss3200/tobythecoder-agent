import { defineAgent } from "eve";
import { calls } from "eve/events";
import { defineDynamic } from "eve/models";

import { LOOP_STEP_TOOL, stepFromCall } from "./lib/loop-step";
import { gatewayUsableModels, safeModelForStep } from "./lib/model-router";

export default defineAgent({
  // Before every model call, read the step the agent last declared with the
  // `loop_step` tool and return that step's model from the router, so each of
  // the seven steps runs on the model agent/lib/model-routes.json names for it.
  // Only ids proven on the live gateway are selectable; everything else keeps
  // the working default until `scripts/check-model-router.mjs` proves it.
  // eve also refuses an id it cannot size from the gateway catalog, so a proven
  // id the catalog has since dropped falls back to the default for the turn
  // instead of failing it. If the catalog cannot be read at all, only the
  // default is safe to run.
  "model": defineDynamic(async (ctx) => {
    const declared = calls(ctx.view, { name: LOOP_STEP_TOOL, turnId: ctx.turn?.id })
      .filter((call) => call.state === "completed")
      .at(-1);

    const usable = await gatewayUsableModels();

    return safeModelForStep(stepFromCall(declared), undefined, undefined, undefined, usable ?? new Set<string>());
  }),
  "reasoning": "medium",
  "compaction": {
    "threshold": 0.7
  }
});

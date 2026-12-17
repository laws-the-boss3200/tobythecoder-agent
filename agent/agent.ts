import { defineAgent } from "eve";
import { calls } from "eve/events";
import { defineDynamic } from "eve/models";

import {
  GROQ_CHAT_MODEL_ID,
  GROQ_CONTEXT_WINDOW_TOKENS,
  groqIsConfigured,
  noteGroqKeyMissing,
} from "./lib/groq-chat.ts";
import { installGuardedGateway } from "./lib/guarded-gateway.ts";
import { LOOP_STEP_TOOL, isRefusedLoopStep, stepFromCall } from "./lib/loop-step.ts";
import { gatewayUsableModels, safeModelForStep } from "./lib/model-router.ts";
import { CHEAP_MODEL, cheapModelFor, cheapModelIsVerified } from "./lib/spend-limits.ts";

export default defineAgent({
  // Before every model call, read the step the agent last declared with the
  // `loop_step` tool and return that step's model from the router, so each of
  // the seven steps runs on the model agent/lib/model-routes.json names for it.
  //
  // The first call of a turn has declared nothing yet: that is the chat answer,
  // and it runs on Groq (agent/lib/groq-chat.ts), so a plain reply spends no
  // gateway credits. With no GROQ_API_KEY the chat answer stays on the gateway
  // chat model instead.
  //
  // Understand and run must run on the cheap gateway model: those two steps
  // resolve to `openai/gpt-5-mini` from agent/lib/spend-limits.ts, whatever a
  // route lists first. Plan, build, test, fix and deliver keep the models the
  // route file already names, unchanged, and stay on the gateway.
  //
  // Only ids proven on the live gateway are selectable, and a proven id the
  // catalog has since dropped falls back to the default for the turn instead of
  // failing it. If the catalog cannot be read at all, only the default is safe.
  //
  // That same step is where the model call is guarded: `installGuardedGateway()`
  // makes the AI SDK's default provider the guarded one, so the call this step
  // selects goes out with maxOutputTokens and a trimmed prompt, on Groq or on
  // the gateway.
  "model": defineDynamic(async (ctx) => {
    installGuardedGateway();

    const declared = calls(ctx.view, { name: LOOP_STEP_TOOL, turnId: ctx.turn?.id })
      .filter((call) => call.state === "completed" && !isRefusedLoopStep(call))
      .at(-1);

    if (declared === undefined) {
      if (!groqIsConfigured()) {
        noteGroqKeyMissing();
        return CHEAP_MODEL;
      }

      // A model id string keeps the turn durable; eve needs the context window
      // for an id the gateway catalog does not list, so it is passed here.
      return { model: GROQ_CHAT_MODEL_ID, modelContextWindowTokens: GROQ_CONTEXT_WINDOW_TOKENS };
    }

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

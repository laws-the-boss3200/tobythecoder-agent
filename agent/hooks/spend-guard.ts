import { calls } from "eve/events";
import { defineHook } from "eve/hooks";

import { LOOP_STEP_TOOL, isRefusedLoopStep } from "../lib/loop-step.ts";
import { beginGroqTurn } from "../lib/groq-chat.ts";
import {
  TURN_MAX_MODEL_CALLS,
  TURN_MAX_LOOP_STEPS,
  noteTurnModelRequest,
  turnLimitMessage,
} from "../lib/spend-limits.ts";

// The per-turn caps, enforced by eve itself so every channel is covered.
//
// A turn may make at most TURN_MAX_MODEL_CALLS model calls: the request that
// would go past the cap cancels the turn with a clear line instead of running.
// A turn may declare at most TURN_MAX_LOOP_STEPS loop steps: the declaration
// past the cap cancels it too. Both numbers come from agent/lib/spend-limits.ts.
export default defineHook({
  events: {
    "model.requested"(_event, ctx) {
      const turnId = ctx.turn?.id;
      if (turnId === undefined) return;

      // The chat answer's model call logs a Groq fallback once for its turn.
      beginGroqTurn(`${ctx.session.id}:${turnId}`);

      if (noteTurnModelRequest(turnId, ctx.session.id) > TURN_MAX_MODEL_CALLS) {
        ctx.cancel(turnLimitMessage("calls"));
      }
    },
    "call.settled"(_event, ctx) {
      const turnId = ctx.turn?.id;
      if (turnId === undefined) return;

      const declared = calls(ctx.view, { name: LOOP_STEP_TOOL, turnId }).filter(
        (call) => call.state === "completed" && !isRefusedLoopStep(call),
      );
      if (declared.length > TURN_MAX_LOOP_STEPS) {
        ctx.cancel(turnLimitMessage("steps"));
      }
    },
  },
});

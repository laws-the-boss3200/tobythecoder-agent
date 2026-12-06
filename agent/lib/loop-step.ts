import type { LoopStep } from "./model-router";

/**
 * How the runtime knows which of the loop's steps it is on. The agent declares
 * a step with the `loop_step` tool, and the dynamic model in `agent/agent.ts`
 * reads the latest completed call to it (through `eve/events`) before every
 * model call, so each step runs on the model `model-routes.json` routes it to.
 */

/** The tool's name, which is also the call name the model selector filters on. */
export const LOOP_STEP_TOOL = "loop_step";

/** Every step, checked against the router's own union so the two cannot drift. */
const STEPS = [
  "understand",
  "plan",
  "build",
  "run",
  "test",
  "fix",
  "deliver",
] as const satisfies readonly LoopStep[];

/** A turn starts on `understand`, before the agent has declared anything. */
export const FIRST_STEP: LoopStep = "understand";

/** True only for a step name the router knows. */
export function isLoopStep(value: unknown): value is LoopStep {
  return typeof value === "string" && (STEPS as readonly string[]).includes(value);
}

/**
 * The step a finished `loop_step` call declared. A call that is still running,
 * failed, or returned anything unexpected leaves the turn on `FIRST_STEP`.
 */
export function stepFromCall(
  call: { readonly state: string; readonly output?: unknown } | undefined,
): LoopStep {
  if (call?.state !== "completed") return FIRST_STEP;

  const step = (call.output as { step?: unknown } | undefined)?.step;
  return isLoopStep(step) ? step : FIRST_STEP;
}

import { safeModelForStep, type LoopStep } from "../agent/lib/model-router.ts";

/**
 * The loop rail on the chat screen.
 *
 * The site copy names six steps after "understand", and the rail shows only
 * those six. The lit step is the one the running turn last declared with the
 * `loop_step` tool, read the same way `agent/agent.ts` reads it.
 */

/** The six steps, in the order the rail shows them. `understand` is left out. */
export const RAIL_STEPS = ["plan", "build", "run", "test", "fix", "deliver"] as const;

export type RailStep = (typeof RAIL_STEPS)[number];

/** `current` is the step the agent is on, `done` is behind it, `ahead` is not reached. */
export type RailState = "done" | "current" | "ahead";

export interface RailEntry {
  readonly state: RailState;
  readonly step: RailStep;
}

/**
 * Every rail step with its state. A step the rail does not carry (no turn
 * running, or `understand`) lights nothing: all six stay dark.
 */
export function railStates(active: LoopStep | null): RailEntry[] {
  const index = active === null ? -1 : RAIL_STEPS.indexOf(active as RailStep);

  return RAIL_STEPS.map((step, position) => ({
    state:
      index === -1 ? "ahead" : position < index ? "done" : position === index ? "current" : "ahead",
    step,
  }));
}

/** The word the model line shows when no loop step is running. */
export const IDLE_STEP_LABEL = "default";

/**
 * The model the router picks for a step, from `agent/lib/model-routes.json`
 * through the router's own helper, so the label can never name an id the
 * router would not choose. No step means the router's default model.
 */
export function modelForStep(step: LoopStep | null): string {
  return safeModelForStep(step ?? "");
}

/** One quiet line, such as `plan · openai/gpt-5.1-thinking`. */
export function modelLabel(step: LoopStep | null): string {
  return `${step ?? IDLE_STEP_LABEL} · ${modelForStep(step)}`;
}

/** What Toby says when the loop reaches its last step. */
export const DELIVER_CAPTION = "Final loop: ship it.";

/** The caption for the current step, or nothing on every other step. */
export function captionFor(step: LoopStep | null): string | undefined {
  return step === "deliver" ? DELIVER_CAPTION : undefined;
}

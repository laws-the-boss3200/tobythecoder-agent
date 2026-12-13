"use client";

import { cn } from "@/lib/utils";
import type { LoopStep } from "@/agent/lib/model-router";
import { railStates } from "@/lib/loop-rail";

/**
 * The six steps of the loop, left to right above the composer.
 *
 * The step the running turn declared is bright purple and gold with short
 * lightning bolts on it, the steps behind it stay dim-lit, and the steps ahead
 * stay dark. With no turn running, all six are dark.
 */
export function LoopRail({ active }: { readonly active: LoopStep | null }) {
  return (
    <ol
      aria-label="Loop progress"
      className="flex items-stretch gap-1 px-3 pt-2"
      data-active-step={active ?? ""}
      data-testid="loop-rail"
    >
      {railStates(active).map(({ step, state }) => (
        <li
          aria-current={state === "current" ? "step" : undefined}
          className={cn(
            "relative flex min-w-0 flex-1 items-center justify-center rounded-full border px-1 py-1",
            "text-[9px] font-semibold tracking-[0.02em] uppercase transition-colors sm:px-1.5 sm:text-[10px] sm:tracking-[0.16em]",
            // The edge colours are inset shadows: the stylesheet's global
            // `* { border-color }` rule wins over every border-colour utility.
            state === "current" &&
              "loop-step-current bg-linear-to-b from-[#cfb53b]/30 to-[color:var(--brand-purple)]/50 text-white",
            state === "done" && "loop-step-done bg-[color:var(--brand-purple)]/25 text-white/75",
            state === "ahead" && "bg-white/[0.03] text-white/35",
          )}
          data-state={state}
          data-step={step}
          data-testid="loop-step"
          key={step}
        >
          {state === "current" ? <span aria-hidden="true" className="loop-bolt" /> : null}
          <span className="truncate">{step}</span>
        </li>
      ))}
    </ol>
  );
}

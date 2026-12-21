import type { CSSProperties } from "react";
import { LOOP_STEPS } from "@/lib/marketing";

/**
 * The hero terminal: the task text on top, then the seven loop steps ticking
 * one at a time with CSS only. Every step stays readable with JS off and with
 * reduced motion the list holds still.
 */
export function HeroTerminal() {
  return (
    <figure className="flex w-full flex-col gap-3 rounded-2xl border border-white/15 bg-[#0b0614]/85 p-4 shadow-[0_0_60px_-30px_rgba(106,63,160,0.9)] backdrop-blur-sm sm:p-5">
      <figcaption className="flex items-center justify-between gap-3">
        <span className="text-[10px] font-medium tracking-[0.25em] text-white/85 uppercase">
          Example run
        </span>
        <span aria-hidden="true" className="flex gap-1.5">
          <span className="size-2 rounded-full bg-white/20" />
          <span className="size-2 rounded-full bg-white/20" />
          <span className="size-2 rounded-full bg-[color:var(--brand-gold)]/70" />
        </span>
      </figcaption>
      <p className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 font-mono text-sm leading-6 break-words text-white">
        <span aria-hidden="true" className="mr-2 text-[color:var(--brand-gold)]">
          &gt;
        </span>
        add a CSV export button to the invoices page
      </p>
      <ol className="flex flex-col gap-1" aria-label="The seven-step loop">
        {LOOP_STEPS.map((step, index) => (
          <li
            className="hero-loop-step flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-white"
            key={step.number}
            style={{ "--hero-step": index } as CSSProperties}
          >
            <span
              aria-hidden="true"
              className="hero-loop-dot size-2 shrink-0 rounded-full bg-white/25"
            />
            <span className="font-mono text-[10px] tracking-[0.2em] text-white/70">
              {step.number}
            </span>
            <span className="font-medium">{step.title}</span>
          </li>
        ))}
      </ol>
    </figure>
  );
}

import Link from "next/link";
import { LOOP_STEPS } from "@/lib/marketing";

/** The seven-step loop as a numbered timeline. Compact on phones. */
export function LoopTimeline() {
  return (
    <section
      aria-labelledby="how-it-works-title"
      className="mx-auto w-full max-w-6xl px-5 pb-16 sm:px-8 sm:pb-24"
      id="how-it-works"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2
            className="text-2xl font-semibold tracking-tight text-white sm:text-3xl"
            id="how-it-works-title"
          >
            Seven steps. Every task. Nothing skips.
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-white sm:text-base">
            The same loop for a brand-new app and for an existing repo.
          </p>
        </div>
        <Link
          className="text-sm text-white underline decoration-white/40 underline-offset-4 transition hover:decoration-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
          href="/how-it-works"
        >
          Read how it works
        </Link>
      </div>
      <ol className="relative mt-8 flex max-w-3xl flex-col gap-3 border-l border-white/15 pl-5 sm:gap-4 sm:pl-7">
        {LOOP_STEPS.map((step) => (
          <li className="relative flex flex-col gap-1" key={step.number}>
            <span
              aria-hidden="true"
              className="absolute top-2 -left-[27px] size-3 rounded-full border border-[color:var(--brand-gold)] bg-[#07040c] sm:-left-[35px]"
            />
            <div className="flex flex-wrap items-baseline gap-3">
              <span className="font-mono text-xs tracking-[0.3em] text-white/85">{step.number}</span>
              <h3 className="text-lg font-medium text-white">{step.title}</h3>
            </div>
            <p className="text-sm leading-6 text-white">{step.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  EDGE_ITEMS,
  FAQ_ITEMS,
  FREE_BETA_FLAG,
  LOOP_STEPS,
  REPO_MODE_STEPS,
} from "@/lib/marketing";
import {
  PRICING_NOTE,
  PRICING_PLANS,
  formatMonthlyPrice,
  formatYearlyPrice,
} from "@/lib/pricing";

const cardClass =
  "flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-sm";

export default function LandingPage() {
  return (
    <main className="flex flex-1 flex-col">
      <section className="mx-auto w-full max-w-6xl px-5 pt-14 pb-16 sm:px-8 sm:pt-24 sm:pb-24">
        <p className="section-label text-[11px] font-medium tracking-[0.4em] uppercase">
          AI coding agent
        </p>
        <h1 className="mt-4 text-4xl font-semibold tracking-tight break-words text-white sm:text-6xl">
          Toby the Coder
        </h1>
        <p className="mt-4 max-w-2xl text-xl font-medium text-white sm:text-2xl">
          Builds and fixes software from plain English.
        </p>
        <p className="mt-5 max-w-2xl text-base leading-7 text-white sm:text-lg">
          Say what you want built or what is broken. Toby plans it, writes the code, runs it, tests it
          and fixes what fails before it calls the job done. A brand-new app or an existing repo — same
          loop either way.
        </p>
        <div className="mt-8 flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <Button asChild className="w-full sm:w-auto" size="lg">
            <Link href="/chat">Build something new</Link>
          </Button>
          <Button
            asChild
            className="w-full border-white/25 bg-transparent text-white hover:bg-white/10 hover:text-white sm:w-auto"
            size="lg"
            variant="outline"
          >
            <Link href="/repo-mode">Fix my repo</Link>
          </Button>
          <Link
            className="rounded-full px-3 py-3 text-center text-sm text-white underline decoration-white/40 underline-offset-4 transition hover:decoration-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
            href="/signup"
          >
            Create a free account
          </Link>
        </div>
        <p className="mt-4 max-w-2xl text-sm leading-6 text-white">
          {FREE_BETA_FLAG} Build something new opens the workspace; repo fixes happen on GitHub next to
          your code.
        </p>
      </section>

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
              The loop
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-white sm:text-base">
              Every task runs the same seven steps. Nothing gets called done until the tests pass.
            </p>
          </div>
          <Link
            className="text-sm text-white underline decoration-white/40 underline-offset-4 transition hover:decoration-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
            href="/how-it-works"
          >
            Read how it works
          </Link>
        </div>
        <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {LOOP_STEPS.map((step) => (
            <li className={cardClass} key={step.number}>
              <span className="font-mono text-xs tracking-[0.3em] text-white">{step.number}</span>
              <h3 className="text-lg font-medium text-white">{step.title}</h3>
              <p className="text-sm leading-6 text-white">{step.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section
        aria-labelledby="edge-title"
        className="mx-auto w-full max-w-6xl px-5 pb-16 sm:px-8 sm:pb-24"
        id="edge"
      >
        <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl" id="edge-title">
          The Edge
        </h2>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-white sm:text-base">
          Five things that make Toby worth handing a real job. Each card says where it stands today.
        </p>
        <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {EDGE_ITEMS.map((item) => (
            <li className={cardClass} key={item.title}>
              <span className="w-fit rounded-full border border-[color:var(--brand-gold)]/40 bg-[color:var(--brand-gold)]/10 px-3 py-1 text-[10px] font-medium tracking-[0.25em] text-white uppercase">
                {item.status}
              </span>
              <h3 className="text-base font-medium text-white">{item.title}</h3>
              <p className="text-sm leading-6 text-white">{item.body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section
        aria-labelledby="repo-mode-title"
        className="mx-auto w-full max-w-6xl px-5 pb-16 sm:px-8 sm:pb-24"
        id="repo-mode"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2
              className="text-2xl font-semibold tracking-tight text-white sm:text-3xl"
              id="repo-mode-title"
            >
              Repo mode
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-white sm:text-base">
              Toby works where your code already lives. No export, no pasting files into a chat box.
            </p>
          </div>
          <Link
            className="text-sm text-white underline decoration-white/40 underline-offset-4 transition hover:decoration-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
            href="/repo-mode"
          >
            Read the repo mode guide
          </Link>
        </div>
        <ol className="mt-8 grid max-w-4xl gap-4 sm:grid-cols-2">
          {REPO_MODE_STEPS.map((step) => (
            <li className={cardClass} key={step.number}>
              <span className="font-mono text-xs tracking-[0.3em] text-white">{step.number}</span>
              <h3 className="text-lg font-medium text-white">{step.title}</h3>
              <p className="text-sm leading-6 text-white">{step.body}</p>
            </li>
          ))}
        </ol>
        <p className="mt-6 max-w-2xl text-sm leading-6 text-white">
          Repo work needs owner, member or collaborator access to the repository. Anything else, Toby
          stops and says so instead of asking for a token. New branches and pull requests only — main is
          never pushed.
        </p>
      </section>

      <section
        aria-labelledby="pricing-title"
        className="mx-auto w-full max-w-6xl px-5 pb-16 sm:px-8 sm:pb-24"
        id="pricing"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2
              className="text-2xl font-semibold tracking-tight text-white sm:text-3xl"
              id="pricing-title"
            >
              Pricing
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-white sm:text-base">{PRICING_NOTE}</p>
          </div>
          <Link
            className="text-sm text-white underline decoration-white/40 underline-offset-4 transition hover:decoration-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
            href="/pricing"
          >
            Compare plans
          </Link>
        </div>
        <ul className="mt-8 grid gap-4 sm:grid-cols-3">
          {PRICING_PLANS.map((plan) => (
            <li
              className={`flex flex-col rounded-2xl border p-6 backdrop-blur-sm ${
                plan.featured
                  ? "bg-[color:var(--brand-purple)]/[0.14] shadow-[0_0_70px_-30px_rgba(106,63,160,0.9)] ring-1 ring-[color:var(--brand-purple)]/60"
                  : "border-white/10 bg-white/[0.04]"
              }`}
              key={plan.name}
            >
              <h3 className="text-lg font-medium text-white">{plan.name}</h3>
              <p className="mt-4 flex items-baseline gap-1 text-white">
                <span className="text-4xl font-semibold tracking-tight sm:text-5xl">
                  {formatMonthlyPrice(plan)}
                </span>
                <span className="text-sm">/mo</span>
              </p>
              <p className="mt-1 text-sm leading-6 text-white">
                or {formatYearlyPrice(plan)} a year — {plan.yearlyNote}
              </p>
              <p className="mt-4 text-sm leading-6 text-white">{plan.detail}</p>
              <Button asChild className="mt-6 w-full" size="lg">
                <Link href={plan.ctaHref}>{plan.ctaLabel}</Link>
              </Button>
            </li>
          ))}
        </ul>
      </section>

      <section
        aria-labelledby="faq-title"
        className="mx-auto w-full max-w-4xl px-5 pb-16 sm:px-8 sm:pb-24"
        id="faq"
      >
        <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl" id="faq-title">
          Questions, answered
        </h2>
        <p className="mt-3 text-sm leading-6 text-white sm:text-base">
          Straight answers about what Toby does, what it costs and what it will not do.
        </p>
        <div className="mt-8 flex flex-col gap-3">
          {FAQ_ITEMS.map((item) => (
            <details
              className="group rounded-2xl border border-white/10 bg-white/[0.04] p-5 open:bg-white/[0.06]"
              key={item.question}
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-lg text-base font-medium text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[color:var(--brand-gold)]">
                <span>{item.question}</span>
                <span
                  aria-hidden="true"
                  className="shrink-0 font-mono text-lg text-white transition group-open:rotate-45"
                >
                  +
                </span>
              </summary>
              <p className="mt-3 text-sm leading-6 text-white">{item.answer}</p>
            </details>
          ))}
        </div>
      </section>

      <section
        aria-labelledby="final-cta-title"
        className="mx-auto w-full max-w-6xl px-5 pb-20 sm:px-8 sm:pb-28"
      >
        <div className="rounded-3xl border border-[color:var(--brand-gold)]/30 bg-[linear-gradient(135deg,rgba(106,63,160,0.35),rgba(18,10,29,0.9))] p-7 sm:p-10">
          <h2
            className="text-2xl font-semibold tracking-tight text-white sm:text-3xl"
            id="final-cta-title"
          >
            Describe it. Toby builds it, runs it and tests it.
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-white sm:text-base">
            Start with a sentence in the workspace, or point Toby at a GitHub issue when your code lives
            in a repo. Free beta accounts get 10 messages a day.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Button asChild className="w-full sm:w-auto" size="lg">
              <Link href="/signup">Create a free account</Link>
            </Button>
            <Button
              asChild
              className="w-full border-white/25 bg-transparent text-white hover:bg-white/10 hover:text-white sm:w-auto"
              size="lg"
              variant="outline"
            >
              <Link href="/chat">Open the workspace</Link>
            </Button>
            <Button
              asChild
              className="w-full border-white/25 bg-transparent text-white hover:bg-white/10 hover:text-white sm:w-auto"
              size="lg"
              variant="outline"
            >
              <Link href="/contact">Ask a question</Link>
            </Button>
          </div>
        </div>
      </section>
    </main>
  );
}

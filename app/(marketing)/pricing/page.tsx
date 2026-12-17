import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { BETA_DAILY_MESSAGES } from "@/lib/marketing";
import {
  PRICING_NOTE,
  PRICING_PLANS,
  formatMonthlyPrice,
  formatYearlyPrice,
} from "@/lib/pricing";

export const metadata: Metadata = {
  description:
    "Toby the Coder pricing: free beta with 10 messages per day, and Solo, Studio and Agency plans for when billing opens. No card is collected today.",
  title: "Pricing",
};

const included = [
  "The full seven-step loop with at most eight fix loops",
  "Isolated sandbox with time, CPU, memory and network limits",
  "Live logs, stop button, project history and file download",
  "Proof receipts with test counts from each run",
  "Repo mode on a new branch with a pull request, never main",
];

export default function PricingPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-5 py-14 sm:px-8 sm:py-20">
      <p className="section-label text-[11px] font-medium tracking-[0.4em] uppercase">Pricing</p>
      <h1 className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight text-white sm:text-5xl">
        Free in beta. Clear plans after.
      </h1>
      <p className="mt-5 max-w-2xl text-base leading-7 text-white sm:text-lg">{PRICING_NOTE}</p>

      <div className="mt-8 rounded-2xl border border-[color:var(--brand-gold)]/40 bg-[color:var(--brand-gold)]/10 p-5 text-sm leading-6 text-white sm:p-6">
        <p className="font-medium">Billing is not open yet.</p>
        <p className="mt-1">
          Every account is on the free beta today: {BETA_DAILY_MESSAGES} messages per day per account,
          counted in UTC. No card is collected and no paid plan is charged. The plans below show the
          prices and daily limits planned for when billing opens.
        </p>
      </div>

      <section aria-labelledby="beta-title" className="mt-10">
        <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl" id="beta-title">
          Available now
        </h2>
        <div className="mt-6 rounded-2xl border border-[color:var(--brand-purple)]/60 bg-[color:var(--brand-purple)]/[0.14] p-6 shadow-[0_0_70px_-30px_rgba(106,63,160,0.9)] sm:p-8">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h3 className="text-xl font-medium text-white">Free beta</h3>
            <p className="flex items-baseline gap-1 text-white">
              <span className="text-4xl font-semibold tracking-tight sm:text-5xl">$0</span>
              <span className="text-sm">today</span>
            </p>
          </div>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-white">
            {BETA_DAILY_MESSAGES} messages per day per account, with every feature below included.
            Limits reset at midnight UTC.
          </p>
          <ul className="mt-5 grid gap-2 text-sm leading-6 text-white sm:grid-cols-2">
            {included.map((item) => (
              <li className="flex gap-2" key={item}>
                <span aria-hidden="true" className="text-[color:var(--brand-gold)]">
                  ✓
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Button asChild className="w-full sm:w-auto" size="lg">
              <Link href="/signup">Start free</Link>
            </Button>
            <Button
              asChild
              className="w-full border-white/25 bg-transparent text-white hover:bg-white/10 hover:text-white sm:w-auto"
              size="lg"
              variant="outline"
            >
              <Link href="/chat">Open the workspace</Link>
            </Button>
          </div>
        </div>
      </section>

      <section aria-labelledby="plans-title" className="mt-14">
        <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl" id="plans-title">
          Plans when billing opens
        </h2>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-white sm:text-base">
          These plans are not on sale yet. The buttons open the workspace on the free beta instead.
        </p>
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
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-lg font-medium text-white">{plan.name}</h3>
                <span className="rounded-full border border-white/20 px-2.5 py-0.5 text-[10px] font-medium tracking-[0.2em] text-white uppercase">
                  Planned
                </span>
              </div>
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
              <p className="mt-2 text-sm leading-6 text-white">
                Planned daily limit: {plan.dailyMessages.toLocaleString("en-US")} messages.
              </p>
              <Button asChild className="mt-6 w-full" size="lg">
                <Link href={plan.ctaHref}>{plan.ctaLabel}</Link>
              </Button>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="questions-title" className="mt-14 max-w-3xl">
        <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl" id="questions-title">
          Pricing questions
        </h2>
        <div className="mt-6 flex flex-col gap-3">
          <details className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
            <summary className="cursor-pointer text-base font-medium text-white">
              Do I pay anything today?
            </summary>
            <p className="mt-3 text-sm leading-6 text-white">
              No. Billing is not open. No card is collected and no plan is charged today.
            </p>
          </details>
          <details className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
            <summary className="cursor-pointer text-base font-medium text-white">
              What happens when I reach the daily limit?
            </summary>
            <p className="mt-3 text-sm leading-6 text-white">
              Sending pauses until midnight UTC, when the count resets. The usage meter in the workspace
              shows how many messages you have left.
            </p>
          </details>
          <details className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
            <summary className="cursor-pointer text-base font-medium text-white">
              Will my plan start charging me automatically later?
            </summary>
            <p className="mt-3 text-sm leading-6 text-white">
              No. There is no card on file to charge. Before any paid plan opens, the price and terms
              will be shown for you to accept first.
            </p>
          </details>
        </div>
      </section>

      <section className="mt-14 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <Button asChild className="w-full sm:w-auto" size="lg">
          <Link href="/signup">Create a free account</Link>
        </Button>
        <Button
          asChild
          className="w-full border-white/25 bg-transparent text-white hover:bg-white/10 hover:text-white sm:w-auto"
          size="lg"
          variant="outline"
        >
          <Link href="/how-it-works">How it works</Link>
        </Button>
        <Button
          asChild
          className="w-full border-white/25 bg-transparent text-white hover:bg-white/10 hover:text-white sm:w-auto"
          size="lg"
          variant="outline"
        >
          <Link href="/contact">Ask a question</Link>
        </Button>
      </section>
    </main>
  );
}

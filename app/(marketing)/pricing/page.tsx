import type { Metadata } from "next";
import Link from "next/link";
import { PricingCards } from "@/app/_components/marketing/pricing-cards";
import { Button } from "@/components/ui/button";
import { FAQ_ITEMS } from "@/lib/marketing";
import { PRICING_NOTE, PRICING_PLANS } from "@/lib/pricing";

export const metadata: Metadata = {
  description:
    "Toby the Coder pricing: Solo $19 a month or $190 a year, Studio $49 a month or $490 a year, Agency $149 a month or $1,490 a year. Yearly billing gives 2 months free.",
  title: "Pricing",
  alternates: { canonical: "/pricing" },
};

export const revalidate = 3600;

const included = [
  "The full seven-step loop with at most eight fix loops",
  "Isolated sandbox with time, CPU, memory and network limits",
  "Live logs, stop button, project history and file download",
  "Proof receipts with test counts from each run",
  "Repo mode on a new branch with a pull request, never main",
];

export default function PricingPage() {
  const pricingQuestions = FAQ_ITEMS.filter(
    (item) =>
      item.question === "What does it cost right now?" ||
      item.question === "When is a task called done?" ||
      item.question === "Can I stop a run?",
  );

  return (
    <main className="mx-auto w-full max-w-6xl px-5 py-14 sm:px-8 sm:py-20">
      <p className="section-label text-[11px] font-medium tracking-[0.4em] uppercase">Pricing</p>
      <h1 className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight text-white sm:text-5xl">
        Three plans. One loop that tests its work.
      </h1>
      <p className="mt-5 max-w-2xl text-base leading-7 text-white sm:text-lg">{PRICING_NOTE}</p>

      <section aria-labelledby="plans-title" className="mt-10">
        <h2 className="sr-only" id="plans-title">
          Plans
        </h2>
        <PricingCards plans={PRICING_PLANS} />
      </section>

      <section aria-labelledby="included-title" className="mt-14 max-w-3xl">
        <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl" id="included-title">
          Included with every plan
        </h2>
        <ul className="mt-5 grid gap-2 text-sm leading-6 text-white sm:text-base">
          {included.map((item) => (
            <li className="flex gap-2" key={item}>
              <span aria-hidden="true" className="text-[color:var(--brand-gold)]">
                ✓
              </span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="questions-title" className="mt-14 max-w-3xl">
        <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl" id="questions-title">
          Pricing questions
        </h2>
        <div className="mt-6 flex flex-col gap-3">
          {pricingQuestions.map((item) => (
            <details className="rounded-2xl border border-white/10 bg-white/[0.04] p-5" key={item.question}>
              <summary className="cursor-pointer text-base font-medium text-white">
                {item.question}
              </summary>
              <p className="mt-3 text-sm leading-6 text-white">{item.answer}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="mt-14 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <Button asChild className="w-full sm:w-auto" size="lg">
          <Link href="/chat">Start a task</Link>
        </Button>
        <Button
          asChild
          className="w-full border-white/25 bg-transparent text-white hover:bg-white/10 hover:text-white sm:w-auto"
          size="lg"
          variant="outline"
        >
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

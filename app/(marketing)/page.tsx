import Link from "next/link";
import { AudienceRow } from "@/app/_components/marketing/audience-row";
import { EdgeCards } from "@/app/_components/marketing/edge-cards";
import { HeroTerminal } from "@/app/_components/marketing/hero-terminal";
import { LoopTimeline } from "@/app/_components/marketing/loop-timeline";
import { PricingCards } from "@/app/_components/marketing/pricing-cards";
import { ReceiptCard } from "@/app/_components/marketing/receipt-card";
import { ReceiptSection } from "@/app/_components/marketing/receipt-section";
import { RepoModeSteps } from "@/app/_components/marketing/repo-mode-steps";
import { Button } from "@/components/ui/button";
import { getNewestVerifiedReceipt, type Receipt } from "@/lib/db";
import { CLOSING, FAQ_ITEMS, HERO, RECEIPT_STRIP_NOTE } from "@/lib/marketing";
import { PRICING_NOTE, PRICING_PLANS } from "@/lib/pricing";

// The sample receipt is read from the store on each request, so the strip can
// never show a receipt that is no longer there.
export const dynamic = "force-dynamic";

async function loadSampleReceipt(): Promise<Receipt | null> {
  try {
    return await getNewestVerifiedReceipt();
  } catch {
    return null;
  }
}

export default async function LandingPage() {
  const receipt = await loadSampleReceipt();
  const receiptHref = receipt ? `/receipts/${encodeURIComponent(receipt.shareToken)}` : "#receipts";

  return (
    <main className="flex flex-1 flex-col">
      <section className="mx-auto grid w-full max-w-6xl gap-10 px-5 pt-12 pb-12 sm:px-8 sm:pt-20 sm:pb-16 lg:grid-cols-[1.15fr_1fr] lg:items-center">
        <div>
          <p className="section-label text-[11px] font-medium tracking-[0.4em] uppercase">
            {HERO.eyebrow}
          </p>
          <h1 className="mt-4 text-4xl font-semibold tracking-tight break-words text-white sm:text-5xl lg:text-6xl">
            {HERO.title}
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-white sm:text-lg">{HERO.body}</p>
          <div className="mt-8 flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <Button asChild className="w-full sm:w-auto" size="lg">
              <Link href="/chat">{HERO.primaryCta}</Link>
            </Button>
            <Button
              asChild
              className="w-full border-white/25 bg-transparent text-white hover:bg-white/10 hover:text-white sm:w-auto"
              size="lg"
              variant="outline"
            >
              <Link href={receiptHref}>{HERO.secondaryCta}</Link>
            </Button>
          </div>
        </div>
        <HeroTerminal />
      </section>

      <section
        aria-labelledby="receipt-strip-title"
        className="mx-auto w-full max-w-6xl px-5 pb-16 sm:px-8 sm:pb-24"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2
              className="text-xl font-semibold tracking-tight text-white sm:text-2xl"
              id="receipt-strip-title"
            >
              {RECEIPT_STRIP_NOTE}
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-white">
              Every finished job gets a proof receipt with test totals read from that run.
              {receipt ? " This one is public — open it and check." : ""}
            </p>
          </div>
          <Link
            className="text-sm text-white underline decoration-white/40 underline-offset-4 transition hover:decoration-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
            href="#receipts"
          >
            How receipts work
          </Link>
        </div>
        <div className="mt-6">
          {receipt ? (
            <ReceiptCard href={receiptHref} receipt={receipt} />
          ) : (
            <p className="rounded-2xl border border-white/15 bg-white/[0.04] p-5 text-sm leading-6 text-white sm:p-6">
              No public verified receipt is on record yet. When a task passes its tests, its receipt
              appears on a public page you can check.
            </p>
          )}
        </div>
      </section>

      <AudienceRow />
      <LoopTimeline />
      <ReceiptSection receipt={receipt} />
      <RepoModeSteps />
      <EdgeCards />

      <section
        aria-labelledby="pricing-title"
        className="mx-auto w-full max-w-6xl scroll-mt-20 px-5 pb-16 sm:px-8 sm:pb-24"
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
        <div className="mt-8">
          <PricingCards plans={PRICING_PLANS} />
        </div>
      </section>

      <section
        aria-labelledby="faq-title"
        className="mx-auto w-full max-w-4xl scroll-mt-20 px-5 pb-16 sm:px-8 sm:pb-24"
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
            {CLOSING.title}
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-white sm:text-base">{CLOSING.body}</p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Button asChild className="w-full sm:w-auto" size="lg">
              <Link href="/signup">{CLOSING.primaryCta}</Link>
            </Button>
            <Button
              asChild
              className="w-full border-white/25 bg-transparent text-white hover:bg-white/10 hover:text-white sm:w-auto"
              size="lg"
              variant="outline"
            >
              <Link href="/chat">{CLOSING.secondaryCta}</Link>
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

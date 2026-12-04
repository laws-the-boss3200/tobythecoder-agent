import Link from "next/link";
import { Button } from "@/components/ui/button";

const STEPS = [
  {
    number: "01",
    title: "Bring your sources",
    body: "Ask a question, or hand over a URL, a PDF, an RSS feed or a note. Tobythecoder reads the material instead of guessing from memory.",
  },
  {
    number: "02",
    title: "Every claim gets checked",
    body: "The draft answer is split into individual claims. Each claim has to hold up against at least two independent sources before it survives.",
  },
  {
    number: "03",
    title: "You get the receipts",
    body: "What is left is an answer with its citations attached — and a clear flag on anything that could not be verified.",
  },
] as const;

const AUDIENCE = [
  {
    title: "Researchers",
    body: "Notes and literature reviews where a citation has to survive a reviewer, not just a plausibility check.",
  },
  {
    title: "Analysts and writers",
    body: "Briefs and reports that quote numbers, so every figure carries the source it came from.",
  },
  {
    title: "Teams auditing AI",
    body: "A second pass over answers produced elsewhere, with the unsupported parts called out instead of smoothed over.",
  },
] as const;

export default function LandingPage() {
  return (
    <main className="flex flex-1 flex-col">
      <section className="mx-auto w-full max-w-6xl px-5 pt-14 pb-16 sm:px-8 sm:pt-24 sm:pb-24">
        <p className="text-[11px] font-medium tracking-[0.4em] text-cyan-300/90 uppercase">
          AI verification agent
        </p>
        <h1 className="mt-4 text-4xl font-semibold tracking-tight break-words text-white sm:text-6xl">
          Tobythecoder
        </h1>
        <p className="mt-5 max-w-2xl text-base leading-7 text-slate-300 sm:text-lg">
          Tobythecoder turns your sources into answers you can defend: it breaks every reply into
          individual claims and checks each one against at least two independent sources before you
          rely on it.
        </p>
        <div className="mt-8 flex flex-col items-start gap-4 sm:flex-row sm:items-center">
          <Button asChild className="w-full sm:w-auto" size="lg">
            <Link href="/login">Create your account</Link>
          </Button>
          <p className="text-sm text-slate-400">
            Sign in with the account you already have — it takes seconds.
          </p>
        </div>
      </section>

      <section
        aria-labelledby="how-it-works-title"
        className="mx-auto w-full max-w-6xl px-5 pb-16 sm:px-8 sm:pb-24"
        id="how-it-works"
      >
        <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl" id="how-it-works-title">
          How it works
        </h2>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-400 sm:text-base">
          Three steps, in order. Nothing is published until the check in step two passes.
        </p>
        <ol className="mt-8 grid gap-4 sm:grid-cols-3">
          {STEPS.map((step) => (
            <li
              className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-sm"
              key={step.number}
            >
              <span className="font-mono text-xs tracking-[0.3em] text-cyan-300/90">
                {step.number}
              </span>
              <h3 className="text-lg font-medium text-white">{step.title}</h3>
              <p className="text-sm leading-6 text-slate-300">{step.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="who-its-for" className="mx-auto w-full max-w-6xl px-5 pb-16 sm:px-8 sm:pb-24">
        <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl" id="who-its-for">
          Who it is for
        </h2>
        <ul className="mt-8 grid gap-4 sm:grid-cols-3">
          {AUDIENCE.map((item) => (
            <li
              className="flex flex-col gap-2 rounded-2xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-sm"
              key={item.title}
            >
              <h3 className="text-base font-medium text-white">{item.title}</h3>
              <p className="text-sm leading-6 text-slate-300">{item.body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mx-auto w-full max-w-6xl px-5 pb-20 sm:px-8 sm:pb-28">
        <div className="flex flex-col items-start gap-5 rounded-3xl border border-cyan-300/20 bg-cyan-500/[0.06] p-6 shadow-[0_0_70px_-30px_rgba(56,189,248,0.8)] sm:flex-row sm:items-center sm:justify-between sm:p-10">
          <div className="min-w-0">
            <h2 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">
              Start with one question
            </h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">
              Bring a claim you are unsure about. Tobythecoder will tell you what holds up, what does
              not, and which source says so.
            </p>
          </div>
          <Button asChild className="w-full shrink-0 sm:w-auto" size="lg">
            <Link href="/login">Create your account</Link>
          </Button>
        </div>
      </section>
    </main>
  );
}

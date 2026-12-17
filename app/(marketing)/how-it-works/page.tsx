import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { FREE_BETA_FLAG, LOOP_STEPS, SANDBOX_LIMITS } from "@/lib/marketing";

export const metadata: Metadata = {
  description:
    "How Toby the Coder works: seven steps from plain English to tested code, at most eight fix loops, and an isolated sandbox with time, memory, network and spend limits.",
  title: "How it works",
};

const cardClass =
  "flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-sm";

export default function HowItWorksPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-5 py-14 sm:px-8 sm:py-20">
      <p className="section-label text-[11px] font-medium tracking-[0.4em] uppercase">How it works</p>
      <h1 className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight text-white sm:text-5xl">
        The loop is the product.
      </h1>
      <p className="mt-5 max-w-2xl text-base leading-7 text-white sm:text-lg">
        Toby the Coder takes a plain-English request — a new app, a bug, a feature — and runs the same
        seven steps every time. Nothing is called done until the tests pass.
      </p>
      <p className="mt-4 max-w-2xl text-sm leading-6 text-white">{FREE_BETA_FLAG}</p>

      <section aria-labelledby="steps-title" className="mt-14">
        <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl" id="steps-title">
          Seven steps, in order
        </h2>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-white sm:text-base">
          The step Toby is on is shown while it works, and the live log streams what is happening as it
          happens. You can press Stop at any time.
        </p>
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

      <section aria-labelledby="fix-loops-title" className="mt-14">
        <h2
          className="text-2xl font-semibold tracking-tight text-white sm:text-3xl"
          id="fix-loops-title"
        >
          Fix loops stop at eight
        </h2>
        <div className="mt-4 flex max-w-3xl flex-col gap-3 text-sm leading-7 text-white sm:text-base">
          <p>
            When a test fails, Toby reads the failure, fixes the cause, and runs the check again. That
            is one fix loop. It can repeat the loop up to eight times in a task.
          </p>
          <p>
            If the tests still fail after the eighth loop, Toby stops and says what is stuck, what it
            tried and what it recommends. It never shows a success message to cover a failing test.
            When a task finishes, the proof receipt records what changed and the pass and fail counts
            taken from the test output in that run.
          </p>
        </div>
      </section>

      <section aria-labelledby="sandbox-title" className="mt-14">
        <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl" id="sandbox-title">
          Every run is isolated
        </h2>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-white sm:text-base">
          Code runs in its own sandbox, not on your machine and not on the web server.
        </p>
        <dl className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SANDBOX_LIMITS.map((limit) => (
            <div className={cardClass} key={limit.label}>
              <dt className="text-xs font-medium tracking-[0.2em] text-white/85 uppercase">
                {limit.label}
              </dt>
              <dd className="text-lg font-medium text-white">{limit.value}</dd>
              <dd className="text-sm leading-6 text-white">{limit.detail}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-6 max-w-3xl text-sm leading-6 text-white">
          Sandboxes cannot read another account&apos;s data. Server secrets are not placed inside them.
          For repo work, a GitHub App token scoped to that one repository is exchanged at the network
          firewall for one command at a time and then cleared.
        </p>
      </section>

      <section aria-labelledby="workspace-title" className="mt-14">
        <h2
          className="text-2xl font-semibold tracking-tight text-white sm:text-3xl"
          id="workspace-title"
        >
          What you get in the workspace
        </h2>
        <ul className="mt-6 grid gap-4 sm:grid-cols-2">
          {[
            ["Live logs", "Plan, commands, file writes, test runs and errors stream while the turn runs."],
            ["Stop button", "Send turns into Stop while a turn is running, so you can halt a run."],
            ["Project history", "Every saved chat is listed in the Projects page for your account only."],
            ["Files", "Uploaded files can be viewed and downloaded from the chat and from Projects."],
            ["Proof receipts", "Finished turns get a plain-English receipt with the test counts from that run."],
            ["Usage limits", `Free beta accounts get 10 messages per day, counted in UTC; the usage meter shows what is left.`],
          ].map(([title, body]) => (
            <li className={cardClass} key={title}>
              <h3 className="text-base font-medium text-white">{title}</h3>
              <p className="text-sm leading-6 text-white">{body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-14 rounded-3xl border border-[color:var(--brand-gold)]/30 bg-[linear-gradient(135deg,rgba(106,63,160,0.35),rgba(18,10,29,0.9))] p-7 sm:p-10">
        <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
          Try it on a sentence
        </h2>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-white sm:text-base">
          Create a free account, type what you want built or fixed, and watch the loop run.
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
            <Link href="/repo-mode">See repo mode</Link>
          </Button>
          <Button
            asChild
            className="w-full border-white/25 bg-transparent text-white hover:bg-white/10 hover:text-white sm:w-auto"
            size="lg"
            variant="outline"
          >
            <Link href="/pricing">See pricing</Link>
          </Button>
        </div>
      </section>
    </main>
  );
}

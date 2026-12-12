import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  PRICING_NOTE,
  PRICING_PLANS,
  formatMonthlyPrice,
  formatYearlyPrice,
} from "@/lib/pricing";

const LOOP = [
  {
    number: "01",
    title: "Understand",
    body: "Toby restates the request in one or two sentences. If it is unclear it asks up to three questions, then moves.",
  },
  {
    number: "02",
    title: "Plan",
    body: "A numbered plan with a one-line success check for every step, on screen while the work runs.",
  },
  {
    number: "03",
    title: "Build",
    body: "Code is written in small steps and saved as it goes. Files that do not need to change are left alone.",
  },
  {
    number: "04",
    title: "Run",
    body: "The project is installed, built and started in an isolated sandbox, never on your machine.",
  },
  {
    number: "05",
    title: "Test",
    body: "The project's own tests run, new tests cover what was added, and the app gets used the way a real user would.",
  },
  {
    number: "06",
    title: "Fix",
    body: "A failure is read, the cause is fixed, the check reruns. Eight loops max, then Toby stops and says exactly what is stuck.",
  },
  {
    number: "07",
    title: "Deliver",
    body: "New builds hand back a preview and the file tree. Repo work hands back a pull request and a summary of what changed.",
  },
] as const;

const EDGE = [
  {
    status: "Rule",
    title: "Toby Never Ships Broken",
    body: "No success message unless the tests passed in that run. Anything stuck is reported as stuck, with what Toby tried and what it recommends.",
  },
  {
    status: "Live",
    title: "Live Build Theater",
    body: "The workspace streams the plan, the files, the test runs and the errors as they happen, with one calm line on what Toby is doing and why.",
  },
  {
    status: "Live",
    title: "The Big Boss Voice",
    body: "Short sentences, zero corporate fluff. If a request is a bad idea, Toby says so and offers the better move before writing a line.",
  },
  {
    status: "Next",
    title: "Proof Receipts",
    body: "A plain-English page for every finished task: what changed, every test that ran, the pass and fail counts, screenshots, and a shareable link.",
  },
  {
    status: "Next",
    title: "Toby Remembers Your Project",
    body: "Per-repo memory of the stack, the conventions, past decisions and the things you said never to touch, read before every task.",
  },
] as const;

const REPO_MODE = [
  {
    number: "01",
    title: "Bring the repo",
    body: "Mention @tobythecoder in an issue or a pull request comment on a repo you own or contribute to.",
  },
  {
    number: "02",
    title: "Toby maps it",
    body: "Language, framework, install, run and test commands, and the exact code that matters. No guessing.",
  },
  {
    number: "03",
    title: "The change lands",
    body: "Work happens on a new branch, and the project's tests run before and after the change.",
  },
  {
    number: "04",
    title: "You get the pull request",
    body: "A PR that says what changed, what was tested, and what could not be verified. Main is never pushed.",
  },
] as const;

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
        <div className="mt-8 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
          <Button asChild className="w-full sm:w-auto" size="lg">
            <Link href="/chat">Build something new</Link>
          </Button>
          <Button
            asChild
            className="w-full border-white/25 bg-transparent text-white hover:bg-white/10 hover:text-white sm:w-auto"
            size="lg"
            variant="outline"
          >
            <Link href="#repo-mode">Fix my repo</Link>
          </Button>
        </div>
        <p className="mt-4 text-sm text-white">
          Build something new opens the workspace. Repo fixes run in GitHub, next to your code.
        </p>
      </section>

      <section
        aria-labelledby="how-it-works-title"
        className="mx-auto w-full max-w-6xl px-5 pb-16 sm:px-8 sm:pb-24"
        id="how-it-works"
      >
        <h2
          className="text-2xl font-semibold tracking-tight text-white sm:text-3xl"
          id="how-it-works-title"
        >
          The loop
        </h2>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-white sm:text-base">
          Every task runs the same seven steps. Nothing gets called done until the tests pass.
        </p>
        <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {LOOP.map((step) => (
            <li
              className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-sm"
              key={step.number}
            >
              <span className="font-mono text-xs tracking-[0.3em] text-white">
                {step.number}
              </span>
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
          {EDGE.map((item) => (
            <li
              className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-sm"
              key={item.title}
            >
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
        <h2
          className="text-2xl font-semibold tracking-tight text-white sm:text-3xl"
          id="repo-mode-title"
        >
          Repo mode
        </h2>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-white sm:text-base">
          Toby works where your code already lives. No export, no pasting files into a chat box.
        </p>
        <ol className="mt-8 grid max-w-4xl gap-4 sm:grid-cols-2">
          {REPO_MODE.map((step) => (
            <li
              className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-sm"
              key={step.number}
            >
              <span className="font-mono text-xs tracking-[0.3em] text-white">
                {step.number}
              </span>
              <h3 className="text-lg font-medium text-white">{step.title}</h3>
              <p className="text-sm leading-6 text-white">{step.body}</p>
            </li>
          ))}
        </ol>
        <p className="mt-6 max-w-2xl text-sm leading-6 text-white">
          Repo work needs owner, member or collaborator access to the repository. Anything else, Toby
          stops and says so instead of asking for a token.
        </p>
      </section>

      <section
        aria-labelledby="pricing-title"
        className="mx-auto w-full max-w-6xl px-5 pb-20 sm:px-8 sm:pb-28"
        id="pricing"
      >
        <h2
          className="text-2xl font-semibold tracking-tight text-white sm:text-3xl"
          id="pricing-title"
        >
          Pricing
        </h2>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-white sm:text-base">
          {PRICING_NOTE}
        </p>
        <ul className="mt-8 grid gap-4 sm:grid-cols-3">
          {PRICING_PLANS.map((plan) => (
            <li
              className={`flex flex-col rounded-2xl border p-6 backdrop-blur-sm ${
                plan.featured
                  ? "ring-1 ring-[color:var(--brand-purple)]/60 bg-[color:var(--brand-purple)]/[0.14] shadow-[0_0_70px_-30px_rgba(106,63,160,0.9)]"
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
    </main>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { FREE_BETA_FLAG, REPO_MODE_STEPS } from "@/lib/marketing";

export const metadata: Metadata = {
  description:
    "Repo mode works on your existing GitHub repository: a new branch, tests before and after, and a pull request. It never pushes to main.",
  title: "Repo mode",
};

const cardClass =
  "flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-sm";

export default function RepoModePage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-5 py-14 sm:px-8 sm:py-20">
      <p className="section-label text-[11px] font-medium tracking-[0.4em] uppercase">Repo mode</p>
      <h1 className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight text-white sm:text-5xl">
        Work where your code already lives.
      </h1>
      <p className="mt-5 max-w-2xl text-base leading-7 text-white sm:text-lg">
        Mention Toby on a GitHub issue or pull request. Toby maps the repo, makes the change on a new
        branch, runs the project&apos;s tests, and opens a pull request for you to review.
      </p>
      <p className="mt-4 max-w-2xl text-sm leading-6 text-white">{FREE_BETA_FLAG}</p>

      <section aria-labelledby="flow-title" className="mt-14">
        <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl" id="flow-title">
          How repo mode runs
        </h2>
        <ol className="mt-8 grid max-w-4xl gap-4 sm:grid-cols-2">
          {REPO_MODE_STEPS.map((step) => (
            <li className={cardClass} key={step.number}>
              <span className="font-mono text-xs tracking-[0.3em] text-white">{step.number}</span>
              <h3 className="text-lg font-medium text-white">{step.title}</h3>
              <p className="text-sm leading-6 text-white">{step.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="rules-title" className="mt-14">
        <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl" id="rules-title">
          The rules Toby cannot break
        </h2>
        <ul className="mt-8 grid gap-4 sm:grid-cols-2">
          <li className={cardClass}>
            <h3 className="text-base font-medium text-white">Never pushes to main</h3>
            <p className="text-sm leading-6 text-white">
              Every repo task works on a new branch and opens a pull request. The command guard refuses
              pushes to main, master or trunk, and refuses HEAD or wildcard destinations that could
              resolve to them.
            </p>
          </li>
          <li className={cardClass}>
            <h3 className="text-base font-medium text-white">Never force-pushes</h3>
            <p className="text-sm leading-6 text-white">
              Force pushes, mirror pushes and all-branch pushes are refused. A pull request must name a
              non-protected head branch explicitly. Merging is left to a person.
            </p>
          </li>
          <li className={cardClass}>
            <h3 className="text-base font-medium text-white">Scoped to one repository</h3>
            <p className="text-sm leading-6 text-white">
              Repo work runs only in the repository where you mention Toby. A GitHub App token for that
              one repository is exchanged at the network firewall for one command at a time. The guard
              refuses commands aimed at any other repository.
            </p>
          </li>
          <li className={cardClass}>
            <h3 className="text-base font-medium text-white">Tests before the pull request</h3>
            <p className="text-sm leading-6 text-white">
              The project&apos;s own checks run in an isolated sandbox with time, CPU, memory and
              network limits. The pull request says what changed, what was tested, and what could not be
              verified.
            </p>
          </li>
        </ul>
      </section>

      <section className="mt-14 rounded-2xl border border-white/10 bg-white/[0.04] p-6 sm:p-8">
        <h2 className="text-xl font-medium text-white">How to start a repo task</h2>
        <ol className="mt-4 flex list-decimal flex-col gap-3 pl-5 text-sm leading-6 text-white marker:text-[color:var(--brand-gold)] sm:text-base">
          <li>Open an issue or a pull request comment on a repository you have access to.</li>
          <li>
            Describe the fix or feature in plain English and mention{" "}
            <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-sm">@tobythecoder</code>.
          </li>
          <li>
            Watch for the new branch and pull request. Review the summary, check the tests, and merge it
            yourself when you are happy.
          </li>
        </ol>
        <p className="mt-4 text-sm leading-6 text-white">
          New to Toby? Start in the workspace with a sentence, then connect GitHub from the{" "}
          <Link className="underline underline-offset-4" href="/settings/connections">
            Connections page
          </Link>{" "}
          when you are ready.
        </p>
      </section>

      <section className="mt-10 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <Button asChild className="w-full sm:w-auto" size="lg">
          <Link href="/signup">Create a free account</Link>
        </Button>
        <Button
          asChild
          className="w-full border-white/25 bg-transparent text-white hover:bg-white/10 hover:text-white sm:w-auto"
          size="lg"
          variant="outline"
        >
          <Link href="/how-it-works">How the loop works</Link>
        </Button>
        <Button
          asChild
          className="w-full border-white/25 bg-transparent text-white hover:bg-white/10 hover:text-white sm:w-auto"
          size="lg"
          variant="outline"
        >
          <Link href="/pricing">See pricing</Link>
        </Button>
      </section>
    </main>
  );
}

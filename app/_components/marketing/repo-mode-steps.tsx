import Link from "next/link";
import { REPO_MODE_EXAMPLE, REPO_MODE_RULES, REPO_MODE_STEPS } from "@/lib/marketing";

const cardClass =
  "flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-sm";

/** Repo mode: the four steps, a real issue example and the rules. */
export function RepoModeSteps() {
  return (
    <section
      aria-labelledby="repo-mode-title"
      className="mx-auto w-full max-w-6xl scroll-mt-20 px-5 pb-16 sm:px-8 sm:pb-24"
      id="repo-mode"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2
            className="text-2xl font-semibold tracking-tight text-white sm:text-3xl"
            id="repo-mode-title"
          >
            Toby works where your code already lives.
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-white sm:text-base">
            No export, no pasting files into a chat box. Mention Toby in an issue or pull request
            comment.
          </p>
        </div>
        <Link
          className="text-sm text-white underline decoration-white/40 underline-offset-4 transition hover:decoration-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
          href="/repo-mode"
        >
          Read the repo mode guide
        </Link>
      </div>
      <ol className="mt-8 grid gap-4 sm:grid-cols-2">
        {REPO_MODE_STEPS.map((step) => (
          <li className={cardClass} key={step.number}>
            <span className="font-mono text-xs tracking-[0.3em] text-white">{step.number}</span>
            <h3 className="text-lg font-medium text-white">{step.title}</h3>
            <p className="text-sm leading-6 text-white">{step.body}</p>
          </li>
        ))}
      </ol>
      <div className="mt-6 grid gap-4 lg:grid-cols-[1.2fr_1fr] lg:items-center">
        <div className="rounded-2xl border border-white/10 bg-[#0b0614]/85 p-4">
          <p className="text-[10px] font-medium tracking-[0.25em] text-white/85 uppercase">
            Issue example
          </p>
          <pre className="mt-2 overflow-x-auto font-mono text-sm leading-6 whitespace-pre-wrap break-words text-white">
            <code>{REPO_MODE_EXAMPLE}</code>
          </pre>
        </div>
        <ul className="flex flex-col gap-2 text-sm leading-6 text-white">
          {REPO_MODE_RULES.map((rule) => (
            <li className="flex gap-2" key={rule}>
              <span aria-hidden="true" className="text-[color:var(--brand-gold)]">
                —
              </span>
              <span>{rule}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

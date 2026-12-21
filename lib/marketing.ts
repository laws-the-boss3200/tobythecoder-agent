/** Shared copy for the landing page and the dedicated marketing pages. */
import {
  MAX_FIX_LOOPS,
  TURN_MAX_LOOP_STEPS,
  TURN_MAX_MODEL_CALLS,
} from "../agent/lib/spend-limits.ts";

export const NAV_LINKS = [
  { href: "/how-it-works", label: "How it works" },
  { href: "/repo-mode", label: "Repo mode" },
  { href: "/#receipts", label: "Proof receipts" },
  { href: "/pricing", label: "Pricing" },
  { href: "/projects", label: "Projects" },
] as const;

export const HERO = {
  eyebrow: "AI coding agent",
  title: "Say what you want. Toby builds it, runs it, tests it.",
  body: "Toby the Coder takes a plain-English result, plans it, writes the code, runs the app in a sandbox and tests it. If a test fails, Toby reads the error and fixes it before it says done. You get a pull request or a preview and a receipt that proves what ran.",
  primaryCta: "Start a task",
  secondaryCta: "Check a proof receipt",
} as const;

export const RECEIPT_STRIP_NOTE = "Verified means the tests passed in that run." as const;

export const AUDIENCE_CARDS = [
  {
    title: "Founders",
    body: "Turn a sentence into a working app or a fixed bug, without a sprint meeting.",
  },
  {
    title: "Repo owners",
    body: "Mention @tobythecoder in an issue and get a pull request with tests run before and after.",
  },
  {
    title: "Agencies",
    body: "Clear client work at volume, with a receipt for every ticket.",
  },
] as const;

export const LOOP_STEPS = [
  {
    number: "01",
    title: "Understand",
    body: "Toby restates the request in one or two sentences. Asks up to three questions when it is unclear, then moves.",
  },
  {
    number: "02",
    title: "Plan",
    body: "A numbered plan with a one-line success check per step, on screen while the work runs.",
  },
  {
    number: "03",
    title: "Build",
    body: "Small steps, saved as it goes. Files that do not need to change are left alone.",
  },
  {
    number: "04",
    title: "Run",
    body: "Installs, builds and starts the app in an isolated sandbox, never on your machine.",
  },
  {
    number: "05",
    title: "Test",
    body: "Runs the project's tests, adds tests for what was added, uses the app like a real user.",
  },
  {
    number: "06",
    title: "Fix",
    body: "Reads the failure, fixes the cause, reruns the check. Eight loops max, then stops and says what is stuck.",
  },
  {
    number: "07",
    title: "Deliver",
    body: "A preview and file tree for new builds, a pull request and change summary for repo work.",
  },
] as const;

export const RECEIPT_PROMISES = [
  {
    title: "Readable by a non-coder",
    body: "Plain words, no raw logs on top. The ask, the plan, what changed and what ran.",
  },
  {
    title: "Counts come from the test run",
    body: "Toby reads the pass and fail totals from the command output. No test run means no Verified badge.",
  },
  {
    title: "Shareable",
    body: "Send it to a client, a teammate or a reviewer. Anyone holding the link can check it.",
  },
] as const;

export const EDGE_ITEMS = [
  {
    status: "Rule",
    title: "Tested or it is not done",
    body: "No success message unless the tests passed in that run. Stuck work is reported as stuck, with what was tried.",
  },
  {
    status: "Live",
    title: "Live Build Theater",
    body: "Watch the plan, the files, the test runs and the errors stream as they happen, with one calm line on what Toby is doing.",
  },
  {
    status: "Live",
    title: "The Big Boss Voice",
    body: "Short sentences, zero fluff. Bad idea? Toby says so and offers the better move before writing a line.",
  },
  {
    status: "Live",
    title: "Proof receipts",
    body: "A shareable page for every finished task, with test totals from that run.",
  },
  {
    status: "Next",
    title: "Project memory",
    body: "Per-repo memory of stack, conventions, past decisions and things never to touch.",
  },
] as const;

export const REPO_MODE_STEPS = [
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

export const REPO_MODE_EXAMPLE = `@tobythecoder add CSV export to the invoices page`;

export const REPO_MODE_RULES = [
  "Main is never pushed.",
  "Force pushes are refused.",
  "Merging is left to you.",
] as const;

export const CLOSING = {
  title: "Describe it. Toby builds it, runs it and tests it.",
  body: "Start with one sentence, or point Toby at a GitHub issue. The receipt is yours to check.",
  primaryCta: "Create a free account",
  secondaryCta: "Open the workspace",
} as const;

export const SANDBOX_LIMITS = [
  {
    label: "Time",
    value: "30 minutes",
    detail: "One uninterrupted sandbox session is stopped after 30 minutes. Each shell command also has a wait cap.",
  },
  {
    label: "Memory and CPU",
    value: "2 vCPUs · 4 GB RAM",
    detail: "Every session gets its own sandbox with 2 vCPUs and 2 GB RAM per vCPU.",
  },
  {
    label: "Network",
    value: "Allow-list only",
    detail: "Egress is denied by default. Only package registries, GitHub and font hosts needed to build and test are allowed.",
  },
  {
    label: "Spend",
    value: `${TURN_MAX_MODEL_CALLS} model calls`,
    detail: `A turn is capped at ${TURN_MAX_LOOP_STEPS} loop steps (up to ${MAX_FIX_LOOPS} fix loops) and ${TURN_MAX_MODEL_CALLS} model calls.`,
  },
  {
    label: "Secrets and data",
    value: "Isolated",
    detail: "No server secrets or other accounts' data are placed in a sandbox. A GitHub App token scoped to one repository is exchanged at the network firewall for one command at a time.",
  },
] as const;

export const FAQ_ITEMS = [
  {
    question: "What can Toby build?",
    answer:
      "A small web app or script from a plain-English sentence, or a bug fix, feature or refactor in an existing GitHub repository. You describe the result you want and how to check it; Toby plans, writes, runs and tests the work in a sandbox.",
  },
  {
    question: "How does the seven-step loop work?",
    answer:
      "Understand, Plan, Build, Run, Test, Fix, Deliver. Toby declares each step while it works, streams the logs live, and stops after at most eight fix loops if the problem is still stuck.",
  },
  {
    question: "When is a task called done?",
    answer:
      "When the tests in that run pass. No test run, or a failed test, gives Needs Attention, with the failing check named.",
  },
  {
    question: "Does repo mode push to main?",
    answer:
      "Never. Repo work runs on a new branch and opens a pull request. The command guard refuses pushes to main or master, force pushes, and pull requests without an explicit non-protected head branch. Merging is left to you.",
  },
  {
    question: "Is my code safe in the sandbox?",
    answer:
      "Each session gets its own isolated sandbox with a 30-minute time limit, 2 vCPUs and 4 GB RAM. Network egress is restricted to an allow-list of package registries and GitHub, no server secrets are placed inside, and files and chats are tied to your account.",
  },
  {
    question: "What does it cost right now?",
    answer:
      "Solo is $19 a month or $190 a year, Studio is $49 a month or $490 a year, and Agency is $149 a month or $1,490 a year. Yearly billing gives 2 months free. Each plan starts from the workspace.",
  },
  {
    question: "Can I stop a run?",
    answer:
      "Yes. While a turn is running the Send button becomes Stop. You can also start a new chat, return to project history, open your uploaded files, and download them from the Projects page.",
  },
  {
    question: "How do I get help or report a problem?",
    answer:
      "Use the contact form. It saves your message to Toby's own inbox for the founder. Password reset by email works when email delivery is enabled on the deployment; otherwise contact us from your account address and we will reset it.",
  },
] as const;

/** Shared copy for the landing page and the dedicated marketing pages. */
import {
  FREE_DAILY_MESSAGES,
  MAX_FIX_LOOPS,
  TURN_MAX_LOOP_STEPS,
  TURN_MAX_MODEL_CALLS,
} from "../agent/lib/spend-limits.ts";

export const NAV_LINKS = [
  { href: "/how-it-works", label: "How it works" },
  { href: "/repo-mode", label: "Repo mode" },
  { href: "/pricing", label: "Pricing" },
  { href: "/projects", label: "Projects" },
] as const;

export const LOOP_STEPS = [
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

export const EDGE_ITEMS = [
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
    status: "Live",
    title: "Proof Receipts",
    body: "A plain-English page for every finished task: what changed, the test totals from that run, and a shareable link. No test run means no Verified badge.",
  },
  {
    status: "Next",
    title: "Toby Remembers Your Project",
    body: "Per-repo memory of the stack, the conventions, past decisions and the things you said never to touch, read before every task.",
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

/** What the free beta includes right now. Kept in step with FREE_DAILY_MESSAGES by a test. */
export const BETA_DAILY_MESSAGES = 10;

export const FREE_BETA_FLAG = `Free beta is live: ${BETA_DAILY_MESSAGES} messages per day per account, counted in UTC. Paid plans are shown for when billing opens. No card is collected today.`;
export const BETA_DAILY_FLAG = `Free beta: ${BETA_DAILY_MESSAGES} messages per day`;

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
    value: `${TURN_MAX_MODEL_CALLS} model calls · ${FREE_DAILY_MESSAGES} messages/day`,
    detail: `A turn is capped at ${TURN_MAX_LOOP_STEPS} loop steps (up to ${MAX_FIX_LOOPS} fix loops) and ${TURN_MAX_MODEL_CALLS} model calls. Free beta accounts get ${FREE_DAILY_MESSAGES} messages per day.`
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
      "Only when the tests in that run pass. If no test ran, or any test failed, the result is marked Needs Attention, not Verified. The proof receipt reads its counts from the test command output.",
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
      `Toby is in free beta with ${BETA_DAILY_MESSAGES} messages per day per account. Solo, Studio and Agency plans are listed for when billing opens. No payment is collected today.`,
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

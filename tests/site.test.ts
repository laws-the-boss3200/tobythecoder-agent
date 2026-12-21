import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import {
  FREE_DAILY_MESSAGES,
  MAX_FIX_LOOPS,
  TURN_MAX_LOOP_STEPS,
  TURN_MAX_MODEL_CALLS,
} from "../agent/lib/spend-limits.ts";
import { brokerGitHubLease } from "../agent/lib/github.ts";
import { evaluateRepoCommand, isProtectedBranch } from "../agent/lib/repo-guard.ts";
import {
  SANDBOX_ALLOWED_DOMAINS,
  SANDBOX_MEMORY_MB,
  SANDBOX_TIMEOUT_MS,
  SANDBOX_VCPUS,
  sandboxNetworkPolicy,
} from "../agent/lib/sandbox-limits.ts";
import {
  isEmailAddress,
  requestResetErrorMessage,
  resetPasswordErrorMessage,
} from "../lib/auth-errors.ts";
import { contactMessageSchema, contactValidationError } from "../lib/contact.ts";
import {
  contactNotificationEmail,
  escapeHtml,
  passwordResetEmail,
  readEmailConfig,
  sendEmail,
} from "../lib/email.ts";
import {
  AUDIENCE_CARDS,
  CLOSING,
  EDGE_ITEMS,
  FAQ_ITEMS,
  HERO,
  LOOP_STEPS,
  RECEIPT_PROMISES,
  REPO_MODE_EXAMPLE,
  REPO_MODE_RULES,
  SANDBOX_LIMITS,
} from "../lib/marketing.ts";
import {
  ANALYTICS_RATE_LIMIT,
  CONTACT_RATE_LIMIT,
  clientIpFromHeaders,
  hashRateLimitValue,
  normalizeAnalyticsPath,
  rateLimitKey,
  retryAfterText,
} from "../lib/rate-limit.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const read = (relative: string) => readFileSync(path.join(ROOT, relative), "utf8");

test("contact validation accepts good input and names each bad field", () => {
  const good = contactMessageSchema.safeParse({
    email: "  Person@Example.COM ",
    message: "  I need help with a repo fix.  ",
    name: "  Greg  ",
    subject: "  Repo mode  ",
  });
  assert.equal(good.success, true);
  if (good.success) {
    assert.equal(good.data.email, "person@example.com");
    assert.equal(good.data.name, "Greg");
    assert.equal(good.data.subject, "Repo mode");
    assert.equal(good.data.message, "I need help with a repo fix.");
  }

  const emptySubject = contactMessageSchema.safeParse({
    email: "a@b.co",
    message: "A long enough message.",
    name: "A",
    subject: "   ",
  });
  assert.equal(emptySubject.success, true);
  if (emptySubject.success) assert.equal(emptySubject.data.subject, null);

  const cases: Array<[Record<string, unknown>, RegExp]> = [
    [{ email: "a@b.co", message: "A long enough message.", name: "   " }, /Enter your name/],
    [{ email: "not-an-email", message: "A long enough message.", name: "A" }, /valid email/],
    [{ email: "a@b.co", message: "short", name: "A" }, /at least 10/],
    [{ email: "a@b.co", message: "A long enough message.", name: "A", subject: "x".repeat(151) }, /Subject is too long/],
    [{ email: "a@b.co", message: "x".repeat(5001), name: "A" }, /Message is too long/],
  ];
  for (const [input, pattern] of cases) {
    const parsed = contactMessageSchema.safeParse(input);
    assert.equal(parsed.success, false, `should reject ${JSON.stringify(input).slice(0, 60)}`);
    if (!parsed.success) assert.match(contactValidationError(parsed.error), pattern);
  }

  // Extra fields are refused, so a client cannot smuggle a status or owner column.
  const extra = contactMessageSchema.safeParse({
    email: "a@b.co",
    message: "A long enough message.",
    name: "A",
    status: "read",
  });
  assert.equal(extra.success, false);
});

test("analytics accepts only public paths and strips query strings", () => {
  for (const good of [
    "/",
    "/how-it-works",
    "/repo-mode",
    "/pricing",
    "/contact",
    "/privacy",
    "/terms",
    "/login",
    "/signup",
    "/forgot-password",
    "/pricing/",
    "/pricing?utm_source=x",
    "/pricing#faq",
    "  /contact  ",
  ]) {
    assert.notEqual(normalizeAnalyticsPath(good), null, `${good} should count`);
  }
  assert.equal(normalizeAnalyticsPath("/pricing?utm=1"), "/pricing");
  assert.equal(normalizeAnalyticsPath("/contact#form"), "/contact");

  for (const bad of [
    null,
    undefined,
    42,
    "",
    "pricing",
    "//evil.example/pricing",
    "/admin",
    "/chat",
    "/projects",
    "/settings/connections",
    "/receipts/token",
    "/reset-password",
    "/api/health",
    "/s/abc",
    "/pricing/../admin",
  ]) {
    assert.equal(normalizeAnalyticsPath(bad), null, `${String(bad)} must not count`);
  }
});

test("rate-limit keys are one-way hashes, never raw addresses", () => {
  const ip = "203.0.113.9";
  const email = "Person@Example.com";
  const ipHash = hashRateLimitValue(ip, "secret-a");
  const emailHash = hashRateLimitValue(email, "secret-a");
  assert.match(ipHash, /^[0-9a-f]{32}$/);
  assert.ok(!ipHash.includes(ip));
  assert.ok(!emailHash.includes("person"));
  assert.equal(hashRateLimitValue("  PERSON@example.COM ", "secret-a"), emailHash);
  assert.notEqual(hashRateLimitValue(ip, "secret-b"), ipHash);
  assert.equal(rateLimitKey("contact-ip", ip, "secret-a"), `contact-ip:${ipHash}`);
  assert.equal(retryAfterText(1), "1 second");
  assert.equal(retryAfterText(45), "45 seconds");
  assert.equal(retryAfterText(60), "1 minute");
  assert.equal(retryAfterText(61), "2 minutes");
  assert.equal(CONTACT_RATE_LIMIT.ipLimit, 5);
  assert.equal(ANALYTICS_RATE_LIMIT.limit, 120);
});

test("client IP reads the first forwarded address, then x-real-ip", () => {
  const forwarded = new Headers({ "x-forwarded-for": "198.51.100.4, 10.0.0.1", "x-real-ip": "203.0.113.2" });
  assert.equal(clientIpFromHeaders(forwarded), "198.51.100.4");
  assert.equal(clientIpFromHeaders(new Headers({ "x-real-ip": "203.0.113.2" })), "203.0.113.2");
  assert.equal(clientIpFromHeaders(new Headers()), "unknown-client");
});

test("email sends through Resend only when configuration and a message exist", async () => {
  assert.equal(readEmailConfig({}), null);
  assert.equal(readEmailConfig({ EMAIL_FROM: "Toby <hello@tobythecoder.space>" }), null);
  assert.equal(readEmailConfig({ RESEND_API_KEY: "re_test" }), null);
  assert.deepEqual(
    readEmailConfig({ EMAIL_FROM: " Toby <hello@tobythecoder.space> ", RESEND_API_KEY: " re_test " }),
    { apiKey: "re_test", from: "Toby <hello@tobythecoder.space>" },
  );

  let called = 0;
  const unconfigured = await sendEmail(
    { html: "<p>hi</p>", subject: "Hi", text: "hi", to: "a@b.co" },
    {
      env: {},
      fetchImpl: async () => {
        called += 1;
        return new Response("{}");
      },
    },
  );
  assert.equal(unconfigured.ok, false);
  if (!unconfigured.ok) assert.equal(unconfigured.code, "EMAIL_NOT_CONFIGURED");
  assert.equal(called, 0, "no request leaves the server without a key");

  const requests: Array<{ body: unknown; headers: HeadersInit | undefined; url: string }> = [];
  const sent = await sendEmail(
    {
      html: "<p>hi</p>",
      replyTo: "person@example.com",
      subject: "Hello",
      text: "hi",
      to: "founder@example.com",
    },
    {
      env: { EMAIL_FROM: "Toby <hello@tobythecoder.space>", RESEND_API_KEY: "re_test" },
      fetchImpl: async (url, init) => {
        requests.push({ body: JSON.parse(String(init?.body)), headers: init?.headers, url });
        return new Response(JSON.stringify({ id: "email_123" }), {
          headers: { "content-type": "application/json" },
          status: 200,
        });
      },
    },
  );
  assert.equal(sent.ok, true);
  if (sent.ok) assert.equal(sent.id, "email_123");
  assert.equal(requests.length, 1);
  assert.equal(requests[0]!.url, "https://api.resend.com/emails");
  assert.deepEqual(requests[0]!.body, {
    from: "Toby <hello@tobythecoder.space>",
    html: "<p>hi</p>",
    reply_to: "person@example.com",
    subject: "Hello",
    text: "hi",
    to: ["founder@example.com"],
  });
  assert.equal(new Headers(requests[0]!.headers).get("authorization"), "Bearer re_test");

  const refused = await sendEmail(
    { html: "<p>hi</p>", subject: "Hi", text: "hi", to: "a@b.co" },
    {
      env: { EMAIL_FROM: "hello@tobythecoder.space", RESEND_API_KEY: "re_test" },
      fetchImpl: async () => new Response(JSON.stringify({ message: "bad key" }), { status: 401 }),
    },
  );
  assert.equal(refused.ok, false);
  if (!refused.ok) {
    assert.equal(refused.code, "EMAIL_SEND_FAILED");
    assert.match(refused.error, /401/);
  }

  const timedOut = await sendEmail(
    { html: "<p>hi</p>", subject: "Hi", text: "hi", to: "a@b.co" },
    {
      env: { EMAIL_FROM: "hello@tobythecoder.space", RESEND_API_KEY: "re_test" },
      fetchImpl: async () => {
        throw new Error("network down");
      },
    },
  );
  assert.equal(timedOut.ok, false);
  if (!timedOut.ok) assert.equal(timedOut.code, "EMAIL_SEND_FAILED");
});

test("reset and contact emails escape HTML and carry the right links", () => {
  assert.equal(escapeHtml(`<a href="x">Tom & 'Jerry'</a>`), "&lt;a href=&quot;x&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/a&gt;");

  const url = "https://www.tobythecoder.space/api/auth/reset-password/tok123?callbackURL=https%3A%2F%2Fwww.tobythecoder.space%2Freset-password%3Fa%3D1%26b%3D2";
  const reset = passwordResetEmail({ name: "<Greg>", url });
  assert.equal(reset.subject, "Reset your Toby the Coder password");
  assert.ok(reset.text.includes(url));
  assert.ok(reset.html.includes(escapeHtml(url)));
  assert.ok(reset.html.includes("&lt;Greg&gt;"));
  assert.ok(!reset.html.includes("<Greg>"));
  assert.match(reset.text, /1 hour/);

  const withSubject = contactNotificationEmail({
    email: "person@example.com",
    message: "<script>alert(1)</script> hello",
    name: "Greg",
    subject: "Repo <mode>",
  });
  assert.equal(withSubject.subject, "Contact form: Repo <mode>");
  assert.ok(withSubject.html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(!withSubject.html.includes("<script>"));
  assert.ok(withSubject.text.includes("<script>alert(1)</script> hello"));

  const noSubject = contactNotificationEmail({
    email: "person@example.com",
    message: "hello there",
    name: "Greg",
    subject: null,
  });
  assert.equal(noSubject.subject, "Contact form: Greg");
  assert.match(noSubject.html, /\(none\)/);
});

test("reset helpers give plain, specific messages", () => {
  assert.match(requestResetErrorMessage("RESET_PASSWORD_DISABLED"), /not set up/);
  assert.match(requestResetErrorMessage("INVALID_EMAIL"), /valid email/);
  assert.match(requestResetErrorMessage(), /Could not send/);
  assert.match(resetPasswordErrorMessage("INVALID_TOKEN"), /invalid or has expired/);
  assert.match(resetPasswordErrorMessage("PASSWORD_TOO_SHORT"), /at least 8/);
  assert.match(resetPasswordErrorMessage(undefined, "Password too short"), /at least 8/);
  assert.match(resetPasswordErrorMessage("PASSWORD_TOO_LONG"), /too long/);
  assert.equal(isEmailAddress("person@example.com"), true);
  assert.equal(isEmailAddress("nope"), false);
  assert.equal(isEmailAddress("a@b"), false);
});

test("repo guard blocks every way to write main, force-push or merge", () => {
  assert.equal(isProtectedBranch("main"), true);
  assert.equal(isProtectedBranch("Main"), true);
  assert.equal(isProtectedBranch("refs/heads/master"), true);
  assert.equal(isProtectedBranch("trunk"), true);
  assert.equal(isProtectedBranch("HEAD"), true);
  assert.equal(isProtectedBranch("main*"), true);
  assert.equal(isProtectedBranch("fix/main"), false);

  const allowed: string[][] = [
    ["git", "push", "origin", "fix/login-button"],
    ["git", "push", "-u", "origin", "feat/new-page"],
    ["git", "-C", "/repo", "push", "origin", "fix/a"],
    ["git", "push", "origin", "refs/heads/fix/a:refs/heads/fix/a"],
    ["git", "push", "origin", "v1.0.0"],
    ["git", "push", "origin", "refs/tags/v1.0.0"],
    ["git", "push", "--atomic", "origin", "fix/a", "fix/b"],
    ["git", "status"],
    ["git", "commit", "-m", "main fix"],
    ["gh", "pr", "create", "--base", "main", "--head", "fix/a", "--title", "Fix", "--body-file", "pr.md"],
    ["gh", "pr", "create", "-H", "fix/a", "-B", "main", "-t", "Fix", "-F", "pr.md"],
    ["gh", "pr", "create", "--head=owner:fix/a", "--base", "main"],
    ["gh", "pr", "create", "-Hfix/a", "--base", "main"],
    ["gh", "pr", "view", "12"],
    ["gh", "issue", "view", "3"],
    ["gh", "api", "repos/o/r/issues"],
    ["gh", "api", "/repos/o/r/git/refs/heads/main"],
    ["gh-signed-commit", "--branch", "fix/a", "-m", "Fix the bug"],
    ["gh-signed-commit", "--branch=fix/a", "-m", "Fix"],
    ["node", "script.js"],
  ];
  for (const argv of allowed) {
    const decision = evaluateRepoCommand(argv);
    assert.equal(decision.allowed, true, `should allow: ${argv.join(" ")} (${decision.allowed ? "" : decision.reason})`);
  }

  const denied: string[][] = [
    ["git", "push", "origin", "main"],
    ["git", "push", "origin", "master"],
    ["git", "push", "origin", "refs/heads/main"],
    ["git", "push", "origin", "HEAD:main"],
    ["git", "push", "origin", "fix/a:main"],
    ["git", "push", "origin", "fix/a:refs/heads/master"],
    ["git", "push", "origin", "HEAD"],
    ["git", "push", "origin", "@"],
    ["git", "push", "origin", "main*"],
    ["git", "push", "origin", ":main"],
    ["git", "push", "origin", ":fix/a"],
    ["git", "push", "origin"],
    ["git", "push"],
    ["git", "push", "--force", "origin", "fix/a"],
    ["git", "push", "-f", "origin", "fix/a"],
    ["git", "push", "--force-with-lease", "origin", "fix/a"],
    ["git", "push", "--force-with-lease=origin/fix/a", "origin", "fix/a"],
    ["git", "push", "origin", "+fix/a"],
    ["git", "push", "--all", "origin"],
    ["git", "push", "--mirror", "origin"],
    ["git", "push", "--branches", "origin"],
    ["git", "-C", "/repo", "push", "origin", "main"],
    ["git", "push", "origin", "fix/a", "main"],
    ["gh", "pr", "create", "--base", "main", "--title", "Fix"],
    ["gh", "pr", "create", "--head", "main", "--base", "main"],
    ["gh", "pr", "create", "--head=fix/a:master"],
    ["gh", "pr", "create", "-H", "refs/heads/main"],
    ["gh", "pr", "merge", "12"],
    ["gh", "repo", "sync"],
    ["gh", "api", "-X", "POST", "repos/o/r/issues", "-f", "title=bug"],
    ["gh", "api", "-X", "PATCH", "/repos/o/r/issues/1", "-f", "state=closed"],
    ["gh", "api", "-X", "POST", "repos/o/r/git/refs", "-f", "ref=refs/heads/main"],
    ["gh", "api", "--method", "PUT", "/repos/o/r/contents/README.md", "-f", "content=x"],
    ["gh", "api", "-X", "PUT", "https://api.github.com/repos/o/r/pulls/1/merge"],
    ["gh", "api", "repos/o/r/git/refs", "-f", "ref=refs/heads/main"],
    ["gh-signed-commit", "-m", "No branch named"],
    ["gh-signed-commit", "--branch", "main", "-m", "Nope"],
    ["gh-signed-commit", "--branch=master", "-m", "Nope"],
  ];
  for (const argv of denied) {
    const decision = evaluateRepoCommand(argv);
    assert.equal(decision.allowed, false, `should deny: ${argv.join(" ")}`);
    assert.ok(decision.allowed === false && decision.reason.length > 10);
  }
});

test("sandbox limits set a 30 minute lifetime, 2 vCPUs and an allow-list with no wildcard", () => {
  assert.equal(SANDBOX_TIMEOUT_MS, 30 * 60 * 1000);
  assert.equal(SANDBOX_VCPUS, 2);
  assert.equal(SANDBOX_MEMORY_MB, 4 * 1024);
  assert.ok(!SANDBOX_ALLOWED_DOMAINS.includes("*"));
  for (const host of ["registry.npmjs.org", "github.com", "api.github.com", "pypi.org", "nodejs.org"]) {
    assert.ok(SANDBOX_ALLOWED_DOMAINS.includes(host), `${host} should be allowed`);
  }
  const policy = sandboxNetworkPolicy();
  const allow = (policy as { allow?: Record<string, unknown> }).allow ?? {};
  assert.ok(!("*" in allow));
  assert.deepEqual(allow["registry.npmjs.org"], []);
  assert.deepEqual(allow["github.com"], []);
  assert.ok(Object.keys(allow).length >= 20);

  const sandboxSource = read("agent/sandbox.ts");
  assert.match(sandboxSource, /timeout:\s*SANDBOX_TIMEOUT_MS/);
  assert.match(sandboxSource, /resources:\s*\{\s*vcpus:\s*SANDBOX_VCPUS\s*\}/);
  assert.match(sandboxSource, /networkPolicy:\s*sandboxNetworkPolicy\(\)/);
  const writeFileSource = read("agent/tools/write_file.ts");
  assert.match(writeFileSource, /eve\/tools\/write_file/);
  const gitSource = read("agent/extensions/git.ts");
  assert.match(gitSource, /isGitHubCommandAuthorized\(argv, auth, repository\)/);
  assert.match(gitSource, /principalType:\s*"app"/);
});

test("GitHub lease broker keeps the base allow-list in both directions", async () => {
  const captured: unknown[] = [];
  const fakeSandbox = {
    setNetworkPolicy: async (policy: unknown) => {
      captured.push(policy);
    },
  };
  await brokerGitHubLease(fakeSandbox as never, null);
  await brokerGitHubLease(fakeSandbox as never, {
    "api.github.com": [{ kind: "permit" }],
  } as never);

  assert.equal(captured.length, 2);
  for (const policy of captured) {
    const allow = (policy as { allow?: Record<string, unknown> }).allow ?? {};
    assert.ok(!("*" in allow), "never allow every host");
    assert.ok("registry.npmjs.org" in allow, "package installs stay possible while the lease clears");
    assert.ok("github.com" in allow);
  }
  const cleared = (captured[0] as { allow: Record<string, unknown> }).allow;
  assert.deepEqual(cleared["api.github.com"], [], "a cleared lease has only the base host rule");
  const leased = (captured[1] as { allow: Record<string, unknown> }).allow;
  assert.deepEqual(leased["api.github.com"], [{ kind: "permit" }]);

  await assert.rejects(
    brokerGitHubLease({} as never, null),
    /mutable network policy/,
  );
});

test("marketing copy matches the live limits and the seven-step loop", () => {
  assert.equal(FREE_DAILY_MESSAGES, 10);
  assert.deepEqual(
    LOOP_STEPS.map((step) => step.title),
    ["Understand", "Plan", "Build", "Run", "Test", "Fix", "Deliver"],
  );
  assert.match(LOOP_STEPS[5]!.body, /Eight loops max/);
  assert.ok(FAQ_ITEMS.length >= 8);
  assert.ok(FAQ_ITEMS.some((item) => /Does repo mode push to main/.test(item.question)));
  assert.ok(FAQ_ITEMS.some((item) => item.answer.includes("Never")));
  const edge = EDGE_ITEMS.find((item) => item.title === "Proof receipts");
  assert.equal(edge?.status, "Live");
  assert.equal(EDGE_ITEMS.find((item) => item.title === "Project memory")?.status, "Next");
  assert.equal(SANDBOX_LIMITS.length, 5);
  assert.ok(SANDBOX_LIMITS.some((limit) => limit.value === "30 minutes"));
  assert.ok(SANDBOX_LIMITS.some((limit) => limit.value.includes("4 GB")));
  const spendLimit = SANDBOX_LIMITS.find((limit) => limit.label === "Spend");
  assert.ok(spendLimit?.value.includes(`${TURN_MAX_MODEL_CALLS} model calls`));
  assert.ok(spendLimit?.detail.includes(`${TURN_MAX_LOOP_STEPS} loop steps`));
  assert.ok(spendLimit?.detail.includes(`${MAX_FIX_LOOPS} fix loops`));
});

test("landing page copy ships the blueprint sections without free beta claims", () => {
  assert.equal(HERO.title, "Say what you want. Toby builds it, runs it, tests it.");
  assert.equal(HERO.primaryCta, "Start a task");
  assert.equal(HERO.secondaryCta, "Check a proof receipt");
  assert.deepEqual(AUDIENCE_CARDS.map((card) => card.title), ["Founders", "Repo owners", "Agencies"]);
  assert.equal(RECEIPT_PROMISES.length, 3);
  assert.ok(REPO_MODE_EXAMPLE.includes("@tobythecoder"));
  assert.ok(REPO_MODE_RULES.includes("Main is never pushed."));
  assert.equal(CLOSING.primaryCta, "Create a free account");

  const cost = FAQ_ITEMS.find((item) => item.question === "What does it cost right now?");
  assert.ok(cost?.answer.includes("$19") && cost.answer.includes("$190"));
  assert.ok(cost?.answer.includes("$49") && cost.answer.includes("$490"));
  assert.ok(cost?.answer.includes("$149") && cost.answer.includes("$1,490"));
  const done = FAQ_ITEMS.find((item) => item.question === "When is a task called done?");
  assert.match(done?.answer ?? "", /tests in that run pass/);
  assert.match(done?.answer ?? "", /Needs Attention/);

  const copy = JSON.stringify({ AUDIENCE_CARDS, CLOSING, EDGE_ITEMS, FAQ_ITEMS, HERO, LOOP_STEPS, RECEIPT_PROMISES, REPO_MODE_RULES, SANDBOX_LIMITS });
  assert.doesNotMatch(copy, /free beta|billing opens|10 messages per day|per-day message/i);
});

test("migrations define the new tables, owner-scoped repos and RLS for server tables", () => {
  const m010 = read("db/migrations/010_contact_analytics_rate_limits.sql");
  for (const table of ["contact_messages", "page_views", "api_rate_limits"]) {
    assert.ok(m010.includes(`create table if not exists ${table}`), `${table} table`);
    assert.ok(m010.includes(`alter table ${table} enable row level security`), `${table} RLS`);
    assert.ok(m010.includes(`on public.${table}`), `${table} policy target`);
  }
  assert.equal((m010.match(/^create policy /gm) ?? []).length, 3);
  assert.equal((m010.match(/^grant select, insert, update, delete /gm) ?? []).length, 3);

  const m011 = read("db/migrations/011_connected_repos_per_user.sql");
  assert.match(m011, /drop constraint if exists connected_repos_repo_id_key/);
  assert.match(m011, /create unique index if not exists connected_repos_owner_repo_idx/);
  assert.match(m011, /on connected_repos \(connected_by, repo_id\)/);
  const m002 = read("db/migrations/002_coder_tasks.sql");
  assert.ok(m002.includes("connected_repos_owner_repo_idx"));
  assert.ok(!m002.includes("connected_repos_repo_id_key"));

  const m012 = read("db/migrations/012_server_only_rls.sql");
  for (const table of ['"user"', '"session"', '"account"', '"verification"', "chat_messages", "chat_attachments"]) {
    assert.ok(
      m012.includes(`alter table public.${table} enable row level security`),
      `${table} RLS`,
    );
  }
  assert.equal((m012.match(/^grant select, insert, update, delete /gm) ?? []).length, 6);
  assert.equal((m012.match(/^create policy /gm) ?? []).length, 6);
});

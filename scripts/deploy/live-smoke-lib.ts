// Live smoke checks for production (www.tobythecoder.space). Each check is a real
// read-only HTTP request; a single miss fails the whole smoke run. No accounts
// are created and no rows are written.

export const EXPECTED_TITLE = "Toby the Coder — AI coding agent that tests before it calls it done";
export const EXPECTED_PRICING_TITLE = "Pricing — Toby the Coder";
export const SITE_URL = "https://www.tobythecoder.space";

export type SmokeCheckResult = { name: string; ok: boolean; detail: string };

export type SmokeReport = {
  baseUrl: string;
  startedAt: string;
  finishedAt: string;
  ok: boolean;
  passed: number;
  failed: number;
  checks: SmokeCheckResult[];
};

const REQUEST_TIMEOUT_MS = 25_000;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function request(base: string, path: string, init?: RequestInit): Promise<Response> {
  return fetch(`${base}${path}`, { redirect: "follow", ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
}

async function expectStatus(res: Response, expected: number): Promise<void> {
  if (res.status !== expected) throw new Error(`expected HTTP ${expected}, got ${res.status}`);
}

async function expectHtmlPage(base: string, path: string): Promise<{ html: string; res: Response }> {
  const res = await request(base, path);
  await expectStatus(res, 200);
  const type = res.headers.get("content-type") ?? "";
  assert(type.includes("text/html"), `expected text/html, got ${type || "no content-type"}`);
  return { html: await res.text(), res };
}

async function expectPage(base: string, path: string): Promise<string> {
  await expectHtmlPage(base, path);
  return "200 text/html";
}

async function expectTitle(base: string, path: string, title: string): Promise<string> {
  const { html } = await expectHtmlPage(base, path);
  assert(html.includes(`<title>${title}</title>`), `page <title> "${title}" not found`);
  return `200, title "${title}"`;
}

async function expectLoginRedirect(base: string, path: string): Promise<string> {
  const res = await request(base, path, { redirect: "manual" });
  assert(
    [301, 302, 303, 307, 308].includes(res.status),
    `expected a redirect to /login, got HTTP ${res.status}`,
  );
  const location = res.headers.get("location") ?? "";
  assert(location.length > 0, "redirect had no Location header");
  const target = new URL(location, base);
  assert(target.pathname === "/login", `expected redirect to /login, got ${location}`);
  return `${res.status} -> ${target.pathname}`;
}

type Check = { name: string; run: (base: string) => Promise<string> };

const PUBLIC_PAGES = [
  "/how-it-works",
  "/repo-mode",
  "/contact",
  "/login",
  "/signup",
  "/forgot-password",
  "/privacy",
  "/terms",
];

const checks: Check[] = [
  {
    name: "GET / homepage 200 with expected title",
    run: (base) => expectTitle(base, "/", EXPECTED_TITLE),
  },
  {
    name: "GET /pricing 200 with pricing title",
    async run(base) {
      const { html } = await expectHtmlPage(base, "/pricing");
      assert(html.includes(`<title>${EXPECTED_PRICING_TITLE}</title>`), `page <title> "${EXPECTED_PRICING_TITLE}" not found`);
      for (const price of ["$19", "$49", "$149"]) {
        assert(html.includes(price), `price ${price} not found on /pricing`);
      }
      return `200, pricing title and plan prices present`;
    },
  },
  {
    name: "GET /api/health 200 with database connected and schema ready",
    async run(base) {
      const res = await request(base, "/api/health");
      await expectStatus(res, 200);
      const data = (await res.json()) as { database?: unknown; schema?: unknown };
      assert(data.database === "connected", `database was ${JSON.stringify(data.database)}`);
      assert(data.schema === "ready", `schema was ${JSON.stringify(data.schema)}`);
      return `200 ${JSON.stringify(data)}`;
    },
  },
  {
    name: "GET /chat redirects to /login when signed out",
    run: (base) => expectLoginRedirect(base, "/chat"),
  },
  {
    name: "GET /projects redirects to /login when signed out",
    run: (base) => expectLoginRedirect(base, "/projects"),
  },
  ...PUBLIC_PAGES.map((path) => ({
    name: `GET ${path} 200`,
    run: (base: string) => expectPage(base, path),
  })),
  {
    name: "GET /robots.txt 200",
    async run(base) {
      const res = await request(base, "/robots.txt");
      await expectStatus(res, 200);
      const body = await res.text();
      assert(body.includes("Disallow: /chat"), "robots.txt does not disallow /chat");
      return "200, robots rules present";
    },
  },
  {
    name: "GET /sitemap.xml 200",
    async run(base) {
      const res = await request(base, "/sitemap.xml");
      await expectStatus(res, 200);
      const body = await res.text();
      assert(body.includes(`<loc>${SITE_URL}/</loc>`), `sitemap does not list ${SITE_URL}/`);
      return "200, homepage listed";
    },
  },
];

export async function runLiveSmoke(options: {
  baseUrl: string;
  attempts?: number;
  delayMs?: number;
  log?: (line: string) => void;
}): Promise<SmokeReport> {
  const baseUrl = options.baseUrl.replace(/\/+$/, "");
  const attempts = Math.max(1, options.attempts ?? 1);
  const delayMs = Math.max(0, options.delayMs ?? 0);
  const log = options.log ?? (() => {});
  let report: SmokeReport | null = null;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    const startedAt = new Date().toISOString();
    const results: SmokeCheckResult[] = [];
    for (const check of checks) {
      try {
        results.push({ name: check.name, ok: true, detail: await check.run(baseUrl) });
      } catch (error) {
        results.push({ name: check.name, ok: false, detail: error instanceof Error ? error.message : String(error) });
      }
    }
    const passed = results.filter((result) => result.ok).length;
    report = {
      baseUrl,
      startedAt,
      finishedAt: new Date().toISOString(),
      ok: passed === results.length,
      passed,
      failed: results.length - passed,
      checks: results,
    };
    log(`Attempt ${attempt}/${attempts} against ${baseUrl}: ${passed}/${results.length} checks passed`);
    for (const result of results) log(`${result.ok ? "PASS" : "FAIL"}  ${result.name} - ${result.detail}`);
    if (report.ok || attempt === attempts) break;
    log(`Waiting ${delayMs}ms before retry`);
    await sleep(delayMs);
  }

  return report!;
}

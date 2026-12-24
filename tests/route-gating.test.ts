import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, before, test } from "node:test";

/**
 * Route gating regression test against the real production server (`next start`).
 *
 * - Signed-out `/receipts/<token>` must render the shared receipt (200, no auth redirect).
 * - Signed-out `/s/<id>` must redirect to `/login`.
 *
 * The receipt store is a local fake Supabase Data API reached through the app's
 * own HTTP database transport, so no real database or credentials are needed.
 */

const ROOT = path.resolve(import.meta.dirname, "..");
const SHARE_TOKEN = "route-gating-share-token";
const RECEIPT_SUMMARY = "Route gating receipt summary";
const RECEIPT_PROMPT = "Render the receipt without auth";
const SESSION_ID = "route_gating_session_id";

const receipt = {
  durationSeconds: 42,
  events: [{ sequence: 1, type: "test", message: "route gating test event" }],
  failed: 0,
  finishedAt: "2026-12-16T10:00:00.000Z",
  mode: "repo",
  passed: 26,
  prUrl: null,
  previewUrl: null,
  prompt: RECEIPT_PROMPT,
  retryCount: 0,
  shareToken: SHARE_TOKEN,
  summary: RECEIPT_SUMMARY,
  taskId: "task_route_gating",
  verified: true,
};

const fakeEnv = (mockOrigin: string, allowedHost: string): NodeJS.ProcessEnv => {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: "production",
    BETTER_AUTH_SECRET: "route-gating-test-secret-0123456789abcdef",
    VERCEL_APP_CLIENT_ID: "route-gating-test-client-id",
    VERCEL_APP_CLIENT_SECRET: "route-gating-test-client-secret",
    VERCEL_URL: allowedHost,
    VERCEL_PROJECT_PRODUCTION_URL: allowedHost,
    DB_TRANSPORT: "http",
    SUPABASE_URL: mockOrigin,
    SUPABASE_ANON_KEY: "route-gating-test-anon-key",
    SUPABASE_RPC_TOKEN: "route-gating-test-rpc-token",
  };
  delete env.DATABASE_URL;
  delete env.RESEND_API_KEY;
  delete env.EMAIL_FROM;
  return env;
};

const run = (command: string, args: string[], env: NodeJS.ProcessEnv): Promise<void> =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: ROOT, env, stdio: "inherit" });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(" ")} exited with code ${code}`));
    });
  });

const listenOnFreePort = async (): Promise<number> => {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
};

let mockServer: Server | undefined;
let mockOrigin = "";
let nextServer: ChildProcess | undefined;
let baseUrl = "";
let serverOutput = "";

before(async () => {
  mockServer = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      if (request.method !== "POST" || request.url !== "/rest/v1/rpc/app_get_receipt") {
        response.writeHead(404, { "content-type": "application/json" });
        response.end(JSON.stringify({ message: "not found" }));
        return;
      }

      let body: { p_share_token?: string } = {};
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as { p_share_token?: string };
      } catch {
        response.writeHead(400, { "content-type": "application/json" });
        response.end(JSON.stringify({ message: "bad request" }));
        return;
      }

      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify(body.p_share_token === SHARE_TOKEN ? receipt : null));
    });
  });
  await new Promise<void>((resolve) => mockServer?.listen(0, "127.0.0.1", () => resolve()));
  mockOrigin = `http://127.0.0.1:${(mockServer.address() as AddressInfo).port}`;

  const port = await listenOnFreePort();
  baseUrl = `http://127.0.0.1:${port}`;
  const env = fakeEnv(mockOrigin, `127.0.0.1:${port}`);
  if (!existsSync(path.join(ROOT, ".next", "BUILD_ID"))) {
    await run(process.execPath, [path.join(ROOT, "node_modules/next/dist/bin/next"), "build"], env);
  }

  // VERCEL=1 keeps withEve from trying to boot the separate eve agent server;
  // this test only covers the Next.js page routes.
  nextServer = spawn(
    process.execPath,
    [path.join(ROOT, "node_modules/next/dist/bin/next"), "start", "-p", String(port), "-H", "127.0.0.1"],
    { cwd: ROOT, env: { ...env, VERCEL: "1" }, stdio: ["ignore", "pipe", "pipe"] },
  );
  nextServer.stdout?.on("data", (chunk: Buffer) => {
    serverOutput += chunk.toString("utf8");
  });
  nextServer.stderr?.on("data", (chunk: Buffer) => {
    serverOutput += chunk.toString("utf8");
  });

  const deadline = Date.now() + 30_000;
  for (;;) {
    if (nextServer.exitCode !== null) {
      throw new Error(`next start exited early with code ${nextServer.exitCode}:\n${serverOutput}`);
    }
    try {
      await fetch(`${baseUrl}/login`);
      break;
    } catch {
      if (Date.now() > deadline) {
        throw new Error(`next start did not answer on ${baseUrl}:\n${serverOutput}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
});

after(async () => {
  if (nextServer && nextServer.exitCode === null) {
    nextServer.kill("SIGTERM");
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        nextServer?.kill("SIGKILL");
        resolve();
      }, 5000);
      nextServer?.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
  await new Promise<void>((resolve) => mockServer?.close(() => resolve()));
});

test("signed-out receipt request renders the receipt with no auth redirect", async () => {
  const response = await fetch(`${baseUrl}/receipts/${SHARE_TOKEN}`, { redirect: "manual" });
  const html = await response.text();

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("location"), null, "a receipt must not redirect to login");
  assert.match(html, /Proof receipt/);
  assert.match(html, /Verified/);
  assert.ok(html.includes(RECEIPT_SUMMARY), "the receipt summary must be rendered");
  assert.ok(html.includes(RECEIPT_PROMPT), "the receipt prompt must be rendered");
  assert.ok(html.includes("route gating test event"), "the receipt events must be rendered");
});

test("the receipt page carries its stored status and counts in metadata and share image", async () => {
  const page = await fetch(`${baseUrl}/receipts/${SHARE_TOKEN}`, { redirect: "manual" });
  const html = await page.text();
  assert.equal(page.status, 200);
  assert.match(html, /<title>Verified · 26 passed, 0 failed — Toby the Coder<\/title>/);
  assert.ok(html.includes("og:title") || html.includes("property=\"og:title\""), "og:title is set");
  assert.ok(
    html.includes(`/receipts/${SHARE_TOKEN}/opengraph-image`),
    "the receipt share image is attached",
  );

  const image = await fetch(`${baseUrl}/receipts/${SHARE_TOKEN}/opengraph-image`);
  assert.equal(image.status, 200);
  assert.match(image.headers.get("content-type") ?? "", /image\/png/);
  assert.ok((await image.arrayBuffer()).byteLength > 1000, "the share image has pixels");
});

test("signed-out session request redirects to /login", async () => {
  const response = await fetch(`${baseUrl}/s/${SESSION_ID}`, { redirect: "manual" });
  const location = response.headers.get("location");

  assert.equal(response.status, 307);
  assert.ok(location, "the session route must send a Location header");
  assert.equal(new URL(location, baseUrl).pathname, "/login");
});

const publicPages: Array<{ readonly href: string; readonly marker: RegExp }> = [
  { href: "/", marker: /Questions, answered/ },
  { href: "/how-it-works", marker: /The loop is the product/ },
  { href: "/repo-mode", marker: /Work where your code already lives/ },
  { href: "/pricing", marker: /Included with every plan/ },
  { href: "/contact", marker: /Talk to a person/ },
  { href: "/forgot-password", marker: /Password reset email is not set up/ },
  { href: "/reset-password", marker: /Request a new reset link/ },
  { href: "/privacy", marker: /Aggregate page views/ },
  { href: "/terms", marker: /Limits/ },
  { href: "/signup", marker: /Create account/ },
];

for (const { href, marker } of publicPages) {
  test(`public page ${href} renders for a signed-out visitor`, async () => {
    const response = await fetch(`${baseUrl}${href}`, { redirect: "manual" });
    const html = await response.text();
    assert.equal(response.status, 200, `${href} must answer 200`);
    assert.equal(response.headers.get("location"), null, `${href} must not redirect`);
    assert.match(html, marker, `${href} must render its content`);
  });
}

test("signed-out workspace and projects redirect to /login", async () => {
  for (const href of ["/projects", "/s"]) {
    const response = await fetch(`${baseUrl}${href}`, { redirect: "manual" });
    const location = response.headers.get("location");
    assert.equal(response.status, 307, `${href} status`);
    assert.ok(location, `${href} Location`);
    assert.equal(new URL(location, baseUrl).pathname, "/login");
  }
});

test("signed-out admin overview is forbidden and bad analytics input is refused", async () => {
  const overview = await fetch(`${baseUrl}/api/admin/overview`);
  assert.equal(overview.status, 403);

  const badPath = await fetch(`${baseUrl}/api/analytics`, {
    body: JSON.stringify({ path: "/admin" }),
    headers: { "content-type": "application/json" },
    method: "POST",
  });
  assert.equal(badPath.status, 400);
  const body = (await badPath.json()) as { error?: string };
  assert.match(body.error ?? "", /Unknown page/);
});

test("share image and sitemap advertise only real public pages", async () => {
  const sitemap = await fetch(`${baseUrl}/sitemap.xml`);
  assert.equal(sitemap.status, 200);
  const xml = await sitemap.text();
  for (const pathname of ["/", "/how-it-works", "/repo-mode", "/pricing", "/contact", "/privacy", "/terms"]) {
    assert.ok(xml.includes(`https://www.tobythecoder.space${pathname}<`), `sitemap has ${pathname}`);
  }
  for (const pathname of ["/login", "/signup", "/forgot-password", "/chat", "/projects"]) {
    assert.ok(!xml.includes(`https://www.tobythecoder.space${pathname}<`), `sitemap must not list ${pathname}`);
  }
  const share = await fetch(`${baseUrl}/opengraph-image`);
  assert.equal(share.status, 200);
  assert.match(share.headers.get("content-type") ?? "", /image\/png/);
});

test("public pages carry canonical tags, security headers and public cache headers", async () => {
  const canonicals: Array<[string, string]> = [
    ["/", "https://www.tobythecoder.space"],
    ["/how-it-works", "https://www.tobythecoder.space/how-it-works"],
    ["/repo-mode", "https://www.tobythecoder.space/repo-mode"],
    ["/pricing", "https://www.tobythecoder.space/pricing"],
    ["/contact", "https://www.tobythecoder.space/contact"],
    ["/privacy", "https://www.tobythecoder.space/privacy"],
    ["/terms", "https://www.tobythecoder.space/terms"],
    ["/login", "https://www.tobythecoder.space/login"],
    ["/signup", "https://www.tobythecoder.space/signup"],
    ["/forgot-password", "https://www.tobythecoder.space/forgot-password"],
  ];
  for (const [pathname, expected] of canonicals) {
    const response = await fetch(`${baseUrl}${pathname}`);
    const html = await response.text();
    assert.ok(
      html.includes(`<link rel="canonical" href="${expected}"/>`) ||
        html.includes(`<link rel="canonical" href="${expected}" />`),
      `${pathname} must carry canonical ${expected}`,
    );
    const csp = response.headers.get("content-security-policy") ?? "";
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.equal(response.headers.get("x-frame-options"), "DENY", `${pathname} X-Frame-Options`);
  }

  const home = await fetch(`${baseUrl}/`);
  const homeCache = home.headers.get("cache-control") ?? "";
  assert.doesNotMatch(homeCache, /private|no-store/, "homepage must not be private");
  assert.match(homeCache, /s-maxage=300/, "homepage must carry the 300s revalidate");
  assert.ok(!(await home.text()).includes("No public verified receipt is on record yet"));

  const chat = await fetch(`${baseUrl}/chat`, { redirect: "manual" });
  assert.equal(chat.status, 307);
  assert.match(chat.headers.get("cache-control") ?? "", /private|no-store/);
});

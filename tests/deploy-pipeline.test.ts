import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, before, describe, it } from "node:test";

import {
  addGoodDeployment,
  failedCheckLines,
  formatRollbackSummary,
  parseRecord,
  pickRollbackTarget,
  type GoodDeployment,
  type GoodDeploymentsRecord,
} from "../scripts/deploy/lib.ts";
import {
  EXPECTED_PRICING_TITLE,
  EXPECTED_TITLE,
  SITE_URL,
  runLiveSmoke,
} from "../scripts/deploy/live-smoke-lib.ts";
import { readVercelConfig, rollbackProduction } from "../scripts/deploy/vercel.ts";

const ROOT = path.resolve(import.meta.dirname, "..");

type Handler = (req: IncomingMessage, body: string, res: ServerResponse) => void | Promise<void>;

function listen(handler: Handler): Promise<{ server: Server; base: string }> {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      let body = "";
      req.on("data", (chunk) => {
        body += String(chunk);
      });
      req.on("end", () => {
        Promise.resolve(handler(req, body, res)).catch(() => {
          res.writeHead(500);
          res.end("handler error");
        });
      });
    });
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      resolve({ server, base: `http://127.0.0.1:${port}` });
    });
  });
}

const closeServer = (server: Server) =>
  new Promise<void>((resolve) => {
    server.close(() => resolve());
  });

const entry = (deploymentId: string, sha = "a".repeat(40)): GoodDeployment => ({
  deploymentId,
  sha,
  url: `https://${deploymentId}.vercel.app`,
  verifiedAt: "2026-12-21T00:00:00.000Z",
});

describe("good-deployments record", () => {
  it("parses a valid record", () => {
    const record: GoodDeploymentsRecord = { updatedAt: "2026-12-21T00:00:00.000Z", good: [entry("dpl_good")] };
    assert.deepEqual(parseRecord(JSON.stringify(record)), record);
  });

  it("rejects malformed records", () => {
    assert.throws(() => parseRecord("not json"), /not valid JSON/);
    assert.throws(() => parseRecord(JSON.stringify({ good: "nope" })), /malformed/);
    assert.throws(() => parseRecord(JSON.stringify({ good: [{ deploymentId: "bad-id" }] })), /invalid entry/);
  });

  it("puts the newest good deployment first, drops duplicates and keeps the last 10", () => {
    let record: GoodDeploymentsRecord = { updatedAt: "2026-01-01T00:00:00.000Z", good: [entry("dpl_old")] };
    record = addGoodDeployment(record, entry("dpl_new"), "2026-12-21T01:00:00.000Z");
    assert.deepEqual(record.good.map((item) => item.deploymentId), ["dpl_new", "dpl_old"]);
    assert.equal(record.updatedAt, "2026-12-21T01:00:00.000Z");

    record = addGoodDeployment(record, entry("dpl_old"), "2026-12-21T02:00:00.000Z");
    assert.deepEqual(record.good.map((item) => item.deploymentId), ["dpl_old", "dpl_new"]);
    assert.equal(record.good.length, 2);

    for (let i = 0; i < 15; i++) record = addGoodDeployment(record, entry(`dpl_${i}`));
    assert.equal(record.good.length, 10);
    assert.equal(record.good[0]!.deploymentId, "dpl_14");
    assert.equal(record.good[9]!.deploymentId, "dpl_5");
  });

  it("picks the newest good deployment that is not the one that failed", () => {
    const record: GoodDeploymentsRecord = { updatedAt: "2026-12-21T00:00:00.000Z", good: [entry("dpl_new"), entry("dpl_prev")] };
    assert.equal(pickRollbackTarget(record, "dpl_new")?.deploymentId, "dpl_prev");
    assert.equal(pickRollbackTarget(record, "dpl_other")?.deploymentId, "dpl_new");
    assert.equal(pickRollbackTarget({ updatedAt: record.updatedAt, good: [entry("dpl_new")] }, "dpl_new"), null);
  });

  it("ships a valid record with the current live deployment as a rollback target", () => {
    const record = parseRecord(readFileSync(path.join(ROOT, "deploy/good-deployments.json"), "utf8"));
    assert.ok(record.good.length >= 1);
    assert.ok(record.good.some((item) => item.deploymentId === "dpl_CCF5jch3eUQN152JySgnX97DTRiP"));
  });
});

describe("rollback summary", () => {
  it("names the failed checks, the rollback target and the post-rollback smoke result", () => {
    const summary = formatRollbackSummary({
      failedDeploymentId: "dpl_bad",
      failedSha: "b".repeat(40),
      failedChecks: ["GET /pricing 200: expected HTTP 200, got 502"],
      target: entry("dpl_good"),
      method: "Vercel rollback API",
      rollbackOk: true,
      postSmokePassed: true,
      postSmokePassedCount: 15,
      postSmokeTotal: 15,
      postSmokeFailedChecks: [],
    });
    assert.match(summary, /Failed smoke on deployment `dpl_bad`/);
    assert.match(summary, /GET \/pricing 200: expected HTTP 200, got 502/);
    assert.match(summary, /Last good deployment: `dpl_good`/);
    assert.match(summary, /Rolled back to `dpl_good` via Vercel rollback API\./);
    assert.match(summary, /Post-rollback live smoke: PASS \(15\/15 checks\)\./);
  });

  it("says loudly when the rollback itself failed", () => {
    const summary = formatRollbackSummary({
      failedDeploymentId: "dpl_bad",
      failedSha: "",
      failedChecks: [],
      target: entry("dpl_good"),
      method: "",
      rollbackOk: false,
      rollbackError: "HTTP 500",
      postSmokePassed: false,
      postSmokePassedCount: 0,
      postSmokeTotal: 0,
      postSmokeFailedChecks: [],
    });
    assert.match(summary, /\*\*Rollback FAILED\*\*: HTTP 500/);
    assert.match(summary, /Manual action is required\./);
  });
});

describe("rollbackProduction", () => {
  type MockOptions = { rollbackStatus?: number; flipOnRollback?: boolean; flipOnAssign?: boolean };
  let options: MockOptions = {};
  const calls: string[] = [];
  const state = { aliasDeployment: "dpl_old" };
  let mock: { server: Server; base: string };

  before(async () => {
    const started = await listen((req, body, res) => {
      const url = new URL(req.url ?? "/", "http://localhost");
      const pathname = url.pathname;
      calls.push(`${req.method} ${pathname}`);
      const json = (status: number, payload: unknown) => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(payload));
      };
      if (req.method === "POST" && /^\/v1\/projects\/prj_[^/]+\/rollback\/dpl_[^/]+$/.test(pathname)) {
        const status = options.rollbackStatus ?? 200;
        if (status === 200 && options.flipOnRollback !== false) state.aliasDeployment = pathname.split("/").pop()!;
        json(status, status === 200 ? {} : { error: { message: "rollback rejected" } });
        return;
      }
      if (req.method === "POST" && /^\/v2\/deployments\/dpl_[^/]+\/aliases$/.test(pathname)) {
        const alias = (JSON.parse(body) as { alias: string }).alias;
        if (options.flipOnAssign !== false && alias === "www.tobythecoder.space") state.aliasDeployment = pathname.split("/")[3]!;
        json(200, { alias });
        return;
      }
      if (req.method === "GET" && pathname === "/v4/aliases/www.tobythecoder.space") {
        json(200, { alias: "www.tobythecoder.space", deploymentId: state.aliasDeployment });
        return;
      }
      json(404, { error: { message: "not found" } });
    });
    mock = started;
  });

  after(async () => {
    await closeServer(mock.server);
  });

  const config = () =>
    readVercelConfig({ VERCEL_TOKEN: "test-token", VERCEL_API_BASE: mock.base, VERCEL_PROJECT_ID: "prj_test", VERCEL_TEAM_ID: "team_test" });

  it("uses project and team defaults when env does not override them", () => {
    const cfg = readVercelConfig({ VERCEL_TOKEN: "t" });
    assert.equal(cfg.projectId, "prj_YCvnKpM4lQZ1ZTLBviI8dokaPAPB");
    assert.equal(cfg.teamId, "team_0yUEoyyhxXZmzItCWBUTAX6y");
    assert.throws(() => readVercelConfig({}), /Missing VERCEL_TOKEN/);
  });

  it("uses the Vercel rollback API when it works", async () => {
    calls.length = 0;
    state.aliasDeployment = "dpl_old";
    options = { rollbackStatus: 200, flipOnRollback: true };
    const result = await rollbackProduction(config(), { deploymentId: "dpl_good" }, { aliasTimeoutMs: 500, aliasIntervalMs: 10 });
    assert.equal(result.method, "Vercel rollback API");
    assert.deepEqual(result.aliasesAssigned, []);
    assert.ok(calls.includes("POST /v1/projects/prj_test/rollback/dpl_good"));
  });

  it("falls back to direct alias assignment when the rollback API rejects the request", async () => {
    calls.length = 0;
    state.aliasDeployment = "dpl_old";
    options = { rollbackStatus: 400, flipOnAssign: true };
    const result = await rollbackProduction(config(), { deploymentId: "dpl_good" }, { aliasTimeoutMs: 500, aliasIntervalMs: 10 });
    assert.equal(result.method, "direct alias assignment");
    assert.deepEqual(result.aliasesAssigned, ["www.tobythecoder.space", "tobythecoder.vercel.app"]);
    assert.ok(calls.includes("POST /v2/deployments/dpl_good/aliases"));
  });

  it("throws when production never routes to the target deployment", async () => {
    state.aliasDeployment = "dpl_old";
    options = { rollbackStatus: 500, flipOnAssign: false };
    await assert.rejects(
      rollbackProduction(config(), { deploymentId: "dpl_good" }, { aliasTimeoutMs: 60, aliasIntervalMs: 10 }),
      /Rollback to dpl_good failed/,
    );
  });
});

describe("live smoke checks", () => {
  let server: Server;
  let base: string;
  let healthDatabase = "connected";
  let pricingTitle = EXPECTED_PRICING_TITLE;

  before(async () => {
    const started = await listen((req, body, res) => {
      const pathname = new URL(req.url ?? "/", "http://localhost").pathname;
      const send = (status: number, type: string, payload: string, headers: Record<string, string> = {}) => {
        res.writeHead(status, { "content-type": type, ...headers });
        res.end(payload);
      };
      if (pathname === "/") {
        send(200, "text/html; charset=utf-8", `<html><head><title>${EXPECTED_TITLE}</title></head><body>ok</body></html>`);
        return;
      }
      if (pathname === "/pricing") {
        send(200, "text/html; charset=utf-8", `<html><head><title>${pricingTitle}</title></head><body>$19 $49 $149</body></html>`);
        return;
      }
      if (["/how-it-works", "/repo-mode", "/contact", "/login", "/signup", "/forgot-password", "/privacy", "/terms"].includes(pathname)) {
        send(200, "text/html; charset=utf-8", "<html><body>ok</body></html>");
        return;
      }
      if (pathname === "/chat" || pathname === "/projects") {
        send(307, "text/html; charset=utf-8", "", { location: "/login" });
        return;
      }
      if (pathname === "/api/health") {
        send(200, "application/json", JSON.stringify({ database: healthDatabase, schema: "ready" }));
        return;
      }
      if (pathname === "/robots.txt") {
        send(200, "text/plain", "User-Agent: *\nDisallow: /chat\n");
        return;
      }
      if (pathname === "/sitemap.xml") {
        send(200, "application/xml", `<urlset><url><loc>${SITE_URL}/</loc></url></urlset>`);
        return;
      }
      send(404, "text/plain", "not found");
    });
    server = started.server;
    base = started.base;
  });

  after(async () => {
    await closeServer(server);
  });

  it("passes when every route answers correctly", async () => {
    healthDatabase = "connected";
    pricingTitle = EXPECTED_PRICING_TITLE;
    const report = await runLiveSmoke({ baseUrl: base });
    assert.equal(report.ok, true);
    assert.equal(report.checks.length, 15);
    assert.equal(report.passed, 15);
    assert.equal(report.failed, 0);
  });

  it("fails on a wrong health state, wrong title and a missing page", async () => {
    healthDatabase = "not configured";
    pricingTitle = "Wrong title";
    const report = await runLiveSmoke({ baseUrl: base, attempts: 2, delayMs: 5 });
    assert.equal(report.ok, false);
    assert.equal(report.failed, 2);
    const failed = failedCheckLines(report.checks);
    assert.ok(failed.some((line) => line.includes("database was")));
    assert.ok(failed.some((line) => line.includes("page <title>")));

    healthDatabase = "connected";
    pricingTitle = EXPECTED_PRICING_TITLE;
    const missing = await runLiveSmoke({ baseUrl: `${base}/missing` });
    assert.equal(missing.ok, false);
    assert.equal(missing.failed, missing.checks.length);
  });
});

describe("pipeline configuration", () => {
  it("turns off Vercel auto-deploys for main so only the pipeline deploys", () => {
    const vercel = JSON.parse(readFileSync(path.join(ROOT, "vercel.json"), "utf8")) as {
      git?: { deploymentEnabled?: { main?: boolean } };
    };
    assert.equal(vercel.git?.deploymentEnabled?.main, false);
  });

  it("CI runs typecheck, tests and build on pull requests, main pushes and manual dispatch", () => {
    const ci = readFileSync(path.join(ROOT, ".github/workflows/ci.yml"), "utf8");
    assert.match(ci, /pull_request:/);
    assert.match(ci, /push:\s*\n\s*branches: \[main\]/);
    assert.match(ci, /workflow_dispatch:/);
    assert.match(ci, /cancel-in-progress: true/);
    assert.match(ci, /corepack pnpm typecheck/);
    assert.match(ci, /corepack pnpm test/);
    assert.match(ci, /corepack pnpm build/);
  });

  it("deploy waits for CI on main and includes rollback and good-deploy record jobs", () => {
    const deploy = readFileSync(path.join(ROOT, ".github/workflows/deploy.yml"), "utf8");
    assert.match(deploy, /workflows: \["CI"\]/);
    assert.match(deploy, /head_branch == 'main'/);
    assert.match(deploy, /rollback\.ts/);
    assert.match(deploy, /record-good\.ts/);
    assert.match(deploy, /deploy\/good-deployments\.json/);
  });
});

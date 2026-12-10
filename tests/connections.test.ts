import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import {
  createConnectionsStore,
  isConnectionsDatabaseConfigured,
  isMissingTableError,
} from "../lib/connections-store.ts";
import {
  connectCookieSecret,
  exchangeCode,
  fetchRepoForToken,
  fetchViewerLogin,
  fetchViewerRepos,
  githubAuthorizeUrl,
  githubCallbackUrl,
  isRepoFullName,
  newConnectState,
  parseViewerRepos,
  publicOrigin,
  readGitHubAppCredentials,
  readRequestCookie,
  signConnectTicket,
  verifyConnectTicket,
} from "../lib/github-connect.ts";

const SECRET = "test-secret-for-connect-tickets-0123456789";
const REPO = {
  default_branch: "main",
  description: "An agent app",
  full_name: "laws-the-boss3200/tobythecoder-agent",
  html_url: "https://github.com/laws-the-boss3200/tobythecoder-agent",
  name: "tobythecoder-agent",
  owner: { login: "laws-the-boss3200" },
  private: false,
  pushed_at: "2026-12-09T10:00:00Z",
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json" },
    status,
  });
}

test("GitHub credentials need both values, and blank is not a value", () => {
  assert.equal(readGitHubAppCredentials({}), null);
  assert.equal(readGitHubAppCredentials({ GITHUB_CLIENT_ID: "id-only" }), null);
  assert.equal(readGitHubAppCredentials({ GITHUB_CLIENT_SECRET: "secret-only" }), null);
  assert.equal(readGitHubAppCredentials({ GITHUB_CLIENT_ID: "  ", GITHUB_CLIENT_SECRET: "s" }), null);
  assert.deepEqual(
    readGitHubAppCredentials({ GITHUB_CLIENT_ID: " id ", GITHUB_CLIENT_SECRET: "secret" }),
    { clientId: "id", clientSecret: "secret" },
  );
});

test("the consent URL carries the client id, callback, least-privilege scope and state", () => {
  const url = new URL(
    githubAuthorizeUrl({
      clientId: "client-123",
      redirectUri: githubCallbackUrl("https://www.tobythecoder.space"),
      state: "state-abc",
    }),
  );

  assert.equal(url.origin, "https://github.com");
  assert.equal(url.pathname, "/login/oauth/authorize");
  assert.equal(url.searchParams.get("client_id"), "client-123");
  assert.equal(
    url.searchParams.get("redirect_uri"),
    "https://www.tobythecoder.space/api/connections/github/callback",
  );
  assert.equal(url.searchParams.get("scope"), "read:user");
  assert.equal(url.searchParams.get("state"), "state-abc");
});

test("a trailing slash on the origin does not double up the callback path", () => {
  assert.equal(
    githubCallbackUrl("http://localhost:3000/"),
    "http://localhost:3000/api/connections/github/callback",
  );
});

test("a configured BETTER_AUTH_URL wins over the request's own host", () => {
  const request = new Request("http://10.0.0.2:3000/api/connections/github/start");
  assert.equal(
    publicOrigin(request, { BETTER_AUTH_URL: "https://www.tobythecoder.space/some/path" }),
    "https://www.tobythecoder.space",
  );
  assert.equal(publicOrigin(request, { BETTER_AUTH_URL: "not a url" }), "http://10.0.0.2:3000");
  assert.equal(publicOrigin(request, { BETTER_AUTH_URL: "  " }), "http://10.0.0.2:3000");
});

test("the public origin prefers the forwarded headers a proxy adds", () => {
  const proxied = new Request("http://10.0.0.2:3000/api/connections/github/start", {
    headers: { "x-forwarded-host": "www.tobythecoder.space", "x-forwarded-proto": "https" },
  });
  assert.equal(publicOrigin(proxied, {}), "https://www.tobythecoder.space");

  const hostOnly = new Request("http://10.0.0.2:3000/api/connections/github/start", {
    headers: { host: "localhost:3000" },
  });
  assert.equal(publicOrigin(hostOnly, {}), "http://localhost:3000");
});

test("each handshake gets its own state value", () => {
  const first = newConnectState();
  const second = newConnectState();
  assert.notEqual(first, second);
  assert.ok(first.length >= 32);
});

test("a connect ticket survives a round trip and is refused when edited or expired", () => {
  const ticket = { expiresAt: Date.now() + 60_000, login: "octocat", token: "gho_test_token" };
  const signed = signConnectTicket(ticket, SECRET);

  assert.deepEqual(verifyConnectTicket(signed, SECRET), ticket);

  const [payload, signature] = signed.split(".");
  const forgedPayload = Buffer.from(
    JSON.stringify({ ...ticket, login: "someone-else" }),
    "utf8",
  ).toString("base64url");
  assert.equal(verifyConnectTicket(`${forgedPayload}.${signature}`, SECRET), null);
  assert.equal(verifyConnectTicket(signed, `${SECRET}-wrong`), null);
  assert.equal(verifyConnectTicket(signed.slice(0, -2), SECRET), null);
  assert.equal(verifyConnectTicket("not-a-ticket", SECRET), null);
  assert.equal(verifyConnectTicket(undefined, SECRET), null);
  assert.equal(verifyConnectTicket(signConnectTicket({ ...ticket, expiresAt: Date.now() - 1 }, SECRET), SECRET), null);

  const noSecret = connectCookieSecret({});
  assert.ok(noSecret.length > 0, "a development run still has a signing secret");
  assert.equal(connectCookieSecret({ BETTER_AUTH_SECRET: "  " }), noSecret);
  assert.equal(connectCookieSecret({ BETTER_AUTH_SECRET: "real" }), "real");
});

test("a cookie is read by name among several and decoded", () => {
  const request = new Request("http://localhost:3000/settings/connections", {
    headers: { cookie: "theme=dark; toby_github_state=abc%2Fdef; other=1" },
  });
  assert.equal(readRequestCookie(request, "toby_github_state"), "abc/def");
  assert.equal(readRequestCookie(request, "missing"), undefined);
  assert.equal(readRequestCookie(new Request("http://localhost:3000/"), "toby_github_state"), undefined);
});

test("only a plain owner/name passes as a repository", () => {
  assert.equal(isRepoFullName("laws-the-boss3200/tobythecoder-agent"), true);
  assert.equal(isRepoFullName("octo/cat"), true);
  assert.equal(isRepoFullName("octo"), false);
  assert.equal(isRepoFullName("octo/cat/extra"), false);
  assert.equal(isRepoFullName("https://github.com/octo/cat"), false);
  assert.equal(isRepoFullName("octo cat/cat"), false);
  assert.equal(isRepoFullName(""), false);
});

test("a repo list drops rows this app cannot read", () => {
  const repos = parseViewerRepos([REPO, { full_name: 42 }, null, "nope"]);
  assert.equal(repos.length, 1);
  assert.deepEqual(repos[0], {
    defaultBranch: "main",
    description: "An agent app",
    fullName: "laws-the-boss3200/tobythecoder-agent",
    htmlUrl: "https://github.com/laws-the-boss3200/tobythecoder-agent",
    name: "tobythecoder-agent",
    owner: "laws-the-boss3200",
    private: false,
    pushedAt: "2026-12-09T10:00:00Z",
  });
  assert.deepEqual(parseViewerRepos({ not: "an array" }), []);
});

test("the code exchange reports a token, a refusal and a timeout", async () => {
  const credentials = { clientId: "id", clientSecret: "secret" };

  const ok = await exchangeCode({
    code: "code-1",
    credentials,
    fetchImpl: async (url, init) => {
      assert.equal(url, "https://github.com/login/oauth/access_token");
      assert.equal(init?.method, "POST");
      const body = new URLSearchParams(String(init?.body));
      assert.equal(body.get("client_id"), "id");
      assert.equal(body.get("code"), "code-1");
      assert.equal(body.get("redirect_uri"), "https://app.example/api/connections/github/callback");
      return jsonResponse(200, { access_token: "gho_live", token_type: "bearer" });
    },
    redirectUri: "https://app.example/api/connections/github/callback",
  });
  assert.deepEqual(ok, { ok: true, value: { token: "gho_live" } });

  const refused = await exchangeCode({
    code: "code-2",
    credentials,
    fetchImpl: async () =>
      jsonResponse(200, { error: "bad_verification_code", error_description: "The code is wrong" }),
    redirectUri: "https://app.example/api/connections/github/callback",
  });
  assert.equal(refused.ok, false);
  assert.equal(refused.ok === false && refused.status, 502);
  assert.match(refused.ok === false ? refused.message : "", /The code is wrong/);

  const offline = await exchangeCode({
    code: "code-3",
    credentials,
    fetchImpl: async () => {
      throw new Error("network down");
    },
    redirectUri: "https://app.example/api/connections/github/callback",
  });
  assert.equal(offline.ok === false && offline.status, 504);
});

test("the account lookup names the login and refuses a rejected token", async () => {
  const ok = await fetchViewerLogin("gho_live", async () => jsonResponse(200, { login: "octocat" }));
  assert.deepEqual(ok, { ok: true, value: { login: "octocat" } });

  const rejected = await fetchViewerLogin("bad", async () => jsonResponse(401, { message: "Bad credentials" }));
  assert.equal(rejected.ok === false && rejected.status, 502);
  assert.match(rejected.ok === false ? rejected.message : "", /Connect GitHub again/);
});

test("the repo list maps GitHub rows and reports a bad answer", async () => {
  const ok = await fetchViewerRepos("gho_live", async () => jsonResponse(200, [REPO]));
  assert.equal(ok.ok, true);
  assert.equal(ok.ok === true ? ok.value[0]?.fullName : "", "laws-the-boss3200/tobythecoder-agent");

  const broken = await fetchViewerRepos("gho_live", async () => jsonResponse(200, { message: "nope" }));
  assert.equal(broken.ok === false && broken.status, 502);
});

test("one repo read for the connecting token reports a missing repo clearly", async () => {
  const missing = await fetchRepoForToken(
    { name: "cat", owner: "octo", token: "gho_live" },
    async () => jsonResponse(404, { message: "Not Found" }),
  );
  assert.equal(missing.ok === false && missing.status, 422);
  assert.match(missing.ok === false ? missing.message : "", /does not exist or this account cannot see it/);

  const found = await fetchRepoForToken(
    { name: "tobythecoder-agent", owner: "laws-the-boss3200", token: "gho_live" },
    async (url, init) => {
      assert.equal(url, "https://api.github.com/repos/laws-the-boss3200/tobythecoder-agent");
      assert.equal((init?.headers as Record<string, string>).Authorization, "Bearer gho_live");
      return jsonResponse(200, REPO);
    },
  );
  assert.equal(found.ok, true);
});

test("a missing table or column is recognised, and any other database error is not", async () => {
  assert.equal(isMissingTableError({ code: "42P01" }), true);
  assert.equal(isMissingTableError({ message: 'relation "connections" does not exist' }), true);
  assert.equal(isMissingTableError({ code: "42703" }), true);
  assert.equal(isMissingTableError({ message: 'column "label" does not exist' }), true);
  assert.equal(isMissingTableError({ code: "23505", message: "duplicate key" }), false);
  assert.equal(isMissingTableError(new Error("socket closed")), false);
  assert.equal(isMissingTableError(null), false);
});

test("the store reports itself off without a database URL", () => {
  assert.equal(isConnectionsDatabaseConfigured({}), false);
  assert.equal(isConnectionsDatabaseConfigured({ DATABASE_URL: "  " }), false);
  assert.equal(
    isConnectionsDatabaseConfigured({ DATABASE_URL: "postgres://user@host/db" }),
    true,
  );
});

test("the migration defines the columns and the index on user_email", async () => {
  const sql = await readFile(new URL("../db/migrations/006_connections.sql", import.meta.url), "utf8");
  for (const column of ["id", "user_email", "provider", "provider_account", "repo_full_name", "created_at"]) {
    assert.match(sql, new RegExp(`\\b${column}\\b`), `the migration has ${column}`);
  }
  assert.match(sql, /create index if not exists connections_user_email_idx\s+on connections \(user_email\)/);
  assert.match(sql, /create table if not exists connections/);
});

test("migration 007 makes the repo optional and adds the label", async () => {
  const sql = await readFile(
    new URL("../db/migrations/007_connections_accounts.sql", import.meta.url),
    "utf8",
  );
  assert.match(sql, /alter column repo_full_name drop not null/);
  assert.match(sql, /add column if not exists label text/);
});

// The store tests run against a real Postgres. Without a URL they are skipped,
// so a checkout with no database still has a green suite.
const DATABASE_URL = process.env.CONNECTIONS_TEST_DATABASE_URL?.trim();

test(
  "add, list, replace and remove a connection in Postgres",
  { skip: DATABASE_URL ? false : "set CONNECTIONS_TEST_DATABASE_URL to run the store tests" },
  async () => {
    const { Pool } = await import("pg");
    const pool = new Pool({ connectionString: DATABASE_URL, max: 2 });
    const { listConnections, removeConnection, saveConnection } = createConnectionsStore(() => pool);

    const sql = await readFile(new URL("../db/migrations/006_connections.sql", import.meta.url), "utf8");
    await pool.query(sql);
    const accountsSql = await readFile(
      new URL("../db/migrations/007_connections_accounts.sql", import.meta.url),
      "utf8",
    );
    await pool.query(accountsSql);

    const owner = `store-${process.pid}@example.com`;
    const other = `other-${process.pid}@example.com`;
    await pool.query("delete from connections where user_email = any($1::text[])", [[owner, other]]);

    assert.deepEqual(await listConnections(owner), [], "a new person has no connection");

    const first = await saveConnection({
      provider: "github",
      providerAccount: "laws-the-boss3200",
      repoFullName: "laws-the-boss3200/tobythecoder-agent",
      userEmail: owner,
    });
    assert.equal(first.provider, "github");
    assert.equal(first.providerAccount, "laws-the-boss3200");
    assert.equal(first.repoFullName, "laws-the-boss3200/tobythecoder-agent");
    assert.equal(first.userEmail, owner);
    assert.ok(first.id.startsWith("conn_"));

    const listed = await listConnections(owner);
    assert.equal(listed.length, 1);
    assert.equal(listed[0]?.id, first.id);

    // One repo per provider: connecting again replaces the old row.
    const second = await saveConnection({
      provider: "github",
      providerAccount: "laws-the-boss3200",
      repoFullName: "laws-the-boss3200/other-repo",
      userEmail: owner,
    });
    const afterReplace = await listConnections(owner);
    assert.equal(afterReplace.length, 1);
    assert.equal(afterReplace[0]?.id, second.id);
    assert.equal(afterReplace[0]?.repoFullName, "laws-the-boss3200/other-repo");

    // Another person sees nothing of this.
    assert.deepEqual(await listConnections(other), []);

    // A Google connection has no repository: the label carries the address.
    const google = await saveConnection({
      label: "greg@example.com",
      provider: "google",
      providerAccount: "greg@example.com",
      repoFullName: null,
      userEmail: owner,
    });
    assert.equal(google.provider, "google");
    assert.equal(google.repoFullName, null);
    assert.equal(google.label, "greg@example.com");

    const withGoogle = await listConnections(owner);
    assert.equal(withGoogle.length, 2, "GitHub and Google are separate rows");
    const googleRow = withGoogle.find((row) => row.provider === "google");
    assert.equal(googleRow?.label, "greg@example.com");
    assert.equal(googleRow?.providerAccount, "greg@example.com");
    const githubRow = withGoogle.find((row) => row.provider === "github");
    assert.equal(githubRow?.repoFullName, "laws-the-boss3200/other-repo");
    assert.equal(githubRow?.label, null, "the GitHub row is unchanged");

    // Disconnecting Google leaves the GitHub row alone.
    assert.equal(await removeConnection(owner, "google"), true);
    const afterGoogle = await listConnections(owner);
    assert.equal(afterGoogle.length, 1);
    assert.equal(afterGoogle[0]?.provider, "github");
    assert.equal(await removeConnection(owner, "google"), false);

    assert.equal(await removeConnection(owner, "github"), true);
    assert.deepEqual(await listConnections(owner), []);
    assert.equal(await removeConnection(owner, "github"), false);

    // A real Postgres error for a table that is not there is classified as missing.
    let caught: unknown;
    try {
      await pool.query("select * from connections_that_do_not_exist");
    } catch (error) {
      caught = error;
    }
    assert.equal(isMissingTableError(caught), true);

    await pool.query("delete from connections where user_email = any($1::text[])", [[owner, other]]);
    await pool.end();
  },
);

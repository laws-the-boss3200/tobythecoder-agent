import assert from "node:assert/strict";
import { test } from "node:test";

import {
  DEVICE_CODE_COOKIE,
  handleGitHubDevicePoll,
  pollDeviceToken,
  readGitHubClientId,
  signDeviceCookie,
  startDeviceFlow,
  verifyConnectTicket,
  verifyDeviceCookie,
} from "../lib/github-connect.ts";

const SECRET = "test-secret-for-device-cookies-0123456789";
const ENV = { BETTER_AUTH_SECRET: SECRET, GITHUB_CLIENT_ID: "Ov23testid" };
const REQUEST_URL = "https://app.example/api/connections/github/device";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json" },
    status,
  });
}

function deviceCookie(
  deviceCode = "device-code-1",
  now: number = Date.now(),
): string {
  return signDeviceCookie({ deviceCode, expiresAt: now + 900_000, state: "state-1" }, SECRET);
}

function pollRequest(cookie?: string): Request {
  return new Request(REQUEST_URL, {
    headers: cookie ? { cookie: `${DEVICE_CODE_COOKIE}=${cookie}` } : {},
    method: "POST",
  });
}

const CALLER = { email: "greg@example.com" };

test("GitHub connect needs only the client id, and blank is not a value", () => {
  assert.equal(readGitHubClientId({}), null);
  assert.equal(readGitHubClientId({ GITHUB_CLIENT_ID: "   " }), null);
  assert.equal(readGitHubClientId({ GITHUB_CLIENT_ID: " Ov23testid " }), "Ov23testid");
  assert.equal(readGitHubClientId({ GITHUB_CLIENT_SECRET: "secret-only" }), null);
});

test("the device code start asks for read:user and reads every field", async () => {
  const started = await startDeviceFlow({
    clientId: "Ov23testid",
    fetchImpl: async (url, init) => {
      assert.equal(url, "https://github.com/login/device/code");
      assert.equal(init?.method, "POST");
      const body = new URLSearchParams(String(init?.body));
      assert.equal(body.get("client_id"), "Ov23testid");
      assert.equal(body.get("scope"), "read:user");
      assert.equal(body.get("client_secret"), null, "the device flow sends no secret");
      const headers = init?.headers as Record<string, string>;
      assert.equal(headers.Accept, "application/json");
      return jsonResponse(200, {
        device_code: "dc-1",
        expires_in: 900,
        interval: 5,
        user_code: "ABCD-1234",
        verification_uri: "https://github.com/login/device",
      });
    },
  });

  assert.deepEqual(started, {
    ok: true,
    value: {
      deviceCode: "dc-1",
      expiresIn: 900,
      interval: 5,
      userCode: "ABCD-1234",
      verificationUri: "https://github.com/login/device",
    },
  });
});

test("a device code answer this app cannot read is an error, never a crash", async () => {
  const empty = await startDeviceFlow({
    clientId: "id",
    fetchImpl: async () => jsonResponse(200, {}),
  });
  assert.equal(empty.ok === false && empty.status, 502);
  assert.match(empty.ok === false ? empty.message : "", /could not read/);

  const notJson = await startDeviceFlow({
    clientId: "id",
    fetchImpl: async () => new Response("<html>nope</html>", { status: 200 }),
  });
  assert.equal(notJson.ok === false && notJson.status, 502);

  const refused = await startDeviceFlow({
    clientId: "id",
    fetchImpl: async () => jsonResponse(200, { error: "incorrect_client_credentials" }),
  });
  assert.equal(refused.ok === false && refused.status, 502);
  assert.match(refused.ok === false ? refused.message : "", /incorrect_client_credentials/);

  const offline = await startDeviceFlow({
    clientId: "id",
    fetchImpl: async () => {
      throw new Error("network down");
    },
  });
  assert.equal(offline.ok === false && offline.status, 504);
});

test("a poll maps every GitHub answer to a clear result", async () => {
  const answers: Array<[unknown, string]> = [
    [{ access_token: "gho_live", token_type: "bearer" }, "ok"],
    [{ error: "authorization_pending" }, "pending"],
    [{ error: "slow_down" }, "slow_down"],
    [{ error: "expired_token" }, "expired"],
    [{ error: "access_denied" }, "denied"],
  ];

  for (const [body, expected] of answers) {
    const polled = await pollDeviceToken({
      clientId: "Ov23testid",
      deviceCode: "dc-1",
      fetchImpl: async (url, init) => {
        assert.equal(url, "https://github.com/login/oauth/access_token");
        assert.equal(init?.method, "POST");
        const sent = new URLSearchParams(String(init?.body));
        assert.equal(sent.get("client_id"), "Ov23testid");
        assert.equal(sent.get("device_code"), "dc-1");
        assert.equal(sent.get("grant_type"), "urn:ietf:params:oauth:grant-type:device_code");
        assert.equal(sent.get("client_secret"), null, "no secret is sent");
        return jsonResponse(200, body);
      },
    });
    assert.equal(polled.ok, true, `GitHub's ${expected} answer is a result`);
    assert.equal(polled.ok === true ? polled.value.status : "none", expected);
    if (polled.ok && polled.value.status === "ok") {
      assert.equal(polled.value.token, "gho_live");
    }
  }
});

test("an unknown poll answer is a plain error, and a timeout is reported", async () => {
  const unknown = await pollDeviceToken({
    clientId: "id",
    deviceCode: "dc-1",
    fetchImpl: async () =>
      jsonResponse(200, { error: "bad_verification_code", error_description: "The code is wrong" }),
  });
  assert.equal(unknown.ok === false && unknown.status, 502);
  assert.match(unknown.ok === false ? unknown.message : "", /The code is wrong/);

  const unreadable = await pollDeviceToken({
    clientId: "id",
    deviceCode: "dc-1",
    fetchImpl: async () => new Response("not json", { status: 200 }),
  });
  assert.equal(unreadable.ok === false && unreadable.status, 502);
  assert.match(unreadable.ok === false ? unreadable.message : "", /could not read/);

  const offline = await pollDeviceToken({
    clientId: "id",
    deviceCode: "dc-1",
    fetchImpl: async () => {
      throw new Error("network down");
    },
  });
  assert.equal(offline.ok === false && offline.status, 504);
});

test("the device cookie survives a round trip and is refused when edited or expired", () => {
  const value = deviceCookie("dc-1");
  assert.deepEqual(verifyDeviceCookie(value, SECRET), {
    deviceCode: "dc-1",
    expiresAt: verifyDeviceCookie(value, SECRET)?.expiresAt,
    state: "state-1",
  });

  const [payload, signature] = value.split(".");
  const forged = Buffer.from(JSON.stringify({ d: "other", e: Date.now() + 60_000, s: "state-1" })).toString(
    "base64url",
  );
  assert.equal(verifyDeviceCookie(`${forged}.${signature}`, SECRET), null);
  assert.equal(verifyDeviceCookie(value, `${SECRET}-wrong`), null);
  assert.equal(verifyDeviceCookie(value.slice(0, -2), SECRET), null);
  assert.equal(verifyDeviceCookie("not-a-cookie", SECRET), null);
  assert.equal(verifyDeviceCookie(undefined, SECRET), null);

  const expired = signDeviceCookie({ deviceCode: "dc-1", expiresAt: Date.now() - 1, state: "s" }, SECRET);
  assert.equal(verifyDeviceCookie(expired, SECRET), null);
});

test("a signed-out poll is refused before anything else", async () => {
  const answer = await handleGitHubDevicePoll({
    caller: undefined,
    env: ENV,
    request: pollRequest(deviceCookie()),
  });
  assert.equal(answer.status, 401);
  assert.equal(answer.body.code, "SIGNED_OUT");
  assert.equal(answer.ticket, undefined);
});

test("a poll with no device cookie, or a forged one, is a 400", async () => {
  const missing = await handleGitHubDevicePoll({ caller: CALLER, env: ENV, request: pollRequest() });
  assert.equal(missing.status, 400);
  assert.equal(missing.body.code, "GITHUB_DEVICE_MISSING");

  const [payload] = deviceCookie().split(".");
  const forged = await handleGitHubDevicePoll({
    caller: CALLER,
    env: ENV,
    request: pollRequest(`${payload}.forged-signature`),
  });
  assert.equal(forged.status, 400);
  assert.equal(forged.body.code, "GITHUB_DEVICE_MISSING");
  assert.equal(forged.ticket, undefined);
});

test("a poll with no client id answers 503, not a crash", async () => {
  const answer = await handleGitHubDevicePoll({
    caller: CALLER,
    env: { BETTER_AUTH_SECRET: SECRET },
    request: pollRequest(deviceCookie()),
  });
  assert.equal(answer.status, 503);
  assert.equal(answer.body.code, "GITHUB_NOT_CONFIGURED");
});

test("a pending poll says pending and sets no ticket", async () => {
  const answer = await handleGitHubDevicePoll({
    caller: CALLER,
    env: ENV,
    fetchImpl: async () => jsonResponse(200, { error: "authorization_pending" }),
    request: pollRequest(deviceCookie()),
  });
  assert.equal(answer.status, 200);
  assert.deepEqual(answer.body, { status: "pending" });
  assert.equal(answer.ticket, undefined);
  assert.equal(answer.clearDevice, undefined, "the cookie stays for the next poll");
});

test("a slow_down poll says slow_down and keeps the cookie", async () => {
  const answer = await handleGitHubDevicePoll({
    caller: CALLER,
    env: ENV,
    fetchImpl: async (url) => {
      assert.equal(url, "https://github.com/login/oauth/access_token");
      return jsonResponse(200, { error: "slow_down" });
    },
    request: pollRequest(deviceCookie()),
  });
  assert.equal(answer.status, 200);
  assert.deepEqual(answer.body, { status: "slow_down" });
  assert.equal(answer.clearDevice, undefined);
});

test("an expired code says expired and clears the cookie", async () => {
  const answer = await handleGitHubDevicePoll({
    caller: CALLER,
    env: ENV,
    fetchImpl: async () => jsonResponse(200, { error: "expired_token" }),
    request: pollRequest(deviceCookie()),
  });
  assert.equal(answer.status, 200);
  assert.equal(answer.body.status, "expired");
  assert.equal(answer.clearDevice, true);
  assert.equal(answer.ticket, undefined);
});

test("a denied code says denied and clears the cookie", async () => {
  const answer = await handleGitHubDevicePoll({
    caller: CALLER,
    env: ENV,
    fetchImpl: async () => jsonResponse(200, { error: "access_denied" }),
    request: pollRequest(deviceCookie()),
  });
  assert.equal(answer.status, 200);
  assert.equal(answer.body.status, "denied");
  assert.equal(answer.clearDevice, true);
  assert.equal(answer.ticket, undefined);
});

test("a done poll answers the login and sets the signed ticket cookie", async () => {
  const calls: string[] = [];
  const answer = await handleGitHubDevicePoll({
    caller: CALLER,
    env: ENV,
    fetchImpl: async (url, init) => {
      calls.push(url);
      if (url === "https://github.com/login/oauth/access_token") {
        return jsonResponse(200, { access_token: "gho_live", token_type: "bearer" });
      }
      assert.equal(url, "https://api.github.com/user");
      assert.equal((init?.headers as Record<string, string>).Authorization, "Bearer gho_live");
      return jsonResponse(200, { login: "octocat" });
    },
    now: 1_700_000_000_000,
    request: pollRequest(deviceCookie()),
  });

  assert.deepEqual(calls, [
    "https://github.com/login/oauth/access_token",
    "https://api.github.com/user",
  ]);
  assert.equal(answer.status, 200);
  assert.deepEqual(answer.body, { login: "octocat", status: "ok" });
  assert.equal(answer.clearDevice, true);
  assert.equal(answer.secure, true);
  assert.ok(answer.ticket, "a ticket is set");

  const ticket = verifyConnectTicket(answer.ticket, SECRET, 1_700_000_000_000);
  assert.equal(ticket?.login, "octocat");
  assert.equal(ticket?.token, "gho_live");
  assert.equal(JSON.stringify(answer.body).includes("gho_live"), false, "the token stays out of the body");
});

test("a done poll whose account lookup fails answers an error and no ticket", async () => {
  const answer = await handleGitHubDevicePoll({
    caller: CALLER,
    env: ENV,
    fetchImpl: async (url) =>
      url === "https://api.github.com/user"
        ? jsonResponse(401, { message: "Bad credentials" })
        : jsonResponse(200, { access_token: "gho_live" }),
    request: pollRequest(deviceCookie()),
  });
  assert.equal(answer.status, 502);
  assert.equal(answer.body.status, "error");
  assert.equal(answer.ticket, undefined);
  assert.match(String(answer.body.error), /Connect GitHub again/);
});

test("a poll that cannot reach GitHub answers an error and no ticket", async () => {
  const answer = await handleGitHubDevicePoll({
    caller: CALLER,
    env: ENV,
    fetchImpl: async () => {
      throw new Error("network down");
    },
    request: pollRequest(deviceCookie()),
  });
  assert.equal(answer.status, 504);
  assert.equal(answer.body.status, "error");
  assert.equal(answer.ticket, undefined);
});

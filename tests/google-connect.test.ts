import assert from "node:assert/strict";
import { test } from "node:test";

import {
  GOOGLE_CONNECT_SCOPES,
  exchangeGoogleCode,
  fetchGoogleAccount,
  googleAuthorizeUrl,
  googleCallbackUrl,
  readGoogleConnectCredentials,
} from "../lib/google-connect.ts";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json" },
    status,
  });
}

test("Google connect credentials need both values, and blank is not a value", () => {
  assert.equal(readGoogleConnectCredentials({}), null);
  assert.equal(readGoogleConnectCredentials({ GOOGLE_CONNECT_CLIENT_ID: "id-only" }), null);
  assert.equal(readGoogleConnectCredentials({ GOOGLE_CONNECT_CLIENT_SECRET: "secret-only" }), null);
  assert.equal(
    readGoogleConnectCredentials({ GOOGLE_CONNECT_CLIENT_ID: "  ", GOOGLE_CONNECT_CLIENT_SECRET: "s" }),
    null,
  );
  assert.deepEqual(
    readGoogleConnectCredentials({
      GOOGLE_CONNECT_CLIENT_ID: " id ",
      GOOGLE_CONNECT_CLIENT_SECRET: "secret",
    }),
    { clientId: "id", clientSecret: "secret" },
  );
});

test("the sign-in client is never used for connections", () => {
  // GOOGLE_CLIENT_ID belongs to sign-in; a deployment may have one and not the other.
  assert.equal(
    readGoogleConnectCredentials({ GOOGLE_CLIENT_ID: "signin-id", GOOGLE_CLIENT_SECRET: "signin-secret" }),
    null,
  );
});

test("the consent URL asks for read-only Gmail and Calendar and carries the state", () => {
  const url = new URL(
    googleAuthorizeUrl({
      clientId: "client-123",
      redirectUri: googleCallbackUrl("https://www.tobythecoder.space"),
      state: "state-abc",
    }),
  );

  assert.equal(url.origin, "https://accounts.google.com");
  assert.equal(url.pathname, "/o/oauth2/v2/auth");
  assert.equal(url.searchParams.get("client_id"), "client-123");
  assert.equal(
    url.searchParams.get("redirect_uri"),
    "https://www.tobythecoder.space/api/connections/google/callback",
  );
  assert.equal(url.searchParams.get("response_type"), "code");
  assert.equal(url.searchParams.get("state"), "state-abc");
  assert.equal(url.searchParams.get("access_type"), "online");

  const scope = url.searchParams.get("scope") ?? "";
  assert.deepEqual(scope.split(" "), [
    "openid",
    "email",
    "https://www.googleapis.com/auth/gmail.readonly",
    "https://www.googleapis.com/auth/calendar.readonly",
  ]);
  assert.deepEqual([...GOOGLE_CONNECT_SCOPES], scope.split(" "));
  assert.ok(!scope.includes("gmail.modify"), "nothing beyond read access is requested");
});

test("a trailing slash on the origin does not double up the callback path", () => {
  assert.equal(
    googleCallbackUrl("http://localhost:3000/"),
    "http://localhost:3000/api/connections/google/callback",
  );
});

test("the code exchange reports a token, a refusal and a timeout", async () => {
  const credentials = { clientId: "id", clientSecret: "secret" };
  const redirectUri = "https://app.example/api/connections/google/callback";

  const ok = await exchangeGoogleCode({
    code: "code-1",
    credentials,
    fetchImpl: async (url, init) => {
      assert.equal(url, "https://oauth2.googleapis.com/token");
      assert.equal(init?.method, "POST");
      const body = new URLSearchParams(String(init?.body));
      assert.equal(body.get("client_id"), "id");
      assert.equal(body.get("code"), "code-1");
      assert.equal(body.get("grant_type"), "authorization_code");
      assert.equal(body.get("redirect_uri"), redirectUri);
      return jsonResponse(200, { access_token: "ya29.live" });
    },
    redirectUri,
  });
  assert.deepEqual(ok, { ok: true, value: { token: "ya29.live" } });

  const refused = await exchangeGoogleCode({
    code: "code-2",
    credentials,
    fetchImpl: async () => jsonResponse(400, { error_description: "Bad Request" }),
    redirectUri,
  });
  assert.equal(refused.ok === false && refused.status, 502);
  assert.match(refused.ok === false ? refused.message : "", /Bad Request/);

  const offline = await exchangeGoogleCode({
    code: "code-3",
    credentials,
    fetchImpl: async () => {
      throw new Error("network down");
    },
    redirectUri,
  });
  assert.equal(offline.ok === false && offline.status, 504);
});

test("the account lookup returns the address and refuses a rejected token", async () => {
  const ok = await fetchGoogleAccount("ya29.live", async (url) => {
    assert.equal(url, "https://www.googleapis.com/oauth2/v3/userinfo");
    return jsonResponse(200, { email: "greg@example.com", email_verified: true });
  });
  assert.deepEqual(ok, { ok: true, value: { email: "greg@example.com" } });

  const rejected = await fetchGoogleAccount("bad", async () => jsonResponse(401, {}));
  assert.equal(rejected.ok === false && rejected.status, 502);

  const empty = await fetchGoogleAccount("ya29.live", async () => jsonResponse(200, { sub: "123" }));
  assert.equal(empty.ok === false && empty.status, 502);
  assert.match(empty.ok === false ? empty.message : "", /did not return an address/);
});

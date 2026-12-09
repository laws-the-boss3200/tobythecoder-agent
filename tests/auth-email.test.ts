import assert from "node:assert/strict";
import { test } from "node:test";

import {
  nameFromEmail,
  passwordLengthError,
  signInErrorMessage,
  signUpErrorMessage,
  WRONG_CREDENTIALS,
} from "../lib/auth-errors.ts";
import { createAuth } from "../lib/auth-config.ts";
import { MIN_PASSWORD_LENGTH, readGoogleCredentials } from "../lib/auth-options.ts";

// No database is passed, so Better Auth keeps accounts in memory for this
// process. The sign-up, sign-in and provider logic is the real library code,
// driven through the same settings factory the app uses.
const SETTINGS = {
  allowedHosts: ["localhost:3000"],
  minPasswordLength: MIN_PASSWORD_LENGTH,
  protocol: "https" as const,
  secret: "test-secret-only-for-the-test-run-0123456789",
  sessionMaxAgeSeconds: 60 * 60,
};

const auth = createAuth(SETTINGS);

// A direct auth.api call has no request to read the host from, so name one.
const HEADERS = new Headers({ host: "localhost:3000" });

const PASSWORD = "correct-horse-battery";
let counter = 0;

function newEmail(label: string): string {
  counter += 1;
  return `${label}-${process.pid}-${counter}@example.com`;
}

async function signUp(email: string, password = PASSWORD) {
  return auth.api.signUpEmail({
    body: { email, name: "Test Person", password },
    headers: HEADERS,
  });
}

async function signIn(email: string, password: string) {
  return auth.api.signInEmail({ body: { email, password }, headers: HEADERS });
}

type CapturedError = {
  readonly body?: { readonly code?: string; readonly message?: string };
  readonly statusCode?: number;
};

/** Runs a call that must fail and returns what Better Auth threw. */
async function failure(promise: Promise<unknown>): Promise<CapturedError> {
  try {
    await promise;
  } catch (error) {
    return error as CapturedError;
  }
  assert.fail("expected the call to fail");
}

test("sign-up creates an account and signs the person in", async () => {
  const email = newEmail("new");
  const created = await signUp(email);

  assert.equal(created.user.email, email);
  assert.ok(created.user.id, "a user id is stored");
  assert.ok(created.token, "a session token comes back");
});

test("sign-in with the right password succeeds", async () => {
  const email = newEmail("right");
  await signUp(email);

  const signedIn = await signIn(email, PASSWORD);
  assert.equal(signedIn.user.email, email);
  assert.ok(signedIn.token);
});

test("sign-in with a wrong password fails with one generic message", async () => {
  const email = newEmail("wrong");
  await signUp(email);

  const error = await failure(signIn(email, "not-the-password"));
  assert.equal(error.statusCode, 401);
  assert.equal(error.body?.code, "INVALID_EMAIL_OR_PASSWORD");
  assert.equal(error.body?.message, "Invalid email or password");
});

test("sign-in with an unknown email fails the same way as a wrong password", async () => {
  const error = await failure(signIn(newEmail("nobody"), PASSWORD));
  assert.equal(error.statusCode, 401);
  assert.equal(error.body?.code, "INVALID_EMAIL_OR_PASSWORD");
  assert.equal(error.body?.message, "Invalid email or password");
});

test("sign-up rejects a password shorter than the minimum", async () => {
  assert.equal(MIN_PASSWORD_LENGTH, 8);
  const short = "short12"; // 7 characters
  assert.ok(short.length < MIN_PASSWORD_LENGTH);

  const error = await failure(signUp(newEmail("short"), short));
  assert.equal(error.statusCode, 400);
  assert.equal(error.body?.code, "PASSWORD_TOO_SHORT");
});

test("sign-up rejects an email that is already registered", async () => {
  const email = newEmail("taken");
  await signUp(email);

  const error = await failure(signUp(email));
  assert.equal(error.statusCode, 422);
  assert.equal(error.body?.code, "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL");
});

test("the sign-in form shows one clear message for a wrong password or unknown email", () => {
  assert.equal(signInErrorMessage("INVALID_EMAIL_OR_PASSWORD"), WRONG_CREDENTIALS);
  assert.equal(signInErrorMessage(undefined), WRONG_CREDENTIALS);
  assert.equal(signInErrorMessage("INVALID_EMAIL"), "Enter a valid email address.");
});

test("the sign-up form names a taken email and a short password", () => {
  assert.equal(
    signUpErrorMessage("USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"),
    "An account with this email already exists. Sign in instead.",
  );
  assert.equal(
    signUpErrorMessage("PASSWORD_TOO_SHORT"),
    `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
  );
  assert.equal(
    passwordLengthError("seven77"),
    `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
  );
  assert.equal(passwordLengthError("eight888"), undefined);
  assert.equal(nameFromEmail("greg@example.com"), "greg");
});

test("the Google button stays hidden unless both credentials are set", () => {
  assert.equal(readGoogleCredentials({}), null);
  assert.equal(readGoogleCredentials({ GOOGLE_CLIENT_ID: "id-only" }), null);
  assert.equal(readGoogleCredentials({ GOOGLE_CLIENT_SECRET: "secret-only" }), null);
  assert.equal(
    readGoogleCredentials({ GOOGLE_CLIENT_ID: "  ", GOOGLE_CLIENT_SECRET: "secret" }),
    null,
    "a blank id is not a credential",
  );
  assert.deepEqual(
    readGoogleCredentials({ GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret" }),
    { clientId: "id", clientSecret: "secret" },
  );
});

test("Google is switched off in the auth config when its credentials are absent", async () => {
  const error = await failure(
    auth.api.signInSocial({
      body: { callbackURL: "/chat", provider: "google" },
      headers: HEADERS,
    }),
  );
  assert.equal(error.statusCode, 404);
});

test("Google sends the registered callback URL when its credentials are set", async () => {
  const withGoogle = createAuth({
    ...SETTINGS,
    google: { clientId: "test-client.apps.googleusercontent.com", clientSecret: "test-secret" },
  });

  const result = await withGoogle.api.signInSocial({
    body: { callbackURL: "/chat", provider: "google" },
    headers: HEADERS,
  });

  assert.ok(result.url, "an authorization URL comes back");
  const url = new URL(result.url);
  assert.equal(url.hostname, "accounts.google.com");
  assert.equal(url.searchParams.get("client_id"), "test-client.apps.googleusercontent.com");
  assert.equal(
    url.searchParams.get("redirect_uri"),
    "https://localhost:3000/api/auth/callback/google",
  );
});

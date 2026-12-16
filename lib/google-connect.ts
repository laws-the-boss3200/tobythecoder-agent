/**
 * The Google side of a connection: one consent screen for Gmail and Calendar,
 * read-only, and the two reads that come back with it.
 *
 * A separate client from the sign-in one (lib/auth-options.ts): these scopes
 * are wider than "who is this", and a deployment may turn one on without the
 * other. Nothing here reads a secret at import time, so the tests drive it with
 * an injected fetch.
 */
export const GOOGLE_AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo";

/** Read-only. Gmail and Calendar are both needed for the two rows this covers. */
export const GOOGLE_CONNECT_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/calendar.readonly",
] as const;

export const GOOGLE_STATE_COOKIE = "toby_google_state";

const REQUEST_TIMEOUT_MS = 10_000;

export type GoogleConnectCredentials = {
  readonly clientId: string;
  readonly clientSecret: string;
};

/** Both values or null: a half-configured client never completes a handshake. */
export function readGoogleConnectCredentials(
  env: Record<string, string | undefined> = process.env,
): GoogleConnectCredentials | null {
  const clientId = env.GOOGLE_CONNECT_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CONNECT_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

/** The URL Google sends the person back to. Register it on the OAuth client. */
export function googleCallbackUrl(origin: string): string {
  return `${origin.replace(/\/$/, "")}/api/connections/google/callback`;
}

/** Ask for the mail and calendar scopes, plus the address to show in the row. */
export function googleAuthorizeUrl(input: {
  readonly clientId: string;
  readonly redirectUri: string;
  readonly state: string;
}): string {
  const url = new URL(GOOGLE_AUTHORIZE_URL);
  url.searchParams.set("client_id", input.clientId);
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GOOGLE_CONNECT_SCOPES.join(" "));
  url.searchParams.set("state", input.state);
  // No refresh token is stored, so offline access is not requested.
  url.searchParams.set("access_type", "online");
  url.searchParams.set("prompt", "consent");
  return url.toString();
}

export type GoogleResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly message: string; readonly ok: false; readonly status: number };

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

function failure<T>(status: number, message: string): GoogleResult<T> {
  return { message, ok: false, status };
}

/** Trades the one-time code for an access token. */
export async function exchangeGoogleCode(input: {
  readonly code: string;
  readonly credentials: GoogleConnectCredentials;
  readonly fetchImpl?: FetchLike;
  readonly redirectUri: string;
}): Promise<GoogleResult<{ readonly token: string }>> {
  const fetchImpl = input.fetchImpl ?? fetch;

  let response: Response;
  try {
    response = await fetchImpl(GOOGLE_TOKEN_URL, {
      body: new URLSearchParams({
        client_id: input.credentials.clientId,
        client_secret: input.credentials.clientSecret,
        code: input.code,
        grant_type: "authorization_code",
        redirect_uri: input.redirectUri,
      }).toString(),
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      method: "POST",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    return failure(504, "Google did not answer in time.");
  }

  const body = (await response.json().catch(() => null)) as
    | { access_token?: unknown; error?: unknown; error_description?: unknown }
    | null;

  if (!response.ok) {
    const detail = typeof body?.error_description === "string" ? body.error_description : "";
    return failure(
      502,
      detail ? `Google refused the code: ${detail}` : `Google answered ${response.status} when exchanging the code.`,
    );
  }
  if (typeof body?.access_token !== "string" || !body.access_token) {
    return failure(502, "Google returned no access token.");
  }
  return { ok: true, value: { token: body.access_token } };
}

/** The address of the account that just consented. */
export async function fetchGoogleAccount(
  token: string,
  fetchImpl: FetchLike = fetch,
): Promise<GoogleResult<{ readonly email: string }>> {
  let response: Response;
  try {
    response = await fetchImpl(GOOGLE_USERINFO_URL, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    return failure(504, "Google did not answer in time.");
  }

  if (response.status === 401) {
    return failure(502, "Google rejected this access token. Connect again.");
  }
  if (!response.ok) {
    return failure(502, `Google answered ${response.status} for the account.`);
  }

  const body = (await response.json().catch(() => null)) as { email?: unknown } | null;
  if (typeof body?.email !== "string" || !body.email) {
    return failure(502, "Google did not return an address for this account.");
  }
  return { ok: true, value: { email: body.email } };
}

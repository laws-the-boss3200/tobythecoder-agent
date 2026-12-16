/**
 * The GitHub side of a connection: the OAuth handshake that proves which GitHub
 * account is being connected, and the reads that list that account's repos.
 *
 * Nothing here touches the database and nothing here reads a secret at import
 * time, so the tests drive it with an injected fetch. The access token never
 * leaves the server: it travels in a signed, short-lived, http-only cookie
 * between the callback and the repo picker, and is not stored in Postgres.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const GITHUB_AUTHORIZE_URL = "https://github.com/login/oauth/authorize";
export const GITHUB_TOKEN_URL = "https://github.com/login/oauth/access_token";
export const GITHUB_DEVICE_CODE_URL = "https://github.com/login/device/code";
export const GITHUB_DEVICE_GRANT_TYPE = "urn:ietf:params:oauth:grant-type:device_code";
export const GITHUB_API_URL = "https://api.github.com";

/** Least privilege: read the profile and public repos, nothing else. */
export const GITHUB_SCOPE = "read:user";

export const CONNECT_STATE_COOKIE = "toby_github_state";
export const CONNECT_TICKET_COOKIE = "toby_github_ticket";
export const CONNECT_COOKIE_MAX_AGE_SECONDS = 600;

/** The device flow keeps its device_code in a signed cookie for fifteen minutes. */
export const DEVICE_CODE_COOKIE = "toby_github_device";
export const DEVICE_CODE_MAX_AGE_SECONDS = 900;

const USER_AGENT = "tobythecoder-connections";
const REQUEST_TIMEOUT_MS = 10_000;

export type GitHubAppCredentials = {
  readonly clientId: string;
  readonly clientSecret: string;
};

/**
 * The client id alone, which is all the device flow needs: GitHub's device flow
 * takes no client secret, so a deployment can connect GitHub with one value.
 */
export function readGitHubClientId(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const clientId = env.GITHUB_CLIENT_ID?.trim();
  return clientId ? clientId : null;
}

/** Both values or null: a half-configured app can never complete a web handshake. */
export function readGitHubAppCredentials(
  env: Record<string, string | undefined> = process.env,
): GitHubAppCredentials | null {
  const clientId = env.GITHUB_CLIENT_ID?.trim();
  const clientSecret = env.GITHUB_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

/**
 * The origin the browser used. BETTER_AUTH_URL wins when it is set: a proxy
 * can rewrite the host to its own internal address (a preview tunnel does),
 * and a callback URL built from that address would send GitHub somewhere the
 * browser cannot reach. Otherwise the forwarded headers win over the URL the
 * runtime rebuilt.
 */
export function publicOrigin(
  request: Request,
  env: Record<string, string | undefined> = process.env,
): string {
  const configured = env.BETTER_AUTH_URL?.trim();
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // A malformed value is ignored rather than breaking every connect.
    }
  }

  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || request.headers.get("host")?.trim();
  if (!host) return new URL(request.url).origin;
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const protocol = forwardedProto || new URL(request.url).protocol.replace(":", "");
  return `${protocol === "http" ? "http" : "https"}://${host}`;
}

/** The URL GitHub sends the person back to. Register it on the GitHub OAuth app. */
export function githubCallbackUrl(origin: string): string {
  return `${origin.replace(/\/$/, "")}/api/connections/github/callback`;
}

export function newConnectState(): string {
  return randomBytes(24).toString("base64url");
}

/** One cookie from a request's Cookie header, decoded. */
export function readRequestCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() !== name) continue;
    const value = part.slice(separator + 1).trim();
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return undefined;
}

/** The GitHub consent screen URL. One state value ties the callback to this browser. */
export function githubAuthorizeUrl(input: {
  readonly clientId: string;
  readonly redirectUri: string;
  readonly state: string;
}): string {
  const url = new URL(GITHUB_AUTHORIZE_URL);
  url.searchParams.set("client_id", input.clientId);
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("scope", GITHUB_SCOPE);
  url.searchParams.set("state", input.state);
  return url.toString();
}

export type ConnectTicket = {
  /** The GitHub login the token belongs to. */
  readonly login: string;
  /** The access token, kept only for the length of the repo picker. */
  readonly token: string;
  /** Unix milliseconds after which the ticket is refused. */
  readonly expiresAt: number;
};

/** What keeps a ticket from being edited in the browser: an HMAC over its payload. */
export function connectCookieSecret(env: Record<string, string | undefined> = process.env): string {
  return env.BETTER_AUTH_SECRET?.trim() || "development-connect-cookie-secret";
}

function mac(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function signConnectTicket(ticket: ConnectTicket, secret: string): string {
  const payload = Buffer.from(JSON.stringify(ticket), "utf8").toString("base64url");
  return `${payload}.${mac(payload, secret)}`;
}

/** The ticket, or null when it is absent, edited, or past its expiry. */
export function verifyConnectTicket(
  value: string | undefined,
  secret: string,
  now: number = Date.now(),
): ConnectTicket | null {
  if (!value) return null;
  const separator = value.lastIndexOf(".");
  if (separator <= 0) return null;
  const payload = value.slice(0, separator);
  const signature = value.slice(separator + 1);
  if (!payload || !signature) return null;

  const expected = Buffer.from(mac(payload, secret), "utf8");
  const given = Buffer.from(signature, "utf8");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }

  const ticket = parsed as Partial<ConnectTicket> | null;
  if (
    typeof ticket?.login !== "string" ||
    typeof ticket.token !== "string" ||
    typeof ticket.expiresAt !== "number" ||
    !ticket.login ||
    !ticket.token
  ) {
    return null;
  }
  if (ticket.expiresAt <= now) return null;
  return { expiresAt: ticket.expiresAt, login: ticket.login, token: ticket.token };
}

export type GitHubResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly message: string; readonly ok: false; readonly status: number };

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

function failure<T>(status: number, message: string): GitHubResult<T> {
  return { message, ok: false, status };
}

function apiHeaders(token: string): Record<string, string> {
  return {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "User-Agent": USER_AGENT,
    "X-GitHub-Api-Version": "2022-11-28",
  };
}

/** Exchanges the one-time code from GitHub for an access token. */
export async function exchangeCode(input: {
  readonly code: string;
  readonly credentials: GitHubAppCredentials;
  readonly fetchImpl?: FetchLike;
  readonly redirectUri: string;
}): Promise<GitHubResult<{ readonly token: string }>> {
  const fetchImpl = input.fetchImpl ?? fetch;

  let response: Response;
  try {
    response = await fetchImpl(GITHUB_TOKEN_URL, {
      body: new URLSearchParams({
        client_id: input.credentials.clientId,
        client_secret: input.credentials.clientSecret,
        code: input.code,
        redirect_uri: input.redirectUri,
      }).toString(),
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": USER_AGENT,
      },
      method: "POST",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    return failure(504, "GitHub did not answer in time.");
  }

  const body = (await response.json().catch(() => null)) as
    | { access_token?: unknown; error?: unknown; error_description?: unknown }
    | null;

  if (!response.ok) {
    return failure(502, `GitHub answered ${response.status} when exchanging the code.`);
  }
  if (typeof body?.access_token !== "string" || !body.access_token) {
    const detail = typeof body?.error_description === "string" ? body.error_description : "";
    return failure(502, detail ? `GitHub refused the code: ${detail}` : "GitHub returned no access token.");
  }
  return { ok: true, value: { token: body.access_token } };
}

/** What GitHub hands back when a device flow starts. */
export type DeviceFlowStart = {
  readonly deviceCode: string;
  readonly expiresIn: number;
  readonly interval: number;
  readonly userCode: string;
  readonly verificationUri: string;
};

/**
 * Asks GitHub for a device code. The person types the short user code on the
 * verification page; GitHub then answers this app's polls on the token endpoint.
 * A body this app cannot read is an error, never a crash.
 */
export async function startDeviceFlow(input: {
  readonly clientId: string;
  readonly fetchImpl?: FetchLike;
}): Promise<GitHubResult<DeviceFlowStart>> {
  const fetchImpl = input.fetchImpl ?? fetch;

  let response: Response;
  try {
    response = await fetchImpl(GITHUB_DEVICE_CODE_URL, {
      body: new URLSearchParams({
        client_id: input.clientId,
        scope: GITHUB_SCOPE,
      }).toString(),
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": USER_AGENT,
      },
      method: "POST",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    return failure(504, "GitHub did not answer in time.");
  }

  const body = (await response.json().catch(() => null)) as {
    device_code?: unknown;
    error?: unknown;
    error_description?: unknown;
    expires_in?: unknown;
    interval?: unknown;
    user_code?: unknown;
    verification_uri?: unknown;
  } | null;

  if (!response.ok) {
    return failure(502, `GitHub answered ${response.status} when starting the device code.`);
  }
  if (typeof body?.error === "string" && body.error) {
    const detail = typeof body.error_description === "string" ? body.error_description : body.error;
    return failure(502, `GitHub refused to start the device code: ${detail}`);
  }
  if (
    typeof body?.device_code !== "string" ||
    !body.device_code ||
    typeof body.user_code !== "string" ||
    !body.user_code ||
    typeof body.verification_uri !== "string" ||
    !body.verification_uri ||
    typeof body.expires_in !== "number" ||
    !Number.isFinite(body.expires_in) ||
    body.expires_in <= 0 ||
    typeof body.interval !== "number" ||
    !Number.isFinite(body.interval) ||
    body.interval <= 0
  ) {
    return failure(502, "GitHub returned a device code this app could not read.");
  }

  return {
    ok: true,
    value: {
      deviceCode: body.device_code,
      expiresIn: body.expires_in,
      interval: body.interval,
      userCode: body.user_code,
      verificationUri: body.verification_uri,
    },
  };
}

/** Every answer the token endpoint can give while a device code is pending. */
export type DevicePollOutcome =
  | { readonly status: "ok"; readonly token: string }
  | { readonly status: "denied" | "expired" | "pending" | "slow_down" };

/**
 * One poll of the token endpoint. GitHub's waiting answers are results, not
 * errors: only an answer this app cannot read, or a real failure, is an error.
 */
export async function pollDeviceToken(input: {
  readonly clientId: string;
  readonly deviceCode: string;
  readonly fetchImpl?: FetchLike;
}): Promise<GitHubResult<DevicePollOutcome>> {
  const fetchImpl = input.fetchImpl ?? fetch;

  let response: Response;
  try {
    response = await fetchImpl(GITHUB_TOKEN_URL, {
      body: new URLSearchParams({
        client_id: input.clientId,
        device_code: input.deviceCode,
        grant_type: GITHUB_DEVICE_GRANT_TYPE,
      }).toString(),
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": USER_AGENT,
      },
      method: "POST",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    return failure(504, "GitHub did not answer in time.");
  }

  const body = (await response.json().catch(() => null)) as {
    access_token?: unknown;
    error?: unknown;
    error_description?: unknown;
  } | null;

  if (!response.ok) {
    return failure(502, `GitHub answered ${response.status} when checking the device code.`);
  }
  if (body === null) {
    return failure(502, "GitHub returned an answer this app could not read.");
  }
  if (typeof body.access_token === "string" && body.access_token) {
    return { ok: true, value: { status: "ok", token: body.access_token } };
  }

  const error = typeof body.error === "string" ? body.error : "";
  if (error === "authorization_pending") return { ok: true, value: { status: "pending" } };
  if (error === "slow_down") return { ok: true, value: { status: "slow_down" } };
  if (error === "expired_token") return { ok: true, value: { status: "expired" } };
  if (error === "access_denied") return { ok: true, value: { status: "denied" } };

  const detail =
    (typeof body.error_description === "string" && body.error_description) || error || "no reason given";
  return failure(502, `GitHub could not check the device code: ${detail}`);
}

/** The device_code and the state that started it, signed into one cookie. */
export type DeviceCookie = {
  readonly deviceCode: string;
  readonly expiresAt: number;
  readonly state: string;
};

export function signDeviceCookie(value: DeviceCookie, secret: string): string {
  const payload = Buffer.from(
    JSON.stringify({ d: value.deviceCode, e: value.expiresAt, s: value.state }),
    "utf8",
  ).toString("base64url");
  return `${payload}.${mac(payload, secret)}`;
}

/** The device cookie, or null when it is absent, edited, or past its expiry. */
export function verifyDeviceCookie(
  value: string | undefined,
  secret: string,
  now: number = Date.now(),
): DeviceCookie | null {
  if (!value) return null;
  const separator = value.lastIndexOf(".");
  if (separator <= 0) return null;
  const payload = value.slice(0, separator);
  const signature = value.slice(separator + 1);
  if (!payload || !signature) return null;

  const expected = Buffer.from(mac(payload, secret), "utf8");
  const given = Buffer.from(signature, "utf8");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }

  const device = parsed as { d?: unknown; e?: unknown; s?: unknown } | null;
  if (
    typeof device?.d !== "string" ||
    !device.d ||
    typeof device.s !== "string" ||
    !device.s ||
    typeof device.e !== "number" ||
    !Number.isFinite(device.e)
  ) {
    return null;
  }
  if (device.e <= now) return null;
  return { deviceCode: device.d, expiresAt: device.e, state: device.s };
}

/** What the poll route sends back; the route turns this into a response. */
export type DevicePollAnswer = {
  readonly body: Record<string, unknown>;
  readonly clearDevice?: boolean;
  readonly secure: boolean;
  readonly status: number;
  readonly ticket?: string;
};

/**
 * The whole answer of one device poll, kept here so the tests can drive every
 * state without a server. The access token never goes into the body: it goes
 * into the same signed ticket cookie the redirect callback sets.
 */
export async function handleGitHubDevicePoll(input: {
  readonly caller: { readonly email: string } | undefined;
  readonly env?: Record<string, string | undefined>;
  readonly fetchImpl?: FetchLike;
  readonly now?: number;
  readonly request: Request;
}): Promise<DevicePollAnswer> {
  const env = input.env ?? process.env;
  const now = input.now ?? Date.now();
  const secure = publicOrigin(input.request, env).startsWith("https://");

  if (!input.caller) {
    return {
      body: { code: "SIGNED_OUT", error: "Sign in to connect GitHub." },
      secure,
      status: 401,
    };
  }

  const clientId = readGitHubClientId(env);
  if (!clientId) {
    return {
      body: {
        code: "GITHUB_NOT_CONFIGURED",
        error: "GitHub is not set up yet. Set GITHUB_CLIENT_ID on this deployment.",
      },
      secure,
      status: 503,
    };
  }

  const secret = connectCookieSecret(env);
  const device = verifyDeviceCookie(readRequestCookie(input.request, DEVICE_CODE_COOKIE), secret, now);
  if (!device) {
    return {
      body: {
        code: "GITHUB_DEVICE_MISSING",
        error: "That GitHub code is missing or out of date. Press Connect again.",
      },
      clearDevice: true,
      secure,
      status: 400,
    };
  }

  const fetched = await pollDeviceToken({
    clientId,
    deviceCode: device.deviceCode,
    fetchImpl: input.fetchImpl,
  });
  if (!fetched.ok) {
    return {
      body: { error: fetched.message, status: "error" },
      secure,
      status: fetched.status,
    };
  }
  if (fetched.value.status !== "ok") {
    if (fetched.value.status === "expired") {
      return {
        body: { error: "GitHub says that code expired. Press Connect again.", status: "expired" },
        clearDevice: true,
        secure,
        status: 200,
      };
    }
    if (fetched.value.status === "denied") {
      return {
        body: { error: "GitHub access was not granted.", status: "denied" },
        clearDevice: true,
        secure,
        status: 200,
      };
    }
    return { body: { status: fetched.value.status }, secure, status: 200 };
  }

  const viewer = await fetchViewerLogin(fetched.value.token, input.fetchImpl);
  if (!viewer.ok) {
    return {
      body: { error: viewer.message, status: "error" },
      secure,
      status: viewer.status,
    };
  }

  return {
    body: { login: viewer.value.login, status: "ok" },
    clearDevice: true,
    secure,
    status: 200,
    ticket: signConnectTicket(
      {
        expiresAt: now + CONNECT_COOKIE_MAX_AGE_SECONDS * 1000,
        login: viewer.value.login,
        token: fetched.value.token,
      },
      secret,
    ),
  };
}

/** The login of the account the token belongs to. */
export async function fetchViewerLogin(
  token: string,
  fetchImpl: FetchLike = fetch,
): Promise<GitHubResult<{ readonly login: string }>> {
  let response: Response;
  try {
    response = await fetchImpl(`${GITHUB_API_URL}/user`, {
      headers: apiHeaders(token),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    return failure(504, "GitHub did not answer in time.");
  }

  if (response.status === 401) {
    return failure(502, "GitHub rejected this access token. Connect GitHub again.");
  }
  if (!response.ok) {
    return failure(502, `GitHub answered ${response.status} for the account.`);
  }

  const body = (await response.json().catch(() => null)) as { login?: unknown } | null;
  if (typeof body?.login !== "string" || !body.login) {
    return failure(502, "GitHub did not say which account this is.");
  }
  return { ok: true, value: { login: body.login } };
}

export type ViewerRepo = {
  readonly defaultBranch: string | null;
  readonly description: string | null;
  readonly fullName: string;
  readonly htmlUrl: string;
  readonly name: string;
  readonly owner: string;
  readonly private: boolean;
  readonly pushedAt: string | null;
};

const REPO_FULL_NAME = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

/** "owner/name", exactly. */
export function isRepoFullName(value: string): boolean {
  return REPO_FULL_NAME.test(value) && value.length <= 300;
}

function toViewerRepo(row: unknown): ViewerRepo | null {
  if (typeof row !== "object" || row === null) return null;
  const repo = row as {
    default_branch?: unknown;
    description?: unknown;
    full_name?: unknown;
    html_url?: unknown;
    name?: unknown;
    owner?: { login?: unknown };
    private?: unknown;
    pushed_at?: unknown;
  };
  if (
    typeof repo.full_name !== "string" ||
    typeof repo.html_url !== "string" ||
    typeof repo.name !== "string" ||
    typeof repo.owner?.login !== "string"
  ) {
    return null;
  }
  return {
    defaultBranch: typeof repo.default_branch === "string" ? repo.default_branch : null,
    description: typeof repo.description === "string" ? repo.description : null,
    fullName: repo.full_name,
    htmlUrl: repo.html_url,
    name: repo.name,
    owner: repo.owner.login,
    private: repo.private === true,
    pushedAt: typeof repo.pushed_at === "string" ? repo.pushed_at : null,
  };
}

/** Keeps only the rows this app understands; a shape it cannot read is dropped. */
export function parseViewerRepos(body: unknown): ViewerRepo[] {
  if (!Array.isArray(body)) return [];
  return body.map(toViewerRepo).filter((repo): repo is ViewerRepo => repo !== null);
}

/** Every repo the token's account owns, newest push first. */
export async function fetchViewerRepos(
  token: string,
  fetchImpl: FetchLike = fetch,
): Promise<GitHubResult<readonly ViewerRepo[]>> {
  const url = `${GITHUB_API_URL}/user/repos?per_page=100&sort=updated&affiliation=owner`;
  let response: Response;
  try {
    response = await fetchImpl(url, {
      headers: apiHeaders(token),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    return failure(504, "GitHub did not answer in time.");
  }

  if (response.status === 401) {
    return failure(502, "GitHub rejected this access token. Connect GitHub again.");
  }
  if (!response.ok) {
    return failure(502, `GitHub answered ${response.status} for the repo list.`);
  }

  const body = await response.json().catch(() => null);
  if (!Array.isArray(body)) {
    return failure(502, "GitHub returned a repo list this app could not read.");
  }
  return { ok: true, value: parseViewerRepos(body) };
}

/** One repo, read with the connecting person's own token, to settle a pick. */
export async function fetchRepoForToken(
  input: { readonly name: string; readonly owner: string; readonly token: string },
  fetchImpl: FetchLike = fetch,
): Promise<GitHubResult<ViewerRepo>> {
  const url = `${GITHUB_API_URL}/repos/${encodeURIComponent(input.owner)}/${encodeURIComponent(input.name)}`;
  let response: Response;
  try {
    response = await fetchImpl(url, {
      headers: apiHeaders(input.token),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    return failure(504, "GitHub did not answer in time.");
  }

  if (response.status === 404) {
    return failure(422, "GitHub says this repository does not exist or this account cannot see it.");
  }
  if (response.status === 401) {
    return failure(502, "GitHub rejected this access token. Connect GitHub again.");
  }
  if (!response.ok) {
    return failure(502, `GitHub answered ${response.status} for the repository.`);
  }

  const repo = toViewerRepo(await response.json().catch(() => null));
  if (repo === null) {
    return failure(502, "GitHub returned a repository this app could not read.");
  }
  return { ok: true, value: repo };
}

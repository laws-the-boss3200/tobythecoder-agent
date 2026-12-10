import { NextResponse } from "next/server";
import { resolveSignedInCaller } from "@/lib/api-auth";
import {
  CONNECT_COOKIE_MAX_AGE_SECONDS,
  CONNECT_STATE_COOKIE,
  CONNECT_TICKET_COOKIE,
  connectCookieSecret,
  exchangeCode,
  fetchViewerLogin,
  githubCallbackUrl,
  publicOrigin,
  readGitHubAppCredentials,
  readRequestCookie,
  signConnectTicket,
} from "@/lib/github-connect";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "cache-control": "no-store" } as const;

function answer(status: number, error: string, code?: string) {
  return NextResponse.json(code ? { code, error } : { error }, { headers: NO_STORE, status });
}

/**
 * GitHub sends the person back here. The state cookie proves the handshake
 * started in this browser; the code is then traded for a token that is kept in
 * a signed, ten-minute cookie until a repository is picked.
 */
export async function GET(request: Request) {
  const caller = await resolveSignedInCaller(request);
  if (!caller) {
    return answer(401, "Sign in to connect GitHub.", "SIGNED_OUT");
  }

  const credentials = readGitHubAppCredentials();
  if (!credentials) {
    return answer(
      503,
      "GitHub is not set up yet. Set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET on this deployment.",
      "GITHUB_NOT_CONFIGURED",
    );
  }

  const params = new URL(request.url).searchParams;
  const state = params.get("state");
  const expectedState = readRequestCookie(request, CONNECT_STATE_COOKIE);
  if (!state || !expectedState || state !== expectedState) {
    return answer(
      400,
      "The GitHub sign-in did not start from this app. Select Connect again.",
      "GITHUB_STATE_MISMATCH",
    );
  }

  if (params.get("error")) {
    return answer(400, "GitHub access was not granted.", "GITHUB_ACCESS_DENIED");
  }

  const code = params.get("code");
  if (!code) {
    return answer(400, "GitHub did not send a code. Select Connect again.", "GITHUB_CODE_MISSING");
  }

  const origin = publicOrigin(request);
  const exchanged = await exchangeCode({
    code,
    credentials,
    redirectUri: githubCallbackUrl(origin),
  });
  if (!exchanged.ok) {
    logger.error("GitHub code exchange failed", { message: exchanged.message });
    return answer(exchanged.status, exchanged.message, "GITHUB_EXCHANGE_FAILED");
  }

  const viewer = await fetchViewerLogin(exchanged.value.token);
  if (!viewer.ok) {
    logger.error("GitHub account lookup failed", { message: viewer.message });
    return answer(viewer.status, viewer.message, "GITHUB_ACCOUNT_FAILED");
  }

  const response = NextResponse.redirect(
    new URL("/settings/connections?github=choose", origin),
    303,
  );
  response.cookies.set(
    CONNECT_TICKET_COOKIE,
    signConnectTicket(
      {
        expiresAt: Date.now() + CONNECT_COOKIE_MAX_AGE_SECONDS * 1000,
        login: viewer.value.login,
        token: exchanged.value.token,
      },
      connectCookieSecret(),
    ),
    {
      httpOnly: true,
      maxAge: CONNECT_COOKIE_MAX_AGE_SECONDS,
      path: "/",
      sameSite: "lax",
      secure: origin.startsWith("https://"),
    },
  );
  response.cookies.delete(CONNECT_STATE_COOKIE);
  return response;
}

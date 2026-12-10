import { NextResponse } from "next/server";
import { resolveSignedInCaller } from "@/lib/api-auth";
import {
  CONNECT_COOKIE_MAX_AGE_SECONDS,
  CONNECT_STATE_COOKIE,
  githubAuthorizeUrl,
  githubCallbackUrl,
  newConnectState,
  publicOrigin,
  readGitHubAppCredentials,
} from "@/lib/github-connect";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "cache-control": "no-store" } as const;

/**
 * Starts the GitHub handshake. The consent URL goes back as JSON so the page can
 * show a clear message when this cannot start, instead of the browser landing on
 * a raw error.
 */
export async function GET(request: Request) {
  const caller = await resolveSignedInCaller(request);
  if (!caller) {
    return NextResponse.json(
      { error: "Sign in to connect GitHub." },
      { headers: NO_STORE, status: 401 },
    );
  }

  const credentials = readGitHubAppCredentials();
  if (!credentials) {
    return NextResponse.json(
      {
        code: "GITHUB_NOT_CONFIGURED",
        error:
          "GitHub is not set up yet. Set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET on this deployment.",
      },
      { headers: NO_STORE, status: 503 },
    );
  }

  const origin = publicOrigin(request);
  const state = newConnectState();
  const url = githubAuthorizeUrl({
    clientId: credentials.clientId,
    redirectUri: githubCallbackUrl(origin),
    state,
  });

  const response = NextResponse.json({ url }, { headers: NO_STORE });
  response.cookies.set(CONNECT_STATE_COOKIE, state, {
    httpOnly: true,
    maxAge: CONNECT_COOKIE_MAX_AGE_SECONDS,
    path: "/",
    sameSite: "lax",
    secure: origin.startsWith("https://"),
  });
  return response;
}

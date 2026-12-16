import { NextResponse } from "next/server";
import { resolveSignedInCaller } from "@/lib/api-auth";
import {
  CONNECT_COOKIE_MAX_AGE_SECONDS,
  CONNECT_STATE_COOKIE,
  DEVICE_CODE_COOKIE,
  DEVICE_CODE_MAX_AGE_SECONDS,
  connectCookieSecret,
  githubAuthorizeUrl,
  githubCallbackUrl,
  newConnectState,
  publicOrigin,
  readGitHubAppCredentials,
  readGitHubClientId,
  signDeviceCookie,
  startDeviceFlow,
} from "@/lib/github-connect";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "cache-control": "no-store" } as const;

/**
 * Starts the GitHub handshake. With a client secret the browser goes to the
 * consent page. With only a client id the device flow runs instead: the panel
 * shows a short code, and the person types it on GitHub. Both modes keep the
 * signed state cookie, so a handshake that did not start in this browser is
 * refused.
 */
export async function GET(request: Request) {
  const caller = await resolveSignedInCaller(request);
  if (!caller) {
    return NextResponse.json(
      { error: "Sign in to connect GitHub." },
      { headers: NO_STORE, status: 401 },
    );
  }

  const origin = publicOrigin(request);
  const secure = origin.startsWith("https://");
  const state = newConnectState();
  const stateCookie = {
    httpOnly: true,
    maxAge: CONNECT_COOKIE_MAX_AGE_SECONDS,
    path: "/",
    sameSite: "lax",
    secure,
  } as const;

  const credentials = readGitHubAppCredentials();
  if (credentials) {
    const url = githubAuthorizeUrl({
      clientId: credentials.clientId,
      redirectUri: githubCallbackUrl(origin),
      state,
    });

    const response = NextResponse.json({ url }, { headers: NO_STORE });
    response.cookies.set(CONNECT_STATE_COOKIE, state, stateCookie);
    return response;
  }

  const clientId = readGitHubClientId();
  if (clientId) {
    const started = await startDeviceFlow({ clientId });
    if (!started.ok) {
      logger.error("GitHub device flow did not start", { message: started.message });
      return NextResponse.json(
        { code: "GITHUB_DEVICE_START_FAILED", error: started.message },
        { headers: NO_STORE, status: started.status },
      );
    }

    const { deviceCode, expiresIn, interval, userCode, verificationUri } = started.value;
    const response = NextResponse.json(
      {
        expires_in: expiresIn,
        interval,
        mode: "device",
        user_code: userCode,
        verification_uri: verificationUri,
      },
      { headers: NO_STORE },
    );
    response.cookies.set(CONNECT_STATE_COOKIE, state, stateCookie);
    response.cookies.set(
      DEVICE_CODE_COOKIE,
      signDeviceCookie(
        { deviceCode, expiresAt: Date.now() + DEVICE_CODE_MAX_AGE_SECONDS * 1000, state },
        connectCookieSecret(),
      ),
      { ...stateCookie, maxAge: DEVICE_CODE_MAX_AGE_SECONDS },
    );
    return response;
  }

  return NextResponse.json(
    {
      code: "GITHUB_NOT_CONFIGURED",
      error: "GitHub is not set up yet. Set GITHUB_CLIENT_ID on this deployment.",
    },
    { headers: NO_STORE, status: 503 },
  );
}

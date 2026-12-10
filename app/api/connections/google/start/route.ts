import { NextResponse } from "next/server";
import { resolveSignedInCaller } from "@/lib/api-auth";
import {
  CONNECT_COOKIE_MAX_AGE_SECONDS,
  newConnectState,
  publicOrigin,
} from "@/lib/github-connect";
import {
  GOOGLE_STATE_COOKIE,
  googleAuthorizeUrl,
  googleCallbackUrl,
  readGoogleConnectCredentials,
} from "@/lib/google-connect";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "cache-control": "no-store" } as const;

/**
 * Starts the Google handshake for Gmail and Calendar. The consent URL goes back
 * as JSON so the page can show a clear message when this cannot start.
 */
export async function GET(request: Request) {
  const caller = await resolveSignedInCaller(request);
  if (!caller) {
    return NextResponse.json(
      { error: "Sign in to connect Google." },
      { headers: NO_STORE, status: 401 },
    );
  }

  const credentials = readGoogleConnectCredentials();
  if (!credentials) {
    return NextResponse.json(
      {
        code: "GOOGLE_NOT_CONFIGURED",
        error:
          "Google is not set up yet. Set GOOGLE_CONNECT_CLIENT_ID and GOOGLE_CONNECT_CLIENT_SECRET on this deployment.",
      },
      { headers: NO_STORE, status: 503 },
    );
  }

  const origin = publicOrigin(request);
  const state = newConnectState();
  const url = googleAuthorizeUrl({
    clientId: credentials.clientId,
    redirectUri: googleCallbackUrl(origin),
    state,
  });

  const response = NextResponse.json({ url }, { headers: NO_STORE });
  response.cookies.set(GOOGLE_STATE_COOKIE, state, {
    httpOnly: true,
    maxAge: CONNECT_COOKIE_MAX_AGE_SECONDS,
    path: "/",
    sameSite: "lax",
    secure: origin.startsWith("https://"),
  });
  return response;
}

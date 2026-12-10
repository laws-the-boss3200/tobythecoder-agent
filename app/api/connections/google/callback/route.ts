import { NextResponse } from "next/server";
import { resolveSignedInCaller } from "@/lib/api-auth";
import { ConnectionsNotSetUpError, isConnectionsDatabaseConfigured, saveConnection } from "@/lib/connections";
import {
  publicOrigin,
  readRequestCookie,
} from "@/lib/github-connect";
import {
  GOOGLE_STATE_COOKIE,
  exchangeGoogleCode,
  fetchGoogleAccount,
  googleCallbackUrl,
  readGoogleConnectCredentials,
} from "@/lib/google-connect";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "cache-control": "no-store" } as const;

const NOT_SET_UP_MESSAGE =
  "Connections are not set up yet: the connections table or one of its columns is missing. Apply db/migrations/006_connections.sql and db/migrations/007_connections_accounts.sql.";

function answer(status: number, error: string, code?: string) {
  return NextResponse.json(code ? { code, error } : { error }, { headers: NO_STORE, status });
}

/**
 * Google sends the person back here. The state cookie proves the handshake
 * started in this browser; the address is then stored as the Gmail and Calendar
 * connection. No token is kept: the app only needs to know which account it is.
 */
export async function GET(request: Request) {
  const caller = await resolveSignedInCaller(request);
  if (!caller) {
    return answer(401, "Sign in to connect Google.", "SIGNED_OUT");
  }

  const credentials = readGoogleConnectCredentials();
  if (!credentials) {
    return answer(
      503,
      "Google is not set up yet. Set GOOGLE_CONNECT_CLIENT_ID and GOOGLE_CONNECT_CLIENT_SECRET on this deployment.",
      "GOOGLE_NOT_CONFIGURED",
    );
  }

  const params = new URL(request.url).searchParams;
  const state = params.get("state");
  const expectedState = readRequestCookie(request, GOOGLE_STATE_COOKIE);
  if (!state || !expectedState || state !== expectedState) {
    return answer(
      400,
      "The Google sign-in did not start from this app. Select Connect again.",
      "GOOGLE_STATE_MISMATCH",
    );
  }

  if (params.get("error")) {
    return answer(400, "Google access was not granted.", "GOOGLE_ACCESS_DENIED");
  }

  const code = params.get("code");
  if (!code) {
    return answer(400, "Google did not send a code. Select Connect again.", "GOOGLE_CODE_MISSING");
  }

  const origin = publicOrigin(request);
  const exchanged = await exchangeGoogleCode({
    code,
    credentials,
    redirectUri: googleCallbackUrl(origin),
  });
  if (!exchanged.ok) {
    logger.error("Google code exchange failed", { message: exchanged.message });
    return answer(exchanged.status, exchanged.message, "GOOGLE_EXCHANGE_FAILED");
  }

  const account = await fetchGoogleAccount(exchanged.value.token);
  if (!account.ok) {
    logger.error("Google account lookup failed", { message: account.message });
    return answer(account.status, account.message, "GOOGLE_ACCOUNT_FAILED");
  }

  if (!isConnectionsDatabaseConfigured()) {
    return answer(
      503,
      "Connections are not set up yet: DATABASE_URL is not set on this deployment.",
      "CONNECTIONS_NOT_CONFIGURED",
    );
  }

  try {
    await saveConnection({
      label: account.value.email,
      provider: "google",
      providerAccount: account.value.email,
      repoFullName: null,
      userEmail: caller.email,
    });
  } catch (error) {
    if (error instanceof ConnectionsNotSetUpError) {
      return answer(503, NOT_SET_UP_MESSAGE, "CONNECTIONS_TABLE_MISSING");
    }
    logger.error("Unable to save the Google connection", {
      error: (error as Error | undefined)?.message,
    });
    return answer(503, "The connections store did not accept the Google account.", "STORE_FAILED");
  }

  const response = NextResponse.redirect(
    new URL("/settings/connections?google=connected", origin),
    303,
  );
  response.cookies.delete(GOOGLE_STATE_COOKIE);
  return response;
}

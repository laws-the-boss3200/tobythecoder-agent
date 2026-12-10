import { NextResponse } from "next/server";
import { resolveSignedInCaller } from "@/lib/api-auth";
import {
  CONNECT_TICKET_COOKIE,
  connectCookieSecret,
  fetchViewerRepos,
  readGitHubAppCredentials,
  readRequestCookie,
  verifyConnectTicket,
} from "@/lib/github-connect";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "cache-control": "no-store" } as const;

/** The repos of the GitHub account that just authorised this browser. */
export async function GET(request: Request) {
  const caller = await resolveSignedInCaller(request);
  if (!caller) {
    return NextResponse.json(
      { error: "Sign in to read your GitHub repositories." },
      { headers: NO_STORE, status: 401 },
    );
  }
  if (!readGitHubAppCredentials()) {
    return NextResponse.json(
      {
        code: "GITHUB_NOT_CONFIGURED",
        error:
          "GitHub is not set up yet. Set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET on this deployment.",
      },
      { headers: NO_STORE, status: 503 },
    );
  }

  const ticket = verifyConnectTicket(
    readRequestCookie(request, CONNECT_TICKET_COOKIE),
    connectCookieSecret(),
  );
  if (!ticket) {
    return NextResponse.json(
      { code: "GITHUB_TICKET_MISSING", error: "Connect GitHub again: that GitHub session expired." },
      { headers: NO_STORE, status: 401 },
    );
  }

  const repos = await fetchViewerRepos(ticket.token);
  if (!repos.ok) {
    logger.error("GitHub repo list failed", { message: repos.message });
    return NextResponse.json(
      { error: repos.message },
      { headers: NO_STORE, status: repos.status },
    );
  }

  return NextResponse.json(
    { account: ticket.login, repos: repos.value },
    { headers: NO_STORE },
  );
}

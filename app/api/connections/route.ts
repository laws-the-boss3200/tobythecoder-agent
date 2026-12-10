import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveSignedInCaller } from "@/lib/api-auth";
import {
  ConnectionsNotSetUpError,
  isConnectionsDatabaseConfigured,
  listConnections,
  removeConnection,
  saveConnection,
} from "@/lib/connections";
import {
  CONNECT_TICKET_COOKIE,
  connectCookieSecret,
  fetchRepoForToken,
  isRepoFullName,
  readGitHubAppCredentials,
  readRequestCookie,
  verifyConnectTicket,
} from "@/lib/github-connect";
import { parseRepoInput } from "@/lib/github-repo";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "cache-control": "no-store" } as const;

const TABLE_MISSING_MESSAGE =
  "Connections are not set up yet: the connections table or one of its columns is missing. Apply db/migrations/006_connections.sql and db/migrations/007_connections_accounts.sql.";
const NO_DATABASE_MESSAGE =
  "Connections are not set up yet: DATABASE_URL is not set on this deployment.";
const NO_GITHUB_MESSAGE =
  "GitHub is not set up yet. Set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET on this deployment.";

const connectInput = z
  .object({ provider: z.literal("github"), repoFullName: z.string().trim().min(3).max(300) })
  .strict();

const removableProviders = ["github", "google"] as const;

function notSetUp(message: string, code: string) {
  return NextResponse.json({ code, error: message }, { headers: NO_STORE, status: 503 });
}

/** Every connection this person made. */
export async function GET(request: Request) {
  const caller = await resolveSignedInCaller(request);
  if (!caller) {
    return NextResponse.json(
      { error: "Sign in to read your connections." },
      { headers: NO_STORE, status: 401 },
    );
  }
  if (!isConnectionsDatabaseConfigured()) {
    return notSetUp(NO_DATABASE_MESSAGE, "CONNECTIONS_NOT_CONFIGURED");
  }

  try {
    return NextResponse.json(
      { connections: await listConnections(caller.email) },
      { headers: NO_STORE },
    );
  } catch (error) {
    if (error instanceof ConnectionsNotSetUpError) {
      return notSetUp(TABLE_MISSING_MESSAGE, "CONNECTIONS_TABLE_MISSING");
    }
    logger.error("Unable to read connections", { error: (error as Error | undefined)?.message });
    return NextResponse.json(
      { error: "Unable to read your connections." },
      { headers: NO_STORE, status: 503 },
    );
  }
}

/**
 * Connects one GitHub repository. The GitHub token from the OAuth callback
 * proves the pick belongs to the account being connected; nothing is stored on a
 * guess. Google connections are written by their own callback.
 */
export async function POST(request: Request) {
  const caller = await resolveSignedInCaller(request);
  if (!caller) {
    return NextResponse.json(
      { error: "Sign in to add a connection." },
      { headers: NO_STORE, status: 401 },
    );
  }

  const parsed = connectInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Pick a GitHub repository as owner/name." },
      { headers: NO_STORE, status: 400 },
    );
  }
  if (!isRepoFullName(parsed.data.repoFullName)) {
    return NextResponse.json(
      { error: "That is not a GitHub repository. Use owner/name." },
      { headers: NO_STORE, status: 400 },
    );
  }
  if (!readGitHubAppCredentials()) {
    return notSetUp(NO_GITHUB_MESSAGE, "GITHUB_NOT_CONFIGURED");
  }
  if (!isConnectionsDatabaseConfigured()) {
    return notSetUp(NO_DATABASE_MESSAGE, "CONNECTIONS_NOT_CONFIGURED");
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

  const target = parseRepoInput(parsed.data.repoFullName);
  if (target === null) {
    return NextResponse.json(
      { error: "That is not a GitHub repository. Use owner/name." },
      { headers: NO_STORE, status: 400 },
    );
  }

  const lookup = await fetchRepoForToken({ ...target, token: ticket.token });
  if (!lookup.ok) {
    return NextResponse.json(
      { error: lookup.message },
      { headers: NO_STORE, status: lookup.status },
    );
  }
  if (lookup.value.owner.toLowerCase() !== ticket.login.toLowerCase()) {
    return NextResponse.json(
      { error: "Pick a repository that belongs to the GitHub account you connected." },
      { headers: NO_STORE, status: 403 },
    );
  }

  try {
    const connection = await saveConnection({
      provider: "github",
      providerAccount: ticket.login,
      repoFullName: lookup.value.fullName,
      userEmail: caller.email,
    });
    const response = NextResponse.json({ connection }, { headers: NO_STORE, status: 201 });
    response.cookies.delete(CONNECT_TICKET_COOKIE);
    return response;
  } catch (error) {
    if (error instanceof ConnectionsNotSetUpError) {
      return notSetUp(TABLE_MISSING_MESSAGE, "CONNECTIONS_TABLE_MISSING");
    }
    logger.error("Unable to save a connection", { error: (error as Error | undefined)?.message });
    return NextResponse.json(
      { error: "The connections store did not accept that repository." },
      { headers: NO_STORE, status: 503 },
    );
  }
}

/** Removes this person's connection for one provider: github or google. */
export async function DELETE(request: Request) {
  const caller = await resolveSignedInCaller(request);
  if (!caller) {
    return NextResponse.json(
      { error: "Sign in to remove a connection." },
      { headers: NO_STORE, status: 401 },
    );
  }

  const requested = new URL(request.url).searchParams.get("provider");
  const provider = removableProviders.find((name) => name === requested);
  if (provider === undefined) {
    return NextResponse.json(
      { error: "Name one provider to remove: provider=github or provider=google." },
      { headers: NO_STORE, status: 400 },
    );
  }
  if (!isConnectionsDatabaseConfigured()) {
    return notSetUp(NO_DATABASE_MESSAGE, "CONNECTIONS_NOT_CONFIGURED");
  }

  try {
    const removed = await removeConnection(caller.email, provider);
    if (!removed) {
      return NextResponse.json(
        { error: `There is no ${provider} connection to remove.` },
        { headers: NO_STORE, status: 404 },
      );
    }
    return NextResponse.json({ removed: true }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof ConnectionsNotSetUpError) {
      return notSetUp(TABLE_MISSING_MESSAGE, "CONNECTIONS_TABLE_MISSING");
    }
    logger.error("Unable to remove a connection", { error: (error as Error | undefined)?.message });
    return NextResponse.json(
      { error: "Unable to remove the connection." },
      { headers: NO_STORE, status: 503 },
    );
  }
}

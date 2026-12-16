import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { unauthorized } from "next/navigation";
import { ConnectionsManager } from "@/app/_components/connections-manager";
import { ElectrifiedBackground } from "@/app/_components/electrified-background";
import { SiteFooter, SiteHeader } from "@/app/_components/site-chrome";
import { auth } from "@/lib/auth";
import {
  ConnectionsNotSetUpError,
  isConnectionsDatabaseConfigured,
  listConnections,
  type ConnectionRecord,
} from "@/lib/connections";
import { readGitHubClientId } from "@/lib/github-connect";
import { readGoogleConnectCredentials } from "@/lib/google-connect";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const metadata: Metadata = {
  title: "Connections",
  description: "Connect GitHub, Google, Slack and Notion to your Toby the Coder account.",
};

export default async function ConnectionsPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await auth.api.getSession({ headers: await headers() });
  // Signed out is a 401 for this page, not a redirect: nothing here is public.
  if (!session) unauthorized();

  const params = await searchParams;
  // The device flow needs only the client id, so a deployment with no secret
  // still offers GitHub.
  const githubConfigured = readGitHubClientId() !== null;
  const googleConfigured = readGoogleConnectCredentials() !== null;
  const databaseConfigured = isConnectionsDatabaseConfigured();

  let connections: ConnectionRecord[] = [];
  let tableMissing = false;
  let loadError: string | undefined;

  if (databaseConfigured) {
    try {
      connections = await listConnections(session.user.email);
    } catch (error) {
      if (error instanceof ConnectionsNotSetUpError) {
        tableMissing = true;
      } else {
        logger.error("Unable to read connections", { error: (error as Error | undefined)?.message });
        loadError = "The connections store did not answer. Try again in a minute.";
      }
    }
  }

  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden">
      <ElectrifiedBackground />
      <div className="relative z-10 flex min-h-dvh flex-col">
        <SiteHeader />
        <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-14 sm:px-8 sm:py-20">
          <p className="section-label text-[11px] font-medium tracking-[0.4em] uppercase">Settings</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            Connections
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-white sm:text-base">
            Connect an integration so Toby works with your own tools. Each connection belongs to
            your account alone. GitHub gives Toby one repository of yours; Google covers Gmail and
            Calendar, read only.
          </p>
          <p className="mt-2 text-xs text-white/70">Signed in as {session.user.email}.</p>

          {!databaseConfigured ? (
            <p className="mt-8 rounded-2xl border border-white/15 bg-white/[0.04] p-4 text-sm text-white">
              Connections are not set up yet. This deployment has no database: DATABASE_URL is not
              set.
            </p>
          ) : null}

          {tableMissing ? (
            <p className="mt-8 rounded-2xl border border-white/15 bg-white/[0.04] p-4 text-sm text-white">
              Connections are not set up yet. The connections table or one of its columns is
              missing; the owner must apply db/migrations/006_connections.sql and
              db/migrations/007_connections_accounts.sql.
            </p>
          ) : null}

          {loadError ? (
            <p className="mt-8 rounded-2xl border border-white/15 bg-white/[0.04] p-4 text-sm text-white" role="alert">
              {loadError}
            </p>
          ) : null}

          <ConnectionsManager
            githubConfigured={githubConfigured}
            googleConfigured={googleConfigured}
            googleJustConnected={params.google === "connected"}
            initialConnections={connections.map((connection) => ({
              createdAt: connection.createdAt,
              id: connection.id,
              label: connection.label,
              provider: connection.provider,
              providerAccount: connection.providerAccount,
              repoFullName: connection.repoFullName,
            }))}
            startPicker={params.github === "choose"}
          />

          <p className="mt-12 text-sm text-white">
            <Link className="underline underline-offset-4" href="/chat">
              Back to the chat
            </Link>
            .
          </p>
        </main>
        <SiteFooter />
      </div>
    </div>
  );
}

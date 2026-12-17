import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ElectrifiedBackground } from "@/app/_components/electrified-background";
import { SiteFooter, SiteHeader } from "@/app/_components/site-chrome";
import { StorageConnect } from "@/app/_components/storage-connect";
import { auth } from "@/lib/auth";
import { isDatabaseEnabled, listConnectedReposForUser } from "@/lib/db";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Storage",
  description: "Repositories connected from GitHub to Toby the Coder.",
};

export default async function StoragePage() {
  const session =
    process.env.NODE_ENV === "development"
      ? { user: { email: "dev@localhost" } }
      : await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");

  const databaseReady = isDatabaseEnabled();
  let repos: Awaited<ReturnType<typeof listConnectedReposForUser>> = [];
  let loadError: string | undefined;
  if (databaseReady) {
    try {
      repos = await listConnectedReposForUser(session.user.email, 100);
    } catch (error) {
      loadError = (error as Error).message;
    }
  }

  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden">
      <ElectrifiedBackground />
      <div className="relative z-10 flex min-h-dvh flex-col">
        <SiteHeader />
        <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-14 sm:px-8 sm:py-20">
          <p className="section-label text-[11px] font-medium tracking-[0.4em] uppercase">
            Storage centre
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            Your websites, in one place
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-white sm:text-base">
            Connect a repo from GitHub and Tobythecoder.space stores it here. This page only does
            that job: it receives a repo, checks it with GitHub, and keeps its record.
          </p>

          {!databaseReady ? (
            <p className="mt-8 rounded-2xl border border-white/15 bg-white/[0.04] p-4 text-sm text-white">
              The storage centre needs a database. This deployment has none, so nothing can be
              stored yet.
            </p>
          ) : (
            <div className="mt-8 rounded-2xl border border-white/10 bg-white/[0.04] p-5">
              <StorageConnect />
            </div>
          )}

          <section className="mt-12">
            <h2 className="text-2xl font-semibold tracking-tight text-white">Your stored repos</h2>
            {loadError ? (
              <p className="mt-3 text-sm text-white" role="alert">
                The store did not answer: {loadError}
              </p>
            ) : repos.length === 0 ? (
              <p className="mt-3 text-sm text-white">
                No repo is stored yet. Connect the first one above.
              </p>
            ) : (
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {repos.map((repo) => (
                  <li
                    className="flex flex-col gap-2 rounded-2xl border border-white/10 bg-white/[0.04] p-4"
                    key={repo.id}
                  >
                    <a
                      className="text-sm font-medium break-words text-white underline decoration-[color:var(--brand-gold)] underline-offset-4"
                      href={repo.htmlUrl}
                      rel="noreferrer"
                      target="_blank"
                    >
                      {repo.fullName}
                    </a>
                    <p className="text-sm leading-6 text-white">
                      {repo.description ?? "No description on GitHub."}
                    </p>
                    <p className="text-xs text-white">
                      {repo.language ?? "No language"} · {repo.private ? "Private" : "Public"} ·
                      connected{" "}
                      <time dateTime={repo.connectedAt}>
                        {new Date(repo.connectedAt).toLocaleDateString("en-US", {
                          dateStyle: "medium",
                          timeZone: "UTC",
                        })}
                      </time>
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <p className="mt-12 text-sm text-white">
            {repos.length} repo{repos.length === 1 ? "" : "s"} stored.{" "}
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

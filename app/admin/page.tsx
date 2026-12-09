import type { Metadata } from "next";
import { headers } from "next/headers";
import { ElectrifiedBackground } from "@/app/_components/electrified-background";
import { SiteFooter, SiteHeader } from "@/app/_components/site-chrome";
import { ADMIN_EMAILS, isAdminEmail } from "@/lib/admin";
import { auth } from "@/lib/auth";
import { formatDifference, formatSeconds } from "@/lib/build-timing";
import { isDatabaseEnabled, listBuildTimings, listConnectedRepos } from "@/lib/db";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Admin",
  description: "Founder only.",
  robots: { follow: false, index: false },
};

export default async function AdminPage() {
  const session =
    process.env.NODE_ENV === "development"
      ? { user: { email: "dev@localhost" } }
      : await auth.api.getSession({ headers: await headers() });
  const email = session?.user.email ?? null;

  // Rendered after the server check. The API routes behind this page answer 403
  // to the same rule; this page never queries the store for a non-admin.
  if (!isAdminEmail(email)) {
    return (
      <div className="relative flex min-h-dvh flex-col overflow-hidden">
        <ElectrifiedBackground />
        <div className="relative z-10 flex min-h-dvh flex-col">
          <SiteHeader />
          <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-20 sm:px-8">
            <p className="section-label text-[11px] font-medium tracking-[0.4em] uppercase">
              Admin
            </p>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white">
              403 — this page is for the founder
            </h1>
            <p className="mt-4 text-sm leading-7 text-white">
              {email === null
                ? "No session is signed in."
                : `${email} is not an admin address.`}{" "}
              There is nothing to see here.
            </p>
          </main>
          <SiteFooter />
        </div>
      </div>
    );
  }

  let timings: Awaited<ReturnType<typeof listBuildTimings>> = [];
  let repos: Awaited<ReturnType<typeof listConnectedRepos>> = [];
  let loadError: string | undefined;
  if (isDatabaseEnabled()) {
    try {
      [timings, repos] = await Promise.all([listBuildTimings({ limit: 50 }), listConnectedRepos(100)]);
    } catch (error) {
      loadError = (error as Error).message;
    }
  }

  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden">
      <ElectrifiedBackground />
      <div className="relative z-10 flex min-h-dvh flex-col">
        <SiteHeader />
        <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-14 sm:px-8 sm:py-20">
          <p className="section-label text-[11px] font-medium tracking-[0.4em] uppercase">Admin</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            Founder view
          </h1>
          <p className="mt-3 text-sm text-white">Signed in as {email}.</p>
          <p className="mt-2 text-sm text-white">
            Admin addresses: {ADMIN_EMAILS.join(", ")}.
          </p>

          {loadError ? (
            <p className="mt-6 rounded-2xl border border-white/15 bg-white/[0.04] p-4 text-sm text-white" role="alert">
              The store did not answer: {loadError}
            </p>
          ) : null}

          <section className="mt-10">
            <h2 className="text-2xl font-semibold tracking-tight text-white">Build memory</h2>
            <p className="mt-2 text-sm text-white">
              {timings.length} finished build{timings.length === 1 ? "" : "s"} stored. Each new
              estimate is the median of these rows for the same task type.
            </p>
            {timings.length === 0 ? (
              <p className="mt-3 text-sm text-white">No finished build is stored yet.</p>
            ) : (
              <div className="mt-4 overflow-x-auto rounded-2xl border border-white/10">
                <table className="w-full border-collapse text-left text-sm text-white">
                  <thead>
                    <tr className="bg-white/[0.06]">
                      {["Task", "Estimate", "Actual", "Difference", "Steps", "Cause"].map((head) => (
                        <th className="section-label px-3 py-2 text-[10px] tracking-[0.25em] uppercase" key={head} scope="col">
                          {head}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {timings.map((row) => (
                      <tr className="border-t border-white/10 align-top" key={row.id}>
                        <td className="px-3 py-2">{row.taskType}</td>
                        <td className="px-3 py-2">{formatSeconds(row.estimateSeconds)}</td>
                        <td className="px-3 py-2">{formatSeconds(row.actualSeconds)}</td>
                        <td className="px-3 py-2">
                          {row.differenceSeconds === null ? "—" : formatDifference(row.differenceSeconds)}
                        </td>
                        <td className="px-3 py-2">
                          {row.stepCount} ({row.failedSteps} failed)
                        </td>
                        <td className="max-w-md px-3 py-2">{row.cause}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="mt-12">
            <h2 className="text-2xl font-semibold tracking-tight text-white">Connected repos</h2>
            {repos.length === 0 ? (
              <p className="mt-3 text-sm text-white">No repo is stored yet.</p>
            ) : (
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {repos.map((repo) => (
                  <li className="rounded-2xl border border-white/10 bg-white/[0.04] p-4" key={repo.id}>
                    <p className="text-sm font-medium text-white">{repo.fullName}</p>
                    <p className="mt-1 text-xs text-white">
                      {repo.language ?? "No language"} · {repo.private ? "Private" : "Public"} ·
                      stored {new Date(repo.connectedAt).toISOString()}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </main>
        <SiteFooter />
      </div>
    </div>
  );
}

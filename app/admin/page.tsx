import type { Metadata } from "next";
import { headers } from "next/headers";
import { ElectrifiedBackground } from "@/app/_components/electrified-background";
import { SiteFooter, SiteHeader } from "@/app/_components/site-chrome";
import { ADMIN_EMAILS, isAdminEmail } from "@/lib/admin";
import { auth } from "@/lib/auth";
import { formatDifference, formatSeconds } from "@/lib/build-timing";
import {
  getAnalyticsSummary,
  isDatabaseEnabled,
  listBuildTimings,
  listConnectedRepos,
  listContactMessages,
} from "@/lib/db";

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
  let contacts: Awaited<ReturnType<typeof listContactMessages>> = [];
  let analytics: Awaited<ReturnType<typeof getAnalyticsSummary>> = {
    days: [],
    since: "",
    topPages: [],
    totalViews: 0,
  };
  let loadError: string | undefined;
  if (isDatabaseEnabled()) {
    try {
      [timings, repos, contacts, analytics] = await Promise.all([
        listBuildTimings({ limit: 50 }),
        listConnectedRepos(100),
        listContactMessages(50),
        getAnalyticsSummary(7),
      ]);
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
            <h2 className="text-2xl font-semibold tracking-tight text-white">Page views</h2>
            <p className="mt-2 text-sm text-white">
              {analytics.totalViews.toLocaleString("en-US")} first-party view
              {analytics.totalViews === 1 ? "" : "s"} in the last 7 UTC days (since {analytics.since}).
              No IP addresses, cookies or user ids are stored.
            </p>
            {analytics.topPages.length === 0 ? (
              <p className="mt-3 text-sm text-white">No page view is stored yet.</p>
            ) : (
              <div className="mt-4 grid gap-4 lg:grid-cols-2">
                <div className="overflow-x-auto rounded-2xl border border-white/10">
                  <table className="w-full border-collapse text-left text-sm text-white">
                    <thead>
                      <tr className="bg-white/[0.06]">
                        <th className="section-label px-3 py-2 text-[10px] tracking-[0.25em] uppercase" scope="col">Path</th>
                        <th className="section-label px-3 py-2 text-[10px] tracking-[0.25em] uppercase" scope="col">Views</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.topPages.map((page) => (
                        <tr className="border-t border-white/10" key={page.path}>
                          <td className="px-3 py-2 break-all">{page.path}</td>
                          <td className="px-3 py-2">{page.views.toLocaleString("en-US")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="overflow-x-auto rounded-2xl border border-white/10">
                  <table className="w-full border-collapse text-left text-sm text-white">
                    <thead>
                      <tr className="bg-white/[0.06]">
                        <th className="section-label px-3 py-2 text-[10px] tracking-[0.25em] uppercase" scope="col">Day</th>
                        <th className="section-label px-3 py-2 text-[10px] tracking-[0.25em] uppercase" scope="col">Views</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.days.map((day) => (
                        <tr className="border-t border-white/10" key={day.day}>
                          <td className="px-3 py-2">{day.day}</td>
                          <td className="px-3 py-2">{day.views.toLocaleString("en-US")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>

          <section className="mt-12">
            <h2 className="text-2xl font-semibold tracking-tight text-white">Contact messages</h2>
            {contacts.length === 0 ? (
              <p className="mt-3 text-sm text-white">No contact message is stored yet.</p>
            ) : (
              <ul className="mt-4 flex flex-col gap-3">
                {contacts.map((contact) => (
                  <li className="rounded-2xl border border-white/10 bg-white/[0.04] p-4" key={contact.id}>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-sm font-medium text-white">{contact.name}</p>
                      <time className="text-xs text-white/80" dateTime={contact.createdAt}>
                        {new Date(contact.createdAt).toISOString().slice(0, 16).replace("T", " ")} UTC
                      </time>
                    </div>
                    <p className="mt-1 text-xs break-all text-white/90">
                      <a className="underline underline-offset-4" href={`mailto:${contact.email}`}>
                        {contact.email}
                      </a>
                      {contact.subject ? ` · ${contact.subject}` : ""}
                    </p>
                    <p className="mt-2 text-sm leading-6 break-words whitespace-pre-wrap text-white">
                      {contact.message}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="mt-12">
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

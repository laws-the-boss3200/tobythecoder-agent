import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ElectrifiedBackground } from "@/app/_components/electrified-background";
import { SiteFooter, SiteHeader } from "@/app/_components/site-chrome";
import { FREE_DAILY_MESSAGES } from "@/agent/lib/spend-limits";
import { auth } from "@/lib/auth";
import { formatAttachmentBytes } from "@/lib/chat-attachment";
import {
  getDailyChatUsage,
  isDatabaseEnabled,
  listChatSessions,
  listUserAttachments,
  listUserTasks,
  listUserWorkspaceFiles,
  type UserAttachmentRecord,
  type UserTaskRecord,
  type WorkspaceFileRecord,
} from "@/lib/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const metadata: Metadata = {
  description: "Your Toby the Coder project history, tasks, receipts and uploaded files.",
  robots: { follow: false, index: false },
  title: "Projects",
};

type ChatSession = { readonly createdAt: string; readonly id: string; readonly title: string };

function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

const cardClass = "rounded-2xl border border-white/10 bg-white/[0.04] p-5 backdrop-blur-sm";

export default async function ProjectsPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  const email = session.user.email;

  const databaseReady = isDatabaseEnabled();
  let loadError: string | undefined;
  let sessions: ChatSession[] = [];
  let tasks: UserTaskRecord[] = [];
  let attachments: UserAttachmentRecord[] = [];
  let workspaceFiles: WorkspaceFileRecord[] = [];
  let usedToday = 0;

  if (databaseReady) {
    try {
      const [nextSessions, nextTasks, nextAttachments, nextWorkspaceFiles, usage] = await Promise.all([
        listChatSessions(email, 25),
        listUserTasks(email, 25),
        listUserAttachments(email, 100),
        listUserWorkspaceFiles(email, 100),
        getDailyChatUsage(email),
      ]);
      sessions = nextSessions;
      tasks = nextTasks;
      attachments = nextAttachments;
      workspaceFiles = nextWorkspaceFiles;
      usedToday = usage.used;
    } catch {
      loadError = "Your project history could not be loaded. Try again in a minute.";
    }
  }

  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden">
      <ElectrifiedBackground />
      <div className="relative z-10 flex min-h-dvh flex-col">
        <SiteHeader />
        <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-12 sm:px-8 sm:py-16">
          <p className="section-label text-[11px] font-medium tracking-[0.4em] uppercase">Workspace</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">Projects</h1>
          <p className="mt-3 text-sm leading-6 text-white">
            Saved chats, finished tasks, proof receipts and files for {email}. Only you can see this
            page.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              className="inline-flex min-h-10 items-center justify-center rounded-full bg-[color:var(--brand-purple)] px-5 py-2 text-sm font-medium text-white transition hover:bg-[color:var(--brand-purple)]/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--brand-gold)]"
              href="/chat"
            >
              Back to the workspace
            </Link>
            <Link
              className="inline-flex min-h-10 items-center justify-center rounded-full border border-white/25 px-5 py-2 text-sm text-white transition hover:border-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
              href="/s"
            >
              Start a new chat
            </Link>
          </div>

          {!databaseReady ? (
            <p className="mt-8 rounded-2xl border border-white/15 bg-white/[0.04] p-4 text-sm leading-6 text-white" role="status">
              Project history is not set up on this deployment yet. The database is not configured, so
              nothing is saved between visits.
            </p>
          ) : null}

          {loadError ? (
            <p className="mt-8 rounded-2xl border border-white/15 bg-white/[0.04] p-4 text-sm leading-6 text-white" role="alert">
              {loadError}
            </p>
          ) : null}

          <section aria-labelledby="usage-title" className={`mt-8 ${cardClass}`}>
            <h2 className="text-lg font-medium text-white" id="usage-title">
              Today&apos;s usage
            </h2>
            <p className="mt-2 text-sm leading-6 text-white">
              Free plan: {usedToday.toLocaleString("en-US")} of {FREE_DAILY_MESSAGES} messages used
              today. The count resets at midnight UTC.
            </p>
            <div
              aria-label={`${usedToday} of ${FREE_DAILY_MESSAGES} messages used today`}
              aria-valuemax={FREE_DAILY_MESSAGES}
              aria-valuemin={0}
              aria-valuenow={Math.min(usedToday, FREE_DAILY_MESSAGES)}
              className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/10"
              role="progressbar"
            >
              <div
                className="h-full rounded-full bg-[color:var(--brand-gold)]"
                style={{ width: `${Math.min(100, (usedToday / FREE_DAILY_MESSAGES) * 100)}%` }}
              />
            </div>
          </section>

          <section aria-labelledby="chats-title" className="mt-8">
            <h2 className="text-xl font-semibold tracking-tight text-white sm:text-2xl" id="chats-title">
              Project history
            </h2>
            {sessions.length === 0 ? (
              <p className={`mt-4 text-sm leading-6 text-white ${cardClass}`}>
                No saved chat yet. Start a chat and it will show up here.
              </p>
            ) : (
              <ul className={`mt-4 flex flex-col divide-y divide-white/10 ${cardClass.replace("p-5", "p-0")}`}>
                {sessions.map((chat) => (
                  <li className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3" key={chat.id}>
                    <Link
                      className="text-sm font-medium break-words text-white underline decoration-white/30 underline-offset-4 hover:decoration-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
                      href={`/s/${encodeURIComponent(chat.id)}`}
                    >
                      {chat.title}
                    </Link>
                    <time className="text-xs text-white/85" dateTime={chat.createdAt}>
                      {formatWhen(chat.createdAt)}
                    </time>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="tasks-title" className="mt-10">
            <h2 className="text-xl font-semibold tracking-tight text-white sm:text-2xl" id="tasks-title">
              Task history and receipts
            </h2>
            {tasks.length === 0 ? (
              <p className={`mt-4 text-sm leading-6 text-white ${cardClass}`}>
                No task recorded yet. Tasks appear here when Toby finishes a job and writes a proof
                receipt.
              </p>
            ) : (
              <ul className="mt-4 flex flex-col gap-3">
                {tasks.map((task) => (
                  <li className={cardClass} key={task.taskId}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full border border-white/20 px-2.5 py-0.5 text-[10px] font-medium tracking-[0.2em] text-white uppercase">
                        {task.mode === "repo" ? "Repo mode" : "Build"}
                      </span>
                      <span className="rounded-full border border-[color:var(--brand-gold)]/40 bg-[color:var(--brand-gold)]/10 px-2.5 py-0.5 text-[10px] font-medium tracking-[0.2em] text-white uppercase">
                        {task.status}
                      </span>
                      <time className="ml-auto text-xs text-white/85" dateTime={task.createdAt}>
                        {formatWhen(task.createdAt)}
                      </time>
                    </div>
                    <p className="mt-2 text-sm leading-6 break-words whitespace-pre-wrap text-white">
                      {task.prompt}
                    </p>
                    {task.summary ? (
                      <p className="mt-2 text-sm leading-6 break-words text-white/90">{task.summary}</p>
                    ) : null}
                    <div className="mt-3 flex flex-wrap gap-3 text-sm">
                      {task.shareToken ? (
                        <Link
                          className="underline decoration-[color:var(--brand-gold)]/60 underline-offset-4 hover:decoration-[color:var(--brand-gold)]"
                          href={`/receipts/${encodeURIComponent(task.shareToken)}`}
                        >
                          Open proof receipt
                        </Link>
                      ) : null}
                      {task.prUrl ? (
                        <a
                          className="underline underline-offset-4"
                          href={task.prUrl}
                          rel="noreferrer"
                          target="_blank"
                        >
                          Pull request
                        </a>
                      ) : null}
                      {task.previewUrl ? (
                        <a
                          className="underline underline-offset-4"
                          href={task.previewUrl}
                          rel="noreferrer"
                          target="_blank"
                        >
                          Preview
                        </a>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="workspace-files-title" className="mt-10">
            <h2
              className="text-xl font-semibold tracking-tight text-white sm:text-2xl"
              id="workspace-files-title"
            >
              Workspace files
            </h2>
            {workspaceFiles.length === 0 ? (
              <p className={`mt-4 text-sm leading-6 text-white ${cardClass}`}>
                No workspace file saved yet. Files Toby writes in a chat appear here to view or
                download.
              </p>
            ) : (
              <ul className={`mt-4 flex flex-col divide-y divide-white/10 ${cardClass.replace("p-5", "p-0")}`}>
                {workspaceFiles.map((file) => {
                  const viewPath = `/api/workspace-files/${encodeURIComponent(file.id)}`;
                  return (
                    <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3" key={file.id}>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-white">{file.filePath}</p>
                        <p className="text-xs text-white/85">
                          {formatAttachmentBytes(file.sizeBytes)} · {formatWhen(file.updatedAt)} · from{" "}
                          <Link
                            className="underline underline-offset-4"
                            href={`/s/${encodeURIComponent(file.sessionId)}`}
                          >
                            {file.sessionTitle ?? "Chat"}
                          </Link>
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-3 text-sm">
                        <a
                          className="underline underline-offset-4"
                          href={viewPath}
                          rel="noreferrer"
                          target="_blank"
                        >
                          View
                        </a>
                        <a
                          className="underline decoration-[color:var(--brand-gold)]/60 underline-offset-4 hover:decoration-[color:var(--brand-gold)]"
                          download={file.filePath.split("/").pop()}
                          href={`${viewPath}?download=1`}
                        >
                          Download
                        </a>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section aria-labelledby="files-title" className="mt-10">
            <h2 className="text-xl font-semibold tracking-tight text-white sm:text-2xl" id="files-title">
              Uploaded files
            </h2>
            {attachments.length === 0 ? (
              <p className={`mt-4 text-sm leading-6 text-white ${cardClass}`}>
                No file uploaded yet. Attach a file in the chat and it will be listed here to view or
                download.
              </p>
            ) : (
              <ul className={`mt-4 flex flex-col divide-y divide-white/10 ${cardClass.replace("p-5", "p-0")}`}>
                {attachments.map((file) => {
                  const viewPath = `/api/chat-attachments/${encodeURIComponent(file.id)}`;
                  return (
                    <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3" key={file.id}>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-white">{file.filename}</p>
                        <p className="text-xs text-white/85">
                          {formatAttachmentBytes(file.sizeBytes)} · {formatWhen(file.createdAt)}
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-3 text-sm">
                        <a
                          className="underline underline-offset-4"
                          href={viewPath}
                          rel="noreferrer"
                          target="_blank"
                        >
                          View
                        </a>
                        <a
                          className="underline decoration-[color:var(--brand-gold)]/60 underline-offset-4 hover:decoration-[color:var(--brand-gold)]"
                          download={file.filename}
                          href={`${viewPath}?download=1`}
                        >
                          Download
                        </a>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </main>
        <SiteFooter />
      </div>
    </div>
  );
}

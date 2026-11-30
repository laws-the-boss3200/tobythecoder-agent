"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { HistoryIcon } from "lucide-react";

type ChatSession = {
  readonly createdAt: string;
  readonly id: string;
  readonly title: string;
};

type LoadState =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly sessions: ChatSession[] }
  | { readonly status: "error" };

export function RecentSessions() {
  const [state, setState] = useState<LoadState>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();

    fetch("/api/chat-sessions", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Chat sessions returned ${response.status}`);
        const payload = (await response.json()) as { sessions?: ChatSession[] };
        setState({ status: "ready", sessions: payload.sessions ?? [] });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ status: "error" });
      });

    return () => controller.abort();
  }, []);

  return (
    <section
      aria-label="Recent chats"
      className="w-full rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-slate-200"
    >
      <h2 className="flex items-center gap-2 text-[10px] uppercase tracking-[0.5em] text-cyan-100/80">
        <HistoryIcon aria-hidden="true" className="size-3" />
        Recent forges
      </h2>

      {state.status === "loading" ? (
        <div aria-live="polite" className="mt-3 flex flex-col gap-2">
          {["w-3/4", "w-2/3"].map((width) => (
            <span className={`h-4 animate-pulse rounded bg-white/10 ${width}`} key={width} />
          ))}
        </div>
      ) : null}

      {state.status === "error" ? (
        <p className="mt-3 text-sm text-slate-300/80" role="alert">
          Couldn't load recent chats. The storm is still up — start a new one.
        </p>
      ) : null}

      {state.status === "ready" && state.sessions.length === 0 ? (
        <p className="mt-3 text-sm text-slate-300/80">
          No chats yet. Send the first command and the forge starts logging.
        </p>
      ) : null}

      {state.status === "ready" && state.sessions.length > 0 ? (
        <ul className="mt-3 flex flex-col gap-1">
          {state.sessions.map((session) => (
            <li key={session.id}>
              <Link
                className="flex items-baseline justify-between gap-3 rounded-lg px-2 py-1.5 text-sm text-slate-100 transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-cyan-300"
                href={`/s/${encodeURIComponent(session.id)}`}
              >
                <span className="truncate">{session.title}</span>
                <time
                  className="shrink-0 text-[11px] text-slate-400"
                  dateTime={session.createdAt}
                >
                  {formatDate(session.createdAt)}
                </time>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function formatDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

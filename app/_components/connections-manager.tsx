"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

/** The connection shape the page passes in; kept local so no server module loads here. */
export type ConnectionView = {
  readonly createdAt: string;
  readonly id: string;
  readonly label: string | null;
  readonly provider: string;
  readonly providerAccount: string | null;
  readonly repoFullName: string | null;
};

type RepoView = {
  readonly defaultBranch: string | null;
  readonly description: string | null;
  readonly fullName: string;
  readonly htmlUrl: string;
  readonly name: string;
  readonly owner: string;
  readonly private: boolean;
  readonly pushedAt: string | null;
};

type Notice = { readonly text: string; readonly tone: "ok" | "error" };

/** What GitHub sends back when the device flow starts instead of a consent URL. */
type DevicePrompt = {
  readonly expiresIn: number;
  readonly interval: number;
  readonly userCode: string;
  readonly verificationUri: string;
};

const PILL = "rounded-full border px-3 py-1 text-xs";
const CONNECTED_PILL = `${PILL} border-[color:var(--brand-gold)]/60 text-white`;
const IDLE_PILL = `${PILL} border-white/20 text-white/80`;

export function ConnectionsManager({
  githubConfigured,
  googleConfigured,
  googleJustConnected,
  initialConnections,
  startPicker,
}: {
  readonly githubConfigured: boolean;
  readonly googleConfigured: boolean;
  readonly googleJustConnected: boolean;
  readonly initialConnections: readonly ConnectionView[];
  readonly startPicker: boolean;
}) {
  const [connections, setConnections] = useState<ConnectionView[]>([...initialConnections]);
  const [open, setOpen] = useState(startPicker || googleJustConnected);
  const [picking, setPicking] = useState(startPicker);
  const [repos, setRepos] = useState<RepoView[] | null>(null);
  const [reposLoading, setReposLoading] = useState(false);
  const [reposError, setReposError] = useState<string>();
  const [pending, setPending] = useState<string | null>(null);
  const [device, setDevice] = useState<DevicePrompt | null>(null);
  const [deviceMessage, setDeviceMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(
    startPicker
      ? { text: "GitHub is authorised. Pick one repository to connect.", tone: "ok" }
      : googleJustConnected
        ? { text: "Gmail and Google Calendar are connected.", tone: "ok" }
        : null,
  );

  const github = connections.find((connection) => connection.provider === "github");
  const google = connections.find((connection) => connection.provider === "google");

  const loadRepos = useCallback(async () => {
    setReposLoading(true);
    setReposError(undefined);
    try {
      const response = await fetch("/api/connections/github/repos", {
        headers: { accept: "application/json" },
      });
      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
        repos?: RepoView[];
      };
      if (!response.ok) {
        setReposError(body.error ?? `GitHub returned ${response.status}.`);
        setRepos(null);
        return;
      }
      setRepos(body.repos ?? []);
    } catch {
      setReposError("Could not reach the server. Nothing was connected.");
      setRepos(null);
    } finally {
      setReposLoading(false);
    }
  }, []);

  useEffect(() => {
    if (picking) void loadRepos();
  }, [loadRepos, picking]);

  // Poll the device route on GitHub's interval until it answers. A slow_down
  // answer adds five seconds to the wait; the wait stops at expires_in.
  useEffect(() => {
    if (!device) return;
    let cancelled = false;
    let waitMs = Math.max(5, device.interval) * 1000;
    const deadlineMs = Date.now() + device.expiresIn * 1000;
    let timer: ReturnType<typeof setTimeout>;

    const poll = async () => {
      if (cancelled) return;
      if (Date.now() >= deadlineMs) {
        setDevice(null);
        setDeviceMessage("That code expired. Press Connect to get a new one.");
        return;
      }

      let body: { error?: string; login?: string; status?: string } = {};
      try {
        const response = await fetch("/api/connections/github/device", { method: "POST" });
        body = (await response.json().catch(() => ({}))) as typeof body;
        if (!response.ok) {
          setDevice(null);
          setDeviceMessage(body.error ?? `GitHub could not check the code (${response.status}).`);
          return;
        }
      } catch {
        setDevice(null);
        setDeviceMessage("Could not reach the server. Press Connect to try again.");
        return;
      }
      if (cancelled) return;

      if (body.status === "ok") {
        setDevice(null);
        setDeviceMessage("GitHub is authorised.");
        window.location.assign("/settings/connections?github=choose");
        return;
      }
      if (body.status === "slow_down") {
        waitMs += 5_000;
        setDeviceMessage("GitHub asked to wait a little longer. Still waiting…");
      } else if (body.status === "expired") {
        setDevice(null);
        setDeviceMessage(body.error ?? "That code expired. Press Connect to get a new one.");
        return;
      } else if (body.status === "denied") {
        setDevice(null);
        setDeviceMessage(body.error ?? "GitHub access was not granted. Press Connect to try again.");
        return;
      } else if (body.status === "error") {
        setDevice(null);
        setDeviceMessage(body.error ?? "GitHub could not check the code.");
        return;
      } else {
        setDeviceMessage("Waiting for you to enter the code on GitHub…");
      }

      timer = setTimeout(() => void poll(), waitMs);
    };

    timer = setTimeout(() => void poll(), waitMs);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [device]);

  async function startGitHub() {
    setPending("start-github");
    setNotice(null);
    setDevice(null);
    setDeviceMessage("");
    setCopied(false);
    try {
      const response = await fetch("/api/connections/github/start", {
        headers: { accept: "application/json" },
      });
      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
        expires_in?: number;
        interval?: number;
        mode?: string;
        url?: string;
        user_code?: string;
        verification_uri?: string;
      };
      if (!response.ok) {
        setNotice({ text: body.error ?? `GitHub could not start (${response.status}).`, tone: "error" });
        setPending(null);
        return;
      }
      if (
        body.mode === "device" &&
        typeof body.user_code === "string" &&
        typeof body.verification_uri === "string" &&
        typeof body.expires_in === "number" &&
        typeof body.interval === "number"
      ) {
        setDevice({
          expiresIn: body.expires_in,
          interval: body.interval,
          userCode: body.user_code,
          verificationUri: body.verification_uri,
        });
        setDeviceMessage("Waiting for you to enter the code on GitHub…");
        setPending(null);
        return;
      }
      if (typeof body.url !== "string") {
        setNotice({ text: `GitHub did not send a consent link (${response.status}).`, tone: "error" });
        setPending(null);
        return;
      }
      window.location.assign(body.url);
    } catch {
      setNotice({ text: "Could not reach the server. Nothing was changed.", tone: "error" });
      setPending(null);
    }
  }

  async function copyDeviceCode() {
    if (!device) return;
    try {
      await navigator.clipboard.writeText(device.userCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2_000);
    } catch {
      setCopied(false);
      setDeviceMessage("Could not copy. Select the code and copy it yourself.");
    }
  }

  async function startGoogle() {
    setPending("start-google");
    setNotice(null);
    try {
      const response = await fetch("/api/connections/google/start", {
        headers: { accept: "application/json" },
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string; url?: string };
      if (!response.ok || typeof body.url !== "string") {
        setNotice({ text: body.error ?? `Google could not start (${response.status}).`, tone: "error" });
        setPending(null);
        return;
      }
      window.location.assign(body.url);
    } catch {
      setNotice({ text: "Could not reach the server. Nothing was changed.", tone: "error" });
      setPending(null);
    }
  }

  async function connectRepo(repo: RepoView) {
    setPending(repo.fullName);
    setNotice(null);
    try {
      const response = await fetch("/api/connections", {
        body: JSON.stringify({ provider: "github", repoFullName: repo.fullName }),
        headers: { "content-type": "application/json" },
        method: "POST",
      });
      const body = (await response.json().catch(() => ({}))) as {
        connection?: ConnectionView;
        error?: string;
      };
      if (!response.ok || body.connection === undefined) {
        setNotice({ text: body.error ?? `Connecting failed with ${response.status}.`, tone: "error" });
        return;
      }
      const saved = body.connection;
      setConnections((current) => [saved, ...current.filter((item) => item.provider !== "github")]);
      setNotice({ text: `Connected ${saved.repoFullName}.`, tone: "ok" });
      setPicking(false);
      setRepos(null);
      setOpen(false);
    } catch {
      setNotice({ text: "Could not reach the server. Nothing was connected.", tone: "error" });
    } finally {
      setPending(null);
    }
  }

  async function disconnect(provider: "github" | "google") {
    setPending(`remove-${provider}`);
    setNotice(null);
    try {
      const response = await fetch(`/api/connections?provider=${provider}`, { method: "DELETE" });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok && response.status !== 404) {
        setNotice({ text: body.error ?? `Removing failed with ${response.status}.`, tone: "error" });
        return;
      }
      setConnections((current) => current.filter((item) => item.provider !== provider));
      if (provider === "github") {
        setRepos(null);
        setPicking(false);
        setNotice({ text: "GitHub disconnected.", tone: "ok" });
      } else {
        setNotice({ text: "Google disconnected.", tone: "ok" });
      }
    } catch {
      setNotice({ text: "Could not reach the server. Nothing was removed.", tone: "error" });
    } finally {
      setPending(null);
    }
  }

  const busy = pending !== null;
  const googleLabel = google?.label ?? google?.providerAccount ?? "this account";

  return (
    <div className="mt-10 flex flex-col gap-6">
      <section aria-labelledby="your-connections">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold tracking-tight text-white" id="your-connections">
            Your connections
          </h2>
          <span className="text-xs text-white/70">
            {connections.length} connected
          </span>
        </div>

        {connections.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-white/10 bg-white/[0.04] p-4 text-sm text-white">
            No connection yet. Use <strong className="font-semibold">+ Add connection</strong> to
            connect an integration.
          </p>
        ) : (
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {github ? (
              <li className="flex flex-col gap-2 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-white">GitHub</h3>
                  <span className={CONNECTED_PILL}>Connected</span>
                </div>
                {github.repoFullName ? (
                  <a
                    className="text-sm font-medium break-words text-white underline decoration-[color:var(--brand-gold)] underline-offset-4"
                    href={`https://github.com/${github.repoFullName}`}
                    rel="noreferrer"
                    target="_blank"
                  >
                    {github.repoFullName}
                  </a>
                ) : null}
                <p className="text-xs text-white/70">
                  Account {github.providerAccount ?? "connected"} · one repository
                </p>
                <div>
                  <Button
                    className="mt-1 border-white/20 bg-white/[0.06] text-white hover:bg-white/10"
                    disabled={busy}
                    onClick={() => void disconnect("github")}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    {pending === "remove-github" ? "Removing…" : "Remove"}
                  </Button>
                </div>
              </li>
            ) : null}

            {google ? (
              <li className="flex flex-col gap-2 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-white">Google</h3>
                  <span className={CONNECTED_PILL}>Connected</span>
                </div>
                <p className="text-sm font-medium break-words text-white">{googleLabel}</p>
                <p className="text-xs text-white/70">Gmail and Calendar · read only</p>
                <div>
                  <Button
                    className="mt-1 border-white/20 bg-white/[0.06] text-white hover:bg-white/10"
                    disabled={busy}
                    onClick={() => void disconnect("google")}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    {pending === "remove-google" ? "Removing…" : "Remove"}
                  </Button>
                </div>
              </li>
            ) : null}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-white/10 bg-white/[0.04] p-5" id="available-integrations">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-white">Add a connection</h2>
            <p className="mt-1 text-sm text-white/70">Available integrations.</p>
          </div>
          <Button
            aria-controls="available-integrations-list"
            aria-expanded={open}
            className="gap-2"
            onClick={() => {
              setOpen((current) => !current);
              setNotice(null);
            }}
            type="button"
          >
            + Add connection
          </Button>
        </div>

        {open ? (
          <ul className="mt-4 flex flex-col gap-3" id="available-integrations-list">
            <li
              className="flex flex-col gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 sm:flex-row sm:items-center sm:justify-between"
              data-provider="gmail"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-white">Gmail</p>
                <p className="text-xs text-white/70">Read-only access to your mail.</p>
                {!googleConfigured ? (
                  <p className="mt-2 text-xs text-white/70">
                    Not set up yet. The owner must set GOOGLE_CONNECT_CLIENT_ID and
                    GOOGLE_CONNECT_CLIENT_SECRET.
                  </p>
                ) : null}
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <span className={google ? CONNECTED_PILL : IDLE_PILL}>
                  {!googleConfigured ? "Not set up yet" : google ? "Connected" : "Not connected"}
                </span>
                {!googleConfigured ? null : google ? (
                  <Button
                    className="border-white/20 bg-white/[0.06] text-white hover:bg-white/10"
                    disabled={busy}
                    onClick={() => void disconnect("google")}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    {pending === "remove-google" ? "Disconnecting…" : "Disconnect"}
                  </Button>
                ) : (
                  <Button disabled={busy} onClick={startGoogle} size="sm" type="button">
                    {pending === "start-google" ? "Opening Google…" : "Connect"}
                  </Button>
                )}
              </div>
            </li>

            <li
              className="flex flex-col gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 sm:flex-row sm:items-center sm:justify-between"
              data-provider="google-calendar"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-white">Google Calendar</p>
                <p className="text-xs text-white/70">Read-only access to your events.</p>
                {!googleConfigured ? (
                  <p className="mt-2 text-xs text-white/70">
                    Not set up yet. The owner must set GOOGLE_CONNECT_CLIENT_ID and
                    GOOGLE_CONNECT_CLIENT_SECRET.
                  </p>
                ) : null}
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <span className={google ? CONNECTED_PILL : IDLE_PILL}>
                  {!googleConfigured ? "Not set up yet" : google ? "Connected" : "Not connected"}
                </span>
                {!googleConfigured ? null : google ? (
                  <Button
                    className="border-white/20 bg-white/[0.06] text-white hover:bg-white/10"
                    disabled={busy}
                    onClick={() => void disconnect("google")}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    {pending === "remove-google" ? "Disconnecting…" : "Disconnect"}
                  </Button>
                ) : (
                  <Button disabled={busy} onClick={startGoogle} size="sm" type="button">
                    {pending === "start-google" ? "Opening Google…" : "Connect"}
                  </Button>
                )}
              </div>
            </li>

            <li
              className="flex flex-col gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 sm:flex-row sm:items-center sm:justify-between"
              data-provider="github"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-white">GitHub</p>
                <p className="text-xs text-white/70">
                  Your own repositories. Pick one; one repository per connection.
                </p>
                {!githubConfigured ? (
                  <p className="mt-2 text-xs text-white/70">
                    Not set up yet. The owner must set GITHUB_CLIENT_ID.
                  </p>
                ) : null}
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <span className={github ? CONNECTED_PILL : IDLE_PILL}>
                  {!githubConfigured ? "Not set up yet" : github ? "Connected" : "Not connected"}
                </span>
                {!githubConfigured ? null : github ? (
                  <Button
                    className="border-white/20 bg-white/[0.06] text-white hover:bg-white/10"
                    disabled={busy}
                    onClick={() => void disconnect("github")}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    {pending === "remove-github" ? "Disconnecting…" : "Disconnect"}
                  </Button>
                ) : (
                  <Button
                    disabled={busy || device !== null}
                    onClick={startGitHub}
                    size="sm"
                    type="button"
                  >
                    {device
                      ? "Waiting for GitHub…"
                      : pending === "start-github"
                        ? "Opening GitHub…"
                        : "Connect"}
                  </Button>
                )}
              </div>
            </li>

            <li className="flex flex-col gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 sm:flex-row sm:items-center sm:justify-between" data-provider="slack">
              <div className="min-w-0">
                <p className="text-sm font-medium text-white">Slack</p>
                <p className="text-xs text-white/70">Not set up yet.</p>
              </div>
              <span className={IDLE_PILL}>Not set up yet</span>
            </li>

            <li className="flex flex-col gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 sm:flex-row sm:items-center sm:justify-between" data-provider="notion">
              <div className="min-w-0">
                <p className="text-sm font-medium text-white">Notion</p>
                <p className="text-xs text-white/70">Not set up yet.</p>
              </div>
              <span className={IDLE_PILL}>Not set up yet</span>
            </li>
          </ul>
        ) : null}

        {device ? (
          <div
            className="mt-5 rounded-xl border border-[color:var(--brand-gold)]/40 bg-black/30 p-4"
            data-provider="github-device"
          >
            <p className="text-sm font-medium text-white">Enter this code on GitHub:</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <span className="font-mono text-3xl font-semibold tracking-[0.2em] break-all text-white">
                {device.userCode}
              </span>
              <Button onClick={() => void copyDeviceCode()} size="sm" type="button" variant="outline">
                {copied ? "Copied" : "Copy code"}
              </Button>
            </div>
            <p className="mt-3 text-sm text-white/80">
              Open{" "}
              <a
                className="text-white underline decoration-[color:var(--brand-gold)] underline-offset-4"
                href={device.verificationUri}
                rel="noreferrer"
                target="_blank"
              >
                {device.verificationUri}
              </a>{" "}
              and paste the code.
            </p>
            <p aria-live="polite" className="mt-2 text-sm text-white" role="status">
              {deviceMessage}
            </p>
          </div>
        ) : null}

        {picking && githubConfigured && !github ? (
          <div className="mt-5 border-t border-white/10 pt-5">
            <h3 className="text-sm font-semibold text-white">Pick a repository</h3>
            {reposLoading ? (
              <p className="mt-2 text-sm text-white/80" role="status">
                Loading your repositories…
              </p>
            ) : null}
            {reposError ? (
              <div className="mt-2 flex flex-col gap-2">
                <p className="text-sm text-white" role="alert">
                  {reposError}
                </p>
                <div className="flex gap-2">
                  <Button disabled={busy} onClick={() => void loadRepos()} size="sm" type="button" variant="outline">
                    Try again
                  </Button>
                  <Button disabled={busy} onClick={startGitHub} size="sm" type="button">
                    Connect GitHub
                  </Button>
                </div>
              </div>
            ) : null}
            {!reposLoading && !reposError && repos !== null && repos.length === 0 ? (
              <p className="mt-2 text-sm text-white">
                GitHub returned no public repositories for this account.
              </p>
            ) : null}
            {!reposLoading && repos !== null && repos.length > 0 ? (
              <ul className="mt-3 flex max-h-80 flex-col gap-2 overflow-y-auto">
                {repos.map((repo) => (
                  <li
                    className="flex flex-col gap-1 rounded-xl border border-white/10 bg-black/20 p-3 sm:flex-row sm:items-center sm:justify-between"
                    key={repo.fullName}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-white">{repo.fullName}</p>
                      <p className="truncate text-xs text-white/70">
                        {repo.description ?? "No description"} · {repo.private ? "Private" : "Public"}
                      </p>
                    </div>
                    <Button
                      disabled={busy}
                      onClick={() => void connectRepo(repo)}
                      size="sm"
                      type="button"
                    >
                      {pending === repo.fullName ? "Connecting…" : "Connect"}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </section>

      <p aria-live="polite" className="text-sm text-white" role={notice?.tone === "error" ? "alert" : "status"}>
        {notice?.text ?? ""}
      </p>
    </div>
  );
}

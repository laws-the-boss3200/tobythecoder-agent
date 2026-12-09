"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

/** Connects one GitHub repo. The server verifies it with GitHub before storing it. */
export function StorageConnect() {
  const router = useRouter();
  const [repo, setRepo] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [connected, setConnected] = useState<string>();

  async function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(undefined);
    setConnected(undefined);

    try {
      const response = await fetch("/api/storage/repos", {
        body: JSON.stringify({ repo }),
        headers: { "content-type": "application/json" },
        method: "POST",
      });
      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
        repo?: { fullName?: string };
      };
      if (!response.ok) {
        setError(body.error ?? `The connect request failed with ${response.status}.`);
        return;
      }
      setConnected(body.repo?.fullName ?? repo);
      setRepo("");
      router.refresh();
    } catch {
      setError("Could not reach the server. Nothing was stored.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="flex flex-col gap-3" onSubmit={connect}>
      <label className="section-label text-[11px] font-medium tracking-[0.4em] uppercase" htmlFor="repo">
        Connect a GitHub repo
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          aria-describedby="repo-help"
          className="w-full rounded-full border border-white/20 bg-black/30 px-4 py-2 text-sm text-white placeholder:text-white/60 focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
          id="repo"
          onChange={(event) => setRepo(event.currentTarget.value)}
          placeholder="laws-the-boss3200/tobythecoder-agent"
          value={repo}
        />
        <Button className="shrink-0" disabled={pending || repo.trim().length === 0} type="submit">
          {pending ? "Checking GitHub…" : "Connect"}
        </Button>
      </div>
      <p className="text-sm text-white" id="repo-help">
        The server asks GitHub for the repo first. A repo GitHub does not return is not stored.
      </p>
      {error ? (
        <p className="text-sm text-white" role="alert">
          {error}
        </p>
      ) : null}
      {connected ? (
        <p className="text-sm text-white" role="status">
          Stored {connected}.
        </p>
      ) : null}
    </form>
  );
}

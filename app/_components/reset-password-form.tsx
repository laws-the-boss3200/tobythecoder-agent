"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { passwordLengthError, resetPasswordErrorMessage } from "@/lib/auth-errors";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth-options";

type Status = "idle" | "saving" | "done";

export function ResetPasswordForm({
  initialError,
  token,
}: {
  readonly initialError?: string;
  readonly token?: string;
}) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | undefined>(
    initialError || !token ? resetPasswordErrorMessage(initialError ?? "INVALID_TOKEN") : undefined,
  );

  if (!token) {
    return (
      <div className="flex flex-col gap-4">
        {error ? (
          <p className="rounded-xl border border-[color:var(--brand-gold)]/40 bg-[color:var(--brand-gold)]/10 p-4 text-sm leading-6 text-white" role="alert">
            {error}
          </p>
        ) : null}
        <Link
          className="inline-flex min-h-10 items-center justify-center rounded-full bg-[color:var(--brand-purple)] px-4 py-2 text-sm font-medium text-white transition hover:bg-[color:var(--brand-purple)]/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--brand-gold)]"
          href="/forgot-password"
        >
          Request a new reset link
        </Link>
        <Link
          className="text-sm text-white underline underline-offset-4 hover:text-[color:var(--brand-gold)]"
          href="/login"
        >
          Back to sign in
        </Link>
      </div>
    );
  }

  if (status === "done") {
    return (
      <div className="flex flex-col gap-4" role="status">
        <p className="rounded-xl border border-white/15 bg-white/[0.06] p-4 text-sm leading-6 text-white">
          Your password is updated. Sign in with the new password. Other sessions were signed out.
        </p>
        <Link
          className="inline-flex min-h-10 items-center justify-center rounded-full bg-[color:var(--brand-purple)] px-4 py-2 text-sm font-medium text-white transition hover:bg-[color:var(--brand-purple)]/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--brand-gold)]"
          href="/login"
        >
          Go to sign in
        </Link>
      </div>
    );
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);
    const lengthProblem = passwordLengthError(password);
    if (lengthProblem) {
      setError(lengthProblem);
      return;
    }
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    if (!token) return;

    setStatus("saving");
    try {
      const result = await authClient.resetPassword({ newPassword: password, token });
      if (result.error) {
        setStatus("idle");
        const statusCode = (result.error as { status?: number }).status;
        setError(
          statusCode === 429 || result.error.code === "TOO_MANY_REQUESTS"
            ? "Too many attempts. Wait a few minutes and try again."
            : resetPasswordErrorMessage(result.error.code, result.error.message),
        );
        return;
      }
      setStatus("done");
    } catch {
      setStatus("idle");
      setError(resetPasswordErrorMessage());
    }
  }

  const saving = status === "saving";

  return (
    <div className="flex flex-col gap-4">
      <form className="flex flex-col gap-3" noValidate onSubmit={submit}>
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-white" htmlFor="new-password">
            New password
          </label>
          <Input
            aria-describedby="new-password-hint"
            aria-invalid={error ? true : undefined}
            autoComplete="new-password"
            id="new-password"
            name="new-password"
            onChange={(event) => setPassword(event.target.value)}
            required
            type="password"
            value={password}
          />
          <p className="text-xs text-white/80" id="new-password-hint">
            At least {MIN_PASSWORD_LENGTH} characters.
          </p>
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-white" htmlFor="confirm-password">
            Confirm new password
          </label>
          <Input
            aria-invalid={error ? true : undefined}
            autoComplete="new-password"
            id="confirm-password"
            name="confirm-password"
            onChange={(event) => setConfirm(event.target.value)}
            required
            type="password"
            value={confirm}
          />
        </div>
        <Button className="w-full text-sm" disabled={saving} type="submit">
          {saving ? "Saving…" : "Set new password"}
        </Button>
      </form>

      {error ? (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      ) : null}

      <p className="text-sm text-white">
        <Link
          className="underline underline-offset-4 hover:text-[color:var(--brand-gold)]"
          href="/forgot-password"
        >
          Request a new link
        </Link>{" "}
        ·{" "}
        <Link
          className="underline underline-offset-4 hover:text-[color:var(--brand-gold)]"
          href="/login"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}

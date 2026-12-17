"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import { isEmailAddress, requestResetErrorMessage } from "@/lib/auth-errors";
import { CONTACT_EMAIL } from "@/lib/site";

type Status = "idle" | "sending" | "sent";

export function ForgotPasswordForm({ enabled }: { readonly enabled: boolean }) {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string>();

  if (!enabled) {
    return (
      <div className="flex flex-col gap-4">
        <div
          className="rounded-xl border border-[color:var(--brand-gold)]/40 bg-[color:var(--brand-gold)]/10 p-4 text-sm leading-6 text-white"
          role="status"
        >
          <p className="font-medium">Password reset email is not set up on this deployment yet.</p>
          <p className="mt-2">
            Email{" "}
            <a
              className="underline decoration-[color:var(--brand-gold)] underline-offset-4"
              href={`mailto:${CONTACT_EMAIL}?subject=Password%20reset%20request`}
            >
              {CONTACT_EMAIL}
            </a>{" "}
            from the address you signed in with, and we will reset it for you.
          </p>
        </div>
        <p className="text-sm text-white">
          You can also use the{" "}
          <Link className="underline underline-offset-4 hover:text-[color:var(--brand-gold)]" href="/contact">
            contact form
          </Link>
          .
        </p>
        <Link
          className="text-sm text-white underline underline-offset-4 hover:text-[color:var(--brand-gold)]"
          href="/login"
        >
          Back to sign in
        </Link>
      </div>
    );
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);
    const address = email.trim().toLowerCase();
    if (!isEmailAddress(address)) {
      setError("Enter a valid email address.");
      return;
    }

    setStatus("sending");
    try {
      const result = await authClient.requestPasswordReset({
        email: address,
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (result.error) {
        setStatus("idle");
        const statusCode = (result.error as { status?: number }).status;
        setError(
          statusCode === 429 || result.error.code === "TOO_MANY_REQUESTS"
            ? "Too many requests. Wait a few minutes and try again."
            : requestResetErrorMessage(result.error.code),
        );
        return;
      }
      setStatus("sent");
    } catch {
      setStatus("idle");
      setError(requestResetErrorMessage());
    }
  }

  if (status === "sent") {
    return (
      <div className="flex flex-col gap-4" role="status">
        <p className="rounded-xl border border-white/15 bg-white/[0.06] p-4 text-sm leading-6 text-white">
          If an account exists for <strong className="font-medium break-all">{email.trim()}</strong>, a
          reset link is on its way. The link works once and expires in 1 hour.
        </p>
        <p className="text-sm leading-6 text-white">
          Check your spam folder too. Nothing arrived? Wait a minute and try again, or email{" "}
          <a className="underline underline-offset-4" href={`mailto:${CONTACT_EMAIL}`}>
            {CONTACT_EMAIL}
          </a>
          .
        </p>
        <Link
          className="text-sm text-white underline underline-offset-4 hover:text-[color:var(--brand-gold)]"
          href="/login"
        >
          Back to sign in
        </Link>
      </div>
    );
  }

  const sending = status === "sending";

  return (
    <div className="flex flex-col gap-4">
      <form className="flex flex-col gap-3" noValidate onSubmit={submit}>
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-white" htmlFor="reset-email">
            Email
          </label>
          <Input
            aria-invalid={error ? true : undefined}
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect="off"
            id="reset-email"
            name="email"
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            required
            type="email"
            value={email}
          />
        </div>
        <Button className="w-full text-sm" disabled={sending} type="submit">
          {sending ? "Sending…" : "Send reset link"}
        </Button>
      </form>

      {error ? (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      ) : null}

      <p className="text-sm text-white">
        Remembered it?{" "}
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

"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import {
  isEmailAddress,
  nameFromEmail,
  passwordLengthError,
  signInErrorMessage,
  signUpErrorMessage,
  WRONG_CREDENTIALS,
} from "@/lib/auth-errors";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth-options";

type Mode = "signin" | "signup";
type Pending = "email" | "google" | null;

export function AuthForm({ googleEnabled, mode }: { googleEnabled: boolean; mode: Mode }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState<Pending>(null);
  const [error, setError] = useState<string>();

  const isSignup = mode === "signup";
  const busy = pending !== null;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);

    const address = email.trim().toLowerCase();
    if (!address) {
      setError("Enter your email address.");
      return;
    }
    if (!isEmailAddress(address)) {
      setError("Enter a valid email address.");
      return;
    }
    const passwordError = passwordLengthError(password);
    if (passwordError) {
      setError(passwordError);
      return;
    }

    setPending("email");
    try {
      const result = isSignup
        ? await authClient.signUp.email({
            email: address,
            name: nameFromEmail(address),
            password,
          })
        : await authClient.signIn.email({ email: address, password });

      if (result.error) {
        setPending(null);
        setError(
          isSignup ? signUpErrorMessage(result.error.code) : signInErrorMessage(result.error.code),
        );
        return;
      }
      window.location.assign("/chat");
    } catch {
      setPending(null);
      setError(isSignup ? signUpErrorMessage() : WRONG_CREDENTIALS);
    }
  }

  function signInWithGoogle() {
    setError(undefined);
    setPending("google");
    void authClient
      .signIn.social({
        callbackURL: "/chat",
        errorCallbackURL: isSignup ? "/signup" : "/login",
        provider: "google",
      })
      .then((result) => {
        if (!result.error) return;
        setPending(null);
        setError("Google sign-in failed. Try again.");
      })
      .catch(() => {
        setPending(null);
        setError("Google sign-in failed. Try again.");
      });
  }

  return (
    <div className="flex flex-col gap-4">
      <form className="flex flex-col gap-3" noValidate onSubmit={submit}>
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-white" htmlFor="email">
            Email
          </label>
          <Input
            aria-invalid={error ? true : undefined}
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect="off"
            id="email"
            name="email"
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            required
            type="email"
            value={email}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-white" htmlFor="password">
            Password
          </label>
          <Input
            aria-describedby={isSignup ? "password-hint" : undefined}
            aria-invalid={error ? true : undefined}
            autoComplete={isSignup ? "new-password" : "current-password"}
            id="password"
            name="password"
            onChange={(event) => setPassword(event.target.value)}
            required
            type="password"
            value={password}
          />
          {isSignup ? (
            <p className="text-xs text-white/80" id="password-hint">
              At least {MIN_PASSWORD_LENGTH} characters.
            </p>
          ) : (
            <p className="mt-1 text-right text-xs">
              <Link
                className="text-white underline underline-offset-4 hover:text-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
                href="/forgot-password"
              >
                Forgot password?
              </Link>
            </p>
          )}
        </div>
        <Button className="w-full text-sm" disabled={busy} type="submit">
          {pending === "email"
            ? isSignup
              ? "Creating account…"
              : "Signing in…"
            : isSignup
              ? "Create account"
              : "Sign in"}
        </Button>
      </form>

      {googleEnabled ? (
        <>
          <div className="flex items-center gap-3 text-xs text-white/70">
            <span aria-hidden="true" className="h-px flex-1 bg-white/20" />
            or
            <span aria-hidden="true" className="h-px flex-1 bg-white/20" />
          </div>
          <Button
            className="w-full gap-2 border-white/20 bg-white/[0.06] text-sm text-white hover:bg-white/10"
            disabled={busy}
            onClick={signInWithGoogle}
            type="button"
            variant="outline"
          >
            <GoogleGlyph />
            <span className="leading-5">
              {pending === "google" ? "Redirecting…" : "Continue with Google"}
            </span>
          </Button>
        </>
      ) : null}

      {error ? (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      ) : null}

      <p className="text-sm text-white">
        {isSignup ? "Already have an account? " : "New to Toby the Coder? "}
        <Link
          className="underline underline-offset-4 hover:text-[color:var(--brand-gold)]"
          href={isSignup ? "/login" : "/signup"}
        >
          {isSignup ? "Sign in" : "Create account"}
        </Link>
      </p>
    </div>
  );
}

function GoogleGlyph() {
  return (
    <svg aria-hidden="true" className="size-4" viewBox="0 0 24 24">
      <path
        d="M23.06 12.25c0-.85-.08-1.67-.22-2.45H12v4.63h6.2a5.3 5.3 0 0 1-2.3 3.48v2.9h3.72c2.18-2 3.44-4.96 3.44-8.56Z"
        fill="currentColor"
      />
      <path
        d="M12 24c3.11 0 5.72-1.03 7.62-2.79l-3.72-2.9c-1.03.69-2.35 1.1-3.9 1.1-3 0-5.54-2.03-6.45-4.75H1.7v2.99A12 12 0 0 0 12 24Z"
        fill="currentColor"
      />
      <path
        d="M5.55 14.66a7.2 7.2 0 0 1 0-4.6V7.07H1.7a12 12 0 0 0 0 10.58l3.85-2.99Z"
        fill="currentColor"
      />
      <path
        d="M12 4.77c1.69 0 3.2.58 4.4 1.72l3.3-3.3C17.72 1.24 15.11 0 12 0A12 12 0 0 0 1.7 7.07l3.85 2.99C6.46 6.8 9 4.77 12 4.77Z"
        fill="currentColor"
      />
    </svg>
  );
}

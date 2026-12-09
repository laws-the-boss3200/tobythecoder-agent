"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

type Provider = "vercel" | "google";

const CALLBACK_PATH = "/chat";
const ERROR_CALLBACK_PATH = "/login";

export function SignInOptions({ googleEnabled }: { readonly googleEnabled: boolean }) {
  const [pending, setPending] = useState<Provider | null>(null);
  const [error, setError] = useState<string>();

  async function signIn(provider: Provider) {
    setPending(provider);
    setError(undefined);
    try {
      const result = await authClient.signIn.social({
        callbackURL: CALLBACK_PATH,
        errorCallbackURL: ERROR_CALLBACK_PATH,
        provider,
      });
      if (!result.error) return;
      setPending(null);
      setError("Sign-in failed. Try again.");
    } catch {
      setPending(null);
      setError("Sign-in failed. Try again.");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className={googleEnabled ? "grid gap-2 sm:grid-cols-2" : "grid gap-2"}>
        <Button
          className="w-full gap-2 text-sm"
          disabled={pending !== null}
          onClick={() => void signIn("vercel")}
        >
          <svg aria-hidden="true" className="size-3 fill-current" viewBox="0 0 24 20">
            <path d="M12 0 24 20H0L12 0Z" />
          </svg>
          <span className="leading-5">
            {pending === "vercel" ? "Redirecting…" : "Continue with Vercel"}
          </span>
        </Button>
        {googleEnabled ? (
          <Button
            className="w-full gap-2 border-white/20 bg-white/[0.06] text-sm text-white hover:bg-white/10"
            disabled={pending !== null}
            onClick={() => void signIn("google")}
            variant="outline"
          >
            <GoogleGlyph />
            <span className="leading-5">
              {pending === "google" ? "Redirecting…" : "Continue with Google"}
            </span>
          </Button>
        ) : null}
      </div>
      {error ? (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      ) : null}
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

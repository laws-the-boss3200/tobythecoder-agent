"use client";

import Link from "next/link";
import { useEffect } from "react";

/** Route-level error screen. Shows the digest so a failure can be traced in the logs. */
export default function ErrorPage({
  error,
  reset,
}: {
  readonly error: Error & { digest?: string };
  readonly reset: () => void;
}) {
  useEffect(() => {
    console.error("[page] render failed", { digest: error.digest });
  }, [error.digest]);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center gap-5 px-5 py-14" id="main-content">
      <p className="section-label text-[11px] font-medium tracking-[0.4em] uppercase">Something broke</p>
      <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
        This page could not load.
      </h1>
      <p className="text-sm leading-6 text-white">
        The error is logged. Try again, or go back to the home page. If it keeps happening, send us the
        reference below from the contact page.
      </p>
      {error.digest ? (
        <p className="rounded-xl border border-white/15 bg-white/5 px-4 py-3 font-mono text-xs break-all text-white">
          Reference: {error.digest}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <button
          className="inline-flex min-h-10 items-center justify-center rounded-full bg-[color:var(--brand-purple)] px-5 py-2 text-sm font-medium text-white transition hover:bg-[color:var(--brand-purple)]/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--brand-gold)]"
          onClick={reset}
          type="button"
        >
          Try again
        </button>
        <Link
          className="inline-flex min-h-10 items-center justify-center rounded-full border border-white/25 px-5 py-2 text-sm text-white transition hover:border-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
          href="/"
        >
          Home
        </Link>
        <Link
          className="inline-flex min-h-10 items-center justify-center rounded-full border border-white/25 px-5 py-2 text-sm text-white transition hover:border-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
          href="/contact"
        >
          Contact
        </Link>
      </div>
    </main>
  );
}

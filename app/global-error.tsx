"use client";

/**
 * Replaces Next.js's bare "An error occurred in the Server Components render"
 * screen. The digest is the only handle a user has on a Server Component
 * failure, and the server logs it next to the real stack (see
 * instrumentation.ts), so showing it turns a screenshot into a diagnosis.
 */
export default function GlobalError({
  error,
  reset,
}: {
  readonly error: Error & { digest?: string };
  readonly reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="bg-[#030714] text-slate-100 antialiased">
        <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center gap-6 px-6">
          <p className="text-[11px] uppercase tracking-[0.5em] text-cyan-200/90">
            The storm broke a circuit
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
            This page failed to render.
          </h1>
          <p className="text-sm text-slate-300">
            That is on us, not on you. Try again — if it keeps failing, send the reference below
            and we can trace the exact failure.
          </p>
          {error.digest ? (
            <p className="rounded-xl border border-white/15 bg-white/5 px-4 py-3 font-mono text-xs break-all text-slate-200">
              Reference: {error.digest}
            </p>
          ) : null}
          <div>
            <button
              className="rounded-full border border-white/20 bg-white/10 px-5 py-2 text-sm font-medium text-white transition hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-cyan-300"
              onClick={reset}
              type="button"
            >
              Try again
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}

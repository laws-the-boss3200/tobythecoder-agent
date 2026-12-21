import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getReceiptByToken, isDatabaseEnabled } from "@/lib/db";

export const dynamic = "force-dynamic";

type ReceiptPageProps = { readonly params: Promise<{ token: string }> };

async function readReceipt(token: string) {
  if (!isDatabaseEnabled()) return null;
  try {
    return await getReceiptByToken(token);
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: ReceiptPageProps): Promise<Metadata> {
  const { token } = await params;
  const receipt = await readReceipt(token);
  if (!receipt) {
    return {
      description: "What Toby built or changed, and what was tested.",
      robots: { follow: false, index: false },
      title: "Receipt",
    };
  }

  const status = receipt.verified ? "Verified" : "Needs Attention";
  const title = `${status} · ${receipt.passed} passed, ${receipt.failed} failed`;
  const description = `${receipt.verified ? "Verified" : "Needs Attention"}: ${receipt.summary}`;
  return {
    description,
    openGraph: { description, title: `${title} — Toby the Coder`, type: "article" },
    robots: { follow: false, index: false },
    title,
    twitter: { card: "summary_large_image", description, title: `${title} — Toby the Coder` },
  };
}

function formatDuration(seconds: number | null): string {
  if (seconds === null || seconds <= 0) return "not recorded";
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

function formatDate(value: string | null): string {
  if (value === null) return "just now";
  return new Date(value).toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  });
}

export default async function ReceiptPage({ params }: ReceiptPageProps) {
  const { token } = await params;

  if (!isDatabaseEnabled()) {
    return (
      <main className="mx-auto w-full max-w-3xl px-5 py-16 sm:px-8">
        <p className="section-label text-[11px] font-medium tracking-[0.4em] uppercase">
          Proof receipt
        </p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white">
          Receipts aren&apos;t switched on yet
        </h1>
        <p className="mt-4 text-sm leading-7 text-white">
          This deployment has no database attached, so there is nothing to show and nothing was
          saved. The work itself is unaffected.
        </p>
        <Link className="mt-8 inline-block text-sm text-white underline decoration-[color:var(--brand-gold)] underline-offset-4" href="/">
          Back to Toby
        </Link>
      </main>
    );
  }

  let receipt;
  try {
    receipt = await getReceiptByToken(token);
  } catch {
    return (
      <main className="mx-auto w-full max-w-3xl px-5 py-16 sm:px-8">
        <p className="section-label text-[11px] font-medium tracking-[0.4em] uppercase">
          Proof receipt
        </p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white">
          The receipt store is unreachable
        </h1>
        <p className="mt-4 text-sm leading-7 text-white">
          This receipt exists in Toby&apos;s records, but the database did not answer just now. Nothing
          was changed. Try again in a minute.
        </p>
        <Link className="mt-8 inline-block text-sm text-white underline decoration-[color:var(--brand-gold)] underline-offset-4" href="/">
          Back to Toby
        </Link>
      </main>
    );
  }
  if (!receipt) notFound();

  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-14 sm:px-8 sm:py-20">
      <p className="section-label text-[11px] font-medium tracking-[0.4em] uppercase">
        Proof receipt
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-semibold tracking-tight break-words text-white sm:text-4xl">
          Receipt
        </h1>
        <span
          className={
            receipt.verified
              ? "rounded-full border border-emerald-400/40 bg-emerald-400/10 px-3 py-1 text-[11px] font-semibold tracking-[0.2em] text-emerald-300 uppercase"
              : "rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1 text-[11px] font-semibold tracking-[0.2em] text-amber-300 uppercase"
          }
        >
          {receipt.verified ? "Verified" : "Needs Attention"}
        </span>
      </div>
      <p className="mt-3 text-sm text-white">
        {receipt.mode === "build" ? "Built from scratch" : "Worked in a repo"} · finished{" "}
        {formatDate(receipt.finishedAt)} UTC
      </p>

      <p className="mt-6 text-base leading-7 text-white">{receipt.summary}</p>

      <dl className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Tests passed", value: String(receipt.passed) },
          { label: "Tests failed", value: String(receipt.failed) },
          { label: "Fix loops", value: String(receipt.retryCount + 1) },
          { label: "Time", value: formatDuration(receipt.durationSeconds) },
        ].map((stat) => (
          <div
            className="flex flex-col gap-1 rounded-2xl border border-white/10 bg-white/[0.04] p-4"
            key={stat.label}
          >
            <dt className="text-[10px] tracking-[0.25em] text-white uppercase">{stat.label}</dt>
            <dd className="text-2xl font-semibold text-white">{stat.value}</dd>
          </div>
        ))}
      </dl>

      <section className="mt-10 flex flex-col gap-2">
        <h2 className="text-lg font-medium text-white">The ask</h2>
        <blockquote className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 text-sm leading-6 break-words text-white">
          {receipt.prompt}
        </blockquote>
      </section>

      <section className="mt-10 flex flex-col gap-3">
        <h2 className="text-lg font-medium text-white">What ran</h2>
        {receipt.events.length === 0 ? (
          <p className="text-sm text-white">No steps were recorded for this task.</p>
        ) : (
          <ol className="flex flex-col gap-2">
            {receipt.events.map((event) => (
              <li
                className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-white"
                key={event.sequence}
              >
                <span className="mt-0.5 font-mono section-label text-[10px] tracking-[0.2em] uppercase">
                  {event.type}
                </span>
                <span className="min-w-0 flex-1 break-words">{event.message}</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      {receipt.previewUrl || receipt.prUrl ? (
        <section className="mt-10 flex flex-wrap gap-3">
          {receipt.previewUrl ? (
            <a
              className="rounded-full border border-white/20 px-4 py-2 text-sm text-white transition hover:border-[color:var(--brand-gold)]"
              href={receipt.previewUrl}
              rel="noreferrer"
              target="_blank"
            >
              Open the preview
            </a>
          ) : null}
          {receipt.prUrl ? (
            <a
              className="rounded-full border border-white/20 px-4 py-2 text-sm text-white transition hover:border-[color:var(--brand-gold)]"
              href={receipt.prUrl}
              rel="noreferrer"
              target="_blank"
            >
              Open the pull request
            </a>
          ) : null}
        </section>
      ) : null}

      <p className="mt-12 border-t border-white/10 pt-6 text-xs leading-5 text-white">
        Shared by link. Anyone holding this link can read this receipt. Counts come from the test run
        recorded when the task finished, not from the model&apos;s own description of it.
      </p>
    </main>
  );
}

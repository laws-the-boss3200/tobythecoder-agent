import Link from "next/link";
import type { Receipt } from "@/lib/db";

function formatDuration(seconds: number | null): string {
  if (seconds === null || seconds <= 0) return "not recorded";
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

function clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1)}…`;
}

/**
 * One public proof receipt, drawn from the stored test run only. The Verified
 * badge follows the stored verified flag and counts; nothing here is hand set.
 */
export function ReceiptCard({
  receipt,
  href,
  label = "Sample proof receipt",
}: {
  readonly href?: string;
  readonly label?: string;
  readonly receipt: Receipt;
}) {
  const stats = [
    { label: "Tests passed", value: String(receipt.passed) },
    { label: "Tests failed", value: String(receipt.failed) },
    { label: "Fix loops", value: String(receipt.retryCount + 1) },
    { label: "Time", value: formatDuration(receipt.durationSeconds) },
  ];

  return (
    <article className="flex flex-col gap-4 rounded-2xl border border-white/15 bg-[#0b0614]/85 p-5 shadow-[0_0_60px_-30px_rgba(106,63,160,0.9)] backdrop-blur-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-[10px] font-medium tracking-[0.25em] text-white/85 uppercase">
          {label}
        </span>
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

      <dl className="flex flex-col gap-1">
        <dt className="text-[10px] tracking-[0.25em] text-white/70 uppercase">Task</dt>
        <dd className="text-base leading-7 break-words text-white">{clip(receipt.prompt, 220)}</dd>
      </dl>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((stat) => (
          <div
            className="flex flex-col gap-1 rounded-xl border border-white/10 bg-white/[0.04] p-3"
            key={stat.label}
          >
            <dt className="text-[10px] tracking-[0.2em] text-white/85 uppercase">{stat.label}</dt>
            <dd className="text-xl font-semibold text-white">{stat.value}</dd>
          </div>
        ))}
      </dl>

      <p className="text-sm leading-6 text-white">
        {receipt.mode === "build" ? "Built from scratch" : "Worked in a repo"} ·{" "}
        {receipt.events.length} step{receipt.events.length === 1 ? "" : "s"} recorded ·{" "}
        {receipt.summary}
      </p>

      {href ? (
        <Link
          className="w-fit text-sm text-white underline decoration-[color:var(--brand-gold)]/60 underline-offset-4 transition hover:decoration-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
          href={href}
        >
          Open the receipt
        </Link>
      ) : null}
    </article>
  );
}

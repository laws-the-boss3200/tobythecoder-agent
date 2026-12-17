export default function ReceiptLoading() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col justify-center gap-4 px-5 py-14 sm:px-8">
      <div aria-live="polite" className="flex flex-col gap-3" role="status">
        <span className="h-4 w-32 animate-pulse rounded bg-white/10 motion-reduce:animate-none" />
        <span className="h-9 w-2/3 animate-pulse rounded-lg bg-white/10 motion-reduce:animate-none" />
        <span className="h-24 w-full animate-pulse rounded-2xl bg-white/10 motion-reduce:animate-none" />
        <span className="sr-only">Loading the proof receipt…</span>
      </div>
    </main>
  );
}

export default function MarketingLoading() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-5 py-14 sm:px-8 sm:py-20">
      <p className="section-label text-[11px] font-medium tracking-[0.4em] uppercase">Loading</p>
      <div aria-live="polite" className="flex flex-col gap-3" role="status">
        <span className="h-9 w-2/3 animate-pulse rounded-lg bg-white/10 motion-reduce:animate-none" />
        <span className="h-4 w-full max-w-xl animate-pulse rounded bg-white/10 motion-reduce:animate-none" />
        <span className="h-4 w-5/6 max-w-lg animate-pulse rounded bg-white/10 motion-reduce:animate-none" />
        <span className="sr-only">Loading the page…</span>
      </div>
    </main>
  );
}

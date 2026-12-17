import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center gap-5 px-5 py-14" id="main-content">
      <p className="section-label text-[11px] font-medium tracking-[0.4em] uppercase">404</p>
      <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
        This page is not here.
      </h1>
      <p className="text-sm leading-6 text-white">
        The link may be old, or the address may have a typo. Try the home page, or open the workspace if
        you are signed in.
      </p>
      <div className="flex flex-wrap gap-3">
        <Link
          className="inline-flex min-h-10 items-center justify-center rounded-full bg-[color:var(--brand-purple)] px-5 py-2 text-sm font-medium text-white transition hover:bg-[color:var(--brand-purple)]/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--brand-gold)]"
          href="/"
        >
          Home
        </Link>
        <Link
          className="inline-flex min-h-10 items-center justify-center rounded-full border border-white/25 px-5 py-2 text-sm text-white transition hover:border-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
          href="/chat"
        >
          Open the workspace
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

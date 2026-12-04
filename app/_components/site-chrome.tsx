import Link from "next/link";

export const CONTACT_EMAIL = "3two.3200@gmail.com";
export const PRODUCT_NAME = "Toby the Coder";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#02030a]/85 backdrop-blur">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-4 px-5 sm:h-16 sm:px-8">
        <Link
          className="text-sm font-semibold tracking-[0.18em] text-white uppercase transition hover:text-cyan-200 focus-visible:outline-2 focus-visible:outline-cyan-300"
          href="/"
        >
          {PRODUCT_NAME}
        </Link>
        <nav aria-label="Main" className="flex items-center gap-3 text-sm sm:gap-5">
          <Link
            className="hidden text-slate-300 transition hover:text-white focus-visible:outline-2 focus-visible:outline-cyan-300 sm:inline"
            href="/#how-it-works"
          >
            How it works
          </Link>
          <Link
            className="hidden text-slate-300 transition hover:text-white focus-visible:outline-2 focus-visible:outline-cyan-300 sm:inline"
            href="/#repo-mode"
          >
            Repo mode
          </Link>
          <Link
            className="hidden text-slate-300 transition hover:text-white focus-visible:outline-2 focus-visible:outline-cyan-300 sm:inline"
            href="/#pricing"
          >
            Pricing
          </Link>
          <Link
            className="rounded-full border border-white/20 px-4 py-1.5 text-slate-100 transition hover:border-cyan-300/60 hover:text-white focus-visible:outline-2 focus-visible:outline-cyan-300"
            href="/login"
          >
            Sign in
          </Link>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-white/10 bg-[#02030a]/75">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-5 py-8 text-sm text-slate-400 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <p>© 2026 {PRODUCT_NAME}. All rights reserved.</p>
        <nav aria-label="Legal" className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Link
            className="transition hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-cyan-300"
            href="/privacy"
          >
            Privacy
          </Link>
          <Link
            className="transition hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-cyan-300"
            href="/terms"
          >
            Terms
          </Link>
          <a
            className="transition hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-cyan-300"
            href={`mailto:${CONTACT_EMAIL}`}
          >
            {CONTACT_EMAIL}
          </a>
        </nav>
      </div>
    </footer>
  );
}

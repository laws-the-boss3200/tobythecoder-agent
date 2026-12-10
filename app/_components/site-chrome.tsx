import Link from "next/link";

export const CONTACT_EMAIL = "3two.3200@gmail.com";
export const PRODUCT_NAME = "Toby the Coder";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#07040c]/85 backdrop-blur">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-4 px-5 sm:h-16 sm:px-8">
        <Link
          className="text-sm font-semibold tracking-[0.18em] text-white uppercase transition hover:text-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
          href="/"
        >
          {PRODUCT_NAME}
        </Link>
        <nav aria-label="Main" className="flex items-center gap-3 text-sm sm:gap-5">
          <Link
            className="hidden text-white transition hover:text-white focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)] sm:inline"
            href="/#how-it-works"
          >
            How it works
          </Link>
          <Link
            className="hidden text-white transition hover:text-white focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)] sm:inline"
            href="/#repo-mode"
          >
            Repo mode
          </Link>
          <Link
            className="hidden text-white transition hover:text-white focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)] sm:inline"
            href="/#pricing"
          >
            Pricing
          </Link>
          <Link
            className="hidden text-white transition hover:text-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)] sm:inline"
            href="/storage"
          >
            Storage
          </Link>
          <Link
            className="hidden text-white transition hover:text-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)] sm:inline"
            href="/settings/connections"
          >
            Connections
          </Link>
          <Link
            className="rounded-full border border-white/20 px-4 py-1.5 text-white transition hover:border-[color:var(--brand-gold)] hover:text-white focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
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
    <footer className="border-t border-white/10 bg-[#07040c]/75">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-5 py-8 text-sm text-white sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <p>© 2026 {PRODUCT_NAME}. All rights reserved.</p>
        <nav aria-label="Legal" className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Link
            className="transition hover:text-white focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
            href="/privacy"
          >
            Privacy
          </Link>
          <Link
            className="transition hover:text-white focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
            href="/terms"
          >
            Terms
          </Link>
          <a
            className="transition hover:text-white focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
            href={`mailto:${CONTACT_EMAIL}`}
          >
            {CONTACT_EMAIL}
          </a>
        </nav>
      </div>
    </footer>
  );
}

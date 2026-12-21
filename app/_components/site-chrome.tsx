import Link from "next/link";
import { MobileNav } from "@/app/_components/mobile-nav";
import { NAV_LINKS } from "@/lib/marketing";
import { CONTACT_EMAIL, PRODUCT_NAME } from "@/lib/site";

export { CONTACT_EMAIL, PRODUCT_NAME };

const MOBILE_LINKS = [...NAV_LINKS, { href: "/contact", label: "Contact" }] as const;

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#07040c]/85 backdrop-blur">
      <div className="relative mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-4 px-5 sm:h-16 sm:px-8">
        <Link
          className="shrink-0 text-sm font-semibold tracking-[0.18em] text-white uppercase transition hover:text-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
          href="/"
        >
          {PRODUCT_NAME}
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-3 text-sm lg:flex xl:gap-5">
          {NAV_LINKS.map((link) => (
            <Link
              className="text-white transition hover:text-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
              href={link.href}
              key={link.href}
            >
              {link.label}
            </Link>
          ))}
          <Link
            className="text-white transition hover:text-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
            href="/contact"
          >
            Contact
          </Link>
          <Link
            className="rounded-full border border-white/20 px-4 py-1.5 text-white transition hover:border-[color:var(--brand-gold)] hover:text-white focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
            href="/login"
          >
            Sign in
          </Link>
          <Link
            className="rounded-full bg-[color:var(--brand-purple)] px-4 py-1.5 font-medium text-white transition hover:bg-[color:var(--brand-purple)]/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--brand-gold)]"
            href="/chat"
          >
            Start a task
          </Link>
        </nav>
        <div className="flex items-center gap-2 lg:hidden">
          <Link
            className="rounded-full border border-white/20 px-3.5 py-1.5 text-sm text-white transition hover:border-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
            href="/login"
          >
            Sign in
          </Link>
          <MobileNav links={MOBILE_LINKS} />
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-white/10 bg-[#07040c]/75">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-5 py-8 text-sm text-white sm:px-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 {PRODUCT_NAME}. All rights reserved.</p>
          <nav aria-label="Legal" className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link
              className="transition hover:text-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
              href="/how-it-works"
            >
              How it works
            </Link>
            <Link
              className="transition hover:text-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
              href="/repo-mode"
            >
              Repo mode
            </Link>
            <Link
              className="transition hover:text-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
              href="/pricing"
            >
              Pricing
            </Link>
            <Link
              className="transition hover:text-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
              href="/contact"
            >
              Contact
            </Link>
            <Link
              className="transition hover:text-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
              href="/privacy"
            >
              Privacy
            </Link>
            <Link
              className="transition hover:text-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
              href="/terms"
            >
              Terms
            </Link>
            <a
              className="transition hover:text-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
              href={`mailto:${CONTACT_EMAIL}`}
            >
              {CONTACT_EMAIL}
            </a>
          </nav>
        </div>
        <p className="text-xs leading-5 text-white/85">
          {PRODUCT_NAME} — an AI coding agent that tests before it calls it done. Every finished job
          leaves a proof receipt.
        </p>
      </div>
    </footer>
  );
}

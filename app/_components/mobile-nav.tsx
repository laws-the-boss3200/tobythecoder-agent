"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type NavLink = { readonly href: string; readonly label: string };

/** Compact menu for phones and tablets. Closes on link tap and on Escape. */
export function MobileNav({ links }: { readonly links: readonly NavLink[] }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="lg:hidden">
      <button
        aria-controls="mobile-menu"
        aria-expanded={open}
        aria-label={open ? "Close menu" : "Open menu"}
        className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/20 text-white transition hover:border-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--brand-gold)]"
        onClick={() => setOpen((value) => !value)}
        type="button"
      >
        <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
          {open ? (
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
          ) : (
            <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
          )}
        </svg>
      </button>
      {open ? (
        <div
          className="absolute inset-x-0 top-full border-b border-white/10 bg-[#07040c]/98 px-5 pt-2 pb-5 shadow-2xl backdrop-blur"
          id="mobile-menu"
        >
          <nav aria-label="Mobile" className="flex flex-col">
            {links.map((link) => (
              <Link
                className="rounded-lg px-2 py-3 text-base text-white transition hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
                href={link.href}
                key={link.href}
                onClick={() => setOpen(false)}
              >
                {link.label}
              </Link>
            ))}
            <div className="mt-3 flex flex-col gap-2 border-t border-white/10 pt-4">
              <Link
                className="rounded-full border border-white/25 px-4 py-2.5 text-center text-sm text-white transition hover:border-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)]"
                href="/login"
                onClick={() => setOpen(false)}
              >
                Sign in
              </Link>
              <Link
                className="rounded-full bg-[color:var(--brand-purple)] px-4 py-2.5 text-center text-sm font-medium text-white transition hover:bg-[color:var(--brand-purple)]/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--brand-gold)]"
                href="/signup"
                onClick={() => setOpen(false)}
              >
                Create free account
              </Link>
            </div>
          </nav>
        </div>
      ) : null}
    </div>
  );
}

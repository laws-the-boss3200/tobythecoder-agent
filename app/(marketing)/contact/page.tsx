import type { Metadata } from "next";
import Link from "next/link";
import { ContactForm } from "@/app/_components/contact-form";
import { CONTACT_EMAIL } from "@/lib/site";

export const metadata: Metadata = {
  description:
    "Ask a question, report a problem, or request account help from the Toby the Coder team.",
  title: "Contact",
  alternates: { canonical: "/contact" },
};

export const revalidate = 3600;

export default function ContactPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-14 sm:px-8 sm:py-20">
      <p className="section-label text-[11px] font-medium tracking-[0.4em] uppercase">Contact</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
        Talk to a person
      </h1>
      <p className="mt-4 max-w-2xl text-sm leading-7 text-white sm:text-base">
        Questions about Toby, a bug to report, or trouble signing in? Send a message. It is saved for
        the founder to read. Email notification is not set up on this deployment yet, so a reply by
        email can take longer.
      </p>

      <div className="mt-10 rounded-2xl border border-white/10 bg-white/[0.04] p-5 sm:p-7">
        <ContactForm />
      </div>

      <section className="mt-8 flex flex-col gap-2 text-sm leading-6 text-white">
        <h2 className="text-base font-medium text-white">Prefer email?</h2>
        <p>
          Write to{" "}
          <a
            className="underline decoration-[color:var(--brand-gold)]/60 underline-offset-4 hover:decoration-[color:var(--brand-gold)]"
            href={`mailto:${CONTACT_EMAIL}`}
          >
            {CONTACT_EMAIL}
          </a>
          . For account help, send it from the address you signed in with.
        </p>
        <p>
          Looking for an answer now? Read the{" "}
          <Link className="underline underline-offset-4" href="/#faq">
            frequently asked questions
          </Link>{" "}
          or the{" "}
          <Link className="underline underline-offset-4" href="/how-it-works">
            how it works
          </Link>{" "}
          page.
        </p>
      </section>
    </main>
  );
}

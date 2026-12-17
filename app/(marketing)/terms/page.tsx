import type { Metadata } from "next";
import { CONTACT_EMAIL } from "@/app/_components/site-chrome";

export const metadata: Metadata = {
  title: "Terms",
  description: "The terms that apply when you use Toby the Coder.",
};

const UPDATED = "December 17, 2026";

export default function TermsPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-14 sm:px-8 sm:py-20">
      <p className="section-label text-[11px] font-medium tracking-[0.4em] uppercase">Legal</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
        Terms of service
      </h1>
      <p className="mt-3 text-sm text-white">Last updated {UPDATED}</p>

      <div className="mt-10 flex flex-col gap-8 text-sm leading-7 text-white sm:text-base">
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium text-white">Using the service</h2>
          <p>
            By using tobythecoder.space you agree to these terms. If you do not agree, do not use the
            service. You must be at least 16 years old and able to enter into a contract to create an
            account.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium text-white">What the agent is, and is not</h2>
          <p>
            Toby the Coder is an AI coding agent. It writes and changes code, runs it in a sandbox and
            reports what passed and what did not. Testing is best effort: it reduces the chance of a
            broken change reaching you, it does not make every line correct, and generated code is your
            responsibility once you ship it. Review anything you did not write yourself.
          </p>
          <p>
            The service does not provide legal, medical, financial or other professional advice, and its
            output is not a substitute for a qualified professional.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium text-white">Free beta and limits</h2>
          <p>
            Toby is in free beta. Free accounts get a daily message limit, currently 10 messages per
            day counted in UTC. Paid plans shown on the pricing page are not on sale yet, no card is
            collected, and no plan is charged today. Sandboxes also have time, CPU, memory, network and
            spend limits. We may change limits to keep the service usable for everyone.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium text-white">Repo mode and pull requests</h2>
          <p>
            Repo mode works on a new branch and opens a pull request. It is designed never to push to
            main or another protected branch, never to force-push, and never to merge a pull request.
            You remain responsible for reviewing every change, checking the test results, and deciding
            whether to merge. Only ask Toby to work on repositories you are allowed to change.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium text-white">Your account</h2>
          <p>
            Your email address and password keep your account secure. Keep the password private,
            because anyone who can use it can use this service as you. The same applies to the Google
            account you sign in with. You are responsible for activity under your account. Tell us
            promptly if you think it has been compromised.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium text-white">Acceptable use</h2>
          <p>Do not use Toby the Coder to:</p>
          <ul className="flex list-disc flex-col gap-2 pl-5 marker:text-[color:var(--brand-gold)]">
            <li>break the law, infringe copyright, or violate someone&apos;s privacy;</li>
            <li>generate harassment, malware, or deliberately deceptive material;</li>
            <li>
              attack, overload or probe the service, bypass its rate limits, or access accounts that are
              not yours;
            </li>
            <li>
              scrape the site or resell the service as your own without written permission;
            </li>
            <li>
              use the sandboxes to mine cryptocurrency, send spam, attack other systems, or reach
              networks outside the allow-list.
            </li>
          </ul>
          <p>
            We may suspend or end access if an account breaks these rules or puts the service or other
            people at risk.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium text-white">Your content</h2>
          <p>
            You keep ownership of what you submit. You give us permission to process it — and to send it
            to the model providers that run the agent — for the purpose of producing your answer. You
            confirm you have the right to submit it. Because model output is generated, similar answers
            may be produced for other people, and we make no claim of exclusivity over it.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium text-white">Changes and availability</h2>
          <p>
            The service is offered as it is, and features may change or be withdrawn. We aim to keep it
            available but do not promise uninterrupted access, and we may take it offline for
            maintenance. We are not liable for losses caused by downtime, lost sessions, or changes to
            a third-party provider we depend on.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium text-white">Limitation of liability</h2>
          <p>
            To the extent the law allows, the service is provided without warranties of any kind, and we
            are not liable for indirect or consequential losses, or for decisions you make based on its
            output. Where liability cannot be excluded, it is limited to the amount you paid us in the
            three months before the claim — which, for a free account, is nothing.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium text-white">Ending your use</h2>
          <p>
            You can stop using the service at any time and ask us to delete your data as described in
            the{" "}
            <a
              className="text-white underline decoration-[color:var(--brand-gold)]/60 underline-offset-4 hover:decoration-[color:var(--brand-gold)]"
              href="/privacy"
            >
              privacy policy
            </a>
            . We may end access if these terms are broken.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium text-white">Governing law and contact</h2>
          <p>
            These terms are governed by the laws applicable where the operator of the service is
            established, without regard to conflict-of-law rules. If any clause is unenforceable, the
            rest stays in force. Questions:{" "}
            <a
              className="text-white underline decoration-[color:var(--brand-gold)]/60 underline-offset-4 hover:decoration-[color:var(--brand-gold)]"
              href={`mailto:${CONTACT_EMAIL}`}
            >
              {CONTACT_EMAIL}
            </a>
            .
          </p>
        </section>
      </div>
    </main>
  );
}

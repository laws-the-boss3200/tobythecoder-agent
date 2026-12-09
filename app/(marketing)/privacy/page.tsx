import type { Metadata } from "next";
import { CONTACT_EMAIL } from "@/app/_components/site-chrome";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What Toby the Coder collects, why, and how to have it removed.",
};

const UPDATED = "December 9, 2026";

export default function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-14 sm:px-8 sm:py-20">
      <p className="section-label text-[11px] font-medium tracking-[0.4em] uppercase">Legal</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
        Privacy policy
      </h1>
      <p className="mt-3 text-sm text-white">Last updated {UPDATED}</p>

      <div className="mt-10 flex flex-col gap-8 text-sm leading-7 text-white sm:text-base">
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium text-white">What this covers</h2>
          <p>
            This policy explains what Toby the Coder (&quot;the service&quot;, &quot;we&quot;) stores when
            you use tobythecoder.space, and what it never does. It applies to the website and the agent
            you talk to through it.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium text-white">What we collect</h2>
          <ul className="flex list-disc flex-col gap-2 pl-5 marker:text-[color:var(--brand-gold)]">
            <li>
              <span className="text-white">Account details.</span> Your email address, and the
              password we store only as a one-way hash. If you choose Google sign-in, Google tells
              us your name, email address and avatar URL. We never see your Google password, and we
              do not ask for anything else.
            </li>
            <li>
              <span className="text-white">Your messages and the agent&apos;s replies.</span> The
              text you send and what the agent answers are processed to produce the response.
            </li>
            <li>
              <span className="text-white">Recent chats, when history is enabled.</span> If chat
              history is switched on for the deployment, the titles and identifiers of your sessions
              are stored so you can return to them. If it is switched off, nothing is saved and the
              history panel stays hidden.
            </li>
            <li>
              <span className="text-white">A session cookie.</span> One signed cookie keeps you
              signed in for up to 30 days. It is required for sign-in to work.
            </li>
            <li>
              <span className="text-white">Technical logs.</span> Server errors are logged with the
              route, the error message and a reference digest so failures can be traced. Message
              contents are not written to those logs.
            </li>
          </ul>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium text-white">What we do with it</h2>
          <p>
            We use this data to run the agent, keep you signed in, show your recent chats, and fix
            failures. That is the whole list. We do not sell your data, we do not build advertising
            profiles, and the site carries no third-party analytics or tracking scripts.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium text-white">Who else sees it</h2>
          <p>
            The service runs on Vercel, which hosts the site. Google handles the sign-in only when
            you choose "Continue with Google". Your
            messages are sent to the AI model providers that run the agent in order to generate a reply.
            Each of those providers processes data under its own terms. We do not share your data with
            anyone else unless the law requires it.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium text-white">How long we keep it</h2>
          <p>
            Session cookies expire after 30 days or when you sign out. Saved chat history stays until
            you ask for it to be removed. Server error logs are kept only as long as needed to diagnose
            the failure.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium text-white">Your choices</h2>
          <p>
            You can sign out at any time from the account menu, which clears your session. To have your
            account, saved chats or any other data deleted, email{" "}
            <a
              className="text-white underline decoration-[color:var(--brand-gold)]/60 underline-offset-4 hover:decoration-[color:var(--brand-gold)]"
              href={`mailto:${CONTACT_EMAIL}`}
            >
              {CONTACT_EMAIL}
            </a>{" "}
            from the address you signed in with, and we will remove it.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium text-white">Security and children</h2>
          <p>
            Traffic is served over HTTPS and the session cookie is signed and HTTP-only. No system is
            perfect, so do not send secrets you would not want processed by a third-party model. The
            service is not directed at anyone under 16 and we do not knowingly collect their data.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium text-white">Changes to this policy</h2>
          <p>
            If this policy changes, the date at the top changes with it. Material changes will be
            announced on this page before they take effect.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium text-white">Contact</h2>
          <p>
            Questions about this policy:{" "}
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

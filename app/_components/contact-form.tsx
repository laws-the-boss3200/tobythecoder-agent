"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isEmailAddress } from "@/lib/auth-errors";
import { CONTACT_LIMITS } from "@/lib/contact";
import { CONTACT_EMAIL } from "@/lib/site";

type Status = "idle" | "sending" | "sent";

export function ContactForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string>();
  const [notified, setNotified] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedMessage = message.trim();
    if (!trimmedName) {
      setError("Enter your name.");
      return;
    }
    if (trimmedName.length > CONTACT_LIMITS.maxName) {
      setError("Name is too long.");
      return;
    }
    if (!isEmailAddress(trimmedEmail)) {
      setError("Enter a valid email address.");
      return;
    }
    if (subject.trim().length > CONTACT_LIMITS.maxSubject) {
      setError("Subject is too long.");
      return;
    }
    if (trimmedMessage.length < 10) {
      setError("Tell us a little more (at least 10 characters).");
      return;
    }
    if (trimmedMessage.length > CONTACT_LIMITS.maxMessage) {
      setError("Message is too long.");
      return;
    }

    setStatus("sending");
    try {
      const response = await fetch("/api/contact", {
        body: JSON.stringify({
          email: trimmedEmail,
          message: trimmedMessage,
          name: trimmedName,
          subject: subject.trim(),
          website,
        }),
        headers: { "content-type": "application/json" },
        method: "POST",
      });
      const body = (await response.json().catch(() => null)) as
        | { error?: string; notified?: boolean; ok?: boolean }
        | null;
      if (!response.ok || !body?.ok) {
        setStatus("idle");
        setError(body?.error ?? "Your message could not be sent. Try again in a minute.");
        return;
      }
      setNotified(body.notified === true);
      setStatus("sent");
    } catch {
      setStatus("idle");
      setError("Could not reach the server. Check your connection and try again.");
    }
  }

  if (status === "sent") {
    return (
      <div
        className="flex flex-col gap-4 rounded-2xl border border-[color:var(--brand-gold)]/40 bg-white/[0.05] p-6"
        role="status"
      >
        <h2 className="text-xl font-medium text-white">Message received</h2>
        <p className="text-sm leading-6 text-white">
          {notified
            ? "Your message is saved and a notification was sent to the founder. We reply by email."
            : "Your message is saved for the founder to read in the contact inbox. Email notification is not set up on this deployment yet, so a reply can take longer."}
        </p>
        <p className="text-sm leading-6 text-white">
          Need to add something? Email{" "}
          <a className="underline underline-offset-4" href={`mailto:${CONTACT_EMAIL}`}>
            {CONTACT_EMAIL}
          </a>
          .
        </p>
        <div>
          <Button
            onClick={() => {
              setMessage("");
              setSubject("");
              setStatus("idle");
            }}
            type="button"
            variant="outline"
          >
            Send another message
          </Button>
        </div>
      </div>
    );
  }

  const sending = status === "sending";

  return (
    <form className="flex flex-col gap-4" noValidate onSubmit={submit}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-white" htmlFor="contact-name">
            Name
          </label>
          <Input
            aria-invalid={error ? true : undefined}
            autoComplete="name"
            id="contact-name"
            maxLength={CONTACT_LIMITS.maxName}
            name="name"
            onChange={(event) => setName(event.target.value)}
            placeholder="Your name"
            required
            value={name}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-white" htmlFor="contact-email">
            Email
          </label>
          <Input
            aria-invalid={error ? true : undefined}
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect="off"
            id="contact-email"
            name="email"
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            required
            type="email"
            value={email}
          />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-medium text-white" htmlFor="contact-subject">
          Subject <span className="font-normal text-white/80">(optional)</span>
        </label>
        <Input
          autoComplete="off"
          id="contact-subject"
          maxLength={CONTACT_LIMITS.maxSubject}
          name="subject"
          onChange={(event) => setSubject(event.target.value)}
          placeholder="What is this about?"
          value={subject}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-medium text-white" htmlFor="contact-message">
          Message
        </label>
        <textarea
          aria-describedby="contact-message-hint"
          aria-invalid={error ? true : undefined}
          className="min-h-36 w-full rounded-lg border border-white/20 bg-white/[0.04] px-3 py-2 text-base text-white placeholder:text-white/50 focus-visible:border-[color:var(--brand-gold)] focus-visible:outline-2 focus-visible:outline-[color:var(--brand-gold)] sm:text-sm"
          id="contact-message"
          maxLength={CONTACT_LIMITS.maxMessage}
          name="message"
          onChange={(event) => setMessage(event.target.value)}
          placeholder="Tell us what you need help with."
          required
          value={message}
        />
        <p className="text-xs text-white/80" id="contact-message-hint">
          {message.trim().length}/{CONTACT_LIMITS.maxMessage} characters. At least 10.
        </p>
      </div>

      {/* Honeypot: hidden from people and assistive tech; bots that fill it are ignored. */}
      <div aria-hidden="true" className="hidden">
        <label htmlFor="contact-website">Website</label>
        <input
          autoComplete="off"
          id="contact-website"
          name="website"
          onChange={(event) => setWebsite(event.target.value)}
          tabIndex={-1}
          type="text"
          value={website}
        />
      </div>

      {error ? (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button className="w-full sm:w-auto" disabled={sending} size="lg" type="submit">
          {sending ? "Sending…" : "Send message"}
        </Button>
        <p className="text-xs leading-5 text-white/85">
          We use your email only to reply. See the{" "}
          <a className="underline underline-offset-2" href="/privacy">
            privacy policy
          </a>
          .
        </p>
      </div>
    </form>
  );
}

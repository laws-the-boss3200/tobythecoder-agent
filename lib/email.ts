/**
 * Transactional email through Resend's REST API. Every value comes from the
 * environment; when RESEND_API_KEY or EMAIL_FROM is missing the feature reports
 * itself as not set up instead of pretending a message went out.
 */
export type EmailConfig = {
  readonly apiKey: string;
  readonly from: string;
};

export type EmailMessage = {
  readonly html: string;
  readonly replyTo?: string;
  readonly subject: string;
  readonly text: string;
  readonly to: string;
};

export type EmailResult =
  | { readonly id?: string; readonly ok: true }
  | {
      readonly code: "EMAIL_NOT_CONFIGURED" | "EMAIL_SEND_FAILED";
      readonly error: string;
      readonly ok: false;
    };

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export const RESEND_EMAILS_URL = "https://api.resend.com/emails";

export function readEmailConfig(env: Record<string, string | undefined> = process.env): EmailConfig | null {
  const apiKey = env.RESEND_API_KEY?.trim();
  const from = env.EMAIL_FROM?.trim();
  if (!apiKey || !from) return null;
  return { apiKey, from };
}

export function isEmailEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return readEmailConfig(env) !== null;
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export async function sendEmail(
  message: EmailMessage,
  options: {
    readonly env?: Record<string, string | undefined>;
    readonly fetchImpl?: FetchLike;
  } = {},
): Promise<EmailResult> {
  const config = readEmailConfig(options.env ?? process.env);
  if (config === null) {
    return {
      code: "EMAIL_NOT_CONFIGURED",
      error: "Email is not set up on this deployment.",
      ok: false,
    };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  let response: Response;
  try {
    response = await fetchImpl(RESEND_EMAILS_URL, {
      body: JSON.stringify({
        from: config.from,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        html: message.html,
        ...(message.replyTo ? { reply_to: message.replyTo } : {}),
      }),
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
      },
      method: "POST",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return { code: "EMAIL_SEND_FAILED", error: "The email service did not answer.", ok: false };
  }

  const body = (await response.json().catch(() => null)) as { id?: unknown } | null;
  if (!response.ok) {
    return {
      code: "EMAIL_SEND_FAILED",
      error: `The email service answered ${response.status}.`,
      ok: false,
    };
  }
  return { id: typeof body?.id === "string" ? body.id : undefined, ok: true };
}

export function passwordResetEmail(input: {
  readonly name?: string | null;
  readonly url: string;
}): { readonly html: string; readonly subject: string; readonly text: string } {
  const greeting = input.name?.trim() ? `Hi ${input.name.trim()},` : "Hi,";
  const safeUrl = escapeHtml(input.url);
  return {
    subject: "Reset your Toby the Coder password",
    text: `${greeting}

Someone asked to reset the password for your Toby the Coder account. This link works once and expires in 1 hour:

${input.url}

If you did not ask for this, ignore this email. Your password has not changed.

— Toby the Coder
https://www.tobythecoder.space`,
    html: `<p>${escapeHtml(greeting)}</p>
<p>Someone asked to reset the password for your Toby the Coder account. This link works once and expires in 1 hour:</p>
<p><a href="${safeUrl}">Reset my password</a></p>
<p>If you did not ask for this, ignore this email. Your password has not changed.</p>
<p>— Toby the Coder<br /><a href="https://www.tobythecoder.space">tobythecoder.space</a></p>`,
  };
}

export async function sendPasswordResetEmail(input: {
  readonly email: string;
  readonly name?: string | null;
  readonly url: string;
}): Promise<EmailResult> {
  const content = passwordResetEmail({ name: input.name, url: input.url });
  return sendEmail({ ...content, to: input.email });
}

export function contactNotificationEmail(input: {
  readonly email: string;
  readonly message: string;
  readonly name: string;
  readonly subject: string | null;
}): { readonly html: string; readonly subject: string; readonly text: string } {
  const subject = input.subject
    ? `Contact form: ${input.subject}`
    : `Contact form: ${input.name}`;
  const lines = [
    `From: ${input.name} <${input.email}>`,
    `Subject: ${input.subject ?? "(none)"}`,
    "",
    input.message,
  ];
  return {
    subject,
    text: lines.join("\n"),
    html: `<p><strong>From:</strong> ${escapeHtml(input.name)} &lt;${escapeHtml(input.email)}&gt;</p>
<p><strong>Subject:</strong> ${escapeHtml(input.subject ?? "(none)")}</p>
<p style="white-space:pre-wrap">${escapeHtml(input.message)}</p>`,
  };
}

/** The inbox that receives contact-form notifications. */
export function contactInbox(
  env: Record<string, string | undefined> = process.env,
): string {
  return env.CONTACT_INBOX_EMAIL?.trim() || "3two.3200@gmail.com";
}

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { contactMessageSchema, contactValidationError } from "@/lib/contact";
import {
  consumeRateLimit,
  isDatabaseEnabled,
  saveContactMessage,
} from "@/lib/db";
import {
  contactInbox,
  contactNotificationEmail,
  isEmailEnabled,
  sendEmail,
} from "@/lib/email";
import { logger } from "@/lib/logger";
import {
  clientIpFromHeaders,
  CONTACT_RATE_LIMIT,
  rateLimitKey,
  retryAfterText,
} from "@/lib/rate-limit";
import { CONTACT_EMAIL } from "@/lib/site";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "cache-control": "no-store" } as const;

/**
 * Receives one contact-form message. The row is stored first, then a best-effort
 * notification email goes to the founder's inbox when Resend is configured.
 */
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers }).catch(() => null);
  const userEmail = session?.user.email ?? null;

  if (!isDatabaseEnabled()) {
    return NextResponse.json(
      {
        code: "CONTACT_NOT_CONFIGURED",
        error: `The contact form is not configured on this deployment. Email us directly at ${CONTACT_EMAIL}.`,
      },
      { headers: NO_STORE, status: 503 },
    );
  }

  const parsed = contactMessageSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { code: "INVALID_INPUT", error: contactValidationError(parsed.error) },
      { headers: NO_STORE, status: 400 },
    );
  }

  const input = parsed.data;
  // Honeypot: a bot filled the hidden field. Answer like a success without storing anything.
  if (input.website && input.website.trim().length > 0) {
    return NextResponse.json({ notified: false, ok: true }, { headers: NO_STORE, status: 201 });
  }

  try {
    const ip = clientIpFromHeaders(request.headers);
    const ipLimit = await consumeRateLimit({
      key: rateLimitKey("contact-ip", ip),
      limit: CONTACT_RATE_LIMIT.ipLimit,
      windowSeconds: CONTACT_RATE_LIMIT.ipWindowSeconds,
    });
    if (!ipLimit.allowed) {
      const wait = retryAfterText(ipLimit.retryAfterSeconds);
      return NextResponse.json(
        { code: "RATE_LIMITED", error: `Too many messages. Try again in ${wait}.` },
        {
          headers: { ...NO_STORE, "retry-after": String(ipLimit.retryAfterSeconds) },
          status: 429,
        },
      );
    }

    const emailLimit = await consumeRateLimit({
      key: rateLimitKey("contact-email", input.email),
      limit: CONTACT_RATE_LIMIT.emailLimit,
      windowSeconds: CONTACT_RATE_LIMIT.emailWindowSeconds,
    });
    if (!emailLimit.allowed) {
      return NextResponse.json(
        {
          code: "RATE_LIMITED",
          error: `That email address has sent several messages today. Try again tomorrow or email ${CONTACT_EMAIL}.`,
        },
        {
          headers: { ...NO_STORE, "retry-after": String(emailLimit.retryAfterSeconds) },
          status: 429,
        },
      );
    }
  } catch (error) {
    logger.error("Unable to check the contact rate limit", {
      error: (error as Error | undefined)?.message,
    });
    return NextResponse.json(
      { error: "The contact form is temporarily unavailable. Try again in a minute." },
      { headers: NO_STORE, status: 503 },
    );
  }

  try {
    await saveContactMessage({
      email: input.email,
      message: input.message,
      name: input.name,
      subject: input.subject,
      userEmail,
    });
  } catch (error) {
    logger.error("Unable to save a contact message", {
      error: (error as Error | undefined)?.message,
    });
    return NextResponse.json(
      { error: "Your message could not be saved. Try again in a minute." },
      { headers: NO_STORE, status: 503 },
    );
  }

  let notified = false;
  if (isEmailEnabled()) {
    try {
      const content = contactNotificationEmail({
        email: input.email,
        message: input.message,
        name: input.name,
        subject: input.subject,
      });
      const result = await sendEmail({
        ...content,
        replyTo: input.email,
        to: contactInbox(),
      });
      notified = result.ok;
      if (!result.ok) {
        logger.error("Contact notification email failed", { code: result.code });
      }
    } catch (error) {
      logger.error("Contact notification email threw", {
        error: (error as Error | undefined)?.message,
      });
    }
  }

  return NextResponse.json({ notified, ok: true }, { headers: NO_STORE, status: 201 });
}

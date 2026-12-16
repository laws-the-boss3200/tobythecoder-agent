import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { FREE_DAILY_MESSAGES } from "@/agent/lib/spend-limits";
import { isDatabaseEnabled, takeDailyChatMessage } from "@/lib/db";
import { logger } from "@/lib/logger";
import { dailyMessageLimitForPlan } from "@/lib/pricing";

/**
 * Counts one real chat send against the account's daily limit and answers
 * whether it may run. The browser calls this once, right before it sends a
 * message, so a retry of a send is never counted twice.
 *
 * Over the cap the answer is 429 with a clear line and no model call happens:
 * the chat shows that line instead of sending.
 */

const NO_STORE = { "cache-control": "no-store" } as const;

function refusal(limit: number): string {
  return `You have used all ${limit.toLocaleString("en-US")} messages for today. The limit resets at midnight UTC.`;
}

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  const email = session?.user.email;
  if (!email) {
    return NextResponse.json({ error: "Sign in to send messages." }, { status: 401 });
  }

  // Without a database the count cannot be kept, so the send is refused rather
  // than allowed through unmetered.
  if (!isDatabaseEnabled()) {
    return NextResponse.json(
      { allowed: false, error: "Message limits are not configured, so messages are paused." },
      { status: 503, headers: NO_STORE },
    );
  }

  // A paid plan's limit is a number on its tier in lib/pricing.ts. Until billing
  // opens every account is free, so no plan is recorded yet.
  const plan: string | undefined = undefined;
  const limit = dailyMessageLimitForPlan(plan) ?? FREE_DAILY_MESSAGES;

  try {
    const quota = await takeDailyChatMessage({ limit, userEmail: email });
    if (!quota.allowed) {
      return NextResponse.json(
        { ...quota, allowed: false, error: refusal(limit) },
        { status: 429, headers: NO_STORE },
      );
    }

    return NextResponse.json({ ...quota, allowed: true }, { headers: NO_STORE });
  } catch (error) {
    logger.error("Unable to count a chat message", {
      error: (error as Error | undefined)?.message,
    });
    return NextResponse.json(
      { allowed: false, error: "Your message limit could not be checked. Try again." },
      { status: 503, headers: NO_STORE },
    );
  }
}

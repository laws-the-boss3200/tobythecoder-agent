import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { FREE_DAILY_MESSAGES } from "@/agent/lib/spend-limits";
import { getDailyChatUsage, isDatabaseEnabled, takeDailyChatMessage } from "@/lib/db";
import { logger } from "@/lib/logger";
import { dailyMessageLimitForPlan } from "@/lib/pricing";

/**
 * Enforces the account's daily message limit and reports the current usage.
 *
 * POST counts one real send; the browser calls it once, right before a message
 * is sent. GET reads the count without changing it, for the usage display.
 * Until billing opens every account is on the free beta tier.
 */

const NO_STORE = { "cache-control": "no-store" } as const;

function refusal(limit: number): string {
  return `You have used all ${limit.toLocaleString("en-US")} messages for today. The limit resets at midnight UTC.`;
}

function nextUtcMidnight(now: Date = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString();
}

async function signedInEmail(request: Request): Promise<string | undefined> {
  const session = await auth.api.getSession({ headers: request.headers });
  return session?.user.email;
}

/** Current plan, limit and usage for the signed-in account. */
export async function GET(request: Request) {
  const email = await signedInEmail(request);
  if (!email) {
    return NextResponse.json({ error: "Sign in to see your usage." }, { status: 401, headers: NO_STORE });
  }
  if (!isDatabaseEnabled()) {
    return NextResponse.json(
      { error: "Usage limits are not configured on this deployment." },
      { status: 503, headers: NO_STORE },
    );
  }

  // Until billing opens every account is free, so no paid plan is recorded yet.
  const plan: string | undefined = undefined;
  const limit = dailyMessageLimitForPlan(plan) ?? FREE_DAILY_MESSAGES;
  try {
    const { used } = await getDailyChatUsage(email);
    return NextResponse.json(
      {
        beta: true,
        limit,
        plan: "Free beta",
        remaining: Math.max(0, limit - used),
        resetsAt: nextUtcMidnight(),
        used,
      },
      { headers: NO_STORE },
    );
  } catch (error) {
    logger.error("Unable to read chat usage", { error: (error as Error | undefined)?.message });
    return NextResponse.json(
      { error: "Your usage could not be loaded. Try again." },
      { status: 503, headers: NO_STORE },
    );
  }
}

export async function POST(request: Request) {
  const email = await signedInEmail(request);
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
    const resetsAt = nextUtcMidnight();
    const remaining = Math.max(0, limit - quota.used);
    if (!quota.allowed) {
      return NextResponse.json(
        {
          ...quota,
          allowed: false,
          beta: true,
          error: refusal(limit),
          plan: "Free beta",
          remaining,
          resetsAt,
        },
        { status: 429, headers: NO_STORE },
      );
    }

    return NextResponse.json(
      {
        ...quota,
        allowed: true,
        beta: true,
        limit,
        plan: "Free beta",
        remaining,
        resetsAt,
        used: quota.used,
      },
      { headers: NO_STORE },
    );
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

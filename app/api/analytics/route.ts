import { NextResponse } from "next/server";
import { consumeRateLimit, isDatabaseEnabled, recordPageView } from "@/lib/db";
import { logger } from "@/lib/logger";
import {
  ANALYTICS_RATE_LIMIT,
  clientIpFromHeaders,
  normalizeAnalyticsPath,
  rateLimitKey,
} from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * First-party page-view counter. It stores only a UTC day, a public path and a
 * count. No IP address, cookie or account id is written to page_views.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { path?: unknown } | null;
  const path = normalizeAnalyticsPath(body?.path);
  if (path === null) {
    return NextResponse.json({ error: "Unknown page." }, { status: 400 });
  }

  if (!isDatabaseEnabled()) {
    return NextResponse.json({ error: "Analytics is not configured." }, { status: 503 });
  }

  try {
    const limit = await consumeRateLimit({
      key: rateLimitKey("analytics-ip", clientIpFromHeaders(request.headers)),
      limit: ANALYTICS_RATE_LIMIT.limit,
      windowSeconds: ANALYTICS_RATE_LIMIT.windowSeconds,
    });
    if (!limit.allowed) {
      return NextResponse.json({ error: "Too many requests." }, { status: 429 });
    }
    await recordPageView(path);
  } catch (error) {
    logger.error("Unable to record a page view", {
      error: (error as Error | undefined)?.message,
    });
    return NextResponse.json({ error: "Analytics is temporarily unavailable." }, { status: 503 });
  }

  return new Response(null, { status: 204 });
}

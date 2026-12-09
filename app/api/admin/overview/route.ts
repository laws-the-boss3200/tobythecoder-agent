import { NextResponse } from "next/server";
import { resolveCaller } from "@/lib/api-auth";
import { isAdminEmail } from "@/lib/admin";
import { isDatabaseEnabled, listBuildTimings, listConnectedRepos } from "@/lib/db";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Founder only. The check is here, on the server: a signed-out caller and any
 * non-admin address get 403, whatever the UI shows.
 */
export async function GET(request: Request) {
  const caller = await resolveCaller(request);
  if (!caller || !isAdminEmail(caller.email)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (!isDatabaseEnabled()) {
    return NextResponse.json({ error: "The admin store is not configured." }, { status: 503 });
  }

  try {
    const [timings, repos] = await Promise.all([
      listBuildTimings({ limit: 50 }),
      listConnectedRepos(100),
    ]);
    return NextResponse.json({ email: caller.email, repos, timings });
  } catch (error) {
    logger.error("Unable to read the admin overview", {
      error: (error as Error | undefined)?.message,
    });
    return NextResponse.json({ error: "Unable to read the admin overview." }, { status: 503 });
  }
}

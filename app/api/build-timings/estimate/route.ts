import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveCaller } from "@/lib/api-auth";
import { classifyTask, estimateFor, median } from "@/lib/build-timing";
import { isDatabaseEnabled, listBuildTimings } from "@/lib/db";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const estimateInput = z.object({ prompt: z.string().trim().min(1).max(2000) }).strict();

/**
 * The estimate the timer shows before a build starts: the median actual time of
 * finished builds of the same type. With no stored history the estimate is null
 * and `reason` says why — no number is made up.
 */
export async function POST(request: Request) {
  const caller = await resolveCaller(request);
  if (!caller) return NextResponse.json({ error: "Sign in to ask for an estimate." }, { status: 401 });

  const parsed = estimateInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "A prompt is required." }, { status: 400 });
  }

  const taskType = classifyTask(parsed.data.prompt);
  if (!isDatabaseEnabled()) {
    return NextResponse.json({
      estimateSeconds: null,
      recentActuals: [],
      reason: "no_database",
      sampleSize: 0,
      taskType,
    });
  }

  try {
    const history = await listBuildTimings({ limit: 100, taskType });
    const estimate = estimateFor(
      taskType,
      history.map((row) => ({ actualSeconds: row.actualSeconds, taskType: row.taskType })),
    );
    return NextResponse.json({
      estimateSeconds: estimate.estimateSeconds,
      recentActuals: history.slice(0, 10).map((row) => row.actualSeconds),
      reason: estimate.estimateSeconds === null ? "no_history" : "history",
      sampleSize: estimate.sampleSize,
      taskType,
      medianActualSeconds: median(history.map((row) => row.actualSeconds)),
    });
  } catch (error) {
    logger.error("Unable to read build history", { error: (error as Error | undefined)?.message });
    return NextResponse.json({
      estimateSeconds: null,
      recentActuals: [],
      reason: "store_unreachable",
      sampleSize: 0,
      taskType,
    });
  }
}

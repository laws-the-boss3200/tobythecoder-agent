import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveCaller } from "@/lib/api-auth";
import { isDatabaseEnabled, listBuildTimings, saveBuildTiming } from "@/lib/db";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const stepSchema = z.object({
  label: z.string().trim().min(1).max(200),
  seconds: z.number().int().min(0).max(86_400).nullable(),
  state: z.string().trim().max(40),
});

const timingSchema = z
  .object({
    actualSeconds: z.number().int().min(0).max(86_400),
    cause: z.string().trim().min(1).max(2000),
    estimateSeconds: z.number().int().min(0).max(86_400).nullable(),
    failedSteps: z.number().int().min(0).max(10_000),
    prompt: z.string().trim().min(1).max(2000),
    stepCount: z.number().int().min(0).max(10_000),
    steps: z.array(stepSchema).max(200),
    taskType: z.enum(["build", "repo"]),
  })
  .strict();

/** The newest finished builds, for the timer's history panel. */
export async function GET(request: Request) {
  const caller = await resolveCaller(request);
  if (!caller) return NextResponse.json({ error: "Sign in to read build timings." }, { status: 401 });
  if (!isDatabaseEnabled()) {
    return NextResponse.json({ error: "Build timing storage is not configured." }, { status: 503 });
  }

  try {
    return NextResponse.json({
      timings: await listBuildTimings({ limit: 20, userEmail: caller.email }),
    });
  } catch (error) {
    logger.error("Unable to read build timings", { error: (error as Error | undefined)?.message });
    return NextResponse.json({ error: "Unable to read build timings." }, { status: 503 });
  }
}

/**
 * Saves a finished build. The difference is computed here from the estimate and
 * the actual time, so a client cannot save a difference the numbers contradict.
 */
export async function POST(request: Request) {
  const caller = await resolveCaller(request);
  if (!caller) return NextResponse.json({ error: "Sign in to save build timings." }, { status: 401 });
  if (!isDatabaseEnabled()) {
    return NextResponse.json({ error: "Build timing storage is not configured." }, { status: 503 });
  }

  const parsed = timingSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "That build timing payload is not valid.",
        issues: parsed.error.issues.slice(0, 5).map((issue) => issue.path.join(".") || "body"),
      },
      { status: 400 },
    );
  }

  const input = parsed.data;
  try {
    const id = await saveBuildTiming({
      actualSeconds: input.actualSeconds,
      cause: input.cause,
      differenceSeconds:
        input.estimateSeconds === null ? undefined : input.actualSeconds - input.estimateSeconds,
      estimateSeconds: input.estimateSeconds ?? undefined,
      failedSteps: input.failedSteps,
      prompt: input.prompt,
      stepCount: input.stepCount,
      steps: input.steps,
      taskType: input.taskType,
      userEmail: caller.email,
    });
    return NextResponse.json({ id, saved: true }, { status: 201 });
  } catch (error) {
    logger.error("Unable to save a build timing", { error: (error as Error | undefined)?.message });
    return NextResponse.json({ error: "The build timing store did not accept that write." }, { status: 503 });
  }
}

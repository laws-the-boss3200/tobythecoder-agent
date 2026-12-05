import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { createReceipt, isDatabaseEnabled } from "@/lib/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const receiptSchema = z
  .object({
    durationSeconds: z.number().int().min(0).max(86_400).optional(),
    events: z
      .array(
        z.object({
          message: z.string().trim().min(1).max(500),
          type: z.string().trim().min(1).max(40),
        }),
      )
      .max(200)
      .default([]),
    failed: z.number().int().min(0).max(100_000),
    mode: z.enum(["build", "repo"]),
    passed: z.number().int().min(0).max(100_000),
    prUrl: z.string().url().max(2048).optional(),
    previewUrl: z.string().url().max(2048).optional(),
    prompt: z.string().trim().min(1).max(4000),
    summary: z.string().trim().min(1).max(2000),
    verified: z.boolean(),
  })
  .strict();

/**
 * Records a finished task and its proof receipt. The caller is the signed-in user;
 * a receipt that claims to be verified with failing tests is rejected outright.
 */
export async function POST(request: Request) {
  if (!isDatabaseEnabled()) {
    return NextResponse.json(
      { error: "Receipts are not switched on for this deployment." },
      { status: 503 },
    );
  }

  const isDevelopment = process.env.NODE_ENV === "development";
  const session = isDevelopment
    ? null
    : await auth.api.getSession({ headers: await headers() });
  const email = session?.user.email;
  if (!isDevelopment && !email) {
    return NextResponse.json({ error: "Sign in to save a receipt." }, { status: 401 });
  }

  const parsed = receiptSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "That receipt payload is not valid.",
        issues: parsed.error.issues.slice(0, 5).map((issue) => issue.path.join(".") || "body"),
      },
      { status: 400 },
    );
  }

  const input = parsed.data;
  // Verified is only truthful when this run's tests passed. No test run, or any
  // failure, must be saved as "Needs Attention" instead.
  if (input.verified && (input.failed > 0 || input.passed === 0)) {
    return NextResponse.json(
      { error: "A verified receipt needs passing tests and no failures." },
      { status: 400 },
    );
  }

  let shareToken: string;
  try {
    ({ shareToken } = await createReceipt({
      ...input,
      events: input.events,
      userEmail: email ?? "dev@localhost",
    }));
  } catch {
    return NextResponse.json(
      { error: "The receipt store did not accept that write. Nothing was saved." },
      { status: 503 },
    );
  }

  return NextResponse.json(
    { token: shareToken, url: `/receipts/${shareToken}` },
    { status: 201 },
  );
}

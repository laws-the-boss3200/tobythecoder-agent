import { NextResponse } from "next/server";
import { checkDatabase, isDatabaseEnabled } from "@/lib/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Status probe: is the database reachable and is the task schema in place? No data leaves here. */
export async function GET() {
  if (!isDatabaseEnabled()) {
    return NextResponse.json(
      { database: "not configured", schema: "missing" },
      { status: 503 },
    );
  }

  const state = await checkDatabase();
  const ready = state.database === "connected" && state.schema === "ready";

  return NextResponse.json(state, { status: ready ? 200 : 503 });
}

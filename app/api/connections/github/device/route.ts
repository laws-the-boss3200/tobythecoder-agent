import { NextResponse } from "next/server";
import { resolveSignedInCaller } from "@/lib/api-auth";
import {
  CONNECT_COOKIE_MAX_AGE_SECONDS,
  CONNECT_TICKET_COOKIE,
  DEVICE_CODE_COOKIE,
  handleGitHubDevicePoll,
} from "@/lib/github-connect";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "cache-control": "no-store" } as const;

/**
 * One poll of a pending device code. The panel calls this on GitHub's interval
 * until it answers "ok": then the access token is already in the same signed
 * ticket cookie the redirect callback sets, and the panel opens the repo picker.
 */
export async function POST(request: Request) {
  const caller = await resolveSignedInCaller(request);
  const answer = await handleGitHubDevicePoll({ caller, request });

  const response = NextResponse.json(answer.body, {
    headers: NO_STORE,
    status: answer.status,
  });

  if (answer.ticket) {
    response.cookies.set(CONNECT_TICKET_COOKIE, answer.ticket, {
      httpOnly: true,
      maxAge: CONNECT_COOKIE_MAX_AGE_SECONDS,
      path: "/",
      sameSite: "lax",
      secure: answer.secure,
    });
  }
  if (answer.clearDevice) {
    response.cookies.delete(DEVICE_CODE_COOKIE);
  }
  return response;
}

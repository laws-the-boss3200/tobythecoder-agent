import type { Instrumentation } from "next";

import { sendServerErrorAlert } from "@/lib/alert";

/**
 * Server error reporting.
 *
 * A React Server Component failure reaches the browser only as a digest (the
 * "error occurred in the Server Components render" message, React error #441).
 * This hook runs where the real error still exists, so it logs one JSON line
 * carrying that same digest next to the actual stack and, when
 * ALERT_WEBHOOK_URL is set, delivers the same report to a webhook so it does
 * not sit unread in the deploy logs.
 */
export const onRequestError: Instrumentation.onRequestError = async (
  error,
  request,
  context,
) => {
  const thrown = error instanceof Error ? error : new Error(String(error));
  const report = {
    digest: (error as { digest?: string } | null)?.digest,
    message: thrown.message,
    method: request.method,
    name: thrown.name,
    path: request.path,
    routePath: context.routePath,
    routeType: context.routeType,
    stack: thrown.stack,
  };

  console.error(JSON.stringify({ ...report, event: "server_error" }));

  await sendServerErrorAlert(report);
};

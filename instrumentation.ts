import type { Instrumentation } from "next";

import { sendServerErrorAlert } from "@/lib/alert";

/**
 * Observability startup.
 *
 * Next calls this once when the server starts, before the app's routes and
 * modules are loaded. With OTEL_EXPORTER_OTLP_ENDPOINT set, the OpenTelemetry
 * SDK starts here and sends this service's traces, logs and metrics over
 * OTLP/HTTP; without it the call returns immediately and nothing changes for
 * local runs and previews.
 *
 * The telemetry module is imported only on the Node runtime: it loads the Node
 * SDK and process signal handlers, which must not be pulled into an edge
 * instrumentation bundle.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") {
    return;
  }

  // Every gateway model call this server makes goes through the output and
  // history caps. eve's own turn calls install it too, from agent/agent.ts.
  const { installGuardedGateway } = await import("@/agent/lib/guarded-gateway");
  installGuardedGateway();

  const { registerTelemetry } = await import("@/lib/telemetry");
  await registerTelemetry();
}

/**
 * Server error reporting.
 *
 * A React Server Component failure reaches the browser only as a digest (the
 * "error occurred in the Server Components render" message, React error #441).
 * This hook runs where the real error still exists, so it logs one JSON line
 * carrying that same digest next to the actual stack and, when
 * ALERT_WEBHOOK_URL is set, delivers the same report to a webhook so it does
 * not sit unread in the deploy logs. With OTLP configured, the same failure
 * also lands in Superlog as a span exception, an error log record and a counter.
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

  if (process.env.NEXT_RUNTIME === "nodejs") {
    // One line, console and OTLP: recordServerError writes it through the logger.
    const { recordServerError } = await import("@/lib/telemetry");
    recordServerError({ ...report, event: "server_error" });
  } else {
    console.error(JSON.stringify({ ...report, event: "server_error" }));
  }

  await sendServerErrorAlert(report);
};

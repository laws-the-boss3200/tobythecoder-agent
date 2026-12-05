/**
 * OpenTelemetry for the server.
 *
 * Traces, metrics and logs leave the process as OTLP/HTTP protobuf. Every
 * exporter setting comes from the standard environment variables —
 * OTEL_EXPORTER_OTLP_ENDPOINT, OTEL_EXPORTER_OTLP_PROTOCOL and
 * OTEL_EXPORTER_OTLP_HEADERS — so no endpoint or API key is ever written into
 * this file, a build, or the browser bundle.
 *
 * Next calls registerTelemetry() once per server instance from
 * instrumentation.ts, which runs before the app's routes are loaded. With no
 * endpoint configured the SDK is never started, so local runs and previews stay
 * silent.
 */

import { diag, DiagLogLevel, metrics, SpanStatusCode, trace } from "@opentelemetry/api";
import type { Counter } from "@opentelemetry/api";
import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";
import { OTLPLogExporter } from "@opentelemetry/exporter-logs-otlp-proto";
import { OTLPMetricExporter } from "@opentelemetry/exporter-metrics-otlp-proto";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-proto";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { BatchLogRecordProcessor } from "@opentelemetry/sdk-logs";
import { PeriodicExportingMetricReader } from "@opentelemetry/sdk-metrics";
import { NodeSDK } from "@opentelemetry/sdk-node";

import { logger, SERVICE_NAME, type LogFields } from "@/lib/logger";

/** On globalThis so a dev-server reload cannot start a second SDK. */
const processState = globalThis as typeof globalThis & { __otelStarted?: boolean };

/**
 * The SDK's own diagnostics would otherwise only be visible to whoever enabled
 * diag; export failures mean data is being lost, so they go to the console.
 */
function watchForExportFailures(): void {
  diag.setLogger(
    {
      debug: () => {},
      error: (...args: unknown[]) => console.error("[otel]", ...args),
      info: () => {},
      verbose: () => {},
      warn: (...args: unknown[]) => console.warn("[otel]", ...args),
    },
    DiagLogLevel.WARN,
  );
}

/** Vercel sets VERCEL_ENV to production, preview or development. */
function deploymentEnvironment(): string {
  return process.env.VERCEL_ENV || process.env.NODE_ENV || "development";
}

function flushOnExit(sdk: NodeSDK): void {
  const shutdown = () => sdk.shutdown().catch(() => undefined);

  // Vercel and most process managers end a server with SIGTERM; flushing here is
  // the difference between the last batch and no last batch at all.
  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.once(signal, () => {
      void shutdown().finally(() => process.exit(0));
    });
  }
  process.once("beforeExit", () => {
    void shutdown();
  });
}

/** Starts the SDK once per process; safe to call from every instrumentation boot. */
export async function registerTelemetry(): Promise<void> {
  if (processState.__otelStarted || !process.env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim()) {
    return;
  }
  processState.__otelStarted = true;

  watchForExportFailures();

  const sdk = new NodeSDK({
    // Exporters are constructed without options on purpose: each one reads
    // OTEL_EXPORTER_OTLP_ENDPOINT, _PROTOCOL and _HEADERS itself.
    traceExporter: new OTLPTraceExporter(),
    logRecordProcessors: [new BatchLogRecordProcessor(new OTLPLogExporter())],
    // A serverless instance can stop before a one-minute interval is up.
    metricReaders: [
      new PeriodicExportingMetricReader({
        exporter: new OTLPMetricExporter(),
        exportIntervalMillis: 15_000,
        exportTimeoutMillis: 5_000,
      }),
    ],
    instrumentations: [
      getNodeAutoInstrumentations({
        // Next's request handling, pg, fetch/undici and DNS are worth tracing;
        // per-file system calls are noise that only costs CPU.
        "@opentelemetry/instrumentation-fs": { enabled: false },
      }),
    ],
    resource: resourceFromAttributes({
      "service.name": SERVICE_NAME,
      "deployment.environment.name": deploymentEnvironment(),
      ...(process.env.VERCEL_GIT_COMMIT_SHA
        ? { "service.version": process.env.VERCEL_GIT_COMMIT_SHA }
        : {}),
    }),
  });

  sdk.start();
  flushOnExit(sdk);

  // One line proving the pipeline is on, carrying the resource it reports as.
  logger.info("telemetry started", {
    "service.name": SERVICE_NAME,
    "deployment.environment.name": deploymentEnvironment(),
  });
}

let errorCounter: Counter | undefined;

/** One counter per process; before startup the no-op meter records nothing. */
function serverErrorCounter(): Counter {
  errorCounter ??= metrics.getMeter(SERVICE_NAME).createCounter("server.errors", {
    description: "Server failures reported by the Next.js instrumentation hook.",
  });
  return errorCounter;
}

/**
 * Records a failed request on every signal from the one place that still has the
 * real error: the logger line (console plus OTel log with trace IDs), the
 * exception on the active span, and a counter.
 */
export function recordServerError(report: LogFields & { message: string; name: string }): void {
  const { message, name, ...fields } = report;
  const span = trace.getActiveSpan();

  span?.recordException({
    message,
    name,
    stack: typeof fields.stack === "string" ? fields.stack : undefined,
  });
  span?.setStatus({ code: SpanStatusCode.ERROR, message });

  logger.error(message, {
    ...fields,
    "exception.type": name,
    "exception.message": message,
  });

  serverErrorCounter().add(1, {
    "exception.type": name,
    ...(typeof fields.routePath === "string" ? { "http.route": fields.routePath } : {}),
  });
}

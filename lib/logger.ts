/**
 * The server logger.
 *
 * Every call writes one JSON line to the console, exactly as the existing log
 * calls did, so deploy logs keep working unchanged. The same record is also
 * emitted through the OpenTelemetry Logs SDK with the active context attached,
 * so the exported record carries the trace ID and span ID of the work that wrote
 * it and Superlog can open the trace from the log.
 *
 * Before the SDK has started, or when no OTLP endpoint is configured, the logs
 * API hands out a no-op logger: the record is dropped and only the console line
 * remains, so logging never depends on telemetry being on.
 */

import { context } from "@opentelemetry/api";
import { logs, SeverityNumber } from "@opentelemetry/api-logs";

/** Default for both the logger name and the resource's service.name. */
export const SERVICE_NAME = process.env.OTEL_SERVICE_NAME?.trim() || "tobythecoder";

/** Attribute values a log line may carry; null and undefined are dropped. */
export type LogFields = Record<string, string | number | boolean | null | undefined>;

type Level = "debug" | "info" | "warn" | "error";

const SEVERITIES: Record<
  Level,
  { readonly number: SeverityNumber; readonly text: string; readonly write: (...data: unknown[]) => void }
> = {
  debug: { number: SeverityNumber.DEBUG, text: "DEBUG", write: console.debug.bind(console) },
  info: { number: SeverityNumber.INFO, text: "INFO", write: console.log.bind(console) },
  warn: { number: SeverityNumber.WARN, text: "WARN", write: console.warn.bind(console) },
  error: { number: SeverityNumber.ERROR, text: "ERROR", write: console.error.bind(console) },
};

function attributesOf(fields: LogFields): Record<string, string | number | boolean> {
  const attributes: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value !== null && value !== undefined) attributes[key] = value;
  }
  return attributes;
}

function write(level: Level, message: string, fields: LogFields): void {
  const severity = SEVERITIES[level];
  const attributes = attributesOf(fields);

  // Console first: a telemetry failure must not swallow the line.
  severity.write(JSON.stringify({ level, message, ...attributes }));

  logs.getLogger(SERVICE_NAME).emit({
    // The active context is where the trace and span IDs come from.
    context: context.active(),
    severityNumber: severity.number,
    severityText: severity.text,
    body: message,
    attributes,
  });
}

export const logger = {
  debug: (message: string, fields: LogFields = {}): void => write("debug", message, fields),
  error: (message: string, fields: LogFields = {}): void => write("error", message, fields),
  info: (message: string, fields: LogFields = {}): void => write("info", message, fields),
  warn: (message: string, fields: LogFields = {}): void => write("warn", message, fields),
};

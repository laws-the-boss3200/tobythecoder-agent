/**
 * Braintrust tracing.
 *
 * eve already emits OpenTelemetry spans for every agent turn (`invoke_agent`,
 * `decision`, `chat`, `execute_tool`, …), so Braintrust is declared as one OTel
 * destination rather than wrapped around a provider client: the spans that
 * already exist are the trace, and this file only decides where they go.
 *
 * `braintrustOtlpConfig()` supplies the Braintrust endpoint and the headers that
 * carry the API key and the parent project. eve wraps the exporter in its own
 * batching processor, so no processor is created here.
 *
 * Without BRAINTRUST_API_KEY this slot is disabled: local runs, previews and
 * builds behave exactly as they did before.
 */
import { braintrustOtlpConfig } from "@braintrust/otel";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-proto";
import { disableInstrumentation } from "eve/instrumentation";
import { otelIntegration } from "eve/instrumentation/otel";

const apiKey = process.env.BRAINTRUST_API_KEY?.trim();

/** The Braintrust project every trace lands in; created on first ingest. */
const projectName = "tobythecoder";

export default apiKey
  ? otelIntegration({
      traceExporter: new OTLPTraceExporter(
        braintrustOtlpConfig({ apiKey, parent: `project_name:${projectName}` }),
      ),
    })
  : disableInstrumentation();

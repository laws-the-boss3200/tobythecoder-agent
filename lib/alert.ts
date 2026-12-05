/**
 * Delivery for server error alerts.
 *
 * Set ALERT_WEBHOOK_URL and every reported server error is POSTed to it: a
 * Slack or Discord incoming webhook, an https://ntfy.sh topic (push to your
 * phone), or any endpoint taking a JSON POST such as Make or Zapier. Unset,
 * nothing is sent and the error still reaches the deploy logs.
 */

import { logger } from "@/lib/logger";

const TIMEOUT_MS = 3_000;
const REPEAT_WINDOW_MS = 10 * 60 * 1_000;
const MAX_STACK_CHARS = 1_500;
const MAX_DISCORD_CHARS = 1_900;

export interface ServerErrorReport {
  digest?: string;
  message: string;
  method: string;
  name: string;
  path: string;
  routePath: string;
  routeType: string;
  stack?: string;
}

/**
 * A page that fails on every request would otherwise send an alert per request.
 * Repeats of the same failure are dropped for a while; a new digest, route or
 * message always gets through.
 */
const recentAlerts = new Map<string, number>();

function isRepeat(key: string): boolean {
  const now = Date.now();
  const last = recentAlerts.get(key);

  if (last !== undefined && now - last < REPEAT_WINDOW_MS) {
    return true;
  }

  if (recentAlerts.size > 100) {
    recentAlerts.clear();
  }

  recentAlerts.set(key, now);
  return false;
}

function format(report: ServerErrorReport): string {
  return [
    `Server error in ${report.routePath} (${report.routeType})`,
    `${report.method} ${report.path}`,
    report.digest ? `digest ${report.digest}` : "no digest",
    "",
    `${report.name}: ${report.message}`,
    report.stack ? `\n${report.stack.slice(0, MAX_STACK_CHARS)}` : "",
  ].join("\n");
}

function encode(url: string, text: string): { body: string; headers: Record<string, string> } {
  const { hostname } = new URL(url);

  if (hostname.endsWith("discord.com") || hostname.endsWith("discordapp.com")) {
    return {
      body: JSON.stringify({ content: text.slice(0, MAX_DISCORD_CHARS) }),
      headers: { "content-type": "application/json" },
    };
  }

  if (hostname.endsWith("ntfy.sh")) {
    return {
      body: text,
      headers: { "content-type": "text/plain", Title: "tobythecoder server error" },
    };
  }

  return { body: JSON.stringify({ text }), headers: { "content-type": "application/json" } };
}

export async function sendServerErrorAlert(report: ServerErrorReport): Promise<void> {
  const url = process.env.ALERT_WEBHOOK_URL;

  if (!url || isRepeat(`${report.digest ?? report.message}:${report.routePath}`)) {
    return;
  }

  try {
    const { body, headers } = encode(url, format(report));
    const response = await fetch(url, {
      body,
      headers,
      method: "POST",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (!response.ok) {
      logger.error("alert_failed", { event: "alert_failed", status: response.status });
    }
  } catch (cause) {
    // Alerting must never turn a handled error into an unhandled one.
    logger.error("alert_failed", {
      event: "alert_failed",
      message: (cause as Error | undefined)?.message,
    });
  }
}

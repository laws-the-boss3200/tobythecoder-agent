/**
 * Pure rate-limit helpers shared by API routes and tests. Durable counting
 * lives in Postgres (consumeRateLimit in lib/db.ts); this module only derives
 * one-way keys from client input and validates analytics paths.
 */
import { createHmac } from "node:crypto";
import { ANALYTICS_PATHS } from "./site.ts";

/** The first public path a request may count, or null when it must not be counted. */
const PUBLIC_PATHS = new Set<string>(ANALYTICS_PATHS);

/** A path that may be stored as one aggregate page-view row, or null. */
export function normalizeAnalyticsPath(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const trimmed = input.trim().slice(0, 200);
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return null;
  const withoutQuery = trimmed.split(/[?#]/, 1)[0] ?? "";
  const path = withoutQuery.length > 1 ? withoutQuery.replace(/\/+$/, "") : withoutQuery;
  return PUBLIC_PATHS.has(path) ? path : null;
}

/** The client address from proxy headers, or a stable fallback label. */
export function clientIpFromHeaders(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded.slice(0, 100);
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 100);
  return "unknown-client";
}

/** One-way key for a rate-limit row. Raw IP addresses and emails are never stored. */
export function hashRateLimitValue(
  value: string,
  secret: string = process.env.BETTER_AUTH_SECRET ?? "toby-local-rate-limit",
): string {
  return createHmac("sha256", secret).update(value.trim().toLowerCase()).digest("hex").slice(0, 32);
}

export function rateLimitKey(scope: string, value: string, secret?: string): string {
  return `${scope}:${hashRateLimitValue(value, secret)}`;
}

/** A short plain-English wait time for a 429 response. */
export function retryAfterText(retryAfterSeconds: number): string {
  const seconds = Math.max(1, Math.trunc(retryAfterSeconds));
  if (seconds < 60) return `${seconds} second${seconds === 1 ? "" : "s"}`;
  const minutes = Math.ceil(seconds / 60);
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
}

export const CONTACT_RATE_LIMIT = {
  /** Per client address: five messages in ten minutes. */
  ipLimit: 5,
  ipWindowSeconds: 10 * 60,
  /** Per sender address: ten messages per day. */
  emailLimit: 10,
  emailWindowSeconds: 24 * 60 * 60,
} as const;

export const ANALYTICS_RATE_LIMIT = {
  limit: 120,
  windowSeconds: 60,
} as const;

export const AUTH_RATE_LIMIT_RULES: Readonly<Record<string, { readonly window: number; readonly max: number }>> = {
  "/request-password-reset": { window: 15 * 60, max: 5 },
  "/reset-password": { window: 15 * 60, max: 10 },
  "/sign-in/email": { window: 60, max: 10 },
  "/sign-up/email": { window: 60, max: 5 },
};

import { developmentAllowedHosts } from "./auth-hosts";
import { createAuth, type AuthRateLimitOptions } from "./auth-config";
import { MIN_PASSWORD_LENGTH, readGoogleCredentials } from "./auth-options";
import { consumeRateLimit, getDatabasePool } from "./db";
import { isEmailEnabled, sendPasswordResetEmail } from "./email";
import { logger } from "./logger";
import { AUTH_RATE_LIMIT_RULES } from "./rate-limit";

const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days
// Custom production domains are not part of VERCEL_URL / VERCEL_PROJECT_PRODUCTION_URL,
// so they have to be trusted explicitly.
const PRODUCTION_ALLOWED_HOSTS = [
  "tobythecoder.space",
  "www.tobythecoder.space",
  "tobythecoder.vercel.app",
];

function getAllowedHosts(): string[] {
  if (process.env.NODE_ENV === "development") {
    // The local agent runtime calls back into these routes from a loopback port it
    // picks at start-up, so any loopback port is trusted here, and only here.
    return [...developmentAllowedHosts(), "localhost:*", "127.0.0.1:*", "[::1]:*"];
  }
  const deploymentHosts = [
    process.env.VERCEL_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
  ].filter((host): host is string => Boolean(host));
  if (deploymentHosts.length === 0) {
    throw new Error("No trusted deployment hosts are configured");
  }
  return Array.from(new Set([...PRODUCTION_ALLOWED_HOSTS, ...deploymentHosts]));
}

function requireEnvironmentVariable(name: string): string {
  const value = process.env[name];
  if (value) return value;
  if (process.env.NODE_ENV === "development") return `development-${name}`;
  throw new Error(`Missing required environment variable: ${name}`);
}

// Email and password need a table to live in. Without DATABASE_URL Better Auth
// falls back to its in-memory adapter: fine for a local run, useless on a host
// that starts more than one process. Say so instead of losing accounts quietly.
const database = process.env.DATABASE_URL ? getDatabasePool() : undefined;
if (!database) {
  console.warn(
    "[auth] DATABASE_URL is not set: accounts are stored in memory and are lost when the process restarts.",
  );
}

const googleCredentials = readGoogleCredentials();
const emailEnabled = isEmailEnabled();

// The forgot-password page reads this to show the mailer form or an honest
// "email is not set up" panel. Reset links already issued still work.
export const isPasswordResetEnabled = emailEnabled;

export const isGoogleAuthEnabled = googleCredentials !== null;

// Durable limits for the auth endpoints when a database is attached. The
// stored keys are hashed by Better Auth; no raw IP address is written.
const authRateLimit: AuthRateLimitOptions | undefined = database
  ? {
      enabled: true,
      max: 60,
      window: 60,
      customRules: { ...AUTH_RATE_LIMIT_RULES },
      customStorage: {
        consume: async (key, rule) => {
          const result = await consumeRateLimit({
            key: `auth:${key}`,
            limit: rule.max,
            windowSeconds: rule.window,
          });
          return {
            allowed: result.allowed,
            retryAfter: result.allowed ? null : result.retryAfterSeconds,
          };
        },
      },
    }
  : undefined;

export const auth = createAuth({
  ...(database ? { database } : {}),
  allowedHosts: getAllowedHosts(),
  ...(googleCredentials ? { google: googleCredentials } : {}),
  ...(authRateLimit ? { rateLimit: authRateLimit } : {}),
  ...(emailEnabled
    ? {
        sendResetPassword: async ({ user, url }) => {
          const result = await sendPasswordResetEmail({
            email: user.email,
            name: user.name,
            url,
          });
          if (!result.ok) {
            logger.error("Password reset email failed", { code: result.code });
            throw new Error("Could not send the password reset email.");
          }
        },
      }
    : {}),
  minPasswordLength: MIN_PASSWORD_LENGTH,
  protocol: process.env.NODE_ENV === "development" ? "auto" : "https",
  secret: requireEnvironmentVariable("BETTER_AUTH_SECRET"),
  sessionMaxAgeSeconds: SESSION_MAX_AGE_SECONDS,
});

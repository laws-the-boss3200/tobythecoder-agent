import { developmentAllowedHosts } from "./auth-hosts";
import { createAuth } from "./auth-config";
import { MIN_PASSWORD_LENGTH, readGoogleCredentials } from "./auth-options";
import { getDatabasePool } from "./db";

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

export const isGoogleAuthEnabled = googleCredentials !== null;

export const auth = createAuth({
  ...(database ? { database } : {}),
  allowedHosts: getAllowedHosts(),
  ...(googleCredentials ? { google: googleCredentials } : {}),
  minPasswordLength: MIN_PASSWORD_LENGTH,
  protocol: process.env.NODE_ENV === "development" ? "auto" : "https",
  secret: requireEnvironmentVariable("BETTER_AUTH_SECRET"),
  sessionMaxAgeSeconds: SESSION_MAX_AGE_SECONDS,
});

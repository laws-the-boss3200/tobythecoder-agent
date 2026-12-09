import { betterAuth } from "better-auth";
import type { Pool } from "pg";

export type GoogleCredentials = {
  readonly clientId: string;
  readonly clientSecret: string;
};

export type AuthSettings = {
  /** Hosts the auth routes answer to. */
  readonly allowedHosts: readonly string[];
  /** Postgres pool for accounts and sessions. Omitted means in-memory only. */
  readonly database?: Pool;
  /** Set only when both Google credentials exist; otherwise the provider is off. */
  readonly google?: GoogleCredentials;
  readonly minPasswordLength: number;
  readonly protocol: "auto" | "https";
  readonly secret: string;
  readonly sessionMaxAgeSeconds: number;
};

/**
 * The Better Auth settings, built from explicit values so a test can assemble
 * the same instance without reading the environment or opening a database.
 */
export function createAuth(settings: AuthSettings) {
  return betterAuth({
    ...(settings.database ? { database: settings.database } : {}),
    baseURL: {
      allowedHosts: [...settings.allowedHosts],
      protocol: settings.protocol,
    },
    secret: settings.secret,
    session: {
      expiresIn: settings.sessionMaxAgeSeconds,
      disableSessionRefresh: false,
      cookieCache: {
        enabled: true,
        maxAge: settings.sessionMaxAgeSeconds,
        refreshCache: true,
        strategy: "jwe",
      },
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: settings.minPasswordLength,
    },
    socialProviders: settings.google ? { google: settings.google } : {},
  });
}

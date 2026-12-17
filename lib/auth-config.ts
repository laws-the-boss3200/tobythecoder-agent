import { betterAuth } from "better-auth";
import type { Pool } from "pg";

export type GoogleCredentials = {
  readonly clientId: string;
  readonly clientSecret: string;
};

export type ResetPasswordMailer = (data: {
  readonly token: string;
  readonly url: string;
  readonly user: { readonly email: string; readonly name: string };
}) => Promise<void>;

export type AuthRateLimitOptions = {
  readonly customRules?: Record<string, { readonly max: number; readonly window: number }>;
  readonly customStorage?: {
    readonly consume: (
      key: string,
      rule: { readonly max: number; readonly window: number },
    ) => Promise<{ readonly allowed: boolean; readonly retryAfter: number | null }>;
  };
  readonly enabled?: boolean;
  readonly max?: number;
  readonly window?: number;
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
  /** Durable rate-limit rules; omitted in unit tests so sign-in stays unlimited. */
  readonly rateLimit?: AuthRateLimitOptions;
  /** Present only when email sending is configured. */
  readonly sendResetPassword?: ResetPasswordMailer;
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
      ...(settings.sendResetPassword
        ? {
            sendResetPassword: settings.sendResetPassword,
            resetPasswordTokenExpiresIn: 60 * 60,
            revokeSessionsOnPasswordReset: true,
          }
        : {}),
    },
    ...(settings.rateLimit ? { rateLimit: { ...settings.rateLimit } } : {}),
    advanced: {
      ipAddress: {
        ipAddressHeaders: ["x-forwarded-for", "x-real-ip"],
      },
    },
    socialProviders: settings.google ? { google: settings.google } : {},
  });
}

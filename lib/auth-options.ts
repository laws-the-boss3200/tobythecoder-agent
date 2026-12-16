/**
 * Settings the sign-in form and the auth config must agree on. This module is
 * pure: the client form imports it, so it may not read the database or a secret.
 */

/** Better Auth enforces this on sign-up, and the form checks it before sending. */
export const MIN_PASSWORD_LENGTH = 8;

export type GoogleCredentials = {
  readonly clientId: string;
  readonly clientSecret: string;
};

/**
 * Google sign-in is optional: it switches on only when both credentials are set,
 * so a deployment never shows a button that cannot complete.
 */
export function readGoogleCredentials(
  env: Record<string, string | undefined> = process.env,
): GoogleCredentials | null {
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

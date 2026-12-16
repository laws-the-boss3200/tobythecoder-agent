/**
 * Who may use the admin routes.
 *
 * 3twobuilder@gmail.com is the founder and the only administrator. The second
 * address was added only because it is verified as belonging to the same GitHub
 * account (laws-the-boss3200): GitHub's email API reports it as verified and
 * non-primary on that account, and its commits carry the same signature. The
 * account's GitHub noreply address is not a mailbox and is not an admin email.
 *
 * A server route must call `isAdminEmail` with the session's own email. Hiding
 * a button is never the check.
 */
export const ADMIN_EMAILS: readonly string[] = [
  "3twobuilder@gmail.com",
  "gregorylawson3two@gmail.com",
];

/** True only for a verified admin address; comparison is case- and space-insensitive. */
export function isAdminEmail(email: string | null | undefined): boolean {
  if (typeof email !== "string") return false;
  const normalized = email.trim().toLowerCase();
  return normalized.length > 0 && ADMIN_EMAILS.includes(normalized);
}

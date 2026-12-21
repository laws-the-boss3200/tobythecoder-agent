import { headers } from "next/headers";
import { auth } from "@/lib/auth";

/**
 * Reads the signed-in session for a Server Component without refreshing it.
 *
 * Server Components cannot set cookies. A refresh here would extend the
 * session row in the database while the browser cookie stays at its old date,
 * so the browser drops the cookie and the person is logged out. Renewal
 * happens in route handlers (with the nextCookies plugin) and from the client
 * when it calls /api/auth/get-session.
 */
export async function getServerSession() {
  return auth.api.getSession({
    headers: await headers(),
    query: { disableRefresh: true },
  });
}

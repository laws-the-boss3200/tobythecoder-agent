import { auth } from "@/lib/auth";

export type Caller = { readonly email: string } | undefined;

/**
 * Resolves the signed-in caller from the request's own cookies. Development runs
 * without Better Auth, so a local task is attributed to the developer.
 */
export async function resolveCaller(request: Request): Promise<Caller> {
  if (process.env.NODE_ENV === "development") return { email: "dev@localhost" };

  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return undefined;
  return { email: session.user.email };
}

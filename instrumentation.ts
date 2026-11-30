import type { Instrumentation } from "next";

/**
 * Server error reporting, with no account and no SDK.
 *
 * A React Server Component failure reaches the browser only as a digest (the
 * "error occurred in the Server Components render" message, React error #441).
 * This hook runs where the real error still exists, so it prints one JSON line
 * carrying that same digest next to the actual stack. A digest from a user
 * report then leads back to the throw site instead of to a dead end.
 *
 * To also ship errors to a provider, add its SDK call at the end of this
 * function; the line above already has the digest and stack it needs.
 */
export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  const thrown = error instanceof Error ? error : new Error(String(error));
  const digest = (error as { digest?: string } | null)?.digest;

  console.error(
    JSON.stringify({
      digest,
      event: "server_error",
      message: thrown.message,
      method: request.method,
      name: thrown.name,
      path: request.path,
      routePath: context.routePath,
      routeType: context.routeType,
      stack: thrown.stack,
    }),
  );
};

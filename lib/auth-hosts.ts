/**
 * Development host allowlist. A tunnel or preview proxy reaches the dev server
 * at its own address, and that address arrives as the request host, so the page
 * would otherwise fail its base-URL check with a 500. Every entry names one
 * exact address and port: no private range is trusted wholesale. Set
 * DEV_ALLOWED_HOSTS to the proxy's own address:port (comma-separated) to allow
 * it.
 */
const DEV_LOOPBACK_HOSTS = [
  'localhost:3000',
  'localhost:3001',
  '127.0.0.1:3000',
  '127.0.0.1:3001',
];

export function developmentAllowedHosts(
  extraHosts: string | undefined = process.env.DEV_ALLOWED_HOSTS,
): string[] {
  const extras = (extraHosts ?? '')
    .split(',')
    .map((host) => host.trim())
    .filter(Boolean);
  return [...DEV_LOOPBACK_HOSTS, ...extras];
}

/**
 * Exact host:port comparison, the same check Better Auth makes for an entry
 * without a wildcard. Used to test the dev list without booting auth.
 */
export function isDevelopmentHostAllowed(host: string, extraHosts?: string): boolean {
  const wanted = host.trim().toLowerCase();
  return developmentAllowedHosts(extraHosts).some(
    (allowed) => allowed.toLowerCase() === wanted,
  );
}

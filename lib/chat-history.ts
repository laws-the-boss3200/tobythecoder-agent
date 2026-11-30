/**
 * Chat history is an optional feature: it needs DATABASE_URL. Without one the
 * feature stays dormant — the API answers with an empty list and the UI hides
 * the panel — rather than failing with a 503 on a database-less deployment.
 */
export function isChatHistoryEnabled(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

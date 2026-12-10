/**
 * App wiring for the connections store: the shared Postgres pool and the log
 * line. The logic itself lives in lib/connections-store.ts, which imports
 * nothing app-specific so the tests can drive it against a real database.
 */
import { getDatabasePool } from "./db";
import {
  createConnectionsStore,
  type ConnectionProvider,
  type ConnectionRecord,
  type NewConnection,
} from "./connections-store";
import { logger } from "./logger";

export {
  ConnectionsTableMissingError,
  isConnectionsDatabaseConfigured,
  isMissingTableError,
} from "./connections-store";
export type { ConnectionProvider, ConnectionRecord, NewConnection } from "./connections-store";

const store = createConnectionsStore(() => getDatabasePool());

/** Every connection this person made, newest first. */
export async function listConnections(userEmail: string): Promise<ConnectionRecord[]> {
  return store.listConnections(userEmail);
}

/** Stores one connection, replacing this person's older row for the provider. */
export async function saveConnection(input: NewConnection): Promise<ConnectionRecord> {
  return store.saveConnection(input);
}

/** Removes this person's connection for one provider. False when there was none. */
export async function removeConnection(
  userEmail: string,
  provider: ConnectionProvider,
): Promise<boolean> {
  const removed = await store.removeConnection(userEmail, provider);
  if (removed) logger.info("Connection removed", { provider, userEmail });
  return removed;
}

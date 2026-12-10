/**
 * The connections store, built around one injectable pool so a test can drive
 * it with a real Postgres and the app can wire it to the shared pool.
 *
 * The table lives in db/migrations/006_connections.sql and 007 adds the nullable
 * repo and the label column. Neither is created at runtime: a deployment may be
 * running before the migrations are applied, so a missing table or column is a
 * "not set up yet" state the caller reports, not a crash.
 *
 * This module imports no other app module, so `node --test` can load it on its
 * own. Only the pool's type comes from `pg`, and that import is erased.
 */
import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";

export type ConnectionsPool = Pick<Pool, "connect" | "query">;

export type ConnectionProvider = "github" | "google";

export type ConnectionRecord = {
  readonly createdAt: string;
  /** The address or account the page shows, when the connection has one. */
  readonly label: string | null;
  readonly id: string;
  readonly provider: ConnectionProvider;
  readonly providerAccount: string | null;
  /** Null for a connection that is not about a repository, such as Google. */
  readonly repoFullName: string | null;
  readonly userEmail: string;
};

export type NewConnection = {
  readonly label?: string | null;
  readonly provider: ConnectionProvider;
  readonly providerAccount: string | null;
  readonly repoFullName: string | null;
  readonly userEmail: string;
};

/** Raised when the connections table, or a column this app needs, is missing. */
export class ConnectionsNotSetUpError extends Error {
  readonly code = "CONNECTIONS_TABLE_MISSING";

  constructor() {
    super(
      "The connections table or one of its columns is missing. Apply db/migrations/006_connections.sql and db/migrations/007_connections_accounts.sql.",
    );
    this.name = "ConnectionsNotSetUpError";
  }
}

/** Postgres answers 42P01 for a missing table, 42703 for a missing column. */
export function isMissingTableError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const candidate = error as { code?: unknown; message?: unknown };
  if (candidate.code === "42P01" || candidate.code === "42703") return true;
  return (
    typeof candidate.message === "string" &&
    (/relation "?connections"? does not exist/i.test(candidate.message) ||
      /column .* does not exist/i.test(candidate.message))
  );
}

/** The store needs a direct Postgres URL; without one it stays off. */
export function isConnectionsDatabaseConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return Boolean(env.DATABASE_URL?.trim());
}

const COLUMNS =
  "id, user_email, provider, provider_account, repo_full_name, label, created_at";

type Row = {
  created_at: Date;
  id: string;
  label: string | null;
  provider: string;
  provider_account: string | null;
  repo_full_name: string | null;
  user_email: string;
};

function toConnection(row: Row): ConnectionRecord {
  return {
    createdAt: row.created_at.toISOString(),
    label: row.label,
    id: row.id,
    // GitHub and Google are the only providers this store writes today.
    provider: row.provider as ConnectionProvider,
    providerAccount: row.provider_account,
    repoFullName: row.repo_full_name,
    userEmail: row.user_email,
  };
}

function asMissingTable(error: unknown): never {
  if (isMissingTableError(error)) throw new ConnectionsNotSetUpError();
  throw error;
}

export function createConnectionsStore(pool: () => ConnectionsPool) {
  /** Every connection this person made, newest first. */
  async function listConnections(userEmail: string): Promise<ConnectionRecord[]> {
    let rows: Row[];
    try {
      const result = await pool().query(
        `select ${COLUMNS}
           from connections
          where user_email = $1
          order by created_at desc, id desc`,
        [userEmail],
      );
      rows = result.rows as Row[];
    } catch (error) {
      asMissingTable(error);
    }
    return rows.map(toConnection);
  }

  /**
   * Stores one connection. Today a person may hold one connection per provider,
   * so the older row for the same person and provider is replaced in the same
   * step: one GitHub repo, one Google account.
   */
  async function saveConnection(input: NewConnection): Promise<ConnectionRecord> {
    const id = `conn_${randomUUID().replaceAll("-", "")}`;
    let client: PoolClient;
    try {
      client = await pool().connect();
    } catch (error) {
      asMissingTable(error);
    }

    try {
      await client.query("begin");
      await client.query("delete from connections where user_email = $1 and provider = $2", [
        input.userEmail,
        input.provider,
      ]);
      const result = await client.query(
        `insert into connections (id, user_email, provider, provider_account, repo_full_name, label)
         values ($1, $2, $3, $4, $5, $6)
         returning ${COLUMNS}`,
        [
          id,
          input.userEmail,
          input.provider,
          input.providerAccount,
          input.repoFullName,
          input.label ?? null,
        ],
      );
      await client.query("commit");
      return toConnection((result.rows as Row[])[0]!);
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      asMissingTable(error);
    } finally {
      client.release();
    }
  }

  /** Removes this person's connection for one provider. False when there was none. */
  async function removeConnection(
    userEmail: string,
    provider: ConnectionProvider,
  ): Promise<boolean> {
    try {
      const result = await pool().query(
        "delete from connections where user_email = $1 and provider = $2",
        [userEmail, provider],
      );
      return (result.rowCount ?? 0) > 0;
    } catch (error) {
      asMissingTable(error);
    }
  }

  return { listConnections, removeConnection, saveConnection };
}

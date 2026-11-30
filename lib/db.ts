import { Pool } from "pg";

/**
 * Server-only Postgres access for the optional chat session history. Never
 * import this from a `"use client"` module: it reads DATABASE_URL, which must
 * stay on the server.
 */

export type ChatSessionRecord = {
  readonly createdAt: string;
  readonly id: string;
  readonly title: string;
};

const globalForDb = globalThis as typeof globalThis & {
  knowledgeForgePool?: Pool;
};

function getPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured");
  }

  globalForDb.knowledgeForgePool ??= new Pool({ connectionString, max: 5 });
  return globalForDb.knowledgeForgePool;
}

/** Records a started chat session. Returns false when the row already exists. */
export async function saveChatSession(input: {
  readonly id: string;
  readonly title: string;
  readonly userEmail: string | null;
}): Promise<boolean> {
  const { rowCount } = await getPool().query(
    `insert into chat_sessions (id, title, user_email)
     values ($1, $2, $3)
     on conflict (id) do nothing`,
    [input.id, input.title, input.userEmail],
  );

  return (rowCount ?? 0) > 0;
}

/** Loads the newest chat sessions for one caller, or for anonymous dev use. */
export async function listChatSessions(
  userEmail: string | null,
  limit = 20,
): Promise<ChatSessionRecord[]> {
  const { rows } = await getPool().query<{
    created_at: Date;
    id: string;
    title: string;
  }>(
    `select id, title, created_at
       from chat_sessions
      where ($1::text is null and user_email is null)
         or user_email = $1
      order by created_at desc
      limit $2`,
    [userEmail, limit],
  );

  return rows.map((row) => ({
    createdAt: row.created_at.toISOString(),
    id: row.id,
    title: row.title,
  }));
}

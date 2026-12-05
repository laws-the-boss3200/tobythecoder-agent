import { randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { SCHEMA_SQL, SCHEMA_TABLES } from "../db/schema";
import { SUPABASE_CA_CERTS } from "../db/supabase-ca";
import * as httpDatabase from "./db-http";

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

const LOCAL_HOSTS = new Set(["0.0.0.0", "127.0.0.1", "::1", "localhost"]);

function isSupabaseHost(hostname: string): boolean {
  return (
    hostname.endsWith(".supabase.co") ||
    hostname.endsWith(".supabase.com") ||
    hostname.endsWith(".pooler.supabase.com")
  );
}

/**
 * How to reach the database in DATABASE_URL. Certificates are always verified:
 * Supabase signs its database and pooler certificates with its own root CAs, so
 * those are pinned from db/supabase-ca.ts, and every other host is verified
 * against the system trust store. A database on this machine stays plaintext.
 */
function connectionOptions(connectionString: string): {
  connectionString: string;
  ssl?: { ca?: string[]; rejectUnauthorized: boolean };
} {
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    return { connectionString };
  }

  if (LOCAL_HOSTS.has(url.hostname)) return { connectionString };

  if (isSupabaseHost(url.hostname)) {
    // pg lets a URL's sslmode replace the ssl option entirely, and sslmode=require
    // would then verify against a trust store that lacks Supabase's CA.
    url.searchParams.delete("sslmode");
    return {
      connectionString: url.toString(),
      ssl: { ca: [...SUPABASE_CA_CERTS], rejectUnauthorized: true },
    };
  }

  // Anywhere else, keep verification on unless the URL already says how to do TLS.
  const setsOwnTls = ["sslmode", "sslrootcert", "sslcert", "sslkey"].some((name) =>
    url.searchParams.has(name),
  );
  return setsOwnTls
    ? { connectionString }
    : { connectionString, ssl: { rejectUnauthorized: true } };
}

function getPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured");
  }

  if (!/^postgres(ql)?:\/\//.test(connectionString)) {
    throw Object.assign(
      new Error("DATABASE_URL must be a postgres:// or postgresql:// connection string"),
      { code: "INVALID_DATABASE_URL" },
    );
  }

  globalForDb.knowledgeForgePool ??= new Pool({
    ...connectionOptions(connectionString),
    connectionTimeoutMillis: 10_000,
    max: 5,
  });
  return globalForDb.knowledgeForgePool;
}

/** Records a started chat session. Returns false when the row already exists. */
export type ReceiptEvent = {
  readonly message: string;
  readonly sequence: number;
  readonly type: string;
};

export type Receipt = {
  readonly durationSeconds: number | null;
  readonly events: ReceiptEvent[];
  readonly failed: number;
  readonly finishedAt: string | null;
  readonly mode: "build" | "repo";
  readonly passed: number;
  readonly prUrl: string | null;
  readonly previewUrl: string | null;
  readonly prompt: string;
  readonly retryCount: number;
  readonly shareToken: string;
  readonly summary: string;
  readonly taskId: string;
  readonly verified: boolean;
};

export type NewReceipt = {
  readonly durationSeconds?: number;
  readonly events: readonly { readonly message: string; readonly type: string }[];
  readonly failed: number;
  readonly mode: "build" | "repo";
  readonly passed: number;
  readonly prUrl?: string;
  readonly previewUrl?: string;
  readonly prompt: string;
  readonly summary: string;
  readonly userEmail: string;
  readonly verified: boolean;
};

/**
 * Receipts and task history need a database; without one the feature stays off.
 * Workers reach it over HTTPS (lib/db-http.ts), Node runtimes over `pg`.
 */
export function isDatabaseEnabled(): boolean {
  return Boolean(process.env.DATABASE_URL) || httpDatabase.prefersHttpDatabase();
}

// The schema is imported, not repeated: db/schema.ts is the one definition, and
// db/migrations/002_coder_tasks.sql is generated from it. It is applied on first use
// so a deploy can succeed before anyone has run a migration, and skipped once the
// tables exist. Names are unqualified so the tables live in whatever schema the
// connection's search_path selects.
const READY_SQL = `select (${SCHEMA_TABLES.map(
  (table) => `to_regclass('${table}') is not null`,
).join(" and ")}) as ready`;

let schemaReady: Promise<void> | undefined;

/** Applies the task schema once per process, and only when the tables are missing. */
export function ensureSchema(): Promise<void> {
  if (httpDatabase.prefersHttpDatabase()) return httpDatabase.ensureSchema();

  schemaReady ??= (async () => {
    const pool = getPool();
    const { rows } = await pool.query<{ ready: boolean }>(READY_SQL);
    if (rows[0]?.ready === true) return;
    await pool.query(SCHEMA_SQL);
  })().catch((cause: unknown) => {
    // A failed attempt must not poison the process: the next request tries again.
    schemaReady = undefined;
    throw cause;
  });

  return schemaReady;
}

/** Creates a finished task, its ordered events, its test run and its receipt in one transaction. */
export async function createReceipt(
  input: NewReceipt,
): Promise<{ readonly shareToken: string; readonly taskId: string }> {
  if (httpDatabase.prefersHttpDatabase()) return httpDatabase.createReceipt(input);

  await ensureSchema();
  // Verified means the tests in this run passed. No test run, or any failure, is
  // "Needs Attention" — a receipt may never claim more than the run proved.
  if (input.verified && (input.failed > 0 || input.passed === 0)) {
    throw new Error("A verified receipt needs passing tests and no failures");
  }

  const taskId = `task_${randomUUID().replaceAll("-", "")}`;
  const runId = `run_${randomUUID().replaceAll("-", "")}`;
  // 32 random bytes: long enough that a link cannot be guessed.
  const shareToken = randomBytes(24).toString("base64url");
  const client = await getPool().connect();

  try {
    await client.query("begin");
    // The agent's own clock is not available here; the receipt keeps a finished task,
    // so started_at is derived back from the measured duration.
    await client.query(
      `insert into tasks (id, user_email, mode, prompt, status, summary, preview_url, pr_url,
                          finished_at, started_at, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, now(),
               now() - ($9::int * interval '1 second'), now())`,
      [
        taskId,
        input.userEmail,
        input.mode,
        input.prompt,
        input.verified ? "verified" : "needs_attention",
        input.summary,
        input.previewUrl ?? null,
        input.prUrl ?? null,
        input.durationSeconds ?? 0,
      ],
    );

    let sequence = 0;
    for (const event of input.events) {
      sequence += 1;
      await client.query(
        "insert into task_events (task_id, sequence, type, message) values ($1, $2, $3, $4)",
        [taskId, sequence, event.type, event.message],
      );
    }

    await client.query(
      "insert into test_runs (id, task_id, loop, passed, failed) values ($1, $2, 1, $3, $4)",
      [runId, taskId, input.passed, input.failed],
    );
    await client.query(
      `insert into receipts (task_id, share_token, verified, summary, duration_seconds)
       values ($1, $2, $3, $4, $5)`,
      [taskId, shareToken, input.verified, input.summary, input.durationSeconds ?? null],
    );
    await client.query("commit");
  } catch (cause) {
    await client.query("rollback").catch(() => undefined);
    throw cause;
  } finally {
    client.release();
  }

  return { shareToken, taskId };
}

/** Reads one shared receipt by its token. Anything else about the task stays private. */
export async function getReceiptByToken(token: string): Promise<Receipt | null> {
  if (httpDatabase.prefersHttpDatabase()) return httpDatabase.getReceiptByToken(token);

  await ensureSchema();
  const { rows } = await getPool().query<{
    duration_seconds: number | null;
    failed: number;
    finished_at: Date | null;
    mode: "build" | "repo";
    passed: number;
    pr_url: string | null;
    preview_url: string | null;
    prompt: string;
    retry_count: number;
    share_token: string;
    summary: string;
    task_id: string;
    verified: boolean;
  }>(
    `select t.id as task_id, t.mode, t.prompt, t.preview_url, t.pr_url, t.retry_count,
            t.finished_at, r.share_token, r.verified, r.summary, r.duration_seconds,
            coalesce(sum(tr.passed), 0)::int as passed,
            coalesce(sum(tr.failed), 0)::int as failed
       from receipts r
       join tasks t on t.id = r.task_id
       left join test_runs tr on tr.task_id = t.id
      where r.share_token = $1
      group by t.id, r.share_token, r.verified, r.summary, r.duration_seconds`,
    [token],
  );

  const row = rows[0];
  if (row === undefined) return null;

  const events = await getPool().query<{ message: string; sequence: number; type: string }>(
    `select sequence, type, message from task_events where task_id = $1 order by sequence asc`,
    [row.task_id],
  );

  return {
    durationSeconds: row.duration_seconds,
    events: events.rows,
    failed: row.failed,
    finishedAt: row.finished_at?.toISOString() ?? null,
    mode: row.mode,
    passed: row.passed,
    prUrl: row.pr_url,
    previewUrl: row.preview_url,
    prompt: row.prompt,
    retryCount: row.retry_count,
    shareToken: row.share_token,
    summary: row.summary,
    taskId: row.task_id,
    verified: row.verified,
  };
}

/** Health probe for the status page: can the server reach the database, and is the schema there? */
export async function checkDatabase(): Promise<{
  readonly database: "connected" | "unreachable";
  readonly detail?: string;
  readonly error?: string;
  readonly schema: "missing" | "ready";
}> {
  if (httpDatabase.prefersHttpDatabase()) return httpDatabase.checkDatabase();

  if (!isDatabaseEnabled()) {
    return { database: "unreachable", error: "DATABASE_URL is not set", schema: "missing" };
  }

  try {
    await ensureSchema();
    return { database: "connected", schema: "ready" };
  } catch (cause) {
    const error = cause as { code?: string; name?: string; message?: string } | undefined;
    // The message can name the host but never the password: strip any connection string.
    const detail = (error?.message ?? "")
      .split("\n")[0]
      .replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted-url]")
      .replace(/password=\S+/gi, "password=[redacted]")
      .slice(0, 160);
    return {
      database: "unreachable",
      detail: detail || undefined,
      error: error?.code ?? error?.name ?? "unknown_error",
      schema: "missing",
    };
  }
}

export async function saveChatSession(input: {
  readonly id: string;
  readonly title: string;
  readonly userEmail: string | null;
}): Promise<boolean> {
  if (httpDatabase.prefersHttpDatabase()) return httpDatabase.saveChatSession(input);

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
  if (httpDatabase.prefersHttpDatabase()) return httpDatabase.listChatSessions(userEmail, limit);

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

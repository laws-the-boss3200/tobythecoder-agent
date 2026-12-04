import { randomBytes, randomUUID } from "node:crypto";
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

function sslOptions(connectionString: string): { ssl?: { rejectUnauthorized: boolean } } {
  try {
    const { hostname } = new URL(connectionString);
    const isSupabase =
      hostname.endsWith(".supabase.co") ||
      hostname.endsWith(".supabase.com") ||
      hostname.endsWith("pooler.supabase.com");
    // Supabase refuses plaintext connections; ask for TLS when the URL does not.
    return isSupabase && !connectionString.includes("sslmode=")
      ? { ssl: { rejectUnauthorized: false } }
      : {};
  } catch {
    return {};
  }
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
    connectionString,
    connectionTimeoutMillis: 10_000,
    max: 5,
    ...sslOptions(connectionString),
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

/** Receipts and task history need DATABASE_URL; without it the feature stays off. */
export function isDatabaseEnabled(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

// The task schema, in the same shape as db/migrations/002_coder_tasks.sql. It is
// applied on first use so a deploy can succeed before anyone has run a migration,
// and it is skipped once the tables exist.
const SCHEMA_SQL = `
create table if not exists tasks (
  id text primary key,
  session_id text,
  user_email text not null,
  mode text not null check (mode in ('build', 'repo')),
  prompt text not null,
  status text not null default 'running'
    check (status in ('running', 'verified', 'needs_attention', 'cancelled')),
  summary text,
  preview_url text,
  pr_url text,
  branch text,
  retry_count integer not null default 0,
  cost_cents integer not null default 0,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tasks_user_created_idx on tasks (user_email, created_at desc);
create table if not exists task_events (
  task_id text not null references tasks (id) on delete cascade,
  sequence integer not null,
  type text not null,
  message text not null,
  payload jsonb,
  created_at timestamptz not null default now(),
  primary key (task_id, sequence)
);
create table if not exists test_runs (
  id text primary key,
  task_id text not null references tasks (id) on delete cascade,
  loop integer not null check (loop between 1 and 8),
  passed integer not null default 0 check (passed >= 0),
  failed integer not null default 0 check (failed >= 0),
  error_summary text,
  created_at timestamptz not null default now()
);
create index if not exists test_runs_task_loop_idx on test_runs (task_id, loop);
create table if not exists receipts (
  task_id text primary key references tasks (id) on delete cascade,
  share_token text not null unique,
  verified boolean not null,
  summary text not null,
  screenshots jsonb not null default '[]'::jsonb,
  duration_seconds integer,
  created_at timestamptz not null default now()
);
alter table tasks enable row level security;
alter table task_events enable row level security;
alter table test_runs enable row level security;
alter table receipts enable row level security;
`;

let schemaReady: Promise<void> | undefined;

/** Applies the task schema once per process, and only when the tables are missing. */
export function ensureSchema(): Promise<void> {
  schemaReady ??= (async () => {
    const pool = getPool();
    const { rows } = await pool.query<{ ready: boolean }>(
      `select (to_regclass('public.tasks') is not null
           and to_regclass('public.task_events') is not null
           and to_regclass('public.test_runs') is not null
           and to_regclass('public.receipts') is not null) as ready`,
    );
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
  await ensureSchema();
  if (input.verified && input.failed > 0) {
    throw new Error("A verified receipt cannot have failing tests");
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

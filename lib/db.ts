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

function getPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured");
  }

  globalForDb.knowledgeForgePool ??= new Pool({ connectionString, max: 5 });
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

/** Creates a finished task, its ordered events, its test run and its receipt in one transaction. */
export async function createReceipt(
  input: NewReceipt,
): Promise<{ readonly shareToken: string; readonly taskId: string }> {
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
  readonly schema: "missing" | "ready";
}> {
  try {
    const { rows } = await getPool().query<{ has_receipts: boolean; has_tasks: boolean }>(
      `select to_regclass('public.tasks') is not null as has_tasks,
              to_regclass('public.receipts') is not null as has_receipts`,
    );
    const row = rows[0];
    const ready = row?.has_tasks === true && row.has_receipts === true;
    return { database: "connected", schema: ready ? "ready" : "missing" };
  } catch {
    return { database: "unreachable", schema: "missing" };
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

import { randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
// Explicit `.ts` extensions keep these modules loadable by `node --test`, which
// resolves ESM itself; the app builds them the same way.
import { CHAT_ATTACHMENTS_SQL } from "../db/chat-attachments-schema.ts";
import { CHAT_DAILY_USAGE_SQL } from "../db/chat-daily-schema.ts";
import { CHAT_MESSAGES_SQL } from "../db/chat-messages-schema.ts";
import { ENGAGEMENT_SQL } from "../db/engagement-schema.ts";
import type { ChatAttachmentView } from "./chat-attachment.ts";
import { SCHEMA_SQL, SCHEMA_TABLES } from "../db/schema.ts";
import { WORKSPACE_FILES_SQL } from "../db/workspace-files-schema.ts";
import { SUPABASE_CA_CERTS } from "../db/supabase-ca.ts";
import * as httpDatabase from "./db-http.ts";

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

/**
 * The shared Postgres pool, for better-auth. Throws when DATABASE_URL is unset,
 * so each caller decides what a missing database means for it.
 */
export function getDatabasePool(): Pool {
  return getPool();
}

export type ChatMessageRecord = {
  readonly content: string;
  readonly createdAt: string;
  readonly id: string;
  readonly role: "user" | "assistant";
  readonly sessionId: string | null;
};

let chatMessagesReady: Promise<void> | undefined;

// Asked first so an existing table costs one cheap question. Every statement in
// CHAT_MESSAGES_SQL needs the table owner, and a deploy may have made the table
// as a different role, so the app must not run them when there is nothing to make.
const CHAT_MESSAGES_EXISTS_SQL = `select (to_regclass('chat_messages') is not null) as ready`;

/** Creates the message table once per process, on first use, when it is missing. */
function ensureChatMessagesSchema(): Promise<void> {
  chatMessagesReady ??= (async () => {
    const pool = getPool();
    const { rows } = await pool.query<{ ready: boolean }>(CHAT_MESSAGES_EXISTS_SQL);
    if (rows[0]?.ready === true) return;
    await pool.query(CHAT_MESSAGES_SQL);
  })().catch((cause: unknown) => {
    // A failed attempt must not poison the process: the next attempt tries again.
    chatMessagesReady = undefined;
    throw cause;
  });

  return chatMessagesReady;
}

/** Saves one message for one user. Returns the row id. */
export async function saveChatMessage(input: {
  readonly content: string;
  readonly role: "user" | "assistant";
  readonly sessionId: string | null;
  readonly userEmail: string;
}): Promise<string> {
  requireDirectDatabase();
  await ensureChatMessagesSchema();

  // Reopening a saved conversation delivers its replies again. The same reply in
  // the same session is one row, however many times the page reads it.
  if (input.role === "assistant" && input.sessionId !== null) {
    const existing = await getPool().query<{ id: string }>(
      `select id from chat_messages
        where session_id = $1 and role = 'assistant' and content = $2
        limit 1`,
      [input.sessionId, input.content],
    );
    if (existing.rows[0] !== undefined) return existing.rows[0].id;
  }

  const id = `msg_${randomUUID().replaceAll("-", "")}`;
  await getPool().query(
    `insert into chat_messages (id, user_email, session_id, role, content)
     values ($1, $2, $3, $4, $5)`,
    [id, input.userEmail, input.sessionId, input.role, input.content],
  );
  return id;
}

/** The newest messages for one user, oldest first so they read in order. */
export async function listChatMessages(
  userEmail: string,
  limit = 50,
): Promise<ChatMessageRecord[]> {
  requireDirectDatabase();
  await ensureChatMessagesSchema();

  const { rows } = await getPool().query<{
    content: string;
    created_at: Date;
    id: string;
    role: "user" | "assistant";
    session_id: string | null;
  }>(
    `select id, session_id, role, content, created_at
       from chat_messages
      where user_email = $1
      order by created_at desc, id desc
      limit $2`,
    [userEmail, Math.min(Math.max(limit, 1), 200)],
  );

  return rows.reverse().map((row) => ({
    content: row.content,
    createdAt: row.created_at.toISOString(),
    id: row.id,
    role: row.role,
    sessionId: row.session_id,
  }));
}

let chatDailyUsageReady: Promise<void> | undefined;

// One cheap question first: an existing table needs no statements, and the
// statements in CHAT_DAILY_USAGE_SQL need the table owner.
const CHAT_DAILY_USAGE_EXISTS_SQL = `select (to_regclass('chat_daily_usage') is not null) as ready`;

/** Creates the daily usage table once per process, on first use, when it is missing. */
function ensureChatDailyUsageSchema(): Promise<void> {
  chatDailyUsageReady ??= (async () => {
    const pool = getPool();
    const { rows } = await pool.query<{ ready: boolean }>(CHAT_DAILY_USAGE_EXISTS_SQL);
    if (rows[0]?.ready === true) return;
    await pool.query(CHAT_DAILY_USAGE_SQL);
  })().catch((cause: unknown) => {
    // A failed attempt must not poison the process: the next attempt tries again.
    chatDailyUsageReady = undefined;
    throw cause;
  });

  return chatDailyUsageReady;
}

export type DailyMessageQuota = {
  /** True when this message was counted and may run. */
  readonly allowed: boolean;
  /** The account's limit for one UTC day. */
  readonly limit: number;
  /** Messages counted for this account today, after this attempt. */
  readonly used: number;
};

/**
 * Counts one real user message against today's quota in Postgres.
 *
 * The row key is (account, UTC day), so the count resets at UTC midnight with no
 * job to run. The upsert only increments while the count is under the limit, so
 * two sends at the same moment cannot both pass a nearly full day. A refused
 * message counts nothing.
 */
export async function takeDailyChatMessage(input: {
  readonly userEmail: string;
  readonly limit: number;
}): Promise<DailyMessageQuota> {
  requireDirectDatabase();
  await ensureChatDailyUsageSchema();

  const limit = Math.max(1, Math.trunc(input.limit));
  const { rows } = await getPool().query<{ counted: boolean; message_count: number }>(
    `with today as (select (now() at time zone 'utc')::date as d),
     bumped as (
       insert into chat_daily_usage (user_email, usage_day, message_count)
       select $1, d, 1 from today
       on conflict (user_email, usage_day) do update
          set message_count = chat_daily_usage.message_count + 1,
              updated_at = now()
          where chat_daily_usage.message_count < $2
       returning message_count
     )
     select message_count, true as counted from bumped
     union all
     select used.message_count, false as counted
       from chat_daily_usage used, today
      where used.user_email = $1
        and used.usage_day = today.d
        and not exists (select 1 from bumped)
     limit 1`,
    [input.userEmail, limit],
  );

  const row = rows[0];
  if (row === undefined) {
    // The day has no row and the insert returned nothing: treat it as used up.
    return { allowed: false, limit, used: limit };
  }

  return { allowed: row.counted, limit, used: row.message_count };
}

/** How many messages this account has sent today (UTC), without incrementing. */
export async function getDailyChatUsage(userEmail: string): Promise<{ readonly used: number }> {
  requireDirectDatabase();
  await ensureChatDailyUsageSchema();

  const { rows } = await getPool().query<{ message_count: number }>(
    `select message_count
       from chat_daily_usage
      where user_email = $1
        and usage_day = (now() at time zone 'utc')::date`,
    [userEmail],
  );
  return { used: rows[0]?.message_count ?? 0 };
}

let engagementReady: Promise<void> | undefined;
const ENGAGEMENT_EXISTS_SQL = `select (
  to_regclass('contact_messages') is not null
  and to_regclass('page_views') is not null
  and to_regclass('api_rate_limits') is not null
) as ready`;

/** Creates the contact, analytics and rate-limit tables once per process, on first use. */
function ensureEngagementSchema(): Promise<void> {
  engagementReady ??= (async () => {
    const pool = getPool();
    const { rows } = await pool.query<{ ready: boolean }>(ENGAGEMENT_EXISTS_SQL);
    if (rows[0]?.ready === true) return;
    await pool.query(ENGAGEMENT_SQL);
  })().catch((cause: unknown) => {
    engagementReady = undefined;
    throw cause;
  });
  return engagementReady;
}

export type RateLimitResult = {
  readonly allowed: boolean;
  readonly count: number;
  readonly limit: number;
  readonly retryAfterSeconds: number;
};

/**
 * Atomically counts one hit for a key in a fixed window. The upsert resets an
 * expired window and increments otherwise, so two requests at the same moment
 * cannot both pass a nearly full window. Keys are one-way hashes, never raw IPs.
 */
export async function consumeRateLimit(input: {
  readonly key: string;
  readonly limit: number;
  readonly windowSeconds: number;
}): Promise<RateLimitResult> {
  requireDirectDatabase();
  await ensureEngagementSchema();

  const limit = Math.max(1, Math.trunc(input.limit));
  const windowSeconds = Math.max(1, Math.trunc(input.windowSeconds));
  const { rows } = await getPool().query<{ count: number; retry_after: number }>(
    `with bumped as (
       insert into api_rate_limits (key, count, window_started_at, expires_at)
       values ($1, 1, now(), now() + ($2::int * interval '1 second'))
       on conflict (key) do update
          set count = case when api_rate_limits.expires_at <= now() then 1
                           else api_rate_limits.count + 1 end,
              window_started_at = case when api_rate_limits.expires_at <= now() then now()
                                       else api_rate_limits.window_started_at end,
              expires_at = case when api_rate_limits.expires_at <= now()
                                then now() + ($2::int * interval '1 second')
                                else api_rate_limits.expires_at end
       returning count, expires_at
     )
     select count,
            greatest(1, ceil(extract(epoch from (expires_at - now()))))::int as retry_after
       from bumped`,
    [input.key, windowSeconds],
  );
  const row = rows[0]!;
  return {
    allowed: row.count <= limit,
    count: row.count,
    limit,
    retryAfterSeconds: row.retry_after,
  };
}

export type ContactMessageRecord = {
  readonly createdAt: string;
  readonly email: string;
  readonly id: string;
  readonly message: string;
  readonly name: string;
  readonly status: "new" | "read";
  readonly subject: string | null;
  readonly userEmail: string | null;
};

/** Stores one validated contact form message. Returns its row id. */
export async function saveContactMessage(input: {
  readonly email: string;
  readonly message: string;
  readonly name: string;
  readonly subject: string | null;
  readonly userEmail: string | null;
}): Promise<string> {
  requireDirectDatabase();
  await ensureEngagementSchema();

  const id = `contact_${randomUUID().replaceAll("-", "")}`;
  await getPool().query(
    `insert into contact_messages (id, name, email, subject, message, user_email)
     values ($1, $2, $3, $4, $5, $6)`,
    [id, input.name, input.email, input.subject, input.message, input.userEmail],
  );
  return id;
}

/** The newest contact messages for the founder's admin page. */
export async function listContactMessages(limit = 50): Promise<ContactMessageRecord[]> {
  requireDirectDatabase();
  await ensureEngagementSchema();

  const { rows } = await getPool().query<{
    created_at: Date;
    email: string;
    id: string;
    message: string;
    name: string;
    status: "new" | "read";
    subject: string | null;
    user_email: string | null;
  }>(
    `select id, name, email, subject, message, user_email, status, created_at
       from contact_messages
      order by created_at desc, id desc
      limit $1`,
    [Math.min(Math.max(limit, 1), 200)],
  );
  return rows.map((row) => ({
    createdAt: row.created_at.toISOString(),
    email: row.email,
    id: row.id,
    message: row.message,
    name: row.name,
    status: row.status,
    subject: row.subject,
    userEmail: row.user_email,
  }));
}

/** Adds one view to today's aggregate row for a public path. No IP or user id is stored. */
export async function recordPageView(path: string, now: Date = new Date()): Promise<void> {
  requireDirectDatabase();
  await ensureEngagementSchema();

  const day = now.toISOString().slice(0, 10);
  await getPool().query(
    `insert into page_views (view_day, path, view_count)
     values ($1::date, $2, 1)
     on conflict (view_day, path) do update
        set view_count = page_views.view_count + 1`,
    [day, path],
  );
}

export type AnalyticsSummary = {
  readonly days: readonly { readonly day: string; readonly views: number }[];
  readonly since: string;
  readonly topPages: readonly { readonly path: string; readonly views: number }[];
  readonly totalViews: number;
};

/** Aggregate page views for the last N UTC days, for the founder's admin page. */
export async function getAnalyticsSummary(
  days = 7,
  now: Date = new Date(),
): Promise<AnalyticsSummary> {
  requireDirectDatabase();
  await ensureEngagementSchema();

  const dayCount = Math.min(Math.max(Math.trunc(days), 1), 90);
  const sinceDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  sinceDate.setUTCDate(sinceDate.getUTCDate() - (dayCount - 1));
  const since = sinceDate.toISOString().slice(0, 10);

  const { rows } = await getPool().query<{ day: string; path: string; view_count: number }>(
    `select view_day::text as day, path, view_count
       from page_views
      where view_day >= $1::date
      order by view_day asc, path asc`,
    [since],
  );

  const byDay = new Map<string, number>();
  for (let index = 0; index < dayCount; index += 1) {
    const date = new Date(sinceDate);
    date.setUTCDate(sinceDate.getUTCDate() + index);
    byDay.set(date.toISOString().slice(0, 10), 0);
  }
  const byPath = new Map<string, number>();
  let totalViews = 0;
  for (const row of rows) {
    totalViews += row.view_count;
    byDay.set(row.day, (byDay.get(row.day) ?? 0) + row.view_count);
    byPath.set(row.path, (byPath.get(row.path) ?? 0) + row.view_count);
  }

  return {
    days: [...byDay.entries()].map(([day, views]) => ({ day, views })),
    since,
    topPages: [...byPath.entries()]
      .map(([path, views]) => ({ path, views }))
      .sort((left, right) => right.views - left.views || left.path.localeCompare(right.path))
      .slice(0, 10),
    totalViews,
  };
}

let chatAttachmentsReady: Promise<void> | undefined;
// The same question as the message table: an existing table costs one cheap
// question, and the statements in CHAT_ATTACHMENTS_SQL need its owner.
const CHAT_ATTACHMENTS_EXISTS_SQL = `select (to_regclass('chat_attachments') is not null) as ready`;

/** Creates the attachment table once per process, on first use, when it is missing. */
function ensureChatAttachmentsSchema(): Promise<void> {
  chatAttachmentsReady ??= (async () => {
    const pool = getPool();
    const { rows } = await pool.query<{ ready: boolean }>(CHAT_ATTACHMENTS_EXISTS_SQL);
    if (rows[0]?.ready === true) return;
    await pool.query(CHAT_ATTACHMENTS_SQL);
  })().catch((cause: unknown) => {
    // A failed attempt must not poison the process: the next attempt tries again.
    chatAttachmentsReady = undefined;
    throw cause;
  });

  return chatAttachmentsReady;
}

/**
 * Saves the files of one message in one transaction: either every file is
 * stored or none is, and each row carries the message it belongs to.
 */
export async function saveChatAttachments(input: {
  readonly files: readonly {
    readonly data: Uint8Array;
    readonly filename: string;
    readonly mime: string;
  }[];
  readonly messageId: string | null;
  readonly userEmail: string;
}): Promise<ChatAttachmentView[]> {
  requireDirectDatabase();
  await ensureChatAttachmentsSchema();

  const client = await getPool().connect();
  try {
    await client.query("begin");
    const saved: ChatAttachmentView[] = [];
    // now() is the same for every row in a transaction, so each file gets a
    // later timestamp than the one before it. The thread then lists the files
    // in the order they were picked.
    for (const [index, file] of input.files.entries()) {
      const id = `att_${randomUUID().replaceAll("-", "")}`;
      const { rows } = await client.query<{
        filename: string;
        id: string;
        mime: string;
        size_bytes: number;
      }>(
        `insert into chat_attachments
           (id, message_id, user_email, filename, mime, size_bytes, data, created_at)
         values ($1, $2, $3, $4, $5, $6, $7, now() + ($8 * interval '1 microsecond'))
         returning id, filename, mime, size_bytes`,
        [
          id,
          input.messageId,
          input.userEmail,
          file.filename,
          file.mime,
          file.data.length,
          Buffer.from(file.data),
          index,
        ],
      );
      saved.push(toChatAttachmentView(rows[0]!));
    }
    await client.query("commit");
    return saved;
  } catch (cause) {
    await client.query("rollback").catch(() => undefined);
    throw cause;
  } finally {
    client.release();
  }
}

/** One file's bytes, but only when this person owns the row. */
export async function getChatAttachment(input: {
  readonly id: string;
  readonly userEmail: string;
}): Promise<{ readonly data: Buffer; readonly filename: string; readonly mime: string } | null> {
  requireDirectDatabase();
  await ensureChatAttachmentsSchema();

  const { rows } = await getPool().query<{
    data: Buffer;
    filename: string;
    mime: string;
  }>(
    `select data, filename, mime
       from chat_attachments
      where id = $1 and user_email = $2`,
    [input.id, input.userEmail],
  );

  return rows[0] ?? null;
}

/** The files of several saved messages, keyed by message id, oldest first. */
export async function listChatAttachmentsForMessages(
  userEmail: string,
  messageIds: readonly string[],
): Promise<Map<string, ChatAttachmentView[]>> {
  const byMessage = new Map<string, ChatAttachmentView[]>();
  if (messageIds.length === 0) return byMessage;

  requireDirectDatabase();
  await ensureChatAttachmentsSchema();

  const { rows } = await getPool().query<{
    filename: string;
    id: string;
    message_id: string | null;
    mime: string;
    size_bytes: number;
  }>(
    `select id, message_id, filename, mime, size_bytes
       from chat_attachments
      where user_email = $1 and message_id = any($2::text[])
      order by created_at asc, id asc`,
    [userEmail, [...messageIds]],
  );

  for (const row of rows) {
    if (row.message_id === null) continue;
    const list = byMessage.get(row.message_id) ?? [];
    list.push(toChatAttachmentView(row));
    byMessage.set(row.message_id, list);
  }
  return byMessage;
}

function toChatAttachmentView(row: {
  filename: string;
  id: string;
  mime: string;
  size_bytes: number;
}): ChatAttachmentView {
  return {
    filename: row.filename,
    id: row.id,
    mime: row.mime,
    sizeBytes: row.size_bytes,
  };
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

/**
 * The newest receipt that was verified by its own test run, for the public
 * sample on the landing page. The badge and counts come from what the run
 * stored; nothing is made up and a store that is off or empty returns null.
 */
export async function getNewestVerifiedReceipt(): Promise<Receipt | null> {
  if (httpDatabase.prefersHttpDatabase() || !process.env.DATABASE_URL) return null;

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
      where r.verified = true
      group by t.id, r.share_token, r.verified, r.summary, r.duration_seconds
     having coalesce(sum(tr.passed), 0) > 0 and coalesce(sum(tr.failed), 0) = 0
      order by t.finished_at desc nulls last, t.id desc
      limit 1`,
  );

  const row = rows[0];
  if (row === undefined) return null;

  const events = await getPool().query<{ message: string; sequence: number; type: string }>(
    `select sequence, type, message from task_events where task_id = $1 order by sequence asc limit 20`,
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

export type BuildTimingRecord = {
  readonly actualSeconds: number;
  readonly cause: string;
  readonly createdAt: string;
  readonly differenceSeconds: number | null;
  readonly estimateSeconds: number | null;
  readonly failedSteps: number;
  readonly id: string;
  readonly prompt: string;
  readonly stepCount: number;
  readonly taskType: "build" | "repo";
  readonly userEmail: string | null;
};

export type NewBuildTiming = {
  readonly actualSeconds: number;
  readonly cause: string;
  readonly differenceSeconds?: number;
  readonly estimateSeconds?: number;
  readonly failedSteps: number;
  readonly prompt: string;
  readonly stepCount: number;
  readonly steps: readonly { readonly label: string; readonly seconds: number | null; readonly state: string }[];
  readonly taskType: "build" | "repo";
  readonly userEmail: string | null;
};

export type ConnectedRepo = {
  readonly connectedAt: string;
  readonly connectedBy: string | null;
  readonly defaultBranch: string | null;
  readonly description: string | null;
  readonly fullName: string;
  readonly htmlUrl: string;
  readonly id: string;
  readonly language: string | null;
  readonly name: string;
  readonly owner: string;
  readonly private: boolean;
  readonly pushedAt: string | null;
  readonly repoId: string;
};

/**
 * The timer's memory and the repo store use the direct Postgres transport. The
 * Data API path only exposes the SQL functions in db/migrations/003_http_rpc.sql,
 * and inventing more on the way past would hide a real gap: say so instead.
 */
function requireDirectDatabase(): void {
  if (httpDatabase.prefersHttpDatabase()) {
    throw Object.assign(
      new Error("This store needs the direct database transport (DB_TRANSPORT=pg)."),
      { code: "HTTP_TRANSPORT_UNSUPPORTED" },
    );
  }
}

/** Saves one finished build so later estimates can use it. */
export async function saveBuildTiming(input: NewBuildTiming): Promise<string> {
  requireDirectDatabase();
  await ensureSchema();

  const id = `timing_${randomUUID().replaceAll("-", "")}`;
  await getPool().query(
    `insert into build_timings (id, task_type, prompt, estimate_seconds, actual_seconds,
                                difference_seconds, cause, steps, step_count, failed_steps, user_email)
     values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11)`,
    [
      id,
      input.taskType,
      input.prompt,
      input.estimateSeconds ?? null,
      input.actualSeconds,
      input.differenceSeconds ?? null,
      input.cause,
      JSON.stringify(input.steps),
      input.stepCount,
      input.failedSteps,
      input.userEmail,
    ],
  );
  return id;
}

/** The newest finished builds, newest first. */
export async function listBuildTimings(
  options: {
    readonly limit?: number;
    readonly taskType?: "build" | "repo";
    readonly userEmail?: string;
  } = {},
): Promise<BuildTimingRecord[]> {
  requireDirectDatabase();
  await ensureSchema();

  const { rows } = await getPool().query<{
    actual_seconds: number;
    cause: string;
    created_at: Date;
    difference_seconds: number | null;
    estimate_seconds: number | null;
    failed_steps: number;
    id: string;
    prompt: string;
    step_count: number;
    task_type: "build" | "repo";
    user_email: string | null;
  }>(
    `select id, task_type, prompt, estimate_seconds, actual_seconds, difference_seconds, cause,
            step_count, failed_steps, user_email, created_at
       from build_timings
      where ($1::text is null or task_type = $1)
        and ($3::text is null or user_email = $3)
      order by created_at desc
      limit $2`,
    [options.taskType ?? null, Math.min(Math.max(options.limit ?? 50, 1), 200), options.userEmail ?? null],
  );

  return rows.map((row) => ({
    actualSeconds: row.actual_seconds,
    cause: row.cause,
    createdAt: row.created_at.toISOString(),
    differenceSeconds: row.difference_seconds,
    estimateSeconds: row.estimate_seconds,
    failedSteps: row.failed_steps,
    id: row.id,
    prompt: row.prompt,
    stepCount: row.step_count,
    taskType: row.task_type,
    userEmail: row.user_email,
  }));
}

export type NewConnectedRepo = {
  readonly connectedBy: string;
  readonly defaultBranch: string | null;
  readonly description: string | null;
  readonly fullName: string;
  readonly htmlUrl: string;
  readonly language: string | null;
  readonly name: string;
  readonly owner: string;
  readonly private: boolean;
  readonly pushedAt: string | null;
  readonly repoId: string;
};

/** Stores one verified GitHub repo. Reconnecting the same repo refreshes its metadata. */
export async function saveConnectedRepo(input: NewConnectedRepo): Promise<ConnectedRepo> {
  requireDirectDatabase();
  await ensureSchema();

  const id = `repo_${randomUUID().replaceAll("-", "")}`;
  const { rows } = await getPool().query<{
    connected_at: Date;
    connected_by: string | null;
    default_branch: string | null;
    description: string | null;
    full_name: string;
    html_url: string;
    id: string;
    language: string | null;
    name: string;
    owner: string;
    private: boolean;
    pushed_at: Date | null;
    repo_id: string;
  }>(
    `insert into connected_repos (id, repo_id, owner, name, full_name, default_branch, description,
                                  language, html_url, private, pushed_at, connected_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     on conflict (connected_by, repo_id) do update
        set owner = excluded.owner,
            name = excluded.name,
            full_name = excluded.full_name,
            default_branch = excluded.default_branch,
            description = excluded.description,
            language = excluded.language,
            html_url = excluded.html_url,
            private = excluded.private,
            pushed_at = excluded.pushed_at,
            connected_by = excluded.connected_by,
            updated_at = now()
     returning id, repo_id, owner, name, full_name, default_branch, description, language,
               html_url, private, pushed_at, connected_by, connected_at`,
    [
      id,
      input.repoId,
      input.owner,
      input.name,
      input.fullName,
      input.defaultBranch,
      input.description,
      input.language,
      input.htmlUrl,
      input.private,
      input.pushedAt,
      input.connectedBy,
    ],
  );

  return toConnectedRepo(rows[0]!);
}

/** Every stored repo, newest connection first. Founder admin view only. */
export async function listConnectedRepos(limit = 100): Promise<ConnectedRepo[]> {
  requireDirectDatabase();
  await ensureSchema();

  const { rows } = await getPool().query<{
    connected_at: Date;
    connected_by: string | null;
    default_branch: string | null;
    description: string | null;
    full_name: string;
    html_url: string;
    id: string;
    language: string | null;
    name: string;
    owner: string;
    private: boolean;
    pushed_at: Date | null;
    repo_id: string;
  }>(
    `select id, repo_id, owner, name, full_name, default_branch, description, language, html_url,
            private, pushed_at, connected_by, connected_at
       from connected_repos
      order by connected_at desc
      limit $1`,
    [Math.min(Math.max(limit, 1), 200)],
  );

  return rows.map(toConnectedRepo);
}

/** This account's stored repos only, newest connection first. */
export async function listConnectedReposForUser(
  userEmail: string,
  limit = 100,
): Promise<ConnectedRepo[]> {
  requireDirectDatabase();
  await ensureSchema();

  const { rows } = await getPool().query<{
    connected_at: Date;
    connected_by: string | null;
    default_branch: string | null;
    description: string | null;
    full_name: string;
    html_url: string;
    id: string;
    language: string | null;
    name: string;
    owner: string;
    private: boolean;
    pushed_at: Date | null;
    repo_id: string;
  }>(
    `select id, repo_id, owner, name, full_name, default_branch, description, language, html_url,
            private, pushed_at, connected_by, connected_at
       from connected_repos
      where connected_by = $1
      order by connected_at desc
      limit $2`,
    [userEmail, Math.min(Math.max(limit, 1), 200)],
  );

  return rows.map(toConnectedRepo);
}

export type UserTaskRecord = {
  readonly createdAt: string;
  readonly finishedAt: string | null;
  readonly mode: "build" | "repo";
  readonly prUrl: string | null;
  readonly previewUrl: string | null;
  readonly prompt: string;
  readonly shareToken: string | null;
  readonly status: string;
  readonly summary: string | null;
  readonly taskId: string;
};

/** This account's finished or running tasks, newest first, with receipt share links. */
export async function listUserTasks(userEmail: string, limit = 50): Promise<UserTaskRecord[]> {
  requireDirectDatabase();
  await ensureSchema();

  const { rows } = await getPool().query<{
    created_at: Date;
    finished_at: Date | null;
    mode: "build" | "repo";
    pr_url: string | null;
    preview_url: string | null;
    prompt: string;
    share_token: string | null;
    status: string;
    summary: string | null;
    task_id: string;
  }>(
    `select t.id as task_id, t.mode, t.prompt, t.status, t.summary, t.pr_url, t.preview_url,
            t.created_at, t.finished_at, r.share_token
       from tasks t
       left join receipts r on r.task_id = t.id
      where t.user_email = $1
      order by t.created_at desc
      limit $2`,
    [userEmail, Math.min(Math.max(limit, 1), 200)],
  );

  return rows.map((row) => ({
    createdAt: row.created_at.toISOString(),
    finishedAt: row.finished_at?.toISOString() ?? null,
    mode: row.mode,
    prUrl: row.pr_url,
    previewUrl: row.preview_url,
    prompt: row.prompt,
    shareToken: row.share_token,
    status: row.status,
    summary: row.summary,
    taskId: row.task_id,
  }));
}

export type UserAttachmentRecord = {
  readonly createdAt: string;
  readonly filename: string;
  readonly id: string;
  readonly messageId: string | null;
  readonly mime: string;
  readonly sizeBytes: number;
};

/** This account's uploaded files, newest first. */
export async function listUserAttachments(
  userEmail: string,
  limit = 100,
): Promise<UserAttachmentRecord[]> {
  requireDirectDatabase();
  await ensureChatAttachmentsSchema();

  const { rows } = await getPool().query<{
    created_at: Date;
    filename: string;
    id: string;
    message_id: string | null;
    mime: string;
    size_bytes: number;
  }>(
    `select id, message_id, filename, mime, size_bytes, created_at
       from chat_attachments
      where user_email = $1
      order by created_at desc, id desc
      limit $2`,
    [userEmail, Math.min(Math.max(limit, 1), 200)],
  );

  return rows.map((row) => ({
    createdAt: row.created_at.toISOString(),
    filename: row.filename,
    id: row.id,
    messageId: row.message_id,
    mime: row.mime,
    sizeBytes: row.size_bytes,
  }));
}

/** The owner of a saved chat session, or null when the row does not exist. */
export async function getChatSessionOwner(
  sessionId: string,
): Promise<{ readonly userEmail: string | null } | null> {
  if (httpDatabase.prefersHttpDatabase()) return null;
  const { rows } = await getPool().query<{ user_email: string | null }>(
    "select user_email from chat_sessions where id = $1 limit 1",
    [sessionId],
  );
  const row = rows[0];
  return row === undefined ? null : { userEmail: row.user_email };
}

function toConnectedRepo(row: {
  connected_at: Date;
  connected_by: string | null;
  default_branch: string | null;
  description: string | null;
  full_name: string;
  html_url: string;
  id: string;
  language: string | null;
  name: string;
  owner: string;
  private: boolean;
  pushed_at: Date | null;
  repo_id: string;
}): ConnectedRepo {
  return {
    connectedAt: row.connected_at.toISOString(),
    connectedBy: row.connected_by,
    defaultBranch: row.default_branch,
    description: row.description,
    fullName: row.full_name,
    htmlUrl: row.html_url,
    id: row.id,
    language: row.language,
    name: row.name,
    owner: row.owner,
    private: row.private,
    pushedAt: row.pushed_at?.toISOString() ?? null,
    repoId: row.repo_id,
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
      where user_email is not distinct from $1::text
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

/** One text file Toby wrote in a chat workspace. */
export type WorkspaceFileRecord = {
  readonly id: string;
  readonly sessionId: string;
  readonly sessionTitle?: string;
  readonly filePath: string;
  readonly sizeBytes: number;
  readonly updatedAt: string;
};

export type WorkspaceFileContent = {
  readonly content: string;
  readonly filePath: string;
  readonly updatedAt: string;
};

const WORKSPACE_FILE_MAX_BYTES = 512 * 1024;
let workspaceFilesReady: Promise<void> | undefined;

function workspaceFilesAvailable(): boolean {
  return Boolean(process.env.DATABASE_URL) && !httpDatabase.prefersHttpDatabase();
}

function ensureWorkspaceFilesSchema(): Promise<void> {
  workspaceFilesReady ??= getPool()
    .query(WORKSPACE_FILES_SQL)
    .then(() => undefined)
    .catch((error: unknown) => {
      workspaceFilesReady = undefined;
      throw error;
    });
  return workspaceFilesReady;
}

/** A relative workspace path, without the sandbox root or a leading slash. */
export function cleanWorkspaceFilePath(filePath: string): string {
  const cleaned = filePath
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\/workspace\//, "")
    .replace(/^\.?\//, "")
    .replace(/\/+/g, "/");
  return cleaned.length > 0 ? cleaned.slice(0, 400) : "file";
}

/** Saves or replaces one text file for a chat session. Returns false when skipped. */
export async function saveWorkspaceFile(input: {
  readonly content: string;
  readonly filePath: string;
  readonly sessionId: string;
}): Promise<boolean> {
  if (!workspaceFilesAvailable() || input.sessionId.length === 0) return false;
  const sizeBytes = new TextEncoder().encode(input.content).length;
  if (sizeBytes > WORKSPACE_FILE_MAX_BYTES) return false;
  await ensureWorkspaceFilesSchema();
  const filePath = cleanWorkspaceFilePath(input.filePath);
  await getPool().query(
    `insert into workspace_files (id, session_id, file_path, content, size_bytes)
     values ($1, $2, $3, $4, $5)
     on conflict (session_id, file_path) do update
     set content = excluded.content, size_bytes = excluded.size_bytes, updated_at = now()`,
    [randomUUID(), input.sessionId, filePath, input.content, sizeBytes],
  );
  return true;
}

/** Lists the workspace files saved for one session, sorted by path. */
export async function listWorkspaceFiles(sessionId: string): Promise<WorkspaceFileRecord[]> {
  if (!workspaceFilesAvailable()) return [];
  try {
    await ensureWorkspaceFilesSchema();
    const { rows } = await getPool().query<{
      id: string;
      session_id: string;
      file_path: string;
      size_bytes: number;
      updated_at: Date;
    }>(
      `select id, session_id, file_path, size_bytes, updated_at
       from workspace_files where session_id = $1 order by file_path limit 100`,
      [sessionId],
    );
    return rows.map((row) => ({
      id: row.id,
      sessionId: row.session_id,
      filePath: row.file_path,
      sizeBytes: row.size_bytes,
      updatedAt: new Date(row.updated_at).toISOString(),
    }));
  } catch (error) {
    console.warn("[workspace-files] Could not list files", { error: (error as Error | undefined)?.message });
    return [];
  }
}

/** Lists every saved workspace file for one account, newest first. */
export async function listUserWorkspaceFiles(
  userEmail: string | null,
  limit = 100,
): Promise<WorkspaceFileRecord[]> {
  if (!workspaceFilesAvailable() || userEmail === null) return [];
  try {
    await ensureWorkspaceFilesSchema();
    const { rows } = await getPool().query<{
      id: string;
      session_id: string;
      session_title: string | null;
      file_path: string;
      size_bytes: number;
      updated_at: Date;
    }>(
      `select w.id, w.session_id, s.title as session_title, w.file_path, w.size_bytes, w.updated_at
       from workspace_files w
       join chat_sessions s on s.id = w.session_id
       where s.user_email = $1
       order by w.updated_at desc, w.file_path asc
       limit $2`,
      [userEmail, Math.min(Math.max(limit, 1), 200)],
    );
    return rows.map((row) => ({
      id: row.id,
      sessionId: row.session_id,
      sessionTitle: row.session_title ?? "Chat",
      filePath: row.file_path,
      sizeBytes: row.size_bytes,
      updatedAt: new Date(row.updated_at).toISOString(),
    }));
  } catch (error) {
    console.warn("[workspace-files] Could not list account files", {
      error: (error as Error | undefined)?.message,
    });
    return [];
  }
}

/** Reads one saved workspace file, only when it belongs to the caller's session. */
export async function getWorkspaceFileForUser(
  fileId: string,
  userEmail: string | null,
): Promise<({ readonly sessionId: string } & WorkspaceFileContent) | null> {
  if (!workspaceFilesAvailable() || userEmail === null) return null;
  try {
    await ensureWorkspaceFilesSchema();
    const { rows } = await getPool().query<{
      content: string;
      file_path: string;
      session_id: string;
      updated_at: Date;
    }>(
      `select w.content, w.file_path, w.session_id, w.updated_at
       from workspace_files w
       join chat_sessions s on s.id = w.session_id
       where w.id = $1 and s.user_email = $2
       limit 1`,
      [fileId, userEmail],
    );
    const row = rows[0];
    if (row === undefined) return null;
    return {
      content: row.content,
      filePath: row.file_path,
      sessionId: row.session_id,
      updatedAt: new Date(row.updated_at).toISOString(),
    };
  } catch (error) {
    console.warn("[workspace-files] Could not read file", { error: (error as Error | undefined)?.message });
    return null;
  }
}

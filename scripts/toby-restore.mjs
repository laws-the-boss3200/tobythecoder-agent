// One-off: restore the Toby rows dumped from the shared 3twoconnect project
// (artifacts/toby-dump.json, kept out of the repo) into the new dedicated project.
// Runs against DATABASE_URL, which must already point at the new project with
// search_path=toby, and requires the migrations to have been applied first.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Client } from "pg";
import { SUPABASE_CA_CERTS } from "../db/supabase-ca.ts";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("restore: DATABASE_URL is not set");
  process.exit(1);
}

const dumpPath = path.join(import.meta.dirname, "..", "artifacts", "toby-dump.json");
const dump = JSON.parse(await readFile(dumpPath, "utf8"));
const tables = dump.tables;

const url = new URL(connectionString);
url.searchParams.delete("sslmode");
const client = new Client({
  connectionString: url.toString(),
  connectionTimeoutMillis: 15_000,
  ssl: { ca: [...SUPABASE_CA_CERTS], rejectUnauthorized: true },
});

/** Inserts every row of one table, in parent-before-child order. */
async function restore(table, columns, rows) {
  for (const row of rows) {
    const placeholders = columns.map((_, index) => `$${index + 1}`).join(", ");
    await client.query(
      `insert into ${table} (${columns.join(", ")}) values (${placeholders})
       on conflict do nothing`,
      // jsonb columns (task_events.payload, receipts.screenshots) need JSON text,
      // not pg's array literal, or the insert fails the json cast.
      columns.map((column) => {
        const value = row[column] ?? null;
        return value !== null && typeof value === "object" ? JSON.stringify(value) : value;
      }),
    );
  }
  const { rows: counted } = await client.query(`select count(*)::int as n from ${table}`);
  console.log(`restore: ${table} -> ${counted[0].n} row(s)`);
}

try {
  await client.connect();
  console.log(`restore: connected to ${url.hostname}, search_path=${url.searchParams.get("options") ?? "(default)"}`);
  await client.query("begin");
  // Parents before children: tasks -> task_events/test_runs -> receipts.
  await restore("tasks", [
    "id", "session_id", "user_email", "mode", "prompt", "status", "summary",
    "preview_url", "pr_url", "branch", "retry_count", "cost_cents",
    "started_at", "finished_at", "created_at", "updated_at",
  ], tables.tasks);
  await restore("task_events", [
    "task_id", "sequence", "type", "message", "payload", "created_at",
  ], tables.task_events);
  await restore("test_runs", [
    "id", "task_id", "loop", "passed", "failed", "error_summary", "created_at",
  ], tables.test_runs);
  await restore("receipts", [
    "task_id", "share_token", "verified", "summary", "screenshots",
    "duration_seconds", "created_at",
  ], tables.receipts);
  await restore("chat_sessions", [
    "id", "title", "user_email", "created_at",
  ], tables.chat_sessions);
  await client.query("commit");
  console.log("restore: committed");
} catch (error) {
  await client.query("rollback").catch(() => undefined);
  console.error(`restore failed: ${error?.code ?? "?"} ${String(error?.message ?? error).split("\n")[0]}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}

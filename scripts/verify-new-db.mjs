// Proves the new project behaves like the app expects, using the same SQL that
// lib/db.ts runs: readiness probe, receipt read, and a full receipt write/read.
import { randomBytes } from "node:crypto";
import { Client } from "pg";
import { SUPABASE_CA_CERTS } from "../db/supabase-ca.ts";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("verify: DATABASE_URL is not set");
  process.exit(1);
}

const url = new URL(connectionString);
url.searchParams.delete("sslmode");
const client = new Client({
  connectionString: url.toString(),
  connectionTimeoutMillis: 15_000,
  ssl: { ca: [...SUPABASE_CA_CERTS], rejectUnauthorized: true },
});

const TABLES = ["chat_sessions", "tasks", "task_events", "test_runs", "receipts"];

try {
  await client.connect();
  const who = await client.query("select current_user as usr, current_schema() as schema");
  console.log(`verify: connected as ${who.rows[0].usr}, schema ${who.rows[0].schema}`);

  // Same readiness probe as lib/db.ts, unqualified so search_path decides.
  const ready = await client.query(
    `select (${TABLES.map((t) => `to_regclass('${t}') is not null`).join(" and ")}) as ready`,
  );
  console.log(`verify: schema ready = ${ready.rows[0].ready}`);

  for (const table of TABLES) {
    const { rows } = await client.query(`select count(*)::int as n from ${table}`);
    console.log(`verify: ${table} = ${rows[0].n} row(s)`);
  }

  const existing = "L42OzP2wb-Tqjai2tL5BJ9gsV0KxobaO";
  const { rows: carried } = await client.query(
    `select t.id as task_id, t.mode, t.prompt, r.share_token, r.verified, r.summary,
            r.duration_seconds, coalesce(sum(tr.passed), 0)::int as passed,
            coalesce(sum(tr.failed), 0)::int as failed
       from receipts r
       join tasks t on t.id = r.task_id
       left join test_runs tr on tr.task_id = t.id
      where r.share_token = $1
      group by t.id, r.share_token, r.verified, r.summary, r.duration_seconds`,
    [existing],
  );
  const receipt = carried[0];
  console.log(`verify: restored receipt ${JSON.stringify(receipt ?? null)}`);
  if (receipt) {
    const { rows: events } = await client.query(
      "select sequence, type, message from task_events where task_id = $1 order by sequence asc",
      [receipt.task_id],
    );
    console.log(`verify: restored events ${JSON.stringify(events)}`);
  }

  // Write path: one task, two events, a test run and a receipt, then read it back.
  const taskId = `task_verify_${randomBytes(6).toString("hex")}`;
  const token = randomBytes(24).toString("base64url");
  await client.query("begin");
  await client.query(
    `insert into tasks (id, user_email, mode, prompt, status, summary, finished_at, started_at, updated_at)
     values ($1, $2, 'build', 'migration verification', 'verified', 'Round trip.', now(), now(), now())`,
    [taskId, "verify@tobythecoder.space"],
  );
  await client.query(
    "insert into task_events (task_id, sequence, type, message) values ($1, 1, 'test', 'write path')",
    [taskId],
  );
  await client.query(
    "insert into test_runs (id, task_id, loop, passed, failed) values ($1, $2, 1, 3, 0)",
    [`run_verify_${randomBytes(6).toString("hex")}`, taskId],
  );
  await client.query(
    `insert into receipts (task_id, share_token, verified, summary, duration_seconds)
     values ($1, $2, true, 'Round trip.', 1)`,
    [taskId, token],
  );
  await client.query("commit");

  const { rows: written } = await client.query(
    "select r.share_token, t.prompt, r.verified from receipts r join tasks t on t.id = r.task_id where r.share_token = $1",
    [token],
  );
  console.log(`verify: write round trip ${JSON.stringify(written[0] ?? null)}`);

  await client.query("delete from tasks where id = $1", [taskId]);
  const { rows: leftover } = await client.query("select count(*)::int as n from receipts where share_token = $1", [token]);
  console.log(`verify: cleaned up test receipt (remaining ${leftover[0].n})`);
} catch (error) {
  await client.query("rollback").catch(() => undefined);
  console.error(`verify failed: ${error?.code ?? "?"} ${String(error?.message ?? error).split("\n")[0]}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}

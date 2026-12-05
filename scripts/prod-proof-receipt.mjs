// Proof helper: a receipt that exists only in the new project, so a 200 on the
// live site after the switch can only come from the new database.
//   node scripts/prod-proof-receipt.mjs create     -> prints token + task id
//   node scripts/prod-proof-receipt.mjs delete <id>
import { randomBytes } from "node:crypto";
import { Client } from "pg";
import { SUPABASE_CA_CERTS } from "../db/supabase-ca.ts";

const [command, taskArg] = process.argv.slice(2);
const url = new URL(process.env.DATABASE_URL);
url.searchParams.delete("sslmode");
const client = new Client({
  connectionString: url.toString(),
  connectionTimeoutMillis: 15_000,
  ssl: { ca: [...SUPABASE_CA_CERTS], rejectUnauthorized: true },
});

const MARKER = "New project round trip";

try {
  await client.connect();

  if (command === "create") {
    const taskId = `task_proof_${randomBytes(6).toString("hex")}`;
    const token = randomBytes(24).toString("base64url");
    await client.query("begin");
    await client.query(
      `insert into tasks (id, user_email, mode, prompt, status, summary, finished_at, started_at, updated_at)
       values ($1, 'proof@tobythecoder.space', 'build', 'proof of switch', 'verified', $2, now(), now(), now())`,
      [taskId, MARKER],
    );
    await client.query(
      "insert into task_events (task_id, sequence, type, message) values ($1, 1, 'test', 'live check')",
      [taskId],
    );
    await client.query(
      "insert into test_runs (id, task_id, loop, passed, failed) values ($1, $2, 1, 4, 0)",
      [`run_proof_${randomBytes(6).toString("hex")}`, taskId],
    );
    await client.query(
      `insert into receipts (task_id, share_token, verified, summary, duration_seconds)
       values ($1, $2, true, $3, 3)`,
      [taskId, token, MARKER],
    );
    await client.query("commit");
    console.log(`TOKEN=${token}`);
    console.log(`TASK=${taskId}`);
  } else if (command === "delete" && taskArg) {
    const { rowCount } = await client.query("delete from tasks where id = $1", [taskArg]);
    console.log(`deleted ${rowCount} task row (receipt cascades)`);
  } else {
    console.error("usage: create | delete <taskId>");
    process.exitCode = 1;
  }
} catch (error) {
  await client.query("rollback").catch(() => undefined);
  console.error(`proof failed: ${error?.code ?? "?"} ${String(error?.message ?? error).split("\n")[0]}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}

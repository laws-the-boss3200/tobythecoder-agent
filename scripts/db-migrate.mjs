// Applies every db/migrations/*.sql file once, in name order.
// Runs at build time, so a broken database connection fails the deploy instead of
// the running app. Usage: node --env-file=.env scripts/db-migrate.mjs
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { Client } from "pg";

const MIGRATION_LOCK = 20261204;

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("db-migrate: DATABASE_URL is not set; nothing to migrate.");
  process.exit(1);
}

/** One line, no credentials: the error code plus the first line of its message. */
function describe(error) {
  const code = error?.code ?? "unknown";
  const message = String(error?.message ?? error)
    .split("\n")[0]
    .replaceAll(connectionString, "[redacted]");
  return `${code}: ${message}`;
}

let hostname;
let port;
try {
  const url = new URL(connectionString);
  hostname = url.hostname;
  port = url.port || "5432";
} catch {
  console.error("db-migrate: DATABASE_URL is not a valid connection string.");
  process.exit(1);
}

// Supabase refuses plaintext connections, so TLS has to be explicit when the
// connection string does not already ask for it.
const isSupabaseHost =
  hostname.endsWith(".supabase.co") ||
  hostname.endsWith(".supabase.com") ||
  hostname.endsWith("pooler.supabase.com");
const needsSsl = isSupabaseHost && !connectionString.includes("sslmode=");

const client = new Client({
  connectionString,
  connectionTimeoutMillis: 10_000,
  query_timeout: 30_000,
  ...(needsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
});

console.log(`db-migrate: connecting to ${hostname}:${port} (tls ${isSupabaseHost ? "on" : "off"})`);

try {
  await client.connect();
} catch (error) {
  console.error(`db-migrate: cannot connect — ${describe(error)}`);
  await client.end().catch(() => undefined);
  process.exit(1);
}

try {
  // Two builds of the same commit must not race each other on the schema.
  await client.query("select pg_advisory_lock($1)", [MIGRATION_LOCK]);
  await client.query(
    `create table if not exists schema_migrations (
       name text primary key,
       applied_at timestamptz not null default now()
     )`,
  );

  const migrationsDir = path.join(import.meta.dirname, "..", "db", "migrations");
  const files = (await readdir(migrationsDir)).filter((file) => file.endsWith(".sql")).sort();
  for (const file of files) {
    const applied = await client.query("select 1 from schema_migrations where name = $1", [file]);
    if ((applied.rowCount ?? 0) > 0) {
      console.log(`db-migrate: skip ${file}`);
      continue;
    }

    const sql = await readFile(path.join(migrationsDir, file), "utf8");
    await client.query("begin");
    try {
      await client.query(sql);
      await client.query("insert into schema_migrations (name) values ($1)", [file]);
      await client.query("commit");
      console.log(`db-migrate: applied ${file}`);
    } catch (error) {
      await client.query("rollback");
      throw error;
    }
  }
} catch (error) {
  console.error(`db-migrate: migration failed — ${describe(error)}`);
  process.exitCode = 1;
} finally {
  await client.query("select pg_advisory_unlock($1)", [MIGRATION_LOCK]).catch(() => undefined);
  await client.end().catch(() => undefined);
}

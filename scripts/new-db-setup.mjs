// One-off: prepare the new dedicated Supabase project for Toby.
// Creates the least-privilege app role and the `toby` schema, then grants only
// what the migrations need. Idempotent: safe to run twice.
//
//   ADMIN_DATABASE_URL='postgresql://postgres.<ref>:<password>@aws-0-us-west-2.pooler.supabase.com:6543/postgres' \
//   TOBY_APP_PASSWORD='<generated>' node scripts/new-db-setup.mjs
import { Client } from "pg";
import { SUPABASE_CA_CERTS } from "../db/supabase-ca.ts";

const adminUrl = process.env.ADMIN_DATABASE_URL;
const appPassword = process.env.TOBY_APP_PASSWORD;
if (!adminUrl || !appPassword) {
  console.error("setup: ADMIN_DATABASE_URL and TOBY_APP_PASSWORD are required");
  process.exit(1);
}

const url = new URL(adminUrl);
url.searchParams.delete("sslmode");
const client = new Client({
  connectionString: url.toString(),
  connectionTimeoutMillis: 15_000,
  ssl: { ca: [...SUPABASE_CA_CERTS], rejectUnauthorized: true },
});

const literal = `'${appPassword.replaceAll("'", "''")}'`;

try {
  await client.connect();
  console.log(`setup: connected to ${url.hostname} as ${url.username.split(".")[0]}`);

  const { rows: exists } = await client.query(
    "select 1 from pg_roles where rolname = 'toby_app'",
  );
  if (exists.length === 0) {
    await client.query(
      `create role toby_app login password ${literal} nosuperuser nocreatedb nocreaterole noinherit`,
    );
    console.log("setup: created role toby_app");
  } else {
    await client.query(`alter role toby_app with login password ${literal}`);
    console.log("setup: role toby_app already existed, password reset");
  }

  await client.query("create schema if not exists toby");
  await client.query("grant usage, create on schema toby to toby_app");
  // The app owns everything it creates; nothing else in this project is its business.
  await client.query("revoke all on schema toby from public");
  await client.query("grant usage on schema toby to toby_app");
  console.log("setup: schema toby ready and granted to toby_app");
} catch (error) {
  console.error(`setup failed: ${error?.code ?? "?"} ${String(error?.message ?? error).split("\n")[0]}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}

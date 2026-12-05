// Which credential form authenticates against the new project's pooler?
// Object form bypasses connection-string escaping entirely; URL forms test whether
// pg-connection-string decodes percent-escapes in the password.
import { Client } from "pg";
import { SUPABASE_CA_CERTS } from "../db/supabase-ca.ts";

const HOST = "aws-0-us-west-2.pooler.supabase.com";
const REF = "namdpydtjqjxrrztquag";
const PW = process.env.TOBY_NEW_DB_PASSWORD ?? "";
const ssl = { ca: [...SUPABASE_CA_CERTS], rejectUnauthorized: true };

const attempts = [
  ["object form, raw password", { host: HOST, port: 6543, user: `postgres.${REF}`, password: PW, database: "postgres", ssl }],
  ["url form, raw password", { connectionString: `postgresql://postgres.${REF}:${PW}@${HOST}:6543/postgres`, ssl }],
  ["url form, percent-encoded password", { connectionString: `postgresql://postgres.${REF}:${encodeURIComponent(PW)}@${HOST}:6543/postgres`, ssl }],
];

console.log(`probe: password length ${PW.length}, chars ${[...new Set(PW)].join("")}`);

for (const [label, config] of attempts) {
  const client = new Client({ ...config, connectionTimeoutMillis: 15_000 });
  try {
    await client.connect();
    const { rows } = await client.query("select current_user, current_database() as db");
    console.log(`${label}: OK as ${rows[0].current_user}`);
  } catch (error) {
    console.log(`${label}: ${error?.code ?? "?"} ${String(error?.message ?? error).split("\n")[0].slice(0, 100)}`);
  } finally {
    await client.end().catch(() => undefined);
  }
}

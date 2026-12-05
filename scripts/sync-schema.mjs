// Writes db/migrations/002_coder_tasks.sql from db/schema.ts, the single definition
// of the task store. `--check` only compares, so CI or a reviewer can prove the
// migration still matches the code. Usage: node scripts/sync-schema.mjs [--check]
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { SCHEMA_SQL } from "../db/schema.ts";

const TARGET = path.join(import.meta.dirname, "..", "db", "migrations", "002_coder_tasks.sql");

const HEADER = `-- Toby's task store. One row per task, an ordered event log so a finished task can
-- be replayed, the test run of every fix loop, and the shareable proof receipt.
--
-- Every row belongs to one signed-in user by email. Row level security is on and no
-- policy is granted to anon or authenticated, so only the server's own connection
-- (the table owner) can read or write these rows.
--
-- GENERATED FILE. The definition lives in db/schema.ts and lib/db.ts imports it;
-- change it there and run \`pnpm db:schema\` to write this file again.
`;

const rendered = `${HEADER}\n${SCHEMA_SQL}\n`;
const check = process.argv.includes("--check");

let current;
try {
  current = await readFile(TARGET, "utf8");
} catch {
  current = undefined;
}

if (check) {
  if (current === rendered) {
    console.log("sync-schema: db/migrations/002_coder_tasks.sql matches db/schema.ts");
    process.exit(0);
  }
  console.error("sync-schema: db/migrations/002_coder_tasks.sql is out of date; run `pnpm db:schema`");
  process.exit(1);
}

if (current === rendered) {
  console.log("sync-schema: already up to date");
} else {
  await writeFile(TARGET, rendered, "utf8");
  console.log(`sync-schema: wrote ${path.relative(process.cwd(), TARGET)}`);
}

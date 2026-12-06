/**
 * Live check for the model router. It calls every configured model id once, by
 * itself and with no fallback, so a PASS proves that exact id: a step that only
 * got an answer from the next model on its route proves nothing about the id
 * under test. The ids that answered are written into `verifiedModels` in
 * agent/lib/model-routes.json, so proving a model needs no manual copy.
 *
 *   node scripts/check-model-router.mjs            # sweep every id, replace the list
 *   node scripts/check-model-router.mjs <id> ...   # prove these, keep the rest
 *
 * Needs AI_GATEWAY_API_KEY or the VERCEL_OIDC_TOKEN that `eve link` writes into
 * `.env.local`; run it with `node --env-file=.env --env-file=.env.local ...`.
 * Without a credential it stops before any network call, so nothing is written
 * from a mock. A full sweep replaces the list with this run's answers; a named
 * subset only adds its passes and drops its failures, so a transient error never
 * erases evidence for ids the run did not touch.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { MissingGatewayKeyError, hasGatewayCredentials, probeModel } from "../agent/lib/model-router.ts";
import routesFile from "../agent/lib/model-routes.json" with { type: "json" };

if (!hasGatewayCredentials()) {
  console.error("Neither AI_GATEWAY_API_KEY nor VERCEL_OIDC_TOKEN is set, so the live gateway cannot be called.");
  process.exit(1);
}

const routesPath = fileURLToPath(new URL("../agent/lib/model-routes.json", import.meta.url));
const asked = process.argv.slice(2);
const candidates =
  asked.length > 0
    ? asked
    : [
        ...new Set([
          routesFile.defaultModel,
          ...Object.values(routesFile.steps).flatMap((route) => route.models),
          ...routesFile.fallback.models,
        ]),
      ];

const answered = [];
const failed = [];

for (const id of candidates) {
  try {
    const { text } = await probeModel(id);
    answered.push(id);
    console.log(`PASS ${id} answered ${JSON.stringify(text.trim().replace(/\s+/g, " ").slice(0, 60))}`);
  } catch (error) {
    if (error instanceof MissingGatewayKeyError) {
      console.error(error.message);
      process.exit(1);
    }
    failed.push(id);
    console.log(`FAIL ${id} ${error instanceof Error ? error.message : String(error)}`);
  }
}

const tested = new Set(candidates);
const verified =
  asked.length > 0
    ? [...routesFile.verifiedModels.filter((id) => !tested.has(id)), ...answered]
    : answered;

const before = JSON.stringify(routesFile.verifiedModels);
const after = JSON.stringify(verified);

if (before !== after) {
  // Rewrite only the array itself. Re-serialising the parsed file would reflow
  // every route in it, turning one proven id into a whole-file diff.
  const source = readFileSync(routesPath, "utf8");
  const array = /("verifiedModels"\s*:\s*)\[[^\]]*\]/;
  if (!array.test(source)) throw new Error(`${routesPath} has no verifiedModels array to write`);

  const rendered = verified.length === 0 ? "[]" : `[${verified.map((id) => JSON.stringify(id)).join(", ")}]`;
  writeFileSync(routesPath, source.replace(array, (_match, prefix) => `${prefix}${rendered}`));
}

console.log(`\nanswered ${answered.length}/${candidates.length} ids`);
console.log(`verifiedModels: ${after}${before === after ? " (unchanged)" : " (written to model-routes.json)"}`);
if (failed.length > 0) {
  console.log(`failed: ${JSON.stringify(failed)}`);
  process.exitCode = 1;
}

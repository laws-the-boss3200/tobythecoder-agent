/**
 * Live check for the model router. It calls every configured model id once, by
 * itself and with no fallback, so a PASS proves that exact id: a step that only
 * got an answer from the next model on its route proves nothing about the id
 * under test. The ids that answered are written into `verifiedModels` in
 * agent/lib/model-routes.json, so proving a model needs no manual copy.
 *
 *   node scripts/check-model-router.mjs            # sweep every id
 *   node scripts/check-model-router.mjs <id> ...   # prove these, keep the rest
 *
 * Needs AI_GATEWAY_API_KEY or the VERCEL_OIDC_TOKEN that `eve link` writes into
 * `.env.local`; run it with `node --env-file=.env --env-file=.env.local ...`.
 * Without a credential it stops before any network call, so nothing is written
 * from a mock.
 *
 * Each probe is bounded by PROBE_TIMEOUT_MS. A run only takes a proof away when
 * the gateway refuses the id (unknown model, no access): a timeout, a transport
 * error, a rate limit or a 5xx says nothing about the id, so the earlier proof
 * stays and the run reports the id as unreached.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  MissingGatewayKeyError,
  PROBE_TIMEOUT_MS,
  hasGatewayCredentials,
  isModelRejection,
  nextVerifiedModels,
  probeModel,
} from "../agent/lib/model-router.ts";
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

const short = (text) => text.trim().replace(/\s+/g, " ").slice(0, 60);
const answered = [];
/** The gateway refused the id, so an earlier proof of it no longer holds. */
const rejected = [];
/** This run learned nothing about the id, so an earlier proof stays. */
const unreachable = [];

for (const id of candidates) {
  try {
    const { text } = await probeModel(id);
    answered.push(id);
    console.log(`PASS ${id} answered ${JSON.stringify(short(text))}`);
  } catch (error) {
    if (error instanceof MissingGatewayKeyError) {
      console.error(error.message);
      process.exit(1);
    }

    const message = error instanceof Error ? error.message : String(error);
    if (isModelRejection(error)) {
      rejected.push(id);
      console.log(`REJECT ${id} ${message}`);
    } else {
      unreachable.push(id);
      console.log(`UNREACHED ${id} ${message}`);
    }
  }
}

// Keep an id's earlier proof unless the gateway rejected it: a timeout or a
// transport error is not evidence that the id stopped working.
const verified = nextVerifiedModels({
  previous: routesFile.verifiedModels,
  tested: candidates,
  answered,
  unreachable,
});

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

console.log(`\nanswered ${answered.length}/${candidates.length} ids (probes bounded at ${PROBE_TIMEOUT_MS}ms)`);
if (rejected.length > 0) console.log(`rejected: ${JSON.stringify(rejected)}`);
if (unreachable.length > 0) console.log(`unreached, earlier proof kept: ${JSON.stringify(unreachable)}`);
console.log(`verifiedModels: ${after}${before === after ? " (unchanged)" : " (written to model-routes.json)"}`);
if (rejected.length > 0 || unreachable.length > 0) process.exitCode = 1;

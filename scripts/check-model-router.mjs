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
 *
 * An answer is not enough to prove a model. eve sizes a model from the AI
 * Gateway catalog's context window, so an id the catalog does not list cannot
 * run an agent turn even when a direct call answers. Every id is checked
 * against that catalog before it is probed, and a missing entry is a refusal:
 * the id is never written, and one already in verifiedModels is dropped. If the
 * catalog itself cannot be read, the run stops without writing anything.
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

/** The catalog eve reads context windows from; an id missing here cannot run a turn. */
const GATEWAY_MODELS_URL = "https://ai-gateway.vercel.sh/v1/models";

/** Every id the gateway lists with a usable context window, and that window. */
async function catalogContextWindows() {
  const credential = process.env.AI_GATEWAY_API_KEY?.trim() || process.env.VERCEL_OIDC_TOKEN?.trim();
  const response = await fetch(GATEWAY_MODELS_URL, {
    headers: { authorization: `Bearer ${credential}` },
    signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`the gateway catalog answered ${response.status}`);

  const body = await response.json();
  const rows = Array.isArray(body?.data) ? body.data : [];
  const windows = new Map();

  for (const row of rows) {
    const tokens = row?.context_window;
    if (typeof row?.id === "string" && Number.isInteger(tokens) && tokens > 0) windows.set(row.id, tokens);
  }

  return windows;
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
        ]),
      ];

let catalog;
try {
  catalog = await catalogContextWindows();
} catch (error) {
  console.error(`Cannot read the AI Gateway catalog, so no id can be proven: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}

const short = (text) => text.trim().replace(/\s+/g, " ").slice(0, 60);
const answered = [];
/** The gateway refused the id, so an earlier proof of it no longer holds. */
const rejected = [];
/** This run learned nothing about the id, so an earlier proof stays. */
const unreachable = [];

for (const id of candidates) {
  if (!catalog.has(id)) {
    // A direct call may still answer, but eve cannot size an id the catalog
    // omits, so it could never run a turn. Refusing here keeps it out of the file.
    rejected.push(id);
    console.log(`REJECT ${id} is not in the AI Gateway catalog (${catalog.size} listed ids), so eve cannot run it`);
    continue;
  }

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

// A proof is only worth keeping for an id the catalog lists: one it dropped is
// as unrunnable as one it never listed.
const unrunnable = verified.filter((id) => !catalog.has(id));
const runnable = verified.filter((id) => catalog.has(id));

const before = JSON.stringify(routesFile.verifiedModels);
const after = JSON.stringify(runnable);

if (before !== after) {
  // Rewrite only the array itself. Re-serialising the parsed file would reflow
  // every route in it, turning one proven id into a whole-file diff.
  const source = readFileSync(routesPath, "utf8");
  const array = /("verifiedModels"\s*:\s*)\[[^\]]*\]/;
  if (!array.test(source)) throw new Error(`${routesPath} has no verifiedModels array to write`);

  const rendered = runnable.length === 0 ? "[]" : `[${runnable.map((id) => JSON.stringify(id)).join(", ")}]`;
  writeFileSync(routesPath, source.replace(array, (_match, prefix) => `${prefix}${rendered}`));
}

console.log(`\nanswered ${answered.length}/${candidates.length} ids (probes bounded at ${PROBE_TIMEOUT_MS}ms)`);
if (rejected.length > 0) console.log(`rejected: ${JSON.stringify(rejected)}`);
if (unreachable.length > 0) console.log(`unreached, earlier proof kept: ${JSON.stringify(unreachable)}`);
if (unrunnable.length > 0) console.log(`dropped, not in the catalog: ${JSON.stringify(unrunnable)}`);
console.log(`verifiedModels: ${after}${before === after ? " (unchanged)" : " (written to model-routes.json)"}`);
if (rejected.length > 0 || unreachable.length > 0 || unrunnable.length > 0) process.exitCode = 1;

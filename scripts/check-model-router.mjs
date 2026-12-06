/**
 * Live check for the model router. It calls every configured model id once, by
 * itself and with no fallback, so a PASS proves that exact id: a step that only
 * got an answer from the next model on its route proves nothing about the id
 * under test. Prints the ids that answered, which is the only evidence that can
 * fill `verifiedModels` in agent/lib/model-routes.json.
 *
 *   node scripts/check-model-router.mjs [id ...]
 *
 * Needs AI_GATEWAY_API_KEY or the VERCEL_OIDC_TOKEN that `eve link` writes into
 * `.env.local`; run it with `node --env-file=.env --env-file=.env.local ...`.
 * Without a credential it stops before any network call, because there is
 * nothing to prove from a mock.
 */
import { MissingGatewayKeyError, hasGatewayCredentials, probeModel } from "../agent/lib/model-router.ts";
import routesFile from "../agent/lib/model-routes.json" with { type: "json" };

if (!hasGatewayCredentials()) {
  console.error("Neither AI_GATEWAY_API_KEY nor VERCEL_OIDC_TOKEN is set, so the live gateway cannot be called.");
  process.exit(1);
}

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

console.log(`\nanswered ${answered.length}/${candidates.length} ids`);
console.log(`answered: ${JSON.stringify(answered)}`);
if (failed.length > 0) {
  console.log(`failed: ${JSON.stringify(failed)}`);
  process.exitCode = 1;
}

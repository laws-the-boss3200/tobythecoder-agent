/**
 * Live check for the model router. It calls the Vercel AI Gateway once per loop
 * step and prints the model that answered.
 *
 *   node scripts/check-model-router.mjs [step ...]
 *
 * Needs AI_GATEWAY_API_KEY. Without it the script stops before any network call,
 * which is the only thing standing between the mocked tests and a live pass.
 */
import { LOOP_STEPS, MissingGatewayKeyError, generateForStep } from "../agent/lib/model-router.ts";

if (!process.env.AI_GATEWAY_API_KEY) {
  console.error("AI_GATEWAY_API_KEY is not set, so the live gateway cannot be called.");
  process.exit(1);
}

const asked = process.argv.slice(2);
const steps = asked.length > 0 ? asked : [...LOOP_STEPS];

for (const step of steps) {
  const prompt = `You are checking step "${step}" of a coding loop. Reply with the single word ready.`;

  try {
    const result = await generateForStep({ step, prompt });
    const answer = result.text.trim().replace(/\s+/g, " ");
    console.log(`${step}: ${result.model} answered ${JSON.stringify(answer.slice(0, 80))}`);
  } catch (error) {
    if (error instanceof MissingGatewayKeyError) {
      console.error(error.message);
      process.exit(1);
    }
    console.log(`${step}: FAILED ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}

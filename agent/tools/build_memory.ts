import { defineTool } from "eve/tools";
import { z } from "zod";

import { classifyTask, estimateFor, median } from "../../lib/build-timing";
import { isDatabaseEnabled, listBuildTimings } from "../../lib/db";

const RULE =
  "Use these measured results, never a guess. An estimate is the median actual time of finished builds of the same type. " +
  "Inconsistent work and failed builds are not allowed: follow the verified loop, run the checks, and finish only when they pass.";

/**
 * Reads Toby's own record of finished builds, so an estimate before the next
 * build stands on measured history. With an empty store it says so instead of
 * inventing a number.
 */
export default defineTool({
  description:
    "Read Toby's saved build timings from the database before you estimate a build, and use the median actual time for the same task type. " +
    "Call it once per turn, before the plan, then move on to building. " +
    "Returns the estimate, how many finished builds it is based on, the newest rows, and the standing rule. " +
    "Never invent an estimate when the record is empty.",
  inputSchema: z.object({
    prompt: z.string().trim().min(1).max(2000).optional(),
    taskType: z.enum(["build", "repo"]).optional(),
  }),
  async execute({ prompt, taskType }) {
    const type = taskType ?? (prompt === undefined ? "build" : classifyTask(prompt));

    if (!isDatabaseEnabled()) {
      return {
        available: false,
        taskType: type,
        estimateSeconds: null,
        sampleSize: 0,
        recent: [],
        rule: `${RULE} The timer store is not configured on this deployment, so there is no history to read.`,
      };
    }

    try {
      const rows = await listBuildTimings({ limit: 100 });
      const estimate = estimateFor(
        type,
        rows.map((row) => ({ actualSeconds: row.actualSeconds, taskType: row.taskType })),
      );

      return {
        available: true,
        taskType: type,
        estimateSeconds: estimate.estimateSeconds,
        sampleSize: estimate.sampleSize,
        medianActualSeconds: median(rows.map((row) => row.actualSeconds)),
        recent: rows.slice(0, 5).map((row) => ({
          actualSeconds: row.actualSeconds,
          cause: row.cause,
          differenceSeconds: row.differenceSeconds,
          estimateSeconds: row.estimateSeconds,
          taskType: row.taskType,
        })),
        rule: RULE,
      };
    } catch (error) {
      return {
        available: false,
        taskType: type,
        estimateSeconds: null,
        sampleSize: 0,
        recent: [],
        error: error instanceof Error ? error.message : String(error),
        rule: `${RULE} The timer store did not answer, so say the estimate is unavailable instead of guessing.`,
      };
    }
  },
});

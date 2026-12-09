/**
 * The build timer's arithmetic, kept free of React, the database and eve so a
 * plain Node test can check it.
 *
 * Every number here comes from what a run measured: the estimate is the median
 * of earlier finished builds of the same task type, the actual time is read
 * from the turn's own timestamps, and the explanation is built only from the
 * steps that really ran. Nothing is invented to fill a gap; when there is no
 * history the estimate is null and the note says so.
 */

export type TaskType = "build" | "repo";

export type TimingSample = {
  readonly actualSeconds: number;
  readonly taskType: TaskType;
};

export type MeasuredStep = {
  readonly endedAt?: string;
  readonly error?: string;
  readonly label: string;
  readonly name: string;
  readonly startedAt?: string;
  readonly state?: string;
};

export type StepMeasurement = {
  readonly failed: number;
  readonly longest: { readonly label: string; readonly seconds: number } | null;
  readonly retried: number;
  readonly total: number;
};

const REPO_PROMPT = /\b(repo|repository|github|pull request|branch|refactor|bug|regression)\b/i;

/** The same split the receipt uses: work on a repo, or a new build. */
export function classifyTask(prompt: string): TaskType {
  return REPO_PROMPT.test(prompt) ? "repo" : "build";
}

/** The middle value, so one very slow run cannot drag the next estimate. */
export function median(values: readonly number[]): number | null {
  const clean = values.filter((value) => Number.isFinite(value) && value >= 0).sort((a, b) => a - b);
  if (clean.length === 0) return null;
  const middle = Math.floor(clean.length / 2);
  return clean.length % 2 === 0
    ? Math.round((clean[middle - 1]! + clean[middle]!) / 2)
    : clean[middle]!;
}

/**
 * The estimate for the next build of this type, in whole seconds, plus how many
 * finished builds it came from. Null means no finished build of this type is on
 * file yet, so no honest number exists.
 */
export function estimateFor(
  taskType: TaskType,
  samples: readonly TimingSample[],
): { readonly estimateSeconds: number | null; readonly sampleSize: number } {
  const actuals = samples
    .filter((sample) => sample.taskType === taskType)
    .map((sample) => sample.actualSeconds);
  return { estimateSeconds: median(actuals), sampleSize: actuals.length };
}

function secondsBetween(start?: string, end?: string): number | null {
  if (start === undefined || end === undefined) return null;
  const from = Date.parse(start);
  const to = Date.parse(end);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) return null;
  return Math.round((to - from) / 1000);
}

/** What the run's own steps measured: count, failures, retries and the slowest step. */
export function measureSteps(steps: readonly MeasuredStep[]): StepMeasurement {
  let failed = 0;
  let retried = 0;
  let longest: { label: string; seconds: number } | null = null;

  for (const step of steps) {
    const isFailure = step.state === "failed" || step.error !== undefined;
    if (isFailure) failed += 1;
    // A repeat of the same step after a failure is the retry this task counts.
    if (isFailure && steps.filter((other) => other.name === step.name).length > 1) retried += 1;

    const seconds = secondsBetween(step.startedAt, step.endedAt);
    if (seconds !== null && (longest === null || seconds > longest.seconds)) {
      longest = { label: step.label, seconds };
    }
  }

  return { failed, longest, retried, total: steps.length };
}

export function formatSeconds(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return "—";
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest === 0 ? `${minutes}m` : `${minutes}m ${rest}s`;
}

/** "+1m 12s" or "−42s", in the direction of the miss. */
export function formatDifference(differenceSeconds: number): string {
  const sign = differenceSeconds > 0 ? "+" : differenceSeconds < 0 ? "−" : "";
  return `${sign}${formatSeconds(Math.abs(differenceSeconds))}`;
}

export type TimingExplanationInput = {
  readonly actualSeconds: number;
  readonly estimateSeconds: number | null;
  readonly measurement: StepMeasurement;
  /** Actual times of earlier finished runs of this type, for a straight comparison. */
  readonly recentActuals: readonly number[];
  readonly taskType: TaskType;
};

/**
 * Plain words on why the build landed off the estimate, or on the estimate at
 * all. Each clause names something the run measured. When the run gives no
 * cause — no failure, no unusually slow step — it says that instead of making
 * one up.
 */
export function explainTiming(input: TimingExplanationInput): string {
  const { actualSeconds, estimateSeconds, measurement, recentActuals, taskType } = input;
  const kind = taskType === "repo" ? "repo build" : "new build";
  const facts: string[] = [];

  if (measurement.longest !== null) {
    facts.push(
      `the slowest step was "${measurement.longest.label}" at ${formatSeconds(measurement.longest.seconds)}`,
    );
  }
  facts.push(
    `${measurement.total} step${measurement.total === 1 ? "" : "s"} ran` +
      (measurement.failed > 0
        ? `, ${measurement.failed} failed${measurement.retried > 0 ? ` and was retried ${measurement.retried} time${measurement.retried === 1 ? "" : "s"}` : ""}`
        : ", none failed"),
  );
  const detail = `${facts.join("; ")}.`;

  if (estimateSeconds === null) {
    return `No estimate was on file for this ${kind} yet, so there is nothing to compare. It took ${formatSeconds(actualSeconds)}. ${detail}`;
  }

  const difference = actualSeconds - estimateSeconds;
  if (difference === 0) {
    return `It matched the estimate of ${formatSeconds(estimateSeconds)} exactly. ${detail}`;
  }

  const earlier = median(recentActuals);
  const comparison =
    earlier !== null
      ? ` Earlier ${kind}s of this type had a median of ${formatSeconds(earlier)}.`
      : "";

  if (difference < 0) {
    const cause =
      measurement.failed === 0
        ? "No step failed, so nothing was spent on retries"
        : `It still came in early with ${measurement.failed} failed step${measurement.failed === 1 ? "" : "s"}`;
    return `It finished ${formatSeconds(Math.abs(difference))} under the estimate of ${formatSeconds(estimateSeconds)}. ${cause}. ${detail}${comparison}`;
  }

  const cause =
    measurement.failed > 0 || measurement.retried > 0
      ? `${measurement.failed} failed step${measurement.failed === 1 ? "" : "s"}${measurement.retried > 0 ? ` and ${measurement.retried} retr${measurement.retried === 1 ? "y" : "ies"}` : ""} added time`
      : measurement.longest !== null
        ? `the run took more steps than the estimate allowed for`
        : `the run took longer than the estimate allowed for`;
  return `It finished ${formatSeconds(difference)} over the estimate of ${formatSeconds(estimateSeconds)}. ${cause[0]!.toUpperCase()}${cause.slice(1)}. ${detail}${comparison}`;
}

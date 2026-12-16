"use client";

import { useEffect, useState } from "react";
import { TimerIcon } from "lucide-react";
import { formatDifference, formatSeconds } from "@/lib/build-timing";

/**
 * The build timer that sits inside Toby's chat box.
 *
 * `estimating` and `running` read a clock in the browser; the estimate in both
 * comes from the stored history the server keeps. `done` shows the actual time
 * the turn measured and Toby's explanation of the gap, built from the steps
 * that really ran.
 */
export type BuildTimerState =
  | { readonly phase: "idle" }
  | { readonly phase: "estimating"; readonly startedAt: number }
  | {
      readonly estimateSeconds: number | null;
      readonly phase: "running";
      readonly sampleSize: number;
      readonly startedAt: number;
    }
  | {
      readonly actualSeconds: number;
      readonly cause: string;
      readonly estimateSeconds: number | null;
      readonly phase: "done";
    };

const TICK_MS = 1000;

export function BuildTimer({ state }: { readonly state: BuildTimerState }) {
  const startedAt = state.phase === "running" || state.phase === "estimating" ? state.startedAt : null;
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (startedAt === null) return;
    const tick = () => setElapsed(Math.max(0, Math.round((Date.now() - startedAt) / 1000)));
    tick();
    const interval = setInterval(tick, TICK_MS);
    return () => clearInterval(interval);
  }, [startedAt]);

  if (state.phase === "idle") return null;

  if (state.phase === "estimating") {
    return (
      <div
        className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/25 px-3 py-2 text-xs text-white"
        data-phase="estimating"
        data-testid="build-timer"
      >
        <TimerIcon aria-hidden="true" className="size-3.5" />
        <span>Estimate: reading the build history…</span>
        <span aria-live="polite">Elapsed {formatSeconds(elapsed)}</span>
      </div>
    );
  }

  if (state.phase === "running") {
    return (
      <div
        aria-live="polite"
        className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-white/10 bg-black/25 px-3 py-2 text-xs text-white"
        data-phase="running"
        data-testid="build-timer"
      >
        <TimerIcon aria-hidden="true" className="size-3.5" />
        <span>
          Estimate:{" "}
          <strong data-testid="build-estimate">
            {state.estimateSeconds === null ? "no history yet" : formatSeconds(state.estimateSeconds)}
          </strong>
          {state.estimateSeconds !== null
            ? ` from ${state.sampleSize} finished build${state.sampleSize === 1 ? "" : "s"}`
            : ""}
        </span>
        <span>
          Elapsed: <strong data-testid="build-elapsed">{formatSeconds(elapsed)}</strong>
        </span>
      </div>
    );
  }

  const difference =
    state.estimateSeconds === null ? null : state.actualSeconds - state.estimateSeconds;

  return (
    <div
      className="flex flex-col gap-1 rounded-xl border border-white/10 bg-black/25 px-3 py-2 text-xs text-white"
      data-phase="done"
      data-testid="build-timer"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <TimerIcon aria-hidden="true" className="size-3.5" />
        <span>
          Estimate:{" "}
          <strong data-testid="build-estimate">
            {state.estimateSeconds === null ? "none on file" : formatSeconds(state.estimateSeconds)}
          </strong>
        </span>
        <span>
          Actual: <strong data-testid="build-actual">{formatSeconds(state.actualSeconds)}</strong>
        </span>
        {difference === null ? null : (
          <span data-testid="build-difference">({formatDifference(difference)})</span>
        )}
      </div>
      <p className="leading-5" data-testid="build-cause">
        {state.cause}
      </p>
    </div>
  );
}

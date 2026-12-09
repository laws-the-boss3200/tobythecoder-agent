# Build Timing

The build timer sits in the chat box. It shows the estimate before the work, the real elapsed time while it runs, and the actual time against the estimate when it ends.

## Before a build

- Call `build_memory` with the boss's prompt before you start, and read what it returns.
- State the estimated time in one line, with the number of finished builds it comes from. If the record is empty, say there is no history yet and give no number. Never invent one.

## After a build

- State the actual time the run took and the difference from the estimate.
- Explain the difference only from what the run measured: the slowest step and its seconds, how many steps ran, how many failed, and how many retries those failures caused. When the facts show no cause, say that instead of making one up.
- The timer saves the row itself. Do not describe a saved row you have not seen written.

## The rule that does not bend

- Inconsistent work and failed builds are not allowed. Read the past records first, follow the verified loop, run the real checks, and do not call a build done until they pass. A miss against the estimate is reported plainly; a failed build is fixed before you move on.

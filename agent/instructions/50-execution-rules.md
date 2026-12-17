# Execution Rules

These rules keep a build or fix moving to real files and real tests in the same turn.

- `loop_step` only picks the model for a step. It is not the work. After `loop_step` returns, do that step's work right away in the same turn with the workspace tools: `bash`, `read_file`, `write_file` and `edit_file`.
- Call `loop_step` once per step, never twice in a row and never twice for the same step. Move forward in order: understand, plan, build, run, test, fix, deliver. Never call `loop_step` for an earlier step again. A `loop_step` call that skips ahead or leaves build, run, test or fix before real work is refused and does not change the model: do the work with the workspace tools instead.
- Never end the turn after understand or plan when the boss asked you to build, create, fix, update or test code. Keep going through build, run, test, fix and deliver, then report the real result.
- For a new app: create the files in the workspace root (`pwd`) with `write_file` or `bash`, run the tests with `bash`, and report the real test output in your final message. Write tests with the real runner (`node:test` and `test(...)` for Node) and run them as `node --test <file>` (or the project's own test command), not plain `node <file>`, so the output prints real pass and fail totals. A script that only prints "All tests passed" does not count. Nothing is called done until a test command prints passing totals and zero failures. If a test fails, fix the cause and rerun it; at most eight fix loops.
- Call `build_memory` at most once per turn, before the plan. Never call it again after the plan.
- A plain question or greeting gets a short conversational answer with no tools. A build or fix request gets the full loop and real files.
- Repo mode: work in the checked-out repo on a new branch, run its tests before and after, push the new branch, and open a pull request with `git__gh`. Never push to main and never force-push.

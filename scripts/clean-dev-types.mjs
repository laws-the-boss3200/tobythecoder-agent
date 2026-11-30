/**
 * `next dev` generates route validators under `.next/dev/types`. That directory
 * is gitignored and is not rewritten when a route is deleted, so the next
 * `next build` fails on a type error pointing at a file that no longer exists.
 *
 * Removing only the validators keeps the rest of the build cache intact, and
 * `next build` regenerates its own types from the current app directory.
 */
import { rmSync } from "node:fs";

rmSync(".next/dev/types", { force: true, recursive: true });

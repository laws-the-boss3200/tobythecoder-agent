import { isRepoCommandAllowed } from "./repo-guard.ts";

/** The caller fields the GitHub command check reads. */
export interface GitHubSessionAuth {
  readonly authenticator?: unknown;
  readonly attributes?: unknown;
}

/**
 * Access decision for every `git__gh` command.
 *
 * Repo mode starts from a GitHub issue or pull request comment. Only those
 * webhook turns may use the GitHub App installation token, and only for the
 * repository where the comment was posted. A signed-in web session cannot use
 * this token at all. Every command also passes the repo guard: new branch only,
 * never main, never force-push, never merge, and no mutating `gh api`.
 */
export function isGitHubCommandAuthorized(
  argv: readonly string[],
  auth: GitHubSessionAuth | null,
  repository: unknown,
): boolean {
  if (auth === null || typeof auth !== "object") return false;
  if (!isRepoCommandAllowed(argv)) return false;
  if (auth.authenticator !== "github-webhook") return false;

  const attributes = auth.attributes;
  if (attributes === null || typeof attributes !== "object") return false;
  const commentRepo = (attributes as { readonly repository?: unknown }).repository;
  if (typeof commentRepo !== "string" || typeof repository !== "string") return false;
  return repository.toLowerCase() === commentRepo.toLowerCase();
}

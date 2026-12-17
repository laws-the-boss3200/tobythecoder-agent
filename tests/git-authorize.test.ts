import assert from "node:assert/strict";
import { test } from "node:test";

import { isGitHubCommandAuthorized } from "../agent/lib/git-authorize.ts";

const commentAuth = {
  authenticator: "github-webhook",
  attributes: { repository: "laws-the-boss3200/toby-repo-mode-test" },
};
const webAuth = { authenticator: "better-auth", attributes: { repository: "laws-the-boss3200/toby-repo-mode-test" } };
const repo = "laws-the-boss3200/toby-repo-mode-test";

test("a GitHub comment turn can push a new branch and open a pull request on its own repo", () => {
  assert.equal(isGitHubCommandAuthorized(["git", "push", "origin", "fix/add-bug"], commentAuth, repo), true);
  assert.equal(
    isGitHubCommandAuthorized(
      ["gh", "pr", "create", "--title", "Fix", "--body", "Body", "--base", "main", "--head", "fix/add-bug"],
      commentAuth,
      repo,
    ),
    true,
  );
  assert.equal(isGitHubCommandAuthorized(["git", "push", "origin", "fix/add-bug"], commentAuth, repo.toUpperCase()), true);
});

test("a GitHub comment turn cannot act on another repo, without a repo, on main or with gh api writes", () => {
  assert.equal(isGitHubCommandAuthorized(["git", "push", "origin", "fix/a"], commentAuth, "someone/other-repo"), false);
  assert.equal(isGitHubCommandAuthorized(["git", "push", "origin", "fix/a"], commentAuth, null), false);
  assert.equal(isGitHubCommandAuthorized(["git", "push", "origin", "main"], commentAuth, repo), false);
  assert.equal(isGitHubCommandAuthorized(["git", "push", "--force", "origin", "fix/a"], commentAuth, repo), false);
  assert.equal(isGitHubCommandAuthorized(["gh", "pr", "merge", "2"], commentAuth, repo), false);
  assert.equal(isGitHubCommandAuthorized(["gh", "api", "-X", "POST", "repos/o/r/issues", "-f", "title=x"], commentAuth, repo), false);
  assert.equal(isGitHubCommandAuthorized(["gh", "api", "repos/o/r/issues"], commentAuth, repo), true);
});

test("a signed-in web session or missing auth cannot use the app installation token", () => {
  assert.equal(isGitHubCommandAuthorized(["git", "push", "origin", "fix/a"], webAuth, repo), false);
  assert.equal(isGitHubCommandAuthorized(["gh", "pr", "create", "--head", "fix/a"], webAuth, repo), false);
  assert.equal(isGitHubCommandAuthorized(["git", "status"], webAuth, repo), false);
  assert.equal(isGitHubCommandAuthorized(["git", "push", "origin", "fix/a"], null, repo), false);
  assert.equal(isGitHubCommandAuthorized(["git", "push", "origin", "fix/a"], { authenticator: "github-webhook" }, repo), false);
});

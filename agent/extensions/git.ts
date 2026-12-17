import git from "eve/extensions/git";

import { brokerGitHubLease, GITHUB_CONNECTOR } from "../lib/github";
import { isRepoCommandAllowed } from "../lib/repo-guard.ts";

// `authorize` is the only access control. App installation tokens are minted
// per repository through Vercel Connect, so repo turns can push a new branch
// and open a pull request from a GitHub comment as well as from the workspace.
// A turn started from a GitHub comment may only act on the repository where
// the comment was posted. Every command also passes the repo guard: new branch
// only, never main, never force-push, never merge.
export default git({
  github: {
    connector: GITHUB_CONNECTOR,
    broker: brokerGitHubLease,
    principalType: "app",
    authorize: ({ argv, auth, repository }) => {
      if (!(auth !== null && isRepoCommandAllowed(argv))) return false;
      if (auth.authenticator !== "github-webhook") return true;
      const commentRepo = (auth.attributes as { repository?: unknown } | undefined)?.repository;
      if (typeof commentRepo !== "string" || typeof repository !== "string") return false;
      return repository.toLowerCase() === commentRepo.toLowerCase();
    },
  },
});

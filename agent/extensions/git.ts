import git from "eve/extensions/git";

import { isGitHubCommandAuthorized } from "../lib/git-authorize.ts";
import { brokerGitHubLease, GITHUB_CONNECTOR } from "../lib/github";

// `authorize` is the only access control. App installation tokens are minted
// per repository through Vercel Connect for repo turns that start from a GitHub
// comment, and only for the repository where that comment was posted. Signed-in
// web sessions cannot use this token. Every command also passes the repo guard:
// new branch only, never main, never force-push, never merge, no mutating
// `gh api`.
export default git({
  github: {
    connector: GITHUB_CONNECTOR,
    broker: brokerGitHubLease,
    principalType: "app",
    authorize: ({ argv, auth, repository }) =>
      isGitHubCommandAuthorized(argv, auth, repository),
  },
});

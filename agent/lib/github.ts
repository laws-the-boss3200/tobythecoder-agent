import type { GitHubLeaseBroker } from "eve/extensions/git";
import type { SandboxNetworkPolicy } from "eve/sandbox";
import type { VercelSandboxSession } from "eve/sandbox/vercel";

import { sandboxAllowMap } from "./sandbox-limits.ts";

/** Vercel Connect GitHub connector shared by the channel and the `git__gh` tool. */
export const GITHUB_CONNECTOR = process.env.GITHUB_CONNECTOR || "github/tobythecoder-github";

/**
 * Installs the caller's credential lease for an authorized `gh` command, then
 * clears it when called with `null`. The firewall's base allow-list stays in
 * place in both directions: GitHub lease rules are merged on top, never
 * replaced with an allow-everything wildcard.
 */
export const brokerGitHubLease: GitHubLeaseBroker = async (sandbox, rules) => {
  if (!("setNetworkPolicy" in sandbox)) {
    throw new Error("GitHub credential leases require a sandbox with a mutable network policy.");
  }
  const policy = {
    allow: {
      ...sandboxAllowMap(),
      ...(rules ?? {}),
    },
  } as SandboxNetworkPolicy;
  await (sandbox as VercelSandboxSession).setNetworkPolicy(policy);
};

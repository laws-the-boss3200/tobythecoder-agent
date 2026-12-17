/**
 * Command-level repo safety. `github.authorize` runs before every `gh` command,
 * so this is the hard stop that keeps work on a new branch: it refuses pushes
 * to main/master (and HEAD or globs that could resolve to them), force pushes,
 * branch-less pushes, PRs without an explicit safe --head, PR merges, and
 * repository writes through `gh api`.
 */

const PROTECTED_BRANCHES = new Set(["main", "master", "trunk"]);

export type RepoCommandDecision =
  | { readonly allowed: true }
  | { readonly allowed: false; readonly reason: string };

const ALLOW: RepoCommandDecision = { allowed: true };
const deny = (reason: string): RepoCommandDecision => ({ allowed: false, reason });

/** Branch name without `refs/heads/` and lower-cased for comparison. */
export function normalizeBranchName(ref: string): string {
  let name = ref.trim().replace(/^\+/, "");
  if (name.startsWith("refs/heads/")) name = name.slice("refs/heads/".length);
  return name.toLowerCase();
}

export function isProtectedBranch(ref: string): boolean {
  const name = normalizeBranchName(ref);
  return (
    name.length === 0 ||
    PROTECTED_BRANCHES.has(name) ||
    name === "head" ||
    name === "@" ||
    name.includes("*") ||
    name.includes("?") ||
    name.includes("[")
  );
}

function optionValues(argv: readonly string[], names: readonly string[]): string[] {
  const values: string[] = [];
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]!;
    for (const name of names) {
      if (token === name) {
        const next = argv[index + 1];
        if (next !== undefined && !next.startsWith("-")) values.push(next);
      } else if (token.startsWith(`${name}=`)) {
        values.push(token.slice(name.length + 1));
      } else if (name.length === 2 && token.startsWith(name) && token.length > 2 && !token.startsWith("--")) {
        values.push(token.slice(name.length));
      }
    }
  }
  return values;
}

function hasFlag(argv: readonly string[], names: readonly string[]): boolean {
  return argv.some((token) => names.some((name) => token === name || token.startsWith(`${name}=`)));
}

function positionalAfter(argv: readonly string[], start: number): string[] {
  const positional: string[] = [];
  const optionsWithValue = new Set([
    "-o",
    "--push-option",
    "--receive-pack",
    "--exec",
    "--repo",
    "-C",
  ]);
  let afterDoubleDash = false;
  for (let index = start; index < argv.length; index += 1) {
    const token = argv[index]!;
    if (!afterDoubleDash && token === "--") {
      afterDoubleDash = true;
      continue;
    }
    if (!afterDoubleDash && token.startsWith("-")) {
      if (optionsWithValue.has(token)) index += 1;
      continue;
    }
    positional.push(token);
  }
  return positional;
}

function checkPush(argv: readonly string[], start: number): RepoCommandDecision {
  if (
    hasFlag(argv, [
      "-f",
      "--force",
      "--force-with-lease",
      "--force-if-includes",
    ])
  ) {
    return deny("Force-pushing is not allowed. Push a new branch normally.");
  }
  if (hasFlag(argv, ["--all", "--mirror", "--branches"])) {
    return deny("Pushing every branch at once is not allowed. Push one new branch explicitly.");
  }

  const positional = positionalAfter(argv, start);
  const refspecs = positional.slice(1);
  if (refspecs.length === 0) {
    return deny("Name the remote and the new branch explicitly, for example: git push origin fix/my-change.");
  }

  for (const raw of refspecs) {
    const refspec = raw.trim();
    if (refspec.length === 0) return deny("An empty refspec is not allowed.");
    if (refspec.startsWith("+")) {
      return deny("Force-pushing is not allowed. Push a new branch normally.");
    }
    if (refspec.startsWith("refs/tags/")) continue;

    const colon = refspec.indexOf(":");
    const source = colon >= 0 ? refspec.slice(0, colon) : refspec;
    const destination = colon >= 0 ? refspec.slice(colon + 1) || source : source;
    const dest = normalizeBranchName(destination);

    if (destination.startsWith("refs/") && !destination.startsWith("refs/heads/")) {
      // Tags and other non-branch refs cannot move main.
      continue;
    }
    if (isProtectedBranch(destination)) {
      return deny(
        `Refused to push to protected branch "${destination}". Work on a new branch and open a pull request.`,
      );
    }
    if (source === "" || dest.length === 0) {
      return deny("A push needs an explicit new branch name.");
    }
  }

  return ALLOW;
}

function findGitSubcommand(argv: readonly string[]): { start: number; subcommand: string } | null {
  const globalWithValue = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace", "--exec-path"]);
  for (let index = 1; index < argv.length; index += 1) {
    const token = argv[index]!;
    if (globalWithValue.has(token)) {
      index += 1;
      continue;
    }
    if (token.startsWith("-")) continue;
    return { start: index + 1, subcommand: token };
  }
  return null;
}

function apiEndpoint(argv: readonly string[]): string {
  const optionsWithValue = new Set([
    "-X",
    "--method",
    "-H",
    "--header",
    "-f",
    "--field",
    "-F",
    "--raw-field",
    "--input",
    "-q",
    "--jq",
    "-t",
    "--template",
    "--preview",
    "--hostname",
    "--cache",
  ]);
  for (let index = 2; index < argv.length; index += 1) {
    const token = argv[index]!;
    if (token.startsWith("-")) {
      if (optionsWithValue.has(token)) index += 1;
      continue;
    }
    return token;
  }
  return "";
}

function checkGh(argv: readonly string[]): RepoCommandDecision {
  const subcommand = argv[1] ?? "";
  const action = argv[2] ?? "";

  if (subcommand === "pr" && action === "create") {
    const heads = optionValues(argv.slice(3), ["--head", "-H"]);
    if (heads.length === 0) {
      return deny(
        "Create the pull request with an explicit --head <new-branch> so the source branch cannot be main.",
      );
    }
    for (const head of heads) {
      const branch = head.includes(":") ? head.slice(head.lastIndexOf(":") + 1) : head;
      if (isProtectedBranch(branch)) {
        return deny(`Refused a pull request whose head is protected branch "${head}".`);
      }
    }
    return ALLOW;
  }

  if (subcommand === "pr" && action === "merge") {
    return deny("Merging a pull request is left to a person. Open the PR and stop there.");
  }

  if (subcommand === "repo" && action === "sync") {
    return deny("Syncing a repository can move main. Fetch and open a pull request instead.");
  }

  if (subcommand === "api") {
    const method = optionValues(argv.slice(2), ["-X", "--method"]).at(-1)?.toUpperCase();
    const hasFields = hasFlag(argv.slice(2), ["-f", "--field", "-F", "--raw-field", "--input"]);
    const mutating = (method !== undefined && !["GET", "HEAD"].includes(method)) || (method === undefined && hasFields);
    if (mutating) {
      const endpoint = apiEndpoint(argv);
      const repositoryWrite = [
        /\/git\/refs\b/i,
        /\/git\/trees\b/i,
        /\/git\/commits\b/i,
        /\/contents\b/i,
        /\/merges\b/i,
        /\/pulls(?:\/\d+\/merge)?\b/i,
      ].some((pattern) => pattern.test(endpoint));
      if (/(?:^|\/)repos\//i.test(endpoint) && repositoryWrite) {
        return deny(
          "Do not write to repository refs, contents or pull requests through gh api. Use git on a new branch and gh pr create.",
        );
      }
    }
    return ALLOW;
  }

  return ALLOW;
}

function checkSignedCommit(argv: readonly string[]): RepoCommandDecision {
  const branches = optionValues(argv.slice(1), ["--branch"]);
  if (branches.length === 0) {
    return deny("gh-signed-commit needs an explicit --branch <new-branch>.");
  }
  for (const branch of branches) {
    if (isProtectedBranch(branch)) {
      return deny(`Refused a signed commit on protected branch "${branch}".`);
    }
  }
  return ALLOW;
}

/** Decides whether one parsed gh / git / gh-signed-commit command may run. */
export function evaluateRepoCommand(argv: readonly string[]): RepoCommandDecision {
  const executable = argv[0] ?? "";
  if (executable === "git") {
    const found = findGitSubcommand(argv);
    if (found?.subcommand === "push") return checkPush(argv, found.start);
    return ALLOW;
  }
  if (executable === "gh-signed-commit") return checkSignedCommit(argv);
  if (executable === "gh") return checkGh(argv);
  return ALLOW;
}

export function isRepoCommandAllowed(argv: readonly string[]): boolean {
  return evaluateRepoCommand(argv).allowed;
}

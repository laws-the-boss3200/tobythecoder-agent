/**
 * Talks to GitHub to prove a repository exists before it is stored. Public repos
 * answer without a credential; a `GITHUB_TOKEN` widens that to repos the token
 * can see, which is what a private project needs. Nothing is stored on a guess:
 * a repo GitHub does not return is refused with GitHub's own status.
 */

export type GitHubRepo = {
  readonly defaultBranch: string | null;
  readonly description: string | null;
  readonly fullName: string;
  readonly htmlUrl: string;
  readonly language: string | null;
  readonly name: string;
  readonly owner: string;
  readonly private: boolean;
  readonly pushedAt: string | null;
  readonly repoId: string;
};

export type RepoLookup =
  | { readonly ok: true; readonly repo: GitHubRepo }
  | { readonly ok: false; readonly reason: string; readonly status: number };

const REPO_INPUT = /^(?:https:\/\/github\.com\/)?([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/;

/** "owner/name" or a github.com URL to owner and name, or null for anything else. */
export function parseRepoInput(value: string): { readonly name: string; readonly owner: string } | null {
  const match = REPO_INPUT.exec(value.trim());
  if (match === null) return null;
  const owner = match[1]!;
  const name = match[2]!;
  // GitHub names never start with a dot or dash; ".." must not reach a URL path.
  if (name.startsWith(".") || name.startsWith("-") || owner.startsWith("-")) return null;
  return { name, owner };
}

export async function fetchRepo(owner: string, name: string): Promise<RepoLookup> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "tobythecoder-storage",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  const token = process.env.GITHUB_TOKEN?.trim();
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`,
      { headers, signal: AbortSignal.timeout(10_000) },
    );
  } catch {
    return { ok: false, reason: "GitHub did not answer in time.", status: 504 };
  }

  if (response.status === 404) {
    return {
      ok: false,
      reason:
        "GitHub says this repository does not exist, or it is private and no GITHUB_TOKEN is set on this deployment.",
      status: 422,
    };
  }
  if (response.status === 403 || response.status === 429) {
    return { ok: false, reason: "GitHub is rate limiting this deployment. Try again in a minute.", status: 503 };
  }
  if (!response.ok) {
    return { ok: false, reason: `GitHub answered ${response.status}.`, status: 502 };
  }

  const body = (await response.json().catch(() => null)) as
    | {
        default_branch?: unknown;
        description?: unknown;
        full_name?: unknown;
        html_url?: unknown;
        id?: unknown;
        language?: unknown;
        name?: unknown;
        owner?: { login?: unknown };
        private?: unknown;
        pushed_at?: unknown;
      }
    | null;

  if (
    body === null ||
    typeof body.id !== "number" ||
    typeof body.full_name !== "string" ||
    typeof body.html_url !== "string" ||
    typeof body.owner?.login !== "string" ||
    typeof body.name !== "string"
  ) {
    return { ok: false, reason: "GitHub returned a repository this app could not read.", status: 502 };
  }

  return {
    ok: true,
    repo: {
      defaultBranch: typeof body.default_branch === "string" ? body.default_branch : null,
      description: typeof body.description === "string" ? body.description : null,
      fullName: body.full_name,
      htmlUrl: body.html_url,
      language: typeof body.language === "string" ? body.language : null,
      name: body.name,
      owner: body.owner.login,
      private: body.private === true,
      pushedAt: typeof body.pushed_at === "string" ? body.pushed_at : null,
      repoId: String(body.id),
    },
  };
}

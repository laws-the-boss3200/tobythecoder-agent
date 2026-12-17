import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveCaller } from "@/lib/api-auth";
import { isDatabaseEnabled, listConnectedReposForUser, saveConnectedRepo } from "@/lib/db";
import { fetchRepo, parseRepoInput } from "@/lib/github-repo";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const connectInput = z.object({ repo: z.string().trim().min(3).max(300) }).strict();

/** This account's repos stored in the storage centre. */
export async function GET(request: Request) {
  const caller = await resolveCaller(request);
  if (!caller) return NextResponse.json({ error: "Sign in to read the storage centre." }, { status: 401 });
  if (!isDatabaseEnabled()) {
    return NextResponse.json({ error: "The storage centre is not configured." }, { status: 503 });
  }

  try {
    return NextResponse.json({ repos: await listConnectedReposForUser(caller.email, 100) });
  } catch (error) {
    logger.error("Unable to read connected repos", { error: (error as Error | undefined)?.message });
    return NextResponse.json({ error: "Unable to read connected repos." }, { status: 503 });
  }
}

/**
 * Connects one GitHub repo. GitHub itself is asked first: a repo it does not
 * return is refused, so the store only holds real repositories.
 */
export async function POST(request: Request) {
  const caller = await resolveCaller(request);
  if (!caller) return NextResponse.json({ error: "Sign in to connect a repo." }, { status: 401 });
  if (!isDatabaseEnabled()) {
    return NextResponse.json({ error: "The storage centre is not configured." }, { status: 503 });
  }

  const parsed = connectInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a repository as owner/name." }, { status: 400 });
  }

  const target = parseRepoInput(parsed.data.repo);
  if (target === null) {
    return NextResponse.json(
      { error: "That is not a GitHub repository. Use owner/name, for example laws-the-boss3200/tobythecoder-agent." },
      { status: 400 },
    );
  }

  const lookup = await fetchRepo(target.owner, target.name);
  if (!lookup.ok) {
    return NextResponse.json({ error: lookup.reason }, { status: lookup.status });
  }

  try {
    const repo = await saveConnectedRepo({
      connectedBy: caller.email,
      defaultBranch: lookup.repo.defaultBranch,
      description: lookup.repo.description,
      fullName: lookup.repo.fullName,
      htmlUrl: lookup.repo.htmlUrl,
      language: lookup.repo.language,
      name: lookup.repo.name,
      owner: lookup.repo.owner,
      private: lookup.repo.private,
      pushedAt: lookup.repo.pushedAt,
      repoId: lookup.repo.repoId,
    });
    return NextResponse.json({ repo }, { status: 201 });
  } catch (error) {
    logger.error("Unable to store a connected repo", { error: (error as Error | undefined)?.message });
    return NextResponse.json({ error: "The storage centre did not accept that repo." }, { status: 503 });
  }
}

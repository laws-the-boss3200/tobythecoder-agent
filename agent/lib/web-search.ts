import { createGateway, generateText } from "ai";

import { applyCallLimits } from "./spend-limits.ts";

/**
 * Web search for every model, including the Groq chat answer.
 *
 * Eve's own `web_search` runs inside the AI Gateway, so eve offers it to
 * gateway models only: a direct Groq model gets no web search at all. This
 * module keeps web search working for chat anyway. It asks the gateway's search
 * provider for the pages, then returns a short grounded answer with the links.
 *
 * The two paths stay separate, which is the point: the chat answer still comes
 * from Groq, and the search still runs on the gateway, where search lives. A
 * chat turn that needs the current web calls `search_web` once.
 *
 * The call goes through `applyCallLimits()`, so it carries an output cap and a
 * trimmed history like every other model call.
 */

/** The cheap gateway model that runs the search and writes the short answer. */
export const WEB_SEARCH_MODEL = "openai/gpt-5-mini";

/** One search answer is a summary with links, so it is capped hardest. */
export const WEB_SEARCH_MAX_OUTPUT_TOKENS = 900;

/** A stalled search is abandoned, so the chat answer can go on without it. */
export const WEB_SEARCH_TIMEOUT_MS = 60_000;

/** The name the model calls. */
export const WEB_SEARCH_TOOL_NAME = "search_web";

/** What one search returns to the model. */
export interface WebSearchOutcome {
  readonly query: string;
  readonly answer: string;
  readonly sources: string[];
}

/** The part of one search that a test can replace. */
export type WebSearchRunner = (query: string) => Promise<{ answer: string; sources: string[] }>;

/** The instruction the searching model gets, with the query appended. */
export const WEB_SEARCH_INSTRUCTIONS =
  "Search the web and answer in at most 120 words. State the facts with their source links. " +
  "If the search finds nothing useful, say so plainly.";

/** The gateway address: the provider default, unless a local run overrides it. */
export function gatewayBaseUrl(): string | undefined {
  return process.env.AI_GATEWAY_BASE_URL?.trim() || undefined;
}

/** Every link in a text, without duplicates. */
function linksIn(text: string): string[] {
  const found = text.match(/https?:\/\/[^\s"'<>)\]]+/g) ?? [];
  return [...new Set(found.map((link) => link.replace(/[.,;:]+$/, "")))].slice(0, 10);
}

/**
 * Runs one search on the gateway: the provider's search tool plus a cheap model
 * that reads the results. Throws when the gateway refuses, so the caller shows
 * a clear line instead of an invented answer.
 */
export async function runGatewaySearch(query: string): Promise<{ answer: string; sources: string[] }> {
  const gateway = createGateway(
    gatewayBaseUrl() === undefined ? {} : { baseURL: gatewayBaseUrl() as string },
  );

  const limits = applyCallLimits(
    { prompt: [{ content: `${WEB_SEARCH_INSTRUCTIONS}\n\nQuery: ${query}`, role: "user" }] },
    null,
    WEB_SEARCH_MAX_OUTPUT_TOKENS,
  );

  const result = await generateText({
    abortSignal: AbortSignal.timeout(WEB_SEARCH_TIMEOUT_MS),
    maxOutputTokens: limits.maxOutputTokens,
    model: gateway(WEB_SEARCH_MODEL),
    prompt: limits.prompt as never,
    tools: { [WEB_SEARCH_TOOL_NAME]: gateway.tools.parallelSearch() },
  });

  const answer = result.text.trim();
  if (answer === "") throw new Error("The web search returned no answer.");

  // Links the answer cites, plus any link the provider returned as a source.
  const toolText = JSON.stringify((result as { steps?: unknown }).steps ?? []);

  return { answer, sources: linksIn(`${answer} ${toolText}`) };
}

/** One search for the model to read: the query, the short answer and its links. */
export async function searchTheWeb(
  query: string,
  run: WebSearchRunner = runGatewaySearch,
): Promise<WebSearchOutcome> {
  const trimmed = query.trim();
  if (trimmed === "") throw new Error("The search query is empty.");

  const { answer, sources } = await run(trimmed);
  return { answer, query: trimmed, sources };
}

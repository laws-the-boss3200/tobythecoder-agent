import { defineTool } from "eve/tools";
import { z } from "zod";

import { searchTheWeb } from "../lib/web-search.ts";

// Web search that works on every model, chat included.
//
// eve's own `web_search` runs inside the AI Gateway, so eve leaves it out of a
// call to a direct model such as Groq's. This tool runs in Toby's process
// instead, and asks the gateway for the pages, so the Groq chat answer can still
// search the web. The two paths stay separate: Groq answers, the gateway
// searches.
export default defineTool({
  description:
    "Search the web and get a short, sourced answer. Use it when the reply needs current facts: " +
    "news, prices, releases, today's state of a project, or anything after the model's knowledge cutoff. " +
    "Returns the query, the answer and the source links. " +
    "If the search cannot run, returns an error line, and you say the search failed instead of guessing.",
  inputSchema: z.object({
    query: z.string().trim().min(2).max(300).describe("What to search for, in plain words."),
  }),
  async execute({ query }) {
    try {
      return await searchTheWeb(query);
    } catch (error) {
      return {
        answer: "",
        error: error instanceof Error ? error.message : String(error),
        query,
        sources: [],
      };
    }
  },
});

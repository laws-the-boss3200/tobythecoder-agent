import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

import {
  WEB_SEARCH_MAX_OUTPUT_TOKENS,
  WEB_SEARCH_MODEL,
  WEB_SEARCH_TOOL_NAME,
  gatewayBaseUrl,
  searchTheWeb,
} from "../agent/lib/web-search.ts";

test("names the gateway model, the cap and the tool", () => {
  assert.equal(WEB_SEARCH_MODEL, "openai/gpt-5-mini");
  assert.equal(WEB_SEARCH_MAX_OUTPUT_TOKENS, 900);
  assert.equal(WEB_SEARCH_TOOL_NAME, "search_web");
});

test("a search passes the trimmed query and returns the answer with its links", async () => {
  const asked: string[] = [];
  const outcome = await searchTheWeb("  latest next.js release  ", async (query) => {
    asked.push(query);
    return { answer: "Next 16 is out (https://nextjs.org/blog).", sources: ["https://nextjs.org/blog"] };
  });

  assert.deepEqual(asked, ["latest next.js release"], "the model's words reach the search once, trimmed");
  assert.equal(outcome.query, "latest next.js release");
  assert.match(outcome.answer, /Next 16 is out/);
  assert.deepEqual(outcome.sources, ["https://nextjs.org/blog"]);
});

test("an empty query never reaches the gateway", async () => {
  let called = false;
  await assert.rejects(
    () =>
      searchTheWeb("   ", async () => {
        called = true;
        return { answer: "nothing", sources: [] };
      }),
    /search query is empty/,
  );
  assert.equal(called, false, "no paid call for an empty query");
});

test("a failed search is raised, so the tool can say it failed", async () => {
  await assert.rejects(
    () =>
      searchTheWeb("anything", async () => {
        throw new Error("gateway refused the key with 401");
      }),
    /gateway refused the key with 401/,
  );
});

test("the gateway address is the provider default unless a local run overrides it", () => {
  const previous = process.env.AI_GATEWAY_BASE_URL;
  delete process.env.AI_GATEWAY_BASE_URL;
  assert.equal(gatewayBaseUrl(), undefined, "production uses the provider's own address");

  process.env.AI_GATEWAY_BASE_URL = "http://127.0.0.1:4000/v1";
  assert.equal(gatewayBaseUrl(), "http://127.0.0.1:4000/v1");

  if (previous === undefined) delete process.env.AI_GATEWAY_BASE_URL;
  else process.env.AI_GATEWAY_BASE_URL = previous;
});

test("the search spends no daily message and carries no key of its own", async () => {
  const source = await readFile(new URL("../agent/lib/web-search.ts", import.meta.url), "utf8");

  assert.ok(source.includes("applyCallLimits"), "the search keeps the shared call limits");
  assert.ok(!source.includes("takeDailyChatMessage"), "a search does not spend a user message");
  assert.ok(!source.includes("chat-quota"));
  assert.ok(!/(vck_|gsk_)[A-Za-z0-9]/.test(source), "no key is written into the source");
});

import assert from "node:assert/strict";
import { test } from "node:test";

import {
  REQUESTY_BASE_URL,
  ROUTER_MODEL_IDS,
  requestyBaseUrl,
  requestyIsConfigured,
  requestyModel,
  resetRequestyReports,
  routerModelId,
} from "../agent/lib/requesty.ts";

/** One complete chat answer, in the shape the router sends back. */
function answer(text: string) {
  return new Response(
    JSON.stringify({
      choices: [{ finish_reason: "stop", message: { content: text, role: "assistant" } }],
      usage: { completion_tokens: 1, prompt_tokens: 2, total_tokens: 3 },
    }),
    { status: 200 },
  );
}

/** A stand-in for the gateway model the router falls back to. */
function backup(seen: string[]) {
  return {
    async doGenerate() {
      seen.push("gateway");
      return { content: [{ text: "from gateway", type: "text" }], finishReason: { unified: "stop" }, warnings: [] };
    },
    async doStream() {
      seen.push("gateway-stream");
      return { stream: "gateway" };
    },
  };
}

const prompt = [{ role: "user", content: [{ type: "text", text: "say ready" }] }];

test("every mapped id is a router id, and an unknown id keeps its name", () => {
  assert.equal(routerModelId("openai/gpt-5.1-codex"), "openai/gpt-5.3-codex");
  assert.equal(routerModelId("openai/gpt-5.1-thinking"), "openai/gpt-5.5");
  assert.equal(routerModelId("anthropic/claude-opus-4.5"), "anthropic/claude-opus-5");
  assert.equal(routerModelId("anthropic/claude-sonnet-4.5"), "anthropic/claude-sonnet-5");
  assert.equal(routerModelId("openai/gpt-5-mini"), "openai/gpt-5-mini");
  assert.equal(routerModelId("vendor/new-model"), "vendor/new-model");

  for (const id of Object.values(ROUTER_MODEL_IDS)) assert.match(id, /^[a-z0-9-]+\/.+$/);
});

test("the base URL is the router unless a local run overrides it", () => {
  assert.equal(REQUESTY_BASE_URL, "https://router.requesty.ai/v1");

  const previous = process.env.AI_BASE_URL;
  try {
    delete process.env.AI_BASE_URL;
    assert.equal(requestyBaseUrl(), "https://router.requesty.ai/v1");
    process.env.AI_BASE_URL = "https://proxy.example/v1/";
    assert.equal(requestyBaseUrl(), "https://proxy.example/v1");
  } finally {
    if (previous === undefined) delete process.env.AI_BASE_URL;
    else process.env.AI_BASE_URL = previous;
  }
});

test("a set key makes the router the main provider", () => {
  const previousRouter = process.env.REQUESTY_API_KEY;
  const previousGeneric = process.env.AI_API_KEY;

  try {
    delete process.env.REQUESTY_API_KEY;
    delete process.env.AI_API_KEY;
    assert.equal(requestyIsConfigured(), false);
    process.env.AI_API_KEY = "generic-key";
    assert.equal(requestyIsConfigured(), true);
    process.env.REQUESTY_API_KEY = "router-key";
    assert.equal(requestyIsConfigured(), true);
  } finally {
    if (previousRouter === undefined) delete process.env.REQUESTY_API_KEY;
    else process.env.REQUESTY_API_KEY = previousRouter;
    if (previousGeneric === undefined) delete process.env.AI_API_KEY;
    else process.env.AI_API_KEY = previousGeneric;
  }
});

test("an answer comes back from the router, under the id the router serves", async () => {
  resetRequestyReports();
  const calls: { url: string; body: Record<string, unknown>; auth: string | null }[] = [];

  const model = requestyModel("openai/gpt-5.1-codex", {
    apiKey: "router-key",
    baseUrl: "https://router.example/v1",
    fallback: () => backup([]),
    fetch: (async (url: string, init: RequestInit) => {
      calls.push({
        auth: (init.headers as Record<string, string>).authorization ?? null,
        body: JSON.parse(String(init.body)),
        url,
      });
      return answer("ready");
    }) as unknown as typeof fetch,
  });

  const result = (await model.doGenerate({ prompt })) as {
    content: { text?: string }[];
    finishReason: { unified: string };
  };

  assert.equal(calls.length, 1, "the router answered, so nothing else was called");
  assert.equal(calls[0].url, "https://router.example/v1/chat/completions");
  assert.equal(calls[0].auth, "Bearer router-key");
  assert.equal(calls[0].body.model, "openai/gpt-5.3-codex", "the router is asked for a model it lists");
  assert.equal(result.content[0].text, "ready");
  assert.equal(result.finishReason.unified, "stop");
});

test("a refused router call is answered by the gateway for the same turn", async () => {
  resetRequestyReports();
  const seen: string[] = [];
  const warnings: string[] = [];
  const originalWarn = console.warn;
  console.warn = (message?: unknown) => {
    warnings.push(String(message));
  };

  try {
    const model = requestyModel("openai/gpt-5.1-codex", {
      apiKey: "router-key",
      baseUrl: "https://router.example/v1",
      fallback: () => backup(seen),
      fetch: (async () =>
        new Response('{"error":{"message":"Your organization\'s balance is too low"}}', {
          status: 402,
        })) as unknown as typeof fetch,
    });

    const result = (await model.doGenerate({ prompt })) as { content: { text?: string }[] };

    assert.deepEqual(seen, ["gateway"], "the gateway answered the call");
    assert.equal(result.content[0].text, "from gateway");
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /fell back to the AI Gateway: the router account has no balance/);

    // The second failure inside the minute is not logged again.
    await model.doGenerate({ prompt });
    assert.equal(warnings.length, 1, "one report a minute, not one per call");
  } finally {
    console.warn = originalWarn;
    resetRequestyReports();
  }
});

test("a stream that cannot open falls back before the first token", async () => {
  resetRequestyReports();
  const seen: string[] = [];
  const originalWarn = console.warn;
  console.warn = () => {};

  try {
    const model = requestyModel("anthropic/claude-sonnet-4.5", {
      apiKey: "router-key",
      baseUrl: "https://router.example/v1",
      fallback: () => backup(seen),
      fetch: (async () => new Response("upstream error", { status: 503 })) as unknown as typeof fetch,
    });

    const result = (await model.doStream({ prompt })) as { stream: string };

    assert.deepEqual(seen, ["gateway-stream"]);
    assert.equal(result.stream, "gateway");
  } finally {
    console.warn = originalWarn;
    resetRequestyReports();
  }
});

test("no router key sends the call straight to the gateway", async () => {
  resetRequestyReports();
  const previousRouter = process.env.REQUESTY_API_KEY;
  const previousGeneric = process.env.AI_API_KEY;
  const seen: string[] = [];
  const originalWarn = console.warn;
  console.warn = () => {};

  try {
    delete process.env.REQUESTY_API_KEY;
    delete process.env.AI_API_KEY;

    const model = requestyModel("openai/gpt-5-mini", { fallback: () => backup(seen) });
    await model.doGenerate({ prompt });

    assert.deepEqual(seen, ["gateway"], "no key, no router call");
  } finally {
    console.warn = originalWarn;
    if (previousRouter === undefined) delete process.env.REQUESTY_API_KEY;
    else process.env.REQUESTY_API_KEY = previousRouter;
    if (previousGeneric === undefined) delete process.env.AI_API_KEY;
    else process.env.AI_API_KEY = previousGeneric;
    resetRequestyReports();
  }
});

test("a cancelled call is never retried on the gateway", async () => {
  resetRequestyReports();
  const seen: string[] = [];
  const controller = new AbortController();
  controller.abort();

  const model = requestyModel("openai/gpt-5.1-codex", {
    apiKey: "router-key",
    baseUrl: "https://router.example/v1",
    fallback: () => backup(seen),
    fetch: (async (_url: string, init: RequestInit) => {
      if ((init.signal as AbortSignal).aborted) throw Object.assign(new Error("stopped"), { name: "AbortError" });
      return answer("ready");
    }) as unknown as typeof fetch,
  });

  await assert.rejects(() => model.doGenerate({ prompt, abortSignal: controller.signal }), /stopped/);
  assert.deepEqual(seen, [], "an abort is the caller's decision");
});

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";

import {
  GROQ_BASE_URL,
  GROQ_CHAT_MODEL,
  GROQ_CHAT_MODEL_ID,
  beginGroqTurn,
  groqChatModel,
  groqIsConfigured,
  resetGroqTurns,
} from "../agent/lib/groq-chat.ts";
import { guardedProvider } from "../agent/lib/guarded-gateway.ts";
import {
  CHAT_MAX_OUTPUT_TOKENS,
  HISTORY_MAX_MESSAGES,
  type ModelMessageLike,
} from "../agent/lib/spend-limits.ts";

/** What a fake Groq server received. */
type RecordedBody = {
  model: string;
  messages: { role: string; content: string | null; tool_calls?: unknown[] }[];
  max_completion_tokens: number;
  stream?: boolean;
  tools?: { type: string; function: { name: string } }[];
};

/** A conversation longer than the history budget, as an eve prompt. */
function history(count: number, chars: number): ModelMessageLike[] {
  return [
    { role: "system", content: "You are Toby." },
    ...Array.from({ length: count }, (_, index) => ({
      role: index % 2 === 0 ? "user" : "assistant",
      content: `message ${index} ${"x".repeat(chars)}`,
    })),
  ];
}

/** A fake Groq: it records each body, then answers with the handler. */
async function fakeGroq(
  handler: (body: RecordedBody, response: ServerResponse) => void,
): Promise<{ urls: string; requests: RecordedBody[]; close: () => Promise<void> }> {
  const requests: RecordedBody[] = [];

  const server = createServer((request, response) => {
    let raw = "";
    request.on("data", (chunk: Buffer) => {
      raw += chunk.toString("utf8");
    });
    request.on("end", () => {
      const body = JSON.parse(raw === "" ? "{}" : raw) as RecordedBody;
      requests.push(body);
      handler(body, response);
    });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;

  return {
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
    requests,
    urls: `http://127.0.0.1:${port}/openai/v1`,
  };
}

/** One server-sent event per line, then `[DONE]`. */
function sendSse(response: ServerResponse, events: readonly unknown[]): void {
  response.writeHead(200, { "content-type": "text/event-stream" });
  for (const event of events) response.write(`data: ${JSON.stringify(event)}\n\n`);
  response.end("data: [DONE]\n\n");
}

/** A complete answer. */
function sendJson(response: ServerResponse, body: unknown): void {
  response.writeHead(200, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

/** Reads a model's stream to the end. */
async function collect(stream: ReadableStream<unknown>): Promise<Record<string, unknown>[]> {
  const parts: Record<string, unknown>[] = [];
  for await (const part of stream) parts.push(part as Record<string, unknown>);
  return parts;
}

/** The text of a stream, joined. */
function textOf(parts: readonly Record<string, unknown>[]): string {
  return parts
    .filter((part) => part.type === "text-delta")
    .map((part) => String(part.delta))
    .join("");
}

/** A gateway model that records its use, so a fallback is visible. */
function fakeGatewayModel() {
  const calls: string[] = [];
  const model = {
    modelId: "gateway-model",
    provider: "gateway",
    specificationVersion: "v4" as const,
    supportedUrls: {},
    async doGenerate() {
      calls.push("doGenerate");
      return { content: [{ text: "gateway", type: "text" }], finishReason: "stop", usage: {}, warnings: [] };
    },
    async doStream() {
      calls.push("doStream");
      return {
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue({ id: "t", type: "text-start" });
            controller.enqueue({ delta: "gateway", id: "t", type: "text-delta" });
            controller.enqueue({ id: "t", type: "text-end" });
            controller.enqueue({ finishReason: "stop", type: "finish", usage: {} });
            controller.close();
          },
        }),
      };
    },
  };

  return { calls, model };
}

/** Collects console.warn lines so a test can count them. */
function captureWarnings(): { lines: string[]; restore: () => void } {
  const lines: string[] = [];
  const original = console.warn;
  console.warn = (...args: unknown[]) => {
    lines.push(args.map((arg) => String(arg)).join(" "));
  };
  return {
    lines,
    restore: () => {
      console.warn = original;
    },
  };
}

/** Runs `body` with a Groq key and a base URL, then restores both. */
async function withGroqEnv<T>(baseUrl: string, key: string | undefined, body: () => Promise<T>): Promise<T> {
  const previousUrl = process.env.GROQ_BASE_URL;
  const previousKey = process.env.GROQ_API_KEY;

  process.env.GROQ_BASE_URL = baseUrl;
  if (key === undefined) delete process.env.GROQ_API_KEY;
  else process.env.GROQ_API_KEY = key;

  try {
    return await body();
  } finally {
    if (previousUrl === undefined) delete process.env.GROQ_BASE_URL;
    else process.env.GROQ_BASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = previousKey;
  }
}

test("the named constants are the Groq address and model", () => {
  assert.equal(GROQ_BASE_URL, "https://api.groq.com/openai/v1");
  assert.equal(GROQ_CHAT_MODEL, "openai/gpt-oss-120b");
  assert.equal(GROQ_CHAT_MODEL_ID, "groq/openai/gpt-oss-120b");
});

test("the chat answer reaches Groq through eve's provider with the 2000 cap and the trimmed history", async () => {
  resetGroqTurns();
  const groq = await fakeGroq((_body, response) =>
    sendSse(response, [
      { choices: [{ delta: { content: "Hello" }, finish_reason: null, index: 0 }] },
      { choices: [{ delta: { content: " from Groq" }, finish_reason: "stop", index: 0 }] },
      {
        choices: [{ delta: {}, finish_reason: "stop", index: 0 }],
        usage: { completion_tokens: 7, prompt_tokens: 120, total_tokens: 127 },
      },
    ]),
  );

  try {
    await withGroqEnv(groq.urls, "test-key", async () => {
      const gatewayIds: string[] = [];
      const provider = guardedProvider({
        languageModel(id: string) {
          gatewayIds.push(id);
          return fakeGatewayModel().model;
        },
      });

      const model = provider.languageModel(GROQ_CHAT_MODEL_ID) as unknown as {
        doStream(options: unknown): Promise<{ stream: ReadableStream<unknown> }>;
      };
      const result = await model.doStream({
        prompt: history(30, 4000),
        tools: [
          { description: "declare the step", inputSchema: { type: "object" }, name: "loop_step", type: "function" },
          // eve offers this gateway-run tool to gateway models only.
          { args: {}, id: "gateway.parallel_search", name: "web_search", type: "provider" },
        ],
      });
      const parts = await collect(result.stream);

      const sent = groq.requests[0];
      assert.ok(sent !== undefined, "Groq must receive the chat call");
      assert.equal(sent.model, GROQ_CHAT_MODEL, "the chat answer runs on gpt-oss-120b");
      assert.equal(sent.max_completion_tokens, CHAT_MAX_OUTPUT_TOKENS, "the chat answer carries the 2000 cap");
      assert.equal(sent.stream, true);
      assert.equal(sent.messages.length, HISTORY_MAX_MESSAGES + 1, "the system prompt plus the trimmed history");
      assert.equal(sent.messages[0]?.role, "system", "the system prompt is never dropped");
      assert.equal(sent.messages[1]?.role, "user");
      assert.ok(
        String(sent.messages.at(-1)?.content).startsWith("message 29"),
        "the newest message is the one that reaches Groq",
      );
      assert.equal(sent.tools?.[0]?.function.name, "loop_step", "Toby's tools reach Groq");
      assert.equal(sent.tools?.[0]?.type, "function");
      assert.equal(sent.tools?.length, 1, "the gateway-run web_search tool is left out, not sent to Groq");

      assert.equal(textOf(parts), "Hello from Groq", "the answer text streams back as it arrives");
      const finish = parts.find((part) => part.type === "finish");
      assert.deepEqual(finish?.finishReason, { raw: "stop", unified: "stop" }, "a plain answer finishes 'stop'");
      assert.equal((finish?.usage as { outputTokens: { total: number } }).outputTokens.total, 7);
      assert.deepEqual(gatewayIds, [], "no gateway model was used for the chat answer");
    });
  } finally {
    await groq.close();
  }
});

test("every loop step still goes to the gateway model, unchanged", async () => {
  const gatewayIds: string[] = [];
  const provider = guardedProvider({
    languageModel(id: string) {
      gatewayIds.push(id);
      return fakeGatewayModel().model;
    },
  });

  for (const id of ["openai/gpt-5-mini", "openai/gpt-5.1-codex"]) {
    const model = provider.languageModel(id) as unknown as {
      doStream(options: unknown): Promise<{ stream: ReadableStream<unknown> }>;
    };
    const result = await model.doStream({ prompt: [{ content: "hi", role: "user" }] });
    assert.equal(textOf(await collect(result.stream)), "gateway");
  }

  assert.deepEqual(gatewayIds, ["openai/gpt-5-mini", "openai/gpt-5.1-codex"]);
});

test("a tool call from Groq comes back as a tool call, streamed and complete", async () => {
  resetGroqTurns();
  let streaming = false;
  const groq = await fakeGroq((body, response) => {
    if (body.stream === true) {
      streaming = true;
      sendSse(response, [
        {
          choices: [
            {
              delta: {
                tool_calls: [
                  { function: { arguments: '{"step":', name: "loop_step" }, id: "call_1", index: 0 },
                ],
              },
              finish_reason: null,
              index: 0,
            },
          ],
        },
        {
          choices: [
            { delta: { tool_calls: [{ function: { arguments: '"build"}' }, index: 0 }] }, finish_reason: "tool_calls", index: 0 },
          ],
        },
      ]);
      return;
    }

    sendJson(response, {
      choices: [
        {
          finish_reason: "tool_calls",
          index: 0,
          message: {
            content: null,
            tool_calls: [{ function: { arguments: '{"step":"plan"}', name: "loop_step" }, id: "call_1", type: "function" }],
          },
        },
      ],
      usage: { completion_tokens: 5, prompt_tokens: 10, total_tokens: 15 },
    });
  });

  try {
    await withGroqEnv(groq.urls, "test-key", async () => {
      const model = groqChatModel({ fallback: () => fakeGatewayModel().model }) as unknown as {
        doGenerate(options: unknown): Promise<{ content: Record<string, unknown>[]; finishReason: string }>;
        doStream(options: unknown): Promise<{ stream: ReadableStream<unknown> }>;
      };

      const complete = await model.doGenerate({
        prompt: [{ content: "build it", role: "user" }],
        tools: [{ inputSchema: { type: "object" }, name: "loop_step", type: "function" }],
      });
      const call = complete.content.find((part) => part.type === "tool-call");
      assert.equal(call?.toolName, "loop_step");
      assert.equal(call?.input, '{"step":"plan"}');
      assert.equal(call?.toolCallId, "call_1");
      assert.deepEqual(complete.finishReason, { raw: "tool_calls", unified: "tool-calls" });

      const streamed = await collect(
        (await model.doStream({
          prompt: [{ content: "build it", role: "user" }],
          tools: [{ inputSchema: { type: "object" }, name: "loop_step", type: "function" }],
        })).stream,
      );
      const streamedCall = streamed.find((part) => part.type === "tool-call");
      assert.equal(streamedCall?.toolName, "loop_step");
      assert.equal(streamedCall?.input, '{"step":"build"}', "the streamed arguments are joined");
      assert.equal(streamedCall?.toolCallId, "call_1");
      assert.deepEqual(
        streamed.find((part) => part.type === "finish")?.finishReason,
        { raw: "tool_calls", unified: "tool-calls" },
        "a streamed tool call finishes 'tool-calls', so eve runs the tool",
      );
      assert.equal(streaming, true);
    });
  } finally {
    await groq.close();
  }
});

test("a 401, a 429 and a 500 each fall back to the gateway model and log once for the turn", async () => {
  for (const status of [401, 429, 500]) {
    resetGroqTurns();
    const groq = await fakeGroq((_body, response) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: { message: `status ${status}` } }));
    });
    const warnings = captureWarnings();

    try {
      await withGroqEnv(groq.urls, "test-key", async () => {
        const fallback = fakeGatewayModel();
        const model = groqChatModel({ fallback: () => fallback.model }) as unknown as {
          doStream(options: unknown): Promise<{ stream: ReadableStream<unknown> }>;
        };

        beginGroqTurn("turn-fallback");
        const first = await collect((await model.doStream({ prompt: [{ content: "hi", role: "user" }] })).stream);
        // A second call in the same turn must not log the reason again.
        const second = await collect((await model.doStream({ prompt: [{ content: "hi", role: "user" }] })).stream);

        assert.equal(textOf(first), "gateway", `chat must answer on the gateway after ${status}`);
        assert.equal(textOf(second), "gateway");
        assert.equal(fallback.calls.length, 2, "each call is answered once");
        assert.equal(groq.requests.length, 2, "one Groq request per call, no retry storm");

        const fallbackLines = warnings.lines.filter((line) => line.includes("uses the gateway chat model instead"));
        assert.equal(fallbackLines.length, 1, `one log line for the turn after ${status}`);
        assert.match(fallbackLines[0] ?? "", new RegExp(String(status)));
      });
    } finally {
      warnings.restore();
      await groq.close();
    }
  }
});

test("a 400 is not an outage: it is raised, not hidden behind the gateway", async () => {
  resetGroqTurns();
  const groq = await fakeGroq((_body, response) => {
    response.writeHead(400, { "content-type": "application/json" });
    response.end(JSON.stringify({ error: { message: "bad request" } }));
  });

  try {
    await withGroqEnv(groq.urls, "test-key", async () => {
      const fallback = fakeGatewayModel();
      const model = groqChatModel({ fallback: () => fallback.model }) as unknown as {
        doGenerate(options: unknown): Promise<unknown>;
      };

      await assert.rejects(
        () => model.doGenerate({ prompt: [{ content: "hi", role: "user" }] }),
        /Groq answered 400/,
      );
      assert.equal(fallback.calls.length, 0, "a refused request is not silently re-sent");
    });
  } finally {
    await groq.close();
  }
});

test("no GROQ_API_KEY means no Groq call, and the gateway answers", async () => {
  resetGroqTurns();
  const groq = await fakeGroq((_body, response) => sendJson(response, { choices: [] }));
  const warnings = captureWarnings();

  try {
    await withGroqEnv(groq.urls, undefined, async () => {
      const fallback = fakeGatewayModel();
      const model = groqChatModel({ fallback: () => fallback.model }) as unknown as {
        doGenerate(options: unknown): Promise<unknown>;
      };

      assert.equal(groqIsConfigured(), false);
      beginGroqTurn("turn-no-key");
      await model.doGenerate({ prompt: [{ content: "hi", role: "user" }] });

      assert.equal(groq.requests.length, 0, "no request is sent without a key");
      assert.equal(fallback.calls.length, 1);
      assert.equal(
        warnings.lines.filter((line) => line.includes("uses the gateway chat model instead")).length,
        1,
      );
      assert.equal(warnings.lines.filter((line) => line.includes("GROQ_API_KEY is not set")).length, 1);
    });
  } finally {
    warnings.restore();
    await groq.close();
  }
});

test("a message with a file goes to the gateway, because gpt-oss-120b reads text only", async () => {
  resetGroqTurns();
  const groq = await fakeGroq((_body, response) => sendJson(response, { choices: [] }));

  try {
    await withGroqEnv(groq.urls, "test-key", async () => {
      const fallback = fakeGatewayModel();
      const model = groqChatModel({ fallback: () => fallback.model }) as unknown as {
        doGenerate(options: unknown): Promise<unknown>;
      };

      beginGroqTurn("turn-file");
      await model.doGenerate({
        prompt: [
          {
            content: [
              { text: "what is this?", type: "text" },
              { data: { type: "url", url: "https://example.com/a.png" }, mediaType: "image/png", type: "file" },
            ],
            role: "user",
          },
        ],
      });

      assert.equal(groq.requests.length, 0, "the file is not sent to a text-only model");
      assert.equal(fallback.calls.length, 1);
    });
  } finally {
    await groq.close();
  }
});

test("the Groq path never touches the daily message count, so a 429 cannot spend it twice", async () => {
  const source = await readFile(new URL("../agent/lib/groq-chat.ts", import.meta.url), "utf8");

  assert.ok(!source.includes("lib/db"), "the model call does not reserve anything");
  assert.ok(!source.includes("takeDailyChatMessage"));
  assert.ok(!source.includes("chat-quota"));
  assert.ok(source.includes("process.env.GROQ_API_KEY"), "the key is read from the environment");
  assert.ok(!/gsk_[A-Za-z0-9]/.test(source), "no key is written into the source");
});

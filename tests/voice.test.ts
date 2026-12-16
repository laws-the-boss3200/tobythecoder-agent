import assert from "node:assert/strict";
import { test } from "node:test";

import {
  isVoiceEnabled,
  readVoiceConfig,
  spokenText,
  synthesizeSpeech,
  VoiceProviderError,
  VOICE_MAX_CHARS,
  VOICE_MODEL_ID,
  VOICE_UNCONFIGURED_MESSAGE,
  voiceResponseFor,
  voiceTextError,
} from "../lib/voice.ts";

const KEY = "test-elevenlabs-key";
const VOICE = "test-voice-id";
const CONFIG = { apiKey: KEY, voiceId: VOICE };
const AUDIO = new Uint8Array([0x49, 0x44, 0x33, 0x04]);

test("voice is off unless both env vars are set and not blank", () => {
  assert.equal(isVoiceEnabled({}), false);
  assert.equal(isVoiceEnabled({ ELEVENLABS_API_KEY: KEY }), false);
  assert.equal(isVoiceEnabled({ ELEVENLABS_VOICE_ID: VOICE }), false);
  assert.equal(
    isVoiceEnabled({ ELEVENLABS_API_KEY: "  ", ELEVENLABS_VOICE_ID: VOICE }),
    false,
    "a blank key is a missing key",
  );
  assert.equal(
    isVoiceEnabled({ ELEVENLABS_API_KEY: KEY, ELEVENLABS_VOICE_ID: " " }),
    false,
    "a blank voice id is a missing voice id",
  );
  assert.equal(isVoiceEnabled({ ELEVENLABS_API_KEY: KEY, ELEVENLABS_VOICE_ID: VOICE }), true);
});

test("the config is trimmed and keeps the env names the app reads", () => {
  assert.deepEqual(readVoiceConfig({ ELEVENLABS_API_KEY: ` ${KEY} `, ELEVENLABS_VOICE_ID: VOICE }), {
    apiKey: KEY,
    voiceId: VOICE,
  });
});

test("speech sends the short spoken text with the free-plan model", async () => {
  const calls: { body?: string; headers?: Record<string, string>; url: string }[] = [];

  const result = await synthesizeSpeech({
    apiKey: KEY,
    fetchImpl: async (input, init) => {
      calls.push({
        body: typeof init?.body === "string" ? init.body : undefined,
        headers: init?.headers as Record<string, string>,
        url: String(input),
      });
      return new Response(AUDIO, { headers: { "content-type": "audio/mpeg" }, status: 200 });
    },
    text: "Hello from Toby.",
    voiceId: VOICE,
  });

  assert.deepEqual([...result.audio], [...AUDIO]);
  assert.equal(result.contentType, "audio/mpeg");
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.url, `https://api.elevenlabs.io/v1/text-to-speech/${VOICE}`);
  assert.equal(calls[0]?.headers?.["xi-api-key"], KEY);
  assert.equal(calls[0]?.headers?.accept, "audio/mpeg");
  assert.deepEqual(JSON.parse(calls[0]?.body ?? "{}"), {
    model_id: "eleven_turbo_v2_5",
    text: "Hello from Toby.",
  });
  assert.equal(VOICE_MODEL_ID, "eleven_turbo_v2_5");
});

test("a failed provider answer throws without naming the key", async () => {
  await assert.rejects(
    synthesizeSpeech({
      apiKey: KEY,
      fetchImpl: async () => new Response("nope", { status: 429 }),
      text: "Hello.",
      voiceId: VOICE,
    }),
    (error: unknown) => {
      assert.ok(error instanceof VoiceProviderError);
      assert.match(error.message, /429/);
      assert.equal(error.message.includes(KEY), false);
      return true;
    },
  );
});

test("a long reply is trimmed to about 500 characters at a sentence end", () => {
  assert.equal(VOICE_MAX_CHARS, 500);
  assert.equal(spokenText("  Short   reply.  "), "Short reply.");

  const long = `${"A sentence that runs on. ".repeat(40)}Final words.`;
  const spoken = spokenText(long);
  assert.ok(spoken.length <= VOICE_MAX_CHARS, `got ${spoken.length}`);
  assert.ok(spoken.endsWith("."), spoken.slice(-20));

  const sentence = "One two three. ".repeat(60);
  assert.equal(spokenText(sentence).endsWith("."), true);

  // No sentence end inside the limit: cut at a space, never mid-word.
  const noStops = "word ".repeat(200);
  const cut = spokenText(noStops);
  assert.ok(cut.length <= VOICE_MAX_CHARS);
  assert.equal(cut.endsWith("word"), true);
});

test("only blank text cannot be spoken", () => {
  assert.equal(voiceTextError("   "), "Text is required.");
  assert.equal(voiceTextError(""), "Text is required.");
  assert.equal(voiceTextError("a".repeat(5_000)), undefined);
});

test("the route answers 404 while the voice env vars are unset", async () => {
  const result = await voiceResponseFor({ config: null, signedIn: true, text: "Hello." });
  assert.deepEqual(result, {
    body: { error: VOICE_UNCONFIGURED_MESSAGE },
    kind: "json",
    status: 404,
  });
  assert.equal(VOICE_UNCONFIGURED_MESSAGE, "Voice is not configured.");
  assert.equal(readVoiceConfig({}), null);
});

test("the route answers 401 when nobody is signed in", async () => {
  const result = await voiceResponseFor({ config: CONFIG, signedIn: false, text: "Hello." });
  assert.equal(result.kind, "json");
  assert.equal(result.status, 401);
});

test("the route answers 400 for blank text", async () => {
  const blank = await voiceResponseFor({ config: CONFIG, signedIn: true, text: "   " });
  assert.equal(blank.kind, "json");
  assert.equal(blank.status, 400);
  assert.deepEqual(blank.kind === "json" ? blank.body : null, { error: "Text is required." });
});

test("the route answers 200 with audio and sends only the short text", async () => {
  let sent = "";
  const result = await voiceResponseFor({
    config: CONFIG,
    fetchImpl: async (_input, init) => {
      sent = (JSON.parse(String(init?.body)) as { text: string }).text;
      return new Response(AUDIO, { headers: { "content-type": "audio/mpeg" }, status: 200 });
    },
    signedIn: true,
    text: "A long answer. ".repeat(80),
  });

  assert.equal(result.kind, "audio");
  assert.equal(result.status, 200);
  assert.deepEqual([...(result.kind === "audio" ? result.audio : [])], [...AUDIO]);
  assert.ok(sent.length <= VOICE_MAX_CHARS, `sent ${sent.length} characters`);
});

test("the route answers 502 and a plain line when the provider fails", async () => {
  const result = await voiceResponseFor({
    config: CONFIG,
    fetchImpl: async () => new Response("nope", { status: 402 }),
    signedIn: true,
    text: "Hello.",
  });

  assert.deepEqual(result, {
    body: { error: "Could not generate the audio." },
    kind: "json",
    status: 502,
  });
});

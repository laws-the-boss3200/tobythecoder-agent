import assert from "node:assert/strict";
import { test } from "node:test";

import {
  isVoiceEnabled,
  readVoiceConfig,
  synthesizeSpeech,
  VoiceProviderError,
  VOICE_MAX_CHARS,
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

test("speech sends the reply text to the voice endpoint and returns its audio", async () => {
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
    model_id: "eleven_multilingual_v2",
    text: "Hello from Toby.",
  });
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

test("text that cannot be spoken is named, and the limit is stated", () => {
  assert.equal(voiceTextError("   "), "Text is required.");
  assert.equal(voiceTextError(""), "Text is required.");
  assert.equal(voiceTextError("a".repeat(VOICE_MAX_CHARS)), undefined);
  assert.equal(
    voiceTextError("a".repeat(VOICE_MAX_CHARS + 1)),
    `Text is longer than ${VOICE_MAX_CHARS} characters.`,
  );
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

test("the route answers 400 for blank text and for text over the limit", async () => {
  const blank = await voiceResponseFor({ config: CONFIG, signedIn: true, text: "   " });
  assert.equal(blank.kind, "json");
  assert.equal(blank.status, 400);
  assert.deepEqual(blank.kind === "json" ? blank.body : null, { error: "Text is required." });

  const long = await voiceResponseFor({
    config: CONFIG,
    signedIn: true,
    text: "b".repeat(VOICE_MAX_CHARS + 1),
  });
  assert.equal(long.kind, "json");
  assert.equal(long.status, 400);
  assert.deepEqual(long.kind === "json" ? long.body : null, {
    error: `Text is longer than ${VOICE_MAX_CHARS} characters.`,
  });
});

test("the route answers 200 with audio when the provider succeeds", async () => {
  const result = await voiceResponseFor({
    config: CONFIG,
    fetchImpl: async () =>
      new Response(AUDIO, { headers: { "content-type": "audio/mpeg" }, status: 200 }),
    signedIn: true,
    text: "Hello from Toby.",
  });

  assert.equal(result.kind, "audio");
  assert.equal(result.status, 200);
  assert.deepEqual([...(result.kind === "audio" ? result.audio : [])], [...AUDIO]);
});

test("the route answers 502 and a plain line when the provider fails", async () => {
  const result = await voiceResponseFor({
    config: CONFIG,
    fetchImpl: async () => new Response("nope", { status: 500 }),
    signedIn: true,
    text: "Hello.",
  });

  assert.deepEqual(result, {
    body: { error: "Could not generate the audio." },
    kind: "json",
    status: 502,
  });
});

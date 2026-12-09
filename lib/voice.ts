/**
 * Toby's voice, from ElevenLabs. The key and the voice id come from the
 * environment only. With either one missing the feature stays off and the play
 * button is not rendered at all.
 */

/** Longer replies are cut before they reach the provider; the route says so. */
export const VOICE_MAX_CHARS = 5_000;

const ELEVENLABS_BASE_URL = "https://api.elevenlabs.io/v1/text-to-speech";

export type VoiceConfig = {
  readonly apiKey: string;
  readonly voiceId: string;
};

export class VoiceProviderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VoiceProviderError";
  }
}

export const VOICE_UNCONFIGURED_MESSAGE = "Voice is not configured.";
export const VOICE_EMPTY_MESSAGE = "Text is required.";

/** Why a piece of text cannot be spoken, or undefined when it can. */
export function voiceTextError(text: string): string | undefined {
  const trimmed = text.trim();
  if (trimmed.length === 0) return VOICE_EMPTY_MESSAGE;
  if (trimmed.length > VOICE_MAX_CHARS) {
    return `Text is longer than ${VOICE_MAX_CHARS} characters.`;
  }
  return undefined;
}

/** Both values, trimmed. A blank value is the same as a missing one. */
export function readVoiceConfig(
  env: Record<string, string | undefined> = process.env,
): VoiceConfig | null {
  const apiKey = env.ELEVENLABS_API_KEY?.trim();
  const voiceId = env.ELEVENLABS_VOICE_ID?.trim();
  if (!apiKey || !voiceId) return null;
  return { apiKey, voiceId };
}

export function isVoiceEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return readVoiceConfig(env) !== null;
}

export type VoiceResponse =
  | { readonly body: { readonly error: string }; readonly kind: "json"; readonly status: number }
  | { readonly audio: Uint8Array; readonly kind: "audio"; readonly status: 200 };

/**
 * The whole answer the voice route gives, decided here so a test can check every
 * status without Next.js, a session or the network.
 */
export async function voiceResponseFor({
  config,
  signedIn,
  text,
  fetchImpl,
}: {
  readonly config: VoiceConfig | null;
  readonly signedIn: boolean;
  readonly text: string;
  readonly fetchImpl?: typeof fetch;
}): Promise<VoiceResponse> {
  if (!config) {
    return { body: { error: VOICE_UNCONFIGURED_MESSAGE }, kind: "json", status: 404 };
  }
  if (!signedIn) {
    return { body: { error: "Sign in to hear replies." }, kind: "json", status: 401 };
  }

  const textError = voiceTextError(text);
  if (textError !== undefined) {
    return { body: { error: textError }, kind: "json", status: 400 };
  }

  try {
    const speech = await synthesizeSpeech({
      ...(fetchImpl ? { fetchImpl } : {}),
      apiKey: config.apiKey,
      text: text.trim(),
      voiceId: config.voiceId,
    });
    return { audio: speech.audio, kind: "audio", status: 200 };
  } catch {
    // The provider's own message can name a request id; the caller gets a plain line.
    return { body: { error: "Could not generate the audio." }, kind: "json", status: 502 };
  }
}

/**
 * One request to ElevenLabs and the audio it sends back. `fetchImpl` exists so a
 * test can answer instead of the network.
 */
export async function synthesizeSpeech({
  text,
  apiKey,
  voiceId,
  fetchImpl = fetch,
}: {
  readonly text: string;
  readonly apiKey: string;
  readonly voiceId: string;
  readonly fetchImpl?: typeof fetch;
}): Promise<{ readonly audio: Uint8Array; readonly contentType: string }> {
  const response = await fetchImpl(`${ELEVENLABS_BASE_URL}/${encodeURIComponent(voiceId)}`, {
    body: JSON.stringify({ model_id: "eleven_multilingual_v2", text }),
    headers: {
      accept: "audio/mpeg",
      "content-type": "application/json",
      "xi-api-key": apiKey,
    },
    method: "POST",
  });

  if (!response.ok) {
    // The status is useful; the key and the request URL never go into a message.
    throw new VoiceProviderError(`ElevenLabs answered ${response.status}.`);
  }

  return {
    audio: new Uint8Array(await response.arrayBuffer()),
    contentType: response.headers.get("content-type") ?? "audio/mpeg",
  };
}

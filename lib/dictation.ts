/**
 * Dictation through the browser's own speech service.
 *
 * The microphone is only read by the browser: nothing is recorded here and no
 * audio is sent to this app. The browser turns speech into text and the text is
 * appended to the message the person is writing.
 */

/** The part of a SpeechRecognition result the chat uses. */
export interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly [index: number]: { readonly transcript?: string } | undefined;
  readonly length: number;
}

/** The part of a SpeechRecognition event the chat uses. */
export interface SpeechRecognitionEventLike {
  readonly resultIndex: number;
  readonly results: { readonly [index: number]: SpeechRecognitionResultLike | undefined; readonly length: number };
}

/** The part of SpeechRecognition the chat drives. */
export interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { readonly error?: string }) => void) | null;
  onend: (() => void) | null;
}

export type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

/**
 * The browser's recognition constructor. Chrome and Edge ship it as
 * `webkitSpeechRecognition`; Safari and newer Chrome ship `SpeechRecognition`.
 */
export function speechRecognitionConstructor(scope: object): SpeechRecognitionConstructor | undefined {
  const holder = scope as {
    readonly SpeechRecognition?: unknown;
    readonly webkitSpeechRecognition?: unknown;
  };
  const found = holder.SpeechRecognition ?? holder.webkitSpeechRecognition;
  return typeof found === "function" ? (found as SpeechRecognitionConstructor) : undefined;
}

/** A plain line for each way the browser can refuse dictation. */
export function dictationErrorText(code: string | undefined): string {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "The browser blocked the microphone. Allow it in the address bar and try again.";
    case "no-speech":
      return "No speech reached the microphone. Try again.";
    case "audio-capture":
      return "No microphone was found. Check that one is connected.";
    case "network":
      return "Dictation needs the browser's speech service, and it could not be reached.";
    case "aborted":
      return "Dictation stopped.";
    default:
      return "Dictation stopped before any words arrived. Try again.";
  }
}

/**
 * The spoken words added to the end of the message. Spacing is kept to one
 * space, and an empty result leaves the message exactly as it was.
 */
export function appendTranscript(current: string, spoken: string): string {
  const said = spoken.replace(/\s+/g, " ").trim();
  if (said.length === 0) return current;
  const head = current.trimEnd();
  return head.length === 0 ? said : `${head} ${said}`;
}

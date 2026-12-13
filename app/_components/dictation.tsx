"use client";

import { MicIcon, MicOffIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { PromptInputButton } from "@/components/ai-elements/prompt-input";
import { cn } from "@/lib/utils";
import {
  dictationErrorText,
  speechRecognitionConstructor,
  type SpeechRecognitionConstructor,
  type SpeechRecognitionLike,
} from "@/lib/dictation";

export interface Dictation {
  /** `null` until the browser has been checked after mount. */
  readonly error?: string;
  readonly listening: boolean;
  readonly stop: () => void;
  readonly supported: boolean | null;
  readonly toggle: () => void;
}

/**
 * Press to dictate into the message box.
 *
 * The browser's SpeechRecognition service listens and hands back text; nothing
 * is recorded or uploaded here. A browser without the API gets a disabled
 * button whose title says so, and a refused microphone gets a plain line.
 */
export function useDictation(onTranscript: (text: string) => void): Dictation {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string>();
  const recognition = useRef<SpeechRecognitionLike | undefined>(undefined);
  // The callback changes every render; the recognition keeps the newest one.
  const transcript = useRef(onTranscript);

  useEffect(() => {
    transcript.current = onTranscript;
  });

  useEffect(() => {
    setSupported(speechRecognitionConstructor(window) !== undefined);
    return () => {
      try {
        recognition.current?.abort();
      } catch {
        // The browser had already dropped the session.
      }
    };
  }, []);

  const stop = useCallback(() => {
    try {
      recognition.current?.stop();
    } catch {
      // Already stopped.
    }
    recognition.current = undefined;
    setListening(false);
  }, []);

  const toggle = useCallback(() => {
    if (listening) {
      stop();
      return;
    }

    const Constructor: SpeechRecognitionConstructor | undefined =
      speechRecognitionConstructor(window);
    if (Constructor === undefined) {
      setError("This browser cannot take dictation. Use Chrome, Edge or Safari.");
      return;
    }

    setError(undefined);
    const next = new Constructor();
    next.continuous = true;
    next.interimResults = true;
    next.lang = navigator.language || "en-US";
    next.onresult = (event) => {
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        if (result?.isFinal !== true) continue;
        const said = result[0]?.transcript?.trim() ?? "";
        if (said.length > 0) transcript.current(said);
      }
    };
    next.onerror = (event) => {
      setError(dictationErrorText(event.error));
      setListening(false);
      recognition.current = undefined;
    };
    next.onend = () => {
      setListening(false);
      recognition.current = undefined;
    };

    recognition.current = next;
    try {
      next.start();
      setListening(true);
    } catch {
      setError("Dictation could not start. Try again.");
      recognition.current = undefined;
    }
  }, [listening, stop]);

  return { error, listening, stop, supported, toggle };
}

/** The mic button in the composer, beside the attach and send buttons. */
export function DictationButton({
  dictation,
  disabled,
}: {
  readonly dictation: Dictation;
  readonly disabled?: boolean;
}) {
  if (dictation.supported === false) {
    return (
      <PromptInputButton
        aria-label="Dictation is not supported in this browser"
        className="text-white/40"
        data-state="unsupported"
        data-testid="dictation-button"
        disabled
        title="This browser cannot take dictation. Use Chrome, Edge or Safari."
      >
        <MicOffIcon className="size-4" />
      </PromptInputButton>
    );
  }

  return (
    <PromptInputButton
      aria-label={dictation.listening ? "Stop dictation" : "Dictate your message"}
      aria-pressed={dictation.listening}
      className={cn(
        // The listening colours replace the idle ones rather than adding to
        // them: two text colours in one class list fight over the same rule.
        dictation.listening
          ? "bg-[color:var(--brand-gold)]/20 text-[color:var(--brand-gold)] ring-1 ring-[color:var(--brand-gold)]/70 hover:bg-[color:var(--brand-gold)]/30 hover:text-[color:var(--brand-gold)]"
          : "text-white/75 hover:text-white",
      )}
      data-state={dictation.listening ? "listening" : "idle"}
      data-testid="dictation-button"
      disabled={disabled === true || dictation.supported === null}
      onClick={dictation.toggle}
      title={
        dictation.listening ? "Stop dictation" : "Dictate your message with the microphone"
      }
    >
      <MicIcon className={cn("size-4", dictation.listening && "animate-pulse motion-reduce:animate-none")} />
    </PromptInputButton>
  );
}

"use client";

import { PlayIcon, Volume2Icon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

type State = "idle" | "loading" | "playing" | "failed";

/**
 * Plays one reply in Toby's voice. With the voice env vars unset the server says
 * `enabled: false` and this renders nothing at all.
 */
export function VoicePlayButton({ enabled, text }: { readonly enabled: boolean; readonly text: string }) {
  const [state, setState] = useState<State>("idle");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef<string | null>(null);

  // A reply can leave the page while its audio still plays.
  useEffect(
    () => () => {
      audioRef.current?.pause();
      if (urlRef.current !== null) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );

  if (!enabled) return null;

  async function play() {
    if (state === "loading" || state === "playing") return;
    setState("loading");
    try {
      const response = await fetch("/api/voice", {
        body: JSON.stringify({ text }),
        headers: { "content-type": "application/json" },
        method: "POST",
      });
      if (!response.ok) throw new Error(`Voice returned ${response.status}`);

      const url = URL.createObjectURL(await response.blob());
      urlRef.current = url;
      const audio = new Audio(url);
      audioRef.current = audio;
      const release = () => {
        URL.revokeObjectURL(url);
        if (urlRef.current === url) urlRef.current = null;
        setState("idle");
      };
      audio.onended = release;
      audio.onerror = () => {
        release();
        setState("failed");
      };

      await audio.play();
      setState("playing");
    } catch {
      setState("failed");
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      <Button
        aria-label={state === "playing" ? "Speaking" : "Play this reply aloud"}
        disabled={state === "loading"}
        onClick={() => void play()}
        size="icon-sm"
        type="button"
        variant="ghost"
      >
        {state === "playing" ? (
          <Volume2Icon aria-hidden="true" className="size-3.5" />
        ) : (
          <PlayIcon aria-hidden="true" className="size-3.5" />
        )}
      </Button>
      {state === "loading" ? (
        <span className="text-xs text-muted-foreground" role="status">
          Loading voice…
        </span>
      ) : null}
      {state === "playing" ? (
        <span className="text-xs text-muted-foreground" role="status">
          Speaking…
        </span>
      ) : null}
      {state === "failed" ? (
        <span className="text-destructive text-xs" role="alert">
          Voice failed. Try again.
        </span>
      ) : null}
    </span>
  );
}

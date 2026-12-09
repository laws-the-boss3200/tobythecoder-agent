"use client";

import { PlayIcon, Volume2Icon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

type State = "idle" | "loading" | "playing" | "failed";

/**
 * Plays one reply in Toby's voice. With the voice env vars unset the server says
 * `enabled: false` and this renders nothing at all. A second press stops the audio.
 */
export function VoicePlayButton({
  enabled,
  text,
}: {
  readonly enabled: boolean;
  readonly text: string;
}) {
  const [state, setState] = useState<State>("idle");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef<string | null>(null);

  function release() {
    audioRef.current?.pause();
    audioRef.current = null;
    if (urlRef.current !== null) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
  }

  // A reply can leave the page while its audio still plays.
  useEffect(() => release, []);

  if (!enabled) return null;

  function stop() {
    release();
    setState("idle");
  }

  async function play() {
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
      audio.onended = () => {
        release();
        setState("idle");
      };
      audio.onerror = () => {
        release();
        setState("failed");
      };

      await audio.play();
      setState("playing");
    } catch {
      release();
      setState("failed");
    }
  }

  const playing = state === "playing";

  return (
    <span className="inline-flex items-center gap-2">
      <Button
        aria-label={playing ? "Stop the voice" : "Play this reply aloud"}
        disabled={state === "loading"}
        onClick={() => (playing ? stop() : void play())}
        size="icon-sm"
        type="button"
        variant="ghost"
      >
        {playing ? (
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
      {playing ? (
        <span className="text-xs text-muted-foreground" role="status">
          Speaking… Press again to stop.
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

"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import {
  FACE_HIDDEN_MS,
  FACE_VISIBLE_MS,
  faceSources,
  facesFor,
  markPngMissing,
  nextFaceIndex,
} from "@/lib/toby-face";

/**
 * Toby's head at the bottom of the chat box.
 *
 * One expression shows for four seconds, then he blinks out for a moment and
 * returns with the next expression. `coding` swaps in the faces with matte red
 * eyes, so the red only shows while the agent is working.
 */
export function TobyFace({ coding }: { readonly coding: boolean }) {
  const faces = facesFor(coding);
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(true);
  // A PNG the visitor dropped in public/toby/ can be missing on one face only,
  // so the count of failed loads is kept per face name.
  const [failed, setFailed] = useState<{ count: number; name: string }>({
    count: 0,
    name: "",
  });

  useEffect(() => {
    const timer = window.setTimeout(
      () => {
        if (visible) {
          setVisible(false);
          return;
        }
        setIndex((current) => nextFaceIndex(current, faces.length));
        setVisible(true);
      },
      visible ? FACE_VISIBLE_MS : FACE_HIDDEN_MS,
    );
    return () => window.clearTimeout(timer);
  }, [visible, faces.length]);

  const name = faces[index % faces.length];
  const sources = faceSources(name);
  const misses = failed.name === name ? failed.count : 0;
  const src = sources[Math.min(misses, sources.length - 1)];

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute bottom-1.5 left-2 z-10 size-14 select-none sm:size-16"
      data-coding={coding ? "true" : "false"}
      data-expression={src}
      data-face={name}
      data-testid="toby-face"
    >
      <Image
        alt=""
        className={cn(
          "size-full rounded-2xl object-cover transition-opacity duration-200 motion-reduce:transition-none",
          "[mask-image:radial-gradient(circle_at_50%_42%,black_58%,transparent_82%)]",
          visible ? "opacity-100" : "opacity-0",
        )}
        height={128}
        onError={() => {
          markPngMissing(name);
          setFailed({ count: misses + 1, name });
        }}
        priority
        src={src}
        // Loaded as-is, not through the image cache: a picture you swapped in
        // must show straight away, not after the cache expires.
        unoptimized
        width={128}
      />
    </div>
  );
}

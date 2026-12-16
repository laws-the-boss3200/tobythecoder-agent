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
 * Toby's head at the left of the composer, outside the message box.
 *
 * One expression shows for four seconds, then he blinks out for a moment and
 * returns with the next expression. `coding` swaps in the faces with matte red
 * eyes, so the red only shows while the agent is working.
 *
 * The head sits above and left of the box on a phone, where there is no room
 * beside it, and fully to the left of the box from `lg` up. `caption` is a line
 * from his mouth on the last step of the loop, and nothing on the other steps.
 */
export function TobyFace({
  caption,
  coding,
}: {
  readonly caption?: string;
  readonly coding: boolean;
}) {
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
    // Outside the message box: above its top-left corner on a phone, and to the
    // left of the box once the screen has room for it.
    <div className="pointer-events-none absolute bottom-[calc(100%+0.5rem)] left-1 z-10 flex items-start gap-2 select-none lg:-left-24">
      <div
        aria-hidden="true"
        className="relative size-14 shrink-0 sm:size-20"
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
      {caption === undefined ? null : (
        // Anchored to the head, so the line reads as speech coming from him.
        <p
          className="relative mt-1 max-w-[10rem] rounded-2xl bg-[#120a1f]/95 px-3 py-1.5 text-xs leading-5 text-white shadow-[inset_0_0_0_1px_rgba(207,181,59,0.55),0_0_24px_-6px_rgba(207,181,59,0.7)]"
          data-testid="toby-caption"
          role="status"
        >
          <span
            aria-hidden="true"
            className="absolute top-3 -left-1 size-2 rotate-45 bg-[#120a1f]"
          />
          {caption}
        </p>
      )}
    </div>
  );
}

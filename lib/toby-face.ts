/**
 * Toby's face in the chat box.
 *
 * He shows one expression for four seconds, blinks out, and comes back with the
 * next one. While the agent is working the coding faces are used, so his eyes
 * are matte red only during the work.
 */
export const FACE_VISIBLE_MS = 4000;
export const FACE_HIDDEN_MS = 350;

export const NORMAL_FACES = ["/toby/calm.jpg", "/toby/focused.jpg"] as const;
export const CODING_FACES = ["/toby/coding-calm.jpg", "/toby/coding-focused.jpg"] as const;

export function facesFor(coding: boolean): readonly string[] {
  return coding ? CODING_FACES : NORMAL_FACES;
}

/** The next expression, wrapping back to the first. */
export function nextFaceIndex(index: number, length: number): number {
  if (length <= 0) return 0;
  return (index + 1) % length;
}

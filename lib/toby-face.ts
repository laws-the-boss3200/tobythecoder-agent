/**
 * Toby's face in the chat box.
 *
 * He shows one expression for four seconds, blinks out, and comes back with the
 * next one. While the agent is working the coding faces are used, so his eyes
 * are matte red only during the work.
 *
 * You can replace any face without touching code: put a PNG with the same name
 * in public/toby/ and it wins over the JPG that ships with the project.
 */
export const FACE_VISIBLE_MS = 4000;
export const FACE_HIDDEN_MS = 350;

/** The PNG you drop in public/toby/ is used first. */
export const FACE_EXTENSION = "png";
/** The picture that ships with the project, used until a PNG arrives. */
export const FALLBACK_EXTENSION = "jpg";

export const NORMAL_FACES = ["calm", "focused"] as const;
export const CODING_FACES = ["coding-calm", "coding-focused"] as const;

/** Every face name the chat uses, in the order the cycle shows them. */
export const ALL_FACES = [...NORMAL_FACES, ...CODING_FACES] as const;

export function facesFor(coding: boolean): readonly string[] {
  return coding ? CODING_FACES : NORMAL_FACES;
}

/**
 * A PNG that is not there is skipped for the rest of the visit, so the browser
 * does not ask for it again on every blink.
 */
const missingPng = new Set<string>();

export function faceSources(name: string): readonly string[] {
  const fallback = `/toby/${name}.${FALLBACK_EXTENSION}`;
  return missingPng.has(name)
    ? [fallback]
    : [`/toby/${name}.${FACE_EXTENSION}`, fallback];
}

export function markPngMissing(name: string): void {
  missingPng.add(name);
}

/** The next expression, wrapping back to the first. */
export function nextFaceIndex(index: number, length: number): number {
  if (length <= 0) return 0;
  return (index + 1) % length;
}

/**
 * The one place the brand colours are defined.
 *
 * `app/globals.css` mirrors these as CSS variables (--brand-*) so styling reads
 * them from one source, and anything that needs a raw value in TypeScript takes
 * it from here instead of typing a hex code again.
 */
export const BRAND = {
  /** Royal purple: replaces every blue in the app. */
  purple: "#6A3FA0",
  /** Old gold: the lightning and its glow. */
  gold: "#CFB53B",
  /** Dark matte red: section labels only. */
  red: "#6B0F1A",
  /** Every piece of text that is not a section label. */
  text: "#FFFFFF",
} as const;

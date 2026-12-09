/**
 * What the composer accepts. The limit is checked in the browser before the
 * message is sent, so a very long paste is named at once instead of failing
 * later in the model call.
 */
export const MAX_CHAT_MESSAGE_CHARS = 4_000;

/** Why a message cannot be sent, or undefined when it can. */
export function chatMessageError(text: string): string | undefined {
  const trimmed = text.trim();
  if (trimmed.length === 0) return "Type a message first.";
  if (trimmed.length > MAX_CHAT_MESSAGE_CHARS) {
    return `That message is too long. Keep it under ${MAX_CHAT_MESSAGE_CHARS.toLocaleString("en-US")} characters.`;
  }
  return undefined;
}

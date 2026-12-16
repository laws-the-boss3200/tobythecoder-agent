import assert from "node:assert/strict";
import { test } from "node:test";

import { chatMessageError, MAX_CHAT_MESSAGE_CHARS } from "../lib/chat-message.ts";

test("an empty or blank message is blocked with a plain line", () => {
  assert.equal(chatMessageError(""), "Type a message first.");
  assert.equal(chatMessageError("   \n\t "), "Type a message first.");
});

test("a very long message is blocked and the limit is stated", () => {
  assert.equal(MAX_CHAT_MESSAGE_CHARS, 4_000);
  assert.equal(chatMessageError("a".repeat(MAX_CHAT_MESSAGE_CHARS)), undefined);
  assert.equal(
    chatMessageError("a".repeat(MAX_CHAT_MESSAGE_CHARS + 1)),
    "That message is too long. Keep it under 4,000 characters.",
  );
  // Leading and trailing space does not count against the limit.
  assert.equal(chatMessageError(`  ${"a".repeat(MAX_CHAT_MESSAGE_CHARS)}  `), undefined);
});

test("a normal message passes", () => {
  assert.equal(chatMessageError("build me a landing page"), undefined);
});

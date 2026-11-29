import { defineAgent } from "eve";

export default defineAgent({
  "model": "openai/gpt-5.1-codex",
  "reasoning": "medium",
  "compaction": {
    "threshold": 0.7
  }
});

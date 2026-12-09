import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CODING_FACES,
  FACE_HIDDEN_MS,
  FACE_VISIBLE_MS,
  NORMAL_FACES,
  facesFor,
  nextFaceIndex,
} from "../lib/toby-face.ts";

describe("Toby's face cycle", () => {
  it("shows each expression for four seconds", () => {
    assert.equal(FACE_VISIBLE_MS, 4000);
    assert.ok(FACE_HIDDEN_MS > 0 && FACE_HIDDEN_MS < 1000);
  });

  it("uses the normal faces when the agent is idle", () => {
    assert.deepEqual(facesFor(false), NORMAL_FACES);
    assert.ok(NORMAL_FACES.every((src) => !src.includes("coding")));
  });

  it("uses the red-eyed faces while the agent works", () => {
    assert.deepEqual(facesFor(true), CODING_FACES);
    assert.ok(CODING_FACES.every((src) => src.includes("coding")));
  });

  it("moves to a different face every time he comes back", () => {
    const faces = facesFor(false);
    let index = 0;
    for (let step = 0; step < 5; step += 1) {
      const next = nextFaceIndex(index, faces.length);
      assert.notEqual(next, index);
      index = next;
    }
    assert.equal(index, 1);
  });

  it("wraps back to the first face", () => {
    assert.equal(nextFaceIndex(1, 2), 0);
    assert.equal(nextFaceIndex(0, 2), 1);
  });
});

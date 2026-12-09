import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, it } from "node:test";
import {
  ALL_FACES,
  CODING_FACES,
  FACE_HIDDEN_MS,
  FACE_VISIBLE_MS,
  NORMAL_FACES,
  faceSources,
  facesFor,
  markPngMissing,
  nextFaceIndex,
} from "../lib/toby-face.ts";

describe("Toby's face cycle", () => {
  it("shows each expression for four seconds", () => {
    assert.equal(FACE_VISIBLE_MS, 4000);
    assert.ok(FACE_HIDDEN_MS > 0 && FACE_HIDDEN_MS < 1000);
  });

  it("uses the normal faces when the agent is idle", () => {
    assert.deepEqual(facesFor(false), NORMAL_FACES);
    assert.ok(NORMAL_FACES.every((name) => !name.startsWith("coding")));
  });

  it("uses the red-eyed faces while the agent works", () => {
    assert.deepEqual(facesFor(true), CODING_FACES);
    assert.ok(CODING_FACES.every((name) => name.startsWith("coding")));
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

describe("Dropping your own pictures in public/toby", () => {
  it("asks for the PNG first, then the JPG that ships with the project", () => {
    assert.deepEqual(faceSources("calm"), ["/toby/calm.png", "/toby/calm.jpg"]);
  });

  it("skips a PNG that is not there", () => {
    markPngMissing("focused");
    assert.deepEqual(faceSources("focused"), ["/toby/focused.jpg"]);
  });

  it("names every face with a lowercase png", () => {
    assert.deepEqual(ALL_FACES, ["calm", "focused", "coding-calm", "coding-focused"]);
    assert.ok(ALL_FACES.every((name) => name === name.toLowerCase()));
  });

  it("ships a JPG for every face, so the head never goes blank", () => {
    for (const name of ALL_FACES) {
      assert.ok(existsSync(new URL(`../public/toby/${name}.jpg`, import.meta.url)), name);
    }
  });
});

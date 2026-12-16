import assert from "node:assert/strict";
import { describe, it } from "node:test";

import routesFile from "../agent/lib/model-routes.json" with { type: "json" };
import { LOOP_STEPS, safeModelForStep, type LoopStep } from "../agent/lib/model-router.ts";
import {
  appendTranscript,
  dictationErrorText,
  speechRecognitionConstructor,
} from "../lib/dictation.ts";
import {
  DELIVER_CAPTION,
  IDLE_STEP_LABEL,
  RAIL_STEPS,
  captionFor,
  modelForStep,
  modelLabel,
  railStates,
} from "../lib/loop-rail.ts";

describe("The loop rail", () => {
  it("lists the six steps the site copy names, in order", () => {
    assert.deepEqual(RAIL_STEPS, ["plan", "build", "run", "test", "fix", "deliver"]);
    assert.ok(!(RAIL_STEPS as readonly string[]).includes("understand"));
    for (const step of RAIL_STEPS) {
      assert.ok((LOOP_STEPS as readonly string[]).includes(step), `${step} must be a loop step`);
    }
  });

  it("lights the current step, dims the ones passed and keeps the rest dark", () => {
    for (const [index, step] of RAIL_STEPS.entries()) {
      const states = railStates(step);
      assert.deepEqual(
        states.map((entry) => entry.step),
        [...RAIL_STEPS],
      );
      assert.deepEqual(
        states.map((entry) => entry.state),
        RAIL_STEPS.map((_, position) =>
          position < index ? "done" : position === index ? "current" : "ahead",
        ),
        `step ${step}`,
      );
    }
  });

  it("lights nothing when no turn is running or the turn is still on understand", () => {
    assert.ok(railStates(null).every((entry) => entry.state === "ahead"));
    assert.ok(railStates("understand").every((entry) => entry.state === "ahead"));
  });

  it("speaks the caption only on deliver", () => {
    assert.equal(captionFor("deliver"), DELIVER_CAPTION);
    for (const step of RAIL_STEPS.filter((name) => name !== "deliver")) {
      assert.equal(captionFor(step), undefined, step);
    }
    assert.equal(captionFor(null), undefined);
  });
});

describe("The model line", () => {
  it("names the id the router picks for every loop step", () => {
    for (const step of LOOP_STEPS) {
      const model = modelForStep(step);
      const route = routesFile.steps[step];

      assert.equal(model, safeModelForStep(step), `${step} must use the router's own pick`);
      assert.ok(
        route.models.includes(model) || model === routesFile.defaultModel,
        `${step} must run on an id from its route, or the default`,
      );
      assert.ok(
        routesFile.verifiedModels.includes(model) || model === routesFile.defaultModel,
        `${step} must not name an unproven id`,
      );
      assert.equal(modelLabel(step), `${step} · ${model}`);
    }
  });

  it("shows a neutral label with the default model when no step runs", () => {
    assert.equal(modelForStep(null), routesFile.defaultModel);
    assert.equal(modelLabel(null), `${IDLE_STEP_LABEL} · ${routesFile.defaultModel}`);
  });

  it("falls back to the default model for a name outside the loop", () => {
    assert.equal(modelForStep("ship it" as LoopStep), routesFile.defaultModel);
  });
});

describe("Dictation helpers", () => {
  it("appends spoken words to the message with one space", () => {
    assert.equal(appendTranscript("", "fix the header"), "fix the header");
    assert.equal(appendTranscript("Fix the  header  ", "and the footer"), "Fix the  header and the footer");
    assert.equal(appendTranscript("Fix it ", "now"), "Fix it now");
    assert.equal(appendTranscript("Fix it", "   "), "Fix it");
    assert.equal(appendTranscript("", "  "), "");
  });

  it("reads either constructor name, and says so when neither exists", () => {
    const Fake = function FakeRecognition() {};
    assert.equal(speechRecognitionConstructor({ SpeechRecognition: Fake }), Fake);
    assert.equal(speechRecognitionConstructor({ webkitSpeechRecognition: Fake }), Fake);
    assert.equal(speechRecognitionConstructor({ SpeechRecognition: "no" }), undefined);
    assert.equal(speechRecognitionConstructor({}), undefined);
  });

  it("explains a refused microphone and an unreadable one", () => {
    assert.match(dictationErrorText("not-allowed"), /blocked the microphone/);
    assert.match(dictationErrorText("service-not-allowed"), /blocked the microphone/);
    assert.match(dictationErrorText("audio-capture"), /No microphone/);
    assert.match(dictationErrorText(undefined), /Dictation stopped/);
  });
});

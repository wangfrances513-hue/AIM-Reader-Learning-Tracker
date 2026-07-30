"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  createSpeechController,
  resolvePreferredEnglishVoice
} = require("../speech.js");

function voice(name, lang, options = {}) {
  return {
    name,
    lang,
    default: Boolean(options.default),
    localService: options.localService !== false
  };
}

class MockUtterance {
  constructor(text) {
    this.text = text;
    this.lang = "";
    this.rate = 0;
    this.pitch = 0;
    this.volume = 0;
    this.voice = null;
    this.onend = null;
    this.onerror = null;
    MockUtterance.created += 1;
  }
}

MockUtterance.created = 0;

class MockSynthesis {
  constructor(voices = []) {
    this.voices = voices;
    this.spoken = [];
    this.cancelCalls = 0;
    this.listeners = new Map();
    this.speaking = false;
  }

  getVoices() {
    return this.voices;
  }

  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(listener);
  }

  removeEventListener(type, listener) {
    this.listeners.get(type)?.delete(listener);
  }

  emit(type) {
    for (const listener of [...(this.listeners.get(type) || [])]) listener();
  }

  speak(utterance) {
    this.spoken.push(utterance);
    this.speaking = true;
  }

  cancel() {
    this.cancelCalls += 1;
    if (this.cancelError) throw this.cancelError;
    this.speaking = false;
  }

  listenerCount(type) {
    return this.listeners.get(type)?.size || 0;
  }
}

test("local Samantha wins regardless of voice-array order", () => {
  const candidates = [
    voice("Samantha", "en-US", { localService: true }),
    voice("Google UK English Female", "en-GB"),
    voice("Google US English", "en-US", { localService: false })
  ];

  assert.equal(resolvePreferredEnglishVoice(candidates).name, "Samantha");
  assert.equal(resolvePreferredEnglishVoice([...candidates].reverse()).name, "Samantha");
});

test("Samantha wins even when only its remote form is available", () => {
  const selected = resolvePreferredEnglishVoice([
    voice("Google UK English Female", "en-GB", { localService: false }),
    voice("Samantha", "en-US", { localService: false }),
    voice("Alex", "en-US", { localService: false })
  ]);
  assert.equal(selected.name, "Samantha");
});

test("Google UK English Female wins when the first two choices are absent", () => {
  const selected = resolvePreferredEnglishVoice([
    voice("Zulu English", "en-ZA", { localService: false }),
    voice("Google UK English Female", "en-GB", { localService: false }),
    voice("Alex", "en-US", { localService: false })
  ]);
  assert.equal(selected.name, "Google UK English Female");
});

test("a normal local en-US voice wins over nonlocal Google US English", () => {
  const selected = resolvePreferredEnglishVoice([
    voice("Google US English", "en-US", { localService: false }),
    voice("Clear Local Voice", "en-US")
  ]);
  assert.equal(selected.name, "Clear Local Voice");
});

test("fallback priority is Google en-US, normal en-US, en-GB, then other English", () => {
  assert.equal(resolvePreferredEnglishVoice([
    voice("Zulu English", "en-ZA", { localService: false }),
    voice("Alex", "en-US", { localService: false }),
    voice("Google English Alternate", "en-US", { localService: false })
  ]).name, "Google English Alternate");

  assert.equal(resolvePreferredEnglishVoice([
    voice("Zulu English", "en-ZA"),
    voice("Daniel", "en-GB"),
    voice("Alex", "en-US")
  ]).name, "Alex");

  assert.equal(resolvePreferredEnglishVoice([
    voice("Zulu English", "en-ZA"),
    voice("Daniel", "en-GB")
  ]).name, "Daniel");

  assert.equal(resolvePreferredEnglishVoice([
    voice("Zulu English", "en-ZA")
  ]).name, "Zulu English");
});

test("novelty voices are excluded and a novelty-only list returns null", () => {
  const selected = resolvePreferredEnglishVoice([
    voice("Zarvox", "en-US", { default: true }),
    voice("Boing", "en-US"),
    voice("Flo", "en-US"),
    voice("Eddy (英语（美国）)", "en-US"),
    voice("Grandma", "en-US"),
    voice("Alex", "en-US")
  ]);
  assert.equal(selected.name, "Alex");
  assert.equal(resolvePreferredEnglishVoice([
    voice("Zarvox", "en-US"),
    voice("Whisper", "en-US")
  ]), null);
});

test("an empty voice list returns null", () => {
  assert.equal(resolvePreferredEnglishVoice([]), null);
});

test("a stale pending request never creates or speaks an utterance", async () => {
  MockUtterance.created = 0;
  const synthesis = new MockSynthesis([]);
  const controller = createSpeechController({
    synthesis,
    Utterance: MockUtterance,
    voiceWaitMs: 1000
  });

  const first = controller.speak("first");
  const second = controller.speak("second");
  synthesis.voices = [voice("Google US English", "en-US")];
  synthesis.emit("voiceschanged");

  assert.deepEqual(await Promise.all([first, second]), [false, true]);
  assert.equal(MockUtterance.created, 1);
  assert.equal(synthesis.spoken.length, 1);
  assert.equal(synthesis.spoken[0].text, "second");
  assert.equal(synthesis.cancelCalls, 0);
  assert.equal(synthesis.listenerCount("voiceschanged"), 0);
});

test("an empty voiceschanged event keeps waiting for a later populated event", async () => {
  MockUtterance.created = 0;
  const synthesis = new MockSynthesis([]);
  const controller = createSpeechController({
    synthesis,
    Utterance: MockUtterance,
    voiceWaitMs: 100
  });

  const pending = controller.speak("wait for voices");
  synthesis.emit("voiceschanged");
  assert.equal(synthesis.spoken.length, 0);
  assert.equal(synthesis.listenerCount("voiceschanged"), 1);

  synthesis.voices = [voice("Google US English", "en-US")];
  synthesis.emit("voiceschanged");

  assert.equal(await pending, true);
  assert.equal(synthesis.spoken.length, 1);
  assert.equal(synthesis.spoken[0].voice.name, "Google US English");
  assert.equal(synthesis.listenerCount("voiceschanged"), 0);
});

test("an empty voice list uses a bounded final fallback and removes its listener", async () => {
  MockUtterance.created = 0;
  const synthesis = new MockSynthesis([]);
  const controller = createSpeechController({
    synthesis,
    Utterance: MockUtterance,
    voiceWaitMs: 5
  });

  assert.equal(await controller.speak("fallback"), true);
  assert.equal(MockUtterance.created, 1);
  assert.equal(synthesis.spoken.length, 1);
  assert.equal(synthesis.spoken[0].voice, null);
  assert.equal(synthesis.spoken[0].lang, "en-US");
  assert.equal(synthesis.listenerCount("voiceschanged"), 0);
  assert.equal(controller.getDiagnostics().fallbackReason, "browser-default-final-fallback");
});

test("one request creates and submits one utterance with safe parameters", async () => {
  MockUtterance.created = 0;
  const synthesis = new MockSynthesis([
    voice("Google US English", "en-US", { localService: false }),
    voice("Samantha", "en-US")
  ]);
  const controller = createSpeechController({
    synthesis,
    Utterance: MockUtterance
  });

  assert.equal(await controller.speak("one request"), true);
  assert.equal(MockUtterance.created, 1);
  assert.equal(synthesis.spoken.length, 1);
  assert.equal(synthesis.spoken[0].voice.name, "Samantha");
  assert.equal(synthesis.spoken[0].lang, "en-US");
  assert.equal(synthesis.spoken[0].rate, 1);
  assert.equal(synthesis.spoken[0].pitch, 1);
  assert.equal(synthesis.spoken[0].volume, 1);
  assert.equal(synthesis.cancelCalls, 0);
  assert.equal(controller.getDiagnostics().selectedVoiceLocalService, true);
});

test("a rapid duplicate request is suppressed without a second utterance", async () => {
  let now = 1000;
  const synthesis = new MockSynthesis([voice("Samantha", "en-US")]);
  const controller = createSpeechController({
    synthesis,
    Utterance: MockUtterance,
    duplicateGuardMs: 700,
    nowFn: () => now
  });

  assert.equal(await controller.speak("education"), true);
  now = 1100;
  assert.equal(await controller.speak("education"), true);
  assert.equal(synthesis.spoken.length, 1);
  assert.equal(synthesis.cancelCalls, 0);
  assert.equal(controller.getDiagnostics().duplicateSuppressed, true);
  assert.equal(controller.getDiagnostics().fallbackReason, "duplicate-request-suppressed");

  synthesis.spoken[0].onend();
  now = 1800;
  assert.equal(await controller.speak("education"), true);
  assert.equal(synthesis.spoken.length, 2);
});

test("a different word still replaces active extension-owned speech immediately", async () => {
  let now = 1000;
  const synthesis = new MockSynthesis([voice("Samantha", "en-US")]);
  const controller = createSpeechController({
    synthesis,
    Utterance: MockUtterance,
    nowFn: () => now
  });

  await controller.speak("first");
  now = 1050;
  assert.equal(await controller.speak("second"), true);
  assert.equal(synthesis.cancelCalls, 1);
  assert.deepEqual(synthesis.spoken.map(utterance => utterance.text), ["first", "second"]);
});

test("cancellation is invoked only for an active owned utterance", async () => {
  const synthesis = new MockSynthesis([voice("Google US English", "en-US")]);
  const controller = createSpeechController({
    synthesis,
    Utterance: MockUtterance
  });

  synthesis.speaking = true;
  assert.equal(controller.cancelOwnedSpeech(), false);
  assert.equal(synthesis.cancelCalls, 0);

  await controller.speak("owned");
  assert.equal(controller.cancelOwnedSpeech(), true);
  assert.equal(synthesis.cancelCalls, 1);
  assert.equal(controller.cancelOwnedSpeech(), false);
  assert.equal(synthesis.cancelCalls, 1);
});

test("a thrown cancellation preserves ownership and prevents overlapping replacement", async () => {
  const synthesis = new MockSynthesis([voice("Google US English", "en-US")]);
  const controller = createSpeechController({
    synthesis,
    Utterance: MockUtterance
  });

  await controller.speak("owned");
  synthesis.cancelError = new Error("cancel failed");

  assert.equal(controller.cancelOwnedSpeech(), false);
  assert.equal(controller.getDiagnostics().active, true);
  assert.equal(await controller.speak("replacement"), false);
  assert.equal(synthesis.spoken.length, 1);

  synthesis.cancelError = null;
  assert.equal(controller.cancelOwnedSpeech(), true);
  assert.equal(controller.getDiagnostics().active, false);
});

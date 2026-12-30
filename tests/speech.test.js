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
    voiceURI: options.voiceURI || "",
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
    voice("Google UK English Female", "en-GB", { localService: false }),
    voice("Google US English", "en-US", { localService: false })
  ];

  assert.equal(resolvePreferredEnglishVoice(candidates).name, "Samantha");
  assert.equal(resolvePreferredEnglishVoice([...candidates].reverse()).name, "Samantha");
});

test("remote Samantha is not eligible for automatic speech", () => {
  const selected = resolvePreferredEnglishVoice([
    voice("Google UK English Female", "en-GB", { localService: false }),
    voice("Samantha", "en-US", { localService: false }),
    voice("Alex", "en-US", { localService: false })
  ]);
  assert.equal(selected, null);
});

test("a normal Windows local en-US voice wins over nonlocal Google US English", () => {
  const candidates = [
    voice("Google US English", "en-US", { localService: false }),
    voice("Microsoft Zira Desktop", "en-US", { localService: true }),
    voice("Microsoft David Desktop", "en-US", { localService: true })
  ];
  const selected = resolvePreferredEnglishVoice(candidates);
  assert.equal(selected.name, "Microsoft David Desktop");
  assert.equal(selected.localService, true);
  assert.equal(resolvePreferredEnglishVoice([...candidates].reverse()).name, "Microsoft David Desktop");
});

test("voice URI breaks an otherwise identical local-voice tie deterministically", () => {
  const candidates = [
    voice("System English", "en-US", {
      localService: true,
      voiceURI: "com.example.voice.z"
    }),
    voice("System English", "en-US", {
      localService: true,
      voiceURI: "com.example.voice.a"
    })
  ];

  assert.equal(resolvePreferredEnglishVoice(candidates).voiceURI, "com.example.voice.a");
  assert.equal(resolvePreferredEnglishVoice([...candidates].reverse()).voiceURI, "com.example.voice.a");
});

test("local priority is en-US, Daniel, en-GB, then another local English voice", () => {
  assert.equal(resolvePreferredEnglishVoice([
    voice("Zulu English", "en-ZA", { localService: false }),
    voice("Daniel", "en-GB", { localService: true }),
    voice("Alex", "en-US", { localService: true })
  ]).name, "Alex");

  assert.equal(resolvePreferredEnglishVoice([
    voice("Zulu English", "en-ZA", { localService: true }),
    voice("Daniel", "en-GB", { localService: true })
  ]).name, "Daniel");

  assert.equal(resolvePreferredEnglishVoice([
    voice("Zulu English", "en-ZA", { localService: true })
  ]).name, "Zulu English");
});

test("a normal local en-GB voice is eligible when no local en-US voice exists", () => {
  const selected = resolvePreferredEnglishVoice([
    voice("Google US English", "en-US", { localService: false }),
    voice("Microsoft Hazel Desktop", "en-GB", { localService: true })
  ]);
  assert.equal(selected.name, "Microsoft Hazel Desktop");
  assert.equal(selected.localService, true);
});

test("remote-only English voice lists return null", () => {
  const remoteLists = [
    [voice("Google US English", "en-US", { localService: false })],
    [voice("Google UK English Female", "en-GB", { localService: false })],
    [voice("Samantha", "en-US", { localService: false })],
    [voice("Cloud English Voice", "en-US", { localService: false })],
    [voice("Browser Default", "en-US", { localService: false, default: true })]
  ];

  for (const voices of remoteLists) {
    assert.equal(resolvePreferredEnglishVoice(voices), null);
  }
});

test("missing or non-boolean localService trust markers fail closed", async () => {
  const cases = [
    { name: "Unknown English", lang: "en-US" },
    { name: "String Local English", lang: "en-US", localService: "true" }
  ];

  for (const candidate of cases) {
    MockUtterance.created = 0;
    assert.equal(resolvePreferredEnglishVoice([candidate]), null);
    const synthesis = new MockSynthesis([candidate]);
    const controller = createSpeechController({
      synthesis,
      Utterance: MockUtterance,
      voiceWaitMs: 0
    });

    assert.equal(await controller.speak("education"), false);
    assert.equal(MockUtterance.created, 0);
    assert.equal(synthesis.spoken.length, 0);
  }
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
  synthesis.voices = [voice("Samantha", "en-US")];
  synthesis.emit("voiceschanged");

  assert.deepEqual(await Promise.all([first, second]), [false, true]);
  assert.equal(MockUtterance.created, 1);
  assert.equal(synthesis.spoken.length, 1);
  assert.equal(synthesis.spoken[0].text, "second");
  assert.equal(synthesis.cancelCalls, 0);
  assert.equal(synthesis.listenerCount("voiceschanged"), 0);
});

test("empty and remote-only voice events keep waiting for a trusted local voice", async () => {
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

  synthesis.voices = [voice("Google US English", "en-US", { localService: false })];
  synthesis.emit("voiceschanged");
  assert.equal(synthesis.spoken.length, 0);
  assert.equal(synthesis.listenerCount("voiceschanged"), 1);

  synthesis.voices = [voice("Samantha", "en-US", { localService: true })];
  synthesis.emit("voiceschanged");

  assert.equal(await pending, true);
  assert.equal(synthesis.spoken.length, 1);
  assert.equal(synthesis.spoken[0].voice.name, "Samantha");
  assert.equal(synthesis.spoken[0].voice.localService, true);
  assert.equal(synthesis.listenerCount("voiceschanged"), 0);
});

test("an empty voice list fails closed and removes its listener", async () => {
  MockUtterance.created = 0;
  const synthesis = new MockSynthesis([]);
  const controller = createSpeechController({
    synthesis,
    Utterance: MockUtterance,
    voiceWaitMs: 5
  });

  assert.equal(await controller.speak("fallback"), false);
  assert.equal(MockUtterance.created, 0);
  assert.equal(synthesis.spoken.length, 0);
  assert.equal(synthesis.listenerCount("voiceschanged"), 0);
  assert.equal(controller.getDiagnostics().fallbackReason, "no-trusted-local-english-voice");
  assert.equal(controller.getDiagnostics().blocked, true);
  assert.equal(controller.getDiagnostics().blockedReason, "no-trusted-local-english-voice");
});

test("a remote-only list times out closed and removes its listener", async () => {
  MockUtterance.created = 0;
  const synthesis = new MockSynthesis([
    voice("Google US English", "en-US", { localService: false })
  ]);
  const controller = createSpeechController({
    synthesis,
    Utterance: MockUtterance,
    voiceWaitMs: 5
  });

  assert.equal(await controller.speak("education"), false);
  assert.equal(MockUtterance.created, 0);
  assert.equal(synthesis.spoken.length, 0);
  assert.equal(synthesis.listenerCount("voiceschanged"), 0);
  assert.equal(controller.getDiagnostics().blockedReason, "no-trusted-local-english-voice");
});

test("remote-only and novelty-only controllers submit zero utterances", async () => {
  const cases = [
    [voice("Google US English", "en-US", { localService: false })],
    [voice("Google UK English Female", "en-GB", { localService: false })],
    [voice("Samantha", "en-US", { localService: false })],
    [voice("Cloud English Voice", "en-US", { localService: false })],
    [voice("Browser Default", "en-US", { localService: false, default: true })],
    [voice("Zarvox", "en-US", { localService: true }), voice("Eddy", "en-US", { localService: true })]
  ];

  for (const voices of cases) {
    MockUtterance.created = 0;
    const synthesis = new MockSynthesis(voices);
    const controller = createSpeechController({
      synthesis,
      Utterance: MockUtterance,
      voiceWaitMs: 0
    });

    assert.equal(await controller.speak("education"), false);
    assert.equal(MockUtterance.created, 0);
    assert.equal(synthesis.spoken.length, 0);
    assert.equal(controller.getDiagnostics().blockedReason, "no-trusted-local-english-voice");
    assert.doesNotMatch(JSON.stringify(controller.getDiagnostics()), /education/);
  }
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

test("normal Windows en-US and local en-GB voices each submit one utterance", async () => {
  const cases = [
    {
      voices: [
        voice("Google US English", "en-US", { localService: false }),
        voice("Microsoft Zira Desktop", "en-US", { localService: true })
      ],
      expectedName: "Microsoft Zira Desktop"
    },
    {
      voices: [
        voice("Google UK English Female", "en-GB", { localService: false }),
        voice("Microsoft Hazel Desktop", "en-GB", { localService: true })
      ],
      expectedName: "Microsoft Hazel Desktop"
    }
  ];

  for (const { voices, expectedName } of cases) {
    MockUtterance.created = 0;
    const synthesis = new MockSynthesis(voices);
    const controller = createSpeechController({
      synthesis,
      Utterance: MockUtterance
    });

    assert.equal(await controller.speak("education"), true);
    assert.equal(MockUtterance.created, 1);
    assert.equal(synthesis.spoken.length, 1);
    assert.equal(synthesis.spoken[0].voice.name, expectedName);
    assert.equal(synthesis.spoken[0].voice.localService, true);
  }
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
  const synthesis = new MockSynthesis([voice("Samantha", "en-US")]);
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
  const synthesis = new MockSynthesis([voice("Samantha", "en-US")]);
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

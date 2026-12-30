"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const captureStatus = { textContent: "" };
globalThis.__AIMREAD_POPUP_TEST_MODE__ = true;
globalThis.document = {
  getElementById(id) {
    return id === "capture-status" ? captureStatus : null;
  }
};
globalThis.AimReadStore = {
  normalizeText(value) {
    return String(value || "").trim().replace(/\s+/g, " ");
  }
};
require("../popup.js");

const {
  cancelPopupOwnedSpeech,
  registerPopupSpeechLifecycle,
  resetPopupSpeechTestState,
  setSpeechModulePromiseForTest,
  speakText,
  speechFailureMessage
} = globalThis.AimReadPopupTestHooks;

function flushPromises() {
  return new Promise(resolve => setImmediate(resolve));
}

function deferred() {
  let resolve;
  const promise = new Promise(done => {
    resolve = done;
  });
  return { promise, resolve };
}

test.beforeEach(() => {
  resetPopupSpeechTestState();
  captureStatus.textContent = "";
});

test("rapid popup requests invoke speech once for only the latest text", async () => {
  const spoken = [];
  setSpeechModulePromiseForTest(Promise.resolve({
    speak(text) {
      spoken.push(text);
      return Promise.resolve(true);
    },
    cancelOwnedSpeech() {
      return false;
    }
  }));

  speakText("first");
  speakText("second");
  await flushPromises();

  assert.deepEqual(spoken, ["second"]);
});

test("a stale module completion cannot start popup speech", async () => {
  const moduleLoad = deferred();
  const spoken = [];
  let cancelCalls = 0;
  setSpeechModulePromiseForTest(moduleLoad.promise);

  speakText("stale");
  cancelPopupOwnedSpeech();
  moduleLoad.resolve({
    speak(text) {
      spoken.push(text);
      return Promise.resolve(true);
    },
    cancelOwnedSpeech() {
      cancelCalls += 1;
      return false;
    }
  });
  await flushPromises();

  assert.deepEqual(spoken, []);
  assert.equal(cancelCalls, 1);
});

test("pagehide invalidates pending popup speech and cancels owned speech", async () => {
  const moduleLoad = deferred();
  const spoken = [];
  let cancelCalls = 0;
  let pagehideHandler = null;
  const target = {
    addEventListener(type, listener, options) {
      assert.equal(type, "pagehide");
      assert.deepEqual(options, { once: true });
      pagehideHandler = listener;
    }
  };

  setSpeechModulePromiseForTest(moduleLoad.promise);
  registerPopupSpeechLifecycle(target);
  speakText("closing popup");
  pagehideHandler();
  moduleLoad.resolve({
    speak(text) {
      spoken.push(text);
      return Promise.resolve(true);
    },
    cancelOwnedSpeech() {
      cancelCalls += 1;
      return true;
    }
  });
  await flushPromises();

  assert.deepEqual(spoken, []);
  assert.equal(cancelCalls, 1);
});

test("popup Speak shows the safe local-voice message when the controller blocks speech", async () => {
  let calls = 0;
  const speech = {
    speak() {
      calls += 1;
      return Promise.resolve(false);
    },
    getDiagnostics() {
      return { blockedReason: "no-trusted-local-english-voice" };
    },
    cancelOwnedSpeech() {
      return false;
    }
  };
  setSpeechModulePromiseForTest(Promise.resolve(speech));

  speakText("education");
  await flushPromises();

  assert.equal(calls, 1);
  assert.equal(captureStatus.textContent, speechFailureMessage(speech));
  assert.match(captureStatus.textContent, /No safe local English voice is available/);
  assert.match(captureStatus.textContent, /未找到安全的本地英语语音/);
});

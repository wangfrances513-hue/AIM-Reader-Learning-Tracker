"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const projectRoot = path.resolve(__dirname, "..");

function baseContext() {
  const context = {
    console,
    Date,
    Map,
    Math,
    Number,
    Object,
    Promise,
    Set,
    String,
    URL,
    URLSearchParams,
    WeakMap,
    clearTimeout,
    setTimeout
  };
  context.globalThis = context;
  context.window = context;
  context.top = context;
  context.location = { href: "https://aim-read.top/test", search: "" };
  context.document = {};
  return vm.createContext(context);
}

function runScript(context, filename) {
  const source = fs.readFileSync(path.join(projectRoot, filename), "utf8");
  vm.runInContext(source, context, { filename });
}

function installToast(context) {
  const toast = {
    textContent: "",
    classList: {
      add() {},
      remove() {}
    },
    _timer: null
  };
  context.document.getElementById = id => id === "aimread-toast" ? toast : null;
  context.setTimeout = () => 1;
  context.clearTimeout = () => undefined;
  return toast;
}

test("packaged speech controller loads before B and C entrypoints", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(projectRoot, "manifest.json"), "utf8"));
  const contentScripts = manifest.content_scripts[0].js;
  assert.ok(contentScripts.indexOf("speech.js") >= 0);
  assert.ok(contentScripts.indexOf("speech.js") < contentScripts.indexOf("content.js"));

  const reviewHtml = fs.readFileSync(path.join(projectRoot, "review.html"), "utf8");
  assert.ok(reviewHtml.indexOf('src="speech.js"') < reviewHtml.indexOf('src="review.js"'));
});

test("B content-page Speak delegates to the shared controller", async () => {
  const calls = [];
  const context = baseContext();
  context.__AIMREAD_CONTENT_TEST_MODE__ = true;
  context.AIMREAD_CONFIG = {};
  context.AimReadStore = {};
  context.AimReadSpeech = {
    speak(text) {
      calls.push(text);
      return Promise.resolve(true);
    },
    cancelOwnedSpeech() {
      return false;
    }
  };

  runScript(context, "content.js");
  assert.equal(await context.AimReadContentTestHooks.speak("education"), true);
  assert.deepEqual(calls, ["education"]);
});

test("C in-page Review Queue Speak delegates through the content controller", async () => {
  const calls = [];
  const context = baseContext();
  context.__AIMREAD_CONTENT_TEST_MODE__ = true;
  context.AIMREAD_CONFIG = {};
  context.AimReadStore = {};
  context.AimReadSpeech = {
    speak(text) {
      calls.push(text);
      return Promise.resolve(true);
    },
    cancelOwnedSpeech() {
      return false;
    }
  };

  runScript(context, "content.js");
  const speakControl = { dataset: { speakWord: "education" } };
  const target = {
    closest(selector) {
      return selector === "[data-speak-word]" ? speakControl : null;
    }
  };
  await context.AimReadContentTestHooks.handleClick({ target, isTrusted: true });
  await Promise.resolve();
  assert.deepEqual(calls, ["education"]);
});

test("B content-page Speak fails closed with a safe local-voice message", async () => {
  const calls = [];
  const context = baseContext();
  const toast = installToast(context);
  context.__AIMREAD_CONTENT_TEST_MODE__ = true;
  context.AIMREAD_CONFIG = {};
  context.AimReadStore = {};
  context.AimReadSpeech = {
    speak(text) {
      calls.push(text);
      return Promise.resolve(false);
    },
    getDiagnostics() {
      return { blockedReason: "no-trusted-local-english-voice" };
    },
    cancelOwnedSpeech() {
      return false;
    }
  };

  runScript(context, "content.js");
  assert.equal(await context.AimReadContentTestHooks.speak("education"), false);
  assert.deepEqual(calls, ["education"]);
  assert.equal(
    toast.textContent,
    context.AimReadContentTestHooks.speechFailureMessage(context.AimReadSpeech)
  );
  assert.match(toast.textContent, /No safe local English voice is available/);
});

test("C in-page Review Queue Speak surfaces the same fail-closed result", async () => {
  const calls = [];
  const context = baseContext();
  const toast = installToast(context);
  context.__AIMREAD_CONTENT_TEST_MODE__ = true;
  context.AIMREAD_CONFIG = {};
  context.AimReadStore = {};
  context.AimReadSpeech = {
    speak(text) {
      calls.push(text);
      return Promise.resolve(false);
    },
    getDiagnostics() {
      return { blockedReason: "no-trusted-local-english-voice" };
    },
    cancelOwnedSpeech() {
      return false;
    }
  };

  runScript(context, "content.js");
  const speakControl = { dataset: { speakWord: "education" } };
  const target = {
    closest(selector) {
      return selector === "[data-speak-word]" ? speakControl : null;
    }
  };
  await context.AimReadContentTestHooks.handleClick({ target, isTrusted: true });
  await new Promise(resolve => setImmediate(resolve));

  assert.deepEqual(calls, ["education"]);
  assert.match(toast.textContent, /No safe local English voice is available/);
  assert.match(toast.textContent, /未找到安全的本地英语语音/);
});

test("standalone Review workspace English Speak delegates to the shared controller", async () => {
  const calls = [];
  const context = baseContext();
  context.__AIMREAD_REVIEW_TEST_MODE__ = true;
  context.AIMREAD_CONFIG = {};
  context.AimReadStore = {};
  context.AimReadSpeech = {
    speak(text) {
      calls.push(text);
      return Promise.resolve(true);
    },
    cancelOwnedSpeech() {
      return false;
    }
  };

  runScript(context, "review.js");
  context.ReviewWorkspaceTestHooks.state.queue = [{ label: "education" }];
  assert.equal(await context.ReviewWorkspaceTestHooks.speakCurrent(), true);
  assert.deepEqual(calls, ["education"]);
});

test("standalone Review routes Unicode Latin labels through the shared controller", async () => {
  const calls = [];
  const context = baseContext();
  context.__AIMREAD_REVIEW_TEST_MODE__ = true;
  context.AIMREAD_CONFIG = {};
  context.AimReadStore = {};
  context.AimReadSpeech = {
    speak(text) {
      calls.push(text);
      return Promise.resolve(true);
    },
    cancelOwnedSpeech() {
      return false;
    }
  };

  runScript(context, "review.js");
  const labels = ["education", "café", "cafe\u0301", "naïve", "résumé", "coöperate"];
  for (const label of labels) {
    context.ReviewWorkspaceTestHooks.state.queue = [{ label }];
    assert.equal(await context.ReviewWorkspaceTestHooks.speakCurrent(), true);
  }
  assert.deepEqual(calls, labels);
});

test("standalone Review blocks unsupported scripts without any direct speech fallback", async () => {
  const controllerCalls = [];
  let directSpeakCalls = 0;
  let directCancelCalls = 0;
  let directUtteranceConstructions = 0;
  const context = baseContext();
  context.__AIMREAD_REVIEW_TEST_MODE__ = true;
  context.AIMREAD_CONFIG = {};
  context.AimReadStore = {};
  context.speechSynthesis = {
    speak() {
      directSpeakCalls += 1;
    },
    cancel() {
      directCancelCalls += 1;
    }
  };
  context.SpeechSynthesisUtterance = function MockDirectUtterance() {
    directUtteranceConstructions += 1;
  };
  context.AimReadSpeech = {
    speak(text) {
      controllerCalls.push(text);
      return Promise.resolve(true);
    },
    cancelOwnedSpeech() {
      return false;
    }
  };

  runScript(context, "review.js");
  const status = { textContent: "", dataset: {} };
  assert.equal(context.ReviewWorkspaceTestHooks.setStatusElementForTest(status), true);
  const unsupportedLabels = ["教育", "образование", "تعليم", "education 教育", "123"];
  for (const label of unsupportedLabels) {
    context.ReviewWorkspaceTestHooks.state.queue = [{ label }];
    assert.equal(await context.ReviewWorkspaceTestHooks.speakCurrent(), false);
  }

  assert.deepEqual(controllerCalls, []);
  assert.equal(directSpeakCalls, 0);
  assert.equal(directCancelCalls, 0);
  assert.equal(directUtteranceConstructions, 0);
  assert.match(status.textContent, /Pronunciation is unavailable for this language/);
  assert.match(status.textContent, /当前语言暂不支持安全朗读/);
  assert.equal(status.dataset.tone, "error");
});

test("standalone Review surfaces the safe message when local speech is blocked", async () => {
  const context = baseContext();
  context.__AIMREAD_REVIEW_TEST_MODE__ = true;
  context.AIMREAD_CONFIG = {};
  context.AimReadStore = {};
  context.AimReadSpeech = {
    speak() {
      return Promise.resolve(false);
    },
    getDiagnostics() {
      return { blockedReason: "no-trusted-local-english-voice" };
    },
    cancelOwnedSpeech() {
      return false;
    }
  };

  runScript(context, "review.js");
  const status = { textContent: "", dataset: {} };
  assert.equal(context.ReviewWorkspaceTestHooks.setStatusElementForTest(status), true);
  context.ReviewWorkspaceTestHooks.state.queue = [{ label: "education" }];
  assert.equal(await context.ReviewWorkspaceTestHooks.speakCurrent(), false);
  const message = context.ReviewWorkspaceTestHooks.speechFailureMessage(context.AimReadSpeech);
  assert.equal(status.textContent, message);
  assert.equal(status.dataset.tone, "error");
  assert.match(message, /No safe local English voice is available/);
  assert.match(message, /未找到安全的本地英语语音/);
});

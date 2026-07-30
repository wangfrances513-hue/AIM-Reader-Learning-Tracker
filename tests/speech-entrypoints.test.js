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

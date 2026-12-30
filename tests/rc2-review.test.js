"use strict";
// Real scripts, local synthetic storage only. AIM_ROOT may point at an unpacked archive.
const test = require("node:test");
const assert = require("node:assert/strict");
const {webcrypto} = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = process.env.AIM_ROOT || path.resolve(__dirname, "..");
const run = (name, ctx) => vm.runInContext(fs.readFileSync(path.join(root, name), "utf8"), ctx, {filename: name});
const copy = value => JSON.parse(JSON.stringify(value));
const actions = ["completeReviewTask", "markReviewTaskHard", "markReviewTaskAgain"];
const active = data => data.review_tasks.find(task => !task.archived && !task.reviewed);

async function fixture() {
  const db = {}, noop = {addListener() {}};
  const local = {
    async get(keys) {
      const names = keys == null ? Object.keys(db) : [keys].flat();
      return copy(Object.fromEntries(names.filter(k => Object.hasOwn(db, k)).map(k => [k, db[k]])));
    },
    async set(items) { Object.assign(db, copy(items)); }
  };
  const runtime = {
    id: "review-fixture", getURL: name => "chrome-extension://review-fixture/" + name,
    onMessage: {addListener(fn) { runtime.receive = fn; }}, onStartup: noop, onInstalled: noop,
    sendMessage(message) {
      return new Promise((resolve, reject) => {
        const sender = {id: runtime.id, url: runtime.getURL("review.html"), frameId: 0};
        if (!runtime.receive(copy(message), sender, reply => resolve(copy(reply)))) reject(Error("unhandled"));
      });
    }
  };
  const ctx = vm.createContext({chrome: {runtime, storage: {local}, alarms: {onAlarm: noop},
    contextMenus: {onClicked: noop}, notifications: {onClicked: noop}},
    crypto: webcrypto, URL, TextEncoder, addEventListener() {},
    importScripts(...files) { for (const name of files) run(name, ctx); }
  });
  ctx.self = ctx;
  run("background.js", ctx);
  await vm.runInContext("mutationQueue", ctx);
  const store = ctx.AimReadStore;
  await store.saveWord({word: "harbor", original_sentence: "The harbor sheltered the boats."});
  return {db, store, main: () => db[store.STORE_KEY], shown: async () => active(await store.getData())};
}

test("editing a displayed prompt blocks all three actions on live and detached tasks", async () => {
  for (const field of ["word", "expression", "note", "meaning", "hint", "source_url", "source_title",
    "original_sentence", "my_sentence", "context", "use_case", "english_definition", "memory_level"]) {
    const {store, db, shown} = await fixture();
    const old = await shown();
    const value = field === "memory_level" ? "A" : field === "source_url" ? "https://aim-read.top/daily-feed/b" : "harvest";
    await store.updateRecord("words", old.item_id, {[field]: value});
    const before = copy(db);
    for (const action of actions) {
      for (const snapshot of [old, copy(old)]) {
        await assert.rejects(store[action](old.id, snapshot), {code: "STALE_REVIEW"}, field + " " + action);
      }
    }
    assert.deepEqual(db, before, field);
  }
});

test("equal timestamps cannot hide a changed prompt, completion history or legacy task detail", async () => {
  for (const [collection, patch] of [
    ["words", {translation: "changed detail"}],
    ["words", {review_schedule: {current_stage: "D0", completed_stages: ["D1"]}}],
    ["review_tasks", {translation: "changed detail"}]
  ]) {
    const {store, main, db, shown} = await fixture();
    const old = await shown();
    Object.assign(main()[collection][0], patch);
    const before = copy(db);
    for (const action of actions) await assert.rejects(store[action](old.id, old), {code: "STALE_REVIEW"});
    assert.deepEqual(db, before);
  }
});

test("two identical Hard schedules still invalidate the older card", async () => {
  const {store, shown, db} = await fixture();
  const initial = await shown();
  await store.markReviewTaskHard(initial.id, initial);
  const first = await shown();
  await store.markReviewTaskHard(first.id, first);
  const second = await shown();
  assert.equal(second.review_due_date, first.review_due_date);
  const before = copy(db);
  await assert.rejects(store.completeReviewTask(first.id, first), {code: "STALE_REVIEW"});
  assert.deepEqual(db, before);
});

test("missing legacy versions and unrelated reading writes do not block a current review", async () => {
  const {store, main, shown} = await fixture();
  delete active(main()).updated_at;
  const legacy = await shown();
  await store.completeReviewTask(legacy.id, legacy);
  const d1 = await shown();
  await store.saveReadingSession({word_count: 21});
  await store.completeReviewTask(d1.id, d1);
  assert.equal(active(main()).review_stage, "D3");
});

test("stale review refreshes to the changed card and requires another reveal", async () => {
  const {store, db, main} = await fixture();
  const nodes = {};
  const node = () => ({
    dataset: {}, setAttribute() {}, replaceChildren() {}, append() {}, focus() {},
    addEventListener(event, callback) { this[event] = callback; }
  });
  const document = {
    readyState: "loading", body: node(), addEventListener(event, callback) { this[event] = callback; },
    getElementById(id) { return nodes[id] ||= node(); }, createElement: node
  };
  const page = vm.createContext({AimReadStore: store, document, URL, URLSearchParams, addEventListener() {}});
  run("review.js", page);
  await document.DOMContentLoaded();
  assert.equal(nodes.word.textContent, "harbor");
  nodes["details-toggle"].click();
  assert.equal(nodes.good.disabled, false);
  await store.updateRecord("words", main().words[0].id, {word: "harvest", expression: "harvest"});
  const before = copy(db);
  await nodes.good.click();
  assert.deepEqual(db, before);
  assert.equal(nodes.word.textContent, "harvest");
  assert.equal(nodes.status.dataset.tone, "error");
  assert.equal(nodes.details.hidden, true);
  for (const button of ["good", "hard", "again"]) {
    assert.equal(nodes[button].disabled, true);
    await nodes[button].click();
    assert.deepEqual(db, before);
  }
  nodes["details-toggle"].click();
  await nodes.good.click();
  assert.equal(active(main()).review_stage, "D1");
  assert.equal(main().review_tasks.length, 2);
});

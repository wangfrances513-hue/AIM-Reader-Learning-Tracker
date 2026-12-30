"use strict";


const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = process.env.AIMREAD_TEST_ROOT || path.resolve(__dirname, "..");

function fixture(route = "/daily-feed/a") {
  const navigation = new EventTarget();
  const win = new EventTarget();
  const timers = new Map();
  const ctx = vm.createContext({
    __AIMREAD_CONTENT_TEST_MODE__: true, URL, URLSearchParams, console, navigation,
    location: new URL("https://aim-read.top" + route), history: {}, innerHeight: 800,
    addEventListener: win.addEventListener.bind(win), removeEventListener: win.removeEventListener.bind(win),
    setTimeout(fn, ms) { timers.set(fn, ms); return fn; }, clearTimeout(fn) { timers.delete(fn); },
    requestAnimationFrame: () => 1, cancelAnimationFrame() {}
  });
  ctx.window = ctx.top = ctx;
  // Model a directly loaded browser document and genuine panel input.
  const loaded = ctx.location.href;
  ctx.performance = {getEntriesByType: name => name === "navigation" ? [{name: loaded}] : []};
  navigation.currentEntry = {url: loaded, id: "initial", sameDocument: true};
  navigation.entries = () => [navigation.currentEntry];
  const page = { progress: 10, count: 1000, title: "Synthetic A" };
  const fields = {};
  const button = { dataset: { action: "save-reading" }, disabled: false };
  const classList = { add() {}, remove() {}, toggle() {}, contains() { return true; } };
  const toast = { classList };
  const panel = { classList, querySelector: () => ({}), querySelectorAll: () => [] };
  const home = () => ctx.location.pathname.startsWith("/home");
  const article = {
    isConnected: true, classList, innerText: "", closest: () => null,
    cloneNode() {
      return { textContent: home() ? "History and overview ".repeat(28)
        : "Reading progress " + page.progress + "%\n" + page.count + " words total\n" + (page.prose || "text ").repeat(100) };
    }
  };
  const card = Object.fromEntries(["word","original_sentence","my_sentence","use_case","note","source_title","source_url"]
    .map(k=>[k,{value:"",matches:()=>false,closest:()=>panel}]));
  const form = {elements:{namedItem:k=>card[k]},querySelector:()=>button};
  const body = {
    querySelector: s=>s==="[data-manual-add-form]" ? form : null,
    querySelectorAll: () => Object.values(fields),
    set innerHTML(html) {
      this.html = html;
      fields.status={value:"completed",dataset:{}};
      if(html.includes("data-manual-add-form")) for(const field of Object.values(card)) field.value="";
      for (const name of Object.keys(fields)) if(name!=="status") delete fields[name];
      for (const [, name, attrs] of html.matchAll(/<input id="aimread-reading-([^"]+)"([^>]*)>/g)) {
        const value = attrs.match(/value="([^"]*)"/)?.[1] || "";
        fields[name] = { value, defaultValue: value, dataset: {}, focus() {} };
      }
    }
  };
  ctx.document = {
    visibilityState: "visible", hasFocus: () => true, body: article, documentElement: article,
    querySelectorAll: () => [], removeEventListener() {},
    getElementById(id) {
      if (id === "aimread-toast") return toast;
      if (id === "aimread-panel") return panel;
      return fields[id.replace("aimread-reading-", "")] || null;
    },
    querySelector(s) {
      if (s === ".animate-shimmer" && page.loading) return {};
      if (s.includes("data-word-results")) return {innerHTML:""};
      if (s.startsWith("#aimread-panel")) return s.includes("save-reading") ? button : body;
      if (s.startsWith("article[data-reading-progress-root")) return home() ? null : article;
      if (s.startsWith("[data-article-title")) return { textContent: page.title };
      return null;
    }
  };
  for (const filename of ["config.js", "storage.js", "reading-activity.js", "content.js"]) {
    let source = fs.readFileSync(path.join(root, filename), "utf8");
    if (filename === "content.js") source = source.replace("globalThis.AimReadContentTestHooks = {",
      "$& showSelectionPop, selectionPayload, wordPayloadFromPoint, saveManualWord, renderPanel,");
    vm.runInContext(source, ctx, { filename });
  }
  const h = ctx.AimReadContentTestHooks;
  const store = ctx.AimReadStore;
  const requests = [];
  h.state.data = store.normalizeData({});
  store.getData = async () => h.state.data;
  // This suite holds UI acknowledgments. Protocol, persistence and generation
  // checks run against the real broker in the dedicated storage tests.
  for (const [method,operation] of [["saveReadingSession","SAVE_READING_SESSION"],["saveWord","SAVE_WORD"]]) {
    store[method] = payload => new Promise((resolve,reject)=>requests.push({operation,payload,resolve,reject}));
  }
  h.initializeRouteState();
  h.installRouteChangeHandling();
  h.state.selectedTab = "reading";
  h.renderReading();
  return {
    h, ctx, article, page, fields, body, requests, button, toast, card, form,
    click(action = "save-reading", detail = 1) {
      const target = { closest(s) {
        if (s === "[data-action]") return { dataset: { action } };
        if (s === "#aimread-panel" || s === '[data-aim-tracker-root="true"]') return panel;
        return null;
      } };
      return h.handleClick({ target, isTrusted: true, detail });
    },
    commit(index = 0) {
      const m = requests[index];
      const result = store.applyBrokerOperation(h.state.data, m.operation, m.payload);
      h.state.data = result.data;
      m.resolve(result.result);
    },
    type(key,value,isTrusted=true) {
      const target = h.state.selectedTab === "reading" ? fields[key] : card[key];
      target.value=String(value);
      target.matches = s=>s==="#aimread-reading-"+key;
      target.closest = ()=>panel;
      h.handleInput({target,isTrusted});
    },
    enterProgress(value,trusted=true){this.type("progress",value,trusted)},
    fill(name="A",title="Manual A",progress=42) {
      this.type("title",title);
      this.type("count",1000);
      this.type("url","https://aim-read.top/daily-feed/"+name);
      if(progress!==null)this.type("progress",progress);
    },
    navigate(path, kind = "currententrychange") {
      ctx.location.pathname = path;
      if (kind) (kind === "popstate" ? win : navigation).dispatchEvent(new Event(kind));
      for (const [fn, ms] of timers) if (!ms) { timers.delete(fn); fn(); }
    }
  };
}

function select(f, sentence = "The harbor sheltered the boats.", occurrence = "harbor") {
  const offset = sentence.lastIndexOf(occurrence);
  const block = { isConnected: true, innerText: sentence, textContent: sentence };
  const parentElement = { closest: () => block };
  const node = { nodeType: 3, nodeValue: occurrence, parentElement, isConnected: true };
  const range = { startContainer: node, endContainer: node, startOffset: 0, endOffset: occurrence.length,
    commonAncestorContainer: node, getBoundingClientRect: () => ({ left: 90, top: 100 }) };
  f.ctx.Node = { TEXT_NODE: 3, ELEMENT_NODE: 1 };
  f.ctx.getSelection = () => ({ toString: () => occurrence, rangeCount: 1, getRangeAt: () => range });
  f.ctx.document.createRange = () => ({
    selectNodeContents() {}, setEnd(_node, end) { this.end = offset + end; },
    toString() { return sentence.slice(0, this.end); }
  });
  f.ctx.document.caretPositionFromPoint = () => ({ offsetNode: node, offset: 2 });
  const get = f.ctx.document.getElementById;
  const pop = { style: {} };
  f.ctx.document.getElementById = id => id === "aimread-selection-pop" ? pop : get(id);
  return { node, block, parentElement };
}
module.exports={fixture,select};

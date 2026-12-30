"use strict";
// Real scripts, synthetic extension storage. No browser profile or site access.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const root = process.env.AIM_ROOT || path.resolve(__dirname, "..");
const fixture = fs.readFileSync(path.join(__dirname,"rc2-backup.test.js"), "utf8").split("async function sample()")[0];
const worker = new Function("require", "__dirname", "process", fixture + "\nreturn worker;")(require, __dirname, process);
const load = (ctx, file) => vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), ctx, {filename:file});
const copy = v => JSON.parse(JSON.stringify(v));
const sentence = "Read this passage carefully.";
const prefix = "https://aim-read.top/daily-feed/";
const card = {word:"carefully", original_sentence:sentence, sentence, context:sentence, date:"2024-05-06"};
const link = key => key ? prefix + key : "";
const active = data => data.review_tasks.filter(t => !t.reviewed && !t.archived);

function views(store, data) {
  const ctx = vm.createContext({AimReadStore: store, URL, URLSearchParams, location:new URL(prefix + "x"),
    __AIMREAD_CONTENT_TEST_MODE__:true, __AIMREAD_POPUP_TEST_MODE__:true, __AIMREAD_REVIEW_TEST_MODE__:true});
  ctx.window = ctx.top = ctx;
  for (const file of ["review.js","popup.js","content.js"]) load(ctx, file);
  ctx.AimReadPopupTestHooks.state.data = ctx.AimReadContentTestHooks.state.data = data;
  return {review:ctx.ReviewWorkspaceTestHooks, panel:ctx.AimReadContentTestHooks, popup:ctx};
}

async function workspace(store) {
  const nodes = {};
  const node = () => ({
    dataset:{}, setAttribute() {}, replaceChildren() {}, append() {}, focus() {}, querySelector() {return node();},
    addEventListener(event, callback) { this[event] = callback; }
  });
  const document = {readyState:"loading", body:node(), addEventListener(event, callback) {this[event] = callback;},
    getElementById(id){return nodes[id] ||= node();}, createElement:node};
  const ctx = vm.createContext({AimReadStore:store, document, URL, URLSearchParams, addEventListener() {}});
  load(ctx, "review.js");
  await document.DOMContentLoaded();
  return {nodes, state:ctx.ReviewWorkspaceTestHooks.state,
    async good() {nodes["details-toggle"].click(); await nodes.good.click();}};
}

test("Xedit: replace and clear source fields, retain history, reject the pre-edit card", async () => {
  const h = await worker();
  await h.s.saveWord({...card, source_title:"Navigation A", source_url:link("a")});
  const old = active(await h.s.getData())[0];
  const before = copy(h.main().review_tasks[0]);
  await h.s.updateRecord("words", old.item_id, {original_sentence:"",sentence:"",source_title:"Navigation B",source_url:link("b")});
  const current = h.main().words[0];
  assert.deepEqual([current.original_sentence,current.sentence,current.context,current.source_title,current.source_url],
    ["","","","Navigation B",link("b")]);
  const data = await h.s.getData();
  const {review,panel,popup} = views(h.s, data);
  const entry = review.buildReviewQueue(data)[0];
  const title = review.detailEntries(entry).find(row => row.name === "Source article");
  assert.deepEqual(copy(title), {name:"Source article", value:"Navigation B", url:link("b")});
  assert.equal(panel.reviewSidecarDetailEntries(panel.reviewSidecarEntry(entry.task, { ...data, words: [entry.item] })).find(row => row.label === "Source").href, link("b"));
  assert.ok(!popup.renderWordItem(entry.item).includes(sentence));
  await h.s.updateRecord("words", old.item_id, {source_title:"",source_url:""});
  const cleared = await h.s.getData();
  const next = review.buildReviewQueue(cleared)[0];
  assert.equal(next.item.source_title, "");
  assert.equal(next.item.source_url, "");
  assert.ok(!review.detailEntries(next).some(row => row.name.startsWith("Source")));
  assert.ok(!panel.reviewSidecarDetailEntries(panel.reviewSidecarEntry(next.task, cleared)).some(row => ["Source","Original Sentence"].includes(row.label)));
  assert.ok(!panel.wordRowHtml(next.item).includes("Navigation"));
  const snapshot = copy(h.db);
  await assert.rejects(h.s.completeReviewTask(old.id, old), {code:"STALE_REVIEW"});
  assert.deepEqual(h.db, snapshot);
  assert.equal(cleared.review_tasks.length, 1);
  assert.deepEqual({...copy(h.main().review_tasks[0]),updated_at:before.updated_at},before);
  assert.equal((await h.s.checkedBackup()).restorable,true);
});

test("Xqueue: Good on one of three linked or blank cards leaves two, then checks the real remaining workload", async () => {
  const h = await worker();
  for (const key of ["a","b",""]) await h.s.saveWord({...card,source_url:link(key)});
  assert.equal(h.main().words.length,3);
  const page = await workspace(h.s);
  assert.equal(page.nodes["cards-left"].textContent,"3 cards left");
  await page.good();
  assert.equal(page.nodes["cards-left"].textContent,"2 cards left");
  assert.equal(page.nodes.empty.hidden,true);
  assert.equal(page.nodes.good.disabled,true);
  assert.equal(active(h.main()).filter(t=>t.review_stage==="D0").length,2);
  assert.equal(active(h.main()).filter(t=>t.review_stage==="D1").length,1);
  await page.good();
  await page.good();
  assert.equal(active(h.main()).filter(t=>t.review_stage==="D1").length,3);
  assert.equal(page.nodes.empty.hidden,true);
  assert.equal(page.nodes["cards-left"].textContent,"3 cards left");
  assert.ok(page.state.queue.every(entry=>entry.task.review_stage==="D1"));
});

test("case-sensitive links and title-only cards survive across all queues, identical edits never merge records", async () => {
  const h = await worker();
  for (const [id,title] of [["A",""],["a",""],["","One"],["","Two"],["",""],["A",""]]) {
    await h.s.saveWord({...card,source_title:title,source_url:link(id)});
  }
  assert.equal(h.main().words.length,5);
  assert.equal(h.main().words[0].count,2);
  await h.s.updateRecord("words", h.main().words[0].id, {source_url:link("a")});
  const data = await h.s.getData();
  const {review,panel,popup} = views(h.s,data);
  const ids = copy(active(data).map(t=>t.id)).sort();
  for (const queue of [review.buildReviewQueue(data).map(e=>e.task),panel.reviewSidecarQueue(data),popup.reviewGroups().overdue]) {
    assert.deepEqual(copy(queue.map(t=>t.id)).sort(),ids);
  }
  const snapshot = copy(h.db);
  await assert.rejects(h.s.saveWord({...card,source_url:link("a")}), {code:"AMBIGUOUS_TARGET"});
  assert.deepEqual(h.db,snapshot);
});

test("legacy aliases are visible until edited, a note-only change preserves the longer context and detached task history", async () => {
  const h = await worker();
  await h.s.saveWord({...card, context:sentence+" A second sentence."});
  const word = h.main().words[0];
  Object.assign(word,{article_url:link("old"),article_title:"Old title",source_sentence:sentence});
  Object.assign(active(h.main())[0],{source_url:link("old"),source_title:"Old title",original_sentence:sentence});
  await h.s.updateRecord("words",word.id,{note:"Keep this",original_sentence:sentence,sentence});
  const data = await h.s.getData();
  assert.equal(data.words[0].context,sentence+" A second sentence.");
  const {review,panel} = views(h.s,data);
  assert.ok(panel.wordRowHtml(data.words[0]).includes("Old title"));
  await h.s.updateRecord("words",word.id,{original_sentence:"Updated.",source_url:"",source_title:""});
  const entry = review.buildReviewQueue(await h.s.getData())[0];
  assert.equal(entry.item.context,"Updated.");
  assert.equal(entry.item.sentence,"Updated.");
  assert.equal(entry.task.source_title,"Old title");
  assert.ok(!review.detailEntries(entry).some(row=>row.value==="Old title" || row.url===link("old")));
  assert.ok(!panel.reviewSidecarDetailEntries(panel.reviewSidecarEntry(entry.task, { ...data, words: [entry.item] })).some(row=>row.value==="Old title" || row.href===link("old")));
  await h.s.updateRecord("words",word.id,{sentence:""});
  assert.ok(!review.detailEntries(review.buildReviewQueue(await h.s.getData())[0]).some(row=>row.name.startsWith("Source")));
});

test("popup preview clears all sentence fields without losing unchanged extended context", async () => {
  const h = await worker();
  const {popup} = views(h.s,await h.s.getData());
  let input = sentence;
  popup.document = {getElementById:id=>({value:id==="card-original-sentence" ? input : ""})};
  const previous = {...card,context:sentence+" More text."};
  assert.equal(popup.enrichWordObject(previous).context,previous.context);
  for (input of ["", "Replacement."]) {
    const edited = popup.enrichWordObject(previous);
    assert.deepEqual([edited.original_sentence,edited.sentence,edited.context],[input,input,input]);
  }
});

test("distinct tasks retain same-text parents, completed history, profile and ID type", async () => {
  const h = await worker();
  const task = {id:"a",item_id:1,item_type:"word",profile_id:"p1"};
  const rows = [task,task,{...task,id:"b",item_type:"expression"},{...task,id:"c",item_id:"1"},
    {...task,id:"d",reviewed:true},{...task,id:"e",reviewed:true},{...task,profile_id:"p2"}];
  assert.deepEqual(copy(h.s.distinctReviewTasks(rows)),[rows[0],rows[3],rows[4],rows[5],rows[6]]);
});

test("due today ends normally, but a failed post-grade refresh never reports completion or offers a second grade", async () => {
  for (const unavailable of [false,true]) {
    const h = await worker();
    await h.s.saveWord({word:"harbor"});
    const page = await workspace(h.s);
    if (unavailable) h.s.getData = async () => {throw Error("read unavailable");};
    await page.good();
    assert.equal(page.nodes.card.hidden,true);
    assert.equal(page.nodes.status.dataset.tone,unavailable?"error":"success");
    assert.match(page.nodes.status.textContent,unavailable?/saved.*refresh/i:/Review complete/);
    assert.equal(page.nodes.good.disabled,true);
    const snapshot = copy(h.db);
    await page.nodes.good.click();
    assert.deepEqual(h.db,snapshot);
    assert.equal(h.main().review_tasks.length,2);
    assert.equal(active(h.main())[0].review_stage,"D1");
  }
});

test("a single recapture can add its missing sentence without creating a D0, ambiguous partial matches stop", async () => {
  const h = await worker();
  const bare = {word:card.word,source_url:link("a")};
  await h.s.saveWord(bare);
  const id = h.main().review_tasks[0].id;
  await h.s.saveWord({...card,source_url:bare.source_url});
  assert.deepEqual(h.main().review_tasks.map(t=>t.id),[id]);
  assert.equal(h.main().words[0].original_sentence,sentence);
  await h.s.saveWord({...bare, original_sentence:"Second example."});
  const before = copy(h.db);
  await assert.rejects(h.s.saveWord(bare),{code:"AMBIGUOUS_TARGET"});
  assert.deepEqual(h.db,before);
});

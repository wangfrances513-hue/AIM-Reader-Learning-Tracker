"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {fixture,select}=require("./reader-fixture.js");
// Contract changes: a selection may be staged but never implicitly saved.
test("busy-first and late paragraphs do not lend their title or URL to a draft",()=>{
  for(const busy of [true,false]){
    const f=fixture();f.page.loading=busy;
    f.navigate("/daily-feed/b");f.page.loading=false;
    select(f);const item=f.h.selectionPayload();
    assert.equal(item.source_url,"");assert.equal(item.source_title,"");
    assert.equal(f.requests.length,0);
  }
});
test("live spans and picker return a complete occurrence, without a source",()=>{
  const f=fixture(), {parentElement}=select(f,"The harbor was empty. The harbor sheltered the boats.");
  for(const item of [f.h.selectionPayload(), f.h.wordPayloadFromPoint(0,0,parentElement)]){
    assert.equal(item.sentence,"The harbor sheltered the boats.");assert.equal(item.source_url,"");
  }
});
test("a detached or edited paragraph cannot be replaced with a new selection under a pending Save", async () => {
  for (const replace of [true, false]) {
    const f = fixture();
    const { block } = select(f);
    f.h.showSelectionPop();
    if (replace) select(f);
    else block.innerText = block.textContent = "The harbor changed.";
    await f.click("save-selection");
    assert.equal(f.requests.length, 0);
  }
});

test("navigation invalidates previous selection including replacement at the same URL",()=>{
  for(const path of ["/daily-feed/a","/daily-feed/b"]){
    const f=fixture();select(f);f.h.showSelectionPop();f.navigate(path);
    assert.ok(!f.h.selectionPayload().word);assert.equal(f.requests.length,0);
  }
});
test("a frame without a matching selection cannot stage or submit a card",async()=>{
  const f=fixture();f.ctx.getSelection=()=>null;
  const reply=await new Promise(done=>f.h.handleRuntimeMessage({type:"AIMREAD_SAVE_SELECTION",text:"harbor"},{},done));
  assert.equal(reply.ok,false);assert.equal(f.requests.length,0);
});
test("a word split across inline nodes is completed from the selected paragraph", () => {
  const f = fixture();
  const { parentElement } = select(f, "The harbor sheltered the boats.", "har");
  assert.equal(f.h.selectionPayload().word, "harbor");
  assert.equal(f.h.wordPayloadFromPoint(0, 0, parentElement).word, "harbor");
});

test("the old article root on home cannot supply an actionable selection",()=>{
  const f=fixture();f.navigate("/home");select(f);assert.ok(!f.h.selectionPayload().word);
});
test("a late reading ACK keeps further changes made in the same form",async()=>{
  const f=fixture();f.fill();const pending=f.click();
  f.type("title","Next draft");f.type("progress",58);f.commit();await pending;
  assert.equal(f.fields.title.value,"Next draft");assert.equal(f.fields.progress.value,"58");
});
test("manual save is single-flight and its late ACK cannot clear a second word or reading draft",async()=>{
  const f=fixture();f.fill("a","Keep this");
  f.h.state.selectedTab="words";f.h.renderPanel();f.type("word","coast");
  const pending=f.h.saveManualWord(f.form);await f.h.saveManualWord(f.form);
  assert.equal(f.requests.length,1);f.type("word","shore");f.h.state.selectedTab="reading";f.h.renderPanel();
  f.commit();await pending;
  assert.equal(f.h.state.data.words[0].word,"coast");assert.equal(f.fields.title.value,"Keep this");
  f.h.state.selectedTab="words";f.h.renderPanel();assert.equal(f.card.word.value,"shore");
});

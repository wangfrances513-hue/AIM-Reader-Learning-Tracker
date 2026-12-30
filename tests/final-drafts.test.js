"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {fixture} = require("./reader-fixture.js");

function draft(f,id="a",percent=45,title="Title "+id.toUpperCase()) {
  f.fill(id,title,percent);
  f.type("count",949);
  f.type("time",6);
  f.type("round","intensive");
  f.type("status","partial");
}
const values=f=>Object.fromEntries(Object.entries(f.fields).map(([key,input])=>[key,input.value]));
const pairs=f=>Array.from(f.h.state.data.reading_sessions,r=>[r.article_id,r.progress_percent]);
function tab(f,name) {
  f.h.state.selectedTab=name;
  f.h.renderPanel();
}
function holdRead(f) {
  const s=f.ctx.AimReadStore;
  const ready=Promise.withResolvers(),read=Promise.withResolvers();
  const current=s.getData;
  s.getData=async()=>{
    s.getData=current;
    ready.resolve(structuredClone(f.h.state.data));
    return read.promise;
  };
  return {ready:ready.promise,release:read.resolve,fail:read.reject};
}
function holdReceipt(f,index=0) {
  const m=f.requests[index],s=f.ctx.AimReadStore;
  const {result,data}=s.applyBrokerOperation(f.h.state.data,m.operation,m.payload);
  f.h.state.data=data;
  return ()=>m.resolve(result);
}

test("S07read: an edit during readback inherits the entire visible draft through redraw and a second confirmation",async()=>{
  const f=fixture();
  draft(f);
  const read=holdRead(f),save=f.click();
  f.commit();
  const first=await read.ready;
  f.enterProgress(51);
  const snapshot=values(f);
  read.release(first);await save;
  assert.deepEqual(values(f),snapshot);
  tab(f,"words");tab(f,"reading");
  assert.deepEqual(values(f),snapshot);
  const second=f.click();
  assert.equal(f.requests.length,2);
  const payload=f.requests[1].payload;
  assert.deepEqual([payload.start_percent,payload.end_percent,payload.word_count,payload.effective_duration_ms,
    payload.completion_status,payload.reading_round],[45,51,949,360000,"partial","intensive"]);
  f.commit(1);await second;
  assert.deepEqual(pairs(f),[["a",45],["a",51]]);
});

test("S03ack: a held A receipt does not swallow an enabled B confirmation or label B as A",async()=>{
  const f=fixture();
  f.navigate("/daily-feed/b");draft(f,"b",70);
  f.navigate("/daily-feed/a","popstate");draft(f);
  const a=f.click(),releaseA=holdReceipt(f);
  // The old DOM button disappears on a route redraw. Simulate a fresh one.
  f.button.disabled=false;
  f.navigate("/daily-feed/b","popstate");
  assert.equal(f.button.disabled,false);
  const b=f.click();
  assert.equal(f.requests.length,2);
  f.commit(1);await b;
  const bNotice=f.toast.textContent;
  assert.match(bNotice,/Title B.*70%/);
  releaseA();await a;
  assert.equal(f.toast.textContent,bNotice);
  assert.deepEqual(pairs(f),[["a",45],["b",70]]);
  f.navigate("/daily-feed/a","popstate");
  assert.match(f.toast.textContent,/Title A.*45%/);
  assert.equal(f.fields.title.value,"");
});

test("an older A readback cannot replace a newer B revision or disturb B's next draft",async()=>{
  const f=fixture();draft(f);
  const read=holdRead(f),a=f.click();
  f.commit();f.h.state.data.meta.storage_revision=1;
  const early=await read.ready;
  f.navigate("/daily-feed/b");draft(f,"b",56);
  const b=f.click();assert.equal(f.requests.length,2);
  f.commit(1);f.h.state.data.meta.storage_revision=2;await b;
  draft(f,"b",60);
  const newer=values(f);
  read.release(early);await a;
  assert.deepEqual(pairs(f),[["a",45],["b",56]]);
  assert.equal(f.h.state.data.meta.storage_revision,2);
  assert.deepEqual(values(f),newer);
});

test("the in-flight draft stays locked across re-render and double clicks, and edit survives both success and failure",async()=>{
  for(const fail of [false,true]){
    const f=fixture();draft(f);
    const a=f.click();
    tab(f,"words");tab(f,"reading");
    assert.equal(f.button.disabled,true);
    await f.click();await f.click("save-reading",2);
    assert.equal(f.requests.length,1);
    f.type("title","Revised");f.enterProgress(71);
    const later=values(f);
    if(fail)f.requests[0].reject(new Error("synthetic quota"));
    else f.commit();
    await a;
    assert.equal(f.button.disabled,false);
    assert.deepEqual(values(f),later);
    assert.match(f.toast.textContent,/Title A.*45%/);
    assert.doesNotMatch(f.toast.textContent,/Revised|71%/);
    if(fail)assert.match(f.toast.textContent,/not confirmed/);
    const b=f.click();assert.equal(f.requests.length,2);f.commit(1);await b;
    assert.deepEqual(pairs(f),fail?[["a",71]]:[["a",45],["a",71]]);
  }
});

test("a delayed failure belongs to A alone and leaves B's in-flight button disabled",async()=>{
  const f=fixture();draft(f);const a=f.click();
  f.navigate("/daily-feed/b");draft(f,"b",70);
  const b=f.click();assert.equal(f.requests.length,2);
  f.requests[0].reject(new Error("synthetic"));await a;
  assert.equal(f.button.disabled,true);
  assert.equal(f.fields.title.value,"Title B");
  assert.doesNotMatch(f.toast.textContent||"",/Title A/);
  f.commit(1);await b;
  f.navigate("/daily-feed/a","popstate");
  assert.equal(f.fields.title.value,"Title A");
  assert.match(f.toast.textContent,/Title A.*45%.*not confirmed/);
  const retry=f.click();f.commit(2);await retry;
  assert.deepEqual(pairs(f),[["b",70],["a",45]]);
});

test("readback failure cannot duplicate a verified save or erase a later draft",async()=>{
  for(const edit of [false,true]){
    const f=fixture();draft(f);
    const read=holdRead(f),a=f.click();f.commit();await read.ready;
    if(edit)f.enterProgress(61);
    read.fail(new Error("synthetic read failure"));await a;
    assert.match(f.toast.textContent,/Title A.*45%.*history/i);
    assert.equal(f.fields.title.value,edit?"Title A":"");
    tab(f,"words");tab(f,"reading");
    assert.equal(f.fields.progress.value,edit?"61":"");
    const b=f.click();
    assert.equal(f.requests.length,edit?2:1);
    if(edit)f.commit(1);
    await b;
  }
});

test("discard retires only the local draft; even an identical re-entry is a new explicit intent",async()=>{
  for(const fail of [false,true]){
    const f=fixture();draft(f);
    const a=f.click();await f.click("discard-reading");
    assert.equal(f.fields.title.value,"");
    draft(f);
    const next=values(f);
    if(fail)f.requests[0].reject(new Error("synthetic"));else f.commit();
    await a;
    assert.deepEqual(values(f),next);
    const b=f.click();assert.equal(f.requests.length,2);f.commit(1);await b;
    assert.equal(pairs(f).length,fail?1:2);
  }
});

test("a closed panel defers the acknowledgement, and reopening cannot submit untrusted fields",async()=>{
  const f=fixture(),panel=f.ctx.document.getElementById("aimread-panel");
  let open=true;
  panel.classList={contains:()=>open,toggle:(_,v)=>{open=v}};
  draft(f);const a=f.click();
  await f.click("toggle-panel");assert.equal(open,false);
  f.requests[0].reject(new Error("synthetic"));await a;
  assert.doesNotMatch(f.toast.textContent||"",/Title A/);
  await f.click("toggle-panel");assert.equal(open,true);
  assert.match(f.toast.textContent,/Title A.*45%.*not confirmed/);
  f.type("title","Host injected",false);f.enterProgress(72);
  await f.click();assert.equal(f.requests.length,1);
  tab(f,"words");tab(f,"reading");assert.equal(f.fields.title.value,"Title A");
});

test("a partial transport response is not a receipt, and no failed draft is silently consumed",async()=>{
  const f=fixture();draft(f);
  const pending=f.click();
  f.requests[0].resolve({already_committed:true});
  await pending;
  assert.match(f.toast.textContent,/Title A.*45%.*not confirmed/);
  assert.equal(f.button.disabled,false);
  tab(f,"words");tab(f,"reading");
  assert.equal(f.fields.title.value,"Title A");
  assert.equal(f.fields.progress.value,"45");
  assert.deepEqual(pairs(f),[]);
});

test("stale or untrusted discard actions cannot delete the prior route's draft",async()=>{
  const f=fixture();draft(f);
  const before=values(f);
  const target={closest:s=>s==="[data-action]"?{dataset:{action:"discard-reading"}}:null};
  await f.h.handleClick({target,isTrusted:false,detail:1});
  tab(f,"words");tab(f,"reading");assert.deepEqual(values(f),before);
  f.navigate("/daily-feed/b",null);await f.click("discard-reading");
  f.navigate("/daily-feed/a","popstate");
  assert.deepEqual(values(f),before);assert.equal(f.requests.length,0);
});

test("editing the same draft after a verified ACK and failed read retains the legitimate next confirmation",async()=>{
  const f=fixture();draft(f);const first=f.click();
  const aRead=holdRead(f);f.commit();await aRead.ready;
  f.enterProgress(54);
  f.navigate("/daily-feed/b");
  const oldToast=f.toast.textContent;
  aRead.fail(new Error("read unavailable"));await first;
  assert.equal(f.toast.textContent,oldToast);
  f.navigate("/daily-feed/a","popstate");
  assert.match(f.toast.textContent,/Title A.*45%.*history/i);
  assert.equal(f.fields.title.value,"Title A");
  assert.equal(f.fields.progress.value,"54");
  const b=f.click();assert.equal(f.requests.length,2);f.commit(1);await b;
  assert.deepEqual(pairs(f),[["a",45],["a",54]]);
});

function wordDraft(f,word,meaning) {
  f.type("word",word);
  f.type("use_case",meaning);
  f.type("original_sentence","The "+word+" choice.");
}
const cards=f=>Array.from(f.h.state.data.words,w=>[w.word,w.use_case,w.count]);
const confirm=f=>f.h.saveManualWord(f.form);

test("S07: discarding first while its receipt is held permits one real second confirmation immediately",async()=>{
  const f=fixture();tab(f,"words");
  wordDraft(f,"first","one");
  const first=confirm(f),release=holdReceipt(f);
  await f.click("discard-word");
  wordDraft(f,"second","two");
  assert.equal(f.button.disabled,false);
  const second=confirm(f);await confirm(f);
  assert.equal(f.requests.length,2);
  release();await first;
  assert.equal(f.card.word.value,"second");
  assert.equal(f.button.disabled,true);
  assert.doesNotMatch(f.toast.textContent||"",/saved|first/i);
  f.commit(1);await second;
  assert.equal(f.button.disabled,false);
  assert.equal(f.card.word.value,"");
  assert.deepEqual(cards(f),[["first","one",1],["second","two",1]]);
  assert.equal(f.h.state.data.review_tasks.length,2);
  assert.match(f.toast.textContent,/second.*saved/i);
});

test("old word success, failure or stale read cannot override the replacement receipt or later edits",async()=>{
  for(const kind of ["ack","error","read"]){
    const f=fixture();tab(f,"words");wordDraft(f,"first","one");
    const first=confirm(f);
    const read=kind==="read"&&holdRead(f);
    const release=kind==="error"?()=>f.requests[0].reject(new Error("old failure")):holdReceipt(f);
    let old;
    if(read){f.h.state.data.meta.storage_revision=1;release();old=await read.ready}
    await f.click("discard-word");wordDraft(f,"second","two");
    const second=confirm(f);assert.equal(f.requests.length,2);
    f.commit(1);f.h.state.data.meta.storage_revision=2;await second;
    const latest=f.toast.textContent;
    wordDraft(f,"third","three");
    if(read)read.release(old);else release();
    await first;
    assert.equal(f.toast.textContent,latest);
    assert.equal(f.card.word.value,"third");
    assert.equal(f.card.use_case.value,"three");
    assert.equal(f.button.disabled,false);
    assert.equal(f.h.state.data.meta.storage_revision,2);
    assert.deepEqual(cards(f).at(-1),["second","two",1]);
  }
});

test("a failed current Word submission stays editable and retries once after reopening",async()=>{
  const f=fixture();tab(f,"words");wordDraft(f,"first","one");
  const first=confirm(f);
  f.type("use_case","changed");
  tab(f,"reading");tab(f,"words");
  assert.equal(f.button.disabled,true);await confirm(f);assert.equal(f.requests.length,1);
  f.requests[0].reject(new Error("quota"));await first;
  assert.match(f.toast.textContent,/first.*not confirmed/);
  assert.equal(f.button.disabled,false);
  assert.equal(f.card.use_case.value,"changed");
  const b=confirm(f);await confirm(f);assert.equal(f.requests.length,2);
  f.commit(1);await b;assert.deepEqual(cards(f),[["first","changed",1]]);
});

test("a missing word receipt or injected field value cannot consume a legitimate draft",async()=>{
  const f=fixture();tab(f,"words");wordDraft(f,"first","one");
  const first=confirm(f);
  f.requests[0].resolve({already_committed:true});await first;
  assert.equal(f.card.word.value,"first");assert.match(f.toast.textContent,/not confirmed/);
  f.type("word","untrusted",false);
  await confirm(f);assert.equal(f.requests.length,1);
  tab(f,"reading");tab(f,"words");
  assert.equal(f.card.word.value,"first");
  const detached={querySelector:()=>f.button};
  const held=f.h.saveManualWord(detached);assert.equal(f.requests.length,1);await held;
});

test("a delayed Word readback preserves changed meaning and defers the original notice off tab",async()=>{
  const f=fixture();tab(f,"words");wordDraft(f,"first","one");
  const read=holdRead(f),a=confirm(f);f.commit();
  const data=await read.ready;
  f.type("use_case","new meaning");tab(f,"reading");
  read.release(data);await a;
  assert.doesNotMatch(f.toast.textContent||"",/first/);
  tab(f,"words");
  assert.equal(f.card.word.value,"first");
  assert.equal(f.card.use_case.value,"new meaning");
  assert.match(f.toast.textContent,/first.*unsaved/);
  assert.equal(f.button.disabled,false);
});

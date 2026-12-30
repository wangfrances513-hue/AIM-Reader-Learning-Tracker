"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
// Reuse the existing synthetic broker, including its before/after crash checkpoints.
const source = fs.readFileSync(path.join(__dirname, "storage-broker.test.js"), "utf8").split('\ntest("two different Good')[0];
const {worker, video, word} = new Function("require","__dirname","process", source+"\nreturn {worker, video, word}")(require,__dirname,process);
const request = (s, op, id, value) => s.requestBrokerOperation(op, value, {mutationId:id});
const focus = (s,id,value) => request(s,"UPDATE_SETTING",id,{key:"focus",value});
test("a lost preference ACK cannot restore the old value, including after restart and other fields",async()=>{
  const {store,db,faults} = await worker();
  faults.dropReply=true;
  const [response] = await Promise.all([focus(store,"first",true),focus(store,"second",false)]);
  await store.updateSetting("recall",true);
  assert.equal(db[store.STORE_KEY+"Settings"].focus,false);
  assert.equal(response.value,false);
  const restarted=await worker(db);
  const before=structuredClone(db);
  await focus(restarted.store,"first",true);
  assert.deepEqual(db,before);
  assert.deepEqual(db[store.STORE_KEY+"Settings"],{focus:false,recall:true});
  assert.equal(restarted.main(),undefined);
});
test("exact late retries survive 80 intervening commits, a checkpoint and a restart, fresh rounds remain distinct",async()=>{
  const {store,db,faults,main,journal} = await worker();
  await request(store,"SAVE_VIDEO_SESSION","round",video);
  await request(store,"SAVE_WORD","word",word);
  await focus(store,"preference",true);
  for(let i=0;i<80;i++) await store.saveReadingSession({word_count:i+1});
  await focus(store,"newer",false);
  assert.equal(journal().recent.length,32);
  for(const state of [db,faults.beforeMain,faults.afterMain]){
    const h=await worker(structuredClone(state));
    const before=structuredClone(h.db);
    await request(h.store,"SAVE_VIDEO_SESSION","round",video);
    await request(h.store,"SAVE_WORD","word",word);
    assert.deepEqual(h.db,before);
    assert.equal(h.main().words[0].count,1);
    assert.equal(h.main().video_sessions.length,1);
    await h.store.saveVideoSession(video);
    assert.equal(h.main().video_sessions.length,2);
  }
  const restarted=await worker(db);
  await focus(restarted.store,"preference",true);
  assert.equal(db[store.STORE_KEY+"Settings"].focus,false);
  assert.equal(main().meta.storage_revision,82);
});
test("a retry without commit evidence cannot apply a stale change as a new request",async()=>{
  const {store,db,send}=await worker();
  await store.updateSetting("focus",false);
  const before=structuredClone(db);
  for(const [operation,payload] of [["UPDATE_SETTING",{key:"focus",value:true}],["SAVE_VIDEO_SESSION",video]]){
    const result=await send({type:store.MUTATION_MESSAGE_TYPE,operation,payload,mutation_id:"never-accepted",retry_only:true});
    assert.equal(result.ok,false);
    assert.deepEqual(db,before);
  }
});

test("pre-upgrade pending grades require the original version and remain intact for rollback", async () => {
  for (const expected of [undefined,{stage:"D0",due:"legacy",item:"fixture",profile:"default"}]){
    const h=await worker();
    await h.store.saveWord(word);
    await h.store.completeReviewTask(h.main().review_tasks[0].id);
    const interrupted=h.faults.beforeMain;
    const payload=interrupted[h.store.RECOVERY_KEY].pending.payload;
    if (expected) payload.expected=expected;
    else delete payload.expected;
    const before=structuredClone(interrupted);
    const next=await worker(interrupted);
    await assert.rejects(next.store.saveVideoSession(video),{code:"RECOVERY_AMBIGUOUS"});
    assert.deepEqual(interrupted,before);
    const finished=await worker(h.faults.afterMain);
    assert.equal(finished.journal().state,"idle");
    assert.equal(finished.main().review_tasks.length,2);
  }
});
test("confirmed quota failure leaves the prior committed library exportable, pending and ambiguous remain blocked",async()=>{
  const h=await worker();
  await h.store.saveWord(word);
  h.faults.quota=true;
  await assert.rejects(h.store.saveVideoSession(video),{code:"QUOTA_EXCEEDED"});
  const next=await worker(h.db);
  const before=structuredClone(h.db);
  const file=await next.store.checkedBackup();
  assert.equal(file.restorable,true);
  assert.equal(file.backup.words.length,1);
  assert.equal(file.backup.video_sessions.length,0);
  assert.deepEqual(next.db,before);
  for (const state of ["pending","ambiguous","invalid"]){
    next.journal().state=state;
    await assert.rejects(next.store.checkedBackup(),/pending/);
  }
});

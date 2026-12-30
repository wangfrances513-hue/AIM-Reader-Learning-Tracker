"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const harness = fs.readFileSync(path.join(__dirname,"storage-broker.test.js"),"utf8").split('\ntest("two different Good')[0];
const {worker,word,video}=new Function("require","__dirname","process",harness+"\nreturn {worker,word,video}")(require,__dirname,process);
const restore=(h,backup)=>h.send({type:"AIMREAD_RESTORE_EMPTY",backup});
const message=async(h,id="o1",operation="SAVE_VIDEO_SESSION",payload=video)=>({
  type:h.store.MUTATION_MESSAGE_TYPE,...await h.store.getLibraryContext(),mutation_id:id,operation,payload,retry_only:false
});
const declined=async(h,m,code)=>{
  const before=structuredClone(h.db), reply=await h.send(m);
  assert.equal(reply.ok,false);assert.equal(reply.error.code,code);assert.deepEqual(h.db,before);
};

test("generation binds an empty client before another window restores, including a first request in flight",async()=>{
  const src=await worker();await src.store.saveWord(word);
  const old=await src.store.getLibraryContext(),file=await src.store.currentBackup();
  assert.equal(JSON.stringify(file).includes(old.library_generation),false);
  const dest=await worker();await dest.store.getData();
  assert.deepEqual(dest.db,{});
  const before=await message(dest);
  assert.equal((await restore(dest,file)).ok,true);
  const after=structuredClone(dest.db);
  assert.notEqual(dest.main().meta.library_generation,old.library_generation);
  assert.notEqual(dest.main().meta.library_generation,before.library_generation);
  await declined(dest,before,"STALE_LIBRARY");
  await assert.rejects(dest.store.saveWord(word),{code:"STALE_LIBRARY"});
  await assert.rejects(dest.store.saveReadingSession({word_count:51}),{code:"STALE_LIBRARY"});
  assert.deepEqual(dest.db,after);
  const next=await worker(dest.db);
  await next.store.saveVideoSession(video);
  assert.equal(next.main().video_sessions.length,1);
  const race=await worker();
  const [request,applied]=await Promise.allSettled([race.store.saveWord(word),restore(race,file)]);
  assert.equal(applied.value.ok,true);assert.equal(request.reason.code,"STALE_LIBRARY");
  assert.equal(race.main().words[0].count,1);
});

test("a displayed task and its held first message cannot cross a restore even at matching ID and version",async()=>{
  const a=await worker();await a.store.saveWord(word);
  const file=await a.store.currentBackup(),shown=(await a.store.getData()).review_tasks[0];
  await a.store.completeReviewTask(shown.id,shown);
  const p=a.faults.beforeMain[a.store.RECOVERY_KEY].pending;
  const old=await message(a,p.mutation_id,p.operation_type,p.payload);
  const b=await worker();assert.equal((await restore(b,file)).ok,true);
  assert.deepEqual(b.main().review_tasks[0],structuredClone(file.review_tasks[0]));
  await declined(b,old,"STALE_LIBRARY");
  await declined(b,{...old,retry_only:true},"STALE_LIBRARY");
  await declined(b,{...old,...await b.store.getLibraryContext()},"STALE_LIBRARY");
  await assert.rejects(b.store.completeReviewTask(shown.id,shown),{code:"STALE_REVIEW"});
  await assert.rejects(b.store.completeReviewTask(shown.id,structuredClone(shown)),{code:"STALE_REVIEW"});
  const current=(await b.store.getData()).review_tasks[0];
  await b.store.completeReviewTask(current.id,current);assert.equal(b.main().review_tasks.length,2);
});

test("canonical payload, target, operation, profile and generation are checked in both journal tiers",async()=>{
  const start=await worker(),m=await message(start);
  await declined(start,{...m,library_generation:undefined},"STALE_LIBRARY");
  await declined(start,{...m,profile_id:"someone_else"},"STALE_LIBRARY");
  const first=await start.send(m);assert.equal(first.ok,true);
  for (const retired of [false,true]){
    if(retired)for(let i=0;i<65;i++)await start.store.saveReadingSession({word_count:i+1});
    const h=await worker(start.db);
    const before=structuredClone(h.db);
    const same=await h.send({...m,payload:Object.fromEntries(Object.entries(m.payload).reverse()),retry_only:true});
    assert.equal(same.ok,true);assert.equal(same.result.id,first.result.id);assert.equal(same.result.already_committed,true);
    assert.deepEqual(h.db,before);
    for (const retry_only of [false,true]){
      await declined(h,{...m,retry_only,payload:{...m.payload,episode:12}},"MUTATION_CONFLICT");
      await declined(h,{...m,retry_only,operation:"SAVE_WORD",payload:word},"MUTATION_CONFLICT");
      await declined(h,{...m,retry_only,operation:"UPDATE_SETTING",payload:{key:"focus",value:true}},"MUTATION_CONFLICT");
    }
    for(const field of ["fingerprint","result"]){
      const altered=structuredClone(h.db),j=altered[h.store.RECOVERY_KEY];
      const receipt=retired?j.retired_receipts.o1:j.recent[0];
      delete receipt[field];
      await declined(await worker(altered),m,"UNVERIFIED_RETRY");
    }
  }
  assert.equal((await start.send({...m,mutation_id:"o2"})).ok,true);
  assert.equal(start.main().video_sessions.length,2);
});

test("a changed pending payload, foreign journal, legacy missing identity or conflicting request cannot replay",async()=>{
  const h=await worker();await h.store.saveWord(word);
  const m=await message(h);assert.equal((await h.send(m)).ok,true);
  for (const edit of [
    (j,d)=>{d.meta.library_generation="foreign"},
    j=>{j.pending.payload.round++}, j=>{delete j.pending.fingerprint},
    j=>{delete j.pending.library_generation},j=>{delete j.pending.profile_id},j=>{delete j.library_generation}
  ]){
    const db=structuredClone(h.faults.beforeMain);
    edit(db[h.store.RECOVERY_KEY],db[h.store.STORE_KEY]);
    const before=structuredClone(db),cold=await worker(db);
    assert.deepEqual(db,before);
    await assert.rejects(cold.store.saveWord(word),{code:"RECOVERY_AMBIGUOUS"});
    assert.deepEqual(db,before);
  }
  // Simulate a pending checkpoint before the next event without boot-time replay.
  Object.assign(h.db,structuredClone(h.faults.beforeMain));
  await declined(h,{...m,payload:{...m.payload,duration_minutes:42}},"MUTATION_CONFLICT");
  const original=await h.send(m);
  assert.equal(original.ok,true);assert.equal(h.main().video_sessions.length,1);
});

test("setting receipts are historical while live values and field revisions survive restart",async()=>{
  const h=await worker(),key="focus",m=await message(h,"one","UPDATE_SETTING",{key,value:true});
  const first=await h.send(m);assert.equal(first.result.settings_revision,1);
  await h.store.updateSetting("recall",true);
  const next=await h.store.updateSetting(key,false);assert.equal(next.settings_revision,2);
  const cold=await worker(h.db),before=structuredClone(cold.db);
  const old=await cold.send(m);assert.equal(old.result.already_committed,true);
  assert.equal(old.result.value,false);assert.equal(old.result.settings_revision,2);
  assert.equal((await cold.store.readSetting("recall")).settings_revision,1);
  assert.equal((await cold.store.readSetting(key)).value,false);assert.deepEqual(cold.db,before);
  await declined(cold,{...m,payload:{key,value:false}},"MUTATION_CONFLICT");
  await declined(cold,{...m,payload:{key:"recall",value:true}},"MUTATION_CONFLICT");
  await declined(cold,{...m,operation:"SAVE_VIDEO_SESSION",payload:video},"MUTATION_CONFLICT");
});

test("JSON is captured before initial binding and the caller cannot replace it during an await",async()=>{
  const h=await worker(),payload={...video,notes:"before"};
  const pending=h.store.saveVideoSession(payload);
  payload.notes="after";payload.episode=99;
  await pending;
  assert.equal(h.main().video_sessions[0].notes,"before");
  assert.equal(h.main().video_sessions[0].episode,video.episode);
});

test("a mismatched post-main fingerprint cannot turn a pending record into a verified receipt",async()=>{
  const h=await worker();await h.store.saveVideoSession(video);
  const db=structuredClone(h.faults.afterMain);
  db[h.store.STORE_KEY].meta.last_request_fingerprint="different";
  const before=structuredClone(db[h.store.STORE_KEY]);
  const cold=await worker(db);
  await assert.rejects(cold.store.saveWord(word),{code:"RECOVERY_AMBIGUOUS"});
  assert.deepEqual(cold.main(),before);
  assert.equal(cold.journal().recent.length,0);
});

test("the provisional ID survives worker suspension via session and leaves local data untouched",async()=>{
  const source=harness.replace("const chrome = { runtime, storage: {local}", "const chrome = { runtime, storage: {local,session}");
  const memory={},session={get:async()=>structuredClone(memory),set:async patch=>Object.assign(memory,patch)};
  const restart=new Function("require","__dirname","process","session",source+"\nreturn worker;")(require,__dirname,process,session);
  const h=await restart(),m=await message(h);
  assert.deepEqual(h.db,{});
  const cold=await restart(h.db);
  assert.deepEqual(h.db,{});
  assert.equal((await cold.send(m)).ok,true);
  assert.equal(cold.main().meta.library_generation,m.library_generation);
  assert.equal(cold.journal().library_generation,m.library_generation);
  const after=await worker(h.db);
  assert.equal((await after.store.getLibraryContext()).library_generation,m.library_generation);
});

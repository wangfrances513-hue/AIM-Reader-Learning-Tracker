"use strict";
const test=require('node:test'), assert=require('node:assert/strict'), path=require('node:path'), fs=require('node:fs');
const src=fs.readFileSync(path.join(__dirname,'storage-broker.test.js'),'utf8').split('\ntest("two different Good')[0]
  .replace('if (faults.dropReply &&','if ((faults.loseAll || faults.dropReply) &&')
  .replace('async set(changes) {','async set(changes) { if(faults.refuse?.(changes,store)) throw Error("Storage write refused");');
const {worker,word,video}=new Function('require','__dirname','process',src+'\nreturn {worker,word,video}')(require,__dirname,process);
const videoSave=(s,id='episode')=>s.requestBrokerOperation('SAVE_VIDEO_SESSION',video,{mutationId:id});
for(const which of ['grade','delete','friends']){
 const action=h=>which==='grade'?h.store.completeReviewTask(h.main().review_tasks[0].id):which==='delete'?h.store.deleteWord(h.main().words[0].id):videoSave(h.store);
 test(which+' failed write and failed journal mark never commit on boot or unrelated writes',async()=>{
  const h=await worker();await h.store.saveWord(word);
  const before=structuredClone(h.main());
  h.faults.refuse=(c,s)=>!!c[s.STORE_KEY]||c[s.RECOVERY_KEY]?.state==='failed';
  await assert.rejects(action(h),{code:'STORAGE_WRITE_FAILED'});
  assert.deepEqual(h.main(),before);assert.equal(h.journal().state,'pending');
  const clean=await worker(h.db);
  assert.deepEqual(clean.main(),before);assert.equal(clean.journal().pending,null);
  assert.equal((await clean.store.checkedBackup()).restorable,true);
  await clean.store.updateSetting('focus',true);
  assert.deepEqual(clean.main(),before);
  if(which==='friends')await assert.rejects(videoSave(clean.store),{code:'UNVERIFIED_RETRY'});
  const again=await worker(h.db);
  assert.deepEqual(again.main(),before);
 });
 test(which+' confirmed after double response loss with or without receipt persistence',async()=>{
  for(const outage of [false,true]){
   const h=await worker();await h.store.saveWord(word);
   h.faults.refuse=(c,s)=>outage&&c[s.RECOVERY_KEY]?.state==='idle';
   h.faults.loseAll=true;
   const answer=await action(h);
   assert.ok(answer);
   assert.equal(h.main().meta.storage_revision,2);
   const after=structuredClone(h.main()),restart=await worker(h.db);
   assert.deepEqual(restart.main(),after);assert.equal(restart.journal().state,'idle');
  }
 });
}
test('interrupted prepare cannot be redirected to a changed payload or an unrelated submission',async()=>{
 const h=await worker();await videoSave(h.store);
 const next=await worker(h.faults.beforeMain);const before=structuredClone(next.db);
 await assert.rejects(next.store.requestBrokerOperation('SAVE_VIDEO_SESSION',{...video,round:1},{mutationId:'episode'}),{code:'MUTATION_CONFLICT'});
 assert.deepEqual(next.db,before);
 await videoSave(next.store);assert.equal(next.main().video_sessions.length,1);
});
test('a missing reply and rejected main do not claim success from a prepare',async()=>{
 const h=await worker();h.faults.loseAll=true;
 h.faults.refuse=(c,s)=>!!c[s.STORE_KEY]||c[s.RECOVERY_KEY]?.state==='failed';
 await assert.rejects(videoSave(h.store),{code:'UNVERIFIED_RETRY'});assert.equal(h.main(),undefined);
});

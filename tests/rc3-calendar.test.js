"use strict";
// Exercise the packaged validator AND the serialized broker with old and signed files.
const test=require("node:test"),assert=require("node:assert/strict"),path=require("node:path"),fs=require("node:fs");
const source=fs.readFileSync(path.join(__dirname,"rc2-backup.test.js"),"utf8").split('test("backup rejects impossible')[0];
const {worker,refused,open}=new Function("require","__dirname","process",source+"\nreturn {worker,refused,open}")(require,__dirname,process);
test("calendar-valid but contradictory cycles are refused on check and restore",()=>refused({
  distantOrigin: f=>open(f).created_date="2049-05-06",
  detachedOrigin: f=>open(f).created_date="2024-02-28",
  inventedFuture: f=>open(f).review_due_date="2049-05-09T01:00:00Z",
  earlyDue: f=>open(f).review_due_date="2024-02-26T01:00:00Z",
  wrongHistory: f=>f.review_tasks[0].created_date="2049-02-28",
  invalidInstant: f=>open(f).review_due_date="2024-03-01T01:00:17Z",
  impossibleEdit: f=>open(f).updated_at="1999-01-01T00:00:00Z",
  impossibleReview: f=>f.review_tasks[0].reviewed_at="1999-01-01T00:00:00Z",
  inventedCycle: f=>{open(f).created_date="2024-03-02";open(f).review_due_date="2024-03-03T01:00:00Z";f.words[0].daily_exposures["2024-03-02"]=1},
  wrongContext: f=>f.words[0].last_seen_date="2049-05-06"
}));
test("valid foreign UTC offsets and legitimate future scheduled reviews can be restored and graded",async()=>{
 for(const due of ["2049-01-01T19:00:00Z","2049-01-02T21:00:00Z","2049-01-02T03:15:00Z","2049-01-02T09:00:00+08:00"]){
  const h=await worker();await h.s.saveWord({word:"tomorrow",date:"2049-01-01"});
  await h.s.completeReviewTask(open(h.main()).id);
  const file=JSON.parse(JSON.stringify(h.s.buildExportPayload(h.main())));
  file.plugin_version="1.3.6.2";open(file).review_due_date=due;
  const dest=await worker();assert.equal((await dest.restore(file)).ok,true,due);
  assert.equal(open(dest.main()).review_due_date,due);
  await dest.s.completeReviewTask(open(dest.main()).id);
  assert.equal(open(dest.main()).review_stage,"D3");
  assert.equal((await dest.s.checkedBackup()).restorable,true);
 }
});
test("Hard, Again before first Good, later edit, overdue successor and a new cycle round trip",async()=>{
 for(const action of ["markReviewTaskAgain","markReviewTaskHard"]){
  const h=await worker();await h.s.saveWord({word:"tide",date:"2024-02-29"});
  await h.s[action](open(h.main()).id);
  await h.s.updateWordNote(h.main().words[0].id,"synthetic");
  const dest=await worker(),file=await h.s.currentBackup();
  assert.equal((await dest.restore(file)).ok,true);
  for(let i=0;i<5&&open(dest.main());i++){
   await dest.s.completeReviewTask(open(dest.main()).id);
   assert.equal((await dest.s.checkedBackup()).restorable,true);
  }
  assert.equal(open(dest.main()),undefined);
  await dest.s.saveWord({word:"tide",date:"2025-05-04"});
  assert.equal((await dest.s.checkedBackup()).restorable,true);
  assert.equal(open(dest.main()).created_date,"2025-05-04");
 }
});

test("a later exposure cannot move an earlier Hard task, nor can a new cycle adopt the retired origin",async()=>{
  let now;
  class Clock extends Date {
    constructor(...args){super(...(args.length?args:[now]));}
    static now(){return now}
  }
  const fixed=new Function("require","__dirname","process","Clock",source.replace("chrome: {runtime, storage: {local}","Date: Clock, chrome: {runtime, storage: {local}")+"\nreturn worker;")(require,__dirname,process,Clock);
  const day=n=>{now=Date.parse("2026-01-"+String(n).padStart(2,"0")+"T10:00:00Z")};
  const results=[];
  for(const restart of [false,true]){
    day(1);
    const h=await fixed();await h.s.saveWord({word:"bay",date:"2026-01-01"});
    if(restart) for(const n of [2,6,11,15,21]){day(n);await h.s.completeReviewTask(open(h.main()).id)}
    const later=restart?"2026-01-30":"2026-01-10";day(restart?30:10);
    await h.s.saveWord({word:"bay",date:later});await h.s.markReviewTaskHard(open(h.main()).id);
    const good=JSON.parse(JSON.stringify(h.s.buildExportPayload(h.main())));good.plugin_version="1.3.6.2";
    const dest=await fixed();assert.ok((await dest.check(good)).ok);
    open(good).created_date=restart?"2026-01-01":later;
    results.push([(await dest.check(good)).reason,(await dest.restore(good)).reason]);
  }
  assert.deepEqual(results,[["invalid","invalid"],["invalid","invalid"]]);
});

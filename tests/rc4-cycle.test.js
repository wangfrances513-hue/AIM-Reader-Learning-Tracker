"use strict";
// Exercise public storage actions, both restore messages and checked export.
// Reuse the packaged worker fixture and a single synthetic millisecond.
const {test}=require("node:test"), assert=require("node:assert/strict");
const fs=require("node:fs"), path=require("node:path");
const fixture=fs.readFileSync(path.join(__dirname,"rc2-backup.test.js"),"utf8")
  .split('test("backup rejects impossible')[0]
  .replace("chrome: {runtime, storage: {local}","Date: Clock, chrome: {runtime, storage: {local}");
let now;
class Clock extends Date {
  constructor(...args){super(...(args.length?args:[now]))}
  static now(){return now}
}
const {worker,open}=new Function("require","__dirname","process","Clock",fixture+"\nreturn {worker,open}")(require,__dirname,process,Clock);
const day1="2024-05-06", day2="2026-12-26";
const grade=async (w,method="completeReviewTask")=>{
  const task=open(await w.s.getData());
  await w.s[method](task.id,task);
};
const fields=["cycle_id","cycle_anchor","predecessor_task_id"];
const link=t=>fields.map(k=>t[k]);
function legacy(w) {
  const file=JSON.parse(JSON.stringify(w.s.buildExportPayload(w.main())));
  file.plugin_version="1.3.6.2";
  for(const row of file.review_tasks) for(const k of fields) delete row[k];
  return file;
}
async function pair(sameDay=false) {
  now=Date.parse(day1+"T10:00:00Z");
  const w=await worker();
  await w.s.saveWord({word:"formal",date:day1});
  for(const stage of ["D0","D1","D3","D7","D14"]){
    assert.equal(open(w.main()).review_stage,stage);
    await grade(w);
  }
  if(!sameDay) now=Date.parse(day2+"T10:00:00Z");
  await w.s.saveWord({word:"formal",date:sameDay?day1:day2});
  await grade(w);
  return w;
}
async function refuse(file) {
  const dst=await worker();
  assert.equal((await dst.check(file)).reason,"invalid");
  assert.equal((await dst.restore(file)).reason,"invalid");
  assert.deepEqual(dst.db,{});
}
test("D05 legacy last D1 cannot borrow the first D0 after a completed D14",async()=>{
  const w=await pair(), good=legacy(w), bad=structuredClone(good);
  open(bad).created_date=day1;
  await refuse(bad);
  const dst=await worker();
  assert.ok((await dst.restore(good)).ok);
  assert.deepEqual(dst.main().review_tasks,good.review_tasks);
  const [,,,,,root,prior]=good.review_tasks;
  await grade(dst);
  assert.equal(open(dst.main()).review_stage,"D3");
  assert.deepEqual(link(open(dst.main())),[root.id,day2,prior.id]);
  assert.deepEqual(dst.main().review_tasks.slice(0,6),good.review_tasks.slice(0,6));
  assert.equal((await dst.s.checkedBackup()).restorable,true);
});
test("D05 live inconsistent cycle blocks all grades and checked export with zero journal/main changes",async()=>{
  const w=await pair();
  w.main().review_tasks=legacy(w).review_tasks;
  open(w.main()).created_date=day1;
  const before=structuredClone(w.db);
  for(const method of ["completeReviewTask","markReviewTaskHard","markReviewTaskAgain"]){
    await assert.rejects(grade(w,method));
    assert.deepEqual(w.db,before);
  }
  assert.equal((await w.s.checkedBackup()).restorable,false);
  assert.deepEqual(w.db,before);
});
test("equal-time same-day recapture has its own root and cannot fork, reorder, skip or lose an explicit link",async()=>{
  const w=await pair(true);
  const rows=w.main().review_tasks;
  assert.deepEqual(link(rows[5]),[rows[5].id,day1,null]);
  assert.deepEqual(link(rows[6]),[rows[5].id,day1,rows[5].id]);
  const dst=await worker();
  assert.ok((await dst.restore(legacy(w))).ok);
  await grade(dst);
  assert.deepEqual(link(open(dst.main())),[rows[5].id,day1,rows[6].id]);
  for(const change of [
    rs=>rs[6].predecessor_task_id=rs[0].id,
    rs=>rs[6].cycle_id=rs[0].id,
    rs=>rs[6].cycle_anchor=day2,
    rs=>rs[5].predecessor_task_id=rs[4].id,
    rs=>delete rs[6].predecessor_task_id,
    rs=>rs[3].predecessor_task_id=rs[0].id,
    rs=>rs.splice(5,1),
    rs=>rs.reverse(),
    rs=>rs.push({...rs[6],id:"other"})
  ]){
    const file=JSON.parse(JSON.stringify(w.s.buildExportPayload(w.main())));
    file.plugin_version="1.3.6.2";
    change(file.review_tasks);
    await refuse(file);
  }
});
test("Hard and Again leave the exact root and predecessor unchanged, including before any Good",async()=>{
  now=Date.parse(day1+"T10:00:00Z");
  const w=await worker();
  await w.s.saveWord({word:"initial",date:day1});
  const id=open(w.main()).id;
  now=Date.parse(day2+"T10:00:00Z");
  await grade(w,"markReviewTaskAgain");
  assert.deepEqual(link(open(w.main())),[id,day1,null]);
  const dst=await worker();assert.ok((await dst.restore(legacy(w))).ok);
  await grade(dst);
  const d3=open(dst.main());
  assert.deepEqual(link(d3),[id,day1,id]);
  assert.equal(d3.review_stage,"D3");
  for(const method of ["markReviewTaskHard","markReviewTaskAgain"]){
    await grade(dst,method);
    assert.deepEqual(link(open(dst.main())),[id,day1,id]);
  }
  await grade(dst);
  assert.deepEqual(link(open(dst.main())),[id,day1,d3.id]);
  assert.equal((await dst.s.checkedBackup()).restorable,true);
});

"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const path=require("node:path"),fs=require("node:fs");
const fixture=fs.readFileSync(path.join(__dirname,"rc2-backup.test.js"),"utf8").split('async function sample()')[0];
const worker=new Function("require","__dirname","process",fixture+"\nreturn worker;")(require,__dirname,process);
test("a confirmed source-free card cannot inherit a matching word or sentence from another article",async()=>{
  const h=await worker();
  const card={word:"coast",original_sentence:"The coast is clear."};
  const prefix="https://aim-read.top/daily-feed/";
  for(const id of ["A","B","", "A"])await h.s.saveWord({...card,source_url:id?prefix+id:"",source_title:id?"Two coasts":""});
  assert.deepEqual(h.main().words.map(w=>[w.source_url,w.count]),[[prefix+"A",2],[prefix+"B",1],["",1]]);
  assert.equal(h.main().review_tasks.length,3);
  assert.equal((await h.s.checkedBackup()).restorable,true);
});
